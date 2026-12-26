'use strict';
/*
 * A failed assertion on a whole page hangs a node 20 test job, so the guard is here.
 *
 * What happened (US1306): tests/demo-says-where.test.js asserted a sentence was in
 * frontend/pages/admin.html - 349KB of markup - and on the PR that did not yet carry the
 * sentence the assertion failed. Node 20's test runner then spun in the failure path
 * formatting that 349KB actual value: one core at 81%, output frozen, and the per-test
 * timeout could not fire because the work is synchronous. The job died on its own ten
 * minute limit with nothing in the log naming the test. The same assertion fails in
 * milliseconds on node 22, and on node 20 when the haystack is under about 100KB.
 *
 * So the assertion was never wrong and the page was never wrong; the runner could not
 * report the failure. The fix in that file is to check the same sentence without handing
 * a whole page to an assertion: it still fails when the sentence is missing.
 *
 * What this file holds: no test file may hand a whole-page string to assert.match,
 * assert.doesNotMatch, assert.strictEqual, assert.deepEqual or assert.equal, except the
 * places that already did before this guard existed. Those are listed with their count in
 * tests/page-assert-baseline.json, and the list only shrinks: a file may not exceed its
 * count, and a file not in the baseline may not do it at all.
 *
 *   node --test tests/page-assert-hang.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = require('../paths').ROOT;
const BASELINE = path.join(__dirname, '..', 'page-assert-baseline.json');
const SELF = path.basename(__filename);

/** Names bound to the text of a file under frontend/pages/ in one test file. */
function pageBindings(source) {
  const bound = new Set();
  /* Any binding read out of an .html file is a whole page, however the path is spelled:
     read('frontend/pages/admin.html') and readFileSync(path.join(ROOT, 'frontend', 'pages', 'admin.html'))
     both count. A page assembled some other way is not covered here; that is why the baseline
     names counts rather than giving the suite a clean bill. */
  const re = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*[^;\n]*\.html['"`][^;\n]*/g;
  let m;
  while ((m = re.exec(source))) bound.add(m[1]);
  return bound;
}

/** Every assertion in one file that hands one of those bindings to assert.*. */
function offenders(source) {
  const bound = pageBindings(source);
  const hits = [];
  const re = /assert\.(match|doesNotMatch|strictEqual|deepEqual|equal)\(\s*([A-Za-z_$][\w$]*)\s*,/g;
  let m;
  while ((m = re.exec(source))) {
    if (bound.has(m[2])) {
      const line = source.slice(0, m.index).split('\n').length;
      hits.push({ line, text: `assert.${m[1]}(${m[2]}, ...)` });
    }
  }
  return hits;
}

function testFiles() {
  /* The suites live in tests/node and tests/db; the baseline is keyed by file name, so both folders
     are read and each entry carries the folder it was found in. */
  return ['node', 'db']
    .flatMap((dir) => fs.readdirSync(path.join(__dirname, '..', dir))
      .filter((name) => name.endsWith('.test.js') && name !== SELF)
      .map((name) => ({ name, file: path.join(__dirname, '..', dir, name) })))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function survey() {
  const found = {};
  for (const { name, file } of testFiles()) {
    const hits = offenders(fs.readFileSync(file, 'utf8'));
    if (hits.length) found[name] = hits;
  }
  return found;
}

test('no test file hands a whole page to an assertion unless it already did', () => {
  const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
  const found = survey();
  const added = [];
  for (const [name, hits] of Object.entries(found)) {
    const allowed = baseline[name] || 0;
    if (hits.length > allowed) {
      const fresh = hits.slice(allowed).map((h) => `${name}:${h.line}  ${h.text}`);
      added.push(...fresh);
    }
  }
  assert.deepEqual(added, [], [
    'a whole-page string handed to an assertion hangs a node 20 job when it fails (US1306).',
    'Check the same sentence without passing the page: e.g. assert.ok(page.includes(sentence), "message").',
    'New offenders:',
    ...added.map((line) => `  ${line}`),
  ].join('\n'));
});

test('the baseline only names files that are still here, and never fewer than they do', () => {
  const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
  const found = survey();
  const stale = Object.keys(baseline).filter((name) => !found[name]);
  assert.deepEqual(stale, [], `the baseline names files with no whole-page assertion left: ${stale.join(', ')} - lower it`);
  const shrunk = Object.entries(found)
    .filter(([name, hits]) => hits.length < (baseline[name] || 0))
    .map(([name, hits]) => `${name}: ${baseline[name]} -> ${hits.length}`);
  assert.deepEqual(shrunk, [], `these files do it less than the baseline allows, so lower the baseline: ${shrunk.join(', ')}`);
});

test('the pages this guards are large enough for the hang to be real', () => {
  const sizes = fs.readdirSync(path.join(ROOT, 'frontend', 'pages'))
    .filter((name) => name.endsWith('.html'))
    .map((name) => ({ name, bytes: fs.statSync(path.join(ROOT, 'frontend', 'pages', name)).size }))
    .sort((a, b) => b.bytes - a.bytes);
  const big = sizes.filter((page) => page.bytes > 100000);
  assert.ok(big.length > 0, 'at least one page is over 100KB, which is where the hang starts');
  assert.ok(sizes[0].bytes > 100000, `the largest page is ${sizes[0].name} at ${sizes[0].bytes} bytes`);
});
