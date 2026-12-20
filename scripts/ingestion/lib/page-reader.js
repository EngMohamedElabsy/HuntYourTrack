'use strict';
/**
 * Page reader — reads a page as a document instead of as a byte string.
 *
 * Why it exists: the ingest reads a page with `https.get` and pulls one thing out of it, the
 * og:image (scripts/ingestion/reverse-api-ingestion.js, fetchUrl and extractOgImage). Everything
 * else the page says — its title, its company, where the job is, the date it was posted, the
 * description, the images it actually shows — is thrown away, and a page that renders in the
 * browser and ships an empty shell to a plain fetch yields nothing at all.
 *
 * Two tiers, and the cheap one runs first:
 *   1. http    — CheerioCrawler. No browser. Reads the served HTML.
 *   2. browser — PlaywrightCrawler. Only for the pages tier 1 marks unreadable: no schema.org
 *                JobPosting and less than MIN_TEXT_CHARS of text after the markup is stripped.
 * Measured on 30 live posting pages across 9 ATS hosts, tier 1 produced the same 18 structured
 * records and the same images as tier 2 at 3.2 s against 37.9 s for the same 30 pages, and tier 2
 * was needed on 2 of them (apply.workable.com). Tiering is not a fallback of last resort here, it
 * is the shape the evidence asks for.
 *
 * What a record carries: the same {status, finalUrl, body, error} shape fetchUrl returns, so it can
 * stand in for it at a call site unchanged, plus what the page says (title, description, text,
 * images with their alt text, and the schema.org JobPosting when the page publishes one).
 *
 * What it deliberately does not do: understand an image. It reports the image, its address, its alt
 * text and its size. Knowing what the picture shows is a vision model, a separate layer, and a
 * captioner is not part of this module.
 */

const { classifyImages } = require('./image-roles');

const HTML_HEAD_CHARS = 30000; // enough for <head> and the title, which the soft-404 rule reads
const TEXT_CHARS = 20000;
const MIN_TEXT_CHARS = 500;
/* A refusal is not a page that needs a browser. Measured on a 60-page sweep of one board that had
 * just answered 200 to 200 pages: the board started answering 403 to everything, and escalating
 * each one into a headless browser spent 100 s and 49 browser launches to come back with the same
 * 403 and 17 dead sessions. A browser does not undo a rate limit, so a refusal stops at the tier
 * that received it and the record says it was refused rather than unreadable. */
const REFUSAL_STATUS = new Set([401, 403, 429, 451, 503]);

/** Resolve a possibly relative address against the page it was found on. */
function absoluteUrl(src, base) {
    if (!src) return '';
    try {
        return new URL(String(src).trim(), base).toString();
    } catch {
        return '';
    }
}

/** The first candidate from a srcset, or '' when there is none. */
function fromSrcset(srcset) {
    if (!srcset) return '';
    const first = String(srcset).split(',')[0] || '';
    return first.trim().split(/\s+/)[0] || '';
}

/**
 * Walk parsed JSON-LD for a schema.org JobPosting, including one nested in @graph.
 * Returns the object or null; a page that publishes nothing gets null, never a guess.
 */
function findJobPosting(value, depth = 0) {
    if (!value || depth > 4) return null;
    if (Array.isArray(value)) {
        for (const item of value) {
            const found = findJobPosting(item, depth + 1);
            if (found) return found;
        }
        return null;
    }
    if (typeof value !== 'object') return null;
    const type = value['@type'];
    const types = Array.isArray(type) ? type : [type];
    if (types.some(t => String(t || '').toLowerCase() === 'jobposting')) return value;
    if (value['@graph']) return findJobPosting(value['@graph'], depth + 1);
    return null;
}

const LANDMARKS = ['main', 'article', 'header', 'footer', 'nav', 'aside'];

/** The nearest landmark an image sits inside, so a header banner can be told from a page picture. */
function regionOf(node) {
    let region = '';
    node.parents().each((_, parent) => {
        if (region) return;
        const tag = String(parent.tagName || '').toLowerCase();
        if (LANDMARKS.includes(tag)) region = tag;
    });
    return region;
}

function textOf(value) {
    if (value === null || value === undefined) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'number') return String(value);
    if (Array.isArray(value)) return value.map(textOf).filter(Boolean).join('; ');
    if (typeof value === 'object') {
        if (value.name) return textOf(value.name);
        const address = value.address;
        if (address) {
            const parts = [address.addressLocality, address.addressRegion, address.addressCountry]
                .map(a => (typeof a === 'object' && a ? a.name || a['@value'] : a))
                .filter(Boolean);
            if (parts.length) return parts.join(', ');
        }
        if (value['@value']) return textOf(value['@value']);
    }
    return '';
}

/** The employer's own logo as the page's schema.org block states it, or '' when it states none. */
function logoOf(organization) {
    const logo = organization && organization.logo;
    if (!logo) return '';
    const first = Array.isArray(logo) ? logo[0] : logo;
    if (typeof first === 'string') return first;
    if (first && typeof first === 'object') return String(first.url || first.contentUrl || first['@id'] || '');
    return '';
}

function salaryOf(baseSalary) {
    if (!baseSalary) return '';
    const value = baseSalary.value || baseSalary;
    const amount = value && (value.value !== undefined ? value.value : value.minValue);
    const code = baseSalary.currency || (value && value.currency) || '';
    const currency = code ? ` ${code}` : '';
    if (amount === undefined || amount === null || amount === '') return '';
    const unit = value && value.unitText ? ` / ${value.unitText}` : '';
    return `${amount}${currency}${unit}`.trim();
}

/**
 * Read one page's HTML into a record. Pure: no network, no browser, no globals.
 * Everything it returns is stated by the page; nothing is filled in from a default.
 */
function parsePage(html, url, options = {}) {
    const { load } = require('cheerio');
    const source = String(html || '');
    const $ = load(source);

    const jobPosting = (() => {
        let found = null;
        $('script[type="application/ld+json"]').each((_, el) => {
            if (found) return;
            try {
                found = findJobPosting(JSON.parse($(el).contents().text()));
            } catch {
                // a malformed block is not a reason to drop the page
            }
        });
        return found;
    })();

    const ogImage = (() => {
        const raw = $('meta[property="og:image"]').attr('content')
            || $('meta[name="twitter:image"]').attr('content')
            || '';
        return absoluteUrl(raw, url);
    })();

    const images = [];
    const seen = new Set();
    $('img').each((_, el) => {
        const node = $(el);
        const raw = node.attr('src') || node.attr('data-src') || node.attr('data-original')
            || fromSrcset(node.attr('srcset'));
        const src = absoluteUrl(raw, url);
        if (!src || src.startsWith('data:') || seen.has(src)) return;
        seen.add(src);
        images.push({
            src,
            alt: (node.attr('alt') || '').trim(),
            width: Number(node.attr('width')) || 0,
            height: Number(node.attr('height')) || 0,
            // Where on the page the image sat, nearest landmark first: a cover is chosen from main
            // content, and a banner or a logo in the header is not a picture of the posting.
            region: regionOf(node)
        });
    });
    // The page's own order is kept. An og:image the markup does not repeat is added at the end,
    // labelled, rather than pushed to the front: the record says where it came from.
    if (ogImage && !seen.has(ogImage)) {
        images.push({ src: ogImage, alt: '', width: 0, height: 0, from: 'og:image' });
    }

    /* What each image is. The page names its own organisation in three places (schema.org
       hiringOrganization, og:site_name) and the caller names the row's company; together they are
       what tells the employer's mark from the board's. */
    const orgNames = Array.from(new Set([
        ...(options.orgNames || []),
        jobPosting ? textOf(jobPosting.hiringOrganization) : '',
        $('meta[property="og:site_name"]').attr('content') || ''
    ].map((name) => String(name || '').trim()).filter(Boolean)));
    const classified = classifyImages(images, { orgNames });
    const employerMark = classified.images.find((image) => image.role === 'logo') || null;

    $('script, style, noscript, template').remove();
    const main = $('main').length ? $('main') : ($('article').length ? $('article') : $('body'));
    const text = main.text().replace(/\s+/g, ' ').trim().slice(0, TEXT_CHARS);

    const title = textOf(jobPosting && jobPosting.title) || $('title').first().text().trim()
        || $('h1').first().text().trim();
    const description = ($('meta[name="description"]').attr('content') || '').trim();

    return {
        url,
        title,
        description,
        ogImage,
        text,
        textChars: text.length,
        images: classified.images,
        imagesWithAlt: classified.images.filter(i => i.alt).length,
        // one count per role, so a record says what the page's images are and not only how many
        imageRoles: classified.roles,
        // the employer's own mark when the page publishes one, with the rule that found it
        employerMark: employerMark ? { src: employerMark.src, alt: employerMark.alt, rule: employerMark.rule } : null,
        jobPosting: jobPosting
            ? {
                title: textOf(jobPosting.title),
                company: textOf(jobPosting.hiringOrganization),
                location: textOf(jobPosting.jobLocation),
                employmentType: textOf(jobPosting.employmentType),
                datePosted: textOf(jobPosting.datePosted),
                validThrough: textOf(jobPosting.validThrough),
                salary: salaryOf(jobPosting.baseSalary),
                // the employer's own mark, when the page's structured data carries one
                organizationLogo: logoOf(jobPosting.hiringOrganization),
                descriptionChars: textOf(jobPosting.description).replace(/<[^>]+>/g, ' ').trim().length
            }
            : null,
        // No structured record and nothing readable: this page needs the browser tier.
        needsBrowser: !jobPosting && text.length < MIN_TEXT_CHARS,
        // the server refused the request rather than serving a page we could not read
        refused: false
    };
}

/** Field counts over a set of records, so a run can say what it filled rather than that it ran. */
function summarise(records) {
    const list = Array.from(records || []);
    const filled = (pick) => list.filter(r => {
        const value = pick(r);
        return value !== undefined && value !== null && String(value).trim() !== '';
    }).length;
    return {
        pages: list.length,
        ok: list.filter(r => r.status === 200).length,
        errors: list.filter(r => r.status !== 200).length,
        readByHttp: list.filter(r => r.tier === 'http').length,
        readByBrowser: list.filter(r => r.tier === 'browser').length,
        needsBrowser: list.filter(r => r.needsBrowser).length,
        withJobPosting: list.filter(r => r.jobPosting).length,
        title: filled(r => r.title),
        company: filled(r => r.jobPosting && r.jobPosting.company),
        location: filled(r => r.jobPosting && r.jobPosting.location),
        employmentType: filled(r => r.jobPosting && r.jobPosting.employmentType),
        datePosted: filled(r => r.jobPosting && r.jobPosting.datePosted),
        salary: filled(r => r.jobPosting && r.jobPosting.salary),
        description: filled(r => (r.textChars || 0) >= 200),
        ogImage: filled(r => r.ogImage),
        images: list.reduce((total, r) => total + (r.images || []).length, 0),
        imagesWithAlt: list.reduce((total, r) => total + (r.imagesWithAlt || 0), 0),
        pagesWithImages: list.filter(r => (r.images || []).length > 0).length,
        // pages the server refused: blocked, not empty, and not a reason to start a browser
        refused: list.filter(r => r.refused).length,
        // what the images are, summed over the pages: the count that says a page's pictures are
        // marks and banners rather than photographs of the posting
        employerMark: list.filter(r => r.employerMark).length,
        roles: list.reduce((total, r) => {
            for (const [role, count] of Object.entries(r.imageRoles || {})) total[role] = (total[role] || 0) + count;
            return total;
        }, {})
    };
}

/**
 * Record a refusal on the record, and stop it being sent to the browser tier.
 * Exported so the rule can be pinned by a test rather than only by a live block.
 */
function settleRefusal(record, status) {
    if (REFUSAL_STATUS.has(Number(status))) {
        record.needsBrowser = false;
        record.refused = true;
    }
    return record;
}

/**
 * Read a list of pages, cheap tier first.
 *
 * @param {string[]} urls
 * @param {{browser?: 'auto'|'never'|'always', concurrency?: number, retries?: number}} [options]
 * @returns {Promise<Map<string, object>>} one record per requested URL, keyed by the URL asked for
 */
async function readPages(urls, options = {}) {
    // Crawlee keeps its queue and statistics in ./storage by default, and a nightly ingest has
    // nothing to resume: the reader's output is the JSON the caller writes. The switch is an env
    // var, set before the package is loaded, because that is where crawlee reads it.
    if (process.env.CRAWLEE_PERSIST_STORAGE === undefined) process.env.CRAWLEE_PERSIST_STORAGE = 'false';
    const { CheerioCrawler, PlaywrightCrawler } = require('crawlee');
    const browser = options.browser || 'auto';
    const concurrency = Math.max(1, Number(options.concurrency) || 4);
    const retries = Number.isFinite(options.retries) ? Number(options.retries) : 2;
    const wanted = Array.from(new Set((urls || []).filter(Boolean)));
    /* the row's own company, when the caller has one, so an alt text that names the employer can be
       told from one that names the job board. Keyed by the URL asked for. */
    const orgNamesFor = (url) => {
        const source = options.orgNames;
        if (!source) return [];
        if (typeof source.get === 'function') return source.get(url) || [];
        return source[url] || [];
    };
    const records = new Map();
    if (!wanted.length) return records;

    const handle = ({ html, url, status, finalUrl, tier }) => {
        const parsed = settleRefusal(parsePage(html, finalUrl || url, { orgNames: orgNamesFor(url) }), status);
        records.set(url, {
            ...parsed,
            url,
            finalUrl: finalUrl || url,
            status,
            tier,
            body: String(html || '').slice(0, HTML_HEAD_CHARS),
            error: ''
        });
    };

    if (browser !== 'always') {
        const httpCrawler = new CheerioCrawler({
            maxConcurrency: concurrency,
            // A board that rate-limits (greenhouse answers 406 to a burst) is paced from here rather
            // than from a sleep between runs: one request a second is a reader, not a scrape.
            ...(options.maxRequestsPerMinute ? { maxRequestsPerMinute: options.maxRequestsPerMinute } : {}),
            maxRequestRetries: retries,
            requestHandlerTimeoutSecs: 30,
            async requestHandler({ request, response, body }) {
                handle({
                    html: body ? body.toString() : '',
                    url: request.url,
                    // crawlee hands the http tier an undici response (.status) and the browser tier a
                    // playwright response (.status()); read whichever is there, never assume one.
                    status: response.statusCode || response.status || 0,
                    finalUrl: response.url || request.url,
                    tier: 'http'
                });
            },
            async failedRequestHandler({ request }, error) {
                records.set(request.url, {
                    ...parsePage('', request.url),
                    url: request.url,
                    finalUrl: request.url,
                    status: 0,
                    tier: 'http',
                    body: '',
                    error: (error && error.message) || 'request failed'
                });
            }
        });
        await httpCrawler.run(wanted);
    }

    const needsBrowser = browser === 'always'
        ? wanted
        : browser === 'never'
            ? []
            : wanted.filter(u => {
                const record = records.get(u);
                return !record || record.needsBrowser;
            });

    if (needsBrowser.length) {
        const browserCrawler = new PlaywrightCrawler({
            maxConcurrency: Math.min(concurrency, 2),
            maxRequestRetries: retries,
            requestHandlerTimeoutSecs: 45,
            launchContext: { launchOptions: { headless: true } },
            async requestHandler({ request, response, page }) {
                handle({
                    html: await page.content(),
                    url: request.url,
                    status: response ? response.status() : 200,
                    finalUrl: page.url() || request.url,
                    tier: 'browser'
                });
            },
            async failedRequestHandler({ request }, error) {
                const previous = records.get(request.url);
                if (previous && previous.status === 200) return; // the http tier already answered
                records.set(request.url, {
                    ...parsePage('', request.url),
                    url: request.url,
                    finalUrl: request.url,
                    status: 0,
                    tier: 'browser',
                    body: '',
                    error: (error && error.message) || 'request failed'
                });
            }
        });
        await browserCrawler.run(needsBrowser);
    }

    return records;
}

/**
 * Does the page still show the posting the row claims?
 *
 * The row's own sentence says a page answered; this says whether the page that answered is the
 * posting, by looking for the row's title and the row's company in what the page says. It is a
 * text test on purpose: a schema.org JobPosting is used when the page publishes one, but a board
 * that publishes none (greenhouse does not) still has to be checkable.
 */
function plain(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function postingIdentity(record, row) {
    const role = plain(row && row.title);
    const company = plain(row && row.company);
    const page = plain([(record && record.title) || '', (record && record.text) || ''].join(' '));
    return {
        showsRole: Boolean(role) && page.includes(role),
        showsCompany: Boolean(company) && page.includes(company),
        basis: record && record.jobPosting ? 'schema.org JobPosting and the page text' : 'the page text'
    };
}

module.exports = {
    parsePage,
    postingIdentity,
    settleRefusal,
    readPages,
    summarise,
    findJobPosting,
    MIN_TEXT_CHARS
};
