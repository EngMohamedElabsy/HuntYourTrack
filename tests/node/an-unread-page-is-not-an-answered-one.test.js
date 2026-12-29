'use strict';
/**
 * A page that refused the read is not a page that answered.
 *
 *   node --test tests/an-unread-page-is-not-an-answered-one.test.js
 *
 * scripts/ingestion/harvest-posting-images.js keeps one record per posting in
 * database/registry/posting-images.json, and until 27 December 2026 two different facts were written
 * the same way: a page that was read and publishes no picture of its own, and a page whose picture
 * could not be measured. Both landed as `none: true` with no url, and the queue read "an entry
 * exists" as "answered" - so a page nobody managed to read was frozen as a plate forever. Measured
 * that day: six Workable postings a 429 refused, three pictures that could not be measured, and no
 * run would have looked at any of them again.
 *
 * The marker is `unreadable`, which the unreadable settle already wrote, and it now means one thing
 * everywhere: this page never answered, so the next run asks again. Three claims are asserted here,
 * and the third is the one that matters - the queue has to hold the marked pages without re-reading
 * the ones that genuinely answered none, because those are the majority and a filter that re-read
 * them would turn every bounded run into a crawl of 2,572 pages.
 *
 * Nothing here names a suspect: the walk is over the registry, so a page that refuses tomorrow is
 * covered by the same assertions.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const readJson = (p, d) => {
    try { return JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8')); } catch (err) { return d; }
};

const registry = readJson('database/registry/posting-images.json', { entries: {} });
const entries = registry.entries || {};
const jobs = (readJson('frontend/data/jobs-live.json', {}) || {}).jobs || [];
const opps = readJson('frontend/data/opportunities.json', []) || [];

/* The two reasons that mean "nobody got an answer": the page refused the read, or it answered with a
 * picture the reader could not measure. Both are questions still open; everything else in the file
 * is an answer, including "the page publishes no picture of its own". */
const NEVER_ANSWERED = /^(the page could not be read|the picture the page publishes could not be measured)/;

const marked = Object.entries(entries).filter(([, entry]) => entry && entry.unreadable === true);
const pageOf = (entry) => String((entry && entry.page) || '').trim();
const fileUrls = new Set();
for (const job of jobs) {
    const url = String(job.apply_url || '').trim();
    if (url) fileUrls.add(url);
}
for (const opp of opps) {
    const url = String((opp && (opp.applyUrl || opp.url)) || '').trim();
    if (url) fileUrls.add(url);
}

test('an entry that never got an answer carries the marker, and an answer does not', () => {
    const wrong = [];
    let neverAnswered = 0;
    let answeredNone = 0;
    for (const [key, entry] of Object.entries(entries)) {
        const reason = String((entry && entry.reason) || '');
        const never = NEVER_ANSWERED.test(reason);
        if (never) neverAnswered += 1;
        if (!entry.url && entry.none === true && !never) answeredNone += 1;
        if (never && entry.unreadable !== true) {
            wrong.push(`${key} says "${reason.slice(0, 60)}" and carries no unreadable marker`);
        }
        if (!never && entry.unreadable === true) {
            wrong.push(`${key} carries the unreadable marker and its reason is an answer: "${reason.slice(0, 60)}"`);
        }
    }
    /* An empty walk is not a pass: the registry is the record of thousands of reads, so if either
     * count is zero this test is looking at the wrong file rather than at a clean one. */
    assert.ok(neverAnswered > 0, 'the walk found no never-answered entry: it is reading nothing, so it proves nothing');
    assert.ok(answeredNone > 0, 'the walk found no answered-none entry: it is reading nothing, so it proves nothing');
    assert.deepStrictEqual(wrong, []);
});

test('the file tally counts a never-answered page as never answered', () => {
    const reasons = registry.reasons || {};
    const dead = marked.filter(([, entry]) => entry.status === 404 || entry.status === 410).length;
    assert.strictEqual(
        reasons.could_not_be_read,
        marked.length - dead,
        `reasons.could_not_be_read is ${reasons.could_not_be_read} and ${marked.length - dead} entr(ies) carry the marker: the record is counting them as "the page publishes none"`
    );
    assert.ok(reasons.no_picture_published > 0, 'no entry is recorded as a page that publishes none: the walk proves nothing');
});

test('the queue holds the never-answered pages and not the ones that answered', () => {
    const run = spawnSync(process.execPath, [path.join('scripts', 'ingestion', 'harvest-posting-images.js'), '--plan'], {
        cwd: ROOT,
        encoding: 'utf8',
        timeout: 120000
    });
    assert.strictEqual(run.status, 0, `--plan exited ${run.status}: ${String(run.stderr || '').slice(0, 400)}`);
    const line = String(run.stdout || '').split('\n').find((l) => l.includes('posting page(s) to read of'));
    assert.ok(line, `--plan printed no queue line: ${String(run.stdout || '').slice(0, 400)}`);
    const m = /(\d+) posting page\(s\) to read of (\d+) in the files; (\d+) answered, (\d+) unanswered \((\d+) of those in the registry\)/.exec(line);
    assert.ok(m, `the queue line is not the shape this test reads: ${line}`);
    const [, toRead, inFiles, answered, unansweredInFiles, unansweredInRegistry] = m.map(Number);

    assert.strictEqual(answered + unansweredInFiles, inFiles, `answered ${answered} + unanswered ${unansweredInFiles} is not the ${inFiles} in the files`);
    assert.strictEqual(unansweredInRegistry, marked.length, `the queue counts ${unansweredInRegistry} never-answered in the registry and ${marked.length} entr(ies) carry the marker`);
    assert.ok(unansweredInFiles < inFiles, 'the queue holds every posting in the files: answered pages are being re-read');

    /* The one that matters: a posting the registry says never answered, and that is still in the
     * files, has to be in the queue. Counted by the page the entry recorded, so the test does not
     * carry a second copy of the id rule the harvest and the card share. */
    const stillInFiles = marked.filter(([, entry]) => fileUrls.has(pageOf(entry))).length;
    assert.ok(
        unansweredInFiles >= stillInFiles,
        `${stillInFiles} never-answered posting(s) are still in the files and the queue holds ${unansweredInFiles}: the marker is not being read`
    );
    /* And the other half: pages that answered "none" must not be queued. The registry holds fewer
     * never-answered entries than it holds answered ones, so a filter that read `none: true` as
     * unanswered would show up here as a queue larger than the registry's unanswered count. */
    assert.ok(
        unansweredInFiles <= marked.length,
        `the queue holds ${unansweredInFiles} unanswered page(s) and the registry marks ${marked.length}: pages that answered are being queued`
    );
    assert.ok(toRead > 0 || unansweredInFiles === 0, 'the queue line reports no page to read while it reports unanswered ones');
});
