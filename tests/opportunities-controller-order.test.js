'use strict';
/* The opportunity list a student's page actually reads is served by
   backend/controllers/opportunities.controller.js, not by the internships route. It appended
   approved employer postings after the whole catalogue, so a posting approved a minute ago came
   back last: measured on the real stack at 00:47 EET, /opportunities page 1 did not contain it and
   page 4 carried it at index 333 of 334. The lite route has always put them first; this is the same
   rule on the database side, and this file is what holds it there. */
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

const CATALOGUE = path.join(__dirname, '..', 'database', 'nosql', 'opportunities.json');
const catalogue = require(CATALOGUE);

/* The controller reads its database handle from ../config/db at call time, so the stub has to be
   in the module cache before the controller is required. No MySQL server is involved: the pool is
   the only thing being replaced, and it answers exactly what the real query answers. */
const APPROVED_ROW = {
  posting_id: 'posting-approved-a-minute-ago',
  title: 'Approved a minute ago',
  org: 'Ajax Systems',
  kind: 'job',
  faculty: 'Engineering',
  location: 'Kyiv, Ukraine',
  deadline: null,
  apply_url: 'https://jobs.lever.co/ajax/example',
  description: 'Approved by an administrator seconds before this read.',
  seat: null,
  status: 'approved_permanent',
  decided_at: '2026-12-11 22:40:00',
  decided_by: 1,
  employer_user_id: 7,
  created_at: '2026-12-11 22:39:00',
};

function stubDb(pool) {
  const dbPath = require.resolve('../backend/config/db');
  require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: { getMongoDb: async () => null, getMysqlPool: async () => pool },
  };
}

const poolWith = (rows) => ({ query: async () => [rows] });

function fakeRes() {
  return {
    statusCode: 0,
    body: null,
    writeHead(code) { this.statusCode = code; },
    end(body) { this.body = JSON.parse(body); },
  };
}

async function readPage(page, limit, pool) {
  stubDb(pool);
  delete require.cache[require.resolve('../backend/controllers/opportunities.controller')];
  const { getOpportunitiesList } = require('../backend/controllers/opportunities.controller');
  const res = fakeRes();
  await getOpportunitiesList({ headers: {} }, res, { page: String(page), limit: String(limit) });
  assert.strictEqual(res.statusCode, 200);
  return res.body;
}

test('an approved posting is the first row of page 1, not the last row of the last page', async () => {
  const body = await readPage(1, 20, poolWith([APPROVED_ROW]));
  assert.strictEqual(body.total, catalogue.length + 1, 'the posting is counted in the total');
  assert.strictEqual(body.opportunities[0].id, APPROVED_ROW.posting_id,
    `page 1 starts with the approved posting, not ${body.opportunities[0].id}`);
  assert.strictEqual(body.opportunities.length, 20, 'a full page is still served');
});

test('it appears exactly once across every page, and never behind the catalogue', async () => {
  const first = await readPage(1, 20, poolWith([APPROVED_ROW]));
  const pages = first.totalPages;
  let seen = 0;
  let lastIndex = -1;
  for (let page = 1; page <= pages; page += 1) {
    const body = await readPage(page, 20, poolWith([APPROVED_ROW]));
    body.opportunities.forEach((opp, i) => {
      if (opp.id !== APPROVED_ROW.posting_id) return;
      seen += 1;
      lastIndex = (page - 1) * 20 + i;
    });
  }
  assert.strictEqual(seen, 1, 'the posting is served once, not once per page');
  assert.strictEqual(lastIndex, 0, `the posting sits at index ${lastIndex}, not 0`);
});

test('a database with no approved posting serves the catalogue in its own order', async () => {
  const body = await readPage(1, 20, null);
  assert.strictEqual(body.total, catalogue.length);
  assert.strictEqual(body.opportunities[0].id, catalogue[0].id,
    'the catalogue order is untouched when there is nothing to lead with');
});

/* A stopped posting is not on the board, and the rule has to hold on every path that lists one. It
   did not: the controller's list query had the status filter and no `stopped_at IS NULL`, while the
   API route and the three detail checks had it - so a posting an employer stopped stayed in the list
   a student reads, with no field the page could filter it on. Two paths, one table, one of them
   forgetting a clause is the shape of fault this file exists to catch. */
/* The same rule on the other server. backend/lite/routes.js answers the same GET /opportunities for
   the demo stack, and it does not run SQL: it filters the stored postings through postingsLib.onBoard,
   which is the live status and no stopped_at. That path was right while the SQL one was wrong, and
   the guard above named only the two SQL files - so the path that was right was the one nobody was
   holding. A rule that lives on two servers needs a line for each. */
test('the lite list reads its postings through the same on-board rule', () => {
  const fs = require('fs');
  const path = require('path');
  const lite = fs.readFileSync(path.join(__dirname, '..', 'backend', 'lite', 'routes.js'), 'utf8');
  const postings = fs.readFileSync(path.join(__dirname, '..', 'backend', 'lib', 'postings.js'), 'utf8');
  assert.match(postings, /const onBoard = \(row\) => !!row && LIVE\.includes\(row\.status\) && !row\.stopped_at;/,
    'the on-board rule is the live status with no stopped_at');
  const approved = lite.slice(lite.indexOf('function approvedPostings'), lite.indexOf('function approvedPostings') + 400);
  assert.match(approved, /postingsLib\.onBoard\(p\)/,
    'the lite list builds its rows from onBoard rather than from a status test of its own');
});

test('every list of employer postings excludes the ones an employer stopped', () => {
  const fs = require('fs');
  const files = [
    path.join(__dirname, '..', 'backend', 'controllers', 'opportunities.controller.js'),
    path.join(__dirname, '..', 'backend', 'routes', 'opportunities.api.routes.js'),
  ];
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const lists = source.match(/SELECT \* FROM employer_postings[^\n]*/g) || [];
    assert.ok(lists.length > 0, `${path.basename(file)} reads employer_postings`);
    for (const query of lists) {
      assert.match(query, /stopped_at IS NULL/,
        `${path.basename(file)} lists postings without excluding the stopped ones: ${query.trim()}`);
    }
  }
});
