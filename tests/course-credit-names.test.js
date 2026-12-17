'use strict';
/*
 * A card names a person or the institution, never a phrase or a Q-id.
 *
 * The card prints the provider above the title and, under it, the person who teaches the course when
 * there is one. Both halves have been wrong in the same way: a Wikidata identifier sat in the
 * provider field on six rows, so the card said "Q132765520" out loud above a Spanish master's
 * course, and the mark drawn beside it was UNIE Universidad's own; and 154 Coursera rows carried a
 * category in the instructor field, which the card printed where it names a person.
 *
 * This holds the data to the rule the card is built on, at the place the card reads it:
 *
 *   - no catalogue row names a Q-id as its provider. A Q-id is an identifier, not a name: the reader
 *     cannot look it up, and the mark beside it belongs to an institution the row never names.
 *   - the two providers those rows named still carry the mark they had, keyed by the name they now
 *     print, so fixing the sentence does not quietly cost the card its logo.
 *   - the six rows are named here, so a harvest that brings the Q-id back fails by name rather than
 *     by count.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'frontend', 'data');
const catalogue = JSON.parse(fs.readFileSync(path.join(DATA, 'courses-catalog.json'), 'utf8'));
const providers = JSON.parse(fs.readFileSync(path.join(DATA, 'providers.json'), 'utf8'));
const logos = JSON.parse(fs.readFileSync(path.join(DATA, 'provider-logos.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend', 'assets', 'logos', 'manifest.json'), 'utf8'));

const QID = /^Q\d+$/;

test('no catalogue row names a Q-id as its provider', () => {
  const offenders = catalogue
    .filter((row) => QID.test(String((row && row.provider) || '').trim()))
    .map((row) => `${row.id}: ${row.provider}`);
  assert.deepStrictEqual(offenders.slice(0, 10), [], `${offenders.length} card(s) print a Wikidata id as the provider`);
});

test('the six rows that carried a Q-id now name the institution the mark belongs to', () => {
  const rows = catalogue.filter((row) => String(row.id).startsWith('course-q132765520-') || String(row.id).startsWith('course-q1784748-'));
  assert.strictEqual(rows.length, 6, 'the six rows this test is about are still in the catalogue');
  const unie = rows.filter((row) => String(row.id).startsWith('course-q132765520-'));
  const mtsu = rows.filter((row) => String(row.id).startsWith('course-q1784748-'));
  assert.deepStrictEqual(unie.map((row) => row.provider), ['UNIE Universidad', 'UNIE Universidad', 'UNIE Universidad']);
  assert.deepStrictEqual(mtsu.map((row) => row.provider), ['Middle Tennessee State University', 'Middle Tennessee State University', 'Middle Tennessee State University']);
});

test('the providers that were renamed still carry their own mark', () => {
  for (const name of ['UNIE Universidad', 'Middle Tennessee State University']) {
    const record = providers.find((row) => row && row.name === name);
    assert.ok(record, `${name} is a provider record`);
    const file = (logos.byName || {})[name.toLowerCase()] || (logos.bySlug || {})[record.slug];
    assert.ok(file, `${name} resolves to a mark file`);
    const manifestEntry = (manifest.provider_logos || {})[record.slug];
    const manifestKey = manifestEntry && manifestEntry.name ? String(manifestEntry.name).toLowerCase() : '';
    assert.ok(
      (manifestEntry && manifestEntry.file === file) || manifestKey === name.toLowerCase() || (logos.byName || {})[name.toLowerCase()] === file,
      `${name} is looked up by the name it prints, not only by the id it was filed under`
    );
  }
});
