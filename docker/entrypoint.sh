#!/bin/sh
# Donne le dossier de données à l'utilisateur node, puis lance le serveur sans privilèges.
set -e
dir="${DATA_DIR:-/data}"
if [ "$(id -u)" = "0" ]; then
  mkdir -p "$dir"
  chown -R node:node "$dir"
  exec su-exec node "$@"
fi
exec "$@"
