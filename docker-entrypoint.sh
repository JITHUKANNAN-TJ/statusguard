#!/bin/sh
# StatusGuard container entrypoint: migrate -> optional seed -> serve.
set -eu

# Make sure the SQLite parent directory exists when DATABASE_URL points at a
# mounted volume (e.g. file:/data/prisma/dev.db).
DB_PATH="${DATABASE_URL#file:}"
DB_DIR=$(dirname "$DB_PATH")
if [ -n "$DB_DIR" ] && [ "$DB_DIR" != "." ]; then
  mkdir -p "$DB_DIR"
fi

echo "==> Applying database migrations"
npx prisma migrate deploy

if [ "${SEED_ON_START:-false}" = "true" ]; then
  echo "==> Seeding demo data (SEED_ON_START=true)"
  npx tsx prisma/seed.ts
fi

echo "==> Starting StatusGuard on 0.0.0.0:${PORT:-3000}"
exec npx next start -p "${PORT:-3000}" -H 0.0.0.0
