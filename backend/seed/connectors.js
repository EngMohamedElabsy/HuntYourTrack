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
 * A row also says which kind of jobs source it records, in feed_kind: 'board' for an employer's own
 * ATS board, which carries the slug a check can call, and 'search_feed' for a source that ships
 * postings with no employer board behind it (Amazon.jobs), which carries the feed's own identity in
 * feed_ref because its URLs hold no board id to check. NULL means nothing ships postings from it.
 * The two are different questions and the table keeps them apart: Amazon has 25 postings and no
 * board, and calling its row a board would be a claim a check could only fail.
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
 * The coverage file is not the only evidence. A provider whose every course row in the catalogue
 * names a platform was read through that platform even when the harvest's verdict for it says
 * none, because that harvest looks for course pages on the provider's own site and does not
 * consider the platform's catalogue. 66 providers are in that position, with 1,164 of their
 * courses in the catalogue, and they are typed platform-partner from the catalogue's platform
 * column rather than left 'unknown' beside those courses. backend/lib/platform-catalogue.js holds
 * that rule, and the generator of frontend/data/provider-connectors.json calls the same functions,
 * so the table and the shipped file derive one label from one piece of evidence.
 *
 * No key is stored or read: secret_ref holds the NAME of a secret kept outside the database, and
 * today no source needs one, because every feed behind these connectors is public. It stays null
 * until a source that needs one exists.
 *
 * The seed is idempotent and never touches the health columns (last_checked_at, last_status,
 * last_error, consecutive_failures, next_check_at): re-seeding the catalogue must not erase what
 * the nightly check learned.
 */
const path = require('path');
const { buildBoardIndex, slugForBoard, uniqueBoardRows, reconcileBoards, verdictFields, readBoardVerdicts } = require('./board-ref');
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

/** the sources that ship postings with no employer board behind them */
const SEARCH_SOURCES = ATS_SYSTEMS.filter((system) => system.searchFeed).map((system) => system.source);

/** provider names and ATS company names disagree on spacing and case, nothing more */
const normalise = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');

const inputs = require('../lib/data-inputs');
const { readCatalogue, platformRows, reachFor, labelOf } = require('../lib/platform-catalogue');

function readCoverage() {
  // The coverage record is what every row's source is built from: an absent file used to leave the
  // whole inventory without a verdict and still print a row count.
  const doc = inputs.readData('provider-coverage.json');
  return doc.providers || {};
}

/**
 * The ingest's own verdict per board, from the file it writes (jobs-live.json meta.boards): ok,
 * empty, suspect-ref, gone or error. The registry carries it rather than guessing from a status,
 * so a board that reads nothing and a ref that is wrong stay different facts in the table.
 */
function readBoardStates() {
  // the same document the postings come from, so a verdict can never describe a file the rows
  // were not read out of
  return readBoardVerdicts(inputs.registryPath('jobs-live.json'));
}

/** the coverage verdict, mapped onto the table's vocabulary; null when there is no entry */
function connectorTypeOf(entry) {
  if (!entry || !entry.source) return null;
  if (entry.source === 'platform-partner') return 'platform-partner';
  if (entry.source === 'provider-site') return 'site-crawl';
  if (entry.source === 'both') return 'both';
  return null; // 'none' and anything unrecognised mean "no source recorded"
}

/**
 * The type a row carries, in precedence order, from the evidence a row can have.
 *
 * A board is one company's own openings, so it is the most specific route and wins. The coverage
 * verdict comes next: it says which route the harvest found. The catalogue's platform column comes
 * last, and only when the verdict found no source at all: every course row naming a platform is
 * evidence that a platform read those courses, which is what 'platform-partner' means here.
 *
 * Pure, and exported, so scripts/verify/connector-seed-proof.js can replay this exact decision over
 * every row without a database, and the shipped file and the table cannot be proved against two
 * different rules.
 */
function connectorTypeFor({ board, feed, entry, platformReach }) {
  const coverageType = connectorTypeOf(entry);
  let type = board ? 'ats' : coverageType;
  // a search feed is a jobs source we know about, so the row is not 'unknown': it is the same
  // 'ats' bucket an employer board without a course source uses, and feed_kind says which kind
  if (!type && feed) type = 'ats';
  // one vocabulary with the file the admin page ships: a provider read both through a platform and
  // from its own site is typed platform-partner, and the second route is the fact that says so
  if (type === 'both') type = 'platform-partner';
  // no verdict and no jobs source, but the catalogue says a platform read every one of its courses
  if (!type && platformReach) type = 'platform-partner';
  if (!type) type = 'unknown';
  return type;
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
  // the catalogue's platform column, read from the registry copy the seed inserts: the same file
  // scripts/admin/build-provider-connectors.js labels the shipped rows from
  const catalogueByProvider = platformRows(readCatalogue(inputs.registryPath('courses-catalog.json')));
  const { verdicts: boardStates, bySource: boardStatesBySource, generated: boardStatesAt } = readBoardStates();
  const boardRows = await queryAll(
    `SELECT source, company, COUNT(*) AS postings FROM jobs
      WHERE source IN (${BOARD_SOURCES.map(() => '?').join(',')}) AND company IS NOT NULL AND company <> ''
      GROUP BY source, company
      ORDER BY source, company`,
    BOARD_SOURCES
  );
  // A search feed ships postings without a board, so there is no slug to resolve and no board id
  // anywhere in its URLs: the feed's own identity is all a row can carry.
  const feedRows = SEARCH_SOURCES.length ? await queryAll(
    `SELECT source, company, COUNT(*) AS postings FROM jobs
      WHERE source IN (${SEARCH_SOURCES.map(() => '?').join(',')}) AND company IS NOT NULL AND company <> ''
      GROUP BY source, company
      ORDER BY source, company`,
    SEARCH_SOURCES
  ) : [];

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
  // a search feed has no board id to carry, so its identity is the feed itself, and a check asks
  // whether the row names it rather than whether an id in a URL matches it
  const feedIdentityOf = (feed) => feed.source;
  const feedLabelOf = (source) => (ATS_SYSTEMS.find((system) => system.source === source) || {}).label || source;
  // The ingest's verdict belongs to the source, not to the employer's name: the name is a label the
  // feed supplies, and Amazon.jobs's one entry has an empty company in the ingest's BOARDS (the file
  // labels it 'Amazon', but that label is never the key), which no employer string would ever match. The company key still wins when it is there, because a source with
  // many boards has one verdict per board.
  const verdictOf = (source, company) => (source
    ? boardStates.get(`${source}|${String(company || '').trim()}`) || boardStatesBySource.get(source) || null
    : null);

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

  // The board list is the ingest's own statement that a board exists; the jobs table only says
  // what it answered on the last run. A provider whose board is in the list but whose postings
  // the run did not carry still runs that board, and its row has to say so. Without this the
  // table typed Mirabaud 'unknown' with no feed kind while the shipped file - built from the same
  // board list - typed it ats/board, and the two disagreed on one row (2026-12-22). The row is
  // attached from the board list, not from postings, so nothing here claims a posting count.
  for (const board of boardsList) {
    if (!String(board.company || '').trim()) continue;
    const provider = providerByName.get(normalise(board.company));
    if (!provider || boardByProvider.has(provider.id)) continue;
    boardByProvider.set(provider.id, {
      source: board.source,
      company: board.company,
      slug: slugOf(board),
      postings: 0,
      fromBoardList: true,
    });
  }

  const feedByProvider = new Map();
  const employerFeeds = [];
  for (const feed of feedRows) {
    const entry = { source: feed.source, company: feed.company, postings: Number(feed.postings) };
    const provider = providerByName.get(normalise(feed.company));
    if (!provider) {
      employerFeeds.push(entry);
      continue;
    }
    if (feedByProvider.has(provider.id)) {
      // one provider, one jobs source on its row: a second feed is kept as an employer row and
      // counted as such, the same rule a second board follows
      employerFeeds.push({ ...entry, alsoProvider: provider.slug });
      continue;
    }
    feedByProvider.set(provider.id, entry);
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
    searchFeeds: 0,
    feedsOnProviderRows: 0,
    feedsWithoutProvider: 0,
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
    const feed = feedByProvider.get(provider.id) || null;
    // A board is the most specific route to a provider's openings, so it wins over the coverage
    // verdict; the verdict still rides in config and in the two summary splits below. This is the
    // precedence frontend/data/provider-connectors.json uses, so the table and the shipped file
    // cannot describe different pictures.
    const coverageType = connectorTypeOf(entry);
    // the platform evidence, when every course row the catalogue holds for this provider names one
    const catalogueReach = reachFor(catalogueByProvider, provider.name);
    const type = connectorTypeFor({ board, feed, entry, platformReach: catalogueReach });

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
      Object.assign(config, verdictFields(verdictOf(board.source, board.company), boardStatesAt));
    }
    if (feed) {
      // the feed's own settings, beside the coverage verdict: a provider can have both, and
      // Amazon has only this one
      config.feed = feed.source;
      config.feed_label = feedLabelOf(feed.source);
      config.feed_postings = feed.postings;
      Object.assign(config, verdictFields(verdictOf(feed.source, feed.company), boardStatesAt));
    }
    if (entry) {
      config.coverage = entry.source || null; // the coverage file's own word: provider-site
      config.courses = Number(entry.courses || 0);
      config.note = entry.note || '';
    }
    if (catalogueReach) {
      // the label's own evidence, kept on the row: which platform(s) read these courses and how
      // many of the provider's rows each one covers, so the label can be checked against the data
      config.platform_catalogue = labelOf(catalogueReach);
      config.platform_courses = catalogueReach.rows;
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
      // which jobs source this row records, and which kind of source it is: a board carries the
      // slug a check can call, a search feed carries its own identity because its URLs hold no
      // board id to check
      ats_name: board ? board.source : (feed ? feed.source : null),
      feed_kind: board ? 'board' : (feed ? 'search_feed' : null),
      board_ref: board ? board.slug : null,
      feed_ref: board ? null : (feed ? feedIdentityOf(feed) : null),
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
    if (feed) {
      summary.searchFeeds += 1;
      summary.feedsOnProviderRows += 1;
    }
  }

  // a board whose employer is not a course provider is a data source in its own right
  for (const board of employerBoards) {
    rows.push({
      provider_id: null,
      connector_type: 'ats',
      employer_name: displayNameOf(board),
      ats_name: board.source,
      feed_kind: 'board',
      board_ref: board.slug,
      feed_ref: null,
      secret_ref: null,
      config: {
        board: board.slug,
        board_label: board.company,
        postings: board.postings,
        ...verdictFields(boardStates.get(`${board.source}|${String(board.company || '').trim()}`), boardStatesAt),
      },
      unknown_reason: null,
    });
    summary.boards += 1;
    summary.boardsWithoutProvider += 1;
  }

  // an employer a search feed ships postings for that is not a course provider is a data source
  // in its own right, the same way an employer board is
  for (const feed of employerFeeds) {
    rows.push({
      provider_id: null,
      connector_type: 'ats',
      employer_name: feed.company,
      ats_name: feed.source,
      feed_kind: 'search_feed',
      board_ref: null,
      feed_ref: feedIdentityOf(feed),
      secret_ref: null,
      config: { feed: feed.source, feed_label: feedLabelOf(feed.source), feed_postings: feed.postings },
      unknown_reason: null,
    });
    summary.searchFeeds += 1;
    summary.feedsWithoutProvider += 1;
  }

  summary.boardsWithoutSlug = rows.filter((row) => row.feed_kind === 'board' && !row.board_ref).length;
  summary.systems = new Set(rows.filter((row) => row.feed_kind === 'board').map((row) => row.ats_name)).size;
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
  const inventory = await buildInventory();
  // A board is identified by its employer, not by the address it answers on: the unique key is
  // (ats_name, employer_name) since 020_connector_board_identity.sql, so a slug change updates the
  // row it belongs to instead of creating a second one for the same board.
  const { rows, duplicates } = uniqueBoardRows(inventory.rows);
  const summary = { ...inventory.summary, boardsDuplicateIdentity: duplicates.length };
  if (!rows.length) return summary;

  const columns = ['provider_id', 'connector_type', 'employer_name', 'ats_name', 'feed_kind', 'board_ref', 'feed_ref', 'secret_ref', 'config', 'unknown_reason'];
  const placeholders = `(${columns.map(() => '?').join(',')})`;
  // enabled and the health columns are deliberately absent from the update list: the inventory
  // refresh describes the source, it does not overwrite what a check found
  // provider_id is in the update list because it is part of the inventory's answer, not a health
  // column: a board whose employer becomes a provider (or stops being one) must follow, and the
  // row is the same board either way now that the employer is its identity.
  const updates = ['provider_id=VALUES(provider_id)', 'connector_type=VALUES(connector_type)', 'employer_name=VALUES(employer_name)',
    'ats_name=VALUES(ats_name)', 'feed_kind=VALUES(feed_kind)', 'board_ref=VALUES(board_ref)',
    'feed_ref=VALUES(feed_ref)', 'secret_ref=VALUES(secret_ref)',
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
      row.feed_kind,
      row.board_ref,
      row.feed_ref,
      row.secret_ref,
      row.config === null ? null : JSON.stringify(row.config),
      row.unknown_reason,
    ]));
  }

  // The reconcile: what this run produced is the set, and a board row for one of these sources that
  // is not in it is gone from the inventory. Scoped to the sources this run read, so a hand-added
  // row or a source the run did not cover is not the seed's to remove. A row with recorded runs is
  // retired (enabled = 0) rather than deleted, because provider_connector_runs cascades and the
  // board's check history is worth more than the row count.
  const sources = [...new Set(rows.filter((row) => row.ats_name).map((row) => row.ats_name))];
  if (sources.length) {
    const held = await queryAll(
      `SELECT c.id, c.ats_name, c.employer_name, c.board_ref, c.enabled, c.last_checked_at,
              (SELECT COUNT(*) FROM provider_connector_runs r WHERE r.connector_id = c.id) AS runs
         FROM provider_connectors c
        WHERE c.ats_name IN (${sources.map(() => '?').join(',')})`,
      sources
    );
    const { remove, retire } = reconcileBoards(held, rows);
    for (const row of remove) await queryAll('DELETE FROM provider_connectors WHERE id = ?', [row.id]);
    for (const row of retire) await queryAll('UPDATE provider_connectors SET enabled = 0 WHERE id = ?', [row.id]);
    summary.connectorsRemoved = remove.length;
    summary.connectorsRetired = retire.length;
    summary.connectorsRemovedRows = remove.map((row) => `${row.ats_name}:${row.employer_name} (${row.board_ref})`);
    summary.connectorsRetiredRows = retire.map((row) => `${row.ats_name}:${row.employer_name} (${row.board_ref})`);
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

module.exports = { seedProviderConnectors, projectConnectorHealth, buildInventory, connectorTypeFor, connectorTypeOf, ATS_SYSTEMS, BOARD_SOURCES, SEARCH_SOURCES };
