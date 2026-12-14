'use strict';
/**
 * The Arabic form of a name, folded to the form the people search compares against.
 *
 * The search compares a normalised query term to `accounts.full_name_ar_norm`, a column the
 * database derives from `accounts.full_name_ar` (database/sql/core/055_accounts_full_name_ar.sql).
 * Both sides fold the same spellings, because the same name is typed more than one way and a
 * record will hold whichever form the person who filled it used:
 *
 *   سلمى / سلمي          alef maqsura and yaa
 *   أحمد / احمد          alef with hamza and bare alef
 *   فاطمة / فاطمه        taa marbuta and haa
 *   مُحَمَّد / محمد       with and without the harakat
 *
 * The map below is the one the generated column applies. tests/arabic-name-search.test.js reads
 * the migration and holds the two against each other, so a change to one that is not made to the
 * other fails there instead of in front of a judge.
 *
 * The display column keeps the person's own spelling. Nothing here rewrites what a page shows.
 */

/* Character folds, in the order the generated column applies them. A diacritic maps to nothing. */
const FOLDS = [
  ['\u0623', '\u0627'], // أ -> ا
  ['\u0625', '\u0627'], // إ -> ا
  ['\u0622', '\u0627'], // آ -> ا
  ['\u0671', '\u0627'], // ٱ -> ا
  ['\u0649', '\u064A'], // ى -> ي
  ['\u0626', '\u064A'], // ئ -> ي
  ['\u0624', '\u0648'], // ؤ -> و
  ['\u0629', '\u0647'], // ة -> ه
  ['\u0640', ''],       // ـ tatweel
  ['\u064B', ''],       // ً
  ['\u064C', ''],       // ٌ
  ['\u064D', ''],       // ٍ
  ['\u064E', ''],       // َ
  ['\u064F', ''],       // ُ
  ['\u0650', ''],       // ِ
  ['\u0651', ''],       // ّ
  ['\u0652', ''],       // ْ
  ['\u0670', ''],       // ٰ
  ['\u0653', ''],       // ٓ
  ['\u0654', ''],       // ٔ
  ['\u0655', ''],       // ٕ
];

/**
 * The comparison form of a name: folds applied, whitespace collapsed, Latin lowercased.
 * An empty or missing value normalises to '' and matches nothing.
 */
function normaliseArabicName(value) {
  if (value === null || value === undefined) return '';
  /* Composed first, so a name typed on a phone that sends decomposed marks folds the same way as
     one that arrives composed. The stored column is written composed for the same reason. */
  let text = String(value);
  try { text = text.normalize('NFC'); } catch { /* older engines: compare what arrived */ }
  for (const [from, to] of FOLDS) text = text.split(from).join(to);
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

module.exports = { normaliseArabicName, FOLDS };
