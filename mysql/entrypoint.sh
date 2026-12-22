#!/bin/sh
set -eu

: "${RAILWAY_PRIVATE_DOMAIN:?Railway private DNS must be enabled for the MySQL service}"

umask 077
tls_dir=/var/lib/mysql/tls
mkdir -p "$tls_dir"
mkdir -p "$tls_dir"

if [ ! -s "$tls_dir/ca.pem" ] || [ ! -s "$tls_dir/ca-key.pem" ]; then
  openssl req -x509 -newkey rsa:3072 -sha256 -nodes -days 3650 \
    -keyout "$tls_dir/ca-key.pem" \
    -out "$tls_dir/ca.pem" \
    -subj "/CN=DSMS Internal MySQL CA"
fi

if [ ! -s "$tls_dir/server-cert.pem" ] || [ ! -s "$tls_dir/server-key.pem" ]; then
  openssl req -new -newkey rsa:2048 -nodes \
    -keyout "$tls_dir/server-key.pem" \
    -out "$tls_dir/server.csr" \
    -subj "/CN=$RAILWAY_PRIVATE_DOMAIN"

  printf 'subjectAltName=DNS:%s\nextendedKeyUsage=serverAuth\nkeyUsage=digitalSignature,keyEncipherment\n' \
    "$RAILWAY_PRIVATE_DOMAIN" > "$tls_dir/server-ext.cnf"

  openssl x509 -req -sha256 -days 3650 \
    -in "$tls_dir/server.csr" \
    -CA "$tls_dir/ca.pem" \
    -CAkey "$tls_dir/ca-key.pem" \
    -CAserial "$tls_dir/ca.srl" \
    -CAcreateserial \
    -out "$tls_dir/server-cert.pem" \
    -extfile "$tls_dir/server-ext.cnf"

  rm -f "$tls_dir/server.csr" "$tls_dir/server-ext.cnf" "$tls_dir/ca.srl"
fi

chown -R mysql:mysql "$tls_dir"
chmod 600 "$tls_dir/ca-key.pem" "$tls_dir/server-key.pem"
chmod 644 "$tls_dir/ca.pem" "$tls_dir/server-cert.pem"

printf 'DSMS MySQL CA certificate for DB_SSL_CA_CONTENT:\n'
cat "$tls_dir/ca.pem"

exec docker-entrypoint.sh mysqld \
  --datadir=/var/lib/mysql/data \
  --require_secure_transport=ON \
  --ssl-ca="$tls_dir/ca.pem" \
  --ssl-cert="$tls_dir/server-cert.pem" \
  --ssl-key="$tls_dir/server-key.pem"
