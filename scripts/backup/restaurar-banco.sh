#!/usr/bin/env bash
# Restaura um backup do NUZDA FROTAS num banco que já tenha a estrutura (migrações aplicadas)
# e esteja VAZIO de dados do sistema. Confere cada tabela contra o manifesto.
# Uso: DB_URL_DESTINO=... BACKUP_SENHA=... ./scripts/backup/restaurar-banco.sh nuzda-frotas-banco-AAAAMMDD-HHMM.tar.gpg
set -euo pipefail
: "${DB_URL_DESTINO:?informe DB_URL_DESTINO}"
: "${BACKUP_SENHA:?informe BACKUP_SENHA}"
ARQ=${1:?informe o arquivo .tar.gpg}
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

gpg --batch --quiet --pinentry-mode loopback --passphrase "$BACKUP_SENHA" -d "$ARQ" > "$TMP/backup.tar"
tar -C "$TMP" -xf "$TMP/backup.tar"
PASTA=$(find "$TMP" -mindepth 1 -maxdepth 1 -type d | head -1)

# Segurança: nunca restaurar por cima de um banco em uso
EXISTENTES=$(psql "$DB_URL_DESTINO" -XAt -c "select (select count(*) from public.veiculos) + (select count(*) from public.usuarios) + (select count(*) from public.motoristas)")
if [ "$EXISTENTES" != "0" ]; then
  echo "RECUSADO: o banco de destino já tem dados do NUZDA FROTAS ($EXISTENTES registros). Use um projeto novo e vazio." >&2
  exit 1
fi

# Remove as configurações padrão criadas pelas migrações (serão substituídas pelas do backup)
{
  echo "set session_replication_role = replica;"
  echo "delete from public.configuracoes;"
  cat "$PASTA/dados.sql"
} | psql "$DB_URL_DESTINO" -qX -v ON_ERROR_STOP=1 --single-transaction >/dev/null

# Ajusta as sequências (colunas identity) ao maior valor restaurado
psql "$DB_URL_DESTINO" -qX -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
do $$
declare r record;
begin
  for r in select c.table_schema, c.table_name, c.column_name
             from information_schema.columns c
            where c.table_schema = 'public' and c.is_identity = 'YES' loop
    execute format('select setval(pg_get_serial_sequence(%L, %L), coalesce((select max(%I) from %I.%I), 0) + 1, false)',
                   r.table_schema || '.' || r.table_name, r.column_name, r.column_name, r.table_schema, r.table_name);
  end loop;
end $$;
SQL

# Conferência tabela por tabela
falhas=0
python3 -I - "$PASTA/manifesto.json" <<'PY' > "$TMP/esperado.txt"
import json, sys
for t, n in json.load(open(sys.argv[1]))["tabelas"].items():
    print(t, n)
PY
while read -r tabela esperado; do
  obtido=$(psql "$DB_URL_DESTINO" -XAt -c "select count(*) from $tabela")
  if [ "$obtido" = "$esperado" ]; then
    echo "ok  $tabela: $obtido"
  else
    echo "ERRO $tabela: esperado $esperado, restaurado $obtido"
    falhas=$((falhas + 1))
  fi
done < "$TMP/esperado.txt"

[ "$falhas" -eq 0 ] && echo "Restauração conferida: todas as tabelas batem com o manifesto." || { echo "$falhas tabela(s) divergente(s)."; exit 1; }
