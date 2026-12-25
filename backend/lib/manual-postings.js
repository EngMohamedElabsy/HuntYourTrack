'use strict';
/*
 * A course, internship or job an administrator adds by hand.
 *
 * Why this exists: some providers will never be reachable from a collector. For those, the only
 * lawful card is one we write from facts we read on the provider's own page - a title, who runs
 * it, the language, the level, the subject and the link out - and never their description, their
 * image or a scrape of their catalogue. The Egypt research found no platform that grants a
 * republication licence, so the manual card is a first-class shape here, not an empty state of a
 * form that expects a collector's row.
 *
 * Two rules hold this module together:
 *
 * 1. Same normalisation, same gate. A manual job goes through the jobs ingestion's own makeRow(),
 *    a manual course through the same field set the catalogue uses, and every row is then checked
 *    by the rules in scripts/ci/manual-checks.js - the ones the build guard applies to the
 *    catalogue plus the provenance a typed row needs. There is no path here that skips them.
 * 2. It never writes a collected file. Manual rows live in frontend/data/manual-postings.json and
 *    the pages read that file beside the collected data. counts.json is built from the collected
 *    files alone, so a manual row can never pad a count or hide a collector regression.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { plainText } = require('../../scripts/ingestion/providers/lib/text');
const { validateRecord, inventedFields } = require('../../scripts/ingestion/providers/lib/validate');
const { fetchOnce } = require('../../scripts/ingestion/providers/lib/http');
const jobRows = require('../../scripts/ingestion/ats-jobs-ingestion');
const rules = require('../../scripts/ci/manual-checks');

const ROOT = path.join(__dirname, '..', '..');

const KINDS = rules.KINDS;
const REGIONS = rules.REGIONS;

const LEVELS = ['Beginner', 'Intermediate', 'Advanced', 'All levels'];
const PROVIDER_TYPES = rules.PROVIDER_TYPES;
const FREE = ['free', 'paid', ''];

function manualPath(root) {
    return path.join(root || ROOT, 'frontend', 'data', 'manual-postings.json');
}

function today(now) {
    return new Date(now === undefined ? Date.now() : now).toISOString().slice(0, 10);
}

/**
 * The manual file, read once.
 *
 * A missing file is an empty list only when the caller is about to create it, which is the admin
 * write path. Anything that reads it to produce output passes { required: true } and gets a
 * failure instead, because an empty list and a corrupt file must never look the same to a guard.
 */
function readDoc(root, options) {
    const required = Boolean(options && options.required);
    const file = manualPath(root);
    let text;
    try {
        text = fs.readFileSync(file, 'utf-8');
    } catch (err) {
        if (err.code === 'ENOENT' && !required) return { generated: today(), rows: [] };
        const why = err.code === 'ENOENT' ? 'the file is not there' : `the file could not be read (${err.code || err.message})`;
        throw new Error(`[manual-postings] ${why}: ${file}`);
    }
    let doc;
    try {
        doc = JSON.parse(text);
    } catch (err) {
        throw new Error(`[manual-postings] the file is not valid JSON (${err.message}): ${file}`);
    }
    if (!doc || !Array.isArray(doc.rows)) {
        throw new Error(`[manual-postings] the file has no rows array: ${file}`);
    }
    return doc;
}

function writeDoc(root, doc) {
    const file = manualPath(root);
    const body = `${JSON.stringify(doc, null, 2)}\n`;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, body, 'utf-8');
    fs.renameSync(tmp, file);
    return file;
}

/** The id follows the link, so editing a title or a location does not break the row's address. */
/**
 * What makes a row that row: the provider and the title, both already on it. A link is not an
 * identity - a provider can publish several courses on one page, and keying on the link would fold
 * them into one card.
 */
function identityKey(entry) {
    const norm = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    return `${norm(entry.provider)}|${norm(entry.title)}`;
}

function idFor(kind, value) {
    const raw = String(value || '').trim();
    // A url is normalised before it is hashed; an identity key (provider and title) is hashed as
    // it stands, because normalising a url would eat a name's punctuation.
    const seed = `${kind}\n${/^https?:\/\//i.test(raw) ? rules.canonicalUrl(raw) : raw}`;
    return `manual-${kind}-${crypto.createHash('sha1').update(seed).digest('hex').slice(0, 10)}`;
}

function urlProblem(url) {
    const text = String(url || '').trim();
    if (!text) return 'a URL is required: a card whose link does not resolve is not a posting';
    let parsed;
    try {
        parsed = new URL(text);
    } catch (err) {
        return `"${text}" is not a full URL (it needs http:// or https://)`;
    }
    if (!/^https?:$/.test(parsed.protocol)) return 'the URL has to be http or https';
    const host = parsed.hostname;
    const isIpv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
    if (!isIpv4 && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host)) return `"${host}" is not a host name`;
    return '';
}

/**
 * Read the form's values into one entry, before anything is fetched or written. Nothing here is
 * defaulted: a field the administrator left empty stays empty.
 */
function normaliseEntry(input) {
    const source = input && typeof input === 'object' ? input : {};
    const errors = [];
    const kind = String(source.kind || '').trim();
    if (!KINDS.includes(kind)) errors.push(`kind must be one of ${KINDS.join(', ')}`);

    const title = plainText(source.title);
    // a provider row is named, not titled: the name is the provider field below
    if (kind !== 'provider' && title.length < 3) errors.push('a title is required');

    const provider = plainText(source.provider);
    if (provider.length < 2) {
        errors.push(kind === 'provider' ? 'the provider name is required' : 'a provider is required: the organisation that runs it');
    }

    const providerType = plainText(source.providerType);
    if (kind === 'provider' && !PROVIDER_TYPES.includes(providerType)) {
        errors.push(`a provider type is required: one of ${PROVIDER_TYPES.join(', ')}`);
    }

    const problem = urlProblem(source.url);
    if (problem) errors.push(problem);

    const factsReadFrom = plainText(source.factsReadFrom) || String(source.url || '').trim();
    if (factsReadFrom && urlProblem(factsReadFrom)) {
        errors.push(`the page the facts were read from is not a usable URL: ${urlProblem(factsReadFrom)}`);
    }

    const level = plainText(source.level);
    if (level && !LEVELS.includes(level)) errors.push(`level must be one of ${LEVELS.join(', ')} or empty`);

    const free = String(source.free || '').trim().toLowerCase();
    if (free && !FREE.includes(free)) errors.push('free must be "free", "paid" or empty');

    const region = plainText(source.region);
    if (region && !REGIONS.includes(region)) errors.push(`region must be one of ${REGIONS.join(', ')} or empty`);

    const description = plainText(source.description);
    if (description.length > 600) errors.push('the description is capped at 600 characters: this is a card we write, not a page we copy');

    return {
        ok: errors.length === 0,
        errors,
        entry: {
            kind,
            title,
            provider,
            url: String(source.url || '').trim(),
            factsReadFrom,
            location: plainText(source.location),
            employmentType: plainText(source.employmentType),
            salary: plainText(source.salary),
            postedDate: plainText(source.postedDate),
            deadline: plainText(source.deadline),
            description,
            region,
            level,
            language: plainText(source.language),
            track: plainText(source.track),
            faculty: plainText(source.faculty),
            platform: plainText(source.platform),
            free,
            oppType: plainText(source.oppType) || 'internship',
            providerType,
            note: plainText(source.note),
        },
    };
}

/* Where the provider registry says a provider is.
 *
 * A typed course row names a world region at most (the form asks for one), never a country, and a
 * course with no country is a course no country filter can find: 457 hand-added Egyptian rows sat
 * under "Global" on the courses page while the landing panel said Egypt 21. The registry already
 * holds the answer for every provider it lists, so the row carries that answer and records that it
 * came from there rather than from the page the administrator read.
 */
const registryCountryCache = {};
let registryCountryLoaded = false;
function normName(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
function providerRegistryCountry(name, root) {
    const key = normName(name);
    if (!key) return '';
    if (!registryCountryLoaded) {
        registryCountryLoaded = true;
        try {
            const file = path.join(root || ROOT, 'frontend', 'data', 'providers.json');
            const rows = JSON.parse(fs.readFileSync(file, 'utf-8'));
            for (const row of rows) {
                if (!row || !row.country) continue;
                const k = normName(row.name);
                if (k && !registryCountryCache[k]) registryCountryCache[k] = String(row.country).trim();
            }
        } catch (err) {
            /* no registry on disk: the row keeps no country rather than a guess */
        }
    }
    return registryCountryCache[key] || '';
}

/**
 * The country a course row should carry: the one a person typed if there is one, else the
 * provider registry's, else nothing. `source` says which, so a reader can tell them apart.
 */
function courseCountry(entry, root) {
    const typed = String((entry && entry.country) || '').trim();
    if (typed) return { country: typed, source: 'admin' };
    const fromRegistry = providerRegistryCountry(entry && entry.provider, root);
    return fromRegistry ? { country: fromRegistry, source: 'provider-registry' } : { country: '', source: '' };
}

function makeCourseRow(entry, ctx) {
    const place = courseCountry(entry, ctx && ctx.root);
    return {
        id: idFor('course', identityKey(entry)),
        kind: 'course',
        title: entry.title,
        provider: entry.provider,
        platform: entry.platform,
        track: entry.track,
        faculty: entry.faculty,
        duration: '',
        level: entry.level,
        isFree: entry.free === 'free' ? true : (entry.free === 'paid' ? false : ''),
        certificate: '',
        rating: '',
        reviewsCount: '',
        language: entry.language,
        // The card links to the course's own address. When the site bounces an anonymous visitor to
        // a login or enrolment gate, the address that answered is recorded in verification, but the
        // row keeps the course URL: linking every MaharaTech card to one login page would also make
        // the rows duplicates of each other.
        enrollmentUrl: /(?:^|\/)(?:login|enrol)(?:\/|$|\?)/i.test(String(ctx.finalUrl || '')) ? entry.url : ctx.finalUrl,
        skills: [],
        // A course card we write carries no provider prose. That is the licence rule, not a gap.
        description: '',
        region: entry.region,
        // a country filter needs a country; region above is the world region the form asks for
        country: place.country,
        countrySource: place.source,
        startDate: '',
        endDate: '',
        enrolledCount: '',
        thumbnail: '',
        verifiedAt: '',
        source_url: entry.factsReadFrom,
        source: 'manual',
        manual: (ctx && ctx.manual) || null,
        verification: (ctx && ctx.verification) || null,
    };
}

function makeInternshipRow(entry, ctx) {
    const track = entry.track || 'computing';
    return {
        id: idFor('internship', identityKey(entry)),
        kind: 'internship',
        title: entry.title,
        orgName: entry.provider,
        orgLogoText: '',
        type: entry.oppType,
        discipline: track,
        facultyTrack: track,
        targetFaculty: String(track).replace(/-/g, ' '),
        desc: entry.description,
        deadline: jobRows.isoDate(entry.deadline),
        applyUrl: ctx.finalUrl,
        stipend: entry.salary,
        term: '',
        location: entry.location,
        skills: jobRows.skillsFromText(`${entry.title} ${entry.description}`),
        skills_source: 'text',
        region: entry.region,
        language: entry.language,
        startDate: '',
        endDate: jobRows.isoDate(entry.deadline),
        applicantsCount: '',
        imageUrl: '',
        thumbnail: '',
        verifiedAt: '',
        source: 'manual',
        manual: ctx.manual,
        verification: ctx.verification,
    };
}

function makeJobRow(entry, ctx) {
    // The collector's own row builder: same text cleaning, same skill rule, same country read.
    const row = jobRows.makeRow({
        title: entry.title,
        company: entry.provider,
        location: entry.location,
        employment_type: entry.employmentType,
        salary_range: entry.salary,
        posted_date: entry.postedDate,
        description: entry.description,
        apply_url: ctx.finalUrl,
        source: 'manual',
        landed_url: ctx.finalUrl,
    });
    return Object.assign({}, row, {
        id: idFor('job', identityKey(entry)),
        kind: 'job',
        source: 'manual',
        verification: `${ctx.verification.note} HTTP ${ctx.verification.status} on ${ctx.verification.checkedAt}`,
        checked: ctx.verification,
        manual: ctx.manual,
    });
}

let keywordsLoaded = false;
/* The skill vocabulary the collector uses, read once. A posting that names no skill gets none. */
function ensureKeywords() {
    if (keywordsLoaded) return;
    try {
        jobRows.loadKeywords();
        keywordsLoaded = true;
    } catch (err) {
        /* no vocabulary file: skills stay empty rather than guessed */
    }
}

/**
 * A provider record, in the shape frontend/data/providers.json uses. The counts it carries are the
 * catalogue's own (no courses collected for it yet), and coverage_source says the row came from a
 * person, not from a connector.
 */
function makeProviderRow(entry, ctx) {
    return {
        id: idFor('provider', entry.url),
        kind: 'provider',
        name: entry.provider,
        slug: textSlug(entry.provider),
        type: entry.providerType,
        country: entry.country,
        region: entry.region,
        website: (ctx && ctx.finalUrl) || entry.url || '',
        logo_url: '',
        localLogo: '',
        has_courses: false,
        course_count: 0,
        site_reachable: true,
        status: 'active',
        registry_rank: '',
        coverage_source: 'manual',
        source: 'manual',
        manual: ctx.manual,
        verification: ctx.verification,
    };
}

function textSlug(value) {
    return String(value || '')
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/&/g, ' and ')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80) || 'provider';
}

function buildRow(entry, ctx) {
    if (entry.kind === 'provider') return makeProviderRow(entry, ctx);
    if (entry.kind !== 'course') ensureKeywords();
    if (entry.kind === 'course') return makeCourseRow(entry, ctx);
    if (entry.kind === 'internship') return makeInternshipRow(entry, ctx);
    return makeJobRow(entry, ctx);
}

/** The same gate the catalogue passes, applied to one typed row. */
function validateRow(row) {
    const errors = [];
    const required = row.kind === 'provider' ? ['provider', 'url'] : ['title', 'provider', 'url'];
    const gate = validateRecord(
        { title: row.title, provider: rules.providerOf(row), url: rules.urlOf(row) },
        required
    );
    if (!gate.ok) errors.push(`missing: ${gate.missing.join(', ')}`);

    const invented = inventedFields(row);
    if (invented.length) errors.push(`the source never states ${invented.join(', ')}, so the row cannot carry it`);

    for (const field of rules.NEVER_FILLED[row.kind]) {
        if (rules.hasValue(row[field])) errors.push(`${field} must stay empty on a manual row`);
    }
    if (rules.hasValue(row.region) && !REGIONS.includes(row.region)) errors.push(`"${row.region}" is not a region a provider record carries`);
    if (row.source !== 'manual') errors.push('the row must be marked source "manual"');
    if (!row.manual || !row.manual.addedBy || !row.manual.addedAt) errors.push('the row must record who added it and when');
    if (!row.manual || !row.manual.factsReadFrom) errors.push('the row must record which page its facts were read from');
    if (!Number.isFinite(rules.linkStatus(row))) errors.push('the row must record the HTTP status of its link');
    return errors;
}

const SOFT_404 = /(page not found|404 not found|not found \(404\)|this page (?:does not|doesn't) exist|no longer available|job (?:is )?no longer)/i;

/**
 * Ask the page itself. A manual row is only accepted when its link answers, and the final URL
 * after redirects is what the card opens.
 */
async function checkUrl(url, options = {}) {
    const checkedAt = today(options.now);
    try {
        const res = await fetchOnce(url, {
            timeoutMs: options.timeoutMs || 15000,
            attempts: 1,
            headers: { 'cache-control': 'no-cache' },
        });
        const status = Number(res.status);
        const finalUrl = res.finalUrl || url;
        const title = (String(res.body || '').match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
        if (status < 200 || status >= 400) {
            return { ok: false, status, finalUrl, checkedAt, reason: `HTTP ${status}` };
        }
        if (SOFT_404.test(title)) {
            return { ok: false, status, finalUrl, checkedAt, reason: `the page says "${plainText(title).slice(0, 80)}"` };
        }
        return { ok: true, status, finalUrl, checkedAt, note: 'link opened by hand', reason: '', pageTitle: plainText(title) };
    } catch (err) {
        return { ok: false, status: 0, finalUrl: url, checkedAt, reason: err.message, };
    }
}

/**
 * Add or replace one row. Returns the errors rather than throwing, so the admin screen can print
 * exactly what the guard would have printed.
 */
async function save(root, input, options = {}) {
    const now = options.now === undefined ? Date.now() : options.now;
    const actor = plainText(options.actor || input && input.actor || '');
    if (!actor) return { ok: false, errors: ['say who is adding this row: a manual row names its author'] };

    const normalised = normaliseEntry(input);
    if (!normalised.ok) return { ok: false, errors: normalised.errors };
    const entry = normalised.entry;

    // The link is always opened. A row is only accepted once its page has answered.
    const check = await checkUrl(entry.url, { now });
    if (!check.ok) {
        return { ok: false, errors: [`the URL does not resolve: ${check.reason}`], check };
    }

    const manual = {
        addedBy: actor,
        addedAt: new Date(now).toISOString(),
        factsReadFrom: entry.factsReadFrom,
        note: entry.note,
        editedBy: '',
        editedAt: '',
    };
    const verification = { checkedAt: check.checkedAt, status: check.status, finalUrl: check.finalUrl, note: check.note };
    const row = buildRow(entry, { manual, verification, finalUrl: check.finalUrl });

    const rowErrors = validateRow(row);
    if (rowErrors.length) return { ok: false, errors: rowErrors };

    const doc = readDoc(root);
    const replaceId = plainText(input && input.id);
    const index = doc.rows.findIndex((r) => (replaceId && r.id === replaceId) || r.id === row.id);
    if (index >= 0) {
        const existing = doc.rows[index];
        row.manual.addedBy = existing.manual && existing.manual.addedBy || actor;
        row.manual.addedAt = existing.manual && existing.manual.addedAt || row.manual.addedAt;
        row.manual.editedBy = actor;
        row.manual.editedAt = new Date(now).toISOString();
    }
    const rows = doc.rows.slice();
    if (index >= 0) rows[index] = row;
    else rows.push(row);

    const next = { generated: today(now), note: doc.note || NOTE, rows };
    const guarded = guardDoc(next, root);
    if (guarded.failures.length) return { ok: false, errors: guarded.failures, row };
    writeDoc(root, next);
    return { ok: true, errors: [], row, replaced: index >= 0, file: manualPath(root) };
}

function remove(root, id) {
    const doc = readDoc(root);
    const rows = doc.rows.filter((row) => row.id !== id);
    if (rows.length === doc.rows.length) return { ok: false, errors: [`no manual row with id ${id}`] };
    const next = Object.assign({}, doc, { generated: today(), rows });
    writeDoc(root, next);
    return { ok: true, errors: [], removed: id, file: manualPath(root) };
}

function list(root) {
    return readDoc(root).rows;
}

/** The build guard's view of the manual file, over the data a checkout already holds. */
function guardDoc(doc, root, options) {
    const base = root || ROOT;
    const opts = options || {};
    // These are the files the checks are run against. A null here used to pass every row because
    // there was nothing to compare it with, so a missing one fails the guard instead.
    const read = (rel) => {
        const file = path.join(base, rel);
        try {
            return JSON.parse(fs.readFileSync(file, 'utf-8'));
        } catch (err) {
            throw new Error(`[manual-postings] the guard cannot read ${rel} (${err.code || err.message}): ${file}`);
        }
    };
    return rules.checkManualDoc({
        doc,
        courses: read('frontend/data/courses-catalog.json'),
        opportunities: read('frontend/data/opportunities.json'),
        jobs: read('frontend/data/jobs-live.json'),
        providers: read('frontend/data/providers.json'),
        /* A document the import has built but not written yet is one the published figures cannot
           describe: counts.json is written by the export from the files on disk, so a pending row is
           by definition not in it. Passing the figures for a pending document made every import
           refuse itself ("counts.json says 35046 ... holds 35048"), so the count comparison is left
           out there and made on the file the export reads. */
        counts: opts.pendingCounts ? null : read('frontend/data/counts.json'),
    });
}

function guard(root) {
    return guardDoc(readDoc(root), root);
}

const NOTE = 'Rows an administrator added by hand, for providers no collector reaches. Each one carries who added it, when, the page its facts were read from and the HTTP status of its link. They are not part of counts.json: the catalogue counts only what a collector fetched.';

module.exports = {
    NOTE,
    KINDS,
    REGIONS,
    LEVELS,
    PROVIDER_TYPES,
    manualPath,
    readDoc,
    writeDoc,
    idFor,
    normaliseEntry,
    buildRow,
    validateRow,
    checkUrl,
    save,
    remove,
    list,
    guard,
    guardDoc,
    providerOf: rules.providerOf,
    urlOf: rules.urlOf,
    providerRegistryCountry,
    courseCountry,
};
