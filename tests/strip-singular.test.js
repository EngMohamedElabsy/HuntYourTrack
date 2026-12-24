/* A figure of one is not a plural.
 *
 * The student workspace's strip read "1 saved items" and "1 applications recorded" after the first
 * save and the first application, which is the moment a person is most likely to be looking at it:
 * the whole loop is sign in, save, apply, and then the panel that counts what you did tells you it
 * in the wrong number. The strip printed whatever label it was handed, and every call site hands it
 * a plural.
 *
 * The renderer now takes an optional `one` on a figure and uses it only for an exact 1: 0 still
 * prints the empty sentence, 2 and up keep the plural. This file drives the shipped renderer with a
 * fake window, and checks the call sites that count a thing carry the singular.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'frontend/js/dash-charts.js'), 'utf8');

function loadCharts() {
  const listeners = [];
  const win = {
    document: {
      addEventListener: (type) => listeners.push(type),
      getElementById: () => null,
      querySelectorAll: () => [],
      createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }),
    },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
  };
  win.window = win;
  const context = vm.createContext({
    window: win,
    document: win.document,
    JSON, Math, Number, String, Object, Array, RegExp, Error, Date, isNaN, parseFloat, parseInt,
  });
  vm.runInContext(SRC, context, { filename: 'dash-charts.js' });
  return win.HYT_CHARTS;
}

const text = (html) => String(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('a figure of one takes the singular, and two keeps the plural', () => {
  const C = loadCharts();
  const one = text(C.strip([{ value: 1, label: 'saved items', one: 'saved item', basis: 'courses' }]));
  assert.match(one, /1 saved item\b/, 'one saved thing reads "1 saved item"');
  assert.doesNotMatch(one, /1 saved items/, 'and never "1 saved items"');

  const two = text(C.strip([{ value: 2, label: 'saved items', one: 'saved item' }]));
  assert.match(two, /2 saved items/, 'two keeps the plural');

  /* A strip with nothing live in it is not drawn at all, so the zero figure is checked beside a
     live one: it prints its sentence, never "0 saved item". */
  const zero = text(C.strip([
    { value: 0, label: 'saved items', one: 'saved item', empty: 'Nothing saved' },
    { value: 2, label: 'applications recorded', one: 'application recorded' },
  ]));
  assert.match(zero, /Nothing saved/, 'zero prints the sentence, not "0 saved item"');
  assert.doesNotMatch(zero, /0 saved item/, 'and never counts zero as a thing');

  const noOne = text(C.strip([{ value: 1, label: 'awaiting review' }]));
  assert.match(noOne, /1 awaiting review/, 'a figure with no singular form is left alone');

  assert.equal(C.strip([{ value: null, label: 'saved items' }]), '', 'a strip with nothing live is not drawn at all');
});

test('the figures that count a thing carry its singular', () => {
  const student = fs.readFileSync(path.join(ROOT, 'frontend/pages/student.html'), 'utf8');
  for (const [label, one] of [
    ['saved items', 'saved item'],
    ['applications recorded', 'application recorded'],
    /* "completions recorded" was the third pair. Its card went with the KPI band the student frame
       retired, and the fetch that filled it went too, so the strip no longer draws that figure and
       there is no label left to give a singular to. */
    ['conversations', 'conversation'],
  ]) {
    assert.match(student, new RegExp(`label: '${label}', one: '${one}'`), `the student strip gives "${label}" its singular`);
  }

  /* The employer page draws one strip now - the team's - and the four-stage postings strip it used
     to draw is gone with the sub top bar. The rule is unchanged: a figure that can be one carries
     the word for one. */
  const employer = fs.readFileSync(path.join(ROOT, 'frontend/pages/employer.html'), 'utf8');
  for (const [label, one] of [
    ['people', 'person'],
    ['open invitations', 'open invitation'],
    ['postings', 'posting'],
  ]) {
    assert.match(employer, new RegExp(`label: '${label}', one: '${one}'`), `the employer strip gives "${label}" its singular`);
  }

  const charts = fs.readFileSync(path.join(ROOT, 'frontend/js/dash-charts.js'), 'utf8');
  assert.match(charts, /String\(it\.value\) === '1' && it\.one/, 'and the renderer only uses it for an exact one');
});
