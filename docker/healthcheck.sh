#!/bin/sh
# Sain si le serveur répond et si le dossier de données est accessible en écriture.
curl -fsS -o /dev/null --max-time 4 "http://127.0.0.1:${PORT:-8787}/health" || exit 1
dir="${DATA_DIR:-/data}"
if [ "$(id -u)" = "0" ]; then
  su-exec node test -w "$dir" || exit 1
else
  test -w "$dir" || exit 1
fi
