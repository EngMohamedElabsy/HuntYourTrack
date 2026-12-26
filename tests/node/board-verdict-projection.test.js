'use strict';
/**
 * The verdict has to survive the trip.
 *
 * The ingest classified every board and put state and state_reason on boardStats, but buildMeta's
 * projection of boardStats into the file emitted only outcome, so jobs-live.json never carried a
 * verdict. The read side (backend/seed/connectors.js, through readBoardVerdicts) therefore found
 * nothing and every connector row stayed at "no verdict yet" even directly after a classification
 * pass. A field the projection drops does not exist, whatever the objects upstream held.
 *
 * These tests pin both ends: what the ingest writes, and what the seed reads back out of it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildMeta, mergeRows } = require('../../scripts/ingestion/ats-jobs-ingestion.js');
const { readBoardVerdicts, verdictFields } = require('../../backend/seed/board-ref.js');

const posting = (over) => ({
    title: 'Forward Deployed Engineer',
    company: 'Palantir',
    source: 'lever',
    apply_url: 'https://jobs.lever.co/palantir/774cf5c9',
    skills: ['Go'],
    verification: 'ATS feed returned this posting on 2026-12-08',
    ...over,
});

const BOARDS_SEEN = [
    { source: 'lever', company: 'Palantir', slug: 'palantir', returned: 2, included: 2, state: 'ok', state_reason: '' },
    { source: 'workable', company: 'Dopay', slug: 'dopay', returned: 0, included: 0, state: 'empty', state_reason: 'answered 200 with no postings, and this board has never offered any' },
    { source: 'lever', company: 'Ajax', slug: 'ajax', returned: 0, included: 0, error: 'HTTP 0: timeout', state: 'error', state_reason: 'the request did not complete' },
];

test('the file the ingest writes carries the verdict of every board, not only its outcome', () => {
    const meta = buildMeta([posting(), posting({ apply_url: 'https://jobs.lever.co/palantir/a49d4181' })], BOARDS_SEEN, {});
    const byCompany = Object.fromEntries(meta.boards.map((board) => [board.company, board]));

    assert.strictEqual(byCompany.Palantir.state, 'ok');
    assert.strictEqual(byCompany.Palantir.state_reason, '');
    assert.strictEqual(byCompany.Dopay.state, 'empty');
    assert.match(byCompany.Dopay.state_reason, /answered 200 with no postings/);
    assert.strictEqual(byCompany.Ajax.state, 'error');
    assert.match(byCompany.Ajax.state_reason, /did not complete/);
    // the old field keeps its meaning: a reader of outcome is not left with a new vocabulary
    assert.strictEqual(byCompany.Palantir.outcome, 'ok');
    assert.match(byCompany.Ajax.outcome, /^failed:/);
});

test('the seed reads back what the ingest wrote, and carries it onto the row with its moment', () => {
    const meta = buildMeta([posting()], BOARDS_SEEN, {});
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-verdict-'));
    const file = path.join(dir, 'jobs-live.json');
    fs.writeFileSync(file, JSON.stringify({ meta, jobs: [posting()] }));

    const { verdicts, generated } = readBoardVerdicts(file);
    assert.strictEqual(verdicts.size, 3);
    assert.deepStrictEqual(verdicts.get('workable|Dopay'), { state: 'empty', reason: 'answered 200 with no postings, and this board has never offered any' });
    assert.strictEqual(verdicts.get('lever|Ajax').state, 'error');
    assert.strictEqual(generated, meta.generated);
    assert.deepStrictEqual(verdictFields(verdicts.get('lever|Palantir'), generated), { board_state: 'ok', board_state_at: meta.generated });

    // the shipped file today carries outcome and no state: that reads as no verdict, not as ok
    fs.writeFileSync(file, JSON.stringify({ meta: { generated: '2026-12-08', boards: [{ source: 'lever', company: 'Palantir', outcome: 'ok' }] }, jobs: [] }));
    assert.strictEqual(readBoardVerdicts(file).verdicts.size, 0);

    // and a verdict with no date on the file becomes no verdict at all on the row
    fs.writeFileSync(file, JSON.stringify({ meta: { boards: [{ source: 'lever', company: 'Palantir', state: 'ok' }] }, jobs: [] }));
    const undated = readBoardVerdicts(file);
    assert.strictEqual(undated.verdicts.size, 1);
    assert.deepStrictEqual(verdictFields(undated.verdicts.get('lever|Palantir'), undated.generated), {});
});

test('a board that timed out keeps its previous rows and is still reported as an error', () => {
    // the measured case: lever:ajax timed out during a pass and kept its rows, and the same board
    // answered 200 with 184 postings minutes later - a live timeout, not a ref problem
    const existing = [posting({ company: 'Ajax', apply_url: 'https://jobs.lever.co/ajax/1' })];
    const { rows, added } = mergeRows(existing, []);
    assert.strictEqual(added, 0);
    assert.strictEqual(rows.length, 1, 'a board that failed must not lose the postings it already had');

    const meta = buildMeta(rows, [BOARDS_SEEN[2]], {});
    assert.strictEqual(meta.boards[0].state, 'error');
    assert.strictEqual(meta.boards[0].returned, 0);
    assert.strictEqual(rows[0].company, 'Ajax');
});
