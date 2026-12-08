'use strict';
/**
 * Text helpers for the provider connectors.
 *
 * Everything a connector stores as text goes through `plainText` first: the tag is stripped, the
 * entity is decoded, the emphasis markers a markdown description carries are removed, and the
 * whitespace is collapsed. That is the boundary the catalogue expects, because the same page text
 * was reaching the cards as `&amp;` and `<p>` before this.
 */

const NAMED_ENTITIES = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
    ndash: '\u2013',
    mdash: '\u2014',
    hellip: '\u2026',
    rsquo: '\u2019',
    lsquo: '\u2018',
    ldquo: '\u201c',
    rdquo: '\u201d',
};

function decodeEntities(value) {
    return String(value || '')
        .replace(/&#x([0-9a-f]+);/gi, (match, hex) => String.fromCodePoint(parseInt(hex, 16)))
        .replace(/&#(\d+);/g, (match, dec) => String.fromCodePoint(Number(dec)))
        .replace(/&([a-z][a-z0-9]*);/gi, (match, name) => {
            const key = name.toLowerCase();
            return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, key) ? NAMED_ENTITIES[key] : match;
        });
}

function stripTags(value) {
    return String(value || '').replace(/<[^>]*>/g, ' ');
}

function stripMarkdown(value) {
    return String(value || '')
        // images and links keep their text, lose their syntax
        .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        // heading markers and list bullets at the start of a line
        .replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, '')
        .replace(/^[ \t]*[*+-][ \t]+/gm, '')
        // **bold** and __bold__
        .replace(/(\*\*|__)([^*_]+?)\1/g, '$2')
        // _emphasis_ and *emphasis*, only when the marker sits on a word boundary
        .replace(/(^|[\s(])[_*]([^_*\s][^_*]*?)[_*](?=$|[\s).,;:!?])/g, '$1$2');
}

/**
 * Strip tags, decode entities, drop markdown emphasis, collapse whitespace.
 * Order matters: tags go first, so an escaped `&lt;p&gt;` in the source stays visible text
 * instead of turning into a tag after the decode.
 */
function plainText(value) {
    return stripMarkdown(decodeEntities(stripTags(value)))
        .replace(/\s+/g, ' ')
        .trim();
}

/** Turn "Linear+Algebra" or "Linear%20Algebra" from a query string into "Linear Algebra". */
function decodeQueryValue(value) {
    let out = String(value || '').replace(/\+/g, ' ');
    try {
        out = decodeURIComponent(out);
    } catch (err) {
        // a malformed escape stays as it was read rather than throwing the whole page away
    }
    return plainText(out);
}

function slugify(value) {
    return String(value || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80);
}

module.exports = {
    decodeEntities,
    stripTags,
    stripMarkdown,
    plainText,
    decodeQueryValue,
    slugify,
};
