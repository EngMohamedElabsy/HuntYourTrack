'use strict';
/**
 * A course the source renamed is one row, not two, and the row that changed is written down.
 *
 * WHY THIS EXISTS. The 29 December scheduled run stopped at "Seed the database from what the fetch
 * wrote" with this registry error: the same id twice, coursera-WeSA8eTKEfG3dBL_x6licQ, as "Write
 * Effective Copilot Prompts" and as "Intelligent Assistant & Communication". Coursera's own API
 * answers that id with the second name and the slug intelligent-assistant-and-communication: one
 * course, renamed at the source, its id unchanged and its page moved. The catalogue merge keyed rows
 * on `enrollmentUrl || id`, so the stored row (old page) and the fetched row (new page) had two
 * different keys, both survived the merge, and the tree the run wrote carried one id twice. The seed
 * keys a row by its id, which is why it was the seed that noticed, hours later.
 *
 * WHAT IS PROVED, exactly, and what is not:
 *
 *   1. the merge keys a catalogue row by its id first and its page second, and two records of one
 *      renamed course share the id key, so the merge has something to join them on;
 *   2. mergeRecords, given those keys, keeps one row and names both sides in `dropped` - the title
 *      before, the title now - so the run can record what it replaced;
 *   3. the row it replaced is written to database/registry/catalogue-replaced-records.json with the
 *      id, the day, both titles and both pages, and a second write for the same id replaces that
 *      record rather than appending a nightly copy;
 *   4. neither shipped copy of the catalogue holds an id twice.
 *
 * It does not run the harvest, and it cannot: this box has no MySQL, so `npm run seed` refuses here
 * (ECONNREFUSED 127.0.0.1:3306) whatever the registry says. What is proved about the live tree is
 * (4), on the files as they are on disk; what is proved about the fault is (1) to (3), on records
 * shaped like the two that collided.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { catalogueMergeKeys, catalogueKeyIsIdentity } = require('../backend/lib/catalogue-identity');
const { recordReplaced, readReplaced } = require('../backend/lib/catalogue-copies');

const ROOT = path.resolve(__dirname, '..');

/* The two rows the 29 December run wrote, as the run wrote them: one id, two pages, two titles. */
const STORED = {
    id: 'coursera-WeSA8eTKEfG3dBL_x6licQ',
    title: 'Write Effective Copilot Prompts',
    enrollmentUrl: 'https://www.coursera.org/learn/write-effective-copilot-prompts',
};
const FETCHED = {
    id: 'coursera-WeSA8eTKEfG3dBL_x6licQ',
    title: 'Intelligent Assistant & Communication',
    enrollmentUrl: 'https://www.coursera.org/learn/intelligent-assistant-and-communication',
};

test('a catalogue row is keyed by its id first and its page second', () => {
    const keys = catalogueMergeKeys(STORED);
    assert.deepStrictEqual(keys, [`id:${STORED.id}`, `url:${STORED.enrollmentUrl}`],
        'the id is the first key: it is the key the seed enforces and the one a rename leaves alone');
    /* The point of the whole test: the two records of a renamed course still meet on the id. */
    const shared = catalogueMergeKeys(STORED).filter((key) => catalogueMergeKeys(FETCHED).includes(key));
    assert.deepStrictEqual(shared, [`id:${STORED.id}`],
        'a renamed course must still share a key with the row on disk, or the merge cannot join them');
    assert.deepStrictEqual(catalogueMergeKeys({}), [], 'a row with neither identity has no keys');
});

test('mergeRecords keeps one row for a renamed course and names both sides', async () => {
    const { mergeRecords } = require('../scripts/ingestion/reverse-api-ingestion');
    const { records, dropped } = mergeRecords([STORED], [FETCHED], catalogueMergeKeys, { label: 'Catalog' });

    assert.strictEqual(records.length, 1, 'one course is one row: the duplicate that stopped the seed cannot survive this merge');
    assert.strictEqual(records[0].title, 'Intelligent Assistant & Communication',
        'the fetched row wins on the fields it states - the source is where a rename comes from');
    assert.strictEqual(dropped.length, 1, 'the row that was replaced is named, not discarded in silence');
    assert.strictEqual(dropped[0].loser.title, 'Write Effective Copilot Prompts');
    assert.strictEqual(dropped[0].kept.title, 'Intelligent Assistant & Communication');
});

test('two ids on one page are still one row', async () => {
    /* A hand-added row and a harvested row for the same course carry different ids and one page; the
       page key is why those do not become two cards. */
    const { mergeRecords } = require('../scripts/ingestion/reverse-api-ingestion');
    const hand = { id: 'manual-copilot-prompts', title: 'Intelligent Assistant & Communication', enrollmentUrl: FETCHED.enrollmentUrl };
    const { records } = mergeRecords([hand], [FETCHED], catalogueMergeKeys, { label: 'Catalog' });
    assert.strictEqual(records.length, 1, 'the page is a key too');
    assert.strictEqual(records[0].id, FETCHED.id);
});

test('a tree that already carries both rows is collapsed to one', async () => {
    /* The state the 29 December run actually left: the catalogue on disk holding the old row and the
       new row, one id twice. A pairwise merge replaces one of them and leaves the other standing, so
       the merge walks its own result - and the row this run's fetch produced is the one that stays. */
    const { mergeRecords } = require('../scripts/ingestion/reverse-api-ingestion');
    const { records, dropped } = mergeRecords([STORED, FETCHED], [FETCHED], catalogueMergeKeys, { label: 'Catalog', collapse: catalogueKeyIsIdentity, identity: catalogueKeyIsIdentity });
    assert.strictEqual(records.length, 1, 'one id in the tree twice must come out as one row');
    assert.strictEqual(records[0].title, FETCHED.title);
    assert.strictEqual(records[0].enrollmentUrl, FETCHED.enrollmentUrl);
    assert.ok(dropped.some(({ loser }) => loser.title === STORED.title), 'the row that went is named');
});

test('two rows the fetch did not touch keep the earlier one, and the loss is named', async () => {
    /* A duplicate already in the file, with no fetched row to decide it: the earlier row stands and
       the later one is reported. This is not the fetch fusing two courses - it is a file the seed
       would refuse anyway - and it is recorded rather than dropped in silence. */
    const { mergeRecords } = require('../scripts/ingestion/reverse-api-ingestion');
    const { records, dropped } = mergeRecords([STORED, FETCHED], [], catalogueMergeKeys, { label: 'Catalog', collapse: catalogueKeyIsIdentity, identity: catalogueKeyIsIdentity });
    assert.strictEqual(records.length, 1);
    assert.strictEqual(records[0].title, STORED.title, 'the earlier row stands when neither side is this run\'s');
    assert.strictEqual(dropped.length, 1, 'and the one that went is named');
});

test('two rows the fetch did not touch, sharing only a page, are left alone', async () => {
    /* The catalogue holds a hand-added row beside a harvested one for the same page on purpose - 87
       pairs do today - and a duplicate-id fix must not take those cards out of the product. Only the
       identity is collapsed when neither side of the pair is this run's fetch. */
    const { mergeRecords } = require('../scripts/ingestion/reverse-api-ingestion');
    const hand = { id: 'manual-copilot-prompts', title: 'Write Effective Copilot Prompts', enrollmentUrl: STORED.enrollmentUrl };
    const { records, dropped } = mergeRecords([STORED, hand], [], catalogueMergeKeys, { label: 'Catalog', collapse: catalogueKeyIsIdentity, identity: catalogueKeyIsIdentity });
    assert.strictEqual(records.length, 2, 'two ids on one page are two rows when the fetch produced neither of them');
    assert.strictEqual(dropped.length, 0);
});

test('a course that did not change is not merged away', async () => {
    const { mergeRecords } = require('../scripts/ingestion/reverse-api-ingestion');
    const other = { id: 'coursera-other', title: 'Something Else', enrollmentUrl: 'https://www.coursera.org/learn/other' };
    const { records, dropped } = mergeRecords([STORED], [FETCHED, other], catalogueMergeKeys, { label: 'Catalog' });
    assert.strictEqual(records.length, 2, 'an unrelated course is its own row');
    assert.strictEqual(dropped.length, 1, 'only the replaced row is reported');
});

test('the row the merge replaced is written down, with what it said before and after', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replaced-'));
    const file = 'database/registry/catalogue-replaced-records.json';
    try {
        const first = recordReplaced([{
            id: STORED.id,
            why: 'the source lists this id once and this run\'s fetch returned it under a different name',
            was: { title: STORED.title, url: STORED.enrollmentUrl },
            now: { title: FETCHED.title, url: FETCHED.enrollmentUrl },
        }], { root: dir, file, today: '2026-12-29' });
        assert.strictEqual(first.added, 1);

        const doc = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
        assert.strictEqual(doc.rows.length, 1);
        assert.strictEqual(doc.rows[0].id, STORED.id);
        assert.strictEqual(doc.rows[0].day, '2026-12-29');
        assert.deepStrictEqual(doc.rows[0].was, { title: STORED.title, url: STORED.enrollmentUrl },
            'the record says what the row said before, or a reader cannot tell a rename from a loss');
        assert.deepStrictEqual(doc.rows[0].now, { title: FETCHED.title, url: FETCHED.enrollmentUrl });
        assert.ok(doc.rows[0].why, 'and why the merge kept the row it kept');

        /* The same course renamed again is the same record, not a second night's copy of it. */
        recordReplaced([{ id: STORED.id, why: 'renamed again', was: { title: FETCHED.title }, now: { title: 'Third Name' } }],
            { root: dir, file, today: '2026-12-30' });
        const again = readReplaced({ root: dir, file });
        assert.strictEqual(again.rows.length, 1, 'one record per id: the latest answer stands');
        assert.strictEqual(again.rows[0].now.title, 'Third Name');
        assert.strictEqual(again.rows[0].day, '2026-12-30');
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('neither shipped copy of the catalogue holds an id twice', () => {
    const files = ['database/registry/courses-catalog.json', 'frontend/data/courses-catalog.json'];
    let walked = 0;
    for (const file of files) {
        const full = path.join(ROOT, file);
        if (!fs.existsSync(full)) continue;
        const rows = JSON.parse(fs.readFileSync(full, 'utf8'));
        assert.ok(Array.isArray(rows) && rows.length > 0, `${file} holds rows; a walk over an empty file proves nothing`);
        const seen = new Map();
        const twice = [];
        for (const row of rows) {
            const id = String((row && row.id) || '');
            if (!id) continue;
            if (seen.has(id)) twice.push(`${id}: "${seen.get(id)}" and "${row.title || ''}"`);
            else seen.set(id, row.title || '');
        }
        assert.deepStrictEqual(twice, [], `${file} lists one id twice - the seed keys a row by its id and will refuse this tree:\n  ${twice.join('\n  ')}`);
        walked += rows.length;
    }
    assert.ok(walked > 0, 'no catalogue copy was read, so nothing was checked');
});
