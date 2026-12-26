'use strict';

/*
 * A seed that dies on an insert has to say which row it died on.
 *
 * The message this replaces was "Data too long for column 'type' at row 312", which names a column
 * and a position inside a 400-row statement. Finding the row meant reconstructing the dataset, and
 * that cost a night. The seed now throws the same failure with the row's identity, the value, its
 * length and the width of the column, and this file holds that message to the row it names.
 */

const test = require('node:test');
const assert = require('node:assert');

const { describeInsertFailure, statementRowOf, identityOf, overlongValues } = require('../../backend/lib/insert-failure');

const TABLE = 'internships';
const COLUMNS = ['external_id', 'title', 'type'];
const LIMITS = new Map([['external_id', 140], ['title', 400], ['type', 40]]);
const query = async () => [...LIMITS].map(([name, max_length]) => ({ name, max_length }));

/** the shape mysql2 throws, message included */
function tooLong(column, row) {
  const error = new Error(`Data too long for column '${column}' at row ${row}`);
  error.code = 'ER_DATA_TOO_LONG';
  error.errno = 1406;
  error.sqlState = '22001';
  return error;
}

const GERMAN_LABEL = 'Unbefristeter arbeitsvertrag, hilfstätigkeit / student';

test('the position MySQL names is read from its message', () => {
  assert.strictEqual(statementRowOf(tooLong('type', 312)), 312);
  assert.strictEqual(statementRowOf(new Error('Deadlock found when trying to get lock')), null);
});

test('the row is identified by the column a person knows it by', () => {
  assert.strictEqual(identityOf(['opp-x', 'A title', 'internship'], COLUMNS), 'external_id "opp-x"');
  assert.strictEqual(identityOf(['', 'A title', 'internship'], COLUMNS), '');
});

test('only the values longer than their column are named', () => {
  const found = overlongValues(['opp-x', 'A title', GERMAN_LABEL], COLUMNS, LIMITS);
  assert.strictEqual(found.length, 1);
  assert.strictEqual(found[0].column, 'type');
  assert.strictEqual(found[0].length, 54);
  assert.strictEqual(found[0].limit, 40);
});

test('a failing insert names the row, the value, its length and the width it broke', async () => {
  const rows = [
    ['opp-a', 'First', 'internship'],
    ['opp-board-arbeitnow-marketing', 'Werkstudent Marketing (m/w/d)', GERMAN_LABEL],
    ['opp-c', 'Third', 'training'],
  ];
  const failure = await describeInsertFailure({ table: TABLE, columns: COLUMNS, rows, error: tooLong('type', 2), query });

  assert.strictEqual(failure.rowNumber, 2);
  assert.strictEqual(failure.code, 'ER_DATA_TOO_LONG');
  assert.match(failure.message, /INSERT INTO internships failed: Data too long for column 'type' at row 2/);
  assert.match(failure.message, /ER_DATA_TOO_LONG, errno 1406, sqlState 22001/);
  assert.match(failure.message, /row 2 of 3 of this statement: external_id "opp-board-arbeitnow-marketing"/);
  assert.match(failure.message, /type = "Unbefristeter arbeitsvertrag, hilfstätigkeit \/ student" is 54 characters; internships\.type holds 40/);
  assert.ok(failure.cause, 'the driver error is kept as the cause');
});

test('a failure that names no position still finds the over-long row', async () => {
  const rows = [
    ['opp-a', 'First', 'internship'],
    ['opp-b', 'Second', GERMAN_LABEL],
  ];
  const error = new Error('Some driver failure with no position');
  const failure = await describeInsertFailure({ table: TABLE, columns: COLUMNS, rows, error, query });
  assert.match(failure.message, /row 2 of 2 of this statement: external_id "opp-b"/);
  assert.match(failure.message, /internships\.type holds 40/);
});

test('a failure that is not about width says so instead of guessing', async () => {
  const rows = [['opp-a', 'First', 'internship']];
  const error = new Error("Duplicate entry 'opp-a' for key 'uq_internships_external'");
  error.code = 'ER_DUP_ENTRY';
  error.errno = 1062;
  const failure = await describeInsertFailure({ table: TABLE, columns: COLUMNS, rows, error, query });
  assert.match(failure.message, /ER_DUP_ENTRY/);
  assert.match(failure.message, /external_id "opp-a"/);
  assert.match(failure.message, /the width is not what refused it/);
});

test('without the database the row is still named', async () => {
  const rows = [['opp-a', 'First', 'internship'], ['opp-b', 'Second', GERMAN_LABEL]];
  const failure = await describeInsertFailure({
    table: TABLE,
    columns: COLUMNS,
    rows,
    error: tooLong('type', 2),
    query: async () => { throw new Error('no database'); },
  });
  assert.match(failure.message, /row 2 of 2 of this statement: external_id "opp-b"/);
});
