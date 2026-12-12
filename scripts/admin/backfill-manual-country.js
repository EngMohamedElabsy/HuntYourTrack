'use strict';
/*
 * Give a hand-added course row the country its provider registry record names.
 *
 * A typed course row carries a world region at most, never a country, and the courses page groups
 * its rows by country. Every one of the 457 hand-added rows therefore fell into "Global" while the
 * landing panel counted only collected rows and read Egypt 21. The registry already knows where
 * each of those five providers is, so this writes that answer onto the row, once, with
 * countrySource saying where it came from.
 *
 * Idempotent: a row that already carries a country is left alone, and a row whose provider the
 * registry does not list keeps none rather than a guess. Nothing in counts.json is touched - the
 * file this writes is the manual queue, which no count reads.
 *
 *   node scripts/admin/backfill-manual-country.js           # write
 *   node scripts/admin/backfill-manual-country.js --check    # report only, exit 1 if rows lack one
 */
const manual = require('../../backend/lib/manual-postings');

function backfill(doc) {
    const changed = [];
    const unplaceable = [];
    for (const row of doc.rows || []) {
        if (!row || row.kind !== 'course') continue;
        if (String(row.country || '').trim()) continue;
        const place = manual.courseCountry(row);
        if (!place.country) { unplaceable.push(row); continue; }
        row.country = place.country;
        row.countrySource = place.source;
        changed.push(row);
    }
    return { changed, unplaceable };
}

function main(argv) {
    const check = argv.includes('--check');
    const doc = manual.readDoc(undefined, { required: true });
    const before = (doc.rows || []).filter((r) => r && r.kind === 'course').length;
    const { changed, unplaceable } = backfill(doc);
    const byCountry = {};
    for (const row of doc.rows || []) {
        if (!row || row.kind !== 'course' || !row.country) continue;
        byCountry[row.country] = (byCountry[row.country] || 0) + 1;
    }
    console.log(`${before} hand-added course rows; ${changed.length} given a country from the provider registry`);
    console.log(`countries now on hand-added rows: ${JSON.stringify(byCountry)}`);
    if (unplaceable.length) {
        console.log(`${unplaceable.length} row(s) whose provider the registry does not list, left without one:`);
        for (const row of unplaceable.slice(0, 20)) console.log(`  ${row.provider} | ${row.title}`);
    }
    if (check) {
        if (changed.length) { console.error('BACKFILL NEEDED: run without --check to write the countries'); process.exit(1); }
        console.log('nothing to do');
        return;
    }
    if (!changed.length) { console.log('nothing to write'); return; }
    manual.writeDoc(undefined, doc);
    console.log(`wrote ${manual.manualPath()}`);
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { backfill };
