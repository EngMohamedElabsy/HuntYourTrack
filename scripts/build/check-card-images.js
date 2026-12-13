#!/usr/bin/env node
/* Every image URL the cards point at, checked: 200, and an image content type.
 *
 * A URL that fails is not left on a card. The build demotes it to the record's track placeholder,
 * which is why this runs before frontend/data/card-images.json is written rather than after.
 *
 *   node scripts/build/check-card-images.js --minutes 2 [--concurrency 24]
 *
 * Results are cached in /tmp/card-image-check.json, so a run that stops keeps what it learned.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const DATA = path.join(ROOT, 'frontend', 'data');
const CACHE = '/tmp/card-image-check.json';
const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : argv[i + 1]; };
const MINUTES = Number(flag('minutes', 2));
const CONC = Number(flag('concurrency', 24));

const read = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch (e) { return d; } };
const map = read('card-images.json', {});
const cache = (() => { try { return JSON.parse(fs.readFileSync(CACHE, 'utf8')); } catch (e) { return {}; } })();
const urls = [...new Set(Object.values(map).filter((v) => v.tier === 1 && v.url).map((v) => v.url))];
const todo = urls.filter((u) => !(u in cache));
console.log(`image urls ${urls.length}, already checked ${urls.length - todo.length}, in this run ${Math.min(todo.length, 100000)}`);
const deadline = Date.now() + MINUTES * 60000;
let i = 0, checked = 0;
async function worker() {
  while (i < todo.length && Date.now() < deadline) {
    const url = todo[i++];
    try {
      /* A Range request was the first idea and it lied: several CDNs answer 206 with
         application/octet-stream for a file that is plainly a JPEG, and one answered 416. So this
         asks for the whole thing, reads the headers, and throws the body away. */
      const res = await fetch(url, { method: 'GET', headers: { 'user-agent': 'HuntYourTrackBot/1.0 (+card image check)' } });
      const type = String(res.headers.get('content-type') || '');
      if (res.body && res.body.cancel) { try { await res.body.cancel(); } catch (e) {} }
      cache[url] = { ok: res.status === 200, status: res.status, type, image: /^image\//i.test(type) };
    } catch (e) { cache[url] = { ok: false, status: 0, type: '', image: false, error: String(e.message || e).slice(0, 80) }; }
    checked += 1;
    if (checked % 50 === 0) fs.writeFileSync(CACHE, JSON.stringify(cache));
  }
}
(async () => {
  await Promise.all(Array.from({ length: CONC }, worker));
  fs.writeFileSync(CACHE, JSON.stringify(cache));
  /* The verdicts ship with the map: the build reads them and demotes a URL that failed to that
     record's track placeholder, so a broken image never reaches a card and the check is not a
     thing someone ran once on a laptop. */
  fs.writeFileSync(path.join(DATA, 'card-images-check.json'), JSON.stringify(cache) + '\n');
  const done = urls.filter((u) => u in cache);
  const good = done.filter((u) => cache[u].ok && cache[u].image);
  console.log(`checked ${done.length} of ${urls.length}: ${good.length} good, ${done.length - good.length} bad, ${urls.length - done.length} left`);
  const bad = done.filter((u) => !(cache[u].ok && cache[u].image)).slice(0, 8);
  for (const u of bad) console.log('  bad', cache[u].status, cache[u].type, u.slice(0, 90));
})();
