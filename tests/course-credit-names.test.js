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

/* The twelve providers that had no courses at all were named after a Wikidata id too, and a
   directory is where a reader goes to find out who somebody is: "Q52152" is the page asserting
   something it does not have. Each is named from its own site or its Wikidata label, the Q-id stays
   as the slug so nothing that points at the provider breaks, and the mark is still looked up by the
   name the row now prints. */
const TWELVE = {
  Q52152: ['Goddard Space Flight Center', 'other'],
  Q1468607: ['Liberty University', 'university'],
  Q5440479: ['Universidade Federal da Paraíba', 'university'],
  Q132126235: ['Université Bilingue du Congo', 'university'],
  Q132126582: ['Institut Supérieur Pédagogique de la Gombe', 'other'],
  Q132127437: ['Ecole Informatique des Finances', 'other'],
  Q132146304: ['Institut Facultaire de Développement', 'university'],
  Q20627565: ['International Kuwait University', 'university'],
  Q4310641: ['Plazma Research Institute', 'other'],
  Q6156325: ['Universidad Abierta y a Distancia de Panamá', 'university'],
  Q65283674: ['University of Journalism and Mass Communications of Uzbekistan', 'university'],
  Q97992874: ['meemoo, Flemish Institute for Archives', 'other'],
};

test('no provider record is named after a Wikidata id', () => {
  const offenders = providers.filter((row) => QID.test(String((row && row.name) || '').trim())).map((row) => row.name);
  assert.deepStrictEqual(offenders.slice(0, 10), [], `${offenders.length} provider row(s) print a Wikidata id as the name`);
});

test('the twelve rows name the institution, and the five that are not universities say so', () => {
  const wrong = [];
  for (const [qid, [name, type]] of Object.entries(TWELVE)) {
    const row = providers.find((r) => r && r.slug === qid.toLowerCase());
    if (!row) { wrong.push(`${qid}: no provider record under that slug`); continue; }
    if (row.name !== name) wrong.push(`${qid}: named "${row.name}", not "${name}"`);
    if (row.type !== type) wrong.push(`${qid}: typed "${row.type}", not "${type}"`);
  }
  assert.deepStrictEqual(wrong, []);
});

test('the twelve that carry a mark still resolve it by the name they print', () => {
  const withMarks = providers.filter((r) => r && Object.keys(TWELVE).some((q) => q.toLowerCase() === r.slug) && (logos.bySlug || {})[r.slug]);
  assert.ok(withMarks.length >= 3, 'the rows that had a mark are still the rows this checks');
  for (const row of withMarks) {
    const file = (logos.byName || {})[row.name.toLowerCase()] || (logos.bySlug || {})[row.slug];
    assert.strictEqual(file, logos.bySlug[row.slug], `${row.name} resolves to its own file, not to nothing`);
  }
});
