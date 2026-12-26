'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');

const ROOT = require('../paths').ROOT;
const steps = require('../../backend/lib/pipeline-steps');
const pipeline = require('../../backend/lib/data-pipeline');
const github = require('../../backend/lib/pipeline-github');

const state = steps.stepsState(ROOT);

test('every stage parsed from the workflow is placed in exactly one step', () => {
  const workflow = pipeline.pipelineState(ROOT).stages.map((s) => s.name);
  const placed = state.steps.reduce((acc, s) => acc.concat(s.stages.map((x) => x.name)), []);
  assert.strictEqual(placed.length, new Set(placed).size, 'a stage is claimed by two steps');
  workflow.forEach((name) => assert.ok(placed.includes(name), `stage not in any step: ${name}`));
  assert.strictEqual(state.summary.unplacedStages, 0);
});

test('the steps are numbered in the order the pipeline runs them', () => {
  state.steps.forEach((step, index) => assert.strictEqual(step.number, index + 1));
  const order = state.steps.reduce((acc, s) => acc.concat(s.stages.map((x) => x.number)), []);
  for (let i = 1; i < order.length; i += 1) assert.ok(order[i] > order[i - 1], 'stages are out of workflow order across steps');
});

test('a step that leaves nothing behind says so instead of showing a zero', () => {
  const setup = state.steps.find((s) => s.id === 'setup');
  assert.strictEqual(setup.figures.length, 0);
  assert.match(setup.note, /nothing in the tree/i);
  const old = state.steps.find((s) => s.id === 'old');
  assert.ok(old.figures.length > 0, 'the stale step reads the comparison and the jobs file');
});

test('no runnable command can change a committed file', () => {
  const all = state.steps.reduce((acc, s) => acc.concat(s.commands), []);
  assert.ok(all.length > 0);
  all.forEach((command) => {
    assert.ok(!/--raise\b/.test(command), `the button would run a floor raise: ${command}`);
    assert.ok(!/^\s*git\s+(commit|push|add)\b/.test(command), `the button would run git: ${command}`);
    assert.ok(!/--write\b/.test(command), `the button would write: ${command}`);
  });
  const held = state.steps.reduce((acc, s) => acc.concat(s.heldBack || []), []);
  assert.ok(held.some((h) => /--(raise|sync)/.test(h.command)), 'the floor raise is held back and named');
  assert.ok(held.some((h) => /git commit/.test(h.command)), 'the commit is held back and named');
  assert.ok(held.every((h) => h.why && h.why.length > 20), 'every held-back command says why');
});

test('the counts step runs the counts check and nothing that writes', () => {
  const counts = state.steps.find((s) => s.id === 'counts');
  /* This used to pin the whole command line, so adding an argument to the check - the merge report,
   * the archive report - failed a test whose subject is that the step only reads. What matters is
   * that every command here is the check itself and that none of them writes. */
  assert.ok(counts.commands.length > 0, 'the counts step runs something');
  counts.commands.forEach((command) => {
    assert.match(command, /^node scripts\/ci\/verify-data-counts\.js(\s|$)/, `the counts step runs the counts check: ${command}`);
    assert.ok(!/--(raise|sync|write)\b/.test(command), `the counts step would write: ${command}`);
  });
  assert.ok(counts.heldBack.some((h) => /--(raise|sync)/.test(h.command)));
});

test('every figure a step shows comes with a value and a label', () => {
  state.steps.forEach((step) => {
    step.figures.forEach((f) => {
      assert.ok(f.label && typeof f.label === 'string', 'a figure has no label');
      assert.notStrictEqual(f.value, undefined);
      assert.notStrictEqual(f.value, null);
    });
  });
});

test('without a token the runner reads the public API, and a view costs a fill rather than ten requests', async () => {
  const saved = { t: process.env.GITHUB_TOKEN, g: process.env.GH_TOKEN, a: process.env.GITHUB_API_TOKEN };
  delete process.env.GITHUB_TOKEN;
  delete process.env.GH_TOKEN;
  delete process.env.GITHUB_API_TOKEN;

  /* A checkout of its own, so this test's cache keys are its own: the module keeps one cache for the
   * life of the process, and a key shared with another test would decide this one's answer. */
  const root = fs.mkdtempSync(path.join(require('os').tmpdir(), 'hyt-github-view-'));
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({
    name: 'view-checkout', repository: { type: 'git', url: 'https://github.com/probe/views.git' },
  }));

  const runs = Array.from({ length: 8 }, (_, i) => ({
    id: 900 - i, run_number: 900 - i, event: 'schedule', status: 'completed', conclusion: 'success',
    head_branch: 'main', head_sha: 'sha' + i,
    created_at: '2026-12-15T18:11:00Z', updated_at: '2026-12-15T18:40:00Z',
    html_url: 'https://github.com/probe/views/actions/runs/' + (900 - i),
  }));
  const counts = Buffer.from(JSON.stringify({
    courses: 1000, providers: 10, internships: 100, jobs: 50, localisations: 3, trackFamilies: 30, generated: '2026-12-15',
  })).toString('base64');

  const realFetch = global.fetch;
  const realNow = Date.now;
  let asked = 0;
  global.fetch = async (url) => {
    asked += 1;
    const body = /\/jobs\?/.test(url) ? { jobs: [{ id: 1, name: 'sync', status: 'completed', conclusion: 'success', steps: [] }] }
      : /\/contents\//.test(url) ? { content: counts }
        : { workflow_runs: runs };
    return { ok: true, status: 200, text: async () => JSON.stringify(body), json: async () => body };
  };
  let clock = Date.parse('2026-12-16T10:00:00Z');
  Date.now = () => clock;

  /* What one console view asks the server for: the page of runs, the counts history, and the jobs
   * inside the newest run. This is the count the old code got wrong - ten requests a view, against an
   * anonymous allowance of sixty an hour - so it is the count this test holds. */
  const view = async () => {
    const r = await github.runs(root, 8);
    const h = await github.history(root, 8);
    const j = await github.jobs(root, r.runs[0].id);
    return { r, h, j };
  };

  try {
    const first = await view();
    assert.strictEqual(first.r.configured, true, 'a public repository is read without a token');
    assert.strictEqual(first.r.runs.length, 8);
    assert.strictEqual(first.h.history.length, 8, 'the history is the counts at each run\'s own commit');
    const oneView = asked;
    assert.ok(oneView >= 2, 'the first view read GitHub');

    for (let i = 0; i < 20; i += 1) await view();
    assert.strictEqual(asked, oneView, 'twenty more views inside the window cost nothing');

    /* An hour of views, one a minute. Four windows fit in it, and a window costs the two reads that
     * can change: the counts files are kept for good, because a commit's file cannot change. */
    const before = asked;
    for (let minute = 1; minute <= 60; minute += 1) {
      clock += 60000;
      // eslint-disable-next-line no-await-in-loop
      await view();
    }
    const perHour = asked - before;
    assert.ok(perHour <= 12, `an hour of views cost ${perHour} requests; the window allows four fills of two reads`);
    assert.ok(perHour > 0, 'an hour of views does read GitHub once in a while');

    /* And the state, when the anonymous allowance is spent anyway: a variable to set, not a bill. */
    clock += github.VIEW_MS;
    global.fetch = async () => ({ ok: false, status: 403, text: async () => 'API rate limit exceeded for 203.0.113.9', json: async () => null });
    const spent = await github.runs(root, 8);
    assert.strictEqual(spent.configured, false);
    assert.match(spent.reason, /GITHUB_TOKEN/);
    assert.strictEqual(spent.ok, undefined, 'a state is not a failed read');
    assert.strictEqual(github.statusFor(spent).status, 200, 'and it is not a payment error');
  } finally {
    global.fetch = realFetch;
    Date.now = realNow;
    if (saved.t) process.env.GITHUB_TOKEN = saved.t;
    if (saved.g) process.env.GH_TOKEN = saved.g;
    if (saved.a) process.env.GITHUB_API_TOKEN = saved.a;
  }
});

/* The gate's only call to a host outside the machine has to carry a deadline. Without one a stall
 * in CI holds the step open until the job is killed - measured on 2026-12-12, ten consecutive runs
 * had npm test cancelled at ~19.5 minutes and the browser suite skipped, so the gate reported
 * nothing about the site at all. This asserts the deadline is on the request and that expiry is a
 * sentence a reader can act on, not a hang and not a stack trace. */
test('a GitHub read that never answers gives up with a sentence, not a hang', async () => {
  const savedFetch = global.fetch;
  const savedMs = process.env.GITHUB_API_TIMEOUT_MS;
  process.env.GITHUB_API_TIMEOUT_MS = '40';
  let carriedDeadline = false;
  /* AbortSignal.timeout's timer is unref'd, so a stub that opens no handle would let the process
     exit before the deadline fires. This keeps the loop alive for the length of the assertion,
     the way a real in-flight request would. */
  const keepAlive = setTimeout(() => {}, 2000);
  global.fetch = (url, opts) => new Promise((resolve, reject) => {
    carriedDeadline = Boolean(opts && opts.signal);
    const signal = opts && opts.signal;
    if (signal) {
      signal.addEventListener('abort', () => {
        const e = new Error('The operation was aborted');
        e.name = 'TimeoutError';
        reject(e);
      });
    }
  });
  try {
    await assert.rejects(
      () => github.ask('https://api.github.com/repos/example/example/actions/runs'),
      /did not answer within 40ms/,
      'a read with no answer has to end in a sentence',
    );
    assert.ok(carriedDeadline, 'the request carries a deadline at all');
  } finally {
    clearTimeout(keepAlive);
    global.fetch = savedFetch;
    if (savedMs === undefined) delete process.env.GITHUB_API_TIMEOUT_MS;
    else process.env.GITHUB_API_TIMEOUT_MS = savedMs;
  }
});

test('the shipped run report carries the same steps the live server serves', () => {
  const rep = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/data/run-report.json'), 'utf8'));
  assert.ok(rep.steps, 'the shipped report has no steps block');
  assert.strictEqual(rep.steps.steps.length, state.steps.length);
  assert.deepStrictEqual(rep.steps.steps.map((s) => s.id), state.steps.map((s) => s.id));
  assert.strictEqual(rep.steps.summary.stages, state.summary.stages);
});

test('the gate unsets the demo database names for its own commands, and no other step does', () => {
  const gate = state.steps.find((s) => s.id === 'gate');
  assert.deepStrictEqual(gate.envUnset, ['MYSQL_DB', 'MONGO_DB'],
    'the gate runs the suite, and the suite refuses the demo database names the walk hands it');
  assert.ok(gate.envWhy && gate.envWhy.length > 40, 'the gate says why it unsets them');
  /* CI runs the tests in two jobs, so the gate runs them in two commands. The node suite runs with no
   * database at all, which on this machine means the URI is unset for that one command; the
   * database-backed suites run after it, against their own two databases. A gate that ran only the
   * first would read green with nineteen files unrun. */
  assert.deepStrictEqual(gate.walkCommands, ['env -u MONGO_URI npm test', 'node scripts/local/gate-databases.js'],
    'the gate runs the node suite with no database and then the database-backed suites');
  assert.ok(!gate.envUnset.includes('MONGO_URI'),
    'the URI carries the host and port the database step needs, so only the first command unsets it');
  /* The scrub is a fact about one command, so it stays declared on that step. A second step declaring
   * names would mean the runner is quietly shaping an environment nobody reasoned about. */
  const others = state.steps.filter((s) => s.id !== 'gate' && Array.isArray(s.envUnset) && s.envUnset.length);
  assert.deepStrictEqual(others.map((s) => s.id), [], 'only the gate declares names to unset');
});

test('the gate says what it covered, and says so when the database suite did not run', () => {
  const gate = state.steps.find((s) => s.id === 'gate');
  assert.strictEqual(typeof gate.closing, 'function', 'the gate reports what its commands covered');
  const both = gate.closing([
    { text: '# tests 1608' },
    { text: '[api tests] skipped: MongoDB on 127.0.0.1:27017 not reachable.' },
    { text: '# tests 68' },
    { text: '[api tests] databases: MySQL huntyourtrack_test, MongoDB huntyourtrack_test_catalog' },
  ]);
  assert.match(both, /covered 1676 tests/, 'both suites: ' + both);
  assert.match(both, /database suite against huntyourtrack_test and huntyourtrack_test_catalog/);
  const skipped = gate.closing([
    { text: '# tests 1608' },
    { text: '[api tests] skipped: MongoDB on 127.0.0.1:27017 not reachable. Start the databases and run npm test again.' },
  ]);
  assert.match(skipped, /THE DATABASE SUITE DID NOT RUN/, 'a skip is named as a skip: ' + skipped);
  assert.match(skipped, /covered 1608 tests/);
  assert.match(skipped, /test-databases\.js --seed/, 'and the line says how to fix it: ' + skipped);
});

test('the walk prints a declared closing line on the step, so a skip cannot read as a pass', async () => {
  const runner = require('../../backend/lib/pipeline-runner');
  const step = {
    id: 'closing-probe', number: 1, title: 'A step that says what it covered', budgetMs: 20000,
    walkCommands: ['printf "# tests 1608\\n[api tests] skipped: MongoDB not reachable\\n"'],
    closing: (lines) => 'probe covered ' + lines.filter((l) => l.stream === 'stdout' && /# tests /.test(l.text || '')).length + ' suite(s)',
  };
  const started = runner.walk(ROOT, [step], {});
  const id = started.run.id;
  for (let i = 0; i < 200 && runner.get(id).state === 'running'; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise((r) => setTimeout(r, 25));
  }
  const done = runner.get(id);
  assert.strictEqual(done.state, 'passed', 'the probe walked');
  assert.strictEqual(done.steps[0].note, 'probe covered 1 suite(s)', 'the closing line is kept on the step');
  const printed = done.lines.map((l) => l.text || '').join('\n');
  assert.match(printed, /step 1: probe covered 1 suite\(s\)/, 'and printed with the run output');
});

test('a command that overruns its budget is killed with the children it started', async () => {
  const runner = require('../../backend/lib/pipeline-runner');
  const fsx = require('node:fs');
  const pidFile = '/tmp/hyt-budget-probe-' + process.pid + '.pid';
  try { fsx.unlinkSync(pidFile); } catch (e) { /* not there */ }
  /* The command starts a child that outlives a kill aimed at the shell alone, then waits on it. */
  const step = {
    id: 'budget-probe', number: 1, title: 'A command that starts a child and hangs', budgetMs: 3000,
    walkCommands: ['sh -c \'sleep 45 & echo $! > ' + pidFile + '; wait\''],
  };
  const started = runner.walk(ROOT, [step], {});
  const id = started.run.id;
  for (let i = 0; i < 400 && runner.get(id).state === 'running'; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise((r) => setTimeout(r, 100));
  }
  const done = runner.get(id);
  assert.strictEqual(done.state, 'failed', 'the overrun is a failure, not a pass');
  assert.ok(fsx.existsSync(pidFile), 'the probe wrote down the child it started');
  const childPid = Number(String(fsx.readFileSync(pidFile, 'utf8')).trim());
  /* Running, not merely present: a killed child can sit as a zombie until it is reaped, and a zombie
     is not work still happening. The state letter is the third field of /proc/<pid>/stat, after the
     command name in parentheses. */
  const running = (pid) => {
    try {
      const stat = fsx.readFileSync('/proc/' + pid + '/stat', 'utf8');
      return stat.slice(stat.lastIndexOf(')') + 2, stat.lastIndexOf(')') + 3) !== 'Z';
    } catch (e) { return false; }
  };
  for (let i = 0; i < 30 && running(childPid); i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise((r) => setTimeout(r, 100));
  }
  const alive = running(childPid);
  if (alive) { try { process.kill(childPid, 'SIGKILL'); } catch (e) { /* gone */ } }
  assert.strictEqual(alive, false, 'the child the command started was killed with it, not left running');
  try { fsx.unlinkSync(pidFile); } catch (e) { /* gone */ }
});

test('the runner removes the declared names from the command it starts, and says so', async () => {
  const runner = require('../../backend/lib/pipeline-runner');
  const saved = { MYSQL_DB: process.env.MYSQL_DB, MONGO_DB: process.env.MONGO_DB, MONGO_URI: process.env.MONGO_URI };
  process.env.MYSQL_DB = 'huntyourtrack';
  process.env.MONGO_DB = 'huntyourtrack_catalog';
  process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/huntyourtrack_catalog';
  try {
    const step = {
      id: 'env-scrub-probe', title: 'A command whose environment is scrubbed', budgetMs: 20000,
      envUnset: ['MYSQL_DB', 'MONGO_DB', 'MONGO_URI'], envWhy: 'the probe proves the runner removes them',
      commands: ['printf "%s|%s|%s" "${MYSQL_DB-<unset>}" "${MONGO_DB-<unset>}" "${MONGO_URI-<unset>}"'],
    };
    const started = runner.start(ROOT, step, {});
    const id = started.run.id;
    for (let i = 0; i < 200 && runner.get(id).state === 'running'; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise((r) => setTimeout(r, 50));
    }
    const done = runner.get(id);
    assert.strictEqual(done.state, 'passed', 'the probe command ran');
    const text = done.lines.map((l) => l.text || '').join('\n');
    assert.match(text, /<unset>\|<unset>\|<unset>/, 'the child saw none of the three names: ' + text.slice(-400));
    assert.match(text, /unset for this command: MYSQL_DB, MONGO_DB, MONGO_URI/, 'the run says what it removed');
  } finally {
    Object.entries(saved).forEach(([k, v]) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  }
});

test('every stage the console describes is a step the workflow actually runs', () => {
  // STAGES in backend/lib/data-pipeline.js is keyed by the workflow's step name, and the console
  // looks a step up by that name (describeStage: STAGES[step.name]). Two entries were keyed to
  // names no workflow carries - 'Write the data run report' and 'Raise the floor to what this run
  // shipped' - so their readers could never run and the console documented two stages it could not
  // display. That is the same fault as a rule written where nothing reads it, one size smaller, so
  // it is pinned here: a key that matches no step name is a description of something that does not
  // happen. If the workflow renames a step, rename the entry with it; do not add a step to match.
  const source = fs.readFileSync(path.join(ROOT, 'backend/lib/data-pipeline.js'), 'utf8');
  const map = source.slice(source.indexOf('const STAGES = {'), source.indexOf('\n};', source.indexOf('const STAGES = {')));
  const keys = [...map.matchAll(/^  (?:'([^']+)'|"([^"]+)"): \{/gm)].map((m) => m[1] || m[2]);
  assert.ok(keys.length > 10, 'the STAGES map was found and parsed: ' + keys.length + ' entries');
  const names = new Set(pipeline.pipelineState(ROOT).stages.map((s) => s.name));
  const unbound = keys.filter((k) => !names.has(k));
  assert.deepStrictEqual(unbound, [], 'these STAGES entries name no step the workflow runs: ' + unbound.join(', '));
});
