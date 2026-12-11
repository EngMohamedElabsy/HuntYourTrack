/*
 * Remove the listing page's separator from the front or the end of a shipped course title.
 *
 * The writers strip it as they store a row (backend/lib/title-text.js, called from
 * scripts/ingestion/run-providers.js and scripts/ingestion/reverse-api-ingestion.js), but rows
 * that arrived before the rule shipped keep their mark until something re-fetches them. This is
 * the pass that fixes them now, in all three copies of the catalogue at once, so none of them can
 * lag: frontend/data, database/registry and database/nosql.
 *
 * It is idempotent - a second run finds nothing to change - and it only ever removes the
 * separator: no title is retyped, capitalised or shortened. A title that is nothing but a
 * separator is left alone and reported, because the honest fix for that row is its source, not a
 * name this script invents. tests/course-titles.test.js is the guard that keeps them out.
 *
 *   node scripts/ci/repair-course-titles.js [--check]
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const { normaliseTitle } = require('../../backend/lib/title-text');

/*
 * Two rows shipped with a title that was nothing but punctuation, because the listing page printed a
 * separator where the course name belongs. Neither can be normalised without inventing a name, so
 * the name comes from the source page itself, read on 11 Dec 2026 and recorded here with its URL:
 *
 *   - course-macquarie-university-7d9732, https://www.coursera.org/learn/communicate-with-impact-ru
 *     page title "Повествование и влияние: Эффектная коммуникация | Coursera" - the Russian edition
 *     of Communicate with Impact.
 *   - course-dobrolyubov-linguistics--1d5525, https://lunn.ru/ru/page/kursy-angliyskogo-yazyka-dlya-vzroslyh-mir-obshcheniya-vse-urovni
 *     page title "Курсы английского языка для взрослых "Мир общения", все уровни! | LUNN".
 *
 * The site's own name after the pipe is the page's chrome, not the course's name, so it is dropped.
 * Nothing else about either row changes, and the rows stay in the harvest and in the catalogue.
 */
const SOURCE_NAMES = new Map([
    ['course-macquarie-university-7d9732', 'Повествование и влияние: Эффектная коммуникация'],
    ['course-dobrolyubov-linguistics--1d5525', 'Курсы английского языка для взрослых "Мир общения", все уровни!']
]);

const FILES = [
    'frontend/data/courses-catalog.json',
    'database/registry/courses-catalog.json',
    'database/nosql/courses-catalog.json'
];

/** Re-serialise in the style the file already uses, so the diff is the titles and nothing else. */
function writeLike(file, raw, rows) {
    const pretty = /^\s*\[\s*\n/.test(raw);
    const text = pretty ? `${JSON.stringify(rows, null, 2)}${raw.endsWith('\n') ? '\n' : ''}` : JSON.stringify(rows);
    fs.writeFileSync(file, text, 'utf8');
}

function main() {
    const check = process.argv.includes('--check');
    let changed = 0;
    const stillBroken = [];
    for (const relative of FILES) {
        const file = path.join(ROOT, relative);
        if (!fs.existsSync(file)) {
            console.log(`[titles] ${relative}: not present, skipped`);
            continue;
        }
        const raw = fs.readFileSync(file, 'utf8');
        const rows = JSON.parse(raw);
        let fileChanged = 0;
        for (const row of rows) {
            if (!row || typeof row.title !== 'string') continue;
            const sourced = SOURCE_NAMES.get(String(row.id));
            const title = sourced || normaliseTitle(row.title);
            if (title === row.title) continue;
            if (check) {
                console.log(`[titles] would fix ${relative} ${row.id}: ${JSON.stringify(row.title)} -> ${JSON.stringify(title)}`);
            }
            row.title = title;
            fileChanged += 1;
        }
        changed += fileChanged;
        if (fileChanged && !check) writeLike(file, raw, rows);
        console.log(`[titles] ${relative}: ${fileChanged} title(s) ${check ? 'to fix' : 'fixed'} of ${rows.length}`);
    }
    // a title that is only punctuation cannot be normalised without inventing one; name it. Read
    // back what is on disk now, so a --check run reports the rows that would still be broken.
    const rows = JSON.parse(fs.readFileSync(path.join(ROOT, FILES[0]), 'utf8'));
    for (const row of rows) {
        if (typeof row.title !== 'string' || !row.title.trim()) continue;
        const title = check ? normaliseTitle(row.title) : row.title;
        if (normaliseTitle(title) !== title || /^[^\p{L}\p{N}]+$/u.test(title)) stillBroken.push(row);
    }
    for (const row of stillBroken.slice(0, 10)) {
        console.log(`[titles] left alone: ${JSON.stringify(row.title)} (${row.provider}) needs its source, not a rewrite`);
    }
    console.log(`[titles] ${changed} title(s) ${check ? 'would change' : 'changed'}, ${stillBroken.length} row(s) left for their source`);
    if (check && changed > 0) process.exit(1);
}

if (require.main === module) main();

module.exports = { main, FILES, SOURCE_NAMES };
