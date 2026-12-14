-- =====================================================================
-- NUZDA FROTAS — Fase 2 (parte 1): quilometragem centralizada,
-- abastecimentos, consumo tanque cheio a tanque cheio, divergências de
-- combustível e link do motorista (sem login) para registrar abastecimento.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Parâmetros novos
-- ---------------------------------------------------------------------
insert into public.configuracoes (chave, valor, descricao) values
  ('km_dia_maximo',            '1500', 'Quilometragem máxima plausível por dia (acima disso a leitura é sinalizada)'),
  ('preco_litro_desvio_pct',   '15',   'Diferença (%) do valor por litro em relação aos registros comparáveis que gera alerta'),
  ('abastecimento_intervalo_km', '50', 'Abastecimentos do mesmo veículo com menos km que isso entre si, em até 1 dia, são sinalizados'),
  ('link_envios_por_dia',      '5',    'Máximo de envios pelo link do motorista por placa e por dia'),
  ('manutencao_alerta_dias',   '7',    'Dias de antecedência para alertar manutenção programada'),
  ('manutencao_alerta_km',     '1000', 'Quilômetros de antecedência para alertar manutenção programada por km'),
  ('eficiencia_queda_pct',     '15',   'Queda (%) da média km/l em relação aos 3 intervalos anteriores que gera alerta');

-- ---------------------------------------------------------------------
-- Correções autorizadas: toda alteração de um lançamento exige motivo.
-- O motivo fica no próprio registro (motivo_alteracao) e vai para a auditoria.
-- ---------------------------------------------------------------------
create function app.exigir_motivo()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.motivo_alteracao is null or length(btrim(new.motivo_alteracao)) < 5 then
    raise exception 'Informe o motivo da correção (mínimo 5 caracteres).' using errcode = 'P0001';
  end if;
  if old.cancelado and new.cancelado then
    raise exception 'Lançamento cancelado não pode ser alterado.' using errcode = 'P0001';
  end if;
  -- o motivo vai para a auditoria; o campo é limpo para que cada correção traga o seu
  perform set_config('app.justificativa', btrim(new.motivo_alteracao), true);
  new.motivo_alteracao := null;
  return new;
end
$$;

-- ---------------------------------------------------------------------
-- Leituras de quilometragem (histórico central de cada veículo)
-- ---------------------------------------------------------------------
create table public.leituras_km (
  id               uuid primary key default gen_random_uuid(),
  veiculo_id       uuid not null references public.veiculos (id) on delete restrict,
  data             date not null,
  km               integer not null check (km between 0 and 9999999),
  origem           text not null check (origem in
                     ('abastecimento', 'troca_oleo', 'pneus', 'manutencao', 'checklist',
                      'administrativa', 'inicio_mes', 'fim_mes', 'cadastro', 'ajuste')),
  origem_id        uuid,
  reinicio         boolean not null default false,
  observacoes      text check (length(observacoes) <= 500),
  cancelado        boolean not null default false,
  motivo_alteracao text check (length(motivo_alteracao) <= 500),
  criado_em        timestamptz not null default now(),
  criado_por       uuid default auth.uid(),
  atualizado_em    timestamptz not null default now(),
  versao           integer not null default 1
);
create unique index leituras_origem_unica on public.leituras_km (origem, origem_id) where origem_id is not null;
create index leituras_veiculo_data_idx on public.leituras_km (veiculo_id, data, km);
comment on column public.leituras_km.reinicio is 'Hodômetro substituído/ajustado: a contagem de distância recomeça a partir desta leitura.';

-- Leituras lançadas por um módulo só mudam pelo próprio módulo
create function app.leituras_antes_gravar()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if old.origem in ('administrativa', 'inicio_mes', 'fim_mes')
       and current_setting('app.sincronizando_km', true) is distinct from 'sim' then
      if new.motivo_alteracao is null or length(btrim(new.motivo_alteracao)) < 5 then
        raise exception 'Informe o motivo da correção (mínimo 5 caracteres).' using errcode = 'P0001';
      end if;
      perform set_config('app.justificativa', btrim(new.motivo_alteracao), true);
      new.motivo_alteracao := null;
    end if;
    if new.veiculo_id <> old.veiculo_id or new.origem <> old.origem then
      raise exception 'Veículo e origem da leitura não podem ser trocados.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end
$$;

-- Atualiza o km atual do veículo (nunca reduz automaticamente)
create function app.leituras_depois_gravar()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not new.cancelado then
    perform set_config('app.km_por_leitura', 'sim', true);
    update public.veiculos set km_atual = new.km where id = new.veiculo_id and km_atual < new.km;
    perform set_config('app.km_por_leitura', '', true);
  end if;
  return new;
end
$$;

create trigger leituras_antes_gravar before insert or update on public.leituras_km
  for each row execute function app.leituras_antes_gravar();
create trigger leituras_versao before update on public.leituras_km
  for each row execute function app.controle_versao();
create trigger leituras_auditoria after insert or update on public.leituras_km
  for each row execute function app.auditar();
create trigger leituras_depois_gravar after insert or update on public.leituras_km
  for each row execute function app.leituras_depois_gravar();

-- Cadastro do veículo e ajuste autorizado também viram leituras
create function app.veiculos_km_leitura()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if current_setting('app.km_por_leitura', true) = 'sim' then
    return new;
  end if;
  if tg_op = 'INSERT' and new.km_atual > 0 then
    insert into public.leituras_km (veiculo_id, data, km, origem, origem_id)
    values (new.id, v_hoje, new.km_atual, 'cadastro', new.id);
  elsif tg_op = 'UPDATE' and new.km_atual <> old.km_atual then
    insert into public.leituras_km (veiculo_id, data, km, origem, reinicio, observacoes)
    values (new.id, v_hoje, new.km_atual, 'ajuste', new.km_atual < old.km_atual,
            left(nullif(current_setting('app.justificativa', true), ''), 500));
  end if;
  return new;
end
$$;
create trigger veiculos_km_leitura after insert or update of km_atual on public.veiculos
  for each row execute function app.veiculos_km_leitura();

-- Sincroniza a leitura de um lançamento (abastecimento, troca, pneus, manutenção)
create function app.sincronizar_leitura(
  p_origem text, p_origem_id uuid, p_veiculo_id uuid, p_data date, p_km integer, p_cancelado boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform set_config('app.sincronizando_km', 'sim', true);
  if p_km is null or p_data is null then
    update public.leituras_km set cancelado = true
     where origem = p_origem and origem_id = p_origem_id and not cancelado;
  else
    insert into public.leituras_km (veiculo_id, data, km, origem, origem_id, cancelado)
    values (p_veiculo_id, p_data, p_km, p_origem, p_origem_id, p_cancelado)
    on conflict (origem, origem_id) where origem_id is not null do update
      set data = excluded.data, km = excluded.km, cancelado = excluded.cancelado
      where (public.leituras_km.data, public.leituras_km.km, public.leituras_km.cancelado)
            is distinct from (excluded.data, excluded.km, excluded.cancelado);
  end if;
  perform set_config('app.sincronizando_km', '', true);
end
$$;

-- Leituras com os alertas de consistência calculados na hora
create view public.vw_leituras_km
with (security_invoker = true)
as
with base as (
  select l.*,
         sum(case when l.reinicio then 1 else 0 end)
           over (partition by l.veiculo_id order by l.data, l.km, l.criado_em rows unbounded preceding) as trecho
    from public.leituras_km l
   where not l.cancelado
), viz as (
  select b.*,
         lag(b.km)  over w as km_anterior,
         lag(b.data) over w as data_anterior,
         lead(b.km) over w as km_posterior,
         lag(b.origem) over w as origem_anterior
    from base b
  window w as (partition by b.veiculo_id, b.trecho order by b.data, b.km, b.criado_em)
)
select v.id, v.veiculo_id, v.data, v.km, v.origem, v.origem_id, v.reinicio, v.observacoes,
       v.criado_em, v.criado_por, v.versao, v.trecho, v.km_anterior, v.km_posterior,
       case
         when v.km_anterior is not null and v.km < v.km_anterior then 'Menor que o registro anterior'
         when v.km_posterior is not null and v.km > v.km_posterior then 'Maior que o registro seguinte'
         when v.km_anterior is not null and v.data > v.data_anterior
              and (v.km - v.km_anterior) > (v.data - v.data_anterior)
                  * (select (c.valor)::text::numeric from public.configuracoes c where c.chave = 'km_dia_maximo')
           then 'Distância incompatível com o intervalo entre as datas'
         when v.km_anterior is not null and v.km = v.km_anterior and v.data = v.data_anterior
              and v.origem <> v.origem_anterior then 'Mesma leitura registrada em outro módulo'
       end as alerta
  from viz v;

-- Quilometragem percorrida no período (sem inventar: devolve também se é confiável)
create function public.km_percorrido(p_veiculo_id uuid, p_inicio date, p_fim date)
returns table (km integer, leituras integer, inconsistencias integer)
language sql stable security invoker set search_path = ''
as $$
  with l as (
    select * from public.vw_leituras_km
     where veiculo_id = p_veiculo_id and data between p_inicio and p_fim
  ), t as (
    select trecho, max(km) - min(km) as d, count(*) as n from l group by trecho
  )
  select case when (select count(*) from l) >= 2 then (select sum(d) from t)::integer end,
         (select count(*) from l)::integer,
         (select count(*) from l where alerta is not null and alerta <> 'Mesma leitura registrada em outro módulo')::integer
$$;

-- ---------------------------------------------------------------------
-- Abastecimentos
-- ---------------------------------------------------------------------
create table public.abastecimentos (
  id               uuid primary key default gen_random_uuid(),
  veiculo_id       uuid not null references public.veiculos (id) on delete restrict,
  motorista_id     uuid references public.motoristas (id) on delete restrict,
  data             date not null,
  km               integer not null check (km between 0 and 9999999),
  combustivel      text not null check (combustivel in
                     ('diesel_s10', 'diesel_s500', 'gasolina', 'etanol', 'gnv', 'arla32', 'outro')),
  litros           numeric(10, 3) not null check (litros > 0),
  valor_litro      numeric(10, 4) not null check (valor_litro > 0),
  valor_total      numeric(12, 2) not null check (valor_total > 0),
  posto            text check (length(posto) <= 120),
  tanque_cheio     boolean not null default false,
  observacoes      text check (length(observacoes) <= 1000),
  origem           text not null default 'painel' check (origem in ('painel', 'link_motorista')),
  codigo_envio     uuid unique,
  cancelado        boolean not null default false,
  motivo_alteracao text check (length(motivo_alteracao) <= 500),
  criado_em        timestamptz not null default now(),
  criado_por       uuid default auth.uid(),
  atualizado_em    timestamptz not null default now(),
  versao           integer not null default 1
);
create index abastecimentos_veiculo_data_idx on public.abastecimentos (veiculo_id, data, km);
create index abastecimentos_data_idx on public.abastecimentos (data);
comment on column public.abastecimentos.tanque_cheio is 'Base do cálculo de consumo: de um tanque cheio ao próximo, somando os abastecimentos no meio.';

create function app.abastecimentos_antes_gravar()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.posto := nullif(btrim(coalesce(new.posto, '')), '');
  if new.data > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data do abastecimento não pode ser futura.' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' and new.origem <> old.origem then
    raise exception 'A origem do lançamento não pode ser alterada.' using errcode = 'P0001';
  end if;
  return new;
end
$$;

create function app.abastecimentos_depois_gravar()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform app.sincronizar_leitura('abastecimento', new.id, new.veiculo_id, new.data, new.km, new.cancelado);
  perform app.analisar_combustivel(new.veiculo_id);
  if tg_op = 'UPDATE' and old.veiculo_id <> new.veiculo_id then
    perform app.analisar_combustivel(old.veiculo_id);
  end if;
  return new;
end
$$;

create trigger abastecimentos_antes_gravar before insert or update on public.abastecimentos
  for each row execute function app.abastecimentos_antes_gravar();
create trigger abastecimentos_motivo before update on public.abastecimentos
  for each row execute function app.exigir_motivo();
create trigger abastecimentos_versao before update on public.abastecimentos
  for each row execute function app.controle_versao();
create trigger abastecimentos_auditoria after insert or update on public.abastecimentos
  for each row execute function app.auditar();

-- ---------------------------------------------------------------------
-- Consumo: intervalos de tanque cheio a tanque cheio
-- ---------------------------------------------------------------------
create view public.vw_consumo_intervalos
with (security_invoker = true)
as
with a as (
  select ab.*,
         sum(ab.litros)      over w as litros_acum,
         sum(ab.valor_total) over w as valor_acum,
         count(*)            over w as qtd_acum
    from public.abastecimentos ab
   where not ab.cancelado
  window w as (partition by ab.veiculo_id order by ab.data, ab.km, ab.criado_em rows unbounded preceding)
), cheios as (
  select a.*,
         lag(a.id)          over p as ini_id,
         lag(a.data)        over p as ini_data,
         lag(a.km)          over p as ini_km,
         lag(a.litros_acum) over p as ini_litros_acum,
         lag(a.valor_acum)  over p as ini_valor_acum,
         lag(a.qtd_acum)    over p as ini_qtd_acum
    from a
   where a.tanque_cheio
  window p as (partition by a.veiculo_id order by a.data, a.km, a.criado_em)
), intervalos as (
  select c.veiculo_id,
         c.ini_id as abastecimento_inicio_id, c.id as abastecimento_fim_id,
         c.ini_data as data_inicio, c.data as data_fim,
         c.ini_km as km_inicio, c.km as km_fim,
         c.km - c.ini_km as distancia_km,
         (c.litros_acum - c.ini_litros_acum) as litros,
         (c.valor_acum - c.ini_valor_acum) as valor,
         (c.qtd_acum - c.ini_qtd_acum)::integer as abastecimentos,
         c.motorista_id
    from cheios c
   where c.ini_id is not null
), com_meta as (
  select i.*,
         m.media_esperada_kml, m.tolerancia_pct, m.id as meta_id
    from intervalos i
    left join lateral (
      select mm.* from public.veiculo_metas_consumo mm
       where mm.veiculo_id = i.veiculo_id
         and mm.vigente_desde < (i.data_fim + 1)::timestamp at time zone 'America/Sao_Paulo'
         and (mm.vigente_ate is null or mm.vigente_ate >= (i.data_fim + 1)::timestamp at time zone 'America/Sao_Paulo')
       order by mm.vigente_desde desc limit 1
    ) m1 on true
    left join lateral (
      select mm.* from public.veiculo_metas_consumo mm
       where mm.veiculo_id = i.veiculo_id
       order by mm.vigente_desde asc limit 1
    ) m0 on true
    left join lateral (select coalesce(m1.id, m0.id) as id,
                              coalesce(m1.media_esperada_kml, m0.media_esperada_kml) as media_esperada_kml,
                              coalesce(m1.tolerancia_pct, m0.tolerancia_pct) as tolerancia_pct) m on true
), calc as (
  select c.*,
         case when c.distancia_km > 0 and c.litros > 0 then round(c.distancia_km / c.litros, 2) end as media_realizada_kml,
         case when c.distancia_km > 0 and c.media_esperada_kml > 0 then round(c.distancia_km / c.media_esperada_kml, 3) end as litros_esperados,
         case when c.litros > 0 then round(c.valor / c.litros, 4) end as preco_medio_litro
    from com_meta c
)
select c.*,
       round(c.litros - c.litros_esperados, 3) as litros_excedentes,
       case when c.litros_esperados > 0 then round((c.litros - c.litros_esperados) / c.litros_esperados * 100, 2) end as excedente_pct,
       round(greatest(c.litros - c.litros_esperados, 0) * c.preco_medio_litro, 2) as custo_excedente,
       round(greatest(c.litros_esperados - c.litros, 0) * c.preco_medio_litro, 2) as economia,
       case
         when c.distancia_km is null or c.distancia_km <= 0 or c.litros_esperados is null then 'cinza'
         when c.litros <= c.litros_esperados then 'verde'
         when (c.litros - c.litros_esperados) / c.litros_esperados * 100 <= c.tolerancia_pct then 'amarelo'
         else 'vermelho'
       end as sinaleiro,
       case
         when c.distancia_km is null or c.distancia_km <= 0 then 'Quilometragem inconsistente no intervalo'
         when c.media_esperada_kml is null then 'Veículo sem meta de consumo'
       end as motivo_sem_calculo
  from calc c;

-- ---------------------------------------------------------------------
-- Divergências de combustível
-- ---------------------------------------------------------------------
create table public.divergencias_combustivel (
  id                      uuid primary key default gen_random_uuid(),
  tipo                    text not null check (tipo in
                            ('consumo_acima', 'consumo_incompativel', 'acima_capacidade', 'km_inferior',
                             'repetido_curto', 'duplicidade', 'preco_diferente', 'total_incompativel',
                             'queda_eficiencia')),
  veiculo_id              uuid not null references public.veiculos (id) on delete restrict,
  abastecimento_id        uuid not null references public.abastecimentos (id) on delete restrict,
  abastecimento_inicio_id uuid references public.abastecimentos (id) on delete restrict,
  motorista_id            uuid references public.motoristas (id) on delete restrict,
  data_inicio             date,
  data_fim                date not null,
  km_anterior             integer,
  km_atual                integer,
  distancia_km            integer,
  litros                  numeric(10, 3),
  media_esperada_kml      numeric(6, 2),
  media_realizada_kml     numeric(8, 2),
  litros_esperados        numeric(10, 3),
  litros_excedentes       numeric(10, 3),
  excedente_pct           numeric(8, 2),
  custo_excedente         numeric(12, 2),
  detalhe                 text not null,
  status                  text not null default 'aguardando_analise' check (status in
                            ('aguardando_analise', 'em_investigacao', 'justificado', 'corrigido', 'encerrado')),
  observacoes             text check (length(observacoes) <= 2000),
  condicao_ativa          boolean not null default true,
  manutencao_id           uuid,
  criado_em               timestamptz not null default now(),
  atualizado_em           timestamptz not null default now(),
  analisado_por           uuid,
  analisado_em            timestamptz,
  versao                  integer not null default 1,
  constraint divergencias_unica unique (tipo, abastecimento_id)
);
create index divergencias_status_idx on public.divergencias_combustivel (status, data_fim desc);
create index divergencias_veiculo_idx on public.divergencias_combustivel (veiculo_id, data_fim desc);
comment on table public.divergencias_combustivel is 'Alertas para investigação, não comprovação de irregularidade. Um alerta por tipo e lançamento.';

create trigger divergencias_versao before update on public.divergencias_combustivel
  for each row execute function app.controle_versao();
create trigger divergencias_auditoria after insert or update on public.divergencias_combustivel
  for each row execute function app.auditar();

-- Recalcula as divergências de um veículo (chamado a cada lançamento/correção)
create function app.analisar_combustivel(p_veiculo_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_desvio  numeric := (select (valor)::text::numeric from public.configuracoes where chave = 'preco_litro_desvio_pct');
  v_int_km  numeric := (select (valor)::text::numeric from public.configuracoes where chave = 'abastecimento_intervalo_km');
  v_queda   numeric := (select (valor)::text::numeric from public.configuracoes where chave = 'eficiencia_queda_pct');
  v_tanque  numeric := (select capacidade_tanque_l from public.veiculos where id = p_veiculo_id);
begin
  create temporary table if not exists _achados (
    tipo text, abastecimento_id uuid, abastecimento_inicio_id uuid, motorista_id uuid,
    data_inicio date, data_fim date, km_anterior integer, km_atual integer, distancia_km integer,
    litros numeric, media_esperada_kml numeric, media_realizada_kml numeric, litros_esperados numeric,
    litros_excedentes numeric, excedente_pct numeric, custo_excedente numeric, detalhe text
  ) on commit drop;
  delete from pg_temp._achados where true; -- "where true": o PostgREST do Supabase recusa DELETE sem WHERE

  -- 1) por intervalo de consumo
  insert into pg_temp._achados
  select case when i.media_realizada_kml < i.media_esperada_kml * 0.3 or i.media_realizada_kml > i.media_esperada_kml * 3
              then 'consumo_incompativel' else 'consumo_acima' end,
         i.abastecimento_fim_id, i.abastecimento_inicio_id, i.motorista_id, i.data_inicio, i.data_fim,
         i.km_inicio, i.km_fim, i.distancia_km, i.litros, i.media_esperada_kml, i.media_realizada_kml,
         i.litros_esperados, i.litros_excedentes, i.excedente_pct, i.custo_excedente,
         case when i.media_realizada_kml < i.media_esperada_kml * 0.3 or i.media_realizada_kml > i.media_esperada_kml * 3
              then format('Média de %s km/l, muito distante da esperada (%s km/l): confira km e litros.',
                          i.media_realizada_kml, i.media_esperada_kml)
              else format('Consumo %s%% acima do esperado (tolerância %s%%).', i.excedente_pct, i.tolerancia_pct) end
    from public.vw_consumo_intervalos i
   where i.veiculo_id = p_veiculo_id and i.sinaleiro = 'vermelho';

  -- 2) queda de eficiência: média do intervalo X% abaixo da média dos 3 anteriores
  insert into pg_temp._achados (tipo, abastecimento_id, abastecimento_inicio_id, motorista_id, data_inicio, data_fim,
                        km_anterior, km_atual, distancia_km, litros, media_esperada_kml, media_realizada_kml, detalhe)
  select 'queda_eficiencia', x.abastecimento_fim_id, x.abastecimento_inicio_id, x.motorista_id, x.data_inicio, x.data_fim,
         x.km_inicio, x.km_fim, x.distancia_km, x.litros, x.media_esperada_kml, x.media_realizada_kml,
         format('Média de %s km/l, %s%% abaixo da média dos 3 intervalos anteriores (%s km/l).',
                x.media_realizada_kml, round((1 - x.media_realizada_kml / x.media_ant) * 100, 1), round(x.media_ant, 2))
    from (
      select i.*, avg(i.media_realizada_kml) over (order by i.data_fim, i.km_fim rows between 3 preceding and 1 preceding) as media_ant,
             count(i.media_realizada_kml) over (order by i.data_fim, i.km_fim rows between 3 preceding and 1 preceding) as n_ant
        from public.vw_consumo_intervalos i
       where i.veiculo_id = p_veiculo_id and i.media_realizada_kml is not null
    ) x
   where x.n_ant = 3 and x.media_realizada_kml < x.media_ant * (1 - v_queda / 100);

  -- 3) por lançamento
  insert into pg_temp._achados (tipo, abastecimento_id, motorista_id, data_fim, km_atual, km_anterior, litros, detalhe)
  select t0.tipo, b.id, b.motorista_id, b.data, b.km, b.km_ant, b.litros, t0.detalhe
    from (
      select a.*, p.km as km_ant, p.data as data_ant,
             (select percentile_cont(0.5) within group (order by c.valor_litro)
                from public.abastecimentos c
               where not c.cancelado and c.id <> a.id and c.combustivel = a.combustivel
                 and c.data between a.data - 90 and a.data + 90) as mediana,
             (select count(*) from public.abastecimentos c
               where not c.cancelado and c.id <> a.id and c.combustivel = a.combustivel
                 and c.data between a.data - 90 and a.data + 90) as n_comp
        from public.abastecimentos a
        left join lateral (
          select pp.km, pp.data from public.abastecimentos pp
           where pp.veiculo_id = a.veiculo_id and not pp.cancelado and pp.id <> a.id
             and (pp.data, pp.km, pp.criado_em, pp.id) < (a.data, a.km, a.criado_em, a.id)
           order by pp.data desc, pp.km desc, pp.criado_em desc, pp.id desc limit 1
        ) p on true
       where a.veiculo_id = p_veiculo_id and not a.cancelado
    ) b
    cross join lateral (values
      ('acima_capacidade', v_tanque is not null and b.litros > v_tanque,
         format('%s litros, acima da capacidade cadastrada dos tanques (%s L).', b.litros, v_tanque)),
      ('km_inferior', b.km_ant is not null and b.km < b.km_ant,
         format('Quilometragem %s menor que a do abastecimento anterior (%s).', b.km, b.km_ant)),
      ('repetido_curto', b.km_ant is not null and b.data - b.data_ant <= 1 and b.km >= b.km_ant and b.km - b.km_ant < v_int_km,
         format('Abastecido de novo após %s km e %s dia(s).', b.km - b.km_ant, b.data - b.data_ant)),
      ('preco_diferente', b.n_comp >= 3 and abs(b.valor_litro - b.mediana) / b.mediana * 100 > v_desvio,
         format('R$ %s por litro; registros comparáveis estão em torno de R$ %s.', round(b.valor_litro, 2), round(b.mediana::numeric, 2))),
      ('total_incompativel', abs(b.valor_total - b.litros * b.valor_litro) > greatest(0.10, b.litros * b.valor_litro * 0.005),
         format('Total R$ %s diferente de litros × preço (R$ %s).', b.valor_total, round(b.litros * b.valor_litro, 2)))
    ) as t0(tipo, cond, detalhe)
   where t0.cond;

  -- 4) possível duplicidade: mesmo veículo, data, km e litros
  insert into pg_temp._achados (tipo, abastecimento_id, motorista_id, data_fim, km_atual, litros, detalhe)
  select 'duplicidade', d.id, d.motorista_id, d.data, d.km, d.litros,
         'Outro lançamento com a mesma data, quilometragem e litros.'
    from (
      select a.*, row_number() over (partition by a.data, a.km, a.litros order by a.criado_em, a.id) as n
        from public.abastecimentos a
       where a.veiculo_id = p_veiculo_id and not a.cancelado
    ) d
   where d.n > 1;

  -- grava (sem duplicar alertas do mesmo tipo e lançamento)
  insert into public.divergencias_combustivel as dv
    (tipo, veiculo_id, abastecimento_id, abastecimento_inicio_id, motorista_id, data_inicio, data_fim,
     km_anterior, km_atual, distancia_km, litros, media_esperada_kml, media_realizada_kml, litros_esperados,
     litros_excedentes, excedente_pct, custo_excedente, detalhe)
  select f.tipo, p_veiculo_id, f.abastecimento_id, f.abastecimento_inicio_id, f.motorista_id, f.data_inicio, f.data_fim,
         f.km_anterior, f.km_atual, f.distancia_km, f.litros, f.media_esperada_kml, f.media_realizada_kml, f.litros_esperados,
         f.litros_excedentes, f.excedente_pct, f.custo_excedente, f.detalhe
    from pg_temp._achados f
  on conflict (tipo, abastecimento_id) do update
    set abastecimento_inicio_id = excluded.abastecimento_inicio_id, motorista_id = excluded.motorista_id,
        data_inicio = excluded.data_inicio, data_fim = excluded.data_fim, km_anterior = excluded.km_anterior,
        km_atual = excluded.km_atual, distancia_km = excluded.distancia_km, litros = excluded.litros,
        media_esperada_kml = excluded.media_esperada_kml, media_realizada_kml = excluded.media_realizada_kml,
        litros_esperados = excluded.litros_esperados, litros_excedentes = excluded.litros_excedentes,
        excedente_pct = excluded.excedente_pct, custo_excedente = excluded.custo_excedente, detalhe = excluded.detalhe,
        condicao_ativa = true,
        status = case when dv.status = 'corrigido' and dv.analisado_por is null then 'aguardando_analise' else dv.status end
    where dv.status in ('aguardando_analise', 'corrigido')
      and (dv.detalhe, dv.condicao_ativa) is distinct from (excluded.detalhe, true);

  -- alertas cuja condição deixou de existir (ex.: lançamento corrigido)
  update public.divergencias_combustivel dv
     set condicao_ativa = false,
         status = case when dv.status = 'aguardando_analise' then 'corrigido' else dv.status end
   where dv.veiculo_id = p_veiculo_id and dv.condicao_ativa
     and not exists (select 1 from pg_temp._achados f where f.tipo = dv.tipo and f.abastecimento_id = dv.abastecimento_id);
end
$$;

create trigger abastecimentos_depois_gravar after insert or update on public.abastecimentos
  for each row execute function app.abastecimentos_depois_gravar();

-- Análise da divergência pelo responsável
create function public.analisar_divergencia(p_id uuid, p_status text, p_observacoes text, p_versao integer)
returns public.divergencias_combustivel
language plpgsql security definer set search_path = ''
as $$
declare
  d public.divergencias_combustivel;
begin
  if not app.tem_perfil('administradora', 'gestor') then
    raise exception 'Sem permissão para analisar divergências.' using errcode = '42501';
  end if;
  if p_status not in ('aguardando_analise', 'em_investigacao', 'justificado', 'corrigido', 'encerrado') then
    raise exception 'Status inválido.' using errcode = 'P0001';
  end if;
  if p_status in ('justificado', 'encerrado') and length(coalesce(btrim(p_observacoes), '')) < 5 then
    raise exception 'Para justificar ou encerrar, descreva a análise (mínimo 5 caracteres).' using errcode = 'P0001';
  end if;
  update public.divergencias_combustivel
     set status = p_status, observacoes = nullif(btrim(p_observacoes), ''),
         analisado_por = auth.uid(), analisado_em = now()
   where id = p_id and versao = p_versao
  returning * into d;
  if not found then
    raise exception 'Esta divergência foi alterada por outra pessoa. Recarregue a página e tente de novo.' using errcode = 'P0002';
  end if;
  return d;
end
$$;

-- ---------------------------------------------------------------------
-- Link do motorista (sem login): código secreto trocável
-- ---------------------------------------------------------------------
create table public.link_motorista (
  id          integer primary key default 1 check (id = 1),
  codigo      text not null check (length(codigo) >= 24),
  trocado_em  timestamptz not null default now(),
  trocado_por uuid default auth.uid()
);
insert into public.link_motorista (codigo)
values (replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''));

create function public.trocar_link_motorista()
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not app.tem_perfil('administradora', 'gestor') then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  update public.link_motorista set codigo = v, trocado_em = now(), trocado_por = auth.uid() where id = 1;
  insert into public.auditoria (tabela, registro_id, acao, usuario_id, justificativa)
  values ('link_motorista', '1', 'UPDATE', auth.uid(), 'Código do link do motorista trocado');
  return v;
end
$$;

create function app.link_valido(p_codigo text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if p_codigo is null or not exists (select 1 from public.link_motorista where codigo = p_codigo) then
    perform pg_sleep(0.4);
    raise exception 'Link inválido ou desativado. Peça o link atualizado ao responsável pela frota.' using errcode = '42501';
  end if;
  return true;
end
$$;

-- Dados mínimos para o formulário do motorista: só nomes e placas ativas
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
                                                              'combustivel', v.combustivel) order by v.placa)
                            from public.veiculos v where v.status <> 'inativo'), '[]'::jsonb),
    'hoje', (now() at time zone 'America/Sao_Paulo')::date
  );
end
$$;

-- Registro de abastecimento pelo motorista
create function public.link_registrar_abastecimento(
  p_codigo text, p_codigo_envio uuid, p_motorista_id uuid, p_veiculo_id uuid, p_data date,
  p_km integer, p_litros numeric, p_valor_litro numeric, p_posto text, p_tanque_cheio boolean, p_observacoes text)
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
     observacoes, origem, codigo_envio, criado_por)
  values
    (p_veiculo_id, p_motorista_id, p_data, p_km,
     case when v_comb in ('diesel_s10', 'diesel_s500', 'gasolina', 'etanol', 'gnv') then v_comb else 'outro' end,
     round(p_litros, 3), round(p_valor_litro, 4), round(p_litros * p_valor_litro, 2),
     left(nullif(btrim(p_posto), ''), 120), coalesce(p_tanque_cheio, false),
     left(nullif(btrim(p_observacoes), ''), 1000), 'link_motorista', p_codigo_envio, null)
  returning id into v_id;

  if p_km < v_km then
    v_avisos := v_avisos || format('A quilometragem informada é menor que a última registrada (%s km). O responsável vai conferir.', v_km);
  end if;
  return jsonb_build_object('id', v_id, 'repetido', false, 'avisos', to_jsonb(v_avisos));
end
$$;

-- ---------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------
alter table public.leituras_km              enable row level security;
alter table public.abastecimentos           enable row level security;
alter table public.divergencias_combustivel enable row level security;
alter table public.link_motorista           enable row level security;

revoke all on public.leituras_km, public.abastecimentos, public.divergencias_combustivel, public.link_motorista,
              public.vw_leituras_km, public.vw_consumo_intervalos
  from anon, authenticated;

-- leituras: todos os perfis consultam; lançamento administrativo por administradora e gestor
grant select on public.leituras_km, public.vw_leituras_km to authenticated;
grant insert (veiculo_id, data, km, origem, observacoes) on public.leituras_km to authenticated;
grant update (data, km, observacoes, cancelado, motivo_alteracao) on public.leituras_km to authenticated;
create policy leituras_ver on public.leituras_km for select to authenticated
  using (app.tem_perfil('administradora', 'gestor', 'manutencao'));
create policy leituras_incluir on public.leituras_km for insert to authenticated
  with check (app.tem_perfil('administradora', 'gestor') and origem in ('administrativa', 'inicio_mes', 'fim_mes'));
create policy leituras_editar on public.leituras_km for update to authenticated
  using (app.tem_perfil('administradora', 'gestor') and origem in ('administrativa', 'inicio_mes', 'fim_mes'))
  with check (app.tem_perfil('administradora', 'gestor'));

-- abastecimentos e divergências: administradora e gestor (informação financeira)
grant select on public.abastecimentos, public.vw_consumo_intervalos, public.divergencias_combustivel to authenticated;
grant insert (veiculo_id, motorista_id, data, km, combustivel, litros, valor_litro, valor_total, posto, tanque_cheio, observacoes)
  on public.abastecimentos to authenticated;
grant update (veiculo_id, motorista_id, data, km, combustivel, litros, valor_litro, valor_total, posto, tanque_cheio,
              observacoes, cancelado, motivo_alteracao)
  on public.abastecimentos to authenticated;
create policy abastecimentos_ver on public.abastecimentos for select to authenticated
  using (app.tem_perfil('administradora', 'gestor'));
create policy abastecimentos_incluir on public.abastecimentos for insert to authenticated
  with check (app.tem_perfil('administradora', 'gestor'));
create policy abastecimentos_editar on public.abastecimentos for update to authenticated
  using (app.tem_perfil('administradora', 'gestor')) with check (app.tem_perfil('administradora', 'gestor'));
create policy divergencias_ver on public.divergencias_combustivel for select to authenticated
  using (app.tem_perfil('administradora', 'gestor'));

-- link do motorista: o código só é visto por administradora e gestor
grant select on public.link_motorista to authenticated;
create policy link_ver on public.link_motorista for select to authenticated
  using (app.tem_perfil('administradora', 'gestor'));

revoke all on function public.km_percorrido(uuid, date, date) from public, anon, authenticated;
revoke all on function public.analisar_divergencia(uuid, text, text, integer) from public, anon, authenticated;
revoke all on function public.trocar_link_motorista() from public, anon, authenticated;
revoke all on function public.link_motorista_dados(text) from public, anon, authenticated;
revoke all on function public.link_registrar_abastecimento(text, uuid, uuid, uuid, date, integer, numeric, numeric, text, boolean, text) from public, anon, authenticated;
grant execute on function public.km_percorrido(uuid, date, date) to authenticated;
grant execute on function public.analisar_divergencia(uuid, text, text, integer) to authenticated;
grant execute on function public.trocar_link_motorista() to authenticated;
grant execute on function public.link_motorista_dados(text) to anon, authenticated;
grant execute on function public.link_registrar_abastecimento(text, uuid, uuid, uuid, date, integer, numeric, numeric, text, boolean, text) to anon, authenticated;

-- funções internas não ficam expostas
revoke execute on all functions in schema app from public;
