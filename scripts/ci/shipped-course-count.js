/* The number of catalogue rows the seed writes, which is not the number of rows the file holds.
 *
 * backend/seed/seed.js:283 is the rule: the seed filters every id that course-corrections.json lists
 * under `removed`, so a catalogue that still carries a removed row seeds one row fewer than its own
 * length. The row leaves the file only when the catalogue itself is rebuilt, and the nightly that
 * rebuilds it has been down for six nights, so this pending state is what the tree will look like for
 * a while: on 23 December the file held 34,454 rows and the seed wrote 34,300, and the difference was
 * exactly the 154 ids the day's link check recorded for removal.
 *
 * Every place that compares a count against the catalogue asks this script rather than counting the
 * file, so the expectation comes from the file plus the seed's own rule instead of from arithmetic
 * typed next to it. The comparison itself stays an equality: a row that disappears for any reason
 * other than that filter still fails.
 *
 * It also refuses a removal that removes nothing. A removal recorded after the catalogue was written
 * should find its row in the file; if it does not, the id is a typo, and a typo here subtracts nothing
 * and hides the mistake. Removals recorded on or before the catalogue's own date and already gone from
 * the file are the applied ones, which is the normal case for every earlier pass.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const CATALOGUE = path.join(ROOT, 'frontend', 'data', 'courses-catalog.json');
const CORRECTIONS = path.join(ROOT, 'database', 'registry', 'course-corrections.json');
const COUNTS = path.join(ROOT, 'frontend', 'data', 'counts.json');
const { readGeneration, readDroppedRecord } = require('../../backend/lib/catalogue-copies');

function readJson(file, what) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch (err) {
    const why = err && err.code === 'ENOENT' ? 'does not exist' : `cannot be read (${err.message})`;
    throw new Error(`${what} ${why}: ${path.relative(ROOT, file)}`);
  }
}

function removedRows(corrections) {
  const rows = (corrections && corrections.removed) || [];
  return rows.filter((row) => row && row.id).map((row) => ({ id: String(row.id), removed: row.removed ? String(row.removed) : '' }));
}

/* The day the catalogue was written, so a removal can be told from a typo. counts.json carries it; a
 * missing or undated counts.json is reported, because then the typo guard has nothing to compare to. */
function catalogueDay(counts) {
  const day = counts && counts.generated ? String(counts.generated) : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : '';
}

/* The ids the catalogue writers have already taken out, ever, with the day and the reason. A removal
 * whose row is gone from the file is either one a writer applied or a mistyped id, and this is the
 * only record that tells them apart: on 24 December the export refused a removal it had itself
 * dropped an hour earlier, because nothing recorded that the drop had happened. */
function droppedIds(options = {}) {
  return new Set(readDroppedRecord(options).rows.map((row) => String((row && row.id) || '')).filter(Boolean));
}

/* The day the copies were written. Read from the writers' own stamp, never from counts.json, which
 * only moves when a run commits and is therefore older than the file the guard is reading. */
function catalogueGeneration() {
  return readGeneration();
}

/* The ids the removal list names that the catalogue still holds. Returned as ids rather than a
 * number so that a reader comparing something else can ask the same question: the description
 * shards lose one entry per removed course, and the export needs that number to compare a database
 * against a floor that still counts the row. One rule, one place, both readers. */
function pendingRemovalIds({ catalogue, corrections, counts, alsoPresent, dropped, generation } = {}) {
  const rows = catalogue === undefined ? readJson(CATALOGUE, 'the catalogue') : catalogue;
  const doc = corrections === undefined ? readJson(CORRECTIONS, 'the corrections document') : corrections;
  const countsDoc = counts === undefined ? readJson(COUNTS, 'the counts document') : counts;
  /* THE DAY THE COPIES WERE WRITTEN, NOT THE DAY A RUN LAST COMMITTED. counts.json only moves when
     the nightly commits and the harvest rewrites the catalogue every night, so on 24 December this
     guard dated a file written that morning to 21 December and read a removal dated the 23rd as
     "recorded after the catalogue" - which stopped the export on a row the same run had dropped.
     The stamp the writers leave is the catalogue's own generation; counts.json is the fallback for a
     tree nothing has stamped yet. */
  /* THE WRITER'S STAMP DATES THE COPIES, WHATEVER CATALOGUE A CALLER HANDS IN. This used to ask
     catalogueGeneration() only when no catalogue was supplied, so a caller that read the file and
     passed it in - which is what shippedCourseCount() itself does - fell back to counts.json, the
     date a run last committed. On 24 December that dated a catalogue the run had written that
     morning to 21 December, and every removal the same run recorded read as "recorded after the
     catalogue": run 63 stopped at its test step on mit-learn-3345, a row the run's own merge had
     taken out that morning. A caller with a synthetic catalogue passes its own generation; one that
     reads this checkout gets this checkout's stamp. */
  const day = generation !== undefined
    ? String(generation || '')
    : (catalogueGeneration() || catalogueDay(countsDoc));
  if (!Array.isArray(rows)) throw new Error('the catalogue is not an array');
  if (!doc || typeof doc !== 'object') throw new Error('the corrections document holds nothing, so no removal could be applied');

  const present = new Set(rows.map((row) => String((row && row.id) || '')).filter(Boolean));
  /* The catalogue a run is building is not the one on disk yet: a merge this run recorded names a row
   * the fetch brought back, and that row is in the harvest's copy before it is in the shipped one. A
   * caller that is about to write the catalogue passes the ids it is writing, so a removal this run
   * recorded is asked about the generation it belongs to rather than the one it replaces. */
  /* The record of ids a writer dropped is evidence about the removal list, not about whichever
     catalogue a caller is asking about: a caller that hands in a catalogue of its own still needs to
     know that the removal it is asking about was applied by a writer and recorded. Reading it only
     for this checkout made the export refuse a removal the same tree had just applied - the exact
     confusion this record exists to end. */
  const droppedNow = dropped !== undefined
    ? new Set([...dropped].map(String))
    : droppedIds();
  const known = new Set([...present, ...(alsoPresent ? [...alsoPresent].map(String) : []), ...droppedNow]);
  const removed = removedRows(doc);
  /* A removal with no date is not exempt from the question. It used to be: the condition required
   * row.removed to exist, so an undated removal was never asked whether it found its row - and a
   * condition that cannot fail is not a check. Three entries sat in that hole until 23 December.
   * An undated removal whose row is absent is now reported, and the fix is to date it, which is a
   * fact about when it was recorded and not something this guard can invent. */
  /* `>=`, not `>`: a removal dated on the catalogue's own generation day must still find its row,
     or be one this run is writing or one a writer recorded dropping. The old comparison let a
     same-day removal through on the date alone, which would have made the stamp fix above a
     loosening instead of a correction - a mistyped id recorded today would have passed. */
  const dangling = removed.filter((row) => !known.has(row.id) && day && (!row.removed || row.removed >= day));
  if (dangling.length) {
    /* The message carries both sides of the comparison, because three nights running this gate cost a
     * twenty-minute pipeline run to interpret: which generation of the catalogue it read, how many
     * rows that generation holds, how many ids the caller supplied as also-present, and which removals
     * it could not find. A gate that costs a run to understand will cost several. */
    const dated = dangling.filter((row) => row.removed);
    const undated = dangling.filter((row) => !row.removed);
    throw new Error(`course-corrections.json removes ${dangling.length} row(s) that the catalogue written ${day} does not hold`
      + `${alsoPresent ? ` (nor the ${alsoPresent.size} id(s) this run is writing)` : ''}: `
      + `${dangling.slice(0, 6).map((row) => row.id + (row.removed ? ` dated ${row.removed}` : ' with no date')).join(', ')}${dangling.length > 6 ? ', ...' : ''}`
      + ` | compared against a catalogue of ${present.size} row(s), dated ${day || 'unknown'}, `
      + `${alsoPresent ? `plus ${alsoPresent.size} id(s) from this run` : 'with no run-time ids supplied'}`
      + `, plus ${droppedNow.size} id(s) a writer recorded dropping`
      + ` | ${dated.length} dated after that day, ${undated.length} carrying no date`
      + ' - a removal that finds no row subtracts nothing and hides the mistake');
  }
  if (!day) console.error('shipped-course-count: counts.json has no catalogue date, so a removal that finds no row cannot be told from an applied one');

  return new Set(removed.map((row) => row.id).filter((id) => present.has(id)));
}

function shippedCourseCount({ catalogue, corrections, counts, generation } = {}) {
  const rows = catalogue === undefined ? readJson(CATALOGUE, 'the catalogue') : catalogue;
  return rows.length - pendingRemovalIds({ catalogue: rows, corrections, counts, generation }).size;
}

module.exports = { shippedCourseCount, pendingRemovalIds, removedRows, catalogueDay, droppedIds, catalogueGeneration };

if (require.main === module) {
  try {
    process.stdout.write(`${shippedCourseCount()}\n`);
  } catch (err) {
    console.error(`shipped-course-count: ${err.message}`);
    process.exit(1);
  }
}
