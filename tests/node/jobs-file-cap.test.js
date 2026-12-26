'use strict';
/**
 * The file's cap: up to 2,500 rows, 400 asks a run. What leaves when the file is full, and that a
 * big board whose rows all look equally fresh cannot take the budget. Numbers here are small so
 * the arithmetic can be read; the rule is the one the ingest runs.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const { dropToFileCap, capFileRows, allocateBoardLimits, boardKey, MAX_FILE_ROWS, STALE_CHECK_LIMIT } = require('../../scripts/ingestion/ats-jobs-ingestion.js');

const mk = (source, company, n, seen, extra = {}) => Array.from({ length: n }, (_, i) => ({
    source, company, apply_url: `https://${source}.example/${company}/${i}`, posted_date: `2026-11-${String(1 + (i % 28)).padStart(2, '0')}`,
    last_seen: seen === null ? null : { date: typeof seen === 'function' ? seen(i) : seen, how: 'feed' }, ...extra,
}));
const count = (rows, source, company) => rows.filter((r) => r.source === source && r.company === company).length;
const targetsOf = (boards, budget, floor = 5) => allocateBoardLimits({
    boards, previousMeta: { boards: boards.map((b) => ({ ...b, returned: b.size, truncated: 0 })) }, previousByBoard: new Map(), budget, floor,
}).limits;

test('the numbers are the decided ones', () => {
    assert.strictEqual(MAX_FILE_ROWS, 2500);
    assert.strictEqual(STALE_CHECK_LIMIT, 400);
});

test('a file under its cap loses nothing', () => {
    const rows = mk('greenhouse', 'A', 10, '2026-12-09');
    const out = dropToFileCap(rows, 20, new Map());
    assert.strictEqual(out.rows.length, 10);
    assert.strictEqual(out.report.dropped, 0);
});

test('rows whose own page said gone leave first, oldest mark first, before any live row', () => {
    const live = mk('greenhouse', 'A', 10, '2026-11-01');
    const gone = [
        { ...mk('greenhouse', 'A', 1, '2026-12-01')[0], apply_url: 'g1', stale: true, stale_since: '2026-12-05' },
        { ...mk('greenhouse', 'A', 1, '2026-12-01')[0], apply_url: 'g2', stale: true, stale_since: '2026-12-02' },
        { ...mk('greenhouse', 'A', 1, '2026-12-01')[0], apply_url: 'g3', stale: true, stale_since: '2026-12-08' },
    ];
    const out = dropToFileCap([...live, ...gone], 11, new Map([[boardKey('greenhouse', 'A'), 11]]));
    assert.strictEqual(out.report.dropped, 2);
    assert.strictEqual(out.report.stale, 2);
    assert.strictEqual(out.report.live, 0, 'live rows were older by last_seen and still stayed');
    assert.deepStrictEqual(out.rows.filter((r) => r.stale).map((r) => r.apply_url), ['g3'], 'the newest mark is the one kept');
});

test('a big board whose rows all look equally fresh loses in proportion to its excess, not all at once and not none', () => {
    const boards = [{ source: 'greenhouse', company: 'Big', size: 400 }, { source: 'lever', company: 'Small', size: 30 }, { source: 'ashby', company: 'Tiny', size: 8 }];
    const targets = targetsOf(boards, 60);
    const rows = [...mk('greenhouse', 'Big', 300, '2026-12-09'), ...mk('lever', 'Small', 30, '2026-12-09'), ...mk('ashby', 'Tiny', 8, '2026-12-09')];
    const out = dropToFileCap(rows, 60, targets);
    assert.strictEqual(out.rows.length, 60, 'the cap is met exactly');
    assert.ok(count(out.rows, 'greenhouse', 'Big') < 300, 'the big board gives rows up');
    assert.ok(count(out.rows, 'greenhouse', 'Big') >= targets.get(boardKey('greenhouse', 'Big')), 'but never below its target');
    assert.ok(count(out.rows, 'ashby', 'Tiny') === 8, 'a board under its target loses nothing');
    assert.ok(count(out.rows, 'lever', 'Small') >= targets.get(boardKey('lever', 'Small')));
    assert.ok([...targets.values()].reduce((a, b) => a + b, 0) <= 60, 'the targets fit in the cap, so the rule can always finish');
});

test('the oldest last_seen in the file is not the slowest answerer: boards lose by their own excess, not by comparing dates across boards', () => {
    // Full is re-listed every run (last_seen today). Feed is a search feed refreshed a week at a time (last_seen 8 days old).
    const boards = [{ source: 'greenhouse', company: 'Full', size: 100 }, { source: 'amazon', company: 'Amazon', size: 100 }];
    const targets = targetsOf(boards, 40);
    const rows = [...mk('greenhouse', 'Full', 50, '2026-12-09'), ...mk('amazon', 'Amazon', 50, '2026-12-01')];
    const out = dropToFileCap(rows, 60, targets);
    const full = count(out.rows, 'greenhouse', 'Full');
    const feed = count(out.rows, 'amazon', 'Amazon');
    assert.strictEqual(full + feed, 60);
    // a global oldest-first rule would leave Amazon 10 and Full 50; equal excess gives equal loss
    assert.ok(Math.abs(full - feed) <= 1, `both boards give up the same share (Full ${full}, Amazon ${feed})`);
    assert.ok(full < 50, 'the board that answers every run is not exempt');
});

test('inside a board the oldest last_seen goes first, a row with no date before any that has one', () => {
    const rows = [
        ...mk('greenhouse', 'A', 3, (i) => ['2026-12-09', '2026-12-01', '2026-12-05'][i]),
        ...mk('greenhouse', 'A', 1, null).map((r) => ({ ...r, apply_url: 'nodate' })),
    ];
    const out = dropToFileCap(rows, 2, new Map([[boardKey('greenhouse', 'A'), 0]]));
    const kept = out.rows.map((r) => r.last_seen && r.last_seen.date).sort();
    assert.deepStrictEqual(kept, ['2026-12-05', '2026-12-09'], 'the undated row and the 12-01 row are the two that went');
});

test('a board that encodes its markup three times leaves no entity in the description, and clean text is untouched', () => {
    const { stripHtml } = require('../../scripts/ingestion/ats-jobs-ingestion.js');
    const triple = '&lt;li&gt;Campaign planning &amp;amp;amp; execution&lt;/li&gt;';
    const out = stripHtml(triple);
    assert.ok(!/&(?:amp|lt|gt|quot|#\d+);/.test(out), `no entity left: ${JSON.stringify(out)}`);
    assert.match(out, /Campaign planning & execution/);
    assert.strictEqual(stripHtml('<p>Plain &amp; simple</p>'), 'Plain & simple');
});

/*
 * The block a run uses, not only the function under it. dropToFileCap hands the same array back
 * when the file is at or under its cap, so a caller that clears `rows` before copying the kept
 * rows in empties the array it is about to read from: a run over a 1,463-row file wrote a jobs
 * document with no rows in it. Every case below went over the cap before this, and over the cap
 * the function returns a new array, so nothing here could see it.
 */
test('a file under the cap keeps every row after the run applies the cap', () => {
    const rows = mk('greenhouse', 'A', 10, '2026-12-09');
    const report = capFileRows(rows, 20, new Map());
    assert.strictEqual(rows.length, 10, 'the array the run writes from still holds the rows');
    assert.strictEqual(report.before, 10);
    assert.strictEqual(report.after, 10);
    assert.strictEqual(report.dropped, 0);
});

test('a file exactly at the cap keeps every row after the run applies the cap', () => {
    const rows = mk('greenhouse', 'A', 10, '2026-12-09');
    const report = capFileRows(rows, 10, new Map([[boardKey('greenhouse', 'A'), 10]]));
    assert.strictEqual(rows.length, 10, 'at the cap is still under the cap for the copy-back');
    assert.strictEqual(report.after, 10);
    assert.strictEqual(report.dropped, 0);
});

test('a file over the cap keeps the cap, and the array the run writes from holds those rows', () => {
    const rows = mk('greenhouse', 'A', 30, '2026-12-09');
    const report = capFileRows(rows, 20, new Map([[boardKey('greenhouse', 'A'), 20]]));
    assert.strictEqual(rows.length, 20);
    assert.strictEqual(report.after, 20);
    assert.strictEqual(report.dropped, 10);
});
