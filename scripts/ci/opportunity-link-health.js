#!/usr/bin/env node
/*
 * Whether the internships catalogue still holds a posting the employer has taken down.
 *
 * The catalogue's rows point at an employer's own board: 292 of the 332 rows sit on a Greenhouse,
 * Lever, Ashby or SmartRecruiters board, and the rest on a company careers page. Nothing in the
 * repository asked those boards anything after the row was written, so a row kept its
 * "verified / page_200" record long after the employer had closed the posting. Measured on
 * 2026-12-12: of the 332 rows, 20 name a posting the board no longer lists, and the six that were
 * known by name were not the whole set.
 *
 * A status is not the evidence. Greenhouse answers 200 with the board's own "job not found" page
 * for a posting it has closed (checked 2026-12-12: a closed Figma, WPP, Anduril, Veeam and Vtex
 * posting all answered 200), and Ashby answers 404 for the same case. So the verdict here comes
 * from the board's own inventory - the list of postings the employer is offering right now - and
 * not from what a single page answered:
 *
 *   open       the board lists this posting: its id is in the inventory, or its title is
 *   repointed  the id is gone but a posting with the same title is on the board: the row's link
 *              is dead while the role is still open, so the row is moved to the live posting
 *              instead of being thrown away
 *   closed     the board answered with its full inventory and lists neither the id nor the title
 *   unproven   the board did not answer, answered with a partial inventory, or is not a board this
 *              pass reads: nothing is written, because unprovable is not closed
 *
 * A closed row is removed from the shipped catalogue and kept, whole, in
 * database/registry/closed-postings.json beside the answer that closed it. The catalogue is what a
 * student browses, and a card that opens a dead posting is the one harm a reader actually
 * experiences; the archive is what a person reads when they want to know why the card is gone.
 *
 * TWO CONFIRMATIONS CLOSE A ROW, AND NEITHER CAN DO IT ALONE (owner's ruling, 26 December 2026).
 * Removal is the one verdict here that cannot be undone by this pass, so the board's inventory is
 * asked twice and the posting's own page is asked as well:
 *
 *   - the two inventory answers must agree. They are two requests, not a retry: if they disagree the
 *     row is `unproven`, and the pass does not ask a third time until they agree, because a
 *     confirmation that loops until it is satisfied is not a confirmation.
 *   - the posting's own page may only veto. Asked last, it can stop a closure (a page that still
 *     shows the posting, or one that refuses to answer at all, is not evidence of absence) and it can
 *     never close a row by itself: Greenhouse answers 200 with its own job-not-found page for a
 *     posting it has closed, so the page alone proves nothing either way.
 *
 * Both answers are written into the archive entry, so a closure says what closed it rather than that
 * something did.
 *
 *   node scripts/ci/opportunity-link-health.js            # check and rewrite
 *   node scripts/ci/opportunity-link-health.js --check    # exit 1 if a shipped row is closed
 *   node scripts/ci/opportunity-link-health.js --dry-run  # print the verdicts, write nothing
 */
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');

const ROOT = path.resolve(__dirname, '..', '..');
const SHIPPED = path.join(ROOT, 'frontend', 'data', 'opportunities.json');
const REGISTRY = path.join(ROOT, 'database', 'registry', 'opportunities.json');
const NOSQL = path.join(ROOT, 'database', 'nosql', 'opportunities.json');
const COUNTS = path.join(ROOT, 'frontend', 'data', 'counts.json');
const ARCHIVE = path.join(ROOT, 'database', 'registry', 'closed-postings.json');
/* the same archive, shipped: the details page reads this copy to answer a saved card with the
   reason the posting is gone instead of "nothing matches that id" */
const SHIPPED_ARCHIVE = path.join(ROOT, 'frontend', 'data', 'closed-postings.json');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36';
const TODAY = new Date().toISOString().slice(0, 10);
/* A refusal is not a closed posting. A WAF, a rate limit or a datacentre block answers 403/429/503,
   and a pass that read that as "gone" would delete live rows on the night the boards blocked us. */
const REFUSAL_STATUS = new Set([401, 403, 406, 429, 451, 500, 502, 503, 504]);
/* How much of a body this reader keeps by default. A list larger than this arrives cut, does not
   parse, and used to be reported as a board that gave "no answer" - which is what two nights of
   lever|palantir and lever|weloglobal were: 6.2 MB and 6.3 MB of postings, cut at 4 MB, on every run
   from every address. A cap is a limit of this reader, never an answer from the board, so a board
   whose API serves its whole inventory in one document is read without one (see `inventoryFor`). */
const BODY_CAP = 4000000;

/* Lever's cap: none. Named so the limit is one value a test can hold and a reader can find. */
const LEVER_CAP = Infinity;

/* How long one read waits. Lever's postings API sends every posting with its whole description -
   35 MB for tsmg on 15 December - so the board that needs the longest wait is a Lever board. */
const READ_TIMEOUT_MS = 20000;
const LEVER_TIMEOUT_MS = 90000;

/* The SmartRecruiters paging ceiling. The loop below stops when the board's own `totalFound` is
   reached, and this is only the guard against a board that never reaches it: aecom2 holds 6,159
   postings, 62 pages of 100, and the old ceiling of 60 stopped two pages short and called a live
   board partial. 400 pages is 40,000 postings, far above any employer board here, and a run that
   hits it still says so instead of pretending the list was complete. */
const SMART_RECRUITERS_MAX_PAGES = 400;

const norm = (s) => String(s || '')
  .replace(/[\u2018\u2019\u201c\u201d]/g, '')
  .replace(/&amp;/g, '&')
  .replace(/[^a-z0-9]+/gi, ' ')
  .trim()
  .toLowerCase();
/* A title the board carries may differ from the row's by a trailing bracket - "(Winter 2027)",
   "[Remote]", "(m/w/d)" - so that one shape is removed before the comparison. Nothing else is
   loosened: an earlier version compared prefixes, and "Structural Engineer" then matched
   "Structural Engineering Intern" and a Chinese title normalised to the empty string matched every
   posting on its board, which repointed two AECOM rows at roles they do not name. A title that is
   not the same title is not the same posting. */
const titleKey = (s) => norm(String(s || '').replace(/\s*[\(\[][^\)\]]*[\)\]]\s*$/g, ''));

/** The board a row's link points at, and the posting id it names when it names one. */
function boardOf(url) {
  let parsed;
  try { parsed = new URL(String(url || '')); } catch (err) { return null; }
  const host = parsed.hostname.toLowerCase();
  const parts = parsed.pathname.split('/').filter(Boolean);
  const query = parsed.searchParams;
  if (host === 'boards.greenhouse.io' || host === 'job-boards.greenhouse.io' || host.endsWith('.greenhouse.io')) {
    const org = parts[0] || '';
    const id = parts[1] === 'jobs' ? (parts[2] || null) : (query.get('gh_jid') || null);
    return org ? { kind: 'greenhouse', org, id } : null;
  }
  if (host === 'jobs.lever.co') {
    return parts[0] ? { kind: 'lever', org: parts[0], id: parts[1] || null } : null;
  }
  if (host === 'jobs.ashbyhq.com') {
    return parts[0] ? { kind: 'ashby', org: parts[0], id: parts[1] || null } : null;
  }
  if (host === 'jobs.smartrecruiters.com' || host.endsWith('.smartrecruiters.com')) {
    const org = host === 'jobs.smartrecruiters.com' ? (parts[0] || '') : host.split('.')[0];
    const id = host === 'jobs.smartrecruiters.com' ? (parts[1] || null) : (parts[1] || null);
    return org ? { kind: 'smartrecruiters', org, id } : null;
  }
  return null;
}

/** The live posting's own address, so a repointed row names the posting and not the board. */
function postingUrl(board, id) {
  switch (board.kind) {
    case 'greenhouse': return `https://job-boards.greenhouse.io/${board.org}/jobs/${id}`;
    case 'lever': return `https://jobs.lever.co/${board.org}/${id}`;
    case 'ashby': return `https://jobs.ashbyhq.com/${board.org}/${id}`;
    case 'smartrecruiters': return `https://jobs.smartrecruiters.com/${board.org}/${id}`;
    default: return '';
  }
}

/* One verdict, from the board's inventory alone. Exported so a test can drive it with a fixture
   instead of the network: the rules are the whole point, and they should not need a live board. */
function classifyRow(row, board, inventory) {
  if (!board) return { state: 'unproven', why: 'the link is not on a board this pass reads' };
  if (!inventory) return { state: 'unproven', why: 'the board was not asked' };
  if (Number(inventory.status) !== 200) {
    return { state: 'unproven', why: `the ${board.kind} board answered ${inventory.status || 'nothing'}` };
  }
  if (!inventory.complete) {
    return { state: 'unproven', why: `the ${board.kind} board answered with a partial list (${(inventory.postings || []).length} of ${inventory.total || '?'})` };
  }
  const postings = Array.isArray(inventory.postings) ? inventory.postings : [];
  if (!postings.length) return { state: 'unproven', why: `the ${board.kind} board lists no postings at all` };
  const wanted = board.id ? String(board.id) : '';
  const byId = wanted ? postings.find((p) => String(p.id) === wanted) : null;
  if (byId) return { state: 'open', why: `the board lists posting ${wanted}`, posting: byId };
  const key = titleKey(row && row.title);
  const byTitle = key.length >= 8 ? postings.find((p) => titleKey(p.title) === key) : null;
  if (byTitle && wanted) {
    return {
      state: 'repointed',
      why: `the board no longer lists posting ${wanted}, and lists "${byTitle.title}" (${byTitle.id})`,
      posting: byTitle,
    };
  }
  if (byTitle) return { state: 'open', why: `the board lists "${byTitle.title}"`, posting: byTitle };
  return {
    state: 'closed',
    why: wanted
      ? `the ${board.kind} board lists ${postings.length} postings and none has id ${wanted}`
      : `the ${board.kind} board lists ${postings.length} postings and none is titled "${row && row.title}"`,
  };
}

/* WHAT THE ANSWER WAS, NOT ONLY WHETHER IT WAS A LIST.
   A board that answers nothing and a board that answers a page of HTML both used to arrive here as
   `status: 0, body: ''`, so the log could say a board had not answered in full and never say what it
   had answered instead - two nights of the nightly failing on lever|palantir, lever|weloglobal and
   smartrecruiters|aecom2 with nothing to read. So the answer carries its own measurements: the
   status, the bytes that came back (counted before the 4 MB cap, so the number is the response's
   size and not the part we kept), and the reason when the body was not a list. `bytes` and `why`
   are what the failure block prints per board. */
function getJson(url, options) {
  const opts = options || {};
  const cap = opts.cap === undefined ? BODY_CAP : opts.cap;
  const timeout = Number(opts.timeout) || READ_TIMEOUT_MS;
  return new Promise((resolve) => {
    const req = https.get(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } }, (res) => {
      const chunks = [];
      let kept = 0;
      let received = 0;
      res.on('data', (c) => {
        received += c.length;
        if (kept < cap) { chunks.push(c); kept += c.length; }
      });
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        const bytes = received;
        const capped = received > kept;
        if (res.statusCode !== 200) return resolve({ status: res.statusCode, http: res.statusCode, body: '', bytes, capped, why: `answered ${res.statusCode}` });
        try {
          resolve({ status: 200, http: 200, body: JSON.parse(raw), bytes, capped });
        } catch (err) {
          /* The status was 200 and the body did not parse: the board answered, this reader could not
             use the answer. It is not "no answer", and saying so is the whole point of this field. */
          resolve({
            status: 0,
            http: 200,
            body: '',
            bytes,
            capped,
            why: capped
              ? `answered 200 with ${bodySize(bytes)}, more than the ${bodySize(cap)} this reader keeps, so the body arrived cut and is not JSON`
              : `answered 200 with ${bodySize(bytes)} that is not JSON`,
          });
        }
      });
    });
    req.on('error', (err) => resolve({ status: 0, http: 0, body: '', bytes: 0, why: `no answer (${(err && err.code) || 'the connection failed'})` }));
    req.setTimeout(timeout, () => { req.destroy(); resolve({ status: 0, http: 0, body: '', bytes: 0, why: `no answer (timed out after ${Math.round(timeout / 1000)}s)` }); });
  });
}

/* The posting's own page, asked as the last word on a closure. It redirects a closed Greenhouse
   posting to the board root or the company's careers page (measured 26 December 2026 on agoda and
   andurilindustries: 302 and 301, then 200 with neither the posting's id nor its title in the page),
   and it keeps a live posting's id and title in its head. So the page can say "this is still the
   posting" and cannot say "this posting is gone": a WAF, a login wall and a job-not-found page all
   answer 200 with something. */
function pageShowsPosting(html, row, board) {
  const text = String(html || '');
  if (!text) return false;
  const id = board && board.id ? String(board.id) : '';
  if (id && text.includes(id)) return true;
  const key = titleKey(row && row.title);
  if (key.length >= 8 && titleKey(text).includes(key)) return true;
  return false;
}

function getPage(url) {
  return new Promise((resolve) => {
    const req = https.get(url, { headers: { 'User-Agent': UA, Accept: 'text/html' } }, (res) => {
      const chunks = [];
      let size = 0;
      res.on('data', (c) => { if (size < 4000000) { chunks.push(c); size += c.length; } });
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', () => resolve({ status: 0, body: '' }));
    req.setTimeout(20000, () => { req.destroy(); resolve({ status: 0, body: '' }); });
  });
}

/* Two confirmations, and what each one can and cannot establish. `page` is null when the two
   inventory answers did not already agree on a closure, because the page is only ever asked about a
   row the boards have both stopped listing. */
function confirmClosure({ row, board, first, second, page }) {
  const a = classifyRow(row, board, first);
  const b = classifyRow(row, board, second);
  if (a.state !== b.state) {
    return {
      state: 'unproven',
      why: `the ${board.kind} board's two answers disagree (${a.state}, then ${b.state}): ${a.why}; ${b.why}`,
      evidence: { inventories: [summary(first), summary(second)], page: null },
    };
  }
  if (a.state !== 'closed') return a;
  const evidence = { inventories: [summary(first), summary(second)], page: null };
  const status = page ? Number(page.status) : 0;
  /* What the page answered decides what its silence is worth. A redirect away, a 404 and a 200 that
     does not carry the posting are the posting's address no longer serving the posting - measured on
     greenhouse, which redirects a closed posting to the board root (302) and on ashby, which answers
     404. A refusal or no answer is not that: a WAF, a rate limit and a datacentre block answer 403,
     429 or 503, and this pass has never read those as evidence about a posting. */
  const absent = status >= 200 && status < 400 || status === 404;
  if (!absent) {
    return {
      state: 'unproven',
      why: `${a.why}, and the posting's own page answered ${status || 'nothing'}: a refusal is not a closure`,
      evidence,
    };
  }
  evidence.page = { status, showsPosting: Boolean(page && page.showsPosting) };
  if (page && page.showsPosting) {
    return {
      state: 'unproven',
      why: `${a.why}, but the posting's own page still shows it: the board's list and the posting disagree`,
      evidence,
    };
  }
  return { state: 'closed', why: `${a.why}; the posting's own page answered ${status} without it`, evidence };
}

const summary = (inventory) => ({
  status: inventory ? Number(inventory.status) : 0,
  postings: inventory && Array.isArray(inventory.postings) ? inventory.postings.length : 0,
  complete: Boolean(inventory && inventory.complete),
});

/* The board's own inventory: the postings the employer is offering now, as the employer's ATS
   serves them to every aggregator. One request per board, not one per row. */
/* An answer that is not a full list, carrying what it answered: the status, the bytes, how many
   postings came back against how many the board says it holds, and a reason in words. Nothing here
   changes a verdict - classifyRow reads status and complete exactly as it did - the numbers exist so
   the failure says why. */
function shortRead(res, extra) {
  const status = Number(res && res.status) || 0;
  const why = (res && res.why)
    || (status === 200 ? 'answered 200 without a list' : (status ? `answered ${status}` : 'no answer'));
  return {
    status,
    http: Number(res && res.http) || status,
    postings: [],
    complete: false,
    total: 0,
    bytes: Number(res && res.bytes) || 0,
    why,
    ...(extra || {}),
  };
}

async function inventoryFor(board, deps) {
  const fetchJson = (deps && deps.getJson) || getJson;
  const { kind, org } = board;
  if (kind === 'greenhouse') {
    const res = await fetchJson(`https://boards-api.greenhouse.io/v1/boards/${org}/jobs?content=false`);
    if (res.status !== 200 || !res.body) return shortRead(res);
    const jobs = Array.isArray(res.body.jobs) ? res.body.jobs : [];
    const postings = jobs.map((j) => ({ id: String(j.id), title: String(j.title || '') }));
    return { status: 200, http: 200, postings, complete: true, total: postings.length, bytes: Number(res.bytes) || 0 };
  }
  if (kind === 'lever') {
    /* LEVER IS READ WHOLE. Its postings API answers with every posting and its whole description, so
       a cap is not a limit on politeness here, it is a limit that guarantees a wrong answer for every
       board past 4 MB: the body arrives cut, does not parse, and the board reads as silence. The jobs
       pass has read Lever this way since 15 December; this pass now reads it the same way, which is
       the point - one board, one reading, in both catalogues. */
    const res = await fetchJson(`https://api.lever.co/v0/postings/${org}?mode=json`, { cap: LEVER_CAP, timeout: LEVER_TIMEOUT_MS });
    if (res.status !== 200 || !Array.isArray(res.body)) return shortRead(res);
    const postings = res.body.map((j) => ({ id: String(j.id), title: String(j.text || '') }));
    return { status: 200, http: 200, postings, complete: true, total: postings.length, bytes: Number(res.bytes) || 0 };
  }
  if (kind === 'ashby') {
    const res = await fetchJson(`https://api.ashbyhq.com/posting-api/job-board/${org}?includeCompensation=false`);
    if (res.status !== 200 || !res.body) return shortRead(res);
    const jobs = Array.isArray(res.body.jobs) ? res.body.jobs : [];
    const postings = jobs.map((j) => ({ id: String(j.id), title: String(j.title || '') }));
    return { status: 200, http: 200, postings, complete: true, total: postings.length, bytes: Number(res.bytes) || 0 };
  }
  if (kind === 'smartrecruiters') {
    const postings = [];
    let total = 0;
    let bytes = 0;
    let pages = 0;
    for (let page = 0; page < SMART_RECRUITERS_MAX_PAGES; page += 1) {
      const res = await fetchJson(`https://api.smartrecruiters.com/v1/companies/${org}/postings?limit=100&offset=${page * 100}`);
      bytes += Number(res.bytes) || 0;
      if (res.status !== 200 || !res.body) {
        return shortRead(res, { postings, total, bytes, pages, why: res.why ? `${res.why} on page ${page + 1}` : '' });
      }
      pages += 1;
      total = Number(res.body.totalFound || 0);
      const content = Array.isArray(res.body.content) ? res.body.content : [];
      for (const p of content) postings.push({ id: String(p.id), title: String(p.name || '') });
      if (!content.length || postings.length >= total) break;
    }
    return {
      status: 200,
      http: 200,
      postings,
      complete: postings.length >= total,
      total,
      bytes,
      pages,
      why: postings.length >= total
        ? ''
        : `a partial list: ${postings.length} of ${total} in ${pages} page(s)`
          + (pages >= SMART_RECRUITERS_MAX_PAGES ? `, stopped at the ${SMART_RECRUITERS_MAX_PAGES} page ceiling` : ''),
    };
  }
  return { status: 0, http: 0, postings: [], complete: false, total: 0, bytes: 0, why: `not a board this pass reads (${kind || 'no kind'})` };
}

/* Each file keeps the shape it already had. The registry and the shipped catalogue are written with
   two spaces and counts.json with one, and rewriting either in the other's shape turns a two-row
   change into a diff of the whole file - which is how a reviewer stops reading the diff. */
function writeLike(file, value) {
  let prior = '';
  try { prior = fs.readFileSync(file, 'utf8'); } catch (err) { /* a new file */ }
  const match = /^[\[\{]\n( +)["\[]/.exec(prior);
  const indent = match ? match[1].length : 2;
  const trailing = prior && !prior.endsWith('\n') ? '' : '\n';
  fs.writeFileSync(file, JSON.stringify(value, null, indent) + trailing);
}

/**
 * The boards this pass could not read, and why.
 *
 * A board that does not answer must never be read as "nothing closed there": that is the same failure
 * the two confirmations exist to prevent, one level up. In the nightly, --require-boards makes an
 * unreadable board fail the step instead of passing quietly with rows marked unproven for a reason
 * nobody looked at.
 */
async function unreachedBoards(boards) {
  const out = [];
  /* THE MAP HOLDS THE PROMISE, NOT THE TWO ANSWERS. `boards.set(key, readBoardTwice(board))` stores
     what the async call returned, and the row loop awaits it when it reads a row. Iterating the map
     here therefore yields a pending promise per board, and destructuring that promise as a pair threw
     "object is not iterable" - on every run that reached this step, whatever the boards answered,
     because the throw is about the shape of the value and not about any board. So this reads them the
     way the row loop does. */
  for (const [key, pending] of boards) {
    const [first, second] = await pending;
    const bad = [first, second].find((read) => !read || Number(read.status) !== 200 || !read.complete);
    if (!bad) continue;
    const items = Array.isArray(bad.postings) ? bad.postings.length : 0;
    const claimed = Number(bad.total) > 0 ? Number(bad.total) : null;
    out.push({
      board: key,
      status: Number(bad.status) || 0,
      http: Number(bad.http) || Number(bad.status) || 0,
      complete: Boolean(bad.complete),
      bytes: Number(bad.bytes) || 0,
      items,
      claimed,
      why: bad.why || (Number(bad.status) === 200 ? 'a partial list' : 'no answer'),
      reads: [readLine(first), readLine(second)],
      url: inventoryUrl(parseBoardKey(key)),
    });
  }
  return out;
}

/** `lever|palantir` back to the board it names, for the address on the failure line. */
function parseBoardKey(key) {
  const [kind, org] = String(key || '').split('|');
  return { kind: kind || '', org: org || '' };
}

/** One inventory read, as the failure block prints it: status, bytes, items against the claim. */
function readLine(read) {
  if (!read) return 'not asked';
  const items = Array.isArray(read.postings) ? read.postings.length : 0;
  const claimed = Number(read.total) > 0 ? Number(read.total) : '?';
  const bytes = Number(read.bytes) || 0;
  const http = Number(read.http) || Number(read.status) || 0;
  return `${http ? `http ${http}` : 'no answer'}, ${bytes} B, ${items} of ${claimed} items`;
}

/** The bytes a response body took, in the unit a person reads it in. */
function bodySize(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)} MB`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)} kB`;
  return `${n} B`;
}

/**
 * The block a failed run prints: one line per board with the status, the body size and the items
 * against the claim, then both reads, so a throttled board, a blocked runner and a board that has
 * changed its API read differently in the log instead of all saying "did not answer in full".
 */
function unreachedLines(unreached) {
  const width = unreached.reduce((w, b) => Math.max(w, String(b.board).length), 0);
  const lines = [];
  for (const b of unreached) {
    const claimed = b.claimed === null || b.claimed === undefined ? '?' : b.claimed;
    lines.push(
      `  ${String(b.board).padEnd(width)}  ${(b.http ? `status ${b.http}` : 'status no answer').padEnd(15)}`
      + ` body ${bodySize(b.bytes).padStart(8)}  items ${b.items} of ${claimed}`
      + `  ${b.why}`,
    );
    lines.push(`  ${' '.repeat(width)}  ${b.url}`);
    lines.push(`  ${' '.repeat(width)}  1st read: ${b.reads[0]} | 2nd read: ${b.reads[1]}`);
  }
  return lines;
}

/* The board asked twice, one request after the other rather than at the same moment: two answers
   that arrive together can be one cached answer counted twice. They are two reads, not a retry. */
async function readBoardTwice(board) {
  const first = await inventoryFor(board);
  await new Promise((resolve) => setTimeout(resolve, 1200));
  const second = await inventoryFor(board);
  return [first, second];
}

async function main() {
  const check = process.argv.includes('--check');
  const dry = process.argv.includes('--dry-run');
  /* Where to write what this pass removed, for the floor guard. It carries ids rather than a count:
   * the guard checks each id against closed-postings.json and its reason before letting the
   * internships floor fall, so a pass that archives the wrong rows cannot lower the floor by
   * saying so. Same shape as scripts/ci/course-merges.js --report. */
  const reportAt = (() => {
    const i = process.argv.indexOf('--report');
    return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : '';
  })();
  const rows = JSON.parse(fs.readFileSync(SHIPPED, 'utf8'));
  if (!Array.isArray(rows)) throw new Error('opportunities.json is not a list');

  const boards = new Map();
  const verdicts = [];
  let askedPages = 0;
  for (const row of rows) {
    const board = boardOf(row.applyUrl);
    if (!board) { verdicts.push({ row, board: null, verdict: { state: 'unproven', why: 'the link is not on a board this pass reads' } }); continue; }
    const key = `${board.kind}|${board.org}`;
    if (!boards.has(key)) boards.set(key, readBoardTwice(board));
    const [first, second] = await boards.get(key);
    /* the page is asked only about a row both answers have already stopped listing, so the pass
       fetches one page per candidate closure and none for the rows it is not about to remove */
    let page = null;
    const agreedClosed = classifyRow(row, board, first).state === 'closed'
      && classifyRow(row, board, second).state === 'closed';
    if (agreedClosed) {
      const url = String(row.applyUrl || '');
      const res = await getPage(url);
      askedPages += 1;
      page = { status: res.status, showsPosting: pageShowsPosting(res.body, row, board) };
    }
    const verdict = confirmClosure({ row, board, first, second, page });
    verdicts.push({ row, board, inventory: first, verdict });
  }

  const tally = verdicts.reduce((acc, v) => { acc[v.verdict.state] = (acc[v.verdict.state] || 0) + 1; return acc; }, {});
  console.log('opportunity link health: ' + JSON.stringify(tally) + ' of ' + rows.length + ' rows, '
    + boards.size + ' board(s) asked twice, ' + askedPages + ' posting page(s) asked');
  /* The request budget, stated so nobody has to re-derive whether this is polite: two inventory reads
     per board plus one page per candidate closure, and nothing else. */
  console.log(`  cost: ${boards.size * 2 + askedPages} request(s) - ${boards.size} board(s) twice, ${askedPages} posting page(s) once`);
  const unreached = await unreachedBoards(boards);
  if (unreached.length) {
    console.log(`  UNREACHED: ${unreached.length} board(s) did not answer in full, so their rows are unproven and nothing there was closed:`);
    for (const line of unreachedLines(unreached)) console.log(line);
    console.log(`  (asked as ${UA})`);
  }
  for (const v of verdicts) {
    if (v.verdict.state === 'closed' || v.verdict.state === 'repointed') {
      console.log(`  ${v.verdict.state.toUpperCase()} ${v.row.id} | ${v.row.orgName || ''} | ${v.row.title} | ${v.verdict.why}`);
      /* A closure is auditable from the log alone: both inventory answers and the page's answer, so
         nobody has to re-fetch a board to see what closed a row. */
      if (v.verdict.evidence) {
        const inv = (v.verdict.evidence.inventories || []).map((i) => `${i.status}/${i.postings} postings/${i.complete ? 'complete' : 'partial'}`).join(' then ');
        const page = v.verdict.evidence.page;
        console.log(`    evidence: inventory ${inv} | page ${page ? `${page.status} ${page.showsPosting ? 'shows the posting' : 'does not show it'}` : 'not asked'}`);
      }
    }
  }

  if (process.argv.includes('--require-boards') && unreached.length) {
    /* Fail before writing anything: a step that cannot reach a board has not done its job, and a
       green run with rows nobody could check is the failure this flag exists for. */
    console.error(`LINK-HEALTH-UNREACHED: ${unreached.length} board(s) did not answer in full: ${unreached.map((b) => b.board).join(', ')}`);
    for (const line of unreachedLines(unreached)) console.error(line);
    console.error(`  (asked as ${UA})`);
    console.error('An unreachable board is not evidence that a posting is gone. Fix the board or run again; nothing was written.');
    process.exit(1);
  }
  if (check) {
    const closed = verdicts.filter((v) => v.verdict.state === 'closed');
    const repointed = verdicts.filter((v) => v.verdict.state === 'repointed');
    if (closed.length) {
      console.error(`CLOSED-POSTING: ${closed.length} row(s) in the shipped catalogue name a posting the board no longer lists`);
      for (const v of closed) console.error(`  ${v.row.id} | ${v.row.title} | ${v.verdict.why}`);
    }
    if (repointed.length) {
      console.error(`STALE-POSTING-LINK: ${repointed.length} row(s) point at a posting id the board has retired while the role is still open`);
      for (const v of repointed) console.error(`  ${v.row.id} | ${v.row.title} | ${v.verdict.why}`);
    }
    if (closed.length || repointed.length) process.exit(1);
    console.log('the shipped catalogue holds no posting the boards have taken down');
    return;
  }
  if (dry) return;

  /* The archive keeps every closed row whole, with the answer that closed it. It is the record a
     person reads when they ask why a card is gone, and the list a later pass looks at first: an
     employer who reposts a role takes its row back out of here rather than being re-added by hand. */
  let archive = { generated: TODAY, note: '', rows: [] };
  try {
    const prior = JSON.parse(fs.readFileSync(ARCHIVE, 'utf8'));
    if (prior && Array.isArray(prior.rows)) archive = prior;
  } catch (err) { /* first run */ }
  const archived = new Map(archive.rows.map((r) => [String(r.id), r]));

  const kept = [];
  const archivedThisRun = [];
  const repointedRows = [];
  let repointed = 0;
  for (const v of verdicts) {
    if (v.verdict.state === 'closed') {
      // Only a row this pass is the one that removed counts: a row already archived is not news.
      if (!archived.has(String(v.row.id))) {
        archivedThisRun.push({
          id: String(v.row.id),
          org: v.row.orgName || '',
          title: v.row.title || '',
          board: v.board ? `${v.board.kind} ${v.board.org}` : '',
          asked: v.board ? inventoryUrl(v.board) : '',
          why: v.verdict.why,
          checkedAt: TODAY,
        });
      }
      archived.set(String(v.row.id), {
        ...v.row,
        closure: {
          state: 'closed',
          verdict: 'not_on_board',
          checkedAt: TODAY,
          board: v.board ? `${v.board.kind} ${v.board.org}` : '',
          asked: v.board ? inventoryUrl(v.board) : '',
          why: v.verdict.why,
          /* what closed it: both inventory answers and the posting's own page, so a later reader can
             see that two reads agreed and the page did not contradict them */
          evidence: v.verdict.evidence || null,
        },
      });
      continue;
    }
    if (v.verdict.state === 'repointed' && v.verdict.posting) {
      const url = postingUrl(v.board, v.verdict.posting.id);
      if (url) {
        /* The row carries the retargeted address and nothing else. `verification` is a job field in
           backend/lib/dataset-shapes.js, not an opportunity field, so a sentence parked there is
           dropped on the way out and the shipped file and the database can never agree while it is
           there (the Data Path check reported exactly that as DRIFT on row 228). The why lives in
           the archive below, which is the record of every change this pass makes. */
        repointedRows.push({
          id: v.row.id,
          title: v.row.title,
          org: v.row.orgName || '',
          at: TODAY,
          oldId: String(v.board.id || ''),
          oldUrl: v.row.applyUrl,
          newId: v.verdict.posting.id,
          newUrl: url,
          why: v.verdict.why,
        });
        v.row.applyUrl = url;
        repointed += 1;
      }
    }
    if (v.verdict.state === 'open' && archived.has(String(v.row.id))) {
      /* the employer is offering it again: the row comes back with the address the board serves */
      archived.delete(String(v.row.id));
      if (v.verdict.posting) v.row.applyUrl = postingUrl(v.board, v.verdict.posting.id) || v.row.applyUrl;
    }
    kept.push(v.row);
  }

  archive = {
    generated: TODAY,
    rows: [...archived.values()].sort((a, b) => String(a.id).localeCompare(String(b.id))),
    /* Every change this pass made that did not remove a row: the posting id the row used to name,
       the one the board serves now, the day, and what the board said. The row itself carries only
       the new address, so this is the only place the move is written down. */
    repointed: repointedRows.sort((a, b) => String(a.id).localeCompare(String(b.id))),
    counts: { archived: archived.size, repointed: repointedRows.length, catalogue: kept.length },
    note: 'Postings removed from the internships catalogue because the employer\'s own board no longer lists them. The verdict comes from the board\'s inventory (Greenhouse boards API, Lever postings API, Ashby job-board API, SmartRecruiters postings API), not from the status a single page returned: Greenhouse answers 200 with its own "job not found" page for a posting it has closed. Each row is kept whole beside the answer that closed it, so a card that disappears from the site has a reason on file. Written by scripts/ci/opportunity-link-health.js; a later pass restores a row the board lists again.',
  };

  writeLike(ARCHIVE, archive);
  writeLike(SHIPPED_ARCHIVE, archive);
  writeLike(REGISTRY, kept);
  writeLike(NOSQL, kept);
  writeLike(SHIPPED, kept);
  const counts = JSON.parse(fs.readFileSync(COUNTS, 'utf8'));
  counts.internships = kept.length;
  writeLike(COUNTS, counts);
  console.log(`catalogue ${kept.length} row(s), archived ${archived.size}, repointed ${repointed}, ${archivedThisRun.length} of them this run`);
  if (reportAt) {
    writeLike(reportAt, {
      generated: TODAY,
      // the ids, not a total: the floor guard checks each one against closed-postings.json
      archivedThisRun,
      counts: { archivedThisRun: archivedThisRun.length, archived: archived.size, catalogue: kept.length },
      note: 'Rows this pass removed from the internships catalogue. Each id must appear in database/registry/closed-postings.json with the answer that closed it before scripts/ci/verify-data-counts.js will let the internships floor fall by it.',
    });
  }
}

function inventoryUrl(board) {
  switch (board.kind) {
    case 'greenhouse': return `https://boards-api.greenhouse.io/v1/boards/${board.org}/jobs?content=false`;
    case 'lever': return `https://api.lever.co/v0/postings/${board.org}?mode=json`;
    case 'ashby': return `https://api.ashbyhq.com/posting-api/job-board/${board.org}`;
    case 'smartrecruiters': return `https://api.smartrecruiters.com/v1/companies/${board.org}/postings?limit=100`;
    default: return '';
  }
}

/* The limits a board is read under, exported so a test holds them and nobody has to read this file
   to know what the pass will do with a large board. */
const READ_LIMITS = {
  bodyCap: BODY_CAP,
  leverCap: LEVER_CAP,
  smartRecruitersPages: SMART_RECRUITERS_MAX_PAGES,
  readTimeoutMs: READ_TIMEOUT_MS,
  leverTimeoutMs: LEVER_TIMEOUT_MS,
};

module.exports = {
  classifyRow, confirmClosure, pageShowsPosting, unreachedBoards, unreachedLines, readLine,
  boardOf, postingUrl, titleKey, inventoryFor, getPage, READ_LIMITS,
};

if (require.main === module) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
