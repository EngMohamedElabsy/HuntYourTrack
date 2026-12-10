#!/usr/bin/env node
'use strict';
/**
 * The verification pass: fetch every record's own page and check the record against it.
 *
 * No API key and no model: a plain HTTP GET, then a string comparison. A record is verified when
 * its page answers 200 and carries the record's own title. That is a narrow claim on purpose, and
 * the findings column says exactly what was compared, so nobody has to trust a tick.
 *
 * How the judgement is made, before anyone reads a run as a verdict on the catalogue. The rule is a
 * title comparison on the page the record points at: 200, and the record's own title found on that
 * page word for word, or a measured word overlap of 0.8 or more when the page has been renamed. A
 * page that answers 200 and carries neither the title nor its words reads as mismatch, which is the
 * right answer for a page that now serves something else and the wrong answer for a source whose
 * page is rendered for a person rather than for a plain GET. Redirects are followed and the landed
 * URL is kept in the findings when it differs from the record's, so a /learn/ URL that lands on
 * /projects/ can still pass on its title. A run's row records how many records it checked, never
 * how many the catalogue holds: a pass with a small --limit is a small pass, and reading it as a
 * statement about the whole catalogue is the mistake this note exists to prevent.
 *
 * What it will not do:
 *   - mark a record verified that was not fetched. A timeout is 'error', not 'ok'.
 *   - treat a feed answering as proof. The feed is how a record arrived; this pass reads the page
 *     the record points at, which is the thing a visitor will click.
 *   - touch a record's content. It writes the verification columns and the run's own rows.
 *
 * Usage:
 *   node scripts/verify/records.js [--limit=50] [--source=greenhouse] [--kind=course|job]
 *                                  [--timeout=15000] [--concurrency=6] [--dry-run]
 *
 * The fetch is injectable (`verifyRecords({ fetchPage })`) so the test can run the whole path
 * against real tables without reaching the network.
 */

const { queryAll, one, query } = require('../../backend/db/mysql');

const DEFAULT_TIMEOUT_MS = 15000;
const TITLE_MATCH_CHARS = 60;
const USER_AGENT = 'HuntYourTrack verification (+https://huntyourtrack.com)';

/** lower-case, punctuation flattened to single spaces: what a title comparison can survive */
function normaliseText(value) {
  return String(value === null || value === undefined ? '' : value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** does the page carry the record's title, compared on the first stretch of it */
function titleFoundIn(pageText, title) {
  const wanted = normaliseText(title).slice(0, TITLE_MATCH_CHARS).trim();
  if (!wanted) return false;
  return normaliseText(pageText).includes(wanted);
}

/**
 * The record's own words, minus the ones that carry no meaning on their own. A page that has been
 * renamed or given a subtitle still carries the record's words, and a page that now serves
 * something else does not: that is the difference the word check is here to see.
 */
const STOPWORDS = new Set(['the', 'and', 'for', 'with', 'from', 'into', 'your', 'you', 'this', 'that',
  'are', 'was', 'were', 'its', 'his', 'her', 'their', 'our', 'not', 'but', 'all', 'any', 'can', 'will',
  'course', 'courses', 'training', 'learn', 'learning', 'online', 'free', 'certificate']);

function significantWords(text) {
  return normaliseText(text).split(' ').filter((word) => word.length >= 3 && !STOPWORDS.has(word));
}

/** the share of the record's own words that the page carries, 0 to 1 */
function wordOverlap(pageText, title) {
  const wanted = [...new Set(significantWords(title))];
  if (!wanted.length) return 0;
  const page = new Set(significantWords(pageText));
  const found = wanted.filter((word) => page.has(word)).length;
  return Number((found / wanted.length).toFixed(2));
}

/** the page's own <title>, for the findings a person reads */
function pageTitleOf(body) {
  const match = /<title[^>]*>([\s\S]{0,300}?)<\/title>/i.exec(String(body || ''));
  return match ? match[1].replace(/\s+/g, ' ').trim() : null;
}

/**
 * The whole judgement, in one place and with no I/O: given a record and what the fetch returned,
 * what is this record's verification status?
 */
function classify(record, response) {
  if (!response || response.error) {
    return {
      status: 'error',
      httpStatus: null,
      findings: { url: record.url, error: String((response && response.error) || 'no response'), comparedOn: 'http' },
    };
  }
  const httpStatus = Number(response.status);
  const landed = response.url || record.url;
  const findings = {
    url: record.url,
    landedUrl: landed !== record.url ? landed : undefined,
    httpStatus,
    lookedFor: normaliseText(record.title).slice(0, TITLE_MATCH_CHARS),
    pageTitle: pageTitleOf(response.body),
  };
  if (httpStatus === 404 || httpStatus === 410) {
    return { status: 'missing', httpStatus, findings: { ...findings, comparedOn: 'http' } };
  }
  if (httpStatus !== 200) {
    return { status: 'error', httpStatus, findings: { ...findings, comparedOn: 'http' } };
  }
  const found = titleFoundIn(response.body, record.title);
  if (found) {
    return { status: 'ok', httpStatus, findings: { ...findings, comparedOn: 'title', titleFound: true, matchedOn: 'title' } };
  }
  // the page answered and does not carry the title word for word. A renamed page still carries the
  // record's own words; a page that now serves something else does not. 0.8 is the line, and the
  // measured overlap goes into the findings either way so the call can be checked.
  const overlap = wordOverlap(`${findings.pageTitle || ''} ${response.body || ''}`, record.title);
  const byWords = overlap >= 0.8;
  return {
    status: byWords ? 'ok' : 'mismatch',
    httpStatus,
    findings: { ...findings, comparedOn: byWords ? 'words' : 'title', titleFound: false, matchedOn: byWords ? 'words' : null, wordOverlap: overlap },
  };
}

/**
 * Fetch the record's page, classify it, and ask once more before a 404/410 is written down.
 *
 * A 404/410 is a claim that the page is gone, and providers hand one out for a moment's trouble:
 * a Lever posting answered 410 at 08:53 and 200 to the same agent at 09:30 the same morning. One
 * GET is not enough evidence for that claim, so the answer is re-asked and the first one is kept
 * in the findings either way. A retry that itself fails leaves the first verdict standing, because
 * a network error on the second attempt says nothing about the page.
 */
async function verdictFor(record, fetchPage) {
  let response;
  try {
    response = await fetchPage(record.url);
  } catch (err) {
    response = { error: String((err && err.message) || err) };
  }
  const first = classify(record, response);
  if (first.status !== 'missing') return first;
  let again;
  try {
    again = await fetchPage(record.url);
  } catch (err) {
    again = { error: String((err && err.message) || err) };
  }
  const second = classify(record, again);
  if (second.status === 'error') {
    return { ...first, findings: { ...first.findings, reasked: true, retryError: again.error } };
  }
  return { ...second, findings: { ...second.findings, reasked: true, firstHttpStatus: first.httpStatus } };
}

/** a real GET, following redirects, with a hard timeout */
async function defaultFetchPage(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml' },
    });
    const body = await res.text();
    return { status: res.status, url: res.url || url, body };
  } catch (err) {
    return { error: err && err.name === 'AbortError' ? `timed out after ${timeoutMs}ms` : String((err && err.message) || err) };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The connector registry, as the catalogue's coverage claim: one row per provider, with the
 * connector type that says how (or whether) it can be reached.
 */
function connectorRegistry() {
  const fs = require('fs');
  const path = require('path');
  const file = path.join(__dirname, '..', '..', 'frontend', 'data', 'provider-connectors.json');
  try {
    const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(doc.rows) ? doc.rows : [];
  } catch {
    return [];
  }
}

/**
 * Which source a course row came from: the union of the two maps the repository keeps.
 *
 * The ingestion map (scripts/ingestion/providers) names the platforms a collector actually pulls.
 * The connector registry names the providers the catalogue claims to cover. They answer different
 * questions and neither is wrong, but they overlap in nothing: the ingestion map names two
 * platforms, the registry's providers name twelve others, so consulting only the ingestion map
 * reported 6,718 rows as unsourced when 6,578 of them had a named connector - a false number, and
 * false in the direction that makes the data look worse than it is. Both are consulted here; no
 * file is edited. A row whose platform neither map names is genuinely unsourced and still falls
 * back to 'provider-site'.
 */
async function courseSourceMap({ registry = null } = {}) {
  const connectors = require('../../scripts/ingestion/providers');
  const map = new Map();
  for (const mod of connectors.concat(connectors.disabled || [])) {
    const spec = mod.spec();
    if (spec.platform) map.set(String(spec.platform), String(spec.name));
  }
  const rows = registry || connectorRegistry();
  for (const row of rows) {
    const platform = String((row && row.provider) || '').trim();
    if (!platform || map.has(platform)) continue;
    map.set(platform, String(row.provider_slug || platform));
  }
  return map;
}

/** the rows whose only connector records no way to reach it: named coverage that is not coverage */
function unreachableConnectors(registry = connectorRegistry()) {
  return registry
    .filter((row) => String((row && row.connector_type) || '') === 'unknown')
    .map((row) => String(row.provider || '').trim())
    .filter(Boolean);
}

async function recordsToVerify({ limit, sourceKey, kind }) {
  const out = [];
  if (kind !== 'job') {
    const platformMap = await courseSourceMap();
    const rows = await queryAll(
      `SELECT id, title, enrollment_url AS url, platform FROM courses
        WHERE enrollment_url IS NOT NULL AND enrollment_url <> ''
        ORDER BY id LIMIT ?`,
      [limit]
    );
    for (const row of rows) {
      const source = platformMap.get(String(row.platform || '')) || 'provider-site';
      if (sourceKey && source !== sourceKey) continue;
      out.push({ recordKind: 'course', id: row.id, title: row.title, url: row.url, sourceKey: source });
    }
  }
  if (kind !== 'course') {
    // --limit is a total budget: the courses already took their share of it
    const remaining = Math.max(0, limit - out.length);
    if (!remaining) return out;
    const rows = await queryAll(
      `SELECT id, title, apply_url AS url, source FROM jobs
        WHERE apply_url IS NOT NULL AND apply_url <> ''
        ORDER BY id LIMIT ?`,
      [remaining]
    );
    for (const row of rows) {
      const source = String(row.source || 'unknown');
      if (sourceKey && source !== sourceKey) continue;
      out.push({ recordKind: 'job', id: row.id, title: row.title, url: row.url, sourceKey: source });
    }
  }
  return out;
}

async function mapWithConcurrency(items, limit, worker) {
  let index = 0;
  const runners = Array.from({ length: Math.max(1, limit) }, async () => {
    while (index < items.length) {
      const current = items[index];
      index += 1;
      await worker(current);
    }
  });
  await Promise.all(runners);
}

/**
 * Runs the pass. Returns the run's totals; writes one verification_runs row, one
 * record_verifications row per record, and the per-source check time and status, so a source that
 * came back unknown or broken still shows that it was checked and when.
 */
async function verifyRecords(options = {}) {
  const limit = Math.max(1, Number(options.limit || 50));
  const timeoutMs = Math.max(1000, Number(options.timeoutMs || DEFAULT_TIMEOUT_MS));
  const concurrency = Math.max(1, Number(options.concurrency || 6));
  const fetchPage = options.fetchPage || ((url) => defaultFetchPage(url, timeoutMs));
  const sourceKey = options.sourceKey || null;
  const kind = options.kind || null;
  const dryRun = Boolean(options.dryRun);

  const records = await recordsToVerify({ limit, sourceKey, kind });
  const totals = { recordsTotal: records.length, checked: 0, ok: 0, mismatch: 0, missing: 0, error: 0 };
  if (!records.length) return { ...totals, runId: null, bySource: {} };

  if (dryRun) {
    return { ...totals, runId: null, bySource: {}, wouldCheck: records.map((r) => `${r.recordKind}:${r.id} ${r.url}`) };
  }

  const run = await query(
    'INSERT INTO verification_runs (started_at, source_key, records_total, status) VALUES (NOW(), ?, ?, ?)',
    [sourceKey, records.length, 'running']
  );
  const runId = Number(run.insertId);

  const bySource = new Map();
  const note = (source, status) => {
    const entry = bySource.get(source) || { checked: 0, ok: 0, mismatch: 0, missing: 0, error: 0 };
    entry.checked += 1;
    entry[status] += 1;
    bySource.set(source, entry);
  };

  await mapWithConcurrency(records, concurrency, async (record) => {
    const verdict = await verdictFor(record, fetchPage);
    await query(
      `INSERT INTO record_verifications
         (run_id, record_kind, record_id, source_key, url, checked_at, status, http_status, landed_url, findings)
       VALUES (?, ?, ?, ?, ?, NOW(), ?, ?, ?, ?)`,
      [runId, record.recordKind, record.id, record.sourceKey, String(record.url).slice(0, 1000), verdict.status,
        verdict.httpStatus, verdict.findings.landedUrl ? String(verdict.findings.landedUrl).slice(0, 1000) : null,
        JSON.stringify(verdict.findings)]
    );
    // the record's own columns say when it was last seen to be there, and nothing more
    if (verdict.status === 'ok') {
      const table = record.recordKind === 'course' ? 'courses' : 'jobs';
      const column = record.recordKind === 'course' ? 'verified_at' : 'verification';
      const value = record.recordKind === 'course' ? new Date() : `page loaded HTTP 200 on ${new Date().toISOString().slice(0, 10)}`;
      await query(`UPDATE ${table} SET ${column} = ? WHERE id = ?`, [value, record.id]);
    }
    totals.checked += 1;
    totals[verdict.status] += 1;
    note(record.sourceKey, verdict.status);
  });

  const failed = totals.mismatch + totals.missing + totals.error;
  const runStatus = failed === 0 ? 'ok' : (totals.ok === 0 ? 'failed' : 'partial');
  await query(
    `UPDATE verification_runs
        SET finished_at = NOW(), checked = ?, ok_count = ?, mismatch_count = ?, missing_count = ?,
            error_count = ?, status = ?, note = ?
      WHERE id = ?`,
    [totals.checked, totals.ok, totals.mismatch, totals.missing, totals.error, runStatus,
      failed ? `${failed} record(s) did not verify: ${totals.mismatch} mismatch, ${totals.missing} missing, ${totals.error} error` : null,
      runId]
  );

  // every source the run touched records that it was checked and when, whatever the answer was:
  // an unknown or broken source that was looked at is a different fact from one never looked at
  for (const [source, counts] of bySource) {
    const sourceStatus = counts.ok === counts.checked ? 'ok' : (counts.ok === 0 ? 'failed' : 'partial');
    await query(
      `UPDATE connector_sources
          SET last_check_at = NOW(), last_check_status = ?
        WHERE source_key = ?`,
      [sourceStatus, source]
    );
  }

  return { ...totals, runId, status: runStatus, bySource: Object.fromEntries(bySource) };
}

async function main() {
  const args = { limit: 50, sourceKey: null, kind: null, timeoutMs: DEFAULT_TIMEOUT_MS, concurrency: 6, dryRun: false };
  for (const raw of process.argv.slice(2)) {
    const [flag, value] = raw.replace(/^--/, '').split('=');
    if (flag === 'limit') args.limit = Number(value);
    else if (flag === 'source') args.sourceKey = value;
    else if (flag === 'kind') args.kind = value;
    else if (flag === 'timeout') args.timeoutMs = Number(value);
    else if (flag === 'concurrency') args.concurrency = Number(value);
    else if (flag === 'dry-run') args.dryRun = true;
  }
  const result = await verifyRecords(args);
  if (args.dryRun) {
    console.log(`[verify] dry run: ${result.recordsTotal} record(s) would be checked`);
    for (const line of result.wouldCheck || []) console.log(`  ${line}`);
    return;
  }
  console.log(`[verify] run ${result.runId}: ${result.checked} checked of ${result.recordsTotal} (${result.status}) ` +
    `— ok ${result.ok}, mismatch ${result.mismatch}, missing ${result.missing}, error ${result.error}`);
  for (const [source, counts] of Object.entries(result.bySource || {})) {
    console.log(`  ${source}: ${counts.checked} checked, ${counts.ok} ok, ${counts.mismatch} mismatch, ${counts.missing} missing, ${counts.error} error`);
  }
  process.exitCode = result.status === 'ok' ? 0 : 0; // a failed verification is a finding, not a crash
}

if (require.main === module) {
  main().catch((err) => { console.error('[verify] failed:', err.message); process.exit(1); });
}

module.exports = { verifyRecords, verdictFor, classify, titleFoundIn, normaliseText, pageTitleOf, recordsToVerify, courseSourceMap, connectorRegistry, unreachableConnectors };
