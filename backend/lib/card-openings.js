'use strict';
/**
 * The collection opening a card must not print, and the rule that takes it off the description
 * before the row is written.
 *
 * A provider that sells a course as part of a collection writes one paragraph for the whole
 * collection and serves it as every course's description. The card prints the first 130 characters,
 * so a row carrying that paragraph shows another course's text: "The Foundations of Teaching for
 * Learning programme is for anyone who is..." on a card titled "Foundations of Teaching for
 * Learning: Being a Teacher". On 21 December 275 rows were taken out of the catalogue for exactly
 * this, 177 of them real courses, and the commit that did it said the real fix was a strip rule
 * rather than an edit. This is that rule.
 *
 * The rule, in one sentence: an opening shared verbatim by five or more rows under different titles
 * is the provider's text for the collection and comes off, and what the row says after it is the
 * row's own.
 *
 * Five is the number the guard already used, and the two now read the same list: a group of two to
 * four is a series, where each course has its own text after the shared paragraph and the card
 * repeating it is not wrong. The strip cuts at a sentence boundary, never mid-word, and never at a
 * boundary inside the shared text alone: the cut is the last full stop in the text all the rows
 * share, so no fragment of the collection paragraph is left in front of the course's own sentence.
 *
 * scripts/ci/verify-data-counts.js imports SHARED_OPENING_ALLOWLIST and the two numbers from here.
 * A second copy of the threshold in the guard is the drift this module exists to prevent: a rule
 * that strips at four and a guard that fails at five, or the reverse, is a tree that disagrees with
 * itself in both directions.
 */

/** The characters the course card prints. */
const CARD_WINDOW_CHARS = 130;

/** How many rows must share an opening before it is the provider's collection text. */
const SHARED_OPENING_MIN = 5;

/**
 * Collection introductions that are the provider's own text for every course in the collection and
 * are not a wrong description. Deleting real text to make a check green is backwards, so they are
 * named here rather than covered by raising the threshold. Each entry is the exact opening of a
 * collection whose rows were read; anything else that repeats is stripped.
 */
const SHARED_OPENING_ALLOWLIST = [
  /^Este curso online gratuito \u00e9 um dos 10 cursos dispon\u00edveis na cole\u00e7\u00e3o 10,000 Women/i,
  /^This free online course is one of 10 courses available in the Goldman Sachs 10,000 Women/i,
  // The English-language collection's own opening paragraph: the provider wrote it once for every
  // course in the collection, so 16 cards repeat it and each one still carries its own text after it.
  /^In this course, you will develop your English conversational skills/i,
  // the same Goldman Sachs collection, in Spanish
  /^Este curso online gratuito es uno de los 10 cursos disponibles/i,
];

/** The text the card prints, normalised the same way the guard normalises it. */
function cardWindow(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, CARD_WINDOW_CHARS);
}

/** A sentence ends at one of these, and the cut is made just past it. */
const SENTENCE_END = /[.!?\u3002\u0964]/g;

function lastSentenceEndAtOrBefore(text, limit) {
  let cut = -1;
  SENTENCE_END.lastIndex = 0;
  let match;
  while ((match = SENTENCE_END.exec(text)) !== null) {
    if (match.index + 1 > limit) break;
    cut = match.index + 1;
  }
  return cut;
}

function firstSentenceEndAfter(text, from) {
  SENTENCE_END.lastIndex = from;
  const match = SENTENCE_END.exec(text);
  return match ? match.index + 1 : -1;
}

/** The longest prefix every string in the list shares. */
function sharedPrefix(values) {
  if (!values.length) return '';
  let prefix = values[0];
  for (const value of values.slice(1)) {
    let i = 0;
    while (i < prefix.length && i < value.length && prefix[i] === value[i]) i += 1;
    prefix = prefix.slice(0, i);
    if (!prefix) break;
  }
  return prefix;
}

/**
 * The rows whose card text is a collection opening: five or more rows under different titles that
 * share their first CARD_WINDOW_CHARS, and whose opening is not on the allowlist.
 * @param {object[]} rows
 * @returns {{text: string, rows: object[]}[]}
 */
function sharedOpeningGroups(rows) {
  const groups = new Map();
  for (const row of rows || []) {
    const key = cardWindow(row && row.description);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const out = [];
  for (const [text, groupRows] of groups.entries()) {
    if (groupRows.length < SHARED_OPENING_MIN) continue;
    if (new Set(groupRows.map((row) => row && row.title)).size < 2) continue;
    if (SHARED_OPENING_ALLOWLIST.some((rx) => rx.test(text))) continue;
    out.push({ text, rows: groupRows });
  }
  return out.sort((a, b) => b.rows.length - a.rows.length);
}

/**
 * One row's description with the collection opening taken off it.
 * @param {string} description
 * @param {string} shared the text every row in the group shares, already normalised
 * @returns {string}
 */
function stripSharedOpening(description, shared) {
  const text = String(description || '').replace(/\s+/g, ' ').trim();
  if (!text || !shared) return text;
  // Every row in a group shares at least the card window, so the shared text is the front of this
  // one. The cut is the last full stop inside it: anything earlier leaves a fragment of the
  // collection paragraph in front of the course's own sentence, and anything later would eat the
  // first sentence the course wrote for itself.
  let cut = lastSentenceEndAtOrBefore(text, shared.length);
  if (cut <= 0) cut = firstSentenceEndAfter(text, shared.length);
  if (cut <= 0) cut = shared.length;
  return text.slice(cut).replace(/\s+/g, ' ').trim();
}

/**
 * Every row with its collection opening stripped, and a record of what was taken off.
 *
 * The rows are returned as copies; the input is not mutated, because the caller may be holding the
 * same objects as the shipped catalogue and a strip that half-applies is worse than none.
 *
 * @param {object[]} rows
 * @returns {{rows: object[], stripped: {opening: string, rows: number, chars: number, shortest: number}[]}}
 */
function stripSharedOpenings(rows) {
  /* More than one pass, for the same reason the announcement stripper takes three: a collection
     paragraph is not always the only shared opening. The Power BI certificate rows open on the
     certificate's own paragraph and then, with that off, on the programme's, and the second group
     only exists once the first is gone. Four passes clear the shipped catalogue with room to spare;
     the loop stops the moment a pass finds nothing, so a clean tree costs one pass. */
  let working = (rows || []).slice();
  const stripped = [];
  for (let pass = 0; pass < 4; pass += 1) {
    const { rows: next, stripped: found } = stripOnePass(working);
    if (!found.length) break;
    stripped.push(...found);
    working = next;
  }
  return { rows: working, stripped };
}

function stripOnePass(rows) {
  const groups = sharedOpeningGroups(rows);
  const byId = new Map();
  const stripped = [];
  for (const group of groups) {
    const shared = sharedPrefix(group.rows.map((row) => String(row && row.description || '').replace(/\s+/g, ' ').trim()));
    if (shared.length < CARD_WINDOW_CHARS) continue;
    let shortest = Infinity;
    for (const row of group.rows) {
      const next = stripSharedOpening(row.description, shared);
      shortest = Math.min(shortest, next.length);
      byId.set(row, next);
    }
    stripped.push({
      opening: shared.slice(0, 80),
      rows: group.rows.length,
      chars: shared.length,
      shortest: Number.isFinite(shortest) ? shortest : 0,
    });
  }
  if (!stripped.length) return { rows: (rows || []).slice(), stripped: [] };
  const out = (rows || []).map((row) => {
    if (!byId.has(row)) return row;
    return Object.assign({}, row, { description: byId.get(row) });
  });
  return { rows: out, stripped };
}

module.exports = {
  CARD_WINDOW_CHARS,
  SHARED_OPENING_MIN,
  SHARED_OPENING_ALLOWLIST,
  cardWindow,
  sharedOpeningGroups,
  stripSharedOpening,
  stripSharedOpenings,
};
