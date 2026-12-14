-- Incluído no início de cada teste (dentro da transação, que termina em rollback).
set local client_min_messages = warning;
create schema teste;
grant usage on schema teste to anon, authenticated;

create function teste.ok(condicao boolean, descricao text) returns text
language plpgsql as $$
begin
  if condicao is not true then
    raise exception 'FALHA: %', descricao;
  end if;
  raise notice 'ok - %', descricao;
  return 'ok - ' || descricao;
end $$;

-- Executa o comando e exige que dê erro contendo o trecho informado
create function teste.erro(comando text, trecho text, descricao text) returns text
language plpgsql as $$
begin
  begin
    execute comando;
  exception when others then
    if position(lower(trecho) in lower(sqlerrm)) > 0 then
      raise notice 'ok - %', descricao;
      return 'ok - ' || descricao;
    end if;
    raise exception 'FALHA: % (erro diferente: %)', descricao, sqlerrm;
  end;
  raise exception 'FALHA: % (o comando deveria ter dado erro)', descricao;
end $$;

-- Conta linhas visíveis para o papel atual
create function teste.conta(consulta text) returns bigint
language plpgsql as $$
declare n bigint;
begin
  execute 'select count(*) from (' || consulta || ') q' into n;
  return n;
end $$;

-- Linhas afetadas por um comando (0 quando o RLS bloqueia em silêncio)
create function teste.afetadas(comando text) returns bigint
language plpgsql as $$
declare n bigint;
begin
  execute comando;
  get diagnostics n = row_count;
  return n;
end $$;

grant execute on all functions in schema teste to anon, authenticated;

-- Usuários de teste
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'adm@teste.local', '{}', '{"nome":"Adm Teste"}'),
  ('00000000-0000-0000-0000-00000000000b', 'gestor@teste.local', '{"perfil":"gestor"}', '{"nome":"Gestor Teste"}'),
  ('00000000-0000-0000-0000-00000000000c', 'manut@teste.local', '{"perfil":"manutencao"}', '{"nome":"Manut Teste"}'),
  ('00000000-0000-0000-0000-00000000000d', 'sem@teste.local', '{"perfil":"motorista"}', '{}'),
  ('00000000-0000-0000-0000-00000000000e', 'tardio@teste.local', '{}', '{"nome":"Perfil Tardio"}');
-- como o Supabase Auth faz: grava o app_metadata logo depois de criar o login
update auth.users set raw_app_meta_data = '{"provider":"email","perfil":"gestor"}' where email = 'tardio@teste.local';
