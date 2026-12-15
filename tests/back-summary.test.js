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

const store = fs.readFileSync(path.resolve(__dirname, '../frontend/js/catalog-store.js'), 'utf8');
const identity = fs.readFileSync(path.resolve(__dirname, '../frontend/js/job-identity.js'), 'utf8');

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

test('with the skills group open, skills are one chip each, coloured by the skill', () => {
  const window = harness({ skillsGroupOpen: true });
  const back = backOf(window, { id: 'course-chips', title: 'Python for Data', provider: 'IBM', skills: ['Python', 'SQL', 'Machine Learning'] });
  const chips = back.match(/<span class="hyt-back-chip(?: [^"]*)?"[^>]*>/g) || [];
  assert.equal(chips.length, 3, 'one chip per skill: ' + chips.join(' | '));
  assert.match(chips[0], /hyt-pill--skill/, 'each chip is painted by the shared skill pill rule');
  assert.match(chips[0], /data-skill="python"/, 'each chip carries the skill it stands for, for the earned upgrade');
  assert.match(back, />Python</, 'the skill name is the chip');
  assert.ok(!/Python, SQL/.test(back), 'no comma list is printed next to the chips');
});

test('the record length and its hours are two facts, not one string', () => {
  const window = harness();
  const back = backOf(window, { id: 'course-hours', title: 'Leadership', provider: 'Coursera', duration: '4 weeks of study, 2-3 hours/week' });
  assert.match(back, /Length<\/em><b>4 weeks of study/, 'the length is its own fact: ' + back.slice(0, 400));
  assert.match(back, /Hours<\/em><b>2-3 hours\/week/, 'the weekly hours are their own fact');
});

test('a record with a plain duration prints one Duration fact and invents nothing', () => {
  const window = harness();
  const back = backOf(window, { id: 'course-plain', title: 'Short Course', provider: 'IBM', duration: '2 hours' });
  assert.match(back, /Duration<\/em><b>2 hours/, 'the duration is printed as it stands');
  assert.ok(!/Hours<\/em>/.test(back), 'no hours fact is invented');
});

test('a record with nothing beyond its title says so', () => {
  const window = harness();
  const back = backOf(window, { id: 'course-bare', title: 'Bare Record', provider: 'Nobody' });
  assert.match(back, /no more detail on this record yet/i, 'the back states the gap: ' + back.slice(-400));
});
