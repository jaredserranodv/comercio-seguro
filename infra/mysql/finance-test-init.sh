#!/bin/bash
set -eu
for pair in identity:IDENTITY_DB_PASSWORD store:STORE_DB_PASSWORD bank:BANK_DB_PASSWORD payments:PAYMENTS_DB_PASSWORD; do
  service="${pair%%:*}"
  variable="${pair##*:}"
  password="${!variable}"
  [[ "$password" =~ ^[a-f0-9]{64}$ ]] || exit 1
  MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot <<SQL
CREATE DATABASE IF NOT EXISTS \`${service}_test\` CHARACTER SET utf8mb4;
CREATE USER '$service'@'%' IDENTIFIED BY '$password';
GRANT ALL PRIVILEGES ON \`${service}_test\`.* TO '$service'@'%';
SQL
done
