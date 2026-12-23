#!/usr/bin/env node
/* Fetch the picture a course or internship page publishes about itself.
 *
 * The owner asked for a card image that comes from the source page and says something about the
 * course, not a provider logo. 8,152 of 10,063 courses already carry that picture in the
 * catalogue; this fills the rest by reading the page's own `og:image` (or `twitter:image`), which
 * is the picture the site chose to represent that page.
 *
 * Politeness, and why it is per host rather than global: one request a second to any one site, a
 * normal user agent, and a hard stop on 429 or 403 - a block is a site saying stop, and the run
 * ends there rather than pushing. Requests to different hosts run alongside each other, because
 * a second to Coursera does not cost Udemy anything.
 *
 *   node scripts/build/crawl-og-images.js --minutes 8 [--limit 400] [--dry]
 *
 * Results go to frontend/data/card-images-og.json, keyed "<kind>:<id>", and a run is resumable:
 * whatever is already in that file is not fetched again.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { imageBelongsToPage } = require('../ingestion/lib/image-source');
const { decodeEntitiesOnce } = require('../../backend/lib/display-text');

const ROOT = path.resolve(__dirname, '..', '..');
const DATA = path.join(ROOT, 'frontend', 'data');
const OUT = path.join(DATA, 'card-images-og.json');
const UA = 'HuntYourTrackBot/1.0 (+https://github.com/EngMohamedElabsy/HuntYourTrack; card images)';
const PER_HOST_MS = 1000;

const argv = process.argv.slice(2);
const flag = (name, dflt) => {
  const i = argv.indexOf('--' + name);
  if (i < 0) return dflt;
  const v = argv[i + 1];
  return v && !v.startsWith('--') ? v : true;
};
const MINUTES = Number(flag('minutes', 8));
const LIMIT = Number(flag('limit', 100000));
const DRY = !!flag('dry', false);

function readJson(file, dflt) {
  try { return JSON.parse(fs.readFileSync(path.join(DATA, file), 'utf8')); } catch (e) { return dflt; }
}

function queue() {
  const out = [];
  const courses = readJson('courses-catalog.json', []);
  for (const c of courses) {
    if ((c.thumbnail || '').trim()) continue;
    const url = String(c.enrollmentUrl || c.source_url || '').trim();
    if (/^https?:\/\//i.test(url)) out.push({ kind: 'course', id: String(c.id), url });
  }
  const opps = readJson('opportunities.json', []);
  for (const o of opps) {
    if ((o.imageUrl || o.thumbnail || '').trim()) continue;
    const url = String(o.applyUrl || '').trim();
    if (/^https?:\/\//i.test(url)) out.push({ kind: 'internship', id: String(o.id), url });
  }
  return out;
}

function ogImage(html) {
  const patterns = [
    /<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image(?::secure_url)?["']/i,
    /<meta[^>]+name=["']twitter:image(?::src)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image(?::src)?["']/i,
  ];
  for (const re of patterns) {
    const m = re.exec(html);
    /* The attribute is HTML: decode it once, the way a browser does. The hand-rolled
       replace(/&amp;/g, '&') this replaces handled one entity and left &#39; and &quot; in a URL. */
    if (m && /^https?:\/\//i.test(m[1])) return decodeEntitiesOnce(m[1].trim());
  }
  return '';
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const all = queue();
  const done = readJson('card-images-og.json', {});
  const todo = all.filter((item) => !done[`${item.kind}:${item.id}`]).slice(0, LIMIT);
  console.log(`queue ${all.length} pages, ${all.length - todo.length} already answered, ${todo.length} in this run`);
  if (DRY) { console.log('dry run, nothing fetched'); return; }

  const deadline = Date.now() + MINUTES * 60000;
  const lastHit = new Map();          // host -> ms of the last request
  let ok = 0, none = 0, failed = 0, foreign = 0, stopped = '';
  const blockedHosts = new Map();

  const one = async (item) => {
    const host = new URL(item.url).host;
    if (blockedHosts.has(host)) { done[`${item.kind}:${item.id}`] = { url: '', reason: `blocked ${blockedHosts.get(host)}` }; return; }
    const wait = Math.max(0, (lastHit.get(host) || 0) + PER_HOST_MS - Date.now());
    if (wait) await sleep(wait);
    lastHit.set(host, Date.now());
    try {
      const res = await fetch(item.url, { headers: { 'user-agent': UA, accept: 'text/html' }, redirect: 'follow' });
      /* A 429 is a site asking everyone to slow down: the whole run ends there. A 403, 401 or 451
         is one host refusing this crawler, which is that host's answer for its own pages - the run
         stops talking to that host and carries on with the others, and the block is recorded so it
         can be reported rather than hidden. */
      if (res.status === 429) { stopped = `HTTP 429 from ${host}`; return 'stop'; }
      if (res.status === 403 || res.status === 401 || res.status === 451) {
        blockedHosts.set(host, res.status);
        failed += 1;
        done[`${item.kind}:${item.id}`] = { url: '', reason: `blocked ${res.status}` };
        return;
      }
      if (!res.ok) { failed += 1; done[`${item.kind}:${item.id}`] = { url: '', reason: `HTTP ${res.status}` }; return; }
      const type = String(res.headers.get('content-type') || '');
      if (!type.includes('html')) { failed += 1; done[`${item.kind}:${item.id}`] = { url: '', reason: `content-type ${type}` }; return; }
      const html = (await res.text()).slice(0, 400000);
      const img = ogImage(html);
      /* A picture the page publishes about itself, on its own site or a CDN recorded for it. The
       * Universidad Mayor row's card image was a gambling poster on an unrelated ImageKit account,
       * published as the og:image of a poisoned document; the page is asked the same question here
       * as in the ingest (scripts/ingestion/lib/image-source.js), before the address is stored. */
      if (img) {
        const source = imageBelongsToPage(img, res.url || item.url);
        if (!source.ok) {
          foreign += 1;
          done[`${item.kind}:${item.id}`] = { url: '', reason: source.reason, page: item.url };
          return;
        }
        ok += 1;
        done[`${item.kind}:${item.id}`] = { url: img, page: item.url };
      }
      else { none += 1; done[`${item.kind}:${item.id}`] = { url: '', reason: 'no og:image' }; }
    } catch (e) {
      failed += 1;
      done[`${item.kind}:${item.id}`] = { url: '', reason: String(e && e.message || e).slice(0, 120) };
    }
    return '';
  };

  const worker = async () => {
    while (todo.length && Date.now() < deadline && !stopped) {
      const item = todo.shift();
      const r = await one(item);
      if (r === 'stop') break;
      if (Object.keys(done).length % 25 === 0) fs.writeFileSync(OUT, JSON.stringify(done, null, 1) + '\n');
    }
  };

  await Promise.all([worker(), worker(), worker(), worker()]);
  fs.writeFileSync(OUT, JSON.stringify(done, null, 1) + '\n');
  const answered = Object.values(done).filter((v) => v && v.url).length;
  console.log(`this run: ${ok} with an image, ${none} with none, ${foreign} whose og:image was not on the page's own site, ${failed} failed${stopped ? `, STOPPED: ${stopped}` : ''}`);
  console.log(`stored ${answered} image urls in frontend/data/card-images-og.json; ${all.length - Object.keys(done).length} pages left`);
  if (blockedHosts.size) console.log('hosts that refused this crawler: ' + [...blockedHosts].map(([h, c]) => `${h} (${c})`).join(', '));
})();
