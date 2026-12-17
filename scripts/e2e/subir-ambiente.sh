#!/usr/bin/env bash
# Sobe um ambiente local COMPLETO para testes de ponta a ponta SEM Docker:
# PostgreSQL + Supabase Auth (GoTrue) + PostgREST + Edge Function (Deno) + gateway.
# Requer os binários em $BIN: auth, postgrest, deno (baixados dos releases oficiais no GitHub).
# Uso: PG_ADMIN_URL=postgresql://postgres@localhost:55432/postgres BIN=/tmp/bin ./scripts/e2e/subir-ambiente.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${PG_ADMIN_URL:?informe PG_ADMIN_URL}"
: "${BIN:?informe BIN (pasta com auth, postgrest e deno)}"
BANCO=${BANCO:-frotas_e2e}
SEGREDO=${SEGREDO:-segredo-local-somente-para-testes-0123456789}
LOGS=${LOGS:-/tmp/frotas-e2e}
mkdir -p "$LOGS"
BASE="${PG_ADMIN_URL%/*}"
HOSTPORTA=$(echo "$BASE" | sed -E 's#postgresql://[^@]*@##')

psql "$PG_ADMIN_URL" -qX -c "drop database if exists $BANCO with (force)" -c "create database $BANCO" >/dev/null
DB="$BASE/$BANCO"
psql "$DB" -qX -v ON_ERROR_STOP=1 >/dev/null <<SQL
do \$\$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin noinherit bypassrls; end if;
  if not exists (select 1 from pg_roles where rolname='authenticator') then create role authenticator login noinherit; end if;
  if not exists (select 1 from pg_roles where rolname='supabase_auth_admin') then create role supabase_auth_admin login superuser; end if;
end \$\$;
grant anon, authenticated, service_role to authenticator;
create schema if not exists auth authorization supabase_auth_admin;
create schema if not exists extensions;
grant usage on schema public, extensions to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
SQL

ANON=$(node scripts/e2e/jwt.mjs "$SEGREDO" anon)
SERVICO=$(node scripts/e2e/jwt.mjs "$SEGREDO" service_role)

# Supabase Auth: cria o schema auth e fica no ar
export GOTRUE_DB_DRIVER=postgres DATABASE_URL="postgres://supabase_auth_admin@$HOSTPORTA/$BANCO?sslmode=disable&search_path=auth"
export GOTRUE_JWT_SECRET="$SEGREDO" GOTRUE_JWT_EXP=3600 GOTRUE_JWT_AUD=authenticated GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated
export GOTRUE_JWT_ADMIN_ROLES=service_role GOTRUE_SITE_URL=http://127.0.0.1:4173 API_EXTERNAL_URL=http://127.0.0.1:54321/auth/v1
export GOTRUE_API_HOST=127.0.0.1 PORT=9999 GOTRUE_DISABLE_SIGNUP=true GOTRUE_EXTERNAL_EMAIL_ENABLED=true
export GOTRUE_MAILER_AUTOCONFIRM=true GOTRUE_PASSWORD_MIN_LENGTH=8 GOTRUE_RATE_LIMIT_TOKEN_REFRESH=1000
export GOTRUE_RATE_LIMIT_VERIFY=1000 GOTRUE_LOG_LEVEL=warn
"$BIN/auth" migrate >"$LOGS/auth-migrate.log" 2>&1
nohup "$BIN/auth" serve >"$LOGS/auth.log" 2>&1 &
echo $! > "$LOGS/auth.pid"

# Igual ao Supabase: as funções da API podem usar auth.uid()
psql "$DB" -qX -v ON_ERROR_STOP=1 -c "grant usage on schema auth to anon, authenticated, service_role" >/dev/null

psql "$DB" -qX -v ON_ERROR_STOP=1 -f scripts/shim-storage.sql >/dev/null
for m in supabase/migrations/*.sql; do psql "$DB" -qX -v ON_ERROR_STOP=1 -f "$m" >/dev/null; done

# PostgREST
cat > "$LOGS/postgrest.conf" <<CONF
db-uri = "postgres://authenticator@$HOSTPORTA/$BANCO"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "$SEGREDO"
server-host = "127.0.0.1"
server-port = 3000
CONF
nohup "$BIN/postgrest" "$LOGS/postgrest.conf" >"$LOGS/postgrest.log" 2>&1 &
echo $! > "$LOGS/postgrest.pid"

# Edge Functions (Deno), cada uma na sua porta
porta=8000
for f in admin-usuarios link-comprovante; do
  SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SERVICE_ROLE_KEY="$SERVICO" DENO_TLS_CA_STORE=system \
    nohup "$BIN/deno" run --allow-net --allow-env --allow-read scripts/e2e/servir-funcao.ts "supabase/functions/$f/index.ts" "$porta" >"$LOGS/funcao-$f.log" 2>&1 &
  echo $! > "$LOGS/funcao-$f.pid"
  porta=$((porta + 1))
done

# Gateway (com emulador simples do Storage gravando em $LOGS/storage)
rm -rf "$LOGS/storage"
nohup node scripts/e2e/gateway.mjs 54321 "$DB" "$LOGS/storage" >"$LOGS/gateway.log" 2>&1 &
echo $! > "$LOGS/gateway.pid"

echo "VITE_SUPABASE_URL=http://127.0.0.1:54321" > "$LOGS/env"
echo "VITE_SUPABASE_ANON_KEY=$ANON" >> "$LOGS/env"
echo "SERVICE_ROLE_KEY=$SERVICO" >> "$LOGS/env"
echo "Ambiente no ar. Variáveis em $LOGS/env"
