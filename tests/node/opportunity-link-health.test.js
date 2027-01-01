'use strict';
/**
 * A posting the board no longer lists is not offered, and the verdict that says so comes from the
 * board's inventory rather than from a status.
 *
 *   node --test tests/opportunity-link-health.test.js
 *
 * The rules are driven with fixture inventories, so the test says what a verdict means without
 * asking a live board: Greenhouse answers 200 with its own job-not-found page for a posting it has
 * closed, so a status-only rule would call that posting live forever.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { classifyRow, confirmClosure, pageShowsPosting, unreachedBoards, unreachedLines, boardOf, titleKey, inventoryFor, READ_LIMITS } = require('../../scripts/ci/opportunity-link-health.js');

const ROOT = path.join(__dirname, '..', '..');
const inventory = (postings, extra) => ({ status: 200, postings, complete: true, ...(extra || {}) });

test('the board a link points at, and the posting id it names', () => {
    assert.deepStrictEqual(boardOf('https://job-boards.greenhouse.io/figma/jobs/6178851004'), { kind: 'greenhouse', org: 'figma', id: '6178851004' });
    assert.deepStrictEqual(boardOf('https://boards.greenhouse.io/figma'), { kind: 'greenhouse', org: 'figma', id: null });
    assert.deepStrictEqual(boardOf('https://stripe.com/careers/listing/x?gh_jid=8186442'), null, 'a company page is not a board this pass reads');
    assert.deepStrictEqual(boardOf('https://jobs.lever.co/palantir/774cf5c9-bf6a-4d77-bf60-d50ef1beb1a0'), { kind: 'lever', org: 'palantir', id: '774cf5c9-bf6a-4d77-bf60-d50ef1beb1a0' });
    assert.deepStrictEqual(boardOf('https://jobs.ashbyhq.com/cohere'), { kind: 'ashby', org: 'cohere', id: null });
    assert.deepStrictEqual(boardOf('https://jobs.smartrecruiters.com/AECOM2/744000165832033'), { kind: 'smartrecruiters', org: 'AECOM2', id: '744000165832033' });
});

test('a posting the board lists is open, by id or by the title the row carries', () => {
    const board = { kind: 'ashby', org: 'dandy', id: 'd43558e9-8e51-4980-b00d-39275063f099' };
    const live = inventory([{ id: 'd43558e9-8e51-4980-b00d-39275063f099', title: 'Summer 2027 Internship - Software Engineering Intern' }]);
    assert.strictEqual(classifyRow({ title: 'Summer 2027 Internship - Software Engineering Intern' }, board, live).state, 'open');

    const root = { kind: 'ashby', org: 'cohere', id: null };
    assert.strictEqual(classifyRow({ title: 'Research Internship (Winter 2027)' }, root, inventory([{ id: 'x', title: 'Research Internship' }])).state, 'open',
        'a board root whose board lists the title is open, with or without the year in the row');
});

test('a posting id the board has retired is closed when no posting carries the title', () => {
    const board = { kind: 'greenhouse', org: 'wppmedia', id: '5424224008' };
    const verdict = classifyRow({ title: 'WPP Media | 2027 Internship Programme' },
        board, inventory([{ id: '5496576008', title: '2027 Summer Associate Program - Client Facing (Media) Functions' }]));
    assert.strictEqual(verdict.state, 'closed');
    assert.match(verdict.why, /lists 1 postings and none has id 5424224008/);
});

test('a retired id whose role is still open is repointed, not thrown away', () => {
    const board = { kind: 'smartrecruiters', org: 'AECOM2', id: '744000165789624' };
    const verdict = classifyRow({ title: 'Civil Engineering Intern' }, board, inventory([{ id: '744000166733920', title: 'Civil Engineering Intern' }]));
    assert.strictEqual(verdict.state, 'repointed');
    assert.strictEqual(verdict.posting.id, '744000166733920');
});

test('a title is compared whole: a longer role is not the role, and an empty key matches nothing', () => {
    const board = { kind: 'smartrecruiters', org: 'AECOM2', id: '744000165832033' };
    assert.strictEqual(classifyRow({ title: 'Structural Engineering Intern' }, board,
        inventory([{ id: '744000166367426', title: 'Structural Engineer' }])).state, 'closed',
    '"Structural Engineer" is a prefix of "Structural Engineering Intern" and is a different job');
    assert.strictEqual(titleKey('專管工程師 / 專管助理 (新竹南寮)'), '', 'a title with no Latin characters normalises to nothing');
    assert.strictEqual(classifyRow({ title: 'Apprentice Environmental Practitioner' }, board,
        inventory([{ id: '1', title: '專管工程師 / 專管助理 (新竹南寮)' }])).state, 'closed',
    'an empty key must not match every posting on the board');
});

test('nothing is written when the board did not answer, answered partly, or lists nothing', () => {
    const board = { kind: 'greenhouse', org: 'figma', id: '6178851004' };
    assert.strictEqual(classifyRow({ title: 'Data Engineer Intern (2027)' }, board, { status: 403, postings: [], complete: false }).state, 'unproven',
        'a refusal is not a closed posting');
    assert.strictEqual(classifyRow({ title: 'Data Engineer Intern (2027)' }, board, { status: 200, postings: [{ id: '1', title: 'x' }], complete: false, total: 147 }).state, 'unproven',
        'a partial inventory proves nothing about a posting that is not in it');
    assert.strictEqual(classifyRow({ title: 'Data Engineer Intern (2027)' }, board, inventory([])).state, 'unproven',
        'a board that lists nothing at all is a board to look at, not a verdict on every row');
    assert.strictEqual(classifyRow({ title: 'x' }, null, null).state, 'unproven');
});

test('the shipped catalogue holds no closed posting, and every archived row says what closed it', () => {
    const shipped = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend', 'data', 'opportunities.json'), 'utf8'));
    const registry = JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'registry', 'opportunities.json'), 'utf8'));
    const archive = JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'registry', 'closed-postings.json'), 'utf8'));
    assert.ok(Array.isArray(shipped) && shipped.length > 0);
    assert.deepStrictEqual(registry, shipped, 'the seed input and the shipped file are the same rows');
    const closed = shipped.filter((row) => row.closure && row.closure.state === 'closed');
    assert.deepStrictEqual(closed.map((row) => row.id), [], 'a row the boards have closed is not in the catalogue');
    const ids = new Set(shipped.map((row) => row.id));
    for (const row of archive.rows) {
        assert.ok(!ids.has(row.id), `${row.id} is archived and shipped at the same time`);
        assert.ok(row.closure && row.closure.state === 'closed', `${row.id} is archived without a closure record`);
        assert.match(String(row.closure.checkedAt || ''), /^\d{4}-\d{2}-\d{2}$/, `${row.id} is archived without the day it was decided`);
        assert.ok(String(row.closure.why || '').length > 20, `${row.id} is archived without the answer that closed it`);
        assert.ok(String(row.closure.asked || '').startsWith('https://'), `${row.id} is archived without the address that was asked`);
    }
    const counts = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend', 'data', 'counts.json'), 'utf8'));
    assert.strictEqual(counts.internships, shipped.length, 'the internship figure is the catalogue it counts');
});

test('a saved card for a closed posting gets the reason, not "not found"', () => {
    /* The catalogue no longer holds the row, so the details page is where a bookmark lands. It
       reads the shipped archive before it gives up, and the three things it prints have to be on
       the row: what was asked, when, and the answer. */
    const shippedArchive = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend', 'data', 'closed-postings.json'), 'utf8'));
    const registryArchive = JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'registry', 'closed-postings.json'), 'utf8'));
    assert.deepStrictEqual(shippedArchive, registryArchive, 'the archive the page reads is the record the pass writes');
    for (const row of shippedArchive.rows) {
        assert.ok(row.closure.board, `${row.id}: the page prints which board was asked`);
        assert.ok(row.closure.why, `${row.id}: the page prints what the board answered`);
        assert.ok(row.title, `${row.id}: the page prints the title the row had`);
    }
    const details = fs.readFileSync(path.join(ROOT, 'frontend', 'pages', 'details.html'), 'utf8');
    assert.ok(details.includes("closed-postings.json"), 'the details page reads the archive');
    assert.ok(/closedRow/.test(details) && /Posting closed/.test(details), 'and says the posting closed instead of nothing matches the id');
});


/* TWO CONFIRMATIONS CLOSE A ROW. Removal is the one verdict in this pass that it cannot undo, so the
   inventory is read twice and the posting's own page is asked as well. These four tests are the rule
   the owner set on 26 December 2026: the second read is not a retry, and the page is a veto. */
const board = { kind: 'greenhouse', org: 'figma', id: '6178851004' };
const row = { id: 'opp-figma-6178851004', title: 'Software Engineer Intern (2027)', applyUrl: 'https://job-boards.greenhouse.io/figma/jobs/6178851004' };
const others = [{ id: '9000000001', title: 'Product Design Intern' }];
const absentPage = { status: 200, showsPosting: false };

test('two reads that agree, and a page that does not show the posting, close the row', () => {
    const verdict = confirmClosure({ row, board, first: inventory(others), second: inventory(others), page: absentPage });
    assert.strictEqual(verdict.state, 'closed');
    assert.match(verdict.why, /lists 1 postings and none has id 6178851004/);
    assert.match(verdict.why, /the posting's own page answered 200 without it/);
    assert.deepStrictEqual(verdict.evidence.inventories.map((i) => [i.status, i.postings, i.complete]), [[200, 1, true], [200, 1, true]],
        'both answers are recorded, not just the one that agreed');
    assert.deepStrictEqual(verdict.evidence.page, { status: 200, showsPosting: false });
});

test('two reads that disagree leave the row unproven, and the pass does not ask a third time', () => {
    const verdict = confirmClosure({ row, board, first: inventory(others), second: inventory([{ id: '6178851004', title: row.title }]), page: absentPage });
    assert.strictEqual(verdict.state, 'unproven');
    assert.match(verdict.why, /two answers disagree \(closed, then open\)/);
    assert.strictEqual(verdict.evidence.page, null, 'the page is not asked about a row the boards have not both stopped listing');
});

test('a page that still shows the posting stops the closure', () => {
    const verdict = confirmClosure({ row, board, first: inventory(others), second: inventory(others), page: { status: 200, showsPosting: true } });
    assert.strictEqual(verdict.state, 'unproven', 'the page is a veto, never a vote');
    assert.match(verdict.why, /still shows it/);
    assert.deepStrictEqual(verdict.evidence.page, { status: 200, showsPosting: true });
});

test('a page that refuses or does not answer stops the closure too', () => {
    for (const page of [{ status: 403, showsPosting: false }, { status: 0, showsPosting: false }, null]) {
        const verdict = confirmClosure({ row, board, first: inventory(others), second: inventory(others), page });
        assert.strictEqual(verdict.state, 'unproven', `a page answering ${page ? page.status : 'nothing'} is not a closure`);
        assert.match(verdict.why, /a refusal is not a closure/);
    }
});

test('a redirect away and a 404 are the address no longer serving the posting, and they confirm', () => {
    for (const status of [302, 301, 404]) {
        const verdict = confirmClosure({ row, board, first: inventory(others), second: inventory(others), page: { status, showsPosting: false } });
        assert.strictEqual(verdict.state, 'closed', `a page answering ${status} without the posting is absence, not a refusal`);
        assert.match(verdict.why, new RegExp(`answered ${status} without it`));
        assert.deepStrictEqual(verdict.evidence.page, { status, showsPosting: false });
    }
    const refused = confirmClosure({ row, board, first: inventory(others), second: inventory(others), page: { status: 429, showsPosting: false } });
    assert.strictEqual(refused.state, 'unproven', 'a rate limit is a board that would not answer');
});

test('a page shows the posting by its id or by its title, and a board root shows neither', () => {
    assert.strictEqual(pageShowsPosting('<html><head><title>Software Engineer Intern (2027)</title></head></html>', row, board), true);
    assert.strictEqual(pageShowsPosting('<script>{"id": 6178851004}</script>', row, board), true);
    assert.strictEqual(pageShowsPosting('<html><head><title>Jobs at Figma</title></head><body>Open roles</body></html>', row, board), false,
        'the board root a closed posting redirects to carries neither the id nor the title');
    assert.strictEqual(pageShowsPosting('', row, board), false);
});


/* AN UNREACHABLE BOARD IS NOT EVIDENCE. The nightly runs this pass with --require-boards, and the flag
   exists because the failure it guards against is one level up from a single bad response: a board that
   does not answer leaves its rows unproven, and a step that treated that as "nothing closed here" would
   put back the single-response deletion the two confirmations were written to prevent. */
test('a board that did not answer in full is named, so the nightly can refuse to pass', async () => {
    const good = { status: 200, postings: [{ id: '1', title: 'a' }], complete: true };
    const boards = new Map([
        ['greenhouse figma', [good, good]],
        ['ashby cohere', [{ status: 429, postings: [], complete: false }, good]],
        ['lever palantir', [good, { status: 200, postings: [], complete: false }]],
        ['smartrecruiters acme', [{ status: 0, postings: [], complete: false }, { status: 0, postings: [], complete: false }]],
    ]);
    const unreached = await unreachedBoards(boards);
    assert.deepStrictEqual(unreached.map((b) => b.board), ['ashby cohere', 'lever palantir', 'smartrecruiters acme'],
        'every board that failed or answered partially is named, and the healthy one is not');
    assert.strictEqual(unreached[0].status, 429, 'the status is carried so the log says why');
    assert.strictEqual(unreached[1].complete, false, 'a partial list counts as not read in full');
    assert.deepStrictEqual(await unreachedBoards(new Map([['x', [good, good]]])), [], 'a clean pass names nothing');
});


/* THE FAILURE HAS TO SAY WHY. Two nights of the nightly failed on the same three boards with
   "did not answer in full" and nothing else: the same three answer 200 with a full listing when
   probed by hand, so the run had to be able to say whether the board refused, was throttled, timed
   out or answered a partial list. The numbers below are that answer, per board, next to its name. */
test('a board that did not answer carries its status, its body size and its items against the claim', async () => {
    const full = { status: 200, postings: [{ id: '1', title: 'a' }], complete: true, total: 1, bytes: 120 };
    const silent = { status: 0, postings: [], complete: false, total: 0, bytes: 0, why: 'no answer (ECONNRESET)' };
    const partial = {
        status: 200,
        postings: Array.from({ length: 12 }, (_, i) => ({ id: String(i), title: 'x' })),
        complete: false,
        total: 40,
        bytes: 1842,
        why: 'a partial list: 12 of 40 in 1 page(s)',
    };
    const boards = new Map([
        ['lever|palantir', [silent, silent]],
        ['lever|weloglobal', [full, silent]],
        ['smartrecruiters|aecom2', [partial, partial]],
    ]);

    const unreached = await unreachedBoards(boards);
    assert.deepStrictEqual(
        unreached.map((b) => [b.board, b.status, b.bytes, b.items, b.claimed]),
        [
            ['lever|palantir', 0, 0, 0, null],
            ['lever|weloglobal', 0, 0, 0, null],
            ['smartrecruiters|aecom2', 200, 1842, 12, 40],
        ],
        'the status, the bytes and the items against the claim, per board',
    );
    assert.strictEqual(unreached[0].why, 'no answer (ECONNRESET)', 'the reason the read failed is carried, not guessed');
    assert.match(unreached[2].why, /partial list: 12 of 40/);
    assert.deepStrictEqual(unreached[1].reads, ['http 200, 120 B, 1 of 1 items', 'no answer, 0 B, 0 of ? items'],
        'both reads are carried: a board that answered once and then went silent is a board being throttled');

    const printed = unreachedLines(unreached).join('\n');
    for (const expected of ['lever|palantir', 'status no answer', '0 B', 'items 0 of ?', 'no answer (ECONNRESET)',
        'smartrecruiters|aecom2', 'status 200', '1.8 kB', 'items 12 of 40', 'a partial list: 12 of 40',
        '1st read: http 200, 120 B, 1 of 1 items', 'https://api.smartrecruiters.com/v1/companies/aecom2/postings']) {
        assert.ok(printed.includes(expected), `the failure block prints ${JSON.stringify(expected)}:\n${printed}`);
    }
});


/* A BOARD THAT ANSWERED IS NOT A DEAD BOARD. The two lever boards and one SmartRecruiters board failed
   the nightly for two nights on limits of this reader, not on anything the boards did: lever answers
   every posting with its whole description (6.2 MB and 6.3 MB for palantir and weloglobal) and the
   reader kept 4 MB of it, so the JSON arrived cut and read as silence; aecom2 holds 6,159 postings,
   62 pages of 100, and the paging loop stopped at 60 and called a live board partial. Both are fixed
   here, and the guard is not loosened: a board that does not answer still fails the run. */
test('lever is read whole, because its answer is one document with every posting in it', () => {
    assert.strictEqual(READ_LIMITS.leverCap, Infinity, 'a cap on a single-document board is a wrong answer waiting for the board to grow');
    assert.ok(READ_LIMITS.leverTimeoutMs > READ_LIMITS.readTimeoutMs, 'the board that sends 35 MB gets the longer wait');
});

test('smartrecruiters pages past the 62 pages aecom2 needs', async () => {
    assert.ok(READ_LIMITS.smartRecruitersPages > 62, 'the ceiling has to sit above the board it was stopping short of');
    /* The real loop, driven with a fake reader: 6,159 postings, 100 a page, is 62 pages. */
    let pages = 0;
    const fake = async (url) => {
        pages += 1;
        const offset = Number(/offset=(\d+)/.exec(url)[1]);
        const content = Array.from({ length: Math.min(100, 6159 - offset) }, (_, i) => ({ id: String(offset + i), name: `posting ${offset + i}` }));
        return { status: 200, http: 200, body: { totalFound: 6159, content }, bytes: 100000 };
    };
    const read = await inventoryFor({ kind: 'smartrecruiters', org: 'aecom2' }, { getJson: fake });
    assert.strictEqual(read.complete, true, 'the board is read in full, so its rows can be decided');
    assert.strictEqual(read.postings.length, 6159);
    assert.strictEqual(read.total, 6159);
    assert.strictEqual(pages, 62, 'sixty-two pages, not the sixty that stopped two pages short');
});

test('a board that really does not answer still fails the run, and says so', async () => {
    const fake = async () => ({ status: 503, http: 503, body: '', bytes: 0, why: 'answered 503' });
    const read = await inventoryFor({ kind: 'lever', org: 'palantir' }, { getJson: fake });
    assert.strictEqual(read.status, 503);
    assert.strictEqual(read.complete, false);
    const unreached = await unreachedBoards(new Map([['lever|palantir', [read, read]]]));
    assert.deepStrictEqual(unreached.map((b) => [b.board, b.http]), [['lever|palantir', 503]],
        'a refusal is still a refusal: the guard names it and the nightly still stops');
});
