#!/usr/bin/env node
'use strict';
/**
 * Read one source's posting pages as documents and say what the pages actually say.
 *
 * This is the page reader pointed at a source the pipeline already ships, so the two can be
 * compared like for like: the rows come from frontend/data/jobs-live.json, the pages are the rows'
 * own apply_url, and the output is a record per posting saying what the page states about itself -
 * its title, the company it names, the location and dates it publishes, and what each of its images
 * is - plus whether the page still shows the posting the row claims.
 *
 *   node scripts/ingestion/read-postings.js --source=greenhouse
 *   node scripts/ingestion/read-postings.js --source=lever --limit=50 --browser=auto
 *
 * --source      the source to read (a `source` value in jobs-live.json, e.g. greenhouse)
 * --limit       stop after this many postings (default 0, the whole source)
 * --browser     auto (default) reads with the http tier and only starts a browser for pages that
 *               tier marks unreadable; never uses the http tier alone; always starts in the browser
 * --concurrency how many pages in flight (default 6)
 * --out         where to write the records (default database/registry/page-reads/<source>.json)
 * --json        print the summary as JSON instead of one block of text
 *
 * Writes nothing but the output file. No database, no catalogue, no shipped row is touched.
 */
const fs = require('fs');
const path = require('path');
const { readPages, summarise, postingIdentity } = require('./lib/page-reader');
const { toPlainText } = require('../../backend/lib/display-text.js');

const ROOT = path.resolve(__dirname, '..', '..');
const JOBS_FILE = path.join(ROOT, 'frontend', 'data', 'jobs-live.json');

function arg(name, fallback) {
    const hit = process.argv.slice(2).find((a) => a.startsWith(`--${name}=`));
    return hit ? hit.slice(name.length + 3) : fallback;
}

/** One row per page, small enough to keep beside the catalogue: no body, no full text. */
function toRecord(row, record) {
    const identity = postingIdentity(record, row);
    const images = (record.images || []).map((image) => ({
        src: image.src,
        alt: image.alt,
        region: image.region,
        width: image.width,
        height: image.height,
        from: image.from || '',
        role: image.role,
        rule: image.rule
    }));
    return {
        url: row.apply_url,
        company_row: row.company,
        title_row: row.title,
        status: record.status,
        tier: record.tier,
        final_url: record.finalUrl,
        redirected: Boolean(record.finalUrl) && record.finalUrl !== row.apply_url,
        // decoded once, so the stored record never carries an entity a reader would see
        title_page: toPlainText(record.title || ''),
        company_page: record.jobPosting ? record.jobPosting.company : '',
        location_page: record.jobPosting ? record.jobPosting.location : '',
        employment_type_page: record.jobPosting ? record.jobPosting.employmentType : '',
        posted_date_page: record.jobPosting ? record.jobPosting.datePosted : '',
        salary_page: record.jobPosting ? record.jobPosting.salary : '',
        text_chars: record.textChars,
        images: images.length,
        images_with_alt: record.imagesWithAlt || 0,
        image_roles: record.imageRoles || {},
        employer_mark: record.employerMark ? record.employerMark.src : '',
        shows_role: identity.showsRole,
        shows_company: identity.showsCompany,
        error: record.error || '',
        images_detail: images.slice(0, 12)
    };
}

(async () => {
    const source = arg('source');
    if (!source) {
        console.error('read-postings: --source=<a source in jobs-live.json> is required');
        process.exit(2);
    }
    const limit = Number(arg('limit', '0'));
    const browser = arg('browser', 'auto');
    const concurrency = Number(arg('concurrency', '6'));
    const asJson = process.argv.includes('--json');
    const out = path.resolve(arg('out', path.join(ROOT, 'database', 'registry', 'page-reads', `${source}.json`)));

    const file = JSON.parse(fs.readFileSync(JOBS_FILE, 'utf8'));
    const seen = new Set();
    let rows = [];
    for (const row of file.jobs || []) {
        if (row.source !== source) continue;
        const url = String(row.apply_url || '').trim();
        if (!url || seen.has(url)) continue;
        seen.add(url);
        rows.push(row);
    }
    const inFile = rows.length;
    if (limit > 0) rows = rows.slice(0, limit);
    if (!rows.length) {
        console.error(`read-postings: no rows with source=${source} in ${path.relative(ROOT, JOBS_FILE)}`);
        process.exit(1);
    }

    // the row's company is what tells the employer's mark from the job board's
    const orgNames = new Map(rows.map((row) => [row.apply_url, [row.company]]));

    const startedAt = Date.now();
    const records = await readPages(rows.map((row) => row.apply_url), { browser, concurrency, orgNames });
    const seconds = Number(((Date.now() - startedAt) / 1000).toFixed(1));

    const outRecords = rows.map((row) => {
        const record = records.get(row.apply_url);
        if (!record) {
            return {
                url: row.apply_url,
                company_row: row.company,
                title_row: row.title,
                status: 0,
                tier: '',
                error: 'no record returned'
            };
        }
        return toRecord(row, record);
    });

    const identity = {
        showsRole: outRecords.filter((r) => r.shows_role).length,
        showsCompany: outRecords.filter((r) => r.shows_company).length,
        missingRole: outRecords.filter((r) => r.status === 200 && !r.shows_role).length,
        missingCompany: outRecords.filter((r) => r.status === 200 && !r.shows_company).length,
        redirected: outRecords.filter((r) => r.redirected).length,
        notFound: outRecords.filter((r) => r.status !== 200).length
    };
    const summary = summarise(Array.from(records.values()));
    const document = {
        generated: new Date().toISOString().slice(0, 10),
        source,
        postings_in_file: inFile,
        postings_read: rows.length,
        seconds,
        summary,
        identity,
        records: outRecords
    };
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, `${JSON.stringify(document, null, 1)}\n`);

    if (asJson) {
        console.log(JSON.stringify({ source, postings_in_file: inFile, postings_read: rows.length, seconds, summary, identity, out }, null, 1));
        return;
    }
    const roles = summary.roles || {};
    console.log(`[read-postings] ${source}: ${rows.length} of ${inFile} posting(s) read in ${seconds}s (${summary.readByHttp} http, ${summary.readByBrowser} browser, ${summary.errors} error(s))`);
    console.log(`[read-postings] fields: title ${summary.title}, company ${summary.company}, location ${summary.location}, employment type ${summary.employmentType}, posted date ${summary.datePosted}, salary ${summary.salary}, description ${summary.description} of ${summary.pages}`);
    console.log(`[read-postings] images: ${summary.images} on ${summary.pagesWithImages} page(s), ${summary.imagesWithAlt} with alt text; employer mark on ${summary.employerMark} page(s)`);
    console.log(`[read-postings] roles: logo ${roles.logo || 0}, board mark ${roles.boardMark || 0}, banner ${roles.banner || 0}, social card ${roles.socialCard || 0}, icon ${roles.icon || 0}, tracking ${roles.tracking || 0}, cover ${roles.cover || 0}, unknown ${roles.unknown || 0}`);
    console.log(`[read-postings] identity: the page shows the role on ${identity.showsRole}, the company on ${identity.showsCompany}; ${identity.missingRole} page(s) do not show the role, ${identity.notFound} did not answer, ${identity.redirected} redirected`);
    console.log(`[read-postings] wrote ${path.relative(ROOT, out)}`);
})().catch((err) => {
    console.error('[read-postings] failed:', (err && err.stack) || err);
    process.exit(1);
});
