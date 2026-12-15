/*
 * Hold the ceiling on catalogue rows the repository cannot re-read.
 *
 * A row the repository cannot re-read is a claim it cannot back: nothing here can fetch it again,
 * so if the page behind it moves or dies, the catalogue keeps asserting it. On the 10,069-row
 * catalogue of 11 Dec that is 1,713 rows, and the number is printed on the site rather than
 * hidden (README.md, and the connections panel the API serves).
 *
 * The decision beside this check (docs/project/decision-unsourced-rows.md) is that the rows stay,
 * the number stays visible, and the count may only fall. So this check is a ceiling, not a floor:
 *
 *   - more unbacked rows than the recorded ceiling   -> red, with the platforms that grew
 *   - the same or fewer                              -> ok; when it is fewer, the ceiling should
 *                                                       come down in the same commit
 *   - the registry's catalogueRows disagreeing with the catalogue on disk -> red, because a
 *     ceiling measured against a different number of rows is not a ceiling
 *
 * The count comes from backend/lib/pipeline-connections.js, the same function /api/v1/connections
 * serves, so the check and the panel cannot disagree about the number they print.
 *
 *   node scripts/ci/verify-unbacked-rows.js            # the check
 *   node scripts/ci/verify-unbacked-rows.js --record   # re-measure, and write the measurement
 *
 * --record exists because the check names a measurement, not only a limit: the ceiling was measured
 * against 10,063 catalogue rows on 12 December, and the 15 December harvest shipped 10,276 while the
 * number of unbacked rows did not move at all (1,711 both nights). The check was right to refuse -
 * a ceiling measured against a different catalogue is not a ceiling - and the only way to clear it
 * was a person editing a registry by hand, which is how the number drifts from the data it describes.
 * So the nightly re-measures in the same commit as the data, exactly as data-floor.js --raise does,
 * and the ceiling itself may only come down.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const REGISTRY = path.join(ROOT, 'database', 'registry', 'unbacked-catalogue-rows.json');

/**
 * @param {{counts: {catalogueRows: number}, unaccounted: {total: number, list: {name: string, rows: number}[]}}} state
 *        the object backend/lib/pipeline-connections.js connectionsState() returns
 * @param {{ceiling: number, catalogueRows?: number}} registry the recorded ceiling
 * @returns {string[]} problems; empty means the catalogue is inside the ceiling
 */
function verify(state, registry) {
    const problems = [];
    const ceiling = Number(registry && registry.ceiling);
    if (!Number.isFinite(ceiling)) {
        problems.push('the registry records no numeric ceiling, so there is nothing to hold');
        return problems;
    }
    const total = Number(state && state.unaccounted && state.unaccounted.total);
    if (!Number.isFinite(total)) {
        problems.push('the connections state carries no unaccounted total, so the number cannot be checked');
        return problems;
    }
    const rows = Number(state.counts && state.counts.catalogueRows);
    if (registry.catalogueRows !== undefined && Number(registry.catalogueRows) !== rows) {
        problems.push(`the registry was measured on ${registry.catalogueRows} catalogue row(s) and the catalogue holds ${rows}: re-measure and record the new ceiling`);
    }
    if (total > ceiling) {
        const over = total - ceiling;
        const named = (state.unaccounted.list || [])
            .filter((entry) => entry && entry.rows)
            .slice(0, 6)
            .map((entry) => `${entry.name} ${entry.rows}`)
            .join(', ');
        problems.push(`${total} catalogue row(s) have no named source, ${over} more than the ceiling of ${ceiling}. The largest groups: ${named}`);
    }
    return problems;
}

/** the registry document with this run's measurement in it; the ceiling itself never rises */
function recorded(state, registry, today) {
    const total = Number(state.unaccounted.total);
    const ceiling = Math.min(Number(registry.ceiling), total);
    return Object.assign({}, registry, {
        measuredAt: today,
        catalogueRows: Number(state.counts.catalogueRows),
        ceiling,
    });
}

function main() {
    const { connectionsState } = require('../../backend/lib/pipeline-connections');
    const registry = JSON.parse(fs.readFileSync(REGISTRY, 'utf8'));
    const state = connectionsState(ROOT);
    if (process.argv.includes('--record')) {
        const total = Number(state.unaccounted.total);
        const next = recorded(state, registry, new Date().toISOString().slice(0, 10));
        fs.writeFileSync(REGISTRY, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
        const moved = [];
        if (next.catalogueRows !== registry.catalogueRows) moved.push(`catalogueRows ${registry.catalogueRows} -> ${next.catalogueRows}`);
        if (next.ceiling !== registry.ceiling) moved.push(`ceiling ${registry.ceiling} -> ${next.ceiling}`);
        console.log(`[unbacked] measured ${total} unbacked row(s) of ${next.catalogueRows}${moved.length ? ` (${moved.join(', ')})` : ' (nothing moved)'}`);
        return;
    }
    const problems = verify(state, registry);
    if (problems.length) {
        for (const problem of problems) console.error(`UNBACKED-ROWS ${problem}`);
        console.error('UNBACKED-ROWS the catalogue grew a claim the repository cannot re-read; add a collector for the platform, or lower the rows');
        process.exit(1);
    }
    const total = state.unaccounted.total;
    const headroom = registry.ceiling - total;
    console.log(`ok unbacked rows: ${total} of ${state.counts.catalogueRows} catalogue row(s) have no named source, ceiling ${registry.ceiling}${headroom > 0 ? `, ${headroom} below it: lower the ceiling to ${total} in the commit that explains why` : ''}`);
}

if (require.main === module) main();

module.exports = { verify, main, recorded, REGISTRY };
