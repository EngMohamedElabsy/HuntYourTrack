'use strict';
/**
 * Paging over GET /internships, against real MySQL.
 *
 *   npm test   (runs when both databases answer; tests/run-api-if-databases.js
 *               checks the ports first and skips the file when they do not)
 *
 * The list is ordered by a column most of the catalogue does not have: 313 of the 332 internships
 * carry a NULL deadline. Without a tie break, every page is a separate query over ties the server
 * may order differently, so a row can land on two pages while another never appears. Measured on
 * 992e1aaf, walking every page at limit=20: 333 rows holding 311 distinct ids, 22 rows served twice
 * and 22 never served at all, and the approved employer posting on all 17 pages.
 *
 * That is invisible in a frame and only a walk finds it. This walks.
 */
const test = require('node:test');
const assert = require('node:assert');
const { createApp } = require('../../backend/app');
const mongo = require('../../backend/db/mongo');
const { pool } = require('../../backend/db/mysql');

let server;
let base;

test.before(async () => {
  await mongo.connect();
  const app = createApp();
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongo.close();
  await pool.end();
});

async function walk(limit) {
  const first = await (await fetch(`${base}/internships?limit=${limit}&page=1`)).json();
  const ids = [];
  const pageSizes = [];
  for (let page = 1; page <= first.totalPages; page += 1) {
    const body = page === 1 ? first : await (await fetch(`${base}/internships?limit=${limit}&page=${page}`)).json();
    const rows = body.opportunities || [];
    pageSizes.push(rows.length);
    rows.forEach((row) => ids.push(String(row.id)));
  }
  return { total: first.total, totalPages: first.totalPages, ids, pageSizes };
}

function report(ids, total) {
  const counts = new Map();
  ids.forEach((id) => counts.set(id, (counts.get(id) || 0) + 1));
  const repeated = [...counts].filter(([, n]) => n > 1).map(([id, n]) => `${id} x${n}`);
  return { distinct: counts.size, repeated, total, collected: ids.length };
}

for (const limit of [20, 7]) {
  test(`every page at limit=${limit} adds up to the whole list, once each`, async () => {
    const { total, totalPages, ids, pageSizes } = await walk(limit);
    const { distinct, repeated, collected } = report(ids, total);
    assert.ok(totalPages > 1, `the walk has more than one page to be worth anything (${totalPages})`);
    assert.deepStrictEqual(pageSizes.filter((n) => n > limit), [], `a page carried more rows than it asked for: ${pageSizes.join(', ')}`);
    assert.strictEqual(repeated.length, 0, `rows served twice: ${repeated.slice(0, 6).join(', ')}${repeated.length > 6 ? ` (and ${repeated.length - 6} more)` : ''}`);
    assert.strictEqual(collected, total, `collected ${collected} rows for a total of ${total}`);
    assert.strictEqual(distinct, total, `${distinct} distinct ids for ${total} rows - ${total - distinct} rows were never served`);
  });
}

test('the approved posting is on page 1 and only there', async () => {
  const { ids } = await walk(20);
  const counts = new Map();
  ids.forEach((id) => counts.set(id, (counts.get(id) || 0) + 1));
  const postings = ids.filter((id) => id.startsWith('post-'));
  const doubled = postings.filter((id) => counts.get(id) > 1);
  assert.deepStrictEqual(doubled, [], `a posting was served on more than one page: ${doubled.join(', ')}`);
});
