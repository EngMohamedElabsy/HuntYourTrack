#!/bin/sh
# Start the whole demo from the tree this file lives in, and prove what it started.
#
#   sh scripts/demo-up.sh              # full mode if MySQL and MongoDB answer, else lite
#   sh scripts/demo-up.sh --fresh      # same, but drop the database and re-seed first
#   DATABASE_MODE=lite sh scripts/demo-up.sh
#
# Why no Docker: this script runs node from this checkout, so the bytes the browser
# receives are the files in frontend/ and backend/ right now. An image carries whatever
# was baked when it was built, and that is exactly how a demo ends up showing code that
# is not in the tree.
#
# The rule this script exists to enforce: it never attaches to a server it did not start.
# A server already holding the port is either stopped (with a line saying so) or the run
# refuses to continue - it is never assumed to be current.
set -e
cd "$(dirname "$0")/.."
REPO=$(pwd -P)

PORT="${PORT:-3000}"
MODE="${DATABASE_MODE:-full}"
FRESH=0
for arg in "$@"; do
  case "$arg" in
    --fresh) FRESH=1 ;;
    --lite) MODE=lite ;;
    --full) MODE=full ;;
    -h|--help) sed -n '2,14p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "[demo] unknown option: $arg (try --fresh, --lite, --full, --help)" >&2; exit 2 ;;
  esac
done

# A demo administrator is seeded by default: the console is the surface a demo shows, and an
# account nobody holds a password for is an account that cannot be shown. These are demo-only
# credentials for a locally seeded database - never set them on anything reachable from a network.
DEMO_ADMIN_PASSWORD="${ADMIN_PASSWORD:-HuntYourTrackAdmin2026!}"
export SEED_DEMO_ADMIN=true
export ADMIN_PASSWORD="$DEMO_ADMIN_PASSWORD"

# a locally built MySQL needs its shared libraries on the loader path; a system install does not
[ -d "$HOME/libs" ] && LD_LIBRARY_PATH="$HOME/libs${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" && export LD_LIBRARY_PATH

say() { printf '[demo] %s\n' "$*"; }
die() { printf '[demo] %s\n' "$*" >&2; exit 1; }

port_pid() {
  # the pid listening on $1, if any, on Linux or macOS
  if command -v ss >/dev/null 2>&1; then
    ss -ltnp 2>/dev/null | awk -v p=":$1" '$0 ~ p { if (match($0, /pid=[0-9]+/)) { print substr($0, RSTART+4, RLENGTH-4); exit } }'
  elif command -v lsof >/dev/null 2>&1; then
    lsof -ti "tcp:$1" -sTCP:LISTEN 2>/dev/null | head -1
  fi
}

pid_cwd() {
  if [ -e "/proc/$1/cwd" ]; then
    readlink "/proc/$1/cwd" 2>/dev/null
  elif command -v lsof >/dev/null 2>&1; then
    lsof -a -p "$1" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -1
  fi
}

port_open() {
  node -e '
    const net = require("node:net");
    const s = net.connect({ host: "127.0.0.1", port: Number(process.argv[1]) });
    const done = (ok) => { s.destroy(); process.exit(ok ? 0 : 1); };
    s.setTimeout(800);
    s.once("connect", () => done(true));
    s.once("timeout", () => done(false));
    s.once("error", () => done(false));
  ' "$1"
}

env_value() {
  # read one key from .env without sourcing it
  [ -f .env ] || return 0
  sed -n "s/^$1=//p" .env | tail -1 | sed 's/^"//; s/"$//'
}

# ---------------------------------------------------------------- 1. the port
say "tree: $REPO"
COMMIT=$(git rev-parse --short HEAD 2>/dev/null || echo "not a git checkout")
DIRTY=$(git status --porcelain 2>/dev/null | grep -v '^??' | head -1)
say "commit: $COMMIT$([ -n "$DIRTY" ] && echo ' (with uncommitted changes)')"

OLD_PID=$(port_pid "$PORT")
if [ -n "$OLD_PID" ]; then
  OLD_CWD=$(pid_cwd "$OLD_PID")
  if [ "$OLD_CWD" = "$REPO" ]; then
    say "port $PORT is held by pid $OLD_PID from this tree; restarting it so it serves the current files"
  else
    say "port $PORT is held by pid $OLD_PID from ${OLD_CWD:-an unknown directory}, not this tree"
    say "stopping it: a server from another checkout is how a demo shows code that is not here"
  fi
  kill "$OLD_PID" 2>/dev/null || true
  i=0
  while [ $i -lt 40 ] && [ -n "$(port_pid "$PORT")" ]; do sleep 0.25; i=$((i+1)); done
  if [ -n "$(port_pid "$PORT")" ]; then
    kill -9 "$OLD_PID" 2>/dev/null || true
    sleep 1
  fi
  [ -n "$(port_pid "$PORT")" ] && die "port $PORT is still held by another process; stop it by hand and run this again"
fi

# ---------------------------------------------------------------- 2. the databases
MYSQL_HOST="${MYSQL_HOST:-$(env_value MYSQL_HOST)}"; MYSQL_HOST="${MYSQL_HOST:-127.0.0.1}"
MYSQL_PORT="${MYSQL_PORT:-$(env_value MYSQL_PORT)}"; MYSQL_PORT="${MYSQL_PORT:-3306}"
MONGO_PORT=$(printf '%s' "${MONGO_URI:-$(env_value MONGO_URI)}" | sed -n 's/.*:\([0-9][0-9]*\).*/\1/p'); MONGO_PORT="${MONGO_PORT:-27017}"

ensure_databases() {
  # full mode is the demo default; if the daemons are down, start them when this machine
  # has the binaries, then check again. Never start the app on a half-up database.
  port_open "$MYSQL_PORT" && MYSQL_UP=1 || MYSQL_UP=0
  port_open "$MONGO_PORT" && MONGO_UP=1 || MONGO_UP=0

  if [ "$MYSQL_UP" = "0" ]; then
    MYSQLD=$(command -v mysqld 2>/dev/null || ls "$HOME"/dist/mysql-*/bin/mysqld 2>/dev/null | head -1)
    if [ -n "$MYSQLD" ]; then
      say "MySQL is not answering on $MYSQL_HOST:$MYSQL_PORT; starting $MYSQLD"
      if [ -f "$HOME/db/my.cnf" ]; then
        # a killed or restored machine leaves the old socket and pid file behind, and mysqld then
        # refuses to start with "Another process with pid N is using unix socket file". The port
        # is not listening at this point, so nothing owns them.
        rm -f "$HOME/db/run/mysql.sock" "$HOME/db/run/mysql.sock.lock" "$HOME/db/run/mysqld.pid"
        "$MYSQLD" --defaults-file="$HOME/db/my.cnf" --daemonize >/dev/null 2>&1 || true
      else
        "$MYSQLD" --daemonize >/dev/null 2>&1 || true
      fi
      i=0; while [ $i -lt 60 ] && ! port_open "$MYSQL_PORT"; do sleep 0.5; i=$((i+1)); done
      port_open "$MYSQL_PORT" && MYSQL_UP=1
    fi
  fi

  if [ "$MONGO_UP" = "0" ]; then
    MONGOD=$(command -v mongod 2>/dev/null || ls "$HOME"/dist/mongodb-*/bin/mongod 2>/dev/null | head -1)
    if [ -n "$MONGOD" ]; then
      say "MongoDB is not answering on 127.0.0.1:$MONGO_PORT; starting $MONGOD"
      DBROOT="${MONGO_DBPATH:-$HOME/db/mongo}"
      mkdir -p "$DBROOT" "$HOME/db/logs" "$HOME/db/run"
      "$MONGOD" --dbpath "$DBROOT" --port "$MONGO_PORT" --bind_ip 127.0.0.1 \
        --logpath "$HOME/db/logs/mongod.log" --pidfilepath "$HOME/db/run/mongod-$MONGO_PORT.pid" --fork >/dev/null 2>&1 || true
      i=0; while [ $i -lt 60 ] && ! port_open "$MONGO_PORT"; do sleep 0.5; i=$((i+1)); done
      port_open "$MONGO_PORT" && MONGO_UP=1
    fi
  fi

  if [ "$MYSQL_UP" = "0" ] || [ "$MONGO_UP" = "0" ]; then
    say "full mode needs MySQL on $MYSQL_HOST:$MYSQL_PORT and MongoDB on 127.0.0.1:$MONGO_PORT"
    [ "$MYSQL_UP" = "0" ] && say "  MySQL is not answering. Start it: sudo systemctl start mysql   (macOS: brew services start mysql)"
    [ "$MONGO_UP" = "0" ] && say "  MongoDB is not answering. Start it: sudo systemctl start mongod  (macOS: brew services start mongodb-community)"
    say "  then run this again. For a demo with no database at all: sh scripts/demo-up.sh --lite"
    die "stopped before starting the app, so nothing half-up is left behind"
  fi
  say "databases: MySQL $MYSQL_HOST:$MYSQL_PORT, MongoDB 127.0.0.1:$MONGO_PORT (both answering)"
}

if [ "$MODE" = "full" ]; then
  ensure_databases
else
  say "databases: none - lite mode reads the shipped JSON in frontend/data"
fi

# ---------------------------------------------------------------- 3. schema and data
if [ "$MODE" = "full" ]; then
  if [ "$FRESH" = "1" ]; then
    say "database: dropping and re-seeding (--fresh)"
    npm run --silent reset >/dev/null 2>&1 || { npm run reset; die "the reset failed; the lines above say why"; }
    say "database: fresh"
  else
    say "database: carried over from the last run; migrate and seed are idempotent"
    say "          add --fresh for a clean one (drops every table, then re-seeds)"
  fi
  npm run --silent migrate >/dev/null 2>&1 || { npm run migrate; die "migrate failed; the lines above say why"; }
  npm run --silent seed >/dev/null 2>&1 || { npm run seed; die "seed failed; the lines above say why"; }
  ROWS=$(node -e '
    require("dotenv").config();
    const mysql = require("mysql2/promise");
    (async () => {
      try {
        const c = await mysql.createConnection({ host: process.env.MYSQL_HOST || "127.0.0.1", port: Number(process.env.MYSQL_PORT || 3306), user: process.env.MYSQL_USER, password: process.env.MYSQL_PASSWORD, database: process.env.MYSQL_DB });
        const [r] = await c.query("SELECT (SELECT COUNT(*) FROM courses) AS courses, (SELECT COUNT(*) FROM jobs) AS jobs, (SELECT COUNT(*) FROM app_users WHERE role = ? AND status <> ?) AS admins", ["admin", "deleted"]);
        console.log(`${r[0].courses} courses, ${r[0].jobs} jobs`);
        if (Number(r[0].admins) === 0) {
          console.log("no administrator account: the admin console has nothing to sign in with. Before showing it, run SEED_DEMO_ADMIN=true ADMIN_PASSWORD=... npm run reset (at least 8 characters), or npm run create-admin -- --email you@example.com");
        } else {
          console.log(`${r[0].admins} administrator account(s)`);
        }
        await c.end();
      } catch (e) { console.log("count not read: " + e.message); }
    })();
  ' 2>/dev/null || echo "count not read")
  say "database now holds: $ROWS"
else
  say "database: none (lite mode); writes go to .data/lite-state.json"
fi

# ---------------------------------------------------------------- 4. the app
LOG=".data/demo-server.log"
mkdir -p .data
say "starting the server on port $PORT (mode $MODE), log: $LOG"
DATABASE_MODE="$MODE" PORT="$PORT" node backend/server.js >"$LOG" 2>&1 &
SERVER_PID=$!
trap 'kill $SERVER_PID 2>/dev/null || true' INT TERM

i=0
UP=0
while [ $i -lt 120 ]; do
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    say "the server exited before answering. Last lines of $LOG:"
    tail -20 "$LOG" | sed 's/^/  /'
    die "nothing is running; the reason is above"
  fi
  if port_open "$PORT"; then UP=1; break; fi
  sleep 0.5; i=$((i+1))
done
[ "$UP" = "1" ] || { tail -20 "$LOG" | sed 's/^/  /'; die "the server did not answer on port $PORT within 60s"; }

HEALTH=$(node -e '
  fetch("http://127.0.0.1:" + process.argv[1] + "/api/v1/health")
    .then((r) => r.json())
    .then((j) => console.log(j.status + " " + (j.db && j.db.mysql ? "mysql " + j.db.mysql.connected : "")))
    .catch((e) => console.log("health failed: " + e.message));
' "$PORT")

printf '\n'
say "ready. this process (pid $SERVER_PID) is serving commit $COMMIT from $REPO"
say "health:  $HEALTH"
say "open:    http://127.0.0.1:$PORT/"
say "api:     http://127.0.0.1:$PORT/api/v1/health"
say "sign in: admin@huntyourtrack.local / $DEMO_ADMIN_PASSWORD  (the admin console, moderation queue)"
say "         student@huntyourtrack.local / HuntYourTrack2026!  (employer@huntyourtrack.local, same)"
say "         demo-only logins for this locally seeded database; do not reuse them anywhere else"
say "check:   the courses page must show a \"Showing 1-N of M records\" line whose M is this"
say "         catalogue's size after your last sync, and must not say it is loading only part of"
say "         the catalogue; a number you did not expect means the seed or the scraper changed it"
say "stop:    Ctrl-C"
say "no Docker is involved: the page you open is the frontend/ directory in this checkout"
wait $SERVER_PID
