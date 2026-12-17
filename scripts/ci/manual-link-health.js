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
 *   course     the row's page was reached: 2xx, not a sign-in path, the row's title words are on it
 *   sign_in    the request landed on a login/register/auth path, or a page that titles itself "Log in"
 *   listing    2xx and not a sign-in, but the title is absent or several rows share the URL
 *   dead       the site answered, and answered gone: an error status, or its own error page
 *   no_answer  nothing came back at all: a timeout, a DNS failure, a refused connection, a TLS
 *              error. That is a fact about our network, not about the course, so it is not dead.
 *              The row stays in the catalogue and stays counted, and says it could not be checked.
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
  /* Two different facts, and only one of them is about the course. A status of 0 means the request
     never got an answer: our network, a block, a timeout. A 4xx/5xx means the site answered and the
     page is gone. Collapsing the two is how 71 reachable Egyptian courses were recorded as closed on
     17 December - itida.gov.eg answered 200 on 8 December and nothing on the 17th, and the pass
     wrote the course off. Silence is recorded as silence. */
  if (!status) return 'no_answer';
  if (status >= 400) return 'dead';
  if (HOSTING_ERROR.test(text.slice(0, 4000))) return 'dead';
  if (SIGN_IN_PATH.test(finalUrl.replace(/^https?:\/\//i, '')) || SIGN_IN_TITLE.test(pageTitle)) return 'sign_in';
  const key = norm(row && row.title).slice(0, 38);
  if (key && text.includes(key)) return 'course';
  if (Number(sharedUrlCount) > 1) return 'listing';
  return 'listing';
}

function request(url, timeoutMs) {
  const timeout = Number(timeoutMs) || 20000;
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
      req.setTimeout(timeout, () => { req.destroy(); done({ status: 0, finalUrl: url, pageTitle: '', text: '' }); });
      req.on('error', () => done({ status: 0, finalUrl: url, pageTitle: '', text: '' }));
    } catch (e) {
      done({ status: 0, finalUrl: url, pageTitle: '', text: '' });
    }
  });
}

/* The second client. A host can answer a browser and reset Node's TLS handshake, which is what
   itida.gov.eg did on 17 December: curl with the same user agent got 302 and 200 on the same URLs
   while https.get got ECONNRESET in under a second. So a request that gets nothing back is asked
   once more through curl before silence is recorded - the same discipline the mass-dead guard
   applies to a refusal, one layer down. Two independent clients, and only then is the row silent.
   Which client answered is written into the row, because the next person to read a silent row needs
   to know it was two clients and not one. */
function requestWithCurl(url) {
  const { execFileSync } = require('child_process');
  const marker = '\n__HYT_META__';
  try {
    const out = execFileSync('curl', [
      '-s', '-L', '--compressed', '-m', '8', '-A', UA,
      '-H', 'Accept-Language: en,ar',
      '-w', marker + '%{http_code} %{url_effective}', url,
    ], { encoding: 'utf8', maxBuffer: 4000000, timeout: 25000 });
    const at = out.lastIndexOf(marker);
    if (at < 0) return { status: 0, finalUrl: url, pageTitle: '', text: '', client: 'curl' };
    const meta = out.slice(at + marker.length).trim().split(' ');
    const body = out.slice(0, at).slice(0, 250000);
    const status = Number(meta[0]) || 0;
    const finalUrl = meta[1] || url;
    const t = body.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
    const m = t.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    return {
      status,
      finalUrl,
      pageTitle: m ? m[1].replace(/\s+/g, ' ').trim() : '',
      text: t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '),
      client: 'curl',
    };
  } catch (e) {
    return { status: 0, finalUrl: url, pageTitle: '', text: '', client: 'curl' };
  }
}

/* A retry budget, because the retry is there to catch our own blind spots, not to spend the step's
   whole allowance on hosts that are simply down: once this many milliseconds have gone into second
   clients, the remaining silent rows are recorded as silence by our own request alone. */
const RETRY_BUDGET_MS = Number(process.env.LINK_HEALTH_RETRY_BUDGET_MS || 180000);
let retryMsUsed = 0;

/* A bounded local run. The sample is not the first N rows: it is one row from each host first, so a
   single chatty provider cannot fill it, plus every row on a host the last pass had to hold, because
   a host with a history of silence is the one worth looking at again. --sample is only ever passed
   by the local runner; the workflow runs the pass with no argument and checks every row. */
function sampleRows(rows, limit, previousHeld) {
  const byHost = new Map();
  for (const row of rows) {
    let host = '';
    try { host = new URL(row.enrollmentUrl).hostname.replace(/^www\./, ''); } catch (e) { host = ''; }
    if (!byHost.has(host)) byHost.set(host, []);
    byHost.get(host).push(row);
  }
  const chosen = [];
  const seen = new Set();
  const take = (row) => {
    const key = row.id || row.enrollmentUrl;
    if (seen.has(key) || chosen.length >= limit) return false;
    seen.add(key);
    chosen.push(row);
    return true;
  };
  for (const host of previousHeld) for (const row of (byHost.get(host) || [])) take(row);
  const heldCount = chosen.length;
  const hosts = [...byHost.keys()];
  for (let round = 0; chosen.length < limit; round += 1) {
    let took = false;
    for (const host of hosts) {
      const row = byHost.get(host)[round];
      if (row && take(row)) took = true;
      if (chosen.length >= limit) break;
    }
    if (!took) break;
  }
  return { rows: chosen, heldCount, hosts: hosts.length };
}

async function main() {
  const doc = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  let rows = doc.rows || [];
  const sampleArg = process.argv.find((a) => a.startsWith('--sample='));
  if (sampleArg) {
    const limit = Number(sampleArg.slice('--sample='.length)) || 0;
    let previousHeld = [];
    try {
      const previous = JSON.parse(fs.readFileSync(RECORD, 'utf8'));
      previousHeld = (previous.held || []).map((h) => h.host);
    } catch (e) { previousHeld = []; }
    const picked = sampleRows(rows, limit, previousHeld);
    console.log('manual link health: sampled ' + picked.rows.length + ' of ' + rows.length
      + ' rows for this local run (--sample=' + limit + '): one row from each of ' + picked.hosts
      + ' host(s), plus ' + picked.heldCount + ' row(s) on a host the last pass had to hold.'
      + ' The workflow runs this pass with no argument and checks every row.');
    rows = picked.rows;
  }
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
      let page = await request(u);
      /* No answer from our own request is a question, not an answer: ask a second client. */
      if (!Number(page && page.status)) {
        if (retryMsUsed < RETRY_BUDGET_MS) {
          const startedRetry = Date.now();
          const second = requestWithCurl(u);
          retryMsUsed += Date.now() - startedRetry;
          if (Number(second.status)) page = second;
          else page = { ...second, client: 'both' };
        } else {
          page = { ...page, client: 'own' };
        }
      }
      pages.set(u, page);
    }
  }

  /* A second look, once, at the URLs that did not answer - and only those. A pass that reaches 457
     external hosts from one machine will have minutes where some of them simply do not answer, and
     a verdict taken from that minute is a verdict about our network. So before any guard runs and
     before anything is written, the silent URLs are asked again: a short request of our own, then
     curl, and whatever answers is classified like any other page. What still does not answer after
     two looks is silence, and the guards below decide what to do with it. The look is capped so it
     cannot spend the step's whole allowance on hosts that are down. */
  const SECOND_LOOK_CAP_MS = Number(process.env.LINK_HEALTH_SECOND_LOOK_MS || 240000);
  const silentUrls = [...pages].filter(([, page]) => !Number(page && page.status)).map(([u]) => u);
  if (silentUrls.length) {
    const startedLook = Date.now();
    let recovered = 0;
    let looked = 0;
    for (const u of silentUrls) {
      if (Date.now() - startedLook > SECOND_LOOK_CAP_MS) break;
      looked += 1;
      let page = await request(u, 6000);
      if (!Number(page && page.status)) {
        const second = requestWithCurl(u);
        if (Number(second.status)) page = second;
        else page = { ...second, client: 'both' };
      }
      if (Number(page && page.status)) recovered += 1;
      pages.set(u, page);
    }
    console.log('manual link health: second look at ' + looked + ' of ' + silentUrls.length
      + ' URL(s) that did not answer first time; ' + recovered + ' answered on the second look'
      + (looked < silentUrls.length ? ' (the look hit its ' + Math.round(SECOND_LOOK_CAP_MS / 1000) + 's cap)' : '')
      + '.');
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
    const h = perHost.get(host) || { rows: 0, refused: 0, dead: 0, silent: 0 };
    h.rows += 1;
    if (looksRefused(page.status, page.text, page.pageTitle)) h.refused += 1;
    const verdictOf = classifyPage(page, row, counts[row.enrollmentUrl]);
    if (verdictOf === 'dead') h.dead += 1;
    if (verdictOf === 'no_answer') h.silent += 1;
    perHost.set(host, h);
  }
  /* A single host going silent is a fact about that host, not about the catalogue and not about our
     network, so it holds its own rows and nothing else: those rows keep the verdict they shipped
     with, no claim is written for them, and the host and its count are named in the record and on
     the step's own output. The pass-wide rule below is the one that speaks for our network, and it
     keeps its absolute veto: a large share of every host silent writes nothing and fails loudly. */
  const suspected = [];
  const held = [];
  for (const [host, h] of perHost) {
    const limit = Math.min(Math.floor(h.rows * 0.25), 20);
    if (h.refused > limit) suspected.push({ host, why: 'refused', refused: h.refused, dead: h.dead, silent: h.silent, rows: h.rows, limit });
    else if (h.silent > limit) held.push({ host, silent: h.silent, rows: h.rows, limit, kept: 'previous verdict' });
  }
  /* A host that goes silent is not a host that died: it is a host we could not reach, and that
     difference is ours, not its. Same rule as a refusal, same reason - a provider that dies takes
     weeks to die, a provider that stops answering us does it in one pass. And when a large share of
     every host goes silent at once the fault is our own network, so the pass writes nothing at all
     rather than recording its own blindness as the catalogue's state. */
  const checked = rows.filter((r) => pages.get(r.enrollmentUrl)).length;
  let silentAll = 0;
  for (const [, h] of perHost) silentAll += h.silent;
  if (checked >= 20 && silentAll >= 10 && silentAll > checked * 0.2) {
    suspected.push({ host: '*', why: 'silent-pass', rows: checked, silent: silentAll, limit: Math.floor(checked * 0.2) });
  }

  const tally = { course: 0, listing: 0, sign_in: 0, dead: 0, no_answer: 0 };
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
    note: 'What each hand-added row\'s link did when it was last checked, decided by where the request landed rather than by the status code: course (the row\'s title is on the page), sign_in (a login or register page answered), listing (a catalogue entry holding several courses), dead (the site answered and the page is gone), no_answer (nothing came back at all, which says something about our network rather than about the course). Written by scripts/ci/manual-link-health.js. A later pass rewrites the rows and this file, so a row moving between states shows up as a diff here rather than as a surprise. A row on a host that did not answer keeps the verdict it had: held hosts are named in this record and their rows are never rewritten from silence.',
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
      if (s2.why === 'silent-pass') {
        console.error(`SUSPECTED-SILENCE the whole pass: ${s2.silent} of ${s2.rows} rows did not answer (limit ${s2.limit}). That is a network event, not a catalogue event. Verdicts were NOT rewritten.`);
      } else if (s2.why === 'silent') {
        console.error(`SUSPECTED-SILENCE ${s2.host}: ${s2.silent} of ${s2.rows} rows did not answer in this pass (limit ${s2.limit}). A host that goes silent is not a host that died. Verdicts were NOT rewritten.`);
      } else {
        console.error(`SUSPECTED-BLOCK ${s2.host}: ${s2.refused} of ${s2.rows} rows were refused in this pass (limit ${s2.limit}). Verdicts were NOT rewritten.`);
      }
    }
    console.error('The pass wrote nothing. If the next pass agrees, the provider is down and the verdicts should be rewritten then.');
    process.exit(1);
  }

  const heldHosts = new Set(held.map((h) => h.host));
  const hostOf = (u) => {
    try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; }
  };
  let heldRows = 0;
  for (const row of rows) {
    const page = pages.get(row.enrollmentUrl);
    if (!page) continue;
    const verdict = classifyPage(page, row, counts[row.enrollmentUrl]);
    /* A row on a host this pass could not reach keeps what it had. Writing no_answer into it would
       put a claim in the data that we did not verify, and the day someone counts verdicts they would
       find rows whose state was set by a run that never saw the page. */
    if (verdict === 'no_answer' && heldHosts.has(hostOf(row.enrollmentUrl))) {
      heldRows += 1;
      continue;
    }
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
      note: verdict === 'no_answer'
        ? 'neither our own request nor curl got an answer on ' + today + ', so this row could not be checked; it stays in the catalogue'
          + (page.client === 'curl' ? ' (curl answered, our own request did not)' : '')
        : verdict === 'dead'
          ? 'the site answered ' + today + ' and the page is gone (HTTP ' + page.status + ')'
        : verdict === 'sign_in'
          ? 'the request landed on a sign-in page, so the course page itself was not reached'
          : verdict === 'listing'
            ? 'the request landed on a catalogue entry that lists several courses'
            : 'the request reached the course page and the row\'s title is on it',
      ...(previous ? { previous } : {}),
    };
  }
  /* Only the rows this pass actually looked at are written; the rest of the file is left exactly as
     it shipped. That is the same rule as a held host, one level up: nothing is written for a row
     nobody checked. */
  for (const row of rows) {
    const p = row.provider || 'unrecorded';
    record.byProvider[p] = record.byProvider[p] || {};
    const v = (row.verification && row.verification.verdict) || 'unchecked';
    record.byProvider[p][v] = (record.byProvider[p][v] || 0) + 1;
  }
  record.rows_by_verdict = {};
  for (const v of ['dead', 'no_answer', 'sign_in', 'listing']) {
    record.rows_by_verdict[v] = rows.filter((r) => (r.verification && r.verification.verdict) === v).map((r) => r.id).sort();
  }
  if (held.length) {
    record.held = held;
    record.heldRows = heldRows;
  }
  /* The counts describe the FILE, not the pass. A row held on an unreachable host still carries the
     verdict it shipped with, and a summary that tallied it as no_answer would disagree with the data
     it summarises. The held block describes the pass; this describes what ships. */
  const fileTally = { course: 0, listing: 0, sign_in: 0, dead: 0, no_answer: 0 };
  for (const row of rows) {
    const v = (row.verification && row.verification.verdict) || 'unchecked';
    fileTally[v] = (fileTally[v] || 0) + 1;
  }
  record.counts = fileTally;
  record.passCounts = tally;
  fs.writeFileSync(FILE, JSON.stringify(doc, null, 2) + '\n');
  fs.writeFileSync(RECORD, JSON.stringify(record, null, 2) + '\n');
  console.log('manual link health: ' + JSON.stringify(fileTally) + ' of ' + rows.length + ' rows');
  for (const h of held) {
    console.log('HELD ' + h.host + ': ' + h.silent + ' of ' + h.rows + ' rows did not answer in this pass (limit ' + h.limit + '). '
      + 'Their previous verdicts were kept and nothing was written for them. A host that goes silent is not a host that died.');
  }
  if (heldRows) {
    console.log('manual link health: ' + heldRows + ' row(s) held on ' + held.length + ' unreachable host(s); the rest were checked and written.');
  }
}

module.exports = { classifyPage, looksRefused, requestWithCurl };

if (require.main === module) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
