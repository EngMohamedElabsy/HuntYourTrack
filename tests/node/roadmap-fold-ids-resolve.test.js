'use strict';
/**
 * The roadmap's hand-named courses survive the duplicate fold.
 *
 *   node --test tests/roadmap-fold-ids-resolve.test.js
 *
 * scripts/roadmap/ names courses by id in two places a person wrote: the neighbour lists in
 * neighbours.json, and the PINS in build.py. The duplicate fold merges two rows of one course
 * into the newer session's row and the surviving row keeps its own id, so a fold renames ids.
 * Neither list was checked, and on the 25 December fold 62 neighbour ids and 10 pinned ids
 * stopped resolving: build.py skips a pin it cannot resolve and a neighbour id it cannot resolve
 * is simply not in the pool, so 37 ladder steps disappeared with no error anywhere.
 *
 * This test is the alarm that was missing. It fails when an id a person wrote no longer names a
 * course, when a pin lands nowhere, or when the ladder as a whole shrinks.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const CATALOGUE = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/data/courses-catalog.json'), 'utf8'));
const LADDERS = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/data/track-ladders.json'), 'utf8'));
const NEIGHBOURS = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/roadmap/neighbours.json'), 'utf8'));
const BUILD = fs.readFileSync(path.join(ROOT, 'scripts/roadmap/build.py'), 'utf8');

/* the ladder's authored size: five layers per family, three steps a layer, the courses a step
   holds. A change here is a decision about the plan, so it is made here on purpose rather than
   discovered by a student who finds a stage that no longer holds anything. */
const AUTHORED_COURSES = 757;

const byId = new Map();
for (const row of CATALOGUE) if (row && row.id) byId.set(String(row.id), row);

/* PINS is a plain dict of ('family', 'step'): ['id', ...] lines, so the test reads the lines the
   same way a person does instead of importing Python. */
function pins() {
  const start = BUILD.indexOf('\nPINS = {');
  assert.ok(start !== -1, 'build.py no longer holds a PINS dict, so this test would check nothing');
  const end = BUILD.indexOf('\n}', start);
  assert.ok(end !== -1, 'build.py PINS dict is not closed where this test can read it');
  const block = BUILD.slice(start, end);
  const out = [];
  const line = /^\s*\('([^']+)', '([^']+)'\): \[([^\]]*)\],?\s*$/;
  for (const raw of block.split('\n')) {
    const m = line.exec(raw);
    if (!m) continue;
    const ids = (m[3].match(/'([^']+)'/g) || []).map((s) => s.slice(1, -1));
    out.push({ family: m[1], step: m[2], ids });
  }
  assert.ok(out.length > 20, `build.py PINS reads as ${out.length} entries, so this test is not reading them`);
  return out;
}

test('every neighbour id names a course the catalogue still ships', () => {
  const dead = [];
  for (const [family, ids] of Object.entries(NEIGHBOURS.courses || {})) {
    for (const id of ids) if (!byId.has(String(id))) dead.push(`${family}: ${id}`);
  }
  assert.deepStrictEqual(dead, [],
    'these neighbour ids no longer resolve, so the course a person chose for that family is not in its '
    + 'pool at all: a fold renamed the row, and the list has to follow it');
});

test('every pinned id names a course the catalogue still ships', () => {
  const dead = [];
  for (const pin of pins()) {
    for (const id of pin.ids) if (!byId.has(String(id))) dead.push(`${pin.family} / ${pin.step}: ${id}`);
  }
  assert.deepStrictEqual(dead, [],
    'build.py skips a pin it cannot resolve without saying so, so a dead id here is a step that '
    + 'quietly loses the course a person pinned to it');
});

test('every pin lands in the ladder it is written for', () => {
  const missing = [];
  for (const pin of pins()) {
    const ladder = LADDERS.tracks.find((t) => String(t.id) === pin.family);
    assert.ok(ladder, `PINS names ${pin.family}, which is not a ladder`);
    const held = new Set();
    for (const layer of ladder.layers || []) {
      for (const node of layer.nodes || []) for (const id of node.courses || []) held.add(String(id));
    }
    for (const id of pin.ids) {
      if (!held.has(String(id))) missing.push(`${pin.family} / ${pin.step}: ${id}`);
    }
  }
  assert.deepStrictEqual(missing, [],
    'a pin that names a real course and still does not appear in its ladder is a step that lost the '
    + 'course it was pinned to, which is the fold loss this test exists to catch');
});

test('the ladder still holds every course it was authored with', () => {
  let total = 0;
  for (const ladder of LADDERS.tracks) {
    for (const layer of ladder.layers || []) {
      for (const node of layer.nodes || []) {
        assert.ok((node.courses || []).length, `${ladder.id} layer ${layer.n} "${node.name}": a step holds no course`);
        total += (node.courses || []).length;
      }
    }
  }
  assert.strictEqual(total, AUTHORED_COURSES,
    `the ladders hold ${total} courses where they were authored with ${AUTHORED_COURSES}: a step has lost the `
    + 'course behind it, and the loss is not declared anywhere a reader would find it');
});
