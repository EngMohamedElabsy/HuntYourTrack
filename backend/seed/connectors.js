'use strict';
/**
 * The connector inventory: for every provider, how we can read its data, or why we cannot.
 *
 * Nothing here is invented. A provider's connector comes from what the project already records:
 *
 *   frontend/data/provider-coverage.json   the harvest's own verdict per provider slug:
 *                                          platform-partner, provider-site, both or none
 *   the jobs table                         the ATS board a posting was read from. A board is
 *                                          evidence, not a guess: a row exists because a feed
 *                                          answered with that employer's postings
 *   the providers table                    has_courses and site_reachable, for the reason
 *
 * One row per provider. The question the registry answers is "where do this provider's courses
 * come from", and a provider covered by its own site and by a platform catalogue at once is one
 * provider with one answer, 'both'. The board it also runs is a column on that row, not a second
 * row, and a vendor row per ATS would say nothing about any provider.
 *
 * Most board employers are not course providers at all: 49 of the 56 boards belong to companies
 * that never published a course, so their board has nowhere to sit on a provider row. Those get
 * a row of their own, of type 'ats', with a null provider_id and the employer's name, so the
 * board is still recorded. A provider no source covers gets a row of type 'unknown' carrying the
 * reason, so the unknown count is visible rather than hidden.
 *
 * The split is read from the coverage file, never recomputed: 213 platform-partner, 871
 * provider-site, 33 both and 4,183 none. Counting 'both' in each of the two answers it gives is
 * the point of the type: 213 + 33 = 246 providers whose courses we read through a platform, and
 * 871 + 33 = 904 with course pages of their own. A later unit generates
 * frontend/data/provider-connectors.json from the same file; when it lands this seed should read
 * that file instead, so the page and the table cannot drift.
 *
 * No key is stored or read: secret_ref holds the NAME of a secret kept outside the database, and
 * today no source needs one, because every feed behind these connectors is public. It stays null
 * until a source that needs one exists.
 *
 * The seed is idempotent and never touches the health columns (last_checked_at, last_status,
 * last_error, consecutive_failures, next_check_at): re-seeding the catalogue must not erase what
 * the nightly check learned.
 */
const fs = require('fs');
const path = require('path');
const { buildBoardIndex, slugForBoard } = require('./board-ref');
const env = require('../config/env');
const { queryAll } = require('../db/mysql');

/**
 * The seven systems the jobs ingestion knows. Six of them are employer boards; Amazon.jobs is a
 * search feed with no company board, so it can never appear on a provider's row and is listed
 * here only so the registry can say it knows about it.
 */
const ATS_SYSTEMS = [
  { source: 'greenhouse', label: 'Greenhouse public job board API' },
  { source: 'lever', label: 'Lever public postings API' },
  { source: 'ashby', label: 'Ashby public job board API' },
  { source: 'workable', label: 'Workable widget API' },
  { source: 'smartrecruiters', label: 'SmartRecruiters public postings API' },
  { source: 'recruitee', label: 'Recruitee offers API' },
  { source: 'amazon', label: 'Amazon.jobs public search API', searchFeed: true },
];

/** the sources that carry a company board: everything but the search feed */
const BOARD_SOURCES = ATS_SYSTEMS.filter((system) => !system.searchFeed).map((system) => system.source);

/** provider names and ATS company names disagree on spacing and case, nothing more */
const normalise = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function readCoverage() {
  const file = path.join(env.dataDir, 'provider-coverage.json');
  if (!fs.existsSync(file)) return {};
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  return doc.providers || {};
}

/** the coverage verdict, mapped onto the table's vocabulary; null when there is no entry */
function connectorTypeOf(entry) {
  if (!entry || !entry.source) return null;
  if (entry.source === 'platform-partner') return 'platform-partner';
  if (entry.source === 'provider-site') return 'site-crawl';
  if (entry.source === 'both') return 'both';
  return null; // 'none' and anything unrecognised mean "no source recorded"
}

/** the reason a provider has no source, in the order that makes it most useful */
function unknownReason(provider, hasCoverageEntry) {
  if (!hasCoverageEntry) return 'no coverage record: the harvest never looked at this provider';
  if (provider.site_reachable === 0) return 'their site did not answer the last harvest';
  if (!provider.has_courses) return 'no course page found on their site';
  return 'no source recorded for their data';
}

/**
 * Builds the inventory. Returns { rows, summary } where every row is one provider.
 * The boards come from the jobs table, which is the only place a board is evidence of anything.
 */
async function buildInventory() {
  const providers = await queryAll('SELECT id, slug, name, has_courses, site_reachable FROM providers ORDER BY id');
  const coverage = readCoverage();
  const boardRows = await queryAll(
    `SELECT source, company, COUNT(*) AS postings FROM jobs
      WHERE source IN (${BOARD_SOURCES.map(() => '?').join(',')}) AND company IS NOT NULL AND company <> ''
      GROUP BY source, company
      ORDER BY source, company`,
    BOARD_SOURCES
  );

  const providerByName = new Map();
  for (const provider of providers) {
    const key = normalise(provider.name);
    if (!providerByName.has(key)) providerByName.set(key, provider);
  }

  // The jobs table stores the employer's display name (Acutech Group), because that is what the
  // feed calls the employer and what a person reads. board_ref cannot be that name: it is the
  // thing a check puts in a URL, and api.lever.co/v0/postings/Welo Global answers 404 where
  // .../weloglobal answers 459 postings. The ingest's own board list holds both spellings, so the
  // slug is resolved from it and the label stays on employer_name. Measured 2026-12-08: all 57
  // employer boards spell the two differently, so this is every board row, not a handful.
  const boardDisplay = new Map();
  const boardsList = [];
  try {
    const { BOARDS } = require(path.join(__dirname, '..', '..', 'scripts', 'ingestion', 'ats-jobs-ingestion.js'));
    for (const board of BOARDS) {
      boardsList.push(board);
      boardDisplay.set(`${board.source}|${normalise(board.slug || board.company)}`, String(board.company || '').trim());
    }
  } catch (err) {
    // without the board list a row has no slug to resolve, so board_ref stays null rather than
    // falling back to the display name: a name in a URL is a check that can only fail
  }
  const boardSlugIndex = buildBoardIndex(boardsList);
  const displayNameOf = (board) => boardDisplay.get(`${board.source}|${normalise(board.company)}`) || board.company;
  const slugOf = (board) => slugForBoard(boardSlugIndex, board.source, board.company)
    || slugForBoard(boardSlugIndex, board.source, board.slug);

  const boardByProvider = new Map();
  const employerBoards = [];
  for (const board of boardRows) {
    const entry = {
      source: board.source,
      company: board.company,
      slug: slugOf(board),
      postings: Number(board.postings),
    };
    const provider = providerByName.get(normalise(board.company));
    if (!provider) {
      employerBoards.push(entry);
      continue;
    }
    if (boardByProvider.has(provider.id)) {
      // one provider, one board on its row: a second board would overwrite the first silently,
      // so it is kept as an employer row instead and counted as such
      employerBoards.push({ ...entry, alsoProvider: provider.slug });
      continue;
    }
    boardByProvider.set(provider.id, entry);
  }

  const rows = [];
  const summary = {
    providers: providers.length,
    platformPartner: 0,
    siteCrawl: 0,
    both: 0,
    ats: 0,
    unknown: 0,
    boards: 0,
    boardsOnProviderRows: 0,
    boardsWithoutProvider: 0,
    systems: 0,
    secretRefs: 0,
    rows: 0,
    coveragePlatformPartner: 0,
    coverageSiteCrawl: 0,
    coverageBoth: 0,
  };

  for (const provider of providers) {
    const entry = coverage[provider.slug] || null;
    const board = boardByProvider.get(provider.id) || null;
    // A board is the most specific route to a provider's openings, so it wins over the coverage
    // verdict; the verdict still rides in config and in the two summary splits below. This is the
    // precedence frontend/data/provider-connectors.json uses, so the table and the shipped file
    // cannot describe different pictures.
    const coverageType = connectorTypeOf(entry);
    let type = board ? 'ats' : coverageType;
    // one vocabulary with the file the admin page ships: a provider read both through a platform
    // and from its own site is typed platform-partner, and the second route is the fact that says
    // so. The stored type never carries a value the file does not have.
    if (type === 'both') type = 'platform-partner';
    if (!type) type = 'unknown';

    // A row keeps everything it knows: the board it runs and the coverage verdict, never one
    // instead of the other. Thndr is the case that matters: it runs an Ashby board and publishes
    // its own course pages, and dropping either fact leaves the table unable to answer a question
    // the shipped file answers.
    const config = {};
    if (board) {
      // board is the slug a check can call; board_label is the name a person reads
      config.board = board.slug;
      config.board_label = board.company;
      config.postings = board.postings;
    }
    if (entry) {
      config.coverage = entry.source || null; // the coverage file's own word: provider-site
      config.courses = Number(entry.courses || 0);
      config.note = entry.note || '';
    }
    // The second route, in the shipped file's vocabulary and without the type the row already
    // carries: the rule build-provider-connectors.js applies. Both spellings live on the row, so
    // a query can use either and nobody has to guess which one the seed chose.
    const alsoReachable = [];
    if (coverageType === 'both') alsoReachable.push('platform-partner', 'site-crawl');
    else if (coverageType === 'platform-partner') alsoReachable.push('platform-partner');
    else if (coverageType === 'site-crawl') alsoReachable.push('site-crawl');
    const alsoVia = alsoReachable.filter((route) => route !== type).join(';');
    if (alsoVia) config.also_reachable_via = alsoVia;

    rows.push({
      provider_id: provider.id,
      connector_type: type,
      employer_name: provider.name,
      ats_name: board ? board.source : null,
      board_ref: board ? board.slug : null,
      secret_ref: null,
      config: Object.keys(config).length ? config : null,
      unknown_reason: type === 'unknown' ? unknownReason(provider, Boolean(entry)) : null,
    });

    if (type === 'platform-partner') summary.platformPartner += 1;
    else if (type === 'site-crawl') summary.siteCrawl += 1;
    else if (type === 'both') summary.both += 1;
    else if (type === 'ats') summary.ats += 1;
    else summary.unknown += 1;
    // the two answers the coverage file gives are about the verdict, not about which route the row
    // records: a provider the harvest read from its own pages still has its own pages after a board
    // takes the row's type, so these two are counted from the verdict alone
    if (coverageType === 'platform-partner') summary.coveragePlatformPartner += 1;
    else if (coverageType === 'both') summary.coverageBoth += 1;
    else if (coverageType === 'site-crawl') summary.coverageSiteCrawl += 1;
    if (board) {
      summary.boards += 1;
      summary.boardsOnProviderRows += 1;
    }
  }

  // a board whose employer is not a course provider is a data source in its own right
  for (const board of employerBoards) {
    rows.push({
      provider_id: null,
      connector_type: 'ats',
      employer_name: displayNameOf(board),
      ats_name: board.source,
      board_ref: board.slug,
      secret_ref: null,
      config: { board: board.slug, board_label: board.company, postings: board.postings },
      unknown_reason: null,
    });
    summary.boards += 1;
    summary.boardsWithoutProvider += 1;
  }

  summary.boardsWithoutSlug = rows.filter((row) => row.ats_name && !row.board_ref).length;
  summary.systems = new Set(rows.filter((row) => row.ats_name).map((row) => row.ats_name)).size;
  summary.secretRefs = rows.filter((row) => row.secret_ref !== null).length;
  summary.rows = rows.length;
  // the two answers the coverage file gives, each counting 'both'
  summary.viaPlatformPartner = summary.coveragePlatformPartner + summary.coverageBoth;
  summary.withOwnCoursePages = summary.coverageSiteCrawl + summary.coverageBoth;
  summary.atsSystemsKnown = ATS_SYSTEMS.length;
  summary.employerBoards = employerBoards;
  return { rows, summary };
}

async function seedProviderConnectors() {
  const { rows, summary } = await buildInventory();
  if (!rows.length) return summary;

  const columns = ['provider_id', 'connector_type', 'employer_name', 'ats_name', 'board_ref', 'secret_ref', 'config', 'unknown_reason'];
  const placeholders = `(${columns.map(() => '?').join(',')})`;
  // enabled and the health columns are deliberately absent from the update list: the inventory
  // refresh describes the source, it does not overwrite what a check found
  const updates = ['connector_type=VALUES(connector_type)', 'employer_name=VALUES(employer_name)',
    'ats_name=VALUES(ats_name)', 'board_ref=VALUES(board_ref)', 'secret_ref=VALUES(secret_ref)',
    'config=VALUES(config)', 'unknown_reason=VALUES(unknown_reason)'].join(',');
  const CHUNK = 400;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const sql = `INSERT INTO provider_connectors (${columns.join(',')}) VALUES ${chunk.map(() => placeholders).join(',')} ON DUPLICATE KEY UPDATE ${updates}`;
    await queryAll(sql, chunk.flatMap((row) => [
      row.provider_id,
      row.connector_type,
      row.employer_name,
      row.ats_name,
      row.board_ref,
      row.secret_ref,
      row.config === null ? null : JSON.stringify(row.config),
      row.unknown_reason,
    ]));
  }
  return summary;
}

/**
 * providers.site_reachable stops being a hand-set flag: it becomes the projection of the newest
 * check of the provider's connector. With no checks recorded yet this changes nothing, which is
 * the honest state until the scheduler that writes provider_connector_runs exists.
 */
async function projectConnectorHealth() {
  const latest = await queryAll(
    `SELECT c.provider_id, r.status
       FROM provider_connectors c
       JOIN provider_connector_runs r ON r.id = (
         SELECT r2.id FROM provider_connector_runs r2
          WHERE r2.connector_id = c.id
          ORDER BY r2.started_at DESC, r2.id DESC
          LIMIT 1
       )
      WHERE c.provider_id IS NOT NULL`
  );
  if (!latest.length) return { projected: 0 };
  for (const row of latest) {
    await queryAll('UPDATE providers SET site_reachable = ? WHERE id = ?', [row.status === 'failed' ? 0 : 1, row.provider_id]);
  }
  return { projected: latest.length };
}

module.exports = { seedProviderConnectors, projectConnectorHealth, buildInventory, ATS_SYSTEMS, BOARD_SOURCES };
