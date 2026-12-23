'use strict';
/*
 * A posting's picture is the employer's own asset, or there is no picture and the card draws its
 * plate.
 *
 * His ruling of 23 December, after the Stripe card opened on a screenshot of its own careers page:
 * a rendering of the page is never a poster, a board-generated card that repeats the posting's own
 * title and company is never a poster, and a list of other companies is never a poster. Everything
 * else stays - a shared company logo, a brand banner, a small logo tile - because those are the
 * employer saying "this is us".
 *
 * The rules live in scripts/ingestion/lib/poster-rules.js and the harvest calls them where it
 * chooses a picture. This check is the second lock: it reads the shipped rows and fails when one
 * carries a picture the rules refuse, so a data edit or a re-derive cannot undo the ruling quietly.
 *
 *   node scripts/ci/poster-check.js            # report
 *   node scripts/ci/poster-check.js --check    # exit 1 on any refused picture
 */
const fs = require('fs');
const path = require('path');
const { posterVerdict, isRefused } = require('../ingestion/lib/poster-rules');

const ROOT = path.resolve(__dirname, '../..');
const FILES = ['frontend/data/opportunities.json', 'frontend/data/jobs-live.json'];
const BLOCKLIST = path.join(ROOT, 'scripts/ingestion/poster-blocklist.json');

function rowsOf(file) {
    const data = JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
    if (Array.isArray(data)) return data;
    return data.jobs || data.postings || data.rows || [];
}

const check = process.argv.includes('--check');
const blocklist = JSON.parse(fs.readFileSync(BLOCKLIST, 'utf8')).refused || [];
const blocked = new Map(blocklist.map((b) => [b.url, b]));

let rows = 0; let withPicture = 0; const refused = []; const unsure = [];
for (const file of FILES) {
    for (const row of rowsOf(file)) {
        rows += 1;
        const url = String(row.thumbnail || row.imageUrl || '').trim();
        if (!url) continue;
        withPicture += 1;
        const listed = blocked.get(url);
        if (listed) {
            refused.push({ file, id: row.id, org: row.orgName || row.company, url, rule: `${listed.role}: ${listed.why}` });
            continue;
        }
        const verdict = posterVerdict(
            { thumbnail: url, title: row.title, orgName: row.orgName || row.company },
            { alt: '', filename: url }
        );
        if (isRefused(verdict)) refused.push({ file, id: row.id, org: row.orgName || row.company, url, rule: verdict.rule });
        else if (verdict.role === 'unsure') unsure.push(row.id);
    }
}

console.log(`[poster-check] ${rows} rows, ${withPicture} with a picture`);
if (refused.length) {
    console.log(`[poster-check] ${refused.length} row(s) carry a picture the rules refuse:`);
    for (const r of refused.slice(0, 20)) console.log(`  ${r.file} ${r.id} (${r.org || '?'}): ${r.rule}`);
} else {
    console.log('[poster-check] no row carries a refused picture');
}
/* The unsure list is a report, never a failure: those rows need a person to look at the image, and
   the count is here so the list cannot grow silently. */
console.log(`[poster-check] ${unsure.length} row(s) have no pixel verdict and are kept (needs a look)`);
if (check && refused.length) process.exit(1);
