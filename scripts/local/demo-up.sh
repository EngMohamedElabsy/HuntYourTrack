#!/bin/sh
# Start the whole demo from the tree this file lives in, and prove what it started.
#
#   sh scripts/local/demo-up.sh              # full mode if MySQL and MongoDB answer, else lite
#   sh scripts/local/demo-up.sh --fresh      # same, but drop the database and re-seed first
#   DATABASE_MODE=lite sh scripts/local/demo-up.sh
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
# The seats the seed creates for students, employers and providers, and the password it gives them.
# Handed to the seed here rather than left to its own default, because the block below prints what a
# person types: if the script printed the documented literal while the seed used something else, the
# line would be a lie the seed had no part in.
DEMO_PASSWORD="${DEMO_PASSWORD:-HuntYourTrack2026!}"
export DEMO_PASSWORD

# a locally built MySQL needs its shared libraries on the loader path; a system install does not
[ -d "$HOME/libs" ] && LD_LIBRARY_PATH="$HOME/libs${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" && export LD_LIBRARY_PATH

say() { printf '[demo] %s\n' "$*"; }
die() { printf '[demo] %s\n' "$*" >&2; exit 1; }

lsof_bin() {
  # macOS keeps lsof in /usr/sbin, which a default zsh PATH does not carry: on his machine
  # `lsof` was not on PATH at all even though the binary was there and worked. Ask PATH first,
  # then the absolute paths a Mac actually has, so a working probe is not reported as absent.
  if command -v lsof >/dev/null 2>&1; then command -v lsof; return 0; fi
  for c in /usr/sbin/lsof /sbin/lsof /usr/bin/lsof /bin/lsof; do
    [ -x "$c" ] && { printf '%s\n' "$c"; return 0; }
  done
  return 1
}

port_pid() {
  # the pid listening on $1, if any, on Linux or macOS
  if command -v ss >/dev/null 2>&1; then
    ss -ltnp 2>/dev/null | awk -v p=":$1" '$0 ~ p { if (match($0, /pid=[0-9]+/)) { print substr($0, RSTART+4, RLENGTH-4); exit } }'
  elif LSOF=$(lsof_bin 2>/dev/null); then
    "$LSOF" -ti "tcp:$1" -sTCP:LISTEN 2>/dev/null | head -1
  fi
}

pid_cwd() {
  if [ -e "/proc/$1/cwd" ]; then
    readlink "/proc/$1/cwd" 2>/dev/null
  elif LSOF=$(lsof_bin 2>/dev/null); then
    "$LSOF" -a -p "$1" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -1
  fi
}

own_ready() {
  # readiness means the server THIS script started is answering as this build. "/" is html in this
  # tree and was a JSON 404 in the build he was fighting, so it is the cheapest response only the
  # current code gives. An open port proves nothing: on his laptop an old server held the port, the
  # loop below saw the port open, printed "ready", and the new child died of EADDRINUSE afterwards.
  node -e '
    fetch("http://127.0.0.1:" + process.argv[1] + "/", { redirect: "manual" })
      .then((r) => {
        const type = (r.headers.get("content-type") || "").toLowerCase();
        process.exit(r.status === 200 && type.indexOf("text/html") !== -1 ? 0 : 1);
      })
      .catch(() => process.exit(1));
  ' "$1"
}

pid_name() {
  # what the holder is, so the message can say "a container is publishing this" instead of "pid N"
  if [ -r "/proc/$1/comm" ]; then
    tr -d '\n' < "/proc/$1/comm"
  elif LSOF=$(lsof_bin 2>/dev/null); then
    "$LSOF" -a -p "$1" -d txt -Fn 2>/dev/null | sed -n 's#^n.*/##p' | head -1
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
if [ -z "$OLD_PID" ] && port_open "$PORT"; then
  # a port that answers and no probe that can name the holder is not a free port. His machine had
  # no /proc and no lsof on PATH, so the guard below was skipped and the run went ahead anyway.
  die "port $PORT is answering, but nothing here can name the process holding it (no ss, and no lsof at /usr/sbin/lsof). Stop it: /usr/sbin/lsof -ti tcp:$PORT -sTCP:LISTEN | xargs kill, then run this again"
fi
if [ -n "$OLD_PID" ]; then
  OLD_CWD=$(pid_cwd "$OLD_PID")
  OLD_NAME=$(pid_name "$OLD_PID")
  case "$OLD_NAME" in
    docker-proxy*|containerd-shim*)
      # a container publishing the port is not a server this script can restart or kill: the proxy
      # runs as root, so kill from a user shell fails with "Operation not permitted". Say what it is
      # and how to stop it instead of pretending to stop it.
      say "port $PORT is held by pid $OLD_PID ($OLD_NAME): a container from an earlier session is publishing it"
      say "  that is not a server from this tree, and killing the proxy from your shell usually fails"
      say "  (it runs as root). Stop the container instead:"
      say "    docker ps              # find the container publishing port $PORT"
      say "    docker compose down    # or: docker stop <container>"
      die "stopped before starting the app; free port $PORT and run this again" ;;
    node*)
      if [ "$OLD_CWD" = "$REPO" ]; then
        say "port $PORT is held by pid $OLD_PID from this tree; restarting it so it serves the current files"
      else
        say "port $PORT is held by pid $OLD_PID from ${OLD_CWD:-an unknown directory}, not this tree"
        say "stopping it: a server from another checkout is how a demo shows code that is not here"
      fi ;;
    *)
      say "port $PORT is held by pid $OLD_PID (${OLD_NAME:-an unknown process}) from ${OLD_CWD:-an unknown directory}"
      say "stopping it: a server this script did not start is never assumed to be current" ;;
  esac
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
    say "  then run this again. For a demo with no database at all: sh scripts/local/demo-up.sh --lite"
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
    # --drop asks for the database name back; this script is not a terminal, so it passes the name
    # the app itself would use. An empty value falls back to the default the migrator knows.
    DROP_NAME="$(env_value MYSQL_DB)"; DROP_NAME="${DROP_NAME:-huntyourtrack}"
    CONFIRM_DROP_DATABASE="$DROP_NAME" npm run --silent reset >/dev/null 2>&1 || { CONFIRM_DROP_DATABASE="$DROP_NAME" npm run reset; die "the reset failed; the lines above say why"; }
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
NOTOURS=0
while [ $i -lt 120 ]; do
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    say "the server exited before answering. Last lines of $LOG:"
    tail -20 "$LOG" | sed 's/^/  /'
    die "nothing is running; the reason is above"
  fi
  if own_ready "$PORT"; then UP=1; break; fi
  # the port answering as something that is not this build is not readiness. Give this child a
  # moment to bind, then name whatever holds the port instead of printing a line that is not true.
  if port_open "$PORT"; then
    NOTOURS=$((NOTOURS+1))
    if [ "$NOTOURS" -ge 10 ]; then
      HOLDER=$(port_pid "$PORT")
      tail -20 "$LOG" | sed 's/^/  /'
      if [ -n "$HOLDER" ]; then
        HNAME=$(pid_name "$HOLDER")
        case "$HNAME" in
          docker-proxy*|containerd-shim*)
            die "port $PORT answers, but it is pid $HOLDER ($HNAME): a container is publishing it, not this build. Stop the container: docker ps, then docker compose down, then run this again" ;;
          *)
            die "port $PORT answers, but not as this build: pid $HOLDER${HNAME:+ ($HNAME)} from $(pid_cwd "$HOLDER" 2>/dev/null || echo an unknown directory) is holding it. Stop it: /usr/sbin/lsof -ti tcp:$PORT -sTCP:LISTEN | xargs kill, then run this again" ;;
        esac
      fi
      die "port $PORT answers, but not as this build, and no probe here can name the process holding it. Stop it: /usr/sbin/lsof -ti tcp:$PORT -sTCP:LISTEN | xargs kill, then run this again"
    fi
  else
    NOTOURS=0
  fi
  sleep 0.5; i=$((i+1))
done
[ "$UP" = "1" ] || { tail -20 "$LOG" | sed 's/^/  /'; die "the server did not answer as this build on port $PORT within 60s"; }

HEALTH=$(node -e '
  fetch("http://127.0.0.1:" + process.argv[1] + "/api/v1/health")
    .then((r) => r.json())
    .then((j) => {
      const db = j.db || {};
      const flag = (v) => (v === undefined ? "missing" : String(v));
      console.log(j.status + " mysql=" + flag(db.mysql && db.mysql.connected) + " mongodb=" + flag(db.mongodb && db.mongodb.connected));
    })
    .catch((e) => console.log("health failed: " + e.message));
' "$PORT")

printf '\n'
say "ready. this process (pid $SERVER_PID) is serving commit $COMMIT from $REPO"
say "health:  $HEALTH"
say "open:    http://127.0.0.1:$PORT/"
say "api:     http://127.0.0.1:$PORT/api/v1/health"
# THE SIGN-IN LINES ARE GENERATED FROM THE LIST THE SEED CREATES FROM. They used to be typed in, and
# they were wrong in the way that matters: the administrator line named admin@huntyourtrack.local,
# which backend/seed/demo-accounts.js creates as a STUDENT seat, beside the administrator's password.
# Anyone following it typed a student address with an admin password, was refused, and had no reason
# to doubt the console. Now the address comes from the seat whose role is admin, and the passwords
# are the two variables the seed is given.
SEATS=$(node -e '
const { DEMO_ACCOUNTS } = require("./backend/seed/demo-accounts");
const demoPassword = process.argv[1];
const adminPassword = process.argv[2];
const admin = DEMO_ACCOUNTS.find((account) => account.role === "admin");
const others = DEMO_ACCOUNTS.filter((account) => account !== admin);
const lines = [];
if (admin) lines.push(`${admin.email} / ${adminPassword}  (the admin console, moderation queue)`);
if (others.length) {
  lines.push(`${others.map((account) => `${account.email} (${account.role})`).join(", ")} / ${demoPassword}`);
}
process.stdout.write(lines.join("\n"));
' "$DEMO_PASSWORD" "$DEMO_ADMIN_PASSWORD")
first=1
while IFS= read -r seat; do
  [ -n "$seat" ] || continue
  if [ "$first" = "1" ]; then say "sign in: $seat"; first=0; else say "         $seat"; fi
done <<< "$SEATS"
say "         demo-only logins for this locally seeded database; do not reuse them anywhere else"
say "check:   the courses page must show a \"Showing 1-N of M records\" line whose M is this"
say "         catalogue's size after your last sync, and must not say it is loading only part of"
say "         the catalogue; a number you did not expect means the seed or the scraper changed it"
say "stop:    Ctrl-C"
say "no Docker is involved: the page you open is the frontend/ directory in this checkout"
wait $SERVER_PID
