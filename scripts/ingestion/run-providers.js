#!/usr/bin/env node
/**
 * Provider connector orchestrator.
 *
 * One module per provider (scripts/ingestion/providers/), each carrying a name, a fetch, a transform
 * and the fields a row must fill. This file runs them one at a time, in isolation: a provider that
 * throws, times out or answers garbage is caught here, counted, and reported, and the providers
 * after it still run. Every provider gets its own retry budget, its own incremental state file, and
 * exactly one line in the run report.
 *
 * What it will not do:
 *   - publish a row that fails validation. The record is counted with the field it was missing and
 *     dropped, and the row the catalogue already held for that course is left alone.
 *   - fill a field the provider does not produce. The merge keeps what the previous row carried for
 *     those keys (the site's own track and faculty labels, for example) and nothing is invented.
 *   - shrink the catalogue. Rows are merged by course URL, so a thin run changes nothing.
 *
 * Usage:
 *   node scripts/ingestion/run-providers.js [--only=mit-ocw] [--dry-run] [--concurrency=4]
 *                                           [--limit=N] [--no-state] [--quiet]
 */

const fs = require('fs');
const path = require('path');

const providers = require('./providers');
const { validateRecord, inventedFields } = require('./providers/lib/validate');
const { plainText } = require('./providers/lib/text');

const ROOT_DIR = path.join(__dirname, '..', '..');
const REGISTRY_CATALOGUE = path.join(ROOT_DIR, 'database', 'registry', 'courses-catalog.json');
/* Where this fetch leaves what it read, for the harvest to merge. It used to write the registry copy
   itself - a second writer of the record, in the same pipeline step as the Coursera harvest, so the
   file had two authors and whichever finished last defined what the record was. A provider fetch
   that writes the record from its own rows can only ever hold a partial view of it: on 24 December
   the harvest read that partial view as its baseline. One writer composes the record now; this file
   is a fetch's answer, not the record. */
const PROVIDER_FETCH = path.join(ROOT_DIR, 'database', 'registry', 'provider-fetch.json');
const PROVIDERS_FILE = path.join(ROOT_DIR, 'frontend', 'data', 'providers.json');
const REPORT_FILE = path.join(ROOT_DIR, 'database', 'registry', 'ingestion-run-report.json');
const STATE_DIR = path.join(ROOT_DIR, 'database', 'registry', 'ingestion-state');

// The card never shows more than this, so the frontend copy carries an excerpt and the full text
// lives in the shard the details page asks for. verify-data-counts.js checks the two agree.
const EXCERPT_LENGTH = 300;

function readJson(file, fallback) {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf-8'));
    } catch (err) {
        return fallback;
    }
}

function writeJson(file, value, pretty) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(value, null, pretty ? 2 : 0) + (pretty ? '\n' : ''), 'utf-8');
}

function keyOf(row) {
    if (!row) return '';
    return String(row.enrollmentUrl || row.id || '').trim();
}

function readState(name) {
    return readJson(path.join(STATE_DIR, `${name}.json`), {});
}

function writeState(name, state) {
    writeJson(path.join(STATE_DIR, `${name}.json`), state, true);
}

function addReason(report, reason) {
    report.reasons[reason] = (report.reasons[reason] || 0) + 1;
}

function formatDuration(ms) {
    if (ms < 1000) return `${ms}ms`;
    const seconds = Math.round(ms / 1000);
    if (seconds < 60) return `${seconds}s`;
    return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

/** The single line a provider contributes to the run report. */
function reportLine(report) {
    if (report.status === 'skipped') {
        const terms = report.terms || {};
        return `[${report.provider}] skipped · reuse not permitted (${terms.section || 'terms'}) · ${terms.source || ''}`.trim();
    }
    const reasons = Object.entries(report.reasons)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([reason, count]) => `${reason} x${count}`)
        .join(', ');
    const parts = [
        `[${report.provider}] ${report.status}`,
        `fetched ${report.fetched}`,
        `accepted ${report.accepted}`,
        `rejected ${report.rejected}${reasons ? ` (${reasons})` : ''}`,
        `not-modified ${report.notModified}`,
        `errors ${report.errors}`,
        `retries ${report.retries}`,
        formatDuration(report.durationMs),
    ];
    if (report.status === 'failed' && report.error) parts.splice(1, 0, `— ${report.error}`);
    /* A source that answers 200 with an empty list is not a healthy source: it is a source that went
       quiet, and the catalogue keeping its rows is exactly what makes it invisible. It said so in the
       run report and on this line, in the words that name what happened. */
    if (report.warning && report.warning.kind === 'quiet-source') {
        parts.splice(1, 0, `WARNING — answered with no records; the catalogue kept its ${report.warning.existing.toLocaleString()} row(s)`);
    }
    return parts.join(' · ');
}

/**
 * Run one provider. Never throws: everything a provider does wrong lands in its report entry.
 */
async function runProvider(provider, context = {}) {
    const startedAt = Date.now();
    const report = {
        provider: provider.name,
        platform: provider.platform || '',
        status: 'ok',
        terms: provider.terms || null,
        discovered: 0,
        fetched: 0,
        notModified: 0,
        accepted: 0,
        rejected: 0,
        errors: 0,
        retries: 0,
        reasons: {},
        durationMs: 0,
        rows: [],
    };
    const onRetry = () => { report.retries += 1; };
    try {
        if (provider.terms && provider.terms.reuse === 'not-permitted') {
            report.status = 'skipped';
            report.reason = provider.terms.note || 'reuse not permitted';
            report.durationMs = Date.now() - startedAt;
            return report;
        }
        const urls = await provider.discover({ attempts: 3, onRetry });
        report.discovered = urls.length;
        const limited = context.limit ? urls.slice(0, context.limit) : urls;
        const raw = await provider.read({
            urls: limited,
            state: context.useState === false ? {} : readState(provider.name),
            concurrency: context.concurrency,
            attempts: 3,
            onRetry,
            onProgress: context.onProgress,
        });
        const nextState = {};
        for (const item of raw) {
            if (item.status === 'not-modified') {
                report.notModified += 1;
                if (item.etag || item.lastModified) nextState[item.url] = { etag: item.etag, lastModified: item.lastModified };
                continue;
            }
            if (item.status === 'error') {
                report.errors += 1;
                addReason(report, `http: ${String(item.error || 'unknown').slice(0, 60)}`);
                continue;
            }
            report.fetched += 1;
            let row;
            try {
                row = provider.transform(item, context);
            } catch (err) {
                report.rejected += 1;
                addReason(report, `transform: ${err.message}`);
                continue;
            }
            const check = validateRecord(row, provider.requiredFields);
            if (!check.ok) {
                report.rejected += 1;
                addReason(report, `missing ${check.missing.join('+')}`);
                continue;
            }
            const invented = inventedFields(row);
            if (invented.length) {
                report.rejected += 1;
                addReason(report, `invented ${invented.join('+')}`);
                continue;
            }
            report.accepted += 1;
            report.rows.push(row);
            if (item.etag || item.lastModified) nextState[item.url] = { etag: item.etag, lastModified: item.lastModified };
        }
        if (context.useState !== false && context.persist !== false) writeState(provider.name, nextState);
        /* A source that listed nothing is the failure nobody sees: the merge keeps every row, the
           floor sees no loss, and the run prints ok. It is a warning rather than a failure because
           a provider that genuinely empties itself is a decision, and a warning that stops the run
           would be a second floor. What it may not be is silent. */
        if (report.status === 'ok' && report.discovered === 0 && Number(context.existingRows || 0) > 0) {
            report.warning = { kind: 'quiet-source', existing: Number(context.existingRows) };
        }
    } catch (err) {
        if (err.code === 'PROVIDER_NOT_PERMITTED') {
            report.status = 'skipped';
            report.reason = err.message;
        } else {
            report.status = 'failed';
            report.error = err.message;
        }
    }
    report.durationMs = Date.now() - startedAt;
    return report;
}

/** Merge accepted rows into a catalogue by course URL. Existing rows keep the keys not produced. */
function mergeRows(catalogue, rows, produces) {
    const produced = new Set(produces || []);
    const index = new Map();
    const out = catalogue.slice();
    out.forEach((row, at) => {
        const key = keyOf(row);
        if (key) index.set(key, at);
    });
    let added = 0;
    let updated = 0;
    for (const row of rows) {
        const key = keyOf(row);
        if (!key) continue;
        const at = index.get(key);
        if (at === undefined) {
            index.set(key, out.length);
            out.push(row);
            added += 1;
            continue;
        }
        const previous = out[at] || {};
        const merged = Object.assign({}, previous);
        for (const field of Object.keys(row)) {
            if (produced.size && !produced.has(field) && field !== 'id') continue;
            merged[field] = row[field];
        }
        out[at] = merged;
        updated += 1;
    }
    return { rows: out, added, updated };
}

function excerptOf(text) {
    const value = String(text || '').trim();
    if (value.length <= EXCERPT_LENGTH) return value;
    const cut = value.slice(0, EXCERPT_LENGTH);
    const boundary = cut.lastIndexOf(' ');
    return `${(boundary > EXCERPT_LENGTH * 0.6 ? cut.slice(0, boundary) : cut).trim()}\u2026`;
}

function shardNameOf(id) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < id.length; i += 1) {
        hash ^= id.charCodeAt(i) & 0xffff;
        hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return `0${(hash % 256).toString(16)}`.slice(-2);
}

/**
 * Write the catalogue the ingestion owns: the registry copy, with the full description. It writes
 * no other copy. database/mongodb/courses-catalog.json was retired on purpose (60c3d498, #3181) and
 * this function went on writing it anyway, so the first run that reached its commit would have put
 * a 61 MB file back into the tree it was deleted from. It no longer writes
 * frontend/data/courses-catalog.json or the description shards either. Those are projections of the database, and `npm run data:export` is their one publisher:
 * a second writer here put a card excerpt and 256 shards on disk that the export then had to agree
 * with by luck. Plain text at the boundary still applies to every row, whoever produced it.
 */
function publishCatalogue(inputRows, paths = {}) {
    const out = paths.fetch || PROVIDER_FETCH;
    const rows = inputRows.map((row) => {
        if (!row || typeof row.description !== 'string' || !row.description) return row;
        const clean = plainText(row.description);
        return clean === row.description ? row : Object.assign({}, row, { description: clean });
    });
    /* Written the way the committed files are written: 2-space, one row per line, so the harvest's
       read of it is the same parse as the catalogue's. No removal filter and no guard here: this is
       a fetch's rows, not the record, and the writer that composes the record applies both. */
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, `${JSON.stringify(rows, null, 2)}\n`, 'utf8');
    console.log(`[Catalogue] ${rows.length} row(s) this fetch read, left in ${path.relative(ROOT_DIR, out)} for the harvest to merge`);
    return { rows: rows.length, publisher: 'the harvest, which is the record\'s one writer' };
}

function parseArgs(argv) {
    const args = { only: null, dryRun: false, concurrency: 4, limit: 0, useState: true, quiet: false };
    for (const arg of argv) {
        if (arg.startsWith('--only=')) args.only = arg.slice('--only='.length).split(',').map((name) => name.trim()).filter(Boolean);
        else if (arg === '--dry-run') args.dryRun = true;
        else if (arg.startsWith('--concurrency=')) args.concurrency = Math.max(1, Number(arg.split('=')[1]) || 4);
        else if (arg.startsWith('--limit=')) args.limit = Math.max(0, Number(arg.split('=')[1]) || 0);
        else if (arg === '--no-state') args.useState = false;
        else if (arg === '--quiet') args.quiet = true;
    }
    return args;
}

async function runProviders(options = {}) {
    const selected = options.providers || providers;
    const chosen = options.only && options.only.length
        ? selected.filter((provider) => options.only.includes(provider.name))
        : selected;
    if (!chosen.length) throw new Error(`no provider matched --only=${(options.only || []).join(',')}`);

    const catalogueBefore = Array.isArray(options.catalogue) ? options.catalogue.slice() : readJson(REGISTRY_CATALOGUE, []);
    const existingByUrl = new Map();
    for (const row of catalogueBefore) {
        const key = keyOf(row);
        if (key) existingByUrl.set(key, row);
    }
    const providersFile = readJson(PROVIDERS_FILE, []);
    const providerRecordFor = (name) => (Array.isArray(providersFile) ? providersFile.find((entry) => entry && entry.name === name) : null);

    const reports = [];
    const merged = catalogueBefore.slice();
    let added = 0;
    let updated = 0;

    for (const provider of chosen) {
        /* How many rows the catalogue already holds for this provider. A source that lists nothing
           is only suspicious against rows it used to list, and this is the number the warning names. */
        const existingRows = catalogueBefore.filter((row) => row && (
            (provider.platform && row.platform === provider.platform)
            || (provider.provider && row.provider === provider.provider)
        )).length;
        const context = {
            existingByUrl,
            existingRows,
            providerRecord: providerRecordFor(provider.provider),
            concurrency: options.concurrency,
            limit: options.limit,
            useState: options.useState,
            persist: options.persist,
            onProgress: options.onProgress,
        };
        const report = await runProvider(provider, context);
        reports.push(report);
        if (report.status === 'ok' && report.rows.length) {
            const spec = typeof provider.spec === 'function' ? provider.spec() : {};
            const result = mergeRows(merged, report.rows, spec.produces);
            merged.length = 0;
            merged.push(...result.rows);
            added += result.added;
            updated += result.updated;
            report.added = result.added;
            report.updated = result.updated;
            for (const row of report.rows) {
                const key = keyOf(row);
                if (key) existingByUrl.set(key, row);
            }
        }
        delete report.rows;
    }

    const summary = {
        generatedAt: new Date().toISOString(),
        catalogue: { before: catalogueBefore.length, after: merged.length, added, updated },
        providers: reports,
    };

    if (!options.dryRun) {
        // the provider listing and the provider's course count are derived by the seed from this
        // catalogue, so a harvest publishes the catalogue and rewrites no shipped file: this was the
        // last writer of frontend/data/providers.json and provider-courses.json, and a second writer
        // is what let a course name a provider, appear in no listing, and be counted by neither
        /* A dry run, or a run that was told not to persist, writes nothing - including the fetch's
           own file. A test that runs this against a fixture must not leave a file in the checkout:
           the stamp and the fetch file both describe a publish, and a publish that did not happen
           must not be dated. */
        if ((added || updated) && options.persist !== false && !options.dryRun) {
            summary.catalogue.publishedBy = publishCatalogue(merged).publisher;
        }
        writeJson(REPORT_FILE, summary, true);
    }
    return summary;
}

function printSummary(summary) {
    for (const report of summary.providers) console.log(reportLine(report));
    const { before, after, added, updated } = summary.catalogue;
    console.log(`[catalogue] ${before} -> ${after} rows (${added} added, ${updated} updated)`);
    const quiet = summary.providers.filter((report) => report.warning && report.warning.kind === 'quiet-source');
    if (quiet.length) {
        console.log(`[warning] ${quiet.length} source(s) answered with no records and the catalogue kept their rows: `
            + quiet.map((report) => `${report.provider} (${Number(report.warning.existing).toLocaleString()})`).join(', '));
    }
}

if (require.main === module) {
    const args = parseArgs(process.argv.slice(2));
    const onProgress = args.quiet ? null : (done, total, result) => {
        if (done % 100 === 0 || done === total) {
            const label = result.status === 'error' ? ` (${result.error})` : '';
            console.log(`  … ${done}/${total}${label}`);
        }
    };
    runProviders(Object.assign({}, args, { onProgress }))
        .then((summary) => {
            printSummary(summary);
            if (args.dryRun) console.log('[dry-run] nothing was written');
            const failed = summary.providers.filter((report) => report.status === 'failed');
            process.exit(failed.length ? 1 : 0);
        })
        .catch((err) => {
            console.error(err && err.stack ? err.stack : err);
            process.exit(1);
        });
}

module.exports = {
    runProviders,
    runProvider,
    mergeRows,
    publishCatalogue,
    excerptOf,
    shardNameOf,
    publishCatalogue,
    reportLine,
    parseArgs,
    EXCERPT_LENGTH,
};
