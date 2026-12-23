#!/bin/sh
# Start HuntYourTrack for testing and print where it answers.
#
#   sh scripts/local/dev-up.sh                 # lite mode: the shipped dataset, no database
#   DATABASE_MODE=full sh scripts/local/dev-up.sh   # MySQL + MongoDB, seeded from the same data
#
# Everything it needs is in the package: Node 18 or newer. Lite mode needs nothing
# else. Full mode needs a reachable MySQL 8 and MongoDB 7, configured with the
# MYSQL_* and MONGO_URI environment variables (see .env.example and docs/reference/run-locally.md).
set -e
cd "$(dirname "$0")/.."

PORT="${PORT:-3000}"
MODE="${DATABASE_MODE:-lite}"

echo "[dev-up] mode: $MODE   port: $PORT"
if [ "$MODE" = "full" ]; then
  echo "[dev-up] migrating and seeding from the shipped dataset"
  node backend/db/migrate.js
  node backend/seed/seed.js
fi

echo "[dev-up] starting the server"
DATABASE_MODE="$MODE" PORT="$PORT" node backend/server.js &
SERVER_PID=$!
trap 'kill $SERVER_PID 2>/dev/null || true' INT TERM

node -e '
const port = process.argv[1];
const deadline = Date.now() + 60000;
const tick = async () => {
  try {
    const res = await fetch("http://127.0.0.1:" + port + "/api/v1/health");
    if (res.ok) return true;
  } catch (err) { /* not up yet */ }
  if (Date.now() > deadline) return false;
  await new Promise((r) => setTimeout(r, 500));
  return tick();
};
tick().then((ok) => process.exit(ok ? 0 : 1));
' "$PORT" || { echo "[dev-up] the server did not answer on port $PORT"; kill $SERVER_PID 2>/dev/null; exit 1; }

echo "[dev-up] healthy:  http://127.0.0.1:$PORT/api/v1/health"
echo "[dev-up] site:     http://127.0.0.1:$PORT/"
echo "[dev-up] accounts: student@huntyourtrack.local / HuntYourTrack2026!"
echo "[dev-up]           employer@huntyourtrack.local, same password"
echo "[dev-up] no admin is created; seed one with SEED_DEMO_ADMIN=true and ADMIN_PASSWORD, or run npm run create-admin"
echo "[dev-up] to point a page at this server instead of the shipped JSON:"
echo "[dev-up]           http://127.0.0.1:$PORT/?api=http://127.0.0.1:$PORT"
echo "[dev-up] Ctrl-C stops it."
wait $SERVER_PID
