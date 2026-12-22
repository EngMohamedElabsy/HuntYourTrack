#!/usr/bin/env node
'use strict';
/*
 * Are the catalogue's own fields what their pages say?
 *
 * Every row in the catalogue was written by a fetch, and nothing has ever read a page again to
 * check the row it produced. This measures that, on a sample, so the answer is a rate with a
 * method behind it rather than an impression.
 *
 * The sample is drawn with a fixed seed, stratified by platform and then by provider size, so a
 * platform holding most of the catalogue cannot swamp the answer: 160 Coursera, 60 MIT
 * OpenCourseWare, 40 OpenLearn, 40 edX, 40 rows with no platform, and 60 across the other
 * platforms, each half from providers with 20 or more courses and half from smaller ones.
 *
 * Three fields are compared: the title, the provider name and the description. They are compared
 * forgivingly - a title matches when one contains the other or their words overlap by 80%, a
 * description when its first sentences overlap the page's by 60% - because the page and the row
 * are not required to be character-identical, only to be about the same course.
 *
 * TWO FIELDS ARE NOT MEASURED, on purpose:
 *
 *   language   The page's <html lang> is the site's interface language, not the course's. In the
 *              400-row run of 22 December 2026 it disagreed with 34 rows and 20 of those were
 *              Coursera rows whose page declares English for a Spanish, Portuguese or Japanese
 *              course. Scoring it would report the detector's fault as the catalogue's.
 *   isFree     The marker a page uses for "free" is not one marker. All 60 rows carrying the flag
 *              in that run were MIT OpenCourseWare and Cisco, whose pages are open courseware
 *              rather than "enroll for free" pages, so a marker search scored 60 of 60 wrong.
 *              Until there is a marker per platform, the field is not checked.
 *
 * A refusal is a category of its own, not a failure: OpenLearn and FutureLearn answer 403 to a
 * script on every row, and that is a property of those sites, not a fault in the row.
 *
 *   node scripts/ci/course-reread-sample.js                 # fetch the sample and print the rates
 *   node scripts/ci/course-reread-sample.js --out /tmp/x.json
 *   node scripts/ci/course-reread-sample.js --seed 7 --sample 200
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

const ROOT = path.resolve(__dirname, '..', '..');
const CATALOGUE = path.join(ROOT, 'frontend', 'data', 'courses-catalog.json');
const SEED = 20261222;
const SAMPLE = 400;
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

/** the strata, by platform group, and how many rows each contributes */
const TARGET = { coursera: 160, mit: 60, openlearn: 40, edx: 40, noplatform: 40, other: 60 };

/** mulberry32: a small seeded generator, so the same seed draws the same sample anywhere */
function generator(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function groupOf(row) {
  const platform = String(row.platform || '(none)');
  if (platform === 'Coursera') return 'coursera';
  if (platform === 'MIT OpenCourseWare') return 'mit';
  if (platform === 'OpenLearn') return 'openlearn';
  if (platform.indexOf('edX') === 0) return 'edx';
  if (platform === '(none)') return 'noplatform';
  return 'other';
}

/** the sample: TARGET rows per group, half from big providers and half from small ones */
function draw(rows, seed, size) {
  const next = generator(seed);
  const providerSize = new Map();
  rows.forEach((row) => {
    const name = String(row.provider || '');
    providerSize.set(name, (providerSize.get(name) || 0) + 1);
  });
  const buckets = new Map();
  rows.forEach((row) => {
    const key = groupOf(row) + ':' + (providerSize.get(String(row.provider || '')) >= 20 ? 'big' : 'small');
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(row);
  });
  const shuffle = (list) => {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(next() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  const out = [];
  Object.keys(TARGET).forEach((group) => {
    const want = Math.round(TARGET[group] * (size / SAMPLE));
    const big = shuffle(buckets.get(group + ':big') || []);
    const small = shuffle(buckets.get(group + ':small') || []);
    const fromBig = Math.min(big.length, Math.floor(want / 2));
    const fromSmall = Math.min(small.length, want - fromBig);
    out.push(...big.slice(0, fromBig), ...small.slice(0, fromSmall));
    if (fromBig + fromSmall < want) {
      out.push(...big.slice(fromBig, fromBig + (want - fromBig - fromSmall)));
    }
  });
  return out;
}

function fetchPage(url, timeoutMs = 15000) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (value) => {
      if (!settled) {
        settled = true;
        resolve(value);
      }
    };
    let parsed;
    try {
      parsed = new URL(url);
    } catch (err) {
      done({ status: 'invalid', body: '' });
      return;
    }
    const client = parsed.protocol === 'http:' ? http : https;
    const req = client.get(parsed, { headers: { 'user-agent': UA, accept: 'text/html' }, timeout: timeoutMs }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        fetchPage(new URL(res.headers.location, parsed).toString(), timeoutMs).then(done);
        return;
      }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        // 1.5MB: a Coursera course page is about 950KB, and the partner name sits past the
        // first 200KB - capping there scored 69 of 160 Coursera rows as 'provider not on page'.
        if (body.length < 1500000) body += chunk;
      });
      res.on('end', () => done({ status: res.statusCode === 200 ? 'read' : 'refused', code: res.statusCode, body }));
    });
    req.on('timeout', () => {
      req.destroy();
      done({ status: 'unreachable', body: '' });
    });
    req.on('error', () => done({ status: 'unreachable', body: '' }));
  });
}

const decode = (value) => String(value || '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/\s+/g, ' ')
  .trim();

const words = (value) => new Set(decode(value).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean));

function overlap(a, b) {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 0;
  let shared = 0;
  A.forEach((word) => {
    if (B.has(word)) shared += 1;
  });
  return shared / Math.min(A.size, B.size);
}

function meta(body, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const forward = new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]*content=["']([^"']*)`, 'i');
  const backward = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${escaped}["']`, 'i');
  const hit = body.match(forward) || body.match(backward);
  return hit ? decode(hit[1]) : '';
}

function pageTitle(body) {
  const og = meta(body, 'og:title');
  if (og) return og;
  const hit = body.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return hit ? decode(hit[1]) : '';
}

/** Wilson interval, so a rate carries the uncertainty its sample size earns */
function wilson(bad, total) {
  if (!total) return [0, 0];
  const p = bad / total;
  const z = 1.96;
  const denominator = 1 + (z * z) / total;
  const centre = (p + (z * z) / (2 * total)) / denominator;
  const margin = (z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total))) / denominator;
  return [Math.max(0, centre - margin) * 100, Math.min(1, centre + margin) * 100];
}

async function main(argv) {
  const args = { out: '', seed: SEED, sample: SAMPLE, concurrency: 8 };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--out') args.out = argv[i + 1];
    if (argv[i] === '--seed') args.seed = Number(argv[i + 1]);
    if (argv[i] === '--sample') args.sample = Number(argv[i + 1]);
    if (argv[i] === '--concurrency') args.concurrency = Number(argv[i + 1]);
  }
  const catalogue = JSON.parse(fs.readFileSync(CATALOGUE, 'utf8'));
  const rows = Array.isArray(catalogue) ? catalogue : catalogue.courses || [];
  const sample = draw(rows, args.seed, args.sample).filter((row) => row.enrollmentUrl);
  console.log(`[reread] ${sample.length} rows drawn with seed ${args.seed} from ${rows.length}`);

  const results = [];
  let cursor = 0;
  const worker = async () => {
    while (cursor < sample.length) {
      const row = sample[cursor];
      cursor += 1;
      const page = await fetchPage(String(row.enrollmentUrl));
      const record = { id: row.id, platform: row.platform, provider: row.provider, status: page.status, code: page.code || null };
      if (page.status === 'read') {
        const title = pageTitle(page.body);
        const description = meta(page.body, 'description') || meta(page.body, 'og:description');
        record.titleMatch = Boolean(title) && (overlap(title, row.title) >= 0.8
          || decode(title).toLowerCase().indexOf(decode(row.title).toLowerCase()) !== -1
          || decode(row.title).toLowerCase().indexOf(decode(title).toLowerCase()) !== -1);
        record.descriptionMatch = Boolean(description) && (overlap(description, String(row.description || '').slice(0, 300)) >= 0.6
          || decode(description).toLowerCase().indexOf(decode(String(row.description || '').slice(0, 60)).toLowerCase()) !== -1);
        record.providerMatch = String(row.provider || '')
          ? decode(page.body).toLowerCase().indexOf(decode(row.provider).toLowerCase()) !== -1
          : null;
      }
      results.push(record);
      if (results.length % 50 === 0) console.log(`[reread] ${results.length} of ${sample.length}`);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, args.concurrency) }, worker));

  const byStatus = results.reduce((acc, r) => {
    acc[r.status] = (acc[r.status] || 0) + 1;
    return acc;
  }, {});
  const read = results.filter((r) => r.status === 'read');
  const fields = ['titleMatch', 'descriptionMatch', 'providerMatch'];
  const rates = {};
  fields.forEach((field) => {
    const scored = read.filter((r) => r[field] !== null && r[field] !== undefined);
    const bad = scored.filter((r) => r[field] === false).length;
    const [low, high] = wilson(bad, scored.length);
    rates[field] = { mismatched: bad, scored: scored.length, rate: scored.length ? Number(((bad / scored.length) * 100).toFixed(1)) : null, low: Number(low.toFixed(1)), high: Number(high.toFixed(1)) };
  });
  const anyBad = read.filter((r) => fields.some((f) => r[f] === false)).length;
  const [low, high] = wilson(anyBad, read.length);
  rates.any = { mismatched: anyBad, scored: read.length, rate: Number(((anyBad / read.length) * 100).toFixed(1)), low: Number(low.toFixed(1)), high: Number(high.toFixed(1)) };

  console.log(`[reread] readable ${byStatus.read || 0} of ${results.length}; refusals ${byStatus.refused || 0}, unreachable ${byStatus.unreachable || 0}, invalid ${byStatus.invalid || 0}`);
  fields.concat(['any']).forEach((field) => {
    const r = rates[field];
    console.log(`[reread] ${field}: ${r.mismatched} of ${r.scored} mismatched (${r.rate}%, 95% CI ${r.low}-${r.high}%)`);
  });
  const byPlatform = {};
  read.forEach((r) => {
    const key = String(r.platform || '(none)');
    byPlatform[key] = byPlatform[key] || { read: 0, title: 0, description: 0 };
    byPlatform[key].read += 1;
    if (r.titleMatch === false) byPlatform[key].title += 1;
    if (r.descriptionMatch === false) byPlatform[key].description += 1;
  });
  Object.keys(byPlatform).sort((a, b) => byPlatform[b].read - byPlatform[a].read).slice(0, 8).forEach((key) => {
    const p = byPlatform[key];
    console.log(`[reread] ${key}: title ${p.title}/${p.read}, description ${p.description}/${p.read}`);
  });

  const report = { generated: new Date().toISOString(), seed: args.seed, drawn: sample.length, status: byStatus, rates, byPlatform, results };
  if (args.out) {
    fs.writeFileSync(args.out, JSON.stringify(report, null, 2) + '\n');
    console.log(`[reread] wrote ${args.out}`);
  }
  return report;
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((err) => {
    console.error('[reread] failed:', err.message);
    process.exit(1);
  });
}

module.exports = { draw, groupOf, overlap, wilson, TARGET };
