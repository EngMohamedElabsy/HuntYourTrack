'use strict';
const fs = require('fs');
const path = require('path');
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

/**
 * The English catalogue with the rows the Arabic list now holds taken out.
 *
 * The rule is one list per course: a course that goes to the Arabic catalogue leaves the English one.
 * On 25 December two Coursera rows sat in both - coursera-q6Sa3YbsEe-DEBK9SfSQ3Q and
 * coursera-4or7mvyNEeyt8Q7irWwuzw - because the merge above adds without looking at the other list,
 * so the rule was written and not implemented. The row has not vanished, it has moved: the Arabic
 * count rises by the same rows the catalogue falls by, and a guard that only watches one number
 * cannot tell a move from a loss, which is why this returns the ids it took out.
 *
 * THE MOVE IS DECLARED WHERE THE MOVE HAPPENS. Returning the ids was not enough: on 26 December the
 * nightly moved these same two rows out of the English catalogue and the floor's declaration check
 * stopped the run, because it reads the fold record and the dropped record and a move is in neither -
 * a legitimate move read exactly like an accident. So writeMovedToArabic() below writes the record the
 * guard reads, from this run's moves, regenerated rather than appended: a stale declaration is worse
 * than none, because the guard would take it as permission.
 *
 * @param {object[]} rows the English catalogue as it stands
 * @param {Set<string>|string[]} arabicIds the ids the Arabic catalogue holds
 * @returns {{rows: object[], moved: string[]}}
 */
function withoutMovedToArabic(rows, arabicIds) {
  const held = arabicIds instanceof Set ? arabicIds : new Set((arabicIds || []).map((id) => String(id)));
  const kept = [];
  const moved = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const id = row && row.id ? String(row.id) : '';
    if (id && held.has(id)) { moved.push(id); continue; }
    kept.push(row);
  }
  return { rows: kept, moved };
}

/* The record of the moves this run made, in the registry beside the other declarations. Regenerated
   every run that reaches the Arabic branch, the same way the dropped-rows record is: what a run
   declares is what that run moved. */
const MOVED_RECORD = path.join('database', 'registry', 'moved-to-arabic.json');
/* THE LIST THE EXPORT WRITES. This pointed at database/mongodb/courses-arabic.json until 27 December,
 * and nothing had written that path since 8 December: the generator that produced it stopped, the
 * shipped copy moved 1,757 rows past it, and export-mirrors.js had already named the leftover a
 * deletion candidate. A guard that asks a file nobody writes is invisible until the night it
 * matters, and on the night of 26 December it mattered: the run moved two courses on purpose,
 * declared them, and the check refused the declaration because it looked in a file three weeks
 * stale. The guard was right to refuse what it could not verify; what was wrong was where it looked.
 * This is the copy scripts/export/frontend-data.js writes and the page serves. */
const ARABIC_LIST = path.join('frontend', 'data', 'courses-arabic.json');

function readMovedToArabic({ root }) {
  try {
    const doc = JSON.parse(fs.readFileSync(path.join(root, MOVED_RECORD), 'utf8'));
    return { generated: doc && doc.generated ? String(doc.generated) : '', rows: Array.isArray(doc && doc.rows) ? doc.rows : [] };
  } catch (err) {
    return { generated: '', rows: [] };
  }
}

/**
 * The ids the Arabic catalogue holds, for the guard to check a declaration against.
 *
 * null when the file cannot be read, an empty set when it is there and holds nothing: those are two
 * different answers, and a guard that treated them the same would pass a declaration it could not
 * check.
 */
function readArabicIds({ root }) {
  try {
    const doc = JSON.parse(fs.readFileSync(path.join(root, ARABIC_LIST), 'utf8'));
    const rows = Array.isArray(doc) ? doc : (doc.rows || []);
    return new Set(rows.map((row) => String((row && row.id) || '')).filter(Boolean));
  } catch (err) {
    return null;
  }
}

/**
 * Declare the rows this run moved out of the English catalogue, and why.
 *
 * @returns {{rows: object[], added: number, file: string}}
 */
function writeMovedToArabic({ root, moved, day, into }) {
  const rows = [...new Set((moved || []).map((id) => String(id)).filter(Boolean))]
    .sort()
    .map((id) => ({ id, movedAt: day, into: into || 'frontend/data/courses-arabic.json' }));
  const doc = {
    generated: day,
    note: 'Rows that left the English catalogue because the Arabic catalogue holds them. A course is in one list: the row has not vanished, it has moved. Written by the Arabic merge in scripts/ingestion/reverse-api-ingestion.js, one record per run, and read by scripts/ci/data-floor.js so a move is not mistaken for a loss.',
    rows,
  };
  const file = path.join(root, MOVED_RECORD);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(doc, null, 2)}\n`);
  return { rows, added: rows.length, file };
}

module.exports = {
    mergeArabicCatalogue,
    withoutMovedToArabic,
    readMovedToArabic,
    readArabicIds,
    writeMovedToArabic,
    MOVED_RECORD,
    ARABIC_LIST
};
