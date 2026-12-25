'use strict';
/**
 * The export's floor knows about the rows the seed filters, and refuses what they do not explain.
 *
 *   node --test tests/export-floor-pending.test.js
 *
 * backend/seed/seed.js:283 drops every id that database/registry/course-corrections.json lists
 * under `removed`, so a database built from this tree holds one row fewer for each id the shipped
 * catalogue still carries. The floor is a statement about the tree, which keeps those rows until
 * the catalogue itself is rebuilt, so on 23 December the export refused a database that held
 * exactly what the seed writes - 34,300 rows against a floor of 34,454 - and called a recorded
 * removal a collapse. The export now subtracts those ids, read from scripts/ci/shipped-course-count.js
 * rather than counted a second time here.
 *
 * What this file holds is the bound, the same way export-floor-merge.test.js holds the merge bound:
 * the removal list excuses the rows it names and nothing else. A database one row shorter than the
 * seed would write still fails, and so does one that has lost a description the shards still hold.
 *
 * The numbers are the tree's, read from the shipped files, so this file tests the rule rather than
 * a copy of today's counts.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'frontend', 'data');
const { FLOORS, DESCRIPTIONS_FLOOR, floorFailures } = require(path.join(ROOT, 'scripts', 'export', 'frontend-data.js'));
const { pendingRemovalIds, shippedCourseCount } = require(path.join(ROOT, 'scripts', 'ci', 'shipped-course-count.js'));

const read = (name) => JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8'));
const ids = pendingRemovalIds();

/** the database's answer, as the seed builds it: every row except the ids the removal list names */
function databaseAnswer({ loseCourses = 0, loseDescriptions = 0 } = {}) {
  const out = new Map();
  for (const entry of FLOORS) {
    const doc = read(entry.name);
    if (entry.pending && Array.isArray(doc)) {
      const kept = doc.filter((row) => !ids.has(String((row && row.id) || '')));
      out.set(entry.name, JSON.stringify(loseCourses ? kept.slice(0, kept.length - loseCourses) : kept));
    } else if (entry.name === 'provider-courses.json') {
      const copy = {};
      for (const [provider, rows] of Object.entries(doc)) {
        copy[provider] = (rows || []).filter((row) => !ids.has(String((row && row.id) || '')));
      }
      out.set(entry.name, JSON.stringify(copy));
    } else {
      out.set(entry.name, JSON.stringify(doc));
    }
  }
  const shards = new Map();
  let left = loseDescriptions;
  for (const file of fs.readdirSync(path.join(DATA, 'descriptions')).filter((name) => name.endsWith('.json')).sort()) {
    const doc = read(path.join('descriptions', file));
    const kept = {};
    for (const [id, text] of Object.entries(doc)) if (!ids.has(id)) kept[id] = text;
    if (left > 0) {
      for (const id of Object.keys(kept).slice(0, left)) delete kept[id];
      left -= 1;
    }
    shards.set(file, JSON.stringify(kept));
  }
  out.set('descriptions', shards);
  return out;
}

test('the tree names the rows the seed filters, and the count the seed writes', () => {
  const rows = read('courses-catalog.json');
  assert.equal(shippedCourseCount(), rows.length - ids.size);
  /* Both states are covered, because which one the tree is in is a fact about the data and not a
     choice this file makes. On 23 December the removal list named 138 rows the catalogue still
     held; every one of them has since been taken out of the catalogue, so ids is empty and the
     seed now writes the file unchanged. The bound is the same either way: the removal list excuses
     the rows it names and nothing else, which the two tests below still prove. */
  if (ids.size === 0) {
    assert.equal(shippedCourseCount(), rows.length, 'with no pending removal the seed writes the catalogue as it stands');
    for (const row of JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'registry', 'course-corrections.json'), 'utf8')).removed) {
      assert.ok(!rows.some((r) => String(r.id) === String(row.id)), 'a removal the catalogue has applied leaves no row behind');
    }
  } else {
    for (const id of ids) assert.ok(rows.some((row) => String(row.id) === id), 'a pending removal is a row the file still holds');
  }
});

test('the database the seed writes clears the floor, and the line says what was subtracted', () => {
  const lines = [];
  const log = console.log;
  console.log = (line) => lines.push(String(line));
  let failures;
  try {
    failures = floorFailures(databaseAnswer());
  } finally {
    console.log = log;
  }
  assert.deepStrictEqual(failures, [], 'the removal list explains the fall');
  const line = lines.find((l) => /^FLOOR-PENDING courses-catalog\.json/.test(l));
  if (ids.size === 0) {
    /* Nothing to subtract, so there is no reduction to print: a line claiming one would be a
       subtraction that found no row. */
    assert.equal(line, undefined, `with no pending removal there is no accepted reduction to print; got ${JSON.stringify(lines)}`);
  } else {
    assert.ok(line, `the accepted reduction has to be printed; got ${JSON.stringify(lines)}`);
    assert.match(line, new RegExp(`less the ${ids.size} row\\(s\\) the removal list names`));
    assert.match(line, new RegExp(`\\(${shippedCourseCount()}\\)$`), 'the line has to carry the floor it actually used');
  }
});

test('one row more than the removal list names is still refused', () => {
  const failures = floorFailures(databaseAnswer({ loseCourses: 1 }));
  assert.ok(failures.length >= 1, 'a loss the list does not name has to fail the floor');
  assert.match(failures[0], ids.size
    ? /courses-catalog\.json: the database holds \d+ row\(s\), below the floor of \d+ less the \d+ row\(s\) the removal list names/
    : /courses-catalog\.json: the database holds \d+ row\(s\), below the floor of \d+/);
});

test('the description shards take the same bound, and one entry more is refused', () => {
  assert.deepStrictEqual(floorFailures(databaseAnswer()).filter((f) => f.startsWith('descriptions:')), []);
  const lost = floorFailures(databaseAnswer({ loseDescriptions: 1 }));
  /* The bound names a subtraction only when there is one to make: a row can leave the catalogue
     without ever having had a description entry - the fixture removed on 23 December never had one,
     its page states no description - so the message is chosen by how many of the removal list's ids
     the shards still hold, not by whether the list is empty. Keying it on ids.size made this test
     assert a subtraction the tree could not make and pass only while every removal had a
     description. */
  const withDescriptions = (() => {
    let found = 0;
    for (const file of fs.readdirSync(path.join(DATA, 'descriptions')).filter((name) => name.endsWith('.json'))) {
      const doc = read(path.join('descriptions', file));
      for (const id of Object.keys(doc)) if (ids.has(id)) found += 1;
    }
    return found;
  })();
  assert.ok(lost.some((f) => (withDescriptions
    ? /^descriptions: .*less the \d+ entry\(ies\) the removal list names/
    : /^descriptions: .*below the floor of \d+/).test(f)), 'a description loss the list does not name has to fail');
});

test('the floor file is not what moves: the recorded floor still counts the rows the tree ships', () => {
  assert.equal(FLOORS.find((entry) => entry.name === 'courses-catalog.json').floor, read('courses-catalog.json').length);
  assert.equal(DESCRIPTIONS_FLOOR.entries, fs.readdirSync(path.join(DATA, 'descriptions')).filter((n) => n.endsWith('.json'))
    .reduce((total, file) => total + Object.keys(read(path.join('descriptions', file))).length, 0));
});

/* A field the table cannot hold is carried forward, and a field the table should hold still is drift.
 *
 * jobs-live.json carries skills_source and imageUrl, neither of which has a column. The export used
 * to drop them - 397 rows lost skills_source and 82 lost imageUrl on a round trip - and two CI passes
 * read them from that file, with recompute-posting-skills skipping every row not marked 'text'. So the
 * export now reads the copy it is about to replace and carries each named field forward, and the
 * cases below hold both halves: the carry, and the failure when it does not happen.
 *
 * The explainer still names the difference rather than counting it as drift, which is about what a
 * report says, not about what gets written: with the carry in place the export no longer produces it. */
test('the file-only fields are carried forward from the copy the export replaces', () => {
  const { carryFileOnlyFields, fileOnlyFieldLosses } = require(path.join(ROOT, 'scripts', 'export', 'frontend-data.js'));
  const onDisk = JSON.stringify({ jobs: [
    { apply_url: 'u1', title: 't', skills_source: 'text', imageUrl: 'https://x/1.png' },
    { apply_url: 'u2', title: 't2', skills_source: 'text' },
  ] });
  const rebuilt = JSON.stringify({ jobs: [{ apply_url: 'u1', title: 't' }, { apply_url: 'u2', title: 't2' }] });
  const carried = JSON.parse(carryFileOnlyFields(rebuilt, onDisk, 'jobs-live.json'));
  assert.strictEqual(carried.jobs[0].skills_source, 'text', 'skills_source survives the round trip');
  assert.strictEqual(carried.jobs[0].imageUrl, 'https://x/1.png', 'imageUrl survives the round trip');
  assert.strictEqual(carried.jobs[1].skills_source, 'text', 'and on a row with no image');
  assert.deepStrictEqual(fileOnlyFieldLosses('jobs-live.json', JSON.stringify(carried), onDisk), [], 'nothing is lost once carried');
  const lost = fileOnlyFieldLosses('jobs-live.json', rebuilt, onDisk);
  assert.strictEqual(lost.length, 1, 'a write that drops them is a failure');
  assert.match(lost[0], /3 row\(s\) would lose a field the table cannot hold/, lost[0]);
});

test('a value the database states is never overwritten by a stale one from the copy', () => {
  const { carryFileOnlyFields } = require(path.join(ROOT, 'scripts', 'export', 'frontend-data.js'));
  const onDisk = JSON.stringify({ jobs: [{ apply_url: 'u1', skills_source: 'text' }] });
  const rebuilt = JSON.stringify({ jobs: [{ apply_url: 'u1', skills_source: 'page' }] });
  assert.strictEqual(JSON.parse(carryFileOnlyFields(rebuilt, onDisk, 'jobs-live.json')).jobs[0].skills_source, 'page');
});

test('a difference only in fields the table does not hold is reported and is not drift', () => {
  const { explain } = require(path.join(ROOT, 'scripts', 'export', 'frontend-data.js'));
  const rebuilt = JSON.stringify({ jobs: [{ id: 'a', title: 't', skills_source: 'text', imageUrl: 'https://x/1.png' }] });
  const onDisk = JSON.stringify({ jobs: [{ id: 'a', title: 't' }] });
  const why = explain(rebuilt, onDisk, 'jobs-live.json');
  assert.match(why, /^only fields the table does not hold differ \(skills_source, imageUrl\)/, why);
});

test('the same difference on any other document is still drift', () => {
  const { explain } = require(path.join(ROOT, 'scripts', 'export', 'frontend-data.js'));
  const rebuilt = JSON.stringify({ jobs: [{ id: 'a', title: 't', skills_source: 'text' }] });
  const onDisk = JSON.stringify({ jobs: [{ id: 'a', title: 't' }] });
  assert.match(explain(rebuilt, onDisk, 'opportunities.json'), /row\(s\) differ in content/, 'only jobs-live.json is exempt');
});

test('a forgotten column is still drift: a real field on the same file still fails', () => {
  const { explain } = require(path.join(ROOT, 'scripts', 'export', 'frontend-data.js'));
  const rebuilt = JSON.stringify({ jobs: [{ id: 'a', title: 't', skills_source: 'text', thumbnail: 'https://x/1.png' }] });
  const onDisk = JSON.stringify({ jobs: [{ id: 'a', title: 't' }] });
  const why = explain(rebuilt, onDisk, 'jobs-live.json');
  assert.match(why, /thumbnail on 1/, 'thumbnail has a column, so losing it is drift and it is named');
});

test('a row that is only on one side is still drift', () => {
  const { explain } = require(path.join(ROOT, 'scripts', 'export', 'frontend-data.js'));
  const rebuilt = JSON.stringify({ jobs: [{ id: 'a', title: 't' }, { id: 'b', title: 'u' }] });
  const onDisk = JSON.stringify({ jobs: [{ id: 'a', title: 't' }] });
  assert.match(explain(rebuilt, onDisk, 'jobs-live.json'), /only in the database/);
});
