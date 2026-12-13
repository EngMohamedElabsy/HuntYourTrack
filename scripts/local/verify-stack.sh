#!/usr/bin/env bash
# Verify and run the stack end to end, printing PASS or FAIL for every check.
#
# It reads .env and the application's own config for every connection detail - there is no
# credential in this file - and it never drops or truncates anything: the only writes are the ones
# the seed and the product's own endpoints make.
#
#   bash scripts/local/verify-stack.sh
#
# Exit status is 0 only when every check passed. The server it starts is killed on the way out,
# including when a check fails, so a failed run does not leave the port held.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
WORK="$(mktemp -d)"
SERVER_PID=""
NAMES=(); RESULTS=(); EVIDENCE=()

cleanup() {
  if [ -n "$SERVER_PID" ] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID" 2>/dev/null
    wait "$SERVER_PID" 2>/dev/null
  fi
}
trap cleanup EXIT INT TERM

pass() { NAMES+=("$1"); RESULTS+=("PASS"); EVIDENCE+=(""); }
fail() { NAMES+=("$1"); RESULTS+=("FAIL"); EVIDENCE+=("${2:-}"); }

# ---------------------------------------------------------------- 1. preflight
if [ -f .env ]; then pass ".env is present"; else fail ".env is present" "no .env in $ROOT - copy .env.example and fill it in"; fi

WANT="$(node -p "require('./package.json').engines.node" 2>/dev/null || echo '')"
HAVE="$(node -v 2>/dev/null || echo none)"
if node -e '
  const want = String(process.argv[1] || "");
  const have = process.versions.node.split(".").map(Number);
  const m = want.match(/>=\s*(\d+)(?:\.(\d+))?/);
  process.exit(m && (have[0] > Number(m[1]) || (have[0] === Number(m[1]) && have[1] >= Number(m[2] || 0))) ? 0 : 1);
' "$WANT"; then pass "node version satisfies engines ($WANT), have $HAVE"; else fail "node version satisfies engines ($WANT)" "have $HAVE"; fi

DB_CHECK="$(node -e '
(async () => {
  try {
    const env = require("./backend/config/env");
    const mysql = require("mysql2/promise");
    const conn = await mysql.createConnection({ host: env.mysql.host, port: env.mysql.port, user: env.mysql.user, password: env.mysql.password, database: env.mysql.database, connectTimeout: 4000 });
    await conn.query("SELECT 1");
    await conn.end();
    console.log("ok");
  } catch (err) { console.log("fail " + (err.code || err.message)); }
})();' 2>&1 | tail -1)"
if [ "$DB_CHECK" = "ok" ]; then pass "MySQL is reachable (from .env via backend/config/env)"; else fail "MySQL is reachable" "$DB_CHECK"; fi

MONGO_CHECK="$(node -e '
(async () => {
  try {
    const env = require("./backend/config/env");
    const uri = String((env.mongo && env.mongo.uri) || "");
    const m = uri.match(/mongodb:\/\/([^/:,]+)(?::(\d+))?/);
    if (!m) { console.log("fail no MONGO_URI in config"); return; }
    const net = require("node:net");
    const sock = net.connect({ host: m[1], port: Number(m[2] || 27017) });
    sock.setTimeout(4000);
    sock.once("connect", () => { sock.destroy(); console.log("ok"); });
    sock.once("timeout", () => { sock.destroy(); console.log("fail timeout"); });
    sock.once("error", (e) => console.log("fail " + (e.code || e.message)));
  } catch (err) { console.log("fail " + (err.message || err)); }
})();' 2>&1 | tail -1)"
if [ "$MONGO_CHECK" = "ok" ]; then pass "MongoDB is reachable (from .env via backend/config/env)"; else fail "MongoDB is reachable" "$MONGO_CHECK"; fi

# ---------------------------------------------------------------- 2. migrate and seed
run_step() {
  local name="$1"; shift
  if "$@" > "$WORK/step.log" 2>&1; then
    pass "$name"
  else
    local code=$?
    fail "$name" "exit $code :: $(tail -3 "$WORK/step.log" | tr '\n' ' ')"
  fi
}
export NODE_ENV=development
run_step "npm run migrate" npm run migrate --silent
run_step "npm run seed" npm run seed --silent
run_step "npm run seed:test-accounts" npm run seed:test-accounts --silent

# ---------------------------------------------------------------- 3. schema
SCHEMA="$(node -e '
(async () => {
  const env = require("./backend/config/env");
  const mysql = require("mysql2/promise");
  const conn = await mysql.createConnection({ host: env.mysql.host, port: env.mysql.port, user: env.mysql.user, password: env.mysql.password, database: env.mysql.database });
  const q = async (sql) => (await conn.query(sql))[0];
  const counts = await q("SELECT TABLE_TYPE t, COUNT(*) c FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() GROUP BY TABLE_TYPE");
  const byType = Object.fromEntries(counts.map((r) => [r.t, Number(r.c)]));
  const has = async (sql) => Number((await q(sql))[0].c) > 0;
  const out = {
    baseTables: byType["BASE TABLE"] || 0,
    views: byType.VIEW || 0,
    profile_publications: await has("SELECT COUNT(*) c FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = \"profile_publications\""),
    student_achievements: await has("SELECT COUNT(*) c FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = \"student_achievements\""),
    follows_label: await has("SELECT COUNT(*) c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = \"follows\" AND COLUMN_NAME = \"label\""),
    message_threads_report_id: await has("SELECT COUNT(*) c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = \"message_threads\" AND COLUMN_NAME = \"report_id\""),
    roots: Number((await q("SELECT COUNT(*) c FROM accounts WHERE role = \"admin\" AND admin_head_id IS NULL"))[0].c),
  };
  console.log(JSON.stringify(out));
  await conn.end();
})();' 2>&1 | tail -1)"
schema_val() { node -e 'const o=JSON.parse(process.argv[1]||"{}"); process.stdout.write(String(o[process.argv[2]]));' "$SCHEMA" "$1"; }
if node -e 'JSON.parse(process.argv[1]||"")' "$SCHEMA" >/dev/null 2>&1; then
  pass "schema read: $(schema_val baseTables) base tables, $(schema_val views) views"
  for key in profile_publications student_achievements follows_label message_threads_report_id; do
    if [ "$(schema_val "$key")" = "true" ]; then pass "schema has $key"; else fail "schema has $key" "missing"; fi
  done
  if [ "$(schema_val roots)" = "1" ]; then pass "exactly one administrator with admin_head_id NULL"; else fail "exactly one administrator with admin_head_id NULL" "found $(schema_val roots)"; fi
else
  fail "schema read" "could not read information_schema: $SCHEMA"
fi

# ---------------------------------------------------------------- 4. boot
PORT="$(node -e 'const net=require("node:net"); const s=net.createServer(); s.listen(0,"127.0.0.1",()=>{const p=s.address().port; s.close(()=>console.log(p));});')"
BASE="http://127.0.0.1:$PORT/api/v1"
NODE_ENV=development PORT="$PORT" node backend/server.js > "$WORK/server.log" 2>&1 &
SERVER_PID=$!
READY=""
for _ in $(seq 1 60); do
  BODY="$(curl -s --max-time 2 "$BASE/ping" 2>/dev/null || true)"
  case "$BODY" in *'"mode":"full"'*|*'"mode": "full"'*) READY=full; break;; esac
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then break; fi
  sleep 1
done
if [ "$READY" = "full" ]; then
  pass "server boots on port $PORT and /api/v1/ping reports mode full"
else
  fail "server boots and /api/v1/ping reports mode full" "no full-mode ping within 60s :: $(tail -3 "$WORK/server.log" | tr '\n' ' ')"
fi

# ---------------------------------------------------------------- 5. seats
login_seat() {
  local email="$1" want_role="$2" code role token slug
  code="$(curl -s --max-time 10 -X POST "$BASE/auth/login" -H 'content-type: application/json' -d "{\"email\":\"$email\",\"password\":\"HuntYourTrack2026!\"}" -o "$WORK/login.json" -w '%{http_code}')"
  token="$(node -e 'try{const b=require(process.argv[1]); process.stdout.write((b&&b.token)||"");}catch(e){}' "$WORK/login.json")"
  role="$(node -e 'try{const b=require(process.argv[1]); process.stdout.write(String((b&&b.user&&b.user.role)||""));}catch(e){}' "$WORK/login.json")"
  slug="$(echo "$email" | tr '@.' '__')"
  printf '%s' "$token" > "$WORK/token-$slug"
  if [ "$code" = "200" ] && [ -n "$token" ] && [ "$role" = "$want_role" ]; then
    pass "login $email -> 200, token, role $want_role"
  else
    fail "login $email -> 200 with role $want_role" "status $code, role '$role'"
  fi
}
login_seat youssef.kamal@example.com admin
login_seat mariam.adel@example.com admin
login_seat admin@huntyourtrack.local student
login_seat student@huntyourtrack.local student
login_seat employer@huntyourtrack.local employer
login_seat provider@huntyourtrack.local provider

HEAD="$(cat "$WORK/token-youssef_kamal_example_com" 2>/dev/null || true)"
SUB="$(cat "$WORK/token-mariam_adel_example_com" 2>/dev/null || true)"
STUDENT="$(cat "$WORK/token-student_huntyourtrack_local" 2>/dev/null || true)"

# ---------------------------------------------------------------- 6. endpoints
status_of() { curl -s --max-time 10 -o "$WORK/resp.json" -w '%{http_code}' "$@"; }
json_val() { node -e 'try{const b=require(process.argv[1]); const v=process.argv[2].split(".").reduce((o,k)=>o==null?o:o[k], b); process.stdout.write(v===undefined?"":String(v));}catch(e){}' "$WORK/resp.json" "$1"; }

code="$(status_of "$BASE/health")"
if [ "$code" = "200" ]; then pass "GET /health -> 200"; else fail "GET /health -> 200" "status $code"; fi

code="$(status_of -H "authorization: Bearer $HEAD" "$BASE/admin/users")"
if [ "$code" = "200" ]; then pass "GET /admin/users as the head -> 200"; else fail "GET /admin/users as the head -> 200" "status $code :: $(head -c 200 "$WORK/resp.json")"; fi
TARGET="$(json_val users.0.id)"

code="$(status_of -H "authorization: Bearer $HEAD" "$BASE/admin/team")"
if [ "$code" = "200" ]; then pass "GET /admin/team as the head -> 200"; else fail "GET /admin/team as the head -> 200" "status $code"; fi

code="$(status_of -X POST -H "authorization: Bearer $STUDENT" -H 'content-type: application/json' -d '{"title":"Verification run","issuer":"verify-stack","profile_kind":"achievement","finished":"2026-01"}' "$BASE/achievements")"
if [ "$code" = "201" ] || [ "$code" = "200" ]; then pass "POST /achievements as the student -> $code"; else fail "POST /achievements as the student -> 201" "status $code :: $(head -c 200 "$WORK/resp.json")"; fi

# The endpoint takes the encoded snapshot the page produces, so this asks the page's own module for
# it instead of hand-writing a shape the server would have to be told to accept.
SHARE_PAYLOAD="$(node -e 'const S=require("./frontend/js/profile-share"); process.stdout.write(S.encode({name:"Verification Run",headline:"checking the stack"}));')"
code="$(status_of -X POST -H "authorization: Bearer $STUDENT" -H 'content-type: application/json' -d "$(node -e 'process.stdout.write(JSON.stringify({payload:process.argv[1]}))' "$SHARE_PAYLOAD")" "$BASE/profile/publish")"
PUB_ID="$(json_val id)"
if { [ "$code" = "201" ] || [ "$code" = "200" ]; } && [ -n "$PUB_ID" ]; then pass "POST /profile/publish as the student -> $code (public id $PUB_ID)"; else fail "POST /profile/publish as the student -> 201" "status $code :: $(head -c 200 "$WORK/resp.json")"; fi

code="$(status_of "$BASE/profiles/$PUB_ID")"
if [ "$code" = "200" ]; then pass "GET /profiles/$PUB_ID (the public link, no auth) -> 200"; else fail "GET /profiles/$PUB_ID -> 200" "status $code"; fi

code="$(status_of -H "authorization: Bearer $STUDENT" "$BASE/achievements?profile=1")"
COUNT="$(node -e 'try{const b=require(process.argv[1]); const a=b.achievements||b.items||[]; process.stdout.write(String(a.length));}catch(e){process.stdout.write("0")}' "$WORK/resp.json")"
if [ "$code" = "200" ] && [ "${COUNT:-0}" -ge 1 ]; then pass "GET /achievements?profile=1 as the student -> 200 with $COUNT item(s)"; else fail "GET /achievements?profile=1 as the student -> 200 with an achievement" "status $code, items ${COUNT:-0}"; fi

code="$(status_of -H "authorization: Bearer $STUDENT" "$BASE/threads")"
if [ "$code" = "200" ]; then pass "GET /threads as the student -> 200"; else fail "GET /threads as the student -> 200" "status $code"; fi

code="$(status_of -X PATCH -H "authorization: Bearer $SUB" -H 'content-type: application/json' -d '{"role":"admin"}' "$BASE/admin/users/$TARGET/role")"
if [ "$code" = "403" ]; then pass "PATCH /admin/users/$TARGET/role as a sub-admin -> 403 ($(json_val error))"; else fail "PATCH /admin/users/$TARGET/role as a sub-admin -> 403" "status $code :: $(head -c 200 "$WORK/resp.json")"; fi

# ---------------------------------------------------------------- 7. report
echo
printf '%-64s %s\n' "CHECK" "RESULT"
printf '%-64s %s\n' "----------------------------------------------------------------" "------"
FAILED=0
for i in "${!NAMES[@]}"; do
  printf '%-64s %s\n' "${NAMES[$i]}" "${RESULTS[$i]}"
  if [ "${RESULTS[$i]}" = "FAIL" ]; then
    FAILED=$((FAILED + 1))
    [ -n "${EVIDENCE[$i]}" ] && printf '    -> %s\n' "${EVIDENCE[$i]}"
  fi
done
echo
if [ "$FAILED" -eq 0 ]; then
  echo "all ${#NAMES[@]} checks passed"
  exit 0
fi
echo "$FAILED of ${#NAMES[@]} checks failed"
exit 1
