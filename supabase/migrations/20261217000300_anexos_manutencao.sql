-- Fase 3 (parte 3): anexos das manutenções (orçamentos, notas fiscais, fotos).
-- Arquivos no bucket privado "manutencoes" (m/<uuid>.<ext>). Remover = inativar com motivo (nada é apagado).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('manutencoes', 'manutencoes', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

insert into public.configuracoes (chave, valor, descricao) values
  ('manutencao_max_anexos', '20', 'Máximo de anexos ativos por manutenção')
on conflict (chave) do nothing;

create table public.manutencao_anexos (
  id               uuid primary key default gen_random_uuid(),
  manutencao_id    uuid not null references public.manutencoes (id) on delete restrict,
  tipo             text not null check (tipo in ('orcamento', 'nota_fiscal', 'foto', 'outro')),
  descricao        text check (length(descricao) <= 200),
  caminho          text not null unique check (caminho ~ '^m/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|pdf)$'),
  nome_original    text check (length(nome_original) <= 200),
  tamanho_bytes    integer check (tamanho_bytes between 1 and 5242880),
  cancelado        boolean not null default false,
  motivo_alteracao text check (length(motivo_alteracao) <= 500),
  criado_em        timestamptz not null default now(),
  criado_por       uuid default auth.uid(),
  atualizado_em    timestamptz not null default now(),
  versao           integer not null default 1
);
create index manutencao_anexos_idx on public.manutencao_anexos (manutencao_id) where not cancelado;

create function app.manutencao_anexos_antes_gravar()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_max integer := (select (valor)::text::integer from public.configuracoes where chave = 'manutencao_max_anexos');
begin
  if tg_op = 'INSERT' then
    if new.cancelado then
      raise exception 'O anexo não pode ser criado já removido.' using errcode = 'P0001';
    end if;
    if not exists (select 1 from storage.objects where bucket_id = 'manutencoes' and name = new.caminho) then
      raise exception 'O arquivo não foi recebido. Envie de novo.' using errcode = 'P0001';
    end if;
    if (select count(*) from public.manutencao_anexos where manutencao_id = new.manutencao_id and not cancelado) >= v_max then
      raise exception 'Limite de % anexos por manutenção atingido.', v_max using errcode = 'P0001';
    end if;
  else
    if (new.manutencao_id, new.tipo, new.caminho, new.nome_original, new.tamanho_bytes)
       is distinct from (old.manutencao_id, old.tipo, old.caminho, old.nome_original, old.tamanho_bytes) then
      raise exception 'O arquivo anexado não pode ser trocado. Remova e anexe outro.' using errcode = 'P0001';
    end if;
    if old.cancelado and not new.cancelado then
      raise exception 'Anexo removido não pode ser reativado. Anexe de novo.' using errcode = 'P0001';
    end if;
    if new.cancelado and not old.cancelado and length(btrim(coalesce(new.motivo_alteracao, ''))) < 5 then
      raise exception 'Informe o motivo para remover o anexo (mínimo 5 caracteres).' using errcode = 'P0001';
    end if;
  end if;
  new.descricao := nullif(btrim(coalesce(new.descricao, '')), '');
  if new.motivo_alteracao is not null then
    perform set_config('app.justificativa', btrim(new.motivo_alteracao), true);
    new.motivo_alteracao := null;
  end if;
  return new;
end
$$;
create trigger manutencao_anexos_antes_gravar before insert or update on public.manutencao_anexos
  for each row execute function app.manutencao_anexos_antes_gravar();
create trigger manutencao_anexos_versao before update on public.manutencao_anexos
  for each row execute function app.controle_versao();
create trigger manutencao_anexos_auditoria after insert or update on public.manutencao_anexos
  for each row execute function app.auditar();

alter table public.manutencao_anexos enable row level security;
revoke all on public.manutencao_anexos from anon, authenticated;
grant select on public.manutencao_anexos to authenticated;
grant insert (manutencao_id, tipo, descricao, caminho, nome_original, tamanho_bytes) on public.manutencao_anexos to authenticated;
grant update (descricao, cancelado, motivo_alteracao) on public.manutencao_anexos to authenticated;

create policy anexos_ver on public.manutencao_anexos for select to authenticated
  using (app.tem_perfil('administradora', 'gestor', 'manutencao'));
create policy anexos_incluir on public.manutencao_anexos for insert to authenticated
  with check (app.tem_perfil('administradora', 'gestor', 'manutencao'));
create policy anexos_editar on public.manutencao_anexos for update to authenticated
  using (app.tem_perfil('administradora', 'gestor', 'manutencao'))
  with check (app.tem_perfil('administradora', 'gestor', 'manutencao'));

create policy manutencoes_arquivos_ver on storage.objects for select to authenticated
  using (bucket_id = 'manutencoes' and app.tem_perfil('administradora', 'gestor', 'manutencao'));
create policy manutencoes_arquivos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'manutencoes' and name ~ '^m/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|pdf)$'
              and app.tem_perfil('administradora', 'gestor', 'manutencao'));

revoke execute on all functions in schema app from public;
