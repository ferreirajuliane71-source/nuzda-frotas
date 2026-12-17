begin;
\ir _auxiliares.inc
grant usage on schema teste to service_role;
grant execute on all functions in schema teste to service_role;

-- Preparação (como dono do banco)
insert into public.veiculos (id, placa, marca, modelo, tipo_veiculo, combustivel, km_atual)
values ('10000000-0000-0000-0000-000000000001', 'ABC1D23', 'Volvo', 'VM 270', 'Caminhão', 'diesel_s10', 9000);
insert into public.motoristas (id, nome_completo) values ('20000000-0000-0000-0000-000000000001', 'João da Silva');
select set_config('teste.codigo', (select codigo from public.link_motorista), true);

select teste.ok((select not public and file_size_limit = 3145728 from storage.buckets where id = 'comprovantes'),
                'bucket de comprovantes é privado e limitado a 3 MB');

-- ---------- Conferência feita pela função link-foto (chave de serviço) ----------
set local role anon;
select teste.erro($$select public.link_conferir_foto(current_setting('teste.codigo'), gen_random_uuid(), 'comprovante')$$,
                  'permission denied', 'quem usa o link não chama a conferência direto');
reset role;
set local role authenticated;
select teste.erro($$select public.link_conferir_foto(current_setting('teste.codigo'), gen_random_uuid(), 'comprovante')$$,
                  'permission denied', 'usuário do painel não chama a conferência');
reset role;
set local role service_role;
select teste.erro($$select public.link_conferir_foto('codigo-errado', gen_random_uuid(), 'comprovante')$$, 'Link inválido',
                  'foto com código de link errado é recusada');
select teste.ok(public.link_conferir_foto(current_setting('teste.codigo'), '30000000-0000-0000-0000-000000000001', 'comprovante')
                  = 'link/30000000-0000-0000-0000-000000000001.jpg',
                'conferência devolve o caminho da foto do envio');
reset role;

-- ---------- Foto obrigatória no link ----------
set local role anon;
select teste.erro($$select public.link_registrar_abastecimento(current_setting('teste.codigo'), '30000000-0000-0000-0000-000000000001',
                   '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
                   (now() at time zone 'America/Sao_Paulo')::date, 9500, 100, 6, null, false, null, null)$$,
                  'foto do comprovante', 'sem foto o motorista não consegue registrar o abastecimento');
select teste.erro($$select public.link_registrar_abastecimento(current_setting('teste.codigo'), '30000000-0000-0000-0000-000000000001',
                   '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
                   (now() at time zone 'America/Sao_Paulo')::date, 9500, 100, 6, null, false, null,
                   'link/30000000-0000-0000-0000-000000000001.jpg')$$,
                  'foto do comprovante', 'foto que não chegou ao armazenamento é recusada');
reset role;
insert into storage.objects (bucket_id, name) values
  ('comprovantes', 'link/30000000-0000-0000-0000-000000000001.jpg'),
  ('comprovantes', 'link/30000000-0000-0000-0000-000000000009.jpg');
set local role anon;
select teste.erro($$select public.link_registrar_abastecimento(current_setting('teste.codigo'), '30000000-0000-0000-0000-000000000001',
                   '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
                   (now() at time zone 'America/Sao_Paulo')::date, 9500, 100, 6, null, false, null,
                   'link/30000000-0000-0000-0000-000000000009.jpg')$$,
                  'foto do comprovante', 'não aceita a foto de outro envio');
select teste.ok((public.link_registrar_abastecimento(current_setting('teste.codigo'), '30000000-0000-0000-0000-000000000001',
                   '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
                   (now() at time zone 'America/Sao_Paulo')::date, 9500, 100, 6, null, false, null,
                   'link/30000000-0000-0000-0000-000000000001.jpg') ->> 'repetido') = 'false',
                'com a foto enviada o abastecimento é registrado');
select teste.ok(teste.conta('select 1 from storage.objects') = 0, 'quem usa o link não vê nada no armazenamento');
reset role;
select teste.ok((select comprovante = 'link/30000000-0000-0000-0000-000000000001.jpg' from public.abastecimentos
                  where codigo_envio = '30000000-0000-0000-0000-000000000001'),
                'lançamento guarda o caminho do comprovante');
set local role service_role;
select teste.erro($$select public.link_conferir_foto(current_setting('teste.codigo'), '30000000-0000-0000-0000-000000000001', 'comprovante')$$,
                  'já foi registrado', 'não aceita nova foto para envio já registrado');
reset role;

-- ---------- Painel ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select teste.ok(teste.conta($$select 1 from storage.objects where bucket_id = 'comprovantes'$$) = 2, 'gestor vê os comprovantes');
select teste.erro($$update public.abastecimentos set comprovante = null, motivo_alteracao = 'teste'
                    where codigo_envio = '30000000-0000-0000-0000-000000000001'$$,
                  'não pode ser removido', 'comprovante enviado pelo motorista não pode ser removido');
select teste.erro($$insert into public.abastecimentos (veiculo_id, data, km, combustivel, litros, valor_litro, valor_total, comprovante)
                    values ('10000000-0000-0000-0000-000000000001', '2026-11-01', 9100, 'diesel_s10', 10, 6, 60,
                            'painel/40000000-0000-0000-0000-000000000001.jpg')$$,
                  'não foi recebida', 'painel não grava caminho de foto que não existe');
insert into storage.objects (bucket_id, name) values ('comprovantes', 'painel/40000000-0000-0000-0000-000000000001.jpg');
select teste.erro($$insert into storage.objects (bucket_id, name) values ('comprovantes', 'link/40000000-0000-0000-0000-000000000002.jpg')$$,
                  'row-level security', 'painel não grava na pasta do link');
insert into public.abastecimentos (veiculo_id, data, km, combustivel, litros, valor_litro, valor_total)
values ('10000000-0000-0000-0000-000000000001', '2026-11-01', 9100, 'diesel_s10', 10, 6, 60);
update public.abastecimentos set comprovante = 'painel/40000000-0000-0000-0000-000000000001.jpg', motivo_alteracao = 'cupom chegou'
 where km = 9100;
select teste.ok(teste.conta($$select 1 from public.abastecimentos where comprovante like 'painel/%'$$) = 1,
                'no painel a foto é opcional e pode ser anexada depois');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
set local role authenticated;
select teste.ok(teste.conta($$select 1 from storage.objects where bucket_id = 'comprovantes'$$) = 0, 'manutenção não vê comprovantes');
select teste.erro($$insert into storage.objects (bucket_id, name) values ('comprovantes', 'painel/40000000-0000-0000-0000-000000000003.jpg')$$,
                  'row-level security', 'manutenção não envia comprovantes');
reset role;

rollback;
