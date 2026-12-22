'use strict';
/**
 * The catalogue is one document that ships in three copies, and a row is written to all three or to
 * none.
 *
 * frontend/data/courses-catalog.json is what the pages read, database/registry/courses-catalog.json
 * is what the seed reads, and database/nosql/courses-catalog.json is the document store's mirror.
 * They are not three files that happen to agree: they are one catalogue, and
 * scripts/ci/verify-data-counts.js fails the run when one copy holds a course the others do not.
 *
 * The rows a page check removed are the case that broke that rule for five nights in December 2026.
 * database/registry/course-corrections.json lists them: a provider's "browse all" listing that
 * cannot enrol anyone, a hub page, a course whose term was merged into a newer one. The seed applies
 * that list, so the database never holds those rows, and the export, which writes the shipped copy
 * from the database, never writes them either. The two copies the harvest owns were written without
 * it, so a fetch that listed the URL again put the row back in both, and the run then failed its own
 * count check with REMOVED-ROW and COPY-DRIFT on the copies that still held them. The check was
 * right. The write was what disagreed.
 *
 * So the removal is applied where the copies are written, in one pass, by whoever writes them:
 *
 *   writeCatalogueCopies(rows, { copies: [{ path }, { path, compact: true }] })
 *
 * reads the list, drops those rows once, and writes every copy named from the same rows, so no copy
 * can be left behind holding a row the others lost. A copy that cannot be written stops the writer
 * and names the copies it would have left behind. A corrections document that is missing or
 * unreadable stops the writer too, rather than being read as "nothing was removed".
 *
 * The export cannot use this for the shipped copy: the registry copy carries the harvest's full
 * description text and the shipped copy carries the card's excerpt, so the two are written by
 * different producers on purpose. copyDisagreements() is what the export asks before it writes: if a
 * sibling copy would be left holding a course the shipped copy does not have, it refuses and names
 * the copy it would have left behind.
 */
const fs = require('fs');
const path = require('path');
const { MIN_DESCRIPTION_CHARS, withoutStubDescriptions } = require('./description-minimum');

const ROOT = path.join(__dirname, '..', '..');
const CORRECTIONS = path.join('database', 'registry', 'course-corrections.json');

/** The copies a catalogue write is held to, as paths from the repository root. */
const CATALOGUE_COPIES = [
  path.join('database', 'registry', 'courses-catalog.json'),
  path.join('database', 'nosql', 'courses-catalog.json'),
];

const idOf = (row) => String((row && row.id) || '').trim();

/**
 * The rows a page check removed, keyed by id, from database/registry/course-corrections.json.
 *
 * A document that cannot be read, or that has no `removed` list, throws. Reading either as "nothing
 * was removed" is how the removed rows came back into the catalogue in the first place: the seed did
 * exactly that until it was fixed, and the copies were written by a reader that never asked.
 *
 * @param {{root?: string, file?: string}} [options]
 * @returns {Map<string, object>} id -> the removal record, which carries its reason
 */
function readRemovals(options = {}) {
  const root = options.root || ROOT;
  const file = options.file || path.join(root, CORRECTIONS);
  let doc;
  try {
    doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`the removal list ${path.relative(root, file) || file} could not be read (${err.message}); a catalogue written without it puts back every row a page check removed`);
  }
  const removed = doc && doc.removed;
  if (!Array.isArray(removed)) {
    throw new Error(`${path.relative(root, file) || file} has no "removed" list; a catalogue written without it puts back every row a page check removed`);
  }
  const out = new Map();
  for (const entry of removed) {
    const id = idOf(entry);
    if (!id || out.has(id)) continue;
    out.set(id, entry);
  }
  return out;
}

/**
 * The rows that are not in the removal list, in the order they arrived, and the rows taken out.
 *
 * @param {object[]} rows
 * @param {Map<string, object>} removals from readRemovals
 * @returns {{rows: object[], dropped: {id: string, reason: string}[]}}
 */
function withoutRemoved(rows, removals) {
  const kept = [];
  const dropped = [];
  for (const row of rows || []) {
    const id = idOf(row);
    if (id && removals && removals.has(id)) {
      const entry = removals.get(id) || {};
      dropped.push({ id, reason: String(entry.reason || '') });
      continue;
    }
    kept.push(row);
  }
  return { rows: kept, dropped };
}

/**
 * Write every copy of the catalogue named, from one list of rows, with the removed rows taken out
 * once so no copy can keep a row another one lost.
 *
 * @param {object[]} rows
 * @param {{copies: {path: string, compact?: boolean}[], root?: string, corrections?: string}} options
 * @returns {{rows: number, dropped: {id: string, reason: string}[], stubbed: {id: string, length: number}[], written: string[]}}
 */
function writeCatalogueCopies(rows, options = {}) {
  const copies = Array.isArray(options.copies) ? options.copies.filter((copy) => copy && copy.path) : [];
  if (!copies.length) throw new Error('writeCatalogueCopies needs at least one copy to write; a catalogue write with no destination is a run that thinks it published something');
  const root = options.root || ROOT;
  const { rows: kept, dropped } = withoutRemoved(rows, readRemovals({ root, file: options.corrections }));
  /* A description too short to be a sentence, with nothing recording where it came from, is a stub: the
   * card prints no description line at all when the row carries none, and printing "hao" instead says
   * something the source never meant. The drop happens here, in the one writer both producers use, so
   * no copy is written holding a stub the check would then reject. It is logged rather than silent, and
   * the ids are named, because a text that disappears without a line in the log is indistinguishable
   * from one that was never fetched. */
  const { rows: cleaned, stubbed } = withoutStubDescriptions(kept);
  if (stubbed.length) {
    const named = stubbed.slice(0, 6).map((s) => `${s.id} (${s.length})`).join(', ');
    console.log(`[catalogue] ${stubbed.length} description(s) under ${MIN_DESCRIPTION_CHARS} characters carry no recorded source and were written empty: ${named}${stubbed.length > 6 ? `, ${stubbed.length - 6} more` : ''}`);
  }
  const written = [];
  copies.forEach((copy, index) => {
    const text = copy.compact ? JSON.stringify(cleaned) : `${JSON.stringify(cleaned, null, 2)}\n`;
    try {
      fs.mkdirSync(path.dirname(copy.path), { recursive: true });
      fs.writeFileSync(copy.path, text, 'utf8');
    } catch (err) {
      const left = copies.slice(index).map((c) => path.relative(root, c.path) || c.path);
      const done = written.map((file) => path.relative(root, file) || file);
      throw new Error(`the catalogue copy ${path.relative(root, copy.path) || copy.path} could not be written (${err.message}); `
        + `${done.length ? `already written: ${done.join(', ')}; ` : ''}would have been left behind: ${left.join(', ')}. `
        + 'The catalogue ships in three copies and a write that leaves one of them alone is the defect this writer exists to prevent');
    }
    written.push(copy.path);
  });
  return { rows: cleaned.length, dropped, stubbed, written };
}

/**
 * Where a shipped catalogue would disagree with the copies the harvest owns, as one entry per copy.
 *
 * A copy that is absent is not a disagreement: there is nothing it would be left holding, and the
 * first run on a fresh checkout has nothing to compare against.
 *
 * @param {object[]} rows the rows about to be written to the shipped copy
 * @param {{root?: string, copies?: string[]}} [options]
 * @returns {{file: string, extra: string[], missing: string[]}[]}
 */
function copyDisagreements(rows, options = {}) {
  const root = options.root || ROOT;
  const copies = options.copies || CATALOGUE_COPIES;
  const ids = new Set((rows || []).map(idOf).filter(Boolean));
  const out = [];
  for (const rel of copies) {
    const file = path.join(root, rel);
    if (!fs.existsSync(file)) continue;
    let other;
    try {
      other = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      out.push({ file: rel, extra: [], missing: [], unreadable: err.message });
      continue;
    }
    const otherIds = new Set((Array.isArray(other) ? other : []).map(idOf).filter(Boolean));
    const extra = [...otherIds].filter((id) => !ids.has(id));
    const missing = [...ids].filter((id) => !otherIds.has(id));
    if (extra.length || missing.length) out.push({ file: rel, extra, missing });
  }
  return out;
}

/** The same disagreements as lines a person can act on, naming the copy that would be left behind. */
function describeDisagreements(problems, shipped = path.join('frontend', 'data', 'courses-catalog.json')) {
  return (problems || []).map((problem) => {
    if (problem.unreadable) return `${problem.file} does not parse (${problem.unreadable}), so it cannot be compared with ${shipped}`;
    const sample = (list) => (list.length ? ` (e.g. ${list.slice(0, 3).join(', ')}${list.length > 3 ? `, ${list.length - 3} more` : ''})` : '');
    return `${problem.file} would be left holding ${problem.extra.length} course(s) ${shipped} does not have${sample(problem.extra)}`
      + ` and missing ${problem.missing.length} it does${sample(problem.missing)}`;
  });
}

module.exports = {
  CATALOGUE_COPIES,
  readRemovals,
  withoutRemoved,
  writeCatalogueCopies,
  copyDisagreements,
  describeDisagreements,
};
