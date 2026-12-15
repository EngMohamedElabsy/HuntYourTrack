'use strict';
/**
 * Did the page we read publish this picture?
 *
 * THE CASE THIS EXISTS FOR. course-universidad-mayor-a89161 carried
 * https://ik.imagekit.io/hsv87z7gq/qqpalace-santa.png as its card image: a gambling poster, on an
 * image CDN account belonging to nobody at the university, taken from the og:image of the poisoned
 * document the row's URL answered with on 13 December. Nothing asked whose picture it was.
 *
 * THE RULE. An og:image may become a card image only when it belongs to the page it was read from,
 * and it belongs to the page when one of these holds:
 *
 *   1. it is on the page's own site - the same registrable domain, so
 *      postgrados.umayor.cl and www.umayor.cl are one site;
 *   2. its address carries the page's domain - "i0.wp.com/www.umayor.cl/..." and Coursera's
 *      image proxy "d3njjcbhbojbot.cloudfront.net/api/utilities/v1/imageproxy/https://coursera..."
 *      both name the origin they are serving, which is a claim the page's own HTML can be checked
 *      against;
 *   3. it is on a CDN this page's domain is known to use, as recorded in
 *      database/registry/image-cdns.json.
 *
 * WHAT THE THIRD RULE IS AND IS NOT. It is a registry, not a list of CDN hostnames. A hostname list
 * would be worse than no rule here: ik.imagekit.io serves acefitness.org's images today, so
 * "ik.imagekit.io is an image CDN" would have let the gambling poster through, and 4,982 of the
 * catalogue's 8,365 images are on a CDN rather than on the provider's own host (s3.amazonaws.com
 * 2,133, d3njjcbhbojbot.cloudfront.net 2,082, prod-discovery.edx-cdn.org 685), so a rule that
 * refused every CDN would blank six pictures in ten. The registry answers the narrower question the
 * rule needs: for which page domains is this host a known CDN. Its entries were read off the
 * catalogue - each one is a host that at least one page in it published as its own og:image - and
 * each names the page domains it was seen serving, so a person can read the list and check it.
 *
 * WHAT IT CANNOT DO, said here rather than discovered later. A CDN's per-tenant account id is not
 * verifiable from the address: ik.imagekit.io/02fmeo4exvw/... is acefitness.org's account and
 * ik.imagekit.io/hsv87z7gq/... was the poster's. The registry records the host against the page
 * domains it was seen for, so an image on a registered host passes for those pages and no others.
 * A hijacked page that publishes a stranger's picture from a host its provider is already known to
 * use is the residual case, and it is narrower than the one that shipped.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const REGISTRY_FILE = path.join(ROOT, 'database', 'registry', 'image-cdns.json');

/** Hosts under a two-part country suffix keep three labels: "ac.uk", "com.br", "edu.au". */
const SECOND_LEVEL = new Set(['co', 'com', 'ac', 'edu', 'gov', 'org', 'net', 'go', 'or', 'ne']);

function hostOf(url) {
    try {
        return new URL(String(url || '').trim()).hostname.toLowerCase().replace(/^www\./, '');
    } catch (err) {
        return '';
    }
}

function registrableDomain(host) {
    const parts = String(host || '').toLowerCase().replace(/^www\./, '').split('.').filter(Boolean);
    if (parts.length <= 2) return parts.join('.');
    const [second, last] = parts.slice(-2);
    if (SECOND_LEVEL.has(second) && last.length === 2) return parts.slice(-3).join('.');
    return parts.slice(-2).join('.');
}

/** The first label of a page's registrable domain: "umayor" for postgrados.umayor.cl. */
function siteLabel(url) {
    const domain = registrableDomain(hostOf(url));
    return domain ? domain.split('.')[0] : '';
}

/** The registry as a Map of image host -> Set of page domains it is known to serve. */
function loadCdnRegistry(file = REGISTRY_FILE) {
    const out = new Map();
    let parsed;
    try {
        parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
        return out;
    }
    for (const [host, entry] of Object.entries(parsed.hosts || {})) {
        const serves = Array.isArray(entry) ? entry : (entry && entry.serves) || [];
        out.set(String(host).toLowerCase(), new Set(serves.map((domain) => String(domain).toLowerCase())));
    }
    return out;
}

/**
 * Does this image belong to this page?
 *
 * @param {string} imageUrl the og:image (or any candidate card image) as the page published it
 * @param {string} pageUrl the page it was read from, after redirects
 * @param {{registry?: Map<string, Set<string>>}} [options] pass a loaded registry to avoid re-reading it
 * @returns {{ok: boolean, reason: string}}
 */
function imageBelongsToPage(imageUrl, pageUrl, options = {}) {
    const image = String(imageUrl || '').trim();
    const page = String(pageUrl || '').trim();
    if (!/^https?:\/\//i.test(image)) return { ok: false, reason: 'the image address is not an absolute http(s) url' };
    if (!/^https?:\/\//i.test(page)) return { ok: false, reason: 'the page address is not an absolute http(s) url' };

    const imageHost = hostOf(image);
    const pageDomain = registrableDomain(hostOf(page));
    if (!imageHost || !pageDomain) return { ok: false, reason: 'one of the two addresses has no host' };

    if (registrableDomain(imageHost) === pageDomain) {
        return { ok: true, reason: `the image is on the page's own site (${imageHost})` };
    }

    /* The address names the origin it serves. The page's own domain label has to be at least four
     * characters for this to mean anything: "co" and "go" appear inside half the addresses on the
     * web, so a short label would turn this rule into a pass for everything. */
    const label = siteLabel(page);
    const address = `${imageHost}${(() => { try { return new URL(image).pathname; } catch (err) { return ''; } })()}`.toLowerCase();
    if (label.length >= 4 && address.includes(label)) {
        return { ok: true, reason: `the image address names ${label} (${imageHost})` };
    }

    const registry = options.registry || loadCdnRegistry(options.registryFile);
    const serves = registry.get(imageHost);
    if (serves && (serves.has(pageDomain) || serves.has(`*.${pageDomain}`) || serves.has(siteLabel(page)))) {
        return { ok: true, reason: `the image is on ${imageHost}, a CDN recorded for ${pageDomain}` };
    }
    if (serves && serves.has('*')) {
        return { ok: true, reason: `the image is on ${imageHost}, a CDN recorded as shared` };
    }

    return {
        ok: false,
        reason: `the image is on ${imageHost}, which is neither ${pageDomain} nor a CDN recorded for it`,
    };
}

module.exports = {
    imageBelongsToPage,
    loadCdnRegistry,
    registrableDomain,
    siteLabel,
    hostOf,
    REGISTRY_FILE,
};
