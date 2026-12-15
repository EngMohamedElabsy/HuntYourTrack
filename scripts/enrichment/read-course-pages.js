#!/usr/bin/env node
'use strict';
/**
 * Read the provider page behind each course that is missing detail, and write down what it says.
 *
 *   node scripts/enrichment/read-course-pages.js --limit=200
 *   node scripts/enrichment/read-course-pages.js --hosts=www.mdx.ac.uk,temple.edu --limit=50
 *   node scripts/enrichment/read-course-pages.js --only=description --limit=400
 *
 * What it writes: database/registry/page-reads/courses.json, and nothing else. No catalogue, no
 * shipped file, no database. The file is the run's whole state, so a run that is stopped keeps
 * every page it read, and the next run picks up where it left off. A host that refuses, disallows
 * the path in robots.txt or keeps failing is written into the same file as skipped with the reason,
 * so it is not asked again unless --retry-refused says to ask once more.
 *
 * Politeness, because these are 839 other people's servers and the catalogue is not worth a ban:
 * one request at a time per host, --min-interval between them (2 s by default), robots.txt read
 * first and obeyed, a 429 waited out for its Retry-After, and a refusal never escalated into a
 * retry loop. Two hosts are in flight at most, so the whole run never looks like a scan of one site.
 */
const fs = require('fs');
const path = require('path');
const { fetchPage, USER_AGENT } = require('./lib/http');
const { createRobotsCache } = require('./lib/robots');
const { extractCourse } = require('./lib/extract');
const { judgePageIdentity } = require('../ingestion/lib/page-identity');
const { decodeEntitiesOnce } = require('../../backend/lib/display-text');

const ROOT = path.resolve(__dirname, '..', '..');
const REGISTRY = path.join(ROOT, 'database', 'registry');
const CATALOGUE = path.join(REGISTRY, 'courses-catalog.json');
const STATE = path.join(REGISTRY, 'page-reads', 'courses.json');
const FIELDS = ['description', 'skills', 'level', 'duration', 'certificate'];
const TERMS = path.join(REGISTRY, 'enrichment-terms.json');

function arg(name, fallback) {
    const hit = process.argv.slice(2).find((a) => a.startsWith(`--${name}=`));
    return hit ? hit.slice(name.length + 3) : fallback;
}
const flag = (name) => process.argv.slice(2).includes(`--${name}`);

const isEmpty = (value) => value === null || value === undefined || (Array.isArray(value) ? value.length === 0 : String(value).trim() === '');

function loadState() {
    try {
        return JSON.parse(fs.readFileSync(STATE, 'utf8'));
    } catch (err) {
        return { generated: null, source: 'scripts/enrichment/read-course-pages.js', policy: {}, skippedHosts: {}, records: {} };
    }
}

function saveState(state) {
    state.generated = new Date().toISOString();
    fs.mkdirSync(path.dirname(STATE), { recursive: true });
    const tmp = `${STATE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 1), 'utf8');
    fs.renameSync(tmp, STATE);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** decode entities once, all the way down a value */
function plain(value) {
    // decodeEntitiesOnce covers the common set; a named entity it does not know (the pages carry a
    // few Eastern-European ones) is dropped rather than shipped as "&scaron;" in a file a person reads
    if (typeof value === 'string') return decodeEntitiesOnce(value).replace(/&[a-zA-Z]+;/g, '');
    if (Array.isArray(value)) return value.map(plain);
    if (value && typeof value === 'object') {
        const out = {};
        for (const [key, inner] of Object.entries(value)) out[key] = plain(inner);
        return out;
    }
    return value;
}

async function main() {
    const limit = Number(arg('limit', '200'));
    const minInterval = Number(arg('min-interval', '2000'));
    const concurrency = Number(arg('concurrency', '2'));
    const only = String(arg('only', 'description,skills')).split(',').map((f) => f.trim()).filter(Boolean);
    const wantedHosts = String(arg('hosts', '')).split(',').map((h) => h.trim().replace(/^www\./, '')).filter(Boolean);
    const retryRefused = flag('retry-refused');
    const asJson = flag('json');

    const terms = JSON.parse(fs.readFileSync(TERMS, 'utf8'));
    const denied = new Map((terms.hosts || [])
        .filter((entry) => entry.readable === false)
        .map((entry) => [String(entry.host).replace(/^www\./, ''), entry]));

    const rows = JSON.parse(fs.readFileSync(CATALOGUE, 'utf8'));
    const state = loadState();
    state.policy = { userAgent: USER_AGENT, minIntervalMs: minInterval, robots: 'obeyed', concurrency };

    const needs = (row) => only.some((field) => isEmpty(row[field]));
    const hostOf = (url) => {
        try {
            return new URL(url).host.replace(/^www\./, '');
        } catch (err) {
            return '';
        }
    };

    const queue = rows
        .filter((row) => row && row.id && row.enrollmentUrl && needs(row))
        .filter((row) => !state.records[row.id])
        .filter((row) => {
            const host = hostOf(row.enrollmentUrl);
            if (!host) return false;
            if (wantedHosts.length && !wantedHosts.includes(host)) return false;
            // a host the provider forbids is never asked, whatever the flag says
            if (denied.has(host)) {
                const entry = denied.get(host);
                // an entry with no note and no reason still has to say something: the run does not
                // die on a missing field, and the skip never reads as an empty error
                const skipNote = String(entry.reason || entry.note || 'not read: readable false in enrichment-terms.json').slice(0, 240);
                state.skippedHosts[host] = { status: 'terms', at: entry.checked, note: skipNote, source: entry.source };
                return false;
            }
            const skipped = state.skippedHosts[host];
            return !skipped || retryRefused;
        });

    const byHost = new Map();
    for (const row of queue) {
        const host = hostOf(row.enrollmentUrl);
        if (!byHost.has(host)) byHost.set(host, []);
        byHost.get(host).push(row);
    }
    // a description is what a card is missing most, so the hosts whose rows lack one come first;
    // the count of rows needing anything breaks the tie
    const missingDescription = (list) => list.filter((row) => isEmpty(row.description)).length;
    const hosts = [...byHost.entries()].sort((a, b) => (missingDescription(b[1]) - missingDescription(a[1])) || (b[1].length - a[1].length));
    if (asJson) {
        console.log(JSON.stringify({ queued: queue.length, hosts: hosts.length, limit, only }, null, 1));
    } else {
        console.log(`[read] ${queue.length} course(s) need ${only.join('/')} over ${hosts.length} host(s); reading up to ${limit}`);
    }

    if (denied.size) saveState(state);
    const robots = createRobotsCache({ fetch: fetchPage });
    let read = 0;
    let written = 0;
    const startedAt = Date.now();

    async function readHost([host, hostRows]) {
        let lastAt = 0;
        let failures = 0;
        let sinceRobots = 0;
        for (const row of hostRows) {
            if (read >= limit) return;
            const url = String(row.enrollmentUrl);
            // the terms document is re-read for every host, so a host added to it while a run is in
            // flight is refused from that page on rather than at the next run
            const freshTerms = JSON.parse(fs.readFileSync(TERMS, 'utf8'));
            const deniedNow = (freshTerms.hosts || []).find((entry) => entry.readable === false && String(entry.host).replace(/^www\./, '') === host);
            if (deniedNow) {
                state.skippedHosts[host] = { status: 'terms', at: deniedNow.checked, note: String(deniedNow.reason || deniedNow.note || 'not read: readable false in enrichment-terms.json').slice(0, 240), source: deniedNow.source };
                saveState(state);
                console.log(`[read] stop host ${host}: recorded readable false`);
                return;
            }
            // robots.txt is re-read every 25 pages of a host, and a host that changes its mind
            // stops there instead of being pushed through the rest of its list
            if (sinceRobots % 25 === 0) robots.forget(host);
            sinceRobots += 1;
            const allowed = await robots.check(url);
            if (!allowed.allowed) {
                state.skippedHosts[host] = { status: 'robots', at: new Date().toISOString(), note: allowed.reason };
                saveState(state);
                console.log(`[read] skip host ${host}: ${allowed.reason}`);
                return;
            }
            const wait = minInterval - (Date.now() - lastAt);
            if (wait > 0) await sleep(wait);
            lastAt = Date.now();
            let res;
            try {
                res = await fetchPage(url);
            } catch (err) {
                failures += 1;
                state.records[row.id] = { id: row.id, host, url, status: 'error', error: err.message, fetchedAt: new Date().toISOString() };
                written += 1;
                if (failures >= 3) {
                    state.skippedHosts[host] = { status: 'errors', at: new Date().toISOString(), note: err.message };
                    saveState(state);
                    return;
                }
                continue;
            }
            read += 1;
            const refused = res.status === 401 || res.status === 403 || res.status === 451;
            const record = {
                id: row.id,
                host,
                url,
                status: res.status === 200 ? 'ok' : refused ? 'refused' : `http-${res.status}`,
                httpStatus: res.status,
                finalUrl: res.url,
                retries: res.retries || 0,
                fetchedAt: new Date().toISOString(),
            };
            if (res.status === 200) {
                const extracted = extractCourse(res.body, { title: row.title });
                // every string this file carries is read by a person, so an entity the page left
                // in its markup is decoded once here rather than shipped as "&auml;"
                record.pageTitle = plain(extracted.pageTitle);
                record.headings = plain(extracted.headings || []);
                record.canonical = plain(extracted.canonical || '');
                /* THE QUESTION THE READER NEVER ASKED: is this page about the row it is being read
                 * for? On 13 December this URL answered 200 with a slot-gambling document and the
                 * description below was written from it onto a Chilean postgraduate row. The
                 * verdict is taken here, before a single field is kept, and it travels with the
                 * record so the builder applies the same judgement and a person can read it. */
                const identity = judgePageIdentity({
                    pageTitle: record.pageTitle,
                    headings: record.headings,
                    canonical: record.canonical,
                    finalUrl: res.url,
                    url,
                }, row);
                record.identity = {
                    verdict: identity.verdict,
                    ok: identity.ok,
                    reason: identity.reason,
                    matched: identity.matched,
                    rowWords: identity.rowWords,
                };
                if (!identity.ok) {
                    // what the page offered, kept beside the verdict rather than applied: the row
                    // keeps what it had, and the words that were refused can be read back
                    record.refusedFields = plain(extracted.fields);
                    record.fields = {};
                    record.candidates = plain(extracted.candidates);
                } else {
                    record.fields = plain(extracted.fields);
                    record.candidates = plain(extracted.candidates);
                }
                // a page served in an encoding we could not read leaves U+FFFD where a letter was.
                // A fact whose text could not be decoded is not a fact, so it is dropped here
                for (const [field, fact] of Object.entries(record.fields || {})) {
                    const text = JSON.stringify(fact.value);
                    if (text.includes('\uFFFD')) delete record.fields[field];
                }
                if (String(record.pageTitle || '').includes('\uFFFD')) record.pageTitle = '';
                record.bytes = res.body.length;
            }
            state.records[row.id] = record;
            written += 1;
            saveState(state);
            if (refused) {
                // a refusal is the host's answer for every page on it, not this one: stop asking
                state.skippedHosts[host] = { status: `http-${res.status}`, at: new Date().toISOString(), note: 'refused the request' };
                saveState(state);
                console.log(`[read] skip host ${host}: answered ${res.status}`);
                return;
            }
        }
    }

    const running = new Set();
    for (const entry of hosts) {
        if (read >= limit) break;
        const task = readHost(entry).finally(() => running.delete(task));
        running.add(task);
        if (running.size >= concurrency) await Promise.race(running);
    }
    await Promise.all(running);

    const seconds = ((Date.now() - startedAt) / 1000).toFixed(0);
    const ok = Object.values(state.records).filter((r) => r.status === 'ok').length;
    const foreign = Object.values(state.records).filter((r) => r.identity && !r.identity.ok).length;
    const summary = {
        read,
        records: Object.keys(state.records).length,
        ok,
        notThisCourse: foreign,
        skippedHosts: Object.keys(state.skippedHosts).length,
        seconds: Number(seconds),
        state: path.relative(ROOT, STATE),
    };
    if (asJson) console.log(JSON.stringify(summary, null, 1));
    else console.log(`[read] ${read} page(s) in ${seconds}s; ${summary.records} record(s) on file, ${ok} readable, ${foreign} not about their row; ${summary.skippedHosts} host(s) skipped`);
}

if (require.main === module) {
    main().catch((err) => {
        console.error('[read] failed:', err.message);
        process.exit(1);
    });
}
