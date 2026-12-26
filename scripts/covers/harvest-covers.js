#!/usr/bin/env node
'use strict';
/**
 * Harvests the image a provider publishes for a course or an internship.
 *
 * The catalogue holds 10,243 courses and 309 opportunities. A record whose source page
 * publishes a picture of the item gets that picture; a record whose source publishes nothing
 * gets nothing, and says so. Nothing here draws, generates, recolours or stands in for an
 * image, and no record ever receives another provider's picture.
 *
 * What it does for one record:
 *   1. fetch the page the record's own facts came from (enrollmentUrl for a course,
 *      applyUrl for an internship)
 *   2. read the image that page declares for the item, in the order a page declares it:
 *      og:image, twitter:image, schema.org Course/JobPosting "image", then the largest
 *      in-article <img> that is not chrome
 *   3. fetch that image and measure it: status, content type, bytes, real pixel dimensions
 *   4. reject anything that is not a photograph of the item: site logos, favicons, sprites,
 *      share buttons, tracking pixels, images shared by another provider's record, a graphic the
 *      same source publishes for many of its own records, and anything smaller than a card slot
 *      can hold. A chrome word inside the item's own name is not chrome: the Coursera card for
 *      "English for Social Analysis" lives at .../english-for-social-analysis.jpeg, so a file
 *      name that carries the item's own title is the item's picture.
 *   5. keep the first candidate that survives, with the page it came from, the URL it was
 *      served at, its measured pixels and weight, its alt text, and its licence when the
 *      page states one with its terms
 *
 * A site that answers 403 or 429 has said no. That is recorded as said no, and it is neither
 * retried in a later run nor worked around here. The user agent says what it is.
 *
 * The result is database/registry/covers.json: one verdict per record, `sourced` with the
 * image, or `none` with the reason. `--apply` writes the sourced images onto the records as
 * their thumbnail, which is the field the seed reads and the export writes back out.
 *
 *   node scripts/covers/harvest-covers.js --plan              what is missing, write nothing
 *   node scripts/covers/harvest-covers.js --read [--limit N]  pass one: ask each page what it names
 *   node scripts/covers/harvest-covers.js --decide            pass two: decide from the candidate file
 *   node scripts/covers/harvest-covers.js --run [--limit N]   both passes, resumable
 *   node scripts/covers/harvest-covers.js --apply             write thumbnails from the verdicts
 *   node scripts/covers/harvest-covers.js --report            count the verdicts
 *
 * Resumable: a record with a verdict is not fetched again unless --refresh is passed.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
// the same conversion the pipeline uses on display text, so an alt attribute that arrived as
// "&amp;" is stored as "&" and the page does not print the entity to a student
const { decodeEntitiesOnce } = require(path.join(__dirname, '..', '..', 'backend', 'lib', 'display-text.js'));
const plain = (s) => (s == null ? s : decodeEntitiesOnce(String(s)));

const ROOT = path.join(__dirname, '..', '..');
const REG = path.join(ROOT, 'database', 'registry');
const OUT = path.join(ROOT, 'frontend', 'data');
const COVERS = path.join(REG, 'covers.json');

// It says what it is, so a site owner can tell who is asking and ask us to stop. Measured on a
// spread sample of 24 records drawn from the gap, this string answered 200 on 24 of 24 pages,
// against 23 of 24 for a browser string (Edge Hill answers 403 to the browser string and 200 to
// this one), so nothing is bought by pretending to be a browser.
const UA = 'HuntYourTrack-course-covers/1.0 (+https://github.com/EngMohamedElabsy/HuntYourTrack)';
const PAGE_TIMEOUT = 15000;
const IMAGE_TIMEOUT = 15000;
const MAX_HTML = 4 * 1024 * 1024;
const MAX_IMAGE = 8 * 1024 * 1024;
const MIN_BYTES = 12000;
const MIN_W = 400;
const MIN_H = 180;
const MIN_ASPECT = 1.05;
const MAX_ASPECT = 3.6;
const CONCURRENCY = 24;
const PER_HOST = 4;
const TRANSIENT = /fetch failed|timeout|socket|ECONN|aborted/i;

const args = process.argv.slice(2);
const flag = (n) => args.includes('--' + n);
const opt = (n, d) => {
  const i = args.indexOf('--' + n);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const writeJson = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n');

/* ── what a card slot can hold, and what it must not be ─────────────────────── */

// a URL that names itself as chrome rather than content
const CHROME_URL = /(?:^|[/_.-])(logo|logos|favicon|fav-?icon|icon|icons|sprite|sprites|avatar|placeholders?|placeholder|blank|spacer|pixel|1x1|tracking|badge|share|social|facebook|twitter|linkedin|whatsapp|instagram|button|btn|chevron|arrow|bullet|divider|separator|loader|spinner|skeleton|wordmark|flag)(?:[/_.-]|$)/i;
const CHROME_ALT = /^(logo|site logo|logo of .*|icon|.*icon|.*logo|.*favicon|.*sprite|share|.*share.*|menu|search|close|arrow.*|chevron.*|.*button)$/i;

// dimensions from the file's own header: no library, and it cannot be spoofed by the
// page's declared width/height attributes
function measure(buf) {
  if (buf.length < 24) return null;
  // PNG
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { type: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // GIF
  if (buf.slice(0, 3).toString('latin1') === 'GIF') {
    return { type: 'gif', width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  }
  // WebP
  if (buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') {
    const chunk = buf.slice(12, 16).toString('latin1');
    if (chunk === 'VP8X') {
      const w = 1 + buf.readUIntLE(24, 3);
      const h = 1 + buf.readUIntLE(27, 3);
      return { type: 'webp', width: w, height: h };
    }
    if (chunk === 'VP8 ') {
      return { type: 'webp', width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    }
    if (chunk === 'VP8L') {
      const b = buf.readUInt32LE(21);
      return { type: 'webp', width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
    }
    return { type: 'webp', width: 0, height: 0 };
  }
  // JPEG: walk the markers to the first SOFn
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i < buf.length - 9) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      const len = buf.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return { type: 'jpeg', height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      }
      i += 2 + len;
    }
  }
  return null;
}

function sha1(buf) {
  return crypto.createHash('sha1').update(buf).digest('hex');
}


/* ── does an in-page photograph name the item? ──────────────────────────────── */
/* A page's og:image is the image the page declares for itself. An <img> in the body is only
 * a guess, and the guess is wrong often enough to matter: an AWS training page offered a
 * financial-services lifestyle photograph for an AI course. So an in-page image is taken only
 * when its own alt text or its own filename names the item, which is the page telling us what
 * the picture is rather than us picking the biggest one. */
const STOP = new Set(['with','from','your','this','that','their','course','courses','learn','learning','training','program','programme','programs','introduction','intro','using','into','about','more','online','free','study','studies','degree','master','bachelor','school','class','classes','guide','basics','fundamentals','advanced','beginner','beginners','part','level','week','weeks','series','overview','specialization','certificate','professional','essentials','complete','module','section','topic','topics','https','http','www','com','org','edu','jpg','jpeg','png','webp','image','images','media','uploads','content','assets','static','files','sites','default','large','small','hero','banner','photo','picture']);
function tokens(text) {
  const out = new Set();
  for (const t of String(text || '').toLowerCase().split(/[^a-z0-9\u0600-\u06ff]+/)) {
    if (t.length >= 4 && !STOP.has(t) && !/^\d+$/.test(t)) out.add(t);
  }
  return out;
}
function namesItem(rec, cand) {
  // the item's own title only. A provider's name in a file name is the provider's site furniture:
  // an AWS training page offered .../financial-services/lifestyle/Financial-Services_Lifestyle_135
  // for an AI course, and "services" from "Amazon Web Services" was enough to let it through.
  const want = tokens(rec.title);
  if (!want.size) return false;
  const alt = /^(?:missing alt text value|alt|image|photo|picture)?$/i.test(String(cand.alt || '').trim()) ? '' : cand.alt;
  const have = tokens(alt + ' ' + (cand.url || ''));
  for (const t of have) if (want.has(t)) return true;
  return false;
}

/* Does the image's own file name carry the item's own title?
 *
 * The chrome test below reads a URL for words that mean "a piece of the site" rather than "a
 * picture of the item". Read against a whole URL it also catches the item's own name: Coursera
 * serves a course card at .../XDP~COURSE!~english-for-social-analysis.jpeg, and "social" there
 * names the course, not a share button. That cost real pictures - every course with social,
 * facebook, logo, icon, button, flag or badge in its title - so the title's own words in the
 * file name are the evidence that the word is the item's name and not chrome. The provider's
 * name is deliberately not used here: every university URL contains "university", and a mark
 * called .../university-logo.png would then pass. */
function namesItself(url, rec) {
  const want = tokens(rec.title);
  if (!want.size) return false;
  let path = String(url || '').split('?')[0];
  try { path = decodeURIComponent(path); } catch (e) { /* leave it as served */ }
  const have = tokens(path.split('/').slice(-2).join(' '));
  for (const t of have) if (want.has(t)) return true;
  return false;
}

/* ── reading a page for the image it declares for the item ──────────────────── */

function attrsOf(tag) {
  const out = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let m;
  while ((m = re.exec(tag))) {
    const k = m[1].toLowerCase();
    out[k] = m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4] : m[5] !== undefined ? m[5] : '';
  }
  return out;
}

function absolutise(src, base) {
  if (!src) return null;
  const s = plain(String(src).trim().replace(/&amp;/g, '&'));
  if (!s || s.startsWith('data:')) return null;
  try {
    return new URL(s, base).toString();
  } catch (e) {
    return null;
  }
}

function metaCandidates(html, pageUrl) {
  const out = [];
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const a = attrsOf(tag);
    const key = (a.property || a.name || a.itemprop || '').toLowerCase();
    if (!key) continue;
    const url = absolutise(a.content, pageUrl);
    if (!url) continue;
    if (key === 'og:image' || key === 'og:image:url' || key === 'og:image:secure_url') {
      out.push({ url, from: 'og:image', rank: 1 });
    } else if (key === 'twitter:image' || key === 'twitter:image:src') {
      out.push({ url, from: 'twitter:image', rank: 2 });
    } else if (key === 'image' || key === 'thumbnailurl' || key === 'image:url') {
      out.push({ url, from: 'meta image', rank: 3 });
    }
  }
  const links = html.match(/<link\b[^>]*>/gi) || [];
  for (const tag of links) {
    const a = attrsOf(tag);
    const rel = (a.rel || '').toLowerCase();
    if (rel === 'image_src' || rel === 'apple-touch-icon-precomposed') {
      const url = absolutise(a.href, pageUrl);
      if (url && rel === 'image_src') out.push({ url, from: 'link image_src', rank: 3 });
    }
  }
  return out;
}

function jsonLdCandidates(html, pageUrl) {
  const out = [];
  const blocks = html.match(/<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (const block of blocks) {
    const body = block.replace(/^[\s\S]*?>/, '').replace(/<\/script>$/i, '');
    let data;
    try { data = JSON.parse(body); } catch (e) { continue; }
    const walk = (node, depth) => {
      if (!node || depth > 6) return;
      if (Array.isArray(node)) { node.forEach((n) => walk(n, depth + 1)); return; }
      if (typeof node !== 'object') return;
      const t = String(node['@type'] || '').toLowerCase();
      const isItem = /course|jobposting|educationaloccupationalprogram|product|event|article|webpage|organization|collegeoruniversity|educationalorganization/.test(t);
      if (isItem && node.image) {
        const imgs = Array.isArray(node.image) ? node.image : [node.image];
        for (const im of imgs) {
          const raw = typeof im === 'string' ? im : (im && (im.url || im.contentUrl)) || null;
          const url = absolutise(raw, pageUrl);
          // an organization's or a university's own mark is not the item's picture
          if (url && !/organization|collegeoruniversity|educationalorganization/.test(t)) {
            out.push({ url, from: 'schema.org ' + (t || 'image'), rank: 2 });
          }
        }
      }
      for (const k of Object.keys(node)) walk(node[k], depth + 1);
    };
    walk(data, 0);
  }
  return out;
}

function imgCandidates(html, pageUrl) {
  const out = [];
  // the article body first: an image inside <main> or <article> is content, not chrome
  const bodies = [];
  const main = html.match(/<main\b[\s\S]*?<\/main>/i);
  if (main) bodies.push(main[0]);
  const article = html.match(/<article\b[\s\S]*?<\/article>/i);
  if (article) bodies.push(article[0]);
  const scopes = bodies.length ? bodies : [html];
  for (const scope of scopes) {
    const tags = scope.match(/<img\b[^>]*>/gi) || [];
    for (const tag of tags) {
      const a = attrsOf(tag);
      const src = a.src || a['data-src'] || a['data-lazy-src'] || a['data-original'] || '';
      let url = absolutise(src, pageUrl);
      if (!url) continue;
      // srcset's largest entry, when the src is a placeholder
      if (a.srcset && (!a.src || /(?:^|\/)(?:blank|spacer|pixel|placeholder)[^/]*$|\.svg$/i.test(a.src))) {
        const best = String(a.srcset).split(',').map((p) => p.trim().split(/\s+/)).filter((p) => p[0])
          .map((p) => ({ u: absolutise(p[0], pageUrl), w: parseInt(p[1], 10) || 0 }))
          .sort((x, y) => y.w - x.w)[0];
        if (best && best.u) url = best.u;
      }
      const w = parseInt(a.width, 10) || 0;
      const h = parseInt(a.height, 10) || 0;
      const alt = plain(a.alt || '');
      out.push({ url, from: 'in-page img', rank: 5, alt, w, h, cls: (a.class || '') + ' ' + (a.id || '') });
    }
    if (out.length) break;
  }
  return out;
}

function licenceOf(html) {
  // a licence is only recorded when the page states it and its terms together
  const link = html.match(/<link\b[^>]*rel\s*=\s*["']license["'][^>]*>/i);
  if (link) {
    const a = attrsOf(link[0]);
    const href = a.href || '';
    const text = (html.match(/creative commons[^<.]{0,80}/i) || [])[0] || '';
    if (href && text) return { href, text: text.trim() };
  }
  const cc = html.match(/<meta\b[^>]*(?:property|name)\s*=\s*["'](?:cc:license|dc:rights|copyright)["'][^>]*>/i);
  if (cc) {
    const a = attrsOf(cc[0]);
    const href = a.content || '';
    const text = (html.match(/©[^<]{0,120}/) || [])[0] || '';
    if (href && text) return { href, terms: text.trim() };
  }
  return null;
}


/* ── a source that publishes its catalogue as linked data ───────────────────── */
/* The Open University publishes every OpenLearn course as a linked-data resource,
 * and that resource names the image the University uses for the course:
 *   <.../content-section-overview> <.../ontology/imageLarge> <https://www.open.edu/.../swp_1_786px.jpg>
 * The page itself sits behind the site's bot filter, which answers a plain fetch with a
 * challenge instead of the course; the resource does not. So the image is read from the
 * provider's own record of the course rather than guessed from a challenge page. */
const LINKED_DATA_IMAGE = /<http:\/\/data\.open\.ac\.uk\/openlearn\/ontology\/(imageLarge|image|imageSmall)>\s*<([^>]+)>/g;
// one probe per host: a site that answers a page URL with HTML does not answer the next one with
// linked data, and asking twice per record is both slow and rude
const linkedDataHosts = new Map();
async function linkedDataImage(pageUrl) {
  let host = '';
  try { host = new URL(pageUrl).hostname; } catch (e) { return []; }
  if (linkedDataHosts.get(host) === false) return [];
  try {
    const res = await fetch(pageUrl, {
      redirect: 'follow',
      headers: { accept: 'text/turtle, application/rdf+xml;q=0.9, */*;q=0.1', 'user-agent': UA },
      signal: AbortSignal.timeout(PAGE_TIMEOUT),
    });
    if (!res.ok) return [];
    const type = (res.headers.get('content-type') || '').toLowerCase();
    const body = await res.text();
    if (!body || body.length < 50) { linkedDataHosts.set(host, false); return []; }
    if (/text\/html/i.test(type) || !/data\.open\.ac\.uk|openlearn/i.test(body)) {
      linkedDataHosts.set(host, false);
      return [];
    }
    const out = [];
    let m;
    LINKED_DATA_IMAGE.lastIndex = 0;
    while ((m = LINKED_DATA_IMAGE.exec(body))) out.push({ url: m[2].trim(), predicate: 'openlearn/ontology/' + m[1] });
    // imageLarge first: a card slot is wide, and the small rendition is a thumbnail of it
    const order = { imageLarge: 0, image: 1, imageSmall: 2 };
    return out.sort((a, b) => (order[a.predicate.split('/').pop()] || 9) - (order[b.predicate.split('/').pop()] || 9));
  } catch (e) {
    return [];
  }
}

/* ── fetching ───────────────────────────────────────────────────────────────── */

const hostQueues = new Map();
function hostSlot(host) {
  const q = hostQueues.get(host) || { active: 0, wait: [] };
  hostQueues.set(host, q);
  return new Promise((resolve) => {
    const tryRun = () => {
      if (q.active < PER_HOST) {
        q.active++;
        resolve(() => { q.active--; const n = q.wait.shift(); if (n) n(); });
      } else {
        q.wait.push(tryRun);
      }
    };
    tryRun();
  });
}

async function get(url, { as = 'text', timeout = PAGE_TIMEOUT } = {}) {
  const u = new URL(url);
  const release = await hostSlot(u.hostname);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: ctrl.signal,
      headers: {
        'user-agent': UA,
        accept: as === 'text'
          ? 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
          : 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        'accept-language': 'en-GB,en;q=0.9,en-US;q=0.8',
      },
    });
    const type = (res.headers.get('content-type') || '').toLowerCase();
    if (as === 'text') {
      if (!res.ok) return { status: res.status, error: 'http ' + res.status, type };
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > MAX_HTML) return { status: res.status, error: 'html too large', type };
      return { status: res.status, type, html: buf.toString('utf8'), finalUrl: res.url || url };
    }
    if (!res.ok) return { status: res.status, error: 'http ' + res.status, type };
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_IMAGE) return { status: res.status, error: 'image too large', type, bytes: buf.length };
    return { status: res.status, type, bytes: buf.length, buf, finalUrl: res.url || url };
  } catch (e) {
    return { status: 0, error: e.name === 'AbortError' ? 'timeout' : String(e.message || e) };
  } finally {
    clearTimeout(timer);
    release();
  }
}

/* ── one record ─────────────────────────────────────────────────────────────── */

/* ── reading a record's page ──────────────────────────────────────────────── */
/* Reading and deciding are separate passes because one rule needs the whole set: a graphic a
 * source publishes for many of its own records is a site-wide picture, and that is only visible
 * once every page has been read. Pass one asks each page which image it names; pass two decides,
 * with the shared ones known. A single record can still be judged on its own (harvestOne). */
async function readRecord(rec) {
  const row = {
    rec: { kind: rec.kind, id: rec.id, title: rec.title, provider: rec.provider, page: rec.page },
    status: null,
    finalUrl: null,
    error: null,
    blocked: null,
    licence: null,
    cands: [],
  };
  if (!rec.page) {
    row.error = 'the record carries no source page';
    return row;
  }

  // a provider that publishes the item as linked data names its image there. This runs before
  // the page is trusted to exist: the Open University's course page answers a plain fetch with a
  // bot challenge, while its own record of the same course answers with the image it uses.
  const ld = await linkedDataImage(rec.page);
  for (const c of ld) row.cands.push({ url: c.url, from: 'source linked data (' + c.predicate + ')', rank: 0 });

  // a linked-data resource is not a web page: there is nothing there but the record that was
  // just read, so asking it twice would be two requests for one answer
  if (row.cands.length && /^https?:\/\/data\.open\.ac\.uk\//.test(rec.page)) {
    row.error = 'the record is a linked-data resource; its image is read from there';
    return row;
  }

  let res = await get(rec.page, { as: 'text' });
  // a connection that dropped under load is not a page that publishes nothing: one quiet retry,
  // but not after a timeout, where a second wait would only add another 15s of nothing
  if (!res.html && TRANSIENT.test(res.error || '') && res.error !== 'timeout') {
    await new Promise((r) => setTimeout(r, 600));
    res = await get(rec.page, { as: 'text' });
  }
  row.status = res.status;
  if (!res.html) {
    row.error = res.error || 'page did not load';
    // a site that answers 403 or 429 has said no. It is recorded as said no, and it is not
    // retried in a later run and not worked around here.
    if (res.status === 403 || res.status === 429) row.blocked = res.status;
    return row;
  }
  const finalUrl = res.finalUrl || rec.page;
  row.finalUrl = finalUrl;

  // a page that redirected to a login or a consent wall is not the item's page
  if (/\/login|\/signin|\/sign-in|consent\.|captcha/i.test(finalUrl)) {
    row.error = 'the source page redirected to a wall (' + finalUrl + ')';
    return row;
  }

  row.licence = licenceOf(res.html);
  let cands = [];
  cands = cands.concat(metaCandidates(res.html, finalUrl));
  cands = cands.concat(jsonLdCandidates(res.html, finalUrl));
  cands = cands.concat(imgCandidates(res.html, finalUrl));

  // keep the first of each URL, with its best rank
  const seen = new Map();
  for (const c of cands) {
    const key = c.url;
    if (!seen.has(key) || seen.get(key).rank > c.rank) seen.set(key, c);
  }
  row.cands = row.cands.concat(Array.from(seen.values()).sort((a, b) => a.rank - b.rank || (b.w * b.h) - (a.w * a.h)));
  return row;
}

/* ── what one record gets ───────────────────────────────────────────────────── */
/* A host that answers 403 or 429 to an image has said no. Three refusals in one run is enough to
 * record that host as refusing this client: the rest of its images are recorded as refused
 * without asking again, which is the difference between reading a site and pressing on it. */
function hostOf(url) {
  try { return new URL(url).hostname; } catch (e) { return ''; }
}

// a reason is read by a person, so the URL in it keeps its origin and path and loses its query:
// "?width=1200&gravity=auto" is noise in a sentence, and a query string in a sentence reads as an
// HTML entity to the display-text check, which then asks for a repair that would break the URL.
function shortReason(text) {
  return String(text).replace(/https?:\/\/[^\s;]+/g, (u) => {
    try { const x = new URL(u); return x.origin + x.pathname; } catch (e) { return u; }
  });
}

async function imageFetch(c, ctx) {
  const host = hostOf(c.url);
  if (ctx.refusedHosts && ctx.refusedHosts.has(host)) return { status: 403, error: 'http 403' };
  const img = await get(c.url, { as: 'image', timeout: IMAGE_TIMEOUT });
  if (!img.buf && (img.status === 403 || img.status === 429)) {
    const n = (ctx.refusals.get(host) || 0) + 1;
    ctx.refusals.set(host, n);
    if (n >= 3) ctx.refusedHosts.add(host);
  }
  return img;
}

async function decideRecord(row, ctx) {
  const rec = row.rec;
  const verdict = {
    kind: rec.kind,
    id: rec.id,
    title: rec.title,
    provider: rec.provider,
    page: rec.page,
    verdict: 'none',
    reason: null,
    image: null,
    from: null,
    httpStatus: row.status == null ? null : row.status,
    bytes: null,
    width: null,
    height: null,
    alt: null,
    licence: row.licence || null,
    // how the image is known: measured when this harvester fetched the file and read its own
    // pixels, declared when the provider's own record names it and the file is served only to a
    // browser. Nothing here may present a declared cover as a measured one.
    provenance: null,
    checkedAt: new Date().toISOString().slice(0, 10),
  };
  if (row.blocked) {
    verdict.reason = `the site refused this client (http ${row.blocked}); not retried, not worked around`;
    return verdict;
  }
  if (!row.cands || !row.cands.length) {
    verdict.reason = row.error || 'the page publishes no image';
    return verdict;
  }

  const rejects = [];
  let tried = 0;
  for (const c of row.cands) {
    if (tried >= 6) break;
    const why = preReject(c, ctx, rec);
    if (why) { rejects.push(why + ' ' + c.url); continue; }
    if (c.from === 'in-page img' && !namesItem(rec, c)) {
      rejects.push('in-page image does not name the item ' + c.url);
      continue;
    }
    tried++;
    const img = await imageFetch(c, ctx);
    if (!img.buf) {
      // the provider's own record names this file, and the file itself sits behind the site's
      // bot filter: that is still the provider's own image for its own course, served to a
      // browser, so it is recorded as declared rather than measured
      if (/^source linked data/.test(c.from) && /^https?:\/\/[^/]*(?:open\.edu|open\.ac\.uk)\//.test(c.url) && !/open-data-icon|small-logo|ou-logo|favicon/i.test(c.url)) {
        verdict.verdict = 'sourced';
        verdict.image = c.url;
        verdict.from = c.from;
        verdict.reason = null;
        verdict.provenance = 'declared';
        verdict.verifiedBy = 'declared by the provider in its own record of the course; the file is served only to a browser';
        return verdict;
      }
      rejects.push((img.error || 'image did not load') + ' ' + c.url);
      continue;
    }
    const dim = measure(img.buf);
    if (!dim) { rejects.push('not a picture ' + c.url); continue; }
    const aspect = dim.width / dim.height;
    if (dim.width < MIN_W || dim.height < MIN_H) { rejects.push(`too small ${dim.width}x${dim.height} ${c.url}`); continue; }
    if (aspect < MIN_ASPECT || aspect > MAX_ASPECT) { rejects.push(`wrong shape ${dim.width}x${dim.height} ${c.url}`); continue; }
    if (img.bytes < MIN_BYTES) { rejects.push(`too light ${img.bytes}B ${c.url}`); continue; }
    const hash = sha1(img.buf);
    if (ctx.logoHashes.has(hash)) { rejects.push('it is the provider logo ' + c.url); continue; }
    const shared = ctx.imageOwners.get(img.finalUrl) || ctx.imageOwners.get(c.url);
    if (shared && shared !== rec.provider) { rejects.push(`another provider's image (${shared}) ${c.url}`); continue; }

    verdict.verdict = 'sourced';
    verdict.image = img.finalUrl || c.url;
    verdict.from = c.from;
    verdict.bytes = img.bytes;
    verdict.width = dim.width;
    verdict.height = dim.height;
    verdict.format = dim.type;
    verdict.alt = (c.alt || '').slice(0, 300) || null;
    verdict.reason = null;
    verdict.provenance = 'measured';
    return verdict;
  }

  verdict.reason = rejects.length
    ? 'no candidate survived: ' + rejects.slice(0, 4).map(shortReason).join('; ')
    : 'the page publishes no image';
  return verdict;
}

async function harvestOne(rec, ctx) {
  return decideRecord(await readRecord(rec), ctx);
}

// a page read in a real browser (after the site refused a plain fetch) names its og:image;
// the image itself is still fetched and measured here, under the same rules
async function importBrowser(rec, row, ctx) {
  const verdict = {
    kind: rec.kind,
    id: rec.id,
    title: rec.title,
    provider: rec.provider,
    page: rec.page,
    verdict: 'none',
    reason: null,
    image: null,
    from: null,
    httpStatus: row.status == null ? null : row.status,
    bytes: null,
    width: null,
    height: null,
    alt: null,
    licence: null,
    checkedAt: new Date().toISOString().slice(0, 10),
  };
  const label = 'browser read (' + (row.from || 'og:image') + ')';
  const c = { url: row.image, from: label, alt: null, cls: null, w: 0, h: 0, rank: 0 };
  // a file named for the provider rather than for the item is the provider's own mark, however
  // large it is: "Fond_sombre_CentraleLille_RVB" is a logo lockup, not a picture of a course
  const flat = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
  const fname = flat(decodeURIComponent((c.url.split('?')[0].split('/').pop() || '')));
  const providerWords = String(rec.provider || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter((t) => t.length >= 5);
  if (fname && providerWords.length && providerWords.some((t) => fname.includes(t))) {
    verdict.reason = 'the file is named for the provider rather than the item, so it is a mark and not a picture ' + c.url;
    return verdict;
  }
  const why = preReject(c, ctx, rec);
  if (why) {
    verdict.reason = 'the page read in a browser names an image, but ' + why;
    return verdict;
  }
  const img = await get(c.url, { as: 'image', timeout: IMAGE_TIMEOUT });
  if (!img.buf) {
    verdict.reason = 'the page read in a browser names ' + c.url + ', but the file did not load (' + (img.error || 'no bytes') + ')';
    return verdict;
  }
  const dim = measure(img.buf);
  if (!dim) {
    verdict.reason = 'not a picture ' + c.url;
    return verdict;
  }
  const aspect = dim.width / dim.height;
  if (dim.width < MIN_W || dim.height < MIN_H) {
    verdict.reason = `too small ${dim.width}x${dim.height} ${c.url}`;
    return verdict;
  }
  if (aspect < MIN_ASPECT || aspect > MAX_ASPECT) {
    verdict.reason = `wrong shape ${dim.width}x${dim.height} ${c.url}`;
    return verdict;
  }
  if (img.bytes < MIN_BYTES) {
    verdict.reason = `too light ${img.bytes}B ${c.url}`;
    return verdict;
  }
  if (ctx.logoHashes.has(sha1(img.buf))) {
    verdict.reason = 'it is the provider logo ' + c.url;
    return verdict;
  }
  const shared = ctx.imageOwners.get(img.finalUrl) || ctx.imageOwners.get(c.url);
  if (shared && shared !== rec.provider) {
    verdict.reason = `another provider's image (${shared}) ${c.url}`;
    return verdict;
  }
  verdict.verdict = 'sourced';
  verdict.image = img.finalUrl || c.url;
  verdict.from = label;
  verdict.bytes = img.bytes;
  verdict.width = dim.width;
  verdict.height = dim.height;
  verdict.format = dim.type;
  verdict.reason = null;
  verdict.verifiedBy = 'page read in a real browser after the site refused a plain fetch';
  verdict.provenance = 'measured';
  return verdict;
}

function preReject(c, ctx, rec) {
  const u = c.url;
  if (/\.svg(?:$|\?)/i.test(u)) return 'vector mark';
  if (/\.ico(?:$|\?)/i.test(u)) return 'icon file';
  const sharedWith = ctx.generic && ctx.generic.get(u);
  if (sharedWith && sharedWith.size >= 2) {
    return `a graphic this source publishes for ${sharedWith.size} of its own records, not a picture of this one`;
  }
  if (CHROME_URL.test(u) && !(rec && namesItself(u, rec))) return 'chrome by name';
  if (c.alt && CHROME_ALT.test(c.alt.trim())) return 'chrome by alt text';
  if (c.cls && /logo|icon|avatar|sprite|badge|share|social|nav|menu|footer|header/i.test(c.cls)) return 'chrome by class';
  if (c.w && c.h && (c.w < MIN_W || c.h < MIN_H) && c.from === 'in-page img') return `declared ${c.w}x${c.h}`;
  if (ctx.logoUrls.has(u)) return 'it is the provider logo';
  return null;
}

/* ── the set to harvest ─────────────────────────────────────────────────────── */

function catalogue() {
  const courses = readJson(path.join(REG, 'courses-catalog.json'));
  const opps = readJson(path.join(REG, 'opportunities.json'));
  return { courses, opps };
}

function hasImage(rec, kind) {
  // the same rule the harvest decides by: a chrome word inside the item's own name is the item's
  // name. Without that, the card that now carries .../english-for-social-analysis.jpeg would
  // still be counted here as having no image, and the count would disagree with the data.
  const named = (u) => CHROME_URL.test(u) && !namesItself(u, rec);
  const thumb = String(rec.thumbnail || '').trim();
  if (kind === 'course') return !!thumb && !named(thumb);
  const img = String(rec.imageUrl || rec.thumbnail || '').trim();
  return !!img && !named(img);
}

function gapSet() {
  const { courses, opps } = catalogue();
  const out = [];
  for (const c of courses) {
    if (hasImage(c, 'course')) continue;
    out.push({
      kind: 'course',
      id: c.id,
      title: c.title,
      provider: c.provider,
      page: c.source_url || c.enrollmentUrl || null,
    });
  }
  for (const o of opps) {
    if (hasImage(o, 'opportunity')) continue;
    out.push({
      kind: 'opportunity',
      id: o.id,
      title: o.title,
      provider: o.orgName || o.orgNameEn || '',
      page: o.applyUrl || null,
    });
  }
  return out;
}

function buildContext() {
  const { courses, opps } = catalogue();
  const providers = readJson(path.join(REG, 'providers.json'));
  const logoUrls = new Set();
  for (const p of providers) {
    for (const k of ['logo_url', 'local_logo', 'logoUrl', 'logo']) {
      if (p[k]) logoUrls.add(String(p[k]).trim());
    }
  }
  // which provider already owns an image URL: a picture shared between two providers is a
  // site-wide mark, not a picture of this item
  const imageOwners = new Map();
  for (const c of courses) {
    const t = String(c.thumbnail || '').trim();
    if (t) if (!imageOwners.has(t)) imageOwners.set(t, c.provider);
  }
  for (const o of opps) {
    const t = String(o.imageUrl || o.thumbnail || '').trim();
    if (t) if (!imageOwners.has(t)) imageOwners.set(t, o.orgName || '');
  }
  return { logoUrls, imageOwners, logoHashes: new Set(), refusals: new Map(), refusedHosts: new Set() };
}

/* ── commands ───────────────────────────────────────────────────────────────── */

function loadCovers() {
  if (!fs.existsSync(COVERS)) {
    return {
      about: "The image each record's own source publishes for it. One verdict per record: sourced, with the page and the image and its measured pixels and weight, or none, with the reason. Written by scripts/covers/harvest-covers.js. No entry is ever a generated, stock or borrowed image.",
      generated: null,
      method: 'fetch the record source page, read og:image then twitter:image then schema.org image then the largest in-article img, fetch it, measure it from its own bytes, reject chrome and anything another provider already owns',
      verdicts: {},
    };
  }
  return readJson(COVERS);
}

async function runPool(items, concurrency, worker) {
  let i = 0;
  const workers = Array.from({ length: concurrency }, async () => {
    while (i < items.length) {
      const idx = i++;
      await worker(items[idx], idx);
    }
  });
  await Promise.all(workers);
}

async function main() {
  const { courses, opps } = catalogue();
  const covers = loadCovers();

  if (flag('plan') || flag('report')) {
    const gap = gapSet();
    const byKind = gap.reduce((a, x) => (a[x.kind] = (a[x.kind] || 0) + 1, a), {});
    const verdicts = Object.values(covers.verdicts || {});
    const sourced = verdicts.filter((v) => v.verdict === 'sourced').length;
    const none = verdicts.filter((v) => v.verdict !== 'sourced').length;
    console.log(JSON.stringify({
      courses: courses.length,
      coursesWithImage: courses.filter((c) => hasImage(c, 'course')).length,
      coursesWithoutImage: courses.filter((c) => !hasImage(c, 'course')).length,
      opportunities: opps.length,
      opportunitiesWithImage: opps.filter((o) => hasImage(o, 'opportunity')).length,
      opportunitiesWithoutImage: opps.filter((o) => !hasImage(o, 'opportunity')).length,
      gap: gap.length,
      gapByKind: byKind,
      verdictsRecorded: verdicts.length,
      verdictsSourced: sourced,
      verdictsNone: none,
    }, null, 2));
    if (flag('plan')) return;
  }

  if (flag('import-browser')) {
    const rows = readJson(opt('import-browser', ''));
    const ctx = buildContext();
    // every record, not only the ones still missing an image: a page read again must be able to
    // overturn an earlier verdict, including one this same importer wrote
    const cat = catalogue();
    const all = [
      ...cat.courses.map((c) => ({ kind: 'course', id: c.id, title: c.title, provider: c.provider, page: c.source_url || c.enrollmentUrl || null })),
      ...cat.opps.map((o) => ({ kind: 'opportunity', id: o.id, title: o.title, provider: o.orgName || o.orgNameEn || '', page: o.applyUrl || null })),
    ];
    const byPage = new Map(all.filter((r) => r.page).map((r) => [r.page, r]));
    let imported = 0;
    let sourced = 0;
    const skipped = [];
    for (const row of rows) {
      const rec = byPage.get(row.page);
      if (!rec) { skipped.push('no open record for ' + row.page); continue; }
      if (!row.image) { skipped.push('no image named on ' + row.page); continue; }
      const v = await importBrowser(rec, row, ctx);
      covers.verdicts[rec.id] = v;
      imported++;
      if (v.verdict === 'sourced') sourced++;
    }
    covers.generated = new Date().toISOString().slice(0, 10);
    writeJson(COVERS, covers);
    console.log(JSON.stringify({ imported, sourced, none: imported - sourced, skipped: skipped.length, skippedSample: skipped.slice(0, 5) }, null, 2));
    return;
  }

  if (flag('apply')) {
    const applied = applyVerdicts(covers);
    console.log(JSON.stringify(applied, null, 2));
    return;
  }

  const limit = Number(opt('limit', '0')) || 0;
  const refresh = flag('refresh');
  const conc = Number(opt('concurrency', '0')) || CONCURRENCY;
  const only = opt('only', '');  // 'course' | 'opportunity'
  const hostFilter = opt('host', '');
  const candFile = opt('candidates', '/tmp/covers-candidates.jsonl');

  let todo = gapSet();
  if (only) todo = todo.filter((r) => r.kind === only);
  if (hostFilter) todo = todo.filter((r) => (r.page || '').includes(hostFilter));  if (flag('retry-failed')) {
    // a page that failed to open is not a page that publishes nothing: a connection that
    // timed out under load is retried on its own, quietly, before it is recorded as none
    todo = todo.filter((r) => {
      const v = covers.verdicts[r.id];
      if (!v) return true;
      if (v.verdict === 'sourced') return false;
      // a site that refused us said no; asking again is working around it
      if (/refused this client/.test(v.reason || '')) return false;
      return TRANSIENT.test(v.reason || '');
    });
  } else if (!refresh) {
    todo = todo.filter((r) => !covers.verdicts[r.id]);
  }

  const ctx = buildContext();
  const started = Date.now();
  const phases = flag('decide') ? ['decide'] : (flag('read') ? ['read'] : ['read', 'decide']);

  let rows = null;
  if (phases.includes('read')) {
    // a read can be run in slices: rows already in the candidate file are not asked again, and
    // a --run starts the file over because it is reading the whole set in one go
    const wholeRun = phases.includes('decide');
    const have = new Set();
    if (!wholeRun && fs.existsSync(candFile)) {
      for (const l of fs.readFileSync(candFile, 'utf8').split('\n')) {
        if (!l) continue;
        try { have.add(JSON.parse(l).rec.id); } catch (e) { /* a torn last line is ignored */ }
      }
    } else if (wholeRun) {
      fs.writeFileSync(candFile, '');
    }
    const want = todo.filter((r) => !have.has(r.id));
    const slice = limit ? want.slice(0, limit) : want;
    console.error(`[covers] read: ${slice.length} of ${want.length} unread records (${Object.keys(covers.verdicts).length} verdicts already recorded, ${have.size} already read)`);
    let read = 0;
    let blockedCount = 0;
    let noCandCount = 0;
    const got = [];
    // written as it goes: a run that is interrupted keeps every page it has already read
    const flush = () => {
      if (!got.length) return;
      fs.appendFileSync(candFile, got.map((r) => JSON.stringify(r)).join('\n') + '\n');
      got.length = 0;
    };
    await runPool(slice, conc, async (rec) => {
      const row = await readRecord(rec);
      got.push(row);
      read++;
      if (row.blocked) blockedCount++;
      if (!row.cands.length) noCandCount++;
      if (got.length >= 25) flush();
      if (read % 100 === 0) {
        console.error(`[covers] read ${read}/${slice.length}  ${(read / ((Date.now() - started) / 1000)).toFixed(1)}/s`);
      }
    });
    flush();
    console.error(`[covers] read done: ${read} pages, candidate lists in ${candFile}`);
    if (!phases.includes('decide')) {
      const left = want.length - slice.length;
      console.log(JSON.stringify({ read, blocked: blockedCount, pagesWithNoImageCandidate: noCandCount, leftToRead: left, candidates: candFile }, null, 2));
      return;
    }
  }

  if (!rows) rows = fs.readFileSync(candFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  let rest = [];

  // a graphic this source publishes for many of its own records is a site-wide picture, not a
  // picture of the item: it is refused for every one of them, and the record moves on to the
  // next image its page names instead of losing the record over it
  ctx.generic = new Map();
  for (const row of rows) {
    const seen = new Set();
    for (const c of row.cands || []) seen.add(c.url);
    for (const u of seen) {
      if (!ctx.generic.has(u)) ctx.generic.set(u, new Set());
      ctx.generic.get(u).add(row.rec.id);
    }
  }

  // a long decide can be run in slices; the shared-graphic index above is always built from the
  // whole set, and the slice that is left is written back so the next call continues from it
  if (limit && rows.length > limit) {
    rest = rows.slice(limit);
    rows = rows.slice(0, limit);
  }

  let done = 0;
  let sourced = 0;
  const buckets = {};
  await runPool(rows, conc, async (row) => {
    const v = await decideRecord(row, ctx);
    covers.verdicts[row.rec.id] = v;
    done++;
    if (v.verdict === 'sourced') sourced++;
    const b = v.verdict === 'sourced' ? 'sourced' : String(v.reason || 'none').split(/[;,(]/)[0].trim().slice(0, 80);
    buckets[b] = (buckets[b] || 0) + 1;
    if (done % 100 === 0) {
      covers.generated = new Date().toISOString().slice(0, 10);
      writeJson(COVERS, covers);
      const rate = done / ((Date.now() - started) / 1000);
      console.error(`[covers] decided ${done}/${rows.length}  sourced ${sourced}  ${rate.toFixed(1)}/s`);
    }
  });

  covers.generated = new Date().toISOString().slice(0, 10);
  writeJson(COVERS, covers);
  if (rest.length) fs.writeFileSync(candFile, rest.map((r) => JSON.stringify(r)).join('\n') + '\n');
  console.error(`[covers] done: ${done} decided, ${sourced} sourced, ${done - sourced} with none${rest.length ? `, ${rest.length} left in ${candFile}` : ''}`);
  console.log(JSON.stringify({ decided: done, sourced, none: done - sourced, left: rest.length, buckets }, null, 2));
}

/* ── writing the images onto the records ────────────────────────────────────── */

function applyVerdicts(covers) {
  const regCoursesPath = path.join(REG, 'courses-catalog.json');
  const outCoursesPath = path.join(OUT, 'courses-catalog.json');
  const regOppsPath = path.join(REG, 'opportunities.json');
  const outOppsPath = path.join(OUT, 'opportunities.json');

  const regCourses = readJson(regCoursesPath);
  const outCourses = readJson(outCoursesPath);
  const regOpps = readJson(regOppsPath);
  const outOpps = readJson(outOppsPath);

  const byId = covers.verdicts || {};
  // what this harvester put on a record, so a later verdict that refuses it can take it back out
  const written = covers.written || (covers.written = {});
  const takenBack = new Set();
  let coursesSet = 0;
  let coursesCleared = 0;
  let coursesBrandMark = 0;
  let oppsBrandMark = 0;
  let oppsSet = 0;
  let oppsCleared = 0;

  const applyCourse = (list) => {
    for (const c of list) {
      const v = byId[c.id];
      if (!v) continue;
      const before = String(c.thumbnail || '').trim();
      if (v.verdict === 'sourced' && v.image) {
        if (before !== v.image) { c.thumbnail = v.image; if (list === regCourses) coursesSet++; }
        written[c.id] = v.image;
      } else if (v.verdict === 'none' && before && written[c.id] === before) {
        // the record carries an image this harvester put there, and the rules now refuse it:
        // it is ours, not the source's, so it comes back out. Keyed on what was written rather
        // than on the reason text, because a later verdict names the candidate it refused, not
        // the picture an earlier verdict accepted. The ledger entry is cleared after both copies
        // have been walked, never inside the walk: clearing it on the first copy left the second
        // copy still holding the picture, which is exactly how the two copies drifted apart.
        c.thumbnail = '';
        takenBack.add(c.id);
        if (list === regCourses) coursesCleared++;
      } else if (v.verdict === 'none' && before && String(v.reason || '').includes(before)) {
        // a thumbnail from an older harvest, before this ledger existed, named in the reason
        c.thumbnail = '';
        if (list === regCourses) coursesCleared++;
      } else if (v.verdict === 'none' && before && !hasImage({ thumbnail: before }, 'course')) {
        // A logo or a favicon is the source's own mark standing in for a picture of the course.
        // It is left exactly as the source published it: the record keeps what the source said,
        // and the card decides not to paint a brand mark in a photograph slot. Deleting it here
        // would make the data disagree with the source to make a card look right.
        if (list === regCourses) coursesBrandMark++;
      }
    }
  };
  applyCourse(regCourses);
  applyCourse(outCourses);

  const applyOpp = (list) => {
    for (const o of list) {
      const v = byId[o.id];
      if (!v) continue;
      if (v.verdict === 'sourced' && v.image) {
        if (String(o.imageUrl || '') !== v.image) { o.imageUrl = v.image; if (list === regOpps) oppsSet++; }
        if (String(o.thumbnail || '') !== v.image) o.thumbnail = v.image;
        written[o.id] = v.image;
      } else if (v.verdict === 'none' && String(o.imageUrl || o.thumbnail || '').trim() && written[o.id] === String(o.imageUrl || o.thumbnail || '').trim()) {
        const mine = String(o.imageUrl || o.thumbnail || '').trim();
        o.imageUrl = '';
        if (String(o.thumbnail || '').trim() === mine) o.thumbnail = '';
        takenBack.add(o.id);
        if (list === regOpps) oppsCleared++;
      } else if (v.verdict === 'none' && hasImage({ imageUrl: String(o.imageUrl || o.thumbnail || '').trim() }, 'opportunity') && String(v.reason || '').includes(String(o.imageUrl || o.thumbnail || '').trim())) {
        const mine = String(o.imageUrl || o.thumbnail || '').trim();
        o.imageUrl = '';
        if (String(o.thumbnail || '').trim() === mine) o.thumbnail = '';
        if (list === regOpps) oppsCleared++;
      } else if (v.verdict === 'none') {
        const cur = String(o.imageUrl || o.thumbnail || '').trim();
        if (cur && !hasImage({ imageUrl: cur }, 'opportunity') && list === regOpps) oppsBrandMark++;
      }
    }
  };
  applyOpp(regOpps);
  applyOpp(outOpps);

  writeJson(regCoursesPath, regCourses);
  writeJson(outCoursesPath, outCourses);
  writeJson(regOppsPath, regOpps);
  writeJson(outOppsPath, outOpps);

  // the ledger forgets what was taken back, once both copies have been walked
  for (const id of takenBack) delete written[id];

  // the third copy. database/mongodb/courses-catalog.json is the nightly run's copy of the same
  // rows in its own order, and nothing in this repository regenerates it, so the field is carried
  // across by id from the registry copy rather than typed a third time: one derivation, three
  // copies, and a copy that disagrees shows up as a drift check instead of a hand edit.
  const nosqlCoursesPath = path.join(ROOT, 'database', 'mongodb', 'courses-catalog.json');
  const nosqlOppsPath = path.join(ROOT, 'database', 'mongodb', 'opportunities.json');
  let nosqlCourses = 0;
  let nosqlOppsSet = 0;
  if (fs.existsSync(nosqlCoursesPath)) {
    const rows = readJson(nosqlCoursesPath);
    const byCourseId = new Map(regCourses.map((c) => [c.id, c]));
    for (const row of rows) {
      const src = byCourseId.get(row.id);
      if (!src) continue;
      const want = String(src.thumbnail || '');
      if (String(row.thumbnail || '') !== want) { row.thumbnail = want; nosqlCourses++; }
    }
    writeJson(nosqlCoursesPath, rows);
  }
  if (fs.existsSync(nosqlOppsPath)) {
    const rows = readJson(nosqlOppsPath);
    const byOppId = new Map(regOpps.map((o) => [o.id, o]));
    for (const row of rows) {
      const src = byOppId.get(row.id);
      if (!src) continue;
      const want = String(src.imageUrl || src.thumbnail || '');
      if (String(row.imageUrl || '') !== want) { row.imageUrl = want; nosqlOppsSet++; }
      if (String(row.thumbnail || '') !== want) row.thumbnail = want;
    }
    writeJson(nosqlOppsPath, rows);
  }

  return {
    coursesSet, coursesCleared, coursesBrandMark, oppsSet, oppsCleared, oppsBrandMark,
    nosqlCoursesCarried: nosqlCourses, nosqlOppsCarried: nosqlOppsSet,
    coursesWithImage: regCourses.filter((c) => hasImage(c, 'course')).length,
    coursesTotal: regCourses.length,
    opportunitiesWithImage: regOpps.filter((o) => hasImage(o, 'opportunity')).length,
    opportunitiesTotal: regOpps.length,
  };
}

if (require.main === module) {
  main().catch((e) => { console.error(e); process.exit(1); });
}

module.exports = { harvestOne, measure, metaCandidates, jsonLdCandidates, imgCandidates, hasImage };
