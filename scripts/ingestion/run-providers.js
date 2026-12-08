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
const FRONTEND_CATALOGUE = path.join(ROOT_DIR, 'frontend', 'data', 'courses-catalog.json');
const REGISTRY_CATALOGUE = path.join(ROOT_DIR, 'database', 'registry', 'courses-catalog.json');
const NOSQL_CATALOGUE = path.join(ROOT_DIR, 'database', 'nosql', 'courses-catalog.json');
const SHARDS_DIR = path.join(ROOT_DIR, 'frontend', 'data', 'descriptions');
const PROVIDERS_FILE = path.join(ROOT_DIR, 'frontend', 'data', 'providers.json');
const PROVIDER_COURSES_FILE = path.join(ROOT_DIR, 'frontend', 'data', 'provider-courses.json');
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
 * Write the catalogue the pages read. The registry copy keeps the full description; the frontend
 * copy keeps the excerpt the card shows; every excerpt that ends in an ellipsis gets its full text
 * in the shard the details page asks for.
 */
function publishCatalogue(inputRows) {
    // Plain text at the boundary, for every row whoever produced it: a description that still holds a
    // tag, an entity or a markdown marker never reaches a card. Providers already clean their own
    // text; this is the guarantee that holds for the rows this run did not touch.
    const rows = inputRows.map((row) => {
        if (!row || typeof row.description !== 'string' || !row.description) return row;
        const clean = plainText(row.description);
        return clean === row.description ? row : Object.assign({}, row, { description: clean });
    });
    const frontendRows = rows.map((row) => {
        const excerpt = excerptOf(row.description);
        const copy = Object.assign({}, row);
        copy.description = excerpt;
        return copy;
    });
    const shards = new Map();
    rows.forEach((row, at) => {
        const excerpt = frontendRows[at].description;
        if (!excerpt.endsWith('\u2026')) return;
        const name = shardNameOf(String(row.id));
        if (!shards.has(name)) shards.set(name, {});
        shards.get(name)[row.id] = String(row.description || '');
    });
    // the two database copies are read by scripts, not by a browser, so they stay compact; the
    // frontend copy stays indented because it is the one a person opens when a card looks wrong
    writeJson(REGISTRY_CATALOGUE, rows, false);
    writeJson(NOSQL_CATALOGUE, rows, false);
    writeJson(FRONTEND_CATALOGUE, frontendRows, true);

    fs.mkdirSync(SHARDS_DIR, { recursive: true });
    for (const file of fs.readdirSync(SHARDS_DIR)) {
        if (!file.endsWith('.json')) continue;
        const name = file.replace(/\.json$/, '');
        if (shards.has(name)) continue;
        // a shard with nothing left to hold is removed rather than left behind
        fs.unlinkSync(path.join(SHARDS_DIR, file));
    }
    for (const [name, entries] of shards) {
        writeJson(path.join(SHARDS_DIR, `${name}.json`), entries, false);
    }
    return { shards: shards.size, excerpted: frontendRows.filter((row) => String(row.description || '').endsWith('\u2026')).length };
}

/** Keep the provider page's course list and the provider's own count in step with the catalogue. */
function refreshProviderIndex(rows, providerNames) {
    const providersFile = readJson(PROVIDERS_FILE, []);
    const providerCourses = readJson(PROVIDER_COURSES_FILE, {});
    const slugByName = new Map();
    if (Array.isArray(providersFile)) {
        for (const record of providersFile) {
            if (record && record.name && record.slug) slugByName.set(record.name, record.slug);
        }
    }
    const changed = [];
    for (const name of providerNames) {
        const slug = slugByName.get(name);
        if (!slug) continue;
        const ids = rows.filter((row) => row && row.provider === name).map((row) => row.id).filter(Boolean);
        providerCourses[slug] = ids;
        const record = providersFile.find((entry) => entry && entry.name === name);
        if (record) {
            record.course_count = ids.length;
            record.has_courses = ids.length > 0;
        }
        changed.push({ provider: name, slug, courses: ids.length });
    }
    if (changed.length) {
        writeJson(PROVIDERS_FILE, providersFile, true);
        writeJson(PROVIDER_COURSES_FILE, providerCourses, false);
    }
    return changed;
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
    const touchedProviders = new Set();

    for (const provider of chosen) {
        const context = {
            existingByUrl,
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
            if (result.added || result.updated) touchedProviders.add(provider.provider);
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
        if (added || updated) {
            summary.catalogue.shards = publishCatalogue(merged).shards;
            summary.providerIndex = refreshProviderIndex(merged, touchedProviders);
        }
        writeJson(REPORT_FILE, summary, true);
    }
    return summary;
}

function printSummary(summary) {
    for (const report of summary.providers) console.log(reportLine(report));
    const { before, after, added, updated } = summary.catalogue;
    console.log(`[catalogue] ${before} -> ${after} rows (${added} added, ${updated} updated)`);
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
    reportLine,
    parseArgs,
    EXCERPT_LENGTH,
};
