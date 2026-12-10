// The pages that failed a plain fetch, fetched again with a browser's own headers and a hard
// 10s ceiling per page. Nothing is judged here: this only asks each page which image it names.
// The verdicts are written by harvest-covers.js --import-browser, under the same rules as always.
//
// A one-off from the cover harvest of 2026-12-10: it writes a working file for
// harvest-covers.js --import-browser to read. Nothing calls it and it is not part of a run.
const fs = require('fs');
const path = require('path');

const COVERS = path.join(__dirname, '../../database/registry/covers.json');
const OUT = process.argv[2] || '/tmp/retry-rows.json';
const TRANSIENT = /fetch failed|timeout|socket|ECONN|aborted/i;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const covers = JSON.parse(fs.readFileSync(COVERS, 'utf8'));
const todo = Object.values(covers.verdicts)
  .filter((v) => v.verdict !== 'sourced' && TRANSIENT.test(v.reason || '') && v.page)
  .map((v) => v.page);
console.error(`[retry] ${todo.length} pages to ask`);

const grab = (tag) => {
  const m = tag && tag.match(/content=["']([^"']+)["']/i);
  return m ? m[1] : null;
};

async function one(page) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch(page, { signal: ctl.signal, redirect: 'follow', headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml' } });
    const html = await r.text();
    let image = null;
    let from = null;
    let m = html.match(/<meta[^>]+property=["']og:image(?::url|:secure_url)?["'][^>]*>/i);
    if (m) { image = grab(m[0]); from = 'og:image'; }
    if (!image) {
      m = html.match(/<meta[^>]+name=["']twitter:image(?::src)?["'][^>]*>/i);
      if (m) { image = grab(m[0]); from = 'twitter:image'; }
    }
    if (image && image.startsWith('//')) image = 'https:' + image;
    if (image && image.startsWith('/')) image = new URL(image, r.url || page).toString();
    return { page, status: r.status, image, from };
  } catch (e) {
    return { page, status: 0, image: null, error: String((e && e.message) || e) };
  } finally {
    clearTimeout(timer);
  }
}

(async () => {
  const rows = [];
  let i = 0;
  const workers = Array.from({ length: 10 }, async () => {
    while (i < todo.length) {
      const idx = i++;
      rows[idx] = await one(todo[idx]);
    }
  });
  await Promise.all(workers);
  fs.writeFileSync(OUT, JSON.stringify(rows, null, 2) + '\n');
  const withImg = rows.filter((r) => r.image).length;
  const ok = rows.filter((r) => r.status === 200).length;
  console.error(`[retry] ${rows.length} asked, ${ok} answered 200, ${withImg} named an image -> ${OUT}`);
})();
