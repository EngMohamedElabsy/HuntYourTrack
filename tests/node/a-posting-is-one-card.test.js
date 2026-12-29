'use strict';
/**
 * One posting, one card.
 *
 * On 24 December frontend/data/opportunities.json held 307 rows with 307 distinct applyUrls, and
 * the page drew the same Cloudflare internship twice in one row with two descriptions: two harvests
 * had given one posting two ids. A key on the link removes nothing, so the identity has to be what a
 * reader can open - title, organisation and place.
 *
 * The place is `location`, not `region`: region is empty on most of the file, and a key built on it
 * collapsed Stripe's "New York, Seattle, South San Francisco HQ" with "Toronto" and Alan's "Paris,
 * France" with "Anywhere in Belgium". Both are two postings, and a reader in Toronto would have lost
 * theirs.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { dedupePostings, duplicateGroups, postingPlace } = require('../../backend/lib/posting-identity');

const row = (id, title, orgName, location, region = '') => ({ id, title, orgName, location, region });

test('the same role, company and place is one posting', () => {
  const { rows, dropped } = dedupePostings([
    row('opp-gh-cloudflare-8245197', 'Software Engineer Intern (2027)', 'Cloudflare', ''),
    row('opp-cloudflare-8245197', 'Software Engineer Intern (2027)', 'Cloudflare', ''),
  ]);
  assert.strictEqual(rows.length, 1);
  assert.deepStrictEqual(dropped, ['opp-cloudflare-8245197'], 'the row that was there first survives');
});

test('a row that states no place cannot contradict one that does', () => {
  const { rows } = dedupePostings([
    row('a', 'Data Analyst, Intern', 'Stripe', '', 'North America'),
    row('b', 'Data Analyst, Intern', 'Stripe', ''),
  ]);
  assert.strictEqual(rows.length, 1, 'an empty place joins the stated one');
});

test('two stated places that differ are two postings, however close the titles', () => {
  const { rows, dropped } = dedupePostings([
    row('opp-gh-stripe-8194291', 'Data Analyst, Intern', 'Stripe', 'New York, Seattle, South San Francisco HQ'),
    row('opp-gh-stripe-8194287', 'Data Analyst, Intern', 'Stripe', 'Toronto'),
  ]);
  assert.strictEqual(rows.length, 2);
  assert.deepStrictEqual(dropped, []);
});

test('the place is read from location, and region only when location says nothing', () => {
  assert.strictEqual(postingPlace({ location: 'Toronto', region: '' }), 'toronto');
  assert.strictEqual(postingPlace({ location: '', region: 'North America' }), 'north america');
  assert.strictEqual(postingPlace({ location: '', region: '' }), '');
});

test('inside one place a requisition does not split the rows', () => {
  const { rows } = dedupePostings([
    row('a', '2027 Area Manager Intern', 'Amazon', 'Saudi Arabia'),
    row('b', '2027 Area Manager Intern', 'Amazon', 'Saudi Arabia'),
    row('c', '2027 Area Manager Intern', 'Amazon', 'Saudi Arabia'),
    row('d', '2027 Area Manager Intern', 'Amazon', 'Egypt'),
  ]);
  assert.strictEqual(rows.length, 2, 'three in one place collapse, the Egyptian one is its own posting');
});

test('the guard names the groups that are one posting', () => {
  const groups = duplicateGroups([
    row('a', 'X', 'Y', 'Cairo'),
    row('b', 'X', 'Y', 'Cairo'),
    row('c', 'Z', 'Y', 'Cairo'),
  ]);
  assert.deepStrictEqual(groups, [['a', 'b']]);
});

test('the rule applied to the committed file leaves no posting twice', () => {
  /* What the writer will put on disk, asked the same question: after one pass the file has no two
   * rows sharing an identity, so the next run's write is the fix and a second pass changes nothing.
   * The count is asserted against the file rather than typed here, because the file moves. */
  const rows = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'data', 'opportunities.json'), 'utf-8'));
  const once = dedupePostings(rows);
  assert.deepStrictEqual(duplicateGroups(once.rows), [], 'no posting appears twice in what the writer will write');
  assert.deepStrictEqual(dedupePostings(once.rows).rows.length, once.rows.length, 'and a second pass changes nothing');
  assert.strictEqual(once.rows.length + once.dropped.length, rows.length, 'every row is either kept or named as a duplicate');
});

test('the ingestion writes what the rule returns, not the merged list', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'ingestion', 'reverse-api-ingestion.js'), 'utf-8');
  assert.match(src, /dedupePostings\(keptOpportunities, \{ prefer: preferRicher \}\)/, 'the writer applies the rule to the list it is about to write, keeping the row that says more');
  assert.match(src, /deduped\.rows\.map\(normalizeOpportunityImages\)/, 'and the rows written are the deduped ones');
});
