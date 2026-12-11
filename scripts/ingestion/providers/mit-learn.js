'use strict';
/**
 * MIT Learn connector (MIT OpenCourseWare courses).
 *
 * Source: https://api.learn.mit.edu/api/v1/courses/ — keyless JSON, 100 records a page, 2,996
 * records of which 2,587 are platform `ocw`. One sweep of the API is the whole catalogue, so there
 * is no per-course page fetch and nothing to resume: the run report says how many records the API
 * returned and how many rows survived validation.
 *
 * Reuse: permitted. OCW publishes course material under CC BY-NC-SA 4.0 (https://ocw.mit.edu/terms/,
 * read 2026-12-08): attribution, non-commercial, share-alike. The API states `license_cc: true` on
 * these records, and each row carries the licence and the course URL it was read from so the
 * attribution can be printed on the card and the details page. A record the API does not mark as
 * CC-licensed gets no licence value, because a licence we were not told is not ours to claim.
 */

const { fetchWithRetry } = require('./lib/http');
const { plainText } = require('./lib/text');
const VERIFIED_PAGES = require('./mit-verified-pages.json');

const NAME = 'mit-learn';
const PLATFORM = 'MIT OpenCourseWare';
const PROVIDER = 'Massachusetts Institute of Technology';
const API = 'https://api.learn.mit.edu/api/v1/courses/';
const PAGE_SIZE = 100;
const LICENSE_NAME = 'CC BY-NC-SA 4.0';
const LICENSE_URL = 'https://creativecommons.org/licenses/by-nc-sa/4.0/';

const TERMS = {
    reuse: 'permitted',
    licence: LICENSE_NAME,
    licenceUrl: LICENSE_URL,
    source: 'https://ocw.mit.edu/terms/',
    api: 'https://api.learn.mit.edu/api/v1/courses/',
    checkedAt: '2026-12-08',
    note: 'CC BY-NC-SA 4.0: reuse with attribution, non-commercial, share-alike. Attribution is printed on the card and the details page.',
};

const REQUIRED_FIELDS = ['id', 'title', 'provider', 'platform', 'enrollmentUrl', 'description', 'source_url'];

const LANGUAGES = {
    en: 'English', 'en-gb': 'English', 'en-us': 'English', es: 'Spanish', fr: 'French', de: 'German',
    pt: 'Portuguese', ru: 'Russian', zh: 'Chinese', ja: 'Japanese', ko: 'Korean', hi: 'Hindi',
    ar: 'Arabic', it: 'Italian', nl: 'Dutch', tr: 'Turkish', pl: 'Polish',
};

// filled by discover() so read() does not page the API twice in one run
let sweep = null;

function spec() {
    return {
        name: NAME,
        platform: PLATFORM,
        provider: PROVIDER,
        terms: TERMS,
        // the name of the credential this connector needs, never its value. Both public APIs
        // today need none, and saying so here is what keeps the export honest.
        secret_ref: '',
        requiredFields: REQUIRED_FIELDS.slice(),
        produces: [
            'title', 'provider', 'platform', 'level', 'isFree', 'certificate', 'language', 'enrollmentUrl',
            'description', 'region', 'thumbnail', 'source_url', 'courseNumber', 'asTaughtIn', 'topics',
            'license', 'licenseUrl',
        ],
        incremental: 'one API sweep per run',
    };
}

function canonicalUrl(value) {
    const url = String(value || '').trim();
    if (!url) return '';
    return url.endsWith('/') ? url : `${url}/`;
}

function levelText(level) {
    const names = (Array.isArray(level) ? level : []).map((entry) => plainText(entry && entry.name)).filter(Boolean);
    const seen = [];
    for (const name of names) if (!seen.includes(name)) seen.push(name);
    return seen.join(' & ');
}

function languageText(value) {
    const raw = Array.isArray(value) ? value[0] : value;
    const code = typeof raw === 'string' ? raw.trim().toLowerCase() : (raw && raw.code ? String(raw.code).toLowerCase() : '');
    if (!code) return '';
    return LANGUAGES[code] || plainText(code);
}

/** Every OCW record the API holds, keyed by course URL. */
async function fetchSweep(options = {}) {
    const records = new Map();
    let offset = 0;
    for (;;) {
        const url = `${API}?limit=${PAGE_SIZE}&offset=${offset}`;
        const res = await fetchWithRetry(url, {
            accept: 'application/json',
            attempts: options.attempts || 3,
            timeoutMs: options.timeoutMs,
            onRetry: options.onRetry,
        });
        if (res.status !== 200) throw new Error(`MIT Learn API answered HTTP ${res.status} at offset ${offset}`);
        let page;
        try {
            page = JSON.parse(res.body);
        } catch (err) {
            throw new Error(`MIT Learn API returned something that is not JSON at offset ${offset}`);
        }
        for (const record of page.results || []) {
            if (!record || (record.platform || {}).code !== 'ocw') continue;
            const key = canonicalUrl(record.url);
            if (key) records.set(key, record);
        }
        if (!page.next) break;
        offset += PAGE_SIZE;
    }
    return records;
}

async function discover(options = {}) {
    sweep = await fetchSweep(options);
    return [...sweep.keys()].sort();
}

async function read(options = {}) {
    if (!sweep) sweep = await fetchSweep(options);
    const urls = options.urls || [];
    return urls.map((url) => {
        const key = canonicalUrl(url);
        if (sweep.has(key)) return { url: key, status: 'fetched', record: sweep.get(key) };
        return { url: key, status: 'error', error: 'record not in the API sweep' };
    });
}

/**
 * The page a reader can open for one row, from the checked list beside this file.
 *
 * An entry is a claim about one row, not a mapping for the provider: the API is where these rows
 * come from, but a JSON endpoint is not a page, so a row whose page has been opened and checked
 * cites that page. The claim can go stale - a course page can 404 or move - so an entry whose last
 * check was not 200 gives nothing back and the row keeps the feed URL rather than citing a page
 * that may be gone. `node scripts/verify/mit-verified-pages.js` rewrites those statuses.
 */
function pageFor(manifest, id) {
    const entry = manifest && manifest.entries ? manifest.entries[id] : null;
    if (!entry || entry.status !== 200 || !entry.source_url) return '';
    return entry.source_url;
}

/**
 * One API record to one catalogue row. A field the record does not state is left off the row, so
 * the merge keeps whatever the catalogue already held for it instead of blanking it.
 */
function transform(raw, context = {}) {
    const record = (raw && raw.record) || null;
    if (!record) throw new Error('record missing');
    const url = canonicalUrl(record.url);
    if (!url) throw new Error('record has no course url');
    const title = plainText(record.title);
    const description = plainText(record.description || record.full_description || '');
    const run = (Array.isArray(record.runs) ? record.runs[0] : null) || {};
    const previous = (context.existingByUrl && context.existingByUrl.get(url)) || null;
    const providerRecord = context.providerRecord || null;
    const numbers = (record.course && Array.isArray(record.course.course_numbers)) ? record.course.course_numbers : [];

    const row = {
        id: (previous && previous.id) || `${NAME}-${record.id}`,
        title,
        provider: PROVIDER,
        platform: PLATFORM,
        enrollmentUrl: url,
        description,
        skills: [],
        thumbnail: record.image && record.image.url ? plainText(record.image.url) : '',
        source_url: `${API}${record.id}/`,
        topics: Array.isArray(record.ocw_topics) ? record.ocw_topics.map((topic) => plainText(topic)).filter(Boolean) : [],
        region: providerRecord && providerRecord.country ? providerRecord.country : '',
        isFree: record.free === true ? true : '',
    };
    // The API states a certificate type on every record: {code: 'none', name: 'No Certificate'}
    // where the course grants none. Writing "" for that invented a key the source never
    // published, and the shipped copy - which follows the record's own key list - has no such
    // key, so the two copies disagreed on course-eng-civil-01. A row carries the field only
    // when the source grants a certificate; a course that grants none carries no key, exactly
    // like the 944 rows whose source key list never mentioned it.
    const certificateName = record.certification && record.certification_type
        && record.certification_type.code !== 'none' && record.certification_type.name
        ? plainText(record.certification_type.name)
        : '';
    if (certificateName) row.certificate = certificateName;
    const level = levelText(run.level);
    if (level) row.level = level;
    const language = languageText(record.languages || run.languages);
    if (language) row.language = language;
    if (numbers.length && numbers[0] && numbers[0].value) row.courseNumber = plainText(numbers[0].value);
    if (run.semester && run.year) row.asTaughtIn = `${plainText(run.semester)} ${plainText(String(run.year))}`;
    if (record.license_cc === true) {
        row.license = LICENSE_NAME;
        row.licenseUrl = LICENSE_URL;
        row.licenseSource = TERMS.source;
    }
    // A row with a checked page cites it and keeps the feed it was read from; every other row stays
    // on the feed URL exactly as before. Unverified rows do not move.
    const page = pageFor(VERIFIED_PAGES, row.id);
    if (page) {
        row.feedUrl = `${API}${record.id}/`;
        row.source_url = page;
    }
    return row;
}

module.exports = {
    name: NAME,
    platform: PLATFORM,
    provider: PROVIDER,
    terms: TERMS,
    requiredFields: REQUIRED_FIELDS,
    spec,
    discover,
    read,
    transform,
    // exported for the recorded-response test
    parse: { canonicalUrl, levelText, languageText, fetchSweep, pageFor },
};
