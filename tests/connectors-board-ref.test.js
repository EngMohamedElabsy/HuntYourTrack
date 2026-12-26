'use strict';
/**
 * A connector's board_ref is the slug its API answers on, never the employer's display name.
 *
 * The registry stored the label, and the cost was every board row: measured live 2026-12-08,
 * api.lever.co/v0/postings/palantir answers 200 with 305 postings while .../Palantir is 404, and
 * the same holds for tsmg (4514), weloglobal (459), certik (28) and the other nine Lever boards.
 * All 57 employer boards in the ingest list spell the slug and the label differently, so the
 * twelve rows a check reached first were a sample, not the whole defect.
 *
 * These tests fail if the seed goes back to writing a label, or if the shipped file drifts from
 * the board list it is generated from.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { BOARDS } = require('../scripts/ingestion/ats-jobs-ingestion.js');
const { buildBoardIndex, slugForBoard, isSlugShaped, uniqueBoardRows, reconcileBoards, verdictFields } = require('../backend/seed/board-ref');

const index = buildBoardIndex(BOARDS);
const ROOT = path.join(__dirname, '..');
// Amazon.jobs is a search feed with no employer board, so it carries no label and no ref; every
// other entry in the list is a board an employer runs, and each one must resolve to its slug.
const BOARD_LIST = BOARDS.filter((board) => String(board.company || '').trim());

test('every board resolves to its own slug, from its label and from its slug', () => {
    assert.ok(BOARD_LIST.length > 0, 'the ingest board list is empty');
    for (const board of BOARD_LIST) {
        assert.strictEqual(slugForBoard(index, board.source, board.company), board.slug,
            `${board.source}: the label ${JSON.stringify(board.company)} must resolve to ${board.slug}`);
        assert.strictEqual(slugForBoard(index, board.source, board.slug), board.slug,
            `${board.source}: the slug ${board.slug} must resolve to itself`);
    }
});

test('a display name is not slug shaped, and the resolver never hands one back', () => {
    // the exact shape the registry had
    assert.strictEqual(isSlugShaped('Welo Global'), false);
    assert.strictEqual(isSlugShaped('Scale AI'), false);
    assert.strictEqual(isSlugShaped('weloglobal'), true);
    // resolved, not passed through
    assert.strictEqual(slugForBoard(index, 'lever', 'Welo Global'), 'weloglobal');
    assert.strictEqual(slugForBoard(index, 'greenhouse', 'Acutech Group'), 'acutechgroupinc');
    // a name no board claims resolves to nothing rather than to itself
    assert.strictEqual(slugForBoard(index, 'lever', 'Welo Global Holdings'), null);
    assert.strictEqual(slugForBoard(index, 'unknown-ats', 'Palantir'), null);
    for (const board of BOARD_LIST) {
        assert.ok(isSlugShaped(slugForBoard(index, board.source, board.company)),
            `${board.source}: ${board.company} resolved to something that is not a slug`);
    }
});

test('the shipped connector file names a slug on every board row', () => {
    const doc = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend', 'data', 'provider-connectors.json'), 'utf8'));
    const boardRows = (doc.rows || []).filter((row) => row.feed_kind === 'board');
    assert.ok(boardRows.length >= 50, `expected the employer boards in the file, found ${boardRows.length}`);
    for (const row of boardRows) {
        assert.ok(isSlugShaped(row.board_ref),
            `${row.provider}: board_ref ${JSON.stringify(row.board_ref)} is a display name, not a slug`);
        const ref = String(row.source_ref || '');
        if (ref.includes(':')) {
            assert.strictEqual(row.board_ref, ref.slice(ref.indexOf(':') + 1).trim(),
                `${row.provider}: board_ref must be the slug source_ref already names`);
        }
    }
});

test('every board row names a board that exists, in the exact case the feed answers on', () => {
    // a shape check is not enough: "Palantir" has no space and is still 404 at api.lever.co,
    // because the slug is lowercase. Only equality with the board list's own slug proves it.
    const known = new Set(BOARD_LIST.map((board) => `${board.source}:${board.slug}`));
    const doc = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend', 'data', 'provider-connectors.json'), 'utf8'));
    const boardRows = (doc.rows || []).filter((row) => row.feed_kind === 'board' && row.board_ref);
    assert.ok(boardRows.length > 0);
    for (const row of boardRows) {
        assert.ok(known.has(`${row.connector_name}:${row.board_ref}`),
            `${row.provider}: ${row.connector_name}:${row.board_ref} is not a board the ingest reads`);
    }
});

test('a search feed row names the feed it comes from and claims no board', () => {
    const doc = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend', 'data', 'provider-connectors.json'), 'utf8'));
    const feedRows = (doc.rows || []).filter((row) => row.feed_kind === 'search_feed');
    assert.ok(feedRows.length > 0, 'the file ships no search feed row');
    for (const row of feedRows) {
        assert.equal(String(row.board_ref || ''), '', `${row.provider}: a search feed row must not carry a board reference`);
        assert.ok(String(row.feed_ref || '').trim(), `${row.provider}: a search feed row carries no feed reference`);
        assert.equal(String(row.connector_name || ''), String(row.feed_ref), `${row.provider}: connector_name and feed_ref name different sources`);
    }
});

test('no board in the ingest list ships its label as a ref', () => {
    const doc = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend', 'data', 'provider-connectors.json'), 'utf8'));
    const labels = new Set(BOARD_LIST.map((board) => String(board.company).trim()));
    for (const row of (doc.rows || [])) {
        if (!row.board_ref) continue;
        assert.strictEqual(labels.has(String(row.board_ref).trim()), false,
            `${row.provider}: board_ref ${JSON.stringify(row.board_ref)} is an employer label`);
    }
});

test('a board is one row per employer, so a slug change updates it instead of adding a row', () => {
    // the shape the old unique key (ats_name, board_ref) produced: the same board twice, once
    // keyed by the name it used to store and once by the slug
    const rows = [
        { ats_name: 'lever', employer_name: 'Palantir', board_ref: 'Palantir' },
        { ats_name: 'lever', employer_name: 'Palantir', board_ref: 'palantir' },
        { ats_name: 'lever', employer_name: 'TSMG', board_ref: 'tsmg' },
        { ats_name: null, employer_name: 'Some provider', board_ref: null },
        { ats_name: null, employer_name: 'Some provider', board_ref: null },
    ];
    const { rows: kept, duplicates } = uniqueBoardRows(rows);
    assert.strictEqual(duplicates.length, 1, 'the second Palantir row must be dropped, not upserted over the first');
    assert.strictEqual(kept.filter((row) => row.ats_name === 'lever').length, 2);
    // non-board rows keep their own identity: uq_provider_connector enforces one row per provider
    assert.strictEqual(kept.filter((row) => !row.ats_name).length, 2);
});

test('the connector table keys a board row on the employer, not on the address', () => {
    // The migrations live in one folder per role; the manifest says which one, so this test does
    // not have to be edited again when a file moves between folders.
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'mysql', 'manifest.json'), 'utf8'));
    const entry = manifest.migrations.find((m) => m.file === '020_connector_board_identity.sql');
    assert.ok(entry, 'the migration that rekeys provider_connectors is missing from the manifest');
    const file = path.join(ROOT, 'database', 'mysql', entry.folder, entry.file);
    assert.ok(fs.existsSync(file), 'the migration that rekeys provider_connectors is missing');
    const sql = fs.readFileSync(file, 'utf8');
    assert.match(sql, /ADD UNIQUE KEY uq_connector_board_employer \(ats_name, employer_name\)/);
    // the duplicates the old key left behind are removed first, or the ALTER cannot run
    assert.match(sql, /DELETE stale/);
});

test('a reconcile leaves one row per board, removes the ones a run no longer produces, and retires the ones with history', () => {
    const produced = [
        { ats_name: 'lever', employer_name: 'Palantir', board_ref: 'palantir' },
        { ats_name: 'lever', employer_name: 'TSMG', board_ref: 'tsmg' },
    ];
    const held = [
        // the measured shape: one board held twice, a name-keyed row and a slug-keyed row
        { id: 1, ats_name: 'lever', employer_name: 'Palantir', board_ref: 'Palantir', runs: 0, last_checked_at: null },
        { id: 2, ats_name: 'lever', employer_name: 'Palantir', board_ref: 'palantir', runs: 4, last_checked_at: '2026-12-08 21:00:00' },
        { id: 3, ats_name: 'lever', employer_name: 'TSMG', board_ref: 'TSMG', runs: 0, last_checked_at: null },
        // a board whose label resolved to nothing, so the row carries a null ref
        { id: 4, ats_name: 'lever', employer_name: 'Gone Employer', board_ref: null, runs: 0, last_checked_at: null },
        // a board that left the jobs table but has been checked: its runs cascade, so it is retired
        { id: 5, ats_name: 'lever', employer_name: 'Checked Employer', board_ref: 'checked', runs: 9, last_checked_at: '2026-12-07 09:00:00' },
    ];
    const { remove, retire, keep } = reconcileBoards(held, produced);
    assert.deepStrictEqual(keep.map((r) => r.id), [2, 3], 'the checked Palantir row survives the name-keyed copy');
    assert.deepStrictEqual(remove.map((r) => r.id).sort(), [1, 4]);
    assert.deepStrictEqual(retire.map((r) => r.id), [5]);
});

test('the surviving row of a duplicated board is the one that agrees with the inventory', () => {
    const produced = [{ ats_name: 'lever', employer_name: 'Palantir', board_ref: 'palantir' }];
    // neither copy has been checked: the slug-keyed row is the right one to keep, and it is the
    // newer id, so "keep the oldest row" would keep the display name forever
    const held = [
        { id: 7, ats_name: 'lever', employer_name: 'Palantir', board_ref: 'Palantir', runs: 0, last_checked_at: null },
        { id: 9, ats_name: 'lever', employer_name: 'Palantir', board_ref: 'palantir', runs: 0, last_checked_at: null },
    ];
    const { remove, keep } = reconcileBoards(held, produced);
    assert.deepStrictEqual(keep.map((r) => r.id), [9]);
    assert.deepStrictEqual(remove.map((r) => r.id), [7]);
    // but a checked row outranks a stale ref: history is not thrown away for a tidy column
    const checked = [
        { id: 3, ats_name: 'lever', employer_name: 'Palantir', board_ref: 'Palantir', runs: 5, last_checked_at: '2026-12-01 10:00:00' },
        { id: 4, ats_name: 'lever', employer_name: 'Palantir', board_ref: 'palantir', runs: 0, last_checked_at: null },
    ];
    const second = reconcileBoards(checked, produced);
    assert.deepStrictEqual(second.keep.map((r) => r.id), [3]);
});

test('a verdict puts a word, a sentence and a moment on the row, and nothing at all when it has none', () => {
    const fields = verdictFields({ state: 'suspect-ref', reason: 'answered 200 with no postings at a ref that is not a board the ingest reads; 13 stored before' }, '2026-12-08');
    assert.deepStrictEqual(fields, {
        board_state: 'suspect-ref',
        board_state_reason: 'answered 200 with no postings at a ref that is not a board the ingest reads; 13 stored before',
        board_state_at: '2026-12-08',
    });
    // the word alone is never enough to present a verdict: the moment travels with it, or neither does
    assert.strictEqual(verdictFields({ state: 'ok' }, '2026-12-08').board_state_at, '2026-12-08');
    assert.deepStrictEqual(verdictFields({ state: 'ok', reason: 'answered 200' }, ''), {});
    assert.deepStrictEqual(verdictFields({ state: 'suspect-ref', reason: 'answered 200' }, undefined), {});
    // no reason is a missing key, not an empty sentence
    assert.deepStrictEqual(Object.keys(verdictFields({ state: 'ok' }, '2026-12-08')).sort(), ['board_state', 'board_state_at']);
    // absent means nothing is known: not an empty string, not a null
    assert.deepStrictEqual(verdictFields(null, '2026-12-08'), {});
    assert.deepStrictEqual(verdictFields({ state: '' }, '2026-12-08'), {});
    assert.deepStrictEqual(verdictFields({}, '2026-12-08'), {});
});

test('the board verifier reports and never writes', () => {
    const file = path.join(ROOT, 'scripts', 'ci', 'verify-connector-boards.js');
    assert.ok(fs.existsSync(file), 'the one-command verifier is missing');
    const source = fs.readFileSync(file, 'utf8');
    // the whole point of running it against a registry someone else is using
    for (const write of ['INSERT ', 'UPDATE ', 'DELETE ', 'REPLACE ', 'ALTER ', 'DROP ']) {
        assert.strictEqual(source.includes(write), false, `the verifier must not contain ${write.trim()}`);
    }
    // and it must speak the same vocabulary as the ingest rather than inventing a status list
    assert.match(source, /require\(path\.join\(__dirname, '..', '..', 'backend', 'lib', 'board-probe\.js'\)\)/);
    assert.match(source, /no verdict yet/);
});
