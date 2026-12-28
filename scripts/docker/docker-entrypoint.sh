#!/bin/sh
# Container entrypoint: refuse a mode this image cannot honour, wait for both databases, apply
# migrations, check the schema is complete, seed once, start.
#
# Nothing here is hidden: every step prints the line it is about to run, so a failure names the
# layer (mode, database, migration, schema, seed, server) instead of leaving a half-started
# container behind.
set -e

# ---- the mode is not a preference here -------------------------------------------------------
# This image exists to serve the database. DATABASE_MODE defaults to `auto` in the code, which
# serves the shipped dataset when MySQL does not answer within four seconds - a container that
# comes up "healthy", renders every page, signs people in, and keeps every write in a file inside
# itself that the next restart throws away. Compose sets full; anything else is a mistake worth
# stopping on, and the two ways out are named.
case "${DATABASE_MODE:-}" in
  full)
    ;;
  lite)
    echo "[entrypoint] DATABASE_MODE=lite: this image serves the full stack, not the shipped dataset."
    echo "[entrypoint] Run the dataset-only demo from a checkout instead: npm run start:lite"
    exit 1
    ;;
  *)
    echo "[entrypoint] DATABASE_MODE is '${DATABASE_MODE:-unset}', and this image serves the full stack."
    echo "[entrypoint] Set DATABASE_MODE=full (docker-compose.yml does) so the app cannot fall back to"
    echo "[entrypoint] the shipped dataset. For the dataset-only demo run npm run start:lite instead."
    exit 1
    ;;
esac

echo "[entrypoint] waiting for MySQL at ${MYSQL_HOST:-mysql}:${MYSQL_PORT:-3306}/${MYSQL_DB:-huntyourtrack}"
node scripts/docker/wait-for.js mysql

echo "[entrypoint] waiting for MongoDB at ${MONGO_URI:-mongodb://mongodb:27017}"
node scripts/docker/wait-for.js mongo

if [ "${HYT_SKIP_MIGRATE:-0}" = "1" ]; then
  echo "[entrypoint] HYT_SKIP_MIGRATE=1: migrations are run by a separate job"
else
  echo "[entrypoint] applying migrations in the order database/mysql/manifest.json lists"
  node backend/db/migrate.js
fi

# The migrate above exits non-zero when a file fails, so this is the other half: a ledger that is
# short for a reason nothing printed - a restored volume, a database created by hand, a job that
# never ran. Starting anyway is how a deploy ends up serving a site that 500s on the newest
# features and looks fine everywhere else.
echo "[entrypoint] checking this database matches the migrations in this image"
node scripts/docker/verify-schema.js

case "${HYT_SEED_ON_BOOT:-first}" in
  skip)
    echo "[entrypoint] HYT_SEED_ON_BOOT=skip: seeding is run by a separate job"
    ;;
  always)
    echo "[entrypoint] HYT_SEED_ON_BOOT=always: seeding (idempotent)"
    node backend/seed/seed.js
    ;;
  *)
    if node scripts/docker/needs-seed.js; then
      echo "[entrypoint] first boot: seeding the catalogue"
      node backend/seed/seed.js
    else
      echo "[entrypoint] already seeded, skipping (set HYT_SEED_ON_BOOT=always to re-seed)"
    fi
    ;;
esac

# A stack nobody can administer is not a deployment: this creates the admin the compose file asks
# for, and refuses to start when there is no admin and no credentials to make one.
echo "[entrypoint] checking there is an administrator"
node scripts/admin/ensure-admin.js

# What accounts this database actually holds. A volume that already has the catalogue reads as
# "already seeded" to needs-seed.js, which decides from the catalogue alone, so a database whose
# accounts are missing would never get its demo seats back here. This reports, and it exits 0
# whatever it finds: re-seeding a database in use is worse than saying what is missing.
echo "[entrypoint] saying what accounts this database holds"
node scripts/docker/account-status.js

echo "[entrypoint] starting: $*"
exec "$@"
