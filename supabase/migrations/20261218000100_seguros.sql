-- Fase 4: Seguros — apólices, veículos vinculados, coberturas e franquias, parcelas,
-- arquivos (PDF) com conferência, propostas de renovação e situação de vencimento.
-- Só administradora e gestor. Nada é apagado: cancelar/remover exige motivo e fica na auditoria.

-- ---------------------------------------------------------------------
-- Armazenamento: bucket privado "seguros" (a/<uuid>.pdf = apólices, p/<uuid>.pdf = propostas)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('seguros', 'seguros', false, 10485760, array['application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy seguros_arquivos_ver on storage.objects for select to authenticated
  using (bucket_id = 'seguros' and app.tem_perfil('administradora', 'gestor'));
create policy seguros_arquivos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'seguros' and name ~ '^[ap]/[0-9a-f-]{36}\.pdf$'
              and app.tem_perfil('administradora', 'gestor'));

-- Coberturas padronizadas (a mesma lista para apólice e proposta)
create function app.cobertura_valida(p text)
returns boolean
language sql immutable set search_path = ''
as $$
  select p in ('casco', 'colisao', 'incendio', 'roubo_furto', 'danos_materiais', 'danos_corporais', 'danos_morais',
               'vidros', 'assistencia_24h', 'guincho', 'carroceria', 'bau', 'refrigeracao', 'app', 'outra')
$$;

-- ---------------------------------------------------------------------
-- Apólices
-- ---------------------------------------------------------------------
create table public.apolices (
  id                 uuid primary key default gen_random_uuid(),
  numero             text not null check (length(btrim(numero)) between 1 and 60),
  tipo               text not null default 'veicular' check (tipo in ('veicular', 'carga', 'outro')),
  seguradora         text not null check (length(btrim(seguradora)) between 2 and 120),
  corretora          text check (length(corretora) <= 120),
  corretora_contato  text check (length(corretora_contato) <= 200),
  vigencia_inicio    date not null,
  vigencia_fim       date not null,
  premio_total       numeric(12, 2) not null check (premio_total >= 0),
  forma_pagamento    text check (forma_pagamento in ('boleto', 'cartao', 'debito', 'pix', 'transferencia', 'outro')),
  parcelas           integer not null default 1 check (parcelas between 1 and 24),
  primeiro_vencimento date,
  valor_segurado     numeric(14, 2) check (valor_segurado >= 0),
  observacoes        text check (length(observacoes) <= 2000),
  status             text not null default 'vigente' check (status in ('vigente', 'renovada', 'cancelada')),
  apolice_anterior_id uuid references public.apolices (id) on delete restrict,
  motivo_alteracao   text check (length(motivo_alteracao) <= 500),
  criado_em          timestamptz not null default now(),
  criado_por         uuid default auth.uid(),
  atualizado_em      timestamptz not null default now(),
  versao             integer not null default 1,
  check (vigencia_fim > vigencia_inicio)
);
create unique index apolices_numero_unico on public.apolices (lower(btrim(seguradora)), btrim(numero)) where status = 'vigente';
create index apolices_vigencia_idx on public.apolices (vigencia_fim) where status = 'vigente';
comment on column public.apolices.premio_total is 'Prêmio total contratado. Entra nas despesas só o que foi pago (apolice_parcelas), nunca o total.';

create function app.apolices_antes_gravar()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.numero := btrim(new.numero);
  new.seguradora := btrim(new.seguradora);
  new.corretora := nullif(btrim(coalesce(new.corretora, '')), '');
  new.corretora_contato := nullif(btrim(coalesce(new.corretora_contato, '')), '');
  new.observacoes := nullif(btrim(coalesce(new.observacoes, '')), '');
  if tg_op = 'UPDATE' then
    if old.status = 'cancelada' then
      raise exception 'Apólice cancelada não pode ser alterada.' using errcode = 'P0001';
    end if;
    if new.status = 'cancelada' and length(btrim(coalesce(new.motivo_alteracao, ''))) < 5 then
      raise exception 'Informe o motivo para cancelar a apólice (mínimo 5 caracteres).' using errcode = 'P0001';
    end if;
    if new.status = 'renovada' and old.status <> 'renovada' and current_setting('app.renovando', true) is distinct from 'sim' then
      raise exception 'Para renovar, use "Renovar apólice".' using errcode = 'P0001';
    end if;
    if old.status = 'renovada' and new.status = 'vigente' then
      raise exception 'Apólice renovada não volta a ficar vigente.' using errcode = 'P0001';
    end if;
    if new.apolice_anterior_id is distinct from old.apolice_anterior_id then
      raise exception 'O vínculo com a apólice anterior não pode ser trocado.' using errcode = 'P0001';
    end if;
  elsif new.status <> 'vigente' and new.apolice_anterior_id is null then
    raise exception 'A apólice nova começa vigente.' using errcode = 'P0001';
  end if;
  if new.motivo_alteracao is not null then
    perform set_config('app.justificativa', btrim(new.motivo_alteracao), true);
    new.motivo_alteracao := null;
  end if;
  return new;
end
$$;
create trigger apolices_antes_gravar before insert or update on public.apolices
  for each row execute function app.apolices_antes_gravar();
create trigger apolices_versao before update on public.apolices
  for each row execute function app.controle_versao();
create trigger apolices_auditoria after insert or update on public.apolices
  for each row execute function app.auditar();

-- ---------------------------------------------------------------------
-- Parcelas: o prêmio é dividido em parcelas; despesa = parcela paga
-- ---------------------------------------------------------------------
create table public.apolice_parcelas (
  id               uuid primary key default gen_random_uuid(),
  apolice_id       uuid not null references public.apolices (id) on delete restrict,
  numero           integer not null check (numero between 1 and 24),
  vencimento       date,
  valor            numeric(12, 2) not null check (valor >= 0),
  data_pagamento   date,
  valor_pago       numeric(12, 2) check (valor_pago > 0),
  cancelado        boolean not null default false,
  motivo_alteracao text check (length(motivo_alteracao) <= 500),
  criado_em        timestamptz not null default now(),
  criado_por       uuid default auth.uid(),
  atualizado_em    timestamptz not null default now(),
  versao           integer not null default 1,
  check ((data_pagamento is null) = (valor_pago is null))
);
create unique index apolice_parcelas_unica on public.apolice_parcelas (apolice_id, numero) where not cancelado;

create function app.apolice_parcelas_antes_gravar()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.apolice_id is distinct from old.apolice_id then
      raise exception 'A parcela não pode mudar de apólice.' using errcode = 'P0001';
    end if;
    if old.cancelado and not new.cancelado then
      raise exception 'Parcela cancelada não pode ser reativada.' using errcode = 'P0001';
    end if;
    if new.cancelado and not old.cancelado and length(btrim(coalesce(new.motivo_alteracao, ''))) < 5 then
      raise exception 'Informe o motivo para cancelar a parcela (mínimo 5 caracteres).' using errcode = 'P0001';
    end if;
    if old.data_pagamento is not null and new.data_pagamento is null and length(btrim(coalesce(new.motivo_alteracao, ''))) < 5 then
      raise exception 'Informe o motivo para desfazer o pagamento (mínimo 5 caracteres).' using errcode = 'P0001';
    end if;
  end if;
  if new.data_pagamento > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data do pagamento não pode ser futura.' using errcode = 'P0001';
  end if;
  if new.motivo_alteracao is not null then
    perform set_config('app.justificativa', btrim(new.motivo_alteracao), true);
    new.motivo_alteracao := null;
  end if;
  return new;
end
$$;
create trigger apolice_parcelas_antes_gravar before insert or update on public.apolice_parcelas
  for each row execute function app.apolice_parcelas_antes_gravar();
create trigger apolice_parcelas_versao before update on public.apolice_parcelas
  for each row execute function app.controle_versao();
create trigger apolice_parcelas_auditoria after insert or update on public.apolice_parcelas
  for each row execute function app.auditar();

-- Ao criar a apólice, gera as parcelas iguais (a última acerta os centavos), mensais a partir do 1º vencimento
create function app.apolices_gerar_parcelas()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_base numeric(12, 2) := trunc(new.premio_total / new.parcelas, 2);
begin
  insert into public.apolice_parcelas (apolice_id, numero, vencimento, valor, criado_por)
  select new.id, n,
         case when new.primeiro_vencimento is not null then (new.primeiro_vencimento + make_interval(months => n - 1))::date end,
         case when n = new.parcelas then new.premio_total - v_base * (new.parcelas - 1) else v_base end,
         new.criado_por
    from generate_series(1, new.parcelas) n;
  return new;
end
$$;
create trigger apolices_gerar_parcelas after insert on public.apolices
  for each row execute function app.apolices_gerar_parcelas();

-- ---------------------------------------------------------------------
-- Veículos da apólice (cada um com valor segurado, FIPE e guincho próprios)
-- ---------------------------------------------------------------------
create table public.apolice_veiculos (
  id               uuid primary key default gen_random_uuid(),
  apolice_id       uuid not null references public.apolices (id) on delete restrict,
  veiculo_id       uuid not null references public.veiculos (id) on delete restrict,
  valor_segurado   numeric(14, 2) check (valor_segurado >= 0),
  fipe_codigo      text check (length(fipe_codigo) <= 20),
  fipe_percentual  numeric(5, 2) check (fipe_percentual between 0 and 200),
  guincho_km       integer check (guincho_km between 0 and 100000),
  observacoes      text check (length(observacoes) <= 1000),
  ativo            boolean not null default true,
  motivo_alteracao text check (length(motivo_alteracao) <= 500),
  criado_em        timestamptz not null default now(),
  criado_por       uuid default auth.uid(),
  atualizado_em    timestamptz not null default now(),
  versao           integer not null default 1
);
create unique index apolice_veiculos_unico on public.apolice_veiculos (apolice_id, veiculo_id) where ativo;
create index apolice_veiculos_veiculo_idx on public.apolice_veiculos (veiculo_id) where ativo;

create function app.apolice_veiculos_antes_gravar()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if (new.apolice_id, new.veiculo_id) is distinct from (old.apolice_id, old.veiculo_id) then
      raise exception 'Para trocar o veículo, remova e inclua de novo.' using errcode = 'P0001';
    end if;
    if not old.ativo and new.ativo then
      raise exception 'Veículo removido da apólice não volta. Inclua de novo.' using errcode = 'P0001';
    end if;
    if old.ativo and not new.ativo and length(btrim(coalesce(new.motivo_alteracao, ''))) < 5 then
      raise exception 'Informe o motivo para tirar o veículo da apólice (mínimo 5 caracteres).' using errcode = 'P0001';
    end if;
  elsif not new.ativo then
    raise exception 'O veículo não pode ser incluído já removido.' using errcode = 'P0001';
  end if;
  if (select status from public.apolices where id = new.apolice_id) <> 'vigente' then
    raise exception 'Apólice renovada ou cancelada não pode ser alterada: o histórico fica como estava.' using errcode = 'P0001';
  end if;
  new.fipe_codigo := nullif(btrim(coalesce(new.fipe_codigo, '')), '');
  new.observacoes := nullif(btrim(coalesce(new.observacoes, '')), '');
  if new.motivo_alteracao is not null then
    perform set_config('app.justificativa', btrim(new.motivo_alteracao), true);
    new.motivo_alteracao := null;
  end if;
  return new;
end
$$;
create trigger apolice_veiculos_antes_gravar before insert or update on public.apolice_veiculos
  for each row execute function app.apolice_veiculos_antes_gravar();
create trigger apolice_veiculos_versao before update on public.apolice_veiculos
  for each row execute function app.controle_versao();
create trigger apolice_veiculos_auditoria after insert or update on public.apolice_veiculos
  for each row execute function app.auditar();

-- ---------------------------------------------------------------------
-- Coberturas por veículo: contratada / não contratada / não informada (nunca presumida)
-- ---------------------------------------------------------------------
create table public.apolice_coberturas (
  id                 uuid primary key default gen_random_uuid(),
  apolice_veiculo_id uuid not null references public.apolice_veiculos (id) on delete restrict,
  cobertura          text not null check (app.cobertura_valida(cobertura)),
  descricao          text check (length(descricao) <= 200),
  situacao           text not null default 'nao_informada' check (situacao in ('contratada', 'nao_contratada', 'nao_informada')),
  limite             numeric(14, 2) check (limite >= 0),
  franquia           numeric(12, 2) check (franquia >= 0),
  observacoes        text check (length(observacoes) <= 500),
  ativo              boolean not null default true,
  motivo_alteracao   text check (length(motivo_alteracao) <= 500),
  criado_em          timestamptz not null default now(),
  criado_por         uuid default auth.uid(),
  atualizado_em      timestamptz not null default now(),
  versao             integer not null default 1,
  check (cobertura <> 'outra' or length(btrim(coalesce(descricao, ''))) >= 3)
);
create unique index apolice_coberturas_unica on public.apolice_coberturas (apolice_veiculo_id, cobertura)
  where ativo and cobertura <> 'outra';
comment on column public.apolice_coberturas.franquia is 'Franquia da cobertura. A franquia principal é a do casco.';

create function app.coberturas_antes_gravar()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if (new.apolice_veiculo_id, new.cobertura) is distinct from (old.apolice_veiculo_id, old.cobertura) then
      raise exception 'A cobertura não pode ser trocada por outra.' using errcode = 'P0001';
    end if;
    if not old.ativo and new.ativo then
      raise exception 'Cobertura removida não volta.' using errcode = 'P0001';
    end if;
    if old.ativo and not new.ativo and length(btrim(coalesce(new.motivo_alteracao, ''))) < 5 then
      raise exception 'Informe o motivo para remover a cobertura (mínimo 5 caracteres).' using errcode = 'P0001';
    end if;
  end if;
  if (select a.status from public.apolice_veiculos av join public.apolices a on a.id = av.apolice_id
       where av.id = new.apolice_veiculo_id) <> 'vigente' then
    raise exception 'Apólice renovada ou cancelada não pode ser alterada: o histórico fica como estava.' using errcode = 'P0001';
  end if;
  new.descricao := nullif(btrim(coalesce(new.descricao, '')), '');
  if new.situacao <> 'contratada' and (new.limite is not null or new.franquia is not null) then
    raise exception 'Limite e franquia só valem para cobertura contratada.' using errcode = 'P0001';
  end if;
  if new.motivo_alteracao is not null then
    perform set_config('app.justificativa', btrim(new.motivo_alteracao), true);
    new.motivo_alteracao := null;
  end if;
  return new;
end
$$;
create trigger apolice_coberturas_antes_gravar before insert or update on public.apolice_coberturas
  for each row execute function app.coberturas_antes_gravar();
create trigger apolice_coberturas_versao before update on public.apolice_coberturas
  for each row execute function app.controle_versao();
create trigger apolice_coberturas_auditoria after insert or update on public.apolice_coberturas
  for each row execute function app.auditar();

-- Veículo incluído em apólice veicular ganha a lista padrão de coberturas como "não informada"
create function app.apolice_veiculos_criar_coberturas()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select tipo from public.apolices where id = new.apolice_id) = 'veicular' then
    insert into public.apolice_coberturas (apolice_veiculo_id, cobertura, criado_por)
    select new.id, c, new.criado_por
      from unnest(array['casco', 'colisao', 'incendio', 'roubo_furto', 'danos_materiais', 'danos_corporais', 'danos_morais',
                        'vidros', 'assistencia_24h', 'guincho', 'carroceria', 'bau', 'refrigeracao', 'app']) c;
  end if;
  return new;
end
$$;
create trigger apolice_veiculos_criar_coberturas after insert on public.apolice_veiculos
  for each row execute function app.apolice_veiculos_criar_coberturas();

-- ---------------------------------------------------------------------
-- Arquivos da apólice (PDF). Cada versão nova vai para conferência antes de atualizar o cadastro.
-- ---------------------------------------------------------------------
create table public.apolice_arquivos (
  id               uuid primary key default gen_random_uuid(),
  apolice_id       uuid not null references public.apolices (id) on delete restrict,
  caminho          text not null unique check (caminho ~ '^a/[0-9a-f-]{36}\.pdf$'),
  nome_original    text check (length(nome_original) <= 200),
  tamanho_bytes    integer check (tamanho_bytes between 1 and 10485760),
  status           text not null default 'em_conferencia' check (status in ('em_conferencia', 'conferido', 'descartado')),
  conferido_em     timestamptz,
  conferido_por    uuid,
  motivo_alteracao text check (length(motivo_alteracao) <= 500),
  criado_em        timestamptz not null default now(),
  criado_por       uuid default auth.uid(),
  atualizado_em    timestamptz not null default now(),
  versao           integer not null default 1
);
create index apolice_arquivos_idx on public.apolice_arquivos (apolice_id);

create function app.apolice_arquivos_antes_gravar()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if (select status from public.apolices where id = new.apolice_id) <> 'vigente' then
      raise exception 'Só apólice vigente recebe nova versão do PDF.' using errcode = 'P0001';
    end if;
    if not exists (select 1 from storage.objects where bucket_id = 'seguros' and name = new.caminho) then
      raise exception 'O arquivo não foi recebido. Envie de novo.' using errcode = 'P0001';
    end if;
    new.status := 'em_conferencia';
    new.conferido_em := null;
    new.conferido_por := null;
  else
    if (new.apolice_id, new.caminho, new.nome_original, new.tamanho_bytes)
       is distinct from (old.apolice_id, old.caminho, old.nome_original, old.tamanho_bytes) then
      raise exception 'O arquivo anexado não pode ser trocado. Anexe uma nova versão.' using errcode = 'P0001';
    end if;
    if old.status <> 'em_conferencia' and new.status is distinct from old.status then
      raise exception 'Este arquivo já foi conferido ou descartado.' using errcode = 'P0001';
    end if;
    if new.status = 'descartado' and old.status <> 'descartado' and length(btrim(coalesce(new.motivo_alteracao, ''))) < 5 then
      raise exception 'Informe o motivo para descartar o arquivo (mínimo 5 caracteres).' using errcode = 'P0001';
    end if;
    if new.status = 'conferido' and old.status = 'em_conferencia' then
      new.conferido_em := now();
      new.conferido_por := auth.uid();
    else
      new.conferido_em := old.conferido_em;
      new.conferido_por := old.conferido_por;
    end if;
  end if;
  if new.motivo_alteracao is not null then
    perform set_config('app.justificativa', btrim(new.motivo_alteracao), true);
    new.motivo_alteracao := null;
  end if;
  return new;
end
$$;
create trigger apolice_arquivos_antes_gravar before insert or update on public.apolice_arquivos
  for each row execute function app.apolice_arquivos_antes_gravar();
create trigger apolice_arquivos_versao before update on public.apolice_arquivos
  for each row execute function app.controle_versao();
create trigger apolice_arquivos_auditoria after insert or update on public.apolice_arquivos
  for each row execute function app.auditar();

-- ---------------------------------------------------------------------
-- Propostas de renovação (comparadas com a apólice atual)
-- ---------------------------------------------------------------------
create table public.propostas_seguro (
  id               uuid primary key default gen_random_uuid(),
  apolice_id       uuid not null references public.apolices (id) on delete restrict,
  seguradora       text not null check (length(btrim(seguradora)) between 2 and 120),
  corretora        text check (length(corretora) <= 120),
  vigencia_inicio  date,
  vigencia_fim     date,
  premio_total     numeric(12, 2) check (premio_total >= 0),
  forma_pagamento  text check (forma_pagamento in ('boleto', 'cartao', 'debito', 'pix', 'transferencia', 'outro')),
  parcelas         integer check (parcelas between 1 and 24),
  valor_segurado   numeric(14, 2) check (valor_segurado >= 0),
  assistencia      text check (length(assistencia) <= 500),
  guincho          text check (length(guincho) <= 500),
  restricoes       text check (length(restricoes) <= 2000),
  exclusoes        text check (length(exclusoes) <= 2000),
  observacoes      text check (length(observacoes) <= 2000),
  caminho          text unique check (caminho ~ '^p/[0-9a-f-]{36}\.pdf$'),
  nome_original    text check (length(nome_original) <= 200),
  status           text not null default 'em_analise' check (status in ('em_analise', 'aceita', 'recusada')),
  apolice_gerada_id uuid references public.apolices (id) on delete restrict,
  motivo_alteracao text check (length(motivo_alteracao) <= 500),
  criado_em        timestamptz not null default now(),
  criado_por       uuid default auth.uid(),
  atualizado_em    timestamptz not null default now(),
  versao           integer not null default 1,
  check (vigencia_fim is null or vigencia_inicio is null or vigencia_fim > vigencia_inicio)
);
create index propostas_apolice_idx on public.propostas_seguro (apolice_id);

create function app.propostas_antes_gravar()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.seguradora := btrim(new.seguradora);
  new.corretora := nullif(btrim(coalesce(new.corretora, '')), '');
  if new.caminho is not null and (tg_op = 'INSERT' or new.caminho is distinct from old.caminho) then
    if tg_op = 'UPDATE' and old.caminho is not null then
      raise exception 'O PDF da proposta não pode ser trocado.' using errcode = 'P0001';
    end if;
    if not exists (select 1 from storage.objects where bucket_id = 'seguros' and name = new.caminho) then
      raise exception 'O arquivo não foi recebido. Envie de novo.' using errcode = 'P0001';
    end if;
  end if;
  if tg_op = 'INSERT' then
    if new.status <> 'em_analise' or new.apolice_gerada_id is not null then
      raise exception 'A proposta começa em análise.' using errcode = 'P0001';
    end if;
  else
    if new.apolice_id is distinct from old.apolice_id then
      raise exception 'A proposta não pode mudar de apólice.' using errcode = 'P0001';
    end if;
    if old.status <> 'em_analise' and (new.status, new.apolice_gerada_id) is distinct from (old.status, old.apolice_gerada_id) then
      raise exception 'Esta proposta já foi aceita ou recusada.' using errcode = 'P0001';
    end if;
    if new.status = 'recusada' and old.status = 'em_analise' and length(btrim(coalesce(new.motivo_alteracao, ''))) < 5 then
      raise exception 'Informe o motivo para recusar a proposta (mínimo 5 caracteres).' using errcode = 'P0001';
    end if;
    if new.status = 'aceita' and old.status = 'em_analise' and current_setting('app.renovando', true) is distinct from 'sim' then
      raise exception 'Para aceitar a proposta, use "Renovar com esta proposta".' using errcode = 'P0001';
    end if;
  end if;
  if new.motivo_alteracao is not null then
    perform set_config('app.justificativa', btrim(new.motivo_alteracao), true);
    new.motivo_alteracao := null;
  end if;
  return new;
end
$$;
create trigger propostas_antes_gravar before insert or update on public.propostas_seguro
  for each row execute function app.propostas_antes_gravar();
create trigger propostas_versao before update on public.propostas_seguro
  for each row execute function app.controle_versao();
create trigger propostas_auditoria after insert or update on public.propostas_seguro
  for each row execute function app.auditar();

create table public.proposta_coberturas (
  id               uuid primary key default gen_random_uuid(),
  proposta_id      uuid not null references public.propostas_seguro (id) on delete restrict,
  veiculo_id       uuid not null references public.veiculos (id) on delete restrict,
  cobertura        text not null check (app.cobertura_valida(cobertura)),
  descricao        text check (length(descricao) <= 200),
  situacao         text not null default 'nao_informada' check (situacao in ('contratada', 'nao_contratada', 'nao_informada')),
  limite           numeric(14, 2) check (limite >= 0),
  franquia         numeric(12, 2) check (franquia >= 0),
  contemplado      boolean not null default true,
  criado_em        timestamptz not null default now(),
  criado_por       uuid default auth.uid(),
  atualizado_em    timestamptz not null default now(),
  versao           integer not null default 1,
  check (cobertura <> 'outra' or length(btrim(coalesce(descricao, ''))) >= 3)
);
create unique index proposta_coberturas_unica on public.proposta_coberturas (proposta_id, veiculo_id, cobertura) where cobertura <> 'outra';
comment on column public.proposta_coberturas.contemplado is 'false = a proposta não inclui este veículo.';

create function app.proposta_coberturas_antes_gravar()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and (new.proposta_id, new.veiculo_id, new.cobertura) is distinct from (old.proposta_id, old.veiculo_id, old.cobertura) then
    raise exception 'A cobertura da proposta não pode ser trocada por outra.' using errcode = 'P0001';
  end if;
  if (select status from public.propostas_seguro where id = new.proposta_id) <> 'em_analise'
     and current_setting('app.renovando', true) is distinct from 'sim' then
    raise exception 'Proposta já aceita ou recusada não pode ser alterada.' using errcode = 'P0001';
  end if;
  new.descricao := nullif(btrim(coalesce(new.descricao, '')), '');
  if new.situacao <> 'contratada' and (new.limite is not null or new.franquia is not null) then
    raise exception 'Limite e franquia só valem para cobertura contratada.' using errcode = 'P0001';
  end if;
  return new;
end
$$;
create trigger proposta_coberturas_antes_gravar before insert or update on public.proposta_coberturas
  for each row execute function app.proposta_coberturas_antes_gravar();
create trigger proposta_coberturas_versao before update on public.proposta_coberturas
  for each row execute function app.controle_versao();
create trigger proposta_coberturas_auditoria after insert or update on public.proposta_coberturas
  for each row execute function app.auditar();

-- Proposta nova recebe os veículos e coberturas da apólice atual como "não informada" (nada é presumido)
create function app.propostas_criar_coberturas()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.proposta_coberturas (proposta_id, veiculo_id, cobertura, descricao, criado_por)
  select new.id, av.veiculo_id, c.cobertura, c.descricao, new.criado_por
    from public.apolice_veiculos av
    join public.apolice_coberturas c on c.apolice_veiculo_id = av.id and c.ativo
   where av.apolice_id = new.apolice_id and av.ativo;
  return new;
end
$$;
create trigger propostas_criar_coberturas after insert on public.propostas_seguro
  for each row execute function app.propostas_criar_coberturas();

-- ---------------------------------------------------------------------
-- Renovação: cria a apólice nova (com os veículos e coberturas da proposta ou da atual),
-- marca a anterior como renovada e preserva tudo da anterior.
-- ---------------------------------------------------------------------
create function public.renovar_apolice(
  p_apolice_id uuid, p_proposta_id uuid, p_numero text, p_seguradora text, p_corretora text, p_corretora_contato text,
  p_vigencia_inicio date, p_vigencia_fim date, p_premio_total numeric, p_forma_pagamento text, p_parcelas integer,
  p_primeiro_vencimento date, p_valor_segurado numeric, p_observacoes text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_ant public.apolices;
  v_nova uuid;
  v_av record;
  v_novo_av uuid;
begin
  if not app.tem_perfil('administradora', 'gestor') then
    raise exception 'Sem permissão para renovar apólices.' using errcode = '42501';
  end if;
  select * into v_ant from public.apolices where id = p_apolice_id for update;
  if not found then
    raise exception 'Apólice não encontrada.' using errcode = 'P0001';
  end if;
  if v_ant.status <> 'vigente' then
    raise exception 'Só uma apólice vigente pode ser renovada.' using errcode = 'P0001';
  end if;
  if p_proposta_id is not null and not exists (
       select 1 from public.propostas_seguro where id = p_proposta_id and apolice_id = p_apolice_id and status = 'em_analise') then
    raise exception 'A proposta precisa ser desta apólice e estar em análise.' using errcode = 'P0001';
  end if;

  perform set_config('app.renovando', 'sim', true);
  update public.apolices set status = 'renovada', motivo_alteracao = 'Renovada pela apólice ' || btrim(p_numero)
   where id = v_ant.id;
  insert into public.apolices (numero, tipo, seguradora, corretora, corretora_contato, vigencia_inicio, vigencia_fim,
                               premio_total, forma_pagamento, parcelas, primeiro_vencimento, valor_segurado, observacoes,
                               apolice_anterior_id)
  values (p_numero, v_ant.tipo, p_seguradora, p_corretora, p_corretora_contato, p_vigencia_inicio, p_vigencia_fim,
          p_premio_total, p_forma_pagamento, coalesce(p_parcelas, 1), p_primeiro_vencimento, p_valor_segurado, p_observacoes,
          v_ant.id)
  returning id into v_nova;

  for v_av in select * from public.apolice_veiculos where apolice_id = v_ant.id and ativo loop
    if p_proposta_id is not null and not exists (
         select 1 from public.proposta_coberturas where proposta_id = p_proposta_id and veiculo_id = v_av.veiculo_id and contemplado) then
      continue; -- a proposta não contempla este veículo
    end if;
    insert into public.apolice_veiculos (apolice_id, veiculo_id, valor_segurado, fipe_codigo, fipe_percentual, guincho_km, observacoes)
    values (v_nova, v_av.veiculo_id, v_av.valor_segurado, v_av.fipe_codigo, v_av.fipe_percentual, v_av.guincho_km, v_av.observacoes)
    returning id into v_novo_av;
    if p_proposta_id is not null then
      update public.apolice_coberturas c
         set situacao = pc.situacao, limite = pc.limite, franquia = pc.franquia
        from public.proposta_coberturas pc
       where c.apolice_veiculo_id = v_novo_av and c.ativo and c.cobertura <> 'outra'
         and pc.proposta_id = p_proposta_id and pc.veiculo_id = v_av.veiculo_id and pc.cobertura = c.cobertura;
      insert into public.apolice_coberturas (apolice_veiculo_id, cobertura, descricao, situacao, limite, franquia)
      select v_novo_av, pc.cobertura, pc.descricao, pc.situacao, pc.limite, pc.franquia
        from public.proposta_coberturas pc
       where pc.proposta_id = p_proposta_id and pc.veiculo_id = v_av.veiculo_id and pc.cobertura = 'outra';
    else
      update public.apolice_coberturas c
         set situacao = o.situacao, limite = o.limite, franquia = o.franquia, observacoes = o.observacoes
        from public.apolice_coberturas o
       where c.apolice_veiculo_id = v_novo_av and c.ativo and c.cobertura <> 'outra'
         and o.apolice_veiculo_id = v_av.id and o.ativo and o.cobertura = c.cobertura;
      insert into public.apolice_coberturas (apolice_veiculo_id, cobertura, descricao, situacao, limite, franquia, observacoes)
      select v_novo_av, o.cobertura, o.descricao, o.situacao, o.limite, o.franquia, o.observacoes
        from public.apolice_coberturas o
       where o.apolice_veiculo_id = v_av.id and o.ativo and o.cobertura = 'outra';
    end if;
  end loop;

  if p_proposta_id is not null then
    update public.propostas_seguro set status = 'aceita', apolice_gerada_id = v_nova where id = p_proposta_id;
    update public.propostas_seguro set status = 'recusada', motivo_alteracao = 'Outra proposta foi aceita na renovação'
     where apolice_id = v_ant.id and id <> p_proposta_id and status = 'em_analise';
  end if;
  perform set_config('app.renovando', '', true);
  return v_nova;
end
$$;

-- ---------------------------------------------------------------------
-- Situação das apólices (calculada na hora: nenhum registro diário)
-- ---------------------------------------------------------------------
create view public.vw_apolices_situacao
with (security_invoker = true)
as
with par as (
  select (select (valor)::text::integer from public.configuracoes where chave = 'seguro_alerta_amarelo_dias') as amarelo,
         (select (valor)::text::integer from public.configuracoes where chave = 'seguro_alerta_laranja_dias') as laranja,
         (now() at time zone 'America/Sao_Paulo')::date as hoje
)
select a.id, a.numero, a.tipo, a.seguradora, a.corretora, a.vigencia_inicio, a.vigencia_fim, a.premio_total, a.valor_segurado,
       a.parcelas, a.status, a.apolice_anterior_id,
       a.vigencia_fim - p.hoje as dias_restantes,
       (select count(*) from public.apolice_veiculos v where v.apolice_id = a.id and v.ativo)::integer as veiculos,
       (select count(*) from public.apolice_arquivos f where f.apolice_id = a.id and f.status = 'em_conferencia')::integer as arquivos_pendentes,
       (select count(*) from public.apolice_arquivos f where f.apolice_id = a.id and f.status = 'conferido')::integer as arquivos_conferidos,
       (select coalesce(sum(x.valor_pago), 0) from public.apolice_parcelas x where x.apolice_id = a.id and not x.cancelado) as total_pago,
       (select count(*) from public.propostas_seguro s where s.apolice_id = a.id and s.status = 'em_analise')::integer as propostas_em_analise,
       case
         when a.status <> 'vigente' then 'cinza'
         when exists (select 1 from public.apolice_arquivos f where f.apolice_id = a.id and f.status = 'em_conferencia') then 'cinza'
         when a.vigencia_fim - p.hoje <= 0 then 'vermelho'
         when a.vigencia_fim - p.hoje <= p.laranja then 'laranja'
         when a.vigencia_fim - p.hoje <= p.amarelo then 'amarelo'
         else 'verde'
       end as sinaleiro,
       case
         when a.status = 'renovada' then 'Renovada'
         when a.status = 'cancelada' then 'Cancelada'
         when exists (select 1 from public.apolice_arquivos f where f.apolice_id = a.id and f.status = 'em_conferencia') then 'PDF aguardando conferência'
         when a.vigencia_inicio > p.hoje then 'Vigência ainda não começou'
         when a.vigencia_fim < p.hoje then 'Vigência encerrada'
         when a.vigencia_fim = p.hoje then 'Vence hoje'
       end as observacao_situacao
  from public.apolices a
 cross join par p;

-- Seguro de cada veículo ativo: apólice veicular vigente mais recente (ou nenhuma)
create view public.vw_veiculos_seguro
with (security_invoker = true)
as
select v.id as veiculo_id, v.placa, v.marca, v.modelo,
       s.id as apolice_id, s.numero, s.seguradora, s.vigencia_fim, s.dias_restantes,
       coalesce(s.sinaleiro, 'sem_seguro') as sinaleiro,
       s.apolice_veiculo_id, s.valor_segurado, s.franquia_casco
  from public.veiculos v
  left join lateral (
    select a.id, a.numero, a.seguradora, a.vigencia_fim, a.dias_restantes, a.sinaleiro, av.id as apolice_veiculo_id,
           av.valor_segurado,
           (select c.franquia from public.apolice_coberturas c
             where c.apolice_veiculo_id = av.id and c.ativo and c.cobertura = 'casco' and c.situacao = 'contratada') as franquia_casco
      from public.apolice_veiculos av
      join public.vw_apolices_situacao a on a.id = av.apolice_id
     where av.veiculo_id = v.id and av.ativo and a.tipo = 'veicular' and a.status = 'vigente'
       and a.vigencia_inicio <= (now() at time zone 'America/Sao_Paulo')::date
       and a.vigencia_fim >= (now() at time zone 'America/Sao_Paulo')::date
     order by a.vigencia_fim desc
     limit 1
  ) s on true
 where v.status <> 'inativo';

-- Médias de franquia por cobertura (só coberturas iguais são comparadas: casco com casco, vidros com vidros…)
create view public.vw_franquias_medias
with (security_invoker = true)
as
select c.cobertura, count(*)::integer as quantidade, round(avg(c.franquia), 2) as media,
       min(c.franquia) as menor, max(c.franquia) as maior
  from public.apolice_coberturas c
  join public.apolice_veiculos av on av.id = c.apolice_veiculo_id and av.ativo
  join public.apolices a on a.id = av.apolice_id
 where c.ativo and c.situacao = 'contratada' and c.franquia is not null and c.cobertura <> 'outra'
   and a.status = 'vigente' and a.tipo = 'veicular'
   and a.vigencia_fim >= (now() at time zone 'America/Sao_Paulo')::date
 group by c.cobertura;

-- ---------------------------------------------------------------------
-- Despesas consolidadas: seguro entra pelas parcelas PAGAS (nunca o prêmio total),
-- sem placa (a apólice cobre a frota; não se inventa rateio).
-- ---------------------------------------------------------------------
create or replace view public.vw_despesas
with (security_invoker = true)
as
select 'abastecimento'::text as origem, a.id as origem_id, a.veiculo_id, a.data, 'combustivel'::text as categoria,
       a.valor_total as valor, coalesce(a.posto, 'Abastecimento') as descricao
  from public.abastecimentos a where not a.cancelado
union all
select 'troca_oleo', t.id, t.veiculo_id, t.data, 'troca_oleo', t.valor_oleo + t.valor_mao_obra, 'Troca de óleo'
  from public.trocas_oleo t where not t.cancelado and t.valor_oleo + t.valor_mao_obra > 0
union all
select 'troca_oleo_filtros', t.id, t.veiculo_id, t.data, 'filtros', t.valor_filtros, 'Filtros na troca de óleo'
  from public.trocas_oleo t where not t.cancelado and t.valor_filtros > 0
union all
select 'pneus', p.id, p.veiculo_id, p.data,
       case p.tipo_servico when 'recapagem' then 'recapagem'
                           when 'borracharia' then 'borracharia' when 'conserto' then 'borracharia'
                           else 'pneus' end,
       p.valor_total, 'Pneus: ' || p.tipo_servico
  from public.servicos_pneus p where not p.cancelado and p.valor_total > 0
union all
select 'manutencao', m.id, m.veiculo_id, m.data_realizacao,
       case m.tipo when 'preventiva' then 'manutencao_preventiva' else 'manutencao_corretiva' end,
       greatest(m.valor_total_realizado
                - coalesce((select t.valor_total from public.trocas_oleo t where t.manutencao_id = m.id and not t.cancelado), 0)
                - coalesce((select p.valor_total from public.servicos_pneus p where p.manutencao_id = m.id and not p.cancelado), 0), 0),
       'Manutenção nº ' || m.numero
  from public.manutencoes m where m.status = 'concluida' and m.valor_total_realizado > 0
union all
select 'outra', o.id, o.veiculo_id, o.data, 'outras', o.valor, o.descricao
  from public.outras_despesas o where not o.cancelado
union all
select 'seguro_parcela', x.id, null::uuid, x.data_pagamento, 'seguros', x.valor_pago,
       'Seguro ' || a.seguradora || ' apólice ' || a.numero || ' parcela ' || x.numero
  from public.apolice_parcelas x
  join public.apolices a on a.id = x.apolice_id
 where not x.cancelado and x.data_pagamento is not null;

-- ---------------------------------------------------------------------
-- Permissões: só administradora e gestor
-- ---------------------------------------------------------------------
alter table public.apolices enable row level security;
alter table public.apolice_parcelas enable row level security;
alter table public.apolice_veiculos enable row level security;
alter table public.apolice_coberturas enable row level security;
alter table public.apolice_arquivos enable row level security;
alter table public.propostas_seguro enable row level security;
alter table public.proposta_coberturas enable row level security;

revoke all on public.apolices, public.apolice_parcelas, public.apolice_veiculos, public.apolice_coberturas,
              public.apolice_arquivos, public.propostas_seguro, public.proposta_coberturas,
              public.vw_apolices_situacao, public.vw_veiculos_seguro, public.vw_franquias_medias
  from anon, authenticated;

grant select on public.apolices, public.apolice_parcelas, public.apolice_veiculos, public.apolice_coberturas,
                public.apolice_arquivos, public.propostas_seguro, public.proposta_coberturas,
                public.vw_apolices_situacao, public.vw_veiculos_seguro, public.vw_franquias_medias
  to authenticated;

grant insert (id, numero, tipo, seguradora, corretora, corretora_contato, vigencia_inicio, vigencia_fim, premio_total,
              forma_pagamento, parcelas, primeiro_vencimento, valor_segurado, observacoes)
  on public.apolices to authenticated;
grant update (numero, seguradora, corretora, corretora_contato, vigencia_inicio, vigencia_fim, premio_total,
              forma_pagamento, valor_segurado, observacoes, status, motivo_alteracao)
  on public.apolices to authenticated;

grant insert (apolice_id, numero, vencimento, valor) on public.apolice_parcelas to authenticated;
grant update (vencimento, valor, data_pagamento, valor_pago, cancelado, motivo_alteracao) on public.apolice_parcelas to authenticated;

grant insert (id, apolice_id, veiculo_id, valor_segurado, fipe_codigo, fipe_percentual, guincho_km, observacoes)
  on public.apolice_veiculos to authenticated;
grant update (valor_segurado, fipe_codigo, fipe_percentual, guincho_km, observacoes, ativo, motivo_alteracao)
  on public.apolice_veiculos to authenticated;

grant insert (apolice_veiculo_id, cobertura, descricao, situacao, limite, franquia, observacoes)
  on public.apolice_coberturas to authenticated;
grant update (descricao, situacao, limite, franquia, observacoes, ativo, motivo_alteracao)
  on public.apolice_coberturas to authenticated;

grant insert (id, apolice_id, caminho, nome_original, tamanho_bytes) on public.apolice_arquivos to authenticated;
grant update (status, motivo_alteracao) on public.apolice_arquivos to authenticated;

grant insert (id, apolice_id, seguradora, corretora, vigencia_inicio, vigencia_fim, premio_total, forma_pagamento, parcelas,
              valor_segurado, assistencia, guincho, restricoes, exclusoes, observacoes, caminho, nome_original)
  on public.propostas_seguro to authenticated;
grant update (seguradora, corretora, vigencia_inicio, vigencia_fim, premio_total, forma_pagamento, parcelas,
              valor_segurado, assistencia, guincho, restricoes, exclusoes, observacoes, caminho, nome_original,
              status, motivo_alteracao)
  on public.propostas_seguro to authenticated;

grant insert (proposta_id, veiculo_id, cobertura, descricao, situacao, limite, franquia, contemplado)
  on public.proposta_coberturas to authenticated;
grant update (descricao, situacao, limite, franquia, contemplado) on public.proposta_coberturas to authenticated;


do $$
declare t text;
begin
  foreach t in array array['apolices', 'apolice_parcelas', 'apolice_veiculos', 'apolice_coberturas', 'apolice_arquivos',
                           'propostas_seguro', 'proposta_coberturas'] loop
    execute format('create policy %1$s_ver on public.%1$s for select to authenticated using (app.tem_perfil(''administradora'', ''gestor''))', t);
    execute format('create policy %1$s_incluir on public.%1$s for insert to authenticated with check (app.tem_perfil(''administradora'', ''gestor''))', t);
    execute format('create policy %1$s_editar on public.%1$s for update to authenticated using (app.tem_perfil(''administradora'', ''gestor'')) with check (app.tem_perfil(''administradora'', ''gestor''))', t);
  end loop;
end
$$;

revoke all on function public.renovar_apolice(uuid, uuid, text, text, text, text, date, date, numeric, text, integer, date, numeric, text)
  from public, anon, authenticated;
grant execute on function public.renovar_apolice(uuid, uuid, text, text, text, text, date, date, numeric, text, integer, date, numeric, text)
  to authenticated;

revoke execute on all functions in schema app from public;
grant execute on function app.cobertura_valida(text) to authenticated, service_role;
