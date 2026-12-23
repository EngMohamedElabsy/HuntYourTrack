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
  assert.ok(ids.size > 0, 'this tree holds rows the removal list names, which is the state this file covers');
  const rows = read('courses-catalog.json');
  assert.equal(shippedCourseCount(), rows.length - ids.size);
  for (const id of ids) assert.ok(rows.some((row) => String(row.id) === id), 'a pending removal is a row the file still holds');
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
  assert.ok(line, `the accepted reduction has to be printed; got ${JSON.stringify(lines)}`);
  assert.match(line, new RegExp(`less the ${ids.size} row\\(s\\) the removal list names`));
  assert.match(line, new RegExp(`\\(${shippedCourseCount()}\\)$`), 'the line has to carry the floor it actually used');
});

test('one row more than the removal list names is still refused', () => {
  const failures = floorFailures(databaseAnswer({ loseCourses: 1 }));
  assert.ok(failures.length >= 1, 'a loss the list does not name has to fail the floor');
  assert.match(failures[0], /courses-catalog\.json: the database holds \d+ row\(s\), below the floor of \d+ less the \d+ row\(s\) the removal list names/);
});

test('the description shards take the same bound, and one entry more is refused', () => {
  assert.deepStrictEqual(floorFailures(databaseAnswer()).filter((f) => f.startsWith('descriptions:')), []);
  const lost = floorFailures(databaseAnswer({ loseDescriptions: 1 }));
  assert.ok(lost.some((f) => /^descriptions: .*less the \d+ entry\(ies\) the removal list names/.test(f)), 'a description loss the list does not name has to fail');
});

test('the floor file is not what moves: the recorded floor still counts the rows the tree ships', () => {
  assert.equal(FLOORS.find((entry) => entry.name === 'courses-catalog.json').floor, read('courses-catalog.json').length);
  assert.equal(DESCRIPTIONS_FLOOR.entries, fs.readdirSync(path.join(DATA, 'descriptions')).filter((n) => n.endsWith('.json'))
    .reduce((total, file) => total + Object.keys(read(path.join('descriptions', file))).length, 0));
});
