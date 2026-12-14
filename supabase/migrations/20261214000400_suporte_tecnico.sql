-- Capacidade do plano (uso do banco e dos arquivos) visível só para o suporte técnico,
-- não para a proprietária nem para os demais usuários.
-- O suporte técnico é o primeiro usuário cadastrado no sistema; a marcação não pode ser
-- alterada pelas telas (só por migração).

alter table public.usuarios add column suporte_tecnico boolean not null default false;

create function app.suporte_tecnico()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select u.suporte_tecnico and u.ativo from public.usuarios u where u.id = auth.uid()), false)
$$;
grant execute on function app.suporte_tecnico() to authenticated, service_role;

-- Marca o primeiro usuário já existente (produção)
update public.usuarios set suporte_tecnico = true
 where id = (select id from public.usuarios order by criado_em, id limit 1);

-- Novos bancos: o primeiro login cadastrado já nasce administradora e suporte técnico
create or replace function app.novo_usuario_auth()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_perfil  public.perfil_usuario;
  v_nome    text;
  v_suporte boolean := false;
begin
  if exists (select 1 from public.usuarios where id = new.id) then
    return new;
  end if;

  if tg_op = 'INSERT' and not exists (select 1 from public.usuarios) then
    v_perfil := 'administradora';
    v_suporte := true;
  else
    begin
      v_perfil := nullif(new.raw_app_meta_data ->> 'perfil', '')::public.perfil_usuario;
    exception when invalid_text_representation then
      v_perfil := null;
    end;
  end if;

  if v_perfil is null then
    return new;
  end if;

  v_nome := coalesce(nullif(btrim(new.raw_user_meta_data ->> 'nome'), ''), split_part(new.email, '@', 1));
  insert into public.usuarios (id, nome, email, perfil, suporte_tecnico)
  values (new.id, v_nome, coalesce(new.email, ''), v_perfil, v_suporte);
  return new;
end
$$;

create or replace function app.garantir_primeira_administradora()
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

  insert into public.usuarios (id, nome, email, perfil, suporte_tecnico)
  values (v_id, v_nome, coalesce(v_email, ''), 'administradora', true);
  return v_id;
end
$$;
revoke all on function app.garantir_primeira_administradora() from public, anon, authenticated;

-- Uso de armazenamento: só o suporte técnico
create or replace function public.uso_armazenamento()
returns table (banco_bytes bigint, arquivos_bytes bigint, banco_limite_bytes bigint, arquivos_limite_bytes bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_arquivos bigint := 0;
begin
  if not app.suporte_tecnico() then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  if to_regclass('storage.objects') is not null then
    execute 'select coalesce(sum((metadata ->> ''size'')::bigint), 0) from storage.objects' into v_arquivos;
  end if;
  return query
  select pg_database_size(current_database()),
         v_arquivos,
         ((select (valor)::text::bigint from public.configuracoes where chave = 'capacidade_banco_mb') * 1024 * 1024),
         ((select (valor)::text::bigint from public.configuracoes where chave = 'capacidade_arquivos_mb') * 1024 * 1024);
end
$$;

-- Limites do plano (capacidade_*) só aparecem e só mudam para o suporte técnico
drop policy configuracoes_ver on public.configuracoes;
create policy configuracoes_ver on public.configuracoes for select to authenticated
  using (app.perfil_atual() is not null and (chave not like 'capacidade\_%' or app.suporte_tecnico()));
drop policy configuracoes_editar on public.configuracoes;
create policy configuracoes_editar on public.configuracoes for update to authenticated
  using (app.tem_perfil('administradora') and (chave not like 'capacidade\_%' or app.suporte_tecnico()))
  with check (app.tem_perfil('administradora') and (chave not like 'capacidade\_%' or app.suporte_tecnico()));
