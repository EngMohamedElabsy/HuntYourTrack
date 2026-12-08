#!/usr/bin/env node
/*
 * Prints the evidence that the connector registry matches the boards the ingest actually reads.
 *
 * One command, one output, before and after side by side: what the table holds per family, what the
 * inventory says the boards are, the rows a reconcile would remove, and every board's verdict with
 * its postings count in the vocabulary the ingest uses. A reader should not have to hold two runs
 * next to each other, and should not have to translate a status list: a board that answers 200 with
 * nothing and a board whose ref is wrong are different words here, because
 * backend/lib/board-probe.js is what the ingest, the seed and this script all classify with.
 *
 * Read-only. Every statement is a SELECT, the feeds are only read, and nothing is written to the
 * database, so it is safe to run against a registry someone else is using. It never repairs
 * anything: the seed is the only writer.
 *
 *   node scripts/ci/verify-connector-boards.js              the full report
 *   node scripts/ci/verify-connector-boards.js --boards-only skip the database, probe the feeds
 *   node scripts/ci/verify-connector-boards.js --json       machine-readable
 */
const path = require('path');
const { BOARDS, FETCHERS } = require(path.join(__dirname, '..', 'ingestion', 'ats-jobs-ingestion.js'));
const { buildInventory } = require(path.join(__dirname, '..', '..', 'backend', 'seed', 'connectors.js'));
const { reconcileBoards } = require(path.join(__dirname, '..', '..', 'backend', 'seed', 'board-ref.js'));
const { classifyBoard, statusFromError } = require(path.join(__dirname, '..', '..', 'backend', 'lib', 'board-probe.js'));

const argv = process.argv.slice(2);
const boardsOnly = argv.includes('--boards-only');
const asJson = argv.includes('--json');

/** runs jobs with at most `limit` in flight, keeping the output in input order */
async function pool(items, limit, worker) {
    const out = new Array(items.length);
    let next = 0;
    const runners = new Array(Math.min(limit, items.length)).fill(0).map(async () => {
        for (;;) {
            const index = next++;
            if (index >= items.length) return;
            out[index] = await worker(items[index]);
        }
    });
    await Promise.all(runners);
    return out;
}

async function readRegistry() {
    const mysql = require(path.join(__dirname, '..', '..', 'backend', 'db', 'mysql.js'));
    const held = await mysql.queryAll(
        `SELECT c.id, c.ats_name, c.employer_name, c.board_ref, c.enabled, c.last_checked_at, c.last_status,
                JSON_UNQUOTE(JSON_EXTRACT(c.config, '$.board_state')) AS board_state,
                (SELECT COUNT(*) FROM provider_connector_runs r WHERE r.connector_id = c.id) AS runs
           FROM provider_connectors c
          WHERE c.ats_name IS NOT NULL`
    );
    await mysql.pool.end().catch(() => {});
    return held;
}

function tally(rows, keyOf) {
    const map = new Map();
    for (const row of rows) {
        const key = keyOf(row);
        map.set(key, (map.get(key) || 0) + 1);
    }
    return [...map.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
}

async function probeBoards(boardRows) {
    return pool(boardRows, 6, async (row) => {
        const board = { source: row.ats_name, slug: row.board_ref, company: row.employer_name };
        const fetcher = FETCHERS[board.source];
        if (!fetcher || !board.slug) {
            return { ...row, postings: null, verdict: classifyBoard({ status: null, postings: null, refKnown: false }) };
        }
        const result = await fetcher(board, { limit: 1 }).catch((err) => ({ rows: [], error: `threw: ${err.message}` }));
        const postings = result.error ? null : (typeof result.raw === 'number' ? result.raw : result.rows.length);
        // the ref came from the inventory, which resolves it from the board list, so it is a real board
        const verdict = classifyBoard({ status: statusFromError(result.error), postings, refKnown: true });
        return { ...row, postings, verdict };
    });
}

function print(report) {
    const line = (label, value) => console.log(`${label.padEnd(34)} ${value}`);
    console.log('=== connector boards ===');
    if (report.inventory) {
        console.log('--- inventory (what the seed would produce from the jobs table)');
        line('boards in the inventory', report.inventory.boards);
        line('boards with no resolvable slug', report.inventory.boardsWithoutSlug);
    }
    if (report.registry) {
        console.log('--- registry (what the table holds now)');
        line('ats rows held', report.registry.total);
        for (const [source, count] of report.registry.byFamily) line(`  ${source}`, count);
        if (report.registry.duplicates.length) {
            console.log(`--- duplicated on (ats_name, employer_name): ${report.registry.duplicates.length} board(s)`);
            for (const dup of report.registry.duplicates) {
                console.log(`  ${dup.key}: ${dup.rows.length} rows -> ${dup.rows.map((r) => `id ${r.id} ref ${JSON.stringify(r.board_ref)}`).join(', ')}`);
            }
        } else {
            console.log('--- duplicated on (ats_name, employer_name): none');
        }
        if (report.reconcile) {
            console.log('--- reconcile (what a seed run would change)');
            line('would remove', report.reconcile.remove.length);
            line('would retire (has run history)', report.reconcile.retire.length);
            line('ats rows after a reconcile', report.reconcile.after);
            for (const row of report.reconcile.remove) console.log(`  remove ${row.ats_name}:${row.employer_name} (${JSON.stringify(row.board_ref)})`);
            for (const row of report.reconcile.retire) console.log(`  retire ${row.ats_name}:${row.employer_name} (${JSON.stringify(row.board_ref)})`);
        }
        console.log('--- ingest verdict already on the rows');
        if (!report.verdicts.total) {
            console.log('  no verdict yet: no connector row carries one, which is the state until a collector run writes meta.boards');
        } else {
            for (const [state, count] of report.verdicts.byState) line(`  ${state}`, count);
            if (report.verdicts.without) line('  no verdict yet', report.verdicts.without);
        }
    }
    console.log('--- live verdict per board');
    const byFamily = new Map();
    for (const row of report.probes) {
        if (!byFamily.has(row.ats_name)) byFamily.set(row.ats_name, { boards: 0, ok: 0, empty: 0, 'suspect-ref': 0, gone: 0, error: 0, postings: 0 });
        const family = byFamily.get(row.ats_name);
        family.boards += 1;
        family[row.verdict.state] += 1;
        if (typeof row.postings === 'number') family.postings += row.postings;
    }
    const widths = [18, 8, 6, 8, 9, 6, 7, 10];
    const cell = (value, index) => String(value).padEnd(widths[index]);
    console.log(`  ${['family', 'boards', 'ok', 'empty', 'suspect', 'gone', 'error', 'postings'].map(cell).join('')}`);
    for (const [family, counts] of byFamily) {
        const row = [family, counts.boards, counts.ok, counts.empty, counts['suspect-ref'], counts.gone, counts.error, counts.postings];
        console.log(`  ${row.map(cell).join('')}`);
    }
    const notOk = report.probes.filter((row) => row.verdict.state !== 'ok');
    if (notOk.length) {
        console.log(`--- boards that are not ok (${notOk.length})`);
        for (const row of notOk) console.log(`  ${row.ats_name}:${row.board_ref} -> ${row.verdict.state}: ${row.verdict.reason}`);
    }
    console.log('--- read-only: this script wrote nothing');
}

async function main() {
    const report = { probes: [] };
    let inventoryRows = [];
    if (!boardsOnly) {
        const inventory = await buildInventory();
        inventoryRows = inventory.rows.filter((row) => row.ats_name);
        report.inventory = { boards: inventory.summary.boards, boardsWithoutSlug: inventory.summary.boardsWithoutSlug || 0 };
        const held = await readRegistry();
        const duplicates = [];
        for (const [key, rows] of tally(held, (row) => `${row.ats_name}|${row.employer_name}`)) {
            if (rows > 1) duplicates.push({ key, rows: held.filter((row) => `${row.ats_name}|${row.employer_name}` === key) });
        }
        report.registry = {
            total: held.length,
            byFamily: tally(held, (row) => row.ats_name),
            duplicates,
        };
        const { remove, retire } = reconcileBoards(held, inventoryRows);
        report.reconcile = { remove, retire, after: held.length - remove.length };
        report.verdicts = {
            total: held.filter((row) => row.board_state).length,
            byState: tally(held.filter((row) => row.board_state), (row) => row.board_state),
            without: held.filter((row) => !row.board_state).length,
        };
    } else {
        inventoryRows = BOARDS
            .filter((board) => board.company)
            .map((board) => ({ ats_name: board.source, employer_name: board.company, board_ref: board.slug }));
    }
    report.probes = await probeBoards(inventoryRows);
    if (asJson) console.log(JSON.stringify(report, null, 2));
    else print(report);
}

main().then(() => process.exit(0)).catch((err) => {
    console.error(`[verify-connector-boards] ${err.message}`);
    process.exit(1);
});
