#!/usr/bin/env node
'use strict';
/**
 * How much of the catalogue now carries each field, and which hosts refused to be read.
 *
 *   node scripts/enrichment/coverage.js              what the shipped catalogue holds, per field
 *   node scripts/enrichment/coverage.js --refused    every host the reader has been refused by, and why
 *   node scripts/enrichment/coverage.js --registry   the same count over the registry copy instead
 *
 * Read-only. It answers the two questions a person asks about this work: how many cards now show
 * detail, and which providers said no.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const SHIPPED = path.join(ROOT, 'frontend', 'data');
const REGISTRY = path.join(ROOT, 'database', 'registry');
const FIELDS = ['description', 'skills', 'level', 'duration', 'certificate'];

const flag = (name) => process.argv.slice(2).includes(`--${name}`);

function shippedRows() {
    const dir = path.join(SHIPPED, 'course-shards');
    const rows = [];
    for (const file of fs.readdirSync(dir)) {
        if (!file.endsWith('.json')) continue;
        for (const row of Object.values(JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')))) rows.push(row);
    }
    return rows;
}

function refusedHosts() {
    const state = JSON.parse(fs.readFileSync(path.join(REGISTRY, 'page-reads', 'courses.json'), 'utf8'));
    const terms = JSON.parse(fs.readFileSync(path.join(REGISTRY, 'enrichment-terms.json'), 'utf8'));
    const byTerms = new Map(terms.hosts.filter((h) => h.readable === false).map((h) => [h.host, h]));
    const rows = [];
    for (const [host, entry] of Object.entries(state.skippedHosts || {})) {
        const term = byTerms.get(host);
        rows.push({ host, status: entry.status, note: (term ? (term.reason || term.note) : entry.note) || '', source: (term ? term.source : entry.source) || '', at: entry.at || '' });
    }
    return rows.sort((a, b) => a.status.localeCompare(b.status) || a.host.localeCompare(b.host));
}

function main() {
    if (flag('refused')) {
        const rows = refusedHosts();
        console.log(`${rows.length} host(s) the reader does not read:`);
        for (const row of rows) console.log(`  ${row.status.padEnd(9)} ${row.host.padEnd(28)} ${row.note.slice(0, 120)}`);
        return;
    }
    const rows = flag('registry')
        ? JSON.parse(fs.readFileSync(path.join(REGISTRY, 'courses-catalog.json'), 'utf8'))
        : shippedRows();
    const has = (value) => (Array.isArray(value) ? value.length > 0 : value !== null && value !== undefined && String(value).trim() !== '');
    console.log(`${rows.length} course row(s), ${flag('registry') ? 'registry copy' : 'shipped catalogue'}:`);
    for (const field of FIELDS) {
        const filled = rows.filter((row) => has(row[field])).length;
        const missing = rows.length - filled;
        console.log(`  ${field.padEnd(12)} ${String(filled).padStart(6)} with a value, ${String(missing).padStart(6)} missing (${((100 * missing) / rows.length).toFixed(1)}%)`);
    }
}

if (require.main === module) {
    try {
        main();
    } catch (err) {
        console.error('[coverage] failed:', err.message);
        process.exit(1);
    }
}
