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
const { buildBoardIndex, slugForBoard, isSlugShaped } = require('../backend/seed/board-ref');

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
    const boardRows = (doc.rows || []).filter((row) => row.connector_type === 'ats');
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
    const boardRows = (doc.rows || []).filter((row) => row.connector_type === 'ats' && row.board_ref);
    assert.ok(boardRows.length > 0);
    for (const row of boardRows) {
        assert.ok(known.has(`${row.connector_name}:${row.board_ref}`),
            `${row.provider}: ${row.connector_name}:${row.board_ref} is not a board the ingest reads`);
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
