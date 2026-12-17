-- Ajustes pedidos em 17/12/2026 (depois da Fase 4):
--  1) Andamento do checklist: "Em análise", "Programado" ou "Realizado", calculado das pendências que o checklist gerou
--     (nada é gravado à mão, então nunca fica desatualizado):
--       em_analise  = alguma pendência do checklist aguardando análise ou em análise
--       programado  = nenhuma em análise, mas alguma já virou manutenção (em manutenção)
--       realizado   = sem não conformes, ou todas as pendências do checklist resolvidas/descartadas
--  2) Sino de notificações: cada usuário marca alertas como lidos. O alerta volta a aparecer como novo se o texto mudar
--     (por exemplo, nova ocorrência ou nova data), porque a marca guarda a "assinatura" do alerta.

-- ---------------------------------------------------------------------
-- 1) Andamento do checklist
-- ---------------------------------------------------------------------
create function app.andamento_checklist(p_checklist_id uuid)
returns text
language sql stable security invoker set search_path = ''
as $$
  select case
           when exists (select 1 from public.checklist_respostas r join public.pendencias p on p.id = r.pendencia_id
                         where r.checklist_id = p_checklist_id and p.status in ('aguardando_analise', 'em_analise')) then 'em_analise'
           when exists (select 1 from public.checklist_respostas r join public.pendencias p on p.id = r.pendencia_id
                         where r.checklist_id = p_checklist_id and p.status = 'em_manutencao') then 'programado'
           else 'realizado'
         end
$$;

-- campo calculado: a tela pede select=*,andamento em /checklists (só quem já vê o checklist vê o andamento)
create function public.andamento(c public.checklists)
returns text
language sql stable security invoker set search_path = ''
as $$ select app.andamento_checklist(c.id) $$;

-- controle semanal ganha a coluna "andamento" (pior andamento entre os checklists da semana)
drop function public.checklist_semana(date);
create function public.checklist_semana(p_semana date default null)
returns table (
  veiculo_id uuid, placa text, modelo text, semana date, checklists integer, ultimo_checklist_id uuid,
  ultima_data date, ultimo_motorista text, nao_conformes integer, criticos integer, pendencias_abertas integer,
  dispensa_id uuid, justificativa text, sinaleiro text, andamento text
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
              else 'verde' end,
         case when u.id is null then null
              when 'em_analise' = any (a.lista) then 'em_analise'
              when 'programado' = any (a.lista) then 'programado'
              else 'realizado' end
    from s
    cross join public.veiculos v
    left join lateral (
      select count(*) as qtd from public.checklists c
       where c.veiculo_id = v.id and not c.cancelado and c.data between s.ini and s.ini + 6) c on true
    left join lateral (
      select c.* from public.checklists c
       where c.veiculo_id = v.id and not c.cancelado and c.data between s.ini and s.ini + 6
       order by c.data desc, c.numero desc limit 1) u on true
    left join lateral (
      select array_agg(app.andamento_checklist(c.id)) as lista from public.checklists c
       where c.veiculo_id = v.id and not c.cancelado and c.data between s.ini and s.ini + 6) a on true
    left join public.motoristas m on m.id = u.motorista_id
    left join public.checklist_dispensas d on d.veiculo_id = v.id and d.semana = s.ini and not d.cancelado
   where v.status <> 'inativo' and v.sujeito_checklist
     and s.ini >= (select date_trunc('week', min(c0.data))::date from public.checklists c0)
     and (v.criado_em at time zone 'America/Sao_Paulo')::date <= s.ini + 6
   order by v.placa
$$;

revoke all on function public.andamento(public.checklists) from public, anon, authenticated;
grant execute on function public.andamento(public.checklists) to authenticated;
revoke all on function public.checklist_semana(date) from public, anon, authenticated;
grant execute on function public.checklist_semana(date) to authenticated;

-- ---------------------------------------------------------------------
-- 2) Alertas lidos (por usuário)
-- ---------------------------------------------------------------------
-- Preferência de leitura de cada pessoa, não é dado de negócio: desmarcar apaga a própria marca.
create table public.alertas_lidos (
  usuario_id  uuid not null default auth.uid() references public.usuarios (id) on delete cascade,
  chave       text not null check (length(chave) between 1 and 200),
  assinatura  text not null check (length(assinatura) between 1 and 600),
  lido_em     timestamptz not null default now(),
  primary key (usuario_id, chave)
);
comment on table public.alertas_lidos is 'Alertas que cada usuário marcou como lidos no sino. Volta a ser novo se a assinatura (texto do alerta) mudar.';

alter table public.alertas_lidos enable row level security;
revoke all on public.alertas_lidos from anon, authenticated;
grant select, delete on public.alertas_lidos to authenticated;
grant insert (chave, assinatura, lido_em) on public.alertas_lidos to authenticated;
grant update (chave, assinatura, lido_em) on public.alertas_lidos to authenticated; -- o upsert da tela regrava as três colunas

create policy alertas_lidos_ver on public.alertas_lidos for select to authenticated
  using (usuario_id = auth.uid());
create policy alertas_lidos_incluir on public.alertas_lidos for insert to authenticated
  with check (usuario_id = auth.uid() and app.perfil_atual() is not null);
create policy alertas_lidos_editar on public.alertas_lidos for update to authenticated
  using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());
create policy alertas_lidos_apagar on public.alertas_lidos for delete to authenticated
  using (usuario_id = auth.uid());

revoke execute on all functions in schema app from public;
grant execute on function app.andamento_checklist(uuid) to authenticated;
