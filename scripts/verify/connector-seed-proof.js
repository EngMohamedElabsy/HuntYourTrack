#!/usr/bin/env node
'use strict';
/*
 * The proof that the seed's connector labels and the shipped connectors file are one derivation.
 *
 * For every row frontend/data/provider-connectors.json ships, this prints what the seed derives for
 * that provider and what the file says, and counts the rows where the two differ. The seed's
 * decision is not re-implemented here: connectorTypeFor() and the platform-catalogue functions are
 * the ones backend/seed/connectors.js and scripts/admin/build-provider-connectors.js call, so a
 * change to one of them shows up here as a difference instead of as a disagreement nobody saw.
 *
 * Two inputs the seed reads from MySQL are read here from the documents the seed inserts them
 * from: providers from database/registry/providers.json, and the boards and search feeds from the
 * postings in database/registry/jobs-live.json, grouped by source and company exactly as the seed's
 * jobs query groups them. The coverage verdicts come from the copy the seed reads, and the
 * catalogue from the registry copy both sides read.
 *
 *   node scripts/verify/connector-seed-proof.js           # the summary and the difference count
 *   node scripts/verify/connector-seed-proof.js --rows    # one line per row
 *   node scripts/verify/connector-seed-proof.js --json    # one object per row, for a later diff
 *
 * It also prints the two splits the admin connectors API reports, computed the way the API's own
 * query computes them: platformPartner is the count of rows typed platform-partner, ownCoursePages
 * the count of rows whose stored verdict says the provider has pages of its own. Those are the
 * numbers the coverage record states, so the record, the table and the page are checked together.
 *
 * Exit code 1 when any row differs, so it can stand in a build step with nobody reading the output.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const { BOARD_SOURCES, SEARCH_SOURCES, connectorTypeFor, connectorTypeOf } = require(path.join(ROOT, 'backend', 'seed', 'connectors.js'));
const { CATALOGUE_FILE, readCatalogue, platformRows, reachFor } = require(path.join(ROOT, 'backend', 'lib', 'platform-catalogue.js'));

const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf-8'));
const normalise = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const same = (a, b) => (a || '') === (b || '');

/** the seed's own grouping: one row per source and company, ordered by source then company */
function grouped(postings, sources) {
    const counts = new Map();
    for (const job of postings) {
        if (!job || !sources.includes(job.source)) continue;
        const company = String(job.company || '').trim();
        if (!company) continue;
        const key = `${job.source}\u0000${company}`;
        counts.set(key, (counts.get(key) || 0) + 1);
    }
    return [...counts.entries()]
        .map(([key, postings_]) => {
            const [source, company] = key.split('\u0000');
            return { source, company, postings: postings_ };
        })
        .sort((a, b) => (a.source < b.source ? -1 : a.source > b.source ? 1 : (a.company < b.company ? -1 : a.company > b.company ? 1 : 0)));
}

/** what the seed puts in also_reachable_via, from the verdict and the type the row carries */
function secondRoute(entry, type) {
    const verdict = connectorTypeOf(entry);
    const routes = verdict === 'both' ? ['platform-partner', 'site-crawl']
        : verdict === 'platform-partner' ? ['platform-partner']
            : verdict === 'site-crawl' ? ['site-crawl'] : [];
    return routes.filter((route) => route !== type).join(';');
}

function main() {
    const showRows = process.argv.includes('--rows');
    const asJson = process.argv.includes('--json');

    const providerDoc = readJson('database/registry/providers.json');
    const providers = (Array.isArray(providerDoc) ? providerDoc : providerDoc.providers || []).map((provider, index) => ({
        id: index + 1,
        slug: String(provider.slug || ''),
        name: String(provider.name || ''),
    }));
    const coverage = (readJson('frontend/data/provider-coverage.json').providers) || {};
    const catalogue = platformRows(readCatalogue(CATALOGUE_FILE));
    const postings = readJson('database/registry/jobs-live.json').jobs || [];
    const shipped = readJson('frontend/data/provider-connectors.json');

    // the seed's board and feed assignment: the first row for a provider wins, the rest stay
    // employer-only rows, and the match is on the employer name with punctuation removed
    const providerByName = new Map();
    for (const provider of providers) {
        const key = normalise(provider.name);
        if (!providerByName.has(key)) providerByName.set(key, provider);
    }
    const boardByProvider = new Map();
    const feedByProvider = new Map();
    const employerOnly = [];
    for (const board of grouped(postings, BOARD_SOURCES)) {
        const provider = providerByName.get(normalise(board.company));
        if (!provider || boardByProvider.has(provider.id)) { employerOnly.push({ ...board, kind: 'board' }); continue; }
        boardByProvider.set(provider.id, board);
    }
    for (const feed of grouped(postings, SEARCH_SOURCES)) {
        const provider = providerByName.get(normalise(feed.company));
        if (!provider || feedByProvider.has(provider.id)) { employerOnly.push({ ...feed, kind: 'feed' }); continue; }
        feedByProvider.set(provider.id, feed);
    }

    // what the seed derives, one entry per provider
    const derived = new Map();
    let catalogueLabelled = 0;
    let catalogueCourses = 0;
    for (const provider of providers) {
        const entry = coverage[provider.slug] || null;
        const board = boardByProvider.get(provider.id) || null;
        const feed = feedByProvider.get(provider.id) || null;
        const reach = reachFor(catalogue, provider.name);
        const type = connectorTypeFor({ board, feed, entry, platformReach: reach });
        // the two numbers the coverage document's derivation sentence states: providers the
        // catalogue labels that the verdicts do not already count
        if (reach && type === 'platform-partner' && !connectorTypeOf(entry)) {
            catalogueLabelled += 1;
            catalogueCourses += reach.rows;
        }
        derived.set(provider.slug || `name:${normalise(provider.name)}`, {
            provider: provider.name,
            slug: provider.slug,
            type,
            feed_kind: board ? 'board' : feed ? 'search_feed' : '',
            also_reachable_via: secondRoute(entry, type),
            // the two facts the admin summary counts, stored the way the seed stores them
            coverage_source: String((entry && entry.source) || ''),
            has_board: Boolean(board),
        });
    }

    // the shipped file, by slug, with the employer-only rows kept apart
    const fileRows = (shipped.rows || []).map((row) => ({
        provider: String(row.provider || ''),
        slug: String(row.provider_slug || ''),
        type: String(row.connector_type || ''),
        feed_kind: String(row.feed_kind || ''),
        also_reachable_via: String(row.also_reachable_via || ''),
    }));
    const fileBySlug = new Map();
    const fileEmployerRows = [];
    for (const row of fileRows) {
        if (row.slug) fileBySlug.set(row.slug, row);
        else fileEmployerRows.push(row);
    }

    const lines = [];
    const differences = [];
    const note = (line, agree) => {
        lines.push({ ...line, agree });
        if (!agree) differences.push(line);
    };

    for (const [key, seedRow] of derived) {
        const fileRow = fileBySlug.get(seedRow.slug);
        if (!fileRow) {
            note({ provider: seedRow.provider, seed_derives: seedRow.type, file_says: 'no row in the file' }, false);
            continue;
        }
        const agree = same(seedRow.type, fileRow.type)
            && same(seedRow.feed_kind, fileRow.feed_kind)
            && same(seedRow.also_reachable_via, fileRow.also_reachable_via);
        note({
            provider: seedRow.provider,
            seed_derives: `${seedRow.type}${seedRow.feed_kind ? ` / ${seedRow.feed_kind}` : ''}${seedRow.also_reachable_via ? ` / via ${seedRow.also_reachable_via}` : ''}`,
            file_says: `${fileRow.type}${fileRow.feed_kind ? ` / ${fileRow.feed_kind}` : ''}${fileRow.also_reachable_via ? ` / via ${fileRow.also_reachable_via}` : ''}`,
        }, agree);
    }
    for (const row of fileRows) {
        if (row.slug && !derived.has(row.slug)) {
            note({ provider: row.provider, seed_derives: 'no provider record', file_says: row.type }, false);
        }
    }
    // a row with no provider record is a board or a feed for an employer the directory does not
    // carry: the seed writes it as an employer row of type 'ats', and the file must say the same
    const employerKeys = new Set(employerOnly.map((row) => `${row.kind}|${normalise(row.company)}`));
    for (const row of fileEmployerRows) {
        const agree = row.type === 'ats' && employerKeys.has(`board|${normalise(row.provider)}`);
        note({ provider: row.provider, seed_derives: `employer-only ${row.type === 'ats' ? 'board' : 'row'}`, file_says: row.type }, agree);
    }
    const unexplained = [...employerKeys].filter((key) => {
        const company = key.split('|')[1];
        return !fileEmployerRows.some((row) => normalise(row.provider) === company);
    });

    if (asJson) {
        for (const line of lines) process.stdout.write(`${JSON.stringify(line)}\n`);
    } else if (showRows) {
        for (const line of lines) process.stdout.write(`${line.agree ? 'agree' : 'DIFF '} ${line.provider}: seed ${line.seed_derives} | file ${line.file_says}\n`);
    }

    const counted = { derived: 0, file: 0 };
    for (const line of lines) {
        counted.derived += line.seed_derives.startsWith('no row') ? 0 : 1;
        counted.file += line.file_says.startsWith('no row') ? 0 : 1;
    }
    const seedPlatformPartner = [...derived.values()].filter((row) => row.type === 'platform-partner').length;
    const filePlatformPartner = fileRows.filter((row) => row.type === 'platform-partner').length;

    process.stdout.write(`\nproviders in the registry: ${providers.length}\n`);
    process.stdout.write(`rows in ${'frontend/data/provider-connectors.json'}: ${fileRows.length} (${fileBySlug.size} with a provider, ${fileEmployerRows.length} employer-only)\n`);
    process.stdout.write(`employer-only rows the seed writes: ${employerOnly.length}, of them unexplained by the file: ${unexplained.length}\n`);
    process.stdout.write(`catalogue-labelled beyond the verdicts: ${catalogueLabelled} provider(s), ${catalogueCourses} course row(s)\n`);
    process.stdout.write(`via_platform_partner in the coverage document: ${readJson('frontend/data/provider-coverage.json').via_platform_partner}\n`);
    process.stdout.write(`platform-partner: the seed derives ${seedPlatformPartner}, the file says ${filePlatformPartner}\n`);
    if (unexplained.length) {
        process.stdout.write(`unexplained employer-only rows: ${unexplained.map((key) => key.replace('|', ' ')).join(', ')}\n`);
    }
    // the admin connectors API's summary, computed from the same rows by the same expressions the
    // query uses: platformPartner is the rows typed platform-partner, ownCoursePages the rows whose
    // stored verdict says the provider publishes course pages of its own
    const all = [...derived.values()];
    const apiPlatformPartner = all.filter((row) => row.type === 'platform-partner').length;
    const apiOwnCoursePages = all.filter((row) => row.coverage_source === 'provider-site' || row.coverage_source === 'both').length;
    const coverageDoc = readJson('frontend/data/provider-coverage.json');
    process.stdout.write(`admin summary: platformPartner ${apiPlatformPartner} (the coverage record says ${coverageDoc.via_platform_partner}), ownCoursePages ${apiOwnCoursePages} (the record says ${coverageDoc.own_course_pages})\n`);
    process.stdout.write(`rows compared: ${lines.length}\n`);
    process.stdout.write(`rows where the seed and the file differ: ${differences.length}\n`);
    for (const line of differences.slice(0, 40)) {
        process.stdout.write(`  DIFF ${line.provider}: seed ${line.seed_derives} | file ${line.file_says}\n`);
    }
    if (differences.length > 40) process.stdout.write(`  ... ${differences.length - 40} more\n`);

    const summaryDisagrees = apiPlatformPartner !== Number(coverageDoc.via_platform_partner)
        || apiOwnCoursePages !== Number(coverageDoc.own_course_pages);
    process.exit(differences.length || unexplained.length || summaryDisagrees ? 1 : 0);
}

main();
