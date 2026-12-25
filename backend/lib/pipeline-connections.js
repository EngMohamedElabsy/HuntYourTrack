'use strict';

/**
 * What is connected, and what only looks connected.
 *
 * Every row here is read from something the collector already keeps: the provider registry
 * (scripts/ingestion/providers/index.js), the board table the ingest reads
 * (scripts/ingestion/ats-jobs-ingestion.js), the run report the last fetch wrote, the shipped jobs
 * file, the curated page list inside the fetch script, and the manual rows file. Nothing is typed
 * into this module as a fact: the transport, the licence, the endpoint and the row counts are all
 * read, and a source with no record says it has no record instead of showing a number.
 *
 * The point of the page this feeds is the negative half. A source that is declared and not reading
 * anything is a row, and rows in the catalogue that no connector here produces are named with their
 * count, because "what is connected" is only answered honestly beside "what is not".
 */

const fs = require('fs');
const path = require('path');

/** The vocabulary the page uses, in one place so a row cannot invent a sixth kind of connection. */
const TRANSPORTS = [
  { id: 'api', label: 'A real API', what: 'a published endpoint that answers with records' },
  { id: 'page', label: 'A public page we parse', what: 'an HTML page fetched and read for the facts it states' },
  { id: 'reverse', label: 'An endpoint we reverse-engineered', what: 'an endpoint found by watching the site, not published for reuse' },
  { id: 'manual', label: 'Manual entry', what: 'a row a person added by hand, with the page its facts were read from' },
  { id: 'none', label: 'Not connected', what: 'named here, but reading nothing today' },
];

function readJson(root, rel) {
  try { return JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8')); } catch (e) { return null; }
}

function readText(root, rel) {
  try { return fs.readFileSync(path.join(root, rel), 'utf8'); } catch (e) { return ''; }
}

function rowsOfCatalogue(root) {
  const doc = readJson(root, 'frontend/data/courses-catalog.json');
  if (Array.isArray(doc)) return doc;
  return doc && Array.isArray(doc.courses) ? doc.courses : [];
}

function countBy(rows, keyOf) {
  const out = {};
  rows.forEach((row) => {
    const key = keyOf(row);
    if (!key) return;
    out[key] = (out[key] || 0) + 1;
  });
  return out;
}

/**
 * The curated open-courseware list and the Coursera endpoint, read out of the script that fetches
 * them. Reading the source keeps this page honest when the list changes: the count on the page is
 * the count in the file, and the endpoint named is the endpoint called.
 */
function fetchScript(root) {
  const src = readText(root, 'scripts/ingestion/reverse-api-ingestion.js');
  const start = src.indexOf('const CANONICAL_OPEN_COURSES = [');
  const end = start === -1 ? -1 : src.indexOf('\n];', start);
  const block = start !== -1 && end !== -1 ? src.slice(start, end) : '';
  const urls = [];
  const platforms = [];
  let m;
  const urlRe = /enrollmentUrl:\s*'([^']+)'/g;
  while ((m = urlRe.exec(block))) urls.push(m[1]);
  const platformRe = /platform:\s*'([^']+)'/g;
  while ((m = platformRe.exec(block))) if (platforms.indexOf(m[1]) === -1) platforms.push(m[1]);
  const api = (src.match(/https:\/\/api\.coursera\.org[^'"\s`]*/) || [])[0] || '';
  const hostMatch = api.match(/https:\/\/([^/?#]+)/);
  // The link a row carries is on the site, not the API host, so the domain is what is compared.
  const domain = hostMatch ? hostMatch[1].toLowerCase().split('.').slice(-2).join('.') : '';
  return { present: Boolean(src), api, domain, urls, platforms };
}

function providerRegistry(root) {
  try {
    // The registry the collector itself runs, not a copy: a provider added there appears here.
    const index = require(path.join(root, 'scripts', 'ingestion', 'providers', 'index.js'));
    const disabled = Array.isArray(index.disabled) ? index.disabled.slice() : [];
    const enabled = Array.prototype.slice.call(index).filter((m) => m && typeof m === 'object');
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

function termsRow(terms) {
  const t = terms || {};
  return {
    licence: t.licence || '',
    licenceUrl: t.licenceUrl || '',
    source: t.source || t.dataSource || '',
    checkedAt: t.checkedAt || '',
    reuse: t.reuse || '',
    note: t.note || '',
  };
}

/** The provider connectors, each with the licence its own spec states and the fetch record if any. */
function providerSources(root, ctx) {
  const registry = providerRegistry(root);
  const report = ctx.report;
  const byProvider = {};
  if (report && Array.isArray(report.providers)) {
    report.providers.forEach((p) => { if (p && p.provider) byProvider[String(p.provider)] = p; });
  }
  const out = [];
  const push = (module, disabled) => {
    const spec = specOf(module);
    const terms = termsRow(spec.terms);
    const name = String(spec.name || module.name || 'unnamed');
    const record = byProvider[name] || null;
    const platform = String(spec.platform || '');
    const catalogueRows = disabled ? 0 : (platform ? (ctx.platforms[platform.toLowerCase()] || 0) : 0);
    out.push({
      id: 'provider:' + name,
      name: name,
      what: platform ? platform + ', from ' + String(spec.provider || 'a provider the registry names') : '',
      transport: disabled ? 'none' : (spec.terms && spec.terms.api ? 'api' : spec.terms && spec.terms.endpoint ? 'api' : 'page'),
      endpoint: String((spec.terms && (spec.terms.api || spec.terms.endpoint)) || ''),
      licence: terms,
      connected: !disabled,
      why: disabled ? 'built and tested, but not run: the registry holds it in the disabled list' : '',
      // Two records, two ages, both shown. The connector pass and the catalogue run are different
      // events and the page used to print only the connector one, which had not run since 15
      // December while the catalogue was rewritten on the 21st. Hiding the older number behind the
      // newer one is how a screen reads current when nothing has fetched for a week, so the source
      // carries both and names the file each came from.
      lastFetch: record ? { at: String(report.generatedAt || ''), label: 'provider connector last ran', from: 'database/registry/ingestion-run-report.json' } : { at: '', label: 'provider connector last ran', from: 'no record of this source in the run report' },
      catalogueWritten: ctx.catalogueRunAt
        ? { at: ctx.catalogueRunAt, label: 'catalogue written', from: 'frontend/data/run-report.json' }
        : { at: '', label: 'catalogue written', from: 'no catalogue run report in this checkout' },
      rows: record
        ? { shipped: Number(record.accepted), fetched: Number(record.fetched), dropped: record.dropped == null ? null : Number(record.dropped), from: 'the run report, ' + String(record.status || 'no status') }
        : { shipped: catalogueRows, fetched: null, dropped: null, from: disabled
            ? 'the disabled connector produces no rows of its own; the rows this platform carries come from the enabled connector for the same platform'
            : 'counted in the shipped catalogue by platform' },
    });
  };
  registry.enabled.forEach((m) => push(m, false));
  registry.disabled.forEach((m) => push(m, true));
  return { rows: out, error: registry.error };
}

/**
 * What each board's own terms page said when it was read on 2026-12-22.
 *
 * Every page read is the customer terms that govern the employer's use of the board; none of them
 * grants a third party the right to read the postings feed. So the status is unknown with the page
 * named, rather than a licence invented for it. Two pages answered nothing to a script and say so.
 */
const BOARD_TERMS = {
  ashby: { url: 'https://www.ashbyhq.com/terms', what: "Ashby's customer terms, which govern the employer's use and grant no right to a third party reading the postings feed" },
  smartrecruiters: { url: 'https://www.smartrecruiters.com/terms/', what: "SmartRecruiters' customer terms, which forbid a customer's automated agents stripping or mining data from the applications and grant no third-party right to the feed" },
  workable: { url: 'https://www.workable.com/terms', what: "Workable's customer terms, which govern the employer's use and grant no third-party right to the feed" },
  recruitee: { url: 'https://www.recruitee.com/terms', what: "Recruitee's subscriber agreement, which governs the customer's use and grants no third-party right to the feed" },
  lever: { url: 'https://www.lever.co/terms', what: 'Lever served a legal-centre page with no terms text to a script' },
  greenhouse: { url: '', what: 'greenhouse.io/terms answered no page to a script' },
  amazon: { url: '', what: 'amazon.jobs/en/terms answered no page to a script' },
};

function boardLicence(family) {
  const terms = BOARD_TERMS[family];
  if (!terms) {
    return { licence: '', licenceUrl: '', source: '', checkedAt: '', reuse: 'unknown', note: "The board serves its own postings and no terms page for it has been read." };
  }
  return {
    licence: '',
    licenceUrl: terms.url,
    source: terms.url,
    checkedAt: '2026-12-22',
    reuse: 'unknown',
    note: terms.what + '. The repository states no licence for it: recorded as unknown on 2026-12-22, and the row keeps the apply link.',
  };
}

/** The applicant-tracking families the ingest reads, with the boards and the rows each produced. */
function boardSources(root, ctx) {
  const table = boardTable(root);
  const families = {};
  table.boards.forEach((b) => {
    const family = String((b && b.source) || 'unnamed');
    families[family] = families[family] || { family, boards: 0 };
    families[family].boards += 1;
  });
  const rows = Object.keys(families).sort().map((family) => {
    const shipped = ctx.jobSources[family] || 0;
    return {
      id: 'board:' + family,
      name: family,
      what: families[family].boards + ' board(s) in the table the ingest reads',
      transport: 'api',
      endpoint: '',
      licence: boardLicence(family),
      connected: true,
      why: '',
      lastFetch: { at: ctx.jobsMeta ? String(ctx.jobsMeta.generated || '') : '', from: 'frontend/data/jobs-live.json meta.generated' },
      rows: { shipped, fetched: null, dropped: null, from: 'counted in frontend/data/jobs-live.json by source' },
      boards: families[family].boards,
    };
  });
  return { rows, error: table.error };
}

function courseraSource(root, ctx) {
  const script = ctx.script;
  const rows = ctx.platforms.coursera || 0;
  return {
    id: 'api:coursera',
    name: 'Coursera public catalogue API',
    what: 'paginated through api.coursera.org/api/courses.v1 by scripts/ingestion/reverse-api-ingestion.js',
    transport: 'api',
    endpoint: String(script.api || '').split('?')[0],
    licence: { licence: '', licenceUrl: 'https://www.coursera.org/about/terms', source: 'https://www.coursera.org/about/terms', checkedAt: '2026-12-22', reuse: 'not-permitted', note: "The repository states no licence for this endpoint, and Coursera's terms forbid content or data scraping by automated means: they grant no right to the catalogue endpoint this fetch reads, which is undocumented. The rows stay because the endpoint is what the catalogue is built from, and the record says what the terms say rather than what the repository would prefer." },
    connected: Boolean(script.api),
    why: script.api ? '' : 'the fetch script names no Coursera endpoint',
    lastFetch: { at: '', from: 'the fetch writes no dated record of this source; the run report covers the provider connectors only' },
    rows: { shipped: rows, fetched: null, dropped: null, from: 'counted in the shipped catalogue by platform' },
  };
}

function curatedSource(root, ctx) {
  const script = ctx.script;
  const urls = script.urls || [];
  const set = new Set(urls);
  const shipped = ctx.catalogueRows.filter((row) => set.has(String(row.enrollmentUrl || '')) || set.has(String(row.source_url || ''))).length;
  return {
    id: 'page:curated',
    name: 'Curated open-courseware pages',
    what: urls.length + ' page(s) named in the fetch script, each fetched and read for its title and its og:image',
    transport: 'page',
    endpoint: '',
    licence: { licence: '', licenceUrl: '', source: '', checkedAt: '2026-12-22', reuse: 'unknown', note: 'The repository states no licence per page: each page belongs to the institution that publishes it, and none has been read for its terms. ' + (script.platforms.length ? 'The list names: ' + script.platforms.join(', ') + '.' : '') },
    connected: urls.length > 0,
    why: urls.length ? '' : 'the fetch script holds no curated list',
    lastFetch: { at: '', from: 'no dated record: the fetch script keeps no run log of this list' },
    rows: { shipped, fetched: null, dropped: null, from: 'catalogue rows whose link is one of the ' + urls.length + ' declared URLs' },
  };
}

function manualSource(root, ctx) {
  const doc = readJson(root, 'frontend/data/manual-postings.json');
  const rows = doc && Array.isArray(doc.rows) ? doc.rows : null;
  return {
    id: 'manual:postings',
    name: 'Rows added by hand',
    what: 'a person added them for providers no collector reaches; each one records who added it, when, and the page its facts were read from',
    transport: 'manual',
    endpoint: '',
    licence: { licence: '', licenceUrl: '', source: '', checkedAt: '2026-12-22', reuse: 'unknown', note: 'A manual row is not covered by a licence and the repository states no licence for it: it records the page it was read from and the status of its link.' },
    connected: true,
    why: '',
    lastFetch: { at: doc && doc.generated ? String(doc.generated) : '', from: 'frontend/data/manual-postings.json generated' },
    rows: { shipped: rows ? rows.length : 0, fetched: null, dropped: null, from: 'the rows in frontend/data/manual-postings.json' },
  };
}

/**
 * The platforms in the catalogue that no source above accounts for. A row here is data with no
 * live collector behind it, which is the thing a "what is connected" page exists to say.
 *
 * Attribution is mechanical, in this order: a row whose link is one of the curated URLs belongs to
 * the curated list; a row whose link is on the API's own host belongs to that API; a row whose
 * platform is the platform a provider connector declares belongs to that connector. Everything
 * left over is counted here by platform, so the negative half of the page has numbers under it.
 */
/**
 * The platforms the connector registry names, lower-cased. The registry answers a different
 * question from the ingestion sources (which providers the catalogue claims to cover, not which
 * ones a collector pulls), and the two lists do not overlap, so a row whose provider is a known
 * connector must not be counted as one "no connector produces". This is the same union
 * scripts/verify/records.js courseSourceMap() builds; a test asserts the two agree.
 */
function registryPlatforms(root) {
  const doc = readJson(root, 'frontend/data/provider-connectors.json');
  const rows = doc && Array.isArray(doc.rows) ? doc.rows : [];
  return new Set(rows.map((r) => String((r && r.provider) || '').trim().toLowerCase()).filter(Boolean));
}

function unaccounted(root, ctx, sources) {
  const declared = new Set();
  registryPlatforms(root).forEach((p) => declared.add(p));
  sources.forEach((s) => {
    if (s.id.indexOf('provider:') === 0 && s.what) declared.add(s.what.split(',')[0].trim().toLowerCase());
  });
  const curatedUrls = new Set(ctx.script.urls || []);
  const curatedPlatforms = new Set((ctx.script.platforms || []).map((p) => String(p).toLowerCase()));
  const apiDomain = String(ctx.script.domain || '');
  const byPlatform = {};
  let curated = 0;
  ctx.catalogueRows.forEach((row) => {
    const url = String(row.enrollmentUrl || row.source_url || '');
    const platform = String(row.platform || 'no platform named').toLowerCase();
    if (declared.has(platform)) return;
    // A row a curated list or the reverse API produces is accounted for, but by a different
    // mechanism from a connector platform. It is counted on its own line so the headline number
    // answers one question - does any connector or platform map name this row - and the same
    // question the verifier answers.
    if (curatedUrls.has(url) || (apiDomain && url.toLowerCase().indexOf(apiDomain) !== -1) || curatedPlatforms.has(platform)) {
      curated += 1;
      return;
    }
    byPlatform[platform] = (byPlatform[platform] || 0) + 1;
  });
  const list = Object.keys(byPlatform)
    .map((name) => ({ name, rows: byPlatform[name] }))
    .sort((a, b) => b.rows - a.rows);
  // One headline number, answering one question: does any connector or platform map name this row.
  // The rows a curated list produces are inside that total and named on their own line, so the
  // number the tile prints is the number the verifier reports.
  if (curated) list.push({ name: 'produced by a curated list or the reverse API', rows: curated });
  return { list, total: list.reduce((n, r) => n + r.rows, 0), curated };
}

/** The whole answer: every source, its transport, its licence, its last fetch, and what is missing. */
function connectionsState(root) {
  const report = readJson(root, 'database/registry/ingestion-run-report.json');
  // the catalogue's own run, which is a later and separate record from the connector pass above
  const catalogueRun = readJson(root, 'frontend/data/run-report.json');
  const jobs = readJson(root, 'frontend/data/jobs-live.json');
  const catalogueRows = rowsOfCatalogue(root);
  const ctx = {
    report,
    catalogueRunAt: catalogueRun && catalogueRun.generatedAt ? String(catalogueRun.generatedAt) : '',
    jobsMeta: jobs && jobs.meta ? jobs.meta : null,
    jobSources: jobs && Array.isArray(jobs.jobs) ? countBy(jobs.jobs, (j) => String(j.source || '')) : {},
    catalogueRows,
    platforms: countBy(catalogueRows, (r) => String(r.platform || '').toLowerCase()),
    script: fetchScript(root),
  };

  const providers = providerSources(root, ctx);
  const boards = boardSources(root, ctx);
  const sources = providers.rows.concat(boards.rows, [courseraSource(root, ctx), curatedSource(root, ctx), manualSource(root, ctx)]);
  const gaps = unaccounted(root, ctx, sources);

  /* WHAT EACH SOURCE'S TERMS ALLOW, AND WHAT WE WERE ACTUALLY REFUSED.
   *
   * The console showed a licence column built from each connector's own spec, which says what the
   * terms permit. It never showed database/registry/enrichment-terms.json, which says which hosts
   * the reader was refused - readable false, the reason and the URL those terms were read from. A
   * reader could see the rules and not what we did with them. Both are on the same row now, one row
   * per host, and a host the two records describe differently is flagged rather than reconciled
   * here: picking one would hide the disagreement, which is the fault this whole file exists to
   * prevent. */
  const terms = readTerms(root);
  const hostOf = (value) => String(value || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  for (const source of sources) {
    const entry = terms.byHost.get(hostOf(source.host || source.licenceUrl || source.source || ''))
      || terms.byHost.get(hostOf(source.name || ''));
    if (!entry) continue;
    source.readable = entry.readable;
    source.refused = entry.readable === false;
    source.refusedReason = entry.reason || entry.note || '';
    source.termsSource = entry.source || '';
    source.termsChecked = entry.checked || '';
    source.takes = entry.takes || '';
    /* a spec that states a licence while the terms record says the host may not be read is a
       disagreement, and the reader is told both facts */
    if (source.refused && (source.licence || '').trim()) source.disagreement = 'the connector states a licence and the terms record says the host may not be read';
  }
  /* a host the terms record names that no connector row covers is still a row: it is a refusal we
     made, and a refusal nobody can see is a refusal nobody can check */
  for (const [host, entry] of terms.byHost) {
    if (sources.some((source) => hostOf(source.host || source.licenceUrl || source.source || source.name || '') === host)) continue;
    /* A HOST ROW CARRIES THE SAME THREE ANSWERS AS A CONNECTOR ROW, and until 25 December it carried
       none of them: no transport, an empty licence object and a rows block with no `from`. It is the
       row for a host the terms record names and no connector covers, so the answers are the honest
       ones rather than filled in - nothing reads this host, therefore its transport is 'none', it
       contributes no rows of its own, and no licence is stated for it. What the terms record does say
       about it (whether it may be read, what a reader would take) stays on the row where it was
       already: `refused`, `refusedReason`, `termsSource`, `termsChecked`, `takes`. */
    sources.push({
      /* an id, because a row nothing can name is a row nothing can be checked against: every other
         row here is addressed as `<kind>:<name>`, and the checks select on it */
      id: `host:${host}`,
      name: host,
      connected: false,
      why: entry.readable === false ? 'not read: the terms record says this host may not be read' : 'readable, but no connector reads it today',
      host,
      transport: 'none',
      licence: {
        licence: '',
        licenceUrl: entry.source || '',
        source: entry.source || '',
        checkedAt: entry.checked || '',
        note: 'No licence is stated for this host in database/registry/enrichment-terms.json, which records only whether the host may be read and what a reader would take from it; no connector reads it today, so the row states no licence rather than guessing one.',
      },
      licenceUrl: entry.source || '',
      readable: entry.readable,
      refused: entry.readable === false,
      refusedReason: entry.reason || entry.note || '',
      termsSource: entry.source || '',
      termsChecked: entry.checked || '',
      takes: entry.takes || '',
      rows: {
        shipped: 0,
        fetched: 0,
        from: 'no connector reads this host, so it contributes no rows of its own; the terms record it comes from is database/registry/enrichment-terms.json',
      },
    });
  }
  sources.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));

  const notConnected = sources.filter((s) => !s.connected).map((s) => ({
    name: s.name, why: s.why || 'declared, but reading nothing today', transport: 'none', rowsShipped: s.rows ? s.rows.shipped : null,
  }));

  return {
    readAt: new Date().toISOString(),
    transports: TRANSPORTS,
    sources,
    notConnected,
    unaccounted: gaps,
    counts: {
      sources: sources.length,
      connected: sources.filter((s) => s.connected).length,
      notConnected: notConnected.length,
      unaccountedRows: gaps.total,
      catalogueRows: catalogueRows.length,
    },
    errors: [providers.error, boards.error].filter(Boolean),
    readFrom: [
      'scripts/ingestion/providers/index.js, and each provider module\'s own spec()',
      'scripts/ingestion/ats-jobs-ingestion.js, its BOARDS table',
      'database/registry/ingestion-run-report.json',
      'frontend/data/jobs-live.json',
      'frontend/data/courses-catalog.json',
      'frontend/data/manual-postings.json',
      'scripts/ingestion/reverse-api-ingestion.js, its endpoint and its curated list',
      'database/registry/enrichment-terms.json, the hosts the reader may and may not read',
    ],
  };
}

/** database/registry/enrichment-terms.json, by host: what the reader may read, and what it was refused */
function readTerms(root) {
  const byHost = new Map();
  const doc = readJson(root, 'database/registry/enrichment-terms.json');
  for (const entry of (doc && Array.isArray(doc.hosts) ? doc.hosts : [])) {
    const host = String((entry && entry.host) || '').toLowerCase().replace(/^www\./, '');
    if (host) byHost.set(host, entry);
  }
  return { byHost, recorded: doc && doc.recorded ? String(doc.recorded) : '' };
}

module.exports = { TRANSPORTS, connectionsState, registryPlatforms, readTerms };
