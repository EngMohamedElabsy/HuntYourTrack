'use strict';
/**
 * OpenLearn (The Open University) connector.
 *
 * Source: the linked-data catalogue at https://data.open.ac.uk, over its SPARQL endpoint. The course
 * resources are typed `OpenCourseware` (870) and `OpenCourse` (66); each carries a title, a
 * description, a locator on open.edu, a large image and its subject terms. One query returns the
 * whole catalogue, so there is nothing to page and nothing to resume.
 *
 * Reuse — what the sources actually say, read 2026-12-08:
 *   - data.open.ac.uk says its data are "in most cases" under an open licence and names none for the
 *     dataset, so the dataset gives no licence to quote.
 *   - The OpenLearn terms (https://www.open.edu/openlearn/about-openlearn/terms-and-conditions) say
 *     that free courses the OU owns are licensed "Attribution-Non-Commercial-Share-Alike" unless
 *     otherwise stated, and that items it does not own are marked on the item.
 *   - The RDF states a licence on the article and unit resources (CC BY-NC-SA 2.0 UK), and states
 *     none at all on the 936 course resources this connector reads.
 *
 * So this connector does not write a licence onto a row: the per-item record does not state one, and
 * a site-wide default is not the item's statement. `licenseBasis` records where the default comes
 * from, and the details page shows it as a note rather than as the item's licence.
 */

const { fetchWithRetry } = require('./lib/http');
const { plainText } = require('./lib/text');

const NAME = 'openlearn';
const PLATFORM = 'OpenLearn';
const PROVIDER = 'The Open University';
const ENDPOINT = 'https://data.open.ac.uk/sparql';
const ONTOLOGY = 'http://data.open.ac.uk/openlearn/ontology/';
const LOCATOR = 'http://www.w3.org/TR/2010/WD-mediaont-10-20100608/locator';

const TERMS = {
    reuse: 'permitted-with-conditions',
    licence: 'CC BY-NC-SA (OpenLearn default for free courses)',
    licenceUrl: 'https://www.open.edu/openlearn/about-openlearn/terms-and-conditions',
    source: 'https://www.open.edu/openlearn/about-openlearn/terms-and-conditions',
    dataSource: 'https://data.open.ac.uk',
    checkedAt: '2026-12-08',
    note: 'OpenLearn terms: free courses the OU owns are CC BY-NC-SA unless otherwise stated. The RDF states no licence on the course resources, so the row carries the basis, not a licence claim.',
};

const REQUIRED_FIELDS = ['id', 'title', 'provider', 'platform', 'enrollmentUrl', 'description', 'source_url'];

const QUERY = `PREFIX dct: <http://purl.org/dc/terms/>
SELECT ?s ?title ?description ?locator ?image ?primary ?secondary WHERE {
  VALUES ?type { <${ONTOLOGY}OpenCourseware> <${ONTOLOGY}OpenCourse> }
  ?s a ?type ;
     dct:title ?title ;
     dct:description ?description ;
     <${LOCATOR}> ?locator .
  OPTIONAL { ?s <${ONTOLOGY}imageLarge> ?image }
  OPTIONAL { ?s <${ONTOLOGY}primaryTerm> ?primary }
  OPTIONAL { ?s <${ONTOLOGY}secondaryTerm> ?secondary }
}`;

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
            'title', 'provider', 'platform', 'enrollmentUrl', 'description', 'region', 'thumbnail',
            'source_url', 'topics', 'licenseBasis', 'licenseBasisUrl',
        ],
        incremental: 'one SPARQL query per run',
    };
}

function canonicalUrl(value) {
    const url = String(value || '').trim();
    return url.replace(/#.*$/, '');
}

/** Every OpenLearn course resource, keyed by its open.edu locator. */
async function fetchSweep(options = {}) {
    const body = new URLSearchParams({ query: QUERY }).toString();
    const res = await fetchWithRetry(`${ENDPOINT}?${body}`, {
        accept: 'application/sparql-results+json',
        attempts: options.attempts || 3,
        timeoutMs: options.timeoutMs || 60000,
        onRetry: options.onRetry,
    });
    if (res.status !== 200) throw new Error(`data.open.ac.uk SPARQL answered HTTP ${res.status}`);
    let parsed;
    try {
        parsed = JSON.parse(res.body);
    } catch (err) {
        throw new Error('data.open.ac.uk SPARQL returned something that is not JSON');
    }
    const bindings = (parsed.results && parsed.results.bindings) || [];
    const records = new Map();
    for (const binding of bindings) {
        const value = (name) => (binding[name] && binding[name].value ? binding[name].value : '');
        const locator = canonicalUrl(value('locator'));
        if (!locator) continue;
        const entry = records.get(locator) || {
            uri: value('s'),
            title: value('title'),
            description: '',
            locator,
            image: '',
            primary: '',
            secondary: [],
        };
        const description = value('description');
        if (description.length > entry.description.length) entry.description = description;
        if (!entry.image) entry.image = value('image');
        if (!entry.primary) entry.primary = value('primary');
        const secondary = value('secondary');
        if (secondary && !entry.secondary.includes(secondary)) entry.secondary.push(secondary);
        records.set(locator, entry);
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
        return { url: key, status: 'error', error: 'record not in the SPARQL result' };
    });
}

function transform(raw, context = {}) {
    const record = (raw && raw.record) || null;
    if (!record) throw new Error('record missing');
    const url = canonicalUrl(record.locator);
    if (!url) throw new Error('record has no locator');
    const previous = (context.existingByUrl && context.existingByUrl.get(url)) || null;
    const providerRecord = context.providerRecord || null;
    const topics = [record.primary, ...(record.secondary || [])].map((topic) => plainText(topic)).filter(Boolean);
    const row = {
        id: (previous && previous.id) || `${NAME}-${url.replace(/^https?:\/\/(www\.)?open\.edu\/openlearn\//, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 80)}`,
        title: plainText(record.title),
        provider: PROVIDER,
        platform: PLATFORM,
        enrollmentUrl: url,
        description: plainText(record.description),
        skills: [],
        thumbnail: plainText(record.image),
        source_url: record.uri || url,
        topics: [...new Set(topics)],
        region: providerRecord && providerRecord.country ? providerRecord.country : '',
        licenseBasis: TERMS.licence,
        licenseBasisUrl: TERMS.licenceUrl,
    };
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
    parse: { canonicalUrl, QUERY },
};
