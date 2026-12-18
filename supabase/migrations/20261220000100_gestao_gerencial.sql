-- Fase 5 — Gestão gerencial: números consolidados para a Visão geral, o controle de despesas e os relatórios.
-- Nada é gravado: tudo é calculado na hora a partir dos lançamentos (vw_despesas já evita contar a mesma despesa duas vezes).
-- Devolve um único JSON (agrupado por mês, placa e categoria) para não depender do limite de linhas da API.

create function public.painel_gerencial(p_de date, p_ate date, p_veiculo_id uuid default null)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  r jsonb;
begin
  if not app.tem_perfil('administradora', 'gestor') then
    raise exception 'Sem permissão para ver os custos da frota.' using errcode = '42501';
  end if;
  if p_de is null or p_ate is null or p_ate < p_de then
    raise exception 'Informe um período válido.' using errcode = 'P0001';
  end if;
  if p_ate - p_de > 1100 then
    raise exception 'Escolha um período de até 3 anos.' using errcode = 'P0001';
  end if;

  select jsonb_build_object(
    'de', p_de, 'ate', p_ate,
    -- despesas efetivas (já sem duplicidade), por mês, placa e categoria
    'despesas', coalesce((
      select jsonb_agg(jsonb_build_object('mes', mes, 'veiculo_id', veiculo_id, 'categoria', categoria,
                                          'valor', valor, 'qtd', qtd) order by mes, categoria)
        from (select to_char(d.data, 'YYYY-MM') as mes, d.veiculo_id, d.categoria,
                     round(sum(d.valor), 2) as valor, count(*) as qtd
                from public.vw_despesas d
               where d.data between p_de and p_ate
                 and (p_veiculo_id is null or d.veiculo_id = p_veiculo_id)
               group by 1, 2, 3) x), '[]'::jsonb),
    -- quilometragem: soma das diferenças entre leituras consecutivas consistentes, no mês da leitura
    'km', coalesce((
      select jsonb_agg(jsonb_build_object('mes', mes, 'veiculo_id', veiculo_id, 'km', km, 'leituras', n) order by mes)
        from (select to_char(l.data, 'YYYY-MM') as mes, l.veiculo_id, sum(l.km - l.km_anterior)::integer as km, count(*) as n
                from public.vw_leituras_km l
               where l.data between p_de and p_ate
                 and (p_veiculo_id is null or l.veiculo_id = p_veiculo_id)
                 and l.km_anterior is not null and l.km >= l.km_anterior
                 and (l.alerta is null or l.alerta = 'Mesma leitura registrada em outro módulo')
               group by 1, 2) x), '[]'::jsonb),
    -- consumo: intervalos de tanque cheio a tanque cheio, no mês em que fecham
    'consumo', coalesce((
      select jsonb_agg(jsonb_build_object('mes', mes, 'veiculo_id', veiculo_id, 'distancia', distancia, 'litros', litros,
                                          'intervalos', n) order by mes)
        from (select to_char(i.data_fim, 'YYYY-MM') as mes, i.veiculo_id, sum(i.distancia_km)::integer as distancia,
                     round(sum(i.litros), 3) as litros, count(*) as n
                from public.vw_consumo_intervalos i
               where i.data_fim between p_de and p_ate
                 and (p_veiculo_id is null or i.veiculo_id = p_veiculo_id)
                 and i.distancia_km > 0 and i.litros > 0
               group by 1, 2) x), '[]'::jsonb),
    -- abastecimentos (litros e valor) por mês e placa
    'abastecimentos', coalesce((
      select jsonb_agg(jsonb_build_object('mes', mes, 'veiculo_id', veiculo_id, 'litros', litros, 'valor', valor, 'qtd', n) order by mes)
        from (select to_char(a.data, 'YYYY-MM') as mes, a.veiculo_id, round(sum(a.litros), 3) as litros,
                     round(sum(a.valor_total), 2) as valor, count(*) as n
                from public.abastecimentos a
               where not a.cancelado and a.data between p_de and p_ate
                 and (p_veiculo_id is null or a.veiculo_id = p_veiculo_id)
               group by 1, 2) x), '[]'::jsonb),
    -- manutenções: orçado x realizado (só concluídas no período) e quantidade em aberto
    'manutencoes', (
      select jsonb_build_object(
               'concluidas', count(*) filter (where m.status = 'concluida' and m.data_realizacao between p_de and p_ate),
               'orcado', coalesce(sum(m.valor_orcado) filter (where m.status = 'concluida' and m.data_realizacao between p_de and p_ate), 0),
               'realizado', coalesce(sum(m.valor_total_realizado) filter (where m.status = 'concluida' and m.data_realizacao between p_de and p_ate), 0),
               'orcado_em_aberto', coalesce(sum(m.valor_orcado) filter (where m.status in ('pendente', 'em_analise', 'programada', 'em_manutencao')), 0))
        from public.manutencoes m
       where p_veiculo_id is null or m.veiculo_id = p_veiculo_id),
    -- seguros: prêmio contratado (apólices que começam no período) x parcelas pagas no período (só as pagas viram despesa)
    'seguros', case when p_veiculo_id is null then (
      select jsonb_build_object(
               'premio_contratado', coalesce((select sum(a.premio_total) from public.apolices a
                                                where a.status <> 'cancelada' and a.vigencia_inicio between p_de and p_ate), 0),
               'pago', coalesce((select sum(x.valor_pago) from public.apolice_parcelas x
                                   where not x.cancelado and x.data_pagamento between p_de and p_ate), 0),
               'a_pagar', coalesce((select sum(x.valor) from public.apolice_parcelas x join public.apolices a on a.id = x.apolice_id
                                     where not x.cancelado and x.data_pagamento is null and a.status = 'vigente'), 0))) end
  ) into r;
  return r;
end
$$;

revoke all on function public.painel_gerencial(date, date, uuid) from public, anon, authenticated;
grant execute on function public.painel_gerencial(date, date, uuid) to authenticated;

revoke execute on all functions in schema app from public;
