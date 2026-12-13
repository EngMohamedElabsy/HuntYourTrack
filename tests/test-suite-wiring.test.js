/* Every test file in tests/ runs in CI, or is named here as not running, with the reason.
 *
 * `npm test` does not glob: package.json names every test file by hand, and .github/workflows/ci.yml
 * runs nothing else for the node:test suite. So a test file that nobody adds to that list exists,
 * passes when a person runs it, and never runs in CI. On the day this guard was written the list
 * named 54 of the 78 files in tests/, and two of the 24 it had missed were failing: one held a
 * count typed into an assertion that the MIT term merge had taken from 5883 to 5831, and one never
 * reached an assertion because its fake DOM had no document.addEventListener. Both were fixed, and
 * the other 21 pass. The 3 that need databases stay out of the list on purpose and are named below.
 *
 * What this fails on:
 *   - a test file on disk that is neither in the list nor excluded here (the silent case);
 *   - an exclusion naming a file that no longer exists (a stale reason);
 *   - an exclusion with no reason, or a file that is both listed and excluded;
 *   - a name in the list with no file behind it (a rename that leaves the list pointing at nothing);
 *   - the same file twice inside the --test list;
 *   - this guard not being in the list, which would be the joke telling itself.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const script = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts.test;

/* Tests that cannot run without a database, and where they do run instead. A reason has to say
   what is missing, so the next person can tell a deliberate exclusion from a forgotten file. */
const EXCLUDED = {
  'api-flows-db.test.js': 'needs MySQL and MongoDB; it is not behind tests/run-api-if-databases.js, so it runs when a person points it at a live pair',
  'mongo-db-name.test.js': 'needs a running MongoDB to read the database name from the connection; not behind tests/run-api-if-databases.js',
  'opportunities-db.test.js': 'needs MySQL and MongoDB; tests/run-api-if-databases.js runs it in the npm test chain whenever both answer',
  'internships-paging-complete.test.js': 'needs MySQL and MongoDB: it walks every page of /internships so the assertion is about paging a real database, not about a stub; tests/run-api-if-databases.js runs it in the npm test chain whenever both answer',
  'opportunities-prune.test.js': 'needs a running MongoDB; it creates and drops its own huntyourtrack_prune_test database, and tests/run-api-if-databases.js runs it in the npm test chain whenever both databases answer',
  'roadmap-latest-db.test.js': 'needs MySQL and MongoDB: it writes two tracks with a gap between them so the assertion is about order, not about a row; tests/run-api-if-databases.js runs it in the npm test chain whenever both databases answer',
  'schema-preflight-db.test.js': 'needs a real MySQL: it migrates a probe database, removes one migration from its ledger and asserts the app answers 503; tests/run-api-if-databases.js runs it whenever a database answers',
  'provider-seat-db.test.js': 'needs MySQL and MongoDB: it provisions real provider seats, signs them in through /auth/login and reads their rows; tests/run-api-if-databases.js runs it in the npm test chain whenever both databases answer',
};

const onDisk = fs.readdirSync(path.join(ROOT, 'tests')).filter((f) => f.endsWith('.test.js')).sort();

const listedSegment = (() => {
  const part = script.split(' && ').find((p) => p.startsWith('node --test --test-force-exit '));
  assert.ok(part, 'the npm test script still has a node --test segment');
  return part.slice('node --test --test-force-exit '.length).trim().split(/\s+/)
    .filter(Boolean)
    /* flags are not files: --test-timeout=60000 lives in this same segment, and reading it as a
       name made "every name in the list has a file behind it" red for a flag, not for a test */
    .filter((p) => !p.startsWith('-'))
    .map((p) => p.replace(/^tests\//, ''));
})();

const listed = new Set(listedSegment);

test('every test file on disk is in the npm test list or excluded with a reason', () => {
  const forgotten = onDisk.filter((f) => !listed.has(f) && !(f in EXCLUDED));
  assert.deepStrictEqual(forgotten, [],
    'a test file that is not in package.json\'s test script never runs in CI; add it to the list or to EXCLUDED with the reason it cannot run');
  console.log(`[test wiring] ${onDisk.length} test file(s) on disk: ${listed.size} listed, ${Object.keys(EXCLUDED).length} excluded`);
});

test('every name in the list has a file behind it', () => {
  const dangling = [...listed].filter((f) => !onDisk.includes(f));
  assert.deepStrictEqual(dangling, [],
    'a listed name with no file is a test that stopped existing while the list kept claiming it runs');
});

test('the --test list names each file once', () => {
  const seen = new Set();
  const twice = [];
  for (const f of listedSegment) {
    if (seen.has(f)) twice.push(f);
    seen.add(f);
  }
  assert.deepStrictEqual(twice, [], 'a file listed twice runs twice, which reads as coverage nobody has');
});

test('every exclusion is a file that exists, is not also listed, and says why', () => {
  for (const [file, reason] of Object.entries(EXCLUDED)) {
    assert.ok(onDisk.includes(file), `${file} is excluded but is not in tests/ any more; delete the exclusion`);
    assert.ok(!listed.has(file), `${file} is both excluded and listed, so the reason reads as a lie`);
    assert.strictEqual(typeof reason, 'string', `${file} has no reason`);
    assert.ok(reason.trim().length >= 40, `${file} needs a reason a reader can act on, not a label`);
  }
});

test('this guard is in the list it guards', () => {
  assert.ok(listed.has('test-suite-wiring.test.js'),
    'a wiring guard that is not wired is the joke telling itself');
});
