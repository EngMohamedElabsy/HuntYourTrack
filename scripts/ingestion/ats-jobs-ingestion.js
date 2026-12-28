#!/usr/bin/env node
/**
 * Live jobs board ingestion.
 *
 * Pulls postings from the employers' own applicant-tracking feeds (Greenhouse, Lever, Ashby,
 * Workable, SmartRecruiters, Recruitee, Amazon.jobs) and writes frontend/data/jobs-live.json.
 *
 * Rules this script keeps:
 *   - Every field is either read from the feed or left empty. There is no default company name,
 *     no default location, no stipend, no term, no salary, no dates, no verification tick.
 *   - Skills are only the keywords that actually appear in the posting's own text.
 *   - Rows are merged by key, so a thin or partly failing run never shrinks the file. A board that
 *     errors keeps the rows it contributed last time.
 *   - The output shape and meta block are the ones frontend/js/jobs.js already reads.
 *
 * Usage:
 *   node scripts/ingestion/ats-jobs-ingestion.js [--max-per-board=25] [--max-total=1200]
 *                                                [--verify-pages=0] [--page-reader=0]
 *                                                [--pages-only] [--concurrency=6]
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const { toPlainText, toPlainTextBlocks } = require('../../backend/lib/display-text.js');
const { repairDoubleEncoded } = require('./lib/mojibake');
const { jobExternalId } = require('../../backend/lib/job-identity');

const ROOT_DIR = path.join(__dirname, '..', '..');
const OUT_FILE = path.join(ROOT_DIR, 'frontend', 'data', 'jobs-live.json');
// the same document, written where the seed reads it. frontend/data is what the site serves and
// database/registry is what the seed loads, so one producer feeds both and a reseed rebuilds the
// rows the site ships. The courses ingest keeps its registry copy the same way.
const REGISTRY_FILE = path.join(ROOT_DIR, 'database', 'registry', 'jobs-live.json');
const KEYWORD_FILE = path.join(ROOT_DIR, 'database', 'mongodb', 'ats_keywords.json');
/*
 * Terms measured against the postings themselves, in a file of their own.
 *
 * ats_keywords.json is shared with CV scoring: a CV check and a job posting are different questions,
 * and adding job-shaped words to it would change what a CV reports without anyone deciding to. This
 * file is read here and nowhere else. Its _meta block records how each term was counted, and the
 * loader skips every value that is not a block of terms, so the record can sit beside the list.
 */
const JOB_SKILL_FILE = path.join(ROOT_DIR, 'database', 'mongodb', 'ats-jobs-skills.json');
const KEYWORD_FILES = [KEYWORD_FILE, JOB_SKILL_FILE];

const SOURCE_LABELS = {
    greenhouse: 'Greenhouse public job board API',
    lever: 'Lever public postings API',
    ashby: 'Ashby public job board API',
    workable: 'Workable widget API',
    smartrecruiters: 'SmartRecruiters public postings API',
    recruitee: 'Recruitee offers API',
    amazon: 'Amazon.jobs public search API',
};

// The boards the file already covers. A slug is the employer's own board identifier in the feed;
// adding a board here is the only way a new company appears.
/*
 * What a board's answer means, in the vocabulary the connector check uses too. A status alone
 * certifies a board that reads nothing: SmartRecruiters answers 200 with an empty list for a
 * display name and 200 with postings for the real slug. The rule lives in one module so the two
 * sides cannot drift apart on what "empty" means.
 */
const { JOB_ORDER: JOB_KEY_ORDER } = require(path.join(__dirname, '..', '..', 'backend', 'lib', 'dataset-shapes'));
const { classifyBoard, statusFromError } = require(path.join(__dirname, '..', '..', 'backend', 'lib', 'board-probe'));

const BOARDS = [
    { source: 'greenhouse', company: 'Acutech Group', slug: 'acutechgroupinc' },
    { source: 'greenhouse', company: 'Anduril Industries', slug: 'andurilindustries' },
    { source: 'greenhouse', company: 'Cloudflare', slug: 'cloudflare' },
    { source: 'greenhouse', company: 'Decima International', slug: 'decimainternational' },
    { source: 'greenhouse', company: 'EBANX', slug: 'ebanx' },
    { source: 'greenhouse', company: 'Jensen Hughes', slug: 'jensenhughes' },
    { source: 'greenhouse', company: 'OKX', slug: 'okx' },
    { source: 'greenhouse', company: 'Scale AI', slug: 'scaleai' },
    { source: 'greenhouse', company: 'Speechify', slug: 'speechify' },
    { source: 'greenhouse', company: 'Telnyx', slug: 'telnyx54' },
    { source: 'greenhouse', company: 'WPP Media', slug: 'wppmedia' },
    { source: 'greenhouse', company: 'Binance', slug: 'binance' },
    { source: 'greenhouse', company: 'Tamara', slug: 'tamara' },
    { source: 'greenhouse', company: 'Veeam Software', slug: 'veeamsoftware' },
    { source: 'lever', company: 'Ajax', slug: 'ajax' },
    { source: 'lever', company: 'Aleph', slug: 'aleph' },
    { source: 'lever', company: 'CertiK', slug: 'certik' },
    { source: 'lever', company: 'Flowlife', slug: 'flowlife' },
    { source: 'lever', company: 'Klivvr', slug: 'klivvr' },
    { source: 'lever', company: 'Palantir', slug: 'palantir' },
    { source: 'lever', company: 'RWS', slug: 'rws' },
    { source: 'lever', company: 'Soum', slug: 'soum' },
    { source: 'lever', company: 'TSMG', slug: 'tsmg' },
    { source: 'lever', company: 'Welo Global', slug: 'weloglobal' },
    { source: 'lever', company: 'Zeeco', slug: 'zeeco' },
    { source: 'lever', company: 'eConstruct', slug: 'econstruct' },
    { source: 'ashby', company: 'AlgoDriven', slug: 'algodriven' },
    { source: 'ashby', company: 'Applied', slug: 'applied' },
    { source: 'ashby', company: 'Chatbase', slug: 'chatbase' },
    { source: 'ashby', company: 'Cognition', slug: 'cognition' },
    { source: 'ashby', company: 'Cohere', slug: 'cohere' },
    { source: 'ashby', company: 'Lean Technologies', slug: 'LeanTech' },
    { source: 'ashby', company: 'Mistral AI', slug: 'mistral.ai' },
    { source: 'ashby', company: 'Anthropic (ODE)', slug: 'odewithanthropic' },
    { source: 'ashby', company: 'Payrails', slug: 'payrails' },
    { source: 'ashby', company: 'QLUB', slug: 'qlub' },
    { source: 'ashby', company: 'Sarjai', slug: 'sarjai' },
    { source: 'ashby', company: 'Thndr', slug: 'thndr' },
    { source: 'ashby', company: 'Ziina', slug: 'ziina' },
    { source: 'workable', company: 'AHS Properties', slug: 'ahsproperties' },
    { source: 'workable', company: 'Akeed', slug: 'akeed' },
    { source: 'workable', company: 'Dopay', slug: 'dopay-8' },
    { source: 'workable', company: 'Jasara PMC', slug: 'jasarapmc' },
    { source: 'workable', company: 'UXBERT Labs', slug: 'uxbert-labs-1' },
    { source: 'smartrecruiters', company: 'AECOM', slug: 'aecom2' },
    { source: 'smartrecruiters', company: 'Archirodon', slug: 'archirodongroup' },
    { source: 'smartrecruiters', company: 'BESIX', slug: 'besix' },
    { source: 'smartrecruiters', company: 'Ghobash Group', slug: 'ghobashgroup' },
    { source: 'smartrecruiters', company: 'Hive', slug: 'hive1' },
    { source: 'smartrecruiters', company: 'LEONI', slug: 'leoni1' },
    { source: 'smartrecruiters', company: 'Mirabaud', slug: 'mirabaudciesa' },
    { source: 'smartrecruiters', company: 'Sana Commerce', slug: 'sanacommerce' },
    { source: 'smartrecruiters', company: 'Sutherland', slug: 'sutherland' },
    { source: 'smartrecruiters', company: 'Virtua Advanced Solution', slug: 'virtuaadvancedsolution' },
    { source: 'recruitee', company: 'Sahl', slug: 'sahl' },
    { source: 'recruitee', company: 'Synapse Analytics', slug: 'synapseanalytics' },
    // company stays empty, it is the seed's mark of a search feed; label is what the file calls it
    { source: 'amazon', company: '', slug: 'search', label: 'Amazon' },
];

/*
 * What kind of source a board is. A 'board' lists every posting an employer has open, so a posting
 * missing from it was taken down. A 'search_feed' answers a query with the newest hundred, so a
 * posting missing from it is only older than the hundred. The same words the seed puts in
 * feed_kind. The rule that follows is not a branch anywhere in the ingest, it is the absence of
 * one: no source's silence closes a row, only the posting's own page does (probeForGone, then
 * markGoneRows). The kind is written to meta.boards so the rule is readable from the file, and a
 * test per half pins it for a search feed, where the mistake is cheapest to make.
 */
const SEARCH_FEED_SOURCES = new Set(['amazon']);
function boardKind(source) {
    return SEARCH_FEED_SOURCES.has(source) ? 'search_feed' : 'board';
}

/**
 * The one key a board and its rows share. An employer board is its source plus the employer; a
 * search feed has no employer of its own (its rows carry whichever employer posted), so the source
 * is the board. Four places used `${source}|${company}` by hand and the amazon board, whose
 * company is empty while its rows say "Amazon", matched none of its rows: its size was never found
 * in the last file's meta, its rows were never counted as what it held before, and its included
 * count was a run constant.
 */
function boardKey(source, company) {
    return boardKind(source) === 'search_feed' ? String(source) : `${source}|${String(company || '').trim()}`;
}

const COUNTRY_NAMES = [
    'United Arab Emirates', 'Saudi Arabia', 'Egypt', 'Qatar', 'Kuwait', 'Oman', 'Jordan', 'Bahrain',
    'Morocco', 'Lebanon', 'Tunisia', 'Algeria', 'Iraq', 'Turkey', 'India', 'Pakistan', 'Nigeria',
    'Kenya', 'South Africa', 'United States', 'United Kingdom', 'Germany', 'France', 'Netherlands',
    'Spain', 'Italy', 'Poland', 'Romania', 'Portugal', 'Ireland', 'Sweden', 'Switzerland', 'Austria',
    'Belgium', 'Denmark', 'Norway', 'Finland', 'Czechia', 'Greece', 'Canada', 'Mexico', 'Brazil',
    'Argentina', 'Colombia', 'Chile', 'Singapore', 'Malaysia', 'Indonesia', 'Philippines', 'Vietnam',
    'Thailand', 'Japan', 'South Korea', 'China', 'Australia', 'New Zealand', 'Israel', 'Ukraine',
    'Hungary', 'Bulgaria', 'Serbia', 'Croatia', 'Estonia', 'Latvia', 'Lithuania', 'Slovakia',
];

const COUNTRY_ALIASES = {
    'uae': 'United Arab Emirates', 'u.a.e': 'United Arab Emirates', 'dubai': 'United Arab Emirates',
    'abu dhabi': 'United Arab Emirates', 'sharjah': 'United Arab Emirates',
    'ksa': 'Saudi Arabia', 'riyadh': 'Saudi Arabia', 'jeddah': 'Saudi Arabia', 'dammam': 'Saudi Arabia',
    'cairo': 'Egypt', 'alexandria': 'Egypt', 'giza': 'Egypt',
    'doha': 'Qatar', 'kuwait city': 'Kuwait', 'muscat': 'Oman', 'amman': 'Jordan', 'manama': 'Bahrain',
    'casablanca': 'Morocco', 'beirut': 'Lebanon', 'tunis': 'Tunisia', 'algiers': 'Algeria',
    'usa': 'United States', 'us': 'United States', 'u.s.': 'United States', 'united states of america': 'United States',
    'uk': 'United Kingdom', 'u.k.': 'United Kingdom', 'england': 'United Kingdom', 'london': 'United Kingdom',
    'bangalore': 'India', 'bengaluru': 'India', 'mumbai': 'India', 'delhi': 'India', 'hyderabad': 'India', 'pune': 'India',
    'berlin': 'Germany', 'munich': 'Germany', 'paris': 'France', 'amsterdam': 'Netherlands',
    'madrid': 'Spain', 'barcelona': 'Spain', 'milan': 'Italy', 'rome': 'Italy', 'warsaw': 'Poland',
    'lisbon': 'Portugal', 'dublin': 'Ireland', 'stockholm': 'Sweden', 'zurich': 'Switzerland',
    'vienna': 'Austria', 'brussels': 'Belgium', 'copenhagen': 'Denmark', 'oslo': 'Norway',
    'helsinki': 'Finland', 'prague': 'Czechia', 'athens': 'Greece', 'toronto': 'Canada',
    'vancouver': 'Canada', 'montreal': 'Canada', 'mexico city': 'Mexico', 'sao paulo': 'Brazil',
    'bogota': 'Colombia', 'buenos aires': 'Argentina', 'santiago': 'Chile', 'singapore': 'Singapore',
    'kuala lumpur': 'Malaysia', 'jakarta': 'Indonesia', 'manila': 'Philippines', 'hanoi': 'Vietnam',
    'ho chi minh': 'Vietnam', 'bangkok': 'Thailand', 'tokyo': 'Japan', 'seoul': 'South Korea',
    'shanghai': 'China', 'beijing': 'China', 'shenzhen': 'China', 'sydney': 'Australia',
    'melbourne': 'Australia', 'auckland': 'New Zealand', 'tel aviv': 'Israel', 'kyiv': 'Ukraine',
    'kiev': 'Ukraine', 'budapest': 'Hungary', 'bucharest': 'Romania', 'sofia': 'Bulgaria',
    'belgrade': 'Serbia', 'zagreb': 'Croatia', 'tallinn': 'Estonia', 'riga': 'Latvia', 'vilnius': 'Lithuania',
};

const ISO_COUNTRIES = {
    AE: 'United Arab Emirates', SA: 'Saudi Arabia', EG: 'Egypt', QA: 'Qatar', KW: 'Kuwait', OM: 'Oman',
    JO: 'Jordan', BH: 'Bahrain', MA: 'Morocco', LB: 'Lebanon', TN: 'Tunisia', DZ: 'Algeria', IQ: 'Iraq',
    TR: 'Turkey', IN: 'India', PK: 'Pakistan', NG: 'Nigeria', KE: 'Kenya', ZA: 'South Africa',
    US: 'United States', GB: 'United Kingdom', DE: 'Germany', FR: 'France', NL: 'Netherlands',
    ES: 'Spain', IT: 'Italy', PL: 'Poland', RO: 'Romania', PT: 'Portugal', IE: 'Ireland', SE: 'Sweden',
    CH: 'Switzerland', AT: 'Austria', BE: 'Belgium', DK: 'Denmark', NO: 'Norway', FI: 'Finland',
    CZ: 'Czechia', GR: 'Greece', CA: 'Canada', MX: 'Mexico', BR: 'Brazil', AR: 'Argentina',
    CO: 'Colombia', CL: 'Chile', SG: 'Singapore', MY: 'Malaysia', ID: 'Indonesia', PH: 'Philippines',
    VN: 'Vietnam', TH: 'Thailand', JP: 'Japan', KR: 'South Korea', CN: 'China', AU: 'Australia',
    NZ: 'New Zealand', IL: 'Israel', UA: 'Ukraine', HU: 'Hungary', BG: 'Bulgaria', RS: 'Serbia',
    HR: 'Croatia', EE: 'Estonia', LV: 'Latvia', LT: 'Lithuania', SK: 'Slovakia',
};

function parseArgs(argv) {
    // maxPerBoard is null by default: the per-board limit comes from the allocation below, so the
    // policy lives here rather than in a flag a workflow can drift from. --max-per-board=N still
    // overrides it for a one-off run.
    const args = { maxPerBoard: null, maxTotal: MAX_FILE_ROWS, maxFileRows: MAX_FILE_ROWS, verifyPages: 0, pageReader: 0, pagesOnly: false, concurrency: 6, refreshOnly: false, staleCheck: STALE_CHECK_LIMIT, staleFull: false };
    for (const raw of argv.slice(2)) {
        const [flag, value] = raw.replace(/^--/, '').split('=');
        if (flag === 'max-per-board') args.maxPerBoard = Number(value);
        else if (flag === 'max-total') args.maxTotal = Number(value);
        else if (flag === 'max-file-rows') args.maxFileRows = Number(value);
        else if (flag === 'verify-pages') args.verifyPages = Number(value);
        else if (flag === 'page-reader') args.pageReader = Number(value);
        else if (flag === 'pages-only') args.pagesOnly = true;
        else if (flag === 'concurrency') args.concurrency = Number(value);
        else if (flag === 'refresh-only') args.refreshOnly = true;
        else if (flag === 'stale-check') args.staleCheck = Number(value);
        else if (flag === 'stale-full') args.staleFull = true;
        else if (flag === 'stale-report') args.staleReport = value;
    }
    return args;
}

/* One board, two attempts at most, and the second one patient.
 *
 * Zeeco's Lever feed answered in 2.4 seconds on one try and 21.2 seconds on another with the same
 * 1.7 MB body, so a 20 second limit sits inside that feed's normal variance: a retry at the same
 * limit would have failed the same way half the time. The first attempt keeps the old limit, so a
 * board that answers quickly is not made to wait, and the retry gets 45 seconds. Only a timeout is
 * retried - a 404 or a feed that is not JSON is an answer, and asking twice will not change it. A
 * board that is really gone fails both attempts and still fails the night. */
const BOARD_TIMEOUT_MS = 20000;
const BOARD_RETRY_TIMEOUT_MS = 45000;

/* A feed is asked for as JSON. A posting's own page is asked for as a page.
 *
 * The difference is not cosmetic. SmartRecruiters answers jobs.smartrecruiters.com/<company>/<id>
 * with its JSON posting record when the request prefers JSON, and that record still describes an
 * expired posting: asked on 2026-12-17, an expired Sana Commerce posting answered 200 with its
 * record while the page a reader opens said "This job has expired". A probe that asks for JSON
 * reads the record and concludes the posting is fine. So the page probe asks for the page. */
const FEED_ACCEPT = 'application/json,text/html;q=0.9,*/*;q=0.8';
const PAGE_ACCEPT = 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8';

function request(url, redirects = 0, maxRedirects = 3, timeoutMs = BOARD_TIMEOUT_MS, accept = FEED_ACCEPT) {
    return new Promise((resolve) => {
        let settled = false;
        const done = (result) => { if (!settled) { settled = true; resolve(result); } };
        const req = https.get(url, {
            headers: {
                'User-Agent': 'HuntYourTrack jobs ingestion (+https://huntyourtrack.com)',
                Accept: accept,
                'Accept-Encoding': 'identity',
            },
            timeout: timeoutMs,
        }, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects < maxRedirects) {
                res.resume();
                const next = res.headers.location.startsWith('http')
                    ? res.headers.location
                    : new URL(res.headers.location, url).toString();
                return request(next, redirects + 1, maxRedirects, timeoutMs).then(done);
            }
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            // the hop's own url travels with the answer: a chain that ends on the employer's board
            // index and a chain that ends on the posting both answer 200, and only the landing
            // says which one happened
            res.on('end', () => done({ status: res.statusCode, url, location: res.headers.location, body: Buffer.concat(chunks).toString('utf-8') }));
        });
        req.on('timeout', () => { req.destroy(); done({ status: 0, body: '', error: 'timeout' }); });
        req.on('error', (err) => done({ status: 0, body: '', error: err.message }));
    });
}

const seconds = (ms) => `${(ms / 1000).toFixed(1)}s`;

async function getJson(url) {
    const tries = [];
    const ask = async (timeoutMs) => {
        const started = Date.now();
        const res = await request(url, 0, 3, timeoutMs);
        tries.push({ ms: Date.now() - started, limit: timeoutMs, error: res.error || '' });
        return res;
    };
    let res = await ask(BOARD_TIMEOUT_MS);
    if (res.error === 'timeout') res = await ask(BOARD_RETRY_TIMEOUT_MS);
    if (res.status !== 200 || !res.body) {
        const why = res.error || `HTTP ${res.status}`;
        // Said out loud so the next red run explains itself: which attempt failed, against which
        // limit, and how long it actually took before giving up.
        const said = tries.length > 1
            ? `${why} (attempt 1: ${seconds(tries[0].ms)} of ${seconds(tries[0].limit)}, attempt 2: ${seconds(tries[1].ms)} of ${seconds(tries[1].limit)})`
            : `${why} (one attempt: ${seconds(tries[0].ms)} of ${seconds(tries[0].limit)})`;
        return { error: said, data: null };
    }
    try {
        return { data: JSON.parse(res.body), error: '' };
    } catch (err) {
        return { error: `unparseable JSON: ${err.message}`, data: null };
    }
}

/*
 * The feed's HTML, as the plain text a card prints.
 *
 * This used to strip tags first and decode entities afterwards, which is the wrong way round for
 * the feeds that send their HTML already escaped: "&lt;p&gt;About us&lt;/p&gt;" has no tags to
 * strip, so the decode left "<p>About us</p>" in the description, and the page, which escapes what
 * it prints, showed the student the brackets. backend/lib/display-text.js decodes first and drops
 * the tags the decode restores, once per layer, and never decodes until stable.
 *
 * It also keeps the breaks the HTML carried, which a description needs and a title does not: the
 * body is paragraphs, headings and bulleted requirements, and a one-line conversion joins them into
 * a single block of prose the details page prints as a wall. Titles, companies and locations still
 * go through toPlainText(), because a value printed on one line has no structure to keep.
 */
function stripHtml(html) {
    let text = toPlainTextBlocks(html);
    // display-text.js decodes a fixed number of layers and never until stable, on purpose. A board
    // that encodes its markup three times (Binance's "Campaign planning &amp;amp;amp; execution")
    // leaves one entity behind, which the page prints as written and verify-data-counts refuses.
    // The file is not allowed to carry an entity in a field a visitor reads, so a result that still
    // has one gets another pass, at most twice more. Text with no entity left is never touched.
    for (let pass = 0; pass < 2 && RESIDUAL_ENTITY.test(text); pass += 1) text = toPlainTextBlocks(text);
    return text;
}
const RESIDUAL_ENTITY = /&(?:amp|lt|gt|quot|apos|nbsp|#\d+|#x[0-9a-f]+);/i;

/*
 * The description a card and the details page print is every block the board publishes for the
 * posting, in the order it publishes them: the body, then the lists of responsibilities and
 * requirements, then an "additional information" block on the boards that carry one. Each block is
 * converted to plain text on its own, so a board that sends one field as HTML and another as text
 * cannot mix the two, and a block that only repeats text an earlier block already carried is
 * dropped rather than printed twice.
 */
function joinSections(parts) {
    const kept = [];
    for (const part of parts) {
        const text = stripHtml(part || '').trim();
        if (!text) continue;
        if (kept.some((seen) => seen.includes(text))) continue;
        kept.push(text);
    }
    return kept.join('\n\n');
}

/*
 * Brackets in a posting are markup, and the words inside them are content.
 *
 * A board writes "[Dammam]" and a reader needs "Dammam": the city the role is open to. The same
 * is true of "[Preferred]", "[Bonus]", "minimum [1-3] years", "graduating between [December 2027
 * and June 2028]" and "(e.g., [NX, SolidWorks])". A surface that deletes the segment instead of
 * unwrapping it prints a hole in a sentence, and a header like Dopay's "Full-time · [City /
 * Remote] · Reports to the [CTO / VP Engineering]" collapses into "Full-time · · Reports to the".
 *
 * The one exception is a segment the employer wrote to a recruiter rather than to a reader: an
 * unfilled instruction, not a value. "[Confirm wording with recruiting.]" is a note; "[City /
 * Remote]" is not. A note is dropped, everything else keeps its words. When a segment is
 * ambiguous it is unwrapped, because a slightly odd phrase is survivable and a hole is not: length
 * alone does not make a note, since "[specific industry or technology, e.g., aerospace,
 * telecommunications]" is a real qualification and dropping it left "Experience in ." on the page.
 */
const NOTE_WORDS = /\b(confirm|check|update|verify|review|insert|replace|remove|edit|rewrite|wording|tbd|tba|todo)\b/i;

function unwrapBrackets(value) {
    return String(value == null ? '' : value).replace(/\[([^\]]*)\]/g, (whole, inner) => {
        const text = String(inner).trim();
        if (!text) return '';
        // an instruction the employer meant for the hiring team, or a sentence: not a value
        const isNote = NOTE_WORDS.test(text) || (/[.!?]$/.test(text) && text.split(/\s+/).length >= 3);
        return isNote ? '' : text;
    }).replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+\n/g, '\n').trim();
}

/*
 * What a stored description may not look like.
 *
 * The defect is invisible in the feed and obvious on the page: a separator with nothing on one
 * side of it, or a bracketed segment that reached a visitor. Nothing downstream can tell an empty
 * field from one the board never sent, so the check reads the text that is about to be written and
 * the run stops instead of shipping it. The last clause is the one that catches the bracket
 * defect, and it catches it by being absent from the output rather than by pattern-matching the
 * input.
 */
function descriptionDefect(value) {
    const text = String(value == null ? '' : value);
    if (!text.trim()) return '';
    if (/\s\u00b7\s*\u00b7(\s|$)/.test(text)) return 'two separators with nothing between them';
    if (/^\s*\u00b7\s/.test(text)) return 'a separator with nothing before it';
    if (/\s\u00b7\s*$/.test(text)) return 'a separator with nothing after it';
    for (const line of text.split('\n')) {
        const trimmed = line.trim();
        // a bullet line opens with its marker; that is a list, not a separator
        if (!trimmed || /^\u00b7/.test(trimmed)) continue;
        const fields = trimmed.split(/\s+\u00b7\s+/);
        if (fields.some((field, index) => index > 0 && !field.trim())) return 'an empty field between separators';
    }
    if (/\[[^\]]*\]/.test(text)) return 'a bracketed segment reached the stored text';
    return '';
}

function assertDescriptionShape(rows, label) {
    const offenders = [];
    let count = 0;
    for (const row of rows || []) {
        const reason = descriptionDefect(row && row.description);
        if (!reason) continue;
        count += 1;
        if (offenders.length < 5) {
            offenders.push(`${row.company || '?'} / ${row.title || '?'} (${row.source || '?'}): ${reason}`);
        }
    }
    if (!count) return count;
    throw new Error(`${label} would ship ${count} description(s) that do not read as text: ${offenders.join('; ')}`);
}

function isoDate(value) {
    if (!value) return '';
    if (typeof value === 'number') return new Date(value).toISOString().slice(0, 10);
    const text = String(value).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
    const parsed = new Date(text);
    if (Number.isNaN(parsed.getTime())) return '';
    if (/\d{1,2}:\d{2}/.test(text)) return parsed.toISOString().slice(0, 10);
    // A feed date with no time on it, like Amazon's "December  8, 2026", is that day in the
    // employer's calendar. Reading it through toISOString() moves it back a day for anyone east of
    // Greenwich, which is every reader of this site, so the local calendar parts are used instead.
    const pad = (n) => String(n).padStart(2, '0');
    return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
}

function countryFromText(text) {
    const hay = String(text || '').toLowerCase();
    if (!hay) return '';
    for (const name of COUNTRY_NAMES) {
        if (hay.includes(name.toLowerCase())) return name;
    }
    for (const [alias, name] of Object.entries(COUNTRY_ALIASES)) {
        if (new RegExp(`(^|[^a-z])${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`).test(hay)) return name;
    }
    return '';
}

function countryFromCode(code) {
    if (!code) return '';
    const upper = String(code).trim().toUpperCase();
    return ISO_COUNTRIES[upper] || '';
}

// The keyword file is written in lower case; these are the spellings the cards should show.
const SKILL_CASING = {
    'python': 'Python', 'sql': 'SQL', 'aws': 'AWS', 'gcp': 'GCP', 'azure': 'Azure', 'docker': 'Docker',
    'kubernetes': 'Kubernetes', 'terraform': 'Terraform', 'linux': 'Linux', 'react': 'React',
    'node.js': 'Node.js', 'next.js': 'Next.js', 'typescript': 'TypeScript', 'javascript': 'JavaScript',
    'pytorch': 'PyTorch', 'tensorflow': 'TensorFlow', 'keras': 'Keras', 'nlp': 'NLP', 'llm': 'LLMs',
    'llms': 'LLMs', 'rest api': 'REST APIs', 'ci/cd': 'CI/CD', 'github actions': 'GitHub Actions',
    'postgresql': 'PostgreSQL', 'mysql': 'MySQL', 'mongodb': 'MongoDB', 'redis': 'Redis',
    'html5': 'HTML5', 'css3': 'CSS3', 'graphql': 'GraphQL', 'prisma': 'Prisma', 'helm': 'Helm',
    'ansible': 'Ansible', 'nginx': 'NGINX', 'prometheus': 'Prometheus', 'grafana': 'Grafana',
    'matlab': 'MATLAB', 'autocad': 'AutoCAD', 'solidworks': 'SolidWorks', 'ansys': 'ANSYS',
    'catia': 'CATIA', 'plc': 'PLC', 'scada': 'SCADA', 'gdpr': 'GDPR', 'ifrs': 'IFRS',
    'power bi': 'Power BI', 'tableau': 'Tableau', 'excel': 'Excel', 'scikit-learn': 'scikit-learn',
    'opencv': 'OpenCV', 'huggingface': 'Hugging Face', 'langchain': 'LangChain', 'numpy': 'NumPy',
    'pandas': 'pandas', 'cnn': 'CNN', 'yolo': 'YOLO', 'splunk': 'Splunk', 'owasp': 'OWASP',
    'nmap': 'Nmap', 'wireshark': 'Wireshark', 'tcp/ip': 'TCP/IP', 'soc': 'SOC', 'siem': 'SIEM',
    // surfaced by plural-aware matching: a posting that says "transformers" now reaches the term
    'transformer': 'Transformers',
    // the jobs-only list: the term as it was measured, and the way it should read on a card
    'ml': 'ML', 'rag': 'RAG', 'retrieval-augmented generation': 'RAG', 'generative ai': 'Generative AI',
    'agentic': 'Agentic AI', 'evaluation': 'Evaluations', 'prompt engineering': 'Prompt Engineering',
    'backend': 'Backend', 'frontend': 'Frontend', 'api': 'APIs', 'restful': 'RESTful APIs',
    'automation': 'Automation', 'scripting': 'Scripting', 'git': 'Git', 'github': 'GitHub',
    'kotlin': 'Kotlin', 'debugging': 'Debugging', 'data pipeline': 'Data Pipelines',
    'latency': 'Latency', 'orchestration': 'Orchestration', 'analytics': 'Analytics',
    'databases': 'Databases', 'connectors': 'Connectors', 'migrations': 'Migrations',
    'telemetry': 'Telemetry', 'caching': 'Caching', 'kafka': 'Kafka', 'sdks': 'SDKs',
    'webhooks': 'Webhooks', 'dashboards': 'Dashboards', 'relational database': 'Relational Databases',
    'observability': 'Observability', 'networking': 'Networking', 'cloudflare': 'Cloudflare',
    'dns': 'DNS', 'sase': 'SASE', 'saas': 'SaaS', 'waf': 'WAF', 'firewalls': 'Firewalls',
    'devops': 'DevOps', 'tls': 'TLS', 'bgp': 'BGP', 'cdn': 'CDN', 'pulumi': 'Pulumi', 'lua': 'Lua',
    'hipaa': 'HIPAA', 'osi model': 'OSI Model', 'blockchain': 'Blockchain',
    'cybersecurity': 'Cybersecurity', 'authentication': 'Authentication',
    'vulnerability': 'Vulnerability Management', 'qc': 'QC', 'qa': 'QA', 'hse': 'HSE', 'epc': 'EPC',
    'inspection': 'Inspection', 'commissioning': 'Commissioning', 'iso': 'ISO',
    'instrumentation': 'Instrumentation', 'cad': 'CAD', 'asme': 'ASME', 'mep': 'MEP',
    'piping': 'Piping', 'primavera': 'Primavera P6', 'calibration': 'Calibration', 'evm': 'EVM',
    'powerpoint': 'PowerPoint', 'crm': 'CRM', 'telecom': 'Telecom', 'agile': 'Agile',
    'accessibility': 'Accessibility', 'ui/ux': 'UI/UX', 'oracle': 'Oracle',
};
function displaySkill(keyword) {
    return SKILL_CASING[String(keyword).toLowerCase()] || keyword;
}

/*
 * A tag that names a term this project knows, in the vocabulary's own casing, or nothing.
 *
 * A board's tags are not a skill list: Recruitee's carry "Hybrid", a workplace word, and a tag
 * printed as a chip tells a reader something about the job that is not about skill at all. The
 * vocabulary is the only list this project has of what a skill is, so a tag outside it is a word the
 * board chose for something else, and the row falls back to reading the posting's own text.
 */
function knownSkill(tag) {
    const text = String(tag || '').trim().toLowerCase();
    if (!text) return '';
    const hit = KEYWORDS.find((keyword) => keyword.forms.includes(text));
    return hit ? hit.display : '';
}

/*
 * Every form of a term that means the same skill.
 *
 * A posting writes "APIs" where the vocabulary says "api", and "LLM" where it says "llms". 22 of the
 * 512 shipped rows named a plural the vocabulary only had in the singular, and 5 of those rows shipped
 * no skill at all, which reads as a vocabulary gap and is a matcher gap. Both directions are covered:
 * a plural term also matches its singular, and a singular term also matches its plural.
 */
function keywordForms(keyword) {
    const base = String(keyword || '').toLowerCase().trim();
    const forms = new Set([base]);
    // nothing to inflect on "c++", "ci/cd", "tcp/ip", or on a term too short for a plural to be safe
    if (base.length < 3 || !/[a-z]$/.test(base)) return [...forms];
    if (/[^aeiou]y$/.test(base)) forms.add(`${base.slice(0, -1)}ies`);
    else if (/(s|x|z|ch|sh)$/.test(base)) {
        forms.add(`${base}es`);
        if (!/(ss|us|is)$/.test(base) && base.length - 1 >= 3) forms.add(base.slice(0, -1));
    } else forms.add(`${base}s`);
    return [...forms];
}

function keywordPattern(forms) {
    const escaped = forms.map((form) => form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return new RegExp(`(^|[^a-z0-9+#.])(${escaped.join('|')})([^a-z0-9+#.]|$)`);
}

// One entry per term, in file order: the shared vocabulary first, then the jobs-only list. A term the
// shared file already carries is not read twice, and no term is dropped from the front of the list, so
// a row that already had its chips keeps them and only gains the ones it was missing.
let KEYWORDS = [];
function loadKeywords() {
    const seen = new Set();
    const entries = [];
    for (const file of KEYWORD_FILES) {
        const byBlock = JSON.parse(fs.readFileSync(file, 'utf-8'));
        for (const list of Object.values(byBlock)) {
            // the _meta block is the record of how the list was measured, not a block of terms
            if (!Array.isArray(list)) continue;
            for (const word of list) {
                const key = String(word).toLowerCase();
                if (!key || seen.has(key)) continue;
                seen.add(key);
                const forms = keywordForms(key);
                entries.push({ term: word, display: displaySkill(word), forms, pattern: keywordPattern(forms) });
            }
        }
    }
    KEYWORDS = entries;
}

// Only skills the posting itself names. No track defaults: a posting that says nothing gets [].
function skillsFromText(text) {
    const hay = ` ${String(text || '').toLowerCase()} `;
    const found = [];
    for (const keyword of KEYWORDS) {
        const named = keyword.forms.some((form) => hay.includes(` ${form} `)) || keyword.pattern.test(hay);
        if (!named) continue;
        if (!found.some((f) => f.toLowerCase() === keyword.display.toLowerCase())) found.push(keyword.display);
        if (found.length >= 8) break;
    }
    return found;
}

// A currency figure in a posting is not a salary. The same blurb carries the company's funding
// round, its revenue, how many clients it has and how much it has under management, and taking the
// first figure in the text turned those into pay: "$67.5M Series B" shipped as a salary of $67.5,
// and a Fortune 500 firm's "$16.1 billion" revenue shipped as $16.1, both printed under "Salary" on
// the card, the details page and the comparison table. A figure is pay only when the text beside it
// says pay, or when the figure itself carries a pay period, and never when a magnitude suffix sits
// against it, because a funding total is not a rate.
const SALARY_FIGURE = /[$\u20ac\u00a3]\s?\d[\d,]*(?:\.\d+)?(?:\s?[-\u2013\u2014]\s?[$\u20ac\u00a3]?\s?\d[\d,]*(?:\.\d+)?)?(?:\s?(?:k|K|per year|\/year|a year|per month|\/month|per hour|\/hour))?/g;
const SALARY_WORD = /salary|compensation|remunerat|pay range|base pay|stipend|hourly|per annum|per year|per month|per hour|a year|\/year|\/month|\/hour|we pay|you(?:'| wi)ll earn|package/i;
const SALARY_PERIOD = /\b(?:k|K)\b|per\s|\/|hour|annual|annum|year|month|week|day|rate/i;
// the magnitude a funding round or a balance sheet carries: "$67.5M", "$500B", "$350 million"
const SALARY_MAGNITUDE = /^\s*(?:M|B|K|bn|mn|million|billion|trillion)\b/i;

function salaryFromText(text) {
    const hay = String(text || '');
    SALARY_FIGURE.lastIndex = 0;
    let match;
    while ((match = SALARY_FIGURE.exec(hay)) !== null) {
        const figure = match[0].replace(/\s+/g, ' ').trim();
        const after = hay.slice(match.index + match[0].length, match.index + match[0].length + 12);
        if (SALARY_MAGNITUDE.test(after)) continue;
        if (SALARY_PERIOD.test(figure)) return figure;
        const around = hay.slice(Math.max(0, match.index - 140), match.index + match[0].length + 140);
        if (SALARY_WORD.test(around)) return figure;
    }
    return '';
}

function remoteFromFeed(value, locationText) {
    if (typeof value === 'boolean') return value;
    const hay = String(locationText || '').toLowerCase();
    return /remote|work from home|home office|anywhere/.test(hay);
}

// A description shorter than this is not a description. The card prints no description line when
// the record carries none, so a stub is blanked here rather than shipped as the employer's words.
const MIN_DESCRIPTION_CHARS = 40;

// jobs.location is VARCHAR(1000) after migration 012. A feed that sends more than that is cut at a
// word boundary here, because the seed inserts the jobs in one batch and one over-long value used
// to lose the whole batch (ER_DATA_TOO_LONG). An ordinary multi-city string, like Anduril's 331
// characters, is kept whole.
const MAX_LOCATION_CHARS = 1000;

/*
 * The full posting text lives outside the jobs file, the way the course catalogue already keeps its
 * full text in frontend/data/descriptions/. The file the jobs page loads carries an excerpt; the
 * details page fetches the shard for the one posting it is showing. Without this the file grows by
 * every posting the daily run keeps, and it is loaded by every visitor to the jobs page.
 *
 * The shard is chosen from the posting's apply_url, which is the row's stable key, so a row keeps
 * its shard across runs even though the jobs page numbers rows by position.
 */
const EXCERPT_CHARS = 240;
const SHARD_COUNT = 64;
const SHARD_DIR = path.join(ROOT_DIR, 'frontend', 'data', 'job-descriptions');

function shardKey(url) {
    let hash = 0x811c9dc5;
    const text = String(url || '');
    for (let i = 0; i < text.length; i += 1) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return (hash % SHARD_COUNT).toString(16).padStart(2, '0');
}

/**
 * Writes the document twice, once where the site serves it from and once where the seed reads it.
 * The seed's input used to be the shipped file, which meant the export's output and the seed's
 * source were the same path: the round trip could be checked but the file still came from the
 * ingestion. Two paths let the seed read the registry copy while the export owns frontend/data.
 */
function writeDataset(output, options = {}) {
    const shipped = options.shipped || OUT_FILE;
    const registry = options.registry || REGISTRY_FILE;
    const text = `${JSON.stringify(output, null, 2)}\n`;
    for (const file of [shipped, registry]) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, text, 'utf-8');
    }
    return { shipped, registry, bytes: text.length };
}

/* A shard is keyed by the posting's apply_url, so the key is board text like any other field and
 * carries the same upstream damage: the run of 17 December shipped a shard whose key held U+0080 and
 * U+0099, the middle bytes of a right single quote read as Windows-1252. Repairing the row's
 * apply_url and not the key it is looked up by would have missed the held text and dropped it, so the
 * key is repaired on the way in, and a file whose keys changed is written back even when this run
 * fetched nothing for it - otherwise the bad key would ship again from a shard nobody rewrote. */
const REPAIRED_SHARDS = new Set();
let HELD_SHARDS = new Map();

function readShards(dir = SHARD_DIR) {
    const shards = new Map();
    let files = [];
    try { files = fs.readdirSync(dir).filter((name) => name.endsWith('.json')); } catch (err) { return shards; }
    for (const name of files) {
        try {
            const held = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf-8'));
            for (const [url, text] of Object.entries(held)) {
                const key = repairDoubleEncoded(url);
                if (key !== url) REPAIRED_SHARDS.add(name.replace(/\.json$/, ''));
                shards.set(key, text);
            }
        } catch (err) {
            console.warn(`[Jobs] shard ${name} is unreadable and was ignored: ${err.message}`);
        }
    }
    HELD_SHARDS = shards;
    return shards;
}

/*
 * Every row leaves here with an excerpt in description and the full text in its shard. A row that
 * this run did not fetch keeps the text an earlier run put in the shard, so a quiet board cannot
 * lose a posting's words, and a row whose text is already an excerpt and has no shard behind it is
 * left as it is rather than shortened twice.
 */
function shardDescriptions(rows, held = readShards()) {
    const shards = new Map();
    const out = rows.map((row) => {
        const key = String(row.apply_url || '');
        const full = String(row.description || '');
        const text = full.length > EXCERPT_CHARS ? full : (held.get(key) || '');
        if (!text) return row;
        const name = shardKey(key);
        if (!shards.has(name)) shards.set(name, {});
        shards.get(name)[key] = text;
        return {
            ...row,
            // excerptClip(), not a bare slice and not a bare clip: a slice at the budget stops
            // inside a word, and a clip stops at a boundary but leaves the card reading as a
            // sentence that ran out of page. The marker is part of the excerpt, not something a
            // surface adds later, so every reader of the stored text gets an honest one.
            description: excerptClip(text, EXCERPT_CHARS),
            description_shard: `job-descriptions/${name}.json`,
        };
    });
    return { rows: out, shards };
}

function writeShards(shards, dir = SHARD_DIR) {
    fs.mkdirSync(dir, { recursive: true });
    /* a shard whose keys the repair changed is written even when this run fetched none of its rows:
     * the bad key is in the file, and a file nobody rewrites ships it again */
    if (REPAIRED_SHARDS.size) {
        /* a repaired key belongs to a different shard, because the shard is chosen by hashing the
         * key: the entry moves file, and the file it left is written too so the old key cannot ship
         * from a shard nobody rewrote. An entry this run wrote is never overwritten by held text. */
        for (const [key, text] of HELD_SHARDS) {
            const name = shardKey(key);
            if (!shards.has(name)) shards.set(name, {});
            if (!(key in shards.get(name))) shards.get(name)[key] = text;
        }
        for (const name of REPAIRED_SHARDS) if (!shards.has(name)) shards.set(name, {});
    }
    for (const [name, held] of shards) {
        const sorted = {};
        for (const key of Object.keys(held).sort()) sorted[key] = held[key];
        fs.writeFileSync(path.join(dir, `${name}.json`), `${JSON.stringify(sorted, null, 2)}\n`, 'utf-8');
    }
}

/*
 * A posting that has closed. The row is marked, never deleted: an application already made against
 * it still resolves, and the mark clears the next time a feed returns the posting, because a fresh
 * row carries no stale fields.
 *
 * "The feed did not return it this run" is not on its own evidence that a posting has closed.
 * SmartRecruiters and Amazon return only their newest hundred, so a live posting leaves that window
 * while staying open - which is why rows that had dropped out of the window still answered 200 when
 * asked directly. So a row is marked only when it is also gone from its own page.
 *
 * The status is not enough to say that. A removed Greenhouse posting answers 301 and lands the
 * reader on the employer's own board index, which is a 200: asked with a bare status check, a
 * posting that is not there answers like one that is. A live posting redirects too (one hop, to
 * job-boards.greenhouse.io), so "it redirected" proves nothing either. What separates them is
 * where the chain landed: a live posting keeps its own id in the final url, and the board index
 * does not. So the probe follows the chain and marks a row gone when the landing has lost the
 * posting id, or when the page itself answers 404 or 410. A timeout, a 500, a chain that stops
 * short and a landing that still carries the id all leave the row alone, and a url with no id in
 * it (a slug-only board) is never judged by where it landed.
 */
const GONE_STATUSES = [404, 410];
// A host that refuses the probe is a host we stop asking. Greenhouse answered 403 and then 406 to a
// sweep in December 2026, for a gone row and a live control row alike. A source that throttles us is
// a source we lose, and there is no second route to this data.
const REFUSAL_STATUSES = [403, 406, 429];
// An ordinary run asks about a bounded number of rows, oldest verdict first; the weekly sweep asks
// about every row its feeds did not return.
// Rows a run may ask about directly. One verdict a week per row means a file of N rows needs
// N/7 asks a day to keep the claim it makes; 400 covers a file of about 2,800 rows, which is
// the 2,500 the file may hold plus the slack a run adds before the cap drops what is over.
const STALE_CHECK_LIMIT = 400;
// The most rows the file holds, and the budget a run plans to. The owner's decision: up to 2,500.
// It is one number on purpose, so the plan a run makes and the file it writes cannot disagree.
const MAX_FILE_ROWS = 2500;
// Every board gets this many postings before any board gets a second share of the budget.
const BOARD_FLOOR = 25;
// A verdict is good for a sweep interval. Re-asking a row that answered yesterday spends a request
// to learn what the file already says, and the sweep it belongs to is weekly, so a row becomes a
// candidate again once its own verdict is older than that. A row with no dated verdict has never
// been judged and is always a candidate.
const STALE_VERDICT_TTL_DAYS = 7;
// the Anduril chain is four hops: 301 to job-boards, then the employer's own careers path
const STALE_PROBE_REDIRECTS = 6;

function isGoneStatus(status) {
    return GONE_STATUSES.includes(Number(status));
}

function isRefusalStatus(status) {
    return REFUSAL_STATUSES.includes(Number(status));
}

function hostOf(url) {
    try { return new URL(url).host; } catch (err) { return ''; }
}

/** The id the row's url uses for the posting, or null when the url carries none. */
function postingId(url) {
    if (!url) return null;
    let parsed;
    try { parsed = new URL(url); } catch (err) { return null; }
    for (const key of ['gh_jid', 'jobId', 'job_id', 'postingId']) {
        const value = parsed.searchParams.get(key);
        if (value && value.length >= 4 && /\d/.test(value)) return value;
    }
    const segments = parsed.pathname.split('/').filter(Boolean);
    for (let i = segments.length - 1; i >= 0; i -= 1) {
        let segment;
        try { segment = decodeURIComponent(segments[i]); } catch (err) { segment = segments[i]; }
        if (segment.length >= 4 && /\d/.test(segment)) return segment;
    }
    return null;
}

/*
 * Sentences that only a page with no posting left on it prints.
 *
 * A status is not the only way a posting says it has gone. SmartRecruiters keeps the address, the
 * posting id and a 200, and answers the reader with an empty state: "This job has expired", over
 * the posting's own title and its validThrough date, which had passed. The body was already in the
 * answer - request() has returned it since it was written - and nothing read it, so those rows were
 * asked about, answered, and left alone.
 *
 * The list is short and each entry was seen on a page, not imagined: a marker that is not on dead
 * pages costs nothing, and a marker that is on live pages marks live postings gone, which is the
 * one mistake this pass must not make. So nothing here is a guess at a phrasing - "session has
 * expired", "offer expired" and the like are not on it, and the test holds a page that carries
 * them to prove the list does not fire on them.
 */
const GONE_PAGE_MARKERS = [
    // SmartRecruiters' empty state, seen 2026-12-17 on jobs.smartrecruiters.com
    { find: 'this job has expired', said: 'This job has expired' },
    { find: 'this posting has expired', said: 'This posting has expired' },
    { find: 'this job is no longer accepting applications', said: 'This job is no longer accepting applications' },
];

/** The marker a page's body carries, or '' when it carries none. */
function bodySaysGone(body) {
    const text = String(body || '');
    if (!text) return '';
    const flat = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').toLowerCase();
    for (const marker of GONE_PAGE_MARKERS) {
        if (flat.includes(marker.find)) return marker.said;
    }
    return '';
}

/**
 * Whether an answer says the posting is gone. `answer` is { status, finalUrl, landedOff, said,
 * error } or a bare status, because the probe used to record the number alone.
 */
function isGoneAnswer(row, answer) {
    if (answer === null || answer === undefined) return false;
    const status = Number(answer.status);
    if (answer.error || status === 0) return false;
    // a hop's Location had already lost the posting id: the redirect is the evidence, whatever the
    // page behind it would have said
    if (answer.landedOff) return true;
    if (isGoneStatus(status)) return true;
    // the page answered and said so itself: a 200 with an empty state where the posting was
    if (answer.said) return true;
    // a 5xx, a 403, a 406 or a chain that stopped on a redirect says nothing about the posting
    if (status < 200 || status >= 300) return false;
    const id = postingId(row.apply_url);
    if (!id) return false;
    const landing = String(answer.finalUrl || '');
    if (!landing) return false;
    return !landing.toLowerCase().includes(id.toLowerCase());
}

/**
 * Asks one row about its own posting. The chain is walked by hand rather than by request(), because
 * the walk stops the moment a hop's Location has lost the posting id: that redirect is the evidence,
 * and it costs one request instead of one per hop plus the page behind it. A refusal records its
 * host in `refused`, and every later request to that host is skipped for the rest of the run, so one
 * refusal costs one request rather than one per remaining row.
 */
async function probeForGone(row, options = {}) {
    const fetch = options.fetch || ((url) => request(url, 0, 0, BOARD_TIMEOUT_MS, PAGE_ACCEPT));
    const maxRedirects = options.maxRedirects || STALE_PROBE_REDIRECTS;
    const refused = options.refused || new Set();
    const stats = options.stats || { requests: 0, skipped: 0 };
    const id = postingId(row.apply_url);
    let current = row.apply_url;
    for (let hop = 0; hop <= maxRedirects; hop += 1) {
        const host = hostOf(current);
        if (refused.has(host)) {
            stats.skipped += 1;
            return { status: 0, finalUrl: current, error: `skipped: ${host} refused earlier in this run` };
        }
        stats.requests += 1;
        const res = await fetch(current);
        if (res.error || Number(res.status) === 0) return { status: 0, finalUrl: current, error: res.error || 'no answer' };
        if (isRefusalStatus(res.status)) {
            refused.add(host);
            return { status: Number(res.status), finalUrl: current, error: `refused: ${host}` };
        }
        if (res.status >= 300 && res.status < 400 && res.location) {
            const next = res.location.startsWith('http')
                ? res.location
                : new URL(res.location, current).toString();
            if (id && !next.toLowerCase().includes(id.toLowerCase())) {
                return { status: Number(res.status), finalUrl: next, landedOff: true };
            }
            current = next;
            continue;
        }
        // the page that answered, read for its own verdict: a 200 is not a posting
        return { status: Number(res.status), finalUrl: current, said: bodySaysGone(res.body) };
    }
    return { status: 0, finalUrl: current, error: 'chain too long' };
}

/** The day a row's verdict was recorded, or null when its text carries no date. */
/* The age filter asks one question - was this row judged recently? - and the answer has to come
 * from a probe of the page. Both a probe and a sighting by the feed are written into `verification`,
 * and this read the date out of either, so a row its feed returned every night carried a verdict
 * from that morning and was never asked about. Measured on the 2026-12-15 run: 95 rows the feeds
 * had not returned were candidates, 1 was probed, and the other 94 were dropped by the 7-day TTL
 * carrying "ATS feed returned this posting on 2026-12-11". Six of the fifteen dead rows the
 * link-health pass found that same night were in exactly that state: their feed returned them the
 * evening the board had already dropped them, so the feed is a sighting and not a verdict. Only a
 * probe sentence dates a verdict now. */
const PROBE_VERDICT = /^(page loaded|marked stale)/i;
function verdictDate(row) {
    const text = String(row.verification || '');
    if (!PROBE_VERDICT.test(text)) return null;
    const match = /on (\d{4}-\d{2}-\d{2})/.exec(text);
    if (!match) return null;
    const at = Date.parse(`${match[1]}T00:00:00Z`);
    return Number.isFinite(at) ? at : null;
}

/**
 * The age filter: keep the rows whose last verdict is older than the sweep interval, and say how
 * many were dropped because they were judged recently. Rows never judged are kept.
 */
function ageStaleCandidates(rows, today, days = STALE_VERDICT_TTL_DAYS) {
    const cutoff = Date.parse(`${today}T00:00:00Z`) - days * 86400000;
    const kept = [];
    const dropped = [];
    for (const row of rows) {
        const at = verdictDate(row);
        if (at !== null && at > cutoff) dropped.push(row);
        else kept.push(row);
    }
    return { kept, dropped };
}

/**
 * Oldest verdict first, rows nobody has looked at leading. A bounded run should spend its requests
 * where they are worth most instead of asking about the same first hundred every time - which is how
 * a row outside the window stayed live in the shipped file.
 */
function orderStaleCandidates(rows) {
    const seenOn = (row) => {
        const match = /on (\d{4}-\d{2}-\d{2})/.exec(String(row.verification || ''));
        return match ? match[1] : '';
    };
    return rows.slice().sort((a, b) => {
        const sa = seenOn(a);
        const sb = seenOn(b);
        if (sa !== sb) return sa < sb ? -1 : 1;
        return String(a.apply_url).localeCompare(String(b.apply_url));
    });
}

/**
 * A marked row has to agree with itself. Two shapes of disagreement reach the file: a row marked
 * under the old rule still carries the positive line an earlier probe wrote ("page loaded HTTP 200
 * with the posting title on it") on a row the file now calls stale, and a row whose text records the
 * landing it saw still points landed_url at the posting. Nobody sees a stale row on the site, but
 * the file is the source of truth and an admin view or a query reads the contradiction.
 *
 * The pass is idempotent: a row whose text already names a landing gets its landed_url corrected, a
 * row whose text already carries a reason is left alone, and any other marked row gets the one line
 * that is true about it - the date it was marked, and that the reason was not recorded.
 */
function normaliseStaleRows(rows) {
    let changed = 0;
    for (const row of rows) {
        if (row.stale !== true) continue;
        const text = String(row.verification || '');
        const landed = /^page landed on (\S+) on (\d{4}-\d{2}-\d{2}), off the posting$/.exec(text);
        if (landed) {
            if (row.landed_url !== landed[1]) {
                row.landed_url = landed[1];
                changed += 1;
            }
            continue;
        }
        if (/^page answered HTTP (?:404|410) on \d{4}-\d{2}-\d{2}$/.test(text)) continue;
        if (/^page answered HTTP \d{3} and said "[^"]*" on \d{4}-\d{2}-\d{2}$/.test(text)) continue;
        if (/^marked stale on .*; reason not recorded$/.test(text)) continue;
        row.verification = `marked stale on ${row.stale_since || 'an earlier run'}; reason not recorded`;
        changed += 1;
    }
    return changed;
}

function markGoneRows(candidates, answers, today) {
    let marked = 0;
    for (const row of candidates) {
        const answer = answers.get(row.apply_url);
        const shaped = answer !== null && typeof answer === 'object' ? answer : { status: answer };
        if (!isGoneAnswer(row, shaped)) continue;
        row.stale = true;
        if (!row.stale_since) row.stale_since = today;
        // the row's own account of why: the file said "the feed returned this" about a posting the
        // feed had dropped, and a stale row whose text still claims a live feed is a claim the data
        // cannot back
        row.verification = shaped.said
            ? `page answered HTTP ${Number(shaped.status)} and said "${shaped.said}" on ${today}`
            : isGoneStatus(Number(shaped.status))
                ? `page answered HTTP ${Number(shaped.status)} on ${today}`
                : `page landed on ${shaped.finalUrl} on ${today}, off the posting`;
        // the field that holds where the row actually ended up, so a reader can open the page the
        // probe saw instead of the posting that is gone
        row.landed_url = isGoneStatus(Number(shaped.status))
            ? (shaped.finalUrl || row.apply_url)
            : shaped.finalUrl;
        marked += 1;
    }
    return marked;
}

/**
 * What the probe could not ask about, by source.
 *
 * A refusal (403, 406, 429), a timeout or a 5xx is not a verdict about the posting: the row is not
 * marked, and it is not judged live either. Counting it as "left alone" is how a whole board goes
 * unread while the run reports a clean sweep - Greenhouse answered 403 and then 406 to a sweep in
 * December 2026, for a gone row and a live control row alike, and every greenhouse row it refused
 * was silently reported as a row the probe had looked at. Grouped by source, so a run says which
 * board it lost and why, and the file carries that sentence for the next reader.
 */
function unjudgeableSources(rows, answers) {
    const by = new Map();
    for (const row of rows) {
        const answer = answers.get(row.apply_url);
        if (!answer || typeof answer !== 'object') continue;
        const status = Number(answer.status);
        const why = answer.error
            ? String(answer.error).replace(/^skipped: /, 'skipped after a refusal at ')
            : (status >= 500 ? `HTTP ${status}` : '');
        if (!why) continue;
        const entry = by.get(row.source) || { source: row.source, rows: 0, why };
        entry.rows += 1;
        by.set(row.source, entry);
    }
    return [...by.values()].sort((a, b) => b.rows - a.rows);
}

/**
 * A row the probe found alive gets the page's own dated verdict.
 *
 * The probe marked a row when its page said it was gone and wrote nothing when the page said it
 * was there, so a live row kept the feed's sighting sentence and never carried a date the age
 * filter could read. That made it a candidate on every run for ever: the order is oldest verdict
 * first, so the same live rows would sit at the front of the queue and, the day the candidate set
 * reached the 400-row cap, fill it every night while newer rows were never asked. A mechanism that
 * appears to run and cannot reach the rows that need it is the same defect the age filter had.
 *
 * The sentence is verifyPages' own - "page loaded HTTP 200 on <day>" - so the readers that already
 * exist see it: the age filter dates it, backfillLastSeen records the row as seen by its page, and
 * the refresh's keepStrongerVerdict keeps it against a feed sighting. A row the page did not answer
 * for (a refusal, a timeout, a 5xx) gets nothing, because nothing was learned about it.
 */
function recordLiveVerdicts(candidates, answers, today) {
    let recorded = 0;
    for (const row of candidates) {
        if (row.stale === true) continue;
        const answer = answers.get(row.apply_url);
        if (!answer || typeof answer !== 'object') continue;
        if (answer.error || Number(answer.status) !== 200) continue;
        row.verification = `page loaded HTTP 200 on ${today}`;
        row.last_seen = { date: today, how: 'page' };
        recorded += 1;
    }
    return recorded;
}

function clip(value, max) {
    const text = String(value == null ? '' : value).trim();
    if (text.length <= max) return text;
    const cut = text.slice(0, max);
    const space = cut.lastIndexOf(' ');
    return (space > max * 0.6 ? cut.slice(0, space) : cut).trim();
}

/*
 * The excerpt a card prints, with the marker that says it is one.
 *
 * clip() cuts at a word boundary and hands back the words alone, which on a card reads as a
 * sentence that simply stops: the first twelve postings all ended "...including TikTok, Amazon,
 * Google, and nearly 55", and nothing on the page said a shard held the rest. The full text is in
 * the shard, so the marker hides nothing; it is the only thing that tells a reader there is more
 * behind the card. It is written here, at the cut, because this is the one place an excerpt is
 * made: the seed loads this excerpt, the export writes it back, and no surface downstream re-cuts
 * text to add a marker it never had.
 */
function excerptClip(value, max) {
    const text = String(value == null ? '' : value).trim();
    // a cut that lands right after a list marker leaves the card reading "-…": the marker is not a
    // word, and the marker that follows it already says the text goes on
    const clipped = clip(text, max).replace(/[\s\u00b7\u2022*\-\u2013\u2014]+$/, '');
    return clipped.length < text.length ? `${clipped}\u2026` : text;
}

/*
 * The board's own word for the department, industry or experience level.
 *
 * A board writes this in its own vocabulary and the page prints it as a fact, so nothing here
 * invents a category: the value is the board's string, cleaned the way any display text is. The one
 * change is a code ("entry_level", "internet"), which becomes words because a reader cannot read a
 * code and substituting a different word would be ours rather than the board's.
 */
const CATEGORY_ACRONYMS = new Set([
    'it', 'hr', 'qa', 'pr', 'ux', 'ui', 'ai', 'ml', 'bi', 'erp', 'crm', 'pm', 'cad', 'gis',
    'hse', 'qhse', 'eod', 'itp', 'av', 'dp', 'seo', 'b2b', 'b2c',
]);

function categoryLabel(value) {
    const first = Array.isArray(value) ? value.find((item) => item) : value;
    const named = first && typeof first === 'object' ? (first.name || first.label || '') : first;
    const text = repairDoubleEncoded(toPlainText(named));
    if (!text) return '';
    // a code, not a phrase: "entry_level", "internet", "marketing_pr"
    if (!/^[a-z0-9_]+$/.test(text)) return text;
    const words = text.replace(/_/g, ' ').trim()
        .split(' ')
        .map((word) => (CATEGORY_ACRONYMS.has(word) ? word.toUpperCase() : word))
        .join(' ');
    return words.charAt(0).toUpperCase() + words.slice(1);
}

function makeRow(fields) {
    // A board that publishes a posting in more than one field hands the blocks in as parts, and the
    // join keeps them apart with a blank line so the details page can print them as paragraphs.
    const composedRaw = Array.isArray(fields.descriptionParts)
        ? joinSections(fields.descriptionParts)
        : stripHtml(fields.description || '').trim();
    // A board can hand us text it has already mis-decoded: see lib/mojibake.js. The repair runs before
    // the bracket pass, so what ships is the text the board meant, and it is logged with the posting
    // that carried it, because a silent repair is indistinguishable from text that was always right.
    const composed = repairDoubleEncoded(composedRaw);
    if (composed !== composedRaw) {
        console.log(`[jobs] repaired double-encoded text on ${fields.apply_url || fields.source || 'a board'}: a C1 control was in the description`);
    }
    // the board's brackets are markup: see unwrapBrackets() for what stays and what goes
    const stripped = unwrapBrackets(composed);
    const description = stripped.length >= MIN_DESCRIPTION_CHARS ? stripped : '';
    const tagSkills = (Array.isArray(fields.tags) ? fields.tags : []).map(knownSkill).filter(Boolean);
    /* Which path wrote this row's skills, recorded on the row itself.
     *
     * Two paths write them and they are not interchangeable: a board that hands us a tag list gets
     * those tags, mapped to known skills, and only a posting with no tags goes through
     * skillsFromText. On 23 December a recompute that assumed every row was text-derived would have
     * turned a Software Engineer posting storing [LLMs, TypeScript, Next.js] into [sales], because
     * "sales" is a word in its description and the tag path left no trace in the file. A row that
     * says which path wrote it cannot be recomputed the wrong way. */
    const skills = tagSkills.length
        ? [...new Set(tagSkills)].slice(0, 8)
        : skillsFromText(`${fields.title || ''} ${description}`);
    const skillsSource = tagSkills.length ? 'tags' : 'text';
    const country = fields.country || countryFromText(fields.location || '');
    return {
        title: repairDoubleEncoded(String(fields.title || '')).trim(),
        company: repairDoubleEncoded(String(fields.company || '')).trim(),
        location: clip(repairDoubleEncoded(String(fields.location || '')), MAX_LOCATION_CHARS),
        employment_type: repairDoubleEncoded(String(fields.employment_type || '')).trim(),
        salary_range: fields.salary_range || salaryFromText(description),
        posted_date: isoDate(fields.posted_date),
        description,
        skills,
        skills_source: skillsSource,
        /* The URL is text a board handed us, so it carries the same upstream damage the fields
         * above are repaired for: the run of 17 December shipped a SmartRecruiters apply_url holding
         * U+0080 and U+0099, the Latin-1 reading of a Windows-1252 euro and trademark, and the counts
         * guard refused it as MISDECODED. Only a C1 control triggers the repair, so an ordinary
         * percent-encoded URL is untouched. */
        apply_url: repairDoubleEncoded(String(fields.apply_url || '')),
        source: repairDoubleEncoded(String(fields.source || '')),
        country,
        // the board's own categories, printed as facts and never as skills: see categoryLabel
        department: categoryLabel(fields.department),
        industry: categoryLabel(fields.industry),
        experience_level: categoryLabel(fields.experience_level),
        remote: remoteFromFeed(fields.remote, fields.location),
        landed_url: fields.landed_url || fields.apply_url,
        // The wording is a contract, not a message: backend/lite/store.js and the health route count
        // a posting as confirmed from the ATS feed when this string carries "ATS feed", and the
        // public total the jobs page prints is that count. Reword it and the number drops to zero.
        verification: `ATS feed returned this posting on ${new Date().toISOString().slice(0, 10)}`,
        // When this row was last seen alive, and how. A feed returning the posting and a page load
        // finding it are different kinds of sighting: the first says the board still lists it, the
        // second says the page still answers. A rule that drops rows on a grace period needs to
        // know which, so the date lives in a field rather than only inside the sentence above.
        last_seen: { date: new Date().toISOString().slice(0, 10), how: 'feed' },
    };
}

/*
 * One row per posting, built from the payload the board publishes.
 *
 * This is the only place a board's fields are read, so the field each row comes from is written
 * once, next to its name, and tests/jobs-ingestion.test.js can put a recorded payload through it
 * without a network. Every value is copied from the payload; nothing is filled in, and a field the
 * board does not publish stays empty.
 */
const TO_ROW = {
    // Greenhouse puts the posting on the board list itself, as one HTML field: content.
    greenhouse: (board, job) => makeRow({
        title: job.title,
        company: board.company,
        location: job.location && job.location.name,
        descriptionParts: [job.content],
        apply_url: job.absolute_url,
        landed_url: job.absolute_url,
        posted_date: job.updated_at || job.first_published,
        // departments comes with content=true, in the same payload the body arrives in
        department: job.departments,
        source: 'greenhouse',
    }),

    // Lever splits a posting three ways: descriptionPlain is the opening plus the body, lists[]
    // holds the responsibilities and requirements as a heading and HTML, additionalPlain is the
    // closing block. Reading descriptionPlain alone drops the requirements.
    lever: (board, job) => {
        const categories = job.categories || {};
        const salary = job.salaryRange
            ? [job.salaryRange.min, job.salaryRange.max].filter((n) => n !== undefined && n !== null).join(' - ')
            : '';
        return makeRow({
            title: job.text,
            company: board.company,
            location: categories.location,
            employment_type: categories.commitment,
            descriptionParts: [
                job.descriptionPlain || job.description,
                ...(Array.isArray(job.lists) ? job.lists.map((list) => `${list.text || ''}\n${list.content || ''}`) : []),
                job.additionalPlain || job.additional,
            ],
            salary_range: salary,
            apply_url: job.hostedUrl,
            landed_url: job.hostedUrl,
            posted_date: job.createdAt,
            // the department is the board's own word for the department; a board that leaves it
            // empty still names a team, and a team is closer to a department than an empty fact
            department: categories.department || categories.team,
            source: 'lever',
        });
    },

    // Ashby sends the posting as descriptionHtml, with descriptionPlain beside it.
    ashby: (board, job) => {
        const comp = job.compensation && job.compensation.compensationTierSummary;
        return makeRow({
            title: job.title,
            company: board.company,
            location: job.location,
            employment_type: job.employmentType,
            descriptionParts: [job.descriptionHtml || job.descriptionPlain],
            salary_range: typeof comp === 'string' ? comp : '',
            apply_url: job.jobUrl,
            landed_url: job.jobUrl,
            posted_date: job.publishedAt || job.updatedAt,
            department: job.department || job.team,
            remote: job.isRemote,
            source: 'ashby',
        });
    },

    // Workable's widget answers with the whole posting in description; a board that also fills
    // requirements gets both.
    workable: (board, job) => makeRow({
        title: job.title,
        company: board.company,
        location: [job.city, job.state, job.country].filter(Boolean).join(', '),
        employment_type: job.employment_type,
        descriptionParts: [job.description, job.requirements],
        apply_url: job.url || job.application_url,
        landed_url: job.url,
        posted_date: job.published_on || job.created_at,
        department: job.department,
        industry: job.industry,
        experience_level: job.experience,
        remote: job.telecommuting,
        country: countryFromCode(job.country) || countryFromText(job.country),
        source: 'workable',
    }),

    // The SmartRecruiters list endpoint carries no posting text at all: name, location and dates
    // only. The words are on the posting itself, under jobAd.sections, so the fetcher reads each
    // kept posting once more and hands the detail in here. The apply link is built from the board
    // slug and the posting id: job.ref is the API endpoint, and an Apply button that opens JSON is
    // not an application.
    smartrecruiters: (board, job, detail) => {
        const loc = job.location || {};
        // the feed puts a country code in loc.country ("us", "eg"); the row prints a country name
        const place = [loc.city, loc.region, countryFromCode(loc.country) || loc.country].filter(Boolean).join(', ');
        const sections = (detail && detail.jobAd && detail.jobAd.sections) || {};
        const sectionText = (name) => (sections[name] && sections[name].text) || '';
        const pageUrl = job.id ? `https://jobs.smartrecruiters.com/${board.slug}/${job.id}` : '';
        return makeRow({
            title: job.name,
            company: board.company,
            location: place,
            employment_type: job.typeOfEmployment && job.typeOfEmployment.label,
            descriptionParts: [
                sectionText('companyDescription'),
                sectionText('jobDescription'),
                sectionText('qualifications'),
                sectionText('additionalInformation'),
            ],
            apply_url: pageUrl,
            landed_url: pageUrl,
            posted_date: job.releasedDate,
            // the board's function ("Engineering") says more to a reader than its department
            // ("Services"), so the function is the department fact and the department is the fallback
            department: (job.function && job.function.label) || (job.department && job.department.label),
            industry: job.industry && job.industry.label,
            experience_level: job.experienceLevel && job.experienceLevel.label,
            remote: loc.remote,
            country: countryFromCode(loc.country) || countryFromText(loc.country),
            source: 'smartrecruiters',
        });
    },

    // Recruitee splits the posting into description and requirements, and repeats the same text
    // under translations.en on the boards that fill it in.
    recruitee: (board, job) => {
        const english = (job.translations && job.translations.en) || {};
        return makeRow({
            title: job.title,
            company: board.company,
            location: [job.city, job.country].filter(Boolean).join(', '),
            employment_type: job.employment_type_code || job.employment_type,
            descriptionParts: [job.description, job.requirements, english.description],
            // Recruitee is the one board that publishes tags, and they are not a skill list: they
            // carry "Hybrid" and the like. They are handed over here so makeRow can keep only the
            // ones the vocabulary knows; dropping them on the floor was the other way to be safe,
            // and it also threw away a real skill when a board tagged one.
            tags: job.tags,
            salary_range: job.salary && (job.salary.min || job.salary.max)
                ? `${job.salary.currency || ''} ${job.salary.min || ''} - ${job.salary.max || ''}`.trim()
                : '',
            apply_url: job.careers_url || job.url,
            landed_url: job.careers_url,
            posted_date: job.published_at,
            department: job.department,
            industry: job.category_code,
            experience_level: job.experience_code,
            remote: job.remote,
            country: countryFromCode(job.country_code),
            source: 'recruitee',
        });
    },

    // Amazon's search feed carries description_short (a one-line teaser) and description (the
    // posting), plus the two qualification blocks. The teaser is used only when the posting itself
    // is missing, which is why every row used to arrive 200 characters long.
    amazon: (board, job) => makeRow({
        title: job.title,
        company: 'Amazon',
        location: job.location,
        employment_type: job.job_schedule_type,
        descriptionParts: [job.description || job.description_short, job.basic_qualifications, job.preferred_qualifications],
        apply_url: job.job_path ? `https://www.amazon.jobs${job.job_path}` : '',
        landed_url: job.job_path ? `https://www.amazon.jobs${job.job_path}` : '',
        posted_date: job.posted_date,
        department: job.job_category || job.job_family,
        country: countryFromText(job.location),
        source: 'amazon',
    }),
};

async function fetchGreenhouse(board, options = {}) {
    const host = board.host || 'boards-api.greenhouse.io';
    const { data, error } = await getJson(`https://${host}/v1/boards/${board.slug}/jobs?content=true`);
    if (error || !data || !Array.isArray(data.jobs)) return { rows: [], error: error || 'no jobs array' };
    // The cap is applied before the row is built: a board with 4,500 postings must not build
    // 4,500 rows to keep 25 of them.
    const kept = data.jobs.slice(0, options.limit || data.jobs.length);
    const rows = kept.map((job) => TO_ROW.greenhouse(board, job)).filter((row) => row.title && row.apply_url);
    return { rows, error: '', raw: data.jobs.length, capped: data.jobs.length - kept.length };
}

async function fetchLever(board, options = {}) {
    const { data, error } = await getJson(`https://api.lever.co/v0/postings/${board.slug}?mode=json`);
    if (error || !Array.isArray(data)) return { rows: [], error: error || 'no postings array' };
    // The cap is applied before the row is built: a board with 4,500 postings must not build
    // 4,500 rows to keep 25 of them.
    const kept = data.slice(0, options.limit || data.length);
    const rows = kept.map((job) => TO_ROW.lever(board, job)).filter((row) => row.title && row.apply_url);
    return { rows, error: '', raw: data.length, capped: data.length - kept.length };
}

async function fetchAshby(board, options = {}) {
    const { data, error } = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${board.slug}?includeCompensation=true`);
    if (error || !data || !Array.isArray(data.jobs)) return { rows: [], error: error || 'no jobs array' };
    // The cap is applied before the row is built: a board with 4,500 postings must not build
    // 4,500 rows to keep 25 of them.
    const kept = data.jobs.slice(0, options.limit || data.jobs.length);
    const rows = kept.map((job) => TO_ROW.ashby(board, job)).filter((row) => row.title && row.apply_url);
    return { rows, error: '', raw: data.jobs.length, capped: data.jobs.length - kept.length };
}

async function fetchWorkable(board, options = {}) {
    const { data, error } = await getJson(`https://apply.workable.com/api/v1/widget/accounts/${board.slug}?details=true`);
    if (error || !data || !Array.isArray(data.jobs)) return { rows: [], error: error || 'no jobs array' };
    // The cap is applied before the row is built: a board with 4,500 postings must not build
    // 4,500 rows to keep 25 of them.
    const kept = data.jobs.slice(0, options.limit || data.jobs.length);
    const rows = kept.map((job) => TO_ROW.workable(board, job)).filter((row) => row.title && row.apply_url);
    return { rows, error: '', raw: data.jobs.length, capped: data.jobs.length - kept.length };
}

async function fetchSmartRecruiters(board, options = {}) {
    const { data, error } = await getJson(`https://api.smartrecruiters.com/v1/companies/${board.slug}/postings?limit=100`);
    if (error || !data || !Array.isArray(data.content)) return { rows: [], error: error || 'no content array' };
    // The list carries no posting text, so every posting this run keeps costs one more request.
    // A refresh run only needs the postings the file already holds, and it says which those are.
    const pageUrl = (job) => (job.id ? `https://jobs.smartrecruiters.com/${board.slug}/${job.id}` : '');
    const kept = options.known
        ? data.content.filter((job) => options.known.has(pageUrl(job)))
        : data.content.slice(0, options.limit || data.content.length);
    let detailErrors = 0;
    const details = await mapWithConcurrency(kept, 6, async (job) => {
        const url = job.ref || `https://api.smartrecruiters.com/v1/companies/${board.slug}/postings/${job.id}`;
        const result = await getJson(url);
        if (result.error) detailErrors += 1;
        return { id: job.id, detail: result.data };
    });
    const detailById = new Map(details.map((entry) => [entry.id, entry.detail]));
    const rows = (options.known ? data.content : kept)
        .map((job) => TO_ROW.smartrecruiters(board, job, detailById.get(job.id) || null))
        .filter((row) => row.title && row.apply_url);
    // A refresh run also reads the postings the board's newest hundred no longer lists: the file
    // holds them, their own page still answers, and their words are one request away.
    let extraRows = [];
    if (options.known) {
        const listed = new Set(data.content.map((job) => pageUrl(job)));
        const prefix = `https://jobs.smartrecruiters.com/${board.slug}/`;
        const missing = [...options.known].filter((url) => url.startsWith(prefix) && !listed.has(url));
        const extra = await mapWithConcurrency(missing, 6, async (url) => {
            const result = await getJson(`https://api.smartrecruiters.com/v1/companies/${board.slug}/postings/${url.slice(prefix.length)}`);
            if (result.error) { detailErrors += 1; return null; }
            return result.data;
        });
        extraRows = extra
            .filter(Boolean)
            .map((detail) => TO_ROW.smartrecruiters(board, detail, detail))
            .filter((row) => row.title && row.apply_url);
    }
    return { rows: rows.concat(extraRows), error: '', raw: data.content.length, capped: data.content.length - kept.length, detailErrors };
}

async function fetchRecruitee(board, options = {}) {
    const { data, error } = await getJson(`https://${board.slug}.recruitee.com/api/offers/`);
    if (error || !data || !Array.isArray(data.offers)) return { rows: [], error: error || 'no offers array' };
    // The cap is applied before the row is built: a board with 4,500 postings must not build
    // 4,500 rows to keep 25 of them.
    const kept = data.offers.slice(0, options.limit || data.offers.length);
    const rows = kept.map((job) => TO_ROW.recruitee(board, job)).filter((row) => row.title && row.apply_url);
    return { rows, error: '', raw: data.offers.length, capped: data.offers.length - kept.length };
}

async function fetchAmazon(board, options = {}) {
    const { data, error } = await getJson('https://www.amazon.jobs/en/search.json?result_limit=100&offset=0&sort=recent');
    if (error || !data || !Array.isArray(data.jobs)) return { rows: [], error: error || 'no jobs array' };
    // The cap is applied before the row is built: a board with 4,500 postings must not build
    // 4,500 rows to keep 25 of them.
    const kept = data.jobs.slice(0, options.limit || data.jobs.length);
    const rows = kept.map((job) => TO_ROW.amazon(board, job)).filter((row) => row.title && row.apply_url);
    return { rows, error: '', raw: data.jobs.length, capped: data.jobs.length - kept.length };
}

const FETCHERS = {
    greenhouse: fetchGreenhouse,
    lever: fetchLever,
    ashby: fetchAshby,
    workable: fetchWorkable,
    smartrecruiters: fetchSmartRecruiters,
    recruitee: fetchRecruitee,
    amazon: fetchAmazon,
};

function readExisting() {
    try {
        const parsed = JSON.parse(fs.readFileSync(OUT_FILE, 'utf-8'));
        if (Array.isArray(parsed)) return [];
        return Array.isArray(parsed.jobs) ? parsed.jobs : [];
    } catch (err) {
        return [];
    }
}

function readExistingMeta() {
    try {
        const parsed = JSON.parse(fs.readFileSync(OUT_FILE, 'utf-8'));
        return (parsed && !Array.isArray(parsed) && parsed.meta) ? parsed.meta : {};
    } catch (err) {
        return {};
    }
}

/* The postings a link-health pass found closed on the employer's own board, by the address the row
 * carried. A feed that still lists one of them does not put it back on the site: measured
 * 2026-12-15, six of the fifteen dead rows in the shipped catalogue had been returned by their own
 * feed that same evening, so the feed is a sighting and not a verdict of existence. The row returns
 * only when that pass finds the posting on the board again and takes it out of the archive. */
function readClosedPostings() {
    const file = path.join(ROOT_DIR, 'database', 'registry', 'closed-job-postings.json');
    try {
        const archive = JSON.parse(fs.readFileSync(file, 'utf-8'));
        const keys = new Set();
        for (const row of Array.isArray(archive.rows) ? archive.rows : []) {
            const key = row && row.apply_url ? String(row.apply_url) : '';
            if (key) keys.add(key);
        }
        return keys;
    } catch (err) {
        return new Set();
    }
}

/* The key a merge matches on is the id a saved posting is stored against, and that rule lives in
 * frontend/js/job-identity.js (re-exported as backend/lib/job-identity.js). It was written here a
 * second time - the apply url, then title|company - which is the same rule spelled differently, and
 * a merge key that drifts from the stored id re-adds a posting the site already holds. */
function keyOf(row) {
    return jobExternalId(row);
}

// How many postings each board is allowed to contribute to one run.
//
// A flat cap is a floor with a stop, not a sample: at 25 per board the five boards holding 70% of
// what the file leaves out were cut to the same 25 as a board with 26 postings. This gives every
// board the floor, and splits what is left of the budget by the square root of what the board
// offered on the previous run, so a board with 4,500 postings gets more than one with 500 and
// neither gets everything.
//
// The sizes come from the previous document's meta.boards, which is the only place the run can
// learn a board's size before asking it. A board with no history gets the floor, which is also how
// a new board enters.
//
// The invariant: no board's limit may fall below the number of its rows already in the file. A
// board that shrank keeps the rows it has, and the allocation never takes one away. When that
// invariant pushes the total over the budget, the budget is what gives, and the run says so.
function allocateBoardLimits({ boards, previousMeta, previousByBoard, budget, floor }) {
    const key = (board) => boardKey(board.source, board.company);
    const sizes = new Map();
    for (const entry of (previousMeta && Array.isArray(previousMeta.boards) ? previousMeta.boards : [])) {
        const k = boardKey(entry.source, entry.company);
        const offered = (entry.returned || 0) + (entry.truncated || 0);
        if (offered > sizes.get(k) || !sizes.has(k)) sizes.set(k, offered);
    }
    const keys = boards.map(key);
    const sizeOf = (k) => sizes.get(k) || 0;
    const floorFor = (k) => { const size = sizeOf(k); return size > 0 && size <= floor ? size : floor; };
    // The part no allocation may cut: the floor, or the rows the board already holds when that is
    // more. Everything else is what the budget is divided among.
    const base = new Map(keys.map((k) => [k, Math.max(floorFor(k), previousByBoard.get(k) || 0)]));
    const baseTotal = keys.reduce((sum, k) => sum + base.get(k), 0);
    const rest = Math.max(0, budget - baseTotal);
    // Largest-remainder split of the rest by sqrt(size), so the total lands on the budget instead of
    // a few rows over it: an allocation that overshoots the budget puts the run back on the total
    // cap, and the boards that lose are whichever ones the loop reached last.
    const weight = (k) => (sizeOf(k) > base.get(k) ? Math.sqrt(sizeOf(k)) : 0);
    const weightTotal = keys.reduce((sum, k) => sum + weight(k), 0) || 1;
    const share = new Map(keys.map((k) => {
        const exact = rest * weight(k) / weightTotal;
        return [k, Math.floor(exact)];
    }));
    let spare = rest - keys.reduce((sum, k) => sum + share.get(k), 0);
    const byRemainder = keys
        .map((k) => [k, (rest * weight(k) / weightTotal) - share.get(k)])
        .sort((a, b) => b[1] - a[1]);
    for (const [k] of byRemainder) {
        if (spare <= 0) break;
        if (weight(k) <= 0) continue;
        share.set(k, share.get(k) + 1);
        spare -= 1;
    }
    const limits = new Map();
    let aboveFloor = 0;
    if (baseTotal > budget) {
        // The file already holds more rows than the budget allows, so the invariant cannot hold for
        // every board at once. The budget wins, because an allocation over it hands the decision to
        // the order the boards are asked in. Every board is cut by the same ratio instead, so what a
        // board contributes is still a function of its size and nothing else.
        const ratio = budget / baseTotal;
        const scaled = keys.map((k) => {
            const exact = base.get(k) * ratio;
            return [k, Math.floor(exact), exact - Math.floor(exact)];
        });
        let left = budget - scaled.reduce((sum, [, v]) => sum + v, 0);
        for (const [k, v] of scaled) limits.set(k, v);
        for (const [k] of scaled.slice().sort((a, b) => b[2] - a[2])) {
            if (left <= 0) break;
            limits.set(k, limits.get(k) + 1);
            left -= 1;
        }
    } else {
        for (const k of keys) {
            const limit = base.get(k) + share.get(k);
            limits.set(k, limit);
        }
    }
    for (const k of keys) if (limits.get(k) > floor) aboveFloor += 1;
    const planned = [...limits.values()].reduce((a, b) => a + b, 0);
    return { limits, planned, baseTotal, rest, aboveFloor, floor, budget, key };
}

/**
 * What leaves the file when it holds more than its cap. Two rules, in this order.
 *
 * 1. A row whose own page said gone goes first, oldest stale_since first. It is the only row the
 *    file has evidence against, and a job page that cannot be opened is worth nothing to a reader.
 *
 * 2. Then live rows, but not by comparing last_seen across boards. The boards do not answer alike:
 *    a full board re-lists every row every run, so its last_seen is always today, while a search
 *    feed or a capped board only re-lists its newest rows and the rest are refreshed by the page
 *    ask a week at a time. The oldest last_seen in the file is therefore mostly the slowest
 *    answerer, which says nothing about whether the posting is open. So each board is given the
 *    share the allocation would give it from scratch (the floor, then the rest by the square root
 *    of what it offers: its target), only a board holding more than its target has rows to lose,
 *    and the rows still to drop are divided among those boards in proportion to how far over
 *    they are. Inside a board the order is the oldest last_seen first, a row with none before any
 *    that has one, then the older posted_date, then the url, so a tie is not decided by the order
 *    the file happened to be in.
 *
 * The targets sum to no more than the cap, so the excess over them is always at least what has to
 * go: the rule can always finish, and no board is pushed below the floor to do it. A big board
 * whose rows all look equally fresh loses in proportion to its excess, not all at once and not
 * none: it cannot take the whole budget, and it cannot be emptied either.
 */
function dropToFileCap(rows, cap, targets) {
    const report = { cap, before: rows.length, after: rows.length, dropped: 0, stale: 0, live: 0, boards: [] };
    if (!(cap > 0) || rows.length <= cap) return { rows, report };
    const drop = new Set();
    const by = new Map();
    const note = (row, why) => {
        const k = boardKey(row.source, row.company);
        if (!by.has(k)) by.set(k, { source: row.source, company: row.company, stale: 0, live: 0, oldest: '', newest: '' });
        const e = by.get(k);
        e[why] += 1;
        const seen = row.last_seen && row.last_seen.date ? row.last_seen.date : '';
        if (why === 'live') {
            if (!e.oldest || seen < e.oldest) e.oldest = seen;
            if (!e.newest || seen > e.newest) e.newest = seen;
        }
    };
    let need = rows.length - cap;
    const stale = rows.filter((r) => r.stale).sort((a, b) =>
        String(a.stale_since || '').localeCompare(String(b.stale_since || '')) || String(a.apply_url).localeCompare(String(b.apply_url)));
    for (const row of stale) {
        if (need <= 0) break;
        drop.add(row); note(row, 'stale'); need -= 1; report.stale += 1;
    }
    if (need > 0) {
        const groups = new Map();
        for (const row of rows) {
            if (drop.has(row)) continue;
            const k = boardKey(row.source, row.company);
            if (!groups.has(k)) groups.set(k, []);
            groups.get(k).push(row);
        }
        const excess = [...groups.entries()].map(([k, list]) => [k, Math.max(0, list.length - (targets.get(k) || 0))]);
        const totalExcess = excess.reduce((sum, [, e]) => sum + e, 0);
        // largest-remainder split of what is still to drop, by excess, never past a board's excess
        const exact = excess.map(([k, e]) => [k, e, totalExcess ? need * e / totalExcess : 0]);
        const take = new Map(exact.map(([k, e, x]) => [k, Math.min(e, Math.floor(x))]));
        let left = need - [...take.values()].reduce((a, b) => a + b, 0);
        for (const [k, e, x] of exact.slice().sort((a, b) => (b[2] - Math.floor(b[2])) - (a[2] - Math.floor(a[2])) || String(a[0]).localeCompare(String(b[0])))) {
            if (left <= 0) break;
            if (take.get(k) < e) { take.set(k, take.get(k) + 1); left -= 1; }
        }
        for (const [k, list] of groups) {
            const n = take.get(k) || 0;
            if (!n) continue;
            const ordered = list.slice().sort((a, b) => {
                const sa = a.last_seen && a.last_seen.date ? a.last_seen.date : '';
                const sb = b.last_seen && b.last_seen.date ? b.last_seen.date : '';
                return sa.localeCompare(sb) || String(a.posted_date || '').localeCompare(String(b.posted_date || '')) || String(a.apply_url).localeCompare(String(b.apply_url));
            });
            for (const row of ordered.slice(0, n)) { drop.add(row); note(row, 'live'); report.live += 1; }
        }
    }
    const kept = rows.filter((r) => !drop.has(r));
    report.after = kept.length;
    report.dropped = drop.size;
    report.boards = [...by.values()].sort((a, b) => (b.stale + b.live) - (a.stale + a.live) || String(a.source).localeCompare(String(b.source)));
    return { rows: kept, report };
}

/*
 * Hold the rows to the file's cap, in place, and hand back what the run reports about it.
 *
 * dropToFileCap gives back the array it was handed whenever the file is already at or under the
 * cap, so clearing `rows` before copying the kept rows back in would empty the array it is about
 * to copy from: a run over a file under the cap wrote a jobs document with no rows in it. The
 * kept rows are copied first for that reason. Over the cap the function returns a new array, which
 * is the only case the unit tests reached and the only case the run that shipped met.
 *
 * The report is computed before the array is cleared, so it still says how many rows went in:
 * a log line reading "1,463 row(s)" describes what arrived, not what the file holds.
 */
/* A board that answered must not be zeroed by the file cap. The floor is itself capped at
 * cap / boards, so a run with more boards than the cap can afford cuts the floor rather than the cap. */
function holdTargetsWithFloor(targets, boardKeys, cap, floor = 0) {
    const out = new Map(targets);
    const keys = [...new Set(boardKeys)];
    if (!(cap > 0) || !keys.length) return { targets: out, floor: 0, cut: false, raised: 0 };
    const affordable = Math.floor(cap / keys.length);
    const used = Math.max(0, Math.min(floor, affordable));
    let raised = 0;
    for (const key of keys) {
        const current = out.get(key) || 0;
        if (current < used) { out.set(key, used); raised += 1; }
    }
    return { targets: out, floor: used, cut: used < floor, raised };
}

function capFileRows(rows, cap, targets) {
    const capped = dropToFileCap(rows, cap, targets);
    const kept = capped.rows.slice();
    rows.length = 0;
    rows.push(...kept);
    return capped.report;
}

/*
 * A feed sighting does not outrank a page load.
 *
 * Every row carries one sentence saying how it was last confirmed, and the two sentences answer
 * different questions: "ATS feed returned this posting on <day>" says the board still lists the
 * posting, and "page loaded HTTP 200 ..." says the page itself still answered. A refresh run only
 * asks the feeds, so it arrives holding the weaker sentence for every row it sees - including a
 * row an earlier run opened and found answering. Replacing the row wholesale therefore erased the
 * stronger sighting, and the public stats, which count the page-load sentence
 * (backend/lite/store.js, and verified_by_page_load in the file's own meta), fell to zero on a run
 * that changed nothing about the posting. The feed still described the row, so the feed's fields
 * win; only the verdict stays at its strongest.
 *
 * A stale mark is not carried: a posting the feed returns again after its page said it was gone is
 * a posting that came back, and the feed is the newer answer.
 */
function keepStrongerVerdict(previous, incoming) {
    const before = String((previous && previous.verification) || '');
    const after = String((incoming && incoming.verification) || '');
    if (!before.startsWith('page loaded') || !after.startsWith('ATS feed returned')) return incoming;
    const kept = Object.assign({}, incoming, { verification: previous.verification });
    // The page record is what the page said on the day it was read. A feed run never looks at the
    // page, so it cannot replace it and must not drop it: the row keeps the record and its read_at
    // until a later page read writes a newer one.
    if (previous.page) kept.page = previous.page;
    /* The picture is the same kind of fact: scripts/ingestion/harvest-posting-images.js read it off
     * the posting's page, and a feed run never looks at the page, so it cannot replace it and must
     * not drop it. */
    if (previous.thumbnail) kept.thumbnail = previous.thumbnail;
    if (previous.image) kept.image = previous.image;
    return kept;
}

function mergeRows(existing, incoming) {
    const out = existing.slice();
    const index = new Map();
    out.forEach((row, i) => { const key = keyOf(row); if (key) index.set(key, i); });
    let added = 0;
    let updated = 0;
    for (const row of incoming) {
        const key = keyOf(row);
        if (!key) continue;
        if (index.has(key)) { out[index.get(key)] = keepStrongerVerdict(out[index.get(key)], row); updated += 1; }
        else { index.set(key, out.length); out.push(row); added += 1; }
    }
    return { rows: out, added, updated };
}

async function mapWithConcurrency(items, limit, worker) {
    const results = new Array(items.length);
    let cursor = 0;
    async function run() {
        while (cursor < items.length) {
            const index = cursor++;
            results[index] = await worker(items[index], index);
        }
    }
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
    return results;
}

/* A board that answers with postings and puts none in the file is a silent hole. */
function boardsThatContributedNothing(rows, boardStats = []) {
    const companyOfBoard = (b) => b.company || b.label || b.slug;
    const out = [];
    for (const board of Array.isArray(boardStats) ? boardStats : []) {
        const returned = board.returned || 0;
        if (returned <= 0) continue;
        const included = (Array.isArray(rows) ? rows : [])
            .filter((row) => boardKey(row.source, row.company) === boardKey(board.source, companyOfBoard(board)))
            .length;
        if (included === 0) {
            out.push({ source: board.source, company: companyOfBoard(board), returned, state: board.state || '', state_reason: board.state_reason || '' });
        }
    }
    return out;
}

function buildMeta(rows, boardStats = [], runCounts = {}) {
    /* What the file holds for a board, counted off the rows it is handed. This used to be copied from
     * the caller's boardStats, and the ingestion's own caller computed it from the rows while
     * scripts/ci/recompute-jobs-meta.js passed the file's existing number straight back in - so the
     * block could not be corrected by the tool whose whole job is to correct it. Measured 2026-12-16:
     * greenhouse|Anduril Industries said 158 while the file held 157, and the recompute reported
     * "meta already matched the rows". One definition now: the rows in hand. */
    const companyOfBoard = (b) => b.company || b.label || b.slug;
    const includedFor = (b) => rows.filter((row) => boardKey(row.source, row.company) === boardKey(b.source, companyOfBoard(b))).length;
    const byCountry = {};
    let withSkills = 0;
    let withSalary = 0;
    let verifiedByPage = 0;
    let verifiedByApi = 0;
    for (const row of rows) {
        const key = row.country || 'Remote / global';
        byCountry[key] = (byCountry[key] || 0) + 1;
        if (Array.isArray(row.skills) && row.skills.length) withSkills += 1;
        if (row.salary_range) withSalary += 1;
        if (String(row.verification || '').startsWith('page loaded')) verifiedByPage += 1;
        else if (row.verification) verifiedByApi += 1;
    }
    const sortedCountries = {};
    for (const [key, value] of Object.entries(byCountry).sort((a, b) => b[1] - a[1])) sortedCountries[key] = value;
    return {
        generated: new Date().toISOString().slice(0, 10),
        // Two questions, two names that cannot be read for each other: how many rows this file
        // ships, and how many postings the boards offered when the run asked. The old names said
        // "total" and "total available" for them, which reads as if the second were the larger.
        rows_shipped: rows.length,
        postings_the_boards_returned_this_run: boardStats.reduce((sum, b) => sum + (b.returned || 0), 0),
        rows_left_out_by_the_board_cap: boardStats.reduce((sum, b) => sum + (b.truncated || 0), 0),
        // kept because the seed stores this block and scripts/ci/recompute-jobs-meta.js round-trips
        // it; both now have a name above that says which question they answer
        total: rows.length,
        by_country: sortedCountries,
        verified_by_page_load: verifiedByPage,
        verified_by_ats_api: verifiedByApi,
        with_salary_stated: withSalary,
        with_skills: withSkills,
        sources: Object.values(SOURCE_LABELS),
        total_available: boardStats.reduce((sum, b) => sum + (b.returned || 0), 0),
        capped: boardStats.some((b) => includedFor(b) < (b.returned || 0)),
        // What the run planned to take and what it was allowed to ask about directly, so a reader
        // can check the policy and the verification budget against the file they are holding.
        board_allocation: runCounts.allocation
            ? {
                budget: runCounts.allocation.budget,
                planned_rows: runCounts.allocation.planned,
                floor_per_board: runCounts.allocation.floor,
                rule: 'floor of 25 per board, the remainder by the square root of what the board offered on the previous run, never below the rows a board already holds',
            }
            : null,
        stale_check: runCounts.stale || null,
        row_budget: runCounts.rowBudget ? { cap: runCounts.rowBudget.cap, before: runCounts.rowBudget.before, after: runCounts.rowBudget.after, dropped: runCounts.rowBudget.dropped, dropped_stale: runCounts.rowBudget.stale, dropped_live: runCounts.rowBudget.live, by_board: runCounts.rowBudget.boards.map((b) => ({ source: b.source, company: b.company, stale: b.stale, live: b.live })) } : null,
        last_seen: {
            by_feed: rows.filter((r) => r.last_seen && r.last_seen.how === 'feed').length,
            by_page: rows.filter((r) => r.last_seen && r.last_seen.how === 'page').length,
            without_a_date: rows.filter((r) => !r.last_seen || !r.last_seen.date).length,
            newest: rows.reduce((max, r) => (r.last_seen && r.last_seen.date > max ? r.last_seen.date : max), ''),
            oldest: rows.reduce((min, r) => (r.last_seen && r.last_seen.date && (!min || r.last_seen.date < min) ? r.last_seen.date : min), ''),
        },
        by_source: boardStats.reduce((acc, b) => {
            const entry = acc[b.source] || { boards: 0, boards_failed: 0, returned: 0, included: 0 };
            entry.boards += 1;
            if (b.error) entry.boards_failed += 1;
            entry.returned += b.returned || 0;
            entry.included += includedFor(b);
            acc[b.source] = entry;
            return acc;
        }, {}),
        boards: boardStats.map((b) => ({
            source: b.source,
            company: b.company || b.label || b.slug,
            kind: b.kind || boardKind(b.source),
            returned: b.returned || 0,
            included: includedFor(b),
            dropped: b.dropped || 0,
            truncated: b.truncated || 0,
            outcome: b.error ? `failed: ${b.error}` : 'ok',
            // The verdict rides here because this projection IS the file's contract: the seed reads
            // meta.boards[].state and state_reason back to put them on the connector row, and
            // verify:connectors reports them. Carrying them on boardStats alone was not enough -
            // the map below is what reaches the file, so a field it drops does not exist.
            state: b.state || '',
            state_reason: b.state_reason || '',
        })),
        // A run is not the file: these say what this run saw and refused, so a reader can tell a
        // quiet board from a broken one without opening the script.
        fetched_this_run: runCounts.fetchedThisRun || 0,
        duplicate_urls_skipped: runCounts.duplicateKeys || 0,
        dropped_over_total_cap: runCounts.overTotalCap || 0,
        rows_dropped_by_feed_parser: boardStats.reduce((sum, b) => sum + (b.dropped || 0), 0),
        rows_truncated_by_board_cap: boardStats.reduce((sum, b) => sum + (b.truncated || 0), 0),
        notes: `Every row is a single posting pulled from the employer's own applicant tracking feed and fetched live on ${new Date().toISOString().slice(0, 10)}. Salary only where the posting states one. This file is a sample, not a census: rows_shipped is how many postings it holds, postings_the_boards_returned_this_run is how many the boards offered when the run asked, and rows_left_out_by_the_board_cap is what the per-board cap kept out. boards[].included is how many of each board are here.`,
    };
}

// The file already carries the date a row was last seen, inside its verdict sentence. This reads
// it back into the field for rows written before the field existed, and leaves it null where the
// sentence has no date or says something else about the row: a guessed date is worse than a gap,
// because a drop rule would act on it.
/**
 * Rebuilds every row with its keys in the dataset's order (JOB_ORDER from dataset-shapes), with
 * last_seen last, which is where the export puts it. makeRow, backfillLastSeen and mergeRows each
 * place the field differently, so a run that re-fetches some rows and carries others would write
 * two orders, and data:check compares the order. Keys the list does not name keep their relative
 * order, just before last_seen. Returns new objects; values are untouched.
 */
function orderJobRows(rows) {
    const named = JOB_KEY_ORDER.filter((k) => k !== 'last_seen');
    return rows.map((row) => {
        const out = {};
        for (const k of named) if (Object.prototype.hasOwnProperty.call(row, k)) out[k] = row[k];
        for (const k of Object.keys(row)) if (k !== 'last_seen' && !(k in out)) out[k] = row[k];
        if (Object.prototype.hasOwnProperty.call(row, 'last_seen')) out.last_seen = row.last_seen;
        return out;
    });
}

function backfillLastSeen(rows) {
    let filled = 0;
    for (const row of rows) {
        if (row.last_seen && row.last_seen.date) continue;
        const text = String(row.verification || '');
        const dated = /on (\d{4}-\d{2}-\d{2})/.exec(text);
        if (!dated) { row.last_seen = null; continue; }
        if (/^ATS feed returned/.test(text)) {
            row.last_seen = { date: dated[1], how: 'feed' };
            filled += 1;
        } else if (/^page loaded/.test(text)) {
            row.last_seen = { date: dated[1], how: 'page' };
            filled += 1;
        } else {
            // a stale mark, or a landing that was not the posting: seen, but not seen alive
            row.last_seen = null;
        }
    }
    return filled;
}

async function verifyPages(rows, limit) {
    const targets = rows.slice(0, limit);
    await mapWithConcurrency(targets, 4, async (row) => {
        const res = await request(row.apply_url);
        if (res.status === 200) {
            const day = new Date().toISOString().slice(0, 10);
            row.verification = `page loaded HTTP 200 on ${day}`;
            row.last_seen = { date: day, how: 'page' };
        }
    });
}

/*
 * Read posting pages as documents, for a bounded number of rows.
 *
 * verifyPages above asks one question - did the address answer 200 - and records the answer. This
 * asks the page what it is: its own title, the company it names, the location and dates it
 * publishes, and what each of its images is, and it writes that record onto the row as `page`.
 * The verdict sentence is rebuilt rather than appended, so it starts with the page sighting: a
 * feed sighting does not outrank a page load (keepStrongerVerdict), and that rule reads the first
 * words of the sentence.
 *
 * Bounded on purpose. One board answered 200 to 200 pages in 8.9 s and then refused 403 to every
 * request for the next hour; a run reads the rows it is given, at a cadence the board tolerates,
 * and says how many it refused rather than retrying into a block.
 */
async function readPostingPages(rows, limit) {
    const { readPages, postingIdentity } = require('./lib/page-reader');
    const targets = rows.filter((row) => row.apply_url).slice(0, limit);
    if (!targets.length) return;
    const orgNames = new Map(targets.map((row) => [row.apply_url, [row.company]]));
    const started = Date.now();
    const records = await readPages(targets.map((row) => row.apply_url), { browser: 'auto', concurrency: 2, orgNames });
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    const day = new Date().toISOString().slice(0, 10);
    const PAGE_SENTENCE = /^page loaded[^;]*;\s*/;
    let marked = 0;
    let refused = 0;
    let unanswered = 0;
    let withoutRole = 0;
    for (const row of targets) {
        const record = records.get(row.apply_url);
        if (!record) { unanswered += 1; continue; }
        const identity = postingIdentity(record, row);
        const roles = record.imageRoles || {};
        row.page = {
            read_at: day,
            status: record.status,
            tier: record.tier || '',
            final_url: record.finalUrl || '',
            // the page's own <title>, decoded once: the site escapes what it prints, so a stored
            // "&amp;" would reach a reader as the entity (scripts/ci/verify-data-counts.js fails on it)
            title: toPlainText(record.title || ''),
            company: record.jobPosting ? record.jobPosting.company : '',
            location: record.jobPosting ? record.jobPosting.location : '',
            employment_type: record.jobPosting ? record.jobPosting.employmentType : '',
            posted_date: record.jobPosting ? record.jobPosting.datePosted : '',
            salary: record.jobPosting ? record.jobPosting.salary : '',
            text_chars: record.textChars || 0,
            images: (record.images || []).length,
            images_with_alt: record.imagesWithAlt || 0,
            image_roles: roles,
            employer_mark: record.employerMark ? record.employerMark.src : '',
            shows_role: identity.showsRole,
            shows_company: identity.showsCompany,
        };
        if (record.refused) { refused += 1; continue; }
        if (record.status !== 200 || !identity.showsRole) { withoutRole += 1; continue; }
        const rest = String(row.verification || '').replace(PAGE_SENTENCE, '');
        row.verification = `page loaded HTTP 200 on ${day} and shows the role${identity.showsCompany ? ' and the company' : ''}${rest ? `; ${rest}` : ''}`;
        row.last_seen = { date: day, how: 'page' };
        marked += 1;
    }
    const read = targets.length;
    console.log(`[Jobs] page reader: ${read} page(s) read in ${seconds}s, ${marked} confirmed as the posting (role and company on the page), ${withoutRole} answered but did not show the role, ${refused} refused by the server, ${unanswered} with no record`);
}

/*
 * A run that only reads pages.
 *
 * The feed half is what moves the file's population, and a run that exists to find out what the
 * pages say must not move it: this reads the rows the file already holds, asks their pages, writes
 * the page record and the verdict sentence, and rebuilds the meta block from the rows so the two
 * counters that describe verification (meta.verified_by_page_load, meta.last_seen.by_page) stay
 * true. Every other counter is carried over from the file's own meta, because this run saw no
 * board and can neither confirm nor contradict what the last one saw.
 */
async function runPagesOnly(args) {
    const rows = readExisting();
    if (!rows.length) {
        console.error(`[Jobs] pages-only: ${path.relative(ROOT_DIR, OUT_FILE)} holds no rows, so there is nothing to read`);
        return;
    }
    const meta = readExistingMeta();
    const normalised = normaliseStaleRows(rows);
    if (normalised) console.log(`[Jobs] normalised ${normalised} stale row(s)`);
    backfillLastSeen(rows);
    await readPostingPages(rows, args.pageReader > 0 ? args.pageReader : rows.length);
    assertDescriptionShape(rows, 'the file');
    const ordered = orderJobRows(rows);
    // one definition of the meta block, and one definition of what a file can carry over from the
    // run that wrote it: both live in the recompute tool, which the check in `npm test` uses too
    const { boardStatsFromMeta, RUN_ONLY } = require(path.join(ROOT_DIR, 'scripts', 'ci', 'recompute-jobs-meta.js'));
    const rebuilt = buildMeta(ordered, boardStatsFromMeta(meta), {
        fetchedThisRun: meta.fetched_this_run || 0,
        duplicateKeys: meta.duplicate_urls_skipped || 0,
        overTotalCap: meta.dropped_over_total_cap || 0,
    });
    for (const key of RUN_ONLY) {
        if (Object.prototype.hasOwnProperty.call(meta, key)) rebuilt[key] = meta[key];
        else delete rebuilt[key];
    }
    const written = writeDataset({ meta: rebuilt, jobs: ordered });
    console.log(`[Jobs] pages-only: ${ordered.length} row(s), ${rebuilt.verified_by_page_load} confirmed by their own page, ${rebuilt.last_seen.by_page} last seen on a page; wrote ${path.relative(ROOT_DIR, written.shipped)} and ${path.relative(ROOT_DIR, written.registry)}`);
}

async function main() {
    const args = parseArgs(process.argv);
    loadKeywords();
    if (args.pagesOnly) {
        await runPagesOnly(args);
        return;
    }
    console.log(`--- [ATS Jobs Ingestion] ${BOARDS.length} board(s), max ${args.maxPerBoard ? `${args.maxPerBoard} per board` : 'per-board limits from the allocation'}, max ${args.maxTotal} total${args.refreshOnly ? ', refresh only' : ''} ---`);

    // A field backfill refreshes the rows the file already holds and adds none. The file's
    // population is what the site's counts and every before-and-after measurement are keyed to,
    // so a run that exists to fill in a field must not change it as a side effect.
    const existing = readExisting();
    // a row marked before the rule recorded its own account is corrected here, before the merge
    const normalised = normaliseStaleRows(existing);
    if (normalised) console.log(`[Jobs] normalised ${normalised} stale row(s): the landing in landed_url, or a reason in place of a positive line`);
    const seenFilled = backfillLastSeen(existing);
    if (seenFilled) console.log(`[Jobs] last_seen backfilled on ${seenFilled} row(s) from the verdict sentence; ${existing.filter((r) => !r.last_seen).length} row(s) carry no date and stay null`);
    const known = new Set(existing.map((row) => keyOf(row)));
    // what each board put in the file on an earlier run: an empty answer from a board that offered
    // postings before is a ref to check, not a board that closed
    const previousByBoard = new Map();
    for (const row of existing) {
        if (!row || !row.source) continue;
        const key = boardKey(row.source, row.company);
        previousByBoard.set(key, (previousByBoard.get(key) || 0) + 1);
    }

    const allocation = args.maxPerBoard
        ? null
        : allocateBoardLimits({
            boards: BOARDS,
            previousMeta: readExistingMeta(),
            previousByBoard,
            budget: args.maxTotal,
            floor: BOARD_FLOOR,
        });
    if (allocation) {
        const top = [...allocation.limits.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
        console.log(`[Jobs] allocation: ${allocation.planned} row(s) planned across ${BOARDS.length} board(s), budget ${allocation.budget}, floor ${allocation.floor} (${allocation.baseTotal} taken by the floor and the rows boards already hold), the rest by the square root of what each board offered last run; ${allocation.aboveFloor} board(s) above the floor, largest ${top.map(([k, v]) => `${k.split('|')[1]} ${v}`).join(', ')}`);
        if (allocation.baseTotal > allocation.budget) {
            console.log(`[Jobs] allocation: the file already holds ${allocation.baseTotal} row(s), more than the ${allocation.budget} budget, so the budget wins and every board is cut by the same ratio; a board holding 100 rows contributes ${Math.round(100 * allocation.budget / allocation.baseTotal)}`);
        } else {
            console.log(`[Jobs] allocation: planned ${allocation.planned} of ${allocation.budget}, so the budget is the constraint and the order the boards are asked in cannot decide what gets in`);
        }
    }

    const perBoard = await mapWithConcurrency(BOARDS, args.concurrency, async (board) => {
        const fetcher = FETCHERS[board.source];
        if (!fetcher) return { board, rows: [], error: 'no fetcher' };
        const limit = allocation ? allocation.limits.get(allocation.key(board)) : args.maxPerBoard;
        const result = await fetcher(board, { limit, known: args.refreshOnly ? known : null });
        const rows = result.rows;
        const offered = result.error ? null : (typeof result.raw === 'number' ? result.raw : rows.length);
        const state = classifyBoard({
            status: statusFromError(result.error),
            postings: offered,
            previousPostings: previousByBoard.get(boardKey(board.source, board.company)) || 0,
            // this run fetched the board list's own slug, so the ref is a board the ingest reads
            refKnown: true,
        });
        const counted = offered === null ? rows.length : offered;
        console.log(`[${board.source}] ${board.company || board.slug}: ${rows.length} of ${counted} posting(s) — ${state.state}${state.reason ? ` (${state.reason})` : ''}`);
        return {
            board,
            rows,
            returned: rows.length,
            raw: counted,
            capped: result.capped || 0,
            error: result.error,
            state: state.state,
            stateReason: state.reason,
        };
    });

    const failures = perBoard.filter((r) => r.error);
    const suspectRefs = perBoard.filter((r) => r.state === 'suspect-ref');
    if (suspectRefs.length) {
        console.warn(`[Jobs] ${suspectRefs.length} board(s) answered 200 with an empty list after offering postings on an earlier run, so the board ref is worth checking before believing they are empty: ${suspectRefs.map((r) => `${r.board.source}:${r.board.slug}`).join(', ')}`);
    }
    const emptyBoards = perBoard.filter((r) => r.state === 'empty');
    if (emptyBoards.length) {
        console.log(`[Jobs] ${emptyBoards.length} board(s) are genuinely empty (200, no postings, never offered any): ${emptyBoards.map((r) => `${r.board.source}:${r.board.slug}`).join(', ')}`);
    }
    const closedKeys = readClosedPostings();
    let closedSkipped = 0;
    let incoming = [];
    const seen = new Set();
    let duplicateKeys = 0;
    let overTotalCap = 0;
    let notInFile = 0;
    for (const result of perBoard) {
        for (const row of result.rows) {
            const key = keyOf(row);
            if (!key) continue;
            if (closedKeys.has(key)) { closedSkipped += 1; continue; }
            if (args.refreshOnly && !known.has(key)) { notInFile += 1; continue; }
            if (seen.has(key)) { duplicateKeys += 1; continue; }
            seen.add(key);
            if (incoming.length >= args.maxTotal) { overTotalCap += 1; continue; }
            incoming.push(row);
        }
    }
    if (args.refreshOnly) {
        console.log(`[Jobs] refresh-only: ${incoming.length} fetched posting(s) are already in the file, ${notInFile} are not and were not added`);
    }

    if (closedSkipped) {
        console.log(`[Jobs] ${closedSkipped} posting(s) a feed returned are closed on the employer's own board and were not written back (database/registry/closed-job-postings.json)`);
    }
    const { rows, added, updated } = mergeRows(existing, incoming);
    if (args.verifyPages > 0) await verifyPages(rows, args.verifyPages);
    if (args.pageReader > 0) await readPostingPages(rows, args.pageReader);


    // The rows this run did not see from their feed, checked against their own page. The cap keeps
    // a run to a bounded number of extra requests, and the count is logged so the mark is auditable.
    const fetchedKeys = new Set(incoming.map((row) => keyOf(row)));
    const today = new Date().toISOString().slice(0, 10);
    const allCandidates = orderStaleCandidates(rows.filter((row) => row.apply_url && !row.stale && !fetchedKeys.has(keyOf(row))));
    const aged = ageStaleCandidates(allCandidates, today);
    // The skipped rows are written out when asked, because a count cannot be checked and a list
    // can: a reader can open the file and see which rows were passed over and why.
    if (args.staleReport) {
        const lines = ['company,title,board,verdict_date,apply_url'];
        for (const row of aged.dropped) {
            const verdict = verdictDate(row);
            const day = verdict === null ? '' : new Date(verdict).toISOString().slice(0, 10);
            const cell = (value) => `"${String(value == null ? '' : value).replace(/"/g, '""')}"`;
            lines.push([cell(row.company), cell(row.title), cell(row.source), cell(day), cell(row.apply_url)].join(','));
        }
        fs.mkdirSync(path.dirname(args.staleReport), { recursive: true });
        fs.writeFileSync(args.staleReport, `${lines.join('\n')}\n`, 'utf-8');
        console.log(`[Jobs] stale report: ${aged.dropped.length} skipped row(s) written to ${args.staleReport}`);
    }
    const staleCandidates = args.staleFull
        ? aged.kept
        : (args.staleCheck > 0 ? aged.kept.slice(0, args.staleCheck) : []);
    const answers = new Map();
    const probeStats = { requests: 0, skipped: 0 };
    const refused = new Set();
    await mapWithConcurrency(staleCandidates, 4, async (row) => {
        answers.set(row.apply_url, await probeForGone(row, { refused, stats: probeStats }));
    });
    const markedGone = markGoneRows(staleCandidates, answers, today);
    const judgedAlive = recordLiveVerdicts(staleCandidates, answers, today);
    const unjudged = unjudgeableSources(staleCandidates, answers);
    const unjudgedRows = unjudged.reduce((sum, entry) => sum + entry.rows, 0);
    const judgedLive = staleCandidates.length - markedGone - unjudgedRows;
    const refusalNote = refused.size
        ? `, stopped asking ${[...refused].join(', ')} after a refusal${probeStats.skipped ? ` (${probeStats.skipped} row(s) skipped)` : ''}`
        : '';
    // A source the probe could not read is named with the reason. "Left alone" used to cover a
    // refusal as well as a live page, and a reader could not tell the two apart.
    const unjudgedNote = unjudged.length
        ? `; unjudgeable: ${unjudged.map((entry) => `${entry.source} ${entry.rows} row(s) (${entry.why})`).join(', ')}`
        : '';
    console.log(`[Jobs] stale check: ${allCandidates.length} row(s) the feeds did not return, ${aged.dropped.length} skipped with a verdict younger than ${STALE_VERDICT_TTL_DAYS} days, ${staleCandidates.length} asked about directly${args.staleFull ? ' (full sweep)' : ''} in ${probeStats.requests} page request(s), ${markedGone} marked stale (404, 410, a page that said it had expired, or a chain that landed off the posting), ${judgedLive} judged live (${judgedAlive} dated on their own page), ${unjudgedRows} unjudged${unjudgedNote}${refusalNote}`);

    // A count cannot be checked and a list can. Each row this run marked is named with the page's
    // own words, so a reader can open it and see the same thing the probe did - and so a live
    // posting marked by mistake is visible in the log rather than only in a number.
    if (markedGone > 0) {
        const named = staleCandidates.filter((row) => row.stale === true && row.stale_since === today).slice(0, 40);
        for (const row of named) console.log(`[Jobs]   marked: ${row.source} ${row.company || ''} - ${row.title || ''} (${row.verification})`);
        if (markedGone > named.length) console.log(`[Jobs]   marked: ${markedGone - named.length} more not printed`);
    }

    // The file's cap, applied last so a row this run marked gone is the first to go. The targets
    // are the allocation run from nothing: what each board would be given if the file were empty.
    const holdTargets = allocateBoardLimits({ boards: BOARDS, previousMeta: readExistingMeta(), previousByBoard: new Map(), budget: args.maxFileRows, floor: BOARD_FLOOR }).limits;
    /* Every board that put a row in this run keeps at least the floor through the cap. */
    const answering = rows.map((row) => boardKey(row.source, row.company));
    const floored = holdTargetsWithFloor(new Map([...holdTargets].map(([k, v]) => [k, v])), answering, args.maxFileRows, BOARD_FLOOR);
    if (floored.raised) {
        console.log(`[Jobs] floor: ${floored.raised} board(s) raised to ${floored.floor} row(s) through the cap${floored.cut ? ` - the floor was cut from ${BOARD_FLOOR} because ${answering.length} boards x ${BOARD_FLOOR} does not fit the cap of ${args.maxFileRows}` : ''}`);
    }
    const rowBudget = capFileRows(rows, args.maxFileRows, floored.targets);
    if (rowBudget.dropped) {
        console.log(`[Jobs] file cap: ${rowBudget.before} row(s) before, ${rowBudget.after} after, cap ${rowBudget.cap}; dropped ${rowBudget.dropped} (${rowBudget.stale} stale, ${rowBudget.live} live) from ${rowBudget.boards.length} board(s)`);
        for (const b of rowBudget.boards) console.log(`[Jobs]   ${b.source} ${b.company || 'search'}: ${b.stale} stale, ${b.live} live${b.live ? `, last_seen ${b.oldest || 'none'}..${b.newest || 'none'}` : ''}`);
    } else {
        console.log(`[Jobs] file cap: ${rowBudget.before} row(s), under the cap of ${rowBudget.cap}, nothing dropped`);
    }
    const boardStats = perBoard.map((r) => ({
        source: r.board.source,
        company: r.board.company,
        slug: r.board.slug,
        kind: boardKind(r.board.source),
        label: r.board.label || '',
        returned: r.returned || 0,
        // what the file holds for this board, counted off the rows that are written: the rows this
        // run fetched are `returned`, and the file also keeps rows from earlier runs the cap did not
        // fetch again, so the two differ whenever a board is capped
        included: rows.filter((row) => boardKey(row.source, row.company) === boardKey(r.board.source, r.board.company)).length,
        // raw - returned - capped is what the feed offered and the fetcher refused: a row with no
        // title or no apply URL. capped is what the per-board cap kept out of this run.
        dropped: Math.max(0, (r.raw || 0) - (r.returned || 0) - (r.capped || 0)),
        truncated: r.capped || 0,
        error: r.error,
        // the ingest's own verdict on the board, so the registry can carry it instead of a check
        // guessing from a status: ok, empty, suspect-ref, gone or error, with the sentence a person
        // reads beside it
        state: r.state || '',
        state_reason: r.stateReason || '',
    }));

    // The file the jobs page loads carries an excerpt per posting; the full text goes to its shard.
    // Nothing is written before the text is known to read as text: the rows carried over from the
    // file are in `rows` too, and a row whose excerpt is short keeps its words in a shard, so the
    // check runs over the rows and then over what the shards will hold.
    assertDescriptionShape(rows, 'the file');
    const sharded = shardDescriptions(rows);
    assertDescriptionShape(sharded.rows, 'the excerpts');
    assertDescriptionShape(
        Object.entries(sharded.shards).flatMap(([name, doc]) => Object.entries(doc).map(([url, text]) => ({ company: '', title: url, source: `shard ${name}`, description: text }))),
        'the shards',
    );
    // one key order for every row in the file, whichever path built it (makeRow, a carried-over
    // row, a backfill, a whole-row replacement in the merge); the export's order is the contract
    sharded.rows = orderJobRows(sharded.rows);
    /* Named before the file is written, so the line is in the run's own log next to the totals. */
    const silentBoards = boardsThatContributedNothing(sharded.rows, boardStats);
    for (const board of silentBoards) {
        console.warn(`[Jobs] ${board.source}:${board.company} answered with ${board.returned} posting(s) and contributed none to the file${board.state ? ` (board state: ${board.state}${board.state_reason ? `, ${board.state_reason}` : ''})` : ''}`);
    }
    if (silentBoards.length) {
        console.warn(`[Jobs] ${silentBoards.length} board(s) answered with postings and contributed none: ${silentBoards.map((b) => `${b.source}:${b.company}`).join(', ')}`);
    }

    const output = { meta: buildMeta(sharded.rows, boardStats, { duplicateKeys, overTotalCap, fetchedThisRun: incoming.length, allocation, rowBudget, stale: { candidates: allCandidates.length, asked: staleCandidates.length, requests: probeStats.requests, marked: markedGone, judged_live: judgedLive, unjudgeable: unjudged.map((entry) => ({ source: entry.source, rows: entry.rows, why: entry.why })) } }), jobs: sharded.rows };
    writeShards(sharded.shards);
    writeDataset(output);
    const capLeft = boardStats.reduce((sum, b) => sum + (b.truncated || 0), 0);
    console.log(`[Jobs] ${incoming.length} fetched this run (${added} new, ${updated} updated), ${rows.length} in the file after merge.`);
    // the cap is the difference between a sample and a census, and it is invisible unless a run says
    // it: what it protects is a run that finishes - every board is asked, and the file stays small
    // enough for a page to fetch and a person to read
    console.log(`[Jobs] board cap: ${capLeft} posting(s) the boards offered are not in this file (${args.maxPerBoard ? `${args.maxPerBoard} per board` : `allocated ${allocation.planned} row(s) across ${BOARDS.length} board(s)`}); the file is a sample, not a census.`);
    if (failures.length) {
        console.warn(`[Jobs] ${failures.length} board(s) failed and kept their previous rows: ${failures.map((f) => `${f.board.source}:${f.board.slug} (${f.error})`).join(', ')}`);
    }
}

/*
 * The row builder is exported because a posting an administrator adds by hand has to become the
 * same row a collected posting becomes. scripts/admin/manual-admin.js calls makeRow() rather than
 * carrying a second copy of these rules, so a manual job cannot arrive in a shape the collector
 * would never produce. The script still runs exactly as before when it is executed directly.
 */
module.exports = {
    BOARDS,
    holdTargetsWithFloor,

    boardsThatContributedNothing,

    readShards,
    writeShards,
    shardKey,
    allocateBoardLimits,
    backfillLastSeen,
    orderJobRows,
    FETCHERS,
    makeRow,
    TO_ROW,
    joinSections,
    unwrapBrackets,
    descriptionDefect,
    assertDescriptionShape,
    excerptClip,
    MAX_LOCATION_CHARS,
    EXCERPT_CHARS,
    isGoneStatus,
    isRefusalStatus,
    isGoneAnswer,
    bodySaysGone,
    GONE_PAGE_MARKERS,
    postingId,
    probeForGone,
    orderStaleCandidates,
    ageStaleCandidates,
    verdictDate,
    normaliseStaleRows,
    STALE_VERDICT_TTL_DAYS,
    markGoneRows,
    recordLiveVerdicts,
    unjudgeableSources,
    boardKind,
    boardKey,
    stripHtml,
    dropToFileCap,
    capFileRows,
    MAX_FILE_ROWS,
    STALE_CHECK_LIMIT,
    shardKey,
    shardDescriptions,
    skillsFromText,
    keywordForms,
    salaryFromText,
    countryFromText,
    isoDate,
    stripHtml,
    displaySkill,
    knownSkill,
    categoryLabel,
    loadKeywords,
    buildMeta,
    mergeRows,
    writeDataset,
    // exported so the board retry can be proved without waiting twenty seconds for a real stall
    request,
    getJson,
};

if (require.main === module) {
    main().catch((err) => {
        console.error(`[ATS Jobs Ingestion] fatal: ${err.message}`);
        process.exit(1);
    });
}
