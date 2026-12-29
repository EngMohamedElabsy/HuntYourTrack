'use strict';
/**
 * A search feed answers with the newest hundred. A posting that is not in them is older than the
 * hundred, not gone, so the feed's silence closes nothing: only the posting's own page does.
 * One test per half, run through the real probe with the page's answer injected.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const { boardKind, probeForGone, markGoneRows, buildMeta, BOARDS } = require('../../scripts/ingestion/ats-jobs-ingestion.js');

const row = () => ({
    title: 'Area Manager', company: 'Amazon', source: 'amazon', stale: undefined,
    apply_url: 'https://www.amazon.jobs/en/jobs/10623957/area-manager',
    landed_url: 'https://www.amazon.jobs/en/jobs/10623957/area-manager',
    verification: 'ATS feed returned this posting on 2026-12-01',
});

async function sweep(rows, pageAnswer) {
    // the rows the feed did not return are the candidates; each is asked about at its own page
    const answers = new Map();
    for (const r of rows) answers.set(r.apply_url, await probeForGone(r, { fetch: async () => pageAnswer }));
    return markGoneRows(rows, answers, '2026-12-09');
}

test('amazon is a search feed and an employer board is a board, and the file says so', () => {
    assert.strictEqual(boardKind('amazon'), 'search_feed');
    assert.strictEqual(boardKind('greenhouse'), 'board');
    const boards = BOARDS.map((b) => ({ source: b.source, company: b.company, slug: b.slug, kind: boardKind(b.source) }));
    const meta = buildMeta([], boards);
    const amazon = meta.boards.filter((b) => b.source === 'amazon');
    assert.strictEqual(amazon.length, 1);
    assert.strictEqual(amazon[0].kind, 'search_feed');
    assert.ok(meta.boards.filter((b) => b.source !== 'amazon').every((b) => b.kind === 'board'));
});

test('a search-feed row that fell out of the feed stays alive: silence, and a page that still answers, close nothing', async () => {
    const silent = [row()];
    assert.strictEqual(markGoneRows(silent, new Map(), '2026-12-09'), 0, 'no page answer, no verdict');
    assert.ok(!silent[0].stale);
    const alive = [row()];
    const marked = await sweep(alive, { status: 200 });
    assert.strictEqual(marked, 0, 'its own page still loads');
    assert.ok(!alive[0].stale);
    assert.strictEqual(alive[0].verification, 'ATS feed returned this posting on 2026-12-01', 'the row keeps the account it had');
});

test('a search-feed row whose own page answers gone becomes stale, and says the page closed it', async () => {
    const gone = [row()];
    const marked = await sweep(gone, { status: 404 });
    assert.strictEqual(marked, 1);
    assert.strictEqual(gone[0].stale, true);
    assert.strictEqual(gone[0].stale_since, '2026-12-09');
    assert.strictEqual(gone[0].verification, 'page answered HTTP 404 on 2026-12-09');
});
