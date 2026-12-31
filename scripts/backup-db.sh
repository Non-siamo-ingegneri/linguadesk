#!/usr/bin/env bash
# Backup cifrato AES-256-CBC del database MySQL 8.4 (Sez. 5.2)
set -euo pipefail

: "${MYSQL_PASSWORD:?Variabile MYSQL_PASSWORD obbligatoria}"
: "${AES_256_MASTER_KEY:?Variabile AES_256_MASTER_KEY obbligatoria}"

TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
OUT_FILE="backup_linguadesk_${TIMESTAMP}.sql.enc"
TMP_OUT="${OUT_FILE}.tmp"
trap 'rm -f "$TMP_OUT"' EXIT

docker compose exec -T -e MYSQL_PWD="$MYSQL_PASSWORD" mysql \
  mysqldump --single-transaction --no-tablespaces \
  -u"${MYSQL_USER:-linguadesk_user}" "${MYSQL_DATABASE:-linguadesk}" \
  | openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:AES_256_MASTER_KEY -out "$TMP_OUT"

mv "$TMP_OUT" "$OUT_FILE"
echo "Backup cifrato salvato in $OUT_FILE"
