'use strict';
/*
 * The rules a hand-added posting has to pass, shared by the build guard and the admin screen.
 *
 * A manual row is our assertion, not a collector's capture: an administrator read a fact on a
 * page and typed it in. It therefore lives in its own file (frontend/data/manual-postings.json),
 * never in a catalogue file, and it is checked here with the same rules the catalogue is held to
 * plus the ones that only make sense for a typed row: who added it, when, and which page the fact
 * was read from.
 *
 * The checks are a pure function of the files so a test can hand them a doctored document instead
 * of editing the shipped data.
 */

const REGIONS = [
    'Europe', 'North America', 'Middle East & North Africa', 'East Asia',
    'Latin America & Caribbean', 'Sub-Saharan Africa', 'Southeast Asia', 'South Asia',
    'Other / not recorded', 'Central Asia', 'Oceania',
];

const KINDS = ['course', 'internship', 'job', 'provider'];
const { livePostings } = require('../../frontend/js/posting-live.js');

// A field the catalogue must never carry unless the source stated it. Mirrors
// scripts/ingestion/providers/lib/validate.js and the guard's own FORBIDDEN_FIELDS table.
const NEVER_FILLED = {
    course: ['enrolledCount', 'startDate', 'endDate', 'verifiedAt', 'applicantsCount', 'rating', 'reviewsCount'],
    internship: ['enrolledCount', 'startDate', 'verifiedAt', 'applicantsCount'],
    job: ['enrolledCount', 'startDate', 'endDate', 'verifiedAt', 'applicantsCount'],
    // a provider record states where it is and what it is; it never carries a rating or a check mark
    provider: ['rating', 'reviewsCount', 'enrolledCount', 'verifiedAt', 'applicantsCount'],
};

// The provider types the registry itself uses, plus one honest label for anything else.
const PROVIDER_TYPES = ['university', 'company', 'individual_publisher', 'platform', 'other'];

const WORKPLACE_WORDS = new Set([
    'on site', 'onsite', 'on-site', 'in office', 'in-office', 'in person', 'in-person',
    'hybrid', 'remote', 'global', 'flexible', 'office',
]);

function normaliseName(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function hasValue(value) {
    if (value === null || value === undefined) return false;
    if (typeof value === 'string') return value.trim().length > 0;
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === 'number') return Number.isFinite(value);
    return false;
}

function providerOf(row) {
    if (!row) return '';
    if (row.kind === 'job') return row.company || '';
    if (row.kind === 'internship') return row.orgName || '';
    if (row.kind === 'provider') return row.name || '';
    return row.provider || '';
}

function urlOf(row) {
    if (!row) return '';
    if (row.kind === 'job') return row.apply_url || '';
    if (row.kind === 'internship') return row.applyUrl || '';
    if (row.kind === 'provider') return row.website || '';
    return row.enrollmentUrl || '';
}

/** The host a provider row points at, so two spellings of one site cannot both be added. */
function hostOf(url) {
    try {
        return new URL(String(url || '').trim()).hostname.replace(/^www\./i, '').toLowerCase();
    } catch (err) {
        return '';
    }
}

/* A job row keeps the collector's verification sentence, so its HTTP status lives beside it. */
function linkStatus(row) {
    const fromChecked = row && row.checked && Number(row.checked.status);
    if (Number.isFinite(fromChecked)) return fromChecked;
    const fromVerification = row && row.verification && Number(row.verification.status);
    return Number.isFinite(fromVerification) ? fromVerification : NaN;
}

function isWorkplaceOnly(value) {
    const text = String(value || '').trim();
    if (!text) return false;
    const parts = text.toLowerCase().split(/[\/,;|&]+|\band\b/).map((part) => part.trim()).filter(Boolean);
    return parts.length > 0 && parts.every((part) => WORKPLACE_WORDS.has(part));
}

function canonicalUrl(url) {
    const text = String(url || '').trim();
    if (!text) return '';
    try {
        const parsed = new URL(text);
        parsed.hash = '';
        const out = parsed.toString();
        return out.endsWith('/') ? out.slice(0, -1) : out;
    } catch (err) {
        return text;
    }
}

function rowsOf(value) {
    if (Array.isArray(value)) return value;
    if (value && typeof value === 'object') {
        for (const key of ['rows', 'jobs', 'records', 'items', 'data']) {
            if (Array.isArray(value[key])) return value[key];
        }
    }
    return [];
}

/**
 * @param {{doc: any, courses?: any, opportunities?: any, jobs?: any, counts?: any}} input
 * @returns {{failures: string[], tally: {course: number, internship: number, job: number}, rows: any[]}}
 */
function checkManualDoc(input) {
    const failures = [];
    const tally = { course: 0, internship: 0, job: 0, provider: 0 };
    const doc = input && input.doc;
    const rows = rowsOf(doc);
    const courseRows = rowsOf(input && input.courses);
    const providerRows = rowsOf(input && input.providers);
    const oppRows = rowsOf(input && input.opportunities);
    const jobRows = rowsOf(input && input.jobs);
    /* The provider registry's own answer for each provider, so a course row's country can be held
       to the source it was taken from rather than to whatever the row says. */
    const countryOfProvider = new Map();
    for (const entry of providerRows) {
        const key = normaliseName(entry && entry.name);
        if (key && !countryOfProvider.has(key)) countryOfProvider.set(key, String((entry && entry.country) || '').trim());
    }

    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
        return { failures: ['manual-postings.json is not an object with a rows array'], tally, rows: [] };
    }
    if (!Array.isArray(doc.rows)) {
        return { failures: ['manual-postings.json has no rows array'], tally, rows: [] };
    }

    // One manual posting, one id, one url: a second copy is a double count waiting to happen.
    const seenIds = new Map();
    const seenUrls = new Map();

    for (const row of rows) {
        const label = (row && (row.id || row.title)) || '(no id)';
        if (!row || typeof row !== 'object') {
            failures.push(`MANUAL-SHAPE ${label}: the row is not an object`);
            continue;
        }
        if (!KINDS.includes(row.kind)) {
            failures.push(`MANUAL-KIND ${label}: kind is "${row.kind}", not one of ${KINDS.join(', ')}`);
            continue;
        }
        tally[row.kind] += 1;

        if (row.source !== 'manual') {
            failures.push(`MANUAL-MARKER ${label}: source is "${row.source || ''}", not "manual". A hand-added row that does not say so reads as a collected one.`);
        }
        if (!String(row.id || '').startsWith('manual-')) {
            failures.push(`MANUAL-ID ${label}: the id does not start with "manual-"`);
        }
        const prov = row.manual && typeof row.manual === 'object' ? row.manual : null;
        if (!prov) {
            failures.push(`MANUAL-PROVENANCE ${label}: no manual block, so nobody is named as having added it`);
        } else {
            if (!hasValue(prov.addedBy)) failures.push(`MANUAL-PROVENANCE ${label}: manual.addedBy is empty`);
            if (!/^\d{4}-\d{2}-\d{2}/.test(String(prov.addedAt || ''))) failures.push(`MANUAL-PROVENANCE ${label}: manual.addedAt is not a date`);
            if (!hasValue(prov.factsReadFrom)) failures.push(`MANUAL-PROVENANCE ${label}: manual.factsReadFrom is empty, so the row does not say which page its facts came from`);
        }
        if (!hasValue(providerOf(row))) failures.push(`MANUAL-PROVIDER ${label}: no provider`);
        if (!/^https?:\/\/[^\s]+\.[^\s]+/i.test(String(urlOf(row) || ''))) {
            failures.push(`MANUAL-URL ${label}: the row carries no http(s) url`);
        }
        const status = linkStatus(row);
        // A site can refuse this tool and still serve a person. Such a row is accepted only when it
        // carries the hand check in writing - who checked, when, and what answered - and the note is
        // what the guard reads. Without that note, a status that is not 2xx/3xx fails as before.
        const handChecked = String((row.manual && row.manual.handChecked) || '').trim();
        const noteIsHandCheck = /^hand checked/i.test(String((row.verification && row.verification.note) || ''));
        /* The verdict, where the row has one: a dead link is an honest state, not a failed check, so
           the HTTP rule below lets it through and the verdict rule says what the row claims. */
        const verdict = String((row.verification && row.verification.verdict) || '').trim();
        const finalUrl = String((row.verification && row.verification.finalUrl) || '');
        if (!Number.isFinite(status)) {
            failures.push(`MANUAL-URL-CHECK ${label}: the row records no HTTP status for its link, so nothing shows the url resolved`);
        } else if ((status < 200 || status >= 400) && verdict !== 'dead' && verdict !== 'no_answer' && !(handChecked && noteIsHandCheck)) {
            failures.push(`MANUAL-URL-CHECK ${label}: the recorded link check is HTTP ${status}`);
        } else if ((status < 200 || status >= 400) && verdict !== 'dead' && verdict !== 'no_answer' && handChecked.length < 20) {
            failures.push(`MANUAL-URL-CHECK ${label}: a hand check has to say what answered, not just that it was checked`);
        }
        /* A 200 is not a check. The recorded verdict is what the details page prints, and the rule
           that keeps the next import honest is here: a row that says its link reached the course page
           must have a status that answered and a final URL that is not a sign-in path. A dead or
           sign-in verdict is an honest state and passes; a missing verdict does not, because that is
           the state the 457 rows were in when their "checked" sentence was backed by nothing. */
        if (row.kind === 'course' && !verdict) {
            failures.push(`MANUAL-URL-VERDICT ${label}: the row records no verdict for its link, so a status is standing in for a check`);
        } else if (verdict === 'course') {
            if (!(Number(status) >= 200 && Number(status) < 400)) {
                failures.push(`MANUAL-URL-VERDICT ${label}: says the link reached the course page but records HTTP ${status}`);
            }
            if (/login|signin|sign-in|register|auth|sso/i.test(finalUrl.replace(/^https?:\/\//i, ''))) {
                failures.push(`MANUAL-URL-VERDICT ${label}: says the link reached the course page but landed on ${finalUrl}`);
            }
        }

        // A field the source never stated must stay empty, exactly as in the catalogue.
        for (const field of NEVER_FILLED[row.kind]) {
            if (hasValue(row[field])) {
                failures.push(`MANUAL-INVENTED ${label}: carries ${field} (${JSON.stringify(row[field])}). The source never states this field.`);
            }
        }
        if (row.kind === 'provider') {
            if (!hasValue(row.slug)) failures.push(`MANUAL-PROVIDER ${label}: no slug, so the directory cannot address it`);
            if (!PROVIDER_TYPES.includes(String(row.type || ''))) {
                failures.push(`MANUAL-PROVIDER ${label}: type "${row.type || ''}" is not one of ${PROVIDER_TYPES.join(', ')}`);
            }
            if (row.coverage_source !== 'manual') failures.push(`MANUAL-PROVIDER ${label}: coverage_source is "${row.coverage_source || ''}", not "manual"`);
        }
        if (hasValue(row.region) && !REGIONS.includes(row.region)) {
            failures.push(`MANUAL-REGION ${label}: region "${row.region}" is not one a provider record carries`);
        }
        /* A course row's country is the provider's, taken from the registry, never the row's own
           invention. If it disagrees with the registry the row is carrying something a person typed
           into the wrong field, and a country filter would file the course under a country its
           provider is not in. */
        if (row.kind === 'course' && hasValue(row.country)) {
            const listed = countryOfProvider.get(normaliseName(providerOf(row)));
            if (listed && normaliseName(row.country) !== normaliseName(listed)) {
                failures.push(`MANUAL-COUNTRY ${label}: country "${row.country}" is not the country the provider registry lists for ${providerOf(row)} ("${listed}")`);
            }
            if (!listed && row.countrySource === 'provider-registry') {
                failures.push(`MANUAL-COUNTRY ${label}: countrySource says provider-registry, but the registry does not list ${providerOf(row)}`);
            }
        }
        if (row.kind !== 'course') {
            if (Array.isArray(row.skills) && row.skills.some((s) => typeof s !== 'string')) {
                failures.push(`MANUAL-SKILLS ${label}: skills hold something other than text`);
            }
        }
        const pay = row.kind === 'job' ? row.salary_range : row.stipend;
        if (isWorkplaceOnly(pay)) {
            failures.push(`MANUAL-PAY ${label}: the pay field holds a workplace value ("${pay}"). A workplace is not pay.`);
        }

        const id = String(row.id || '');
        const url = canonicalUrl(urlOf(row));
        if (id) {
            if (seenIds.has(id)) failures.push(`MANUAL-DUPLICATE ${id}: the id appears twice in manual-postings.json`);
            seenIds.set(id, true);
        }
        if (url) {
            // A row's identity is the provider plus its title, not its link. A provider that
            // publishes four courses on one category page gives four cards one link, and that is
            // not a duplicate; two rows with the same id are.
            if (seenUrls.has(url) && seenUrls.get(url) === id) failures.push(`MANUAL-DUPLICATE ${url}: the url appears twice for the same row`);
            seenUrls.set(url, id || true);
        }
    }

    // A manual row may not be the same posting as a collected one. If it were, a visitor would see
    // it twice and a count would move without a collector having fetched anything.
    const collected = [];
    for (const row of courseRows) collected.push({ id: row && row.id, url: row && row.enrollmentUrl, file: 'courses-catalog.json' });
    for (const row of oppRows) collected.push({ id: row && row.id, url: row && row.applyUrl, file: 'opportunities.json' });
    for (const row of jobRows) collected.push({ id: row && row.id, url: row && row.apply_url, file: 'jobs-live.json' });
    const providerNames = new Map();
    const providerHosts = new Map();
    for (const row of providerRows) {
        if (!row) continue;
        const name = String(row.name || '').trim().toLowerCase();
        if (name) providerNames.set(name, row.slug || row.id || name);
        const host = hostOf(row.website);
        if (host) providerHosts.set(host, row.slug || row.id || host);
    }
    const collectedIds = new Set(collected.map((r) => String(r.id || '')).filter(Boolean));
    const collectedUrls = new Map();
    for (const r of collected) {
        const u = canonicalUrl(r.url);
        if (u && !collectedUrls.has(u)) collectedUrls.set(u, r.file);
    }
    for (const row of rows) {
        if (!row || typeof row !== 'object') continue;
        const id = String(row.id || '');
        const url = canonicalUrl(urlOf(row));
        if (id && collectedIds.has(id)) {
            failures.push(`MANUAL-COLLISION ${id}: the same id is already in a collected file`);
        }
        // A posting's own URL is the posting; a provider's website is the provider. A collected
        // opportunity that points at creativa.gov.eg does not make a provider row for Creativa a
        // duplicate posting, so the posting-URL rule is about postings. Providers are covered by
        // the registry name and host checks below, which is where a provider can actually collide.
        if (url && row.kind !== 'provider' && collectedUrls.has(url)) {
            failures.push(`MANUAL-COLLISION ${url}: already collected in ${collectedUrls.get(url)}. A manual copy would double the posting and move a count the collector owns.`);
        }
        if (row.kind === 'provider') {
            const name = String(row.name || '').trim().toLowerCase();
            if (name && providerNames.has(name)) {
                failures.push(`MANUAL-COLLISION ${id}: the provider registry already holds "${row.name}" (${providerNames.get(name)})`);
            }
            const host = hostOf(urlOf(row));
            if (host && providerHosts.has(host)) {
                failures.push(`MANUAL-COLLISION ${id}: ${host} is already the website of provider ${providerHosts.get(host)}`);
            }
        }
    }

    // And the other direction: a manual row pasted into a collected file would be counted as one.
    for (const [file, list] of [['courses-catalog.json', courseRows], ['opportunities.json', oppRows], ['jobs-live.json', jobRows], ['providers.json', providerRows]]) {
        const smuggled = list.filter((row) => row && (row.source === 'manual' || (row.manual && typeof row.manual === 'object')));
        if (smuggled.length) {
            failures.push(`MANUAL-IN-COLLECTED ${file}: ${smuggled.length} row(s) carry a manual marker. Manual rows belong in manual-postings.json, where the counts do not see them.`);
        }
    }

    // The counts must describe the collected files only.
    const counts = (input && input.counts) || null;
    if (counts) {
        /* counts.json counts the files the page DRAWS, and its parts are published beside the total
           (backend/lib/counts-from-files.js): `catalogueCourses` is the collected file, `courses` is
           that plus the hand-added rows, and `handAddedCourses` is the part. So this guard holds each
           of the three to the file it names - a total that quietly includes manual rows without
           naming them still fails, and so does a total that leaves them out of a page that draws
           them. */
        const manualCourses = Number(tally.course) || 0;
        const manualInternships = Number(tally.internship) || 0;
        const pairs = [
            ['catalogueCourses', counts.catalogueCourses, courseRows.length, 'courses-catalog.json'],
            ['courses', counts.courses, courseRows.length + manualCourses, 'courses-catalog.json and manual-postings.json'],
            ['handAddedCourses', counts.handAddedCourses, manualCourses, 'manual-postings.json'],
            ['internships', counts.internships, oppRows.length + manualInternships, 'opportunities.json and manual-postings.json'],
            /* The jobs figure counts the rows a reader can be sent to: a posting the harvest looked
               for and did not find stays in jobs-live.json marked stale, and the API filters it out.
               Comparing against the raw row count would demand a number the API can never return. */
            ['jobs', counts.jobs, livePostings(jobRows).length, 'jobs-live.json'],
            ['providers', counts.providers, providerRows.length, 'providers.json'],
        ];
        for (const [name, stated, actual, file] of pairs) {
            if (!Number.isFinite(Number(stated))) continue;
            if (Number(stated) !== actual) {
                failures.push(`MANUAL-COUNT ${name}: counts.json says ${stated}, ${file} holds ${actual}. Manual rows are not part of either number.`);
            }
        }

    }

    return { failures, tally, rows };
}

module.exports = {
    REGIONS,
    KINDS,
    NEVER_FILLED,
    WORKPLACE_WORDS,
    hasValue,
    providerOf,
    urlOf,
    isWorkplaceOnly,
    linkStatus,
    PROVIDER_TYPES,
    hostOf,
    canonicalUrl,
    rowsOf,
    checkManualDoc,
};
