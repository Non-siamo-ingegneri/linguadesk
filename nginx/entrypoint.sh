#!/bin/sh
set -e

CERT_PATH="${SSL_CERT_PATH:-/etc/nginx/certs/server.crt}"
KEY_PATH="${SSL_KEY_PATH:-/etc/nginx/certs/server.key}"

mkdir -p "$(dirname "$CERT_PATH")" "$(dirname "$KEY_PATH")"

if [ ! -f "$CERT_PATH" ] || [ ! -f "$KEY_PATH" ]; then
  openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
    -keyout "$KEY_PATH" \
    -out "$CERT_PATH" \
    -subj "/CN=localhost/O=LinguaDesk/C=IT" \
    -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"
fi
