'use strict';
/**
 * What each image on a page is, from the evidence the page itself gives.
 *
 * The page reader reports every image a page shows; this says what each one is. No model, no
 * network, no key: every verdict comes from something the markup states, and every verdict carries
 * the rule that decided it, so a wrong label can be traced to a rule instead of to a guess.
 *
 * The roles, and why a card cares:
 *   logo       the employer's own mark. The page publishes it, usually with alt text that names the
 *              employer ("Tamara Logo"), from the applicant-tracking board's employer-logo path.
 *   boardMark  a logo-shaped image that names the board rather than the employer ("Lever logo",
 *              jobs.lever.co/img/lever-logo-refresh.svg). Never the employer's mark, and a card
 *              that showed it would be showing the job board's brand on the employer's posting.
 *   banner     a board banner, configured by the employer on its careers page. The same file comes
 *              back on every posting of that employer, which is why it is never a card's picture.
 *   socialCard the page's og:image / twitter:image: the picture the page offers when it is shared.
 *   icon       a favicon, sprite, avatar or badge, or something declared too small to be a picture.
 *   tracking   a pixel, a data URI, or a spacer.
 *   cover      a picture in the page's main content, with alt text, big enough to be the posting's
 *              own picture. Measured across 100 postings on 5 boards: none of them had one.
 *   unknown    none of the above, and nothing invented.
 */

const TRACKING_SRC = /(pixel|1x1|spacer|beacon|analytics|transparent\.gif)/i;
const ICON_SRC = /(favicon|sprite|\/icons?\/|avatar|badge|placeholder)/i;
/* The same furniture list the cover rule refuses (lib/cover-image.js). Kept here as well so a
 * picture the cover rule will never take is labelled an icon rather than a cover: an 800x800
 * "icon-arrow.png" is not a photograph of the posting whatever its size says. */
const FURNITURE = /(logo|icon|sprite|favicon|avatar|badge|placeholder|spacer|pixel|tracking|share|1x1|blank)/i;
const LOGO_SRC = /\/(logos?|brand|marks?)\//i;
const BANNER_SRC = /\/banners?\//i;
const ICON_MAX_PX = 96;
const COVER_MIN_WIDTH = 400;
const COVER_MIN_BYTES = 20000;

function normalise(text) {
    return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Does this alt text name one of the organisations the caller is asking about? */
function namesOrg(alt, orgNames) {
    const value = normalise(alt);
    if (!value) return false;
    return (orgNames || [])
        .map(normalise)
        .filter(Boolean)
        .some((org) => value === org || value === `${org} logo` || value.startsWith(`${org} `) || value.includes(org));
}

/** The role of one image, and the rule that decided it. */
function classifyImage(image, context = {}) {
    const src = String((image && image.src) || '');
    const alt = String((image && image.alt) || '').trim();
    const width = Number(image && image.width) || 0;
    const height = Number(image && image.height) || 0;
    const region = String((image && image.region) || '');
    const from = String((image && image.from) || '');
    const bytes = Number(context.bytes) || 0;
    const orgNames = context.orgNames || [];

    if (src.startsWith('data:')) {
        return { role: 'tracking', rule: 'a data URI: an inline pixel or mark, not a file the page serves' };
    }
    if (TRACKING_SRC.test(src) || (width > 0 && height > 0 && width <= 2 && height <= 2)) {
        return { role: 'tracking', rule: 'the address or the declared size says pixel' };
    }
    if (BANNER_SRC.test(src) || /\bbanner\b/i.test(alt)) {
        return { role: 'banner', rule: 'the address or the alt text says banner' };
    }
    if (LOGO_SRC.test(src) || /\blogo\b/i.test(alt)) {
        if (namesOrg(alt, orgNames)) {
            return { role: 'logo', rule: `logo-shaped and the alt text names the employer ("${alt}")` };
        }
        return { role: 'boardMark', rule: 'logo-shaped, and the alt text names no employer, so it is the board\'s own mark' };
    }
    if (ICON_SRC.test(src) || FURNITURE.test(src) || (width > 0 && width <= ICON_MAX_PX)) {
        const why = ICON_SRC.test(src) || FURNITURE.test(src)
            ? 'the address says icon, sprite, avatar, badge or another piece of page furniture'
            : `it is declared ${width}px wide, too small to be a picture`;
        return { role: 'icon', rule: why };
    }
    if (from === 'og:image') {
        return { role: 'socialCard', rule: 'the page offers it as its og:image, the picture it is shared with' };
    }
    const inContent = region === 'main' || region === 'article';
    if (inContent && alt && ((width > 0 && width >= COVER_MIN_WIDTH) || (width === 0 && bytes >= COVER_MIN_BYTES))) {
        return {
            role: 'cover',
            rule: width > 0
                ? `in main content, with alt text, declared ${width}x${height}`
                : `in main content, with alt text, ${bytes} bytes`,
        };
    }
    return { role: 'unknown', rule: 'nothing on the page says what it is' };
}

/** Every image classified, and the counts a record can carry. */
function classifyImages(images, context = {}) {
    const classified = (images || []).map((image) => {
        const verdict = classifyImage(image, context);
        return { ...image, role: verdict.role, rule: verdict.rule };
    });
    const roles = { logo: 0, boardMark: 0, banner: 0, socialCard: 0, icon: 0, tracking: 0, cover: 0, unknown: 0 };
    for (const image of classified) roles[image.role] = (roles[image.role] || 0) + 1;
    return { images: classified, roles };
}

module.exports = { classifyImage, classifyImages, namesOrg, ICON_MAX_PX, COVER_MIN_WIDTH, COVER_MIN_BYTES };
