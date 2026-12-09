'use strict';
/**
 * A connector's board_ref is what a check puts in a URL, so it is the slug the feed answers on,
 * never the employer's display name.
 *
 * The registry stored the label instead, and the difference is not cosmetic: measured live, every
 * Lever board answers 200 at its slug and 404 at its label - palantir 305 postings, tsmg 4514,
 * weloglobal 459, certik 28 - while "Palantir", "TSMG" and "Welo Global" are 404 at
 * api.lever.co/v0/postings/. All 57 employer boards in the ingest list spell the two differently,
 * so every board row was wrong, not the twelve Lever rows a check happened to reach first.
 *
 * Both spellings are still needed, for different jobs: the slug addresses the feed, the label is
 * what a person reads on the page. So the row keeps the slug in board_ref and the label in
 * employer_name, and this module is the one place that turns one into the other.
 *
 * A name that matches no board resolves to null rather than to itself. A display name in board_ref
 * is a URL that cannot work, and a null says "no board known" instead of pretending.
 */
const fs = require('fs');

const normalise = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** indexes the ingest's board list by both spellings, keyed per ATS system */
function buildBoardIndex(boards) {
  const index = { byLabel: new Map(), bySlug: new Map() };
  for (const board of boards || []) {
    if (!board || !board.source || !board.slug) continue;
    index.bySlug.set(`${board.source}|${normalise(board.slug)}`, board.slug);
    if (board.company) index.byLabel.set(`${board.source}|${normalise(board.company)}`, board.slug);
  }
  return index;
}

/** the slug for a board, from either the display name or the slug itself; null when unknown */
function slugForBoard(index, source, ref) {
  if (!index || !source || !ref) return null;
  const key = `${source}|${normalise(ref)}`;
  return index.byLabel.get(key) || index.bySlug.get(key) || null;
}

/** a slug has no whitespace: "Welo Global" is a label, "weloglobal" is a ref */
function isSlugShaped(ref) {
  return typeof ref === 'string' && ref.length > 0 && !/\s/.test(ref);
}

/**
 * One row per employer's board. Two rows with the same (ats_name, employer_name) are the same
 * board, and the table's unique key says so, so the seed drops the second instead of letting the
 * upsert overwrite the first silently. Non-board rows (no ats_name) are left alone: their identity
 * is the provider, which uq_provider_connector already enforces.
 */
function uniqueBoardRows(rows) {
  const seen = new Set();
  const kept = [];
  const duplicates = [];
  for (const row of rows || []) {
    if (!row || !row.ats_name) { kept.push(row); continue; }
    const key = `${row.ats_name}|${String(row.employer_name || '').trim().toLowerCase()}`;
    if (seen.has(key)) { duplicates.push(row); continue; }
    seen.add(key);
    kept.push(row);
  }
  return { rows: kept, duplicates };
}

/**
 * The rows a run no longer produces.
 *
 * The seed is a reconcile, not just an upsert: what it builds for a run is the set, and a row for
 * that source which is not in the set is not the board inventory any more. This matters beyond
 * tidiness - the table is unique on (ats_name, board_ref) and MySQL does not compare NULLs, so a
 * board whose label resolved to nothing would add a fresh copy of itself on every seed and never
 * be updated again.
 *
 * A row with recorded runs is retired instead of deleted: provider_connector_runs cascades from
 * this table, so a delete throws away the board's check history. Disabling it keeps the history and
 * still takes it out of the probe rotation, and the seed reports both counts so a removal is
 * visible rather than silent.
 */
function reconcileBoards(existing, producedRows) {
  const identity = (row) => `${row.ats_name}|${String(row.employer_name || '').trim().toLowerCase()}`;
  const wanted = new Map();
  for (const row of producedRows || []) {
    if (row && row.ats_name) wanted.set(identity(row), row.board_ref === null || row.board_ref === undefined ? null : row.board_ref);
  }
  const produced = new Set(wanted.keys());

  // one row per employer's board, whichever rows the old key left behind: the survivor is the one
  // that has been checked, because that is the row whose history is worth keeping
  const byIdentity = new Map();
  for (const row of existing || []) {
    if (!row || !row.ats_name) continue;
    const key = identity(row);
    if (!byIdentity.has(key)) byIdentity.set(key, []);
    byIdentity.get(key).push(row);
  }

  const remove = [];
  const retire = [];
  const keep = [];
  for (const [key, group] of byIdentity) {
    // A checked row survives first, whatever its board_ref says: the upsert has already corrected
    // the ref on the row it matched, so a stale ref on a surplus row is not a reason to throw away
    // check history. Among rows nobody has checked, the one that agrees with the inventory wins -
    // on a database seeded before the rekey the name-keyed copy is usually the older one, so
    // "keep the oldest row" would keep the display name forever.
    const agrees = (row) => (wanted.has(key) && wanted.get(key) !== null && row.board_ref === wanted.get(key) ? 1 : 0);
    const ranked = [...group].sort((a, b) => (
      (Number(b.runs || 0) - Number(a.runs || 0))
      || (agrees(b) - agrees(a))
      || ((b.last_checked_at ? 1 : 0) - (a.last_checked_at ? 1 : 0))
      || (Number(a.id) - Number(b.id))
    ));
    const survivor = ranked[0];
    const surplus = ranked.slice(1);
    if (produced.has(key)) keep.push(survivor);
    // the survivor of a board that is gone is surplus too, so it goes through the same rule
    for (const row of produced.has(key) ? surplus : ranked) {
      if (Number(row.runs || 0) > 0) retire.push(row);
      else remove.push(row);
    }
  }
  return { remove, retire, keep };
}

/**
 * What a verdict puts on a connector row.
 *
 * board_state is a bare string from the five the ingest uses; board_state_reason is the sentence a
 * person reads; board_state_at is when the ingest made the call (jobs-live.json meta.generated).
 * The three travel together or not at all: a verdict with no moment cannot be told from a stale one,
 * so a file that carries no date writes no verdict. Absent says "nothing is known"; an empty string,
 * a null or an undated word would all look like an answer.
 */
function verdictFields(verdict, generated) {
  if (!verdict || !verdict.state) return {};
  // no moment, no verdict: a judgement a reader cannot date is worse than no judgement, because it
  // reads as current. The row says nothing rather than something uncheckable.
  if (!generated) return {};
  const fields = { board_state: String(verdict.state), board_state_at: String(generated) };
  const reason = String(verdict.reason || '').trim();
  if (reason) fields.board_state_reason = reason;
  return fields;
}

/**
 * The verdicts a jobs file carries, keyed by "source|company", with the moment they were made.
 *
 * Takes the path rather than reading the environment, so the round trip - what the ingest writes,
 * what the seed reads back - can be tested without a database or a shipped file.
 */
function readBoardVerdicts(file) {
  const verdicts = new Map();
  const bySource = new Map();
  const sourceCounts = new Map();
  let generated = '';
  let doc = null;
  try {
    doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    return { verdicts, bySource, generated };
  }
  const meta = (doc && doc.meta) || {};
  generated = String(meta.generated || '');
  for (const board of Array.isArray(meta.boards) ? meta.boards : []) {
    if (!board || !board.source || !board.state) continue;
    const verdict = { state: board.state, reason: board.state_reason || '' };
    verdicts.set(`${board.source}|${String(board.company || '').trim()}`, verdict);
    bySource.set(board.source, verdict);
    sourceCounts.set(board.source, (sourceCounts.get(board.source) || 0) + 1);
  }
  // A source with exactly one entry in the file is that source's verdict, whatever it calls the
  // employer. Amazon.jobs is a search feed with no employer of its own: its entry in the ingest's
  // BOARDS has an empty company (the file labels it 'Amazon', but no employer string is the key), so a
  // lookup keyed on the company string misses a source we know everything about. A source with
  // several entries is a family of employer boards and has no single verdict, so it is dropped here
  // rather than letting the last one win.
  for (const [source, count] of sourceCounts) {
    if (count !== 1) bySource.delete(source);
  }
  return { verdicts, bySource, generated };
}

module.exports = { buildBoardIndex, slugForBoard, isSlugShaped, normalise, uniqueBoardRows, reconcileBoards, verdictFields, readBoardVerdicts };
