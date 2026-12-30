/**
 * HuntYourTrack — Unlimited Multi-Provider Reverse API & Ingestion Pipeline
 *
 * Capabilities:
 * 1. Paginates Coursera Public REST API (api.coursera.org/api/courses.v1) with rate-limiting
 *    and partner resolution (no 250-course synthetic cap).
 * 2. Verifies canonical university/open-courseware URLs (HTTP 200) and extracts real og:image.
 * 3. Deduplicates by enrollmentUrl/id and enforces zero-mock / zero-stock-image standards.
 * 4. Prunes expired opportunities (deadline < today) in both JSON and MongoDB.
 * 5. Syncs verified catalog into MongoDB (when connected) + database/nosql/courses-catalog.json.
 */

const fs = require('fs');
const path = require('path');
const skillMatch = require('./lib/skill-match');
const { isDeepStrictEqual } = require('node:util');
const http = require('http');
const https = require('https');
const { stripPlatformAnnouncements } = require('./platform-announcements');
/* Five or more rows that open on the same 130 characters are one paragraph the provider wrote for a
   collection, and the card would print it as this course's description. The rule that takes it off
   is backend/lib/card-openings.js, and it runs here, where the rows are written, so the next harvest
   cannot put back what the strip removes. */
const { stripSharedOpenings } = require('../../backend/lib/card-openings');
const { recordDropped, recordReplaced } = require('../../backend/lib/catalogue-copies');
const { catalogueMergeKeys, catalogueKeyIsIdentity } = require('../../backend/lib/catalogue-identity');
const { labelGuidedProjects } = require('../../backend/lib/guided-projects');
const { readPages } = require('./lib/page-reader');
const { judgePageIdentity, pageIdentityEvidence } = require('./lib/page-identity');
const { imageBelongsToPage, loadCdnRegistry } = require('./lib/image-source');
const { extractOgImage } = require('./lib/og-image');
const { opportunityTypeFor, isOpportunityType, typeNotice } = require('../../backend/lib/opportunity-type');
const { toPlainText, decodeEntitiesOnce } = require('../../backend/lib/display-text');
const { companyForSlug, slugOfOpportunity } = require('../../backend/lib/board-names');
const { courseLanguage } = require('../../backend/lib/course-language');
const { normalizeOpportunityImages } = require('../../backend/lib/opportunity-images');
const { writeCatalogueCopies } = require('../../backend/lib/catalogue-copies');
const { excerptOf } = require('../../backend/lib/course-text');
const { descriptionFor } = require('../../backend/lib/curated-descriptions');
const { mergeArabicCatalogue, withoutMovedToArabic, writeMovedToArabic } = require('../../backend/lib/arabic-catalogue');
const { providerNameIndex, providerHeldNames, applyProviderNames, duplicateProviderSlugs } = require('./lib/provider-names');

const { getMongoDb } = require('../../backend/config/db');
const { dedupePostings, preferRicher } = require('../../backend/lib/posting-identity');
const { mongoUpsertLine } = require('../../backend/lib/ingest-log');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
/* the provider fetch's answer, written by scripts/ingestion/run-providers.js for this writer to merge */
const PROVIDER_FETCH_FILE = path.join(ROOT_DIR, 'database', 'registry', 'provider-fetch.json');
const FRONTEND_CATALOG_FILE = path.join(ROOT_DIR, 'frontend', 'data', 'courses-catalog.json');
const REGISTRY_CATALOG_FILE = path.join(ROOT_DIR, 'database', 'registry', 'courses-catalog.json');
/* The Arabic catalogue is a file the seed reads (backend/seed/seed.js) and the export writes, so the
   harvest merges into it rather than writing it: see backend/lib/arabic-catalogue.js. */
const ARABIC_CATALOG_FILE = path.join(ROOT_DIR, 'frontend', 'data', 'courses-arabic.json');
const OPPORTUNITIES_FILE = path.join(ROOT_DIR, 'database', 'nosql', 'opportunities.json');
const FRONTEND_OPPORTUNITIES_FILE = path.join(ROOT_DIR, 'frontend', 'data', 'opportunities.json');
// The copy the seed reads. Without it a round of page checks - an internship whose link died, one the
// boards opened tonight - was written to the shipped copy and the nosql mirror, then thrown away when
// the export rebuilt the shipped copy from the registry copy nobody had touched. The three copies are
// one document, so they are written together, the way ats-jobs-ingestion.js writes jobs-live.json.
const REGISTRY_OPPORTUNITIES_FILE = path.join(ROOT_DIR, 'database', 'registry', 'opportunities.json');
const RUN_STATS_FILE = path.join(ROOT_DIR, 'database', 'registry', 'ingestion-run.json');

// What each source returned, what we kept, and why we dropped the rest.
// scripts/ci/run-report.js reads this file; without it a run can only say "done".
// A dropped record is a fact about the source, so it is counted where it is dropped, not
// reconstructed afterwards from what survived.
const RUN_STATS = {
    startedAt: new Date().toISOString(),
    finishedAt: '',
    sources: {},
    groups: {}
};

function statSource(name) {
    if (!RUN_STATS.sources[name]) {
        RUN_STATS.sources[name] = { requested: 0, fetched: 0, accepted: 0, rejected: {}, error: '' };
    }
    return RUN_STATS.sources[name];
}

function countReject(name, reason) {
    const stat = statSource(name);
    stat.rejected[reason] = (stat.rejected[reason] || 0) + 1;
}

function recordError(name, message) {
    const stat = statSource(name);
    if (!stat.error) stat.error = String(message || 'unknown error');
}

function writeRunStats() {
    RUN_STATS.finishedAt = new Date().toISOString();
    try {
        fs.mkdirSync(path.dirname(RUN_STATS_FILE), { recursive: true });
        fs.writeFileSync(RUN_STATS_FILE, `${JSON.stringify(RUN_STATS, null, 1)}\n`, 'utf-8');
    } catch (err) {
        console.warn(`[stats] could not write ${RUN_STATS_FILE}: ${err.message}`);
    }
}

// A nightly fetch is not the catalogue. This pipeline used to write only what it managed to fetch in
// that run straight over the committed files, so a thin night replaced 8,805 courses with the 1,976 it
// got through twenty pages, and a provider answering 503 dropped its internships. The files are now a
// union: a record fetched today replaces the same record from yesterday, and a record we did not fetch
// today is kept, never dropped. scripts/ci/verify-data-counts.js checks the result against counts.json.
function readJsonArray(file) {
    try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf-8'));
        return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
        return [];
    }
}

/* The key every reader of opportunities.json uses: the id. It is named here rather than written
 * inline at the two merge call sites, because a test can hold a name and cannot hold an expression
 * buried inside a function body. */
const opportunityIdKey = (record) => record.id;

/* Merge two lists of records into one, keyed by the field the readers of the result key them by,
 * and name every record the merge drops.
 *
 * THE KEY USED TO BE `applyUrl || id`, AND THAT IS THE FAULT THIS FUNCTION CARRIES THE FIX FOR. The
 * seed keys a row by its id (backend/lib/registry-ids.js is the check that enforces it, on the way
 * in). A posting whose applyUrl had moved since the catalogue stored it - the curated record the
 * catalogue already held, and the same posting re-verified this run at a new address - therefore had
 * two different keys, both records survived the merge, and the seed refused the registry it was
 * handed. That is the 2026-12-13 scheduled run, stopped at "Seed the database from what the fetch
 * wrote" because database/registry/opportunities.json carried the id opp-nvidia-2027 twice. The key
 * is the id now, the same key the seed uses.
 *
 * WHICH SIDE OF A COLLISION SURVIVES IS THE CALLER'S DECISION, because the two callers below are not
 * the same kind of merge: one reconciles the two shipped copies of the catalogue, the other sets a
 * fetch against what the catalogue already holds. `keepExisting` says the record already in `existing`
 * wins; the default keeps the incoming one, which is what this function did before.
 *
 * A RECORD THAT LOSES IS PRINTED, with its id, its title and its applyUrl, and both sides are named
 * so the line says which one went. A merge that discards a row in silence is how rows have left this
 * catalogue without anyone noticing.
 */
function mergeRecords(existing, incoming, keyOf, { keepExisting = false, collapse = false, identity = null, sides = ['existing', 'incoming'], label = 'Merge' } = {}) {
    /* A RECORD MAY ANSWER TO MORE THAN ONE KEY, and the catalogue's does: its id and its page. The
     * key used to be one string, `enrollmentUrl || id`, so a course that changed one of the two
     * without the other was two records - which is the 29 December duplicate. `keyOf` returning an
     * array means the record matches on any of them. A single string still works and means one key. */
    const keysOf = (record) => {
        const key = keyOf(record);
        if (Array.isArray(key)) return key.filter((k) => k !== undefined && k !== null && k !== '');
        return key ? [key] : [];
    };
    const out = existing.slice();
    const index = new Map();
    /* The slots this run's incoming records landed in: what tells a row the fetch replaced from a row
       it never touched, which decides the collapse at the end. */
    const touched = new Set();
    const dropped = [];
    const note = (key, kept, loser, keptSide, loserSide) => {
        /* Two copies of one record are not a loss: the shipped copies agree on most rows, and naming
           every one of them would bury the line that matters. Only a pair that actually differed is
           named. */
        if (!isDeepStrictEqual(kept, loser)) dropped.push({ key, kept, loser, keptSide, loserSide });
    };
    out.forEach((record, i) => { for (const key of keysOf(record)) if (!index.has(key)) index.set(key, i); });

    for (const record of incoming) {
        const keys = keysOf(record);
        const identityKeys = typeof identity === 'function' ? keys.filter(identity) : [];
        /* EVERY slot this record matches by its identity, not just the first. A row can be reached by
           its id in one slot and by its page in another - which is exactly the state the 29 December
           tree was in, the old page and the new one, one id twice - and taking the first match would
           overwrite one of them and leave the other standing beside it.
           A slot matched only by a page is a different matter: this catalogue holds two ids on one
           page on purpose (86 pages do today), so a page match is not the same course unless the row
           also carries the identity this record has. */
        const matched = new Map();
        for (const k of keys) {
            const slot = index.get(k);
            if (slot !== undefined && out[slot] !== null && !matched.has(slot)) matched.set(slot, k);
        }
        /* In key order, so the identity is looked at before the page: a record that matches one slot
           by its id and another by its page belongs in the id's slot, and the page's slot is only a
           row to absorb when it carries the same identity. */
        const ordered = [...matched.keys()];
        if (ordered.length === 0) {
            for (const k of keys) index.set(k, out.length);
            out.push(record);
            touched.add(out.length - 1);
            continue;
        }
        const identityMatch = ordered.find((slot) => identityKeys.includes(matched.get(slot)));
        const at = identityMatch !== undefined ? identityMatch : ordered[0];
        for (const other of ordered) {
            if (other === at) continue;
            const absorbed = out[other];
            const sharesIdentity = identityKeys.length > 0 && keysOf(absorbed).some((k) => identityKeys.includes(k));
            if (!sharesIdentity) continue;
            out[other] = null;
            note(matched.get(other) || keys[0], out[at], absorbed, sides[0], sides[0]);
            for (const k of keysOf(absorbed)) if (index.get(k) === other) index.delete(k);
        }
        const kept = keepExisting ? out[at] : record;
        const loser = keepExisting ? record : out[at];
        out[at] = kept;
        touched.add(at);
        note(keys.find((k) => index.get(k) === at) || keys[0], kept, loser,
            keepExisting ? sides[0] : sides[1], keepExisting ? sides[1] : sides[0]);
        /* The kept row takes over every key of every row that went into this slot: a later record
           that still carries an old page belongs to this row too, not to a new one. */
        for (const k of [...keys, ...keysOf(kept), ...keysOf(loser)]) index.set(k, at);
    }

    /* A PAIRWISE MERGE CANNOT COLLAPSE TWO ROWS THE FETCH NEVER TOUCHED, and a tree can already hold
     * one id twice - the 29 December tree did. WHEN THE CALLER ASKS FOR IT, the result is walked once
     * more on every key and a row that collides with one already seen is collapsed. It is asked for by
     * the merge that produces the tree about to be committed, and by nothing else: the shipped copies
     * hold rows that share a page under two different ids on purpose (a hand-added row beside a
     * harvested one), and collapsing those would take 87 rows out of the catalogue as a side effect of
     * a duplicate-id fix.
     *
     * THE RULE, STATED: a row this run's fetch produced wins over a row it did not touch, because the
     * fetch is where a rename comes from; between two rows the fetch touched, or two it did not, the
     * earlier one stands and the loss is named. A pair neither side of which this run produced is left
     * alone unless `collapse` is a predicate that says its key must not repeat - the id, which the seed
     * refuses to see twice.
     */
    const settled = new Map();
    if (collapse) for (let i = 0; i < out.length; i += 1) {
        if (out[i] === null) continue;
        const keys = keysOf(out[i]);
        const clash = keys.find((k) => settled.has(k) && settled.get(k) !== i);
        if (clash === undefined) {
            for (const k of keys) if (!settled.has(k)) settled.set(k, i);
            continue;
        }
        const j = settled.get(clash);
        const thisRun = touched.has(i) || touched.has(j);
        if (!thisRun && !(typeof collapse === 'function' && collapse(clash))) {
            for (const k of keys) if (!settled.has(k)) settled.set(k, i);
            continue;
        }
        const incomingWins = touched.has(i) && !touched.has(j);
        const keptSlot = incomingWins ? i : j;
        const lostSlot = incomingWins ? j : i;
        const kept = out[keptSlot];
        const loser = out[lostSlot];
        out[lostSlot] = null;
        for (const k of keysOf(loser)) if (settled.get(k) === lostSlot) settled.delete(k);
        for (const k of keysOf(kept)) settled.set(k, keptSlot);
        note(clash, kept, loser, touched.has(keptSlot) ? sides[1] : sides[0], touched.has(lostSlot) ? sides[1] : sides[0]);
    }
    const compacted = out.filter((record) => record !== null);

    for (const { key, kept, loser, keptSide, loserSide } of dropped) {
        /* THE TAG USED TO BE THE WORD "Opportunities", HARDCODED HERE, while two callers shared this
           function - the opportunities merge and the catalogue's. Every line the catalogue merge
           wrote therefore said an opportunity had been replaced, and on 24 December that made the
           one record of what the merge did unreadable: 23 course rows left the catalogue and the
           log could not say whether the merge had taken them, because a course replacement and an
           opportunity replacement printed the same word. A function that reports is told who called
           it. The ids are printed beside the titles for the same reason: the guard names rows by id,
           and a line that names them by title alone cannot be matched to it. */
        console.log(`[${label}] one record for ${key}: kept the ${keptSide} record (${mergeRecordLabel(kept)}), dropped the ${loserSide} one (${mergeRecordLabel(loser)})`);
    }
    return { records: compacted, dropped };
}

function mergeRecordLabel(record) {
    const id = record && record.id ? String(record.id) : '(no id)';
    const url = record && (record.applyUrl || record.enrollmentUrl) ? (record.applyUrl || record.enrollmentUrl) : '(no url)';
    const title = record && record.title ? String(record.title).slice(0, 80) : '';
    return title ? `id ${id}, url ${url}, "${title}"` : `id ${id}, url ${url}`;
}

/*
 * A re-fetch rebuilds a stored row out of what the current derivation reads. A field the derivation
 * does not populate is not evidence that the field is gone: the stored row holds what an earlier
 * step read from the source. Replacing the whole row is how 1,925 rows lost their duration and
 * their language between 22b4d4d5 and b60a55fa, while the source still states both - the Coursera
 * feed's own workload and primaryLanguages fields. Keep every stored value the incoming record has
 * nothing for.
 *
 * Two fields are exempt, because clearing them is the point of the change that shipped them as
 * null: isFree and certificate carried a claim ("Free Audit / Verified Option") no source states and
 * the code no longer derives, and a stored copy of it must be able to go. Nothing else may be
 * cleared by omission.
 */
const DERIVATION_OWNS = new Set(['isFree', 'certificate']);
function keepStoredFields(record, previous) {
    if (!previous || typeof previous !== 'object') return record;
    const out = { ...record };
    for (const [field, value] of Object.entries(previous)) {
        if (DERIVATION_OWNS.has(field)) continue;
        if (value === undefined || value === null || value === '') continue;
        const incoming = out[field];
        if (incoming === undefined || incoming === null || incoming === '') out[field] = value;
    }
    return out;
}
const LOGOS_DIR = path.join(ROOT_DIR, 'frontend', 'assets', 'logos');
const PROVIDERS_REGISTRY_FILE = path.join(ROOT_DIR, 'database', 'registry', 'providers', 'providers.json');
/* Two files, two shapes, two readers, and their paths differ by one segment. This one is the seed's
 * input and the export projects frontend/data/providers.json from the table it fills, so it is the
 * file a course's provider has to exist in. */
const SEED_PROVIDERS_FILE = path.join(ROOT_DIR, 'database', 'registry', 'providers.json');
const TRACKS_HIERARCHY_FILE = path.join(ROOT_DIR, 'database', 'registry', 'tracks', 'tracks-hierarchy.json');

function getActiveProviderRegistry() {
    try {
        const data = JSON.parse(fs.readFileSync(PROVIDERS_REGISTRY_FILE, 'utf8'));
        const list = Array.isArray(data.providers) ? data.providers : [];
        return {
            active: list.filter(p => p.status !== 'paused'),
            pausedNames: new Set(list.filter(p => p.status === 'paused').map(p => String(p.name || '').toLowerCase()))
        };
    } catch {
        return { active: [], pausedNames: new Set() };
    }
}

function getMasterTrackHierarchy() {
    try {
        return JSON.parse(fs.readFileSync(TRACKS_HIERARCHY_FILE, 'utf8'));
    } catch {
        return { flatTracks: [] };
    }
}

const USER_AGENT = 'Mozilla/5.0 (compatible; HuntYourTrack-Ingestor/2.2)';
const REQUEST_TIMEOUT_MS = 9000;
// The page reader reads a page as a document: its title, its text, the images it shows and the
// schema.org record when it publishes one. The shipped path reads the same page as a byte string
// and takes one field out of it, the og:image. Off by default, so a run keeps the shipped fetch
// until the reader has been proven on a source; on is one flag, not a rewrite.
const PAGE_READER = (process.argv.slice(2).find(a => a.startsWith('--page-reader=')) || '').split('=')[1] || '';
const RATE_LIMIT_DELAY_MS = 250;

/*
 * The course link check, read the same way scripts/ci/verify-data-counts.js reads it.
 *
 * database/checks/coursera-linkcheck-2026-12-08.csv is the evidence the deploy guard holds the
 * catalogue to: no URL it recorded as 404 may come back through a feed, and a URL it saw redirect
 * to /projects/ is a guided project, not a course. The connector used to build
 * https://www.coursera.org/learn/<slug> for every record and consult nothing, so a run put both
 * kinds of row back and the guard failed the run at its last step (COURSE-DEAD 18, COURSE-TYPE 159).
 */
const { readLinkCheck, linkKey } = require('../lib/link-check');
const linkCheckFile = readLinkCheck();
const linkCheck = (() => {
    // No usable evidence file, nothing to enforce here: scripts/ci/verify-data-counts.js is where a
    // stale or unfinished file fails the run, and this writer says its piece loudly rather than
    // enforcing a day that is gone.
    if (linkCheckFile.state !== 'ok') {
        console.warn(`[links] ${linkCheckFile.message}`);
        return { dead: new Set(), projects: new Set() };
    }
    return { dead: linkCheckFile.dead, projects: linkCheckFile.projects };
})();

// Canonical non-Coursera open university & platform courses (verified live for HTTP 200 + og:image)

// Region is a fact about the provider, not about the course text. It is read from the provider
// record's own region field and nowhere else. When the provider record has no region, the course
// has no region: an empty field is a fact, an inferred one is a defect.
let PROVIDER_REGION = null;
function providerRegionMap() {
    if (PROVIDER_REGION === null) {
        PROVIDER_REGION = new Map();
        try {
            const file = path.join(__dirname, '..', '..', 'frontend', 'data', 'providers.json');
            for (const rec of JSON.parse(fs.readFileSync(file, 'utf-8'))) {
                if (rec && rec.name && rec.region) PROVIDER_REGION.set(rec.name, rec.region);
            }
        } catch (err) {
            console.warn('[region] provider records unavailable; every region will be empty');
        }
    }
    return PROVIDER_REGION;
}
function regionForProvider(name) {
    return providerRegionMap().get(name) || '';
}

// The provider list is a join keyed by name, so the writer has to spell the name the way the list
// does. Read once per run: the shipped list first, because a provider already on the site keeps the
// spelling the site prints, then the registry the seed reads.
let PROVIDER_NAME_INDEX = null;
function providerNameIndexForRun() {
    if (PROVIDER_NAME_INDEX !== null) return PROVIDER_NAME_INDEX;
    const rows = [];
    try {
        const shipped = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'data', 'providers.json'), 'utf-8'));
        if (Array.isArray(shipped)) rows.push(...shipped);
    } catch (err) {
        console.warn('[provider] the shipped provider list could not be read; spellings come from the registry alone');
    }
    try {
        const seeded = JSON.parse(fs.readFileSync(SEED_PROVIDERS_FILE, 'utf-8'));
        if (Array.isArray(seeded)) rows.push(...seeded);
    } catch (err) {
        console.warn('[provider] database/registry/providers.json, the file the seed reads, could not be read');
    }
    try {
        const registry = JSON.parse(fs.readFileSync(PROVIDERS_REGISTRY_FILE, 'utf-8'));
        if (registry && Array.isArray(registry.providers)) rows.push(...registry.providers);
    } catch (err) {
        console.warn('[provider] the provider registry could not be read; a course naming a new provider cannot be given a row');
    }
    PROVIDER_NAME_INDEX = providerNameIndex(rows);
    return PROVIDER_NAME_INDEX;
}

/*
 * The names the seed's own provider file holds, which is a smaller set than the index.
 *
 * The index is built from three files and the curated provider registry is one of them, so the join
 * can spell a name it will never find in the file the seed reads. On 17 December that shipped two
 * providers the site could not resolve - both names live in the curated registry, neither is in
 * database/registry/providers.json - and the guard, correctly, refused the commit. Only the shipped
 * list and the seed's file decide whether a row is owed; the curated registry keeps its one job,
 * which is spelling.
 */
let PROVIDER_HELD_NAMES = null;
function providerHeldNamesForRun() {
    if (PROVIDER_HELD_NAMES !== null) return PROVIDER_HELD_NAMES;
    const rows = [];
    try {
        const shipped = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'data', 'providers.json'), 'utf-8'));
        if (Array.isArray(shipped)) rows.push(...shipped);
    } catch (err) {
        console.warn('[provider] the shipped provider list could not be read; owed rows come from the seed file alone');
    }
    try {
        const seeded = JSON.parse(fs.readFileSync(SEED_PROVIDERS_FILE, 'utf-8'));
        if (Array.isArray(seeded)) rows.push(...seeded);
    } catch (err) {
        console.warn('[provider] database/registry/providers.json, the file the seed reads, could not be read');
    }
    PROVIDER_HELD_NAMES = providerHeldNames(rows);
    return PROVIDER_HELD_NAMES;
}

/**
 * A provider a course names and the list does not hold gets its row here, with no website: the
 * course resolves, and the website is owed to the provider-registry work rather than invented.
 */
function recordOwedProviders(created) {
    if (!Array.isArray(created) || !created.length) return;
    let rows = null;
    try {
        rows = JSON.parse(fs.readFileSync(SEED_PROVIDERS_FILE, 'utf-8'));
    } catch (err) {
        console.warn(`[provider] ${created.length} provider row(s) owed, and database/registry/providers.json could not be read to write them`);
        return;
    }
    if (!Array.isArray(rows)) return;
    const held = new Set(rows.map((row) => String((row && row.name) || '').toLowerCase()));
    let added = 0;
    for (const row of created) {
        if (held.has(row.name.toLowerCase())) continue;
        rows.push(row);
        held.add(row.name.toLowerCase());
        added += 1;
        console.log(`[provider] ${row.name}: no provider row held that name, so it was created with no website (owed to the provider-registry work)`);
    }
    if (!added) return;
    /* THE LAST GATE BEFORE THE FILE IS WRITTEN. A slug is what the seed keys on, and a registry that
     * lists an id twice is refused whole - on 16 December that refusal arrived inside the seed, three
     * steps after this file was written, and took the export, the derived rebuild and the commit with
     * it. The rows this run creates are given unique slugs where they are created; this asks the whole
     * list, including the rows that were already in the file, so the run stops here and names both
     * providers instead. */
    const collisions = duplicateProviderSlugs(rows);
    if (collisions.length) {
        const named = collisions.map((pair) => `"${pair.slug}": "${pair.first}" and "${pair.second}"`).join('; ');
        throw new Error(`[provider] two providers share one id, and the seed keys on it, so nothing was written: ${named}`);
    }
    fs.writeFileSync(SEED_PROVIDERS_FILE, JSON.stringify(rows, null, 2) + '\n', 'utf-8');
}

// The source states a course's languages in primaryLanguages, and the row names what it states and
// nothing else. No stated language means no language claim. A code with no name here is written as
// the code: a card reading "it" is honest, a card reading "English" is a claim the source never
// made, and it is the claim the previous rule made for every language that was not Arabic.
const LANGUAGE_NAMES = new Map([
    ['ar', 'Arabic'], ['en', 'English'], ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'],
    ['pt', 'Portuguese'], ['it', 'Italian'], ['nl', 'Dutch'], ['ru', 'Russian'], ['uk', 'Ukrainian'],
    ['pl', 'Polish'], ['tr', 'Turkish'], ['zh', 'Chinese'], ['ja', 'Japanese'], ['ko', 'Korean'],
    ['hi', 'Hindi'], ['bn', 'Bengali'], ['ta', 'Tamil'], ['ur', 'Urdu'], ['fa', 'Persian'],
    ['he', 'Hebrew'], ['el', 'Greek'], ['ro', 'Romanian'], ['cs', 'Czech'], ['sk', 'Slovak'],
    ['hu', 'Hungarian'], ['sv', 'Swedish'], ['da', 'Danish'], ['fi', 'Finnish'], ['no', 'Norwegian'],
    ['id', 'Indonesian'], ['ms', 'Malay'], ['vi', 'Vietnamese'], ['th', 'Thai'], ['tl', 'Tagalog'],
    ['sw', 'Swahili'], ['am', 'Amharic'], ['sr', 'Serbian'], ['hr', 'Croatian'], ['bg', 'Bulgarian'],
    ['sl', 'Slovenian'], ['lt', 'Lithuanian'], ['lv', 'Latvian'], ['et', 'Estonian'], ['ca', 'Catalan'],
    ['az', 'Azerbaijani'], ['kk', 'Kazakh'], ['uz', 'Uzbek'], ['ka', 'Georgian'], ['hy', 'Armenian'],
    ['mn', 'Mongolian'], ['ne', 'Nepali'], ['si', 'Sinhala'], ['km', 'Khmer'], ['my', 'Burmese'],
    ['sq', 'Albanian'], ['af', 'Afrikaans'], ['zu', 'Zulu']
]);
// The only access label the ingestion derives itself. A source-stated certificate name is a
// different thing and is carried as it reads; this is the one phrase we compose.
const FREE_AUDIT_LABEL = 'Free Audit Available';
function certificateLabel(certificates) {
    const stated = (Array.isArray(certificates) ? certificates : [])
        .map((c) => (typeof c === 'string' ? c : JSON.stringify(c))).join(' ').toLowerCase();
    return /free|audit/.test(stated) ? FREE_AUDIT_LABEL : '';
}

function languageLabel(languages) {
    const langs = (Array.isArray(languages) ? languages : [])
        .filter(Boolean)
        .map((code) => String(code).trim().toLowerCase().split(/[-_]/)[0])
        .filter(Boolean);
    if (langs.length === 0) return '';
    if (langs.length > 1) return 'Multilingual';
    return LANGUAGE_NAMES.get(langs[0]) || langs[0];
}

const CANONICAL_OPEN_COURSES = [
    {
        id: 'course-ai-02',
        title: "CS50's Introduction to Artificial Intelligence with Python",
        provider: 'Harvard University',
        platform: 'edX / Harvard CS50',
        track: 'ai-deeplearning',
        faculty: 'computers-ai',
        isFree: true,
        source_url: 'https://cs50.harvard.edu/ai/',
        freeCheckedAt: '2026-12-08',
        enrollmentUrl: 'https://cs50.harvard.edu/ai/',
        description: 'Explore the concepts and algorithms at the foundation of modern artificial intelligence.'
    },
    {
        id: 'course-web-01',
        title: 'CS50 Web Programming with Python and JavaScript',
        provider: 'Harvard University',
        platform: 'edX / Harvard CS50',
        track: 'fullstack-web',
        faculty: 'computers-ai',
        isFree: true,
        source_url: 'https://cs50.harvard.edu/web/',
        freeCheckedAt: '2026-12-08',
        enrollmentUrl: 'https://cs50.harvard.edu/web/',
        description: 'Design and implement web apps with Python, JavaScript, and SQL using Django and React.'
    },
    {
        id: 'course-web-02',
        title: 'Full Stack Open: Deep Dive into Modern Web Development',
        provider: 'University of Helsinki',
        platform: 'University of Helsinki',
        track: 'fullstack-web',
        faculty: 'computers-ai',
        // The course site states the material is free to use and distribute under CC BY-NC-SA 3.0
        // and shows no price: https://fullstackopen.com/en/ (read 2026-12-11).
        isFree: true,
        enrollmentUrl: 'https://fullstackopen.com/en/',
        description: 'Learn React, Redux, Node.js, MongoDB, GraphQL and TypeScript in one modern JavaScript curriculum.'
    },
    {
        id: 'course-ai-04',
        title: "CS50's Introduction to Programming with Python",
        provider: 'Harvard University',
        platform: 'edX / Harvard CS50',
        track: 'ai-deeplearning',
        faculty: 'computers-ai',
        isFree: true,
        source_url: 'https://cs50.harvard.edu/python/',
        freeCheckedAt: '2026-12-08',
        enrollmentUrl: 'https://cs50.harvard.edu/python/',
        description: 'An introduction to programming using Python, designed for students with or without prior coding experience.'
    },
    {
        id: 'course-sec-02',
        title: 'Introduction to Cybersecurity',
        provider: 'Cisco Networking Academy',
        platform: 'Cisco NetAcad',
        track: 'cybersecurity',
        faculty: 'computers-ai',
        isFree: true,
        source_url: 'https://www.netacad.com/courses/introduction-to-cybersecurity',
        freeCheckedAt: '2026-12-08',
        enrollmentUrl: 'https://www.netacad.com/courses/introduction-to-cybersecurity',
        description: 'Learn the fundamentals of protecting networks, devices, and personal data from cyber threats.'
    },
    {
        id: 'course-eg-iti-01',
        title: 'Mahara-Tech: Freelancing, Software & Tech Tracks (Egypt ITI)',
        provider: 'Information Technology Institute (ITI)',
        platform: 'Mahara-Tech',
        track: 'fullstack-web',
        faculty: 'computers-ai',
        isFree: null,
        enrollmentUrl: 'https://maharatech.gov.eg/',
        description: 'Free national Egyptian digital skills platform by ITI offering Arabic and English certified courses in web, AI, networking, and freelancing.'
    },
    {
        id: 'course-mslearn-ai-01',
        title: 'Microsoft Learn: Azure AI & Generative AI Fundamentals',
        provider: 'Microsoft Learn',
        platform: 'Microsoft Learn',
        track: 'ai-deeplearning',
        faculty: 'computers-ai',
        // Microsoft's own answer says "Microsoft Learn training is free and available to anyone who
        // has an interest to learn about Microsoft products":
        // https://learn.microsoft.com/en-us/training/support/faq (read 2026-12-11).
        isFree: true,
        enrollmentUrl: 'https://learn.microsoft.com/en-us/training/paths/get-started-with-artificial-intelligence-on-azure/',
        description: 'Official Microsoft Learn learning path covering core artificial intelligence, machine learning, and generative AI concepts on Azure.'
    },
    {
        id: 'course-google-grow-01',
        title: 'Grow with Google: Digital Marketing & E-Commerce Foundations',
        provider: 'Google',
        platform: 'Grow with Google',
        track: 'digital-marketing',
        faculty: 'commerce',
        isFree: false, // the page states $49 USD a month after a 7 day trial
        source_url: 'https://grow.google/certificates/digital-marketing-ecommerce/',
        freeCheckedAt: '2026-12-08',
        enrollmentUrl: 'https://grow.google/certificates/digital-marketing-ecommerce/',
        description: 'Build foundational digital marketing, analytics, and e-commerce skills directly from Google.'
    },
    {
        id: 'course-eg-edraak-01',
        title: 'Edraak: Business Skills, Entrepreneurship & Career Readiness',
        provider: 'Edraak',
        platform: 'Edraak',
        track: 'entrepreneurship',
        faculty: 'commerce',
        isFree: true,
        source_url: 'https://www.edraak.org/en/',
        freeCheckedAt: '2026-12-08',
        enrollmentUrl: 'https://www.edraak.org/en/',
        description: 'Open access regional courses from Edraak covering entrepreneurship, workplace readiness, and professional communication.'
    },
    {
        id: 'course-eg-depi-01',
        title: 'DEPI: Digital Egypt Pioneers Initiative — AI, Cloud & Software Tracks',
        provider: 'MCIT Egypt (DEPI)',
        platform: 'DEPI Egypt',
        track: 'cloud-devops',
        faculty: 'computers-ai',
        isFree: null,
        enrollmentUrl: 'https://depi.gov.eg/',
        description: 'Egypt Ministry of Communications (MCIT) flagship scholarship empowering university students with applied AI, cloud, data, and software engineering tracks.'
    },
    {
        id: 'course-design-01',
        title: 'MIT OpenCourseWare: Visual Communication & Design Foundations',
        provider: 'Massachusetts Institute of Technology',
        platform: 'MIT OpenCourseWare',
        track: 'graphic-design',
        faculty: 'design',
        isFree: null,
        enrollmentUrl: 'https://ocw.mit.edu/courses/4-021-design-studio-how-to-design-spring-2015/',
        description: 'Explore core visual design principles, composition, spatial thinking, and studio critique methods.'
    },
    {
        id: 'course-eng-civil-01',
        title: 'MIT OpenCourseWare: Mechanics & Civil Structural Engineering',
        provider: 'Massachusetts Institute of Technology',
        platform: 'MIT OpenCourseWare',
        track: 'civil-engineering',
        faculty: 'engineering',
        // OCW states this course is free, and the MIT Learn connector that owns the row maps that
        // to true. This curated entry carries the same enrollmentUrl and is merged in after the
        // stored row, so a null here replaced the sourced value on every run whose connector did
        // not re-fetch the record.
        isFree: true,
        enrollmentUrl: 'https://ocw.mit.edu/courses/1-050-engineering-mechanics-i-fall-2007/',
        description: 'Foundational civil and structural engineering mechanics covering stress, strain, trusses, and material behavior.'
    },
    {
        id: 'course-med-01',
        title: 'Stanford Medicine: Foundations of Clinical & Public Health',
        provider: 'Stanford University',
        platform: 'Stanford Online',
        track: 'medicine-healthcare',
        faculty: 'medicine',
        isFree: null,
        enrollmentUrl: 'https://online.stanford.edu/explore?topic%5B%5D=health-and-medicine',
        description: 'Explore evidence-based medicine, clinical trials, and modern healthcare innovation from Stanford faculty.'
    },
    {
        id: 'course-agri-01',
        title: 'FAO elearning Academy: Sustainable Agriculture & Food Systems',
        provider: 'Food and Agriculture Organization (FAO)',
        platform: 'FAO elearning Academy',
        track: 'sustainable-agriculture',
        faculty: 'agriculture',
        isFree: null,
        enrollmentUrl: 'https://elearning.fao.org/',
        description: 'Free certified courses on climate-smart agriculture, irrigation, soil conservation, and agribusiness.'
    }
];

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function fetchUrl(url, redirectsLeft = 4) {
    return new Promise((resolve) => {
        let parsed;
        try {
            parsed = new URL(url);
        } catch {
            return resolve({ status: 0, finalUrl: url, body: '', error: 'Invalid URL' });
        }

        const client = parsed.protocol === 'http:' ? http : https;
        const req = client.get(
            url,
            { headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/json;q=0.9,*/*;q=0.8' }, timeout: REQUEST_TIMEOUT_MS },
            (res) => {
                if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirectsLeft > 0) {
                    res.resume();
                    const nextUrl = new URL(res.headers.location, url).toString();
                    return resolve(fetchUrl(nextUrl, redirectsLeft - 1));
                }
                let body = '';
                res.setEncoding('utf8');
                res.on('data', (chunk) => {
                    if (body.length < 6000000) body += chunk;
                });
                res.on('end', () => resolve({ status: res.statusCode, finalUrl: url, headers: res.headers, body }));
            }
        );
        req.on('error', (err) => resolve({ status: 0, finalUrl: url, body: '', error: err.message }));
        req.on('timeout', () => {
            req.destroy();
            resolve({ status: 0, finalUrl: url, body: '', error: 'Timeout' });
        });
    });
}

function isSoft404(html = '', finalUrl = '') {
    const lowerUrl = (finalUrl || '').toLowerCase();
    if (/\/(404|not-found|error)\b/.test(lowerUrl)) return true;
    const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
    const title = (titleMatch ? titleMatch[1] : '').toLowerCase();
    const snippet = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').slice(0, 6000).toLowerCase();
    const soft404Patterns = [
        /\b404\s*(error|not found|page)\b/,
        /\bpage\s+not\s+found\b/,
        /\boops[!,.]?\s+(we\s+couldn'?t|that\s+page|something\s+went\s+wrong|page\s+not)/,
        /\bthis\s+page\s+(doesn'?t|does\s+not)\s+exist\b/,
        /\bno\s+longer\s+(available|accepting|open)\b/,
        /\bjob\s+(has\s+expired|is\s+closed|not\s+found)\b/,
        /\bposition\s+(has\s+been\s+filled|closed)\b/
    ];
    return soft404Patterns.some(rx => rx.test(title) || rx.test(snippet));
}

function fetchBinaryUrl(url, redirectsLeft = 4) {
    return new Promise((resolve) => {
        let parsed;
        try {
            parsed = new URL(url);
        } catch {
            return resolve({ status: 0, buffer: null, contentType: '' });
        }
        const client = parsed.protocol === 'http:' ? http : https;
        const req = client.get(
            url,
            { headers: { 'User-Agent': USER_AGENT, Accept: 'image/*,*/*;q=0.8' }, timeout: REQUEST_TIMEOUT_MS },
            (res) => {
                if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirectsLeft > 0) {
                    res.resume();
                    const nextUrl = new URL(res.headers.location, url).toString();
                    return resolve(fetchBinaryUrl(nextUrl, redirectsLeft - 1));
                }
                const chunks = [];
                let totalBytes = 0;
                res.on('data', (chunk) => {
                    totalBytes += chunk.length;
                    if (totalBytes <= 1024 * 1024) chunks.push(chunk);
                });
                res.on('end', () => {
                    resolve({
                        status: res.statusCode,
                        buffer: Buffer.concat(chunks),
                        contentType: (res.headers['content-type'] || '').toLowerCase()
                    });
                });
            }
        );
        req.on('error', () => resolve({ status: 0, buffer: null, contentType: '' }));
        req.on('timeout', () => {
            req.destroy();
            resolve({ status: 0, buffer: null, contentType: '' });
        });
    });
}

function toKebabCase(str) {
    return String(str || '')
        .toLowerCase()
        .replace(/&/g, ' and ')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48);
}

/* The image a page may give a row.
 *
 * Three questions, in the order that costs least: is this page the row's page at all, does it
 * publish an og:image, and is that image on the page's own site or on a CDN recorded for it. The
 * first one is the check that was missing on 13 December: the Universidad Mayor row's URL answered
 * with a slot-gambling document, and the collector took its og:image (a gambling poster on an
 * unrelated ImageKit account) because the only questions asked were "did it answer 200" and "does
 * it read like an error page".
 *
 * A refusal returns no url and a sentence saying which question failed. The caller keeps its
 * fallback (a local plate, the provider's logo, the page's own favicon) and counts the refusal, so
 * the row survives and the reason is in the run's record.
 */
const CDN_REGISTRY = loadCdnRegistry();
function pageImageForRow(res, row) {
    const finalUrl = res.finalUrl || res.url || '';
    const evidence = pageIdentityEvidence(res.body, finalUrl);
    const identity = judgePageIdentity({ ...evidence, finalUrl, url: res.url || finalUrl }, row);
    if (!identity.ok) return { url: '', reason: `the page is not this row's page: ${identity.reason}`, identity };
    const image = extractOgImage(res.body, finalUrl);
    if (!image) return { url: '', reason: 'the page publishes no og:image', identity };
    const source = imageBelongsToPage(image, finalUrl, { registry: CDN_REGISTRY });
    if (!source.ok) return { url: '', reason: source.reason, image, identity };
    return { url: image, reason: '', identity };
}

// Coursera states the category itself, in `domainTypes[].domainId` and `domainTypes[].subdomainId`,
// and the API call below asks for that field. This table is the whole of the rule: a course takes
// the faculty and track its own domain names. A course can carry more than one entry, and the first
// one is the source's primary, so that is the one that decides. Every slug on the right is one the
// catalogue and the track filter already use, so a card, a chart and the count that produced it keep
// naming the same track. A domain or subdomain that is not in this table is unknown, and unknown is a
// real answer: the row ships with no faculty and no track rather than one we made up.
const COURSERA_CATEGORY = {
    'computer-science/software-development': ['computers-ai', 'software-engineering'],
    'computer-science/algorithms': ['computers-ai', 'software-engineering'],
    'computer-science/design-and-product': ['computers-ai', 'ui-ux-design'],
    'computer-science/mobile-and-web-development': ['computers-ai', 'web-development'],
    'computer-science/computer-security-and-networks': ['computers-ai', 'cybersecurity'],
    'information-technology/cloud-computing': ['computers-ai', 'cloud-devops'],
    'information-technology/security': ['computers-ai', 'cybersecurity'],
    'information-technology/support-and-operations': ['computers-ai', 'cloud-devops'],
    'information-technology/networking': ['computers-ai', 'networking'],
    'information-technology/data-management': ['data', 'data-science'],
    'data-science/data-analysis': ['data', 'data-science'],
    'data-science/probability-and-statistics': ['data', 'data-science'],
    'data-science/machine-learning': ['computers-ai', 'ai-deeplearning'],
    'business/leadership-and-management': ['business', 'business'],
    'business/business-essentials': ['business', 'business'],
    'business/business-strategy': ['business', 'business'],
    'business/marketing': ['business', 'digital-marketing'],
    'business/finance': ['business', 'fintech'],
    'business/entrepreneurship': ['business', 'entrepreneurship'],
    'personal-development/personal-development': ['general', 'general'],
    'arts-and-humanities/music-and-art': ['general', 'humanities'],
    'arts-and-humanities/philosophy': ['general', 'humanities'],
    'arts-and-humanities/history': ['general', 'humanities'],
    'social-sciences/education': ['general', 'education'],
    'social-sciences/governance-and-society': ['law', 'humanities'],
    'social-sciences/law': ['law', 'corporate-law'],
    'social-sciences/economics': ['business', 'fintech'],
    'social-sciences/psychology': ['medicine', 'health'],
    'life-sciences/public-health': ['medicine', 'public-health'],
    'life-sciences/patient-care': ['medicine', 'medicine-healthcare'],
    'life-sciences/healthcare-management': ['medicine', 'health'],
    'life-sciences/health-informatics': ['medicine', 'health'],
    'life-sciences/psychology': ['medicine', 'health'],
    'life-sciences/nutrition': ['medicine', 'health'],
    'life-sciences/basic-science': ['science', 'science'],
    'life-sciences/research': ['science', 'science'],
    'life-sciences/animal-health': ['agriculture', 'sustainable-agriculture'],
    'language-learning/learning-english': ['languages', 'english-communication'],
    'language-learning/other-languages': ['languages', 'global-languages'],
    'math-and-logic/math-and-logic': ['science', 'science'],
    'physical-science-and-engineering/mechanical-engineering': ['engineering', 'mechanical-engineering'],
    'physical-science-and-engineering/electrical-engineering': ['engineering', 'electrical-engineering'],
    'physical-science-and-engineering/physics-and-astronomy': ['science', 'science'],
    'physical-science-and-engineering/chemistry': ['science', 'science'],
    'physical-science-and-engineering/environmental-science-and-sustainability': ['science', 'science'],
    'physical-science-and-engineering/research-methods': ['science', 'science'],
};

// A subdomain this table does not name still has a domain that does, and the domain is the source's
// own statement too. That is the coarser answer, never a different one.
const COURSERA_DOMAIN_FALLBACK = {
    'computer-science': ['computers-ai', 'software-engineering'],
    'information-technology': ['computers-ai', 'cloud-devops'],
    'data-science': ['data', 'data-science'],
    'business': ['business', 'business'],
    'personal-development': ['general', 'general'],
    'arts-and-humanities': ['general', 'humanities'],
    'social-sciences': ['general', 'general'],
    'life-sciences': ['medicine', 'health'],
    'language-learning': ['languages', 'global-languages'],
    'math-and-logic': ['science', 'science'],
    'physical-science-and-engineering': ['engineering', 'engineering'],
};

function categoryFromDomainTypes(domainTypes = []) {
    for (const entry of (Array.isArray(domainTypes) ? domainTypes : [])) {
        const domainId = String((entry && entry.domainId) || '').trim().toLowerCase();
        if (!domainId) continue;
        const subdomainId = String((entry && entry.subdomainId) || '').trim().toLowerCase();
        const exact = COURSERA_CATEGORY[`${domainId}/${subdomainId}`];
        if (exact) return { faculty: exact[0], track: exact[1] };
        const coarse = COURSERA_DOMAIN_FALLBACK[domainId];
        if (coarse) return { faculty: coarse[0], track: coarse[1] };
    }
    // The source stated no domain. This used to return computers-ai/ai-deeplearning for every row
    // it did not recognise, which is where most of the wrong categories on the cards came from.
    return { faculty: '', track: '' };
}

// The internship boards state no category at all: their feed carries a title, a description and
// employment labels, and nothing that names a field of study. This reads the posting's own words,
// and it is the only place in this file that infers a category instead of reading one. A course
// never comes through here.
function inferCategoryFromText(title = '', description = '') {
    const text = `${title} ${description}`.toLowerCase();

    // Graphic Design, Photoshop, Video Editing & UI/UX
    if (/\bphotoshop|illustrator|graphic design|typography|canva|indesign|figma|ui\/ux|ux design\b/.test(text)) {
        const sub = /\bphotoshop|illustrator|indesign\b/.test(text) ? 'photoshop-illustration' : /\bui\/ux|ux|figma\b/.test(text) ? 'ui-ux-design' : 'graphic-design';
        return { faculty: 'design', track: sub };
    }
    if (/\bvideo editing|premiere|after effects|davinci|motion graphics|animation|filmmaking\b/.test(text)) {
        return { faculty: 'design', track: 'video-editing' };
    }
    // Agriculture & Agritech
    if (/\bagricultur|agritech|agronomy|crop|soil science|irrigation|horticulture|livestock|food security|sustainable farming\b/.test(text)) {
        return { faculty: 'agriculture', track: /\btech|smart|precision|drone\b/.test(text) ? 'agritech' : 'sustainable-agriculture' };
    }
    // Medicine & Healthcare
    if (/\bmedicine|medical|clinical|nursing|anatomy|pathology|pharmacology|healthcare|epidemiology|public health|surgery|radiology|dentistry\b/.test(text)) {
        return { faculty: 'medicine', track: /\bpublic health|epidemiology\b/.test(text) ? 'public-health' : 'medicine-healthcare' };
    }
    // Languages & Communication
    if (/\benglish for|ielts|toefl|academic writing|spanish|french|german|arabic language|business english|linguistics|communication skills\b/.test(text)) {
        return { faculty: 'languages', track: /\benglish|ielts|toefl\b/.test(text) ? 'english-communication' : 'global-languages' };
    }
    // Law
    if (/\blaw|legal|arbitration|gdpr|compliance|intellectual property|contract|constitutional\b/.test(text)) {
        return { faculty: 'law', track: /\bcyber|gdpr|data privacy|digital\b/.test(text) ? 'cyberlaw' : 'corporate-law' };
    }
    // Engineering (Civil, Mechanical, Electrical, Embedded, Renewable)
    if (/\bcivil engineering|structural|autocad|revit|geotechnical|construction|bridge|hydraulics\b/.test(text)) {
        return { faculty: 'engineering', track: 'civil-engineering' };
    }
    if (/\bmechanical|solidworks|thermodynamics|fluid mechanics|cad|cam|manufacturing|mechatronics\b/.test(text)) {
        return { faculty: 'engineering', track: 'mechanical-engineering' };
    }
    if (/\belectrical|power systems|electronics|circuit|pcb|signal processing|vlsi|control systems\b/.test(text)) {
        return { faculty: 'engineering', track: 'electrical-engineering' };
    }
    if (/\bembedded|iot|robotics|solar|renewable|plc\b/.test(text)) {
        return { faculty: 'engineering', track: /\bsolar|renewable|energy|grid\b/.test(text) ? 'renewable-energy' : 'embedded-systems' };
    }
    // Business & Finance
    if (/\bfinance|accounting|marketing|management|mba|fintech|seo|supply chain\b/.test(text)) {
        if (/\bmarketing|seo|social media|brand\b/.test(text)) return { faculty: 'business', track: 'digital-marketing' };
        return { faculty: 'business', track: 'fintech' };
    }
    // Science
    if (/\bbioinformatics|genomic|biology|chemistry|physics|genetics\b/.test(text)) {
        return { faculty: 'science', track: 'bioinformatics' };
    }
    // Computing & AI
    if (/\bsecurity|cyber|penetration|soc|cryptography|network\b/.test(text)) {
        return { faculty: 'computers-ai', track: 'cybersecurity' };
    }
    if (/\bcloud|kubernetes|docker|devops|aws|azure|terraform|linux\b/.test(text)) {
        return { faculty: 'computers-ai', track: 'cloud-devops' };
    }
    if (/\bweb|react|javascript|html|css|django|node|frontend|fullstack\b/.test(text)) {
        return { faculty: 'computers-ai', track: 'fullstack-web' };
    }
    return { faculty: 'computers-ai', track: 'ai-deeplearning' };
}


function inferSkills(title, description) {
    /* The rule lives in one place, beside this file: scripts/ingestion/lib/skill-match.js. The
       recompute that rewrites the catalogue's stored skills calls the same function, so a row
       written today and a row rewritten tonight cannot disagree about what a course teaches. */
    return skillMatch.inferSkills(title, description);
}

async function ingestCourseraPages(maxPages = 5, pageSize = 100) {
    const courses = [];
    /* Rows written in Arabic, collected for the Arabic catalogue instead of being dropped here. */
    const arabicCourses = [];
    const partnerLogoMap = new Map();
    const stat = statSource('coursera');
    let start = 0;
    let page = 0;

    while (maxPages === 0 || page < maxPages) {
        const apiUrl = `https://api.coursera.org/api/courses.v1?start=${start}&limit=${pageSize}&includes=partnerIds&fields=name,slug,description,photoUrl,workload,certificates,domainTypes,partnerIds,primaryLanguages`;
        stat.requested += 1;
        const res = await fetchUrl(apiUrl);
        if (res.status !== 200 || !res.body) {
            console.warn(`[Coursera API] Stopped at start=${start} (HTTP ${res.status})`);
            recordError('coursera', `HTTP ${res.status}${res.error ? ` ${res.error}` : ''} at start=${start}`);
            break;
        }

        let payload;
        try {
            payload = JSON.parse(res.body);
        } catch {
            recordError('coursera', `unparseable JSON at start=${start}`);
            break;
        }

        const partnerMap = new Map();
        for (const p of (payload.linked && payload.linked['partners.v1']) || []) {
            // the API returns some partner names with a trailing space ("Board Infinity "), which
            // reaches the card as a label nobody can see and breaks every exact match against the
            // provider registry: 43 catalogue rows named a provider the registry does not hold.
            const partnerName = String(p.name === null || p.name === undefined ? '' : p.name).trim();
            partnerMap.set(String(p.id), partnerName);
            const logoUrl = p.squareLogo || p.logo || p.rectangularLogo || '';
            // keyed by the trimmed name, because the row's provider is the trimmed one and the
            // logo lookup is by provider name
            if (partnerName && logoUrl && !partnerLogoMap.has(partnerName)) {
                partnerLogoMap.set(partnerName, logoUrl);
            }
        }

        const elements = payload.elements || [];
        stat.fetched += elements.length;
        if (elements.length === 0) break;

        for (const item of elements) {
            if (!item.slug || !item.name || !item.photoUrl) { countReject('coursera', 'missing slug, name or photo'); continue; }
            const partnerNames = (item.partnerIds || [])
                .map(id => partnerMap.get(String(id)))
                .filter(Boolean);
            // A course attributed to a partner that does not exist is worse than a course we do not
            // list, so a row with no partner is skipped rather than given a made-up one.
            if (partnerNames.length === 0) { countReject('coursera', 'no resolvable partner'); continue; }
            // The source lists the course's partners in order, the first being the one that owns
            // the course. Joining them into "A & B" produced a provider string no provider row
            // carries: the course kept its label, lost its provider, its listing, its region and its
            // logo, and failed tests/data-inputs.test.js, which asks every catalogue provider name
            // to resolve to a provider row. The co-partners stay credited on the course page.
            const provider = partnerNames[0];
            const { faculty, track } = categoryFromDomainTypes(item.domainTypes);
            const primaryLangs = Array.isArray(item.primaryLanguages) ? item.primaryLanguages : [];
            // Language is only what the source states. No stated languages means no language claim:
            // defaulting to English is what labelled non-Latin courses English.
            const langLabel = languageLabel(primaryLangs);
            const region = regionForProvider(provider);
            // Free status is only what the feed states. A row with no audit or free option stated
            // carries null, which means "the source said neither", not "probably paid".
            const certificate = certificateLabel(item.certificates);

            const enrollmentUrl = `https://www.coursera.org/learn/${item.slug}`;
            // A URL the link check recorded as 404 does not go back into the catalogue.
            if (linkCheck.dead.has(linkKey(enrollmentUrl))) {
                countReject('coursera', 'recorded 404 by the course link check');
                continue;
            }
            /* A course written in Arabic is not a course this catalogue cannot list: it is a course
               that belongs to the Arabic catalogue, which is a list of its own beside this one
               (frontend/data/courses-arabic.json, seeded by backend/seed/seed.js). It used to be
               dropped here by a bare `continue` on the script test, so every Arabic Coursera course
               reached neither list. The gates above are the same gates the English rows face: a
               slug, a name, a photograph, a partner that resolves, and a link the check has not
               recorded as dead - an Arabic course pointing at a 404 is the same fault in another
               language, and a second language is not a place to put rows the first one refused. */
            if (/[\u0600-\u06FF]/.test(item.name) || /[\u0600-\u06FF]/.test(item.description || '')) {
                arabicCourses.push({
                    /* `coursera-<id>` is this row's identity in the harvest; the curated rows in the
                       Arabic file carry `ar-coursera-<n>`, so a harvested row can never collide with
                       one a person chose. */
                    id: `coursera-${item.id}`,
                    title: item.name.trim(),
                    provider,
                    platform: 'Coursera',
                    language: 'Arabic',
                    compact: true,
                    enrollmentUrl,
                    source: 'coursera-api',
                    verifiedAt: new Date().toISOString().slice(0, 10),
                    thumbnail: item.photoUrl
                });
                stat.accepted += 1;
                continue;
            }
            const row = {
                id: `coursera-${item.id}`,
                title: item.name.trim(),
                provider,
                platform: 'Coursera',
                track,
                faculty,
                isFree: certificate ? true : null,
                certificate,
                // The feed states both on every record it returns: workload is the duration the
                // card prints, primaryLanguages is the language. Neither was carried onto the row,
                // so a re-fetch replaced a stored duration and language with nothing.
                duration: String(item.workload || '').trim(),
                language: langLabel,
                region,
                enrollmentUrl,
                thumbnail: item.photoUrl,
                skills: inferSkills(item.name, item.description || '', track),
                /* The API is where this text was read, so the row says so. Without it the shipped
                   catalogue cannot tell "Create user stories in Trello." - the provider's own
                   sentence - from "test", and the stub rule has to guess from a character count. */
                description: stripPlatformAnnouncements(item.description || ''),
                descriptionSource: String(item.description || '').trim() ? 'coursera-api' : undefined
            };
            // The link check saw this URL redirect to /projects/: the row says what it is.
            if (linkCheck.projects.has(linkKey(enrollmentUrl))) row.type = 'Guided Project';
            courses.push(row);
            stat.accepted += 1;
        }

        page++;
        if (!payload.paging || !payload.paging.next) break;
        start = Number(payload.paging.next);
        if (!Number.isFinite(start)) break;
        await sleep(RATE_LIMIT_DELAY_MS);
    }

    return { courses, arabicCourses, partnerLogoMap };
}

// The catalogue holds Coursera rows that no single run re-fetches: one run's page window covers a
// slice of the catalogue, and every row outside it keeps whatever category it was given the day it
// was stored. Re-reading those rows from the source's own domainTypes is what stops a corrected rule
// from leaving the shipped rows behind. The API answers fifty ids in one request, so this is a
// bounded number of requests, not a sweep of the catalogue.
/* THE ORDER THE EXPORTER WRITES, PUT BACK IN ONE PLACE.
 *
 * backend/lib/dataset-shapes.js writes a row in the order the seed stored, and appends
 * descriptionSource after that; source_url sits immediately before it. tests/catalogue-key-order
 * holds every copy to it, because a row in any other order is a row somebody shaped by hand rather
 * than one the export produced.
 *
 * Three passes in this file add a field to a row after its literal was built: the Guided Project tag
 * (`row.type = ...`), the sourced fields carried from the previous copy (`level`, `source_url`) and
 * the category correction. Each appends at the end, so a Coursera row reached the writer as
 * "...,description,descriptionSource,type,level,source_url" - 10,230 of them on 24 December, which
 * stopped the nightly at its test step. Rather than have each pass remember where its field belongs,
 * the row is put in the exporter's order once, at the write. */
function orderForExport(row) {
    if (!row || typeof row !== 'object') return row;
    const { descriptionSource, source_url: sourceUrl, ...rest } = row;
    const out = Object.assign({}, rest);
    if (sourceUrl !== undefined && sourceUrl !== null && sourceUrl !== '') out.source_url = sourceUrl;
    if (descriptionSource !== undefined && descriptionSource !== null && descriptionSource !== '') out.descriptionSource = descriptionSource;
    return out;
}

async function reclassifyStoredCoursera(existing) {
    const rows = (Array.isArray(existing) ? existing : [])
        .filter((row) => row && row.platform === 'Coursera' && /^coursera-/.test(String(row.id || '')));
    if (rows.length === 0) return { corrected: [], resolved: 0, unresolved: 0, unknown: 0, requests: 0 };
    const recordsById = new Map();
    let requests = 0;
    for (let i = 0; i < rows.length; i += 50) {
        const batch = rows.slice(i, i + 50).map((row) => String(row.id).slice('coursera-'.length));
        // The same request already reads every stored row's category; workload and primaryLanguages
        // ride along in the same response, so the duration and the language cost no extra request.
        const apiUrl = `https://api.coursera.org/api/courses.v1?ids=${batch.map(encodeURIComponent).join(',')}&fields=domainTypes,workload,primaryLanguages,certificates`;
        requests += 1;
        const res = await fetchUrl(apiUrl);
        if (res.status !== 200 || !res.body) {
            console.warn(`[Coursera reclassify] Stopped at id batch ${Math.floor(i / 50) + 1} (HTTP ${res.status})`);
            recordError('coursera', `reclassify HTTP ${res.status} at id batch ${Math.floor(i / 50) + 1}`);
            break;
        }
        let payload;
        try {
            payload = JSON.parse(res.body);
        } catch {
            recordError('coursera', `unparseable reclassify JSON at id batch ${Math.floor(i / 50) + 1}`);
            break;
        }
        for (const element of (payload.elements || [])) {
            if (!element || !element.id) continue;
            recordsById.set(String(element.id), {
                domains: element.domainTypes || [],
                workload: String(element.workload || '').trim(),
                languages: element.primaryLanguages || [],
                certificates: Array.isArray(element.certificates) ? element.certificates : []
            });
        }
        await sleep(RATE_LIMIT_DELAY_MS);
    }
    const corrected = [];
    let resolved = 0;
    let unknown = 0;
    for (const row of rows) {
        const apiId = String(row.id).slice('coursera-'.length);
        // The source does not list this course any more, so it states no category, duration or
        // language for it either. The row is left exactly as it is: a delisted course is not
        // evidence for a different category, and not evidence that its duration is gone.
        const record = recordsById.get(apiId);
        if (!record) continue;
        resolved += 1;
        const { faculty, track } = categoryFromDomainTypes(record.domains);
        if (!faculty) unknown += 1;
        const next = { ...row };
        let changed = false;
        if (faculty && ((row.faculty || '') !== faculty || (row.track || '') !== track)) {
            next.faculty = faculty;
            next.track = track;
            changed = true;
        }
        // Only what the source states is written; a record with no workload leaves the stored
        // duration alone rather than blanking it.
        if (record.workload && (row.duration || '') !== record.workload) {
            next.duration = record.workload;
            changed = true;
        }
        const language = languageLabel(record.languages);
        if (language && (row.language || '') !== language) {
            next.language = language;
            changed = true;
        }
        // The certificate label is derived the way the page mapper derives it, from what the
        // source's own certificates field states. A stored label the current code cannot produce -
        // "Free Audit / Verified Option" was one - does not survive a run.
        const certificate = certificateLabel(record.certificates);
        if ((row.certificate || '') !== certificate) {
            next.certificate = certificate;
            changed = true;
        }
        // The free claim is derived from that same field, the way the page mapper derives it, so a
        // stored true the source no longer states cannot outlive the run. Twenty-five rows carried
        // one, and every one of them now returns a verified certificate and no free or audit text.
        const isFree = certificate ? true : null;
        if ((row.isFree === undefined ? null : row.isFree) !== isFree) {
            next.isFree = isFree;
            changed = true;
        }
        if (changed) corrected.push(next);
    }
    console.log(`[Coursera reclassify] ${requests} request(s): ${resolved} of ${rows.length} stored row(s) re-read from the source's own domainTypes, workload, primaryLanguages and certificates, ${corrected.length} corrected (category, duration, language, certificate label or free claim), ${unknown} with no domain stated, ${rows.length - resolved} the source no longer lists.`);
    return { corrected, resolved, unresolved: rows.length - resolved, unknown, requests };
}

async function verifyCanonicalOpenCourses() {
    const verified = [];
    const stat = statSource('canonical-open-courses');
    // Seam: with --page-reader=pages the list is read once as documents, and each course takes its
    // verdict and its image from that record. A record carries the same {status, finalUrl, body}
    // shape fetchUrl returns, so the rules below stay the ones that already ship: the soft-404 test,
    // the og:image extraction, the non-stock check. The difference is what the run also gets to keep.
    const pageReads = PAGE_READER === 'pages'
        ? await readPages(CANONICAL_OPEN_COURSES.map(c => c.enrollmentUrl), { browser: 'auto' })
        : new Map();
    for (const course of CANONICAL_OPEN_COURSES) {
        stat.requested += 1;
        const read = pageReads.get(course.enrollmentUrl);
        const res = read || await fetchUrl(course.enrollmentUrl);
        if (read) {
            stat.reader = stat.reader || { http: 0, browser: 0, images: 0, imagesWithAlt: 0, titles: 0, texts: 0 };
            stat.reader[read.tier] = (stat.reader[read.tier] || 0) + 1;
            stat.reader.images += read.images.length;
            stat.reader.imagesWithAlt += read.imagesWithAlt;
            if (read.title) stat.reader.titles += 1;
            if (read.textChars >= 200) stat.reader.texts += 1;
        }
        if (res.status === 200 && !isSoft404(res.body, res.finalUrl)) {
            stat.fetched += 1;
            const pageImage = pageImageForRow(res, course);
            let ogImage = pageImage.url;
            if ((!ogImage || ogImage.includes('unsplash.com')) && course.localFallbackThumbnail) {
                ogImage = course.localFallbackThumbnail;
            }
            if (ogImage && !ogImage.includes('unsplash.com')) {
                const region = regionForProvider(course.provider);
                const language = course.language || '';
                verified.push({
                    ...course,
                    region,
                    language,
                    enrollmentUrl: res.finalUrl || course.enrollmentUrl,
                    thumbnail: ogImage
                });
                stat.accepted += 1;
                console.log(`[Verified Open Course] HTTP 200 | ${course.id} | og:image=${ogImage}`);
            } else {
                countReject('canonical-open-courses', pageImage.reason || 'no non-stock og:image');
                console.warn(`[Skipped Open Course] ${course.id} ${course.enrollmentUrl}: ${pageImage.reason || 'no non-stock og:image'}`);
            }
        } else {
            countReject('canonical-open-courses', res.status === 200 ? 'soft-404' : `HTTP ${res.status}`);
            console.warn(`[Skipped Open Course] HTTP ${res.status} or Soft-404 for ${course.enrollmentUrl}`);
        }
        await sleep(150);
    }
    return verified;
}

const VERIFIED_INTERNSHIP_SOURCES = require('./lib/internship-seeds');

// The hand-written seed rows keep only what their linked page states. A literal duration, price
// claim, language, location, stipend or term in this file is a claim we cannot point at a source
// for, so the fields are dropped rather than trusted.
const SEED_LITERAL_FIELDS = ['duration', 'certificate', 'language', 'skills', 'stipend', 'term', 'location', 'orgLogoText', 'verified', 'region', 'targetFaculty', 'discipline', 'facultyTrack'];
for (const seedRow of [...CANONICAL_OPEN_COURSES, ...VERIFIED_INTERNSHIP_SOURCES]) {
    for (const field of SEED_LITERAL_FIELDS) delete seedRow[field];
}

/* The curated rows carry a description a person wrote. It is a summary, and the text a course's own
   page publishes outranks it - the rule backend/lib/course-enrichment.js states, applied here too
   because this merge is the second place a hand-written text can overwrite a sourced one. The ids are
   held so the merge below can tell a curated row from any other, and the corrections document is read
   so a decision a person recorded still outranks both texts. */
const CURATED_COURSE_IDS = new Set(CANONICAL_OPEN_COURSES.map((course) => String(course.id || '')));
function decidedCourseIds() {
    try {
        const doc = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'database', 'registry', 'course-corrections.json'), 'utf8'));
        return new Set((doc.corrections || []).map((c) => String(c.id)));
    } catch (err) {
        /* the seed fails on an absent corrections document because it is an input to the write; this
           run only needs to know whether a decision exists, and a missing file decides nothing */
        console.warn(`[Catalog] the corrections document could not be read (${err.message}); no curated description is treated as decided`);
        return new Set();
    }
}

function isGenuineInternshipTitle(title = '') {
    const t = String(title).toLowerCase();
    if (/\b(senior|sr\.?|lead|principal|staff|director|manager|head of|vp|chief|architect|iii|iv|mid-level|5\+ years)\b/.test(t)) {
        return false;
    }
    return /\b(intern|internship|summer|trainee|apprentice|student|fellow|co-op|graduate program|early career|entry)\b/.test(t);
}

/**
 * The opportunity type a board posting gets, read from the posting's own words with the site's own
 * rule (backend/lib/opportunity-type.js): a posting that says trainee, training or fellow is a
 * training opportunity, and the rest of the internships this pipeline accepts are internships.
 * The board's employment field is never consulted for it; see the drop below.
 */
function boardOpportunityType({ title, tags } = {}) {
    const words = [title || ''].concat(Array.isArray(tags) ? tags : []).join(' ');
    return opportunityTypeFor(words);
}

/**
 * The line a run prints when a board fills its employment field with something that is not an
 * opportunity type. The label is the board's own record, so it is dropped rather than stored, but
 * a value that no longer fits where it used to go is information about the source: the row, the
 * value and its length all go to the run's output, and the count goes to its run report.
 */
function boardEmploymentLabelNotice({ source, id, employmentType, type }) {
    return typeNotice({ source: source || 'live-board', row: id, field: 'board employment label', value: employmentType, recorded: type });
}

async function ingestLiveBoardInternships(maxItems = 55) {
    const collected = [];
    const seenUrls = new Set();
    const seenTitles = new Set();
    const seenImages = new Set();
    const companyCounts = new Map();

    async function tryPushBoardJob({ source, id, title, company, url, location, description, tags, remote, fallbackLogo, employmentType }) {
        const stat = statSource(source || 'live-board');
        const drop = (reason) => { countReject(source || 'live-board', reason); };
        if (!url || seenUrls.has(url) || collected.length >= maxItems) { drop(!url ? 'no url' : (seenUrls.has(url) ? 'url already seen' : 'run cap reached')); return; }
        // No company name means we would have to invent one, and the name is what the card leads
        // with. Skip the posting instead.
        if (!company || !String(company).trim()) { drop('no company name'); return; }
        if (/[\u0600-\u06FF]/.test(title || '')) { drop('non-Latin title'); return; }
        if (!isGenuineInternshipTitle(title)) { drop('title is not an internship'); return; }

        const cleanTitleKey = String(title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const cleanCompanyKey = String(company || 'partner').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        if (seenTitles.has(cleanTitleKey)) { drop('title already collected'); return; }
        if ((companyCounts.get(cleanCompanyKey) || 0) >= 2) { drop('company cap of two reached'); return; }

        const pageRes = await fetchUrl(url);
        if (pageRes.status !== 200 || isSoft404(pageRes.body, pageRes.finalUrl)) {
            drop(pageRes.status !== 200 ? `apply page HTTP ${pageRes.status}` : 'apply page is a soft 404');
            return;
        }
        stat.fetched += 1;
        /* The board sends the title, the company and the body; the page is asked for its picture.
         * It may only give one when it is the posting the board described - the same test
         * scripts/ingestion/lib/page-reader.js applies to the pages it reads, on the same two
         * facts - and when the picture is on the page's own site or a CDN recorded for it. */
        const pageImage = pageImageForRow(pageRes, { title, company, applyUrl: pageRes.finalUrl || url });
        let ogImage = pageImage.url;
        if (pageImage.reason) {
            drop(pageImage.reason);
            console.warn(`[Internship Board] ${source} ${id} ${url}: ${pageImage.reason}`);
        }
        if ((!ogImage || ogImage.includes('unsplash.com') || seenImages.has(ogImage)) && fallbackLogo && !fallbackLogo.includes('unsplash.com')) {
            ogImage = fallbackLogo;
        }
        if (!ogImage || ogImage.includes('unsplash.com') || seenImages.has(ogImage)) {
            try {
                const host = new URL(pageRes.finalUrl || url).hostname.replace(/^www\./, '');
                if (host) ogImage = `https://www.google.com/s2/favicons?domain=${host}&sz=128`;
            } catch {}
        }
        if (!ogImage || ogImage.includes('unsplash.com')) { drop('no image and no favicon'); return; }

        seenUrls.add(url);
        seenTitles.add(cleanTitleKey);
        seenImages.add(ogImage);
        companyCounts.set(cleanCompanyKey, (companyCounts.get(cleanCompanyKey) || 0) + 1);
        stat.accepted += 1;

        const { faculty, track } = inferCategoryFromText(title, description || '');
        const region = regionForProvider(company);
        const language = '';

        // The opportunity's own type, read from the posting's own words. The board's employment
        // field is the board's vocabulary, not this site's: Arbeitnow writes German contract
        // labels there ("Unbefristeter arbeitsvertrag, hilfstätigkeit / student", 54 characters),
        // and copying that into `type` is what put a value nobody renders into a VARCHAR(40)
        // column and stopped the seed that reads it. It is dropped here, said out loud with the
        // row it came on, and counted in the run's own record.
        const type = boardOpportunityType({ title, tags });
        if (employmentType && !isOpportunityType(employmentType)) {
            stat.droppedFields = stat.droppedFields || {};
            stat.droppedFields['board employment label'] = (stat.droppedFields['board employment label'] || 0) + 1;
            console.log(boardEmploymentLabelNotice({ source, id, employmentType, type }));
        }

        collected.push({
            id,
            title: title.trim(),
            orgName: company.trim(),
            orgLogoText: '',
            type,
            discipline: faculty,
            facultyTrack: faculty,
            track,
            targetFaculty: faculty.replace(/-/g, ' '),
            // The boards send their posting body as HTML, and some of them send it already escaped,
            // so dropping the tags alone left "&lt;p&gt;" in a description the page then escaped
            // again and the student read as brackets. toPlainText reads the same HTML the page
            // would: it drops the tags, decodes the entities, and collapses the run of spaces the
            // markup left behind.
            desc: toPlainText(description || ''),
            applyUrl: pageRes.finalUrl || url,
            stipend: '',
            term: '',
            location: location || '',
            region,
            language,
            skills: (Array.isArray(tags) && tags.length > 0) ? tags.slice(0, 5) : inferSkills(title, description || '', track),
            imageUrl: ogImage,
            thumbnail: ogImage,
            // This records that we fetched the page, nothing more. It is not a verification of the
            // opportunity and it never renders as a tick.
            link_checked_at: new Date().toISOString().slice(0, 10)
        });
        await sleep(80);
    }

    /* 1. The Muse Public Internships API - REMOVED 2026-12-12, because the source is gone.
     *
     * This block called https://www.themuse.com/api/public/jobs?level=Internship&page=1..2 for two
     * postings a run. Asked directly on 2026-12-12: every path under that address answers 404 with
     * their own Next.js error page (<html id="__next_error__">), with and without level, page or an
     * api_key, and api.themuse.com does not resolve at all. So it was not a quiet source or a
     * refusal - there is nothing there to call.
     *
     * Nothing was lost by removing it: no shipped row carries an opp-muse- id in any copy of
     * opportunities.json, so the source had been returning nothing it could keep. It was still
     * failing into the run report every night, which is worse than a missing source: a check that
     * is always red teaches a reader to skip the check.
     *
     * Removed rather than disabled, so nobody re-enables it from a stale list. If The Muse issues a
     * keyed API later, the block is in this file's history under 2026-12-12 and the shape above is
     * what it needs: a title, a company, a location, and never an invented one.
     */

    // 2. Arbeitnow Public API (pages 1-3)
    for (let page = 1; page <= 3 && collected.length < maxItems; page++) {
        try {
            const stat = statSource('arbeitnow');
            stat.requested += 1;
            const res = await fetchUrl(`https://www.arbeitnow.com/api/job-board-api?page=${page}`);
            if (res.status === 200 && res.body) {
                let payload;
                try {
                    payload = JSON.parse(res.body);
                } catch (err) {
                    recordError('arbeitnow', 'answered with something that is not JSON');
                    continue;
                }
                const jobs = Array.isArray(payload.data) ? payload.data : [];
                stat.fetched += jobs.length;
                const filtered = jobs.filter(j => {
                    const hay = `${j.title || ''} ${(j.tags || []).join(' ')}`.toLowerCase();
                    return /\b(intern|internship|trainee|working student|junior|graduate|apprentice)\b/.test(hay);
                });
                const notInternships = jobs.length - filtered.length;
                if (notInternships > 0) {
                    stat.rejected['title and tags are not an internship'] = (stat.rejected['title and tags are not an internship'] || 0) + notInternships;
                }
                for (const job of filtered) {
                    if (collected.length >= maxItems) break;
                    await tryPushBoardJob({
                        source: 'arbeitnow',
                        id: `opp-board-${toKebabCase(job.slug).slice(0, 32)}`,
                        title: job.title,
                        company: job.company_name,
                        url: job.url,
                        location: job.location || '',
                        description: job.description,
                        tags: job.tags,
                        remote: Boolean(job.remote),
                        employmentType: Array.isArray(job.job_types) ? job.job_types.join(', ') : (job.job_types || '')
                    });
                }
            }
        } catch (err) {
            recordError('arbeitnow', err.message);
            console.warn(`[Internship Board] Arbeitnow page ${page} warning: ${err.message}`);
        }
    }

    // 3. Greenhouse Public Job Boards (verified HTTP 200 internships & early career)
    const greenhouseBoards = ['coursera', 'figma', 'databricks', 'cloudflare', 'gitlab', 'twilio', 'stripe'];
    for (const board of greenhouseBoards) {
        if (collected.length >= maxItems) break;
        try {
            const stat = statSource('greenhouse-internships');
            stat.requested += 1;
            // content=true is what makes the feed state the posting's own text. Without it the
            // description had to be written by us, and the sentence we wrote is not the posting.
            const res = await fetchUrl(`https://boards-api.greenhouse.io/v1/boards/${board}/jobs?content=true`);
            if (res.status === 200 && res.body) {
                let payload;
                try {
                    payload = JSON.parse(res.body);
                } catch (err) {
                    recordError('greenhouse-internships', 'answered with something that is not JSON');
                    continue;
                }
                const jobs = Array.isArray(payload.jobs) ? payload.jobs : [];
                stat.fetched += jobs.length;
                const filtered = jobs.filter(j => /\b(intern|internship|university|graduate|early career|apprentice)\b/i.test(j.title || '')).slice(0, 6);
                const skipped = jobs.filter(j => !/\b(intern|internship|university|graduate|early career|apprentice)\b/i.test(j.title || '')).length;
                if (skipped > 0) stat.rejected['title is not an internship'] = (stat.rejected['title is not an internship'] || 0) + skipped;
                for (const job of filtered) {
                    if (collected.length >= maxItems) break;
                    const companyName = board.charAt(0).toUpperCase() + board.slice(1);
                    await tryPushBoardJob({
                        source: 'greenhouse-internships',
                        id: `opp-gh-${board}-${job.id}`,
                        title: job.title,
                        company: companyName,
                        url: job.absolute_url,
                        location: (job.location && job.location.name) || 'Global / Remote',
                        description: job.content || '',
                        tags: [companyName, 'Internship', 'Early Career'],
                        remote: ((job.location && job.location.name) || '').toLowerCase().includes('remote'),
                        fallbackLogo: `https://www.google.com/s2/favicons?domain=${board}.com&sz=128`
                    });
                }
            } else {
                recordError('greenhouse-internships', `${board}: HTTP ${res.status}`);
            }
        } catch (err) {
            recordError('greenhouse-internships', err.message);
            console.warn(`[Internship Board] Greenhouse ${board} warning: ${err.message}`);
        }
    }

    return collected;
}

async function verifyAndPruneOpportunities() {
    const verified = [];
    const seedStat = statSource('seed-internships');
    for (const opp of VERIFIED_INTERNSHIP_SOURCES) {
        seedStat.requested += 1;
        /* No "deadline passed" rejection: these rows carry no deadline, because no page on the
           list publishes one. The check that used to sit here read a date we wrote ourselves and
           dropped the row when our own date arrived - a row retired by a fact we invented. */
        const res = await fetchUrl(opp.applyUrl);
        if (res.status === 200 && !isSoft404(res.body, res.finalUrl)) {
            seedStat.fetched += 1;
            const pageImage = pageImageForRow(res, opp);
            let ogImage = pageImage.url;
            if ((!ogImage || ogImage.includes('unsplash.com')) && opp.localFallbackThumbnail) {
                ogImage = opp.localFallbackThumbnail;
            }
            if (ogImage && !ogImage.includes('unsplash.com')) {
                const region = regionForProvider(opp.orgName);
                const language = opp.language || '';
                verified.push({
                    ...opp,
                    region,
                    language,
                    /* No endDate is derived here. It used to be `opp.deadline || ''`, so the card's
                       "Apply by" line and the details page's "Ends" tile both printed a date the
                       seed list had written by hand. A row ends when its page says it ends. */
                    applyUrl: res.finalUrl || opp.applyUrl,
                    imageUrl: ogImage,
                    thumbnail: ogImage
                });
                seedStat.accepted += 1;
                console.log(`[Verified Internship] HTTP 200 | ${opp.id} | og:image=${ogImage.slice(0, 75)}`);
            } else {
                countReject('seed-internships', pageImage.reason || 'no non-stock og:image');
                if (pageImage.reason) console.warn(`[Skipped Internship] ${opp.id} ${opp.applyUrl}: ${pageImage.reason}`);
            }
        } else {
            countReject('seed-internships', res.status === 200 ? 'soft-404' : `HTTP ${res.status}`);
            console.warn(`[Skipped Internship] HTTP ${res.status} or Soft-404 for ${opp.applyUrl}`);
        }
        await sleep(150);
    }

    const liveBoardOpps = await ingestLiveBoardInternships(55);
    const seenApplyUrls = new Set(verified.map(o => o.applyUrl));
    for (const liveOpp of liveBoardOpps) {
        if (!seenApplyUrls.has(liveOpp.applyUrl)) {
            seenApplyUrls.add(liveOpp.applyUrl);
            verified.push(liveOpp);
        }
    }

    fs.mkdirSync(path.dirname(FRONTEND_OPPORTUNITIES_FILE), { recursive: true });
    if (verified.length > 0) {
        /* The two shipped copies are written together at the end of every run, so a collision between
         * them is a tree somebody edited by hand between runs. The registry copy is the newer of the
         * two, and it is the one that wins, which is what this merge did before it keyed by id. */
        const existingOpportunities = mergeRecords(
            readJsonArray(FRONTEND_OPPORTUNITIES_FILE),
            readJsonArray(OPPORTUNITIES_FILE),
            opportunityIdKey,
            { sides: ['shipped', 'registry copy'], label: 'Opportunities' }
        ).records;
        /* The curated record wins over the fetched one. A collision here means the posting is one
         * record with two applyUrls: the catalogue already holds the row a person curated, and this
         * run's fetch is a re-verification of it, so the curated record is the survivor and the
         * fetched record that loses is named in the output. This is the same precedence the repository
         * already gives a hand-written record in database/registry/course-corrections.json over the
         * harvest it corrects. */
        const { records: keptOpportunities, dropped } = mergeRecords(existingOpportunities, verified, opportunityIdKey, {
            label: 'Opportunities',
            keepExisting: true,
            sides: ['curated', 'fetched'],
        });
        // A posting whose id is opp-<board slug>-<job id> was written by a harvest that had the slug
        // and not the board's name, so it capitalised the slug: "Andurilindustries". The one table
        // that knows what those boards are called is BOARDS in ats-jobs-ingestion.js, and
        // backend/lib/board-names.js reads it. The name is corrected here, on every run, so the
        // document the seed reads carries the company's name and not a slug with a capital letter.
        let boardNamesCorrected = 0;
        for (const row of keptOpportunities) {
            const company = companyForSlug(slugOfOpportunity(row));
            if (company && row.orgName !== company) {
                boardNamesCorrected += 1;
                row.orgName = company;
            }
        }
        if (boardNamesCorrected > 0) console.log(`[Opportunities] ${boardNamesCorrected} row(s) named from the board table instead of a capitalised slug.`);
        /* ONE POSTING, ONE CARD. Two harvests gave one internship two ids (opp-gh-cloudflare-8245197
         * and opp-cloudflare-8245197), so the page drew the same Cloudflare role twice in one row
         * with two descriptions. The identity is what a reader can open - title, organisation and
         * place, where a row that states no place cannot contradict one that does, and where a
         * requisition splits two places but never one (backend/lib/posting-identity.js has the
         * measurement: 307 rows, 6 duplicates, 5 groups). The curated row survives, because the
         * merge above put the existing record first. */
        const deduped = dedupePostings(keptOpportunities, { prefer: preferRicher });
        if (deduped.dropped.length) {
            console.log(`[Opportunities] ${deduped.dropped.length} row(s) were the same posting as another and are not written: ${deduped.dropped.slice(0, 5).join(', ')}${deduped.dropped.length > 5 ? ', ...' : ''}`);
        }
        const serializedOpps = JSON.stringify(deduped.rows.map(normalizeOpportunityImages), null, 2) + '\n';
        fs.writeFileSync(OPPORTUNITIES_FILE, serializedOpps, 'utf-8');
        fs.writeFileSync(FRONTEND_OPPORTUNITIES_FILE, serializedOpps, 'utf-8');
        fs.writeFileSync(REGISTRY_OPPORTUNITIES_FILE, serializedOpps, 'utf-8');
        console.log(`[Opportunities] ${verified.length} verified this run, ${deduped.rows.length} in the catalogue after merge and dedupe${dropped.length ? `, ${dropped.length} row(s) dropped for a repeated id` : ''}.`);
    }

    const db = await getMongoDb();
    let prunedDeadlines = 0;
    if (db && verified.length > 0) {
        const todayIso = new Date().toISOString().slice(0, 10);
        prunedDeadlines = await pruneExpiredOpportunities(db, todayIso);
        if (prunedDeadlines > 0) console.log(`[Opportunities] ${prunedDeadlines} row(s) dropped: the deadline they published has passed.`);
        for (const opp of verified) {
            /* $unset deadline as well as the fallback thumbnail: $set cannot clear a field, so a
               row that already holds one of the hand-written dates keeps it, and the API goes on
               serving a date the seed list no longer states. */
            await db.collection('opportunities').updateOne({ id: opp.id }, { $set: normalizeOpportunityImages(opp), $unset: { localFallbackThumbnail: '', deadline: '', startDate: '' } }, { upsert: true }).catch(() => {});
        }
    }

    // `pruned` is what the database deleted, so the run report cannot disagree with the delete.
    // The seed rows that were dropped before reaching the catalogue are a different number and keep
    // their own name rather than sharing one with it.
    return {
        kept: verified.length,
        pruned: prunedDeadlines,
        seedRejected: Math.max(0, VERIFIED_INTERNSHIP_SOURCES.length - verified.length)
    };
}

/* A deadline is a date the source published, or nothing at all.
 *
 * The prune used to be `deadline < today`, and an empty string sorts before every date string,
 * so the 287 rows whose source published no deadline were deleted as expired on 10 Dec 2026 -
 * while the run logged 0, because the number it logged was computed from the seed-source list
 * and not from the delete. Both halves are fixed here: the predicate can only match a real
 * YYYY-MM-DD earlier than today (the regex excludes "" and null; a BSON date is not a string and
 * Mongo compares it in its own type bracket), and the count returned is the delete's own
 * deletedCount, so a caller cannot report a number the database did not produce.
 */
const DEADLINE_IS_DATE = /^\d{4}-\d{2}-\d{2}$/;

async function pruneExpiredOpportunities(db, todayIso) {
    const result = await db.collection('opportunities')
        .deleteMany({ deadline: { $regex: DEADLINE_IS_DATE, $lt: todayIso } })
        .catch(() => null);
    return result ? result.deletedCount : 0;
}

/* The provider -> domain map that stood here went with the logo fetcher: its only reader was the
   favicon lookup, and a domain guessed from a provider's name is exactly what the 23 December decision
   refuses as a mark's source. Recover it from git if a real mark harvest ever needs it. */;

/**
 * The two labels the catalogue prints on every card, corrected once, where the record is written.
 *
 * A partner name can arrive from the source with a trailing space ("Board Infinity "): invisible on
 * the card and fatal to every exact match against the provider registry, which is how 43 rows came
 * to name a provider the registry does not hold. A language can arrive as English on a course whose
 * title is written in Arabic or Chinese. Both are corrected here so the registry copy, the document
 * the seed reads, and the shipped copy carry the same value; the seed applies the same rule again
 * as a second line of defence for a checkout whose registry was written before this ran.
 */
function normaliseCourseLabels(record) {
    if (!record || typeof record !== 'object') return record;
    const provider = String(record.provider === null || record.provider === undefined ? '' : record.provider).trim();
    const next = provider && provider !== record.provider ? { ...record, provider } : { ...record };
    // a record with no language key keeps no language key: absent and null are different answers
    if (Object.prototype.hasOwnProperty.call(record, 'language')) {
        const language = courseLanguage(record.title, record.language);
        if (language !== record.language) next.language = language;
    }
    return next;
}

async function runIngestionPipeline(options = {}) {
    const maxPages = Number.isFinite(options.maxPages) ? options.maxPages : Number(process.env.INGEST_MAX_PAGES || 12);
    console.log(`--- [Multi-Provider Ingestion Pipeline] Starting (maxPages=${maxPages === 0 ? 'unlimited' : maxPages}) ---`);

    const oppStats = await verifyAndPruneOpportunities();
    const [openCourses, courseraResult] = await Promise.all([
        verifyCanonicalOpenCourses(),
        ingestCourseraPages(maxPages, 100)
    ]);
    const courseraCourses = courseraResult.courses || [];
    const courseraArabic = courseraResult.arabicCourses || [];
    const partnerLogoMap = courseraResult.partnerLogoMap || new Map();

    /* What the provider fetch read, left for this writer. run-providers used to write the registry
       copy itself, which made the record a file with two authors in one step: this harvest then read
       a partial view of the record as the copy on disk it guards against. The fetch hands its rows
       over instead, and this is the only writer of the record. */
    const providerFetched = readJsonArray(PROVIDER_FETCH_FILE);
    if (providerFetched.length) console.log(`[Catalog] ${providerFetched.length} row(s) from the provider fetch joined the merge`);
    // Deduplicate by enrollmentUrl (no artificial 250-item cap)
    //
    // EVERY ROW THAT ENTERS THIS LOOP AND DOES NOT COME OUT IS NAMED. It used to drop in silence, and
    // on 24 December nineteen catalogue rows disappeared here - every one a course whose page answers
    // 200 and whose slug the API still returns - and the only trace was a guard further down saying
    // nineteen rows had left the write. A row lost between the fetch and the merge is the failure this
    // pipeline exists to prevent, and a branch that discards one has to say which branch and which row:
    // the id, the provider and the title are the three things a person needs to go and look.
    const seenUrls = new Map();
    const keptByUrl = new Map();
    const DECIDED = decidedCourseIds();
    const merged = [];
    const discarded = [];
    const describeRow = (c) => `${c && c.id ? c.id : '(no id)'} [${(c && (c.provider || c.platform)) || 'unknown provider'}] "${String((c && c.title) || '').slice(0, 80)}"`;
    for (const c of [...openCourses, ...providerFetched, ...courseraCourses]) {
        if (!c.enrollmentUrl || !c.thumbnail) {
            discarded.push(`${describeRow(c)}: no ${!c.enrollmentUrl ? 'enrollmentUrl' : 'thumbnail'}`);
            continue;
        }
        if (c.enrollmentUrl.includes('/search?q=') || c.thumbnail.includes('unsplash.com')) {
            discarded.push(`${describeRow(c)}: ${c.enrollmentUrl.includes('/search?q=') ? 'the url is a search page' : 'the thumbnail is an unsplash stock photo'}`);
            continue;
        }
        if (seenUrls.has(c.enrollmentUrl)) {
            /* THE PAGE WINS OVER A HAND-WRITTEN SUMMARY, HERE TOO. The curated rows are merged first,
               so the provider's own row for the same course is the one dropped as a duplicate - and
               with it the text the course publishes. On 28 December that left the registry copy holding
               a hand-written summary while the database held the sourced text, and the export refused
               to write the catalogue. The curated row keeps its identity; the description is the
               source's unless a correction decided this id. */
            const keptRow = keptByUrl.get(c.enrollmentUrl);
            const curated = keptRow && CURATED_COURSE_IDS.has(String(keptRow.id || ''));
            const chosen = descriptionFor(keptRow, c, { curated, decided: curated && DECIDED.has(String(keptRow.id || '')) });
            if (keptRow && chosen && chosen !== String(keptRow.description || '').trim()) {
                keptRow.description = chosen;
                console.log(`[Catalog] ${keptRow.id}: the curated summary steps back for the text the course publishes`);
            }
            discarded.push(`${describeRow(c)}: the same enrollmentUrl as ${seenUrls.get(c.enrollmentUrl)}`);
            continue;
        }
        seenUrls.set(c.enrollmentUrl, String(c.id || '(no id)'));
        keptByUrl.set(c.enrollmentUrl, c);
        merged.push(c);
    }
    if (discarded.length) {
        console.log(`[Catalog] ${discarded.length} row(s) entered the merge and did not come out, named with the branch that discarded them: ${discarded.slice(0, 25).join(' | ')}${discarded.length > 25 ? ` | and ${discarded.length - 25} more` : ''}`);
    }

    if (merged.length > 0) {
        fs.mkdirSync(path.dirname(FRONTEND_CATALOG_FILE), { recursive: true });
        // The frontend catalogue is the full one, and the registry copy is the record. The nosql
        // mirror this used to merge against is gone (60c3d498, #3181) and merging against it was
        // wrong even when it existed: it could hold a single thin run, and merging from it alone
        // rewrote the full catalogue down to whatever that run held, which is how the Dec 8 run
        // truncated 8,805 rows to ~1,976.
        /* mergeRecords answers { records, dropped }: the records to keep, and every pair it had to
         * choose between because the two copies disagreed on a row. `dropped` is not waste - it is
         * the only place a hand edit to one copy, made between runs, is reported instead of being
         * overwritten in silence - so it is named here and logged rather than thrown away. */
        /* The same keys the fetch merge uses, for the same reason: two copies of the catalogue that
           disagree about a course's page are one course, and keying them on the page first would keep
           both copies' rows and put one id in the tree twice. */
        const { records: existingCatalogue, dropped: conflictingCatalogue } = mergeRecords(
            readJsonArray(FRONTEND_CATALOG_FILE),
            readJsonArray(REGISTRY_CATALOG_FILE),
            catalogueMergeKeys,
            { label: 'Catalog' }
        );
        if (conflictingCatalogue.length > 0) {
            console.log(`[Catalog] ${conflictingCatalogue.length} row(s) differ between the shipped and the registry copy; the registry copy is kept.`);
        }
        // The feeds this script reads do not state a rating, a review count or a level, so a
        // re-fetch must not wipe a value that was read from the course page and recorded with its
        // source_url. The new record wins where it has something; the sourced value survives where
        // it does not.
        const sourcedFields = ['rating', 'reviewsCount', 'level', 'source_url'];
        /* Keyed by both of a row's identities, not by its page first: a course renamed at the source
           still has to find the row on disk, or the sourced fields read from the old page are lost the
           first night the rename lands. Same rule as the merge below, from the same function. */
        const previousByKey = new Map();
        for (const c of existingCatalogue) {
            for (const key of catalogueMergeKeys(c)) if (!previousByKey.has(key)) previousByKey.set(key, c);
        }
        const previousOf = (row) => {
            for (const key of catalogueMergeKeys(row)) {
                const hit = previousByKey.get(key);
                if (hit) return hit;
            }
            return undefined;
        };
        for (const course of merged) {
            const previous = previousOf(course);
            if (!previous) continue;
            for (const field of sourcedFields) {
                if ((course[field] === undefined || course[field] === '' || course[field] === null) && previous[field]) {
                    course[field] = previous[field];
                }
            }
        }
        // The union keeps a row the feed did not return today, which is what stops a thin run from
        // emptying the catalogue. It must not keep a row the link check recorded as 404: that row is
        // a card pointing at nothing, and the deploy guard fails the run for it (COURSE-DEAD). The
        // evidence file decides, not this script's opinion of the URL.
        const beforePrune = existingCatalogue.length;
        const dead = (c) => Boolean(c.enrollmentUrl) && linkCheck.dead.has(linkKey(c.enrollmentUrl));
        const live = existingCatalogue.filter((c) => !dead(c));
        const prunedDead = beforePrune - live.length;
        if (prunedDead > 0) {
            /* A count is not a record. These rows leave the catalogue because a link check said their
               page answers 404, and the row is the only place its provider and title still exist -
               the same reason the writer names what it loses instead of counting it. On 24 December
               this line said "4 row(s)" and nothing else, and four rows had to be found again by
               diffing two catalogues by hand. */
            const named = existingCatalogue.filter(dead).slice(0, 25)
                .map((c) => `${c.id} [${c.provider || 'unknown provider'}] "${String(c.title || '').slice(0, 80)}" ${c.enrollmentUrl}`);
            console.log(`[Catalog] ${prunedDead} row(s) dropped: the course link check recorded the URL as 404: ${named.join(', ')}${prunedDead > 25 ? `, and ${prunedDead - 25} more` : ''}`);
            /* And recorded, so the writer's guard can tell a removal we made from a row that
               vanished. The url and the status go with the id: a record that says a row went,
               without saying what answered for it, is the silence this whole day was about. */
            recordDropped(existingCatalogue.filter(dead).map((c) => ({
                id: c.id,
                url: c.enrollmentUrl,
                status: 404,
                reason: 'the course link check recorded the URL as 404',
            })), { root: ROOT_DIR });
        }
        // A course's category comes from the source's own field, and a row the source still lists is
        // corrected here whether or not this run re-fetched it.
        const reclassified = await reclassifyStoredCoursera(existingCatalogue);
        if (reclassified.corrected.length > 0) merged.push(...reclassified.corrected);
        // Every incoming record passes through keepStoredFields first, so a re-fetch cannot blank a
        // field it does not read. See the note above the helper for which fields may still be cleared.
        const incoming = merged.map((record) => keepStoredFields(record, previousOf(record)));
        /* The same object return as above: this merge answers { records, dropped }, and the rows it
         * keeps are the ones that ship. `dropped` here is the list of rows this run's fetch and the
         * catalogue disagreed on - normaliseCourseLabels is a formatting step for rows that ship, so
         * it is applied to `records` only; the dropped pairs are already reported by mergeRecords. */
        /* THE CATALOGUE MERGES ON BOTH OF A ROW'S IDENTITIES, AND THE ID IS THE ONE THAT DECIDES.
         * Keyed on `enrollmentUrl || id` alone, a course Coursera renamed - same id, new slug, new
         * title - had two different keys, so both records survived: the stored row under its old page
         * and the fetched row beside it. That is the duplicate that stopped the 29 December nightly at
         * the seed, "Write Effective Copilot Prompts" and "Intelligent Assistant & Communication" under
         * coursera-WeSA8eTKEfG3dBL_x6licQ. The opportunities merge in this same script was moved to the
         * id for the 2026-12-13 failure; the catalogue half is here. The page stays a key because a
         * hand-added row and a harvested row for one course carry different ids and one page.
         */
        const { records: mergedCourses, dropped: replacedCourses } = mergeRecords(live, incoming, catalogueMergeKeys, { label: 'Catalog', collapse: catalogueKeyIsIdentity, identity: catalogueKeyIsIdentity });
        if (replacedCourses.length > 0) {
            console.log(`[Catalog] ${replacedCourses.length} row(s) replaced by this run's fetch.`);
            /* A replacement that changed the course's name or its page is a rename at the source, and
               the run's artifact has to be able to name it: the job log is not a place anyone can read
               after the fact. The row the fetch returned wins on the fields it states, the row the feed
               no longer lists goes, and both sides are written down. */
            /* Both merges count. A tree that already carried the old page and the new one is put right
               by the copy-against-copy merge above, before the fetch is ever set against it, so a
               rename can be applied there and never reach this list - which is how a run could fix the
               row and still not be able to name it. */
            const renamed = [...conflictingCatalogue, ...replacedCourses].filter(({ kept, loser }) => String(kept.title || '') !== String(loser.title || '')
                || String(kept.enrollmentUrl || '') !== String(loser.enrollmentUrl || ''));
            if (renamed.length > 0) {
                recordReplaced(renamed.map(({ key, kept, loser }) => ({
                    id: kept.id || loser.id || key,
                    why: 'the source lists this id once and this run\'s fetch returned it under a different name or page; the fetched row wins on the fields it states',
                    was: { title: loser.title || '', url: loser.enrollmentUrl || '' },
                    now: { title: kept.title || '', url: kept.enrollmentUrl || '' },
                })), { root: ROOT_DIR });
                console.log(`[Catalog] ${renamed.length} of them changed the course's name or its page: ${renamed.slice(0, 5).map(({ kept, loser }) => `${kept.id || loser.id}: "${loser.title || ''}" -> "${kept.title || ''}"`).join(', ')}${renamed.length > 5 ? ', ...' : ''}`);
            }
        }
        /* Every row, not only the ones this run fetched: a URL the link check saw answer /projects/
           is a Guided Project, and a row kept from the copy on disk kept saying course. That is how
           1,898 rows shipped as courses and the deploy guard refused the tree on 24 December. The
           rule lives in backend/lib/guided-projects.js and the repair script calls the same one. */
        const { rows: relabelledCourses, changed: relabelled } = labelGuidedProjects(mergedCourses, linkCheck.projects);
        if (relabelled.length) console.log(`[Catalog] ${relabelled.length} row(s) relabelled as Guided Project from the link check: ${relabelled.slice(0, 5).join(', ')}${relabelled.length > 5 ? ', ...' : ''}`);
        const keptCourses = relabelledCourses.map(normaliseCourseLabels);
        /* The provider name is a join, and it is written in the list's spelling here so a board's own
         * capitals cannot enter the catalogue as a second provider. A name the list does not hold
         * gets a row with no website; see scripts/ingestion/lib/provider-names.js. */
        const { rows: namedCourses, created: owedProviders } = applyProviderNames(keptCourses, providerNameIndexForRun(), providerHeldNamesForRun());
        recordOwedProviders(owedProviders);
        // All three copies are written here, in one run, so none of them can lag the others. The
        // registry copy was declared canonical by scripts/sync-registry-data.js and written by
        // nobody, which is how it came to hold enrolledCount and hashed start dates long after the
        // generator stopped producing them.
        //
        // The rows a page check removed are taken out of all three here rather than left to the seed.
        // The seed drops them on its way to the database, so the shipped copy the export writes from
        // that database never holds them; a harvest copy that kept them then disagreed with it, and
        // the run failed its own count check (backend/lib/catalogue-copies.js). A feed that lists a
        // removed course's URL again does not put it back.
        const { rows: strippedCourses, stripped: sharedOpenings } = stripSharedOpenings(namedCourses);
        if (sharedOpenings.length) {
            const affected = sharedOpenings.reduce((total, group) => total + group.rows, 0);
            console.log(`[Catalog] ${sharedOpenings.length} collection opening(s) taken off the card text of ${affected} row(s).`);
        }
        /* THE SHIPPED COPY CARRIES THE CARD EXCERPT, THE REGISTRY COPY THE FULL TEXT. The 300
           character rule lives in backend/lib/course-text.js excerptOf, which the seed calls when it
           writes description and description_full; the harvest used to write the full text to both
           copies, so the shipped copy held text the seed would have cut until the export rewrote it,
           and a reader between the two steps saw a longer description than the card ever prints.
           One implementation, three callers - seed, this writer, and the export that reads the
           column - and no second copy of the rule. */
        const shippedExcerpt = (rows) => rows.map((row) => {
            if (!row || typeof row.description !== 'string' || !row.description) return row;
            const excerpt = excerptOf(row.description);
            return excerpt === row.description ? row : Object.assign({}, row, { description: excerpt });
        });
        const written = writeCatalogueCopies(strippedCourses.map(orderForExport), {
            copies: [
                /* Two copies, not three: database/nosql/courses-catalog.json was deleted on purpose
                   (60c3d498, #3181) and writing it here would bring it back. */
                { path: FRONTEND_CATALOG_FILE, project: shippedExcerpt },
                { path: REGISTRY_CATALOG_FILE, compact: true },
            ],
        });
        if (written.dropped.length) {
            const named = written.dropped.slice(0, 5).map((row) => row.id).join(', ');
            console.log(`[Catalog] ${written.dropped.length} row(s) a page check removed are in no copy: ${named}${written.dropped.length > 5 ? ', ...' : ''}`);
        }
        /* counts.json is written here, where the data is, from the files this pass just wrote - the
           same producer the export calls, over the same rows. The export cannot do it on a box with
           no database (it opens MySQL and Mongo before it builds anything), and on 24 December that
           left the figure the site printed on the old numbers while the data and the producer had
           both moved on. A figure produced where the data is cannot drift from it. */
        try {
          const { buildCounts } = require('../build/write-counts');
          const { readGeneration } = require('../../backend/lib/catalogue-copies');
          const countsDoc = buildCounts(path.join(ROOT_DIR, 'frontend', 'data'), { generated: readGeneration({ root: ROOT_DIR }).generated });
          fs.writeFileSync(path.join(ROOT_DIR, 'frontend', 'data', 'counts.json'), `${JSON.stringify(countsDoc, null, 1)}\n`, 'utf8');
          console.log(`[Catalog] counts.json written from the files: courses ${countsDoc.courses} (${countsDoc.catalogueCourses} catalogue + ${countsDoc.handAddedCourses} hand-added), internships ${countsDoc.internships}, providers ${countsDoc.providers}, jobs ${countsDoc.jobs}`);
        } catch (err) {
          console.warn(`[Catalog] counts.json was not rewritten (${err.message}); the export still writes it`);
        }
        /* The fetch's answer has been merged and written; it must not be merged into the next run as
           if it were fresh. A failed run leaves it, which is right: the rows are still the rows the
           fetch read, and the next run merges them with the same dedupe. */
        try { fs.unlinkSync(PROVIDER_FETCH_FILE); } catch (err) { /* nothing to remove */ }
        console.log(`[Catalog] ${merged.length} fetched this run, ${written.rows} in the catalogue after merge.`);
    } else {
        console.warn('[Catalog] No new courses fetched (offline?); preserving existing verified catalog.');
    }

    /* The Arabic catalogue: merged, never rewritten. A curated row stays when this run has nothing
       for it, and a course the file already holds is not added twice. See backend/lib/arabic-catalogue.js. */
    if (courseraArabic.length > 0) {
        const arabicMerged = mergeArabicCatalogue(readJsonArray(ARABIC_CATALOG_FILE), courseraArabic);
        if (arabicMerged.added > 0) {
            fs.writeFileSync(ARABIC_CATALOG_FILE, JSON.stringify(arabicMerged.rows), 'utf-8');
        }
        console.log(`[Arabic] ${courseraArabic.length} Arabic Coursera row(s) this run, ${arabicMerged.added} added, ${arabicMerged.alreadyPresent} already in the file, ${arabicMerged.rows.length} in the Arabic catalogue.`);
        /* ONE LIST PER COURSE. The rule is that a course goes to the Arabic catalogue INSTEAD of the
           English one, and the merge above implements only the "into the Arabic list" half of it, so on
           25 December two Coursera rows sat in both. The row has not vanished, it has moved: the
           Arabic count rises by exactly the rows the catalogue falls by, and both files are written
           here so the seed reads one answer. */
        const arabicIds = new Set(arabicMerged.rows.map((row) => String((row && row.id) || '')).filter(Boolean));
        const movedThisRun = new Set();
        for (const file of [FRONTEND_CATALOG_FILE, REGISTRY_CATALOG_FILE]) {
            try {
                const current = readJsonArray(file);
                const { rows: kept, moved } = withoutMovedToArabic(current, arabicIds);
                if (moved.length === 0) continue;
                fs.writeFileSync(file, JSON.stringify(kept), 'utf-8');
                moved.forEach((id) => movedThisRun.add(String(id)));
                console.log(`[Arabic] ${moved.length} row(s) left ${path.relative(ROOT_DIR, file)} because the Arabic catalogue holds them now: ${moved.slice(0, 5).join(', ')}${moved.length > 5 ? ', ...' : ''}`);
            } catch (err) {
                console.warn(`[Arabic] ${path.relative(ROOT_DIR, file)} could not be read, so no row was moved out of it (${err.message})`);
            }
        }
        /* THE MOVE IS DECLARED WHERE IT HAPPENS. The floor's declaration check reads this record: without
           it a legitimate move out of the English catalogue reads exactly like a row an accident dropped,
           which is what stopped the nightly on 26 December on the same two rows the rule was written for.
           Regenerated every run that reaches here, not appended to: what a run declares is what it moved. */
        const declared = writeMovedToArabic({
            root: ROOT_DIR,
            moved: [...movedThisRun],
            day: new Date().toISOString().slice(0, 10),
            into: path.relative(ROOT_DIR, ARABIC_CATALOG_FILE).split(path.sep).join('/'),
        });
        console.log(`[Arabic] declared ${declared.added} moved row(s) in ${path.relative(ROOT_DIR, declared.file)}`);
    }

    /* THE NIGHTLY NO LONGER WRITES PROVIDER MARKS. It used to fetch up to forty a night into
       frontend/assets/logos/ - from Google's favicon proxy for any provider it could guess a domain
       for, and from the Coursera partner logo URL when the API carried one. Two reasons it stopped,
       and both are the owner's:
       - A favicon is not a provider's mark (23 December). A 128px site icon standing in for an
         institution's mark is the wrong thing drawn at the right size.
       - The fetcher wrote no entry to frontend/assets/logos/manifest.json, which is where a mark's
         provenance lives, and scripts/ci/mark-source.js refuses a drawn mark with no manifest entry
         at all. So every night it manufactured files the repository's own guard is written to
         reject the moment anything drew them.
       The 2,273 files already there stay, and so does every logo_file that names one: they are what
       the mark rendering draws from and what the marks work is measuring legibility against, and
       tests/image-paths.test.js fails when a page references a path that does not exist, so their
       fate moves with the rows or not at all. When the three-axis floor settles where a mark comes
       from, that decision brings its own writer and its own provenance.
       Before re-enabling anything here: read that, then read scripts/ci/mark-source.js. */

    const db = await getMongoDb();
    if (db && merged.length > 0) {
        const ops = merged.map(doc => ({
            updateOne: { filter: { id: doc.id }, update: { $set: doc }, upsert: true }
        }));
        await db.collection('courses').bulkWrite(ops, { ordered: false });
        await db.collection('ingestion_logs').insertOne({
            ranAt: new Date(),
            coursesSynced: merged.length,
            opportunitiesKept: oppStats.kept,
            opportunitiesPruned: oppStats.pruned
        }).catch(() => {});
        // the name comes from the handle: a run pointed at another database wrote there and used to
        // say it had written to huntyourtrack_catalog, which reads as proof of something that did not happen
        console.log(mongoUpsertLine(merged.length, db.databaseName));
    }

    console.log('--- [Multi-Provider Ingestion Pipeline] Completed successfully ---');
    RUN_STATS.groups = {
        courses: { fetched: merged.length, kept: merged.length },
        opportunities: { verified: oppStats.kept, keptAfterMerge: oppStats.kept }
    };
    writeRunStats();
    return { coursesCount: merged.length, ...oppStats };
}

if (require.main === module) {
    const args = process.argv.slice(2);
    const maxPagesArg = args.find(a => a.startsWith('--max-pages='));
    const maxPages = maxPagesArg ? Number(maxPagesArg.split('=')[1]) : undefined;
    const isDaemon = args.includes('--daemon') || args.includes('--continuous');
    const registrySnapshot = getActiveProviderRegistry();
    const trackHierarchy = getMasterTrackHierarchy();
    console.log(`[Registry] Active providers: ${registrySnapshot.active.length}, Paused skipped: ${registrySnapshot.pausedNames.size}, Master tracks: ${(trackHierarchy.flatTracks || []).length}`);

    if (isDaemon) {
        const queueDelayMs = Number(process.env.SYNC_QUEUE_DELAY_MS || 1500);
        const hours = Number(process.env.SYNC_INTERVAL_HOURS || 6);
        const intervalMs = Math.max(1, hours) * 60 * 60 * 1000;
        console.log(`[24/7 Continuous Sync] Rate-limited queue worker started (provider delay=${queueDelayMs}ms, cycle=${hours}h).`);
        runIngestionPipeline({ maxPages, pausedProviders: registrySnapshot.pausedNames }).catch(console.error);
        setInterval(() => runIngestionPipeline({ maxPages, pausedProviders: getActiveProviderRegistry().pausedNames }).catch(console.error), intervalMs);
    } else {
        runIngestionPipeline({ maxPages, pausedProviders: registrySnapshot.pausedNames })
            .then(() => process.exit(0))
            .catch((err) => {
                console.error(err);
                writeRunStats();
                process.exit(1);
            });
    }
}

module.exports = {
    mergeRecords,
    orderForExport,
    /* The row a feed record becomes is one mapping, and a one-off pass that has to rebuild rows from
       the same feed (the collection-blurb restore) must not write a second copy of it. */
    categoryFromDomainTypes,
    languageLabel,
    certificateLabel,
    inferSkills,
    regionForProvider,
    opportunityIdKey,
    runIngestionPipeline,
    pruneExpiredOpportunities,
    verifyCanonicalOpenCourses,
    verifyAndPruneOpportunities,
    extractOgImage,
    pageImageForRow,
    CANONICAL_OPEN_COURSES,
    VERIFIED_INTERNSHIP_SOURCES,
    boardOpportunityType,
    boardEmploymentLabelNotice
};
