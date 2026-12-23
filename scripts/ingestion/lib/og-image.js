'use strict';
/**
 * The picture a page publishes about itself, read from its own meta tags.
 *
 * A meta tag's content is HTML, and an HTML attribute holds "&amp;" where its value holds "&". A
 * browser decodes the attribute once before it uses it; a regex over the page source sees the
 * attribute as written. Reading it raw is how 21 catalogue rows came to carry
 * ".../photo.jpg?width=1200&amp;quality=35" as their thumbnail: the URL still answered, so nothing
 * looked broken, but every query parameter after the first was a parameter named "amp;quality" and
 * the picture arrived at the wrong size or crop.
 *
 * This is its own module rather than a function inside the harvest so that a repair run can read a
 * page without loading the harvest's database stack, and so there is one place that knows how a
 * page names its picture.
 */
const { decodeEntitiesOnce } = require('../../../backend/lib/display-text');

/* The four shapes a page uses to name the picture it publishes. Ordered: og:image first, then the
   Twitter card, which most sites copy from the same file. */
const PATTERNS = [
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i,
    /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image["']/i,
];

/**
 * The image URL a page publishes, decoded once, or '' when it publishes none.
 *
 * Decoded once and not twice: a URL that legitimately holds "&amp;" in its own text keeps a level,
 * which is what a browser does with the attribute.
 *
 * @param {string} html the page source
 * @param {string} [baseUrl] what a relative address is resolved against
 * @returns {string}
 */
function extractOgImage(html, baseUrl) {
    if (!html) return '';
    for (const rx of PATTERNS) {
        const match = rx.exec(html);
        if (match && match[1]) {
            const value = decodeEntitiesOnce(match[1].trim());
            try {
                return new URL(value, baseUrl).toString();
            } catch {
                return value;
            }
        }
    }
    return '';
}

module.exports = { extractOgImage };
