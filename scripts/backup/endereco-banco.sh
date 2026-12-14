#!/usr/bin/env bash
# Monta o endereço de conexão do banco do projeto Supabase (via pooler em modo sessão, IPv4).
# Usa a API de gestão do Supabase para descobrir o host do pooler do projeto.
# Requer: PROJETO (ref do projeto), SUPABASE_ACCESS_TOKEN, SUPABASE_DB_PASSWORD.
set -euo pipefail
: "${PROJETO:?informe PROJETO}"
: "${SUPABASE_ACCESS_TOKEN:?informe SUPABASE_ACCESS_TOKEN}"
: "${SUPABASE_DB_PASSWORD:?informe SUPABASE_DB_PASSWORD}"
INFO=$(curl -fsS "https://api.supabase.com/v1/projects/$PROJETO/config/database/pooler" -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN")
HOST=$(echo "$INFO" | jq -r '[.[] | select(.database_type == "PRIMARY")][0].db_host')
USUARIO=$(echo "$INFO" | jq -r '[.[] | select(.database_type == "PRIMARY")][0].db_user')
SENHA=$(jq -rn --arg s "$SUPABASE_DB_PASSWORD" '$s|@uri')
echo "::add-mask::$SENHA" >&2
echo "postgresql://$USUARIO:$SENHA@$HOST:5432/postgres?sslmode=require"
