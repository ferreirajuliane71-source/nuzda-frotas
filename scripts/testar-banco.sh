#!/usr/bin/env bash
# Roda os testes do banco (supabase/tests/*.sql).
#  - Com Supabase local no ar:  DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres ./scripts/testar-banco.sh
#  - Com PostgreSQL comum (cria banco descartável e aplica o shim + migrações):
#        PG_ADMIN_URL=postgresql://postgres@localhost:5432/postgres ./scripts/testar-banco.sh
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -z "${DB_URL:-}" ]; then
  : "${PG_ADMIN_URL:?Informe DB_URL (Supabase local) ou PG_ADMIN_URL (PostgreSQL comum)}"
  BANCO="nuzda_frotas_teste_$$"
  psql "$PG_ADMIN_URL" -qX -c "create database $BANCO" >/dev/null
  trap 'psql "$PG_ADMIN_URL" -qX -c "drop database if exists $BANCO with (force)" >/dev/null' EXIT
  DB_URL="${PG_ADMIN_URL%/*}/$BANCO"
  psql "$DB_URL" -qX -v ON_ERROR_STOP=1 -f scripts/shim-supabase.sql >/dev/null
  for m in supabase/migrations/*.sql; do
    psql "$DB_URL" -qX -v ON_ERROR_STOP=1 -f "$m" >/dev/null
  done
fi

falhas=0
for t in supabase/tests/*.sql; do
  if saida=$(psql "$DB_URL" -qXtA -v ON_ERROR_STOP=1 -f "$t" 2>&1); then
    echo "$saida" | grep -E '^ *(ok|FALHA)' || true
    echo "✔ $t"
  else
    echo "$saida"
    echo "✘ $t"
    falhas=$((falhas + 1))
  fi
done
[ "$falhas" -eq 0 ] && echo "Todos os testes do banco passaram." || { echo "$falhas arquivo(s) de teste falharam."; exit 1; }
