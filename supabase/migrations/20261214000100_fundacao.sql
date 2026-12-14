-- =====================================================================
-- NUZDA FROTAS — Fase 1: fundação
-- Usuários e perfis, veículos, metas de consumo, motoristas, configurações
-- e auditoria. Regras de segurança ficam no banco (RLS + funções).
-- Banco exclusivo do NUZDA FROTAS: não referencia nenhum outro sistema.
-- =====================================================================

create schema if not exists app;
grant usage on schema app to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
create type public.perfil_usuario as enum ('administradora', 'gestor', 'manutencao');
create type public.status_veiculo as enum ('disponivel', 'em_manutencao', 'indisponivel', 'inativo');

-- ---------------------------------------------------------------------
-- Usuários do sistema (ligados ao Supabase Auth)
-- ---------------------------------------------------------------------
create table public.usuarios (
  id            uuid primary key references auth.users (id) on delete restrict,
  nome          text not null check (length(btrim(nome)) between 2 and 120),
  email         text not null,
  perfil        public.perfil_usuario not null,
  ativo         boolean not null default true,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  versao        integer not null default 1
);
comment on table public.usuarios is 'Usuários com acesso ao painel. Motoristas não têm login (usam o link do checklist).';

-- ---------------------------------------------------------------------
-- Funções auxiliares de permissão
-- ---------------------------------------------------------------------
create function app.perfil_atual()
returns public.perfil_usuario
language sql stable security definer set search_path = ''
as $$
  select u.perfil from public.usuarios u where u.id = auth.uid() and u.ativo
$$;

create function app.tem_perfil(variadic perfis public.perfil_usuario[])
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(app.perfil_atual() = any (perfis), false)
$$;

revoke execute on all functions in schema app from public;
grant execute on function app.perfil_atual() to authenticated, service_role;
grant execute on function app.tem_perfil(public.perfil_usuario[]) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- Auditoria (histórico de alterações relevantes)
-- ---------------------------------------------------------------------
create table public.auditoria (
  id            bigint generated always as identity primary key,
  tabela        text not null,
  registro_id   text not null,
  acao          text not null check (acao in ('INSERT', 'UPDATE', 'DELETE')),
  usuario_id    uuid,
  em            timestamptz not null default now(),
  antes         jsonb,
  depois        jsonb,
  justificativa text
);
create index auditoria_registro_idx on public.auditoria (tabela, registro_id, em desc);
comment on table public.auditoria is 'Gravada só por gatilho. Em alterações guarda apenas os campos que mudaram.';

create function app.auditar()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_antes  jsonb;
  v_depois jsonb;
  v_id     text;
  v_just   text := nullif(current_setting('app.justificativa', true), '');
begin
  if tg_op = 'INSERT' then
    v_depois := to_jsonb(new);
    v_id := v_depois ->> 'id';
  elsif tg_op = 'DELETE' then
    v_antes := to_jsonb(old);
    v_id := v_antes ->> 'id';
  else
    select jsonb_object_agg(n.key, o.value), jsonb_object_agg(n.key, n.value)
      into v_antes, v_depois
      from jsonb_each(to_jsonb(new)) n
      join jsonb_each(to_jsonb(old)) o using (key)
     where n.value is distinct from o.value
       and n.key not in ('atualizado_em', 'versao');
    if v_depois is null then
      return new;  -- nada mudou de fato
    end if;
    v_id := to_jsonb(new) ->> 'id';
  end if;

  insert into public.auditoria (tabela, registro_id, acao, usuario_id, antes, depois, justificativa)
  values (tg_table_name, v_id, tg_op, auth.uid(), v_antes, v_depois, v_just);

  return coalesce(new, old);
end
$$;

-- Atualiza "atualizado_em" e "versao" (controle de alterações simultâneas)
create function app.controle_versao()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.atualizado_em := now();
  new.versao := old.versao + 1;
  return new;
end
$$;

-- ---------------------------------------------------------------------
-- Veículos
-- ---------------------------------------------------------------------
create table public.veiculos (
  id                               uuid primary key default gen_random_uuid(),
  placa                            text not null unique
                                   check (placa ~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$'),
  marca                            text not null check (length(btrim(marca)) between 1 and 60),
  modelo                           text not null check (length(btrim(modelo)) between 1 and 80),
  ano_fabricacao                   integer check (ano_fabricacao between 1950 and 2100),
  ano_modelo                       integer check (ano_modelo between 1950 and 2101),
  tipo_veiculo                     text not null check (length(btrim(tipo_veiculo)) between 1 and 40),
  combustivel                      text not null check (combustivel in
                                     ('diesel_s10', 'diesel_s500', 'gasolina', 'etanol', 'flex', 'gnv', 'outro')),
  renavam                          text unique check (renavam ~ '^[0-9]{9,11}$'),
  chassi                           text unique check (chassi ~ '^[A-HJ-NPR-Z0-9]{17}$'),
  km_atual                         integer not null default 0 check (km_atual between 0 and 9999999),
  data_aquisicao                   date,
  capacidade_carga_kg              numeric(10, 2) check (capacidade_carga_kg >= 0),
  capacidade_tanque_l              numeric(8, 2) check (capacidade_tanque_l > 0),
  tipo_carroceria                  text check (length(tipo_carroceria) <= 60),
  bau_refrigerado                  boolean not null default false,
  refrigeracao_consome_combustivel boolean not null default false,
  alimentacao_refrigeracao         text check (length(alimentacao_refrigeracao) <= 60),
  motorista_habitual_id            uuid,
  sujeito_checklist                boolean not null default true,
  observacoes                      text check (length(observacoes) <= 2000),
  caracteristicas_operacionais     text check (length(caracteristicas_operacionais) <= 2000),
  status                           public.status_veiculo not null default 'disponivel',
  criado_em                        timestamptz not null default now(),
  criado_por                       uuid default auth.uid(),
  atualizado_em                    timestamptz not null default now(),
  versao                           integer not null default 1,
  constraint veiculos_anos_ck check (
    ano_modelo is null or ano_fabricacao is null or ano_modelo between ano_fabricacao and ano_fabricacao + 1)
);
create index veiculos_status_idx on public.veiculos (status);
comment on column public.veiculos.placa is 'Padronizada sem traço, maiúscula (AAA9999 ou Mercosul AAA9A99).';

-- Padroniza placa, RENAVAM e chassi; protege quilometragem e inativação
create function app.veiculos_antes_gravar()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.placa := upper(regexp_replace(coalesce(new.placa, ''), '[^A-Za-z0-9]', '', 'g'));
  new.renavam := nullif(regexp_replace(coalesce(new.renavam, ''), '[^0-9]', '', 'g'), '');
  new.chassi := nullif(upper(regexp_replace(coalesce(new.chassi, ''), '[^A-Za-z0-9]', '', 'g')), '');
  new.marca := btrim(new.marca);
  new.modelo := btrim(new.modelo);

  if tg_op = 'UPDATE' then
    if new.km_atual < old.km_atual and current_setting('app.ajuste_km', true) is distinct from 'sim' then
      raise exception 'A quilometragem não pode ser reduzida (atual: % km). Use o ajuste autorizado com justificativa.',
        old.km_atual using errcode = 'P0001';
    end if;
    if (new.status = 'inativo') is distinct from (old.status = 'inativo')
       and length(coalesce(current_setting('app.justificativa', true), '')) < 5 then
      raise exception 'Inativar ou reativar um veículo exige justificativa.' using errcode = 'P0001';
    end if;
    if new.placa <> old.placa and length(coalesce(current_setting('app.justificativa', true), '')) < 5 then
      raise exception 'A placa não pode ser alterada diretamente. Use a correção autorizada com justificativa.'
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end
$$;

create trigger veiculos_antes_gravar before insert or update on public.veiculos
  for each row execute function app.veiculos_antes_gravar();
create trigger veiculos_versao before update on public.veiculos
  for each row execute function app.controle_versao();
create trigger veiculos_auditoria after insert or update or delete on public.veiculos
  for each row execute function app.auditar();

-- ---------------------------------------------------------------------
-- Metas de consumo por veículo (com histórico de vigência)
-- ---------------------------------------------------------------------
create table public.veiculo_metas_consumo (
  id                 uuid primary key default gen_random_uuid(),
  veiculo_id         uuid not null references public.veiculos (id) on delete restrict,
  media_esperada_kml numeric(6, 2) not null check (media_esperada_kml > 0 and media_esperada_kml < 100),
  media_minima_kml   numeric(6, 2) check (media_minima_kml > 0),
  tolerancia_pct     numeric(5, 2) not null default 10 check (tolerancia_pct between 0 and 100),
  km_referencia      integer check (km_referencia >= 0),
  vigente_desde      timestamptz not null default now(),
  vigente_ate        timestamptz,
  observacoes        text check (length(observacoes) <= 1000),
  criado_em          timestamptz not null default now(),
  criado_por         uuid default auth.uid(),
  constraint metas_minima_ck check (media_minima_kml is null or media_minima_kml <= media_esperada_kml),
  constraint metas_periodo_ck check (vigente_ate is null or vigente_ate >= vigente_desde)
);
create unique index metas_vigente_unica on public.veiculo_metas_consumo (veiculo_id) where vigente_ate is null;
create index metas_veiculo_idx on public.veiculo_metas_consumo (veiculo_id, vigente_desde desc);
create trigger metas_auditoria after insert or update or delete on public.veiculo_metas_consumo
  for each row execute function app.auditar();
comment on table public.veiculo_metas_consumo is 'Metas não são editadas: uma nova meta encerra a anterior, preservando análises antigas.';

-- ---------------------------------------------------------------------
-- Motoristas
-- ---------------------------------------------------------------------
create table public.motoristas (
  id                  uuid primary key default gen_random_uuid(),
  nome_completo       text not null check (length(nome_completo) between 3 and 120),
  telefone            text check (telefone ~ '^[0-9]{10,11}$'),
  email               text check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  cnh_numero          text unique check (cnh_numero ~ '^[0-9]{11}$'),
  cnh_categoria       text check (cnh_categoria in ('A', 'B', 'C', 'D', 'E', 'AB', 'AC', 'AD', 'AE')),
  cnh_validade        date,
  veiculo_habitual_id uuid references public.veiculos (id) on delete restrict,
  observacoes         text check (length(observacoes) <= 2000),
  ativo               boolean not null default true,
  criado_em           timestamptz not null default now(),
  criado_por          uuid default auth.uid(),
  atualizado_em       timestamptz not null default now(),
  versao              integer not null default 1
);
create unique index motoristas_nome_unico on public.motoristas (lower(nome_completo));
create index motoristas_cnh_validade_idx on public.motoristas (cnh_validade) where ativo;

alter table public.veiculos
  add constraint veiculos_motorista_habitual_fk
  foreign key (motorista_habitual_id) references public.motoristas (id) on delete restrict;

create function app.motoristas_antes_gravar()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.nome_completo := regexp_replace(btrim(new.nome_completo), '\s+', ' ', 'g');
  new.telefone := nullif(regexp_replace(coalesce(new.telefone, ''), '[^0-9]', '', 'g'), '');
  new.cnh_numero := nullif(regexp_replace(coalesce(new.cnh_numero, ''), '[^0-9]', '', 'g'), '');
  new.email := nullif(lower(btrim(coalesce(new.email, ''))), '');
  new.cnh_categoria := nullif(upper(btrim(coalesce(new.cnh_categoria, ''))), '');
  if tg_op = 'UPDATE' and new.ativo is distinct from old.ativo
     and length(coalesce(current_setting('app.justificativa', true), '')) < 5 then
    raise exception 'Inativar ou reativar um motorista exige justificativa.' using errcode = 'P0001';
  end if;
  return new;
end
$$;

create trigger motoristas_antes_gravar before insert or update on public.motoristas
  for each row execute function app.motoristas_antes_gravar();
create trigger motoristas_versao before update on public.motoristas
  for each row execute function app.controle_versao();
create trigger motoristas_auditoria after insert or update or delete on public.motoristas
  for each row execute function app.auditar();

-- Contato básico dos motoristas para o perfil de manutenção (sem CNH)
create view public.motoristas_contato
with (security_barrier = true)
as
  select m.id, m.nome_completo, m.telefone, m.ativo
    from public.motoristas m
   where app.perfil_atual() is not null;

-- ---------------------------------------------------------------------
-- Usuários: gatilhos
-- ---------------------------------------------------------------------
create function app.usuarios_antes_gravar()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.nome := btrim(new.nome);
  if tg_op = 'UPDATE' then
    new.email := old.email;  -- e-mail é o do login; não muda por aqui
    if new.id = auth.uid() and (new.perfil <> 'administradora' or not new.ativo) and old.perfil = 'administradora' then
      raise exception 'Você não pode retirar o seu próprio acesso de administradora.' using errcode = 'P0001';
    end if;
    if old.perfil = 'administradora' and old.ativo and (new.perfil <> 'administradora' or not new.ativo)
       and not exists (select 1 from public.usuarios u
                        where u.perfil = 'administradora' and u.ativo and u.id <> old.id) then
      raise exception 'O sistema precisa de pelo menos uma administradora ativa.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end
$$;

create trigger usuarios_antes_gravar before insert or update on public.usuarios
  for each row execute function app.usuarios_antes_gravar();
create trigger usuarios_versao before update on public.usuarios
  for each row execute function app.controle_versao();
create trigger usuarios_auditoria after insert or update or delete on public.usuarios
  for each row execute function app.auditar();

-- Novo login criado no Supabase Auth:
--  * o primeiro usuário do sistema vira administradora;
--  * os demais recebem o perfil definido pela administradora (app_metadata.perfil,
--    que só pode ser gravado com a chave de serviço). Sem perfil = sem acesso.
-- O Auth grava o app_metadata logo após criar o login, por isso o gatilho também
-- observa a atualização desse campo (só cria o usuário se ainda não existir).
create function app.novo_usuario_auth()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_perfil public.perfil_usuario;
  v_nome   text;
begin
  if exists (select 1 from public.usuarios where id = new.id) then
    return new;
  end if;

  if tg_op = 'INSERT' and not exists (select 1 from public.usuarios) then
    v_perfil := 'administradora';
  else
    begin
      v_perfil := nullif(new.raw_app_meta_data ->> 'perfil', '')::public.perfil_usuario;
    exception when invalid_text_representation then
      v_perfil := null;
    end;
  end if;

  if v_perfil is null then
    return new;
  end if;

  v_nome := coalesce(nullif(btrim(new.raw_user_meta_data ->> 'nome'), ''), split_part(new.email, '@', 1));
  insert into public.usuarios (id, nome, email, perfil) values (new.id, v_nome, coalesce(new.email, ''), v_perfil);
  return new;
end
$$;

create trigger nuzda_frotas_novo_usuario after insert or update of raw_app_meta_data on auth.users
  for each row execute function app.novo_usuario_auth();

-- ---------------------------------------------------------------------
-- Configurações (parâmetros ajustáveis pela administradora)
-- ---------------------------------------------------------------------
create table public.configuracoes (
  chave          text primary key check (chave ~ '^[a-z0-9_]+$'),
  valor          jsonb not null,
  descricao      text not null,
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid default auth.uid()
);

create function app.configuracoes_antes_gravar()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.atualizado_em := now();
  new.atualizado_por := auth.uid();
  if jsonb_typeof(new.valor) is distinct from jsonb_typeof(old.valor) then
    raise exception 'O valor da configuração "%" deve continuar do mesmo tipo.', old.chave using errcode = 'P0001';
  end if;
  if jsonb_typeof(new.valor) = 'number' and (new.valor)::numeric < 0 then
    raise exception 'O valor da configuração "%" não pode ser negativo.', old.chave using errcode = 'P0001';
  end if;
  return new;
end
$$;
create trigger configuracoes_antes_gravar before update on public.configuracoes
  for each row execute function app.configuracoes_antes_gravar();
create trigger configuracoes_auditoria after update on public.configuracoes
  for each row execute function app.auditar();

-- auditar() usa a coluna "id"; configuracoes usa "chave"
create or replace function app.auditar()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_antes  jsonb;
  v_depois jsonb;
  v_reg    jsonb := to_jsonb(coalesce(new, old));
  v_id     text := coalesce(v_reg ->> 'id', v_reg ->> 'chave');
  v_just   text := nullif(current_setting('app.justificativa', true), '');
begin
  if tg_op = 'INSERT' then
    v_depois := to_jsonb(new);
  elsif tg_op = 'DELETE' then
    v_antes := to_jsonb(old);
  else
    select jsonb_object_agg(n.key, o.value), jsonb_object_agg(n.key, n.value)
      into v_antes, v_depois
      from jsonb_each(to_jsonb(new)) n
      join jsonb_each(to_jsonb(old)) o using (key)
     where n.value is distinct from o.value
       and n.key not in ('atualizado_em', 'versao', 'atualizado_por');
    if v_depois is null then
      return new;
    end if;
  end if;

  insert into public.auditoria (tabela, registro_id, acao, usuario_id, antes, depois, justificativa)
  values (tg_table_name, v_id, tg_op, auth.uid(), v_antes, v_depois, v_just);

  return coalesce(new, old);
end
$$;

insert into public.configuracoes (chave, valor, descricao) values
  ('cnh_alerta_dias',            '30',   'Dias de antecedência para alertar o vencimento da CNH'),
  ('oleo_alerta_km',             '1000', 'Quilômetros de antecedência para alertar a troca de óleo'),
  ('oleo_alerta_dias',           '15',   'Dias de antecedência para alertar a troca de óleo'),
  ('seguro_alerta_amarelo_dias', '30',   'Seguro: a partir de quantos dias antes do vencimento fica amarelo'),
  ('seguro_alerta_laranja_dias', '15',   'Seguro: a partir de quantos dias antes do vencimento fica laranja'),
  ('consumo_tolerancia_pct',     '10',   'Tolerância padrão de consumo excedente (%) para novos veículos'),
  ('checklist_max_fotos',        '3',    'Máximo de fotos por checklist'),
  ('checklist_foto_kb',          '150',  'Tamanho preferencial de cada foto do checklist (KB)'),
  ('capacidade_banco_mb',        '500',  'Limite do banco no plano atual (MB) para os alertas de 70/80/90%'),
  ('capacidade_arquivos_mb',     '1024', 'Limite de arquivos no plano atual (MB) para os alertas de 70/80/90%');

-- ---------------------------------------------------------------------
-- Funções chamadas pelas telas (regras críticas no banco)
-- ---------------------------------------------------------------------

-- Inativar / reativar / mudar status do veículo, com justificativa
create function public.alterar_status_veiculo(
  p_veiculo_id uuid, p_status public.status_veiculo, p_justificativa text, p_versao integer)
returns public.veiculos
language plpgsql security definer set search_path = ''
as $$
declare
  v public.veiculos;
begin
  if not app.tem_perfil('administradora', 'gestor') then
    raise exception 'Sem permissão para alterar o status de veículos.' using errcode = '42501';
  end if;
  perform set_config('app.justificativa', coalesce(btrim(p_justificativa), ''), true);
  update public.veiculos set status = p_status
   where id = p_veiculo_id and versao = p_versao
  returning * into v;
  if not found then
    raise exception 'Este veículo foi alterado por outra pessoa. Recarregue a página e tente de novo.'
      using errcode = 'P0002';
  end if;
  perform set_config('app.justificativa', '', true);
  perform set_config('app.ajuste_km', '', true);
  return v;
end
$$;

-- Ajuste autorizado de quilometragem (ex.: troca de hodômetro), com justificativa
create function public.ajustar_km_veiculo(
  p_veiculo_id uuid, p_km integer, p_justificativa text, p_versao integer)
returns public.veiculos
language plpgsql security definer set search_path = ''
as $$
declare
  v public.veiculos;
begin
  if not app.tem_perfil('administradora', 'gestor') then
    raise exception 'Sem permissão para ajustar a quilometragem.' using errcode = '42501';
  end if;
  if length(coalesce(btrim(p_justificativa), '')) < 5 then
    raise exception 'Informe a justificativa do ajuste de quilometragem.' using errcode = 'P0001';
  end if;
  perform set_config('app.justificativa', btrim(p_justificativa), true);
  perform set_config('app.ajuste_km', 'sim', true);
  update public.veiculos set km_atual = p_km
   where id = p_veiculo_id and versao = p_versao
  returning * into v;
  if not found then
    raise exception 'Este veículo foi alterado por outra pessoa. Recarregue a página e tente de novo.'
      using errcode = 'P0002';
  end if;
  perform set_config('app.justificativa', '', true);
  perform set_config('app.ajuste_km', '', true);
  return v;
end
$$;

-- Correção autorizada de placa
create function public.corrigir_placa_veiculo(
  p_veiculo_id uuid, p_placa text, p_justificativa text, p_versao integer)
returns public.veiculos
language plpgsql security definer set search_path = ''
as $$
declare
  v public.veiculos;
begin
  if not app.tem_perfil('administradora', 'gestor') then
    raise exception 'Sem permissão para corrigir a placa.' using errcode = '42501';
  end if;
  if length(coalesce(btrim(p_justificativa), '')) < 5 then
    raise exception 'Informe a justificativa da correção da placa.' using errcode = 'P0001';
  end if;
  perform set_config('app.justificativa', btrim(p_justificativa), true);
  update public.veiculos set placa = p_placa
   where id = p_veiculo_id and versao = p_versao
  returning * into v;
  if not found then
    raise exception 'Este veículo foi alterado por outra pessoa. Recarregue a página e tente de novo.'
      using errcode = 'P0002';
  end if;
  perform set_config('app.justificativa', '', true);
  perform set_config('app.ajuste_km', '', true);
  return v;
end
$$;

-- Inativar / reativar motorista, com justificativa
create function public.alterar_ativo_motorista(
  p_motorista_id uuid, p_ativo boolean, p_justificativa text, p_versao integer)
returns public.motoristas
language plpgsql security definer set search_path = ''
as $$
declare
  m public.motoristas;
begin
  if not app.tem_perfil('administradora', 'gestor') then
    raise exception 'Sem permissão para alterar motoristas.' using errcode = '42501';
  end if;
  perform set_config('app.justificativa', coalesce(btrim(p_justificativa), ''), true);
  update public.motoristas set ativo = p_ativo
   where id = p_motorista_id and versao = p_versao
  returning * into m;
  if not found then
    raise exception 'Este motorista foi alterado por outra pessoa. Recarregue a página e tente de novo.'
      using errcode = 'P0002';
  end if;
  perform set_config('app.justificativa', '', true);
  return m;
end
$$;

-- Nova meta de consumo: encerra a vigente e cria a nova numa única transação
create function public.definir_meta_consumo(
  p_veiculo_id uuid,
  p_media_esperada_kml numeric,
  p_media_minima_kml numeric,
  p_tolerancia_pct numeric,
  p_km_referencia integer,
  p_observacoes text)
returns public.veiculo_metas_consumo
language plpgsql security definer set search_path = ''
as $$
declare
  v_agora timestamptz := clock_timestamp();
  m public.veiculo_metas_consumo;
begin
  if not app.tem_perfil('administradora', 'gestor') then
    raise exception 'Sem permissão para alterar metas de consumo.' using errcode = '42501';
  end if;
  perform 1 from public.veiculos where id = p_veiculo_id for update;
  if not found then
    raise exception 'Veículo não encontrado.' using errcode = 'P0002';
  end if;

  update public.veiculo_metas_consumo set vigente_ate = v_agora
   where veiculo_id = p_veiculo_id and vigente_ate is null;

  insert into public.veiculo_metas_consumo
    (veiculo_id, media_esperada_kml, media_minima_kml, tolerancia_pct, km_referencia, vigente_desde, observacoes)
  values
    (p_veiculo_id, p_media_esperada_kml, p_media_minima_kml, coalesce(p_tolerancia_pct, 10),
     p_km_referencia, v_agora, nullif(btrim(p_observacoes), ''))
  returning * into m;
  return m;
end
$$;

-- Uso de armazenamento (banco e arquivos), para os alertas de capacidade
create function public.uso_armazenamento()
returns table (banco_bytes bigint, arquivos_bytes bigint, banco_limite_bytes bigint, arquivos_limite_bytes bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_arquivos bigint := 0;
begin
  if not app.tem_perfil('administradora', 'gestor') then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  if to_regclass('storage.objects') is not null then
    execute 'select coalesce(sum((metadata ->> ''size'')::bigint), 0) from storage.objects' into v_arquivos;
  end if;
  return query
  select pg_database_size(current_database()),
         v_arquivos,
         ((select (valor)::text::bigint from public.configuracoes where chave = 'capacidade_banco_mb') * 1024 * 1024),
         ((select (valor)::text::bigint from public.configuracoes where chave = 'capacidade_arquivos_mb') * 1024 * 1024);
end
$$;

-- ---------------------------------------------------------------------
-- Permissões: nada é liberado por padrão; só o que está abaixo
-- ---------------------------------------------------------------------
alter table public.usuarios              enable row level security;
alter table public.veiculos              enable row level security;
alter table public.veiculo_metas_consumo enable row level security;
alter table public.motoristas            enable row level security;
alter table public.configuracoes         enable row level security;
alter table public.auditoria             enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

-- usuarios
grant select on public.usuarios to authenticated;
grant update (nome, perfil, ativo) on public.usuarios to authenticated;
create policy usuarios_ver on public.usuarios for select to authenticated
  using (id = auth.uid() or app.tem_perfil('administradora'));
create policy usuarios_editar on public.usuarios for update to authenticated
  using (app.tem_perfil('administradora')) with check (app.tem_perfil('administradora'));

-- veiculos (sem exclusão: apenas inativação)
grant select, insert, update on public.veiculos to authenticated;
create policy veiculos_ver on public.veiculos for select to authenticated
  using (app.tem_perfil('administradora', 'gestor', 'manutencao'));
create policy veiculos_incluir on public.veiculos for insert to authenticated
  with check (app.tem_perfil('administradora', 'gestor'));
create policy veiculos_editar on public.veiculos for update to authenticated
  using (app.tem_perfil('administradora', 'gestor')) with check (app.tem_perfil('administradora', 'gestor'));

-- metas (gravação só pela função definir_meta_consumo)
grant select on public.veiculo_metas_consumo to authenticated;
create policy metas_ver on public.veiculo_metas_consumo for select to authenticated
  using (app.tem_perfil('administradora', 'gestor', 'manutencao'));

-- motoristas
grant select, insert, update on public.motoristas to authenticated;
create policy motoristas_ver on public.motoristas for select to authenticated
  using (app.tem_perfil('administradora', 'gestor'));
create policy motoristas_incluir on public.motoristas for insert to authenticated
  with check (app.tem_perfil('administradora', 'gestor'));
create policy motoristas_editar on public.motoristas for update to authenticated
  using (app.tem_perfil('administradora', 'gestor')) with check (app.tem_perfil('administradora', 'gestor'));
grant select on public.motoristas_contato to authenticated;

-- configuracoes
grant select on public.configuracoes to authenticated;
grant update (valor) on public.configuracoes to authenticated;
create policy configuracoes_ver on public.configuracoes for select to authenticated
  using (app.perfil_atual() is not null);
create policy configuracoes_editar on public.configuracoes for update to authenticated
  using (app.tem_perfil('administradora')) with check (app.tem_perfil('administradora'));

-- auditoria (somente leitura, só administradora)
grant select on public.auditoria to authenticated;
create policy auditoria_ver on public.auditoria for select to authenticated
  using (app.tem_perfil('administradora'));

-- funções chamadas pelas telas
grant execute on function public.alterar_status_veiculo(uuid, public.status_veiculo, text, integer) to authenticated;
grant execute on function public.ajustar_km_veiculo(uuid, integer, text, integer) to authenticated;
grant execute on function public.corrigir_placa_veiculo(uuid, text, text, integer) to authenticated;
grant execute on function public.alterar_ativo_motorista(uuid, boolean, text, integer) to authenticated;
grant execute on function public.definir_meta_consumo(uuid, numeric, numeric, numeric, integer, text) to authenticated;
grant execute on function public.uso_armazenamento() to authenticated;
