/*
 * A course title must not open or close with the separator a listing page left on it.
 *
 * The defect this guards: a scrape reads a card as one string, so the mark the page prints between
 * its label and the course name arrives in front of the title. Nine rows shipped that way, and
 * "— INHA University in Tashkent" and "- Xi'an Jiaotong" sorted to the front of an A-Z list, where
 * they were the first thing a reader saw. A sample of 48 cards found none of them, which is why
 * this test runs the whole catalogue rather than a sample.
 *
 * Two halves, and the second matters more than the first:
 *
 *   1. No shipped title starts or ends with a separator, and every shipped title is already what
 *      backend/lib/title-text.js normaliseTitle would make it - so a writer that forgets to call
 *      it fails here rather than on the live site.
 *   2. The titles that legitimately open or close with punctuation are named here, verbatim. A
 *      normaliser widened to be "thorough" would eat ".NET Core AppSettings From Start to Finish",
 *      "Theater and Cultural Diversity in the U.S." or the Spanish title that ends in "derechos.",
 *      and these assertions fail loudly when it does.
 *
 * The rows whose title is nothing but punctuation cannot be normalised without inventing a name;
 * they are listed by id with the reason, so a new one fails this test and has to be dealt with at
 * its source instead of being quietly allowed.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const CATALOGUE = path.join(ROOT, 'frontend', 'data', 'courses-catalog.json');
const {
    normaliseTitle,
    hasLeadingSeparator,
    hasTrailingSeparator
} = require(path.join(ROOT, 'backend', 'lib', 'title-text'));

const rows = JSON.parse(fs.readFileSync(CATALOGUE, 'utf8'));
const titles = rows.map((row) => String((row && row.title) || ''));

// Titles that own their punctuation. Asserted present, so a widening normaliser cannot pass.
const SURVIVORS = [
    '.NET Core AppSettings From Start to Finish',
    '.Net Full Stack Foundation',
    'Theater and Cultural Diversity in the U.S.',
    'Inclusión social de personas con discapacidad desde un enfoque de derechos.',
    'Bachelor of Business Information Technology.'
];

// Two rows shipped with a title that was nothing but punctuation. Their names come from their own
// source pages (recorded in scripts/ci/repair-course-titles.js with the URL each was read from), so
// they are asserted here verbatim: a later pass must not quietly retitle them again.
const SOURCE_NAMED = new Map([
    ['course-macquarie-university-7d9732', 'Повествование и влияние: Эффектная коммуникация'],
    ['course-dobrolyubov-linguistics--1d5525', 'Курсы английского языка для взрослых "Мир общения", все уровни!']
]);

const named = (row) => SOURCE_NAMED.has(String(row.id));

test('no shipped course title opens with a separator a scrape left behind', () => {
    const offenders = rows.filter((row) => !named(row) && hasLeadingSeparator(row.title));
    assert.deepStrictEqual(offenders.map((row) => `${row.id}: ${JSON.stringify(row.title)}`), []);
});

test('no shipped course title ends with a separator', () => {
    const offenders = rows.filter((row) => !named(row) && hasTrailingSeparator(row.title));
    assert.deepStrictEqual(offenders.map((row) => `${row.id}: ${JSON.stringify(row.title)}`), []);
});

test('every shipped title is already what the normaliser produces', () => {
    const drifting = rows
        .filter((row) => typeof row.title === 'string' && normaliseTitle(row.title) !== row.title)
        .map((row) => `${row.id}: ${JSON.stringify(row.title)} -> ${JSON.stringify(normaliseTitle(row.title))}`);
    assert.deepStrictEqual(drifting, [], 'these rows were written without backend/lib/title-text.js; a refresh would retitle them, so the file is stale');
});

test('the titles that own their punctuation survive the rule, by name', () => {
    for (const title of SURVIVORS) {
        assert.ok(titles.includes(title), `"${title}" is missing from the catalogue, or the normaliser changed it`);
        assert.strictEqual(normaliseTitle(title), title, `the normaliser now rewrites "${title}"`);
    }
});

test('no shipped title is only punctuation, and the two that were are named from their source', () => {
    const punctuationOnly = rows
        .filter((row) => typeof row.title === 'string' && row.title.trim() && !/[\p{L}\p{N}]/u.test(row.title))
        .map((row) => `${row.id}: ${JSON.stringify(row.title)}`);
    assert.deepStrictEqual(punctuationOnly, [], 'a title with no letters or digits shipped; take the name from the source page or drop the row');
    for (const [id, title] of SOURCE_NAMED) {
        const row = rows.find((r) => String(r.id) === id);
        assert.ok(row, `${id} is no longer in the catalogue`);
        assert.strictEqual(row.title, title, `${id} no longer carries the name its source page gives it`);
    }
});

test('the normaliser removes the mark and nothing else', () => {
    const cases = [
        ['— INHA University in Tashkent', 'INHA University in Tashkent'],
        ['» Memoria e oblio', 'Memoria e oblio'],
        ['> Master in Finance (MiF)', 'Master in Finance (MiF)'],
        [': Chiang Mai University, THAILAND', 'Chiang Mai University, THAILAND'],
        ["- Xi'an Jiaotong", "Xi'an Jiaotong"],
        [': Finance & Economics', 'Finance & Economics'],
        ['.. ( 4 ) ( .. 2562)', '( 4 ) ( .. 2562)'],
        ['Advanced Research Seminar in System Dynamics:', 'Advanced Research Seminar in System Dynamics'],
        ['.NET Core AppSettings From Start to Finish', '.NET Core AppSettings From Start to Finish'],
        ['-40°C Engineering', '-40°C Engineering'],
        ['Theater and Cultural Diversity in the U.S.', 'Theater and Cultural Diversity in the U.S.'],
        ['¿Qué es la IA?', '¿Qué es la IA?'],
        ['C++ Programming', 'C++ Programming'],
        [':', ':']
    ];
    for (const [input, expected] of cases) {
        assert.strictEqual(normaliseTitle(input), expected, `normaliseTitle(${JSON.stringify(input)})`);
        assert.strictEqual(normaliseTitle(normaliseTitle(input)), expected, 'a second pass must change nothing');
    }
});

test('no copy of the catalogue ships a title with the separator on it', () => {
    // The three copies are written from one run, but they have drifted before, so each is checked.
    // The titles themselves are not compared across copies here: that is a wider question than
    // this rule, and three rows already differ for reasons this test has no business deciding.
    const copies = ['database/registry/courses-catalog.json', 'database/nosql/courses-catalog.json'];
    for (const relative of copies) {
        const file = path.join(ROOT, relative);
        if (!fs.existsSync(file)) continue;
        const other = JSON.parse(fs.readFileSync(file, 'utf8'));
        const offenders = other
            .filter((row) => !named(row) && (hasLeadingSeparator(row.title) || hasTrailingSeparator(row.title)))
            .map((row) => `${row.id}: ${JSON.stringify(row.title)}`);
        assert.deepStrictEqual(offenders, [], `${relative} ships a title with a separator on it; run node scripts/ci/repair-course-titles.js`);
    }
});
