#!/usr/bin/env node
/*
 * Recompute the jobs file's meta block from the rows it ships with.
 *
 * The meta block quotes counts over the rows - with_skills, with_salary_stated, by_country,
 * by_source, total_available - so a change to the rows without the block is a claim the file can no
 * longer back. buildMeta is the ingestion's own function and the only thing that knows what the
 * block means; this tool calls it, so there is one definition of meta and no second opinion.
 *
 * The per-run counters (fetched_this_run, duplicate_urls_skipped, dropped_over_total_cap) and the
 * board table are carried over from the file: they record what a run saw, and no row remembers it.
 * So are board_allocation, stale_check and row_budget, which buildMeta only fills when a run passes
 * its own counters in. Leaving those three out made --check call the shipped block stale on every
 * clean checkout, on keys no run had changed.
 *
 *   node scripts/ci/recompute-jobs-meta.js          rewrite the file in place
 *   node scripts/ci/recompute-jobs-meta.js --check  exit 1 when the block would change
 *
 * Both modes print how old `generated` is before they say anything else. Nothing in this tool
 * moves that date - it belongs to the ingestion run that wrote the file - so a green check on a
 * block generated eight days ago is a true statement about the rows and a stale statement about
 * the market. The age line is what makes the difference visible without failing a build over a
 * calendar.
 */
const fs = require('fs');
const path = require('path');
const { buildMeta } = require('../ingestion/ats-jobs-ingestion.js');

const FILE = process.env.JOBS_FILE || path.join(__dirname, '..', '..', 'frontend', 'data', 'jobs-live.json');

/**
 * Keys that record what a run saw; a rebuild from the rows cannot prove or disprove them.
 *
 * `generated` and `notes` are here because buildMeta stamps both with the day it runs: the date
 * the file was written and the sentence that says "fetched live on <that day>". Rebuilding them
 * from the rows stamps today instead, so comparing them made --check report the shipped block
 * stale on the morning after it was written, on two keys no row had changed. A check that fails
 * every day it is not re-run is a check nobody reads. Everything the rows can prove - the counts,
 * the board table, the totals - is still compared.
 */
const RUN_ONLY = ['board_allocation', 'stale_check', 'row_budget', 'generated', 'notes'];

// The clock, kept out of the comparison and reported instead: it says when an ingestion run last
// wrote the file, which no row can prove and no rebuild can improve.
const CLOCK_KEY = 'generated';

function generatedAge(generated) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(generated || ''))) return null;
    const today = new Date().toISOString().slice(0, 10);
    return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${generated}T00:00:00Z`)) / 86400000);
}

function ageLine(generated) {
    const days = generatedAge(generated);
    if (days === null) return 'meta has no generated date';
    if (days === 0) return `meta last generated today (${generated})`;
    if (days === 1) return `meta last generated ${generated} (1 day ago)`;
    if (days > 1) return `meta last generated ${generated} (${days} days ago)`;
    return `meta generated ${generated}, which is ${-days} day(s) in the future`;
}

function boardStatsFromMeta(meta) {
    return (meta.boards || []).map((b) => {
        const stat = {
            source: b.source,
            company: b.company,
            returned: b.returned,
            included: b.included,
            dropped: b.dropped,
            truncated: b.truncated,
            state: b.state,
            state_reason: b.state_reason,
        };
        // the file records a failure as "failed: <reason>"; buildMeta reads a reason
        const outcome = String(b.outcome || '');
        if (outcome.startsWith('failed:')) stat.error = outcome.slice('failed:'.length).trim();
        return stat;
    });
}

function recompute(file) {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf-8'));
    const rows = Array.isArray(parsed.jobs) ? parsed.jobs : [];
    const meta = parsed.meta || {};
    const runCounts = {
        fetchedThisRun: meta.fetched_this_run || 0,
        duplicateKeys: meta.duplicate_urls_skipped || 0,
        overTotalCap: meta.dropped_over_total_cap || 0,
    };
    const rebuilt = buildMeta(rows, boardStatsFromMeta(meta), runCounts);
    // A writer must not delete a key it does not own. with_picture is written by
    // scripts/ingestion/lib/posting-image-stamp.js, and a recompute that dropped it left the file
    // describing fewer pictures than it ships - which is how the settle command found it: on a
    // clean tree it rewrote the meta and removed a number nothing else would put back.
    for (const key of Object.keys(meta)) {
        if (Object.prototype.hasOwnProperty.call(rebuilt, key)) continue;
        if (RUN_ONLY.indexOf(key) !== -1) continue;
        rebuilt[key] = meta[key];
    }
    // carry the run counters over, and drop them when the file does not carry them either: the
    // rebuilt block then describes exactly what the rows can prove, plus what the file already said
    for (const key of RUN_ONLY) {
        if (Object.prototype.hasOwnProperty.call(meta, key)) rebuilt[key] = meta[key];
        else delete rebuilt[key];
    }
    return { parsed, rebuilt, meta };
}

if (require.main === module) {
    const check = process.argv.includes('--check');
    const { parsed, rebuilt, meta } = recompute(FILE);
    const changed = Object.keys(rebuilt).filter((k) => JSON.stringify(rebuilt[k]) !== JSON.stringify(meta[k]));
    console.log(ageLine(meta[CLOCK_KEY]));
    if (check) {
        if (changed.length) {
            console.error(`meta is stale: ${changed.join(', ')}`);
            process.exit(1);
        }
        console.log('meta matches the rows it ships with');
    } else {
        parsed.meta = rebuilt;
        fs.writeFileSync(FILE, `${JSON.stringify(parsed, null, 2)}\n`);
        console.log(changed.length ? `meta recomputed: ${changed.join(', ')}` : 'meta already matched the rows');
    }
}

module.exports = { recompute, boardStatsFromMeta, generatedAge, ageLine, RUN_ONLY, CLOCK_KEY };
