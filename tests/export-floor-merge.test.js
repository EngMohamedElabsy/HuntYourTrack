'use strict';
/**
 * The export's floor knows about merges, and refuses what a merge does not explain.
 *
 *   node --test tests/export-floor-merge.test.js
 *
 * The floor is a regression guard: a night that loses rows fails. But a decided merge takes rows
 * out of the catalogue on purpose, so on 15 December the export refused a database that held
 * exactly the merged set - 10,121 against a floor of 10,276 - and the harvest could not close its
 * own pending export. The floor now subtracts the rows the merge pass recorded, and nothing else.
 *
 * What this file holds is the bound rather than the happy path. A merge report that is missing, or
 * that accounts for fewer rows than the fall, still refuses: a lost or truncated report must not
 * turn the guard into a silent pass. The tests read the shipped files and trim them, so the numbers
 * are today's and the arithmetic is the export's own.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'frontend', 'data');
const { FLOORS, DESCRIPTIONS_FLOOR, floorFailures } = require(path.join(ROOT, 'scripts', 'export', 'frontend-data.js'));

const read = (name) => JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8'));

/* These cases hold the merge bound on its own. The export's default floors also carry the rows the
 * removal list names that the shipped catalogue still holds (backend/seed/seed.js:283 filters them,
 * so the database is legitimately that many rows short), and a 155-row fall in a fixture would be
 * absorbed by that reduction before the merge bound was ever reached. Passing the floors without it
 * is what keeps this file testing the thing it was written for; the pending reduction has its own
 * file, tests/export-floor-pending.test.js. */
const MERGE_ONLY_FLOORS = { entries: FLOORS, descriptions: DESCRIPTIONS_FLOOR };

/* AND A FOLD OF ITS OWN, for the same reason. The real declaration in
 * database/registry/catalogue-duplicates-folded.json names 1,944 folded ids, and the export subtracts
 * a fold only for the ids the shipped copy still carries - so the day the fold landed in the
 * catalogue and the floor followed it, the real declaration began explaining 0 rows and every
 * fixture fall of 155 here was read against a bound that moved with the tree. A test of the merge
 * bound passes the fold it is about: none. */
const NO_FOLD = { folded: 0, ids: [], said: 'no fold declaration was given' };

/** the database's answer, as the export sees it: one JSON text per file, and the shard map */
function built({ dropCourses = 0, dropDescriptions = 0 } = {}) {
  const out = new Map();
  for (const entry of FLOORS) {
    const doc = read(entry.name);
    if (entry.name === 'courses-catalog.json' && dropCourses && Array.isArray(doc)) {
      out.set(entry.name, JSON.stringify(doc.slice(0, doc.length - dropCourses)));
    } else {
      out.set(entry.name, JSON.stringify(doc));
    }
  }
  const shardDir = path.join(DATA, 'descriptions');
  const shards = new Map();
  let left = dropDescriptions;
  for (const file of fs.readdirSync(shardDir).filter((f) => f.endsWith('.json')).sort()) {
    const doc = read(path.join('descriptions', file));
    const keys = Object.keys(doc);
    if (left > 0) {
      const take = Math.min(left, keys.length);
      for (const k of keys.slice(0, take)) delete doc[k];
      left -= take;
    }
    shards.set(file, JSON.stringify(doc));
  }
  out.set('descriptions', shards);
  return out;
}

test('an untouched database passes, so the check is not failing on its own arithmetic', () => {
  assert.deepStrictEqual(floorFailures(built(), null, { merged: 0, said: 'no merge report was given' }), []);
});

test('a fall no merge explains is refused, and says so in those words', () => {
  const failures = floorFailures(built({ dropCourses: 155 }), null, { merged: 0, said: 'no merge report was given' }, MERGE_ONLY_FLOORS, NO_FOLD);
  assert.ok(failures.length >= 1, 'the fall has to fail the floor');
  assert.match(failures[0], /below the floor of \d+, and neither the merge report .* nor the fold declaration .* explains the difference/);
});

test('a fall a merge accounts for is accepted, and the line says what was subtracted', () => {
  const lines = [];
  const log = console.log;
  console.log = (line) => lines.push(String(line));
  let failures;
  try {
    failures = floorFailures(built({ dropCourses: 155 }), null, { merged: 155, said: 'report' }, undefined, NO_FOLD);
  } finally {
    console.log = log;
  }
  assert.deepStrictEqual(failures, [], 'the merge explains the fall');
  assert.ok(lines.some((l) => /FLOOR-MERGE courses-catalog\.json/.test(l) && /less the 155 row\(s\) declared removed \(155 merged, 0 folded\)/.test(l)),
    `the accepted reduction has to be printed with both numbers; got ${JSON.stringify(lines)}`);
});

test('a report smaller than the fall is refused, and names the reduced floor it actually used', () => {
  const failures = floorFailures(built({ dropCourses: 155 }), null, { merged: 5, said: 'report' }, MERGE_ONLY_FLOORS, NO_FOLD);
  assert.ok(failures.length >= 1);
  assert.match(failures[0], /less the 5 row\(s\) declared removed \(\d+\), and neither the merge report nor the fold declaration explains the difference/);
});

/* The floor this test holds the rule to is its own, counted from the tree it just built.
 *
 * It used to read DESCRIPTIONS_FLOOR - the number in database/registry/data-floor.json - and that
 * number moves inside the run that then runs this file: the nightly's "Move the floor to what this
 * run shipped" step sets the description floor to what shipped, so on run 28 the fall this test
 * asks for became zero and the test failed on a rule nothing had broken. A test whose arithmetic
 * moves with the tree is testing the tree. */
const builtEntryCount = (map) => {
  let n = 0;
  for (const body of map.values()) n += Object.keys(JSON.parse(body)).length;
  return n;
};

test('the description floor takes the same bound', () => {
  const floors = { entries: FLOORS, descriptions: { shards: 1, entries: builtEntryCount(built().get('descriptions')) } };
  // a fall the fixture floor can see, small enough that a merge of 155 covers it and 5 does not
  const drop = 100;
  const unexplained = floorFailures(built({ dropDescriptions: drop }), null, { merged: 0, said: 'no merge report was given' }, floors, NO_FOLD);
  assert.ok(unexplained.some((f) => /^descriptions: .*nor the fold declaration .* explains the difference/.test(f)), 'an unexplained description fall fails');
  const explained = floorFailures(built({ dropDescriptions: drop }), null, { merged: 155, said: 'report' }, floors, NO_FOLD);
  assert.deepStrictEqual(explained.filter((f) => f.startsWith('descriptions:')), [], 'a merge explains it');
  // and a merge smaller than the fall is still refused, on the same fixture floor
  const short = floorFailures(built({ dropDescriptions: drop }), null, { merged: 5, said: 'report' }, floors, NO_FOLD);
  assert.ok(short.some((f) => /^descriptions: .*less the 5 row\(s\) declared removed/.test(f)), 'a report smaller than the fall is refused');
});
