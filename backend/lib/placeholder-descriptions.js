'use strict';
/*
 * The short list of description strings that are a provider's form, not its prose.
 *
 * The stub guard exempts a row that records where its description came from, because a short sentence
 * the provider published is not a fabrication. That exemption is right and it opened a hole: a
 * placeholder that arrives from the feed now carries descriptionSource: coursera-api and clears the
 * check, so the guard reports the layer clean while the card prints "INSERT COURSE DESCRIPTION".
 *
 * This is a list of exact strings, matched case-insensitively on the whole description after
 * collapsing whitespace and a trailing full stop - not a heuristic. A general "looks like filler" rule
 * would fire on real short descriptions ("Create user stories in Trello.") and be weakened the first
 * time it did, so the list stays small and each entry is a string no course description is: a form
 * label a person forgot to replace, or a test fixture's word.
 */
const PLACEHOLDERS = new Map([
  ['insert course description', 'a form label a person never replaced'],
  ['course description', 'a form label'],
  ['description coming soon', 'a promise in place of a description'],
  ['coming soon', 'a promise in place of a description'],
  ['lorem ipsum', 'placeholder text'],
  ['lorem ipsum dolor sit amet', 'placeholder text'],
  ['tbd', 'to be decided'],
  ['tba', 'to be announced'],
  ['todo', 'a note to the author'],
  ['test', 'a test fixture'],
  ['test course', 'a test fixture'],
  ['n/a', 'no answer'],
]);

function normalise(text) {
  return String(text === null || text === undefined ? '' : text)
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!]+$/, '')
    .toLowerCase();
}

/** The reason a description is a placeholder, or '' when it is not one. */
function placeholderReason(text) {
  const key = normalise(text);
  if (!key) return '';
  if (PLACEHOLDERS.has(key)) return PLACEHOLDERS.get(key);
  // "lorem ipsum ..." continues past the two words; nothing else is matched by prefix
  if (key.startsWith('lorem ipsum')) return PLACEHOLDERS.get('lorem ipsum');
  return '';
}

module.exports = { placeholderReason, PLACEHOLDERS, normalise };
