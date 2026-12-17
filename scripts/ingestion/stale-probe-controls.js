#!/usr/bin/env node
/*
 * The stale probe, checked against postings a person has looked at.
 *
 *   node scripts/ingestion/stale-probe-controls.js [--controls <file>] [--json]
 *
 * A probe that agrees with itself proves nothing. This asks each control twice: once by reading
 * the page the way a reader would - follow the link, see whether the posting is there, and if it
 * is not, whether the address says so, lands somewhere else, or answers with an empty state - and
 * once through the ingestion's own probeForGone and isGoneAnswer. The two answers are printed side
 * by side, per source, with one posting known to be live and one known to be dead.
 *
 * Three things it holds the probe to:
 *
 *   - a dead control is marked, and a live control is not. That is the whole claim.
 *   - a row carrying the feed's own sighting sentence ("ATS feed returned this posting on <day>")
 *     still reaches the probe. That sentence is what the age filter used to read as a verdict, and
 *     with it every row of a nightly file was too fresh to ask about.
 *   - the source is not marked as judged when it was only refused. A 403 is a board that would not
 *     answer, not a posting that has gone.
 *
 * A control whose own page has changed since it was written (a live posting that has closed) is
 * reported as stale, not as a probe failure: the label is the thing that needs replacing.
 *
 * The controls file is a JSON array of { source, expect, url, title }, where expect is "live" or
 * "dead", plus the note the person who picked it wrote about what the page showed.
 *
 * Running it. It asks the boards' own pages, once each, plus one ask per control the way a reader
 * would read it - 15 requests over 13 controls in the run this was written for, about ten seconds.
 * That is a person opening thirteen links: no rotation, no proxy, no disguise, and a refusal is
 * recorded and left alone, exactly as the probe treats one. It is a check to run when the probe
 * changes, not a nightly job; the nightly probe is the thing it checks.
 *
 * When a board is down, the control reads "unreachable" or "unclear" and the line says so. It does
 * not pass silently and it does not call the probe wrong for a network it never reached: a control
 * that could not be read counts as no answer, the same as a refused row in the run. Any control
 * whose page and probe disagree - including one whose page has simply moved on since it was
 * picked - exits 1, so a caller can gate on it, and the line above says which of the two it is.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');
const zlib = require('zlib');

const {
    probeForGone,
    isGoneAnswer,
    markGoneRows,
    ageStaleCandidates,
    verdictDate,
    postingId,
} = require('./ats-jobs-ingestion.js');

const UA = 'HuntYourTrack jobs ingestion (+https://huntyourtrack.com)';
const PAGE_ACCEPT = 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8';
const MAX_HOPS = 6;

function get(url) {
    return new Promise((resolve) => {
        const req = https.get(url, {
            headers: { 'User-Agent': UA, Accept: PAGE_ACCEPT, 'Accept-Encoding': 'identity' },
            timeout: 20000,
        }, (res) => {
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('end', () => {
                // Amazon's atoz host answers gzip even when the request asked for identity
                let bytes = Buffer.concat(chunks);
                if (res.headers['content-encoding'] === 'gzip' || bytes.slice(0, 2).toString('hex') === '1f8b') {
                    try { bytes = zlib.gunzipSync(bytes); } catch (err) { /* not gzip after all */ }
                }
                resolve({ status: res.statusCode, location: res.headers.location, body: bytes.toString('utf-8') });
            });
        });
        req.on('timeout', () => { req.destroy(); resolve({ status: 0, location: '', body: '', error: 'timeout' }); });
        req.on('error', (err) => resolve({ status: 0, location: '', body: '', error: err.message }));
    });
}

const plain = (body) => String(body || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const words = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/* What a reader sees: open the link, follow it, and look at the page that answers.
 *
 * Deliberately written out again here rather than calling the probe's own helpers. A control read
 * with the code under test is not a control. */
async function sight(control) {
    let current = control.url;
    let res = null;
    let tries = 0;
    for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
        res = await get(current);
        if (res.error) return { verdict: 'unreachable', why: res.error, status: res.status, landed: current, tries };
        if (res.status >= 300 && res.status < 400 && res.location) {
            current = res.location.startsWith('http') ? res.location : new URL(res.location, current).toString();
            continue;
        }
        // SmartRecruiters answers this address with its JSON posting record about one ask in five,
        // whatever the request asked for, and the record still names the posting. No reader sees
        // that answer, so the control asks again for the page it asked for the first time.
        if (res.status === 200 && tries < 2 && /^\s*\{/.test(res.body || '')) {
            tries += 1;
            hop -= 1;
            continue;
        }
        break;
    }
    const text = plain(res.body);
    const id = postingId(control.url);
    if (res.status === 404 || res.status === 410) return { verdict: 'dead', why: `HTTP ${res.status}`, status: res.status, landed: current, tries };
    if (res.status === 200) {
        if (/this job has expired|this posting has expired|no longer accepting applications/i.test(text)) {
            return { verdict: 'dead', why: 'page says the posting expired', status: res.status, landed: current, tries };
        }
        if (id && !current.toLowerCase().includes(id.toLowerCase())) {
            return { verdict: 'dead', why: 'link lands off the posting', status: res.status, landed: current, tries };
        }
        const title = words(control.title).slice(0, 40);
        if (title && words(text).includes(title)) return { verdict: 'live', why: 'page shows the posting', status: res.status, landed: current, tries };
        return { verdict: 'unclear', why: 'HTTP 200 but the title is not on the page', status: res.status, landed: current, tries };
    }
    return { verdict: 'unclear', why: `HTTP ${res.status}`, status: res.status, landed: current, tries };
}

/* The row the probe is handed. It carries the sentence every row of a nightly file carries, so the
 * age filter is exercised on real text rather than on an empty verification. */
function controlRow(control, today) {
    return {
        source: control.source,
        company: control.company || '',
        title: control.title || '',
        apply_url: control.url,
        verification: `ATS feed returned this posting on ${today}`,
    };
}

/* The age filter as it was before 2026-12-16: any date in the verification text, feed sighting or
 * page verdict alike. Kept here to print the before against the after. */
function oldVerdictDate(row) {
    const match = /on (\d{4}-\d{2}-\d{2})/.exec(String(row.verification || ''));
    return match ? Date.parse(`${match[1]}T00:00:00Z`) : null;
}
function oldAgeFilter(rows, today, days) {
    const cutoff = Date.parse(`${today}T00:00:00Z`) - days * 86400000;
    return rows.filter((row) => { const at = oldVerdictDate(row); return at === null || at <= cutoff; });
}

async function main() {
    const args = process.argv.slice(2);
    const flag = (name, fallback) => {
        const at = args.indexOf(name);
        return at === -1 ? fallback : args[at + 1];
    };
    const file = flag('--controls', path.join(__dirname, 'stale-probe-controls.json'));
    const asJson = args.includes('--json');
    const controls = JSON.parse(fs.readFileSync(file, 'utf-8'));
    const today = new Date().toISOString().slice(0, 10);
    const rows = controls.map((control) => controlRow(control, today));

    // the age filter, before and after, on the same rows
    const oldKept = oldAgeFilter(rows, today, 7);
    const { kept, dropped } = ageStaleCandidates(rows, today);
    const verdicts = rows.map((row) => verdictDate(row));

    // the probe, over every control, with one refusal set for the run
    const refused = new Set();
    const stats = { requests: 0, skipped: 0 };
    const answers = new Map();
    for (const row of rows) answers.set(row.apply_url, await probeForGone(row, { refused, stats }));
    const probeRows = rows.map((row) => ({ ...row }));
    markGoneRows(probeRows, answers, today);

    const sights = [];
    for (const control of controls) sights.push(await sight(control));

    const results = controls.map((control, i) => {
        const row = probeRows[i];
        const answer = answers.get(control.url);
        const seen = sights[i];
        const judged = isGoneAnswer(rows[i], answer);
        const refusedHere = Boolean(answer && answer.error);
        // a dead control has to be marked; a live one has to be left alone. A row that was only
        // refused is neither, so it counts as no answer rather than as agreement.
        const agree = control.expect === 'dead' ? judged === true : judged === false && !refusedHere;
        return {
            source: control.source,
            expect: control.expect,
            url: control.url,
            title: control.title,
            status: answer ? answer.status : 0,
            how: answer && answer.error ? answer.error
                : answer && answer.said ? `said "${answer.said}"`
                    : answer && answer.landedOff ? 'landed off the posting'
                        : `HTTP ${answer ? answer.status : 0}`,
            judged,
            marked: row.stale === true,
            verification: row.verification,
            candidateBefore: oldKept.includes(rows[i]),
            candidateNow: kept.includes(rows[i]),
            verdictDate: verdicts[i] === null ? null : new Date(verdicts[i]).toISOString().slice(0, 10),
            // the probe has to agree with the page, and with the label the page was picked under
            agree: agree && (seen.verdict === 'dead' ? row.stale === true : seen.verdict === 'live' ? row.stale !== true : true),
            seen,
            note: control.sighted || '',
        };
    });

    if (asJson) {
        console.log(JSON.stringify({
            generated: today,
            controls: results,
            age_filter: { rows: rows.length, kept_before: oldKept.length, dropped_before: rows.length - oldKept.length, kept_now: kept.length, dropped_now: dropped.length },
            probe: { requests: stats.requests, skipped: stats.skipped, refused: [...refused] },
        }, null, 2));
        return;
    }

    console.log(`stale probe controls, ${today}, ${results.length} posting(s) from ${new Set(results.map((r) => r.source)).size} source(s)\n`);
    const pad = (value, width) => String(value).padEnd(width).slice(0, width);
    console.log(`${pad('source', 16)} ${pad('expected', 12)} ${pad('page, read here', 34)} ${pad('probe', 26)} ${pad('marked', 7)} ${pad('agree', 6)} url`);
    for (const r of results) {
        const page = `${r.seen.verdict}: ${r.seen.why}`;
        console.log(`${pad(r.source, 16)} ${pad(r.expect, 12)} ${pad(page, 34)} ${pad(r.how, 26)} ${pad(r.marked ? 'yes' : 'no', 7)} ${pad(r.agree ? 'yes' : 'NO', 6)} ${r.url}`);
    }
    console.log('');
    console.log(`age filter: ${rows.length} row(s), before the fix ${oldKept.length} reached the probe and ${rows.length - oldKept.length} were dropped as freshly judged; now ${kept.length} reach it and ${dropped.length} are dropped.`);
    console.log(`probe: ${stats.requests} request(s), ${stats.skipped} skipped after a refusal${refused.size ? `, stopped asking ${[...refused].join(', ')}` : ''}.`);
    const dead = results.filter((r) => r.expect === 'dead');
    const live = results.filter((r) => r.expect === 'live');
    console.log(`dead controls marked: ${dead.filter((r) => r.marked).length}/${dead.length}; live controls left alone: ${live.filter((r) => !r.marked).length}/${live.length}.`);
    const wrong = results.filter((r) => !r.agree);
    if (wrong.length) {
        console.log('');
        for (const r of wrong) {
            const askedAgain = r.seen.tries ? ` - the page took ${r.seen.tries + 1} asks: the first answer was the board's JSON record, which no reader sees, and the probe asks once` : '';
            console.log(`DISAGREES: ${r.source} ${r.expect} ${r.url} - page read here: ${r.seen.verdict} (${r.seen.why}), probe: ${r.how}, marked: ${r.marked}${askedAgain}`);
        }
        // A page that moved on since the control was picked is not a probe failure. It is still a
        // reason to exit 1 rather than 0: the argument needs a fresh control, and silence here
        // would read as a pass.
        const moved = wrong.every((r) => r.seen.verdict !== 'unreachable' && r.seen.verdict !== 'unclear' && r.seen.verdict !== r.expect);
        console.log(moved ? 'A control page has changed since it was picked: replace the control.' : 'The probe and the page disagree: this is the case the probe must not get wrong.');
        process.exitCode = 1;
    }
}

main().catch((err) => { console.error(err); process.exit(1); });
