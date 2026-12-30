'use strict';
/* The radar's arithmetic, held against the catalogue that ships.
 *
 * The chart draws one shape and puts marks on it, and every number behind it is a count over the
 * real rows: how many of a track's courses record a skill, and how many of those record each skill.
 * A fixture with four invented courses cannot catch the two mistakes this file exists for, both of
 * which were made on the real file:
 *
 *   - the share was taken over the whole track, so software-engineering's Python was 47 of 522
 *     (9%) and the shape was a pinhead; it is 47 of the 167 rows that record a skill (28%), which
 *     is the denominator the card now names in words;
 *   - a track with one skilled course of 28 was told "none of them lists a skill", which is a false
 *     statement about the catalogue and reads as a low score for the reader.
 *
 * So the catalogue here is frontend/data/courses-catalog.json, and the code is the shipped
 * frontend/js/for-you.js, mounted the way a page mounts it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = require('../paths').ROOT;
const COURSES = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/data/courses-catalog.json'), 'utf8'));

/* A recount of the shipped file, written the plain way, so the module's numbers are checked against
 * something that shares no code with them. */
const COUNTED = (() => {
  const byTrack = {};
  COURSES.forEach((c) => {
    const track = String((c && c.track) || '');
    if (!track) return;
    const row = byTrack[track] || (byTrack[track] = { total: 0, skilled: 0, skills: {} });
    row.total += 1;
    const list = (Array.isArray(c.skills) ? c.skills : []).filter(Boolean);
    if (!list.length) return;
    row.skilled += 1;
    new Set(list.map((s) => String(s).trim().toLowerCase()).filter(Boolean))
      .forEach((s) => { row.skills[s] = (row.skills[s] || 0) + 1; });
  });
  return byTrack;
})();

function fakeDom() {
  const document = {
    readyState: 'complete',
    documentElement: { style: {}, className: '', setAttribute() {}, getAttribute() { return null; } },
    body: { getAttribute() { return null; }, appendChild() {} },
    addEventListener() {}, removeEventListener() {},
    getElementById() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement() { return { style: {}, setAttribute() {}, appendChild() {}, addEventListener() {}, classList: { add() {}, remove() {} } }; },
  };
  const window = {
    document,
    location: { pathname: '/pages/student.html', hash: '', search: '', href: 'http://example.test/pages/student.html' },
    addEventListener() {}, removeEventListener() {},
    setTimeout, clearTimeout, setInterval, clearInterval,
    requestAnimationFrame() { return 1; }, cancelAnimationFrame() {},
    console,
    fetch: () => Promise.resolve({ ok: false, json: () => Promise.resolve(null) }),
  };
  window.window = window;
  window.self = window;
  return { window, document };
}

/* `session` is the account as GET /auth/me answers it; `profile` is what the student typed into the
 * For you form. The radar reads the track off the account first and the skills off the profile. */
function mount(session, profile) {
  const page = fakeDom();
  const storage = { 'hyt.profile.student-1': JSON.stringify(profile || { targetRole: '', skills: [] }) };
  page.window.localStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null),
    setItem: (k, v) => { storage[k] = String(v); },
    removeItem: (k) => { delete storage[k]; },
  };
  page.window.HYT_SESSION = Object.assign({ id: 'student-1', email: 'student@example.test', role: 'student' }, session);
  page.window.HYT_CATALOG = {
    syncCatalog: () => Promise.resolve(COURSES),
    getAllCourses: () => COURSES,
    getAllOpportunities: () => [],
    catalogueLoaded: () => true,
    getCourseById: (id) => COURSES.find((c) => String(c.id) === String(id)) || null,
    getFavorites: () => ({ courses: [], opportunities: [] }),
    usableJob: () => false,
    jobIdentity: (j) => String(j && j.id),
  };
  const ctx = {
    window: page.window, document: page.document, console, setTimeout, clearTimeout,
    setInterval, clearInterval, Promise, fetch: page.window.fetch, localStorage: page.window.localStorage,
    navigator: { userAgent: 'node' }, getComputedStyle: () => ({ getPropertyValue: () => '' }),
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'frontend/js/labels.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'frontend/js/for-you.js'), 'utf8'), ctx);
  return page.window.HYT_FOR_YOU;
}

/* The catalogue arrives on a promise the page awaits; the test waits for the same thing the card
 * waits for, which is the module having counted some tracks. */
async function ready(F) {
  for (let i = 0; i < 300; i++) {
    const tracks = F.radar.tracks([], {});
    if (Object.keys(tracks).length) return tracks;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('the radar never read its catalogue');
}

test('the shape is a share of the courses that record a skill, not of the whole track', async () => {
  const F = mount({});
  const tracks = await ready(F);
  const counted = COUNTED['software-engineering'];
  const row = tracks['software-engineering'];

  /* No stored totals here. The recount above is the catalogue as it ships, and a number typed into
     this file is a number that goes stale on the next read - it said 4,060 while the catalogue held
     4,064. What has to be true at any count is that the card divides by the rows that record a
     skill, and that there are some of each to divide. */
  assert.ok(counted.total > 0 && counted.skilled > 0 && counted.skilled < counted.total,
    'software-engineering has rows, and some of them record a skill: ' + counted.skilled + ' of ' + counted.total);
  assert.strictEqual(row.courses, counted.skilled, 'the card divides by the rows that record a skill');

  const shape = F.radar.shape(row, ['python']);
  assert.strictEqual(shape.axes[0], 'python', 'Python is the skill the track leans on most');
  const want = counted.skills.python / counted.skilled * 100;
  assert.ok(Math.abs(shape.values[0] - want) < 1e-9, 'the axis is ' + want.toFixed(1) + '% of the skilled courses');
  /* The card must not be dividing by the whole track. The old form of this asked for a gap of more
     than ten points between the two denominators, which was a reading of the catalogue on one day: on
     25 December software-engineering held 2,426 skilled rows of 3,945 and the two shares came to
     25.80% and 15.87%, a gap of 9.93, so a correct card failed by seven hundredths of a point. What
     is true whenever the denominators differ is that the two numbers differ; when every row records
     a skill they are the same number and there is nothing to tell apart. */
  if (counted.skilled < counted.total) {
    assert.ok(Math.abs(shape.values[0] - counted.skills.python / counted.total * 100) > 1e-9,
      'and it is not the share a denominator of every row in the track would draw');
  }
  assert.deepStrictEqual(Array.from(shape.marks), [0], 'the skill the reader named is the one marked');

  /* Every axis the chart plots is a count the catalogue agrees with, in the order it plots them. */
  const top = Object.keys(counted.skills).sort((a, b) => counted.skills[b] - counted.skills[a] || a.localeCompare(b)).slice(0, 8);
  assert.deepStrictEqual(Array.from(shape.axes), top, 'the eight axes are the eight skills the track leans on most');
  shape.axes.forEach((skill, i) => {
    assert.ok(Math.abs(shape.values[i] - counted.skills[skill] / counted.skilled * 100) < 1e-9,
      skill + ' is drawn at its own count over the skilled rows');
  });
});

test('every track says what it actually records: a shape, or the count that is missing', async () => {
  const F = mount({});
  const tracks = await ready(F);
  const seen = Object.keys(COUNTED).sort();
  /* Every track the catalogue files rows under is a track the radar knows about, and the other way
     round. That is the invariant; the number of tracks (31) and which ones have lost their last
     skill are readings of the catalogue on one day, and they move when the harvest moves. */
  assert.deepStrictEqual(Object.keys(tracks).sort(), seen,
    'the radar counts every track the catalogue files its rows under, and no track it does not');
  assert.ok(seen.length > 0, 'the catalogue files its rows under at least one track');

  const empty = seen.filter((t) => COUNTED[t].skilled === 0);
  /* Nothing pinned about which tracks those are: the loop below holds every track to its own count,
     so a track that loses or gains its last skilled row is checked either way. */

  for (const track of seen) {
    const counted = COUNTED[track];
    const axes = Object.keys(counted.skills).length;
    const card = F.radar.card({ targetRole: '', skills: [] }, track);
    const drawn = card.indexOf('<svg') >= 0;
    const text = card.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

    if (counted.skilled === 0) {
      assert.ok(!drawn, track + ' draws no chart: it records no skill to plot');
      assert.match(text, /none of them lists a skill/, track + ' says none of its courses lists a skill');
      continue;
    }
    if (counted.skilled < 3 || axes < 3) {
      assert.ok(!drawn, track + ' draws no chart: ' + counted.skilled + ' skilled rows of ' + counted.total + ' is too thin');
      assert.match(text, new RegExp('Only ' + counted.skilled + ' of this track'),
        track + ' says how many of its courses record a skill');
      assert.doesNotMatch(text, /none of them lists a skill/,
        track + ' does not claim none of its courses lists a skill when ' + counted.skilled + ' do');
      continue;
    }
    assert.ok(drawn, track + ' draws its shape');
    /* The figures line the chart carries: "Your <track> track - N courses - M record a skill". It
       used to be a prose sentence, "the share of the 4,064 ... and 2,421 of them do"; the numbers
       are the same two and they are still the recount's, which is what this holds. */
    assert.match(text, new RegExp(counted.skilled.toLocaleString('en-US') + ' record a skill'),
      track + ' names the number of courses the share is taken over');
    assert.match(text, new RegExp(counted.total.toLocaleString('en-US') + ' courses'), track + ' names the track size too');
  }
});

/* The case this test was written for - one skilled row out of 28 told "none of them lists a skill" -
 * moved tracks when the whole-word skill match was recomputed: public-health now records none at
 * all, and medicine-healthcare is the track with a single skilled row of 23. The assertion is the
 * same one, on the track that now holds the case. */
test('a track with one skilled course is told the true number, not "none"', async (t) => {
  /* Which track holds the case moves as the catalogue moves - it was one row of 28, then
     public-health, then mobile-development - so the track is found in the recount rather than named
     here, and the test skips with a sentence if no track is down to a single skilled row today. */
  const single = Object.keys(COUNTED).find((track) => COUNTED[track].skilled > 0
    && (COUNTED[track].skilled < 3 || Object.keys(COUNTED[track].skills).length < 3));
  if (!single) {
    t.skip('no track is down to fewer than three skilled rows or three skills in this catalogue');
    return;
  }
  const F = mount({ careerTrack: single });
  await ready(F);
  const card = F.radar.card({ targetRole: '', skills: [] }, single);
  const skilled = COUNTED[single].skilled;
  assert.ok(skilled > 0, single + ' records at least one skill');
  assert.ok(card.indexOf('<svg') < 0, 'a handful of rows is not a shape');
  assert.match(card, new RegExp('Only ' + skilled + ' of this track'), 'the card says how many rows there are');
  assert.match(card, /too few to draw/, 'and why it does not draw them');
  assert.doesNotMatch(card, /none of them lists a skill/, 'the old sentence is gone: it was false here');
});

test('the track on the account is the track the chart draws', async () => {
  /* Skills that lean at data science, on an account that says software engineering: the chart has to
   * draw the account's track, because that is the track the profile is on. */
  const F = mount({ careerTrack: 'software-engineering', careerTrackSource: 'cv' },
    { targetRole: 'Data Analyst', skills: ['SQL', 'Python', 'Excel', 'Power BI'] });
  const tracks = await ready(F);
  const ctx = F.contextFor({});
  assert.strictEqual(ctx.targetTracks['software-engineering'], 'account', 'the account\'s track is in the matcher\'s tracks');
  assert.strictEqual(ctx.targetTracks['data-science'], 'role', 'and data science is there too, read off the role');

  const pick = F.radar.pick(tracks, ['sql', 'python', 'excel', 'power bi'], ctx.targetTracks, 'software-engineering');
  assert.strictEqual(pick.track, 'software-engineering', 'the account\'s own track wins');
  assert.strictEqual(pick.reason, 'account', 'and the card can say where the track came from');

  const card = F.radar.card({ targetRole: 'Data Analyst', skills: ['SQL', 'Python', 'Excel', 'Power BI'] }, 'software-engineering');
  /* The prose sentence that named the account is gone: the chart now carries its own figures line,
     "Your <track> track - N courses - M record a skill", and the source is said by the pick, which
     is asserted above as reason 'account'. The number of courses is the recount's, not a literal. */
  assert.match(card, /Your Software Engineering track/, 'the figures line names the track the account is on');
  assert.match(card, new RegExp('the share of the|' + COUNTED['software-engineering'].total.toLocaleString('en-US') + ' courses|' + COUNTED['software-engineering'].skilled.toLocaleString('en-US') + ' record a skill'),
    'and draws that track\'s own numbers: ' + COUNTED['software-engineering'].skilled + ' of ' + COUNTED['software-engineering'].total);
});

test('with no track on the account the skills still choose one, and the card says so', async () => {
  const F = mount({}, { targetRole: 'Data Analyst', skills: ['SQL', 'Python', 'Excel', 'Power BI'] });
  const tracks = await ready(F);
  const ctx = F.contextFor({});
  const pick = F.radar.pick(tracks, ['sql', 'python', 'excel', 'power bi'], ctx.targetTracks, '');
  assert.ok(pick.track, 'a reader with no track on the account still gets a chart');
  assert.notStrictEqual(pick.reason, 'account', 'and it is not attributed to the account');
  const card = F.radar.card({ targetRole: 'Data Analyst', skills: ['SQL', 'Python', 'Excel', 'Power BI'] }, '');
  /* The prose sentence naming why this track was chosen is gone; the card says whose numbers it
     draws in its figures line, and the reason is asserted on the pick above. So the card must carry
     the chosen track's own count, not the account's track. */
  const chosen = COUNTED[pick.track];
  assert.match(card, new RegExp(chosen.total.toLocaleString('en-US') + ' courses'),
    'the figures line draws the track the skills chose, ' + pick.track);
  assert.match(card, /record a skill/, 'and names how many of those rows record one');
});

/* cv.found is stored in two shapes: the CV check's answer stores skill names, and the browser-side
 * CV read stores objects with a name. The radar reads the reader's evidence from it, so a shape it
 * did not read was a CV that silently stopped counting - and one "[object Object]" in a list of
 * skill names, which is a skill that is not a skill. Both shapes have to draw the same card. */
test('a CV read in the browser and a CV check answer draw the same card', async () => {
  const F = mount({});
  await ready(F);
  const asNames = { skills: [], cv: { found: ['python'] } };
  const asObjects = { skills: [], cv: { found: [{ name: 'python' }] } };

  const namesCard = F.radar.card(asNames);
  const objectsCard = F.radar.card(asObjects);

  assert.ok(namesCard.indexOf('[object Object]') < 0, 'no object string reaches the names');
  assert.ok(objectsCard.indexOf('[object Object]') < 0, 'no object string reaches the names');
  assert.strictEqual(objectsCard, namesCard, 'cv.found in either shape draws the same card');
});
