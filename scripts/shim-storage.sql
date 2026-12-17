-- Emula o mínimo do Supabase Storage (tabelas storage.buckets e storage.objects) num PostgreSQL
-- comum, só para testes locais sem Docker. No Supabase real essas tabelas já existem.
do $$ begin
  if to_regclass('storage.objects') is null then
    create schema if not exists storage;
    create table storage.buckets (
      id text primary key, name text not null unique, owner uuid, public boolean default false,
      file_size_limit bigint, allowed_mime_types text[], created_at timestamptz default now(), updated_at timestamptz default now()
    );
    create table storage.objects (
      id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text,
      owner uuid, owner_id text, metadata jsonb, created_at timestamptz default now(), updated_at timestamptz default now(),
      unique (bucket_id, name)
    );
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon, authenticated, service_role;
    grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
  end if;
end $$;
