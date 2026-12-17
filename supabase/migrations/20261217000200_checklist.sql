-- Fase 3 (parte 2): checklist semanal pelo link do motorista, pendências e controle semanal.
-- Regras (proposta aprovada, seção 6):
--  * motorista escolhe nome e placa; data é a do servidor (Brasília); km obrigatória
--  * cada item: Conforme / Não conforme / Não se aplica; "Não conforme" exige descrição
--  * itens críticos (pneus, vazamentos, freios, direção, luzes de alerta) mostram "Comunique o responsável"
--  * até 3 fotos opcionais (bucket privado "checklists", gravadas pela função link-foto)
--  * gravação atômica: checklist + respostas + km + pendências numa única função
--  * cada "Não conforme" vira ocorrência de uma pendência por placa + item (repetição soma na mesma pendência)
--  * checklist sem problema NÃO fecha pendência: só usuário autorizado resolve
--  * toda placa ativa sujeita a checklist precisa de 1 checklist por semana (segunda a domingo); dispensa exige justificativa
--    (o controle começa na semana do primeiro checklist enviado, para não acusar semanas anteriores à implantação)

-- ---------------------------------------------------------------------
-- Bucket privado das fotos do checklist
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('checklists', 'checklists', false, 3145728, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

insert into public.configuracoes (chave, valor, descricao) values
  ('checklist_envios_por_dia', '5', 'Máximo de checklists por placa por dia enviados pelo link')
on conflict (chave) do nothing;

-- ---------------------------------------------------------------------
-- Itens do checklist (editáveis pela gestão; respostas guardam a descrição da época)
-- ---------------------------------------------------------------------
create table public.checklist_itens (
  id              uuid primary key default gen_random_uuid(),
  ordem           integer not null check (ordem between 1 and 999),
  grupo           text not null check (length(btrim(grupo)) between 2 and 60),
  descricao       text not null check (length(btrim(descricao)) between 3 and 200),
  critico         boolean not null default false,
  so_refrigerado  boolean not null default false,
  ativo           boolean not null default true,
  motivo_alteracao text check (length(motivo_alteracao) <= 500),
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now(),
  versao          integer not null default 1
);

insert into public.checklist_itens (ordem, grupo, descricao, critico, so_refrigerado) values
  (10,  'Pneus',       'Pneus (calibragem, desgaste, cortes ou bolhas)', true,  false),
  (20,  'Pneus',       'Estepe',                                          false, false),
  (30,  'Iluminação',  'Faróis e lanternas',                              false, false),
  (40,  'Iluminação',  'Luzes de freio, setas e ré',                      false, false),
  (50,  'Motor',       'Nível de óleo e água (quando seguro verificar)',  false, false),
  (60,  'Motor',       'Vazamentos (óleo, combustível, outros)',          true,  false),
  (70,  'Segurança',   'Freios e freio de estacionamento',                true,  false),
  (80,  'Segurança',   'Direção',                                         true,  false),
  (90,  'Segurança',   'Luzes de alerta no painel',                       true,  false),
  (100, 'Segurança',   'Retrovisores, para-brisa e limpadores',           false, false),
  (110, 'Conservação', 'Limpeza e conservação (cabine e carroceria)',     false, false),
  (120, 'Baú',         'Baú: limpeza, portas e vedação',                  false, true),
  (130, 'Baú',         'Refrigeração funcionando',                        false, true);

create function app.checklist_itens_antes_gravar()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.grupo := btrim(new.grupo);
  new.descricao := btrim(new.descricao);
  if new.motivo_alteracao is not null then
    perform set_config('app.justificativa', btrim(new.motivo_alteracao), true);
    new.motivo_alteracao := null;
  end if;
  return new;
end
$$;
create trigger checklist_itens_antes_gravar before insert or update on public.checklist_itens
  for each row execute function app.checklist_itens_antes_gravar();
create trigger checklist_itens_versao before update on public.checklist_itens
  for each row execute function app.controle_versao();
create trigger checklist_itens_auditoria after insert or update on public.checklist_itens
  for each row execute function app.auditar();

-- ---------------------------------------------------------------------
-- Checklists enviados
-- ---------------------------------------------------------------------
create table public.checklists (
  id               uuid primary key default gen_random_uuid(),
  numero           bigint generated always as identity unique,
  veiculo_id       uuid not null references public.veiculos (id) on delete restrict,
  motorista_id     uuid not null references public.motoristas (id) on delete restrict,
  data             date not null,
  km               integer not null check (km between 1 and 9999999),
  observacoes      text check (length(observacoes) <= 1000),
  fotos            text[] not null default '{}' check (cardinality(fotos) <= 10),
  nao_conformes    integer not null default 0,
  criticos         integer not null default 0,
  origem           text not null default 'link_motorista' check (origem in ('link_motorista')),
  codigo_envio     uuid not null unique,
  cancelado        boolean not null default false,
  motivo_alteracao text check (length(motivo_alteracao) <= 500),
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  versao           integer not null default 1
);
create index checklists_veiculo_idx on public.checklists (veiculo_id, data desc);
create index checklists_data_idx on public.checklists (data desc);

create table public.pendencias (
  id                  uuid primary key default gen_random_uuid(),
  numero              bigint generated always as identity unique,
  veiculo_id          uuid not null references public.veiculos (id) on delete restrict,
  item_id             uuid not null references public.checklist_itens (id) on delete restrict,
  item_descricao      text not null,
  critico             boolean not null default false,
  prioridade          text not null default 'media' check (prioridade in ('baixa', 'media', 'alta', 'critica')),
  status              text not null default 'aguardando_analise' check (status in
                        ('aguardando_analise', 'em_analise', 'em_manutencao', 'resolvida', 'descartada')),
  primeira_ocorrencia date not null,
  ultima_ocorrencia   date not null,
  ocorrencias         integer not null default 1 check (ocorrencias >= 1),
  ultima_descricao    text check (length(ultima_descricao) <= 1000),
  manutencao_id       uuid references public.manutencoes (id) on delete restrict,
  resolucao           text check (length(resolucao) <= 1000),
  resolvida_por       uuid,
  resolvida_em        timestamptz,
  motivo_alteracao    text check (length(motivo_alteracao) <= 500),
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now(),
  versao              integer not null default 1
);
-- uma pendência aberta por placa + item
create unique index pendencias_aberta_uk on public.pendencias (veiculo_id, item_id)
  where status in ('aguardando_analise', 'em_analise', 'em_manutencao');
create index pendencias_status_idx on public.pendencias (status, prioridade);

create table public.checklist_respostas (
  checklist_id   uuid not null references public.checklists (id) on delete restrict,
  item_id        uuid not null references public.checklist_itens (id) on delete restrict,
  ordem          integer not null,
  grupo          text not null,
  item_descricao text not null,
  critico        boolean not null,
  resposta       text not null check (resposta in ('conforme', 'nao_conforme', 'nao_se_aplica')),
  descricao      text check (length(descricao) <= 1000),
  pendencia_id   uuid references public.pendencias (id) on delete restrict,
  primary key (checklist_id, item_id),
  constraint respostas_nc_ck check (resposta <> 'nao_conforme' or length(btrim(coalesce(descricao, ''))) >= 3)
);
create index respostas_pendencia_idx on public.checklist_respostas (pendencia_id) where pendencia_id is not null;

create table public.checklist_dispensas (
  id               uuid primary key default gen_random_uuid(),
  veiculo_id       uuid not null references public.veiculos (id) on delete restrict,
  semana           date not null check (extract(isodow from semana) = 1),
  justificativa    text not null check (length(btrim(justificativa)) >= 5 and length(justificativa) <= 500),
  cancelado        boolean not null default false,
  motivo_alteracao text check (length(motivo_alteracao) <= 500),
  criado_em        timestamptz not null default now(),
  criado_por       uuid default auth.uid(),
  atualizado_em    timestamptz not null default now(),
  versao           integer not null default 1
);
create unique index dispensas_semana_uk on public.checklist_dispensas (veiculo_id, semana) where not cancelado;

-- ---------------------------------------------------------------------
-- Gatilhos
-- ---------------------------------------------------------------------
create function app.checklists_antes_gravar()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    -- só o cancelamento (com motivo) é permitido; o conteúdo enviado pelo motorista não muda
    if (new.veiculo_id, new.motorista_id, new.data, new.km, new.observacoes, new.fotos, new.nao_conformes, new.criticos, new.codigo_envio)
       is distinct from
       (old.veiculo_id, old.motorista_id, old.data, old.km, old.observacoes, old.fotos, old.nao_conformes, old.criticos, old.codigo_envio) then
      raise exception 'O checklist enviado pelo motorista não pode ser alterado. Se houver erro, cancele com motivo.' using errcode = 'P0001';
    end if;
    if old.cancelado and not new.cancelado then
      raise exception 'Checklist cancelado não pode ser reativado.' using errcode = 'P0001';
    end if;
    if new.cancelado and not old.cancelado and length(btrim(coalesce(new.motivo_alteracao, ''))) < 5 then
      raise exception 'Informe o motivo do cancelamento (mínimo 5 caracteres).' using errcode = 'P0001';
    end if;
  end if;
  if new.motivo_alteracao is not null then
    perform set_config('app.justificativa', btrim(new.motivo_alteracao), true);
    new.motivo_alteracao := null;
  end if;
  return new;
end
$$;

create function app.checklists_depois_gravar()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.sincronizar_leitura('checklist', new.id, new.veiculo_id, new.data, new.km, new.cancelado);
  return new;
end
$$;

create trigger checklists_antes_gravar before insert or update on public.checklists
  for each row execute function app.checklists_antes_gravar();
create trigger checklists_versao before update on public.checklists
  for each row execute function app.controle_versao();
create trigger checklists_auditoria after insert or update on public.checklists
  for each row execute function app.auditar();
create trigger checklists_depois_gravar after insert or update on public.checklists
  for each row execute function app.checklists_depois_gravar();

create function app.pendencias_antes_gravar()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.resolucao := nullif(btrim(coalesce(new.resolucao, '')), '');
  if new.status in ('resolvida', 'descartada') then
    if length(coalesce(new.resolucao, '')) < 5 then
      raise exception 'Para encerrar a pendência, descreva o que foi feito (mínimo 5 caracteres).' using errcode = 'P0001';
    end if;
    if tg_op = 'INSERT' or old.status not in ('resolvida', 'descartada') then
      new.resolvida_por := auth.uid();
      new.resolvida_em := now();
    end if;
  elsif tg_op = 'UPDATE' and old.status in ('resolvida', 'descartada') then
    -- reabrir exige motivo
    if length(btrim(coalesce(new.motivo_alteracao, ''))) < 5 then
      raise exception 'Informe o motivo para reabrir a pendência (mínimo 5 caracteres).' using errcode = 'P0001';
    end if;
    new.resolvida_por := null;
    new.resolvida_em := null;
  end if;
  if new.status = 'em_manutencao' and new.manutencao_id is null then
    raise exception 'Vincule uma manutenção para marcar a pendência como em manutenção.' using errcode = 'P0001';
  end if;
  if new.manutencao_id is not null and (tg_op = 'INSERT' or new.manutencao_id is distinct from old.manutencao_id)
     and not exists (select 1 from public.manutencoes m where m.id = new.manutencao_id and m.veiculo_id = new.veiculo_id) then
    raise exception 'A manutenção escolhida é de outra placa.' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' and (new.veiculo_id, new.item_id) is distinct from (old.veiculo_id, old.item_id) then
    raise exception 'A placa e o item da pendência não podem ser trocados.' using errcode = 'P0001';
  end if;
  if new.motivo_alteracao is not null then
    perform set_config('app.justificativa', btrim(new.motivo_alteracao), true);
    new.motivo_alteracao := null;
  end if;
  return new;
end
$$;
create trigger pendencias_antes_gravar before insert or update on public.pendencias
  for each row execute function app.pendencias_antes_gravar();
create trigger pendencias_versao before update on public.pendencias
  for each row execute function app.controle_versao();
create trigger pendencias_auditoria after insert or update on public.pendencias
  for each row execute function app.auditar();

create function app.dispensas_antes_gravar()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if (new.veiculo_id, new.semana, new.justificativa) is distinct from (old.veiculo_id, old.semana, old.justificativa) then
      raise exception 'A dispensa não pode ser alterada. Cancele e registre outra.' using errcode = 'P0001';
    end if;
    if old.cancelado and not new.cancelado then
      raise exception 'Dispensa cancelada não pode ser reativada.' using errcode = 'P0001';
    end if;
    if new.cancelado and not old.cancelado and length(btrim(coalesce(new.motivo_alteracao, ''))) < 5 then
      raise exception 'Informe o motivo do cancelamento (mínimo 5 caracteres).' using errcode = 'P0001';
    end if;
  elsif new.cancelado then
    raise exception 'A dispensa não pode ser criada já cancelada.' using errcode = 'P0001';
  end if;
  if new.motivo_alteracao is not null then
    perform set_config('app.justificativa', btrim(new.motivo_alteracao), true);
    new.motivo_alteracao := null;
  end if;
  return new;
end
$$;
create trigger dispensas_antes_gravar before insert or update on public.checklist_dispensas
  for each row execute function app.dispensas_antes_gravar();
create trigger dispensas_versao before update on public.checklist_dispensas
  for each row execute function app.controle_versao();
create trigger dispensas_auditoria after insert or update on public.checklist_dispensas
  for each row execute function app.auditar();

-- respostas: só entram pela função do link; nunca mudam (auditoria pelo checklist)
create function app.respostas_imutaveis()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if (new.checklist_id, new.item_id, new.resposta, new.descricao, new.critico, new.item_descricao)
     is distinct from (old.checklist_id, old.item_id, old.resposta, old.descricao, old.critico, old.item_descricao) then
    raise exception 'As respostas do checklist não podem ser alteradas.' using errcode = 'P0001';
  end if;
  return new;
end
$$;
create trigger respostas_imutaveis before update on public.checklist_respostas
  for each row execute function app.respostas_imutaveis();

-- ---------------------------------------------------------------------
-- Controle semanal (segunda a domingo, horário de Brasília)
-- ---------------------------------------------------------------------
create function public.checklist_semana(p_semana date default null)
returns table (
  veiculo_id uuid, placa text, modelo text, semana date, checklists integer, ultimo_checklist_id uuid,
  ultima_data date, ultimo_motorista text, nao_conformes integer, criticos integer, pendencias_abertas integer,
  dispensa_id uuid, justificativa text, sinaleiro text
)
language sql stable security invoker set search_path = ''
as $$
  with s as (
    select date_trunc('week', coalesce(p_semana, (now() at time zone 'America/Sao_Paulo')::date))::date as ini
  )
  select v.id, v.placa, v.marca || ' ' || v.modelo, s.ini,
         coalesce(c.qtd, 0)::integer, u.id, u.data, m.nome_completo, u.nao_conformes, u.criticos,
         (select count(*) from public.pendencias p
           where p.veiculo_id = v.id and p.status in ('aguardando_analise', 'em_analise', 'em_manutencao'))::integer,
         d.id, d.justificativa,
         case when u.id is null then case when d.id is not null then 'dispensado' else 'cinza' end
              when u.criticos > 0 then 'vermelho'
              when u.nao_conformes > 0 then 'amarelo'
              else 'verde' end
    from s
    cross join public.veiculos v
    left join lateral (
      select count(*) as qtd from public.checklists c
       where c.veiculo_id = v.id and not c.cancelado and c.data between s.ini and s.ini + 6) c on true
    left join lateral (
      select c.* from public.checklists c
       where c.veiculo_id = v.id and not c.cancelado and c.data between s.ini and s.ini + 6
       order by c.data desc, c.numero desc limit 1) u on true
    left join public.motoristas m on m.id = u.motorista_id
    left join public.checklist_dispensas d on d.veiculo_id = v.id and d.semana = s.ini and not d.cancelado
   where v.status <> 'inativo' and v.sujeito_checklist
     -- o controle começa na semana do primeiro checklist do sistema e só conta a placa a partir do seu cadastro
     and s.ini >= (select date_trunc('week', min(c0.data))::date from public.checklists c0)
     and (v.criado_em at time zone 'America/Sao_Paulo')::date <= s.ini + 6
   order by v.placa
$$;

-- ---------------------------------------------------------------------
-- Link do motorista
-- ---------------------------------------------------------------------
-- Dados do formulário: agora inclui os itens do checklist e se a placa tem baú refrigerado
drop function public.link_motorista_dados(text);
create function public.link_motorista_dados(p_codigo text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app.link_valido(p_codigo);
  return jsonb_build_object(
    'motoristas', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'nome', m.nome_completo) order by m.nome_completo)
                              from public.motoristas m where m.ativo), '[]'::jsonb),
    'veiculos', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'placa', v.placa, 'modelo', v.marca || ' ' || v.modelo,
                                                              'combustivel', v.combustivel, 'refrigerado', v.bau_refrigerado,
                                                              'checklist', v.sujeito_checklist) order by v.placa)
                            from public.veiculos v where v.status <> 'inativo'), '[]'::jsonb),
    'itens', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'grupo', i.grupo, 'descricao', i.descricao,
                                                           'critico', i.critico, 'so_refrigerado', i.so_refrigerado) order by i.ordem)
                         from public.checklist_itens i where i.ativo), '[]'::jsonb),
    'max_fotos', (select (valor)::text::integer from public.configuracoes where chave = 'checklist_max_fotos'),
    'hoje', (now() at time zone 'America/Sao_Paulo')::date
  );
end
$$;

-- Conferência usada pela função link-foto antes de gravar qualquer foto (só a chave de serviço chama)
--   p_tipo 'comprovante': link/<codigo_envio>.jpg no bucket comprovantes (abastecimento)
--   p_tipo 'checklist':   link/<codigo_envio>-<n>.jpg no bucket checklists (n de 1 ao máximo de fotos)
create function public.link_conferir_foto(p_codigo text, p_codigo_envio uuid, p_tipo text, p_numero integer default 1)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_limite integer := (select (valor)::text::integer from public.configuracoes where chave = 'link_fotos_por_dia');
  v_max    integer := (select (valor)::text::integer from public.configuracoes where chave = 'checklist_max_fotos');
begin
  perform app.link_valido(p_codigo);
  if p_codigo_envio is null or p_tipo not in ('comprovante', 'checklist') then
    raise exception 'Envio inválido. Recarregue a página.' using errcode = 'P0001';
  end if;
  if p_tipo = 'comprovante' and exists (select 1 from public.abastecimentos where codigo_envio = p_codigo_envio)
     or p_tipo = 'checklist' and exists (select 1 from public.checklists where codigo_envio = p_codigo_envio) then
    raise exception 'Este envio já foi registrado.' using errcode = 'P0001';
  end if;
  if p_tipo = 'checklist' and (p_numero is null or p_numero < 1 or p_numero > v_max) then
    raise exception 'Máximo de % fotos por checklist.', v_max using errcode = 'P0001';
  end if;
  if (select count(*) from storage.objects
       where bucket_id in ('comprovantes', 'checklists') and name like 'link/%'
         and (created_at at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date) >= v_limite then
    raise exception 'Limite de fotos do dia atingido. Fale com o responsável pela frota.' using errcode = 'P0001';
  end if;
  return case p_tipo when 'comprovante' then 'link/' || p_codigo_envio::text || '.jpg'
                     else 'link/' || p_codigo_envio::text || '-' || p_numero::text || '.jpg' end;
end
$$;

-- Registro do checklist pelo motorista (atômico)
--   p_respostas: [{"item_id": "...", "resposta": "conforme|nao_conforme|nao_se_aplica", "descricao": "..."}]
create function public.link_registrar_checklist(
  p_codigo text, p_codigo_envio uuid, p_motorista_id uuid, p_veiculo_id uuid, p_km integer,
  p_respostas jsonb, p_observacoes text, p_fotos text[])
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_hoje      date := (now() at time zone 'America/Sao_Paulo')::date;
  v_limite    integer := (select (valor)::text::integer from public.configuracoes where chave = 'checklist_envios_por_dia');
  v_max_fotos integer := (select (valor)::text::integer from public.configuracoes where chave = 'checklist_max_fotos');
  v_veic      public.veiculos;
  v_id        uuid;
  v_avisos    text[] := '{}';
  v_criticos  text[] := '{}';
  v_nc        integer := 0;
  v_qtd_crit  integer := 0;
  v_pend      uuid;
  v_fotos     text[] := coalesce(p_fotos, '{}');
  r           record;
begin
  perform app.link_valido(p_codigo);
  if p_codigo_envio is null then
    raise exception 'Envio inválido. Recarregue a página.' using errcode = 'P0001';
  end if;
  select id into v_id from public.checklists where codigo_envio = p_codigo_envio;
  if found then
    return jsonb_build_object('id', v_id, 'repetido', true, 'avisos', '[]'::jsonb, 'criticos', '[]'::jsonb);
  end if;

  if not exists (select 1 from public.motoristas where id = p_motorista_id and ativo) then
    raise exception 'Escolha o seu nome na lista.' using errcode = 'P0001';
  end if;
  select * into v_veic from public.veiculos where id = p_veiculo_id and status <> 'inativo';
  if not found then
    raise exception 'Escolha a placa na lista.' using errcode = 'P0001';
  end if;
  if p_km is null or p_km <= 0 or p_km > 9999999 then
    raise exception 'Informe a quilometragem do painel.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_respostas) is distinct from 'array' then
    raise exception 'Responda todos os itens do checklist.' using errcode = 'P0001';
  end if;
  if cardinality(v_fotos) > v_max_fotos then
    raise exception 'Máximo de % fotos por checklist.', v_max_fotos using errcode = 'P0001';
  end if;
  for i in 1 .. cardinality(v_fotos) loop
    if v_fotos[i] is distinct from 'link/' || p_codigo_envio::text || '-' || i::text || '.jpg'
       or not exists (select 1 from storage.objects where bucket_id = 'checklists' and name = v_fotos[i]) then
      raise exception 'Uma das fotos não foi recebida. Tire a foto de novo ou remova-a.' using errcode = 'P0001';
    end if;
  end loop;
  if (select count(*) from public.checklists
       where veiculo_id = p_veiculo_id and (criado_em at time zone 'America/Sao_Paulo')::date = v_hoje) >= v_limite then
    raise exception 'Limite de checklists para esta placa hoje atingido. Fale com o responsável pela frota.' using errcode = 'P0001';
  end if;

  -- respostas: todo item ativo que se aplica à placa precisa de resposta; nada de item desconhecido ou repetido
  create temporary table if not exists _resp (item_id uuid primary key, resposta text, descricao text) on commit drop;
  delete from pg_temp._resp where true;
  begin
    insert into pg_temp._resp (item_id, resposta, descricao)
    select (e ->> 'item_id')::uuid, e ->> 'resposta', left(nullif(btrim(e ->> 'descricao'), ''), 1000)
      from jsonb_array_elements(p_respostas) e;
  exception when unique_violation or invalid_text_representation then
    raise exception 'Respostas inválidas. Recarregue a página.' using errcode = 'P0001';
  end;
  if exists (select 1 from pg_temp._resp r2 left join public.checklist_itens i on i.id = r2.item_id and i.ativo
              where i.id is null or (i.so_refrigerado and not v_veic.bau_refrigerado)) then
    raise exception 'O checklist mudou. Recarregue a página.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.checklist_itens i
              where i.ativo and (not i.so_refrigerado or v_veic.bau_refrigerado)
                and not exists (select 1 from pg_temp._resp r2 where r2.item_id = i.id)) then
    raise exception 'Responda todos os itens do checklist.' using errcode = 'P0001';
  end if;
  if exists (select 1 from pg_temp._resp where resposta is null or resposta not in ('conforme', 'nao_conforme', 'nao_se_aplica')) then
    raise exception 'Responda todos os itens do checklist.' using errcode = 'P0001';
  end if;
  if exists (select 1 from pg_temp._resp where resposta = 'nao_conforme' and length(coalesce(descricao, '')) < 3) then
    raise exception 'Descreva o problema de cada item marcado como Não conforme.' using errcode = 'P0001';
  end if;

  select count(*) filter (where r2.resposta = 'nao_conforme'),
         count(*) filter (where r2.resposta = 'nao_conforme' and i.critico)
    into v_nc, v_qtd_crit
    from pg_temp._resp r2 join public.checklist_itens i on i.id = r2.item_id;

  insert into public.checklists (veiculo_id, motorista_id, data, km, observacoes, fotos, nao_conformes, criticos, codigo_envio)
  values (p_veiculo_id, p_motorista_id, v_hoje, p_km, left(nullif(btrim(p_observacoes), ''), 1000), v_fotos,
          v_nc, v_qtd_crit, p_codigo_envio)
  returning id into v_id;

  for r in select i.id, i.ordem, i.grupo, i.descricao as item, i.critico, r2.resposta, r2.descricao
             from pg_temp._resp r2 join public.checklist_itens i on i.id = r2.item_id order by i.ordem loop
    v_pend := null;
    if r.resposta = 'nao_conforme' then
      update public.pendencias
         set ocorrencias = ocorrencias + 1, ultima_ocorrencia = v_hoje, ultima_descricao = r.descricao,
             critico = critico or r.critico,
             prioridade = case when r.critico then 'critica' else prioridade end
       where veiculo_id = p_veiculo_id and item_id = r.id and status in ('aguardando_analise', 'em_analise', 'em_manutencao')
       returning id into v_pend;
      if v_pend is null then
        insert into public.pendencias (veiculo_id, item_id, item_descricao, critico, prioridade,
                                       primeira_ocorrencia, ultima_ocorrencia, ultima_descricao)
        values (p_veiculo_id, r.id, r.item, r.critico, case when r.critico then 'critica' else 'media' end,
                v_hoje, v_hoje, r.descricao)
        returning id into v_pend;
      end if;
      if r.critico then
        v_criticos := v_criticos || r.item;
      end if;
    end if;
    insert into public.checklist_respostas (checklist_id, item_id, ordem, grupo, item_descricao, critico, resposta, descricao, pendencia_id)
    values (v_id, r.id, r.ordem, r.grupo, r.item, r.critico, r.resposta, r.descricao, v_pend);
  end loop;

  if p_km < v_veic.km_atual then
    v_avisos := v_avisos || format('A quilometragem informada é menor que a última registrada (%s km). O responsável vai conferir.', v_veic.km_atual);
  end if;
  return jsonb_build_object('id', v_id, 'repetido', false, 'avisos', to_jsonb(v_avisos), 'criticos', to_jsonb(v_criticos),
                            'nao_conformes', v_nc);
end
$$;

-- Manutenção aberta a partir de uma pendência do checklist (fica vinculada)
create function public.manutencao_da_pendencia(
  p_pendencia_id uuid, p_categoria text, p_descricao text, p_prioridade text, p_versao integer)
returns public.manutencoes
language plpgsql security definer set search_path = ''
as $$
declare
  p public.pendencias;
  m public.manutencoes;
  v_km integer;
begin
  if not app.tem_perfil('administradora', 'gestor', 'manutencao') then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  select * into p from public.pendencias where id = p_pendencia_id and versao = p_versao for update;
  if not found then
    raise exception 'Esta pendência foi alterada por outra pessoa. Recarregue a página e tente de novo.' using errcode = 'P0002';
  end if;
  if p.status not in ('aguardando_analise', 'em_analise') or p.manutencao_id is not null then
    raise exception 'Esta pendência já tem manutenção ou está encerrada.' using errcode = 'P0001';
  end if;
  select c.km into v_km from public.checklist_respostas r join public.checklists c on c.id = r.checklist_id
   where r.pendencia_id = p.id and not c.cancelado order by c.data desc, c.numero desc limit 1;
  insert into public.manutencoes
    (veiculo_id, data_identificacao, km, tipo, categoria, descricao_problema, origem, prioridade)
  values
    (p.veiculo_id, (now() at time zone 'America/Sao_Paulo')::date, v_km, 'corretiva', coalesce(p_categoria, 'outros'),
     coalesce(nullif(btrim(p_descricao), ''), p.item_descricao || ': ' || coalesce(p.ultima_descricao, 'não conforme no checklist')),
     'checklist', coalesce(p_prioridade, p.prioridade))
  returning * into m;
  update public.pendencias set manutencao_id = m.id, status = 'em_manutencao' where id = p.id;
  return m;
end
$$;

-- ---------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------
alter table public.checklist_itens     enable row level security;
alter table public.checklists          enable row level security;
alter table public.checklist_respostas enable row level security;
alter table public.pendencias          enable row level security;
alter table public.checklist_dispensas enable row level security;

revoke all on public.checklist_itens, public.checklists, public.checklist_respostas, public.pendencias,
              public.checklist_dispensas from anon, authenticated;

grant select on public.checklist_itens, public.checklists, public.checklist_respostas, public.pendencias,
                public.checklist_dispensas to authenticated;
grant insert (ordem, grupo, descricao, critico, so_refrigerado, ativo) on public.checklist_itens to authenticated;
grant update (ordem, grupo, descricao, critico, so_refrigerado, ativo, motivo_alteracao) on public.checklist_itens to authenticated;
grant update (cancelado, motivo_alteracao) on public.checklists to authenticated;
grant update (status, prioridade, manutencao_id, resolucao, motivo_alteracao) on public.pendencias to authenticated;
grant insert (veiculo_id, semana, justificativa) on public.checklist_dispensas to authenticated;
grant update (cancelado, motivo_alteracao) on public.checklist_dispensas to authenticated;

-- itens: todos do painel consultam; só a gestão muda
create policy itens_ver on public.checklist_itens for select to authenticated
  using (app.tem_perfil('administradora', 'gestor', 'manutencao'));
create policy itens_incluir on public.checklist_itens for insert to authenticated
  with check (app.tem_perfil('administradora', 'gestor'));
create policy itens_editar on public.checklist_itens for update to authenticated
  using (app.tem_perfil('administradora', 'gestor')) with check (app.tem_perfil('administradora', 'gestor'));
-- checklists e respostas: gestão e manutenção consultam; só a gestão cancela
create policy checklists_ver on public.checklists for select to authenticated
  using (app.tem_perfil('administradora', 'gestor', 'manutencao'));
create policy checklists_cancelar on public.checklists for update to authenticated
  using (app.tem_perfil('administradora', 'gestor')) with check (app.tem_perfil('administradora', 'gestor'));
create policy respostas_ver on public.checklist_respostas for select to authenticated
  using (app.tem_perfil('administradora', 'gestor', 'manutencao'));
-- pendências: gestão e manutenção tratam
create policy pendencias_ver on public.pendencias for select to authenticated
  using (app.tem_perfil('administradora', 'gestor', 'manutencao'));
create policy pendencias_editar on public.pendencias for update to authenticated
  using (app.tem_perfil('administradora', 'gestor', 'manutencao'))
  with check (app.tem_perfil('administradora', 'gestor', 'manutencao'));
-- dispensas: só a gestão
create policy dispensas_ver on public.checklist_dispensas for select to authenticated
  using (app.tem_perfil('administradora', 'gestor', 'manutencao'));
create policy dispensas_incluir on public.checklist_dispensas for insert to authenticated
  with check (app.tem_perfil('administradora', 'gestor'));
create policy dispensas_editar on public.checklist_dispensas for update to authenticated
  using (app.tem_perfil('administradora', 'gestor')) with check (app.tem_perfil('administradora', 'gestor'));

-- fotos do checklist: gestão e manutenção veem; ninguém do painel grava (só a função link-foto)
create policy checklists_fotos_ver on storage.objects for select to authenticated
  using (bucket_id = 'checklists' and app.tem_perfil('administradora', 'gestor', 'manutencao'));

revoke all on function public.checklist_semana(date) from public, anon, authenticated;
grant execute on function public.checklist_semana(date) to authenticated;
revoke all on function public.link_motorista_dados(text) from public, anon, authenticated;
grant execute on function public.link_motorista_dados(text) to anon, authenticated;
revoke all on function public.link_conferir_foto(text, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.link_conferir_foto(text, uuid, text, integer) to service_role;
revoke all on function public.link_registrar_checklist(text, uuid, uuid, uuid, integer, jsonb, text, text[]) from public, anon, authenticated;
grant execute on function public.link_registrar_checklist(text, uuid, uuid, uuid, integer, jsonb, text, text[]) to anon, authenticated;
revoke all on function public.manutencao_da_pendencia(uuid, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.manutencao_da_pendencia(uuid, text, text, text, integer) to authenticated;
revoke execute on all functions in schema app from public;
