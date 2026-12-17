begin;
\ir _auxiliares.inc

-- Preparação (como dono do banco)
insert into public.veiculos (id, placa, marca, modelo, tipo_veiculo, combustivel, km_atual, capacidade_tanque_l)
values ('10000000-0000-0000-0000-000000000001', 'ABC1D23', 'Volvo', 'VM 270', 'Caminhão', 'diesel_s10', 9000, 300),
       ('10000000-0000-0000-0000-000000000002', 'DEF4G56', 'Scania', 'P 320', 'Caminhão', 'diesel_s10', 50000, 300);
insert into public.motoristas (id, nome_completo) values ('20000000-0000-0000-0000-000000000001', 'João da Silva');
insert into public.veiculo_metas_consumo (veiculo_id, media_esperada_kml, tolerancia_pct)
values ('10000000-0000-0000-0000-000000000001', 3.0, 10), ('10000000-0000-0000-0000-000000000002', 3.0, 10);

select teste.ok(teste.conta($$select 1 from public.leituras_km where veiculo_id = '10000000-0000-0000-0000-000000000001' and origem = 'cadastro' and km = 9000$$) = 1,
                'km do cadastro vira a primeira leitura do histórico');

-- Gestor lança os abastecimentos (exemplo conferido à mão)
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
insert into public.abastecimentos (veiculo_id, motorista_id, data, km, combustivel, litros, valor_litro, valor_total, tanque_cheio) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '2026-11-01', 10000, 'diesel_s10', 200, 6.00, 1200.00, true),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '2026-11-03', 10400, 'diesel_s10',  80, 6.10,  488.00, false),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '2026-11-05', 10900, 'diesel_s10', 120, 6.00,  720.00, true),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '2026-11-08', 11500, 'diesel_s10', 230, 6.00, 1380.00, true),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '2026-11-10', 11700, 'diesel_s10',  66, 6.00,  396.00, true),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '2026-11-12', 12000, 'diesel_s10', 105, 6.00,  630.00, true);

-- Intervalo 1: 10.000 → 10.900 km = 900 km; 80 + 120 = 200 L; 4,50 km/l; esperado 900/3 = 300 L;
-- 100 L a menos; preço médio (488 + 720) / 200 = 6,04; economia 100 × 6,04 = R$ 604,00 → verde
select teste.ok((select distancia_km = 900 and litros = 200 and media_realizada_kml = 4.50 and litros_esperados = 300
                        and litros_excedentes = -100 and preco_medio_litro = 6.04 and economia = 604.00 and custo_excedente = 0
                        and sinaleiro = 'verde' and abastecimentos = 2
                   from public.vw_consumo_intervalos where data_fim = '2026-11-05'),
                'intervalo 1: soma o parcial do meio, 4,50 km/l, economia R$ 604,00, verde');
-- Intervalo 2: 600 km; 230 L; 2,61 km/l; esperado 200 L; 30 L a mais = 15% (> 10%); custo 30 × 6 = R$ 180,00 → vermelho
select teste.ok((select distancia_km = 600 and litros = 230 and media_realizada_kml = 2.61 and litros_esperados = 200
                        and litros_excedentes = 30 and excedente_pct = 15 and custo_excedente = 180.00 and sinaleiro = 'vermelho'
                   from public.vw_consumo_intervalos where data_fim = '2026-11-08'),
                'intervalo 2: 15% acima do esperado, R$ 180,00 de excedente, vermelho');
-- Intervalo 3: 200 km / 66 L = 3,03 km/l → verde; intervalo 4: 300 km / 105 L, 5% acima (dentro de 10%) → amarelo
select teste.ok((select sinaleiro from public.vw_consumo_intervalos where data_fim = '2026-11-10') = 'verde', 'intervalo 3: 3,03 km/l, verde');
select teste.ok((select sinaleiro = 'amarelo' and excedente_pct = 5 from public.vw_consumo_intervalos where data_fim = '2026-11-12'),
                'intervalo 4: 5% acima, dentro da tolerância, amarelo');
select teste.ok((select count(*) from public.vw_consumo_intervalos where veiculo_id = '10000000-0000-0000-0000-000000000001') = 4,
                'o primeiro tanque cheio só abre o cálculo (não vira intervalo)');

-- divergência só no intervalo vermelho
select teste.ok(teste.conta($$select 1 from public.divergencias_combustivel where veiculo_id = '10000000-0000-0000-0000-000000000001' and tipo = 'consumo_acima'$$) = 1,
                'só o intervalo acima da tolerância gera divergência de consumo');
-- queda de eficiência: 2,86 km/l contra a média dos 3 anteriores (4,50 + 2,61 + 3,03) / 3 = 3,38 → 15,5% abaixo (> 15%)
select teste.ok(teste.conta($$select 1 from public.divergencias_combustivel where veiculo_id = '10000000-0000-0000-0000-000000000001'
                              and tipo = 'queda_eficiencia' and data_fim = '2026-11-12'$$) = 1,
                'queda de 15,5% na média em relação aos 3 intervalos anteriores é sinalizada');
select teste.ok((select tipo = 'consumo_acima' and status = 'aguardando_analise' and custo_excedente = 180.00 and distancia_km = 600
                        and motorista_id = '20000000-0000-0000-0000-000000000001'
                   from public.divergencias_combustivel where veiculo_id = '10000000-0000-0000-0000-000000000001' and tipo = 'consumo_acima'),
                'divergência guarda o intervalo, o motorista e o custo excedente');

-- quilometragem centralizada
select teste.ok((select km_atual from public.veiculos where id = '10000000-0000-0000-0000-000000000001') = 12000,
                'km atual do veículo acompanha o abastecimento mais alto');
insert into public.abastecimentos (veiculo_id, data, km, combustivel, litros, valor_litro, valor_total)
values ('10000000-0000-0000-0000-000000000001', '2026-11-02', 10200, 'diesel_s10', 10, 6.00, 60.00);
select teste.ok((select km_atual from public.veiculos where id = '10000000-0000-0000-0000-000000000001') = 12000,
                'lançamento retroativo não reduz o km atual');
select teste.ok((select km from public.km_percorrido('10000000-0000-0000-0000-000000000001', '2026-11-01', '2026-11-12')) = 2000,
                'km percorrido no período = 12.000 − 10.000 = 2.000 km');
select teste.ok((select km is null from public.km_percorrido('10000000-0000-0000-0000-000000000001', '2026-10-01', '2026-10-31')),
                'sem leituras no período, o km fica indisponível (não é inventado)');
insert into public.leituras_km (veiculo_id, data, km, origem, observacoes)
values ('10000000-0000-0000-0000-000000000001', '2026-11-04', 9000, 'administrativa', 'Leitura errada de propósito');
select teste.ok(teste.conta($$select 1 from public.vw_leituras_km where data = '2026-11-04' and alerta = 'Menor que o registro anterior'$$) = 1,
                'leitura menor que a anterior é sinalizada');
select teste.ok((select inconsistencias >= 1 from public.km_percorrido('10000000-0000-0000-0000-000000000001', '2026-11-01', '2026-11-12')),
                'o cálculo do período avisa que há leitura inconsistente');
select teste.erro($$insert into public.leituras_km (veiculo_id, data, km, origem) values ('10000000-0000-0000-0000-000000000001', '2026-11-04', 1, 'abastecimento')$$,
                  'row-level security', 'ninguém lança leitura em nome de outro módulo');

-- correções autorizadas
select teste.erro($$update public.abastecimentos set litros = 70 where data = '2026-11-10'$$,
                  'motivo da correção', 'correção de abastecimento exige motivo');
select teste.ok(teste.afetadas($$update public.abastecimentos set litros = 70, valor_total = 420, motivo_alteracao = 'Cupom conferido: 70 litros'
                                 where data = '2026-11-10'$$) = 1, 'correção com motivo é aceita');
reset role;
select teste.ok(teste.conta($$select 1 from public.auditoria where tabela = 'abastecimentos' and justificativa = 'Cupom conferido: 70 litros'
                              and antes ->> 'litros' = '66.000' and depois ->> 'litros' = '70.000'$$) = 1,
                'auditoria guarda o valor original e o motivo');
set local role authenticated;
select teste.erro('delete from public.abastecimentos', 'permission denied', 'abastecimento não é excluído');

-- cancelar o abastecimento corrige a divergência automaticamente (intervalo 2 deixa de existir)
select teste.ok(teste.afetadas($$update public.abastecimentos set cancelado = true, motivo_alteracao = 'Lançado em duplicidade por engano'
                                 where data = '2026-11-08'$$) = 1, 'cancelamento com motivo');
select teste.ok((select status = 'corrigido' and not condicao_ativa from public.divergencias_combustivel
                  where veiculo_id = '10000000-0000-0000-0000-000000000001' and tipo = 'consumo_acima'),
                'divergência cuja condição sumiu fica como corrigida, sem apagar o histórico');
select teste.ok((select distancia_km = 800 and litros = 70 from public.vw_consumo_intervalos where data_fim = '2026-11-10'),
                'cancelado sai do cálculo: intervalo passa a ir de 10.900 a 11.700 km');

-- divergências por lançamento (segundo veículo)
insert into public.abastecimentos (veiculo_id, data, km, combustivel, litros, valor_litro, valor_total, tanque_cheio) values
  ('10000000-0000-0000-0000-000000000002', '2026-11-01', 50000, 'diesel_s10', 100, 6.00, 600.00, false),
  ('10000000-0000-0000-0000-000000000002', '2026-11-02', 49000, 'diesel_s10', 350, 9.00, 100.00, false),
  ('10000000-0000-0000-0000-000000000002', '2026-11-05', 51000, 'diesel_s10',  80, 6.00, 480.00, false),
  ('10000000-0000-0000-0000-000000000002', '2026-11-05', 51000, 'diesel_s10',  80, 6.00, 480.00, false),
  ('10000000-0000-0000-0000-000000000002', '2026-11-05', 51020, 'diesel_s10',  20, 6.00, 120.00, false);
select teste.ok(teste.conta($$select 1 from public.divergencias_combustivel d join public.abastecimentos a on a.id = d.abastecimento_id
                              where a.data = '2026-11-02' and a.veiculo_id = '10000000-0000-0000-0000-000000000002'
                                and d.tipo in ('km_inferior', 'acima_capacidade', 'preco_diferente', 'total_incompativel')$$) = 4,
                'km menor, acima do tanque, preço fora do padrão e total incompatível são sinalizados');
select teste.ok(teste.conta($$select 1 from public.divergencias_combustivel where veiculo_id = '10000000-0000-0000-0000-000000000002' and tipo = 'duplicidade'$$) = 1,
                'possível duplicidade é sinalizada uma vez');
select teste.ok(teste.conta($$select 1 from public.divergencias_combustivel where veiculo_id = '10000000-0000-0000-0000-000000000002' and tipo = 'repetido_curto'$$) >= 1,
                'abastecimento repetido em curto intervalo é sinalizado');
-- recalcular não duplica alertas
update public.abastecimentos set observacoes = 'conferido', motivo_alteracao = 'Observação incluída'
 where veiculo_id = '10000000-0000-0000-0000-000000000002' and data = '2026-11-01';
select teste.ok((select count(*) = count(distinct (tipo, abastecimento_id)) from public.divergencias_combustivel),
                'nova análise não gera alerta repetido para o mesmo lançamento');

-- análise da divergência
select teste.erro($$select public.analisar_divergencia((select id from public.divergencias_combustivel where tipo = 'preco_diferente' limit 1), 'justificado', '', 1)$$,
                  'descreva a análise', 'justificar exige descrição');
select teste.ok((select (public.analisar_divergencia(d.id, 'justificado', 'Posto de estrada, preço conferido', d.versao)).status = 'justificado'
                   from public.divergencias_combustivel d where tipo = 'preco_diferente' limit 1),
                'responsável justifica a divergência');
reset role;

-- manutenção não vê informação financeira de combustível
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
set local role authenticated;
select teste.ok(teste.conta('select 1 from public.abastecimentos') = 0, 'manutenção não vê abastecimentos');
select teste.ok(teste.conta('select 1 from public.divergencias_combustivel') = 0, 'manutenção não vê divergências');
select teste.ok(teste.conta('select 1 from public.link_motorista') = 0, 'manutenção não vê o código do link');
select teste.ok(teste.conta('select 1 from public.leituras_km') > 0, 'manutenção consulta o histórico de km');
reset role;

-- ---------- Link do motorista (sem login) ----------
set local role anon;
select teste.erro($$select public.link_motorista_dados('codigo-errado')$$, 'Link inválido', 'link com código errado é recusado');
select teste.erro('select 1 from public.abastecimentos', 'permission denied', 'quem usa o link não lê abastecimentos');
select teste.erro('select 1 from public.motoristas', 'permission denied', 'quem usa o link não lê a tabela de motoristas');
reset role;
select set_config('teste.codigo', (select codigo from public.link_motorista), true);
-- fotos dos comprovantes (simulam o que a função link-comprovante grava no Storage)
insert into storage.objects (bucket_id, name) values
  ('comprovantes', 'link/30000000-0000-0000-0000-000000000001.jpg'),
  ('comprovantes', 'link/30000000-0000-0000-0000-000000000002.jpg'),
  ('comprovantes', 'link/30000000-0000-0000-0000-000000000003.jpg');
set local role anon;
select teste.ok((select jsonb_array_length(public.link_motorista_dados(current_setting('teste.codigo')) -> 'veiculos')) = 2,
                'link válido mostra só nomes e placas ativas');
select teste.ok((select (public.link_motorista_dados(current_setting('teste.codigo')) -> 'motoristas' -> 0) ?& array['id', 'nome']
                    and not (public.link_motorista_dados(current_setting('teste.codigo')) -> 'motoristas' -> 0) ? 'cnh_numero'),
                'o link não expõe CNH nem outros dados do motorista');
select teste.ok((public.link_registrar_abastecimento(current_setting('teste.codigo'), '30000000-0000-0000-0000-000000000001',
                   '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
                   (now() at time zone 'America/Sao_Paulo')::date, 12500, 150.5, 6.09, 'Posto Teste', true, null,
                   'link/30000000-0000-0000-0000-000000000001.jpg') ->> 'repetido') = 'false',
                'motorista registra o abastecimento pelo link');
select teste.ok((public.link_registrar_abastecimento(current_setting('teste.codigo'), '30000000-0000-0000-0000-000000000001',
                   '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
                   (now() at time zone 'America/Sao_Paulo')::date, 12500, 150.5, 6.09, 'Posto Teste', true, null,
                   'link/30000000-0000-0000-0000-000000000001.jpg') ->> 'repetido') = 'true',
                'reenvio (internet caiu) não duplica o lançamento');
select teste.erro($$select public.link_registrar_abastecimento(current_setting('teste.codigo'), '30000000-0000-0000-0000-000000000002',
                   '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
                   (now() at time zone 'America/Sao_Paulo')::date + 1, 12600, 100, 6, null, false, null,
                   'link/30000000-0000-0000-0000-000000000002.jpg')$$,
                  'últimos 7 dias', 'data futura é recusada no link');
reset role;
select teste.ok((select origem = 'link_motorista' and valor_total = 916.55 and criado_por is null
                   from public.abastecimentos where codigo_envio = '30000000-0000-0000-0000-000000000001'),
                'lançamento do link entra marcado como enviado pelo motorista, com total calculado (150,5 × 6,09 = 916,55)');
update public.configuracoes set valor = '1' where chave = 'link_envios_por_dia';
set local role anon;
select teste.erro($$select public.link_registrar_abastecimento(current_setting('teste.codigo'), '30000000-0000-0000-0000-000000000003',
                   '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
                   (now() at time zone 'America/Sao_Paulo')::date, 12600, 100, 6, null, false, null,
                   'link/30000000-0000-0000-0000-000000000003.jpg')$$,
                  'Limite de envios', 'limite de envios por placa e por dia');
reset role;

-- trocar o código invalida o link antigo
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select teste.ok(length(public.trocar_link_motorista()) >= 24, 'gestor troca o código do link');
reset role;
set local role anon;
select teste.erro($$select public.link_motorista_dados(current_setting('teste.codigo'))$$, 'Link inválido', 'código antigo deixa de funcionar');
select teste.erro('select public.trocar_link_motorista()', 'permission denied', 'quem usa o link não troca o código');
reset role;

rollback;
