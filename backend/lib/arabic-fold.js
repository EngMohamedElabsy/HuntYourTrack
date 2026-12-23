'use strict';
/**
 * The Arabic fold as a QUERY, for the searches that match stored text at request time.
 *
 * The account search folds both sides before it compares: the term is normalised, and the column it
 * is compared against (accounts.full_name_ar_norm) holds the same fold, written by migration 070.
 * A catalogue has no such column, and it does not need one. The same fold can be written as a
 * character class - أ إ آ ٱ and ا are one class, ى ئ and ي are one class, ة and ه are one class -
 * so one pattern matches both spellings without anything being rewritten or reindexed, and it
 * cannot go stale when the catalogue changes under it.
 *
 * THE CLASSES ARE DERIVED FROM THE MAP THAT ALREADY EXISTS (./arabic-names, FOLDS), not written a
 * second time here. If a character is added to that map, this file learns it the moment the map
 * changes; there is no list in this file to keep in step.
 *
 * What each character of the term becomes:
 *   - a character that folds to another character  -> the class of everything that folds to it
 *   - a character that folds to nothing (ء, tatweel, every haraka) -> optional, so it may be
 *     typed or left out
 *   - anything else                                -> itself, escaped
 * and after every atom the pattern allows any number of harakat and tatweel, so a stored title
 * carrying them still matches a term typed without.
 *
 * Latin is untouched: a term with no Arabic in it is compared exactly as it was before.
 */

const { FOLDS } = require('./arabic-names');

const ARABIC = /[\u0600-\u06FF]/;
/* Every mark the account fold drops: the harakat, the dagger alef, the tatweel. Allowed between
   letters on the stored side, so "مُحَمَّد" and "محمد" are one pattern. */
const MARKS = '[\\u064B-\\u0652\\u0670\\u0640]*';

const CLASSES = (() => {
    const byTarget = new Map();
    for (const [from, to] of FOLDS) {
        if (!byTarget.has(to)) byTarget.set(to, new Set());
        byTarget.get(to).add(from);
    }
    /* The target belongs in its own class: ه folds to ه, and ه must match ة as well as itself. */
    for (const [to, set] of byTarget) if (to) set.add(to);
    return byTarget;
})();

const DROPPED = CLASSES.get('') || new Set();

function escapeLiteral(character) {
    return character.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function composed(value) {
    const text = String(value == null ? '' : value);
    try { return text.normalize('NFC'); } catch (e) { return text; }
}

/** The regular-expression source that matches the term in any spelling the fold allows. */
function arabicPattern(term) {
    let source = '';
    for (const character of composed(term)) {
        if (DROPPED.has(character)) {
            source += escapeLiteral(character) + '?';
        } else {
            const group = CLASSES.get(character);
            source += group
                ? '[' + [...group].map(escapeLiteral).join('') + ']'
                : escapeLiteral(character);
        }
        source += MARKS;
    }
    return source;
}

/** Does `value` contain `term`, folding both sides the way the account rule folds a name? */
function matches(value, term) {
    const query = String(term == null ? '' : term).trim();
    if (!query) return true;
    const text = String(value == null ? '' : value);
    if (!ARABIC.test(query)) return text.toLowerCase().includes(query.toLowerCase());
    try {
        return new RegExp(arabicPattern(query), 'i').test(composed(text));
    } catch (e) {
        return text.toLowerCase().includes(query.toLowerCase());
    }
}

/** Does this term carry Arabic at all? Latin and alphanumeric terms are compared as they were. */
function hasArabic(value) {
    return ARABIC.test(String(value == null ? '' : value));
}

module.exports = { arabicPattern, matches, hasArabic, FOLDS };
