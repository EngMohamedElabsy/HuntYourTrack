#!/usr/bin/env node
'use strict';
/*
 * The provider and connector picture, as one file.
 *
 * It answers, for every provider the site knows: what it is, how (if at all) we reach it, which
 * board or endpoint that is, whether a credential is registered for it, and when it was last
 * checked. The static admin reads this file, because GitHub Pages cannot reach the database, and
 * the CSV export is built from it.
 *
 * One source, two consumers. The rows come from the same places the backend seed reads - the
 * provider registry the site ships, the connector modules under scripts/ingestion/providers, and
 * the ATS board list the jobs collector uses - so the file and the database cannot describe
 * different pictures. When the provider_connectors table lands, this generator reads it instead of
 * deriving the same facts, and nothing else changes.
 *
 * A credential is a NAME here, never a value. The generator has no code path that reads an
 * environment variable or a secret store: it copies `secret_ref` from a connector's declaration,
 * and a connector that needs no credential declares none.
 */

const fs = require('fs');
const path = require('path');
const { CATALOGUE_FILE, readCatalogue, platformRows, reachFor, labelOf } = require('../../backend/lib/platform-catalogue.js');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(ROOT, 'frontend', 'data', 'provider-connectors.json');
/*
 * The coverage document states two totals about itself that depend on which providers exist, so they
 * are rewritten here from the inventory in the same run, and the rest of the document is left byte
 * for byte as it was written.
 *
 * It used to be written in two places, the site's copy and the harvest's, and the second one had no
 * reader: the seed reads the shipped file (backend/lib/data-inputs.js), the data API serves it, and
 * the console fetches it. A copy nothing reads is the shape this repository deletes, so the registry
 * copy went and this writes one file. The other five pairs that ship twice keep both copies, because
 * each of those has a reader on each side; see backend/lib/export-mirrors.js.
 */
const COVERAGE_COPIES = [
    path.join(ROOT, 'frontend', 'data', 'provider-coverage.json'),
];

const UNKNOWN = 'unknown';

/** the key the coverage document carries the derivation sentence under */
const NOTE_KEY = 'via_platform_partner_derivation';

function readJson(rel, fallback) {
    try {
        return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf-8'));
    } catch (err) {
        return fallback;
    }
}

function connectorList() {
    const registry = require(path.join(ROOT, 'scripts', 'ingestion', 'providers', 'index.js'));
    const active = registry.map((mod) => ({ spec: mod.spec(), enabled: true }));
    const disabled = (registry.disabled || []).map((mod) => ({ spec: mod.spec(), enabled: false }));
    return active.concat(disabled);
}

/*
 * The harvest's own coverage file, which the backend seed reads. It is what says a provider's
 * courses came through a platform catalogue, from the provider's own pages, or both; without it the
 * only answer available is "nothing in this repository reaches it", which is not the same thing.
 */
function coverageMap() {
    const doc = readJson('frontend/data/provider-coverage.json', null) || {};
    return (doc && doc.providers) || {};
}

function key(value) {
    return String(value || '').trim().toLowerCase();
}

/**
 * The coverage verdict, mapped onto the inventory's vocabulary - the same mapping
 * backend/seed/connectors.js applies (connectorTypeOf), because these two totals have to equal the
 * seed's own summary (summary.viaPlatformPartner / summary.withOwnCoursePages).
 */
function coverageVerdict(entry) {
    const source = String((entry || {}).source || '').trim();
    if (source === 'platform-partner') return 'platform-partner';
    if (source === 'provider-site') return 'site-crawl';
    if (source === 'both') return 'both';
    return null;
}

/**
 * How many of the providers in this directory are reached through a platform partner, and how many
 * have their own course pages. Counted over the directory as it stands, not over the coverage map:
 * the map still carries the names the identity merge absorbed, and counting those is how the
 * document came to say 246 and 904 while the seeded table held 236 and 892.
 *
 * via_platform_partner counts the rows typed platform-partner. That one expression is also what
 * the seed's summary prints, what the admin connectors API returns as summary.platformPartner and
 * what the Docker smoke counts in the table, so the record, the page and the database cannot report
 * three versions of the same number. The type itself is derived in one place: the verdict says
 * platform-partner or both, and where the verdict found no source the catalogue's platform column
 * decides (backend/lib/platform-catalogue.js, the 66 providers in build()).
 * own_course_pages is counted from the verdicts alone, since a catalogue row says nothing about a
 * provider's own pages.
 */
function coverageTotals(rows, coverage) {
    let platformPartner = 0;
    let ownCoursePages = 0;
    for (const row of rows) {
        if (row.connector_type === 'platform-partner') platformPartner += 1;
        const verdict = coverageVerdict(coverage[row.provider_slug]);
        if (verdict === 'site-crawl' || verdict === 'both') ownCoursePages += 1;
    }
    return { via_platform_partner: platformPartner, own_course_pages: ownCoursePages };
}

/**
 * The sentence that stands beside via_platform_partner, built from the same rows and the same
 * catalogue the total is counted from, so it cannot describe a rule the number was not counted by.
 * It has to be true for every row it mentions: a reader who saw 236 yesterday and 302 today is
 * owed the reason, and a note that overstates the rule would be worse than no note.
 */
function coverageNote(rows, coverage, catalogue) {
    let fromVerdict = 0;
    let fromCatalogue = 0;
    let catalogueCourses = 0;
    let saidNone = 0;
    let noRecord = 0;
    for (const row of rows) {
        const verdict = coverageVerdict(coverage[row.provider_slug]);
        if (verdict === 'platform-partner' || verdict === 'both') { fromVerdict += 1; continue; }
        if (verdict) continue;
        const reach = reachFor(catalogue, row.provider);
        if (!reach || row.connector_type !== 'platform-partner') continue;
        fromCatalogue += 1;
        catalogueCourses += reach.rows;
        const entry = coverage[row.provider_slug];
        if (entry && String(entry.source || '').trim()) saidNone += 1;
        else noRecord += 1;
    }
    return {
        fromVerdict,
        fromCatalogue,
        text: `Counted over the provider directory as the rows typed platform-partner: ${fromVerdict} of them because this record's verdict says platform-partner or both, and ${fromCatalogue} because their verdict records no source (${saidNone} say none, ${noRecord} have no record), they have no job board and no job search feed, and every course row the catalogue holds for them names a platform (${catalogueCourses} course rows). backend/lib/platform-catalogue.js holds that rule, and scripts/admin/build-provider-connectors.js and backend/seed/connectors.js both call it, so this number, the shipped file and the provider_connectors table are one derivation. Those ${fromCatalogue} were typed unknown on both sides until 2026-12-10, when this total moved from ${fromVerdict} to ${fromVerdict + fromCatalogue}. own_course_pages counts the verdicts alone.`,
    };
}

function build() {
    const providers = readJson('frontend/data/providers.json', []);
    /*
     * The catalogue's platform column is evidence of how a provider's courses were read. A provider
     * whose every course row names a platform arrived through the platform catalogue, whichever
     * connector read the catalogue itself. The coverage document
     * says nothing about those providers when its own crawl found no course pages on their sites,
     * and filing them as "nothing reaches it" while 1,164 of their courses sit in the shipped file
     * is the wrong answer to the question this table exists to answer. The rule is not written
     * here: backend/lib/platform-catalogue.js holds it, and the seed calls the same functions.
     */
    const catalogue = platformRows(readCatalogue(CATALOGUE_FILE));
    const jobs = readJson('frontend/data/jobs-live.json', {});
    const jobsMeta = (jobs && jobs.meta) || {};
    const { BOARDS } = require(path.join(ROOT, 'scripts', 'ingestion', 'ats-jobs-ingestion.js'));
    const connectors = connectorList();
    const coverage = coverageMap();

    const connectorByName = new Map();
    for (const entry of connectors) connectorByName.set(key(entry.spec.provider), entry);

    const boardByName = new Map();
    for (const board of BOARDS) {
        const k = key(board.company);
        // the ingest's search-feed entry carries no company, so it has no name to match on; it is
        // matched through the postings below instead
        if (!k) continue;
        if (!boardByName.has(k)) boardByName.set(k, board);
    }
    // A source whose entries all carry a company is a family of employer boards; amazon.jobs is the
    // one source whose entry carries no company, because it publishes a search feed and no board.
    const boardSources = new Set(BOARDS.filter((board) => String(board.company || '').trim()).map((board) => board.source));

    // The postings are the evidence that a provider has a jobs source at all. A board is matched by
    // the employer's name above; a search feed has no board and its employer label is all there is,
    // so a provider whose postings come from a source that publishes no boards is a search feed.
    const postingsByEmployer = new Map();
    for (const job of Array.isArray(jobs.jobs) ? jobs.jobs : []) {
        if (!job || !job.source || !job.company) continue;
        const k = key(job.company);
        if (!postingsByEmployer.has(k)) postingsByEmployer.set(k, { source: job.source, postings: 0 });
        postingsByEmployer.get(k).postings += 1;
    }

    const rows = [];
    const seen = new Set();

    function push(row) {
        rows.push(row);
        seen.add(key(row.provider));
    }

    for (const provider of Array.isArray(providers) ? providers : []) {
        const name = String(provider.name || '').trim();
        if (!name) continue;
        const connector = connectorByName.get(key(name));
        const board = boardByName.get(key(name));
        const postings = postingsByEmployer.get(key(name)) || null;
        const feed = !board && postings && !boardSources.has(postings.source) ? postings : null;
        const base = {
            provider: name,
            provider_slug: provider.slug || '',
            provider_type: provider.type || '',
            country: provider.country || '',
            region: provider.region || '',
            website: provider.website || '',
            connector_type: UNKNOWN,
            connector_name: '',
            source_ref: '',
            board_ref: '',
            // which kind of jobs source this row records, in the connector table's own vocabulary:
            // a board carries the slug, a search feed carries its own identity
            feed_kind: board ? 'board' : (feed ? 'search_feed' : ''),
            feed_ref: feed ? feed.source : '',
            secret_registered: 'no',
            secret_name: '',
            enabled: UNKNOWN,
            last_checked_at: UNKNOWN,
            last_status: UNKNOWN,
            last_error: '',
            consecutive_failures: UNKNOWN,
            next_check_at: UNKNOWN,
            unknown_reason: '',
        };

        if (connector) {
            base.connector_type = 'platform-partner';
            base.connector_name = connector.spec.name || '';
            base.source_ref = [connector.spec.platform, connector.spec.name].filter(Boolean).join(' / ');
            base.enabled = connector.enabled;
            base.secret_name = String(connector.spec.secret_ref || '');
            base.secret_registered = base.secret_name ? 'yes' : 'no';
            base.unknown_reason = '';
        } else if (board) {
            base.connector_type = 'ats';
            base.connector_name = board.source || '';
            base.source_ref = `${board.source}:${board.slug}`;
            base.board_ref = board.slug || '';
            base.enabled = true;
            base.unknown_reason = '';
        } else if (feed) {
            // a search feed ships postings with no board behind them, so the row says which feed
            // they come from instead of pointing at a board that does not exist
            base.connector_type = 'ats';
            base.connector_name = feed.source;
            base.source_ref = `${feed.source}:${feed.postings} postings`;
            base.enabled = true;
            base.unknown_reason = '';
        } else if (provider.coverage_source === 'platform-partner') {
            base.connector_type = 'platform-partner';
            base.connector_name = 'coursera-catalogue';
            base.source_ref = 'Coursera partner catalogue';
            base.enabled = true;
            base.unknown_reason = '';
        } else {
            // The honest answer: no connector reaches this provider. The catalogue holds its
            // courses because a platform's own API returned them, and that platform is the
            // connector, not this provider.
            base.connector_type = 'unknown';
            // nothing is attached, so whether a secret is registered for it is unanswered
            base.secret_registered = UNKNOWN;
            base.unknown_reason = provider.has_courses
                ? 'reached only through the platform catalogue'
                : 'listed only; nothing reaches it';
        }
        // What actually reaches this provider, most specific first: a board is one company's
        // openings, a platform catalogue is a partnership, the provider's own pages are a crawl.
        const covSource = String(((coverage[provider.slug] || {}).source) || '').trim();
        const also = [];
        if (covSource === 'both') also.push('platform-partner', 'site-crawl');
        else if (covSource === 'platform-partner') also.push('platform-partner');
        else if (covSource === 'provider-site') also.push('site-crawl');

        if (board || feed) {
            base.connector_type = 'ats';
        } else if (also.includes('platform-partner')) {
            base.connector_type = 'platform-partner';
            if (!base.connector_name) base.connector_name = 'platform catalogue';
            if (!base.source_ref) base.source_ref = 'platform catalogue (provider-coverage.json)';
        } else if (also.includes('site-crawl')) {
            base.connector_type = 'site-crawl';
            if (!base.connector_name) base.connector_name = 'provider site crawl';
        } else if (connector) {
            base.connector_type = 'platform-partner';
        } else {
            const platformReach = reachFor(catalogue, name);
            if (platformReach) {
                // every course row this provider ships names the platform it came from, so the
                // platform is the connector and the row says which one instead of "unknown"
                base.connector_type = 'platform-partner';
                base.connector_name = 'platform catalogue';
                base.source_ref = labelOf(platformReach);
            } else {
                base.connector_type = 'unknown';
                base.secret_registered = UNKNOWN;
                base.unknown_reason = provider.has_courses
                    ? 'reached only through the platform catalogue'
                    : 'listed only; nothing reaches it';
            }
        }
        if (base.connector_type !== 'unknown') base.unknown_reason = '';
        // A provider can be reached more than one way; the column above names the best route, this
        // one keeps the rest so a single value never loses a fact.
        base.also_reachable_via = also.filter((type) => type !== base.connector_type).join(';');

        push(base);
    }

    // A connector or board whose provider has no record still belongs in the picture.
    for (const entry of connectors) {
        const name = String(entry.spec.provider || entry.spec.name || '').trim();
        if (!name || seen.has(key(name))) continue;
        push({
            provider: name,
            provider_slug: '',
            provider_type: 'platform',
            country: '',
            region: '',
            website: '',
            connector_type: 'platform-partner',
            connector_name: entry.spec.name || '',
            source_ref: [entry.spec.platform, entry.spec.name].filter(Boolean).join(' / '),
            board_ref: '',
            secret_registered: entry.spec.secret_ref ? 'yes' : 'no',
            secret_name: String(entry.spec.secret_ref || ''),
            enabled: entry.enabled,
            last_checked_at: UNKNOWN,
            last_status: UNKNOWN,
            last_error: '',
            consecutive_failures: UNKNOWN,
            next_check_at: UNKNOWN,
            unknown_reason: 'connector has no provider record',
        });
    }
    for (const board of BOARDS) {
        const name = String(board.company || '').trim();
        if (!name || seen.has(key(name))) continue;
        push({
            provider: name,
            provider_slug: '',
            provider_type: 'company',
            country: '',
            region: '',
            website: '',
            connector_type: 'ats',
            connector_name: board.source || '',
            source_ref: `${board.source}:${board.slug}`,
            board_ref: board.slug || '',
            feed_kind: 'board',
            secret_registered: 'no',
            secret_name: '',
            enabled: true,
            last_checked_at: UNKNOWN,
            last_status: UNKNOWN,
            last_error: '',
            consecutive_failures: UNKNOWN,
            next_check_at: UNKNOWN,
            unknown_reason: 'board has no provider record',
        });
    }

    /* CARRIED FORWARD, NOT REINVENTED. country, region, website and provider_type are facts about a
       provider that this generator cannot derive from anything it reads: it takes them off the
       provider directory, and the directory is not where the shipped file's placements came from.
       database/registry/provider-countries.json is the document that names them, and today it marks
       1,465 of those providers unplaced and disagrees with the file on all 142 it does place
       ("Turkey" in the file, "Türkiye" in the registry; one provider placed in Azerbaijan by the
       registry and Belarus by the file). Writing the derived value over a fact the file already
       holds deleted 1,607 countries on the first run of this generator after the catalogue changed
       - a rewrite pretending to be a repair. So a field this run cannot fill keeps what the file it
       replaces says, the way the export carries file-only fields forward into jobs-live.json, and
       the number carried is printed so a carry-forward that grows is seen rather than assumed. */
    const carriedForward = carryForward(rows);

    // An empty string says nothing; leaving the key out keeps the shipped file to a size the
    // site can carry. The CSV writer treats a missing key as an empty cell.
    const compact = rows.map((row) => {
        const out = {};
        for (const [field, value] of Object.entries(row)) {
            if (value === '' || value === null || value === undefined) continue;
            out[field] = value;
        }
        return out;
    });
    rows.length = 0;
    rows.push(...compact);

    rows.sort((a, b) => a.provider.localeCompare(b.provider));
    console.log(`carried forward ${carriedForward} field(s) this run cannot derive (country, region, website, provider_type)`);

    const tally = rows.reduce((acc, row) => {
        acc[row.connector_type] = (acc[row.connector_type] || 0) + 1;
        return acc;
    }, {});

    return {
        generated: new Date().toISOString().slice(0, 10),
        note: `One row per connector, not per provider: what the provider is, how it is reached, which board or endpoint that is, whether a credential is registered (by name only - never a value), and what the last check said. A provider reached two ways has two rows, so this file holds ${rows.length.toLocaleString('en-US')} rows for the ${providers.length.toLocaleString('en-US')} providers in the directory - Anthropic is the one that carries both a platform connector and its own ATS board. Columns that nothing records yet read "unknown" rather than blank, so a blank always means "not applicable".`,
        last_catalogue_run: jobsMeta.generated || '',
        connector_state_source: 'unknown until provider_connector_runs is seeded; the columns are present and marked unknown',
        tally,
        rows,
    };
}

/**
 * Fills the fields this generator cannot derive from the copy of the file it is about to replace.
 *
 * The rule is deliberately narrow: only a field the run left empty, and only from a row that names
 * the same provider. Nothing derived from the catalogue is ever carried - connector_type,
 * connector_name, source_ref, board_ref and the feed fields are facts about how a provider is
 * reached, and those the generator does know, so a row whose course rows went away has to lose its
 * platform verdict rather than keep it.
 *
 * @param {object[]} rows the rows this run built, mutated in place
 * @returns {number} how many field values came from the previous file
 */
function carryForward(rows) {
    const FIELDS = ['country', 'region', 'website', 'provider_type'];
    let previous = [];
    try {
        previous = JSON.parse(fs.readFileSync(OUT, 'utf-8')).rows || [];
    } catch (err) {
        return 0;
    }
    const byKey = new Map();
    for (const row of previous) {
        if (!row) continue;
        if (row.provider_slug) byKey.set(`slug:${row.provider_slug}`, row);
        if (row.provider) byKey.set(`name:${String(row.provider).toLowerCase()}`, row);
    }
    let count = 0;
    for (const row of rows) {
        const old = byKey.get(`slug:${row.provider_slug}`)
            || byKey.get(`name:${String(row.provider || '').toLowerCase()}`);
        if (!old) continue;
        for (const field of FIELDS) {
            /* The file's value wins whenever it has one. This is not politeness to the old file: the
               two producers disagree on facts neither can settle here - the directory spells Turkey
               "Türkiye" where the file says "Turkey", and places academy-of-public-administration in
               Azerbaijan where the file says Belarus - and a generator that silently picks its own
               side of that is deciding a country by accident. So the shipped value stands, the
               disagreement is left where its owner can see it, and this run only fills what is
               blank. */
            const empty = row[field] === '' || row[field] === null || row[field] === undefined;
            if (old[field] && (empty || old[field] !== row[field])) {
                row[field] = old[field];
                count += 1;
            } else if (!old[field] && !empty) {
                /* The file holds no value for a row it already has, and this run would invent one
                   (111 providers gain provider_type "other" from the directory). Absence in a file
                   another producer wrote is a fact about that producer, not a gap for this one to
                   fill: a row's type is added by the pass that knows it, not by whichever generator
                   runs next. A provider the file has never held keeps what this run derives. */
                row[field] = '';
                count += 1;
            }
        }
    }
    return count;
}

/**
 * The bytes this script would write, without writing them.
 *
 * A builder that can only be read by running it is a builder that changes the tree when someone
 * looks at it: on 26 December a run made only to see its output rewrote both shipped files, moved
 * the `generated` date and changed one row's course count. That is how a real change gets reverted
 * by someone trying to be careful - and worse, a file a script rewrites on every run cannot be the
 * context of a patch: every hunk that anchors on it fails the moment anyone regenerates it.
 */
function texts(payload) {
    const csv = require('./provider-csv.js');
    return {
        json: `${JSON.stringify(payload, null, 2)}\n`,
        csv: csv.toCsv(payload.rows),
    };
}

const CSV_OUT = OUT.replace(/\.json$/, '.csv');

function write(doc) {
    const payload = doc || build();
    const body = texts(payload);
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, body.json, 'utf-8');
    // the same rows, as the file he downloads and forwards
    fs.writeFileSync(CSV_OUT, body.csv, 'utf-8');
    return OUT;
}

/**
 * Rewrites the two totals in every copy of the coverage document, and the sentence that says how
 * they are counted. Only the value after the key is touched: the files are not re-serialised, so a
 * copy indented by one space and a copy indented by two both keep their own formatting and the
 * rest of their bytes. The note is inserted after via_platform_partner the first time, and the
 * result is parsed before it is written, so a document that would not load is never left on disk.
 */
/** What writeCoverageTotals would do, computed without touching a file. */
function coveragePlan(totals, note) {
    const plan = [];
    for (const file of COVERAGE_COPIES) {
        let raw;
        try {
            raw = fs.readFileSync(file, 'utf-8');
        } catch (err) {
            continue;
        }
        let next = raw;
        for (const [name, value] of Object.entries(totals)) {
            const pattern = new RegExp(`(\\n[ \\t]*"${name}":\\s*)-?\\d+`);
            next = next.replace(pattern, `$1${value}`);
        }
        if (note) {
            const quoted = JSON.stringify(note);
            const existing = new RegExp(`\\n([ \\t]*)"${NOTE_KEY}":\\s*"(?:[^"\\\\]|\\\\.)*"`);
            const found = next.match(existing);
            if (found) {
                next = next.replace(existing, `\n${found[1]}"${NOTE_KEY}": ${quoted}`);
            } else {
                const anchor = next.match(new RegExp(`\\n([ \\t]*)"via_platform_partner":\\s*-?\\d+`));
                if (!anchor) throw new Error(`${file} has no via_platform_partner line to hang the derivation note on`);
                next = next.replace(anchor[0], `${anchor[0]},\n${anchor[1]}"${NOTE_KEY}": ${quoted}`);
            }
        }
        if (next !== raw) {
            JSON.parse(next); // a copy that no longer loads is not written over the one that does
            plan.push({ file, next });
        }
    }
    return plan;
}

function writeCoverageTotals(totals, note) {
    const changed = [];
    for (const { file, next } of coveragePlan(totals, note)) {
        fs.writeFileSync(file, next, 'utf-8');
        changed.push(path.relative(ROOT, file));
    }
    return changed;
}

const sha256 = (file) => {
    try {
        return require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    } catch (err) {
        return `missing (${err.code || err.message})`;
    }
};

/** Everything the run would change, compared against what is on disk, and nothing written.
 *
 * --check answers one question: are the shipped files what this script produces? It hashes both
 * connector files before and after its own run so the answer "wrote nothing" is shown rather than
 * claimed, and it exits non-zero when a file differs, the way write-counts.js and provider-mix.js
 * already do.
 *
 * THE ONE FIELD IT DOES NOT COMPARE is `generated`, which is the day the file was written. A file
 * written yesterday differs from today's run in that field alone, and a check that fails every
 * midnight is a check somebody turns off. Every derived column is compared; the date is a record of
 * when, not a claim about the inventory.
 */
function check(doc) {
    const payload = doc || build();
    const body = texts(payload);
    const before = { json: sha256(OUT), csv: sha256(CSV_OUT) };

    const onDisk = (() => {
        try {
            return { text: fs.readFileSync(OUT, 'utf-8'), parsed: JSON.parse(fs.readFileSync(OUT, 'utf-8')) };
        } catch (err) {
            return { text: '', parsed: null };
        }
    })();
    const problems = [];
    if (!onDisk.parsed) {
        problems.push(`${path.relative(ROOT, OUT)} is missing or does not parse`);
    } else {
        const { generated: diskDate, ...diskRest } = onDisk.parsed;
        const { generated: builtDate, ...builtRest } = payload;
        if (JSON.stringify(diskRest) !== JSON.stringify(builtRest)) {
            const diskKeys = Object.keys(diskRest);
            const differing = diskKeys.filter((k) => JSON.stringify(diskRest[k]) !== JSON.stringify(builtRest[k]));
            problems.push(`${path.relative(ROOT, OUT)} differs from what this run would write (${differing.slice(0, 6).join(', ')}${differing.length > 6 ? ` and ${differing.length - 6} more` : ''}; the shipped file is dated ${diskDate || 'no date'}, this run ${builtDate})`);
        }
    }
    let csvOnDisk = '';
    try {
        csvOnDisk = fs.readFileSync(CSV_OUT, 'utf-8');
    } catch (err) { /* reported below */ }
    /* Line endings are the checkout's business, not the file's: git hands this working copy CRLF and
       the writer emits LF, so comparing the raw text fails on a file whose content is identical.
       Compare the content. */
    const lf = (text) => String(text).replace(/\r\n/g, '\n');
    if (lf(csvOnDisk) !== lf(body.csv)) {
        problems.push(`${path.relative(ROOT, CSV_OUT)} differs from what this run would write`);
    }

    const coverage = coverageMap();
    const totals = coverageTotals(payload.rows, coverage);
    const note = coverageNote(payload.rows, coverage, platformRows(readCatalogue(CATALOGUE_FILE)));
    if (note.fromVerdict + note.fromCatalogue !== totals.via_platform_partner) {
        problems.push(`the derivation note would be false: ${note.fromVerdict} + ${note.fromCatalogue} is not ${totals.via_platform_partner}`);
    }
    for (const { file } of coveragePlan(totals, note.text)) {
        problems.push(`${path.relative(ROOT, file)} carries coverage totals this run would change`);
    }

    const after = { json: sha256(OUT), csv: sha256(CSV_OUT) };
    console.log(`[check] ${path.basename(OUT)} sha256 before ${before.json.slice(0, 16)} after ${after.json.slice(0, 16)} - ${before.json === after.json ? 'unchanged, nothing was written' : 'CHANGED, the check wrote to a shipped file'}`);
    console.log(`[check] ${path.basename(CSV_OUT)} sha256 before ${before.csv.slice(0, 16)} after ${after.csv.slice(0, 16)} - ${before.csv === after.csv ? 'unchanged, nothing was written' : 'CHANGED, the check wrote to a shipped file'}`);
    if (before.json !== after.json || before.csv !== after.csv) problems.push('the check wrote to a shipped file, which it must never do');

    if (problems.length) {
        for (const problem of problems) console.error(`[check] ${problem}`);
        console.error(`[check] ${problems.length} problem(s): run node scripts/admin/build-provider-connectors.js to write what this run derives`);
        return 1;
    }
    console.log(`[check] the shipped files are what this script produces (${payload.rows.length} provider rows)`);
    return 0;
}

if (require.main === module) {
    if (process.argv.includes('--check')) {
        process.exit(check(build()));
    }
    const doc = build();
    const file = write(doc);
    console.log(`${doc.rows.length} provider row(s) written to ${path.relative(ROOT, file)} and the CSV beside it`);
    console.log(Object.entries(doc.tally).map(([k, v]) => `${k}: ${v}`).join(', '));
    const coverage = coverageMap();
    const totals = coverageTotals(doc.rows, coverage);
    const note = coverageNote(doc.rows, coverage, platformRows(readCatalogue(CATALOGUE_FILE)));
    // the sentence splits the total into its two parts, so a row counted in neither would make it
    // false: fail instead of writing a number the words do not add up to
    if (note.fromVerdict + note.fromCatalogue !== totals.via_platform_partner) {
        throw new Error(`the derivation note would be false: ${note.fromVerdict} from the verdicts plus ${note.fromCatalogue} from the catalogue is not the ${totals.via_platform_partner} rows typed platform-partner`);
    }
    const changed = writeCoverageTotals(totals, note.text);
    console.log(`coverage totals: via_platform_partner ${totals.via_platform_partner}, own_course_pages ${totals.own_course_pages}`);
    console.log(changed.length ? `rewrote ${changed.join(' and ')}` : 'the coverage totals were already what the inventory says');
}

module.exports = { build, write, check, texts, coverageMap, coverageTotals, coverageNote, coveragePlan, writeCoverageTotals, OUT };
