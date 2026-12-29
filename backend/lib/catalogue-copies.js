'use strict';
/**
 * The catalogue is one document that ships in two copies, and a row is written to both or to none.
 *
 * frontend/data/courses-catalog.json is what the pages read and database/registry/courses-catalog.json
 * is what the seed reads. They are not two files that happen to agree: they are one catalogue, and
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
const { placeholderReason } = require('./placeholder-descriptions');
/* THE ANNOUNCEMENT IS STRIPPED HERE, WHERE EVERY COPY IS WRITTEN, NOT IN THE ONE SCRIPT THAT
 * REMEMBERS TO. scripts/ingestion/reverse-api-ingestion.js called stripPlatformAnnouncements and
 * scripts/ingestion/run-providers.js did not, and both write database/registry/courses-catalog.json:
 * on 24 December six Packt rows carried "This course now features Coursera Coach!" into the registry
 * copy through the second writer and the run stopped at the last gate before the commit. Adding the
 * call to the second writer would fix that run and leave the same hole for the next one, so the strip
 * lives in the one function both already use - a writer cannot forget a step it does not take. */
const { stripPlatformAnnouncements } = require('../../scripts/ingestion/platform-announcements');
/* THE SAME REASON THE ANNOUNCEMENT IS STRIPPED HERE: a value that reaches a copy through a writer
 * that does not clean it reaches the page. On 24 December run 61 wrote one row whose description
 * carried "&rarr;" three times - the feed sends HTML, and this one arrived escaped - and the guard
 * refused it at the last gate, because the page escapes what it prints and a student would have read
 * the entity. backend/lib/display-text.js holds the decoder and the guard's own pattern, so the two
 * cannot disagree about what an encoded sequence is. */
const { decodeEntitiesOnce, stripMarkup } = require('./display-text');

const ROOT = path.join(__dirname, '..', '..');
const CORRECTIONS = path.join('database', 'registry', 'course-corrections.json');
/* Two records a run leaves beside the copies it wrote, both read by the export's guard
   (scripts/ci/shipped-course-count.js):

     removed-rows-dropped.json  the ids this writer took out, with the day and the reason. It only
                                grows. A removal whose row is gone from the catalogue is either one
                                a writer already applied or a mistyped id, and until this record
                                existed nothing could tell the two apart: on 24 December the export
                                refused a removal it had itself applied an hour earlier.
     catalogue-generation.json  when the copies were written. The guard dates the catalogue by this
                                stamp instead of by counts.json, which only moves when a run commits
                                and is therefore older than the file it is being compared with. */
const DROPPED_RECORD = path.join('database', 'registry', 'removed-rows-dropped.json');
const GENERATION_RECORD = path.join('database', 'registry', 'catalogue-generation.json');
const DUPLICATES_RECORD = path.join('database', 'registry', 'catalogue-duplicates-folded.json');
/* Rows kept although a run's fetch did not return them: the record that makes "absent from the API"
   a fact about the listing rather than a deletion. */
const KEPT_RECORD = path.join('database', 'registry', 'rows-kept.json');
const REPLACED_RECORD = path.join('database', 'registry', 'catalogue-replaced-records.json');

/** The copies a catalogue write is held to, as paths from the repository root. */
/* database/nosql/courses-catalog.json was the third copy until 60c3d498 (#3181) deleted it: 61 MB,
   byte-identical to the registry copy, and generated by nothing. It stayed in this list afterwards,
   and this list is what writeCatalogueCopies() writes - so the next harvest would have recreated the
   file and quietly undone that decision. A copy that no longer exists cannot be a copy the writer
   keeps in step, and a check that skips a missing file is not a check. */
const CATALOGUE_COPIES = [
  path.join('database', 'registry', 'courses-catalog.json'),
];

const { dedupeCatalogue, declarationOf } = require('./catalogue-identity');
const { applyCorrections, correctionsById } = require('./course-corrections');
const { excerptOf } = require('./course-text');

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
      /* The corrections document spells the reason `reason` on the entries a page check wrote and
         `why` on the ones recorded by hand; the record carries whichever it finds, because a removal
         with an empty reason is a removal nobody can read a year later. */
      dropped.push({ id, reason: String(entry.reason || entry.why || '') });
      continue;
    }
    kept.push(row);
  }
  return { rows: kept, dropped };
}

/**
 * The rows whose description carried a platform announcement, with the announcement taken out.
 *
 * The text that was there is not kept: unlike a blanked description, this block is the platform's
 * marketing rather than the provider's text about the course, and the course's own sentences are
 * still in the row around it. The ids are returned so the log names every row the run changed.
 *
 * @param {object[]} rows
 * @returns {{rows: object[], stripped: string[]}}
 */
function withoutAnnouncements(rows) {
  const out = [];
  const stripped = [];
  for (const row of rows || []) {
    if (!row || typeof row !== 'object') { out.push(row); continue; }
    let changed = null;
    for (const field of ['description', 'description_full']) {
      if (typeof row[field] !== 'string' || !row[field]) continue;
      const clean = stripPlatformAnnouncements(row[field]);
      if (clean === row[field]) continue;
      changed = changed || Object.assign({}, row);
      changed[field] = clean;
    }
    if (changed) { out.push(changed); stripped.push(String(row.id || '')); } else out.push(row);
  }
  return { rows: out, stripped };
}

/**
 * The rows whose display text arrived entity-encoded, with one pass of decoding applied.
 *
 * One pass, never until stable: "&amp;amp;" is a description that meant to say "&amp;", and decoding
 * it twice would invent a character the feed never sent. The ids are returned so the log names every
 * row the run changed, and the guard reads the same pattern from the same module.
 *
 * @param {object[]} rows
 * @returns {{rows: object[], decoded: string[]}}
 */
function withoutEncodedEntities(rows) {
  const out = [];
  const decoded = [];
  for (const row of rows || []) {
    if (!row || typeof row !== 'object') { out.push(row); continue; }
    let changed = null;
    for (const field of ['description', 'description_full', 'title', 'desc', 'summary']) {
      if (typeof row[field] !== 'string' || !row[field]) continue;
      const clean = decodeEntitiesOnce(row[field]);
      if (clean === row[field]) continue;
      changed = changed || Object.assign({}, row);
      changed[field] = clean;
    }
    if (changed) { out.push(changed); decoded.push(String(row.id || '')); } else out.push(row);
  }
  return { rows: out, decoded };
}

/**
 * The rows whose display text carries feed markup, with the tags taken out.
 *
 * A description that arrives as "<A HREF=\"https://youtu.be/...\">Watch this</A>" is stored as text,
 * and the page escapes what it prints, so the visitor reads the tag instead of the sentence. The
 * guard that found this (scripts/ci/verify-data-counts.js, TAG-ENCODED) names this module and says to
 * strip where the value is produced: here, in the one writer every copy goes through, so a row is
 * clean before it reaches the catalogue, its shard or its description shard.
 *
 * backend/lib/display-text.js decides what a tag is, and only a tag is taken out: <stdint.h> in a C
 * course's description and a url a feed wrapped in brackets are text, and stripping them would
 * delete a header name from a sentence.
 *
 * @param {object[]} rows
 * @returns {{rows: object[], marked: string[]}}
 */
function withoutMarkup(rows) {
  const out = [];
  const marked = [];
  for (const row of rows || []) {
    if (!row || typeof row !== 'object') { out.push(row); continue; }
    let changed = null;
    for (const field of ['description', 'description_full', 'title', 'desc', 'summary']) {
      if (typeof row[field] !== 'string' || !row[field]) continue;
      const clean = stripMarkup(row[field]).replace(/[ \t]{2,}/g, ' ');
      if (clean === row[field]) continue;
      changed = changed || Object.assign({}, row);
      changed[field] = clean;
    }
    if (changed) { out.push(changed); marked.push(String(row.id || '')); } else out.push(row);
  }
  return { rows: out, marked };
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
  const removals = readRemovals({ root, file: options.corrections });
  const { rows: kept, dropped } = withoutRemoved(rows, removals);
  /* THE CORRECTIONS DOCUMENT DECIDES WHAT A ROW SAYS, and this writer publishes rows. Until 25
     December it read that document only for its `removed` list, so a description the document decides
     reached the database (the seed applies it) and not the copies: the export then found the two
     copies holding the provider's text against a database holding the correction, and refused to
     write. The rule is one function in backend/lib/course-corrections.js, called here and in the seed. */
  const correctionsDoc = (() => {
    try {
      /* path.resolve, not path.join: an absolute path handed in must stay absolute */
      return JSON.parse(fs.readFileSync(path.resolve(root, options.corrections || CORRECTIONS), 'utf8'));
    } catch (err) {
      return null;
    }
  })();
  const { rows: corrected, applied: correctedIds } = applyCorrections(kept, correctionsById(correctionsDoc));
  if (correctedIds.length) {
    console.log(`[catalogue] ${correctedIds.length} row(s) were written with the description the corrections document decides: ${correctedIds.slice(0, 5).join(', ')}${correctedIds.length > 5 ? ', ...' : ''}`);
  }
  /* A platform announcement is marketing the platform puts in front of the course's own words, and it
     is long enough to fill the card's excerpt. It is taken out here, before the stub check, so a row
     whose description was nothing but the announcement becomes an empty description - which is the
     truth about it - rather than a description that still opens with the platform talking. */
  const { rows: announced, stripped: announcements } = withoutAnnouncements(corrected);
  if (announcements.length) {
    console.log(`[catalogue] ${announcements.length} description(s) carried a platform announcement and were written without it: ${announcements.join(', ')}`);
  }
  /* Then the encoded sequences, on the same pass over the same rows: a text that arrived escaped is
     printed as the entity by a page that escapes what it prints, which is the visitor reading markup
     instead of a sentence. */
  const { rows: decodedRows, decoded } = withoutEncodedEntities(announced);
  if (decoded.length) {
    console.log(`[catalogue] ${decoded.length} row(s) carried an entity-encoded sequence and were written decoded: ${decoded.join(', ')}`);
  }
  /* Then the tags, on the same pass over the same rows. A feed that sends its description as markup
     leaves the tag in the text, and a page that escapes what it prints shows the visitor the tag. */
  const { rows: plainRows, marked } = withoutMarkup(decodedRows);
  if (marked.length) {
    console.log(`[catalogue] ${marked.length} row(s) carried feed markup in a display field and were written without it: ${marked.slice(0, 5).join(', ')}${marked.length > 5 ? ', ...' : ''}`);
  }
  /* A description too short to be a sentence, with nothing recording where it came from, is a stub: the
   * card prints no description line at all when the row carries none, and printing "hao" instead says
   * something the source never meant. The drop happens here, in the one writer both producers use, so
   * no copy is written holding a stub the check would then reject. It is logged rather than silent, and
   * the ids are named, because a text that disappears without a line in the log is indistinguishable
   * from one that was never fetched. */
  /* A description that is the provider's form, not its prose - "INSERT COURSE DESCRIPTION", "TBD",
   * "lorem ipsum" - is not a description. verify-data-counts has refused these since it was written
   * (backend/lib/placeholder-descriptions.js is its list), but the writer kept writing them into the
   * harvest copies while the export wrote the shipped copy without them, so the two copies disagreed
   * on exactly those rows and the projection check failed on a row whose card had nothing to print
   * either way. The rule belongs where the text is written, and the list stays one list. */
  const placeholders = [];
  const withoutPlaceholders = plainRows.map((row) => {
    if (!row || typeof row.description !== 'string' || !row.description) return row;
    const reason = placeholderReason(row.description);
    if (!reason) return row;
    placeholders.push(`${row.id} (${reason})`);
    return Object.assign({}, row, { description: '' });
  });
  if (placeholders.length) {
    console.log(`[catalogue] ${placeholders.length} description(s) were a provider's form rather than prose and were written empty: ${placeholders.slice(0, 5).join(', ')}${placeholders.length > 5 ? ', ...' : ''}`);
  }
  const { rows: cleaned, stubbed } = withoutStubDescriptions(withoutPlaceholders);
  /* ONE COURSE, ONE CARD. Two rows that agree on the title, the provider AND the enrollmentUrl are
   * one course re-listed with a new session: field by field they differ only on id, the session
   * dates, verifiedAt, enrolledCount and the thumbnail. The newest session survives - the row a
   * student can still enrol in. A group whose links differ is left alone, because the file cannot
   * say whether that is a second session under a new link or two courses with one name
   * (backend/lib/catalogue-identity.js has the measurement and the emptiness table behind the key).
   * This is the one writer both producers use, so no copy is written holding a duplicate. */
  const { rows: deduped, dropped: duplicateRows, groups: duplicateGroups } = dedupeCatalogue(cleaned);
  if (duplicateRows.length) {
    const named = duplicateRows.slice(0, 5).join(', ');
    console.log(`[catalogue] ${duplicateRows.length} row(s) were the same course as another and are not written: ${named}${duplicateRows.length > 5 ? ', ...' : ''} (${duplicateGroups.length} group(s))`);
  }
  if (stubbed.length) {
    const named = stubbed.slice(0, 6).map((s) => `${s.id} (${s.length})`).join(', ');
    console.log(`[catalogue] ${stubbed.length} description(s) under ${MIN_DESCRIPTION_CHARS} characters carry no recorded source and were written empty: ${named}${stubbed.length > 6 ? `, ${stubbed.length - 6} more` : ''}`);
  }
  /* A RUN THAT LOSES ROWS HAS TO NAME THEM.
   *
   * On 24 December the Coursera fetch returned eight fewer rows than the catalogue held - all eight
   * with a correction describing them, none of them in `removed` - and every guard passed, because
   * eight is inside the 692-row no-loss allowance. A threshold is not a declaration: it hides a
   * fetch that quietly stopped returning courses, which is the failure the whole pipeline exists to
   * prevent. The writer is the one place that sees both sides, so it compares what it is about to
   * write against the copy already on disk and refuses an id that disappears without being named -
   * in course-corrections.json's `removed` list, or folded into another row by the dedupe pass.
   *
   * A provider that genuinely stops listing a course is a real event and it has a place to say so:
   * the corrections document. What cannot happen is a row leaving with nothing saying why.
   */
  /* A row the pipeline removed on purpose and recorded is not a loss: the link check's prune writes
     each row it takes into removed-rows-dropped.json with the url and the 404 it answered, and that
     record is what tells this guard the difference. A row that is in the copy and absent from the
     write, with no entry anywhere, is still a loss and still stops the run. */
  const recordedIds = new Set(readDroppedRecord({ root }).rows.map((row) => String(row && row.id)).filter(Boolean));
  const named = new Set([
    // every id the corrections document names, whether or not this run's rows still held it
    ...[...removals.keys()].map(String),
    ...recordedIds,
    ...dropped.map(idOf),
    ...duplicateRows.map(String),
    ...stubbed.map((s) => String((s && s.id) || s)),
  ].filter(Boolean));
  const previousCopy = copies.map((copy) => copy.path).find((file) => { try { return fs.statSync(file).isFile(); } catch (err) { return false; } });
  if (previousCopy) {
    let before = [];
    try {
      const doc = JSON.parse(fs.readFileSync(previousCopy, 'utf8'));
      before = Array.isArray(doc) ? doc : (doc.rows || []);
    } catch (err) {
      before = [];
    }
    const after = new Set(deduped.map(idOf).filter(Boolean));
    /* ONE ROW, ONE NAME. `before` is the copy on disk, and a copy that holds an id twice (a fold the
       previous writer wrote and this one has not) made this list hold it twice: on 24 December the
       message said "23 row(s)" and printed 19 ids, because the number was the length of a list that
       repeats. The count is what a reader trusts, so the list it prints is the list it counts. */
    const lost = [...new Set(before.map(idOf).filter((id) => id && !after.has(id) && !named.has(id)))];
    if (lost.length) {
      /* The ids are not enough to act on. Whoever has to decide whether a course really went needs
         its provider and its title, and the only place those survive is the copy being replaced -
         the row is already absent from what this run fetched, so nothing else in the run knows it. */
      const held = new Map(before.map((row) => [idOf(row), row || {}]));
      const describe = (id) => {
        const row = held.get(id) || {};
        const provider = String(row.provider || row.source || row.platform || '').trim();
        const title = String(row.title || row.name || '').trim();
        return `${id}${provider ? ` [${provider}]` : ''}${title ? ` "${title}"` : ''}`;
      };
      const namedList = lost.slice(0, 25).map(describe).join(', ');
      /* ABSENT FROM THE FETCH IS NOT GONE, AND THIS IS WHERE THAT IS DECIDED.
       *
       * On 24 December nineteen rows left the write with nothing saying why and the run went red
       * every night for a week. Every one of the nineteen was a course whose own page answers 200,
       * carries its title and offers an enroll control, and every one is still returned by
       * api.coursera.org when asked for it by slug - they had dropped out of the fetch's paginated
       * listing, which is how we find courses, not the authority on whether one exists. A student
       * can take all nineteen.
       *
       * So a row in the copy on disk that this run did not fetch, and that nothing recorded as
       * removed, is KEPT IN THE WRITE. It is not silently re-admitted either: it goes into
       * database/registry/rows-kept.json once, with its url, the day and the reason, so the next
       * reader can see that this row is here because the fetch stopped listing it rather than
       * because anything vouched for it. The evidence that would justify a removal is a page that
       * says why - a 404 the link check confirmed, a redirect to another course, a page that says
       * it is retired - and that evidence has its own route (removed-rows-dropped.json).
       *
       * The guard still names every row, because a fetch that quietly stops returning courses is
       * the failure this pipeline exists to prevent; what changed is that naming them now keeps
       * them and records them instead of stopping the night. */
      const today = String(options.today || new Date().toISOString()).slice(0, 10);
      const already = new Set(readKeptRecord({ root }).rows.map((row) => String(row && row.id)));
      const restored = lost.map((id) => held.get(id)).filter(Boolean);
      for (const row of restored) deduped.push(row);
      const fresh = lost.filter((id) => !already.has(String(id)));
      if (fresh.length) {
        writeKeptRecord({
          root,
          rows: fresh.map((id) => {
            const row = held.get(id) || {};
            return {
              id: String(id),
              url: String(row.enrollmentUrl || row.url || ''),
              kept: today,
              reason: 'absent from this run\'s fetch and not recorded as removed: kept, because a row is not gone until a page says so',
            };
          }),
        });
      }
      console.log(`[catalogue] ${lost.length} row(s) this run's fetch did not return were kept in the write, not dropped: ${namedList}${lost.length > 25 ? `, and ${lost.length - 25} more` : ''}${fresh.length ? `; ${fresh.length} recorded in database/registry/rows-kept.json` : '; every one of them was already recorded there'}`);
    }
  }
  const today = String(options.today || new Date().toISOString()).slice(0, 10);
  const written = [];
  copies.forEach((copy, index) => {
    /* A COPY MAY BE A PROJECTION OF THE ROWS RATHER THAN THE ROWS. The two catalogue copies are not
       the same document: the registry copy carries each course's full text, and the shipped copy
       carries the 300-character excerpt a card prints. The rule is backend/lib/course-text.js
       excerptOf and it is not restated here - the caller passes the projection, so the writer keeps
       one way to write a copy and the rule keeps one implementation. A copy with no projection is
       written as it always was. */
    const rows = typeof copy.project === 'function' ? copy.project(deduped) : deduped;
    const text = copy.compact ? JSON.stringify(rows) : `${JSON.stringify(rows, null, 2)}\n`;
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
  /* The record is written after the copies, so it describes copies that exist. A run that dropped
     nothing still stamps the generation, because the stamp answers "how old is the copy I am
     comparing against" and a quiet night still wrote one. */
  /* The two records describe the copies this writer wrote, and they live in the repository beside
     them. A copy written outside the repository - a publish into a temporary directory, a test that
     builds one - is not one of the shipped copies, and letting it stamp them dates the shipped
     catalogue by a write it never received. On 24 December a local publish did exactly that: it moved
     catalogue-generation.json's day and set its row count to the two rows of a fixture, and that
     stamp is what the export dates a removal against. */
  const shipped = written.filter((file) => {
    const rel = path.relative(root, file);
    return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel);
  });
  if (!shipped.length) {
    console.log('[catalogue] the copies this write made are outside the repository, so the generation stamp, the dropped-row record and the fold declaration were left alone: none of them describes a copy that ships');
    return { rows: deduped.length, dropped, duplicates: duplicateRows, stubbed, announcements, decoded, marked, written, recorded: { added: 0, file: null } };
  }
  const recorded = recordDropped(dropped, { root, today });
  writeGeneration({ root, today, rows: deduped.length, copies: shipped });
  /* The declaration the floor reads. It is written by the pass that did the folding, on every run
     that folded something, so a run that loses rows to a merge can be told from one that lost them
     to an accident - and the floor checks it in both directions. */
  if (duplicateRows.length) {
    const file = path.join(root, DUPLICATES_RECORD);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(declarationOf({ groups: duplicateGroups, dropped: duplicateRows }, today), null, 2)}\n`, 'utf8');
  }

  return { rows: deduped.length, dropped, duplicates: duplicateRows, stubbed, announcements, decoded, marked, written, recorded };
}

/**
 * The ids the writers have dropped, ever, with the day and the reason each was taken out.
 *
 * Absent or unreadable reads as "nothing has been dropped yet" rather than throwing: this record is
 * evidence about removals, and a run whose record is missing must still be able to write a catalogue.
 * The guard that consumes it treats an id it does not find as a removal that found no row, which is
 * the same answer a typo gets - the record adds an excuse, never a failure.
 *
 * @param {{root?: string, file?: string}} [options]
 * @returns {{rows: {id: string, dropped: string, reason: string}[]}}
 */
function readDroppedRecord(options = {}) {
  const root = options.root || ROOT;
  const file = path.join(root, options.file || DROPPED_RECORD);
  try {
    const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { rows: Array.isArray(doc && doc.rows) ? doc.rows : [] };
  } catch (err) {
    return { rows: [] };
  }
}

/**
 * The rows a run kept although its fetch did not return them, with the day and the reason each one
 * stayed. A record, not a permission: it says why a row is still here, so a row that survives a fetch
 * which stopped listing it is never mistaken for one a source vouched for.
 *
 * @param {{root?: string, file?: string}} [options]
 * @returns {{rows: {id: string, url?: string, kept?: string, reason?: string}[]}}
 */
function readKeptRecord(options = {}) {
  const root = options.root || ROOT;
  const file = path.join(root, options.file || KEPT_RECORD);
  try {
    const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { rows: Array.isArray(doc && doc.rows) ? doc.rows : [] };
  } catch (err) {
    return { rows: [] };
  }
}

/** Add this run's kept-back ids to the record. It only grows; a row is written once. */
function writeKeptRecord(options = {}) {
  const root = options.root || ROOT;
  const file = path.join(root, options.file || KEPT_RECORD);
  const doc = readKeptRecord({ root, file: options.file || KEPT_RECORD });
  const seen = new Set(doc.rows.map((row) => String(row && row.id)));
  for (const row of options.rows || []) {
    const id = String((row && row.id) || '');
    if (!id || seen.has(id)) continue;
    seen.add(id);
    doc.rows.push(row);
  }
  doc.rows.sort((a, b) => String(a.id).localeCompare(String(b.id)));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({
    note: 'rows a run kept although its fetch did not return them: present in the catalogue copy on disk, absent from that run\'s listing, and recorded nowhere as removed. Each is kept because a page is the authority on whether a course exists, not a partner\'s listing, and each is written here once so it is not re-flagged every night.',
    rows: doc.rows,
  }, null, 2)}\n`, 'utf8');
  return { file, added: doc.rows.length };
}

/**
 * The rows a fetch replaced in the catalogue, with what the row said before and after.
 *
 * A REPLACEMENT IS NOT NOISE, AND A RENAME IS THE REASON THIS FILE EXISTS. The merge prints one line
 * per record it replaces, and that line goes to the job log; on 29 December the log was the one place
 * nobody could read, so a course that had been renamed upstream - and therefore had two records for
 * one id - was found by a seed refusing the registry hours later. This record is the same fact in a
 * file the run's artifact carries: the id, the day, what the row said, what it says now, and why the
 * merge kept the one it kept.
 *
 * Keyed by id and rewritten whole: a course renamed once stays renamed, and the record says the
 * latest answer rather than every night it was re-read.
 */
function recordReplaced(replaced, options = {}) {
  const root = options.root || ROOT;
  const file = path.join(root, options.file || REPLACED_RECORD);
  const today = String(options.today || new Date().toISOString()).slice(0, 10);
  const doc = readReplaced({ root, file: options.file || REPLACED_RECORD });
  const seen = new Map(doc.rows.map((row) => [String(row && row.id), row]));
  let added = 0;
  for (const row of replaced || []) {
    const id = String((row && row.id) || '');
    if (!id) continue;
    seen.set(id, {
      id,
      day: today,
      why: String((row && row.why) || ''),
      was: (row && row.was) || {},
      now: (row && row.now) || {},
    });
    added += 1;
  }
  if (!added) return { added: 0, file };
  const out = {
    note: 'Rows a run\'s fetch replaced in the catalogue, with what the row said before and after and why the merge kept the record it kept. Written by the catalogue merge in scripts/ingestion/reverse-api-ingestion.js, one record per id, rewritten whole so the latest answer stands. A row whose title or url changed here was renamed at the source: the id is the same course, the page is not.',
    rows: [...seen.values()].sort((a, b) => String(a.id).localeCompare(String(b.id))),
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`, 'utf8');
  return { added, file };
}

/** Read that record; an unreadable file is an empty record, and a caller that cares checks `rows`. */
function readReplaced(options = {}) {
  const root = options.root || ROOT;
  const file = path.join(root, options.file || REPLACED_RECORD);
  try {
    const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { rows: Array.isArray(doc && doc.rows) ? doc.rows : [] };
  } catch (err) {
    return { rows: [] };
  }
}

/** Add this run's dropped ids to the record. Returns how many were new, so a quiet night writes nothing. */
function recordDropped(dropped, options = {}) {
  const root = options.root || ROOT;
  const file = path.join(root, options.file || DROPPED_RECORD);
  const today = String(options.today || new Date().toISOString()).slice(0, 10);
  const doc = readDroppedRecord({ root, file: options.file || DROPPED_RECORD });
  const seen = new Map(doc.rows.map((row) => [String(row && row.id), row]));
  let added = 0;
  for (const row of dropped || []) {
    const id = String((row && row.id) || '');
    if (!id || seen.has(id)) continue;
    const entry = { id, dropped: today, reason: String((row && row.reason) || '') };
    /* A removal the pipeline performed says what it was: the url that answered 404, and the status
       it answered. Without them the record says a row went and not that we took it, and the writer's
       guard cannot tell a deliberate prune from a row that vanished - which is how the four Pearson
       404s fired the guard on correct work on 24 December. */
    if (row && row.url) entry.url = String(row.url);
    if (row && row.status !== undefined && row.status !== null) entry.status = row.status;
    seen.set(id, entry);
    added += 1;
  }
  if (!added) return { added: 0, file };
  const out = {
    reason: 'Every id a catalogue writer took out because database/registry/course-corrections.json lists it under `removed`, with the day it went and the reason recorded there. The export reads this to tell a removal it already applied from an id that never existed: a removal that finds no row and is not in this record is a typo, and still stops the run.',
    rows: [...seen.values()],
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`, 'utf8');
  return { added, file };
}

/**
 * When the copies were written, so a guard comparing a removal against a catalogue knows which
 * generation it is comparing against. counts.json cannot answer that: it only moves when a run
 * commits, and the harvest rewrites the catalogue every night.
 */
function writeGeneration(options = {}) {
  const root = options.root || ROOT;
  const file = path.join(root, options.file || GENERATION_RECORD);
  const today = String(options.today || new Date().toISOString()).slice(0, 10);
  const doc = {
    writtenAt: new Date().toISOString(),
    generated: today,
    rows: Number(options.rows) || 0,
    copies: (options.copies || []).map((copy) => path.relative(root, copy) || copy),
    note: 'when a catalogue writer last wrote the copies it owns; the export dates a removal against this day, not against counts.json, which only moves when a run commits',
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(doc, null, 2)}\n`, 'utf8');
  /* THE SAME DAY, IN THE STAMP THE PAGES READ. Two writers write this catalogue - the harvest here
     and the export in backend/lib/dataset-files.js - and each kept its own date for it. On
     24 December the harvest wrote the rows and this record said so, while catalogue-written.json
     still said the 21st because the export had not run since, so counts.json dated the catalogue by
     one stamp and every provider page by the other. A date is a fact about the file, not about the
     writer that happened to run last: the writer that writes the rows moves both stamps. */
  try {
    const shared = path.join(root, 'database', 'registry', 'catalogue-written.json');
    fs.mkdirSync(path.dirname(shared), { recursive: true });
    fs.writeFileSync(shared, `${JSON.stringify({
      writtenAt: doc.writtenAt,
      note: 'when the catalogue was last written, by whichever writer wrote it; counts.json, skill-courses.json and every provider page date the snapshot from this one stamp',
    }, null, 2)}\n`, 'utf8');
  } catch (err) {
    console.log(`[catalogue] the catalogue was written but catalogue-written.json could not be dated with it: ${err.message}`);
  }
  return { file, doc };
}

/** The day the copies were last written, or '' when nothing has stamped them. */
function readGeneration(options = {}) {
  const root = options.root || ROOT;
  const file = path.join(root, options.file || GENERATION_RECORD);
  try {
    const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
    const day = String((doc && doc.generated) || '');
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
    const at = String((doc && doc.writtenAt) || '').slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(at) ? at : '';
  } catch (err) {
    return '';
  }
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
  /* THE COMPARISON USED TO SEE IDS ONLY, and that is why a correction could land on one copy and
     not the other without anything noticing: a row present in both copies with the wrong text is
     not a missing id. `descriptions` is the text the corrections document says each id should hold
     - a blanked description, a stripped announcement, a decided sentence - and every id whose text
     differs from it in either copy is named here, at the moment of the write, instead of at the
     last check before the commit. */
  const expected = options.descriptions instanceof Map ? options.descriptions : new Map();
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
    const otherRows = Array.isArray(other) ? other : [];
    const otherIds = new Set(otherRows.map(idOf).filter(Boolean));
    const extra = [...otherIds].filter((id) => !ids.has(id));
    const missing = [...ids].filter((id) => !otherIds.has(id));
    /* the same text on both sides is the only agreement that counts: compare each copy's
       description with what the corrections document says, then with the other copy */
    /* THE TWO COPIES HOLD DIFFERENT SHAPES OF THE SAME TEXT, so they are compared after the
       projection that makes them comparable. database/registry/courses-catalog.json carries each
       course's full text and frontend/data/courses-catalog.json carries the 300-character excerpt a
       card prints (backend/lib/course-text.js excerptOf, the one implementation the seed, the harvest
       and this comparison all call). Comparing the two raw made every row of the catalogue a
       disagreement - 27,284 of them on 25 December - because an excerpt is not its full text, and
       the guard read as a copy that had drifted when the two copies were doing exactly what they are
       for. The guard is not relaxed by this: a shipped row whose excerpt is not the excerpt of the
       text beside it still fails, and so does one the corrections document decides. */
    const otherText = new Map(otherRows.map((row) => [idOf(row), String((row && row.description) || '')]));
    const drifted = [];
    for (const row of Array.isArray(rows) ? rows : []) {
      const id = idOf(row);
      if (!id || !otherText.has(id)) continue;
      const wanted = expected.has(id) ? String(expected.get(id) == null ? '' : expected.get(id)) : null;
      /* AN ABSENCE IS NOT A DISAGREEMENT. A correction can carry a description the writer is not
         allowed to publish - a provider's form rather than prose ("Lorem ipsum...", "TBD") - and the
         writer blanks it, so the copy records the empty description and the corrections document
         still holds the placeholder. Comparing the placeholder with the blank called that row a
         disagreement on 25 December (course-madura-state-polytechnic-5cec0a), which is the same
         absence compared to itself. Both sides go through the one placeholder rule the writer uses
         (backend/lib/placeholder-descriptions.js), and two texts that genuinely differ still fail. */
      /* all three sides go through the placeholder rule, not just the document that states one: the
         database's row still carries the placeholder, the copy beside it carries the blank the writer
         produced, and comparing those two raw is comparing two states of the same absence */
      const blanked = (text) => (placeholderReason(text) ? '' : text);
      const want = wanted === null ? null : excerptOf(blanked(wanted));
      const mine = excerptOf(blanked(String((row && row.description) || '')));
      const theirs = excerptOf(blanked(String(otherText.get(id) || '')));
      const differs = want !== null ? (mine !== want || theirs !== want) : mine !== theirs;
      /* THE RECORD CARRIES THE THREE TEXTS, not the id alone. A red run that names an id leaves a
         reader to guess which side is wrong, and on 25 December one of the three ids had no
         corrections entry at all - "differs from nothing" is not a fact about anything. Each entry
         says what the document states (or that it states nothing), what the database built and what
         the copy holds. */
      if (differs) {
        drifted.push({
          id,
          corrections: wanted === null ? null : String(wanted),
          database: String((row && row.description) || ''),
          copy: String(otherText.get(id) || ''),
        });
      }
    }
    if (extra.length || missing.length || drifted.length) out.push({ file: rel, extra, missing, drifted });
  }
  return out;
}

/** The same disagreements as lines a person can act on, naming the copy that would be left behind. */
function describeDisagreements(problems, shipped = path.join('frontend', 'data', 'courses-catalog.json')) {
  return (problems || []).map((problem) => {
    if (problem.unreadable) return `${problem.file} does not parse (${problem.unreadable}), so it cannot be compared with ${shipped}`;
    const sample = (list) => (list.length ? ` (e.g. ${list.slice(0, 3).join(', ')}${list.length > 3 ? `, ${list.length - 3} more` : ''})` : '');
    const drift = problem.drifted && problem.drifted.length
      ? ` and holding ${problem.drifted.length} row(s) whose description is not the one the corrections document says${sample(problem.drifted.map((entry) => (typeof entry === 'string' ? entry : entry.id)))}`
        + problem.drifted.filter((entry) => entry && typeof entry === 'object').map((entry) => {
          const short = (text) => (text === null || text === undefined ? '' : String(text).replace(/\s+/g, ' ').slice(0, 120));
          const said = entry.corrections === null
            ? 'the document states nothing for it'
            : `the document says ${JSON.stringify(short(entry.corrections))}`;
          return `\n    ${entry.id}: ${said}, the database built ${JSON.stringify(short(entry.database))}, the copy holds ${JSON.stringify(short(entry.copy))}`;
        }).join('')
      : '';
    return `${problem.file} would be left holding ${problem.extra.length} course(s) ${shipped} does not have${sample(problem.extra)}`
      + ` and missing ${problem.missing.length} it does${sample(problem.missing)}${drift}`;
  });
}

module.exports = {
    recordReplaced,
    readReplaced,
    REPLACED_RECORD,
  CATALOGUE_COPIES,
  DROPPED_RECORD,
  GENERATION_RECORD,
  readRemovals,
  withoutRemoved,
  withoutAnnouncements,
  withoutEncodedEntities,
  withoutMarkup,
  writeCatalogueCopies,
  readDroppedRecord,
  recordDropped,
  writeGeneration,
  readGeneration,
  copyDisagreements,
  describeDisagreements,
};
