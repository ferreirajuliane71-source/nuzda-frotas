begin;
\ir _auxiliares.inc

insert into public.veiculos (id, placa, marca, modelo, tipo_veiculo, combustivel, km_atual)
values ('10000000-0000-0000-0000-000000000001', 'ABC1D23', 'Volvo', 'VM 270', 'Caminhão', 'diesel_s10', 9000);
insert into public.manutencoes (id, veiculo_id, data_identificacao, tipo, categoria, descricao_problema)
values ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '2026-11-01', 'corretiva', 'freios', 'Pastilhas gastas');

select teste.ok((select not public and file_size_limit = 5242880 from storage.buckets where id = 'manutencoes'),
                'bucket de anexos é privado e limitado a 5 MB');

-- manutenção (perfil) envia orçamento
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
set local role authenticated;
select teste.erro($$insert into public.manutencao_anexos (manutencao_id, tipo, caminho)
                    values ('40000000-0000-0000-0000-000000000001', 'orcamento', 'm/50000000-0000-0000-0000-000000000001.pdf')$$,
                  'não foi recebido', 'anexo sem arquivo no armazenamento é recusado');
select teste.erro($$insert into storage.objects (bucket_id, name) values ('manutencoes', 'outra/pasta.pdf')$$,
                  'row-level security', 'arquivo fora do padrão de nome é recusado');
insert into storage.objects (bucket_id, name) values ('manutencoes', 'm/50000000-0000-0000-0000-000000000001.pdf');
insert into public.manutencao_anexos (manutencao_id, tipo, descricao, caminho, nome_original, tamanho_bytes)
values ('40000000-0000-0000-0000-000000000001', 'orcamento', 'Orçamento oficina', 'm/50000000-0000-0000-0000-000000000001.pdf', 'orc.pdf', 1000);
select teste.ok(teste.conta('select 1 from public.manutencao_anexos') = 1, 'perfil manutenção anexa orçamento');
select teste.ok(teste.conta($$select 1 from storage.objects where bucket_id = 'manutencoes'$$) = 1, 'perfil manutenção vê o arquivo');
select teste.erro($$update public.manutencao_anexos set caminho = 'm/50000000-0000-0000-0000-000000000009.pdf' where true$$,
                  'permission denied', 'arquivo anexado não pode ser trocado');
select teste.erro($$update public.manutencao_anexos set cancelado = true where true$$, 'motivo para remover', 'remover exige motivo');
select teste.ok(teste.afetadas($$update public.manutencao_anexos set cancelado = true, motivo_alteracao = 'Enviado na manutenção errada' where true$$) = 1,
                'anexo removido com motivo (fica no histórico)');
select teste.erro('delete from public.manutencao_anexos where true', 'permission denied', 'anexo nunca é apagado');
reset role;
select teste.ok(exists (select 1 from public.auditoria where tabela = 'manutencao_anexos' and justificativa = 'Enviado na manutenção errada'),
                'remoção registrada na auditoria com o motivo');

-- quem usa o link do motorista não vê nada
set local role anon;
select teste.erro('select 1 from public.manutencao_anexos', 'permission denied', 'quem usa o link não lê anexos');
select teste.ok(teste.conta($$select 1 from storage.objects where bucket_id = 'manutencoes'$$) = 0, 'quem usa o link não vê os arquivos');
reset role;

rollback;
