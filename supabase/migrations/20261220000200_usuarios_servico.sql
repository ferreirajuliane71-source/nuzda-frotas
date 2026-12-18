-- Correção (18/12/2026): a função de servidor admin-usuarios lê e grava public.usuarios com a chave de serviço.
-- Em projetos Supabase recentes o papel service_role não recebe permissão automática nas tabelas novas,
-- então a leitura do perfil falhava e a tela mostrava "Somente a administradora pode gerenciar usuários".
-- Permissão explícita e mínima: só a tabela de usuários, só o necessário.
grant select, insert, update on public.usuarios to service_role;
