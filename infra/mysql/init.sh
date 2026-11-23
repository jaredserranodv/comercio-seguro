#!/bin/bash
set -eu
# Only hexadecimal generated credentials enter SQL. Never evaluate arbitrary input.
for pair in identity:IDENTITY_DB_PASSWORD store:STORE_DB_PASSWORD payments:PAYMENTS_DB_PASSWORD bank:BANK_DB_PASSWORD; do
  database="${pair%%:*}"
  variable="${pair##*:}"
  password="${!variable}"
  [[ "$password" =~ ^[a-f0-9]{64}$ ]] || { echo 'Invalid generated database credential'; exit 1; }
  MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot <<SQL
CREATE DATABASE IF NOT EXISTS \`$database\` CHARACTER SET utf8mb4;
CREATE USER '$database'@'%' IDENTIFIED BY '$password';
GRANT ALL PRIVILEGES ON \`$database\`.* TO '$database'@'%';
SQL
done
