#!/usr/bin/env node
'use strict';
/*
 * What the nightly fetch produced against what the database says the same files should be.
 *
 * The run copies frontend/data aside before it seeds, then exports from the database, and this
 * compares the two. A difference means the harvest wrote something the pipeline cannot reproduce,
 * which is exactly the shape of change that used to reach the site unnoticed. The report has to be
 * enough to act on without re-running the fetch: the row count on each side, the first row that
 * differs and which fields, or the first line that differs for a file that is not a row list.
 *
 *   node scripts/ci/data-diff.js --fetched /tmp/fetched --shipped frontend/data --allow counts.json
 *
 * --allow names the files whose producer deliberately moved to the database, so they are reported
 * and not counted as drift.
 *
 * Row identity, for the files the export projects rather than copies
 * ----------------------------------------------------------------
 * A byte comparison of the whole tree cannot pass on a productive night, and the reason is not a
 * defect in the harvest: the two sides are written to different contracts. The harvest writes the
 * catalogue with the registry's full description text and with the rows course-corrections.json has
 * not removed yet; the export writes the card's 300 character excerpt, the corrections applied, and
 * every count derived from the rows (providers.json carries each provider's course_count, which no
 * harvest writes). So the first night the catalogue harvest writes anything, the byte comparison
 * reports DRIFT on courses-catalog.json and providers.json, the run stops, and nothing is committed.
 *
 *   --identities           compare which rows each side holds, in order, instead of the bytes
 *   --allow-removed FILE   a document whose `removed` ids are legitimately absent from the shipped
 *                          side (course-corrections.json). Only those ids are excused.
 *   --only a.json,dir/     compare only the files the fetch writes. See the list below.
 *
 * Identity mode still fails on the thing the guard exists for: a harvest that lost a row, or a
 * database that invented one. Field differences are reported as `note` lines, because the export
 * derives them on purpose; a row on one side only is a failure, because nothing does.
 */
const fs = require('fs');
const path = require('path');

function parseArgs(argv) {
  const out = { allow: [], identities: false, removed: null, only: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--fetched') out.fetched = argv[i + 1];
    else if (arg === '--shipped') out.shipped = argv[i + 1];
    else if (arg === '--allow') out.allow = String(argv[i + 1] || '').split(',').filter(Boolean);
    else if (arg === '--only') out.only = String(argv[i + 1] || '').split(',').filter(Boolean);
    else if (arg === '--identities') out.identities = true;
    else if (arg === '--allow-removed') out.removed = argv[i + 1];
  }
  return out;
}

/**
 * The files the fetch writes, and so the only ones this can compare.
 *
 * The run copies frontend/data aside straight after the fetch and compares that copy with the
 * export. That is the right comparison for a file the fetch writes, and the wrong one for every
 * file it never touches: the copy on the fetched side is then the last commit, not the fetch's
 * output. Every course the fetch adds or updates moves providers.json (each provider's course_count),
 * provider-courses.json (one listing per provider) and every shard under descriptions/ (the export
 * builds them, scripts/export/frontend-data.js:226), so the run stops on a comparison of today's
 * export against yesterday's commit, one file per shard and one key per country. A skip list was
 * tried first and had to be extended every time the export gained a file; naming the files that do
 * have a fetch side cannot fall behind that way. Everything left out has one owner, the export, and
 * data:check is the guard that compares it with the database.
 *
 * Written by scripts/ingestion/reverse-api-ingestion.js and scripts/ingestion/ats-jobs-ingestion.js.
 */
const FETCH_WRITTEN = [
  'courses-catalog.json',
  'opportunities.json',
  'jobs-live.json',
  'job-descriptions/',
];

/** a file this run compares: named in --only, or everything when --only is absent */
function selects(name, only) {
  if (!only.length) return true;
  return only.some((entry) => (entry.endsWith('/') ? name.startsWith(entry) : name === entry));
}

/** every .json file under a tree, as paths relative to it */
function walk(dir, prefix = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...walk(path.join(dir, entry.name), rel));
    else if (entry.name.endsWith('.json')) out.push(rel);
  }
  return out;
}

const short = (value, limit = 110) => {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (text === undefined) return 'undefined';
  return text.length > limit ? `${text.slice(0, limit)}...` : text;
};

/** the row count on each side and the first row that differs */
function explainJson(wantText, haveText) {
  let want;
  let have;
  try {
    want = JSON.parse(wantText);
  } catch (err) {
    return `the database side is not valid JSON (${err.message})`;
  }
  try {
    have = JSON.parse(haveText);
  } catch (err) {
    return `the fetched side is not valid JSON (${err.message})`;
  }
  if (Array.isArray(want) && Array.isArray(have)) {
    const lines = [`rows: fetched ${have.length}, database ${want.length}`];
    const limit = Math.min(want.length, have.length);
    for (let i = 0; i < limit; i += 1) {
      if (JSON.stringify(want[i]) === JSON.stringify(have[i])) continue;
      const keys = new Set([...Object.keys(want[i] || {}), ...Object.keys(have[i] || {})]);
      const differing = [...keys].filter((k) => JSON.stringify(want[i] && want[i][k]) !== JSON.stringify(have[i] && have[i][k]));
      lines.push(`row ${i}${want[i] && want[i].id ? ` (${want[i].id})` : ''}: ${differing.slice(0, 6).join(', ')}${differing.length > 6 ? ', ...' : ''}`);
      const first = differing[0];
      if (first !== undefined) {
        lines.push(`  fetched ${first}: ${short(have[i] && have[i][first])}`);
        lines.push(`  database ${first}: ${short(want[i] && want[i][first])}`);
      }
      break;
    }
    return lines.join('; ');
  }
  if (want && have && typeof want === 'object' && typeof have === 'object') {
    const keys = new Set([...Object.keys(want), ...Object.keys(have)]);
    const differing = [...keys].filter((k) => JSON.stringify(want[k]) !== JSON.stringify(have[k]));
    const lines = [`keys: ${differing.slice(0, 8).join(', ')}${differing.length > 8 ? ', ...' : ''}`];
    const first = differing[0];
    if (first !== undefined) {
      lines.push(`  fetched ${first}: ${short(have[first])}`);
      lines.push(`  database ${first}: ${short(want[first])}`);
    }
    return lines.join('; ');
  }
  // not row lists: name the first line that differs, both sides
  const wantLines = wantText.split('\n');
  const haveLines = haveText.split('\n');
  for (let i = 0; i < Math.max(wantLines.length, haveLines.length); i += 1) {
    if (wantLines[i] === haveLines[i]) continue;
    return `line ${i + 1} differs; fetched ${short(haveLines[i] || '(no line)')}; database ${short(wantLines[i] || '(no line)')}`;
  }
  return 'the documents are equal but the bytes differ (formatting)';
}

/* ------------------------------------------------------------------ row identity */

/** what a row is called, in the same order the export uses to report a row it cannot match */
function identityOf(row) {
  if (!row || typeof row !== 'object') return String(row);
  // the link a row points at is the key the harvest merges on and the seed stores, and it is the
  // only one that is stable across the two sides: the catalogue's id is rewritten for the rows a
  // source publishes twice, so 935 shipped ids are absent from the harvest's copy of the same rows
  const named = row.apply_url || row.applyUrl || row.enrollmentUrl || row.external_id || row.slug || row.id || row.title || row.name;
  return named === undefined || named === null ? '' : String(named);
}

/** the rows a document holds, or null when it is not a row list (jobs-live.json wraps its rows) */
function rowsOf(doc) {
  if (Array.isArray(doc)) return doc;
  if (doc && Array.isArray(doc.jobs)) return doc.jobs;
  return null;
}

/** the identities a document holds, in file order; objects are compared by their keys */
function identitiesOf(doc) {
  const rows = rowsOf(doc);
  if (rows) return rows.map(identityOf);
  if (doc && typeof doc === 'object') return Object.keys(doc);
  return [];
}

/**
 * The harvest and the database, row for row.
 *
 * Fails when a row the harvest wrote is not in the database's projection, and when the projection
 * holds a row the harvest did not write. Reports, without failing, the rows whose fields differ:
 * the export derives those on purpose (the excerpt, the provider's course count), so they are a
 * note rather than drift, and a run that printed nothing about them would hide a real change.
 */
function explainIdentities(wantText, haveText, excused) {
  let want;
  let have;
  try {
    want = JSON.parse(wantText);
  } catch (err) {
    return { failure: `the database side is not valid JSON (${err.message})` };
  }
  try {
    have = JSON.parse(haveText);
  } catch (err) {
    return { failure: `the fetched side is not valid JSON (${err.message})` };
  }
  const fetchedIds = identitiesOf(have);
  const shippedIds = identitiesOf(want);
  const shippedSet = new Set(shippedIds);
  const fetchedSet = new Set(fetchedIds);

  /* Rows, not names: the fetch can write the same url twice (a merged pair), and the shipped side can
     hold it once. The difference is by count, so one excuse covers one row and a second row missing
     with the same name is a failure. */
  const left = new Map();
  for (const id of shippedIds) left.set(id, (left.get(id) || 0) + 1);
  const missingAll = [];
  for (const id of fetchedIds) {
    const n = left.get(id) || 0;
    if (n > 0) left.set(id, n - 1);
    else missingAll.push(id);
  }
  const excuseLeft = new Map(excused || []);
  const missing = [];
  let excusedHere = 0;
  for (const id of missingAll) {
    const n = excuseLeft.get(id) || 0;
    if (n > 0) { excuseLeft.set(id, n - 1); excusedHere += 1; continue; }
    missing.push(id);
  }
  const invented = shippedIds.filter((id) => !fetchedSet.has(id));
  const named = (list) => `${list.length}${list.length ? ` (${list.slice(0, 5).join(', ')}${list.length > 5 ? ', ...' : ''})` : ''}`;

  if (missing.length || invented.length) {
    const lines = [];
    if (missing.length) lines.push(`${missing.length} row(s) the fetch wrote and the database did not: ${named(missing)}`);
    if (invented.length) lines.push(`${invented.length} row(s) the database wrote and the fetch did not: ${named(invented)}`);
    return { failure: lines.join('; ') };
  }

  const rows = rowsOf(want) && rowsOf(have);
  let changed = 0;
  if (rows) {
    const shippedRows = rowsOf(want);
    const fetchedRows = rowsOf(have);
    const byId = new Map(shippedRows.map((row, i) => [identityOf(row), row]));
    for (const row of fetchedRows) {
      const other = byId.get(identityOf(row));
      if (!other) continue;
      if (JSON.stringify(row) !== JSON.stringify(other)) changed += 1;
    }
  }
  const order = fetchedIds.join('\u0000') === shippedIds.join('\u0000') ? '' : 'the rows are the same but in a different order; ';
  const notes = [`${shippedIds.length} row(s) on both sides`, `${changed} with fields the export derives`, excusedHere ? `${excusedHere} removed by the corrections document` : ''].filter(Boolean);
  return { note: `${order}${notes.join(', ')}`, excusedHere };
}

/* ------------------------------------------------------------------ run */

const { fetched, shipped, allow, identities, removed, only } = parseArgs(process.argv.slice(2));
if (!fetched || !shipped) {
  console.error('usage: node scripts/ci/data-diff.js --fetched <dir> --shipped <dir> [--allow a.json,b.json] [--only a.json,dir/] [--identities] [--allow-removed FILE]');
  process.exit(2);
}
if (!fs.existsSync(fetched) || !fs.existsSync(shipped)) {
  console.error(`[data-diff] both trees must exist: ${fetched} ${shipped}`);
  process.exit(2);
}

/**
 * The ids a document says are not courses any more, and how many removed entries name each.
 *
 * A count and not a set, because one entry has to excuse one row. A merge entry says "the same course
 * as X: both rows enrol to <url>", and the url it names is the url the SURVIVING row still carries -
 * so as a set, that url excused every row carrying it, and 40 live rows sat outside the loss guard
 * behind a sibling's merge entry (measured 26 December 2026). A count makes the excuse cover the row
 * that went and nothing else: two rows missing with one url, one excuse, one failure.
 */
function excusedIds(file) {
  const out = new Map();
  if (!file) return out;
  const add = (name) => { const key = String(name); out.set(key, (out.get(key) || 0) + 1); };
  try {
    const doc = JSON.parse(fs.readFileSync(file, 'utf-8'));
    for (const entry of doc.removed || []) {
      // a removed row is named by its id and by the link it pointed at, and the comparison runs on
      // the link, so every name the document gives it is a name this can excuse
      if (entry && typeof entry === 'object') {
        for (const field of ['id', 'enrollmentUrl', 'applyUrl', 'apply_url', 'slug']) {
          if (entry[field]) add(entry[field]);
        }
      } else {
        add(entry);
      }
    }
  } catch (err) {
    console.error(`[data-diff] cannot read the document whose removed rows are excused (${err.code || err.message}): ${file}`);
    process.exit(2);
  }
  return out;
}

const excused = excusedIds(removed);
const allowed = new Set(allow);
const names = [...new Set([...walk(fetched), ...walk(shipped)])].sort();
let failures = 0;
let allowedDiffs = 0;
let noted = 0;
let exportOnly = 0;
for (const name of names) {
  if (!selects(name, only)) {
    // written by the export, checked by data:check; not the fetch's to write
    exportOnly += 1;
    continue;
  }
  const wantFile = path.join(shipped, name);
  const haveFile = path.join(fetched, name);
  const wantExists = fs.existsSync(wantFile);
  const haveExists = fs.existsSync(haveFile);
  if (!wantExists || !haveExists) {
    if (allowed.has(name)) {
      allowedDiffs += 1;
      console.log(`ok (moved) ${name}: written by the database only`);
      continue;
    }
    failures += 1;
    console.error(`DRIFT ${name}: ${haveExists ? 'the fetch wrote it and the database did not' : 'the database wrote it and the fetch did not'}`);
    continue;
  }
  const wantText = fs.readFileSync(wantFile, 'utf-8');
  const haveText = fs.readFileSync(haveFile, 'utf-8');
  if (wantText === haveText) continue;
  if (allowed.has(name)) {
    allowedDiffs += 1;
    console.log(`ok (moved) ${name}: ${identities ? 'written by the database only' : explainJson(wantText, haveText)}`);
    continue;
  }
  if (identities) {
    const verdict = explainIdentities(wantText, haveText, excused);
    if (verdict.failure) {
      failures += 1;
      console.error(`DRIFT ${name}: ${verdict.failure}`);
    } else {
      noted += 1;
      console.log(`ok ${name}: ${verdict.note}`);
    }
    continue;
  }
  failures += 1;
  console.error(`DRIFT ${name}: ${explainJson(wantText, haveText)}`);
}

if (failures) {
  console.error('');
  console.error(`${failures} file(s) the fetch wrote are not what the database says they should be.`);
  console.error('The fetch and the pipeline disagree, so the run stops here: nothing is committed.');
  process.exit(1);
}
const compared = names.length - allowedDiffs - exportOnly;
console.log(`fetch and database agree on ${compared} file(s)${allowedDiffs ? `, ${allowedDiffs} moved to the database` : ''}${identities ? `, ${noted} by row identity` : ''}`);
if (exportOnly) {
  // named, not just counted: a file that stops being compared has to be visible in the run log
  const skipped = only.length
    ? `${exportOnly} file(s) the fetch does not write (${FETCH_WRITTEN.join(', ')} are the ones it does)`
    : `${exportOnly} file(s), written by the export and checked by data:check`;
  console.log(`not compared: ${skipped} (of ${names.length} in the two trees)`);
}
