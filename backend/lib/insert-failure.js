'use strict';
/**
 * A failed insert has to say which row failed and what was in it.
 *
 * MySQL answers a value that does not fit with
 *
 *   Data too long for column 'type' at row 312   (ER_DATA_TOO_LONG, errno 1406, sqlState 22001)
 *
 * and that message cost a night: it names the column and a position inside a statement that the
 * seed builds from up to 400 rows at a time, so the next person has to reconstruct which of the
 * dataset's rows that position is, and what the value was. Everything needed to say it plainly is
 * in hand at the moment of failure - the rows, the column list, and the widths in
 * information_schema - so the seed throws a message that names the row, the value and the width it
 * broke.
 */
const VALUE_EXCERPT = 120;

/** the position MySQL names, which is 1-based inside the statement */
function statementRowOf(error) {
  const match = /at row (\d+)/i.exec(String((error && error.message) || ''));
  return match ? Number(match[1]) : null;
}

/** the columns that identify a row to a person reading the message, in the order worth trying */
const IDENTITY_COLUMNS = ['external_id', 'listing_slug', 'slug', 'username', 'email', 'dataset_id', 'id'];

function identityOf(row, columns) {
  for (const name of IDENTITY_COLUMNS) {
    const at = columns.indexOf(name);
    if (at < 0) continue;
    const value = row[at];
    if (value === null || value === undefined || String(value) === '') continue;
    return `${name} ${JSON.stringify(String(value))}`;
  }
  return '';
}

/** every text column of the table, with the number of characters it holds */
async function columnWidths(query, table) {
  const rows = await query(
    `SELECT column_name AS name, character_maximum_length AS max_length
       FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = ? AND character_maximum_length IS NOT NULL`,
    [table]
  );
  return new Map((rows || []).map((row) => [String(row.name).toLowerCase(), Number(row.max_length)]));
}

/** the values of one row that are longer than their column allows */
function overlongValues(row, columns, widths) {
  const out = [];
  columns.forEach((column, at) => {
    const limit = widths.get(String(column).toLowerCase());
    const value = row[at];
    if (limit === undefined || value === null || value === undefined) return;
    const text = String(value);
    if (text.length > limit) out.push({ column, text, length: text.length, limit });
  });
  return out;
}

function excerpt(text) {
  return text.length > VALUE_EXCERPT ? `${text.slice(0, VALUE_EXCERPT)}...` : text;
}

/**
 * Build the error the seed should throw in place of the driver's.
 *
 * @param table   the table the statement wrote to
 * @param columns the column list of the statement
 * @param rows    the rows of the statement that failed, as arrays
 * @param error   what the driver threw
 * @param query   (sql, params) -> rows, used to read the column widths; optional in tests
 */
async function describeInsertFailure({ table, columns, rows, error, query }) {
  const driver = String((error && error.message) || 'the insert failed');
  const codes = [
    error && error.code,
    error && error.errno !== undefined ? `errno ${error.errno}` : '',
    error && error.sqlState ? `sqlState ${error.sqlState}` : '',
  ].filter(Boolean).join(', ');
  const at = statementRowOf(error);
  const lines = [`INSERT INTO ${table} failed: ${driver}${codes ? ` (${codes})` : ''}`];

  let widths = new Map();
  if (typeof query === 'function') {
    try {
      widths = await columnWidths(query, table);
    } catch (err) {
      // the message still names the row; the widths are the part that needs the database
      widths = new Map();
    }
  }

  // The row MySQL names, when it names one. Otherwise every row of the statement is checked, so a
  // failure that says nothing about a position still gets a row if one of them is over-long. A
  // statement that holds one row is named even when nothing in it is over-long: that row is the one
  // the statement refused, whatever the reason.
  const named = at && Array.isArray(rows) && rows[at - 1] ? { row: rows[at - 1], position: at } : null;
  const single = !named && Array.isArray(rows) && rows.length === 1 ? { row: rows[0], position: 1 } : null;
  const checked = named ? [named] : (rows || []).map((row, index) => ({ row, position: index + 1 }));
  const offending = [];
  for (const candidate of checked) {
    for (const item of overlongValues(candidate.row, columns, widths)) offending.push({ ...item, ...candidate });
  }

  const subject = named || single || (offending.length ? { row: offending[0].row, position: offending[0].position } : null);
  if (subject) {
    const identity = identityOf(subject.row, columns);
    lines.push(`  row ${subject.position}${rows && rows.length ? ` of ${rows.length}` : ''} of this statement${identity ? `: ${identity}` : ''}`);
  }

  for (const item of offending) {
    lines.push(`  ${item.column} = ${JSON.stringify(excerpt(item.text))} is ${item.length} characters; ${table}.${item.column} holds ${item.limit}`);
  }
  if (subject && !offending.length) {
    lines.push('  no value in that row is longer than its column, so the width is not what refused it');
  }

  const failure = new Error(lines.join('\n'), { cause: error });
  failure.code = error && error.code;
  failure.errno = error && error.errno;
  failure.sqlState = error && error.sqlState;
  failure.table = table;
  failure.rowNumber = at || (offending.length ? offending[0].position : null);
  return failure;
}

module.exports = { describeInsertFailure, statementRowOf, identityOf, overlongValues, columnWidths };
