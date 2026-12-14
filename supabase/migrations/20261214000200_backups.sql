-- =====================================================================
-- NUZDA FROTAS — Fase 1: registro dos backups e dos testes de restauração
-- As rotinas rodam no GitHub Actions (fora do Supabase) e registram aqui o resultado.
-- =====================================================================

create table public.execucoes_backup (
  id            bigint generated always as identity primary key,
  tipo          text not null check (tipo in ('banco', 'arquivos', 'teste_restauracao')),
  status        text not null check (status in ('sucesso', 'falha')),
  inicio        timestamptz not null,
  fim           timestamptz not null default now(),
  tamanho_bytes bigint check (tamanho_bytes >= 0),
  destino       text check (length(destino) <= 200),
  detalhes      text check (length(detalhes) <= 2000)
);
create index execucoes_backup_tipo_idx on public.execucoes_backup (tipo, fim desc);
comment on table public.execucoes_backup is 'Uma linha por execução de backup ou teste de restauração (não há registros diários repetidos além das execuções reais).';

insert into public.configuracoes (chave, valor, descricao) values
  ('backup_frequencia_horas', '24', 'Frequência do backup do banco, em horas (6, 12 ou 24)');

-- Frequência válida: 6, 12 ou 24 horas
create or replace function app.configuracoes_antes_gravar()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.atualizado_em := now();
  new.atualizado_por := auth.uid();
  if jsonb_typeof(new.valor) is distinct from jsonb_typeof(old.valor) then
    raise exception 'O valor da configuração "%" deve continuar do mesmo tipo.', old.chave using errcode = 'P0001';
  end if;
  if jsonb_typeof(new.valor) = 'number' and (new.valor)::numeric < 0 then
    raise exception 'O valor da configuração "%" não pode ser negativo.', old.chave using errcode = 'P0001';
  end if;
  if new.chave = 'backup_frequencia_horas' and (new.valor)::numeric not in (6, 12, 24) then
    raise exception 'A frequência do backup deve ser 6, 12 ou 24 horas.' using errcode = 'P0001';
  end if;
  return new;
end
$$;

-- Está na hora do backup? (usada pela rotina agendada; também mantém o projeto ativo)
create function public.backup_devido()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select max(fim) from public.execucoes_backup where tipo = 'banco' and status = 'sucesso')
      < now() - make_interval(hours => (select (valor)::text::int from public.configuracoes where chave = 'backup_frequencia_horas'))
      + interval '20 minutes',
    true)
$$;

alter table public.execucoes_backup enable row level security;
revoke all on public.execucoes_backup from anon, authenticated;
grant select on public.execucoes_backup to authenticated;
create policy execucoes_backup_ver on public.execucoes_backup for select to authenticated
  using (app.tem_perfil('administradora', 'gestor'));

revoke execute on function public.backup_devido() from public, anon, authenticated;
