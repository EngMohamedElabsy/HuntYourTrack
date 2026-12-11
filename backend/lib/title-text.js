/*
 * A course title that arrives with the listing page's separator still glued to it.
 *
 * A scrape reads a card as one string, so the dash, the colon or the chevron the page prints
 * between its label and the course name arrives in front of the title: "— INHA University in
 * Tashkent", "» Memoria e oblio", ": Chiang Mai University, THAILAND", "- Xi'an Jiaotong". A card
 * whose heading opens with a separator reads as broken, and it sorts to the front of an A-Z list
 * where it is the first thing a reader sees.
 *
 * The rule is deliberately small, and the two halves are not symmetric:
 *
 *   - Leading: a run of separator characters is removed only when whitespace follows it (or it is
 *     the whole string). A separator glued straight onto a word is part of the word: "-40°C" and
 *     ".NET Core AppSettings From Start to Finish" keep every character. A run of two or more dots
 *     is a listing page's placeholder (".. ( 4 ) ( .. 2562)") and goes too, on the same rule.
 *   - Trailing: only a colon, semicolon, pipe, bullet or middot is removed, never a period and
 *     never a comma. "Theater and Cultural Diversity in the U.S." and the Spanish title that ends
 *     in "derechos." are correct titles, and a normaliser that eats a real character is worse than
 *     a dash left on six rows.
 *
 * Nothing in the middle of a string is touched, nothing is capitalised, and nothing is invented.
 * If stripping would leave an empty title, the original comes back unchanged: an empty heading is
 * worse than a broken one, and tests/course-titles.test.js names the row that is only a separator
 * rather than letting this function invent a name for it.
 *
 * A second pass is a no-op, which is what makes the stored-row repair in
 * scripts/ingestion/reverse-api-ingestion.js safe to run on every ingestion.
 */
const LEADING_SEPARATORS = /^[\u2014\u2013\-:|;>\u00bb\u2022\u00b7]+/u;
const LEADING_DOT_RUN = /^\.{2,}/;
const LEADING_SPACE = /^\s+/;
const TRAILING_SEPARATORS = /[\s]*[:|;\u2022\u00b7]+$/u;

/** True when the title opens with a mark a scrape left in front of the name. */
function hasLeadingSeparator(title) {
    const text = String(title == null ? '' : title);
    const run = text.match(LEADING_SEPARATORS) || text.match(LEADING_DOT_RUN);
    if (!run) return false;
    const rest = text.slice(run[0].length);
    return rest === '' || /^\s/.test(rest);
}

/** True when the title ends with a separator that is not punctuation the name owns. */
function hasTrailingSeparator(title) {
    return TRAILING_SEPARATORS.test(String(title == null ? '' : title));
}

function stripLeadingSeparator(title) {
    const original = String(title == null ? '' : title);
    let text = original;
    while (hasLeadingSeparator(text)) {
        const run = text.match(LEADING_SEPARATORS) || text.match(LEADING_DOT_RUN);
        text = text.slice(run[0].length).replace(LEADING_SPACE, '');
    }
    if (text === original || text.trim() === '') return original;
    return text;
}

function stripTrailingSeparator(title) {
    const original = String(title == null ? '' : title);
    let text = original;
    while (hasTrailingSeparator(text)) {
        const next = text.replace(TRAILING_SEPARATORS, '');
        if (next.trim() === '') return original;
        text = next;
    }
    return text;
}

/** Both halves, leading first. Idempotent: normaliseTitle(normaliseTitle(t)) === normaliseTitle(t). */
function normaliseTitle(title) {
    return stripTrailingSeparator(stripLeadingSeparator(title));
}

module.exports = {
    normaliseTitle,
    stripLeadingSeparator,
    stripTrailingSeparator,
    hasLeadingSeparator,
    hasTrailingSeparator
};
