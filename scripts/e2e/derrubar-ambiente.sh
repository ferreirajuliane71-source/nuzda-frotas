#!/usr/bin/env bash
# Encerra só os processos iniciados por subir-ambiente.sh (pelos PIDs gravados)
LOGS=${LOGS:-/tmp/frotas-e2e}
for p in auth postgrest funcao gateway; do
  [ -f "$LOGS/$p.pid" ] && kill "$(cat "$LOGS/$p.pid")" 2>/dev/null && rm -f "$LOGS/$p.pid"
done
echo "Ambiente encerrado."
