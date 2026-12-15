'use strict';
/*
 * A card's image has to come from the page the card is about.
 *
 * The failure this exists to stop sits on the same row as the spam description: course
 * course-universidad-mayor-a89161 pointed its card at
 * https://ik.imagekit.io/hsv87z7gq/qqpalace-santa.png, a QQPALACE gambling poster, because the
 * page read that returned spam text also returned a spam og:image and the harvester believed it.
 * Every text field on that row could have been clean and the card would still have shown a
 * stranger's poster.
 *
 * The rule is belonging, not unfamiliarity. A great many legitimate cards are served from a host
 * that is not the page's own: a provider's S3 bucket, a brandfolder, a sanity or contentful CDN, a
 * Coursera cloudfront. Those hosts belong to the page because the page is built on them, and a
 * check that asks "is this host familiar" strips them. So an image belongs when at least one of
 * these holds:
 *
 *   family     its registrable domain is the page's, or a subdomain of it
 *   provider   the same host serves two or more rows of the same provider (that provider's CDN)
 *   platform   the same host serves two or more providers, and it is a shared asset host
 *   tenant     on a shared asset host, the account in the first path segment serves two or more
 *              rows (a real site's asset library, not a one-off)
 *   identity   the image URL shares a long token with the page URL or the provider's name
 *
 * An image that belongs is left alone. An image that does not belong is DROPPED when the page it
 * came from failed the text guard in no-foreign-text.js - that page was not about the row, so
 * nothing on it belongs to the row - and otherwise REPORTED for review, because a provider's
 * one-off CDN is legitimate and indistinguishable from a stranger's until a person looks.
 *
 * Dropping means the card falls back to its track placeholder, which is the mechanism
 * scripts/build/check-card-images.js already uses for a URL that does not answer.
 *
 * A zero here is not a dead check. On the tree this landed against, the report is dropped 0,
 * review 7 - dropped 0 because the purge commit removed both card-image entries for that row before
 * this ran. A later reader who sees "0 dropped" should read it as "the purge got there first", not
 * as "the rule found nothing wrong". The drop path fires only on a page whose text guard fails, and
 * the shipped data holds no such page today; the seven in review are a provider's own CDN used once,
 * which is legitimate and indistinguishable from a stranger's until a person looks.
 *
 *   node scripts/ci/no-foreign-image.js            # report
 *   node scripts/ci/no-foreign-image.js --json     # machine-readable
 *   node scripts/ci/no-foreign-image.js --strict   # exit 1 when an image is dropped
 */

const fs = require('fs');
const path = require('path');
const { judge } = require('./no-foreign-text');

const ROOT = path.join(__dirname, '..', '..');
const DATA = path.join(ROOT, 'frontend', 'data');
const read = (file) => JSON.parse(fs.readFileSync(path.join(DATA, file), 'utf8'));

// Shared asset hosts: one hostname, many independent accounts. The account is the first path
// segment, so it is the unit that has to be used more than once to count as belonging.
const SHARED_ASSET_HOSTS = [
    'ik.imagekit.io', 'res.cloudinary.com', 'images.ctfassets.net', 'cdn.sanity.io',
    'cdn.brandfolder.io', 'cdn.bfldr.com', 'widen.net', 'i0.wp.com', 'static.wixstatic.com',
    'framerusercontent.com', 'cdn.prod.website-files.com', 's3.amazonaws.com', 's3-us-west-2.amazonaws.com',
];
// Hosts that serve a whole platform's images to every provider on it.
const PLATFORM_HOSTS = [
    'd3njjcbhbojbot.cloudfront.net', 'prod-discovery.edx-cdn.org', 'img.youtube.com', 'i3.ytimg.com',
    'img.youtube.com', 'embed-ssl.wistia.com', 'gstatic.com', 'ugc.futurelearn.com',
];

const hostOf = (url) => {
    const match = /^https?:\/\/([^/?#]+)/i.exec(String(url || ''));
    return match ? match[1].toLowerCase().replace(/^www\./, '').replace(/:\d+$/, '') : '';
};
const registrable = (host) => {
    const parts = String(host || '').split('.');
    return parts.length >= 2 ? parts.slice(-2).join('.') : host;
};
const tenantOf = (url) => {
    const host = hostOf(url);
    if (!SHARED_ASSET_HOSTS.some((shared) => host === shared || host.endsWith('.' + shared))) return host;
    const rest = String(url || '').replace(/^https?:\/\/[^/]+\/?/i, '');
    const first = rest.split(/[/?#]/)[0];
    return first ? `${host}/${first}` : host;
};
const IDENTITY_STOP = new Set(['http', 'https', 'www', 'com', 'html', 'index', 'courses', 'course', 'programs',
    'program', 'edu', 'org', 'net', 'the', 'and', 'images', 'image', 'media', 'assets', 'uploads', 'static',
    'content', 'files', 'file', 'default', 'wp-content', 'sites']);
const tokensOf = (text) => new Set((String(text || '').toLowerCase().match(/[a-z0-9]{4,}/g) || []).filter((token) => !IDENTITY_STOP.has(token)));

/**
 * Whether an image belongs to the page it was read from, and why.
 * `usage` carries the counts the judgement needs, computed once by `index()`.
 */
function belongs({ image, page, provider }, usage) {
    if (!image) return { belongs: true, why: 'no image' };
    const imageHost = hostOf(image);
    const pageHost = hostOf(page);
    if (!imageHost) return { belongs: true, why: 'no host' };
    if (pageHost && (registrable(imageHost) === registrable(pageHost) || imageHost.endsWith('.' + registrable(pageHost)))) {
        return { belongs: true, why: 'family' };
    }
    if (usage.providerHost.get(`${provider}\u0000${imageHost}`) >= 2) return { belongs: true, why: 'provider' };
    // A shared asset host is judged by its tenant, never by how many providers it serves: imagekit
    // serves a great many sites, and one of them is the spam page.
    const sharedAssetHost = SHARED_ASSET_HOSTS.some((shared) => imageHost === shared || imageHost.endsWith('.' + shared));
    if (sharedAssetHost) {
        if (usage.tenant.get(tenantOf(image)) >= 2) return { belongs: true, why: 'tenant' };
    } else if (PLATFORM_HOSTS.includes(imageHost) || usage.hostProviders.get(imageHost)?.size >= 2) {
        return { belongs: true, why: 'platform' };
    }
    const shared = [...tokensOf(image)].filter((token) => tokensOf(page).has(token) || tokensOf(provider).has(token));
    if (shared.length) return { belongs: true, why: `identity:${shared[0]}` };
    return { belongs: false, why: 'no relationship to the page' };
}

function index(entries) {
    const providerHost = new Map();
    const tenant = new Map();
    const hostProviders = new Map();
    for (const entry of entries) {
        const imageHost = hostOf(entry.image);
        const key = `${entry.provider}\u0000${imageHost}`;
        providerHost.set(key, (providerHost.get(key) || 0) + 1);
        const tenantKey = tenantOf(entry.image);
        tenant.set(tenantKey, (tenant.get(tenantKey) || 0) + 1);
        if (!hostProviders.has(imageHost)) hostProviders.set(imageHost, new Set());
        hostProviders.get(imageHost).add(entry.provider);
    }
    return { providerHost, tenant, hostProviders };
}

function entriesFromShipped() {
    const images = read('card-images.json');
    const courses = new Map(read('courses-catalog.json').map((row) => [row.id, row]));
    const opportunities = new Map(read('opportunities.json').map((row) => [row.id, row]));
    const out = [];
    for (const [key, value] of Object.entries(images)) {
        if (!value || value.kind !== 'source' || !value.url) continue;
        const id = key.includes(':') ? key.split(':')[1] : key;
        const course = courses.get(id);
        const opportunity = opportunities.get(id);
        const row = course || opportunity || {};
        out.push({
            key,
            id,
            provider: row.provider || row.orgName || '',
            page: row.enrollmentUrl || row.source_url || row.applyUrl || '',
            image: value.url,
            title: row.title || '',
            text: row.description || row.desc || '',
            declared: row.language || '',
            country: row.region || '',
        });
    }
    return out;
}

function main() {
    const json = process.argv.includes('--json');
    const strict = process.argv.includes('--strict');
    const entries = entriesFromShipped();
    const usage = index(entries);
    const dropped = [];
    const review = [];
    let passed = 0;
    for (const entry of entries) {
        const verdict = belongs(entry, usage);
        if (verdict.belongs) { passed += 1; continue; }
        const text = judge({ title: entry.title, text: entry.text, declared: entry.declared, country: entry.country });
        if (text.verdict === 'fail') dropped.push({ ...entry, why: verdict.why, because: text.detail });
        else review.push({ ...entry, why: verdict.why });
    }
    const summary = { images: entries.length, passed, dropped: dropped.length, review: review.length };
    if (json) {
        console.log(JSON.stringify({ summary, dropped, review }, null, 2));
    } else {
        for (const hit of dropped) console.log(`DROP ${hit.key}: ${hit.why} - the page failed the text guard (${hit.because})`);
        for (const hit of review) console.log(`REVIEW ${hit.key}: ${hit.why} - ${hit.provider} ${hit.image}`);
        console.log(JSON.stringify(summary));
    }
    if (strict && dropped.length) process.exit(1);
}

if (require.main === module) main();

module.exports = { belongs, index, tenantOf, hostOf };
