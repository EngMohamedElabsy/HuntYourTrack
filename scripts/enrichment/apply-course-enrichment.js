#!/usr/bin/env node
'use strict';
/**
 * Project database/registry/course-enrichment.json into the files the site serves.
 *
 *   node scripts/enrichment/apply-course-enrichment.js            report what would change
 *   node scripts/enrichment/apply-course-enrichment.js --write    change it
 *
 * The seed already applies this document (backend/lib/course-enrichment.js), so on a machine with
 * the database `npm run seed && npm run data:export && npm run shards:build` is the whole job and
 * this script is not needed. It exists because the projection has to be reproducible without one:
 * the shipped catalogue is the seed's output, and the rule that turns a registry row into a shipped
 * row is small enough to keep in one place and check against the whole tree.
 *
 * The rule, and why it is these three lines:
 *   - the registry row keeps the full description; the shipped row carries excerptOf() of it and
 *     the full text goes into the descriptions/<hash>.json shard, exactly as the export writes it.
 *   - descriptionSource becomes 'page' when the text came from the page, which is the same label
 *     the corrections document uses and the same one the seed now writes.
 *   - every other field is the row's own value, copied unchanged, because that is what the export
 *     does with a column it has no opinion about.
 *
 * Before writing anything it replays the rule over every row in the tree and fails if the tree it
 * is about to edit is not already what the rule says it is. A tree that has drifted is not a tree
 * to add 158 facts to.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const REGISTRY = path.join(ROOT, 'database', 'registry');
const SHIPPED = path.join(ROOT, 'frontend', 'data');
const DOC = path.join(REGISTRY, 'course-enrichment.json');
const COPIES = [
    path.join(REGISTRY, 'courses-catalog.json'),
    path.join(ROOT, 'database', 'mongodb', 'courses-catalog.json'),
    path.join(SHIPPED, 'courses-catalog.json'),
];
const SHIPPED_COPY = COPIES[2];
const HOME = path.join(SHIPPED, 'home.json');
const DESCRIPTIONS = path.join(SHIPPED, 'descriptions');

const { excerptOf } = require(path.join(ROOT, 'backend', 'lib', 'course-text.js'));
const { applyEnrichment, descriptionSourceFor, isEmpty } = require(path.join(ROOT, 'backend', 'lib', 'course-enrichment.js'));
const shards = require(path.join(ROOT, 'scripts', 'build', 'course-shards.js'));

const write = process.argv.includes('--write');

function readRows(file) {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function shardNameOf(id) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < String(id).length; i += 1) {
        hash ^= String(id).charCodeAt(i) & 0xffff;
        hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return `0${(hash % 256).toString(16)}`.slice(-2);
}

/**
 * The shipped form of a row the enrichment has touched.
 *
 * The key order is the registry row's, because that is the order the seed stores as the row's own
 * key list and the order the export reproduces; descriptionSource is appended last, which is where
 * the export puts it. A row whose keys are in any other order is what tests/catalogue-key-order
 * reports and what data:check sees as drift, so this copies the registry row key by key instead of
 * editing the shipped row in place.
 */
function projectShipped(row, entry, fix) {
    const excerpt = excerptOf(row.description);
    const out = Object.assign({}, row);
    // the row's own key order is the exporter's: source_url (when a level fact named its page) and
    // descriptionSource both sit at the end, in that order, which is where the export writes them
    delete out.source_url;
    delete out.descriptionSource;
    out.description = excerpt;
    if (row.source_url) out.source_url = row.source_url;
    const source = (fix && fix.descriptionSource) || descriptionSourceFor(entry, excerpt);
    if (source) out.descriptionSource = source;
    return out;
}

/**
 * Is the tree already what the seed's own rule says it is? The corrections document is part of
 * that rule (the seed applies it before anything is stored), so the replay applies it too.
 */
function replay(doc) {
    const registry = readRows(COPIES[0]);
    const corrections = JSON.parse(fs.readFileSync(path.join(REGISTRY, 'course-corrections.json'), 'utf8'));
    const fixes = new Map((corrections.corrections || []).map((c) => [String(c.id), c]));
    const enriched = new Set(((doc && doc.coursesWithFacts) || []).map((e) => String(e.id)));
    const shipped = new Map(readRows(SHIPPED_COPY).map((row) => [String(row.id), row]));
    const problems = [];
    for (const row of registry) {
        const target = shipped.get(String(row.id));
        if (!target) { problems.push(`${row.id}: in the registry, not in the shipped copy`); continue; }
        const fix = fixes.get(String(row.id)) || {};
        const full = fix.description ? fix.description : row.description;
        const excerpt = excerptOf(full === null || full === undefined ? '' : full);
        if (String(target.description || '') !== excerpt) {
            problems.push(`${row.id}: shipped description is not excerptOf(the registry row after corrections)`);
            continue;
        }
        const expected = fix.descriptionSource || (excerpt.endsWith('\u2026') ? 'excerpt' : null);
        const got = target.descriptionSource === undefined ? null : target.descriptionSource;
        // 'page' is written by one path only (a description read off the page), so a row already
        // carrying it is not drift: a later document that drops that fact does not un-read the page
        const pageFilled = got === 'page';
        if (!pageFilled && got !== expected) problems.push(`${row.id}: shipped descriptionSource is ${got}, the rule says ${expected}`);
    }
    return problems;
}

function main() {
    const doc = JSON.parse(fs.readFileSync(DOC, 'utf8'));
    const drift = replay(doc);
    if (drift.length) {
        console.error(`[apply] the tree already disagrees with the projection rule (${drift.length} row(s)); nothing written`);
        drift.slice(0, 5).forEach((line) => console.error(`  ${line}`));
        process.exit(1);
    }

    const entries = new Map((doc.coursesWithFacts || []).map((entry) => [String(entry.id), entry]));
    const correctionsDoc = JSON.parse(fs.readFileSync(path.join(REGISTRY, 'course-corrections.json'), 'utf8'));
    const fixes = new Map((correctionsDoc.corrections || []).map((c) => [String(c.id), c]));
    const before = new Map(JSON.parse(fs.readFileSync(COPIES[0], 'utf8')).map((row) => [String(row.id), row]));
    const appliedCounts = { description: 0, skills: 0, level: 0, duration: 0, certificate: 0 };
    const shardWrites = new Map();
    const untouched = [];

    const copies = COPIES.map((file) => ({ file, rows: readRows(file) }));
    const enrichedRegistryRows = new Map();
    for (const copy of copies) {
        copy.rows = copy.rows.map((row) => {
            const entry = entries.get(String(row.id));
            if (!entry) return row;
            const { row: enriched, applied } = applyEnrichment(row, entry);
            if (copy.file === COPIES[0]) enrichedRegistryRows.set(String(row.id), enriched);
            if (copy.file === SHIPPED_COPY) {
                // the projection runs for every row the document mentions, not only the rows this
                // run changed: descriptionSource is derived from the document, so a row whose fact
                // the catalogue already carried still has to be labelled the way the seed labels it
                if (!applied.length) untouched.push(row.id);
                for (const field of applied) appliedCounts[field] += 1;
                const projected = projectShipped(enriched, entry, fixes.get(String(row.id)));
                if (projected.description && projected.description.endsWith('\u2026')) {
                    // the shard holds the FULL text, which is the registry row's description (after
                    // the corrections the seed applies), never the excerpt this shipped row carries
                    const registryRow = enrichedRegistryRows.get(String(row.id)) || enriched;
                    const fix = fixes.get(String(row.id)) || {};
                    shardWrites.set(row.id, String(fix.description || registryRow.description || ''));
                }
                return projected;
            }
            if (!applied.length) return row;
            return enriched;
        });
    }

    // home.json ships the first sixty catalogue rows, so a fact on one of them has to reach it too
    const home = JSON.parse(fs.readFileSync(HOME, 'utf8'));
    const homeBefore = JSON.stringify(home.courses);
    home.courses = (home.courses || []).map((row) => {
        const entry = entries.get(String(row.id));
        if (!entry) return row;
        const { row: enriched } = applyEnrichment(row, entry);
        // the same rule as the catalogue: descriptionSource comes from the document
        return projectShipped(enriched, entry, fixes.get(String(row.id)));
    });
    const homeChanged = JSON.stringify(home.courses) !== homeBefore;

    // the export writes a shard's keys in the order it walks the rows (dataset_position, id), which
    // is the order the catalogue file is in; a shard with the same entries in another order is what
    // data:check reports as "the same keys in a different order"
    // the export orders a shard by the row's dataset_position, which is its position in the harvest
    // (the registry copy), not its position in the shipped catalogue (that one is by id)
    const catalogueOrder = new Map(copies[0].rows.map((row, index) => [String(row.id), index]));
    const orderShard = (doc) => {
        const out = {};
        for (const id of Object.keys(doc).sort((a, b) => (catalogueOrder.get(a) ?? 1e9) - (catalogueOrder.get(b) ?? 1e9))) out[id] = doc[id];
        return out;
    };

    // the description shards the site fetches, one file per id hash
    const shardDocs = new Map();
    for (const [id, full] of shardWrites) {
        const name = shardNameOf(id);
        if (!shardDocs.has(name)) {
            const file = path.join(DESCRIPTIONS, `${name}.json`);
            shardDocs.set(name, { file, doc: fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {} });
        }
        shardDocs.get(name).doc[id] = full;
    }

    const summary = {
        entries: entries.size,
        applied: appliedCounts,
        alreadyStated: untouched.length,
        descriptionShards: shardDocs.size,
        homeRowsChanged: homeChanged,
    };
    if (!write) {
        console.log(JSON.stringify({ dryRun: true, ...summary }, null, 1));
        return;
    }

    for (const copy of copies) {
        fs.writeFileSync(copy.file, `${JSON.stringify(copy.rows, null, 2)}\n`, 'utf8');
    }
    for (const { file, doc: shardDoc } of shardDocs.values()) {
        fs.writeFileSync(file, JSON.stringify(orderShard(shardDoc)), 'utf8');
    }
    if (homeChanged) fs.writeFileSync(HOME, `${JSON.stringify(home, null, 2)}\n`, 'utf8');
    // the detail page's fast path: one shard per id, regenerated from the catalogue just written
    shards.main();
    console.log(JSON.stringify({ written: true, ...summary }, null, 1));
}

if (require.main === module) {
    try {
        main();
    } catch (err) {
        console.error('[apply] failed:', err.message);
        process.exit(1);
    }
}
