/* The plan the account holds is the plan the page draws.
 *
 * Found on the local stack: a student added a box of their own on pages/roadmap.html, the row in
 * user_roadmaps carried custom: {"own-...": {label: "Walk probe 2"}}, and student.html's roadmap
 * strip drew a plan without it - "0 of 5 boxes done" for a plan of six - while both of the page's
 * GET /api/v1/roadmap calls returned the box. Opening the dashboard a second time in the same
 * browser then wrote the default ladder over the row: custom: {}.
 *
 * One chain explains all of it, and every link is asserted here:
 *
 *   1. the row's updated_at arrives as "2026-12-12 18:08:38"; Number() of that is NaN, which is 0,
 *      so the account's copy always looked older than the browser's Date.now() stamp;
 *   2. the read path therefore took its "this browser is newer, push it" branch on every load,
 *      and apiPush() declined only while the in-memory seed marker was present;
 *   3. adopt() dropped that marker, so after one reload the ladder was not recognisable as a
 *      ladder and the push went through - the student's own boxes, gone;
 *   4. a fresh browser fetched the plan twice (once for the track, once for "which track was I
 *      last on") and threw both answers away.
 *
 * These are source guards, in the shape the other guards in this suite use: the defect is a
 * decision inside one long browser module, and the decision is what has to stay fixed.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const GRAPH = fs.readFileSync(path.join(ROOT, 'frontend/js/roadmap-graph.js'), 'utf8');
const STUDENT = fs.readFileSync(path.join(ROOT, 'frontend/pages/student.html'), 'utf8');
const ROUTE = fs.readFileSync(path.join(ROOT, 'backend/routes/roadmap.api.routes.js'), 'utf8');

/* The helper out of the module, run for real: a stamp reader that cannot read a DATETIME is the
   bug, so this is asserted by behaviour and not by the shape of the source. */
function loadStampMs() {
  const start = GRAPH.indexOf('  function stampMs(value) {');
  assert.ok(start > 0, 'roadmap-graph.js still has one stamp reader');
  let depth = 0;
  let end = start;
  for (let i = GRAPH.indexOf('{', start); i < GRAPH.length; i += 1) {
    if (GRAPH[i] === '{') depth += 1;
    if (GRAPH[i] === '}') {
      depth -= 1;
      if (depth === 0) { end = i + 1; break; }
    }
  }
  const src = GRAPH.slice(start, end);
  const ctx = vm.createContext({ isFinite, Number, String, Object, Date, RegExp });
  return vm.runInContext(`(${src.replace('function stampMs', 'function')})`, ctx);
}

test('a MySQL DATETIME and a browser epoch are the same kind of value', () => {
  const stampMs = loadStampMs();
  const row = stampMs('2026-12-12 18:08:38');
  assert.ok(Number.isFinite(row) && row > 1.7e12, `a DATETIME string reads as a real stamp, got ${row}`);
  assert.equal(row, Date.parse('2026-12-12T18:08:38'), 'and it is the same instant the row was written at');
  assert.ok(stampMs('2026-12-12T16:08:38.000Z') > 0, 'an ISO stamp reads too');
  assert.equal(stampMs(1797091804332), 1797091804332, 'a number is already a stamp');
  assert.equal(stampMs(undefined), 0, 'nothing is 0');
  assert.equal(stampMs('not a date'), 0, 'an unreadable stamp is 0, never newer');
});

test('the read never compares the row with Number(), which read it as NaN', () => {
  assert.doesNotMatch(GRAPH, /Number\(\s*(?:remoteDoc|latest)\.updatedAt\s*\)/,
    'the row stamp is read with rowStampMs/stampMs, not Number()');
  assert.match(GRAPH, /function rowStampMs\(doc\)/, 'one reader for the row stamp');
  assert.match(GRAPH, /\(Number\(state\.updatedAt\) \|\| 0\) > rowStampMs\(remoteDoc\)/,
    'the local-vs-account comparison uses the readable stamp on both sides');
});

test('a ladder the page drew is never written over an account plan', () => {
  assert.match(GRAPH, /function isUntouchedSeed\(\)/, 'the seed guard exists');
  assert.match(GRAPH, /if \(isUntouchedSeed\(\)\) return;/, 'apiPush refuses a seed');
  assert.match(GRAPH, /var localIsSeed = isUntouchedSeed\(\);/,
    'the read path asks whether what it holds is a seed');
  assert.match(GRAPH, /if \(!localIsSeed && contentOf\(incomingDoc\) !== contentOf\(state\)/,
    'and a seed cannot take the push branch');
  const push = GRAPH.slice(GRAPH.indexOf('if (!localIsSeed && contentOf'));
  assert.ok(push.indexOf('apiPush()') < push.indexOf('adopt(remoteDoc'),
    'the push branch is decided before the account copy is adopted');
});

test('the seed marker survives a reload, so the guard still knows a ladder', () => {
  const adopt = GRAPH.slice(GRAPH.indexOf('  function adopt(raw, base) {'), GRAPH.indexOf('  /* A save that would write what is already written'));
  assert.match(adopt, /s\.seeded = \{/, 'adopt() carries the seed marker through a stored record');
  assert.match(adopt, /track: raw\.seeded\.track/, 'with the track it was drawn for');
});

test('an account plan is adopted, and a read that failed is not drawn as one', () => {
  assert.match(GRAPH, /return Promise\.resolve\(\{ ok: false, skipped: true, doc: null \}\)/,
    'apiGet says whether the account was asked at all');
  assert.match(GRAPH, /planSource = 'unread'/, 'a failed read is its own state');
  assert.match(GRAPH, /planSource = 'account'/, 'and an adopted plan is named as the account');
  assert.match(GRAPH, /source: function \(\) \{ return planSource; \}/,
    'the surface publishes where the plan came from');
  assert.match(STUDENT, /surf\.source\(\) === 'unread'/, 'the strip asks');
  assert.match(STUDENT, /Not read from your account/, 'and says so instead of counting a ladder');
});

test('the page asks the account for the plan once, not twice', () => {
  assert.match(GRAPH, /if \(hadRecord \|\| !hasToken\(\) \|\| planSource !== 'empty'\) return null;/,
    'the "which track was I last on" read only runs when the first read found nothing');
});

test('a view the page derived is not a change to push', () => {
  const fit = GRAPH.slice(GRAPH.indexOf('  function fitView(opts) {'), GRAPH.indexOf('  function resetLayout()'));
  /* A derived save now carries derived: true as well as localOnly: true - the press fix counts the
     person's writes apart from the page's bookkeeping, and the marker is how a derived write is told
     from one. What this test holds is unchanged: the fit is still localOnly, so it is never pushed. */
  assert.match(fit, /save\(\{ localOnly: true, derived: true \}\)/, 'a fit is kept on this device');
  const phone = GRAPH.slice(GRAPH.indexOf('  function phoneView() {'), GRAPH.indexOf('  /* a box that just opened its course list'));
  assert.match(phone, /save\(\{ localOnly: true, derived: true \}\)/, 'and so is a phone opening view');
  assert.match(GRAPH, /beforeunload', function \(\) \{ save\(\{ localOnly: true/, 'a close is not an edit');
});

test('the API hands the row stamp over as a number, so no client has to parse a date', () => {
  assert.match(ROUTE, /function stampOf\(value\)/, 'the route derives the epoch from the row');
  assert.match(ROUTE, /updatedAtMs: stampOf\(latest\.updated_at\),/, 'the latest answer carries it');
  assert.match(ROUTE, /updatedAtMs: null, empty: true/, 'and the empty answer says so too');
  assert.match(ROUTE, /updatedAtMs: row \? stampOf\(row\.updated_at\) : null/, 'and the per-track answer carries it');
});

test('a save that stays on this device does not claim the browser is newer', () => {
  assert.match(GRAPH, /if \(!localOnly\) state\.updatedAt = Date\.now\(\);/,
    'only a save of the person\'s work advances the stamp the read path compares');
  const bare = GRAPH.match(/^\s*state\.updatedAt = Date\.now\(\);/gm) || [];
  assert.equal(bare.length, 0, 'no unguarded stamp remains');
  assert.match(GRAPH, /if \(!localOnly\) queueApiPush\(\);/,
    'and only that save pushes');
});

test('a ladder is recognised by its shape, not only by a marker a new row happens to carry', () => {
  assert.match(GRAPH, /var onlySteps = state\.ids\.every/, 'the drawn ladder is recognised from its boxes');
  assert.match(GRAPH, /!Object\.keys\(state\.custom \|\| \{\}\)\.length/, 'and an own box on it means it is the person\'s');
  assert.match(GRAPH, /if \(same\) return true;/, 'the marker still answers first when it is there');
});

test('the read path never writes', () => {
  /* The read path used to open with apiGet().then(...). A signed-in student on a device with no
     remembered track cannot ask the API about a track nobody chose, so the call is now made only
     when there is one and the promise is named planRead - the same path, in a shape the old
     literal could not find. The guard still reads the whole path and still fails if any branch of
     it pushes or queues a plan. */
  const start = GRAPH.indexOf('var planRead = state.track ? apiGet()');
  const end = GRAPH.indexOf('.then(function () {', start);
  assert.ok(start > 0 && end > start, 'the read path is findable');
  const readPath = GRAPH.slice(start, end);
  assert.equal(readPath.indexOf('apiPush'), -1, 'no branch of a load pushes a plan');
  assert.equal(readPath.indexOf('queueApiPush'), -1, 'and nothing on a load queues one either');
  assert.match(GRAPH, /stackChain\(\{ localOnly: true \}\)/, 'the boot ladder layout stays on this device');
});
