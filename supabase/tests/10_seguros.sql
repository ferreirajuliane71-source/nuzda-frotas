begin;
\ir _auxiliares.inc

insert into public.veiculos (id, placa, marca, modelo, tipo_veiculo, combustivel, km_atual) values
  ('10000000-0000-0000-0000-000000000001', 'ABC1D23', 'Volvo', 'VM 270', 'Caminhão', 'diesel_s10', 9000),
  ('10000000-0000-0000-0000-000000000002', 'DEF4G56', 'Mercedes', 'Accelo', 'Caminhão', 'diesel_s10', 5000),
  ('10000000-0000-0000-0000-000000000003', 'GHI7J89', 'Iveco', 'Daily', 'Caminhão', 'diesel_s10', 3000);

select teste.ok((select not public and file_size_limit = 10485760 from storage.buckets where id = 'seguros'),
                'bucket de seguros é privado e limitado a 10 MB');

-- gestor cadastra a apólice
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
set local role authenticated;

select teste.erro($$insert into public.apolices (numero, seguradora, vigencia_inicio, vigencia_fim, premio_total)
                    values ('X1', 'Seguradora A', '2026-12-01', '2026-11-01', 100)$$, 'check', 'fim antes do início é recusado');

insert into public.apolices (id, numero, seguradora, corretora, vigencia_inicio, vigencia_fim, premio_total, forma_pagamento, parcelas, primeiro_vencimento, valor_segurado)
values ('20000000-0000-0000-0000-000000000001', '1234567', 'Seguradora A', 'Corretora B',
        (now() at time zone 'America/Sao_Paulo')::date - 300, (now() at time zone 'America/Sao_Paulo')::date + 10,
        1000.00, 'boleto', 3, (now() at time zone 'America/Sao_Paulo')::date - 290, 500000);

select teste.ok(teste.conta($$select 1 from public.apolice_parcelas where apolice_id = '20000000-0000-0000-0000-000000000001'$$) = 3,
                'parcelas geradas a partir da quantidade');
select teste.ok((select sum(valor) from public.apolice_parcelas where apolice_id = '20000000-0000-0000-0000-000000000001') = 1000.00
                and (select valor from public.apolice_parcelas where apolice_id = '20000000-0000-0000-0000-000000000001' and numero = 3) = 333.34,
                'soma das parcelas = prêmio (a última acerta os centavos)');

select teste.erro($$insert into public.apolices (numero, seguradora, vigencia_inicio, vigencia_fim, premio_total)
                    values ('1234567', ' seguradora a ', '2027-01-01', '2028-01-01', 10)$$, 'duplicate', 'mesmo número na mesma seguradora é recusado');

-- veículos vinculados com coberturas padrão "não informada"
insert into public.apolice_veiculos (id, apolice_id, veiculo_id, valor_segurado, fipe_percentual, guincho_km) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 300000, 100, 500),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 200000, 100, 300);
select teste.ok(teste.conta($$select 1 from public.apolice_coberturas where apolice_veiculo_id = '30000000-0000-0000-0000-000000000001'$$) = 14,
                'veículo vinculado recebe a lista padrão de coberturas');
select teste.ok(not exists (select 1 from public.apolice_coberturas where situacao <> 'nao_informada'),
                'nenhuma cobertura é presumida contratada');
select teste.erro($$insert into public.apolice_veiculos (apolice_id, veiculo_id) values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001')$$,
                  'duplicate', 'mesmo veículo duas vezes na apólice é recusado');

select teste.erro($$update public.apolice_coberturas set situacao = 'nao_contratada', franquia = 100
                    where apolice_veiculo_id = '30000000-0000-0000-0000-000000000001' and cobertura = 'vidros'$$,
                  'só valem para cobertura contratada', 'franquia em cobertura não contratada é recusada');
update public.apolice_coberturas set situacao = 'contratada', franquia = 10000, limite = 300000
 where apolice_veiculo_id = '30000000-0000-0000-0000-000000000001' and cobertura = 'casco';
update public.apolice_coberturas set situacao = 'contratada', franquia = 6000, limite = 200000
 where apolice_veiculo_id = '30000000-0000-0000-0000-000000000002' and cobertura = 'casco';
update public.apolice_coberturas set situacao = 'contratada', franquia = 800
 where apolice_veiculo_id = '30000000-0000-0000-0000-000000000001' and cobertura = 'vidros';
update public.apolice_coberturas set situacao = 'contratada', limite = 100000
 where apolice_veiculo_id = '30000000-0000-0000-0000-000000000001' and cobertura = 'danos_materiais';
update public.apolice_coberturas set situacao = 'nao_contratada'
 where apolice_veiculo_id = '30000000-0000-0000-0000-000000000001' and cobertura = 'refrigeracao';

select teste.ok((select media from public.vw_franquias_medias where cobertura = 'casco') = 8000,
                'média da franquia de casco só com casco');
select teste.ok((select media from public.vw_franquias_medias where cobertura = 'vidros') = 800,
                'franquia de vidros calculada à parte (não se mistura com casco)');

-- situação e vencimento
select teste.ok((select sinaleiro from public.vw_apolices_situacao where id = '20000000-0000-0000-0000-000000000001') = 'laranja',
                'faltando 10 dias o sinaleiro é laranja');
select teste.ok((select sinaleiro from public.vw_veiculos_seguro where veiculo_id = '10000000-0000-0000-0000-000000000001') = 'laranja'
                and (select franquia_casco from public.vw_veiculos_seguro where veiculo_id = '10000000-0000-0000-0000-000000000001') = 10000,
                'veículo mostra a apólice vigente e a franquia de casco');
select teste.ok((select sinaleiro from public.vw_veiculos_seguro where veiculo_id = '10000000-0000-0000-0000-000000000003') = 'sem_seguro',
                'veículo sem apólice aparece como sem seguro');

-- parcelas pagas entram nas despesas; o prêmio total não
update public.apolice_parcelas set data_pagamento = (now() at time zone 'America/Sao_Paulo')::date - 5, valor_pago = 333.33
 where apolice_id = '20000000-0000-0000-0000-000000000001' and numero = 1;
select teste.ok((select sum(valor) from public.vw_despesas where categoria = 'seguros') = 333.33,
                'despesa de seguro = só a parcela paga (sem contar o prêmio total)');
select teste.erro($$update public.apolice_parcelas set data_pagamento = null, valor_pago = null
                    where apolice_id = '20000000-0000-0000-0000-000000000001' and numero = 1$$,
                  'motivo para desfazer', 'desfazer pagamento exige motivo');
select teste.erro($$update public.apolice_parcelas set data_pagamento = '2099-01-01', valor_pago = 10
                    where apolice_id = '20000000-0000-0000-0000-000000000001' and numero = 2$$,
                  'não pode ser futura', 'pagamento com data futura é recusado');

-- arquivo da apólice vai para conferência
select teste.erro($$insert into public.apolice_arquivos (apolice_id, caminho) values ('20000000-0000-0000-0000-000000000001', 'a/50000000-0000-0000-0000-000000000001.pdf')$$,
                  'não foi recebido', 'PDF sem arquivo no armazenamento é recusado');
select teste.erro($$insert into storage.objects (bucket_id, name) values ('seguros', 'a/foto.jpg')$$,
                  'row-level security', 'só PDF no padrão de nome é aceito');
insert into storage.objects (bucket_id, name) values ('seguros', 'a/50000000-0000-0000-0000-000000000001.pdf');
insert into public.apolice_arquivos (id, apolice_id, caminho, nome_original, tamanho_bytes)
values ('60000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'a/50000000-0000-0000-0000-000000000001.pdf', 'apolice.pdf', 1000);
select teste.ok((select sinaleiro from public.vw_apolices_situacao where id = '20000000-0000-0000-0000-000000000001') = 'cinza',
                'com PDF aguardando conferência a apólice fica cinza');
update public.apolice_arquivos set status = 'conferido' where id = '60000000-0000-0000-0000-000000000001';
select teste.ok((select conferido_por from public.apolice_arquivos where id = '60000000-0000-0000-0000-000000000001') = '00000000-0000-0000-0000-00000000000b',
                'conferência registra quem conferiu');
select teste.erro($$update public.apolice_arquivos set status = 'descartado', motivo_alteracao = 'Errado demais' where true$$,
                  'já foi conferido', 'arquivo conferido não volta para outro estado');
select teste.erro('delete from public.apolice_arquivos where true', 'permission denied', 'arquivo nunca é apagado');

-- proposta de renovação
insert into public.propostas_seguro (id, apolice_id, seguradora, premio_total, vigencia_inicio, vigencia_fim)
values ('70000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'Seguradora C', 1100,
        (now() at time zone 'America/Sao_Paulo')::date + 10, (now() at time zone 'America/Sao_Paulo')::date + 375);
select teste.ok(teste.conta($$select 1 from public.proposta_coberturas where proposta_id = '70000000-0000-0000-0000-000000000001'$$) = 28,
                'proposta recebe veículos e coberturas da apólice como "não informada"');
select teste.ok(not exists (select 1 from public.proposta_coberturas where situacao <> 'nao_informada'),
                'proposta não presume cobertura');
update public.proposta_coberturas set situacao = 'contratada', franquia = 12000, limite = 300000
 where proposta_id = '70000000-0000-0000-0000-000000000001' and veiculo_id = '10000000-0000-0000-0000-000000000001' and cobertura = 'casco';
update public.proposta_coberturas set contemplado = false
 where proposta_id = '70000000-0000-0000-0000-000000000001' and veiculo_id = '10000000-0000-0000-0000-000000000002';
select teste.erro($$update public.propostas_seguro set status = 'aceita' where true$$, 'Renovar com esta proposta', 'aceitar só pela renovação');
select teste.erro($$update public.apolices set status = 'renovada' where true$$, 'Renovar apólice', 'renovar só pela função de renovação');

select public.renovar_apolice('20000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000001', '999888', 'Seguradora C',
       null, null, (now() at time zone 'America/Sao_Paulo')::date + 10, (now() at time zone 'America/Sao_Paulo')::date + 375,
       1100, 'pix', 1, null, 480000, null);
select teste.ok((select status from public.apolices where id = '20000000-0000-0000-0000-000000000001') = 'renovada',
                'apólice anterior fica como renovada (histórico preservado)');
select teste.ok((select count(*) from public.apolice_coberturas c join public.apolice_veiculos v on v.id = c.apolice_veiculo_id
                  where v.apolice_id = '20000000-0000-0000-0000-000000000001') = 28,
                'coberturas da anterior continuam intactas');
select teste.ok((select veiculos from public.vw_apolices_situacao where numero = '999888') = 1,
                'apólice nova só com o veículo contemplado na proposta');
select teste.ok((select c.franquia from public.apolice_coberturas c join public.apolice_veiculos v on v.id = c.apolice_veiculo_id
                  join public.apolices a on a.id = v.apolice_id where a.numero = '999888' and c.cobertura = 'casco') = 12000,
                'apólice nova usa as coberturas da proposta');
select teste.ok((select status from public.propostas_seguro where id = '70000000-0000-0000-0000-000000000001') = 'aceita',
                'proposta fica aceita com a apólice gerada');
select teste.erro($$select public.renovar_apolice('20000000-0000-0000-0000-000000000001', null, 'X', 'Y', null, null,
                    '2027-01-01', '2028-01-01', 1, null, 1, null, null, null)$$, 'Só uma apólice vigente', 'renovada não renova de novo');
select teste.erro($$update public.apolice_coberturas set franquia = 1 where apolice_veiculo_id = '30000000-0000-0000-0000-000000000001' and cobertura = 'casco'$$,
                  'histórico fica como estava', 'coberturas da apólice renovada ficam congeladas');
select teste.erro($$insert into public.apolice_veiculos (apolice_id, veiculo_id) values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003')$$,
                  'histórico fica como estava', 'apólice renovada não recebe veículo');
select teste.erro($$update public.apolices set status = 'cancelada' where numero = '999888'$$, 'motivo para cancelar', 'cancelar exige motivo');
select teste.erro('delete from public.apolices where true', 'permission denied', 'apólice nunca é apagada');
reset role;
select teste.ok(exists (select 1 from public.auditoria where tabela = 'apolices' and justificativa like 'Renovada pela apólice 999888%'),
                'renovação registrada na auditoria');

-- perfil manutenção e quem usa o link não veem seguros
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
set local role authenticated;
select teste.ok(teste.conta('select 1 from public.apolices') = 0, 'perfil manutenção não vê apólices');
select teste.ok(teste.conta('select 1 from public.apolice_coberturas') = 0, 'perfil manutenção não vê franquias');
select teste.ok(teste.conta($$select 1 from public.vw_despesas where categoria = 'seguros'$$) = 0, 'perfil manutenção não vê despesa de seguro');
select teste.ok(teste.conta($$select 1 from storage.objects where bucket_id = 'seguros'$$) = 0, 'perfil manutenção não vê os PDFs');
select teste.erro($$insert into public.apolices (numero, seguradora, vigencia_inicio, vigencia_fim, premio_total)
                    values ('M1', 'Seguradora M', '2027-01-01', '2028-01-01', 10)$$, 'row-level security', 'perfil manutenção não cadastra apólice');
select teste.erro($$select public.renovar_apolice('20000000-0000-0000-0000-000000000001', null, 'X', 'Y', null, null,
                    '2027-01-01', '2028-01-01', 1, null, 1, null, null, null)$$, 'Sem permissão', 'perfil manutenção não renova');
reset role;
set local role anon;
select teste.erro('select 1 from public.apolices', 'permission denied', 'quem usa o link não lê apólices');
select teste.erro('select 1 from public.vw_veiculos_seguro', 'permission denied', 'quem usa o link não lê seguro dos veículos');
select teste.ok(teste.conta($$select 1 from storage.objects where bucket_id = 'seguros'$$) = 0, 'quem usa o link não vê os PDFs');
reset role;

rollback;
