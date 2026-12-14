#!/usr/bin/env bash
# Gera o backup criptografado do banco do NUZDA FROTAS.
# Conteúdo: dados (schemas public e auth: cadastros, lançamentos, logins), estrutura completa
# e um manifesto com a contagem de linhas de cada tabela. Criptografia AES-256 (GPG) com BACKUP_SENHA.
# Uso: DB_URL=... BACKUP_SENHA=... ./scripts/backup/backup-banco.sh [pasta_destino]
set -euo pipefail
: "${DB_URL:?informe DB_URL}"
: "${BACKUP_SENHA:?informe BACKUP_SENHA}"
DESTINO=${1:-.}
CARIMBO=$(date -u +%Y%m%d-%H%M)
NOME="nuzda-frotas-banco-$CARIMBO"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/$NOME"

# Tabelas de dados do sistema (public) + logins (auth.users e identidades)
TABELAS=$(psql "$DB_URL" -XAt -c "
  select format('%I.%I', schemaname, tablename) from pg_tables
   where schemaname = 'public'
      or (schemaname = 'auth' and tablename in ('users', 'identities'))
   order by 1")

ARGS=()
for t in $TABELAS; do ARGS+=(--table="$t"); done

pg_dump "$DB_URL" --data-only --format=plain --no-owner --no-privileges "${ARGS[@]}" > "$TMP/$NOME/dados.sql"
pg_dump "$DB_URL" --schema-only --schema=public --schema=app --no-owner --no-privileges > "$TMP/$NOME/estrutura.sql"

# Manifesto: contagem de linhas por tabela (usado na conferência da restauração)
{
  echo '{'
  echo "  \"gerado_em\": \"$(date -u +%FT%TZ)\","
  echo '  "tabelas": {'
  primeiro=1
  for t in $TABELAS; do
    n=$(psql "$DB_URL" -XAt -c "select count(*) from $t")
    [ $primeiro -eq 1 ] && primeiro=0 || echo ','
    printf '    "%s": %s' "$t" "$n"
  done
  echo
  echo '  }'
  echo '}'
} > "$TMP/$NOME/manifesto.json"

tar -C "$TMP" -cf "$TMP/$NOME.tar" "$NOME"
gpg --batch --yes --quiet --pinentry-mode loopback --passphrase "$BACKUP_SENHA" \
    --symmetric --cipher-algo AES256 --compress-algo zlib -o "$DESTINO/$NOME.tar.gpg" "$TMP/$NOME.tar"

ARQ="$DESTINO/$NOME.tar.gpg"
TAM=$(stat -c %s "$ARQ")
echo "Backup gerado: $ARQ ($TAM bytes)"
if [ -n "${GITHUB_OUTPUT:-}" ]; then
  { echo "arquivo=$ARQ"; echo "tamanho=$TAM"; } >> "$GITHUB_OUTPUT"
fi
