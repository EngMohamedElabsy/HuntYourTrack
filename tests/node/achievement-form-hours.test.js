'use strict';
/**
 * The hours a student spent has a box on the form.
 *
 *   node --test tests/achievement-form-hours.test.js      (and `npm test` runs it)
 *
 * The column, both routes and js/achievements.js all carry `hours`. Only the form lost its input:
 * a student-page restructure deleted the field while it was removing the "Set the date" button
 * beside it. Nothing went red. The submit reads the element through a `{}` fallback, so a missing
 * box saves null, and a student who typed their hours got a row that reads as "hours not given".
 *
 * That is the shape of this whole class of defect: the store is right, the route is right, the
 * script is right, and the control the reader needs is not on the page. A test that only asks the
 * API cannot see it, so this one reads the page.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const page = read('frontend/pages/student.html');
const script = read('frontend/js/achievements.js');

/** The achievement form itself: from `<form id="ach-form"` to its closing tag. */
function formMarkup() {
  const start = page.indexOf('<form id="ach-form"');
  assert.ok(start !== -1, 'the achievements card still carries the add form');
  const end = page.indexOf('</form>', start);
  assert.ok(end !== -1, 'the form is closed');
  return page.slice(start, end);
}

test('the form asks how many hours the achievement took', () => {
  const form = formMarkup();
  const field = /<input\b[^>]*id="ach-hours"[^>]*>/.exec(form);
  assert.ok(field, 'the form draws the hours box: without it the field the route accepts has no control');
  const tag = field[0];
  assert.match(tag, /type="number"/, 'hours is a number, so a phone opens a number pad and a typo is caught');
  assert.match(tag, /min="0"/, 'no negative hours');
  assert.match(tag, /max="100000"/, "the page's ceiling is the route's own clamp (cleanHours refuses above 100000), so a value the form accepts is not refused on save");
  assert.match(tag, /step="0\.5"/, 'half hours are a real answer');
  assert.match(form, /<label for="ach-hours">/, 'the box is labelled, and the label points at it');
});

test('the catalogue sentence about a course has somewhere to be printed', () => {
  const form = formMarkup();
  assert.match(form, /id="ach-hours-note"/, 'the note element is on the form');
  assert.match(form, /<p[^>]*id="ach-hours-note"[^>]*hidden/, 'it starts hidden: there is nothing to say until a catalogue course is picked');
  /* The sentence is printed, never parsed into the field: one box cannot mean what the catalogue
     says for one course and what the student spent for the next. */
  assert.ok(/getElementById\('ach-hours-note'\)/.test(page), 'the page fills that note');
  assert.ok(!/ach-hours['"]?\)?\s*\.value\s*=\s*[^\n]*duration/i.test(page), 'the catalogue duration is never written into the hours box');
});

test('the save reads the hours box and sends what it holds', () => {
  const submit = script.slice(script.indexOf('function submit(form)'), script.indexOf('function mount()'));
  assert.ok(submit.length > 200, 'the submit path is where the form is read');
  assert.match(submit, /getElementById\('ach-hours'\)/, 'the submit reads the hours box');
  assert.match(submit, /hours:\s*hoursRaw/, 'and passes it to the store');
});
