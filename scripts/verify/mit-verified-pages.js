'use strict';
/**
 * Re-check the pages listed in scripts/ingestion/providers/mit-verified-pages.json.
 *
 * The manifest says which MIT rows cite a page a person can open instead of the API endpoint. That
 * claim can go stale: a course page can 404, move, or start answering a challenge. This script
 * refreshes each entry's status so mit-learn.js falls back to the feed URL for any row whose page
 * is no longer there, and it leaves the entry in place so the row keeps its history.
 *
 * Bounded on purpose, because a link check is not worth an IP:
 *   - one request per row, a real user agent, a pause between requests;
 *   - 404 and 410 are recorded and the run continues;
 *   - 429, 401, 403 or a challenge page stops the run immediately and leaves the rest of the
 *     entries exactly as they were, because a host that has said no is not asked again.
 *
 * Usage: node scripts/verify/mit-verified-pages.js [--limit N] [--dry]
 */

const fs = require('node:fs');
const path = require('node:path');

const MANIFEST = path.join(__dirname, '..', 'ingestion', 'providers', 'mit-verified-pages.json');
const UA = 'HuntYourTrack link check (https://github.com/EngMohamedelabsy/HuntYourTrack; contact: repository owner)';
const PAUSE_MS = 800;
const TIMEOUT_MS = 15000;
const CHALLENGE_TITLES = ['just a moment...', 'access denied', 'request rejected', 'attention required! | cloudflare', 'human check'];

function argValue(name, fallback) {
    const i = process.argv.indexOf(name);
    return i === -1 ? fallback : process.argv[i + 1];
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function check(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
        const response = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html' }, redirect: 'follow', signal: controller.signal });
        const body = await response.text();
        const title = (body.match(/<title[^>]*>([\s\S]{0,200}?)<\/title>/i) || [, ''])[1].replace(/\s+/g, ' ').trim();
        return { status: response.status, title };
    } catch (error) {
        return { status: 0, title: '', error: String((error && error.message) || error) };
    } finally {
        clearTimeout(timer);
    }
}

async function main() {
    const limit = Number(argValue('--limit', 0)) || Infinity;
    const dry = process.argv.includes('--dry');
    const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
    const ids = Object.keys(manifest.entries);
    const summary = { checked: 0, ok: 200, gone: 0, other: 0, stopped: '' };
    for (const id of ids) {
        if (summary.checked >= limit) break;
        const entry = manifest.entries[id];
        const result = await check(entry.source_url);
        summary.checked += 1;
        if (result.status === 200) {
            summary.ok += 1;
            if (entry.status !== 200) entry.status = 200;
            if (result.title) entry.title = result.title.slice(0, 120);
        } else if (result.status === 404 || result.status === 410) {
            summary.gone += 1;
            entry.status = result.status;
        } else if (result.status === 429 || result.status === 401 || result.status === 403
            || CHALLENGE_TITLES.some((needle) => result.title.toLowerCase().includes(needle))) {
            summary.stopped = `host refused at ${entry.source_url} (${result.status || 'challenge'}), ${ids.length - summary.checked} entries left as they were`;
            break;
        } else {
            summary.other += 1;
            entry.status = result.status || entry.status;
        }
        entry.checkedAt = new Date().toISOString().slice(0, 10);
        await sleep(PAUSE_MS);
    }
    manifest.checkedAt = new Date().toISOString().slice(0, 10);
    manifest.count = Object.keys(manifest.entries).length;
    if (!dry) fs.writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(JSON.stringify({ ...summary, dry, entries: manifest.count }, null, 2));
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
