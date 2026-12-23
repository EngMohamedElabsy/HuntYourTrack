'use strict';
/**
 * The Arabic catalogue is a list of its own, not a footnote to the English one.
 *
 * frontend/data/courses-arabic.json is read by the seed (backend/seed/seed.js, seedArabicCourses)
 * and written back by the export, so the file is the source of truth for that table. Part of it is
 * curated: a person chose those rows, and the sixteen Coursera rows in it came from a search of the
 * site rather than from the API this harvest reads.
 *
 * The harvest therefore merges into that list and never rewrites it. A row the harvest has nothing
 * for stays exactly as it is, and a course the file already holds is not added twice - once by id,
 * once by the address a reader would land on. That rule is here, in one function, because the cost
 * of getting it wrong is silent: the first harvest after a replace would drop every curated row and
 * the file would still look like a catalogue.
 */
function mergeArabicCatalogue(curated, harvested) {
  const rows = Array.isArray(curated) ? curated.slice() : [];
  const byId = new Map();
  const byUrl = new Map();
  for (const row of rows) {
    if (!row || !row.id) continue;
    byId.set(String(row.id), row);
    const url = String(row.enrollmentUrl || '').trim();
    if (url) byUrl.set(url, row);
  }

  let added = 0;
  let alreadyPresent = 0;
  for (const row of Array.isArray(harvested) ? harvested : []) {
    if (!row || !row.id) continue;
    const id = String(row.id);
    const url = String(row.enrollmentUrl || '').trim();
    if (byId.has(id) || (url && byUrl.has(url))) {
      alreadyPresent += 1;
      continue;
    }
    rows.push(row);
    byId.set(id, row);
    if (url) byUrl.set(url, row);
    added += 1;
  }

  return { rows, added, alreadyPresent };
}

module.exports = { mergeArabicCatalogue };
