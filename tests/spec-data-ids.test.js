'use strict';
/* A browser spec that names a catalogue id has to name one the shipped file carries.
 *
 * WHY THIS EXISTS. tests/roadmap-map.spec.ts saved a hard-coded internship, opp-gh-figma-6178851004,
 * and when 22 closed postings were archived out of frontend/data/opportunities.json that id stopped
 * existing. The spec went red on main - the map could not draw a row the data no longer had - and
 * stayed red through four merges, each waived with "the only failure is roadmap-map:317". A red
 * everyone has learned to read past is the one that hides a real regression, and this one cost more
 * attention than the fix would have: the data change and the spec live in different lanes, so nobody
 * connected them.
 *
 * WHAT IT CHECKS. Every quoted, id-shaped literal in tests/*.spec.ts - the browser specs, which run
 * against the real site and its shipped files - must exist in the shipped file its prefix names:
 * opp-* in frontend/data/opportunities.json, course-* in frontend/data/courses-catalog.json. An id
 * shaped like a catalogue id but absent from the file is the defect: either the spec is stale or the
 * row was archived without it.
 *
 * WHY ONLY THE BROWSER SPECS. The node tests in tests/*.test.js build their own fixtures in memory
 * and legitimately use synthetic ids (opp-catalogue-0, course-fixture-1); flagging those would be ten
 * false reds for every real one, and a guard that cries wolf is the thing this is meant to prevent.
 *
 * THE OPT-OUT. A spec that deliberately tests an id the catalogue does not have - a save that no
 * longer resolves, a deleted row - says so on the line, or the line above:
 *
 *     // data-id-guard: allow - this id is a payload token, not a catalogue reference
 *
 * The reason after "allow" is required; the guard will not accept a bare marker, because an opt-out
 * with no sentence is the same silence in a different place.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SPEC_DIR = path.join(ROOT, 'tests');
const DATA = path.join(ROOT, 'frontend', 'data');

/* A quoted string that looks like a catalogue id: a known prefix, then at least one digit somewhere,
 * which is what separates opp-gh-777 from the words course-shards and job-title that appear in test
 * names and CSS class strings. */
const ID_SHAPE = /^(opp|course)-[a-z0-9][a-z0-9._-]*\d[a-z0-9._-]*$/i;
const OPT_OUT = /data-id-guard:\s*allow\b(?:\s*[-:]\s*(.+))?/;

function idsOf(file, keys) {
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rows = Array.isArray(doc) ? doc : keys.reduce((acc, k) => (acc.length ? acc : (doc[k] || [])), []);
  return new Set(rows.filter((r) => r && r.id).map((r) => String(r.id)));
}

const SHIPPED = {
  opp: { file: 'frontend/data/opportunities.json', ids: idsOf(path.join(DATA, 'opportunities.json'), ['opportunities']) },
  course: { file: 'frontend/data/courses-catalog.json', ids: idsOf(path.join(DATA, 'courses-catalog.json'), ['courses']) },
};

/* The scan, as a function so the self-test below can run it over a string instead of a file. */
function scan(text, shipped) {
  const problems = [];
  const lines = text.split('\n');
  const literal = /(['"])((?:opp|course)-[a-z0-9][a-z0-9._-]*\d[a-z0-9._-]*)\1/gi;
  lines.forEach((line, index) => {
    let match;
    while ((match = literal.exec(line)) !== null) {
      const id = match[2];
      if (!ID_SHAPE.test(id)) continue;
      const optOut = OPT_OUT.exec(line) || OPT_OUT.exec(lines[index - 1] || '');
      if (optOut) {
        if (!optOut[1] || optOut[1].trim().length < 8) {
          problems.push({ line: index + 1, id, why: 'the opt-out has no reason; say what the id is if it is not a catalogue reference' });
        }
        continue;
      }
      const prefix = id.split('-')[0].toLowerCase();
      const source = shipped[prefix];
      if (!source) continue;
      if (!source.ids.has(id)) problems.push({ line: index + 1, id, why: `not in ${source.file}` });
    }
  });
  return problems;
}

test('the shipped files this guard reads are not empty', () => {
  /* A guard that passes because it read nothing is worse than no guard: if the files move or empty,
     say so here rather than reporting a clean sweep. */
  assert.ok(SHIPPED.opp.ids.size > 100, `frontend/data/opportunities.json yielded ${SHIPPED.opp.ids.size} ids - is the file still where this guard reads it?`);
  assert.ok(SHIPPED.course.ids.size > 1000, `frontend/data/courses-catalog.json yielded ${SHIPPED.course.ids.size} ids - is the file still where this guard reads it?`);
});

test('every catalogue id a browser spec names is in the shipped file it names', () => {
  const specs = fs.readdirSync(SPEC_DIR).filter((f) => f.endsWith('.spec.ts'));
  assert.ok(specs.length > 20, `only ${specs.length} spec files found - the scan would prove nothing`);
  const failures = [];
  for (const name of specs) {
    const text = fs.readFileSync(path.join(SPEC_DIR, name), 'utf8');
    for (const problem of scan(text, SHIPPED)) {
      failures.push(`tests/${name}:${problem.line} names ${problem.id}, which is ${problem.why}`);
    }
  }
  assert.deepStrictEqual(failures, [], `a spec names a catalogue id the data does not carry; it will go red for a reason that has nothing to do with what it tests:\n  ${failures.join('\n  ')}`);
});

test('the scanner flags a missing id and honours a reasoned opt-out', () => {
  /* The guard's own proof: a scanner that cannot fail is a scanner nobody should trust. */
  const missing = scan("const SAVED = 'opp-gh-figma-6178851004';", SHIPPED);
  assert.equal(missing.length, 1, 'a shipped-shaped id that is absent has to be flagged');
  assert.match(missing[0].why, /not in frontend\/data\/opportunities\.json/);

  const allowed = scan("// data-id-guard: allow - this id is a payload token, not a catalogue reference\nconst SENT = 'opp-gh-figma-6178851004';", SHIPPED);
  assert.deepStrictEqual(allowed, [], 'a reasoned opt-out has to be honoured');

  const bare = scan("// data-id-guard: allow\nconst SENT = 'opp-gh-figma-6178851004';", SHIPPED);
  assert.equal(bare.length, 1, 'an opt-out with no reason is not an opt-out');
  assert.match(bare[0].why, /no reason/);

  const present = scan("const SAVED = 'opp-microsoft-2027';", SHIPPED);
  assert.deepStrictEqual(present, [], 'an id the file carries is not a problem');
});
