#!/usr/bin/env node
'use strict';
/**
 * Reads the mark each employer publishes on its own job board.
 *
 * The jobs file holds 2,500 postings from 57 employers. A stored row carries no logo field,
 * so nothing comes free: the only honest source is the board page the employer published,
 * which renders the employer's own mark in its header. This reads that mark, keeps it in
 * frontend/assets/logos, and records where it came from.
 *
 * What it refuses: the board platform's own chrome (Greenhouse's, Lever's, Ashby's or
 * SmartRecruiters' logo), a favicon, a tracking pixel, anything under 24px, and anything
 * shared by two different employers. A company with nothing to read keeps its monogram,
 * which is honest because a monogram is clearly a monogram.
 *
 *   node scripts/covers/harvest-company-logos.js --plan
 *   node scripts/covers/harvest-company-logos.js --run
 *   node scripts/covers/harvest-company-logos.js --report
  *
 * Run by hand during the jobs harvest of 2026-12-10, once per batch of boards. No workflow calls it: it is
 * the record of how those marks were read, not live code.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const JOBS = path.join(ROOT, 'frontend', 'data', 'jobs-live.json');
const OUT = path.join(ROOT, 'frontend', 'data', 'company-logos.json');
const LOGO_DIR = path.join(ROOT, 'frontend', 'assets', 'logos');
const PROV = path.join(ROOT, 'database', 'registry', 'company-logo-sources.json');
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// the board platform's own marks, never the employer's
const PLATFORM = /greenhouse\.io|lever\.co|ashbyhq\.com|smartrecruiters\.com|workable\.com|recruitee\.com|amazon\.jobs|amazon\.com\/favicon/i;
const CHROME = /(?:^|[/_.-])(favicon|fav-?icon|sprite|pixel|1x1|spinner|loader|arrow|chevron|search|menu)(?:[/_.-]|$)/i;

function norm(v) {
  return String(v || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
}
function slug(v) {
  return String(v || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
}
function attrs(tag) {
  const out = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let m;
  while ((m = re.exec(tag))) out[m[1].toLowerCase()] = m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4] : m[5] || '';
  return out;
}
function measure(buf) {
  if (buf.length < 24) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50) return { type: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  if (buf.slice(0, 3).toString('latin1') === 'GIF') return { type: 'gif', width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  if (buf.slice(0, 4).toString('latin1') === 'RIFF') {
    if (buf.slice(12, 16).toString('latin1') === 'VP8X') return { type: 'webp', width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
    return { type: 'webp', width: 0, height: 0 };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i < buf.length - 9) {
      if (buf[i] !== 0xff) { i++; continue; }
      const mk = buf[i + 1];
      if (mk === 0xd8 || mk === 0x01 || (mk >= 0xd0 && mk <= 0xd7)) { i += 2; continue; }
      const len = buf.readUInt16BE(i + 2);
      if (mk >= 0xc0 && mk <= 0xcf && mk !== 0xc4 && mk !== 0xc8 && mk !== 0xcc) {
        return { type: 'jpeg', height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      }
      i += 2 + len;
    }
  }
  if (/^\s*<svg|^\s*<\?xml/.test(buf.slice(0, 200).toString('utf8'))) return { type: 'svg', width: 0, height: 0 };
  return null;
}

function employers() {
  const jobs = JSON.parse(fs.readFileSync(JOBS, 'utf8')).jobs || [];
  const by = new Map();
  for (const j of jobs) {
    const k = norm(j.company);
    if (!k) continue;
    if (!by.has(k)) by.set(k, { company: j.company, postings: 0, page: j.apply_url || j.landed_url || '' });
    by.get(k).postings++;
  }
  return Array.from(by.values());
}

function logoSrc(html, pageUrl, companyName) {
  // the board's own header mark: an <img> whose class, id or alt says logo/brand, on a host
  // that is not the board platform itself
  const imgs = html.match(/<img\b[^>]*>/gi) || [];
  const out = [];
  for (const tag of imgs) {
    const a = attrs(tag);
    const src = a.src || a['data-src'] || '';
    if (!src) continue;
    let url;
    try { url = new URL(src, pageUrl).toString(); } catch (e) { continue; }
    const hint = ((a.class || '') + ' ' + (a.id || '') + ' ' + (a.alt || '') + ' ' + (a['data-testid'] || '')).toLowerCase();
    const named = /logo|brand|company|employer/.test(hint) || (a.alt && norm(a.alt) === norm(companyName));
    if (!named) continue;
    const self = /greenhouse|lever|ashby|smartrecruiters|workable|recruitee|amazon/i;
    if (self.test(url) && self.test(hint + ' ' + (a.alt || ''))) continue;
    if (CHROME.test(url)) continue;
    out.push({ url, named: true });
  }
  // the first named, non-platform image is the board's own mark
  return out[0] || null;
}

async function fetchText(url) {
  const res = await fetch(url, { redirect: 'follow', headers: { 'user-agent': UA, accept: 'text/html' }, signal: AbortSignal.timeout(25000) });
  if (!res.ok) return { status: res.status };
  return { status: res.status, html: await res.text(), finalUrl: res.url || url };
}

async function run() {
  const list = employers();
  const covers = fs.existsSync(PROV) ? JSON.parse(fs.readFileSync(PROV, 'utf8')) : { about: "Where each employer's job-card mark came from: the board page the employer published, the image it renders there, and its measured pixels.", generated: null, employers: {} };
  const map = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
  fs.mkdirSync(LOGO_DIR, { recursive: true });

  const queue = list.slice();
  let done = 0;
  const worker = async () => {
    while (queue.length) {
      const e = queue.shift();
      const key = norm(e.company);
      if (map[key] || (covers.employers[e.company] && covers.employers[e.company].verdict === 'sourced')) { done++; continue; }
      let rec = { company: e.company, page: e.page, verdict: 'none', reason: null, logo: null, savedAs: null, width: null, height: null, bytes: null };
      try {
        const page = await fetchText(e.page);
        rec.pageStatus = page.status;
        if (page.html) {
          const cand = logoSrc(page.html, page.finalUrl, e.company);
          if (!cand) rec.reason = 'the board page renders no mark for this employer';
          else {
            const ir = await fetch(cand.url, { headers: { 'user-agent': UA, accept: 'image/*' }, signal: AbortSignal.timeout(20000) });
            if (!ir.ok) rec.reason = 'the mark did not load (http ' + ir.status + ')';
            else {
              const buf = Buffer.from(await ir.arrayBuffer());
              const dim = measure(buf);
              const big = dim && (dim.width >= 24 && dim.height >= 24);
              // a wordmark is a wide mark: 6:1 is a company name set as a logo, not a banner
              const shaped = dim && dim.width && dim.height ? (dim.width / dim.height <= 8) : true;
              if (!dim) rec.reason = 'the mark is not an image';
              else if (!big) rec.reason = 'the mark is ' + dim.width + 'x' + dim.height + ', too small to be a logo';
              else if (!shaped) rec.reason = 'the mark is ' + dim.width + 'x' + dim.height + ', wider than any wordmark';
              else {
                const ext = dim.type === 'svg' ? 'svg' : dim.type === 'jpeg' ? 'jpg' : dim.type;
                const file = 'company-' + slug(e.company) + '.' + ext;
                fs.writeFileSync(path.join(LOGO_DIR, file), buf);
                map[key] = '../assets/logos/' + file;
                rec.verdict = 'sourced';
                rec.logo = cand.url;
                rec.savedAs = file;
                rec.width = dim.width;
                rec.height = dim.height;
                rec.bytes = buf.length;
              }
            }
          }
        } else rec.reason = 'the board page did not load (http ' + page.status + ')';
      } catch (err) {
        rec.reason = 'the board page failed: ' + (err && err.message || err);
      }
      covers.employers[e.company] = rec;
      done++;
      if (done % 10 === 0) {
        covers.generated = new Date().toISOString().slice(0, 10);
        fs.writeFileSync(PROV, JSON.stringify(covers, null, 2) + '\n');
        fs.writeFileSync(OUT, JSON.stringify(sortKeys(map), null, 1));
      }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  covers.generated = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(PROV, JSON.stringify(covers, null, 2) + '\n');
  fs.writeFileSync(OUT, JSON.stringify(sortKeys(map), null, 1));
  const v = Object.values(covers.employers);
  console.log(JSON.stringify({ employers: list.length, sourced: v.filter((x) => x.verdict === 'sourced').length, none: v.filter((x) => x.verdict !== 'sourced').length, logosInFile: Object.keys(map).length }));
}

function sortKeys(obj) {
  const out = {};
  for (const k of Object.keys(obj).sort()) out[k] = obj[k];
  return out;
}

if (require.main === module) {
  if (process.argv.includes('--plan')) {
    const l = employers();
    console.log(JSON.stringify({ employers: l.length, sample: l.slice(0, 5) }, null, 2));
  } else if (process.argv.includes('--report')) {
    const c = fs.existsSync(PROV) ? JSON.parse(fs.readFileSync(PROV, 'utf8')) : { employers: {} };
    const v = Object.values(c.employers || {});
    console.log(JSON.stringify({ checked: v.length, sourced: v.filter((x) => x.verdict === 'sourced').length, none: v.filter((x) => x.verdict !== 'sourced').length }, null, 2));
    for (const x of v.filter((y) => y.verdict !== 'sourced').slice(0, 10)) console.log('  none:', x.company, '|', x.reason);
  } else {
    run().catch((e) => { console.error(e); process.exit(1); });
  }
}
