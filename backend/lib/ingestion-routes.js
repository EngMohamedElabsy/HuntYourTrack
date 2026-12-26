'use strict';

/**
 * The routes data reaches this repository by, and the one control that asks each of them.
 *
 * Two tables, one shape. `routes` is every source we hold data from through a machine-readable
 * route (an API, a dataset, a SPARQL endpoint); `scrapes` is every site we read as pages. Each row
 * carries the connector that reaches it, the route type, when it last ran and what we hold from it.
 *
 * Nothing here is a typed-in fact. The connector list comes from the provider registry the collector
 * runs, the board table the ingest reads, and the fetch script's own endpoint and curated page list;
 * the last run comes from the report each of those writes; the rows held are counted in the shipped
 * catalogue by the id prefix the export writes. A source with no record says it has no record
 * instead of showing a number, and a source with no endpoint to ask says it has no check instead of
 * showing a green it did not earn.
 *
 * The check is the point of the page. A stored flag says what a run did last night; a check asks
 * the source now, and reports what came back - the status, the kind of body, how many records the
 * body held, or the reason it could not be read. A connector that cannot be reached is reported as
 * unreachable with that reason, never as fine.
 */

const fs = require('fs');
const path = require('path');

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 HuntYourTrackSourceCheck/1.0';
const TIMEOUT_MS = 15000;
const MAX_BYTES = 4 * 1024 * 1024;

/** The vocabulary both tables use, in one place so a row cannot invent a fifth route type. */
const ROUTE_TYPES = [
  { id: 'api', label: 'API', what: 'a published endpoint that answers with records' },
  { id: 'dataset', label: 'Dataset', what: 'a published dataset, queried for its records' },
  { id: 'sparql', label: 'SPARQL', what: 'a SPARQL endpoint answering a query with bindings' },
  { id: 'page', label: 'Page', what: 'an HTML page fetched and read for the facts it states' },
];

/**
 * The companies the inventory names and could not verify an API for.
 *
 * They are rows on purpose. A section that lists only what works is a section nobody can use to
 * decide anything, and these five are exactly the ones a reader would otherwise assume were covered:
 * the catalogue holds rows that name them, and none of those rows comes from an endpoint of theirs.
 * "No API found" and "not confirmed either way" are different answers and are written as different
 * answers - the first means somebody looked, the second means nobody has finished looking.
 */
const NOT_VERIFIED = [
  { company: 'Almentor', why: 'no API found: searched, and nothing in this repository reaches it' },
  { company: 'Rwaq', why: 'no API found: searched, and nothing in this repository reaches it' },
  { company: 'Hsoub', why: 'no API found: searched, and nothing in this repository reaches it' },
  { company: 'edX', why: 'not confirmed either way: no endpoint is verified for this repository; the edX rows we hold come from curated course pages, which is a page read, not an API' },
  { company: 'Edraak', why: 'not confirmed either way: no endpoint is verified for this repository' },
];

/* ------------------------------------------------------------------ reading the checkout */

function readJson(root, rel) {
  try { return JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8')); } catch (e) { return null; }
}

function readText(root, rel) {
  try { return fs.readFileSync(path.join(root, rel), 'utf8'); } catch (e) { return ''; }
}

/* A parsed file kept for a minute. The jobs file is a few megabytes and the page asks for both
   tables on every visit; parsing it once per minute is the difference between a console that opens
   and one that waits. */
const cache = new Map();
function cached(key, ms, load) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ms) return hit.value;
  const value = load();
  cache.set(key, { at: Date.now(), value });
  return value;
}

/** Rows held per source, counted by the id prefix the export writes (coursera-, mit-, openlearn-). */
function heldByPrefix(root) {
  const doc = readJson(root, 'frontend/data/provider-courses.json');
  const counts = {};
  if (!doc || typeof doc !== 'object') return counts;
  for (const ids of Object.values(doc)) {
    if (!Array.isArray(ids)) continue;
    for (const id of ids) {
      const prefix = String(id).split('-')[0];
      counts[prefix] = (counts[prefix] || 0) + 1;
    }
  }
  return counts;
}

function providerRegistry(root) {
  try {
    const index = require(path.join(root, 'scripts', 'ingestion', 'providers', 'index.js'));
    const enabled = Array.prototype.slice.call(index).filter((m) => m && typeof m === 'object');
    const disabled = Array.isArray(index.disabled) ? index.disabled.slice() : [];
    return { enabled, disabled, error: '' };
  } catch (e) {
    return { enabled: [], disabled: [], error: 'The provider registry could not be read: ' + e.message };
  }
}

function boardTable(root) {
  try {
    const mod = require(path.join(root, 'scripts', 'ingestion', 'ats-jobs-ingestion.js'));
    return { boards: Array.isArray(mod.BOARDS) ? mod.BOARDS : [], error: '' };
  } catch (e) {
    return { boards: [], error: 'The board table could not be read: ' + e.message };
  }
}

function specOf(module) {
  try { return (typeof module.spec === 'function' ? module.spec() : null) || {}; } catch (e) { return { error: e.message }; }
}

/** The Coursera endpoint and the curated page list, read out of the script that fetches them. */
function fetchScript(root) {
  const src = readText(root, 'scripts/ingestion/reverse-api-ingestion.js');
  const api = (src.match(/https:\/\/api\.coursera\.org[^'"\s`]*/) || [])[0] || '';
  const arbeitnow = (src.match(/https:\/\/www\.arbeitnow\.com\/api\/job-board-api[^'"\s`]*/) || [])[0] || '';
  const start = src.indexOf('const CANONICAL_OPEN_COURSES = [');
  const end = start === -1 ? -1 : src.indexOf('\n];', start);
  const block = start !== -1 && end !== -1 ? src.slice(start, end) : '';
  const urls = [];
  let m;
  const urlRe = /enrollmentUrl:\s*'([^']+)'/g;
  while ((m = urlRe.exec(block))) urls.push(m[1]);
  return { present: Boolean(src), api, arbeitnow, urls };
}

/* ------------------------------------------------------------------ the run record */

/** When each kind of run last wrote its record, and what it said, from the files the runs write. */
function runRecord(root) {
  const report = readJson(root, 'database/registry/ingestion-run-report.json');
  const catalogueRun = readJson(root, 'frontend/data/run-report.json');
  const jobs = readJson(root, 'frontend/data/jobs-live.json');
  const pageReads = readJson(root, 'database/registry/page-reads/courses.json');
  const byProvider = {};
  if (report && Array.isArray(report.providers)) {
    report.providers.forEach((p) => { if (p && p.provider) byProvider[String(p.provider)] = p; });
  }
  return {
    providers: {
      at: report && report.generatedAt ? String(report.generatedAt) : '',
      byProvider,
      from: 'database/registry/ingestion-run-report.json',
    },
    catalogue: {
      at: catalogueRun && catalogueRun.generatedAt ? String(catalogueRun.generatedAt) : '',
      from: 'frontend/data/run-report.json',
    },
    jobs: {
      at: jobs && jobs.meta && jobs.meta.generated ? String(jobs.meta.generated) : '',
      bySource: (jobs && jobs.meta && jobs.meta.by_source) || {},
      pageHealth: jobs && jobs.meta && jobs.meta.link_health ? jobs.meta.link_health : null,
      hosts: hostsOfJobs(jobs),
      /* WHAT THE POSTING PAGES ACTUALLY SAID, counted from the rows rather than assumed from a
         script's existence. A page that names a reader for these hosts is making a claim about what
         the system does; on 26 December it named read-postings.js and harvest-posting-images.js,
         neither of which any workflow calls, and dated the claim from the link-health check - so the
         admin's own sources page said the posting pages were being read when not one posting carried
         a page record. */
      pageReads: postingPageReads(jobs),
      from: 'frontend/data/jobs-live.json, meta.generated',
    },
    pages: {
      at: pageReads && pageReads.generated ? String(pageReads.generated) : '',
      from: 'database/registry/page-reads/courses.json',
    },
  };
}

/** How many postings carry a page record, and the day of the latest one. */
function postingPageReads(jobs) {
  const rows = jobs && Array.isArray(jobs.jobs) ? jobs.jobs : [];
  const read = rows.filter((row) => row && row.page && row.page.read_at);
  const latest = read.reduce((at, row) => (String(row.page.read_at) > at ? String(row.page.read_at) : at), '');
  return { rows: rows.length, read: read.length, latest, from: 'frontend/data/jobs-live.json, the page record on each posting' };
}

/** The hosts our postings' apply links point at, and how many rows each holds. */
function hostsOfJobs(jobs) {
  const out = {};
  if (!jobs || !Array.isArray(jobs.jobs)) return out;
  jobs.jobs.forEach((row) => {
    const url = String((row && (row.apply_url || row.url)) || '');
    let host = '';
    try { host = new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch (e) { return; }
    if (!host) return;
    out[host] = out[host] || { host, rows: 0, sample: url };
    out[host].rows += 1;
  });
  return out;
}

/* ------------------------------------------------------------------ probes */

/**
 * One probe is one request that asks the source the same thing the connector asks it, in the
 * smallest size that still answers. `read` says how to read the answer:
 *   json    parse the body and let `count` name what came back
 *   sparql  parse the SPARQL results and report the bindings
 *   page    read the head of the page and report its title
 */
function jsonProbe(url, count, unit) {
  return { method: 'GET', url, headers: { Accept: 'application/json' }, read: 'json', count, unit };
}

function sparqlProbe(endpoint, unit) {
  return {
    method: 'POST',
    url: endpoint,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json' },
    body: 'query=' + encodeURIComponent('SELECT * WHERE { ?s ?p ?o } LIMIT 1'),
    read: 'sparql',
    unit: unit || 'binding(s)',
  };
}

/** The site a page row is about: a dead deep link is a finding about that page, not about the site. */
function originOf(url) {
  try { return new URL(url).origin + '/'; } catch (e) { return url; }
}

function pageProbe(url) {
  return { method: 'GET', url, headers: { Accept: 'text/html' }, read: 'page', unit: '' };
}

/** The board URL each family publishes, copied from the ingest so the check asks what it asks. */
function boardProbe(source, board) {
  const slug = board && board.slug ? String(board.slug) : '';
  if (!slug) return null;
  switch (source) {
    case 'greenhouse': return jsonProbe(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`, (b) => (Array.isArray(b.jobs) ? b.jobs.length : null), 'posting(s)');
    case 'lever': return jsonProbe(`https://api.lever.co/v0/postings/${slug}?mode=json&limit=1`, (b) => (Array.isArray(b) ? b.length : null), 'posting(s)');
    case 'ashby': return jsonProbe(`https://api.ashbyhq.com/posting-api/job-board/${slug}`, (b) => (Array.isArray(b.jobs) ? b.jobs.length : null), 'posting(s)');
    case 'workable': return jsonProbe(`https://apply.workable.com/api/v1/widget/accounts/${slug}`, (b) => (Array.isArray(b.jobs) ? b.jobs.length : null), 'posting(s)');
    case 'smartrecruiters': return jsonProbe(`https://api.smartrecruiters.com/v1/companies/${slug}/postings?limit=1`, (b) => (typeof b.totalFound === 'number' ? b.totalFound : null), 'posting(s)');
    case 'recruitee': return jsonProbe(`https://${slug}.recruitee.com/api/offers/`, (b) => (Array.isArray(b.offers) ? b.offers.length : null), 'posting(s)');
    case 'amazon': return jsonProbe('https://www.amazon.jobs/en/search.json?result_limit=1&offset=0', (b) => (Array.isArray(b.jobs) ? b.jobs.length : null), 'posting(s)');
    default: return null;
  }
}

const BOARD_LABEL = {
  greenhouse: 'Greenhouse', lever: 'Lever', ashby: 'Ashby', workable: 'Workable',
  smartrecruiters: 'SmartRecruiters', recruitee: 'Recruitee', amazon: 'Amazon.jobs',
};

/* ------------------------------------------------------------------ the two tables */

function routeRows(root, ctx) {
  const rows = [];
  const held = ctx.held;

  /* The provider connectors: each one's own spec states the endpoint and the licence. */
  const registry = providerRegistry(root);
  const push = (module, disabled) => {
    const spec = specOf(module);
    const name = String(spec.name || module.name || 'unnamed');
    const terms = spec.terms || {};
    const endpoint = String(terms.api || terms.endpoint || '');
    const route = /sparql/i.test(endpoint) || /sparql/i.test(String(terms.endpoint || '')) ? 'sparql'
      : (terms.endpoint ? 'dataset' : 'api');
    const record = ctx.record.providers.byProvider[name] || null;
    const prefix = String(terms.platform || '').toLowerCase().indexOf('openlearn') === 0 ? 'openlearn'
      : (String(terms.platform || '').toLowerCase().indexOf('mit') === 0 ? 'mit' : '');
    rows.push({
      id: 'provider:' + name,
      company: String(spec.provider || spec.platform || name),
      holds: String(spec.platform || ''),
      route,
      connector: name + '.js',
      connectorFile: 'scripts/ingestion/providers/' + name + '.js',
      endpoint,
      enabled: !disabled,
      state: disabled ? 'built, not enabled' : 'reading',
      stateWhy: disabled ? 'built and tested, but not run: the registry holds it in the disabled list' : '',
      lastRun: {
        at: ctx.record.providers.at,
        from: record ? 'the run report, ' + String(record.status || 'no status') : 'no record of this source in the run report',
      },
      heldRows: record && record.accepted != null ? { n: Number(record.accepted), unit: 'course(s)', from: 'the run report' }
        : (prefix && held[prefix] ? { n: held[prefix], unit: 'course(s)', from: 'counted in the shipped catalogue by id prefix' } : null),
      probe: endpoint
        ? (route === 'api' ? jsonProbe(endpoint + (endpoint.indexOf('?') === -1 ? '?limit=1' : ''), (b) => (typeof b.count === 'number' ? b.count : (Array.isArray(b.results) ? b.results.length : null)), 'record(s)') : sparqlProbe(endpoint, 'binding(s)'))
        : null,
      noCheck: endpoint ? '' : (disabled ? 'built and not enabled: the registry holds it and nothing runs it, so there is no endpoint to ask' : 'the connector names no endpoint to ask'),
    });
  };
  registry.enabled.forEach((m) => push(m, false));
  registry.disabled.forEach((m) => push(m, true));

  /* Coursera: the endpoint the fetch script calls, and the rows the catalogue holds from it. */
  if (ctx.script.api) {
    rows.push({
      id: 'api:coursera',
      company: 'Coursera',
      holds: 'course catalogue',
      route: 'api',
      connector: 'reverse-api-ingestion.js',
      connectorFile: 'scripts/ingestion/reverse-api-ingestion.js',
      endpoint: String(ctx.script.api).split('?')[0],
      enabled: true,
      state: 'reading',
      stateWhy: '',
      lastRun: { at: ctx.record.catalogue.at, from: 'the catalogue run, frontend/data/run-report.json' },
      heldRows: held.coursera ? { n: held.coursera, unit: 'course(s)', from: 'counted in the shipped catalogue by id prefix' } : null,
      probe: jsonProbe(String(ctx.script.api).split('?')[0] + '?limit=1', (b) => (Array.isArray(b.elements) ? b.elements.length : null), 'course record(s)'),
      noCheck: '',
    });
  }

  /* Arbeitnow: a job board read through its own API by the same script. */
  if (ctx.script.arbeitnow) {
    rows.push({
      id: 'api:arbeitnow',
      company: 'Arbeitnow',
      holds: 'job postings',
      route: 'api',
      connector: 'reverse-api-ingestion.js',
      connectorFile: 'scripts/ingestion/reverse-api-ingestion.js',
      endpoint: String(ctx.script.arbeitnow).split('?')[0],
      enabled: true,
      state: 'reading',
      stateWhy: '',
      lastRun: { at: ctx.record.catalogue.at, from: 'the catalogue run, frontend/data/run-report.json' },
      heldRows: null,
      probe: jsonProbe(String(ctx.script.arbeitnow).split('?')[0] + '?page=1', (b) => (Array.isArray(b.data) ? b.data.length : null), 'posting(s)'),
      noCheck: '',
    });
  }

  /* The applicant-tracking families: one row per board vendor, with the boards and rows it gave. */
  const families = {};
  ctx.boards.forEach((b) => {
    const family = String((b && b.source) || '');
    if (!family) return;
    families[family] = families[family] || { family, boards: [], first: b };
    families[family].boards.push(b);
  });
  Object.keys(families).sort().forEach((family) => {
    const fam = families[family];
    const meta = ctx.record.jobs.bySource[family] || null;
    const board = fam.first || {};
    rows.push({
      id: 'board:' + family,
      company: BOARD_LABEL[family] || family,
      holds: fam.boards.length + ' employer board(s)',
      route: 'api',
      connector: 'ats-jobs-ingestion.js',
      connectorFile: 'scripts/ingestion/ats-jobs-ingestion.js',
      endpoint: '',
      enabled: true,
      state: 'reading',
      stateWhy: '',
      lastRun: { at: ctx.record.jobs.at, from: 'the jobs board run, frontend/data/jobs-live.json meta.generated' },
      heldRows: meta && meta.included != null ? { n: Number(meta.included), unit: 'posting(s)', from: 'the jobs file, by source' } : null,
      probe: boardProbe(family, board),
      noCheck: '',
      note: board.company ? 'asked through ' + board.company + (board.slug ? ' (' + board.slug + ')' : '') : '',
    });
  });

  /* The five that are named and not verified: rows, with no check to run. */
  NOT_VERIFIED.forEach((entry) => {
    rows.push({
      id: 'unverified:' + entry.company.toLowerCase(),
      company: entry.company,
      holds: '',
      route: '',
      connector: '',
      connectorFile: '',
      endpoint: '',
      enabled: false,
      state: 'not verified',
      stateWhy: entry.why,
      lastRun: { at: '', from: 'nothing runs for this source' },
      heldRows: null,
      probe: null,
      noCheck: 'no endpoint is known to ask: this source has no verified API, so there is nothing to ping',
    });
  });

  return { rows, error: registry.error };
}

function scrapeRows(root, ctx) {
  const rows = [];
  const curated = {};
  (ctx.script.urls || []).forEach((url) => {
    let host = '';
    try { host = new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch (e) { return; }
    curated[host] = curated[host] || { host, urls: [], sample: url };
    curated[host].urls.push(url);
  });
  Object.keys(curated).sort().forEach((host) => {
    const entry = curated[host];
    rows.push({
      id: 'page:' + host,
      source: host,
      what: 'course page title and og:image, ' + entry.urls.length + ' declared page(s)',
      route: 'page',
      reader: 'scripts/ingestion/reverse-api-ingestion.js (the page tier)',
      lastRun: { at: ctx.record.pages.at, from: 'database/registry/page-reads/courses.json' },
      probe: pageProbe(originOf(entry.sample)),
      noCheck: '',
    });
  });

  /* The posting pages: the hosts our own rows point at, counted in the jobs file. */
  const hosts = Object.values(ctx.record.jobs.hosts || {})
    .filter((h) => h.rows >= 5)
    .sort((a, b) => b.rows - a.rows)
    .slice(0, 8);
  /* THE CLAIM IS WHAT THE ROWS SAY. A posting page that has never been read is not a source that is
     read, and the date of the last read is the day on the row, not the day of a health check that
     asked whether the link answers. */
  const pageReads = ctx.record.jobs.pageReads || { rows: 0, read: 0, latest: '', from: '' };
  const readAny = pageReads.read > 0;
  hosts.forEach((h) => {
    rows.push({
      id: 'page:' + h.host,
      source: h.host,
      what: readAny
        ? 'posting page text, employer mark and og:image, ' + h.rows + ' row(s)'
        : 'posting pages: no page has been read, ' + h.rows + ' row(s) point here',
      route: 'page',
      reader: readAny
        ? 'scripts/ingestion/ats-jobs-ingestion.js --pages, which writes the page record on each posting'
        : 'nothing reads these pages: read-postings.js and harvest-posting-images.js exist and no workflow calls either',
      /* The detail a reader needs to act on, kept out of the one-line column. */
      note: readAny
        ? ''
        : 'ats-jobs-ingestion.js reads posting pages only under --pages, which no workflow dispatches; until one does, this host is a link the rows point at and not a source anything has read',
      lastRun: readAny
        ? { at: pageReads.latest, from: pageReads.from }
        : { at: '', from: 'no posting page has been read: 0 of ' + pageReads.rows + ' posting(s) in frontend/data/jobs-live.json carry a page record' },
      probe: pageProbe(h.sample),
      noCheck: '',
    });
  });
  return rows;
}

/** The whole answer: both tables, their counts, and the record each row was read from. */
function routesState(root) {
  const script = fetchScript(root);
  const record = runRecord(root);
  const held = cached('held:' + root, 60000, () => heldByPrefix(root));
  const boards = boardTable(root).boards;
  const ctx = { script, record, held, boards };
  const routes = routeRows(root, ctx);
  const scrapes = scrapeRows(root, ctx);
  const last = lastChecks();

  const withChecks = (rows) => rows.map((row) => {
    const check = last.get(row.id) || null;
    return Object.assign({}, row, { check });
  });

  const all = withChecks(routes.rows);
  const counts = {
    routes: all.length,
    reading: all.filter((r) => r.state === 'reading').length,
    notReading: all.filter((r) => r.state !== 'reading').length,
    unverified: all.filter((r) => r.state === 'not verified').length,
    scrapes: scrapes.length,
    checkedOk: all.concat(scrapes).filter((r) => r.check && r.check.state === 'working').length,
    checkedFailed: all.concat(scrapes).filter((r) => r.check && r.check.state === 'unreachable').length,
    noCheck: all.filter((r) => !r.probe).length,
  };

  return {
    readAt: new Date().toISOString(),
    routeTypes: ROUTE_TYPES,
    routes: all,
    scrapes: withChecks(scrapes),
    counts,
    errors: [routes.error, boardTable(root).error].filter(Boolean),
    readFrom: [
      'scripts/ingestion/providers/index.js, and each provider module\'s own spec()',
      'scripts/ingestion/ats-jobs-ingestion.js, its BOARDS table',
      'scripts/ingestion/reverse-api-ingestion.js, its Coursera endpoint, its Arbeitnow feed and its curated page list',
      'database/registry/ingestion-run-report.json',
      'frontend/data/run-report.json',
      'frontend/data/jobs-live.json, meta.generated and meta.by_source',
      'frontend/data/provider-courses.json, counted by course id prefix',
      'database/registry/page-reads/courses.json',
    ],
  };
}

/* ------------------------------------------------------------------ the check */

/** What the last check of each source said, kept in memory: a check is a fact about now. */
const lastCheck = new Map();
function lastChecks() { return lastCheck; }

function bytesOf(text) { return Buffer.byteLength(String(text || ''), 'utf8'); }

function firstTitle(html) {
  const match = /<title[^>]*>([\s\S]{0,300}?)<\/title>/i.exec(String(html || ''));
  return match ? match[1].replace(/\s+/g, ' ').trim() : '';
}

/**
 * One real request, and what came back.
 *
 * The answer is one of three states, and there is no fourth:
 *   working      the request completed, the body was read, and what it held is named
 *   unreachable  the request did not complete, answered a non-2xx, or answered something the
 *                reader could not read as the thing it was asked for - with the reason
 *   no-check     this row has no endpoint to ask, and says so instead of showing a green
 */
async function probeOne(row) {
  const probe = row.probe;
  const at = new Date().toISOString();
  if (!probe) {
    return { id: row.id, at, state: 'no-check', detail: row.noCheck || 'no check is defined for this source' };
  }
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response;
  let text = '';
  let truncated = false;
  try {
    response = await fetch(probe.url, {
      method: probe.method || 'GET',
      headers: Object.assign({ 'User-Agent': UA }, probe.headers || {}),
      body: probe.body,
      signal: controller.signal,
      redirect: 'follow',
    });
    /* Read the body with a ceiling. A board that answers six megabytes to prove it is up costs the
       console a six-megabyte wait; the first slice of the answer is enough to name what it holds. */
    const reader = response.body && response.body.getReader ? response.body.getReader() : null;
    if (reader) {
      let read = 0;
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        read += chunk.value.byteLength;
        if (read > MAX_BYTES) { truncated = true; try { await reader.cancel(); } catch (e) {} break; }
        text += Buffer.from(chunk.value).toString('utf8');
      }
    } else {
      text = await response.text();
    }
  } catch (err) {
    clearTimeout(timer);
    const reason = err && err.name === 'AbortError'
      ? 'no answer within ' + Math.round(TIMEOUT_MS / 1000) + ' seconds'
      : (err && (err.cause && err.cause.code ? err.cause.code : err.message)) || 'the request did not complete';
    return { id: row.id, at, state: 'unreachable', detail: 'the request did not complete: ' + reason, ms: Date.now() - started, url: probe.url };
  }
  clearTimeout(timer);

  const status = response.status;
  const type = String(response.headers.get('content-type') || '');
  const bytes = bytesOf(text);
  const base = { id: row.id, at, status, contentType: type, bytes, ms: Date.now() - started, url: probe.url, truncated };

  if (status < 200 || status >= 300) {
    return Object.assign(base, {
      state: 'unreachable',
      detail: 'answered ' + status + (response.statusText ? ' ' + response.statusText : '') + (type ? ' with ' + type : ''),
    });
  }

  if (probe.read === 'page') {
    const title = firstTitle(text);
    if (!/<html|<!doctype html|<head|<body/i.test(text)) {
      return Object.assign(base, { state: 'unreachable', detail: 'answered ' + status + ' but the body is not an HTML page (' + (type || 'no content type') + ')' });
    }
    return Object.assign(base, {
      state: 'working',
      detail: 'answered ' + status + ' with an HTML page' + (title ? ': "' + title + '"' : ' and no <title>') + (truncated ? ', read the first ' + Math.round(bytes / 1024) + ' KB' : ''),
    });
  }

  let body;
  try {
    body = JSON.parse(text);
  } catch (e) {
    return Object.assign(base, {
      state: 'unreachable',
      detail: 'answered ' + status + ' but the body did not parse as ' + (probe.read === 'sparql' ? 'SPARQL results' : 'JSON') + (truncated ? ' (the first ' + Math.round(bytes / 1024) + ' KB were read)' : ''),
    });
  }

  if (probe.read === 'sparql') {
    const bindings = body && body.results && Array.isArray(body.results.bindings) ? body.results.bindings.length : null;
    if (bindings === null) {
      return Object.assign(base, { state: 'unreachable', detail: 'answered ' + status + ' but the body held no SPARQL bindings' });
    }
    return Object.assign(base, { state: 'working', detail: 'answered ' + status + ' with ' + bindings + ' binding(s) for a one-row query' });
  }

  const count = typeof probe.count === 'function' ? probe.count(body) : null;
  if (count === null || count === undefined) {
    return Object.assign(base, { state: 'unreachable', detail: 'answered ' + status + ' with JSON that named no ' + (probe.unit || 'records') + ', so what it holds cannot be counted' });
  }
  return Object.assign(base, {
    state: 'working',
    detail: 'answered ' + status + ' with ' + Number(count).toLocaleString('en-US') + ' ' + (probe.unit || 'record(s)'),
  });
}

/** Ask the named rows, or every row when none are named. Never asks anything not on the list. */
async function check(root, ids) {
  const state = routesState(root);
  const wanted = Array.isArray(ids) && ids.length ? new Set(ids.map(String)) : null;
  const rows = state.routes.concat(state.scrapes).filter((r) => !wanted || wanted.has(r.id));
  const results = [];
  const queue = rows.slice();
  const workers = new Array(Math.min(5, queue.length || 1)).fill(null).map(async () => {
    for (;;) {
      const row = queue.shift();
      if (!row) return;
      let result;
      try {
        result = await probeOne(row);
      } catch (e) {
        result = { id: row.id, at: new Date().toISOString(), state: 'unreachable', detail: 'the check itself failed: ' + (e && e.message ? e.message : e) };
      }
      lastCheck.set(row.id, result);
      results.push(result);
    }
  });
  await Promise.all(workers);
  results.sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return { checkedAt: new Date().toISOString(), asked: rows.length, results };
}

module.exports = { ROUTE_TYPES, NOT_VERIFIED, routesState, check, lastChecks, probeOne };
