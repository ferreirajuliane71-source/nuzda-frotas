begin;
\ir _auxiliares.inc

select teste.ok(app.garantir_primeira_administradora() is null,
                'com usuários já cadastrados, nada muda');

-- Simula o login criado antes da publicação: zera os usuários do sistema
set local session_replication_role = replica;
delete from public.usuarios;
set local session_replication_role = origin;

select teste.ok(app.garantir_primeira_administradora() = (select id from auth.users order by created_at, id limit 1),
                'login mais antigo vira a primeira administradora');
select teste.ok((select suporte_tecnico from public.usuarios), 'e também o suporte técnico');
select teste.ok((select perfil from public.usuarios) = 'administradora' and (select count(*) from public.usuarios) = 1,
                'só um usuário criado, como administradora');

set local role authenticated;
select teste.erro('select app.garantir_primeira_administradora()', 'permission denied',
                  'a tela não consegue chamar a função');
reset role;

rollback;
