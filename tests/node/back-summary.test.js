'use strict';
/*
 * What the back of a card says, and how it says it.
 *
 * The owner's brief of 14 Dec: the back is a summary a person can act on. Skills are chips he can
 * scan - "Python in a blue circle" was his example - rather than a comma list; the record's length
 * and its weekly hours are two facts, because the catalogue states them in one string; and a record
 * that carries nothing beyond its title says so instead of rendering an empty panel.
 *
 * These hold the rendering rules, not the copy: every fact printed here comes off the record.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const store = fs.readFileSync(path.resolve(__dirname, '..', '../frontend/js/catalog-store.js'), 'utf8');
const identity = fs.readFileSync(path.resolve(__dirname, '..', '../frontend/js/job-identity.js'), 'utf8');

function harness({ skillsGroupOpen = false } = {}) {
  const document = {
    readyState: 'complete', addEventListener() {}, querySelectorAll: () => [], querySelector: () => null,
    getElementById: () => null, createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }),
    body: { appendChild() {} },
  };
  const localStorage = { getItem: () => null, setItem() {} };
  const window = {
    location: { pathname: '/pages/search.html', search: '' }, localStorage, innerHeight: 900,
    sessionStorage: { getItem: () => null, setItem() {} }, addEventListener() {},
    setTimeout() {}, clearTimeout() {},
  };
  const context = vm.createContext({ window, document, localStorage, sessionStorage: window.sessionStorage, fetch: async () => ({ ok: true, json: async () => [] }), URLSearchParams, console, Promise, setInterval() {}, setTimeout() {}, clearTimeout() {} });
  vm.runInContext(identity, context, { filename: 'job-identity.js' });
  /* frontend/js/course-skills.js closes the skills group with skillsGroupOpen() returning false, and
     a course card draws no skill chips while it is closed: every skill word on a course row is this
     project's own keyword match over the title and description, not something the provider published,
     so the card does not claim one. A posting's skills are the board's own and are drawn regardless.
     The stub is here so both states can be rendered and held, rather than the closed state quietly
     standing for the open one. */
  window.HYT_COURSE_SKILLS = { skillsGroupOpen: () => skillsGroupOpen };
  vm.runInContext(store, context, { filename: 'catalog-store.js' });
  return window;
}

function backOf(window, record) {
  const html = window.HYT_CARDS.renderUnifiedCard(record, record.type || 'course');
  const start = html.indexOf('hyt-3d-back');
  return html.slice(start);
}

test('a course card draws no skill chips while the skills group is closed', () => {
  /* Deliberate, and the reason is on the record in frontend/js/course-skills.js: a course row's
     skills are this project's keyword match over the title and description, not the provider's own
     words, so the card does not print them. The group opens by changing one word in that file; when
     it does, the test below is what holds the rendering. Expecting chips here would mean the closed
     state had been reopened by accident, so this asserts none and says why. */
  const window = harness({ skillsGroupOpen: false });
  const back = backOf(window, { id: 'course-chips', title: 'Python for Data', provider: 'IBM', skills: ['Python', 'SQL', 'Machine Learning'] });
  const chips = back.match(/<span class="hyt-back-chip(?: [^"]*)?"[^>]*>/g) || [];
  assert.equal(chips.length, 0, 'the skills group is closed, so no skill chip is drawn: ' + chips.join(' | '));
});

test('the back draws no skill chips, whatever the skills group says', () => {
  /* His spec of 21 December, third time of asking: track and skills live on the face, and a detail
     that is on the face is not on the back. The back is a small detail sheet - the logo and the
     title, the icon table, and the rest of the About - so a skill chip there is the card saying one
     fact twice, in two shapes. This replaces the chip assertions the earlier brief asked for. */
  const window = harness({ skillsGroupOpen: true });
  const back = backOf(window, { id: 'course-chips', title: 'Python for Data', provider: 'IBM', skills: ['Python', 'SQL', 'Machine Learning'] });
  const chips = back.match(/<span class="hyt-back-chip(?: [^"]*)?"[^>]*>/g) || [];
  assert.equal(chips.length, 0, 'no skill chip on the back: ' + chips.join(' | '));
});

test('the record time is one row in the back table, written as the record states it', () => {
  /* The back's rows are a table now: an icon and a value beside it. The time is one row, and it
     carries the record's own phrase rather than being split into two invented facts. */
  const window = harness();
  const back = backOf(window, { id: 'course-hours', title: 'Leadership', provider: 'Coursera', duration: '4 weeks of study, 2-3 hours/week' });
  assert.match(back, /hyt-back-spec-row/, 'the table is drawn: ' + back.slice(0, 400));
  assert.match(back, /4 weeks of study, 2-3 hours\/week/, 'the duration is printed as the record states it');
});

test('a record with a plain duration prints it once, in the time row', () => {
  const window = harness();
  const back = backOf(window, { id: 'course-plain', title: 'Short Course', provider: 'IBM', duration: '2 hours' });
  const hits = back.match(/2 hours/g) || [];
  assert.equal(hits.length, 1, 'the duration appears once on the back: ' + back.slice(0, 400));
});

test('a record with nothing to put in the table draws no table, and no dash', () => {
  const window = harness();
  const back = backOf(window, { id: 'course-bare', title: 'Bare Record', provider: 'Nobody' });
  assert.ok(!/hyt-back-spec/.test(back), 'no table is drawn with no values to fill it: ' + back.slice(-400));
  assert.ok(!/<dd>\s*(—|-|n\/a)\s*<\/dd>/i.test(back), 'and no dash stands in for a value');
});
