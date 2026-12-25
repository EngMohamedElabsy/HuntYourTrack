'use strict';
/*
 * The one legitimate reason a count comes in under its floor, and the one place that arithmetic is
 * done.
 *
 * scripts/ci/course-merges.js --record --report FILE removes rows the duplicate guard proved are the
 * same course, and writes how many it removed. That count is the most a floor may be reduced by: the
 * bound is the merge count itself, so a connector that goes quiet cannot be laundered into a lower
 * floor, and a shortfall the report does not explain - no report at all, or a report smaller than the
 * fall - still refuses, because a lost or truncated report must not turn a guard into a silent pass.
 *
 * This lives here because it has now been got wrong twice in the same way: scripts/export/frontend-data.js
 * was given the report and scripts/ci/verify-data-counts.js was not, so the export accepted a
 * catalogue of 10,121 rows as the floor less the 155 rows the merge removed, and the check two steps
 * later called the same 10,121 a collapse against the floor of 10,276. Two scripts, one fact, two
 * accountings. The next guard that reads a floor should call this rather than re-derive it.
 */
const fs = require('fs');
const path = require('path');

/* The counts a merge can reduce, and only these. A merge removes catalogue rows, so it can explain
 * fewer courses, fewer description entries, and fewer providers holding a course. It cannot explain
 * a missing employer posting, a missing internship or a missing country: those are different files
 * fed by different sources, and letting a merge count excuse them would widen the guard for free. */
const MERGE_REDUCIBLE = new Set(['courses', 'descriptions', 'descriptionEntries', 'providersWithCourses']);

/* Where the report is: --merged-file PATH, --merged-file=PATH, or MERGE_REPORT. */
function readMergeReport(argv = [], env = process.env) {
  const args = argv || [];
  const at = args.findIndex((a) => a === '--merged-file' || String(a).startsWith('--merged-file='));
  let file = '';
  if (at !== -1) file = args[at].includes('=') ? args[at].slice(args[at].indexOf('=') + 1) : args[at + 1];
  file = file || env.MERGE_REPORT || '';
  if (!file) return { merged: 0, ids: [], file: '', said: 'no merge report was given' };
  try {
    const report = JSON.parse(fs.readFileSync(file, 'utf8'));
    const merged = Number(report && report.removed);
    if (!Number.isFinite(merged) || merged < 0) return { merged: 0, ids: [], file, said: `${file} does not say how many rows the merge pass removed` };
    /* The ids the merge took out, when the report carries them: a caller asking whether a removal
       found its row can answer yes for these without reading it as a stale entry. */
    const ids = Array.isArray(report && report.removedIds) ? report.removedIds.map(String) : [];
    return { merged, ids, file, said: `${file} says the merge pass removed ${merged}` };
  } catch (err) {
    return { merged: 0, file, said: `${file} could not be read (${err.message})` };
  }
}

/* The floor that applies to one count, after the merge report has been allowed to explain a fall.
 * `lowest` is the recorded floor already reduced by its own tolerance; `used` is what this count is
 * actually held to. */
function floorFor(name, lowest, merge, archive, fold) {
  const reducible = MERGE_REDUCIBLE.has(name);
  const merged = reducible ? Math.max(0, Number((merge && merge.merged) || 0)) : 0;
  /* A fold and a merge are both declared removals of catalogue rows, and each is bounded by the
     document that declares it. They are added rather than maxed because they are different passes
     over different pairs: one night can fold a duplicate and merge a term. */
  const folded = reducible ? Math.max(0, Number((fold && fold.folded) || 0)) : 0;
  // An archived posting is the only thing that may reduce the internships floor, and only by the
  // number of ids the closed-postings record accounts for.
  const archived = name === 'internships' ? Math.max(0, Number((archive && archive.verified) || 0)) : 0;
  return { used: lowest - merged - folded - archived, merged, folded, archived, reducible };
}

/* THE OTHER DECLARED REASON A CATALOGUE FALLS, READ BY THE SAME FUNCTION.
 *
 * A fold is not a merge. Nothing is merged into a survivor: two harvest generations wrote one course
 * under two ids (same title, provider and enrollment link), and the seed writes one of them. The
 * pass that folds declares the ids it took out in database/registry/catalogue-duplicates-folded.json,
 * and scripts/ci/data-floor.js already reads that document through --dedupe-file. The export did
 * not, so a database the seed had folded correctly came out 1,944 rows under a floor of 34,589 and
 * the export refused with "the merge report does not explain the difference (no merge report was
 * given)" - measured on the eastern-piedmont export run, 25 December. Two accountings of one fact.
 *
 * The bound is the declaration itself, exactly as a merge's bound is its report: a fall the
 * declaration does not name still refuses, and a declaration does not excuse a different file.
 */
const FOLD_DECLARATION = path.join('database', 'registry', 'catalogue-duplicates-folded.json');

function readFoldDeclaration(argv = [], env = process.env, root = process.cwd()) {
  const args = argv || [];
  const at = args.findIndex((a) => a === '--fold-file' || String(a).startsWith('--fold-file='));
  let file = '';
  if (at !== -1) file = args[at].includes('=') ? args[at].slice(args[at].indexOf('=') + 1) : args[at + 1];
  file = file || env.FOLD_DECLARATION || path.join(root, FOLD_DECLARATION);
  try {
    const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
    const rows = Array.isArray(doc && doc.rows) ? doc.rows : null;
    if (!rows) return { folded: 0, ids: [], file, said: `${file} does not name the rows the fold took out` };
    return { folded: rows.length, ids: rows.map((row) => String(row && row.id)), file, said: `${file} says the fold took out ${rows.length}` };
  } catch (err) {
    if (err && err.code === 'ENOENT') return { folded: 0, ids: [], file, said: `${file} does not exist, so no fold is declared` };
    return { folded: 0, ids: [], file, said: `${file} could not be read (${err.message})` };
  }
}

/* The second recorded removal, and the reason it is checked rather than believed.
 *
 * scripts/ci/opportunity-link-health.js removes internships the employer's own board no longer
 * lists and writes each one into database/registry/closed-postings.json with the answer that closed
 * it. That is a legitimate removal, and it is the fourth instance of one pattern tonight: a removal
 * has to be written down in a record, subtracted with both numbers printed, and refused when the
 * record does not cover the fall. Merges, archived postings, and the two scripts that were never
 * given the same input are all that shape.
 *
 * It differs from a merge in one way that matters: a merge maps an id to an id, while an archiver
 * removes rows, and an archiver that misfires - a board answering 403 to a bot, say - would archive
 * live postings and the floor would follow it down. So the count that may reduce the floor is not
 * the number the pass reports about itself. It is the number of ids in that report that are present
 * in closed-postings.json with a verdict of not_on_board, a day, and a reason that is the board's
 * answer rather than an error. A pass that says it archived five and can only account for three may
 * reduce the floor by three, and the run refuses if the fall is bigger than that.
 */
function readArchiveReport(argv = []) {
  const args = argv || [];
  const at = args.findIndex((a) => a === '--archived-file' || String(a).startsWith('--archived-file='));
  let file = '';
  if (at !== -1) file = args[at].includes('=') ? args[at].slice(args[at].indexOf('=') + 1) : args[at + 1];
  if (!file) return { file: '', ids: [], said: 'no archive report was given' };
  try {
    const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
    const rows = Array.isArray(doc && doc.archivedThisRun) ? doc.archivedThisRun : [];
    return { file, ids: rows.map((r) => String((r && r.id) || '')).filter(Boolean), said: `${file} says ${rows.length} row(s) were archived this run` };
  } catch (err) {
    return { file, ids: [], said: `${file} could not be read (${err.message})` };
  }
}

/* How many of those ids the record actually accounts for. */
function verifiedArchived(report, closedPostings) {
  const rows = Array.isArray(closedPostings && closedPostings.rows) ? closedPostings.rows : [];
  const byId = new Map(rows.map((r) => [String(r && r.id), r]));
  const ids = (report && report.ids) || [];
  const verified = [];
  const unaccounted = [];
  for (const id of ids) {
    const row = byId.get(id);
    const closure = row && row.closure;
    // The board's own answer, on the day, and not an error dressed as one.
    const ok = !!closure
      && closure.verdict === 'not_on_board'
      && !!closure.checkedAt
      && !!String(closure.why || '').trim()
      && !/^HTTP \d{3}|timeout|ENOTFOUND|ECONN|socket/i.test(String(closure.why || ''));
    if (ok) verified.push(id);
    else unaccounted.push(id);
  }
  return { reported: ids.length, verified: verified.length, unaccounted };
}

module.exports = { MERGE_REDUCIBLE, readMergeReport, readFoldDeclaration, readArchiveReport, verifiedArchived, floorFor };
