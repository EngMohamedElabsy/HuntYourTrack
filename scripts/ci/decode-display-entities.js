#!/usr/bin/env node
/*
 * Repairs display text that arrived entity-encoded, and writes down what it changed.
 *
 * The feeds behind these files send HTML, and some of them send it already escaped, so a
 * description landed as "&lt;p&gt;&lt;strong&gt;About us&lt;/strong&gt;&lt;/p&gt;" and the page,
 * which escapes what it prints, showed the student the brackets and the letters. The same fault
 * put "&amp;nbsp;" inside Arabic course titles. backend/lib/display-text.js does the conversion;
 * this script applies it to the shipped data, one field at a time, and never to a field whose
 * characters are data (a url, an id) rather than words.
 *
 * It is safe to run again: a second run finds nothing to change and says so.
 *
 * A description the conversion leaves under the forty characters the ingester requires is blanked
 * rather than shipped as a fragment, the same rule scripts/ingestion/ats-jobs-ingestion.js applies
 * when it writes a row. Every blanked row is printed with the text it held before and after.
 *
 *   node scripts/ci/decode-display-entities.js           # repair and report
 *   node scripts/ci/decode-display-entities.js --check   # report only, exit 1 if anything is encoded
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { toPlainText, findEntities, findMarkup, isDataField } = require(path.join(__dirname, '..', '..', 'backend', 'lib', 'display-text.js'));

const root = path.join(__dirname, '..', '..');
const CHECK_ONLY = process.argv.includes('--check');

// The same floor the ingester applies to a description before it writes a row.
const MIN_DESCRIPTION_CHARS = 40;
const FLOOR_FIELDS = new Set(['description', 'desc', 'descEn', 'summary']);

// Everything the site and the mirrors ship. A directory is walked, so a new data file is covered
// without being listed here.
const TARGETS = [
  'frontend/data',
  'database/registry',
  'database/mongodb',
];

function walkJson(dir, out) {
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) walkJson(full, out);
    else if (name.endsWith('.json')) out.push(full);
  }
  return out;
}

function rowsOf(doc) {
  if (Array.isArray(doc)) return doc;
  for (const key of ['jobs', 'records', 'items', 'data', 'courses', 'providers']) {
    if (Array.isArray(doc[key])) return doc[key];
  }
  return null;
}

function rowId(row, index, relPath) {
  if (!row || typeof row !== 'object') return String(index);
  if (row.id) return String(row.id);
  if (row.slug) return String(row.slug);
  // The jobs board numbers a posting by its position in the file and the details page links to it
  // as job-<n>, so that is the id a person can act on. The url is kept beside it for the report.
  if (/jobs-live\.json$/.test(relPath)) return `job-${index}`;
  return `row-${index}`;
}

// One value in, one value out. An array of strings (skills, tags) is converted item by item.
function convert(field, value, report) {
  if (typeof value === 'string') {
    // A field needs work when it holds an entity-encoded sequence, or when it holds a tag the
    // source never encoded at all: both print as themselves on a page that escapes what it writes.
    if (!findEntities(value).length && !findMarkup(value).length) return value;
    const plain = toPlainText(value);
    const leaf = String(field).split('.').pop();
    if (FLOOR_FIELDS.has(leaf) && plain.length < MIN_DESCRIPTION_CHARS) {
      report.blanked.push({ field, before: value, after: plain, reason: `under ${MIN_DESCRIPTION_CHARS} characters after conversion` });
      return '';
    }
    report.changed.push({ field, before: value, after: plain });
    return plain;
  }
  if (Array.isArray(value)) return value.map((item) => convert(field, item, report));
  if (value && typeof value === 'object') {
    const next = {};
    for (const key of Object.keys(value)) next[key] = convert(field + '.' + key, value[key], report);
    return next;
  }
  return value;
}

/*
 * Replace the changed values in the file text without reformatting anything else: the file keeps
 * its own indentation and key order, so the diff is the words that changed and nothing more.
 */
function replaceInOrder(text, pairs) {
  let cursor = 0;
  let out = '';
  let applied = 0;
  for (const [oldValue, newValue] of pairs) {
    const needle = JSON.stringify(oldValue);
    const at = text.indexOf(needle, cursor);
    if (at === -1) continue;
    out += text.slice(cursor, at) + JSON.stringify(newValue);
    cursor = at + needle.length;
    applied += 1;
  }
  out += text.slice(cursor);
  return { text: out, applied };
}

const summary = [];
const blankedRows = [];
let totalChanged = 0;

for (const rel of TARGETS) {
  for (const file of walkJson(path.join(root, rel), [])) {
    const relPath = path.relative(root, file).split(path.sep).join('/');
    let doc;
    const raw = fs.readFileSync(file, 'utf8');
    try {
      doc = JSON.parse(raw);
    } catch (err) {
      console.log(`skip ${relPath}: ${err.message}`);
      continue;
    }

    const rows = rowsOf(doc);
    const pairs = [];
    const perField = new Map();
    const changedRows = [];

    const applyTo = (node, field, id, row) => {
      if (typeof node === 'string' || Array.isArray(node)) {
        const report = { changed: [], blanked: [] };
        const next = convert(field, node, report);
        if (!report.changed.length && !report.blanked.length) return node;
        for (const item of report.changed) {
          const leaf = String(field).split('.').pop();
          const entry = perField.get(leaf) || { rows: new Set(), occurrences: 0 };
          entry.rows.add(id);
          entry.occurrences += findEntities(item.before).length || findMarkup(item.before).length;
          perField.set(leaf, entry);
        }
        for (const item of report.blanked) {
          const leaf = String(field).split('.').pop();
          const entry = perField.get(leaf) || { rows: new Set(), occurrences: 0 };
          entry.rows.add(id);
          entry.occurrences += findEntities(item.before).length;
          perField.set(leaf, entry);
          blankedRows.push({ file: relPath, id, title: row && row.title, company: row && (row.company || row.orgName), applyUrl: row && row.apply_url, field: leaf, before: item.before, after: item.after, reason: item.reason });
        }
        pairs.push([node, next]);
        changedRows.push(id);
        return next;
      }
      if (node && typeof node === 'object') {
        for (const key of Object.keys(node)) {
          if (isDataField(key)) continue;
          node[key] = applyTo(node[key], field ? field + '.' + key : key, id, row);
        }
        return node;
      }
      return node;
    };

    if (rows) {
      rows.forEach((row, index) => {
        if (!row || typeof row !== 'object') return;
        const id = rowId(row, index, relPath);
        for (const key of Object.keys(row)) {
          if (isDataField(key)) continue;
          const before = row[key];
          row[key] = applyTo(before, key, id, row);
        }
      });
    } else if (doc && typeof doc === 'object') {
      // A file that is one object of values, such as a description shard keyed by course id.
      for (const key of Object.keys(doc)) {
        if (isDataField(key)) continue;
        doc[key] = applyTo(doc[key], key, key, doc[key]);
      }
    }

    if (!pairs.length) continue;
    if (CHECK_ONLY) {
      summary.push({ file: relPath, fields: [...perField.entries()].map(([field, entry]) => ({ field, rows: entry.rows.size, occurrences: entry.occurrences })), rows: changedRows.length });
      totalChanged += changedRows.length;
      continue;
    }

    const { text, applied } = replaceInOrder(raw, pairs);
    if (applied !== pairs.length) {
      console.error(`ABORT ${relPath}: ${pairs.length} value(s) to replace but only ${applied} found in the file text; nothing written`);
      process.exitCode = 1;
      continue;
    }
    fs.writeFileSync(file, text, 'utf8');
    totalChanged += changedRows.length;
    summary.push({ file: relPath, fields: [...perField.entries()].map(([field, entry]) => ({ field, rows: entry.rows.size, occurrences: entry.occurrences })), rows: changedRows.length });
  }
}

for (const entry of summary) {
  const fields = entry.fields.map((f) => `${f.field} ${f.rows} row(s)/${f.occurrences} entit(ies)`).join(', ');
  console.log(`${CHECK_ONLY ? 'ENCODED' : 'fixed'} ${entry.file}: ${entry.rows} row(s) - ${fields}`);
}

if (blankedRows.length) {
  console.log('');
  console.log(`blanked ${blankedRows.length} description(s) that the conversion left under ${MIN_DESCRIPTION_CHARS} characters:`);
  for (const row of blankedRows) {
    console.log(`  ${row.file} ${row.id}${row.title ? ' "' + row.title + '"' : ''}${row.applyUrl ? ' ' + row.applyUrl : ''} [${row.field}]`);
    console.log(`    before: ${JSON.stringify(row.before)}`);
    console.log(`    after:  ${JSON.stringify(row.after)}`);
  }
}

if (!summary.length) {
  console.log(CHECK_ONLY ? 'no display field carries an entity-encoded sequence' : 'nothing to decode: every display field already holds plain text');
} else if (CHECK_ONLY) {
  console.log('');
  console.log(`${totalChanged} row(s) carry an entity-encoded sequence in a field a visitor reads.`);
  process.exitCode = 1;
}

const reportPath = process.env.DISPLAY_TEXT_REPORT;
if (reportPath && !CHECK_ONLY) {
  fs.writeFileSync(reportPath, JSON.stringify({ summary, blankedRows }, null, 2) + '\n', 'utf8');
  console.log(`report written to ${reportPath}`);
}
