#!/usr/bin/env node
'use strict';
/**
 * Read a list of pages as documents and report what the pages actually say.
 *
 *   node scripts/ingestion/read-pages.js --urls=urls.json
 *   node scripts/ingestion/read-pages.js --urls=urls.txt --source=open-courses --browser=never
 *
 * --urls        a JSON array of URLs, or a text file with one URL a line (required)
 * --source      a name for the run, used in the output file name and the summary line
 * --out         where to write the records (default database/registry/page-reads/<source>.json)
 * --browser     auto (default) reads with the http tier and only uses the browser for pages that
 *               tier marks unreadable; never uses the http tier alone; always starts in the browser
 * --concurrency how many pages in flight (default 4)
 * --limit       stop after this many URLs
 * --json        print the summary as JSON instead of one line of text
 *
 * Writes nothing but the output file. No database, no catalogue, no shipped data.
 */
const fs = require('fs');
const path = require('path');
const { readPages, summarise } = require('./lib/page-reader');

const ROOT = path.resolve(__dirname, '..', '..');

function arg(name, fallback) {
    const hit = process.argv.slice(2).find(a => a.startsWith(`--${name}=`));
    return hit ? hit.slice(name.length + 3) : fallback;
}

function loadUrls(file) {
    const full = path.resolve(file);
    const raw = fs.readFileSync(full, 'utf8');
    if (/^\s*\[/.test(raw)) return JSON.parse(raw);
    return raw.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
}

(async () => {
    const urlsFile = arg('urls');
    if (!urlsFile) {
        console.error('read-pages: --urls=<file.json|file.txt> is required');
        process.exit(2);
    }
    const source = arg('source', 'pages');
    const browser = arg('browser', 'auto');
    const concurrency = Number(arg('concurrency', '4'));
    const limit = Number(arg('limit', '0'));
    const out = path.resolve(arg('out', path.join(ROOT, 'database', 'registry', 'page-reads', `${source}.json`)));
    const asJson = process.argv.includes('--json');

    let urls = loadUrls(urlsFile);
    if (limit > 0) urls = urls.slice(0, limit);

    const startedAt = Date.now();
    const records = await readPages(urls, { browser, concurrency });
    const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
    const summary = summarise(records.values());

    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify({
        source,
        readAt: new Date().toISOString(),
        options: { browser, concurrency, requested: urls.length },
        summary,
        records: Array.from(records.values())
    }, null, 1));

    if (asJson) {
        console.log(JSON.stringify({ source, seconds: Number(seconds), out, ...summary }, null, 1));
    } else {
        console.log(`[page-reader] ${source} · pages ${summary.pages} · http ${summary.readByHttp} · browser ${summary.readByBrowser}`
            + ` · jobposting ${summary.withJobPosting} · images ${summary.images} (alt ${summary.imagesWithAlt})`
            + ` · ok ${summary.ok} · errors ${summary.errors} · ${seconds}s`);
        console.log(`[page-reader] wrote ${path.relative(ROOT, out)}`);
    }
})().catch(err => {
    console.error('read-pages failed:', err && err.message ? err.message : err);
    process.exit(1);
});
