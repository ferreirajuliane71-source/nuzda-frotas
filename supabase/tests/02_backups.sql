-- Registro de backups e regra de "backup devido"
begin;
\ir _auxiliares.inc

select teste.ok(public.backup_devido(), 'sem nenhum backup, o backup é devido');
insert into public.execucoes_backup (tipo, status, inicio, tamanho_bytes, destino)
values ('banco', 'falha', now() - interval '2 minutes', null, 'github');
select teste.ok(public.backup_devido(), 'backup com falha não conta: continua devido');
insert into public.execucoes_backup (tipo, status, inicio, tamanho_bytes, destino)
values ('banco', 'sucesso', now() - interval '1 minute', 12345, 'github+google-drive');
select teste.ok(not public.backup_devido(), 'logo após um backup com sucesso, não é devido');
update public.execucoes_backup set fim = now() - interval '23 hours 50 minutes' where status = 'sucesso';
select teste.ok(public.backup_devido(), 'perto de completar 24 h, volta a ser devido');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select teste.erro($$update public.configuracoes set valor = '8' where chave = 'backup_frequencia_horas'$$,
                  '6, 12 ou 24', 'frequência de backup só aceita 6, 12 ou 24 horas');
select teste.ok(teste.afetadas($$update public.configuracoes set valor = '12' where chave = 'backup_frequencia_horas'$$) = 1,
                'administradora muda a frequência para 12 h');
select teste.ok(teste.conta('select 1 from public.execucoes_backup') = 2, 'administradora vê o histórico de backups');
select teste.erro($$insert into public.execucoes_backup (tipo, status, inicio) values ('banco', 'sucesso', now())$$,
                  'permission denied', 'ninguém registra backup pela tela');
select teste.erro('select public.backup_devido()', 'permission denied', 'a função de agenda não é exposta às telas');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
set local role authenticated;
select teste.ok(teste.conta('select 1 from public.execucoes_backup') = 0, 'manutenção não vê os backups');
reset role;
rollback;
