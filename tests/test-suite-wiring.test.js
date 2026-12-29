/* Every test file in tests/ runs in CI, or is named here as not running, with the reason.
 *
 * `npm test` does not glob: tests/test-list.txt names every test file by hand, one path per line, and
 * .github/workflows/ci.yml runs nothing else for the node:test suite. So a test file that nobody adds
 * to that list exists,
 * passes when a person runs it, and never runs in CI. On the day this guard was written the list
 * named 54 of the 78 files in tests/, and two of the 24 it had missed were failing: one held a
 * count typed into an assertion that the MIT term merge had taken from 5883 to 5831, and one never
 * reached an assertion because its fake DOM had no document.addEventListener. Both were fixed, and
 * the other 21 pass. The 3 that need databases stay out of the list on purpose and are named below.
 *
 * The list is a file rather than a line inside package.json on purpose. It used to be one line of
 * 152 paths in the `test` script, so two branches adding a test file always edited the same line and
 * always conflicted; one such merge dropped tests/one-deploy.test.js and it never ran in CI until a
 * lane noticed. One path per line means two branches touch different lines, and this guard reads the
 * same file the runner reads, so what it checks is what runs.
 *
 * A second list covers the suites that need a browser. tests/browser-suites.txt is read by the
 * browser job in .github/workflows/ci.yml, one process per line, and by this file: anything here
 * needs Chromium, so it cannot join the node list, and a suite-shaped file that is on neither list
 * is a suite nothing runs. That is how tests/auth-e2e-flow-test.js, tests/frontend-smoke-test.js,
 * tests/auth-security-test.js and tests/cli-interactive-verify.js all sat dead: the node list only
 * ever named *.test.js, and the npm scripts that pointed at the other two were never called by CI.
 * auth-security is a node:test file now, the two browser suites are in the browser list, and
 * cli-interactive-verify is gone - every control it clicked had been removed from the pages.
 *
 * What this fails on:
 *   - a test file on disk that is neither in the list nor excluded here (the silent case);
 *   - a suite-shaped file (…-test.js, …-verify.js) that is in neither list and not excluded;
 *   - a browser suite named in tests/browser-suites.txt with no file behind it, or one that is
 *     also in the node list;
 *   - the browser job not reading tests/browser-suites.txt, which would leave the list a claim;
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
const runner = fs.readFileSync(path.join(ROOT, 'scripts', 'run-tests.js'), 'utf8');
const LIST_FILE = path.join(ROOT, 'tests', 'test-list.txt');
const listLines = fs.readFileSync(LIST_FILE, 'utf8').split('\n').map((line) => line.trim()).filter(Boolean);

/* The suites that need a browser. Read by the browser job in .github/workflows/ci.yml and by this
   guard, so the list the job runs is the list the guard checks. */
const BROWSER_LIST_FILE = path.join(ROOT, 'tests', 'browser-suites.txt');
const browserLines = fs.readFileSync(BROWSER_LIST_FILE, 'utf8')
  .split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
const WORKFLOW_FILE = path.join(ROOT, '.github', 'workflows', 'ci.yml');

/* Tests that cannot run without a database, and where they do run instead. A reason has to say
   what is missing, so the next person can tell a deliberate exclusion from a forgotten file. */
const EXCLUDED = {
  'the-bell-write-rolls-back-db.test.js': 'needs MySQL and MongoDB: it forces the second notification insert to fail and then counts the rows in three tables either side of the rollback, so the assertion is about a real transaction rather than about a stub; tests/run-api-if-databases.js runs it in the npm test chain whenever both answer',
  'backend-modular-api.test.js': 'asserts a health check answers 200, which needs a server and a database; tests/run-api-if-databases.js runs it in the npm test chain whenever both answer',
  'api-flows-db.test.js': 'needs MySQL and MongoDB; it is not behind tests/run-api-if-databases.js, so it runs when a person points it at a live pair',
  'mongo-db-name.test.js': 'needs a running MongoDB to read the database name from the connection; not behind tests/run-api-if-databases.js',
  'opportunities-db.test.js': 'needs MySQL and MongoDB; tests/run-api-if-databases.js runs it in the npm test chain whenever both answer',
  'internships-paging-complete.test.js': 'needs MySQL and MongoDB: it walks every page of /internships so the assertion is about paging a real database, not about a stub; tests/run-api-if-databases.js runs it in the npm test chain whenever both answer',
  'opportunities-prune.test.js': 'needs a running MongoDB; it creates and drops its own huntyourtrack_prune_test database, and tests/run-api-if-databases.js runs it in the npm test chain whenever both databases answer',
  'roadmap-latest-db.test.js': 'needs MySQL and MongoDB: it writes two tracks with a gap between them so the assertion is about order, not about a row; tests/run-api-if-databases.js runs it in the npm test chain whenever both databases answer',
  'platform-thread-fold-db.test.js': 'needs MySQL and MongoDB: it folds a legacy support thread onto the keyed one and counts the messages either side of the fold, so the assertion is about rows in two databases rather than about a stub; tests/run-api-if-databases.js runs it in the npm test chain whenever both answer',
  'schema-preflight-db.test.js': 'needs a real MySQL: it migrates a probe database, removes one migration from its ledger and asserts the app answers 503; tests/run-api-if-databases.js runs it whenever a database answers',
  'provider-seat-db.test.js': 'needs MySQL and MongoDB: it provisions real provider seats, signs them in through /auth/login and reads their rows; tests/run-api-if-databases.js runs it in the npm test chain whenever both databases answer',
  'session-token-db.test.js': 'needs MySQL and MongoDB: it registers a real account, signs it in for a real session cookie and reads the account endpoints back; tests/run-api-if-databases.js runs it in the Data Path job, which is the only job with both databases',
  'track-enroll-db.test.js': 'needs MySQL and MongoDB: it registers a real student, enrols it in two tracks and reads the track back from /auth/me and student_profiles; tests/run-api-if-databases.js runs it in the Data Path job, the only job with both databases',
  'arabic-name-search-db.test.js': 'needs MySQL and MongoDB: it seeds accounts with Arabic names and reads them back through /people and /admin/users, which a stub cannot show; tests/run-api-if-databases.js runs it in the npm test chain whenever both answer',
  'admin-thread-visibility-db.test.js': 'needs MySQL and MongoDB: it opens real conversations between real accounts and reads the administrator list back; tests/run-api-if-databases.js runs it when both answer',
  'account-media-db.test.js': 'needs MySQL: it saves a real photo through PATCH /auth/profile, reads the bytes back from their own URL and checks the account read no longer carries the image; tests/run-api-if-databases.js runs it when a database answers',
  'legacy-create-db.test.js': 'needs a real MySQL: its whole point is a row written by the legacy create path and read back, which a stub cannot show; tests/run-api-if-databases.js runs it whenever a database answers, and the Data Path job is where that happens',
  'roadmap-skills-person-db.test.js': 'needs MySQL and MongoDB: it awards a skill through a real roadmap save, publishes a profile and reads the same rows back from /people/:id and /people/:id/public, then narrows one row and reads both again, which a stub cannot show; tests/run-api-if-databases.js runs it when both answer',
  'person-page-fields-db.test.js': 'needs MySQL and MongoDB: it registers a real account, publishes its profile and reads /people/:id back to prove the bio and country appear only while the publication is live, which a stub cannot show; tests/run-api-if-databases.js runs it when both answer',
  'cv-record-db.test.js': 'needs MySQL and MongoDB: it uploads real CV bytes through PUT /auth/cv, reads them back from GET /auth/cv/file as the owner only, and checks the career track and its source land on the account, which a stub cannot show; tests/run-api-if-databases.js runs it when both answer',
  'employer-owner-seat-db.test.js': 'needs MySQL and MongoDB: it registers a real employer through POST /auth/register, runs the seed\'s own ensureOwnerSeat call and re-runs migration 071\'s backfill statement, then reads employer_members to prove each path leaves exactly one owner seat and that a removed seat is not resurrected; tests/run-api-if-databases.js runs it when both answer',
  'employer-removed-seat-db.test.js': 'needs MySQL and MongoDB: it builds a company with one active seat, has the owner remove it, then drives nine employer paths with the removed seat\'s token and reads employer_postings back to prove nothing was written; tests/run-api-if-databases.js runs it when both answer',
  'employer-invitation-code-db.test.js': 'needs MySQL and MongoDB: it issues, revokes and uses real company invitations and reads the 410 body back to prove the code and the fix line name the invitation rather than a quiz; tests/run-api-if-databases.js runs it when both answer',
  'admin-employer-delete-dialog-db.test.js': 'needs MySQL and MongoDB and a browser: it creates an employer holding one posting and one waiting application, signs in to the console, deletes the employer through the People table, answers the console\'s own second question once with Keep the account and once with Delete and take them with it, and reads the rows back to prove the cancel changed nothing and the confirm took the postings and closed the application; tests/run-api-if-databases.js runs it when both databases answer',
  'dock-closed-panel-db.test.js': 'needs MySQL, MongoDB and a browser: it signs a real student in, opens the dock and hit-tests every row against the panel behind it, which a stub cannot show; tests/run-api-if-databases.js runs it in the compose stack, and it went green there on run 51908832955',
  'dock-open-pin-close-video-db.test.js': 'needs MySQL, MongoDB, a browser and a video-capable one at that: it records the dock opening, pinning and closing in one take and asserts the frames it measured, which nothing in the node job can do; tests/run-api-if-databases.js runs it in the compose stack, and it went green there on run 51908832955',
};

/* The suites live in three places and this guard reads all three: tests/node for the ones that run
   under node --test with no database, tests/db for the ones that need MySQL or MongoDB, and tests/
   itself for this file and the browser suites. The list names the folder, so the name in the list is
   the path in the tree. */
const TEST_DIR = path.join(ROOT, 'tests');
const everything = ['', 'node', 'db']
  .flatMap((dir) => fs.readdirSync(path.join(TEST_DIR, dir), { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name))
  .sort();
const onDisk = everything.filter((f) => f.endsWith('.test.js'));

const listedSegment = listLines.map((line) => line.replace(/^tests\/(?:node\/|db\/)?/, ''));

const listed = new Set(listedSegment);

test('the suite runs from the list file, and this guard reads the same list', () => {
  assert.match(script, /^node scripts\/run-tests\.js$/, 'npm test runs the runner that reads the list');
  assert.match(runner, /test-list\.txt/, 'the runner reads tests/test-list.txt');
  assert.ok(listLines.length > 100, `the list still names the suite (${listLines.length} entries)`);
  for (const line of listLines) {
    assert.match(line, /^tests\/(?:node\/|db\/)?[a-z0-9-]+\.test\.js$/, `the list names a path under tests/node, tests/db or tests/: ${line}`);
  }
});

test('the list is sorted, so two branches adding a file touch different lines', () => {
  assert.deepStrictEqual(listLines, [...listLines].sort(),
    'an unsorted list makes every new file an append at the same place, which is the conflict this file exists to stop');
});

test('every test file on disk is in the npm test list or excluded with a reason', () => {
  const forgotten = onDisk.filter((f) => !listed.has(f) && !(f in EXCLUDED));
  assert.deepStrictEqual(forgotten, [],
    'a test file that is not in tests/test-list.txt never runs in CI; add it to the list or to EXCLUDED with the reason it cannot run');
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

/* The name is the whole point: a suite called `auth-security-test.js` or `cli-interactive-verify.js`
   reads as a test to every person who lists tests/, and the two lists above only ever looked at
   *.test.js. So anything shaped like a suite has to say where it runs. */
test('every suite-shaped file runs in a job, or is excluded with a reason', () => {
  const browserSet = new Set(browserLines.map((line) => line.replace(/^tests\//, '')));
  const suiteShaped = everything.filter((f) => /-test\.js$/.test(f) || /-verify\.js$/.test(f));
  assert.ok(suiteShaped.length > 0, 'the naming rule still matches the suites on disk');
  const dead = suiteShaped.filter((f) => !listed.has(f) && !browserSet.has(f) && !(f in EXCLUDED));
  assert.deepStrictEqual(dead, [],
    'a file named like a suite that is on neither tests/test-list.txt nor tests/browser-suites.txt never runs in CI: add it where it can run, or delete it with the reason it is obsolete');
});

test('every browser suite named has a file behind it, and is not also in the node list', () => {
  const browserSet = new Set(browserLines.map((line) => line.replace(/^tests\//, '')));
  const dangling = [...browserSet].filter((f) => !fs.existsSync(path.join(ROOT, 'tests', f)));
  assert.deepStrictEqual(dangling, [], 'tests/browser-suites.txt names a suite with no file behind it');
  const twice = [...browserSet].filter((f) => listed.has(f));
  assert.deepStrictEqual(twice, [], 'a suite in both lists runs twice: once with a browser, once without');
});

test('the browser job runs the browser list', () => {
  const workflow = fs.readFileSync(WORKFLOW_FILE, 'utf8');
  assert.match(workflow, /tests\/browser-suites\.txt/,
    'the browser list is a claim unless the browser job reads it');
  assert.match(workflow, /while IFS= read -r suite;[\s\S]{0,200}node "\$suite"/,
    'the browser job has to run each line of the list, not just mention the file');
});

/* CI runs the browser suite as `npx playwright test <shard files> --workers=N` with no --project, so
 * every spec runs twice, desktop and mobile. The only browser script in package.json before this
 * one was test:full, which is the full-stack lane on --project=desktop: a green from it says nothing
 * about 375x812, and a fault that only exists at that viewport could not be reproduced by anyone who
 * was not pushing to CI. This holds the two commands together.
 *
 * It compares the two counts instead of pinning a number here, because a pinned number is a second
 * copy of a decision: the count is made in ci.yml's shard step, and this guard's job is that the
 * script a person runs locally makes the same one. On 25 December the two had already drifted - the
 * workflow ran one worker per shard while the script still said two, so a local green was a claim
 * about a different run than the gate - and this guard, pinning two, could not see it. */
test('the local browser script runs what CI runs', () => {
  const scripts = require('../package.json').scripts;
  const browser = String(scripts['test:browser'] || '');
  assert.match(browser, /playwright test/, 'the script exists and runs the browser suite');
  assert.doesNotMatch(browser, /--project/, 'no project filter: CI runs both viewports and so must this');
  const localCount = (browser.match(/--workers=(\d+)/) || [])[1];
  assert.ok(localCount, 'the script states its worker count: Playwright\'s default is a number nobody chose, and CI states one');
  const ci = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'ci.yml'), 'utf-8');
  const ciCount = (ci.match(/npx playwright test \$files --workers=(\d+)/) || [])[1];
  assert.ok(ciCount, 'CI states the worker count it runs each shard with');
  assert.strictEqual(localCount, ciCount,
    'the script and CI run the same number of workers: test:browser exists so a person can reproduce what the gate does, and a count that differs makes every local green a claim about a different run (the arrangement and its measurement are in docs/architecture/playwright-worker-count.md)');
  assert.doesNotMatch(ci, /npx playwright test \$files --project=/, 'and still runs both projects');
});
