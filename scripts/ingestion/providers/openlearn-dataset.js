'use strict';
/**
 * OpenLearn dataset connector — metadata only.
 *
 * Source: the OpenLearn graph of The Open University's linked-data platform,
 * http://data.open.ac.uk/context/openlearn2, queried through https://data.open.ac.uk/sparql (POST;
 * a GET on the endpoint times out). The graph holds 936 course resources, typed OpenCourseware
 * (870) and OpenCourse (66), 1,017 type rows before de-duplication.
 *
 * Reuse: permitted, and it is a different grant from the course-content one. The dataset page
 * (https://data.open.ac.uk/datasets, read 2026-12-08) states for this graph: "License: Attribution
 * 3.0 Unported (CC BY 3.0)", and the platform's data-licence statement
 * (https://data.open.ac.uk/howto) reads "Unless otherwise specified the data under
 * https://data.open.ac.uk is licensed under a Creative Commons Attribution 3.0 Unported License."
 * Naming CC BY 3.0 on the dataset page is the specification that satisfies "unless otherwise
 * specified", so the grant covers these records, commercial reuse included, on three conditions:
 * credit, a link to the licence, and an indication of changes.
 *
 * What that grant does NOT reach: the teaching material on open.edu/openlearn, whose own terms make
 * CC BY-NC-SA the default, and the per-unit cc:license statements embedded in these records, which
 * describe the content and not the metadata. So this connector is metadata only. It carries no
 * description field — not the OU's description string, not a trimmed version of it — and no image
 * lifted from the site. Title, provider, platform, subject terms, canonical URL and provenance are
 * the whole row. `licenseScope` records "dataset metadata" on every row so a later change cannot
 * silently mix this CC BY 3.0 metadata with a CC BY-NC-SA content row.
 *
 * Fields the records do not state (language, level, duration, price, certificate) stay empty. The
 * dataset does not carry them, and a value we were not told is not ours to fill.
 *
 * isFree is the one value this connector states without the graph, and it states it from the
 * platform rather than from a guess: every OpenLearn course page carries "Free course" and a "Free
 * statement of participation on completion", and says the course can be started without signing up.
 * Read on 2026-12-11 at
 * https://www.open.edu/openlearn/education-development/exploring-innovative-assessment-methods/content-section-overview
 * . A site that makes every course free to study has no per-course price to vary, so the claim is
 * true on every row, and the platform that says it is named here so a later change has to argue
 * with the page instead of quietly flipping the field. It is a platform statement, not a record
 * field: the graph itself still states no price, and `price` and `certificate` stay empty.
 */

const { fetchWithRetry } = require('./lib/http');
const { plainText } = require('./lib/text');

const NAME = 'openlearn-dataset';
const PLATFORM = 'OpenLearn';
const PROVIDER = 'The Open University';
const ENDPOINT = 'https://data.open.ac.uk/sparql';
const DATASET_PAGE = 'https://data.open.ac.uk/datasets';
const GRAPH = 'http://data.open.ac.uk/context/openlearn2';
const LICENSE_NAME = 'CC BY 3.0';
const LICENSE_URL = 'https://creativecommons.org/licenses/by/3.0/';
const ATTRIBUTION = 'Metadata from the OpenLearn dataset, The Open University, CC BY 3.0';
const ATTRIBUTION_CHANGES = 'Field names and URLs normalised for this catalogue; no OpenLearn description, image or course material is republished.';

const TERMS = {
    reuse: 'permitted',
    licence: LICENSE_NAME,
    licenceUrl: LICENSE_URL,
    source: DATASET_PAGE,
    endpoint: ENDPOINT,
    graph: GRAPH,
    scope: 'dataset metadata',
    checkedAt: '2026-12-08',
    note: 'CC BY 3.0 on the OpenLearn dataset graph covers the records, commercial reuse included, with credit, a licence link and an indication of changes. It does not cover the course material on open.edu/openlearn, so this connector stores metadata only and never a description or an image.',
};

const REQUIRED_FIELDS = ['id', 'title', 'provider', 'platform', 'enrollmentUrl', 'source_url', 'license', 'licenseUrl', 'licenseScope'];

const TYPE_COURSEWARE = 'http://data.open.ac.uk/openlearn/ontology/OpenCourseware';
const TYPE_COURSE = 'http://data.open.ac.uk/openlearn/ontology/OpenCourse';

const QUERY = [
    'SELECT ?s ?type ?title ?url ?primaryTerm ?created ?modified',
    '       (GROUP_CONCAT(DISTINCT ?tag; separator="|") AS ?tags) WHERE {',
    `  GRAPH <${GRAPH}> {`,
    '    ?s a ?type .',
    `    FILTER(?type IN (<${TYPE_COURSEWARE}>, <${TYPE_COURSE}>))`,
    '    OPTIONAL { ?s <http://purl.org/dc/terms/title> ?title }',
    '    OPTIONAL { ?s <http://dbpedia.org/property/url> ?url }',
    '    OPTIONAL { ?s <http://data.open.ac.uk/openlearn/ontology/primaryTerm> ?primaryTerm }',
    '    OPTIONAL { ?s <http://data.open.ac.uk/openlearn/ontology/tag> ?tag }',
    '    OPTIONAL { ?s <http://purl.org/dc/terms/created> ?created }',
    '    OPTIONAL { ?s <http://purl.org/dc/terms/modified> ?modified }',
    '  }',
    '} GROUP BY ?s ?type ?title ?url ?primaryTerm ?created ?modified',
].join('\n');

// OpenLearn tags mix subject words with internal course codes ("E232_1", "MST209_3"); the codes are
// not subject matter, so they stay off the row.
const COURSE_CODE = /^[A-Z]{1,4}\d{2,4}_\d+$/;

let sweep = null;
let pathClaims = null;

function spec() {
    return {
        name: NAME,
        platform: PLATFORM,
        provider: PROVIDER,
        terms: TERMS,
        requiredFields: REQUIRED_FIELDS.slice(),
        produces: [
            'title', 'provider', 'platform', 'enrollmentUrl', 'source_url', 'topics', 'subject',
            'license', 'licenseUrl', 'licenseSource', 'licenseScope', 'attribution', 'attributionChanges',
            'isFree',
        ],
        // never produced, and never to be filled by anyone else on these rows
        omits: ['description', 'language', 'level', 'duration', 'certificate', 'thumbnail', 'rating', 'reviewsCount'],
        incremental: 'one SPARQL sweep per run',
    };
}

/** The canonical OpenLearn URL: https, no query string, no trailing slash. */
function canonicalUrl(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    let url;
    try {
        url = new URL(raw);
    } catch (err) {
        return '';
    }
    url.protocol = 'https:';
    url.search = '';
    url.hash = '';
    return url.toString().replace(/\/$/, '');
}

function cell(binding, key) {
    const entry = binding && binding[key];
    return entry && entry.value ? entry.value : '';
}

function tagsOf(binding) {
    const raw = cell(binding, 'tags');
    if (!raw) return [];
    const seen = [];
    for (const tag of raw.split('|')) {
        const value = plainText(tag);
        if (!value || COURSE_CODE.test(value) || seen.includes(value)) continue;
        seen.push(value);
    }
    return seen;
}

/** Every course record the graph holds, keyed by canonical OpenLearn URL. */
async function fetchSweep(options = {}) {
    const body = `query=${encodeURIComponent(QUERY)}`;
    const res = await fetchWithRetry(ENDPOINT, {
        method: 'POST',
        body,
        accept: 'application/sparql-results+json',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        attempts: options.attempts || 3,
        timeoutMs: options.timeoutMs || 60000,
        onRetry: options.onRetry,
    });
    if (res.status !== 200) throw new Error(`data.open.ac.uk SPARQL answered HTTP ${res.status}`);
    let payload;
    try {
        payload = JSON.parse(res.body);
    } catch (err) {
        throw new Error('data.open.ac.uk SPARQL returned something that is not JSON');
    }
    const bindings = (payload.results && payload.results.bindings) || [];
    const records = new Map();
    for (const binding of bindings) {
        const key = canonicalUrl(cell(binding, 'url'));
        if (!key || records.has(key)) continue;
        records.set(key, binding);
    }
    return records;
}

async function discover(options = {}) {
    sweep = await fetchSweep(options);
    pathClaims = null;
    return [...sweep.keys()].sort();
}

async function read(options = {}) {
    if (!sweep) { sweep = await fetchSweep(options); pathClaims = null; }
    const urls = options.urls || [];
    return urls.map((url) => {
        const key = canonicalUrl(url);
        if (sweep.has(key)) return { url: key, status: 'fetched', record: sweep.get(key) };
        return { url: key, status: 'error', error: 'record not in the dataset sweep' };
    });
}

/**
 * One SPARQL binding to one catalogue row. No description, no image, no language, level, duration,
 * price or certificate: the records do not state them and this connector does not guess.
 */
/**
 * The id a record's own url implies: the whole path, slugged, so two courses on the same site cannot
 * share one. A row stored under the old last-segment id is renamed, because that id names 867 courses.
 */
function slugOfPath(url) {
    let pathname = '';
    try {
        pathname = new URL(url).pathname;
    } catch {
        pathname = String(url || '');
    }
    return pathname.replace(/^\/+|\/+$/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase();
}

// How many records in this sweep claim each slugged path. Built once per sweep, so a record's id
// depends on its own url and on the sweep's contents, never on the order the records were read.
function claimsFor(slug) {
    if (!pathClaims) {
        pathClaims = new Map();
        for (const url of (sweep ? sweep.keys() : [])) {
            const key = slugOfPath(url);
            pathClaims.set(key, (pathClaims.get(key) || 0) + 1);
        }
    }
    return pathClaims.get(slug) || 0;
}

/**
 * The id a record's own url implies: the whole path, slugged, so two courses on the same site cannot
 * share one. A path that more than one record claims is not an identity on its own, so those rows
 * also carry the record's own identifier, taken from the dataset record's subject. Both parts come
 * from the source, so the same record gets the same id on every run.
 */
function idForCourse(sourceUrl, previous) {
    const slug = slugOfPath(sourceUrl);
    if (!slug) return `${NAME}-${encodeURIComponent(String(sourceUrl || ''))}`;
    const derived = claimsFor(slug) > 1 ? `${NAME}-${slug}-${recordToken(sourceUrl)}` : `${NAME}-${slug}`;
    const stored = previous && previous.id ? String(previous.id) : '';
    return stored && stored === derived ? stored : derived;
}

/**
 * The record's own identifier, as a short digest of the dataset subject. The path cannot be the
 * tiebreak: two records here differ only in where the slash falls ("social-care-social-work" and
 * "social-care/social-work"), which slugs to the same string. The subject is the one thing each
 * record states about itself and no other record shares, so the same record keeps the same id on
 * every run and two records cannot land on one.
 */
function recordToken(sourceUrl) {
    return require('crypto').createHash('sha1').update(String(sourceUrl || '')).digest('hex').slice(0, 8);
}

function transform(raw, context = {}) {
    const binding = (raw && raw.record) || null;
    if (!binding) throw new Error('record missing');
    const url = canonicalUrl(cell(binding, 'url'));
    if (!url) throw new Error('record has no OpenLearn url');
    const title = plainText(cell(binding, 'title'));
    const sourceUrl = cell(binding, 's');
    const previous = (context.existingByUrl && context.existingByUrl.get(url)) || null;
    const providerRecord = context.providerRecord || null;
    const primaryTerm = plainText(cell(binding, 'primaryTerm'));
    const topics = tagsOf(binding);

    const row = {
        // The id is the course's whole path, not its last segment. Every course on this site ends its
        // path the same way - ".../content-section-0" - so the last segment named 867 different rows
        // with one id, and a link, a provider's course list and a correction all pointed at all of
        // them. A stored row keeps the id it has only when that id is the one its own url implies.
        id: idForCourse(sourceUrl || url, previous),
        title,
        provider: PROVIDER,
        platform: PLATFORM,
        // the platform's own course pages say free, and the statement of participation is free:
        // see the page cited in the header. Not read from the graph, which states no price.
        isFree: true,
        enrollmentUrl: url,
        source_url: sourceUrl || url,
        description: '',
        skills: [],
        thumbnail: '',
        topics,
        region: providerRecord && providerRecord.country ? providerRecord.country : '',
        license: LICENSE_NAME,
        licenseUrl: LICENSE_URL,
        licenseSource: DATASET_PAGE,
        licenseScope: 'dataset metadata',
        attribution: ATTRIBUTION,
        attributionChanges: ATTRIBUTION_CHANGES,
    };
    if (primaryTerm) row.subject = primaryTerm;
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
    parse: { canonicalUrl, tagsOf, cell, QUERY, fetchSweep },
};
