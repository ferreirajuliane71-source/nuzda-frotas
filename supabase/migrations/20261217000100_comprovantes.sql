-- Fase 3 (parte 1): comprovante (foto do cupom) dos abastecimentos.
-- Decisão da Juliane em 17/12/2026: pelo link do motorista a foto do comprovante é OBRIGATÓRIA.
-- No painel continua opcional (o cupom pode chegar depois).
--
-- Arquivos ficam no bucket privado "comprovantes" do Supabase Storage:
--   link/<codigo_envio>.jpg   enviado pelo motorista (gravado pela função link-comprovante, com a chave de serviço)
--   painel/<uuid>.<ext>        enviado pela gestão no painel
-- Quem usa o link nunca grava direto no Storage: a função confere o código do link antes.

-- ---------------------------------------------------------------------
-- Bucket privado
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprovantes', 'comprovantes', false, 3145728,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

insert into public.configuracoes (chave, valor, descricao) values
  ('link_fotos_por_dia', '60', 'Máximo de fotos de comprovante recebidas pelo link do motorista por dia (proteção contra abuso)')
on conflict (chave) do nothing;

-- ---------------------------------------------------------------------
-- Coluna do comprovante
-- ---------------------------------------------------------------------
alter table public.abastecimentos
  add column comprovante text check (comprovante ~ '^(link|painel)/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|pdf)$');

grant update (comprovante) on public.abastecimentos to authenticated;
grant insert (comprovante) on public.abastecimentos to authenticated;

-- O arquivo apontado precisa existir no bucket (evita lançamento com foto que não chegou)
create function app.comprovante_existe(p_caminho text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from storage.objects where bucket_id = 'comprovantes' and name = p_caminho)
$$;

create function app.abastecimentos_comprovante()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.comprovante is not null
     and (tg_op = 'INSERT' or new.comprovante is distinct from old.comprovante)
     and not app.comprovante_existe(new.comprovante) then
    raise exception 'A foto do comprovante não foi recebida. Envie a foto de novo.' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' and old.origem = 'link_motorista' and old.comprovante is not null and new.comprovante is null then
    raise exception 'O comprovante enviado pelo motorista não pode ser removido.' using errcode = 'P0001';
  end if;
  return new;
end
$$;
create trigger abastecimentos_comprovante before insert or update on public.abastecimentos
  for each row execute function app.abastecimentos_comprovante();

-- ---------------------------------------------------------------------
-- Conferência usada pela função link-comprovante (só a chave de serviço chama)
-- ---------------------------------------------------------------------
create function public.link_conferir_foto(p_codigo text, p_codigo_envio uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_limite integer := (select (valor)::text::integer from public.configuracoes where chave = 'link_fotos_por_dia');
begin
  perform app.link_valido(p_codigo);
  if p_codigo_envio is null then
    raise exception 'Envio inválido. Recarregue a página.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.abastecimentos where codigo_envio = p_codigo_envio) then
    raise exception 'Este abastecimento já foi registrado.' using errcode = 'P0001';
  end if;
  if (select count(*) from storage.objects
       where bucket_id = 'comprovantes' and name like 'link/%'
         and (created_at at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date) >= v_limite then
    raise exception 'Limite de fotos do dia atingido. Fale com o responsável pela frota.' using errcode = 'P0001';
  end if;
  return 'link/' || p_codigo_envio::text || '.jpg';
end
$$;

-- ---------------------------------------------------------------------
-- Registro pelo link: agora com comprovante obrigatório
-- ---------------------------------------------------------------------
drop function public.link_registrar_abastecimento(text, uuid, uuid, uuid, date, integer, numeric, numeric, text, boolean, text);

create function public.link_registrar_abastecimento(
  p_codigo text, p_codigo_envio uuid, p_motorista_id uuid, p_veiculo_id uuid, p_data date,
  p_km integer, p_litros numeric, p_valor_litro numeric, p_posto text, p_tanque_cheio boolean, p_observacoes text,
  p_comprovante text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_hoje   date := (now() at time zone 'America/Sao_Paulo')::date;
  v_limite integer := (select (valor)::text::integer from public.configuracoes where chave = 'link_envios_por_dia');
  v_comb   text;
  v_km     integer;
  v_id     uuid;
  v_avisos text[] := '{}';
begin
  perform app.link_valido(p_codigo);

  select id into v_id from public.abastecimentos where codigo_envio = p_codigo_envio;
  if found then
    return jsonb_build_object('id', v_id, 'repetido', true, 'avisos', '[]'::jsonb);
  end if;

  if p_codigo_envio is null or p_comprovante is distinct from 'link/' || p_codigo_envio::text || '.jpg'
     or not app.comprovante_existe(p_comprovante) then
    raise exception 'Tire a foto do comprovante do abastecimento antes de enviar.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.motoristas where id = p_motorista_id and ativo) then
    raise exception 'Escolha o seu nome na lista.' using errcode = 'P0001';
  end if;
  select v.combustivel, v.km_atual into v_comb, v_km from public.veiculos v where v.id = p_veiculo_id and v.status <> 'inativo';
  if not found then
    raise exception 'Escolha a placa na lista.' using errcode = 'P0001';
  end if;
  if p_data is null or p_data > v_hoje or p_data < v_hoje - 7 then
    raise exception 'A data deve ser de hoje ou dos últimos 7 dias.' using errcode = 'P0001';
  end if;
  if p_km is null or p_km <= 0 then
    raise exception 'Informe a quilometragem do painel.' using errcode = 'P0001';
  end if;
  if p_litros is null or p_litros <= 0 or p_litros > 2000 then
    raise exception 'Informe a quantidade de litros.' using errcode = 'P0001';
  end if;
  if p_valor_litro is null or p_valor_litro <= 0 or p_valor_litro > 50 then
    raise exception 'Informe o valor por litro.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.abastecimentos
       where veiculo_id = p_veiculo_id and origem = 'link_motorista'
         and (criado_em at time zone 'America/Sao_Paulo')::date = v_hoje) >= v_limite then
    raise exception 'Limite de envios para esta placa hoje atingido. Fale com o responsável pela frota.' using errcode = 'P0001';
  end if;

  insert into public.abastecimentos
    (veiculo_id, motorista_id, data, km, combustivel, litros, valor_litro, valor_total, posto, tanque_cheio,
     observacoes, origem, codigo_envio, criado_por, comprovante)
  values
    (p_veiculo_id, p_motorista_id, p_data, p_km,
     case when v_comb in ('diesel_s10', 'diesel_s500', 'gasolina', 'etanol', 'gnv') then v_comb else 'outro' end,
     round(p_litros, 3), round(p_valor_litro, 4), round(p_litros * p_valor_litro, 2),
     left(nullif(btrim(p_posto), ''), 120), coalesce(p_tanque_cheio, false),
     left(nullif(btrim(p_observacoes), ''), 1000), 'link_motorista', p_codigo_envio, null, p_comprovante)
  returning id into v_id;

  if p_km < v_km then
    v_avisos := v_avisos || format('A quilometragem informada é menor que a última registrada (%s km). O responsável vai conferir.', v_km);
  end if;
  return jsonb_build_object('id', v_id, 'repetido', false, 'avisos', to_jsonb(v_avisos));
end
$$;

-- ---------------------------------------------------------------------
-- Permissões no Storage: só a gestão vê e envia comprovantes pelo painel.
-- Quem usa o link não tem acesso direto (a função grava com a chave de serviço).
-- ---------------------------------------------------------------------
create policy comprovantes_ver on storage.objects for select to authenticated
  using (bucket_id = 'comprovantes' and app.tem_perfil('administradora', 'gestor'));
create policy comprovantes_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'comprovantes' and name ~ '^painel/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|pdf)$'
              and app.tem_perfil('administradora', 'gestor'));


revoke all on function public.link_registrar_abastecimento(text, uuid, uuid, uuid, date, integer, numeric, numeric, text, boolean, text, text)
  from public, anon, authenticated;
grant execute on function public.link_registrar_abastecimento(text, uuid, uuid, uuid, date, integer, numeric, numeric, text, boolean, text, text)
  to anon, authenticated;
revoke all on function public.link_conferir_foto(text, uuid) from public, anon, authenticated;
grant execute on function public.link_conferir_foto(text, uuid) to service_role;
revoke execute on all functions in schema app from public;
grant execute on function app.comprovante_existe(text) to authenticated, service_role;
