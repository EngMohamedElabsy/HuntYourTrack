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
  if (!file) return { merged: 0, file: '', said: 'no merge report was given' };
  try {
    const report = JSON.parse(fs.readFileSync(file, 'utf8'));
    const merged = Number(report && report.removed);
    if (!Number.isFinite(merged) || merged < 0) return { merged: 0, file, said: `${file} does not say how many rows the merge pass removed` };
    return { merged, file, said: `${file} says the merge pass removed ${merged}` };
  } catch (err) {
    return { merged: 0, file, said: `${file} could not be read (${err.message})` };
  }
}

/* The floor that applies to one count, after the merge report has been allowed to explain a fall.
 * `lowest` is the recorded floor already reduced by its own tolerance; `used` is what this count is
 * actually held to. */
function floorFor(name, lowest, merge) {
  const reducible = MERGE_REDUCIBLE.has(name);
  const merged = reducible ? Math.max(0, Number((merge && merge.merged) || 0)) : 0;
  return { used: lowest - merged, merged, reducible };
}

module.exports = { MERGE_REDUCIBLE, readMergeReport, floorFor };
