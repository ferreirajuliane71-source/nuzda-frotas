-- =====================================================================
-- NUZDA FROTAS — Fase 2 (parte 2): troca de óleo, pneus, manutenções,
-- outras despesas e visão consolidada de despesas (sem contar duas vezes).
-- =====================================================================

-- Intervalo padrão de troca de óleo por veículo (sugerido no lançamento)
alter table public.veiculos
  add column oleo_intervalo_km    integer check (oleo_intervalo_km between 100 and 200000),
  add column oleo_intervalo_meses integer check (oleo_intervalo_meses between 1 and 36);

-- ---------------------------------------------------------------------
-- Manutenções
-- ---------------------------------------------------------------------
create table public.manutencoes (
  id                    uuid primary key default gen_random_uuid(),
  numero                bigint generated always as identity unique,
  veiculo_id            uuid not null references public.veiculos (id) on delete restrict,
  motorista_id          uuid references public.motoristas (id) on delete restrict,
  data_identificacao    date not null,
  km                    integer check (km between 0 and 9999999),
  tipo                  text not null check (tipo in ('preventiva', 'corretiva')),
  categoria             text not null check (categoria in
                          ('motor', 'freios', 'suspensao', 'eletrico', 'transmissao', 'direcao', 'pneus',
                           'arrefecimento', 'lubrificacao', 'carroceria', 'bau', 'refrigeracao', 'outros')),
  descricao_problema    text not null check (length(btrim(descricao_problema)) between 3 and 2000),
  servico_necessario    text check (length(servico_necessario) <= 2000),
  fornecedor            text check (length(fornecedor) <= 120),
  valor_orcado          numeric(12, 2) check (valor_orcado >= 0),
  valor_pecas           numeric(12, 2) check (valor_pecas >= 0),
  valor_mao_obra        numeric(12, 2) check (valor_mao_obra >= 0),
  valor_total_realizado numeric(12, 2) check (valor_total_realizado >= 0),
  data_prevista         date,
  km_previsto           integer check (km_previsto between 0 and 9999999),
  data_realizacao       date,
  km_realizacao         integer check (km_realizacao between 0 and 9999999),
  servicos_realizados   text check (length(servicos_realizados) <= 4000),
  responsavel           text check (length(responsavel) <= 120),
  observacoes           text check (length(observacoes) <= 2000),
  origem                text not null default 'gestor' check (origem in
                          ('checklist', 'motorista', 'programada', 'gestor', 'divergencia_combustivel', 'outra')),
  prioridade            text not null default 'media' check (prioridade in ('baixa', 'media', 'alta', 'critica')),
  status                text not null default 'pendente' check (status in
                          ('pendente', 'em_analise', 'programada', 'em_manutencao', 'concluida', 'cancelada')),
  concluida_por         uuid,
  concluida_em          timestamptz,
  motivo_alteracao      text check (length(motivo_alteracao) <= 500),
  criado_em             timestamptz not null default now(),
  criado_por            uuid default auth.uid(),
  atualizado_em         timestamptz not null default now(),
  versao                integer not null default 1
);
create index manutencoes_status_idx on public.manutencoes (status, data_prevista);
create index manutencoes_veiculo_idx on public.manutencoes (veiculo_id, data_identificacao desc);

alter table public.divergencias_combustivel
  add constraint divergencias_manutencao_fk foreign key (manutencao_id) references public.manutencoes (id) on delete restrict;

create function app.manutencoes_antes_gravar()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.fornecedor := nullif(btrim(coalesce(new.fornecedor, '')), '');
  new.responsavel := nullif(btrim(coalesce(new.responsavel, '')), '');
  if new.status = 'concluida' then
    if new.data_realizacao is null or new.valor_total_realizado is null
       or length(btrim(coalesce(new.servicos_realizados, ''))) < 3 then
      raise exception 'Para concluir, informe a data de realização, os serviços realizados e o valor efetivo.'
        using errcode = 'P0001';
    end if;
    if new.data_realizacao > (now() at time zone 'America/Sao_Paulo')::date then
      raise exception 'A data de realização não pode ser futura.' using errcode = 'P0001';
    end if;
    if tg_op = 'INSERT' or old.status <> 'concluida' then
      new.concluida_por := auth.uid();
      new.concluida_em := now();
    end if;
  end if;
  if new.status = 'programada' and new.data_prevista is null and new.km_previsto is null then
    raise exception 'Para programar, informe a data prevista ou a quilometragem prevista.' using errcode = 'P0001';
  end if;

  if tg_op = 'UPDATE' then
    -- cancelar, reabrir ou corrigir uma manutenção encerrada exige motivo
    if new.status = 'cancelada' and old.status <> 'cancelada'
       or old.status in ('concluida', 'cancelada') then
      if length(btrim(coalesce(new.motivo_alteracao, ''))) < 5 then
        raise exception 'Informe o motivo (mínimo 5 caracteres) para cancelar, reabrir ou corrigir uma manutenção encerrada.'
          using errcode = 'P0001';
      end if;
    end if;
    if old.status = 'concluida' and new.status <> 'concluida' then
      new.concluida_por := null;
      new.concluida_em := null;
    end if;
  elsif new.status = 'cancelada' then
    raise exception 'Uma manutenção não pode ser criada já cancelada.' using errcode = 'P0001';
  end if;
  if new.motivo_alteracao is not null then
    perform set_config('app.justificativa', btrim(new.motivo_alteracao), true);
    new.motivo_alteracao := null;
  end if;
  return new;
end
$$;

create function app.manutencoes_depois_gravar()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.sincronizar_leitura('manutencao', new.id, new.veiculo_id,
    case when new.km_realizacao is not null then new.data_realizacao else new.data_identificacao end,
    coalesce(new.km_realizacao, new.km), new.status = 'cancelada');
  return new;
end
$$;

create trigger manutencoes_antes_gravar before insert or update on public.manutencoes
  for each row execute function app.manutencoes_antes_gravar();
create trigger manutencoes_versao before update on public.manutencoes
  for each row execute function app.controle_versao();
create trigger manutencoes_auditoria after insert or update on public.manutencoes
  for each row execute function app.auditar();
create trigger manutencoes_depois_gravar after insert or update on public.manutencoes
  for each row execute function app.manutencoes_depois_gravar();

-- Manutenção aberta a partir de uma divergência de combustível (fica vinculada)
create function public.manutencao_da_divergencia(
  p_divergencia_id uuid, p_categoria text, p_descricao text, p_prioridade text, p_versao integer)
returns public.manutencoes
language plpgsql security definer set search_path = ''
as $$
declare
  d public.divergencias_combustivel;
  m public.manutencoes;
begin
  if not app.tem_perfil('administradora', 'gestor') then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  select * into d from public.divergencias_combustivel where id = p_divergencia_id and versao = p_versao for update;
  if not found then
    raise exception 'Esta divergência foi alterada por outra pessoa. Recarregue a página e tente de novo.' using errcode = 'P0002';
  end if;
  if d.manutencao_id is not null then
    raise exception 'Já existe a manutenção vinculada a esta divergência.' using errcode = 'P0001';
  end if;
  insert into public.manutencoes
    (veiculo_id, motorista_id, data_identificacao, km, tipo, categoria, descricao_problema, origem, prioridade)
  values
    (d.veiculo_id, d.motorista_id, (now() at time zone 'America/Sao_Paulo')::date, d.km_atual, 'corretiva',
     coalesce(p_categoria, 'motor'), coalesce(nullif(btrim(p_descricao), ''), 'Investigar divergência de combustível: ' || d.detalhe),
     'divergencia_combustivel', coalesce(p_prioridade, 'media'))
  returning * into m;
  update public.divergencias_combustivel
     set manutencao_id = m.id,
         status = case when status = 'aguardando_analise' then 'em_investigacao' else status end,
         analisado_por = auth.uid(), analisado_em = now()
   where id = d.id;
  return m;
end
$$;

-- ---------------------------------------------------------------------
-- Troca de óleo e filtros
-- ---------------------------------------------------------------------
create table public.trocas_oleo (
  id                  uuid primary key default gen_random_uuid(),
  veiculo_id          uuid not null references public.veiculos (id) on delete restrict,
  data                date not null,
  km                  integer not null check (km between 0 and 9999999),
  tipo_oleo           text check (length(tipo_oleo) <= 80),
  quantidade_l        numeric(8, 2) check (quantidade_l > 0),
  filtro_oleo         boolean not null default false,
  filtro_combustivel  boolean not null default false,
  filtro_ar           boolean not null default false,
  outros_filtros      text check (length(outros_filtros) <= 200),
  fornecedor          text check (length(fornecedor) <= 120),
  valor_oleo          numeric(12, 2) not null default 0 check (valor_oleo >= 0),
  valor_filtros       numeric(12, 2) not null default 0 check (valor_filtros >= 0),
  valor_mao_obra      numeric(12, 2) not null default 0 check (valor_mao_obra >= 0),
  valor_total         numeric(12, 2) generated always as (valor_oleo + valor_filtros + valor_mao_obra) stored,
  intervalo_km        integer check (intervalo_km between 100 and 200000),
  intervalo_meses     integer check (intervalo_meses between 1 and 36),
  proxima_km          integer generated always as (km + intervalo_km) stored,
  proxima_data        date generated always as ((data + make_interval(months => coalesce(intervalo_meses, 0)))::date) stored,
  manutencao_id       uuid unique references public.manutencoes (id) on delete restrict,
  observacoes         text check (length(observacoes) <= 1000),
  cancelado           boolean not null default false,
  motivo_alteracao    text check (length(motivo_alteracao) <= 500),
  criado_em           timestamptz not null default now(),
  criado_por          uuid default auth.uid(),
  atualizado_em       timestamptz not null default now(),
  versao              integer not null default 1,
  constraint trocas_intervalo_ck check (intervalo_km is not null or intervalo_meses is not null)
);
create index trocas_veiculo_idx on public.trocas_oleo (veiculo_id, data desc, km desc);

create function app.data_nao_futura()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.data > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data não pode ser futura.' using errcode = 'P0001';
  end if;
  return new;
end
$$;

create function app.trocas_depois_gravar()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.sincronizar_leitura('troca_oleo', new.id, new.veiculo_id, new.data, new.km, new.cancelado);
  return new;
end
$$;

create trigger trocas_data before insert or update on public.trocas_oleo
  for each row execute function app.data_nao_futura();
create trigger trocas_motivo before update on public.trocas_oleo
  for each row execute function app.exigir_motivo();
create trigger trocas_versao before update on public.trocas_oleo
  for each row execute function app.controle_versao();
create trigger trocas_auditoria after insert or update on public.trocas_oleo
  for each row execute function app.auditar();
create trigger trocas_depois_gravar after insert or update on public.trocas_oleo
  for each row execute function app.trocas_depois_gravar();

-- Situação da troca de óleo de cada veículo ativo (vale o primeiro limite atingido)
create view public.vw_oleo_situacao
with (security_invoker = true)
as
with ult as (
  select distinct on (t.veiculo_id) t.*
    from public.trocas_oleo t
   where not t.cancelado
   order by t.veiculo_id, t.data desc, t.km desc, t.criado_em desc
), par as (
  select (select (valor)::text::integer from public.configuracoes where chave = 'oleo_alerta_km') as alerta_km,
         (select (valor)::text::integer from public.configuracoes where chave = 'oleo_alerta_dias') as alerta_dias
)
select v.id as veiculo_id, v.placa, v.marca, v.modelo, v.km_atual,
       u.id as troca_id, u.data as ultima_data, u.km as ultima_km, u.intervalo_km, u.intervalo_meses,
       u.proxima_km,
       case when u.intervalo_meses is not null then u.proxima_data end as proxima_data,
       u.proxima_km - v.km_atual as km_restante,
       case when u.intervalo_meses is not null then u.proxima_data - (now() at time zone 'America/Sao_Paulo')::date end as dias_restantes,
       case
         when u.id is null then 'cinza'
         when (u.proxima_km is not null and u.proxima_km - v.km_atual <= 0)
           or (u.intervalo_meses is not null and u.proxima_data <= (now() at time zone 'America/Sao_Paulo')::date) then 'vermelho'
         when (u.proxima_km is not null and u.proxima_km - v.km_atual <= p.alerta_km)
           or (u.intervalo_meses is not null and u.proxima_data - (now() at time zone 'America/Sao_Paulo')::date <= p.alerta_dias) then 'amarelo'
         else 'verde'
       end as sinaleiro
  from public.veiculos v
  cross join par p
  left join ult u on u.veiculo_id = v.id
 where v.status <> 'inativo';

-- ---------------------------------------------------------------------
-- Pneus (serviços e compras, sem estoque individual)
-- ---------------------------------------------------------------------
create table public.servicos_pneus (
  id               uuid primary key default gen_random_uuid(),
  veiculo_id       uuid not null references public.veiculos (id) on delete restrict,
  data             date not null,
  km               integer check (km between 0 and 9999999),
  tipo_servico     text not null check (tipo_servico in
                     ('compra', 'substituicao', 'recapagem', 'rodizio', 'conserto', 'borracharia',
                      'alinhamento', 'balanceamento', 'descarte')),
  marca            text check (length(marca) <= 60),
  modelo           text check (length(modelo) <= 60),
  medida           text check (length(medida) <= 30),
  numero_fogo      text check (length(numero_fogo) <= 30),
  quantidade       integer not null default 1 check (quantidade between 1 and 50),
  posicao          text check (length(posicao) <= 60),
  fornecedor       text check (length(fornecedor) <= 120),
  valor_unitario   numeric(12, 2) not null default 0 check (valor_unitario >= 0),
  valor_total      numeric(12, 2) not null default 0 check (valor_total >= 0),
  manutencao_id    uuid unique references public.manutencoes (id) on delete restrict,
  observacoes      text check (length(observacoes) <= 1000),
  cancelado        boolean not null default false,
  motivo_alteracao text check (length(motivo_alteracao) <= 500),
  criado_em        timestamptz not null default now(),
  criado_por       uuid default auth.uid(),
  atualizado_em    timestamptz not null default now(),
  versao           integer not null default 1
);
create index pneus_veiculo_idx on public.servicos_pneus (veiculo_id, data desc);

create function app.pneus_depois_gravar()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.sincronizar_leitura('pneus', new.id, new.veiculo_id, new.data, new.km, new.cancelado);
  return new;
end
$$;

create trigger pneus_data before insert or update on public.servicos_pneus
  for each row execute function app.data_nao_futura();
create trigger pneus_motivo before update on public.servicos_pneus
  for each row execute function app.exigir_motivo();
create trigger pneus_versao before update on public.servicos_pneus
  for each row execute function app.controle_versao();
create trigger pneus_auditoria after insert or update on public.servicos_pneus
  for each row execute function app.auditar();
create trigger pneus_depois_gravar after insert or update on public.servicos_pneus
  for each row execute function app.pneus_depois_gravar();

-- ---------------------------------------------------------------------
-- Outras despesas por placa (IPVA, licenciamento, pedágio...)
-- ---------------------------------------------------------------------
create table public.outras_despesas (
  id               uuid primary key default gen_random_uuid(),
  veiculo_id       uuid not null references public.veiculos (id) on delete restrict,
  data             date not null,
  categoria        text not null check (categoria in
                     ('ipva', 'licenciamento', 'pedagio', 'multa', 'estacionamento', 'lavagem', 'documentacao', 'outra')),
  descricao        text not null check (length(btrim(descricao)) between 3 and 300),
  valor            numeric(12, 2) not null check (valor > 0),
  observacoes      text check (length(observacoes) <= 1000),
  cancelado        boolean not null default false,
  motivo_alteracao text check (length(motivo_alteracao) <= 500),
  criado_em        timestamptz not null default now(),
  criado_por       uuid default auth.uid(),
  atualizado_em    timestamptz not null default now(),
  versao           integer not null default 1
);
create index outras_veiculo_idx on public.outras_despesas (veiculo_id, data desc);
create trigger outras_motivo before update on public.outras_despesas
  for each row execute function app.exigir_motivo();
create trigger outras_versao before update on public.outras_despesas
  for each row execute function app.controle_versao();
create trigger outras_auditoria after insert or update on public.outras_despesas
  for each row execute function app.auditar();

-- ---------------------------------------------------------------------
-- Despesas consolidadas: cada despesa uma única vez (origem + id).
-- Manutenção vinculada a troca de óleo ou serviço de pneus entra só com o
-- valor que excede o lançado no outro módulo.
-- ---------------------------------------------------------------------
create view public.vw_despesas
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
  from public.outras_despesas o where not o.cancelado;

-- Manutenções programadas próximas ou vencidas
create view public.vw_manutencoes_alertas
with (security_invoker = true)
as
with par as (
  select (select (valor)::text::integer from public.configuracoes where chave = 'manutencao_alerta_dias') as dias,
         (select (valor)::text::integer from public.configuracoes where chave = 'manutencao_alerta_km') as km
)
select m.id, m.numero, m.veiculo_id, v.placa, m.categoria, m.descricao_problema, m.prioridade, m.status,
       m.data_prevista, m.km_previsto, v.km_atual,
       case
         when (m.data_prevista is not null and m.data_prevista < (now() at time zone 'America/Sao_Paulo')::date)
           or (m.km_previsto is not null and m.km_previsto <= v.km_atual) then 'vencida'
         else 'proxima'
       end as situacao
  from public.manutencoes m
  join public.veiculos v on v.id = m.veiculo_id
  cross join par p
 where m.status in ('pendente', 'em_analise', 'programada')
   and ((m.data_prevista is not null and m.data_prevista <= (now() at time zone 'America/Sao_Paulo')::date + p.dias)
     or (m.km_previsto is not null and m.km_previsto - v.km_atual <= p.km));

-- ---------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------
alter table public.manutencoes     enable row level security;
alter table public.trocas_oleo     enable row level security;
alter table public.servicos_pneus  enable row level security;
alter table public.outras_despesas enable row level security;

revoke all on public.manutencoes, public.trocas_oleo, public.servicos_pneus, public.outras_despesas,
              public.vw_oleo_situacao, public.vw_despesas, public.vw_manutencoes_alertas
  from anon, authenticated;

-- manutenção, óleo e pneus: administradora, gestor e responsável pela manutenção
grant select on public.manutencoes, public.trocas_oleo, public.servicos_pneus,
                public.vw_oleo_situacao, public.vw_manutencoes_alertas to authenticated;
grant insert (veiculo_id, motorista_id, data_identificacao, km, tipo, categoria, descricao_problema, servico_necessario,
              fornecedor, valor_orcado, valor_pecas, valor_mao_obra, valor_total_realizado, data_prevista, km_previsto,
              data_realizacao, km_realizacao, servicos_realizados, responsavel, observacoes, origem, prioridade, status)
  on public.manutencoes to authenticated;
grant update (veiculo_id, motorista_id, data_identificacao, km, tipo, categoria, descricao_problema, servico_necessario,
              fornecedor, valor_orcado, valor_pecas, valor_mao_obra, valor_total_realizado, data_prevista, km_previsto,
              data_realizacao, km_realizacao, servicos_realizados, responsavel, observacoes, origem, prioridade, status,
              motivo_alteracao)
  on public.manutencoes to authenticated;
grant insert (veiculo_id, data, km, tipo_oleo, quantidade_l, filtro_oleo, filtro_combustivel, filtro_ar, outros_filtros,
              fornecedor, valor_oleo, valor_filtros, valor_mao_obra, intervalo_km, intervalo_meses, manutencao_id, observacoes)
  on public.trocas_oleo to authenticated;
grant update (veiculo_id, data, km, tipo_oleo, quantidade_l, filtro_oleo, filtro_combustivel, filtro_ar, outros_filtros,
              fornecedor, valor_oleo, valor_filtros, valor_mao_obra, intervalo_km, intervalo_meses, manutencao_id, observacoes,
              cancelado, motivo_alteracao)
  on public.trocas_oleo to authenticated;
grant insert (veiculo_id, data, km, tipo_servico, marca, modelo, medida, numero_fogo, quantidade, posicao, fornecedor,
              valor_unitario, valor_total, manutencao_id, observacoes)
  on public.servicos_pneus to authenticated;
grant update (veiculo_id, data, km, tipo_servico, marca, modelo, medida, numero_fogo, quantidade, posicao, fornecedor,
              valor_unitario, valor_total, manutencao_id, observacoes, cancelado, motivo_alteracao)
  on public.servicos_pneus to authenticated;

create policy manutencoes_ver on public.manutencoes for select to authenticated
  using (app.tem_perfil('administradora', 'gestor', 'manutencao'));
create policy manutencoes_incluir on public.manutencoes for insert to authenticated
  with check (app.tem_perfil('administradora', 'gestor', 'manutencao'));
create policy manutencoes_editar on public.manutencoes for update to authenticated
  using (app.tem_perfil('administradora', 'gestor', 'manutencao'))
  with check (app.tem_perfil('administradora', 'gestor', 'manutencao'));
create policy trocas_ver on public.trocas_oleo for select to authenticated
  using (app.tem_perfil('administradora', 'gestor', 'manutencao'));
create policy trocas_incluir on public.trocas_oleo for insert to authenticated
  with check (app.tem_perfil('administradora', 'gestor', 'manutencao'));
create policy trocas_editar on public.trocas_oleo for update to authenticated
  using (app.tem_perfil('administradora', 'gestor', 'manutencao'))
  with check (app.tem_perfil('administradora', 'gestor', 'manutencao'));
create policy pneus_ver on public.servicos_pneus for select to authenticated
  using (app.tem_perfil('administradora', 'gestor', 'manutencao'));
create policy pneus_incluir on public.servicos_pneus for insert to authenticated
  with check (app.tem_perfil('administradora', 'gestor', 'manutencao'));
create policy pneus_editar on public.servicos_pneus for update to authenticated
  using (app.tem_perfil('administradora', 'gestor', 'manutencao'))
  with check (app.tem_perfil('administradora', 'gestor', 'manutencao'));

-- outras despesas e consolidado: administradora e gestor
grant select on public.outras_despesas, public.vw_despesas to authenticated;
grant insert (veiculo_id, data, categoria, descricao, valor, observacoes) on public.outras_despesas to authenticated;
grant update (veiculo_id, data, categoria, descricao, valor, observacoes, cancelado, motivo_alteracao)
  on public.outras_despesas to authenticated;
create policy outras_ver on public.outras_despesas for select to authenticated
  using (app.tem_perfil('administradora', 'gestor'));
create policy outras_incluir on public.outras_despesas for insert to authenticated
  with check (app.tem_perfil('administradora', 'gestor'));
create policy outras_editar on public.outras_despesas for update to authenticated
  using (app.tem_perfil('administradora', 'gestor')) with check (app.tem_perfil('administradora', 'gestor'));

revoke all on function public.manutencao_da_divergencia(uuid, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.manutencao_da_divergencia(uuid, text, text, text, integer) to authenticated;
revoke execute on all functions in schema app from public;
