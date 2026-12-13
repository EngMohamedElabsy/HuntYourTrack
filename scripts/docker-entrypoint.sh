#!/bin/sh
# Container entrypoint: wait for both databases, apply migrations, seed once, start.
#
# Nothing here is hidden: every step prints the line it is about to run, so a
# failure names the layer (database, migration, seed, server) instead of leaving a
# half-started container behind.
set -e

echo "[entrypoint] waiting for MySQL at ${MYSQL_HOST:-mysql}:${MYSQL_PORT:-3306}/${MYSQL_DB:-huntyourtrack}"
node scripts/wait-for.js mysql

echo "[entrypoint] waiting for MongoDB at ${MONGO_URI:-mongodb://mongodb:27017}"
node scripts/wait-for.js mongo

if [ "${HYT_SKIP_MIGRATE:-0}" = "1" ]; then
  echo "[entrypoint] HYT_SKIP_MIGRATE=1: migrations are run by a separate job"
else
  echo "[entrypoint] applying migrations in the order database/sql/manifest.json lists"
  node backend/db/migrate.js
fi

case "${HYT_SEED_ON_BOOT:-first}" in
  skip)
    echo "[entrypoint] HYT_SEED_ON_BOOT=skip: seeding is run by a separate job"
    ;;
  always)
    echo "[entrypoint] HYT_SEED_ON_BOOT=always: seeding (idempotent)"
    node backend/seed/seed.js
    ;;
  *)
    if node scripts/needs-seed.js; then
      echo "[entrypoint] first boot: seeding the catalogue"
      node backend/seed/seed.js
    else
      echo "[entrypoint] already seeded, skipping (set HYT_SEED_ON_BOOT=always to re-seed)"
    fi
    ;;
esac

echo "[entrypoint] starting: $*"
exec "$@"
