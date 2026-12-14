-- Funções de apoio aos testes. Ficam no schema "teste", criado e apagado por cada arquivo.
-- Este arquivo só confere que as auxiliares carregam; cada teste inclui o bloco abaixo.
begin;
\ir _auxiliares.inc
select teste.ok(true, 'auxiliares carregadas');
rollback;
