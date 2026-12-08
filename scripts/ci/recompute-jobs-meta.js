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
 *
 *   node scripts/ci/recompute-jobs-meta.js          rewrite the file in place
 *   node scripts/ci/recompute-jobs-meta.js --check  exit 1 when the block would change
 */
const fs = require('fs');
const path = require('path');
const { buildMeta } = require('../ingestion/ats-jobs-ingestion.js');

const FILE = path.join(__dirname, '..', '..', 'frontend', 'data', 'jobs-live.json');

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
    return { parsed, rebuilt, meta };
}

if (require.main === module) {
    const check = process.argv.includes('--check');
    const { parsed, rebuilt, meta } = recompute(FILE);
    const changed = Object.keys(rebuilt).filter((k) => JSON.stringify(rebuilt[k]) !== JSON.stringify(meta[k]));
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

module.exports = { recompute, boardStatsFromMeta };
