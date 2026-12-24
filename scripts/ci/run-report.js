#!/usr/bin/env node
'use strict';
/*
 * One command that says what the data actually is.
 *
 *   npm run report
 *
 * It reads the shipped data files, the counters the two ingestion scripts wrote during their
 * last run, and the previous report, then writes:
 *
 *   docs/project/DATA_RUN_REPORT.md   the page a person reads
 *   database/registry/run-report.json   the snapshot the next run diffs against
 *
 * What it answers, per group (courses, internships, jobs, Arabic localisations):
 *   - how many rows there are, and the change since the previous report
 *   - how much of every field is empty
 *   - which ids, titles and URLs repeat
 *
 * And per source, from the last instrumented run:
 *   - how many records the source returned, how many we kept, how many we dropped and why
 *
 * Dead links are checked by asking each URL for its status. A full sweep of 8,789 course URLs
 * would be a small crawler, so each run probes a fixed-size slice and remembers where it stopped;
 * successive runs cover the whole set. The slice size and the cursor are printed, so the report
 * never implies it checked more than it did.
 *
 * Nothing here guesses. A field with no value is reported as empty, a source that failed is
 * reported as failed, and a section whose input is missing says so.
 */
const fs = require('fs');
/* The same rule the API and the employer page count by: a posting the harvest marked stale is not
   a posting the site can show, so it is not one of the rows counts.json may promise. */
const { livePostings } = require('../../frontend/js/posting-live.js');
const path = require('path');
const https = require('https');
const http = require('http');
const pipeline = require('../../backend/lib/data-pipeline');
const pipelineSteps = require('../../backend/lib/pipeline-steps');

const ROOT = path.join(__dirname, '..', '..');
const DATA = path.join(ROOT, 'frontend', 'data');
const REGISTRY = path.join(ROOT, 'database', 'registry');
const REPORT_MD = path.join(ROOT, 'docs', 'project', 'DATA_RUN_REPORT.md');
const SNAPSHOT_FILE = path.join(REGISTRY, 'run-report.json');
/* The same snapshot, shipped: the admin console's Data pipeline section reads it when no server is
 * running (the static preview), and backend/lib/data-pipeline.js reads the same shape when one is.
 * One producer, two copies, and backend/lib/export-mirrors.js holds them to being identical. */
const SHIPPED_SNAPSHOT_FILE = path.join(DATA, 'run-report.json');
const RUN_STATS_FILE = path.join(REGISTRY, 'ingestion-run.json');

const PROBE_LIMIT = Number(process.env.REPORT_PROBE_LIMIT || 200);
const PROBE_CONCURRENCY = Number(process.env.REPORT_PROBE_CONCURRENCY || 8);
const PROBE_TIMEOUT_MS = Number(process.env.REPORT_PROBE_TIMEOUT_MS || 8000);
const UA = 'Mozilla/5.0 (compatible; HuntYourTrack-Report/1.0)';
// Some sites answer 404 to an agent they do not recognise and 200 to a browser. A page that does
// that is not gone, so a dead answer is asked once more from a browser before it is believed.
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

// Tracks the ingestion code can return: the Coursera domain table and the board-text inference in
// scripts/ingestion/reverse-api-ingestion.js, plus the tracks the hand-written seed rows declare. A
// track outside this list was not written by the code that runs every night.
// A platform is a site that hosts courses; several of them also sell their own courses, so their
// name appears in the provider column too. That is not the defect this check looks for: a platform
// name in the platform field is the field doing its job.
const PLATFORM_NAMES = new Set([
    'coursera', 'edx', 'futurelearn', 'mit opencourseware', 'openlearn', 'udemy', 'codecademy',
    'lecturio', 'udacity', 'pluralsight', 'edraak', 'maharatech', 'skillshare', 'microsoft learn',
    'grow with google', 'datacamp', 'kadenze', 'openwho', 'simplilearn', 'almentor',
]);

const MAPPER_TRACKS = new Set([
    'agritech', 'ai-deeplearning', 'bioinformatics', 'business', 'civil-engineering', 'cloud-devops',
    'corporate-law', 'cyberlaw', 'cybersecurity', 'data-science', 'digital-marketing', 'education',
    'electrical-engineering', 'embedded-systems', 'engineering', 'english-communication', 'entrepreneurship', 'fintech',
    'fullstack-web', 'general', 'global-languages', 'graphic-design', 'health', 'humanities',
    'mechanical-engineering', 'medicine-healthcare', 'networking', 'photoshop-illustration', 'public-health', 'renewable-energy',
    'science', 'software-engineering', 'sustainable-agriculture', 'ui-ux-design', 'video-editing', 'web-development',
]);

const GROUPS = [
    {
        key: 'courses',
        label: 'Courses',
        file: 'courses-catalog.json',
        rowsOf: (doc) => (Array.isArray(doc) ? doc : []),
        idOf: (row) => row.id,
        urlOf: (row) => row.enrollmentUrl,
        titleOf: (row) => row.title,
        fields: ['title', 'provider', 'platform', 'description', 'thumbnail', 'language', 'region',
            'skills', 'rating', 'level', 'duration', 'certificate', 'isFree'],
    },
    {
        key: 'internships',
        label: 'Internships and training',
        file: 'opportunities.json',
        rowsOf: (doc) => (Array.isArray(doc) ? doc : []),
        idOf: (row) => row.id,
        urlOf: (row) => row.applyUrl,
        titleOf: (row) => row.title,
        fields: ['title', 'orgName', 'desc', 'imageUrl', 'location', 'deadline', 'skills', 'region',
            'language', 'type'],
    },
    {
        key: 'jobs',
        label: 'Jobs',
        file: 'jobs-live.json',
        /* counts.json is written from the live rows (backend/lib/counts-from-files.js); a check that
           compared it to every row in the file would demand a number the API can never return. */
        liveOnly: true,
        rowsOf: (doc) => (doc && Array.isArray(doc.jobs) ? doc.jobs : []),
        idOf: (row) => row.apply_url,
        urlOf: (row) => row.apply_url,
        titleOf: (row) => row.title,
        fields: ['title', 'company', 'location', 'country', 'employment_type', 'salary_range',
            'posted_date', 'description', 'skills'],
    },
    {
        key: 'localisations',
        label: 'Arabic localizations',
        file: 'courses-arabic.json',
        rowsOf: (doc) => (Array.isArray(doc) ? doc : []),
        idOf: (row) => row.id,
        urlOf: (row) => row.enrollmentUrl,
        titleOf: (row) => row.title,
        fields: ['title', 'provider', 'platform', 'thumbnail', 'source'],
    },
];

function readJson(file, fallback) {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf-8'));
    } catch (err) {
        return fallback === undefined ? null : fallback;
    }
}

// A value counts as present only if a person could read something from it. Zero is not a fact a
// card can show, and an empty array is the absence of a list, not a list.
function hasValue(value) {
    if (value === null || value === undefined) return false;
    if (typeof value === 'string') return value.trim() !== '';
    if (typeof value === 'number') return value !== 0;
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === 'object') return Object.keys(value).length > 0;
    return true;
}

function pct(part, whole) {
    if (!whole) return '0%';
    return `${Math.round((part / whole) * 1000) / 10}%`;
}

function normUrl(value) {
    return String(value || '').trim().toLowerCase().replace(/[?#].*$/, '').replace(/\/+$/, '');
}

function normTitle(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ').trim();
}

function countBy(rows, keyOf) {
    const map = new Map();
    for (const row of rows) {
        const key = keyOf(row);
        if (!key) continue;
        map.set(key, (map.get(key) || 0) + 1);
    }
    return map;
}

function repeated(map) {
    return [...map.entries()].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]);
}

function groupStats(spec, doc) {
    const all = spec.rowsOf(doc);
    const rows = spec.liveOnly ? livePostings(all) : all;
    const empty = {};
    for (const field of spec.fields) {
        empty[field] = rows.filter((row) => !hasValue(row && row[field])).length;
    }
    const byId = repeated(countBy(rows, spec.idOf));
    const byUrl = repeated(countBy(rows, (row) => normUrl(spec.urlOf(row))));
    const byTitle = repeated(countBy(rows, (row) => normTitle(spec.titleOf(row))));
    return {
        key: spec.key,
        label: spec.label,
        /* BOTH POPULATIONS, NAMED. `count` is the population the page shows: for jobs that is the
         * rows the harvest left live, with the ones it marked stale removed. `harvested` is what the
         * harvest actually wrote. They differ by the stale rows, and the report used to print one
         * number in the counts table and the other in the job-board line, so the same page said 2264
         * and 2266 without saying which was which. Both are carried now and the section says so. */
        count: rows.length,
        harvested: all.length,
        liveOnly: Boolean(spec.liveOnly),
        empty,
        duplicates: {
            ids: byId.length,
            idsExtraRows: byId.reduce((sum, [, n]) => sum + n - 1, 0),
            urls: byUrl.length,
            titles: byTitle.length,
            titlesExtraRows: byTitle.reduce((sum, [, n]) => sum + n - 1, 0),
            examples: byTitle.slice(0, 5).map(([title, n]) => `${title} x${n}`),
        },
    };
}

/* ---------------------------------------------------------------- dead links */

function requestOnce(url, redirectsLeft = 3, agent = UA) {
    return new Promise((resolve) => {
        let parsed;
        try {
            parsed = new URL(url);
        } catch {
            return resolve({ state: 'dead', note: 'invalid URL' });
        }
        const client = parsed.protocol === 'http:' ? http : https;
        const req = client.get(url, {
            headers: { 'User-Agent': agent, Accept: 'text/html,*/*;q=0.8', Range: 'bytes=0-2048' },
            timeout: PROBE_TIMEOUT_MS,
        }, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirectsLeft > 0) {
                res.resume();
                let next;
                try {
                    next = new URL(res.headers.location, url).toString();
                } catch {
                    return resolve({ state: 'dead', note: 'bad redirect' });
                }
                return requestOnce(next, redirectsLeft - 1, agent).then(resolve);
            }
            res.resume();
            const code = res.statusCode;
            if (code >= 200 && code < 300) return resolve({ state: 'alive', note: `HTTP ${code}` });
            if ([401, 403, 405, 418, 429].includes(code)) return resolve({ state: 'blocked', note: `HTTP ${code}` });
            if (code === 404 || code === 410) return resolve({ state: 'dead', note: `HTTP ${code}` });
            if (code >= 500) return resolve({ state: 'unknown', note: `HTTP ${code}` });
            return resolve({ state: 'unknown', note: `HTTP ${code}` });
        });
        req.on('error', (err) => {
            const code = err && err.code;
            if (code === 'ENOTFOUND' || code === 'ECONNREFUSED' || code === 'EHOSTUNREACH') {
                return resolve({ state: 'dead', note: code });
            }
            resolve({ state: 'unknown', note: code || err.message });
        });
        req.on('timeout', () => {
            req.destroy();
            resolve({ state: 'unknown', note: 'timeout' });
        });
    });
}

async function mapWithConcurrency(items, limit, worker) {    const out = new Array(items.length);
    let cursor = 0;
    async function run() {
        while (cursor < items.length) {
            const index = cursor++;
            out[index] = await worker(items[index], index);
        }
    }
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
    return out;
}

// One rotating slice per run: stable order, remembered cursor, wrap-around. Every URL in the
// catalogue is checked within a predictable number of runs, and the report says which slice ran.
// A dead answer from our own agent is asked once more from a browser before it is believed: a page
// that 404s the first and 200s the second is behind a bot wall, not gone.
async function probeUrl(url) {
    const first = await requestOnce(url);
    if (first.state !== 'dead') return first;
    const second = await requestOnce(url, 3, BROWSER_UA);
    if (second.state === 'dead') return first;
    return { state: second.state, note: `${second.note} from a browser after ${first.note} from this agent` };
}

async function probeSlice(candidates, cursor, limit) {
    const total = candidates.length;
    if (!total || limit <= 0) return { results: [], nextCursor: cursor, total, slice: [] };
    const start = ((cursor % total) + total) % total;
    const slice = [];
    for (let i = 0; i < Math.min(limit, total); i += 1) slice.push(candidates[(start + i) % total]);
    const results = await mapWithConcurrency(slice, PROBE_CONCURRENCY, async (item) => {
        const res = await probeUrl(item.url);
        return { ...item, ...res };
    });
    return { results, nextCursor: (start + slice.length) % total, total, slice };
}

// The rows nobody's collector fetched: an administrator typed them in, or they were written into the
// seed by hand. There are only a few hundred, so every run asks each one for its status instead of
// waiting for a rotating slice to reach it. A dead one of these is the link a visitor clicks.
const HAND_SEED_ID = /^course-(ai|web|sec|mslearn|google-grow|eg-edraak|eng-civil)-\d+$/i;

function handWrittenCandidates(docs) {
    const out = [];
    const seen = new Set();
    const push = (group, url, label, id) => {
        const text = String(url || '').trim();
        if (!/^https?:\/\//i.test(text)) return;
        // the whole URL is the identity here: a course page addressed by ?id= is a different page
        // from its neighbour, and normUrl() would fold them into one and check neither
        const key = text.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        out.push({ group, url: text, label: String(label || '').slice(0, 70), id: String(id || '').slice(0, 60) });
    };
    const manual = readJson(path.join(DATA, 'manual-postings.json'), null);
    for (const row of (manual && Array.isArray(manual.rows)) ? manual.rows : []) {
        push('Manual posting', row.enrollmentUrl, row.title, row.id);
    }
    for (const row of GROUPS[1].rowsOf(docs.internships)) {
        push('Opportunity', row.applyUrl, row.title, row.id);
    }
    for (const row of GROUPS[0].rowsOf(docs.courses)) {
        if (String(row.type || '').toLowerCase() === 'guided project') {
            push('Guided project', row.enrollmentUrl, row.title, row.id);
        } else if (HAND_SEED_ID.test(String(row.id || ''))) {
            push('Hand-written course', row.enrollmentUrl, row.title, row.id);
        }
    }
    return out;
}

function urlCandidates(spec, doc) {
    const rows = spec.rowsOf(doc);
    const seen = new Set();
    const out = [];
    for (const row of rows) {
        const url = String(spec.urlOf(row) || '').trim();
        if (!/^https?:\/\//i.test(url)) continue;
        const key = normUrl(url);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push({ url, label: String(spec.titleOf(row) || '').slice(0, 70), id: String(spec.idOf(row) || '').slice(0, 60) });
    }
    out.sort((a, b) => (a.url < b.url ? -1 : a.url > b.url ? 1 : 0));
    return out;
}

/* ---------------------------------------------------------------- the checks */

function defectWatch(docs, groups, runStats, counts, jobsMeta, probes) {
    const checks = [];
    const push = (state, name, detail) => checks.push({ state, name, detail });

    // 1. The numbers the site prints must be the numbers the files hold.
    /* LIKE WITH LIKE, AND BOTH POPULATIONS NAMED. counts.json carries the figure the site draws
     * (`courses`) and the two parts that figure is made of (`catalogueCourses`, `handAddedCourses`):
     * the catalogue file, plus the rows added by hand outside it. The catalogue file holds the
     * catalogue alone, so comparing it against `courses` reported a correct total as a failure -
     * 35,046 drawn against 34,589 in the file, with the missing 457 sitting in the same JSON under
     * their own name. Each part is compared with the file that holds it, the total is checked against
     * its own parts, and the row says which population each number is. */
    const mismatch = [];
    let courseSentence = '';
    if (counts) {
        const catalogue = Number(counts.catalogueCourses);
        const handAdded = Number(counts.handAddedCourses);
        const drawn = Number(counts.courses);
        if (!Number.isFinite(catalogue)) {
            mismatch.push('counts.json has no catalogueCourses, so the catalogue figure cannot be compared with courses-catalog.json');
        } else {
            if (catalogue !== groups.courses.count) {
                mismatch.push(`counts.json says ${catalogue} catalogue courses, courses-catalog.json holds ${groups.courses.count}`);
            }
            if (!Number.isFinite(handAdded)) {
                mismatch.push('counts.json has no handAddedCourses, so the drawn total cannot be checked against its parts');
            } else if (drawn !== catalogue + handAdded) {
                mismatch.push(`counts.json says ${drawn} courses drawn, and its own parts are ${catalogue} catalogue + ${handAdded} hand-added = ${catalogue + handAdded}`);
            } else {
                courseSentence = `${catalogue} catalogue + ${handAdded} hand-added = ${drawn} courses drawn, and courses-catalog.json holds the ${groups.courses.count} catalogue rows`;
            }
        }
        if (counts.internships !== groups.internships.count) mismatch.push(`counts.json says ${counts.internships} internships, the file holds ${groups.internships.count}`);
        if (counts.jobs !== groups.jobs.count) mismatch.push(`counts.json says ${counts.jobs} jobs, the file holds ${groups.jobs.count}`);
    } else {
        mismatch.push('counts.json could not be read');
    }
    push(mismatch.length ? 'FAIL' : 'PASS', 'Printed counts match the data files',
        mismatch.length ? mismatch.join('; ')
            : `${courseSentence}; internships ${counts.internships} and jobs ${counts.jobs} match their files`);

    // 2. A source that returns nothing is a silent hole.
    const sources = (runStats && runStats.sources) || {};
    const dead = Object.entries(sources)
        .filter(([, s]) => s && s.error && !s.accepted)
        .map(([name, s]) => `${name}: ${s.error}`);
    const emptySources = Object.entries(sources)
        .filter(([, s]) => s && !s.error && !s.accepted && (s.fetched || 0) > 0)
        .map(([name, s]) => `${name}: ${s.fetched} returned, 0 kept`);
    // The 57 employer boards report into the jobs file, so they are checked from there.
    const boardProblems = [];
    const boards = (jobsMeta && Array.isArray(jobsMeta.boards)) ? jobsMeta.boards : [];
    for (const board of boards) {
        const name = `${board.company} (${board.source})`;
        if (board.outcome && board.outcome !== 'ok') boardProblems.push(`${name}: ${board.outcome}`);
        else if (!board.returned) boardProblems.push(`${name}: 0 postings returned`);
    }
    const sourceProblems = [...dead, ...emptySources, ...boardProblems];
    const anyRun = Boolean(runStats || boards.length);
    push(sourceProblems.length ? 'FAIL' : (anyRun ? 'PASS' : 'WARN'),
        'Every source that was called returned something we could keep',
        !anyRun ? 'no instrumented run recorded yet (run the ingestion scripts, then this report)'
            : (sourceProblems.length ? sourceProblems.join('; ')
                : `${Object.keys(sources).length} sources answered${boards.length ? `, ${boards.length} job boards answered` : ''}`));

    // 3. The links a person typed in, checked every run rather than once per rotation.
    const hand = (probes && probes.handWritten) || null;
    const handDead = hand ? hand.dead : [];
    push(hand && hand.checked ? (handDead.length ? 'WARN' : 'PASS') : 'WARN',
        'Hand-written source links still resolve',
        !hand || !hand.checked
            ? 'no hand-written link was checked in this run'
            : (handDead.length
                ? `${handDead.length} of ${hand.checked} answered as gone: ` + handDead.slice(0, 6).map((d) => `${d.label || d.id} (${d.url}) ${d.note}`).join('; ')
                : `all ${hand.checked} hand-written links answered (${hand.byState.alive || 0} alive, ${hand.byState.blocked || 0} behind a bot wall, ${hand.byState.unknown || 0} unknown)`));

    // 4. Fields the nightly generator cannot fill.
    const courseRows = GROUPS[0].rowsOf(docs.courses);
    const courseraRows = courseRows.filter((row) => /coursera\.org\/learn\//i.test(String(row.enrollmentUrl || '')));
    const missingLang = courseraRows.filter((row) => !hasValue(row.language)).length;
    const missingDuration = courseraRows.filter((row) => !hasValue(row.duration)).length;
    push(courseraRows.length && (missingLang > courseraRows.length * 0.5 || missingDuration > courseraRows.length * 0.5) ? 'WARN' : 'PASS',
        'Coursera rows carry language and duration',
        `${courseraRows.length} Coursera rows, ${missingLang} with no language, ${missingDuration} with no duration`);

    // 5. Values the current mapper cannot produce.
    const trackCounts = countBy(courseRows, (row) => String(row.track || '').trim().toLowerCase());
    const foreignTracks = [...trackCounts.entries()].filter(([track]) => track && !MAPPER_TRACKS.has(track));
    const foreignRows = foreignTracks.reduce((sum, [, n]) => sum + n, 0);
    push(foreignTracks.length ? 'WARN' : 'PASS',
        'Every track is one the current code can produce',
        foreignTracks.length
            ? `${foreignRows} rows carry ${foreignTracks.length} track(s) no current code path returns: ` + foreignTracks.slice(0, 8).map(([t, n]) => `${t} x${n}`).join(', ')
            : 'all tracks are in the mapper set');

    const providerNames = new Set(courseRows.map((row) => normTitle(row.provider)).filter(Boolean));
    const platformAsProvider = courseRows.filter((row) => {
        const p = normTitle(row.platform);
        return p && providerNames.has(p) && !PLATFORM_NAMES.has(p);
    }).length;
    push(platformAsProvider ? 'WARN' : 'PASS', 'The platform field names a platform',
        platformAsProvider ? `${platformAsProvider} rows carry a provider name in the platform field` : 'no provider names found in platform');

    // 6. Jobs quality, the fields a visitor reads first.
    const jobRows = GROUPS[2].rowsOf(docs.jobs);
    const noSalary = jobRows.filter((row) => !hasValue(row.salary_range)).length;
    const noSkills = jobRows.filter((row) => !hasValue(row.skills)).length;
    const noDesc = jobRows.filter((row) => !hasValue(row.description)).length;
    push(jobRows.length && noSkills > jobRows.length * 0.5 ? 'WARN' : 'PASS',
        'Jobs carry the fields the card shows',
        `${jobRows.length} harvested rows: ${noSkills} with no skills, ${noSalary} with no salary, ${noDesc} with no description`);

    // 7. Identity: a posting must not exist twice under two keys.
    const dup = groups.internships.duplicates;
    push(dup.ids || groups.jobs.duplicates.urls ? 'WARN' : 'PASS',
        'No record appears twice under two identities',
        `internships: ${dup.ids} repeated ids (${dup.idsExtraRows} extra rows), ${dup.titles} repeated titles; jobs: ${groups.jobs.duplicates.urls} repeated URLs, ${groups.jobs.duplicates.titles} repeated titles`);

    // 9. A posting the employer has taken down is out of the catalogue, and the archive says which
    // board said so and when. The rows leave silently otherwise: a card disappears and nothing on
    // this page ever mentions that it existed, which is the same silence the hand-added links had
    // before their health pass was named here.
    const closedDoc = readJson(path.join(ROOT, 'database', 'registry', 'closed-postings.json'), null);
    const closedRows = closedDoc && Array.isArray(closedDoc.rows) ? closedDoc.rows : [];
    const byBoard = {};
    for (const row of closedRows) {
        const board = String((row.closure && row.closure.board) || 'board not recorded');
        byBoard[board] = (byBoard[board] || 0) + 1;
    }
    const undated = closedRows.filter((row) => !/^\d{4}-\d{2}-\d{2}$/.test(String((row.closure && row.closure.checkedAt) || ''))).length;
    push(undated ? 'WARN' : 'PASS', 'Postings the employers have taken down are out of the catalogue',
        closedRows.length
            ? `${closedRows.length} posting(s) removed and kept in closed-postings.json, checked ${String(closedDoc.generated || 'on no recorded day')}: ${Object.entries(byBoard).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([board, n]) => `${board} ${n}`).join(', ')}${undated ? `; ${undated} carry no date` : ''}; ${(closedDoc.repointed || []).length} repointed`
            : 'no posting has been removed for being closed');

    // 8. An ingestion that reports success while a source errored is the silent failure to watch.
    const warned = Object.entries(sources).filter(([, s]) => s && s.error);
    push(warned.length ? 'WARN' : 'PASS', 'No source failed while the run reported success',
        warned.length ? warned.map(([name, s]) => `${name}: ${s.error}`).join('; ') : 'no source errors recorded');

    return checks;
}

/* ---------------------------------------------------------------- the page */

/* THE PAGE IS HELD TO THE DATA, AND TO THE RUN IT RECORDS, BY --check.
 *
 * Two of this page's inputs are not on disk: the links it asked for their status, and the report
 * before this one that its first table diffs against. So the page could say anything - on 17
 * December it printed 2,500 jobs while jobs-live.json held 2,480 - and nothing compared it to
 * anything: the JSON snapshot ships twice and backend/lib/export-mirrors.js holds the pair in step,
 * while the page beside it was checked by nobody.
 *
 * The two inputs are now written into the snapshot as `render` (the probe results and the group
 * counts the page compared against), so the page is a function of files that are in the tree. In
 * --check the page is rendered from those and compared, line by line, with the committed one. It
 * writes nothing and reads no network: a check that probes the internet is a check that goes red on
 * someone else's outage.
 */
function lineDiff(expected, actual) {
    const a = expected.split('\n');
    const b = actual.split('\n');
    const out = [];
    const limit = Math.max(a.length, b.length);
    for (let i = 0; i < limit && out.length < 8; i += 1) {
        if (a[i] === b[i]) continue;
        out.push(`line ${i + 1}:`);
        out.push(`  the data says: ${a[i] === undefined ? '(nothing)' : JSON.stringify(a[i].slice(0, 160))}`);
        out.push(`  the page says: ${b[i] === undefined ? '(nothing)' : JSON.stringify(b[i].slice(0, 160))}`);
    }
    if (!out.length) out.push(`the two agree line by line but differ in length: ${a.length} against ${b.length} lines`);
    return out;
}

function checkPage(docs, notes, counts, runStats, jobsMeta, options = {}) {
    const snapshot = readJson(SNAPSHOT_FILE, null);
    const record = snapshot && snapshot.render;
    if (!record || !record.generatedAt) {
        console.error('[report:check] database/registry/run-report.json carries no render record, so the page cannot be held to the run that wrote it');
        console.error('  write it with: node scripts/ci/run-report.js');
        process.exit(1);
    }
    const groups = GROUPS.map((spec) => groupStats(spec, docs[spec.key]));
    const previous = record.previousGroups ? { groups: record.previousGroups } : null;
    const checks = defectWatch(docs, Object.fromEntries(groups.map((g) => [g.key, g])), runStats, counts, jobsMeta, record.probes);
    const expected = render({
        generatedAt: record.generatedAt,
        groups,
        previous,
        runStats,
        jobsMeta,
        probes: record.probes,
        checks,
        notes,
    });
    // --render (and --write, which is the same act under the name the settle's author gave it)
    // writes the page from the record instead of probing: settling a tree that already holds the
    // data must not ask the network anything, and the record is what --check compares against, so
    // a render from it cannot disagree with the check that follows.
    if (options.write || process.argv.includes('--write')) {
        fs.writeFileSync(REPORT_MD, expected, 'utf-8');
        console.log(`[report:render] wrote docs/project/DATA_RUN_REPORT.md from the run of ${record.generatedAt}`);
        return;
    }
    const current = fs.existsSync(REPORT_MD) ? fs.readFileSync(REPORT_MD, 'utf-8') : '';
    if (current === expected) {
        console.log(`[report:check] docs/project/DATA_RUN_REPORT.md is what the data says (${groups.map((g) => `${g.key}=${g.count}`).join(' ')}), from the run of ${record.generatedAt}`);
        return;
    }
    console.error('[report:check] docs/project/DATA_RUN_REPORT.md is not what the shipped data says');
    for (const line of lineDiff(expected, current)) console.error(`  ${line}`);
    console.error('  rewrite it with: node scripts/ci/run-report.js');
    process.exit(1);
}

function mdTable(headers, rows) {
    const head = `| ${headers.join(' | ')} |`;
    const sep = `| ${headers.map(() => '---').join(' | ')} |`;
    const body = rows.map((row) => `| ${row.join(' | ')} |`).join('\n');
    return [head, sep, body].filter(Boolean).join('\n');
}

function render(doc) {
    const { generatedAt, groups, previous, runStats, jobsMeta, probes, checks, notes } = doc;
    const lines = [];
    lines.push('# Data run report');
    lines.push('');
    lines.push(`Generated ${generatedAt} by \`npm run report\`.`);
    lines.push('');
    lines.push('This page is written by the pipeline, not by hand. It says what the data is after the last');
    lines.push('run: how many rows, what changed, what is empty, what repeats, what is dead, and which');
    lines.push('source stopped answering. If a number here disagrees with the site, the site is wrong.');
    lines.push('');

    /* The fetch bound, when a local run set one. The workflow reads every page; `npm run refresh`
     * reads 20 pages unless it is told otherwise, so a report from a local run that does not say so
     * describes a slice as if it were the catalogue. Written here, at the top, because it changes
     * what every number below it means. */
    const fetchPages = process.env.HYT_FETCH_PAGES;
    if (fetchPages !== undefined && fetchPages !== '') {
        const pages = Number(fetchPages);
        lines.push(pages === 0
            ? '**Fetch bound:** every page - this run read the catalogue the way the workflow does.'
            : `**Fetch bound:** ${pages} page(s), about ${(pages * 100).toLocaleString()} course rows. This is a local run and it read a slice of the catalogue, not all of it; the workflow runs with \`--max-pages=0\`.`);
        lines.push('');
    }

    lines.push('## 1. What changed');
    lines.push('');
    const changeRows = groups.map((group) => {
        const before = previous && previous.groups && previous.groups[group.key] ? previous.groups[group.key].count : null;
        const delta = before === null ? 'no previous report' : (group.count - before >= 0 ? `+${group.count - before}` : String(group.count - before));
        return [group.label, String(group.count), before === null ? '-' : String(before), delta];
    });
    lines.push(mdTable(['Group', 'Rows now', 'Rows last report', 'Change'], changeRows));
    lines.push('');
    lines.push('A group that grows without bound is a group nothing prunes. A group that shrinks is a');
    lines.push('group something overwrote, because the merge only ever adds.');
    lines.push('');

    lines.push('## 2. What is empty');
    lines.push('');
    lines.push('Every field below is counted as present only when it holds something a person could read.');
    lines.push('Zero and an empty list count as empty. The course catalogue carries a 300 character excerpt');
    lines.push('of each description and the full text sits in `frontend/data/descriptions/`; empty here means');
    lines.push('the record has neither.');
    lines.push('');
    for (const group of groups) {
        lines.push(`### ${group.label} (${group.count} rows)`);
        if (group.liveOnly && group.harvested !== group.count) {
            lines.push('');
            lines.push(`${group.harvested} rows were harvested and ${group.count} are live: `
                + `${group.harvested - group.count} are marked stale by the harvest and are not shown. `
                + 'The count above and every share in the table are of the live rows; the job-board '
                + 'section below counts what the harvest kept.');
        }
        lines.push('');
        const rows = Object.entries(group.empty).map(([field, empty]) => {
            const filled = group.count - empty;
            return [field, String(filled), String(empty), pct(empty, group.count)];
        });
        lines.push(mdTable(['Field', 'Filled', 'Empty', 'Empty share'], rows));
        lines.push('');
    }

    const blanked = readJson(path.join(ROOT, 'database', 'registry', 'blanked-descriptions.json'), null);
    if (blanked && Array.isArray(blanked.rows) && blanked.rows.length) {
        lines.push('### Descriptions blanked on purpose');
        lines.push('');
        lines.push(`${blanked.rows.length} row(s) carry no description because the text that was there named no`);
        lines.push('course. The row is kept, and so is the text, in `database/registry/blanked-descriptions.json`.');
        lines.push('');
        lines.push(mdTable(['Course', 'Provider', 'Text that was there'], blanked.rows.slice(0, 50).map((row) => [
            String(row.title || row.id),
            String(row.provider || '-'),
            String(row.text || '').slice(0, 80),
        ])));
        lines.push('');
    }

    lines.push('## 3. What repeats');
    lines.push('');
    const dupRows = groups.map((group) => [
        group.label,
        String(group.duplicates.ids),
        String(group.duplicates.idsExtraRows),
        String(group.duplicates.urls),
        String(group.duplicates.titles),
        String(group.duplicates.titlesExtraRows),
    ]);
    lines.push(mdTable(['Group', 'Repeated ids', 'Extra rows from ids', 'Repeated URLs', 'Repeated titles', 'Extra rows from titles'], dupRows));
    lines.push('');
    for (const group of groups) {
        if (!group.duplicates.examples.length) continue;
        lines.push(`- ${group.label}: ${group.duplicates.examples.map((e) => `\`${e}\``).join(', ')}`);
    }
    lines.push('');

    lines.push('## 4. What the sources returned');
    lines.push('');
    if (!runStats) {
        lines.push('No instrumented run has been recorded yet. Run `node scripts/ingestion/reverse-api-ingestion.js`');
        lines.push('and `node scripts/ingestion/ats-jobs-ingestion.js` first; they write');
        lines.push('`database/registry/ingestion-run.json`, which this section reads.');
    } else {
        lines.push(`Last instrumented run: ${runStats.startedAt || 'unknown'} to ${runStats.finishedAt || 'unknown'}.`);
        lines.push('');
        const sourceRows = Object.entries(runStats.sources || {}).map(([name, s]) => {
            const reasons = Object.entries(s.rejected || {}).sort((a, b) => b[1] - a[1]).slice(0, 4)
                .map(([reason, n]) => `${reason} ${n}`).join(', ');
            const reached = (s.fetched || 0) - (s.accepted || 0) - Object.values(s.rejected || {}).reduce((a, b) => a + b, 0);
            return [
                name,
                String(s.requested || 0),
                String(s.fetched || 0),
                String(s.accepted || 0),
                String(Object.values(s.rejected || {}).reduce((a, b) => a + b, 0)),
                reasons || '-',
                reached > 0 ? String(reached) : '0',
                s.error ? String(s.error).slice(0, 60) : '-',
            ];
        });
        lines.push(mdTable(['Source', 'Requests', 'Returned', 'Kept', 'Dropped', 'Why (top reasons)', 'Not reached', 'Error'], sourceRows));
        lines.push('');
        lines.push('"Not reached" is what the run never looked at because it hit its own cap. That is a');
        lines.push('choice, not a failure, but it is the number to read before trusting a total.');
    }
    lines.push('');

    if (jobsMeta && Array.isArray(jobsMeta.boards) && jobsMeta.boards.length) {
        const boards = jobsMeta.boards;
        const returned = boards.reduce((sum, b) => sum + (b.returned || 0), 0);
        const kept = boards.reduce((sum, b) => sum + (b.included || 0), 0);
        const capped = boards.reduce((sum, b) => sum + (b.truncated || 0), 0);
        const dropped = boards.reduce((sum, b) => sum + (b.dropped || 0), 0);
        lines.push('### Job boards');
        lines.push('');
        lines.push(`${boards.length} employer boards were called on ${jobsMeta.generated || 'an unrecorded date'}: `
            + `${returned} postings returned, ${kept} kept, ${capped} dropped by the per-board cap, `
            + `${dropped} dropped by a feed parser. The cap is a choice, not a failure, but it is why the `
            + `harvest kept ${kept} of ${returned}. The page shows the live rows from that set - see the `
            + `Jobs section for the count after the rows the harvest marked stale are removed.`);
        lines.push('');
        const bySource = Object.entries(jobsMeta.by_source || {});
        if (bySource.length) {
            lines.push(mdTable(['Source', 'Boards', 'Boards failed', 'Returned', 'Kept'], bySource.map(([name, s]) => [
                name, String(s.boards || 0), String(s.boards_failed || 0), String(s.returned || 0), String(s.included || 0),
            ])));
            lines.push('');
        }
        const notable = boards.filter((b) => (b.outcome && b.outcome !== 'ok') || b.dropped || !b.returned);
        if (notable.length) {
            lines.push(mdTable(['Board', 'Source', 'Returned', 'Kept', 'Dropped', 'Capped', 'Outcome'], notable.map((b) => [
                b.company, b.source, String(b.returned || 0), String(b.included || 0),
                String(b.dropped || 0), String(b.truncated || 0), b.outcome || '-',
            ])));
        } else {
            lines.push('No board failed, returned nothing, or dropped a row it fetched.');
        }
    }
    lines.push('');

    lines.push('## 5. Dead links');
    lines.push('');
    if (!probes || !probes.checked) {
        lines.push('No links were checked in this run.');
    } else {
        lines.push(`Checked ${probes.checked} of ${probes.total} distinct URLs (slice starting at ${probes.start}, `);
        lines.push(`next run continues at ${probes.nextCursor}). The slice rotates, so the whole set is covered over`);
        lines.push(`several runs rather than every run.`);
        lines.push('');
        const stateRows = Object.entries(probes.byState).map(([state, n]) => [state, String(n), pct(n, probes.checked)]);
        lines.push(mdTable(['Answer', 'URLs', 'Share'], stateRows));
        lines.push('');
        if (probes.dead.length) {
            lines.push('Dead, by group:');
            lines.push('');
            lines.push(mdTable(['Group', 'Title', 'URL', 'Answer'], probes.dead.slice(0, 25).map((d) => [d.group, d.label, d.url, d.note])));
            lines.push('');
            if (probes.dead.length > 25) lines.push(`(${probes.dead.length - 25} more not listed)`);
            lines.push('');
        }
        if (probes.blocked.length) {
            lines.push(`${probes.blocked.length} URL(s) answered 403/405/418/429. A bot wall is not a dead page, so`);
            lines.push('these are counted separately and not as dead.');
            lines.push('');
        }
    }

    if (probes && probes.handWritten) {
        const hand = probes.handWritten;
        lines.push('### The links a person typed in');
        lines.push('');
        lines.push(`Every manual posting, opportunity, guided project and hand-written seed course was asked for`);
        lines.push(`its status: ${hand.checked} distinct URLs, ${hand.byState.alive || 0} alive, ${hand.byState.dead || 0} gone, `);
        lines.push(`${hand.byState.blocked || 0} behind a bot wall, ${hand.byState.unknown || 0} unknown.`);
        lines.push('');
        if (hand.dead.length) {
            lines.push(mdTable(['Group', 'Title', 'URL', 'Answer'], hand.dead.slice(0, 25).map((d) => [d.group, d.label, d.url, d.note])));
            lines.push('');
            if (hand.dead.length > 25) lines.push(`(${hand.dead.length - 25} more not listed)`);
            lines.push('');
        } else {
            lines.push('None of them answered as gone.');
            lines.push('');
        }
    }

    lines.push('## 6. The eight things that break');
    lines.push('');
    lines.push(mdTable(['', 'Check', 'Detail'], checks.map((c) => [c.state, c.name, c.detail])));
    lines.push('');
    lines.push('FAIL means the shipped data disagrees with itself or a source is gone. WARN means the data');
    lines.push('is honest but thinner than the page suggests. PASS means the check found nothing today.');
    lines.push('');

    if (notes && notes.length) {
        lines.push('## 7. Notes');
        lines.push('');
        for (const note of notes) lines.push(`- ${note}`);
        lines.push('');
    }

    lines.push('---');
    lines.push('');
    lines.push('Regenerate with `npm run report`. The snapshot this page diffs against lives at');
    lines.push('`database/registry/run-report.json`, and the copy the admin console reads when no server is');
    lines.push('running is `frontend/data/run-report.json`; the counters from the last ingestion run live at');
    lines.push('`database/registry/ingestion-run.json`.');
    lines.push('');
    return lines.join('\n');
}

/* ---------------------------------------------------------------- main */

async function main() {
    /* --steps-only: rewrite the steps block of both snapshots from the workflow, and nothing else.
       The full report probes every link and takes minutes; a change that only moves a stage in the
       workflow needs the block the console renders offline, and the block is derived by the same
       function the full run uses - pipelineSteps.stepsState() - so this cannot disagree with it.
       Refusing to write the block by hand is the point: a hand-written one is a lie the next
       workflow change makes, and the test that catches it is the one somebody then disables. */
    if (process.argv.includes('--steps-only')) {
        const pipelineSteps = require('../../backend/lib/pipeline-steps');
        const steps = pipelineSteps.stepsState(ROOT);
        let wrote = 0;
        for (const file of [SNAPSHOT_FILE, SHIPPED_SNAPSHOT_FILE]) {
            if (!fs.existsSync(file)) continue;
            const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
            doc.steps = steps;
            fs.writeFileSync(file, `${JSON.stringify(doc, null, 1)}\n`, 'utf-8');
            wrote += 1;
        }
        console.log(`[report:steps] ${steps.steps.length} step(s), ${steps.summary.stages} stage(s); wrote ${wrote} snapshot(s)`);
        return;
    }
    const notes = [];
    const docs = {};
    for (const spec of GROUPS) {
        const file = path.join(DATA, spec.file);
        const doc = readJson(file, null);
        if (doc === null) {
            notes.push(`${spec.file} could not be read; ${spec.label} is reported as empty, not as fine.`);
        }
        docs[spec.key] = doc === null ? [] : doc;
    }
    // A standing caveat about the verification pass, not a finding about the data. It is written
    // here because the pass is the thing a reader would otherwise take for a cover of the catalogue:
    // it checks the first --limit records by id and nothing schedules it, and its verdict compares
    // the page to the record title, so a page that answers 200 without that title reads as mismatch.
    notes.push('The verification pass (`scripts/verify/records.js`) is a bounded sample and nothing schedules it: '
        + 'a run checks the first `--limit` records by id (default 50) and describes those records, not the catalogue. '
        + 'Its verdict is a title comparison against the page, so a record whose page answers 200 without that title '
        + 'reads as mismatch - a verdict about the check, not proof the row is wrong. Some course pages redirect '
        + '(a Coursera /learn/ URL can land on /projects/), so the landed URL in the findings can differ from the '
        + 'URL the row carries while the title still matches.');
    const counts = readJson(path.join(DATA, 'counts.json'), null);
    const runStats = readJson(RUN_STATS_FILE, null);
    // The job board run keeps its counters inside the file it writes, not in the registry.
    const jobsMeta = (docs.jobs && docs.jobs.meta) || null;
    const previous = readJson(SNAPSHOT_FILE, null);

    if (process.argv.includes('--check')) {
        checkPage(docs, notes, counts, runStats, jobsMeta);
        return;
    }
    /* THE NARROW PATH FOR A STALE PAGE. --check and --write render the page from the data that is
       already on disk and the probes the last run recorded, so neither touches the network: one
       second, not minutes. When report:check is red because a count moved, this is the generator
       that fixes it, and the full run stays the thing that re-probes links. */
    if (process.argv.includes('--render') || process.argv.includes('--write')) {
        checkPage(docs, notes, counts, runStats, jobsMeta, { write: true });
        return;
    }

    const groups = GROUPS.map((spec) => groupStats(spec, docs[spec.key]));

    const cursor = previous && Number.isFinite(previous.probeCursor) ? previous.probeCursor : 0;
    const candidates = [];
    for (const spec of GROUPS) {
        for (const item of urlCandidates(spec, docs[spec.key])) candidates.push({ ...item, group: spec.label });
    }
    /* SAY SOMETHING WHILE IT WORKS. The full run probes links one slice at a time and was silent for
       minutes at a stretch, which is why it twice read as a hang and was killed by a call limit. A
       line before and after each slow stage costs nothing and makes the difference visible. */
    console.log(`[report] probing ${Math.min(PROBE_LIMIT, candidates.length)} of ${candidates.length} links from cursor ${cursor}...`);
    const probed = await probeSlice(candidates, cursor, PROBE_LIMIT);
    console.log(`[report] probed ${probed.results.length}; ${probed.nextCursor} is the next cursor`);
    const byState = {};
    for (const result of probed.results) byState[result.state] = (byState[result.state] || 0) + 1;

    // The hand-written rows are few enough to ask every run, so the check that names them is
    // answerable tonight instead of after the rotating slice has worked its way round.
    const handItems = handWrittenCandidates(docs);
    console.log(`[report] checking ${handItems.length} hand-written link(s)...`);
    const handResults = await mapWithConcurrency(handItems, PROBE_CONCURRENCY, async (item) => ({ ...item, ...(await probeUrl(item.url)) }));
    const handByState = {};
    for (const result of handResults) handByState[result.state] = (handByState[result.state] || 0) + 1;
    const handWritten = {
        checked: handResults.length,
        byState: handByState,
        dead: handResults.filter((r) => r.state === 'dead'),
        blocked: handResults.filter((r) => r.state === 'blocked'),
    };

    const probes = {
        checked: probed.results.length,
        total: probed.total,
        start: probed.total ? cursor % probed.total : 0,
        nextCursor: probed.nextCursor,
        byState,
        dead: probed.results.filter((r) => r.state === 'dead'),
        blocked: probed.results.filter((r) => r.state === 'blocked'),
        handWritten,
    };

    const checks = defectWatch(docs, Object.fromEntries(groups.map((g) => [g.key, g])), runStats, counts, jobsMeta, probes);

    const generatedAt = new Date().toISOString();
    const report = render({
        generatedAt,
        groups,
        previous,
        runStats,
        jobsMeta,
        probes,
        checks,
        notes,
    });

    fs.mkdirSync(path.dirname(REPORT_MD), { recursive: true });
    fs.writeFileSync(REPORT_MD, report, 'utf-8');

    const snapshot = {
        generatedAt,
        probeCursor: probes.nextCursor,
        groups: Object.fromEntries(groups.map((g) => [g.key, { count: g.count, empty: g.empty }])),
        checks: checks.map((c) => ({ state: c.state, name: c.name, detail: c.detail })),
        deadLinks: probes.dead.length,
        blockedLinks: probes.blocked.length,
        /* What the page above was rendered from that is not on disk: the links this run asked for
         * their status, and the group counts it compared against. Without them the page cannot be
         * re-rendered, which is how it went unchecked; with them, `--check` holds every line of it
         * to the shipped data and to this record. */
        render: {
            generatedAt,
            probes,
            previousGroups: (previous && previous.groups) ? previous.groups : null,
        },
    };
    fs.mkdirSync(path.dirname(SHIPPED_SNAPSHOT_FILE), { recursive: true });
    const before = `${JSON.stringify(snapshot, null, 1)}\n`;
    fs.writeFileSync(SNAPSHOT_FILE, before, 'utf-8');
    fs.writeFileSync(SHIPPED_SNAPSHOT_FILE, before, 'utf-8');

    /* The pipeline record the admin console renders when no server is running. It is built by the
       same module the server answers from, and it is built after the snapshot is on disk, so the
       report stage inside it reads the report this run just wrote rather than the one before it.
       Both copies are written from one string, so they cannot disagree. */
    snapshot.pipeline = pipeline.pipelineState(ROOT);
    // the steps view the console renders offline: the same groups the live server serves
    snapshot.steps = pipelineSteps.stepsState(ROOT);
    const snapshotText = `${JSON.stringify(snapshot, null, 1)}\n`;
    fs.writeFileSync(SNAPSHOT_FILE, snapshotText, 'utf-8');
    fs.writeFileSync(SHIPPED_SNAPSHOT_FILE, snapshotText, 'utf-8');

    const failed = checks.filter((c) => c.state === 'FAIL');
    console.log(`[report] docs/project/DATA_RUN_REPORT.md written`);
    console.log(`[report] groups: ${groups.map((g) => `${g.key}=${g.count}`).join(' ')}`);
    console.log(`[report] links checked: ${probes.checked} of ${probes.total}, dead ${probes.dead.length}, blocked ${probes.blocked.length}`);
    console.log(`[report] hand-written links checked: ${handWritten.checked}, dead ${handWritten.dead.length}, blocked ${handWritten.blocked.length}`);
    for (const check of checks) console.log(`[report] ${check.state} ${check.name}`);
    if (failed.length) {
        console.log('');
        console.log(`[report] ${failed.length} check(s) FAIL. The report is written; read section 6 before trusting the data.`);
    }
}

main().catch((err) => {
    console.error(`[report] failed: ${err.message}`);
    process.exit(1);
});
