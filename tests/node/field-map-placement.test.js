'use strict';
/**
 * The field map places every course it draws, and says which rows it could not place.
 *
 *   node --test tests/field-map-placement.test.js
 *
 * Two faults put this here. The map read one column - the catalog's `faculty` value - and ignored
 * the `track` slug the same row carries, so 1,222 courses whose track names a discipline sat on the
 * unplaced field; a family called "ai-deeplearning" with 23 courses was drawn inside it. And the
 * map's second level was joined to that slug by counting shared words, which matched 6 of the 31
 * slugs to nothing and 2 to the wrong sub-track, leaving the 427-course AI family with no area.
 *
 * So: the join is written down in js/galaxy.js, every catalog slug is either in it or declared
 * unplaceable, and every target is a sub-track the hierarchy actually carries.
 *
 * WHY THERE ARE NO PINNED TOTALS HERE. This file used to assert the exact number of courses per
 * discipline - 4,016 unplaced, 2,300 on Computer Science & IT, 427 on the AI track. Those numbers
 * are the page's own arithmetic over tonight's catalogue, so every harvest that adds a course moved
 * them: the 15 December harvest added 213 rows and turned this file red while the join was working
 * exactly as designed. A number that changes every night cannot be the thing a nightly gate holds,
 * and re-pinning it by hand is the same mistake as the README's figures. What is asserted instead is
 * the join itself, which does not move with the catalogue: every course lands on exactly the field
 * the page draws it in, the fields account for every row, and the AI family is drawn on its
 * sub-track with no row left unplaced. A join that stops matching a slug still fails, and it fails
 * on the row that stopped matching.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..', '..', 'frontend');
const src = fs.readFileSync(path.join(root, 'js', 'galaxy.js'), 'utf8');
const courses = (() => {
  const raw = JSON.parse(fs.readFileSync(path.join(root, 'data', 'courses-catalog.json'), 'utf8'));
  return Array.isArray(raw) ? raw : (raw.courses || []);
})();
const hierarchy = JSON.parse(fs.readFileSync(path.join(root, 'data', 'tracks-hierarchy.json'), 'utf8'));

function table(name) {
  const at = src.indexOf('var ' + name + ' = {');
  assert.ok(at > -1, name + ' is not declared in galaxy.js');
  const open = src.indexOf('{', at);
  let depth = 0, end = -1;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
  }
  assert.ok(end > open, name + ' is not a closed object');
  const body = src.slice(open + 1, end);
  const out = {};
  const re = /'([^']+)'\s*:\s*'([^']+)'/g;
  let m;
  while ((m = re.exec(body))) out[m[1]] = m[2];
  return out;
}

const FACULTY_FIELD = table('FACULTY_FIELD');
const TRACK_SUBTRACK = table('TRACK_SUBTRACK');

const subToDisc = {};
for (const d of hierarchy.disciplines || []) {
  for (const st of d.subTracks || []) subToDisc[st.id] = d.id;
}

/* The slugs that name no discipline. A slug that appears in neither this set nor the join would
   silently fall back to the old word rule, which is the behaviour this test exists to stop. */
const UNPLACEABLE = new Set(['', 'general']);

test('every catalog track slug is either joined to a sub-track or declared unplaceable', () => {
  const slugs = new Set();
  for (const c of courses) slugs.add(String(c.track || '').trim().toLowerCase());
  const missing = [...slugs].filter(s => !UNPLACEABLE.has(s) && !TRACK_SUBTRACK[s]);
  assert.deepStrictEqual(missing, [], 'slugs with no row in TRACK_SUBTRACK and no unplaceable claim: ' + missing.join(', '));
});

test('every joined sub-track is one the hierarchy carries', () => {
  const bad = Object.entries(TRACK_SUBTRACK).filter(([, st]) => !subToDisc[st]).map(([slug, st]) => slug + ' -> ' + st);
  assert.deepStrictEqual(bad, [], 'joined to a sub-track that does not exist: ' + bad.join(', '));
});

test('the faculty join names only disciplines the hierarchy carries', () => {
  const ids = new Set((hierarchy.disciplines || []).map(d => d.id));
  const bad = Object.entries(FACULTY_FIELD).filter(([, id]) => !ids.has(id)).map(([f, id]) => f + ' -> ' + id);
  assert.deepStrictEqual(bad, [], 'faculty values joined to a discipline that does not exist: ' + bad.join(', '));
});

function place(c) {
  const fac = String(c.faculty || '').trim().toLowerCase();
  const trk = String(c.track || '').trim().toLowerCase();
  const byFaculty = FACULTY_FIELD[fac] || null;
  const st = TRACK_SUBTRACK[trk];
  const byTrack = st ? subToDisc[st] : null;
  return { field: byFaculty || byTrack || '__general', byTrack: !byFaculty && byTrack ? 1 : 0 };
}

test('every course is drawn on exactly the field its own row names', () => {
  const model = browser.buildModel(hierarchy, courses);
  const drawnIn = new Map();
  for (const field of model.fields) {
    for (const fam of field.families) {
      for (const course of fam.items) {
        assert.ok(!drawnIn.has(String(course.id)), `${course.id} is drawn on ${drawnIn.get(String(course.id))} and on ${field.id}`);
        drawnIn.set(String(course.id), field.id);
      }
    }
    for (const course of field.loose) {
      assert.ok(!drawnIn.has(String(course.id)), `${course.id} is drawn twice, once loose on ${field.id}`);
      drawnIn.set(String(course.id), field.id);
    }
  }
  const wrong = courses
    .map((c) => ({ id: String(c.id), drawn: drawnIn.get(String(c.id)), placed: place(c).field }))
    .filter((row) => row.drawn !== row.placed);
  assert.deepStrictEqual(wrong.slice(0, 10), [],
    `${wrong.length} course(s) are drawn on a field this file's join does not place them on: ${wrong.slice(0, 10).map((r) => `${r.id} drawn ${r.drawn} / placed ${r.placed}`).join('; ')}`);
});

test('the fields account for every row in the catalogue, and the track did the placing it claims', () => {
  const model = browser.buildModel(hierarchy, courses);
  const counted = model.fields.reduce((total, field) => total + field.courses, 0);
  assert.strictEqual(counted, courses.length, 'the fields between them hold every catalogue row');
  assert.strictEqual(model.placedByTrack, courses.filter((c) => place(c).byTrack).length,
    'the page counts as track-placed exactly the rows whose own faculty names no discipline and whose track does');
  const unplaced = courses.filter((c) => place(c).field === '__general');
  const shouldHaveBeenPlaced = unplaced.filter((c) => place(c).byTrack || FACULTY_FIELD[String(c.faculty || '').trim().toLowerCase()]);
  assert.deepStrictEqual(shouldHaveBeenPlaced.slice(0, 10).map((c) => String(c.id)), [],
    'a row the join can place is sitting on the unplaced field');
});

test('the AI family is drawn on its sub-track, and it holds every course the AI track names', () => {
  const model = browser.buildModel(hierarchy, courses);
  const ai = courses.filter((c) => String(c.track || '').trim().toLowerCase() === 'ai-deeplearning');
  assert.ok(ai.length > 0, 'the catalogue still holds courses on the ai-deeplearning track');
  const target = TRACK_SUBTRACK['ai-deeplearning'];
  assert.strictEqual(target, 'artificial-intelligence-ml');
  assert.strictEqual(subToDisc[target], 'computer-science-it', 'the AI sub-track sits under Computer Science & IT');
  assert.strictEqual(subTrack(model, 'computer-science-it', 'ai-deeplearning'), 'artificial-intelligence-ml',
    'the AI family is drawn inside a sub-track, not on the field core');
  // a family is keyed by the track exactly as the row spells it, so one slug in two cases is two
  // families; the claim is that between them they hold every row on the track
  const families = Object.values(model.familyIndex)
    .filter((fam) => fam.field.id === 'computer-science-it' && String(fam.slug).trim().toLowerCase() === 'ai-deeplearning');
  assert.ok(families.length > 0, 'the AI track is drawn as a family on Computer Science & IT');
  const onCs = ai.filter((c) => place(c).field === 'computer-science-it');
  assert.strictEqual(families.reduce((total, fam) => total + fam.courses, 0), onCs.length,
    'the AI families hold every ai-deeplearning row that is placed on Computer Science & IT');
  // the rows of that track whose own faculty names another discipline stay where the faculty puts
  // them, because a faculty value is a stronger claim than a track - and nothing else may leave
  const elsewhere = ai.filter((c) => place(c).field !== 'computer-science-it');
  for (const course of elsewhere) {
    const faculty = String(course.faculty || '').trim().toLowerCase();
    assert.ok(FACULTY_FIELD[faculty] && FACULTY_FIELD[faculty] !== 'computer-science-it',
      `${course.id} is on the AI track and drawn outside Computer Science & IT, and its faculty value does not name another discipline`);
  }
});

// Expose the browser's own model builder in this VM only, without mounting a canvas.
const browser = {};
const hook = 'window.HYTGALAXY = { mount: mount };';
assert.ok(src.includes(hook));
vm.runInNewContext(src.replace(hook, 'window.buildModel = buildModel;'), {
  window: browser,
  document: { readyState: 'loading', addEventListener() {}, querySelectorAll() { return []; } },
});

function subTrack(model, field, slug) {
  const family = model.familyIndex[field + '|' + slug];
  assert.ok(family, 'test family was not drawn: ' + field + ' / ' + slug);
  return family.subTrack?.id ?? null;
}

test('the map uses explicit sub-tracks and keeps conflicts and unknown slugs on the field core', () => {
  const fixtures = [
    { faculty: 'computers-ai', track: 'engineering' },
    { faculty: 'computers-ai', track: 'science' },
    { faculty: 'computers-ai', track: 'web-api-experimental' },
    { track: 'ai-deeplearning' },
    { track: 'software-engineering' },
    { track: 'engineering' },
  ];
  const model = browser.buildModel(hierarchy, fixtures);
  const cs = 'computer-science-it';
  assert.equal(subTrack(model, cs, 'engineering'), null);
  assert.equal(subTrack(model, cs, 'science'), null);
  assert.equal(subTrack(model, cs, 'web-api-experimental'), null);
  assert.equal(subTrack(model, cs, 'ai-deeplearning'), 'artificial-intelligence-ml');
  assert.equal(subTrack(model, cs, 'software-engineering'), 'programming-cs-core-enterprise');
  assert.equal(subTrack(model, 'engineering', 'engineering'), 'mechanical-aerospace-manufacturing');
  assert.equal(model.counts.placedCourses, fixtures.length);
});
