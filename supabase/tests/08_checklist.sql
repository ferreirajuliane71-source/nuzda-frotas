begin;
\ir _auxiliares.inc

-- Preparação (como dono do banco)
insert into public.veiculos (id, placa, marca, modelo, tipo_veiculo, combustivel, km_atual, bau_refrigerado)
values ('10000000-0000-0000-0000-000000000001', 'ABC1D23', 'Volvo', 'VM 270', 'Caminhão', 'diesel_s10', 9000, false),
       ('10000000-0000-0000-0000-000000000002', 'REF1R23', 'Mercedes', 'Accelo', 'Caminhão', 'diesel_s10', 5000, true);
insert into public.veiculos (id, placa, marca, modelo, tipo_veiculo, combustivel, km_atual, sujeito_checklist)
values ('10000000-0000-0000-0000-000000000003', 'CAR1A23', 'Fiat', 'Strada', 'Utilitário', 'gasolina', 1000, false);
insert into public.motoristas (id, nome_completo) values ('20000000-0000-0000-0000-000000000001', 'João da Silva');
select set_config('teste.codigo', (select codigo from public.link_motorista), true);

select teste.ok((select count(*) = 13 and count(*) filter (where critico) = 5 and count(*) filter (where so_refrigerado) = 2
                   from public.checklist_itens), '13 itens padrão, 5 críticos e 2 só para baú refrigerado');

-- respostas montadas como o formulário faz: tudo conforme, com exceções
create function pg_temp.respostas(p_refrigerado boolean, p_nc text[], p_descr text default 'Problema visto na inspeção')
returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('item_id', id,
           'resposta', case when descricao = any (p_nc) then 'nao_conforme' else 'conforme' end,
           'descricao', case when descricao = any (p_nc) then p_descr end) order by ordem)
    from public.checklist_itens where ativo and (not so_refrigerado or p_refrigerado)
$$;
select set_config('teste.ok', pg_temp.respostas(false, '{}')::text, true);
select set_config('teste.nc', pg_temp.respostas(false, array['Freios e freio de estacionamento', 'Estepe'])::text, true);
select set_config('teste.nc_sem_descr', pg_temp.respostas(false, array['Estepe'], null)::text, true);
select set_config('teste.faltando', (pg_temp.respostas(false, '{}') - 0)::text, true);
select set_config('teste.ref_sem_bau', pg_temp.respostas(false, '{}')::text, true);
select set_config('teste.ref_ok', pg_temp.respostas(true, '{}')::text, true);
select set_config('teste.estepe', pg_temp.respostas(false, array['Estepe'], 'Estepe murcho de novo')::text, true);
insert into storage.objects (bucket_id, name) values
  ('checklists', 'link/30000000-0000-0000-0000-000000000002-1.jpg'),
  ('checklists', 'link/30000000-0000-0000-0000-000000000002-2.jpg');
grant usage on schema teste to service_role;
grant execute on all functions in schema teste to service_role;

select teste.ok(not exists (select 1 from public.checklist_semana()), 'sem nenhum checklist enviado, o controle semanal ainda não começou');

-- ---------- Link do motorista ----------
set local role anon;
select teste.ok((select jsonb_array_length(d -> 'itens') = 13 and (d -> 'max_fotos')::int = 3
                        and (d -> 'veiculos' -> 2 ->> 'refrigerado')::boolean
                   from (select public.link_motorista_dados(current_setting('teste.codigo')) d) x),
                'link traz os itens do checklist e se a placa tem baú refrigerado');
select teste.erro('select 1 from public.checklists', 'permission denied', 'quem usa o link não lê checklists');
select teste.erro('select 1 from public.pendencias', 'permission denied', 'quem usa o link não lê pendências');
select teste.erro($$select public.link_registrar_checklist('codigo-errado', gen_random_uuid(), '20000000-0000-0000-0000-000000000001',
                    '10000000-0000-0000-0000-000000000001', 9100, current_setting('teste.ok')::jsonb, null, null)$$,
                  'Link inválido', 'código errado é recusado');
select teste.erro($$select public.link_registrar_checklist(current_setting('teste.codigo'), gen_random_uuid(), '20000000-0000-0000-0000-000000000001',
                    '10000000-0000-0000-0000-000000000001', null, current_setting('teste.ok')::jsonb, null, null)$$,
                  'quilometragem', 'km é obrigatória');
select teste.erro($$select public.link_registrar_checklist(current_setting('teste.codigo'), gen_random_uuid(), '20000000-0000-0000-0000-000000000001',
                    '10000000-0000-0000-0000-000000000001', 9100, current_setting('teste.faltando')::jsonb, null, null)$$,
                  'Responda todos os itens', 'todos os itens precisam de resposta');
select teste.erro($$select public.link_registrar_checklist(current_setting('teste.codigo'), gen_random_uuid(), '20000000-0000-0000-0000-000000000001',
                    '10000000-0000-0000-0000-000000000001', 9100, current_setting('teste.nc_sem_descr')::jsonb, null, null)$$,
                  'Descreva o problema', 'Não conforme exige descrição');
select teste.erro($$select public.link_registrar_checklist(current_setting('teste.codigo'), gen_random_uuid(), '20000000-0000-0000-0000-000000000001',
                    '10000000-0000-0000-0000-000000000002', 5100, current_setting('teste.ref_sem_bau')::jsonb, null, null)$$,
                  'Responda todos os itens', 'placa com baú refrigerado exige os itens do baú');
select teste.erro($$select public.link_registrar_checklist(current_setting('teste.codigo'), gen_random_uuid(), '20000000-0000-0000-0000-000000000001',
                    '10000000-0000-0000-0000-000000000001', 9100, current_setting('teste.ref_ok')::jsonb, null, null)$$,
                  'Recarregue', 'placa sem baú não aceita itens do baú');
select teste.erro($$select public.link_registrar_checklist(current_setting('teste.codigo'), '30000000-0000-0000-0000-000000000002',
                    '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 9100,
                    current_setting('teste.nc')::jsonb, null, array['link/30000000-0000-0000-0000-000000000002-1.jpg',
                    'link/30000000-0000-0000-0000-000000000002-3.jpg'])$$,
                  'fotos não foi recebida', 'foto que não chegou é recusada');

-- 1º checklist: freios (crítico) e estepe não conformes, com 2 fotos
select set_config('teste.r1', public.link_registrar_checklist(current_setting('teste.codigo'), '30000000-0000-0000-0000-000000000002',
         '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 9100,
         current_setting('teste.nc')::jsonb, 'Barulho ao frear', array['link/30000000-0000-0000-0000-000000000002-1.jpg',
         'link/30000000-0000-0000-0000-000000000002-2.jpg'])::text, true);
select teste.ok((current_setting('teste.r1')::jsonb ->> 'repetido') = 'false'
                and (current_setting('teste.r1')::jsonb -> 'criticos') = '["Freios e freio de estacionamento"]'::jsonb,
                'checklist registrado e devolve os itens críticos para o aviso');
select teste.ok((public.link_registrar_checklist(current_setting('teste.codigo'), '30000000-0000-0000-0000-000000000002',
         '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 9100,
         current_setting('teste.nc')::jsonb, 'Barulho ao frear', null) ->> 'repetido') = 'true',
                'reenvio (internet caiu) não duplica');
reset role;

select teste.ok((select data = (now() at time zone 'America/Sao_Paulo')::date and nao_conformes = 2 and criticos = 1
                        and cardinality(fotos) = 2 from public.checklists), 'data do servidor, contagem de não conformes e fotos');
select teste.ok(teste.conta('select 1 from public.checklist_respostas') = 11, '11 respostas (sem os itens do baú)');
select teste.ok((select count(*) = 2 and count(*) filter (where prioridade = 'critica' and critico) = 1
                        and count(*) filter (where prioridade = 'media') = 1 and bool_and(status = 'aguardando_analise')
                   from public.pendencias), 'cada não conforme vira pendência; crítico com prioridade crítica');
select teste.ok(exists (select 1 from public.leituras_km where origem = 'checklist' and km = 9100), 'km do checklist entra no histórico');

-- 2º checklist: estepe de novo (soma na mesma pendência) e freios ok (não fecha a pendência)
set local role anon;
select teste.ok((public.link_registrar_checklist(current_setting('teste.codigo'), '30000000-0000-0000-0000-000000000003',
         '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 8000,
         current_setting('teste.estepe')::jsonb, null, null) -> 'avisos' ->> 0) like '%menor que a última registrada%',
                'km menor que a última gera aviso (o checklist é aceito)');
reset role;
select teste.ok((select ocorrencias = 2 and ultima_descricao = 'Estepe murcho de novo' from public.pendencias
                  where item_descricao = 'Estepe'), 'repetição soma na pendência aberta (2 ocorrências)');
select teste.ok((select status = 'aguardando_analise' from public.pendencias where critico),
                'checklist sem problema no item NÃO fecha a pendência');
select teste.ok(teste.conta('select 1 from public.pendencias') = 2, 'nenhuma pendência duplicada');

-- ---------- Controle semanal ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select teste.ok((select count(*) = 2 from public.checklist_semana()), 'só placas ativas sujeitas a checklist entram no controle');
select teste.ok((select checklists = 2 and sinaleiro = 'amarelo' from public.checklist_semana() where placa = 'ABC1D23'),
                'semana com 2 checklists; o último tem não conforme não crítico = amarelo');
select teste.ok((select sinaleiro = 'cinza' and checklists = 0 from public.checklist_semana() where placa = 'REF1R23'),
                'placa sem checklist na semana = cinza');
select teste.erro($$insert into public.checklist_dispensas (veiculo_id, semana, justificativa)
                    values ('10000000-0000-0000-0000-000000000002', date_trunc('week', now())::date, 'oi')$$,
                  'check', 'dispensa exige justificativa');
insert into public.checklist_dispensas (veiculo_id, semana, justificativa)
values ('10000000-0000-0000-0000-000000000002', date_trunc('week', (now() at time zone 'America/Sao_Paulo')::date)::date, 'Veículo parado na oficina');
select teste.ok((select sinaleiro = 'dispensado' from public.checklist_semana() where placa = 'REF1R23'), 'dispensa com justificativa');
select teste.ok(not exists (select 1 from public.checklist_semana(((now() at time zone 'America/Sao_Paulo')::date - 7))),
                'semanas antes do primeiro checklist não entram no controle');

-- ---------- Tratamento das pendências ----------
select teste.erro($$update public.pendencias set status = 'resolvida' where item_descricao = 'Estepe'$$,
                  'descreva o que foi feito', 'encerrar pendência exige descrição');
select teste.ok(teste.afetadas($$update public.pendencias set status = 'resolvida', resolucao = 'Estepe calibrado na borracharia'
                                  where item_descricao = 'Estepe'$$) = 1, 'gestor resolve a pendência');
select teste.ok((select resolvida_por = '00000000-0000-0000-0000-00000000000b' and resolvida_em is not null
                   from public.pendencias where item_descricao = 'Estepe'), 'registra quem resolveu e quando');
select teste.erro($$update public.pendencias set status = 'em_analise' where item_descricao = 'Estepe'$$,
                  'motivo para reabrir', 'reabrir exige motivo');
select teste.erro($$update public.checklists set km = 1 where true$$, 'permission denied', 'conteúdo do checklist não é editável');
select teste.erro($$update public.checklists set cancelado = true where km = 8000$$, 'motivo do cancelamento', 'cancelar checklist exige motivo');
select teste.ok(teste.afetadas($$update public.checklists set cancelado = true, motivo_alteracao = 'Motorista enviou a placa errada' where km = 8000$$) = 1,
                'gestor cancela checklist com motivo');
reset role;
select teste.ok((select cancelado from public.leituras_km where origem = 'checklist' and km = 8000), 'km do checklist cancelado sai do histórico');

-- manutenção nasce da pendência e fica vinculada
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
set local role authenticated;
select teste.ok(teste.conta('select 1 from public.pendencias') = 2, 'manutenção vê as pendências');
select teste.ok(teste.conta('select 1 from public.checklists') = 2, 'manutenção vê os checklists');
select teste.ok(teste.conta($$select 1 from storage.objects where bucket_id = 'checklists'$$) = 2, 'manutenção vê as fotos do checklist');
select teste.ok((select (public.manutencao_da_pendencia(p.id, 'freios', null, null, p.versao)).origem = 'checklist'
                   from public.pendencias p where p.critico), 'manutenção aberta a partir da pendência');
select teste.ok((select status = 'em_manutencao' and manutencao_id is not null from public.pendencias where critico),
                'pendência fica em manutenção e vinculada');
select teste.ok((select m.km = 9100 and m.prioridade = 'critica' and m.descricao_problema like 'Freios%Problema visto%'
                   from public.manutencoes m join public.pendencias p on p.manutencao_id = m.id),
                'manutenção herda km, prioridade e descrição do checklist');
select teste.ok(teste.afetadas($$update public.checklists set cancelado = true, motivo_alteracao = 'teste de permissão' where true$$) = 0,
                'manutenção não cancela checklist');
select teste.erro($$insert into public.checklist_dispensas (veiculo_id, semana, justificativa)
                    values ('10000000-0000-0000-0000-000000000001', '2026-11-02', 'Sem permissão aqui')$$,
                  'row-level security', 'manutenção não dispensa checklist');
reset role;

-- ---------- Itens ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select teste.ok(teste.afetadas($$update public.checklist_itens set ativo = false, motivo_alteracao = 'Frota sem estepe'
                                  where descricao = 'Estepe'$$) = 1, 'gestor inativa um item');
reset role;
set local role anon;
select teste.ok((select jsonb_array_length(public.link_motorista_dados(current_setting('teste.codigo')) -> 'itens')) = 12,
                'item inativo some do link');
reset role;
select teste.ok((select count(*) = 1 from public.checklist_respostas where item_descricao = 'Estepe' and resposta = 'nao_conforme'
                   and checklist_id = (select id from public.checklists where km = 9100)),
                'histórico das respostas antigas é preservado');

rollback;
