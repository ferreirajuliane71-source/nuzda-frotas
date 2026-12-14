#!/usr/bin/env bash
# Registra no sistema o resultado de um backup ou teste de restauração.
# Uso: DB_URL=... ./scripts/backup/registrar.sh <tipo> <status> <inicio ISO> [tamanho] [destino] [detalhes]
set -euo pipefail
: "${DB_URL:?informe DB_URL}"
psql "$DB_URL" -qX -v ON_ERROR_STOP=1 \
  -v tipo="$1" -v status="$2" -v inicio="$3" -v tamanho="${4:-}" -v destino="${5:-}" -v detalhes="${6:-}" <<'SQL'
insert into public.execucoes_backup (tipo, status, inicio, tamanho_bytes, destino, detalhes)
values (:'tipo', :'status', :'inicio'::timestamptz, nullif(:'tamanho', '')::bigint, nullif(:'destino', ''), nullif(:'detalhes', ''));
SQL
