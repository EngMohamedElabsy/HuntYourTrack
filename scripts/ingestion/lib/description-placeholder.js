'use strict';
/**
 * A description made of placeholder words is not a description of anything.
 *
 * WHY THIS EXISTS. Two of Glion Institute of Higher Education's four catalogue rows read pages that
 * served lorem ipsum, and one of them shipped it on a card: course-glion-institute-of-highe-0db61d,
 * "Building the New Sustainable Luxury", whose description was "Sit amet labore laboris consequat
 * occaecat culpa do." twice over. That is not spam and it is not honest text either; it is a page
 * that was never written, read as if it had been. The subject gate passed it (the page was the
 * row's page), the shared-description refusal caught the second row carrying the same sentence, and
 * nothing asked whether the words meant anything.
 *
 * WHAT IT IS. A fixed vocabulary, checked deterministically, so the cost is measurable and the
 * answer is the same twice. Lorem ipsum is a closed set of Latin words - "lorem", "ipsum", "dolor",
 * "consectetur", "occaecat" and about forty more - and a real description does not consist of them.
 *
 * TWO RULES, and the second is what keeps the first honest:
 *
 *   share    at least three distinct placeholder words and at least 40% of the description's word
 *            tokens are placeholder words. A description that quotes "dolor sit amet" once among
 *            two hundred words does not come near it, which is the false-positive mode this has to
 *            survive: a classics or theology course may quote Latin, and quoting Latin is not
 *            writing lorem ipsum.
 *   marker   the description is nothing but a placeholder announcement: "Lorem ipsum", "dummy
 *            text", "placeholder", "sample text", "coming soon", "under construction", "TBD", or a
 *            short line that starts with one of those. The whole description has to be short for
 *            this to fire, so a sentence that mentions a placeholder in passing does not.
 *
 * MEASURED on the tree this landed against, with the numbers in the test: see the report the change
 * came with. It refuses the Glion text on both of its rows and nothing else in the shipped
 * catalogue or the page-read corpus.
 */

/* The lorem ipsum vocabulary: the words of the standard passage, folded, with the fragments the
 * passage repeats ("do", "eu", "sunt") kept because a placeholder text is short and those are part
 * of it. Nothing here is a word a course description uses about itself. */
const PLACEHOLDER_WORDS = new Set(`
lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore
et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip
ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum eu fugiat nulla
pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim
id est laborum
`.trim().split(/\s+/));

/* A description that announces itself as a placeholder instead of containing one. Only when the
 * whole description is short: a course page may say "the timetable is coming soon" and mean it. */
const PLACEHOLDER_MARKERS = [
    'lorem ipsum', 'dummy text', 'placeholder text', 'sample text', 'example text', 'text here',
    'content here', 'coming soon', 'under construction', 'to be added', 'tbd', 'todo'
];
const MARKER_MAX_CHARS = 80;
const MIN_WORDS = 3;
const MIN_SHARE = 0.4;

function fold(text) {
    return String(text === null || text === undefined ? '' : text)
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
}

const words = (text) => fold(text).split(' ').filter(Boolean);

/**
 * Is this description placeholder text rather than a description?
 *
 * @param {string} description
 * @returns {{placeholder: boolean, distinct: number, share: number, marker: string}}
 */
function judgePlaceholder(description) {
    const text = String(description === null || description === undefined ? '' : description);
    const tokens = words(text);
    const found = tokens.filter((word) => PLACEHOLDER_WORDS.has(word));
    const distinct = new Set(found).size;
    const share = tokens.length ? found.length / tokens.length : 0;

    const folded = fold(text);
    const marker = folded.length <= MARKER_MAX_CHARS
        ? PLACEHOLDER_MARKERS.find((phrase) => folded.startsWith(phrase) || folded.includes(phrase)) || ''
        : '';

    const placeholder = Boolean(marker) || (distinct >= MIN_WORDS && share >= MIN_SHARE);
    return { placeholder, distinct, share, marker };
}

/** The sentence a refusal carries, so a person reading the run can see why. */
function placeholderReason(verdict) {
    if (verdict.marker) return `the description is a placeholder: it says "${verdict.marker}" and nothing else`;
    return `the description is placeholder text: ${verdict.distinct} placeholder words, ${Math.round(verdict.share * 100)}% of its words`;
}

module.exports = {
    judgePlaceholder,
    placeholderReason,
    PLACEHOLDER_WORDS,
    PLACEHOLDER_MARKERS,
    MARKER_MAX_CHARS,
    MIN_WORDS,
    MIN_SHARE
};
