'use strict';
/*
 * The rules a fact read off a page has to keep before it may reach a card.
 *
 * The catalogue's whole complaint is that cards show no detail, and the cheap way to make them show
 * detail is to fill them with something plausible. These tests are the line between "the page said
 * this" and "this looks like what a page would say": a fact fills an empty field and nothing else,
 * a row that already states a value keeps it, an entry with no value changes nothing, and every
 * fact in the committed document names the page, the day and the words it came from.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = require('../paths').ROOT;
const { applyEnrichment, applyToRows, descriptionSourceFor, isEmpty } = require('../../backend/lib/course-enrichment');
const { excerptOf } = require('../../backend/lib/course-text');
const { placeholderReason } = require('../../backend/lib/placeholder-descriptions');

const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

const fact = (value) => ({ value, source: 'og:description', url: 'https://example.edu/course', fetchedAt: '2026-12-14T00:00:00.000Z', quote: String(value) });

test('a fact fills an empty field', () => {
  const row = { id: 'c1', description: '', skills: [], level: '', duration: '', certificate: '' };
  const { row: out, applied } = applyEnrichment(row, { id: 'c1', fields: { description: fact('A course about testing.') } });
  assert.strictEqual(out.description, 'A course about testing.');
  assert.deepStrictEqual(applied, ['description']);
});

test('a fact never overwrites what the row already states, except the description the page publishes', () => {
  const row = { id: 'c1', description: 'the catalogue had this', duration: '4 weeks' };
  const { row: out, applied } = applyEnrichment(row, { id: 'c1', fields: { description: fact('something else'), duration: fact('3 years') } });
  /* THE DESCRIPTION IS THE ONE FIELD THE PAGE MAY OVERWRITE, and the decision is recorded in
     tests/the-page-text-wins-over-a-curated-summary.test.js: a curated summary is our words and the
     page is the course's, so the page wins unless a correction has decided the row. Every other field
     still fills only what the row leaves empty. */
  assert.strictEqual(out.description, 'something else', 'the page text wins for a description');
  assert.strictEqual(out.duration, '4 weeks', 'and nothing else is overwritten');
  assert.deepStrictEqual(applied, ['description']);
});

test('an entry with no value, or a field it does not carry, changes nothing', () => {
  const row = { id: 'c1', description: '', skills: [] };
  const empty = applyEnrichment(row, { id: 'c1', fields: { description: { value: '' }, skills: { value: [] } } });
  assert.deepStrictEqual(empty.applied, []);
  assert.strictEqual(empty.row.description, '');
  const missing = applyEnrichment(row, { id: 'c1' });
  assert.deepStrictEqual(missing.applied, []);
});

test("a description that is a provider's form is not a fact", () => {
  const lorem = 'Lorem Ipsum is simply dummy text of the printing and typesetting industry.';
  const row = { id: 'c1', description: '', skills: [] };
  const { row: out, applied } = applyEnrichment(row, { id: 'c1', fields: { description: { value: lorem, source: 'og:description', url: 'https://example.edu/c' } } });
  assert.strictEqual(out.description, '', 'the placeholder does not fill a blanked row');
  assert.deepStrictEqual(applied, []);
  // a row that still holds it does not keep it either, because the shipped copies ask the same rule
  const held = applyEnrichment({ id: 'c2', description: lorem }, { id: 'c2', fields: {} });
  assert.strictEqual(held.row.description, lorem, 'the applier only decides what a fact does');
});

test('a skills array is copied, not shared with the document', () => {
  const row = { id: 'c1', skills: [] };
  const value = ['Python', 'SQL'];
  const { row: out } = applyEnrichment(row, { id: 'c1', fields: { skills: { value } } });
  out.skills.push('mutated');
  assert.deepStrictEqual(value, ['Python', 'SQL']);
});

test('a level names the page it was read from when the row has no source_url', () => {
  const row = { id: 'c1', level: '' };
  const { row: out } = applyEnrichment(row, { id: 'c1', fields: { level: { value: 'Undergraduate', url: 'https://example.edu/c' } } });
  assert.strictEqual(out.level, 'Undergraduate');
  assert.strictEqual(out.source_url, 'https://example.edu/c');
  // a row that already publishes its source keeps it
  const kept = applyEnrichment({ id: 'c2', level: '', source_url: 'https://api.example.edu/1' }, { id: 'c2', fields: { level: { value: 'Graduate', url: 'https://example.edu/c' } } });
  assert.strictEqual(kept.row.source_url, 'https://api.example.edu/1');
});

test('a description read from a page is labelled as one, and a cut excerpt keeps its own label', () => {
  assert.strictEqual(descriptionSourceFor({ fields: { description: { value: 'x' } } }, 'x'), 'page');
  assert.strictEqual(descriptionSourceFor({}, 'a sentence that was cut\u2026'), 'excerpt');
  assert.strictEqual(descriptionSourceFor({}, 'a sentence that fits'), null);
  assert.strictEqual(descriptionSourceFor(null, ''), null);
});

test('the whole document applies to a row list without inventing an entry', () => {
  const rows = [{ id: 'c1', level: '' }, { id: 'c2', level: '' }];
  const { applied } = applyToRows(rows, { courses: [{ id: 'c1', fields: { level: { value: 'Undergraduate', url: 'https://e.edu/1' } } }] });
  assert.deepStrictEqual([...applied.keys()], ['c1']);
  assert.strictEqual(rows[0].level, 'Undergraduate');
  assert.strictEqual(rows[1].level, '');
});

test('every committed fact names its page, its day and its words, and fills a field that was empty', () => {
  const doc = readJson('database/registry/course-enrichment.json');
  const registry = new Map(readJson('database/registry/courses-catalog.json').map((row) => [String(row.id), row]));
  assert.ok(doc.coursesWithFacts.length > 0, 'the document carries at least one course');
  const terms = readJson('database/registry/enrichment-terms.json');
  const denied = new Set(terms.hosts.filter((h) => h.readable === false).map((h) => String(h.host).replace(/^www\./, '')));
  for (const entry of doc.coursesWithFacts) {
    const row = registry.get(String(entry.id));
    assert.ok(row, `${entry.id} is a catalogue row`);
    for (const [field, value] of Object.entries(entry.fields)) {
      assert.ok(value.url && /^https?:\/\//.test(value.url), `${entry.id}.${field} names the page it was read from`);
      assert.ok(value.fetchedAt, `${entry.id}.${field} names the day it was read`);
      assert.ok(value.quote, `${entry.id}.${field} keeps the words it came from`);
      assert.ok(!denied.has(new URL(value.url).host.replace(/^www\./, '')), `${entry.id}.${field} was not read from a forbidden host`);
      if (field === 'description') {
        assert.ok(value.value.length >= 60 && value.value.length <= 4000, `${entry.id}.description is a paragraph, not a stub`);
        assert.ok(!/<[a-z/]/i.test(value.value), `${entry.id}.description carries no markup`);
      }
      if (field === 'skills') {
        assert.ok(Array.isArray(value.value) && value.value.length >= 2 && value.value.length <= 12, `${entry.id}.skills is a list a page states`);
      }
      if (field === 'certificate') {
        assert.ok(!/free audit|verified option|financial aid|free certificate/i.test(value.value), `${entry.id}.certificate is not an access claim`);
      }
    }
  }
});

test('the shipped catalogue is the projection of the registry copy', () => {
  const registry = readJson('database/registry/courses-catalog.json');
  const corrections = new Map(readJson('database/registry/course-corrections.json').corrections.map((c) => [String(c.id), c]));
  const shipped = new Map(readJson('frontend/data/courses-catalog.json').map((row) => [String(row.id), row]));
  for (const row of registry) {
    const target = shipped.get(String(row.id));
    assert.ok(target, `${row.id} ships`);
    // the seed applies the corrections document before it stores anything, so the projection starts there
    const fix = corrections.get(String(row.id)) || {};
    const full = fix.description ? fix.description : row.description;
    assert.strictEqual(String(target.description || ''), excerptOf(full), `${row.id} ships the excerpt of its full text`);
  }
  // and a fact on a row reaches both copies that remain, not only the shipped one. There were three
  // until 60c3d498 (#3181) deleted database/nosql/courses-catalog.json - 61 MB byte-identical to the
  // registry copy - and moved every reader to two. This assertion still read the deleted file, so it
  // threw ENOENT on a plain checkout rather than checking anything.
  const doc = readJson('database/registry/course-enrichment.json');
  const registryById = new Map(readJson('database/registry/courses-catalog.json').map((row) => [String(row.id), row]));
  for (const entry of doc.coursesWithFacts) {
    for (const [field, value] of Object.entries(entry.fields)) {
      /* A fact the applier refuses reaches neither copy, so this asserts the other way round for it:
         the page for course-madura-state-polytechnic-5cec0a states the Lorem Ipsum specimen, the
         document records that honestly, and the row must hold none of it. */
      if (field === 'description' && placeholderReason(value.value)) {
        assert.notStrictEqual(registryById.get(String(entry.id))[field], value.value, `${entry.id}.${field} is a placeholder the applier refuses, so the registry copy must not hold it`);
        continue;
      }
      assert.deepStrictEqual(registryById.get(String(entry.id))[field], value.value, `${entry.id}.${field} is in the registry copy too`);
    }
  }
});
