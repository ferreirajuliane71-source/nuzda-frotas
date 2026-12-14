-- Login criado no painel do Supabase ANTES da publicação do banco não passa pelo gatilho
-- de novo usuário. Se ainda não existe nenhum usuário do sistema, o login mais antigo
-- vira a primeira administradora. Não faz nada quando já existem usuários.
create function app.garantir_primeira_administradora()
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id    uuid;
  v_email text;
  v_nome  text;
begin
  if exists (select 1 from public.usuarios) then
    return null;
  end if;

  select u.id, u.email, coalesce(nullif(btrim(u.raw_user_meta_data ->> 'nome'), ''), split_part(u.email, '@', 1))
    into v_id, v_email, v_nome
    from auth.users u
   order by u.created_at, u.id
   limit 1;

  if v_id is null then
    return null;
  end if;

  insert into public.usuarios (id, nome, email, perfil) values (v_id, v_nome, coalesce(v_email, ''), 'administradora');
  return v_id;
end
$$;

revoke all on function app.garantir_primeira_administradora() from public, anon, authenticated;

select app.garantir_primeira_administradora();
