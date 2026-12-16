begin;
\ir _auxiliares.inc

insert into public.veiculos (id, placa, marca, modelo, tipo_veiculo, combustivel, km_atual, capacidade_tanque_l) values
  ('10000000-0000-0000-0000-000000000011', 'AAA1A11', 'Volvo', 'VM', 'Caminhão', 'diesel_s10', 9000, 100),
  ('10000000-0000-0000-0000-000000000012', 'BBB2B22', 'Volvo', 'VM', 'Caminhão', 'diesel_s10', 50000, 300),
  ('10000000-0000-0000-0000-000000000013', 'CCC3C33', 'Volvo', 'VM', 'Caminhão', 'diesel_s10', 1000, 300),
  ('10000000-0000-0000-0000-000000000014', 'DDD4D44', 'Volvo', 'VM', 'Caminhão', 'diesel_s10', 20000, 300);

-- ---------- Troca de óleo (perfil manutenção lança) ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
set local role authenticated;
insert into public.trocas_oleo (veiculo_id, data, km, valor_oleo, valor_filtros, valor_mao_obra, intervalo_km, intervalo_meses, filtro_oleo) values
  ('10000000-0000-0000-0000-000000000011', '2026-11-01',  8000, 250, 80, 100, 10000, 6, true),
  ('10000000-0000-0000-0000-000000000012', '2026-11-01', 40000, 200,  0,   0, 10500, null, false),
  ('10000000-0000-0000-0000-000000000014', '2026-05-01', 19000, 200,  0,   0, 20000, 6, false);
select teste.ok((select valor_total = 430 and proxima_km = 18000 and proxima_data = '2027-05-01'
                   from public.trocas_oleo where veiculo_id = '10000000-0000-0000-0000-000000000011'),
                'troca: total 250 + 80 + 100 = R$ 430; próxima em 8.000 + 10.000 = 18.000 km ou 01/05/2027');
select teste.ok((select sinaleiro = 'verde' and km_restante = 9000 from public.vw_oleo_situacao where placa = 'AAA1A11'),
                'faltam 18.000 − 9.000 = 9.000 km: verde');
select teste.ok((select sinaleiro = 'amarelo' and km_restante = 500 and proxima_data is null from public.vw_oleo_situacao where placa = 'BBB2B22'),
                'faltam 500 km (alerta a 1.000 km): amarelo');
select teste.ok((select sinaleiro from public.vw_oleo_situacao where placa = 'CCC3C33') = 'cinza', 'sem troca registrada: cinza');
select teste.ok((select sinaleiro = 'vermelho' and km_restante > 0 from public.vw_oleo_situacao where placa = 'DDD4D44'),
                'km ainda folgado, mas prazo de 6 meses vencido: vale o primeiro limite (vermelho)');
select teste.erro($$insert into public.trocas_oleo (veiculo_id, data, km) values ('10000000-0000-0000-0000-000000000013', '2026-11-01', 1000)$$,
                  'trocas_intervalo_ck', 'troca exige intervalo em km ou em meses');
select teste.erro($$insert into public.trocas_oleo (veiculo_id, data, km, intervalo_km, valor_oleo) values ('10000000-0000-0000-0000-000000000013', '2026-11-01', 1000, 10000, -5)$$,
                  'check constraint', 'valor negativo é recusado');
-- nova troca atualiza a previsão e mantém o histórico
insert into public.trocas_oleo (veiculo_id, data, km, valor_oleo, intervalo_km) values ('10000000-0000-0000-0000-000000000012', '2026-12-01', 50000, 210, 10500);
select teste.ok((select sinaleiro = 'verde' and proxima_km = 60500 from public.vw_oleo_situacao where placa = 'BBB2B22'),
                'nova troca atualiza a próxima previsão');
select teste.ok(teste.conta($$select 1 from public.trocas_oleo where veiculo_id = '10000000-0000-0000-0000-000000000012'$$) = 2,
                'troca anterior continua no histórico');

-- ---------- Pneus ----------
insert into public.servicos_pneus (veiculo_id, data, km, tipo_servico, quantidade, valor_unitario, valor_total) values
  ('10000000-0000-0000-0000-000000000011', '2026-11-02', 8100, 'recapagem', 2, 300, 600);
select teste.ok(teste.conta($$select 1 from public.servicos_pneus$$) = 1, 'manutenção registra serviço de pneus');

-- ---------- Manutenções ----------
insert into public.manutencoes (veiculo_id, data_identificacao, tipo, categoria, descricao_problema)
values ('10000000-0000-0000-0000-000000000013', '2026-11-03', 'corretiva', 'freios', 'Freio puxando para a direita');
select teste.ok((select status = 'pendente' and numero > 0 from public.manutencoes where categoria = 'freios'),
                'manutenção nasce pendente com número automático');
select teste.erro($$update public.manutencoes set status = 'programada' where categoria = 'freios'$$,
                  'data prevista ou a quilometragem', 'programar exige data ou km previsto');
select teste.ok(teste.afetadas($$update public.manutencoes set status = 'programada', km_previsto = 1500 where categoria = 'freios'$$) = 1,
                'programa por quilometragem');
select teste.ok((select situacao from public.vw_manutencoes_alertas where categoria = 'freios') = 'proxima',
                'programada para daqui a 500 km: alerta de manutenção próxima');
update public.manutencoes set data_prevista = '2026-11-20' where categoria = 'freios';
select teste.ok((select situacao from public.vw_manutencoes_alertas where categoria = 'freios') = 'vencida',
                'data prevista passou: manutenção vencida');
select teste.erro($$update public.manutencoes set status = 'concluida' where categoria = 'freios'$$,
                  'Para concluir', 'concluir exige data, serviços e valor efetivo');
select teste.ok(teste.afetadas($$update public.manutencoes set status = 'concluida', data_realizacao = '2026-12-01', km_realizacao = 1200,
                                   servicos_realizados = 'Troca das pastilhas', valor_total_realizado = 800 where categoria = 'freios'$$) = 1,
                'manutenção concluída');
select teste.ok((select concluida_por = '00000000-0000-0000-0000-00000000000c' and concluida_em is not null
                   from public.manutencoes where categoria = 'freios'), 'conclusão registra quem concluiu e quando');
select teste.ok((select km_atual from public.veiculos where placa = 'CCC3C33') = 1200, 'km da manutenção atualiza o veículo');
select teste.erro($$update public.manutencoes set valor_total_realizado = 900 where categoria = 'freios'$$,
                  'Informe o motivo', 'corrigir manutenção concluída exige motivo');
select teste.erro($$insert into public.manutencoes (veiculo_id, data_identificacao, tipo, categoria, descricao_problema, status)
                    values ('10000000-0000-0000-0000-000000000013', '2026-11-03', 'corretiva', 'motor', 'teste', 'cancelada')$$,
                  'já cancelada', 'não nasce cancelada');
select teste.erro('delete from public.manutencoes', 'permission denied', 'manutenção não é excluída');

-- vínculo com troca de óleo: a despesa não é contada duas vezes
insert into public.manutencoes (veiculo_id, data_identificacao, tipo, categoria, descricao_problema, status, data_realizacao,
                                servicos_realizados, valor_total_realizado)
values ('10000000-0000-0000-0000-000000000011', '2026-11-01', 'preventiva', 'lubrificacao', 'Revisão com troca de óleo', 'concluida',
        '2026-11-01', 'Revisão completa', 1000);
update public.trocas_oleo set manutencao_id = (select id from public.manutencoes where categoria = 'lubrificacao'),
       motivo_alteracao = 'Vincular à revisão' where veiculo_id = '10000000-0000-0000-0000-000000000011';
select teste.ok(teste.conta('select 1 from public.outras_despesas') = 0, 'manutenção não vê outras despesas');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
insert into public.outras_despesas (veiculo_id, data, categoria, descricao, valor)
values ('10000000-0000-0000-0000-000000000011', '2026-11-05', 'licenciamento', 'Licenciamento 2026', 150);
-- veículo AAA1A11: troca 430 (350 óleo/mão de obra + 80 filtros) + revisão 1000 − 430 = 570 + recapagem 600 + licenciamento 150 = 1.750
select teste.ok((select sum(valor) from public.vw_despesas where veiculo_id = '10000000-0000-0000-0000-000000000011') = 1750,
                'despesas do veículo: 430 + 570 + 600 + 150 = R$ 1.750 (revisão não soma a troca de novo)');
select teste.ok((select valor from public.vw_despesas where origem = 'manutencao' and veiculo_id = '10000000-0000-0000-0000-000000000011') = 570,
                'manutenção vinculada entra só com o valor que excede a troca de óleo');
select teste.ok((select valor from public.vw_despesas where categoria = 'filtros') = 80, 'filtros ficam em categoria própria');
select teste.ok((select categoria from public.vw_despesas where origem = 'pneus') = 'recapagem', 'recapagem em categoria própria');

-- manutenção aberta a partir de divergência de combustível
insert into public.abastecimentos (veiculo_id, data, km, combustivel, litros, valor_litro, valor_total)
values ('10000000-0000-0000-0000-000000000011', '2026-11-06', 9100, 'diesel_s10', 150, 6, 900);
select teste.ok((select (public.manutencao_da_divergencia(d.id, 'motor', 'Verificar tanque adicional', 'alta', d.versao)).origem = 'divergencia_combustivel'
                   from public.divergencias_combustivel d where d.tipo = 'acima_capacidade'),
                'gestor abre manutenção a partir da divergência');
select teste.ok((select status = 'em_investigacao' and manutencao_id is not null from public.divergencias_combustivel where tipo = 'acima_capacidade'),
                'divergência fica vinculada à manutenção e em investigação');
select teste.erro($$select public.manutencao_da_divergencia(d.id, 'motor', 'outra', 'alta', d.versao) from public.divergencias_combustivel d where d.tipo = 'acima_capacidade'$$,
                  'Já existe', 'não abre duas manutenções para a mesma divergência');
reset role;

rollback;
