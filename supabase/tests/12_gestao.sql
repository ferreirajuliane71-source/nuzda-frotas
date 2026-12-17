begin;
\ir _auxiliares.inc

insert into public.veiculos (id, placa, marca, modelo, tipo_veiculo, combustivel, km_atual) values
  ('10000000-0000-0000-0000-000000000001', 'AAA1A11', 'Volvo', 'VM 270', 'Caminhão', 'diesel_s10', 9000),
  ('10000000-0000-0000-0000-000000000002', 'BBB2B22', 'Iveco', 'Tector', 'Caminhão', 'diesel_s10', 50000);
-- AAA1A11: 3 abastecimentos em novembro (tanque cheio → cheio = 900 km com 200 L) e 1 em dezembro
insert into public.abastecimentos (veiculo_id, data, km, combustivel, litros, valor_litro, valor_total, tanque_cheio) values
  ('10000000-0000-0000-0000-000000000001', '2026-11-01', 10000, 'diesel_s10', 200, 6.00, 1200.00, true),
  ('10000000-0000-0000-0000-000000000001', '2026-11-03', 10400, 'diesel_s10',  80, 6.00,  480.00, false),
  ('10000000-0000-0000-0000-000000000001', '2026-11-05', 10900, 'diesel_s10', 120, 6.00,  720.00, true),
  ('10000000-0000-0000-0000-000000000001', '2026-12-02', 11500, 'diesel_s10', 100, 6.00,  600.00, true);
insert into public.trocas_oleo (veiculo_id, data, km, valor_oleo, valor_filtros, valor_mao_obra, intervalo_km)
values ('10000000-0000-0000-0000-000000000001', '2026-11-04', 10500, 250, 80, 100, 10000);
insert into public.manutencoes (veiculo_id, data_identificacao, tipo, categoria, descricao_problema, status, data_realizacao,
                                servicos_realizados, valor_orcado, valor_total_realizado)
values ('10000000-0000-0000-0000-000000000002', '2026-11-10', 'corretiva', 'freios', 'Freio puxando', 'concluida', '2026-11-12',
        'Pastilhas trocadas', 900, 1000);
insert into public.manutencoes (veiculo_id, data_identificacao, tipo, categoria, descricao_problema, valor_orcado)
values ('10000000-0000-0000-0000-000000000002', '2026-12-01', 'preventiva', 'motor', 'Revisão programada', 700);
insert into public.apolices (id, numero, seguradora, vigencia_inicio, vigencia_fim, premio_total, parcelas, primeiro_vencimento)
values ('40000000-0000-0000-0000-000000000001', '123', 'Seguradora A', '2026-11-01', '2027-11-01', 1200, 4, '2026-11-10');
update public.apolice_parcelas set data_pagamento = '2026-11-10', valor_pago = 300 where numero = 1;
-- a leitura do cadastro (data de hoje, km 9.000) ficaria depois das leituras de teste; não entra nesta conta
update public.leituras_km set cancelado = true where origem = 'cadastro';

-- ---------- Gestor ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select set_config('teste.p', public.painel_gerencial('2026-11-01', '2026-12-31')::text, true);
select teste.ok((select sum((x ->> 'valor')::numeric) from jsonb_array_elements(current_setting('teste.p')::jsonb -> 'despesas') x) = 4730,
                'total do período: combustível 3.000 + óleo 350 + filtros 80 + manutenção 1.000 + parcela paga 300 = 4.730');
select teste.ok((select sum((x ->> 'valor')::numeric) from jsonb_array_elements(current_setting('teste.p')::jsonb -> 'despesas') x)
                = (select sum(valor) from public.vw_despesas where data between '2026-11-01' and '2026-12-31'),
                'o painel soma exatamente o mesmo que a visão de despesas (sem duplicidade)');
select teste.ok((select (x ->> 'valor')::numeric = 300 from jsonb_array_elements(current_setting('teste.p')::jsonb -> 'despesas') x
                  where x ->> 'categoria' = 'seguros'), 'seguro entra só pela parcela paga (300), nunca pelo prêmio total');
select teste.ok((select (x ->> 'valor')::numeric = 2400 from jsonb_array_elements(current_setting('teste.p')::jsonb -> 'despesas') x
                  where x ->> 'categoria' = 'combustivel' and x ->> 'mes' = '2026-11'), 'combustível agrupado por mês');
select teste.ok((select (x ->> 'distancia')::int = 900 and (x ->> 'litros')::numeric = 200
                   from jsonb_array_elements(current_setting('teste.p')::jsonb -> 'consumo') x where x ->> 'mes' = '2026-11'),
                'consumo de tanque cheio a tanque cheio: 900 km com 200 L');
select teste.ok((select sum((x ->> 'km')::int) from jsonb_array_elements(current_setting('teste.p')::jsonb -> 'km') x
                  where x ->> 'veiculo_id' = '10000000-0000-0000-0000-000000000001') = 1500,
                'km rodada pelas leituras consecutivas (10.000 → 11.500)');
select teste.ok((current_setting('teste.p')::jsonb -> 'manutencoes' ->> 'orcado')::numeric = 900
                and (current_setting('teste.p')::jsonb -> 'manutencoes' ->> 'realizado')::numeric = 1000
                and (current_setting('teste.p')::jsonb -> 'manutencoes' ->> 'orcado_em_aberto')::numeric = 700,
                'manutenção separa orçado, realizado e orçado em aberto');
select teste.ok((current_setting('teste.p')::jsonb -> 'seguros' ->> 'premio_contratado')::numeric = 1200
                and (current_setting('teste.p')::jsonb -> 'seguros' ->> 'pago')::numeric = 300
                and (current_setting('teste.p')::jsonb -> 'seguros' ->> 'a_pagar')::numeric = 900,
                'seguro separa prêmio contratado, pago e a pagar');
select teste.ok((select count(*) = 0 from jsonb_array_elements(public.painel_gerencial('2026-11-01', '2026-12-31',
                  '10000000-0000-0000-0000-000000000002') -> 'despesas') x where x ->> 'veiculo_id' <> '10000000-0000-0000-0000-000000000002'),
                'filtro por placa traz só a placa escolhida');
select teste.erro($$select public.painel_gerencial('2026-12-31', '2026-11-01')$$, 'período válido', 'período invertido é recusado');
select teste.erro($$select public.painel_gerencial('2020-01-01', '2026-12-31')$$, 'até 3 anos', 'período longo demais é recusado');
reset role;

-- ---------- Outros perfis ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
set local role authenticated;
select teste.erro($$select public.painel_gerencial('2026-11-01', '2026-12-31')$$, 'Sem permissão', 'perfil manutenção não vê custos');
reset role;
set local role anon;
select teste.erro($$select public.painel_gerencial('2026-11-01', '2026-12-31')$$, 'permission denied', 'sem login não acessa');
reset role;

rollback;
