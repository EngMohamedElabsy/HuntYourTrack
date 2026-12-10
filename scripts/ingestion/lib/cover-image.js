'use strict';
/**
 * Which image, if any, is a card's cover.
 *
 * The page reader reports every image a page shows, and almost none of them is a picture of the
 * posting: measured on the 175 opportunities that ship with no image, 166 pages had at least one
 * image, those resolved to 6 distinct files, and 48 of the 50 pages that had a non-logo candidate
 * were sharing a handful of generic job-board banners. A rule that takes "the biggest image" puts
 * the same banner on 25 cards, which is worse than the monogram the card already draws, because it
 * looks like data and is not.
 *
 * So the rule is strict and it is allowed to find nothing. An image becomes a cover only when it
 * survives every test, in this order:
 *   1. it sits inside the page's main content (main or article), never header, footer, nav or aside;
 *   2. it declares alt text, and that alt text is not just the provider's own name;
 *   3. it is not a data URI and not a tracking pixel;
 *   4. its path carries no logo, icon, sprite, favicon, avatar, badge, placeholder or share pattern;
 *   5. it is at least MIN_WIDTH px wide when the page declares dimensions, or at least MIN_BYTES
 *      when only a content length is known.
 * The survivors are ranked by area, largest first, and the first one wins. When nothing survives the
 * card keeps exactly what it has today and nothing is invented.
 *
 * Every decision says which rule picked the image, so a wrong cover can be traced to a rule rather
 * than to a guess.
 */

const MIN_WIDTH = 400;
const MIN_BYTES = 20000;
const FURNITURE = /(logo|icon|sprite|favicon|avatar|badge|placeholder|spacer|pixel|tracking|share|1x1|blank)/i;

function normalise(text) {
    return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Is this alt text just the organisation's own name (a logo), or nothing at all? */
function isOwnName(alt, orgNames) {
    const value = normalise(alt);
    if (!value) return true;
    return (orgNames || []).some(name => {
        const org = normalise(name);
        if (!org) return false;
        return value === org || value === `${org} logo` || value === `logo ${org}` || value === `${org} careers`;
    });
}

/**
 * The candidates that pass every rule that needs no network, best first.
 *
 * @param {object} record a page-reader record
 * @param {{orgNames?: string[], sizes?: Map<string, number>}} [options]
 *   orgNames: the organisation's names, so its own logo is not taken for a cover
 *   sizes: content length in bytes by image src, for images with no declared dimensions
 */
function rankCovers(record, options = {}) {
    const orgNames = options.orgNames || [];
    const sizes = options.sizes || new Map();
    const out = [];
    for (const image of (record && record.images) || []) {
        const src = image.src || '';
        if (!src || src.startsWith('data:')) continue;
        if (image.region !== 'main' && image.region !== 'article') continue;
        if (!image.alt || isOwnName(image.alt, orgNames)) continue;
        if (FURNITURE.test(src)) continue;
        const width = Number(image.width) || 0;
        const height = Number(image.height) || 0;
        let rule = '';
        if (width && height) {
            if (width < MIN_WIDTH) continue;
            rule = `main content, alt text, ${width}x${height} declared, at least ${MIN_WIDTH}px wide`;
        } else {
            const bytes = sizes.get(src) || 0;
            if (!bytes) continue; // nothing to judge it by, so it is not taken
            if (bytes < MIN_BYTES) continue;
            rule = `main content, alt text, no declared size, content length ${bytes} bytes, at least ${MIN_BYTES}`;
        }
        out.push({ src, alt: image.alt, area: width * height, bytes: sizes.get(src) || 0, rule });
    }
    out.sort((a, b) => (b.area - a.area) || (b.bytes - a.bytes));
    return out;
}

/** The cover for a record, or null when nothing survives the rule. */
function chooseCover(record, options = {}) {
    const ranked = rankCovers(record, options);
    if (!ranked.length) return null;
    const best = ranked[0];
    return { src: best.src, alt: best.alt, rule: best.rule, ranked: ranked.length };
}

module.exports = { chooseCover, rankCovers, isOwnName, MIN_WIDTH, MIN_BYTES };
