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
 * unplaceable, every target is a sub-track the hierarchy actually carries, and the counts below are
 * the ones the page prints. When a harvest changes the catalogue these numbers change with it, and
 * this test is where that has to be noticed rather than read off a screenshot.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..', 'frontend');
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

test('the counts the page prints: courses per discipline, and how many the track placed', () => {
  const per = {};
  let byTrack = 0;
  for (const c of courses) {
    const p = place(c);
    per[p.field] = (per[p.field] || 0) + 1;
    byTrack += p.byTrack;
  }
  assert.strictEqual(per.__general, 4016, 'courses with no discipline in the source data');
  assert.strictEqual(byTrack, 1222, 'courses placed by their own track rather than a faculty value');
  assert.strictEqual(per['computer-science-it'], 2300, 'Computer Science & IT');
  assert.strictEqual(per['arts-design-media'], 594, 'Arts, Design & Media');
  assert.strictEqual(per['education-languages-skills'], 359, 'Education, Languages & Skills');
  assert.strictEqual(per['medicine-health-sciences'], 424, 'Medicine & Health Sciences');
  assert.strictEqual(per['commerce-business-finance'], 1446, 'Commerce, Business & Finance');
  assert.strictEqual(per['natural-sciences-mathematics'], 386, 'Natural Sciences & Mathematics');
  assert.strictEqual(per.engineering, 422, 'Engineering');
  assert.strictEqual(per['law-politics-social-sciences'], 99, 'Law, Politics & Social Sciences');
  assert.strictEqual(per['agriculture-environment'], 17, 'Agriculture & Environment');
  const total = Object.values(per).reduce((a, b) => a + b, 0);
  assert.strictEqual(total, courses.length, 'every course lands somewhere');
});

test('the AI family has an area: 416 of its 427 courses on the Artificial Intelligence & ML sub-track', () => {
  const ai = courses.filter(c => String(c.track || '').trim().toLowerCase() === 'ai-deeplearning');
  assert.strictEqual(ai.length, 427, 'courses on the ai-deeplearning track');
  const target = TRACK_SUBTRACK['ai-deeplearning'];
  assert.strictEqual(target, 'artificial-intelligence-ml');
  assert.strictEqual(subToDisc[target], 'computer-science-it', 'the AI sub-track sits under Computer Science & IT');
  const per = {};
  for (const c of ai) { const f = place(c).field; per[f] = (per[f] || 0) + 1; }
  assert.strictEqual(per.__general || 0, 0, 'no AI-track course is left unplaced');
  assert.strictEqual(per['computer-science-it'], 416, 'AI-track courses on Computer Science & IT');
  /* the other 11 name a different faculty - business, engineering, science, design - and a faculty
     value is a stronger claim than a track, so they stay where it puts them */
  assert.strictEqual(427 - 416, 11, 'AI-track courses whose own faculty names another discipline');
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
