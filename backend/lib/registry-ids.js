'use strict';
/**
 * A registry that lists records by id can hold the same id twice, and every reader that turns the
 * list into a Map keeps only the last one - silently. That is not hypothetical: course-corrections
 * held two records for course-mslearn-ai-01 (a page-checked title, and a language added later), the
 * copy check's `new Map(rows.map((r) => [r.id, r]))` kept the language record, the corrected title
 * stopped being applied to the mirrors, and the build went red on a row nobody had touched. The
 * second record did not overwrite anything a person could see; it just made the first one vanish.
 *
 * So the rule this file holds: a list of records keyed by id holds each id once. Where the same id
 * legitimately appears in two different lists (a posting in `rows` and its redirect in `repointed`),
 * those are two containers and each is checked on its own.
 *
 * It lives here, in the backend, because the readers that build those maps are here: the seed reads
 * a registry through data-inputs.readRegistry, so the check runs on the way in and a duplicate stops
 * the seed instead of quietly dropping a record. scripts/ci/verify-registry-ids.js runs the same
 * rule over the files before any of that, and it is what names the id in CI.
 *
 * Nothing here reads a backend module or the environment: the CI check runs before the app has its
 * dependencies.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const REGISTRY_DIR = path.join(ROOT, 'database', 'registry');

/* every registry file that holds a list of records a reader will index by id or slug */
const REGISTRIES = [
  { file: 'database/registry/course-corrections.json', container: 'corrections', id: 'id', what: 'correction' },
  { file: 'database/registry/course-corrections.json', container: 'removed', id: 'id', what: 'removal' },
  { file: 'database/registry/courses-catalog.json', container: null, id: 'id', what: 'course' },
  { file: 'frontend/data/courses-catalog.json', container: null, id: 'id', what: 'course' },
  { file: 'database/nosql/courses-catalog.json', container: null, id: 'id', what: 'course' },
  { file: 'database/registry/opportunities.json', container: null, id: 'id', what: 'opportunity' },
  { file: 'database/registry/blanked-descriptions.json', container: 'rows', id: 'id', what: 'blanked row' },
  { file: 'database/registry/closed-postings.json', container: 'rows', id: 'id', what: 'closed posting' },
  { file: 'database/registry/closed-postings.json', container: 'repointed', id: 'id', what: 'repointed posting' },
  { file: 'database/registry/provider-link-corrections.json', container: 'corrections', id: 'id', what: 'provider link correction' },
  { file: 'database/registry/providers.json', container: null, id: 'slug', what: 'provider' },
];

function read(entry, root) {
  const full = path.join(root || ROOT, entry.file);
  if (!fs.existsSync(full)) return null;
  let doc;
  try {
    doc = JSON.parse(fs.readFileSync(full, 'utf8'));
  } catch (err) {
    /* a registry that does not parse is a failure of its own, and it must not look like a crash
       inside the guard: the next person needs to know which file and where */
    const broken = new Error(`${entry.file} does not parse as JSON: ${err.message}`);
    broken.registryFile = entry.file;
    throw broken;
  }
  if (entry.container === null) return Array.isArray(doc) ? doc : null;
  const list = doc && doc[entry.container];
  return Array.isArray(list) ? list : null;
}

/** the ids that appear more than once in one container, with every record that carries them */
function duplicatesIn(entry, root) {
  const rows = read(entry, root);
  if (!rows) return [];
  const seen = new Map();
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const id = row[entry.id];
    if (id === undefined || id === null || String(id).trim() === '') continue;
    const key = String(id);
    if (!seen.has(key)) seen.set(key, []);
    seen.get(key).push(row);
  }
  return [...seen.entries()]
    .filter(([, records]) => records.length > 1)
    .map(([id, records]) => ({ id, records }));
}

/** one line per duplicated id, plus the records themselves so the next person can see the clash */
function describe(entry, dup) {
  const lines = [`DUPLICATE-ID ${entry.file}${entry.container ? ' ' + entry.container : ''}: `
    + `${entry.what} "${dup.id}" appears ${dup.records.length} times`];
  dup.records.forEach((record, i) => {
    const body = JSON.stringify(record);
    lines.push(`    ${i === 0 ? 'first ' : i === 1 ? 'second' : 'again '}: `
      + (body.length > 240 ? body.slice(0, 237) + '...' : body));
  });
  return lines;
}

/** every duplicate across every registry, as printable lines (empty when the registries are clean) */
function allDuplicates(root) {
  const lines = [];
  for (const entry of REGISTRIES) {
    try {
      for (const dup of duplicatesIn(entry, root)) lines.push(...describe(entry, dup));
    } catch (err) {
      lines.push(`UNREADABLE ${err.registryFile || entry.file}: ${err.message}`);
    }
  }
  return lines;
}

module.exports = { REGISTRIES, duplicatesIn, describe, allDuplicates, read };

/** the containers this file holds, for a reader that already parsed it */
function entriesForFile(fileName) {
  const base = path.basename(String(fileName || ''));
  return REGISTRIES.filter((entry) => path.basename(entry.file) === base);
}

/** duplicates in a document that has already been parsed, as printable lines */
function duplicatesInDoc(doc, entry) {
  const list = entry.container === null ? doc : (doc && doc[entry.container]);
  if (!Array.isArray(list)) return [];
  const seen = new Map();
  for (const row of list) {
    if (!row || typeof row !== 'object') continue;
    const id = row[entry.id];
    if (id === undefined || id === null || String(id).trim() === '') continue;
    const key = String(id);
    if (!seen.has(key)) seen.set(key, []);
    seen.get(key).push(row);
  }
  const lines = [];
  for (const [id, records] of seen.entries()) {
    if (records.length > 1) lines.push(...describe(entry, { id, records }));
  }
  return lines;
}

/** every duplicate in one already-parsed registry document, across all of its containers */
function duplicatesInDocument(fileName, doc) {
  const lines = [];
  for (const entry of entriesForFile(fileName)) lines.push(...duplicatesInDoc(doc, entry));
  return lines;
}

module.exports.entriesForFile = entriesForFile;
module.exports.duplicatesInDoc = duplicatesInDoc;
module.exports.duplicatesInDocument = duplicatesInDocument;
module.exports.REGISTRY_DIR = REGISTRY_DIR;
