#!/bin/sh
set -eu

psql -v ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" \
  --dbname "$POSTGRES_DB" \
  --set=app_password="$ESIGN_DB_PASSWORD" <<'SQL'
SELECT format('CREATE ROLE esign_app LOGIN PASSWORD %L', :'app_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'esign_app')
\gexec
ALTER ROLE esign_app LOGIN PASSWORD :'app_password';
ALTER ROLE esign_app NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
GRANT CONNECT, CREATE ON DATABASE esign TO esign_app;
SQL
