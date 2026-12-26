/* The key order the exporter writes, asserted on every row of every catalogue copy.
 *
 * Stage 6 caught one row of a patch by its shape: "the same fields in a different order (database
 * has track at position 19, the file has descriptionSource)". The row had been rebuilt by hand to
 * carry three fields onto a survivor, and the three were appended after the last key the exporter
 * writes. Every guard that reads the files as data passed; only the data path saw it, because field
 * order is how it tells a file the exporter wrote from a file someone shaped.
 *
 * The rule comes from the exporter itself, not from another row. backend/lib/dataset-shapes.js
 * datasetCourse() builds the row, then withAttributes() re-orders it into the row's own stored
 * field_order and appends any key that order did not name, and after that returns, datasetCourse
 * appends descriptionSource last:
 *
 *   const out = withAttributes(ordered(row, values, COURSE_ORDER), attributes, row.field_order);
 *   if (row.description_source) out.descriptionSource = row.description_source;
 *
 * So for a row that already exists, the file's own order is the stored order and the exporter
 * reproduces it, with descriptionSource moved to the end. A row whose descriptionSource sits
 * anywhere else was not written by the exporter.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = require('../paths').ROOT;
/* Two copies, not three: 60c3d498 (#3181), "One catalogue, not two: the nosql copy goes", deleted
 * database/nosql/courses-catalog.json because it was 61 MB and byte-identical to the registry copy,
 * and moved every reader to the two that remain. This test was one of the readers left behind, so on
 * a plain checkout it threw ENOENT on a file that is deliberately not there - an assertion that
 * could not pass anywhere, for a copy that no longer exists. */
const COPIES = [
  'frontend/data/courses-catalog.json',
  'database/registry/courses-catalog.json',
];

/** the sequence the exporter writes for a row whose other keys are already in their stored order */
function exportedKeyOrder(keys) {
  const rest = keys.filter((key) => key !== 'descriptionSource');
  return keys.includes('descriptionSource') ? rest.concat('descriptionSource') : rest;
}

const readCopy = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));

test('every row of every catalogue copy carries the key order the exporter writes', () => {
    let checked = 0;
    const problems = [];
    for (const file of COPIES) {
        for (const row of readCopy(file)) {
            checked += 1;
            const actual = Object.keys(row);
            const expected = exportedKeyOrder(actual);
            if (actual.join(',') !== expected.join(',')) {
                problems.push(`${file} ${row.id}: ${actual.join(',')} != ${expected.join(',')}`);
            }
        }
    }
    assert.deepStrictEqual(problems.slice(0, 5), [],
        `${problems.length} row(s) carry keys in an order the exporter would not write; the first are above. ` +
        'Reorder the keys to the exporter\'s sequence and change no value: a row shaped by hand is what data:check reports as drift.');
    console.log(`[key order] ${checked} row(s) across ${COPIES.length} copies match the exporter's sequence`);
});

test('the rule catches a key appended after descriptionSource, which is how the drift happened', () => {
    const handShaped = ['id', 'title', 'track', 'descriptionSource', 'faculty'];
    assert.notDeepStrictEqual(handShaped, exportedKeyOrder(handShaped),
        'a row with descriptionSource in the middle has to be reported, or this test cannot fail');
    assert.deepStrictEqual(exportedKeyOrder(handShaped), ['id', 'title', 'track', 'faculty', 'descriptionSource']);
});

test('a row the exporter wrote is unchanged by the rule', () => {
    const written = ['id', 'title', 'track', 'faculty', 'descriptionSource'];
    assert.deepStrictEqual(exportedKeyOrder(written), written);
    const without = ['id', 'title', 'track'];
    assert.deepStrictEqual(exportedKeyOrder(without), without);
});

/* The rows the Coursera builder produces, and the one function that puts them in the exporter's order
 * at the write. Three passes in scripts/ingestion/reverse-api-ingestion.js add a field after the row
 * literal - the Guided Project tag, the sourced level and source_url carried from the previous copy,
 * the category correction - so the row reaches the writer as "...,description,descriptionSource,
 * type,level,source_url". 10,230 rows looked like that on 24 December and stopped the nightly at its
 * test step, while every guard that reads the files as data passed. */
test('a row three passes appended to is put back in the exporter\'s order', () => {
  const { orderForExport } = require('../../scripts/ingestion/reverse-api-ingestion');
  const built = {
    id: 'coursera-x',
    title: 'A course',
    description: 'the text',
    descriptionSource: 'coursera-api',
    type: 'Guided Project',
    level: 'Beginner',
    source_url: 'https://example.test/course',
  };
  const ordered = orderForExport(built);
  assert.deepStrictEqual(Object.keys(ordered), ['id', 'title', 'description', 'type', 'level', 'source_url', 'descriptionSource'],
    'source_url then descriptionSource last, which is where the export writes them');
  assert.deepStrictEqual(exportedKeyOrder(Object.keys(ordered)), Object.keys(ordered), 'the row is in the order the test above holds every copy to');
});

test('a row with nothing appended is left as it is', () => {
  const { orderForExport } = require('../../scripts/ingestion/reverse-api-ingestion');
  const row = { id: 'a', title: 't', description: 'd' };
  assert.deepStrictEqual(orderForExport(row), row);
  assert.deepStrictEqual(Object.keys(orderForExport(row)), Object.keys(row));
});

test('the catalogue writer is handed ordered rows', () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'ingestion', 'reverse-api-ingestion.js'), 'utf-8');
  assert.match(src, /writeCatalogueCopies\(strippedCourses\.map\(orderForExport\)/, 'the order is put back once, at the write, not by each pass');
});
