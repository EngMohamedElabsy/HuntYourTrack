'use strict';
/**
 * The achievement form is one form, not a field with a form inside it.
 *
 *   node --test tests/achievement-form-shape.test.js      (and `npm test` runs it)
 *
 * What the page shipped for a week: the title, issuer and level sat in the two-column form grid,
 * and every field after them - the day, the hours, the two optional dates, the certificate, the
 * issuer's link, the repository and the post - was nested INSIDE "The day you finished". The
 * layout only looked deliberate because achievements.css carried a rule that made a field
 * containing fields a two-column grid, so a label and its own input were laid out as two columns
 * of one row.
 *
 * Two things are worth pinning, and neither is visible to a test that only asks the API:
 *   - no field is nested inside another, and every field is one cell of the one grid;
 *   - every label points at a control that exists, so a reader is never told to fill a box that
 *     is not on the page.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const page = read('frontend/pages/student.html');
const css = read('frontend/css/achievements.css');
const script = read('frontend/js/achievements.js');

function formMarkup() {
  const start = page.indexOf('<form id="ach-form"');
  assert.ok(start !== -1, 'the achievements card still carries the add form');
  const end = page.indexOf('</form>', start);
  assert.ok(end !== -1, 'the form is closed');
  return page.slice(start, end);
}

/** Every element that opens or closes inside the form, with the classes it carries. */
function elements(markup) {
  const out = [];
  const tag = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g;
  let m;
  while ((m = tag.exec(markup))) {
    const closing = m[1] === '/';
    const name = m[2].toLowerCase();
    const attrs = m[3] || '';
    if (['input', 'br', 'img', 'meta', 'link', 'hr', 'datalist', 'option'].includes(name) && !closing) {
      out.push({ closing: false, name, attrs, void: true });
      continue;
    }
    out.push({ closing, name, attrs, void: false });
  }
  return out;
}

const VOID = new Set(['input', 'br', 'img', 'meta', 'link', 'hr', 'source', 'area', 'base', 'col', 'embed', 'param', 'track', 'wbr']);

/** Walk the form and answer, for each .hyt-ach-field, who its parent field is. */
function fieldParents(markup) {
  const stack = [];
  const found = [];
  for (const el of elements(markup)) {
    if (VOID.has(el.name)) continue;
    if (el.closing) {
      stack.pop();
      continue;
    }
    const classes = /class="([^"]*)"/.exec(el.attrs);
    const list = classes ? classes[1].split(/\s+/).filter(Boolean) : [];
    if (list.includes('hyt-ach-field')) {
      const parentField = [...stack].reverse().find((s) => s.includes('hyt-ach-field'));
      const parent = stack[stack.length - 1] || [];
      found.push({ classes: list, parentField: parentField || null, parent: parent });
    }
    stack.push(list);
  }
  return found;
}

test('no field is nested inside another field', () => {
  const fields = fieldParents(formMarkup());
  const nested = fields.filter((f) => f.parentField);
  assert.deepStrictEqual(nested, [], 'a field inside a field lays its label and its input out as two columns of one row: the nesting is the defect, not the layout');
});

test('every field is one cell of the one form grid', () => {
  const fields = fieldParents(formMarkup());
  assert.ok(fields.length >= 10, 'the form draws every field it collects: ' + fields.length);
  const outside = fields.filter((f) => !f.parent.includes('hyt-ach-form-grid'));
  assert.deepStrictEqual(outside, [], 'a field outside the grid is a field at a different width from its neighbours');
});

test('no stylesheet re-arranges a nested field, because there is none', () => {
  assert.doesNotMatch(css, /\.hyt-ach-field\s*>\s*\.hyt-ach-field/, 'the rule that made a field containing fields a two-column grid is gone with the nesting it papered over');
});

test('the achievements stylesheet has no stray brace', () => {
  const open = (css.match(/\{/g) || []).length;
  const close = (css.match(/\}/g) || []).length;
  assert.strictEqual(open, close, `achievements.css opens ${open} blocks and closes ${close}: an extra } silently ends a block early and the rules after it stop applying`);
});

test('every label points at a control that is on the form', () => {
  const form = formMarkup();
  const labels = [...form.matchAll(/<label\b[^>]*for="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(labels.length >= 10, 'each field carries a label: ' + labels.length);
  for (const id of labels) {
    assert.match(form, new RegExp(`id="${id}"`), `the label for "${id}" points at a control the form does not have`);
  }
  const ids = labels.slice();
  assert.strictEqual(new Set(ids).size, ids.length, 'two labels do not point at one control');
});

test('the form collects the ten things the record holds, once each', () => {
  const form = formMarkup();
  const wanted = ['ach-title', 'ach-issuer', 'ach-level', 'ach-finished', 'ach-hours', 'ach-started', 'ach-ended', 'ach-link', 'ach-repo', 'ach-post'];
  for (const id of wanted) {
    const hits = [...form.matchAll(new RegExp(`id="${id}"`, 'g'))].length;
    assert.strictEqual(hits, 1, `${id} appears ${hits} times on the form`);
  }
});

test('only the title is required: a record with some of its fields saves', () => {
  const form = formMarkup();
  assert.doesNotMatch(form, /\brequired\b/, 'the form marks nothing required, because a title is the only thing a record needs and the script says so in its own words');
  const submit = script.slice(script.indexOf('function submit(form)'), script.indexOf('function mount()'));
  assert.match(submit, /Give the achievement a name first\./, 'the title is the one field the save insists on');
  for (const optional of ['ach-issuer', 'ach-level', 'ach-started', 'ach-ended', 'ach-file']) {
    assert.ok(!new RegExp(`if \\(![^\\n]*${optional}`).test(submit), `${optional} is optional: the save does not refuse a record that leaves it empty`);
  }
});
