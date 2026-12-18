begin;
\ir _auxiliares.inc

-- Um registro real que não pode ser afetado pela demonstração
insert into public.veiculos (id, placa, marca, modelo, tipo_veiculo, combustivel) values
  ('10000000-0000-0000-0000-000000000099', 'REA1L00', 'Scania', 'R 450', 'Caminhão', 'diesel_s10');

-- ---------- Gestor não pode carregar ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select teste.erro('select public.carregar_dados_demo()', 'Só a administradora', 'gestor não carrega dados de demonstração');
select teste.ok((public.dados_demo_situacao() ->> 'carregados')::boolean = false, 'situação: nada carregado');

-- ---------- Administradora carrega ----------
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select teste.ok((public.carregar_dados_demo() ->> 'carregados')::boolean, 'administradora carrega a demonstração');
select teste.ok((select count(*) from public.veiculos where placa like 'DEM%') = 3, 'três caminhões de demonstração');
select teste.ok((select count(*) from public.motoristas where nome_completo like 'Motorista Demonstração%') = 3, 'três motoristas');
select teste.ok((select count(*) from public.abastecimentos a join public.veiculos v on v.id = a.veiculo_id where v.placa like 'DEM%') = 7, 'abastecimentos');
select teste.ok((select count(*) from public.trocas_oleo t join public.veiculos v on v.id = t.veiculo_id where v.placa like 'DEM%') = 2, 'duas trocas de óleo');
select teste.ok((select count(*) from public.servicos_pneus t join public.veiculos v on v.id = t.veiculo_id where v.placa like 'DEM%') = 2, 'dois registros de pneus');
select teste.ok((select count(*) from public.manutencoes m join public.veiculos v on v.id = m.veiculo_id where v.placa like 'DEM%' and m.tipo = 'preventiva') = 1
            and (select count(*) from public.manutencoes m join public.veiculos v on v.id = m.veiculo_id where v.placa like 'DEM%' and m.tipo = 'corretiva') = 1,
                'uma preventiva e uma corretiva');
select teste.ok((select count(*) from public.checklists c join public.veiculos v on v.id = c.veiculo_id where v.placa = 'DEM2B02' and c.nao_conformes = 0) = 1,
                'checklist sem irregularidades');
select teste.ok((select count(*) from public.checklists c join public.veiculos v on v.id = c.veiculo_id where v.placa = 'DEM1A01' and c.nao_conformes = 1) = 1
            and (select count(*) from public.pendencias p join public.veiculos v on v.id = p.veiculo_id where v.placa = 'DEM1A01') = 1,
                'checklist com irregularidade gera pendência');
select teste.ok((select count(*) from public.checklists c join public.veiculos v on v.id = c.veiculo_id where v.placa = 'DEM3C03') = 0,
                'um veículo com checklist pendente');
select teste.ok((select count(*) from public.vw_apolices_situacao where numero like 'DEMO-%') = 2
            and (select sinaleiro <> 'verde' from public.vw_apolices_situacao where numero = 'DEMO-0002'),
                'apólice vigente e apólice próxima do vencimento');
select teste.ok((select count(*) from public.propostas_seguro p join public.apolices a on a.id = p.apolice_id where a.numero = 'DEMO-0002') = 1,
                'proposta de renovação');
select teste.ok((select km_atual from public.veiculos where placa = 'DEM1A01') = 121950, 'quilometragem atualizada pelos lançamentos');
select teste.ok((select count(*) from public.vw_consumo_intervalos c join public.veiculos v on v.id = c.veiculo_id where v.placa like 'DEM%') >= 4,
                'consumo calculado tanque cheio a tanque cheio');
select teste.erro('select public.carregar_dados_demo()', 'já estão carregados', 'não carrega duas vezes');

-- ---------- Remoção ----------
select teste.erro($$select public.remover_dados_demo('sim')$$, 'REMOVER DEMONSTRAÇÃO', 'remoção exige a frase de confirmação');
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select teste.erro($$select public.remover_dados_demo('REMOVER DEMONSTRAÇÃO')$$, 'Só a administradora', 'gestor não remove');
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select teste.ok((public.remover_dados_demo('REMOVER DEMONSTRAÇÃO') ->> 'removido')::boolean, 'administradora remove');
reset role;
select teste.ok((select count(*) from public.veiculos where placa like 'DEM%') = 0
            and (select count(*) from public.motoristas where nome_completo like 'Motorista Demonstração%') = 0
            and (select count(*) from public.apolices where numero like 'DEMO-%') = 0
            and (select count(*) from public.abastecimentos where observacoes like 'DADO DE DEMONSTRAÇÃO%') = 0
            and (select count(*) from public.leituras_km l where not exists (select 1 from public.veiculos v where v.id = l.veiculo_id)) = 0,
                'nada da demonstração sobra');
select teste.ok((select count(*) from public.veiculos where placa = 'REA1L00') = 1, 'registro real preservado');
select teste.ok((select count(*) from public.auditoria where justificativa = 'Remoção autorizada dos dados de demonstração') > 0,
                'remoção registrada na auditoria');
select teste.ok((public.dados_demo_situacao() is null or (public.dados_demo_situacao() ->> 'carregados')::boolean = false), 'situação volta a vazio');

-- ---------- Sem login ----------
set local role anon;
select teste.erro('select public.dados_demo_situacao()', 'permission denied', 'sem login não consulta');
rollback;
