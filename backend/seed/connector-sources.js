'use strict';
/**
 * The sources, and the terms each one carries.
 *
 * A provider row answers "where do this provider's courses come from". This table answers the
 * other question: who owns what we pulled, and what may we show of it. One row per source, and a
 * source is a thing with terms: a provider connector, an employer ATS board, the platform
 * catalogue, or the site crawl.
 *
 * Where the answers come from, and nothing else:
 *   scripts/ingestion/providers/*.js   each connector's spec().terms, which is the only place in
 *                                      this repository where a licence is stated as a fact
 *   the jobs table                     which ATS sources actually produced postings, and how many
 *   the courses table                  how many rows carry a connector's own platform name
 *
 * A source whose terms nobody has read is 'unknown', with the reason spelled out. It is never
 * promoted to 'licensed' because a feed answered: a feed answering says the source is reachable,
 * not that it may be republished. The six employer ATS boards and the platform catalogue are all
 * in that state today, and the table says so rather than leaving a blank a reader could misread.
 *
 * Re-seeding refreshes what the code and the catalogue say. It never touches last_check_at or
 * last_check_status: those describe a check that ran, and a seed is not a check.
 */

const path = require('path');

const { queryAll, one } = require('../db/mysql');

const ROOT = path.join(__dirname, '..', '..');
const CONNECTORS = path.join(ROOT, 'scripts', 'ingestion', 'providers');
const ATS = path.join(ROOT, 'scripts', 'ingestion', 'ats-jobs-ingestion.js');

/** the words the admin shows for each ATS, matching the collector's own labels */
const ATS_LABELS = {
  greenhouse: 'Greenhouse public job board API',
  lever: 'Lever public postings API',
  ashby: 'Ashby public job board API',
  workable: 'Workable public job board API',
  smartrecruiters: 'SmartRecruiters public postings API',
  recruitee: 'Recruitee public job board API',
  amazon: 'Amazon.jobs search feed',
};

/**
 * What a source's own terms allow, mapped onto the three states the table holds.
 * 'permitted-with-conditions' is licensed, because the conditions are what terms_display is for:
 * the licence is real and the reader is shown what it requires.
 */
function licenceStatusOf(terms) {
  const reuse = String((terms && terms.reuse) || '').trim().toLowerCase();
  if (reuse === 'permitted' || reuse === 'permitted-with-conditions') return 'licensed';
  if (reuse === 'not-permitted' || reuse === 'prohibited') return 'unlicensed';
  return 'unknown';
}

/** one row per connector module, built and disabled alike: a connector that exists has terms */
function connectorSources() {
  const registry = require(CONNECTORS);
  const disabled = registry.disabled || [];
  const modules = registry.map((mod) => ({ mod, enabled: true })).concat(disabled.map((mod) => ({ mod, enabled: false })));
  return modules.map(({ mod, enabled }) => {
    const spec = mod.spec();
    const terms = spec.terms || {};
    return {
      source_key: String(spec.name || '').trim(),
      label: String(spec.platform || spec.name || '').trim(),
      kind: 'platform-partner',
      licence_status: licenceStatusOf(terms),
      licence_name: terms.licence ? String(terms.licence) : null,
      licence_url: terms.licenceUrl ? String(terms.licenceUrl) : null,
      // the note is the connector's own sentence about what it may carry and why; it is the text
      // the admin can show without paraphrasing a licence it did not read
      terms_display: terms.note ? String(terms.note) : null,
      terms_url: terms.source ? String(terms.source) : null,
      terms_checked_at: terms.checkedAt ? String(terms.checkedAt) : null,
      platform: spec.platform ? String(spec.platform) : null,
      // a connector that does not run pulled nothing; that is not zero, it is unanswered
      enabled,
      unknown_reason: licenceStatusOf(terms) === 'unknown' ? 'the connector states no reuse terms' : null,
    };
  });
}

/**
 * What each board's own terms page said when it was read on 2026-12-22, and what that means.
 *
 * None of them grants a third party the right to read the board's postings feed: every page read
 * is the customer terms that govern the employer's own use of the board. So the status stays
 * `unknown` and the reason says which page was read and what it is, rather than a permissive note
 * written over a document that says nothing of the kind. Two pages answered nothing to a script
 * and are recorded that way.
 */
const BOARD_TERMS = {
  ashby: { url: 'https://www.ashbyhq.com/terms', read: "Ashby's customer terms of service, which govern the employer's use of Ashby and grant no right to a third party reading the public postings feed" },
  smartrecruiters: { url: 'https://www.smartrecruiters.com/terms/', read: "SmartRecruiters' customer terms, which forbid a customer introducing automated agents that strip or mine data from the applications and grant no third-party right to the postings feed" },
  workable: { url: 'https://www.workable.com/terms', read: "Workable's customer terms, which govern the employer's use of Workable and grant no third-party right to the postings feed" },
  recruitee: { url: 'https://www.recruitee.com/terms', read: "Recruitee's (Tellent's) subscriber agreement, which governs the customer's use and grants no third-party right to the postings feed" },
  lever: { url: 'https://www.lever.co/terms', read: 'Lever served a legal-centre page with no terms text to a script, so nothing is claimed from it' },
  greenhouse: { url: '', read: 'greenhouse.io/terms answered no page to a script on 2026-12-22, so nothing is claimed from it' },
  amazon: { url: '', read: 'amazon.jobs/en/terms answered no page to a script on 2026-12-22, so nothing is claimed from it' },
};

/** the ATS systems that actually produced a posting, with how many each contributed */
async function atsSources() {
  const { BOARDS } = require(ATS);
  const sources = [...new Set((BOARDS || []).map((board) => String(board.source || '').trim()).filter(Boolean))];
  const counted = await queryAll('SELECT source, COUNT(*) AS n FROM jobs WHERE source IS NOT NULL GROUP BY source');
  const bySource = new Map(counted.map((row) => [String(row.source), Number(row.n)]));
  return sources.map((source) => ({
    source_key: source,
    label: ATS_LABELS[source] || source,
    kind: 'ats',
    licence_status: 'unknown',
    licence_name: null,
    licence_url: null,
    terms_display: null,
    terms_url: (BOARD_TERMS[source] && BOARD_TERMS[source].url) || null,
    terms_checked_at: BOARD_TERMS[source] ? '2026-12-22' : null,
    platform: null,
    records_pulled: bySource.has(source) ? bySource.get(source) : 0,
    unknown_reason: BOARD_TERMS[source]
      ? `${BOARD_TERMS[source].read}. Recorded as unknown on 2026-12-22, not as a licence.`
      : "the board's terms are not on file in this repository",
  }));
}

/** the two sources that have no connector module: where the platform rows and the crawled rows came from */
function catalogueSources() {
  return [
    {
      source_key: 'coursera-catalogue',
      label: 'Coursera partner catalogue',
      kind: 'platform-partner',
      licence_status: 'unknown',
      licence_name: null,
      licence_url: null,
      terms_display: null,
      terms_url: null,
      terms_checked_at: null,
      platform: null,
      records_pulled: null,
      terms_url: 'https://www.coursera.org/about/terms',
      terms_checked_at: '2026-12-22',
      unknown_reason: "Coursera's terms forbid content or data scraping by automated means and grant no right to the catalogue endpoint the fetch reads, which is undocumented. Read at coursera.org/about/terms on 2026-12-22 and recorded as unknown, not permitted.",
    },
    {
      source_key: 'provider-site',
      label: "The provider's own course pages",
      kind: 'site-crawl',
      licence_status: 'unknown',
      licence_name: null,
      licence_url: null,
      terms_display: null,
      terms_url: null,
      terms_checked_at: null,
      platform: null,
      records_pulled: null,
      unknown_reason: "each provider's own pages carry their own terms and none is on file",
    },
  ];
}

/** how many catalogue rows each connector produced, by the platform name its rows carry */
async function countConnectorRecords(sources) {
  const platforms = sources.map((source) => source.platform).filter(Boolean);
  if (!platforms.length) return sources;
  const counted = await queryAll(
    `SELECT platform, COUNT(*) AS n FROM courses WHERE platform IN (${platforms.map(() => '?').join(',')}) GROUP BY platform`,
    platforms
  );
  const byPlatform = new Map(counted.map((row) => [String(row.platform), Number(row.n)]));
  return sources.map((source) => ({
    ...source,
    records_pulled: !source.enabled
      ? null
      : (source.platform && byPlatform.has(source.platform) ? byPlatform.get(source.platform) : 0),
  }));
}

async function buildSources() {
  const connectors = await countConnectorRecords(connectorSources());
  const rows = connectors.concat(await atsSources(), catalogueSources());
  return rows.filter((row) => row.source_key);
}

async function seedConnectorSources() {
  const rows = await buildSources();
  if (!rows.length) return { rows: 0, licensed: 0, unlicensed: 0, unknown: 0 };

  const columns = ['source_key', 'label', 'kind', 'licence_status', 'licence_name', 'licence_url',
    'terms_display', 'terms_url', 'terms_checked_at', 'records_pulled', 'unknown_reason'];
  const placeholders = `(${columns.map(() => '?').join(',')})`;
  // last_check_at and last_check_status are absent on purpose: a seed describes the source, it does
  // not claim a check happened
  const updates = columns.filter((column) => column !== 'source_key').map((column) => `${column}=VALUES(${column})`).join(',');
  const sql = `INSERT INTO connector_sources (${columns.join(',')}) VALUES ${rows.map(() => placeholders).join(',')} ON DUPLICATE KEY UPDATE ${updates}`;
  await queryAll(sql, rows.flatMap((row) => [
    row.source_key,
    row.label,
    row.kind,
    row.licence_status,
    row.licence_name,
    row.licence_url,
    row.terms_display,
    row.terms_url,
    row.terms_checked_at,
    row.records_pulled,
    row.unknown_reason,
  ]));

  const tally = await one(
    `SELECT COUNT(*) AS rows_total,
            SUM(licence_status = 'licensed') AS licensed,
            SUM(licence_status = 'unlicensed') AS unlicensed,
            SUM(licence_status = 'unknown') AS unknown
       FROM connector_sources`
  );
  return {
    rows: Number(tally.rows_total || 0),
    licensed: Number(tally.licensed || 0),
    unlicensed: Number(tally.unlicensed || 0),
    unknown: Number(tally.unknown || 0),
  };
}

module.exports = { seedConnectorSources, buildSources, licenceStatusOf };
