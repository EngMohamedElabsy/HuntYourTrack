#!/usr/bin/env node
/*
 * What a hand-added row's link actually does, and what the row is allowed to say about it.
 *
 * The 457 hand-added rows were typed in on 2026-12-08 and their verification records the HTTP
 * status of the link, not where the request landed. That is how 83 rows came to print "the link was
 * checked on 2026-12-08" while the page that answered was maharatech's sign-in screen, and how nine
 * rows kept a status of 0 beside a note claiming 200. A 200 is not a check: a sign-in wall and a
 * hosting error page both answer 200 or 403 while telling a visitor nothing about the course.
 *
 * So the verdict is decided by where the request landed, and by whether the row's own title is on
 * the page it landed on. Four states, and each one has a sentence the details page can print:
 *
 *   course   the row's page was reached: 2xx, not a sign-in path, the row's title words are on it
 *   sign_in  the request landed on a login/register/auth path, or a page that titles itself "Log in"
 *   listing  2xx and not a sign-in, but the title is absent or several rows share the URL
 *   dead     no answer, an error status, or a hosting error page ("Something's wrong here")
 *
 * Run it with no arguments to re-check every row and rewrite data/manual-postings.json:
 *
 *   node scripts/ci/manual-link-health.js
 *
 * verification.previous keeps the record that was there before, because that record is the only
 * account of what was true on 8 December and overwriting it would destroy the evidence.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

const ROOT = path.resolve(__dirname, '..', '..');
const FILE = path.join(ROOT, 'frontend', 'data', 'manual-postings.json');
const RECORD = path.join(ROOT, 'database', 'registry', 'manual-link-health.json');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36';
const SIGN_IN_PATH = /(?:^|\/)(?:login|log-in|signin|sign-in|register|signup|sign-up|auth|sso|account\/login)(?:\/|$|\?|\.php)/i;
const SIGN_IN_TITLE = /(?:log ?in|sign ?in|تسجيل الدخول)/i;
const HOSTING_ERROR = /(?:something'?s wrong here|contact your hosting provider|site can'?t be reached|this page isn'?t working|service temporarily unavailable)/i;
/* A refusal is not a dead course. A WAF, a rate limit or a datacentre block answers 403/429/503 with
   a challenge page, and marking 339 real MaharaTech courses dead on the night we were refused would
   put confident prose on the site about links that answer fine for a person in a browser. So a
   refusal is counted apart from a dead link, and a pass that is mostly refusals for one host writes
   nothing (see the mass-dead guard in main). */
const REFUSAL_STATUS = new Set([401, 403, 429, 451, 503]);
const REFUSAL_TEXT = /(?:access denied|attention required|just a moment|checking your browser|request blocked|too many requests|rate limit|forbidden|captcha|verify you are human|cloudflare)/i;
const looksRefused = (status, text, pageTitle) => REFUSAL_STATUS.has(Number(status))
  && !HOSTING_ERROR.test(String(text || '').slice(0, 4000))
  && (REFUSAL_TEXT.test(String(text || '').slice(0, 4000)) || REFUSAL_TEXT.test(String(pageTitle || '')) || String(text || '').length < 400);

const norm = (s) => String(s || '').replace(/[\u2018\u2019\u201c\u201d]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

/* One page, one verdict. Exported so a test can drive it with a fixture instead of the network. */
function classifyPage(page, row, sharedUrlCount) {
  const status = Number(page && page.status);
  const finalUrl = String((page && page.finalUrl) || '');
  const text = norm(page && page.text);
  const pageTitle = norm(page && page.pageTitle);
  if (!status || status >= 400) return 'dead';
  if (HOSTING_ERROR.test(text.slice(0, 4000))) return 'dead';
  if (SIGN_IN_PATH.test(finalUrl.replace(/^https?:\/\//i, '')) || SIGN_IN_TITLE.test(pageTitle)) return 'sign_in';
  const key = norm(row && row.title).slice(0, 38);
  if (key && text.includes(key)) return 'course';
  if (Number(sharedUrlCount) > 1) return 'listing';
  return 'listing';
}

function request(url) {
  return new Promise((resolve) => {
    let req;
    const done = (page) => resolve(page);
    try {
      const mod = /^http:/i.test(url) ? http : https;
      req = mod.get(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en,ar' } }, (res) => {
        const chunks = [];
        let size = 0;
        res.on('data', (c) => {
          if (size < 250000) { chunks.push(c); size += c.length; }
        });
        res.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf8');
          const t = body.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
          const m = t.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
          done({
            status: res.statusCode,
            finalUrl: res.responseUrl || url,
            pageTitle: m ? m[1].replace(/\s+/g, ' ').trim() : '',
            text: t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '),
          });
        });
      });
      req.setTimeout(20000, () => { req.destroy(); done({ status: 0, finalUrl: url, pageTitle: '', text: '' }); });
      req.on('error', () => done({ status: 0, finalUrl: url, pageTitle: '', text: '' }));
    } catch (e) {
      done({ status: 0, finalUrl: url, pageTitle: '', text: '' });
    }
  });
}

async function main() {
  const doc = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const rows = doc.rows || [];
  const cacheArg = process.argv.find((a) => a.startsWith('--cache='));
  const cache = cacheArg ? JSON.parse(fs.readFileSync(cacheArg.slice('--cache='.length), 'utf8')) : null;
  const counts = {};
  for (const r of rows) counts[r.enrollmentUrl] = (counts[r.enrollmentUrl] || 0) + 1;
  const today = new Date().toISOString().slice(0, 10);
  const urls = [...new Set(rows.map((r) => r.enrollmentUrl).filter(Boolean))];
  const pages = new Map();
  for (const u of urls) {
    if (cache && cache[u]) {
      pages.set(u, { status: cache[u].status, finalUrl: cache[u].final, pageTitle: cache[u].pageTitle, text: cache[u].text });
    } else if (!cache) {
      pages.set(u, await request(u));
    }
  }

  /* The mass-dead guard. A provider that dies takes weeks to die; a provider that refuses us does it
     in one night. So a host whose refused rows in this pass exceed a quarter of its own rows, or 20
     rows, whichever is smaller, is treated as a suspected block: the pass writes nothing, keeps the
     verdicts it found last time, records what it saw, and fails loudly. A genuine death is
     confirmed by the next pass agreeing, which is what a block does not do. */
  const perHost = new Map();
  for (const row of rows) {
    const page = pages.get(row.enrollmentUrl);
    if (!page) continue;
    let host = '';
    try { host = new URL(row.enrollmentUrl).hostname.replace(/^www\./, ''); } catch (e) { host = ''; }
    const h = perHost.get(host) || { rows: 0, refused: 0, dead: 0 };
    h.rows += 1;
    if (looksRefused(page.status, page.text, page.pageTitle)) h.refused += 1;
    if (classifyPage(page, row, counts[row.enrollmentUrl]) === 'dead') h.dead += 1;
    perHost.set(host, h);
  }
  const suspected = [];
  for (const [host, h] of perHost) {
    const limit = Math.min(Math.floor(h.rows * 0.25), 20);
    if (h.refused > limit) suspected.push({ host, refused: h.refused, dead: h.dead, rows: h.rows, limit });
  }

  const tally = { course: 0, listing: 0, sign_in: 0, dead: 0 };
  for (const row of rows) {
    const page = pages.get(row.enrollmentUrl);
    if (!page) continue;
    tally[classifyPage(page, row, counts[row.enrollmentUrl])] += 1;
  }

  const record = {
    generated: today,
    rows: rows.length,
    counts: tally,
    byProvider: {},
    refused: Object.fromEntries([...perHost].filter(([, h]) => h.refused).map(([host, h]) => [host, h.refused])),
    note: 'What each hand-added row\'s link did when it was last checked, decided by where the request landed rather than by the status code: course (the row\'s title is on the page), sign_in (a login or register page answered), listing (a catalogue entry holding several courses), dead (no answer, an error status, or the site\'s own error page). Written by scripts/ci/manual-link-health.js. A later pass rewrites the rows and this file, so a row moving between states shows up as a diff here rather than as a surprise.',
  };

  if (suspected.length) {
    record.suspectedBlock = suspected;
    /* the counts in the record stay the ones the rows carry: this pass found nothing it is willing
       to write, so it must not report a tally either */
    record.counts = rows.reduce((acc, r) => {
      const v = (r.verification && r.verification.verdict) || 'unchecked';
      acc[v] = (acc[v] || 0) + 1;
      return acc;
    }, {});
    fs.writeFileSync(RECORD, JSON.stringify(record, null, 2) + '\n');
    for (const s2 of suspected) {
      console.error(`SUSPECTED-BLOCK ${s2.host}: ${s2.refused} of ${s2.rows} rows were refused in this pass (limit ${s2.limit}). Verdicts were NOT rewritten.`);
    }
    console.error('The pass wrote nothing. If the next pass agrees, the provider is down and the verdicts should be rewritten then.');
    process.exit(1);
  }

  for (const row of rows) {
    const page = pages.get(row.enrollmentUrl);
    if (!page) continue;
    const verdict = classifyPage(page, row, counts[row.enrollmentUrl]);
    /* The record kept beside the new one is the ORIGINAL, not the last pass: re-running must not
       nest previous inside previous, and the 8 December record is the evidence of how the row came
       to be in the state it is in. So a row that already carries a previous keeps that one. */
    const current = row.verification && typeof row.verification === 'object' ? row.verification : null;
    const previous = current ? (current.previous || current) : null;
    row.verification = {
      checkedAt: today,
      status: page.status,
      finalUrl: page.finalUrl || row.enrollmentUrl,
      verdict,
      note: verdict === 'dead'
        ? 'the link did not answer on ' + today + (page.status ? ' (HTTP ' + page.status + ')' : '')
        : verdict === 'sign_in'
          ? 'the request landed on a sign-in page, so the course page itself was not reached'
          : verdict === 'listing'
            ? 'the request landed on a catalogue entry that lists several courses'
            : 'the request reached the course page and the row\'s title is on it',
      ...(previous ? { previous } : {}),
    };
  }
  for (const row of rows) {
    const p = row.provider || 'unrecorded';
    record.byProvider[p] = record.byProvider[p] || {};
    const v = (row.verification && row.verification.verdict) || 'unchecked';
    record.byProvider[p][v] = (record.byProvider[p][v] || 0) + 1;
  }
  record.rows_by_verdict = {};
  for (const v of ['dead', 'sign_in', 'listing']) {
    record.rows_by_verdict[v] = rows.filter((r) => (r.verification && r.verification.verdict) === v).map((r) => r.id).sort();
  }
  fs.writeFileSync(FILE, JSON.stringify(doc, null, 2) + '\n');
  fs.writeFileSync(RECORD, JSON.stringify(record, null, 2) + '\n');
  console.log('manual link health: ' + JSON.stringify(tally) + ' of ' + rows.length + ' rows');
}

module.exports = { classifyPage, looksRefused };

if (require.main === module) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
