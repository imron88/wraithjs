#!/bin/sh
set -e

echo "=== [WraithJS Container Initialization] ==="

# Ensure DATABASE_URL is appropriate for container environment (never a Windows host path)
case "$DATABASE_URL" in
  file:[A-Za-z]:*|"")
    export DATABASE_URL="file:/data/wraithjs.db"
    ;;
esac

# Ensure database directory exists
mkdir -p /data

# Synchronize database schema and seed initial admin user if not present
echo "[Init] Verifying database schema in /data/wraithjs.db..."
npx prisma db push --schema=packages/db/prisma/schema.prisma --skip-generate

# Seed admin user if database is fresh
if [ -f "packages/db/src/seed.ts" ]; then
  echo "[Init] Checking/seeding initial administrator account..."
  npx tsx packages/db/src/seed.ts || true
fi

echo "=== [Initialization Complete. Launching Service] ==="
exec "$@"
