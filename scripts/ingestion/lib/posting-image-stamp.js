'use strict';
/**
 * Put the picture a posting page publishes onto the posting's own row.
 *
 * The record of what each page published lives in database/registry/posting-images.json, keyed the
 * way the card map keys it. This writes it onto the shipped rows, in the same shape a course row
 * carries its own picture: `thumbnail` is the url, and `image` says what kind of picture it is and
 * which page it was read from, so the card can draw a mark as a mark instead of cropping it like a
 * photograph. A posting whose page published nothing gets `image.kind: ''` and no thumbnail, which
 * is a record of having looked rather than an absence to fill with something else.
 *
 * Split from the read so a bounded run can read 200 pages and still write them, without paying for
 * the other 2,280. The nightly ingest carries both fields forward on a re-fetch: see
 * keepStrongerVerdict in scripts/ingestion/ats-jobs-ingestion.js.
 */

const fs = require('fs');
const path = require('path');

const readJson = (file, dflt) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { return dflt; } };

function stamp(ROOT, registry) {
    /* The jobs file ships in two places and its producer writes both; a stamp that touched one copy
     * would leave the pair out of step, which scripts/ci/verify-data-counts.js refuses. */
    const jobsFiles = [
        path.join(ROOT, 'frontend', 'data', 'jobs-live.json'),
        path.join(ROOT, 'database', 'registry', 'jobs-live.json')
    ];
    const jobsFile = jobsFiles[0];
    const oppsFile = path.join(ROOT, 'frontend', 'data', 'opportunities.json');
    const entries = (registry && registry.entries) || {};
    const today = new Date().toISOString().slice(0, 10);
    let jobs = 0;
    let internships = 0;

    /* `keepEmpty` is the difference between the two documents' contracts: the internship projection
     * promises thumbnail as an empty string when the page publishes no picture (image-paths.test.js
     * holds that), while the job projection omits the key entirely. Writing one shape into both put
     * 443 rows of drift on jobs. */
    const apply = (row, entry, keepEmpty) => {
        if (entry.url) {
            row.thumbnail = entry.url;
            row.image = { kind: entry.kind, width: entry.width, height: entry.height, page: entry.page, rule: entry.rule, at: entry.at || today };
        } else {
            if (keepEmpty) row.thumbnail = '';
            else delete row.thumbnail;
            row.image = { kind: '', page: entry.page, rule: entry.reason || '', at: entry.at || today };
        }
    };

    const jobsDoc = readJson(jobsFile, { jobs: [] });
    const jobRows = Array.isArray(jobsDoc.jobs) ? jobsDoc.jobs : [];
    for (const row of jobRows) {
        const key = `job:${String(row.apply_url || '').trim().split('#')[0].slice(0, 140)}`;
        const entry = entries[key];
        if (!entry) continue;
        apply(row, entry);
        jobs += 1;
    }
    if (jobs) {
        for (const file of jobsFiles) {
            const doc = readJson(file, { jobs: [] });
            const rows = Array.isArray(doc.jobs) ? doc.jobs : [];
            for (const row of rows) {
                const key = `job:${String(row.apply_url || '').trim().split('#')[0].slice(0, 140)}`;
                const entry = entries[key];
                if (entry) apply(row, entry, false);
            }
            doc.meta = doc.meta || {};
            doc.meta.with_picture = rows.filter((row) => row.thumbnail).length;
            // the indent the file already uses, so a stamp is a few added lines and not a rewrite
            fs.writeFileSync(file, `${JSON.stringify(doc, null, 2)}\n`);
        }
    }

    /* The internships document ships in two places for the same reason the jobs one does: the
     * frontend copy is what the export writes and the registry copy is what the seed reads, so a
     * stamp that touched only one left the database unable to hold what the file claimed - the
     * data path check named it on 21 December as "DRIFT opportunities.json: row 0: thumbnail,
     * image". Both are stamped here. */
    const oppsFiles = [oppsFile, path.join(ROOT, 'database', 'registry', 'opportunities.json')];
    const opps = readJson(oppsFile, []);
    if (Array.isArray(opps)) {
        for (const row of opps) {
            const entry = entries[`internship:${String(row.id || '').trim()}`];
            if (!entry) continue;
            internships += 1;
        }
        if (internships) {
            for (const file of oppsFiles) {
                const doc = readJson(file, []);
                if (!Array.isArray(doc)) continue;
                for (const row of doc) {
                    const entry = entries[`internship:${String(row.id || '').trim()}`];
                    if (entry) apply(row, entry, true);
                }
                fs.writeFileSync(file, `${JSON.stringify(doc, null, 2)}\n`);
            }
        }
    }

    const shipped = readJson(jobsFile, { jobs: [] });
    const withPicture = (Array.isArray(shipped.jobs) ? shipped.jobs : []).filter((row) => row.thumbnail).length;
    console.log(`[posting-images] stamped ${jobs} job row(s) and ${internships} internship row(s); ${withPicture} job(s) now carry a picture`);
    return { jobs, internships };
}

module.exports = { stamp };
