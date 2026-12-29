/*
 * A company name that is a capitalised board slug.
 *
 * The opportunities document shipped 63 rows named "Andurilindustries", "Jensenhughes" and
 * "Veeamsoftware": the harvest that wrote the document had no name for the board, so it capitalised
 * the slug. The board table in scripts/ingestion/ats-jobs-ingestion.js holds the real names, so the
 * document can be held against it. The first case fails the moment a slug-shaped name arrives back in
 * either document; the second is the same check on a row that carries one, so the guard is shown
 * catching what it is for rather than only passing.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { boardNameMismatches, slugOfOpportunity, companyForSlug } = require('../../backend/lib/board-names');

const ROOT = require('../paths').ROOT;

function rowsOf(rel) {
  const doc = JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
  return Array.isArray(doc) ? doc : doc.providers || doc.opportunities || doc.records || [];
}

test('no shipped company name is a capitalised board slug', () => {
  const opportunities = ['frontend/data/opportunities.json', 'database/registry/opportunities.json'];
  for (const file of opportunities) {
    const bad = boardNameMismatches(rowsOf(file), { nameKey: 'orgName', slugOf: slugOfOpportunity });
    assert.deepStrictEqual(
      bad.slice(0, 5),
      [],
      `${file} carries a name that is a capitalised board slug: ${bad.map((m) => `${m.id} "${m.name}" should be "${m.expected}"`).join('; ')}`
    );
  }
  const providers = ['frontend/data/providers.json', 'database/registry/providers.json'];
  for (const file of providers) {
    const bad = boardNameMismatches(rowsOf(file), { nameKey: 'name' });
    assert.deepStrictEqual(bad.slice(0, 5), [], `${file} carries a provider name that is a capitalised board slug`);
  }
});

test('a row named after its board slug is caught, and the table says what it should be', () => {
  assert.strictEqual(companyForSlug('andurilindustries'), 'Anduril Industries');
  assert.strictEqual(companyForSlug('jensenhughes'), 'Jensen Hughes');
  assert.strictEqual(companyForSlug('a-board-nobody-listed'), null);
  const planted = [
    { id: 'opp-andurilindustries-5261731007', orgName: 'Andurilindustries' },
    { id: 'opp-jensenhughes-5123456789', orgName: 'Jensen Hughes' },
    { id: 'opp-not-a-board-row', orgName: 'Anything At All' },
  ];
  const bad = boardNameMismatches(planted, { nameKey: 'orgName', slugOf: slugOfOpportunity });
  assert.strictEqual(bad.length, 1, 'only the row named after its slug is a mismatch');
  assert.deepStrictEqual(bad[0], {
    id: 'opp-andurilindustries-5261731007',
    slug: 'andurilindustries',
    name: 'Andurilindustries',
    expected: 'Anduril Industries',
  });
});
