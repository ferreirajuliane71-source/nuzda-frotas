begin;
\ir _auxiliares.inc

select teste.ok((select suporte_tecnico from public.usuarios where email = 'adm@teste.local'),
                'primeiro usuário cadastrado é o suporte técnico');
select teste.ok((select count(*) from public.usuarios where suporte_tecnico) = 1,
                'só existe um suporte técnico');

-- a proprietária: outra administradora, sem suporte técnico
update public.usuarios set perfil = 'administradora' where email = 'gestor@teste.local';

-- suporte técnico vê a capacidade
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select teste.ok((select count(*) from public.uso_armazenamento()) = 1, 'suporte técnico vê o uso de armazenamento');
select teste.ok(teste.conta($$select 1 from public.configuracoes where chave like 'capacidade\_%'$$) = 2,
                'suporte técnico vê os limites do plano');
select teste.ok(teste.afetadas($$update public.configuracoes set valor = '600' where chave = 'capacidade_banco_mb'$$) = 1,
                'suporte técnico ajusta o limite do plano');
select teste.erro($$update public.usuarios set suporte_tecnico = false where email = 'adm@teste.local'$$,
                  'permission denied', 'a marcação de suporte técnico não muda pela tela');
reset role;

-- outra administradora não vê
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select teste.erro('select * from public.uso_armazenamento()', 'Sem permissão',
                  'outra administradora não vê o uso de armazenamento');
select teste.ok(teste.conta($$select 1 from public.configuracoes where chave like 'capacidade\_%'$$) = 0,
                'outra administradora não vê os limites do plano');
select teste.ok(teste.afetadas($$update public.configuracoes set valor = '1' where chave = 'capacidade_banco_mb'$$) = 0,
                'outra administradora não altera os limites do plano');
select teste.ok(teste.afetadas($$update public.configuracoes set valor = '20' where chave = 'cnh_alerta_dias'$$) = 1,
                'outra administradora continua alterando os demais parâmetros');
select teste.erro($$update public.usuarios set suporte_tecnico = true where email = 'gestor@teste.local'$$,
                  'permission denied', 'ninguém se marca como suporte técnico');
reset role;

-- suporte técnico inativo perde o acesso
update public.usuarios set ativo = false where email = 'adm@teste.local';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select teste.erro('select * from public.uso_armazenamento()', 'Sem permissão', 'suporte técnico inativo não vê a capacidade');
reset role;

rollback;
