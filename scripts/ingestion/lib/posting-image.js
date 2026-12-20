'use strict';
/**
 * Which picture a posting page publishes about itself, and what kind of picture it is.
 *
 * WHY THIS EXISTS. Every card in the jobs and internships boards draws a plate: the jobs file has
 * never carried a picture field at all, and the build's job loop writes tier 2 for every row. The
 * card was not saying "this posting has no picture"; nothing had looked.
 *
 * WHAT THE LOOKING FOUND, measured 2026-12-20 on 163 live posting pages across the seven boards
 * the jobs file ships (scripts/ingestion/harvest-posting-images.js --sample, 25 per board) plus 25
 * internship pages:
 *
 *   - not one page published a poster: no picture of the posting, the team or the workplace in the
 *     page's main content. The count is zero on every board.
 *   - almost every page publishes the employer's own mark as its og:image, and the board decides
 *     which shape that is: greenhouse and lever serve the employer's logo file; smartrecruiters a
 *     300x300 social logo; workable a 600x600 "We're hiring" card; ashby either an org-theme-logo
 *     or a wider org-theme-social card; recruitee a 1280-1920px careers banner.
 *   - two boards publish one image for every posting they list, whoever the employer is: amazon's
 *     atoz og image and workable's facebook-preview. Those are the board's own furniture and are
 *     refused here, because a card showing them would show the board's brand on the employer's
 *     posting, and 19 identical cards is worse than a plate.
 *
 * So the picture a posting has is the employer's mark or the employer's banner, never a poster, and
 * the record says which of the two it is so the card can render it as a mark or as a picture rather
 * than guessing. A page that publishes neither keeps its plate, and that is the honest answer for
 * it rather than a substitute image.
 *
 * The decision is made from what the page states (its og:image, its schema.org hiringOrganization
 * logo, an image whose alt text names the employer) and from the pixels the file actually is
 * (width and height, measured by the caller). Every verdict carries the rule that made it, so a
 * wrong picture can be traced to a rule instead of to a guess.
 */

const { imageBelongsToPage } = require('./image-source');

/* A mark smaller than this is an icon or a favicon, not something a card can draw at 380px. */
const MIN_MARK_PX = 96;
/* Wide and big enough to be a banner rather than a mark. A wordmark can be wide (Lever's logos run
 * 4000x1388); what separates the two on these boards is the aspect ratio, not the words in it. */
const BANNER_ASPECT = 1.6;
const BANNER_MIN_WIDTH = 600;

/**
 * Pictures a board makes for itself, measured rather than guessed.
 *
 * A board that publishes one template for every employer on it is not publishing the employer's
 * picture, whatever the file is called. Each entry here was read off the live pages on 2026-12-20 and
 * looked at: workable's six sampled accounts all published the same "We're hiring" card, differing
 * only in tint, and amazon's every posting published the same careers artwork. Neither is a mark of
 * the employer, and a card showing one shows the board.
 */
const BOARD_FURNITURE = [
    { host: 'workablehr.s3.amazonaws.com', path: '/uploads/account/open_graph_logo/', why: "workable's own We're hiring template, the same card for every account with only the tint changed" },
    { host: 'www.workable.com', path: '/assets/facebook-preview.png', why: "workable's own social card" },
    { host: 'atoz.amazon', path: '/assets/', why: "amazon's careers artwork, the same file on every posting it lists" }
];

/** Is this file the board's own, rather than anything to do with this employer? */
function isBoardFurniture(url) {
    const value = String(url || '');
    if (!/^https?:\/\//i.test(value)) return null;
    const host = hostOf(value);
    let pathname = '';
    try { pathname = new URL(value).pathname; } catch (err) { return null; }
    for (const entry of BOARD_FURNITURE) {
        if (host === entry.host && pathname.startsWith(entry.path)) return entry;
    }
    return null;
}

/* Page furniture that is never the employer's picture, whatever its size says. */
const FURNITURE = /(fav-?icon|sprite|\/pixel|1x1|spacer|placeholder|facebook-preview|blank\.(png|gif))/i;

function hostOf(url) {
    try { return new URL(String(url || '')).hostname.toLowerCase(); } catch (err) { return ''; }
}

/** Is this address an image the card could paint at all? */
function isUsableAddress(url) {
    return /^https?:\/\//i.test(String(url || '')) && !FURNITURE.test(String(url));
}

/** The declared or measured pixels of a candidate, whichever the caller has. */
function sizeOf(candidate, sizes) {
    const measured = sizes && sizes.get ? sizes.get(candidate.src) : null;
    const width = Number((measured && measured.width) || candidate.width) || 0;
    const height = Number((measured && measured.height) || candidate.height) || 0;
    return { width, height, bytes: Number((measured && measured.bytes) || 0), type: (measured && measured.type) || '' };
}

/**
 * Mark or banner, from the pixels. With no size at all the answer is '' - unmeasured - because a
 * guess here decides whether the card crops the picture or centres it.
 */
function kindOf(size) {
    const { width, height } = size;
    if (!width || !height) return '';
    if (width < MIN_MARK_PX || height < MIN_MARK_PX / 4) return '';
    if (width / height >= BANNER_ASPECT && width >= BANNER_MIN_WIDTH) return 'banner';
    return 'logo';
}

/** The candidates a page offers, in the order the page itself puts them. */
function candidatesOf(record) {
    const out = [];
    const seen = new Set();
    const push = (src, from, extra = {}) => {
        const value = String(src || '').trim();
        if (!value || seen.has(value)) return;
        seen.add(value);
        out.push({ src: value, from, ...extra });
    };
    if (record && record.ogImage) push(record.ogImage, 'og:image');
    const posting = (record && record.jobPosting) || null;
    if (posting && posting.organizationLogo) push(posting.organizationLogo, 'schema.org hiringOrganization logo');
    for (const image of (record && record.images) || []) {
        if (image.role !== 'logo') continue;
        push(image.src, 'img', { width: image.width, height: image.height, alt: image.alt });
    }
    return out;
}

/**
 * The first candidate on the page that could be the posting's picture at all: an address, on the
 * page's own site or a CDN recorded for it, that is not page furniture. This is the answer that
 * needs no network, so a caller can learn *which* file to measure before it fetches it.
 *
 * @returns {{url:string, from:string, rule:string}|null}
 */
function pickPostingCandidate(record, options = {}) {
    const pageUrl = String(options.pageUrl || (record && (record.finalUrl || record.url)) || '').trim();
    if (!pageUrl) return null;
    for (const candidate of candidatesOf(record)) {
        if (!isUsableAddress(candidate.src)) continue;
        if (isBoardFurniture(candidate.src)) continue;
        const belongs = imageBelongsToPage(candidate.src, pageUrl, { registry: options.registry });
        if (!belongs.ok) continue;
        return { url: candidate.src, from: candidate.from, rule: `${candidate.from}; ${belongs.reason}` };
    }
    return null;
}

/**
 * The picture for one posting page, and what kind of picture it is.
 *
 * With no measured pixels the kind is '' and the rule says so: the caller is expected to have
 * measured the file (the harvest does), and an unmeasured picture is not guessed into a banner.
 *
 * @param {object} record a page-reader record
 * @param {{pageUrl?: string, sizes?: Map<string, {width:number,height:number,bytes:number,type:string}>,
 *          registry?: Map<string, Set<string>>}} [options]
 *   sizes: the measured pixels of each candidate the caller has probed
 * @returns {{url:string, kind:'logo'|'banner'|'', rule:string, width:number, height:number, bytes:number, type:string, from:string}|null}
 */
function choosePostingImage(record, options = {}) {
    const candidate = pickPostingCandidate(record, options);
    if (!candidate) return null;
    const size = sizeOf({ src: candidate.url }, options.sizes);
    const kind = kindOf(size);
    const measured = size.width && size.height;
    return {
        url: candidate.url,
        kind,
        rule: `${candidate.rule}; ${measured
            ? `${size.width}x${size.height} measured, ` + (kind === 'banner' ? `at least ${BANNER_ASPECT} wide` : `below the ${BANNER_ASPECT} banner ratio`)
            : 'the file could not be measured, so it is recorded without a kind'}`,
        width: size.width,
        height: size.height,
        bytes: size.bytes,
        type: size.type,
        from: candidate.from
    };
}

/**
 * A picture the board publishes for every employer is the board's, not this posting's.
 *
 * The caller hands in every chosen picture from a run, keyed by url, with the company each was found
 * on; a url that turns up under two or more companies is the board's own furniture and is dropped.
 * This is the same test the build makes across the shipped rows, so a run cannot let one through.
 *
 * @param {Array<{url:string, company:string}>} chosen
 * @returns {Map<string, number>} url -> how many distinct companies published it
 */
function boardGenericUrls(chosen) {
    const companies = new Map();
    for (const item of chosen || []) {
        if (!item || !item.url) continue;
        if (!companies.has(item.url)) companies.set(item.url, new Set());
        companies.get(item.url).add(String(item.company || '').toLowerCase());
    }
    const out = new Map();
    for (const [url, set] of companies) if (set.size > 1) out.set(url, set.size);
    return out;
}

module.exports = {
    choosePostingImage,
    isBoardFurniture,
    pickPostingCandidate,
    boardGenericUrls,
    isUsableAddress,
    kindOf,
    candidatesOf,
    MIN_MARK_PX,
    BANNER_ASPECT,
    BANNER_MIN_WIDTH,
    hostOf
};
