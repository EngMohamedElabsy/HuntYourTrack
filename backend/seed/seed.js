'use strict';
/**
 * Idempotent seed: loads frontend/data/*.json into MySQL (relational core)
 * and MongoDB (document side). Re-running updates instead of duplicating.
 *
 *   node src/seed/seed.js
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const { queryAll, one, pool } = require('../db/mysql');
const mongo = require('../db/mongo');
const { slugify, dateOnly } = require('../lib/shapes');
const { text } = require('../lib/dataset-shapes');
const { opportunityImages } = require('../lib/opportunity-images');
const { excerptOf, sourceAttributes } = require('../lib/course-text');
const { dedupeCatalogue } = require('../lib/catalogue-identity');
const { applyToRows, descriptionSourceFor, indexById } = require('../lib/course-enrichment');
const { applyCorrections } = require('../lib/course-corrections');
const { seedProviderConnectors, projectConnectorHealth } = require('./connectors');
const { uniqueUsername } = require('../lib/accounts');
const { seedConnectorSources } = require('./connector-sources');
const inputs = require('../lib/data-inputs');
const { canonicalProviderName, providerSlugForName } = require('../lib/provider-names');
const { courseLanguage } = require('../lib/course-language');
const { ADMIN_SCOPES } = require('../lib/admin-scopes');
const employerMembership = require('../lib/employer-membership');
const { foldSkill, pruneSkills: pruneSkillsIn } = require('../lib/skill-prune');

/* the table, its parent column and the run's own skills in, the rows the run did not write out */
const pruneSkills = (table, parentColumn, keep) => pruneSkillsIn(queryAll, table, parentColumn, keep);
const { opportunityTypeFor, isOpportunityType, typeNotice } = require('../lib/opportunity-type');
const { describeInsertFailure } = require('../lib/insert-failure');

/** ISO string -> the UTC wall clock a DATETIME(3) column stores, milliseconds kept */
const dbStamp = (value) => (value ? new Date(value).toISOString().slice(0, 23).replace('T', ' ') : null);

const readJson = (file) => inputs.readData(file);
/** the ingest's own documents (registry), as opposed to the shipped projections of them */
const readRegistry = (file) => inputs.readRegistry(file);

const PROVIDER_TYPES = new Set(['university', 'company', 'individual_publisher', 'bootcamp', 'government', 'ngo', 'other']);

function chunks(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function upsertMany(table, columns, rows, updateColumns, chunkSize = 400) {
  if (!rows.length) return 0;
  const placeholders = `(${columns.map(() => '?').join(',')})`;
  const updates = updateColumns.map((c) => `${c}=VALUES(${c})`).join(',');
  let written = 0;
  for (const chunk of chunks(rows, chunkSize)) {
    const sql = `INSERT INTO ${table} (${columns.join(',')}) VALUES ${chunk.map(() => placeholders).join(',')} ON DUPLICATE KEY UPDATE ${updates}`;
    try {
      await queryAll(sql, chunk.flat());
    } catch (err) {
      // The driver names a column and a position inside this statement; the row, its identity and
      // the value that broke it are what a person needs, and they are here at the point of failure.
      throw await describeInsertFailure({ table, columns, rows: chunk, error: err, query: queryAll });
    }
    written += chunk.length;
  }
  return written;
}

async function pruneMissing(table, externalIds, keyColumn = 'external_id') {
  const keep = new Set(externalIds.map((id) => String(id)));
  const existing = await queryAll(`SELECT id, ${keyColumn} AS k FROM ${table}`);
  const stale = existing.filter((r) => !keep.has(String(r.k))).map((r) => r.id);
  for (const chunk of chunks(stale, 400)) {
    await queryAll(`DELETE FROM ${table} WHERE id IN (${chunk.map(() => '?').join(',')})`, chunk);
  }
  return stale.length;
}

async function insertIgnoreMany(table, columns, rows, chunkSize = 800) {
  if (!rows.length) return 0;
  const placeholders = `(${columns.map(() => '?').join(',')})`;
  let written = 0;
  for (const chunk of chunks(rows, chunkSize)) {
    const sql = `INSERT IGNORE INTO ${table} (${columns.join(',')}) VALUES ${chunk.map(() => placeholders).join(',')}`;
    try {
      await queryAll(sql, chunk.flat());
    } catch (err) {
      throw await describeInsertFailure({ table, columns, rows: chunk, error: err, query: queryAll });
    }
    written += chunk.length;
  }
  return written;
}

async function seedProviders() {
  const providers = readRegistry('providers.json');
  const registry = readJson('providers-registry.json');
  const logos = readJson('provider-logos.json');
  const registryByName = new Map();
  for (const r of registry.providers || []) registryByName.set(String(r.name || '').toLowerCase(), r);
  // provider-coverage.json marks every provider platform-partner / provider-site / both / none
  const coverage = readJson('provider-coverage.json');
  const coverageSource = new Map();
  for (const [slug, entry] of Object.entries(coverage.providers || {})) {
    if (entry && typeof entry === 'object' && entry.source) coverageSource.set(slug, entry.source);
  }
  const logoByName = logos.byName || {};
  const logoBySlug = logos.bySlug || {};

  const seen = new Set();
  const rows = [];
  let datasetPosition = 0;
  for (const p of providers) {
    // the dataset is the contract: two provider names carry a trailing space and
    // are published that way, so nothing is trimmed here
    const name = String(p.name || '');
    if (!name.trim()) continue;
    const slug = String(p.slug || slugify(name)).trim() || slugify(name);
    if (seen.has(slug)) continue;
    seen.add(slug);
    const reg = registryByName.get(name.trim().toLowerCase()) || null;
    const type = PROVIDER_TYPES.has(String(p.type)) ? p.type : 'other';
    rows.push([
      slug,
      name,
      type,
      text(p.country),
      text(p.region),
      text(p.website),
      text(p.logo_url),
      logoBySlug[slug] || logoByName[name.trim().toLowerCase()] || null,
      p.logo_kind === undefined ? null : text(p.logo_kind),
      p.has_courses ? 1 : 0,
      Number(p.course_count === undefined || p.course_count === null ? 0 : p.course_count),
      p.site_reachable === undefined || p.site_reachable === null ? null : (p.site_reachable ? 1 : 0),
      reg && reg.status === 'paused' ? 'paused' : 'active',
      reg ? Number(reg.rank) || null : null,
      p.coverage_source === undefined ? null : p.coverage_source,
      datasetPosition++,
    ]);
  }
  await upsertMany(
    'providers',
    ['slug', 'name', 'type', 'country', 'region', 'website', 'logo_url', 'local_logo', 'logo_kind', 'has_courses', 'course_count', 'site_reachable', 'status', 'registry_rank', 'coverage_source', 'dataset_position'],
    rows,
    ['name', 'type', 'country', 'region', 'website', 'logo_url', 'local_logo', 'logo_kind', 'has_courses', 'course_count', 'site_reachable', 'registry_rank', 'coverage_source', 'dataset_position']
  );
  // providers.json is the shipped directory: rows removed upstream leave the table
  const pruned = await pruneMissing('providers', rows.map((r) => r[0]), 'slug');
  const map = new Map();
  // the listing is derived from the provider a course names, so the name -> slug map and the
  // slug set are returned beside the id map and both resolutions use the same two lookups
  const byNameLower = new Map();
  const slugs = new Set();
  const all = await queryAll('SELECT id, slug, name FROM providers');
  for (const r of all) {
    map.set(r.slug, r.id);
    map.set(`name:${r.name.toLowerCase()}`, r.id);
    byNameLower.set(r.name.toLowerCase(), r.slug);
    slugs.add(r.slug);
  }
  return { count: rows.length, map, byNameLower, slugs, pruned };
}

/**
 * The catalogue, from the full text down.
 *
 * The registry copy carries every course's full description and the shipped copy
 * carries the 300 character excerpt a card shows. The seed reads the registry,
 * stores both, keeps the keys a harvest source adds of its own in
 * course_attributes, and stores the published form of every number and date, so
 * frontend/data can be written from here instead of the other way round.
 */
function readCatalogue() {
  // The registry copy carries every course's full description and the shipped copy carries the
  // 300 character excerpt a card shows. Falling back to the excerpt would seed description_full
  // with truncated text and then export it over the file that held the full text, so an absent
  // registry copy is a broken checkout, not a case to handle quietly.
  return inputs.readRegistry('courses-catalog.json');
}

/**
 * The catalogue as the seed writes it, in one place for both stores.
 *
 * A row a page check removed is not a course, and that rule was applied on the MySQL side only:
 * the document store read the raw file, so it kept every removed row. The two stores then
 * disagreed by exactly the removed count - 34,454 documents against 34,300 in MySQL, out of a
 * 34,454-row file with 154 removed rows still in it - and the stack smoke caught it as a number
 * that does not match. One reader, so the two cannot disagree again.
 */
function readCatalogueForSeed() {
  const removed = readCorrections().removed;
  const rows = readCatalogue().filter((c) => !removed.has(String(c.id)));
  /* ONE COURSE, ONE ROW, IN THE DATABASE. Two harvest generations wrote the same course under two
     ids - the old `course-<provider>-<hash>` shape and the Coursera API's own `coursera-<id>` - so
     the catalogue held 1,944 pairs that agree on title, provider and enrollmentUrl and differ only
     in id and in which fields each one filled. Deduping on the way out of the database leaves the
     table carrying every one of them, and every other reader then has to know the rule; a writer
     that does not know it puts them back. The rule lives in backend/lib/catalogue-identity.js and
     is applied here, where the duplicate enters. */
  const { rows: deduped, dropped } = dedupeCatalogue(rows);
  if (dropped.length) {
    console.log(`[seed] ${dropped.length} catalogue row(s) are the same course as another row and are not seeded: ${dropped.slice(0, 5).join(', ')}${dropped.length > 5 ? ', ...' : ''}`);
  }
  return deduped;
}

/** the published form of a value: null when the source published no key, "" when it published "" */
/**
 * The descriptions a person decided must not print, by id, from the document that keeps the text.
 *
 * Read here rather than in the export because the seed is where a row is turned into the row the
 * catalogue holds: blanking it later would leave the database carrying text the site must not show,
 * and every derived file would have to remember to strip it.
 */
function readBlankedDescriptions() {
  const doc = inputs.readRegistry('blanked-descriptions.json');
  if (!doc || !Array.isArray(doc.rows)) {
    throw new Error('blanked-descriptions.json is missing or carries no rows, and a run that cannot read it would print every placeholder again');
  }
  return doc;
}

/** corrections that came out of a page check, applied before anything is stored */
function readCorrections() {
  // An absent corrections document used to return an empty map, which put the rows a page check
  // had removed back into the catalogue and dropped five corrections, with the seed still
  // reporting success. It is an input, so it fails like one.
  const doc = inputs.readRegistry('course-corrections.json');
  return {
    map: new Map((doc.corrections || []).map((c) => [String(c.id), c])),
    // rows a page check showed are not courses at all: kept in the file with the
    // reason, filtered out of the catalogue, so nobody re-adds them from the source
    removed: new Set((doc.removed || []).map((r) => String(r.id))),
  };
}

/**
 * Facts read off a course's own page (scripts/enrichment/read-course-pages.js -> build-course-
 * enrichment.js). An absent document is a tree where nobody has read a page yet, which is not an
 * error: it applies nothing, exactly as an empty document would.
 */
function readEnrichment() {
  // the one registry document the seed reads that may be absent: a tree where no page has been
  // read yet has no file, and that is not a broken checkout
  if (!fs.existsSync(path.join(env.registryDir, 'course-enrichment.json'))) return { courses: [] };
  return inputs.readRegistry('course-enrichment.json');
}

/** where the excerpt came from, as far as the data proves it. A truncation marker
 *  means longer source text was cut, which is not the same as that text having been
 *  found on the page: that stays 'excerpt' until someone re-checks it. A complete
 *  sentence proves nothing either way, so it stays null. */
const descriptionSource = (excerpt) => (excerpt && excerpt.endsWith('…') ? 'excerpt' : null);
/** the published form of a value: null when the source published no key, "" when it published "" */
const published = (value) => (value === undefined || value === null ? null : String(value));
/** the published value as the JSON token the file carries ("", 0, "0", 4.8) */
const publishedJson = (value) => (value === undefined ? null : JSON.stringify(value));
/** the numeric projection of a published value, null when it published nothing usable */
const numeric = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const COURSE_COLUMNS = [
  'external_id', 'dataset_id', 'title', 'provider_id', 'listing_slug', 'listing_position', 'dataset_position', 'provider_name',
  'platform', 'track', 'faculty', 'level', 'duration', 'is_free', 'certificate',
  'rating', 'rating_json', 'reviews_count', 'reviews_count_json',
  'language', 'region', 'start_date', 'start_date_text', 'end_date', 'end_date_text',
  'enrolled_count', 'enrolled_count_json', 'thumbnail_url', 'enrollment_url',
  'source_url', 'free_checked_at_text', 'description', 'description_full', 'description_source',
  'verified_at', 'verified_at_text', 'field_order',
];

/**
 * The 80-skill index, imported once from the file that used to be the only record of it.
 * After this the file is an output: see database/mysql/student/015_skill_index.sql.
 */
async function seedSkillIndex() {
  // The only record of the 80 skills. Without it skill_index stays empty and skill-courses.json
  // exports empty, which a comparison against an empty database would call a match.
  const doc = inputs.readRegistry('skill-list.json');
  const skills = doc.skills && typeof doc.skills === 'object' ? doc.skills : {};
  const rows = Object.entries(skills).map(([skill, entry], position) => [
    String(skill),
    position,
    String((entry && entry.id) || ''),
    String((entry && entry.title) || ''),
    String((entry && entry.provider) || ''),
    String((entry && entry.url) || ''),
    entry && entry.free === true ? 1 : (entry && entry.free === false ? 0 : null),
    entry && entry.rating !== undefined && entry.rating !== null && entry.rating !== '' ? Number(entry.rating) : null,
    entry && entry.courses !== undefined && entry.courses !== null ? Number(entry.courses) || 0 : 0,
    'file',
  ]);
  await queryAll('DELETE FROM skill_index');
  if (rows.length) {
    await upsertMany('skill_index',
      ['skill', 'position', 'published_id', 'title', 'provider', 'url', 'is_free', 'rating', 'courses_count', 'source'],
      rows,
      ['position', 'published_id', 'title', 'provider', 'url', 'is_free', 'rating', 'courses_count', 'source']);
  }
  return { count: rows.length };
}

async function seedCourses(providers) {
  const { map: providerMap, byNameLower, slugs: providerSlugs } = providers;
  const courses = readCatalogueForSeed();
  // a row measured against its own page is corrected here, not by hand in the file:
  // the file is the output, and a re-seed must never lose the correction
  const corrections = readCorrections();
  /* THE RULE LIVES IN backend/lib/course-corrections.js, because this is not the only writer that
     publishes a row: backend/lib/catalogue-copies.js writes the copies on disk and applies the same
     document there. A correction applied by one writer and not the other is a database and a copy that
     disagree the moment a provider's text changes, which is what the export refused on 25 December. */
  applyCorrections(courses, corrections.map);
  /* The blanks a person recorded, applied where the row is written: a placeholder, a title repeat or
     a fragment of the title loses its description line and keeps its place in the catalogue. */
  const { applyBlankedDescriptions } = require('../lib/blanked-descriptions');
  applyBlankedDescriptions(courses, readBlankedDescriptions());
  // the same place, for the same reason: facts read off the course's own page fill the fields the
  // row leaves empty, and a re-seed must never lose what a page read established
  const enrichment = readEnrichment();
  /* A correction has already decided these rows (applyCorrections, above), and a decision outranks a
     page read the way a page read outranks a curated summary: correction, then page, then the row. */
  applyToRows(courses, enrichment, { decided: new Set(corrections.map.keys()) });
  const enrichmentById = indexById(enrichment);
  // the key list of the row the site ships: the registry copy carries more keys than
  // the file published, and the export reproduces the file's own keys, so the shipped
  // row's key order is what gets stored
  const publishedKeys = new Map();
  for (const row of readJson('courses-catalog.json')) {
    if (row && row.id) publishedKeys.set(String(row.id), Object.keys(row).join(','));
  }
  /*
   * The provider listing is derived here, not read from frontend/data/provider-courses.json.
   *
   * A course belongs to the provider it names. The listing for a provider is therefore the
   * catalogue's own rows naming it, in catalogue order, and the provider's course count is that
   * listing's length: one row per course, one provider per row, no third copy. The file used to be
   * an input as well as an output (the seed read it, run-providers rewrote it after a harvest, and
   * the export wrote it), so a harvested course could name a provider, appear in no listing, and be
   * counted by neither. provider-courses.json is an export like the rest now, and the catalogue is
   * the single input.
   */
  // the rule itself lives in backend/lib/provider-names.js, so the guard that counts these
  // listings resolves a name exactly the way the seed does instead of carrying a second copy
  const slugForName = (name) => providerSlugForName(name, byNameLower, providerSlugs);
  const listingBySlug = new Map();
  const listingPosition = new Map();
  const listingCount = new Map();

  const seen = new Set();
  const rows = [];
  const externalIds = [];
  const attributes = [];
  let datasetPosition = 0;
  for (const c of courses) {
    let externalId = String(c.id || '').trim();
    if (!externalId) continue;
    if (seen.has(externalId)) {
      let n = 2;
      while (seen.has(`${externalId}--${n}`)) n += 1;
      externalId = `${externalId}--${n}`;
    }
    seen.add(externalId);
    const listingSlug = slugForName(c.provider);
    const providerId = listingSlug ? providerMap.get(listingSlug) || null : null;
    // the listing and its position are keyed by the id the dataset publishes: 932
    // rows repeat one, and their stored ids carry a --2 suffix, so the published id
    // is the one the listing holds
    const publishedId = String(c.id || '').trim();
    let listingPos = 0;
    if (listingSlug) {
      listingPos = listingCount.get(listingSlug) || 0;
      listingCount.set(listingSlug, listingPos + 1);
      if (!listingBySlug.has(listingSlug)) listingBySlug.set(listingSlug, []);
      listingBySlug.get(listingSlug).push(publishedId);
      if (!listingPosition.has(publishedId)) listingPosition.set(publishedId, listingPos);
    }
    const full = c.description === null || c.description === undefined ? null : String(c.description);
    rows.push([
      externalId,
      String(c.id || '').trim(),
      c.title || 'Untitled course',
      providerId,
      listingSlug,
      listingPos,
      datasetPosition,
      // the label is trimmed here as well as at the source: a trailing space in a partner
      // name is invisible on the card and breaks every exact match against the provider registry
      String(c.provider || 'Unknown provider').trim(),
      text(c.platform),
      text(c.track),
      text(c.faculty),
      text(c.level),
      text(c.duration),
      c.isFree === null || c.isFree === undefined ? null : (c.isFree ? 1 : 0),
      text(c.certificate),
      numeric(c.rating),
      publishedJson(c.rating),
      Number(c.reviewsCount || 0),
      publishedJson(c.reviewsCount),
      text(courseLanguage(c.title, c.language)),
      text(c.region),
      dateOnly(c.startDate),
      published(c.startDate),
      dateOnly(c.endDate),
      published(c.endDate),
      Number(c.enrolledCount || 0),
      publishedJson(c.enrolledCount),
      text(c.thumbnail),
      text(c.enrollmentUrl),
      text(c.source_url),
      published(c.freeCheckedAt),
      full === null ? null : excerptOf(full),
      full,
      /* THE ROW'S OWN SOURCE COMES FIRST, AFTER THE CORRECTION. The harvest records where a text came
         from - "coursera-api", "page" - in the copy it writes, and this chain used to rebuild the
         column from three other places and drop that one. So a description the provider published
         arrived in the database with no source at all, the stub rule then read a short text with no
         provenance as a stub and blanked it, and the copy beside it kept the text and its source:
         the export refused on coursera-p5RuOY7bEfCX0Qr_xQICLQ on 25 December with the database
         holding "" and the copy holding "重要なアセットとコンプライアンス要件を特定する。". A correction
         still wins, because it is a decision; the row's own record beats a label inferred from the
         shape of the text. */
      full === null ? null : (corrections.map.get(publishedId)?.descriptionSource
        || String(c.descriptionSource || '').trim()
        || descriptionSourceFor(enrichmentById.get(publishedId), excerptOf(full))
        || descriptionSource(excerptOf(full))),
      dbStamp(c.verifiedAt),
      published(c.verifiedAt),
      publishedKeys.get(publishedId) || Object.keys(c).join(','),
    ]);
    externalIds.push(externalId);
    datasetPosition += 1;
    // the source's own keys, in the order the record lists them
    Object.entries(sourceAttributes(c)).forEach(([name, value], position) => {
      attributes.push([externalId, name, JSON.stringify(value === undefined ? null : value), position]);
    });
  }
  await upsertMany(
    'courses',
    COURSE_COLUMNS,
    rows,
    COURSE_COLUMNS.filter((c) => c !== 'external_id')
  );

  const pruned = await pruneMissing('courses', rows.map((r) => r[0]));

  const idRows = await queryAll('SELECT id, external_id FROM courses');
  const idMap = new Map(idRows.map((r) => [r.external_id, r.id]));

  // every source key is rewritten each run, so a key a source stops publishing leaves
  await queryAll('DELETE FROM course_attributes');
  const attributeRows = attributes
    .map(([externalId, name, valueJson, position]) => [idMap.get(externalId), name, valueJson, position])
    .filter((r) => r[0]);
  await upsertMany('course_attributes', ['course_id', 'name', 'value_json', 'position'], attributeRows, ['value_json', 'position']);

  // provider listings: a course can sit in more than one, at a position, under an
  // id that repeats. The table is the file's own structure.
  const listingRows = [];
  for (const [slug, ids] of listingBySlug) {
    ids.forEach((publishedId, position) => {
      const id = String(publishedId);
      listingRows.push([slug, position, id, idMap.get(id) || null]);
    });
  }
  await queryAll('DELETE FROM course_listings');
  await upsertMany('course_listings', ['listing_slug', 'position', 'published_id', 'course_id'], listingRows, ['published_id', 'course_id']);
  /*
   * The count is the listing's length, and it is written here and nowhere else. providers.course_count
   * used to be copied from providers.json (26 rows disagreed with their own listing), run-providers
   * recomputed it after a harvest, and the export published it, so three numbers claimed to be the
   * same fact. The listing is the fact; a provider with no listing is 0.
   */
  await queryAll('UPDATE providers SET course_count = 0, has_courses = 0');
  for (const [slug, ids] of listingBySlug) {
    await queryAll('UPDATE providers SET course_count = ?, has_courses = ? WHERE slug = ?', [ids.length, ids.length ? 1 : 0, slug]);
  }

  const skillRows = [];
  const keepSkills = new Map();
  for (const c of courses) {
    const courseId = idMap.get(String(c.id || '').trim());
    if (!courseId || !Array.isArray(c.skills)) continue;
    if (!keepSkills.has(courseId)) keepSkills.set(courseId, new Set());
    // the order of a course's skills is visible on every card ("Core skills: …")
    c.skills.forEach((skill, position) => {
      const clean = String(skill || '').trim().slice(0, 90);
      if (clean) { skillRows.push([courseId, clean, position]); keepSkills.get(courseId).add(foldSkill(clean)); }
    });
  }
  await upsertMany('course_skills', ['course_id', 'skill', 'position'], skillRows, ['position']);
  const skillsPruned = await pruneSkills('course_skills', 'course_id', keepSkills);
  return { count: rows.length, skills: skillRows.length, skillsPruned, attributes: attributeRows.length, listings: listingRows.length, idMap, pruned };
}

async function seedInternships(providerMap) {
  const items = readRegistry('opportunities.json');
  const seen = new Set();
  const rows = [];
  const rowExternalIds = [];
  // One line per distinct value the vocabulary did not hold, naming the first row that carries it
  // and how many rows carry it in all. The ingest maps a board's contract label away before it
  // writes an opportunity (scripts/ingestion/reverse-api-ingestion.js), so a value here came from
  // a hand-kept registry document: it is worth saying out loud, and worth keeping the row for.
  const typeNotices = new Map();
  for (const o of items) {
    // upstream ids were truncated to 51 chars, so 14 rows repeat an id (Amazon
    // and SmartRecruiters city variants). The dataset keeps every row and repeats
    // the id, so dataset_id holds the dataset's id and external_id stays unique.
    let externalId = String(o.id || '').trim();
    if (!externalId) {
      rowExternalIds.push(null);
      continue;
    }
    if (seen.has(externalId)) {
      let n = 2;
      while (seen.has(`${externalId}--${n}`)) n += 1;
      externalId = `${externalId}--${n}`;
    }
    seen.add(externalId);
    rowExternalIds.push(externalId);
    // `type` holds the opportunity's own kind, which the site renders as Internship or Training /
    // Fellowship (lib/opportunity-type.js). A value outside that vocabulary is stored as the group
    // the page would have shown for it, and named here, rather than lost to the column width.
    const rawType = o.type === null || o.type === undefined ? '' : String(o.type).trim();
    const storedType = opportunityTypeFor(rawType);
    if (rawType && !isOpportunityType(rawType)) {
      const entry = typeNotices.get(rawType) || { rowIds: [], recorded: storedType };
      entry.rowIds.push(externalId);
      typeNotices.set(rawType, entry);
    }
    const images = opportunityImages(o);
    rows.push([
      externalId,
      String(o.id || '').trim(),
      o.title || 'Untitled opportunity',
      providerMap.get(`name:${String(o.orgName || '').toLowerCase()}`) || null,
      o.orgName || 'Unknown organisation',
      text(o.orgLogoText),
      storedType,
      text(o.discipline),
      text(o.facultyTrack),
      text(o.targetFaculty),
      text(o.desc),
      dateOnly(o.deadline),
      text(o.applyUrl),
      text(o.stipend),
      text(o.term),
      text(o.location),
      text(o.region),
      text(o.language),
      dateOnly(o.startDate),
      dateOnly(o.endDate),
      Number(o.applicantsCount || 0),
      o.applicantsCount === undefined ? null : publishedJson(o.applicantsCount),
      text(images.thumbnail),
      text(images.imageUrl ?? images.thumbnail),
      o.verified === undefined || o.verified === null ? null : (o.verified ? 1 : 0),
      rows.length,
      dbStamp(o.verifiedAt),
      text(o.verifiedAt),
      '_vcode' in o ? text(o._vcode) : null,
      'track' in o ? text(o.track) : null,
      text(images.file),
      /* The internship's own picture, as the harvest stamped it: null on the rows whose page
         publishes nothing, which is a real answer and not a missing one. */
      o.image ? JSON.stringify(o.image) : null,
      Object.keys(o).join(','),
    ]);
  }
  // The values the vocabulary did not hold are named here, before the rows are written, so the
  // run's output says what the database is about to store and why.
  for (const [value, entry] of typeNotices) {
    const rowsLabel = entry.rowIds.length === 1
      ? entry.rowIds[0]
      : `${entry.rowIds[0]} (and ${entry.rowIds.length - 1} more row${entry.rowIds.length === 2 ? '' : 's'})`;
    console.warn(`[seed] ${typeNotice({ source: 'opportunities.json', row: rowsLabel, field: 'type', value, recorded: entry.recorded })}`);
  }
  await upsertMany(
    'internships',
    ['external_id', 'dataset_id', 'title', 'provider_id', 'org_name', 'org_logo_text', 'type', 'discipline', 'faculty_track', 'target_faculty', 'description', 'deadline', 'apply_url', 'stipend', 'term', 'location', 'region', 'language', 'start_date', 'end_date', 'applicants_count', 'applicants_count_json', 'thumbnail', 'image_url', 'verified', 'dataset_position', 'verified_at', 'verified_at_text', 'vcode', 'harvest_track', 'local_fallback_thumbnail', 'image', 'field_order'],
    rows,
    ['dataset_id', 'title', 'provider_id', 'org_name', 'org_logo_text', 'type', 'discipline', 'faculty_track', 'target_faculty', 'description', 'deadline', 'apply_url', 'stipend', 'term', 'location', 'region', 'language', 'start_date', 'end_date', 'applicants_count', 'applicants_count_json', 'thumbnail', 'image_url', 'verified', 'dataset_position', 'verified_at', 'verified_at_text', 'vcode', 'harvest_track', 'local_fallback_thumbnail', 'field_order']
  );
  const idRows = await queryAll('SELECT id, external_id FROM internships');
  const idMap = new Map(idRows.map((r) => [r.external_id, r.id]));
  const skillRows = [];
  const keepSkills = new Map();
  items.forEach((o, index) => {
    const id = idMap.get(rowExternalIds[index]);
    if (!id || !Array.isArray(o.skills)) return;
    if (!keepSkills.has(id)) keepSkills.set(id, new Set());
    o.skills.forEach((skill, position) => {
      const clean = String(skill || '').trim().slice(0, 90);
      if (clean) { skillRows.push([id, clean, position]); keepSkills.get(id).add(foldSkill(clean)); }
    });
  });
  await upsertMany('internship_skills', ['internship_id', 'skill', 'position'], skillRows, ['position']);
  const skillsPruned = await pruneSkills('internship_skills', 'internship_id', keepSkills);
  // the JSON is the whole truth: rows no longer in the file leave the database
  const pruned = await pruneMissing('internships', rows.map((r) => r[0]));
  return { count: rows.length, skills: skillRows.length, skillsPruned, pruned };
}

async function seedJobs(providerMap) {
  const { jobExternalId } = require('../lib/job-identity');
  // The ingest's copy, not the shipped file: the shipped jobs document is what the export writes
  // out of this table, so seeding from it would let the table disagree with its own source and
  // still pass a comparison against itself.
  const payload = readRegistry('jobs-live.json');
  const jobs = payload.jobs || [];
  const rows = [];
  const rowExternalIds = [];
  jobs.forEach((j) => {
    // One posting, one id: the same key the reconciler uses, so a second pass adds nothing.
    // This used to be the row's position in the dataset, which no url-keyed row could ever match.
    const externalId = jobExternalId(j);
    rowExternalIds.push(externalId);
    rows.push([
      externalId,
      j.title || 'Untitled role',
      j.company || 'Unknown company',
      providerMap.get(`name:${String(j.company || '').toLowerCase()}`) || null,
      text(j.location),
      text(j.country),
      j.remote ? 1 : 0,
      text(j.employment_type),
      text(j.salary_range),
      dateOnly(j.posted_date),
      text(j.description),
      text(j.apply_url),
      text(j.source),
      text(j.landed_url),
      text(j.verification),
      // the ingest writes last_seen {date, how} or null on every row it writes: null is a real
      // answer (no sighting recorded), so it must reach the column as NULL and not be skipped
      j.last_seen && j.last_seen.date ? dateOnly(j.last_seen.date) : null,
      j.last_seen && j.last_seen.how ? text(j.last_seen.how) : null,
      rows.length,
      text(j.description_shard),
      text(j.department),
      text(j.industry),
      text(j.experience_level),
      j.stale ? 1 : 0,
      j.stale_since ? dateOnly(j.stale_since) : null,
      /* The posting's own picture, as the harvest stamped it: null on the rows whose page publishes
         nothing, which is a real answer and not a missing one. */
      j.image ? JSON.stringify(j.image) : null,
      j.thumbnail ? text(j.thumbnail) : null,
    ]);
  });
  await upsertMany(
    'jobs',
    ['external_id', 'title', 'company', 'provider_id', 'location', 'country', 'remote', 'employment_type', 'salary_range', 'posted_date', 'description', 'apply_url', 'source', 'landed_url', 'verification', 'last_seen_date', 'last_seen_how', 'dataset_position', 'description_shard', 'department', 'industry', 'experience_level', 'stale', 'stale_since', 'image', 'thumbnail'],
    rows,
    ['title', 'company', 'provider_id', 'location', 'country', 'remote', 'employment_type', 'salary_range', 'posted_date', 'description', 'apply_url', 'source', 'landed_url', 'verification', 'last_seen_date', 'last_seen_how', 'dataset_position', 'description_shard', 'department', 'industry', 'experience_level', 'stale', 'stale_since']
  );
  const idRows = await queryAll('SELECT id, external_id FROM jobs');
  const idMap = new Map(idRows.map((r) => [r.external_id, r.id]));
  const skillRows = [];
  const keepSkills = new Map();
  jobs.forEach((j, index) => {
    const id = idMap.get(rowExternalIds[index]);
    if (!id || !Array.isArray(j.skills)) return;
    if (!keepSkills.has(id)) keepSkills.set(id, new Set());
    j.skills.forEach((skill, position) => {
      const clean = String(skill || '').trim().slice(0, 90);
      if (clean) { skillRows.push([id, clean, position]); keepSkills.get(id).add(foldSkill(clean)); }
    });
  });
  await upsertMany('job_skills', ['job_id', 'skill', 'position'], skillRows, ['position']);
  const skillsPruned = await pruneSkills('job_skills', 'job_id', keepSkills);
  const pruned = await pruneMissing('jobs', rows.map((r) => r[0]));
  return { count: rows.length, skills: skillRows.length, skillsPruned, pruned, meta: payload.meta || null };
}

/**
 * The Arabic editions: catalogue rows, not a footnote, so they live beside the
 * catalogue in MySQL as well as in the document store.
 */
async function seedArabicCourses() {
  const items = readJson('courses-arabic.json');
  const rows = [];
  items.forEach((a, position) => {
    const externalId = String(a.id || '').trim();
    if (!externalId) return;
    rows.push([
      externalId,
      String(a.title || ''),
      text(a.provider),
      text(a.platform),
      text(a.language),
      a.compact ? 1 : 0,
      text(a.enrollmentUrl),
      text(a.source),
      published(a.verifiedAt),
      text(a.thumbnail),
      position,
    ]);
  });
  await upsertMany(
    'arabic_courses',
    ['external_id', 'title', 'provider', 'platform', 'language', 'compact', 'enrollment_url', 'source', 'verified_at_text', 'thumbnail', 'dataset_position'],
    rows,
    ['title', 'provider', 'platform', 'language', 'compact', 'enrollment_url', 'source', 'verified_at_text', 'thumbnail', 'dataset_position']
  );
  const pruned = await pruneMissing('arabic_courses', rows.map((r) => r[0]));
  return { count: rows.length, pruned };
}

async function seedMongo(courseIdMap, payloadMeta) {
  const db = await mongo.connect();
  const { courseDetails, localizations, taxonomies } = mongo.collections();
  await courseDetails.createIndex({ externalId: 1 }, { unique: true });
  await courseDetails.createIndex({ 'provider.slug': 1 });
  await courseDetails.createIndex({ track: 1, faculty: 1 });
  await localizations.createIndex({ courseId: 1 });
  await localizations.createIndex({ titleAr: 'text', title: 'text' });
  await mongo.collections().threads.createIndex({ lastMessageAt: -1 });
  await mongo.collections().events.createIndex({ at: -1 });
  await mongo.collections().events.createIndex({ type: 1, at: -1 });
  await mongo.collections().savedSearches.createIndex({ userId: 1, createdAt: -1 });

  /* readCatalogueForSeed, not the raw file: the document store used to keep every row a page
     check removed, which is the 34,454 against 34,300 the stack smoke caught. */
  const courses = readCatalogueForSeed();
  const providersBySlug = new Map();
  for (const p of await queryAll('SELECT id, slug, name, logo_url, type FROM providers')) {
    providersBySlug.set(p.slug, p);
    providersBySlug.set(`name:${p.name.toLowerCase()}`, p);
  }
  const ops = [];
  const seenDoc = new Set();
  for (const c of courses) {
    let externalId = String(c.id || '').trim();
    if (!externalId) continue;
    // same collision rule as MySQL, so the document side keeps every course too
    if (seenDoc.has(externalId)) {
      let n = 2;
      while (seenDoc.has(`${externalId}--${n}`)) n += 1;
      externalId = `${externalId}--${n}`;
    }
    seenDoc.add(externalId);
    const canonicalProvider = canonicalProviderName(c.provider);
    const provider = providersBySlug.get(`name:${canonicalProvider.toLowerCase()}`)
      || providersBySlug.get(slugify(canonicalProvider))
      || null;
    const doc = {
      externalId,
      courseId: courseIdMap.get(externalId) || null,
      title: c.title || null,
      description: c.description || null,
      skills: Array.isArray(c.skills) ? c.skills : [],
      thumbnail: c.thumbnail || null,
      enrollmentUrl: c.enrollmentUrl || null,
      track: c.track || null,
      faculty: c.faculty || null,
      platform: c.platform || null,
      provider: provider
        ? { id: provider.id, slug: provider.slug, name: provider.name, logoUrl: provider.logo_url, type: provider.type }
        : { id: null, slug: slugify(c.provider || ''), name: c.provider || null, logoUrl: null, type: null },
      facts: {
        level: c.level || null,
        duration: c.duration || null,
        certificate: c.certificate || null,
        language: c.language || null,
        region: c.region || null,
        isFree: !!c.isFree,
        rating: c.rating ?? null,
        reviewsCount: c.reviewsCount ?? 0,
        enrolledCount: c.enrolledCount ?? 0,
        startDate: dateOnly(c.startDate),
        endDate: dateOnly(c.endDate),
        verifiedAt: c.verifiedAt || null,
      },
      updatedAt: new Date(),
    };
    ops.push({ updateOne: { filter: { externalId }, update: { $set: doc }, upsert: true } });
  }
  let detailsWritten = 0;
  for (const chunk of chunks(ops, 500)) {
    const res = await courseDetails.bulkWrite(chunk, { ordered: false });
    detailsWritten += res.upsertedCount + res.matchedCount;
  }

  const prunedDetails = await courseDetails.deleteMany({ externalId: { $nin: Array.from(seenDoc) } });

  const arabic = readJson('courses-arabic.json');
  const arabicOps = arabic.map((a) => {
    const set = {
      courseId: String(a.id),
      mysqlCourseId: courseIdMap.get(String(a.id)) || null,
      title: a.title || null,
      provider: a.provider || null,
      platform: a.platform || null,
      lang: a.language || null,
      compact: a.compact ?? null,
      enrollmentUrl: a.enrollmentUrl || null,
      source: a.source || null,
      verifiedAt: a.verifiedAt || null,
      updatedAt: new Date(),
    };
    // 1,454 of the 1,757 editions publish a thumbnail and 303 publish no such key, so the
    // document carries the field only when the record does. The unset matters on a re-seed:
    // an edition that loses its thumbnail upstream must not keep the one it had.
    const update = { $set: set };
    if (Object.prototype.hasOwnProperty.call(a, 'thumbnail')) set.thumbnail = a.thumbnail;
    else update.$unset = { thumbnail: '' };
    return { updateOne: { filter: { courseId: String(a.id) }, update, upsert: true } };
  });
  let arabicWritten = 0;
  for (const chunk of chunks(arabicOps, 500)) {
    const res = await localizations.bulkWrite(chunk, { ordered: false });
    arabicWritten += res.upsertedCount + res.matchedCount;
  }

  const tracks = readJson('tracks-hierarchy.json');
  const logos = readJson('provider-logos.json');
  await taxonomies.updateOne(
    { _id: 'tracks-hierarchy' },
    { $set: { _id: 'tracks-hierarchy', data: tracks, updatedAt: new Date() } },
    { upsert: true }
  );
  await taxonomies.updateOne(
    { _id: 'provider-logos' },
    { $set: { _id: 'provider-logos', data: logos, updatedAt: new Date() } },
    { upsert: true }
  );
  /*
   * provider-courses.json lists its providers in the harvest's own order, which the courses do not
   * imply. That order is a registry input (database/registry/provider-course-order.json), not a copy
   * of the shipped file: a provider the file has never seen is appended in slug order, so an empty
   * database reproduces the shipped key order instead of a catalogue order that would rewrite every
   * key of the file on the next export.
   */
  const rawOrder = inputs.readRegistry('provider-course-order.json');
  const storedOrder = (Array.isArray(rawOrder) ? rawOrder : (rawOrder && Array.isArray(rawOrder.order) ? rawOrder.order : []))
    .map((slug) => String(slug));
  const listingSlugs = (await queryAll('SELECT DISTINCT listing_slug FROM course_listings')).map((r) => r.listing_slug);
  const order = storedOrder.filter((slug) => listingSlugs.includes(slug));
  for (const slug of listingSlugs.filter((s) => !order.includes(s)).sort()) order.push(slug);
  await taxonomies.updateOne(
    { _id: 'provider-course-order' },
    { $set: { _id: 'provider-course-order', order, updatedAt: new Date() } },
    { upsert: true }
  );
  // the dataset's own generation date and the jobs file's meta block: the derived
  // endpoints (counts, skill-courses) date their output with it, and
  // jobs-live.json serves its meta verbatim
  const countsFile = readJson('counts.json');
  await taxonomies.updateOne(
    { _id: 'dataset-meta' },
    {
      $set: {
        _id: 'dataset-meta',
        generated: countsFile.generated || null,
        jobsMeta: payloadMeta || null,
        updatedAt: new Date(),
      },
    },
    { upsert: true }
  );

  const counts = {
    course_details: await courseDetails.countDocuments(),
    course_localizations: await localizations.countDocuments(),
    taxonomies: await taxonomies.countDocuments(),
    message_threads: await db.collection('message_threads').countDocuments(),
    event_log: await db.collection('event_log').countDocuments(),
    saved_searches: await db.collection('saved_searches').countDocuments(),
  };
  return { detailsWritten, arabicWritten, counts };
}

// Demo accounts. The same three exist in lite mode (backend/lite/routes.js), with
// the same emails and password, so the documented sign-in works whichever data
// layer is serving. They are the only accounts a fresh local database has, which
// is why they stay in the seed: the static site seeds nothing in the browser and
// offers no demo buttons, so this is how a person gets in on a new database.
// Seeding is idempotent about accounts, not about the demo password. Outside production a re-seed
// puts every demo seat back on the documented password, because that is what the repository and the
// demo script promise: a database seeded once with a different DEMO_PASSWORD used to keep the old
// hash forever, so the documented password stopped working and the failure read as a bad login with
// no explanation. In production the opposite holds: an existing password is never overwritten, and
// with DEMO_PASSWORD unset a generated password is printed once instead of the repository's literal.
const { demoPasswordPlan } = require('../lib/seed-password');
const DEMO_PLAN = demoPasswordPlan();
const DEMO_PASSWORD = DEMO_PLAN.value;
const IS_PRODUCTION = DEMO_PLAN.isProduction;
const DEMO_PASSWORD_SET = DEMO_PLAN.set;
// an admin is never seeded with a password that lives in this repository: it is off
// unless SEED_DEMO_ADMIN=true is set, and then ADMIN_PASSWORD must be supplied
const SEED_DEMO_ADMIN = process.env.SEED_DEMO_ADMIN === 'true';
const ADMIN_PASSWORD = String(process.env.ADMIN_PASSWORD || process.env.LITE_ADMIN_PASSWORD || '');
/* The seats live in backend/seed/demo-accounts.js, because scripts/local/demo-up.sh has to print the
   address of the administrator and printing it from a second copy is how it printed a student
   address beside the administrator's password. One list, read by the thing that creates the rows
   and by the thing that tells a person how to sign in to them. */
const { DEMO_ACCOUNTS } = require('./demo-accounts');

async function seedDemoAccounts() {
  const out = [];
  if (SEED_DEMO_ADMIN && ADMIN_PASSWORD.length < 8) {
    throw new Error(
      '[seed] SEED_DEMO_ADMIN=true needs ADMIN_PASSWORD (or LITE_ADMIN_PASSWORD) of at least 8 characters; ' +
      'refusing to create an admin account with the demo password that is published in this repository'
    );
  }
  for (const account of DEMO_ACCOUNTS) {
    /* Two kinds of administrator: the head seat, which is created only when the operator asked for it
       and takes ADMIN_PASSWORD, and the demo console seat, which takes the documented demo password
       and is created outside production only. */
    const demoAdminSeat = account.role === 'admin' && account.demo_password === true;
    if (account.role === 'admin' && !demoAdminSeat && !SEED_DEMO_ADMIN) {
      out.push({ email: account.email, role: account.role, status: 'skipped (set SEED_DEMO_ADMIN=true and ADMIN_PASSWORD to seed an admin)' });
      continue;
    }
    if (demoAdminSeat && String(process.env.NODE_ENV || '').toLowerCase() === 'production') {
      out.push({ email: account.email, role: account.role, status: 'skipped (production: the published demo password cannot be an administrator)' });
      continue;
    }
    const existing = await one('SELECT id, role, provider_slug FROM app_users WHERE email = ?', [account.email]);
    if (existing) {
      if (existing.role !== account.role) {
        /* Becoming an administrator is the one role change that can collide with the single-root
           index, so the head is decided with the role rather than after it. */
        if (account.role === 'admin') {
          const root = demoAdminSeat
            ? await one("SELECT id FROM app_users WHERE role = 'admin' AND admin_head_id IS NULL AND id <> ? LIMIT 1", [existing.id])
            : null;
          await queryAll('UPDATE app_users SET role = ?, admin_head_id = ? WHERE id = ?', [account.role, root ? root.id : null, existing.id]);
        } else {
          await queryAll('UPDATE app_users SET role = ? WHERE id = ?', [account.role, existing.id]);
        }
      }
      if (account.provider_slug && existing.provider_slug !== account.provider_slug) {
        await queryAll('UPDATE app_users SET provider_slug = ? WHERE id = ?', [account.provider_slug, existing.id]);
      }
      /* A demo employer is the owner of its own company, so the team screen has a row to list.
         ensureOwnerSeat leaves an existing seat alone, including one somebody removed. */
      if (account.role === 'employer') {
        await employerMembership.ensureOwnerSeat(existing.id);
      }
      /* Outside production the documented password has to work after every seed, so an existing
         demo seat is put back on it. The admin seat is left alone: its password is ADMIN_PASSWORD,
         which the operator supplied, and rewriting it to the demo literal would be worse than
         useless. In production nothing is overwritten, ever. */
      if ((account.role !== 'admin' || demoAdminSeat) && DEMO_PLAN.allowReset) {
        const resetHash = await bcrypt.hash(DEMO_PASSWORD, env.auth.bcryptRounds);
        await queryAll('UPDATE app_users SET password_hash = ? WHERE id = ?', [resetHash, existing.id]);
        out.push({ email: account.email, role: account.role, status: 'password reset to the documented demo password' });
        continue;
      }
      out.push({ email: account.email, role: account.role, status: 'already present (password unchanged)' });
      continue;
    }
    const hash = await bcrypt.hash((account.role === 'admin' && !demoAdminSeat) ? ADMIN_PASSWORD : DEMO_PASSWORD, env.auth.bcryptRounds);
    /* The head this account answers to, decided BEFORE the row exists.
     *
     * uq_accounts_single_root is unique over "is a root administrator", so a row inserted as a root
     * and pointed at the head one statement later is a duplicate-key error, not a fix-up: with
     * SEED_DEMO_ADMIN=true on an empty database the seed created the head, inserted the demo console
     * seat as a second root, and died with ER_DUP_ENTRY - the documented path seeded nothing. The
     * column is in the INSERT now, so there is never a moment with two roots. */
    let adminHeadId = null;
    if (demoAdminSeat) {
      const root = await one("SELECT id FROM app_users WHERE role = 'admin' AND admin_head_id IS NULL LIMIT 1");
      adminHeadId = root ? root.id : null;
    }
    const result = await queryAll(
      `INSERT INTO app_users (uuid, username, email, password_hash, full_name, role, faculty, department, country, provider_slug, admin_head_id, email_verified)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [crypto.randomUUID(), await uniqueUsername(account.email), account.email, hash, account.full_name, account.role, account.faculty, account.department, account.country, account.provider_slug || null, adminHeadId]
    );
    if (account.role === 'admin') {
      for (const scope of ADMIN_SCOPES) {
        await queryAll('INSERT IGNORE INTO admin_scopes (account_id, scope) VALUES (?, ?)', [result.insertId, scope]);
      }
    }
    /* The company's first owner seat, written with the account: without it the team screen listed
       nobody on the account that owns it (071_employer_owner_seat.sql covers older rows). */
    if (account.role === 'employer') {
      await employerMembership.ensureOwnerSeat(result.insertId);
    }
    out.push({ email: account.email, role: account.role, status: 'created' });
  }
  return out;
}

/* One demo posting and one application to it. A freshly seeded database otherwise gives the
 * employer account a Hiring Hub that answers correctly and shows nothing: no posting to apply to,
 * so no application either, and the page cannot tell that apart from a quiet week. The posting
 * belongs to the seeded employer and is stored approved, because the seed creates no admin by
 * default and a pending row would sit in a queue nobody on this machine can clear. The application
 * is the seeded student's, with the note a person would actually type.
 *
 * Both rows are keyed so a re-seed never duplicates them: the posting by its posting_id, the
 * application by (user_id, target_key). On a re-seed the existing rows are left alone, so a
 * decision someone recorded while demonstrating is not quietly reset to submitted.
 */
const DEMO_POSTING_ID = 'post-demo-data-analyst';
const DEMO_POSTING = {
  title: 'Data Analyst Intern',
  org: 'Nile Analytics',
  /* Read by a student, not by us. The old text explained the seed - "a demo posting that ships with
     the seed" - to a reader who has no idea what a seed is and who learns from it that the board is
     populated by fixtures. The honesty stays; the mechanism goes. */
  description: 'An example posting, here so the employer flow can be shown end to end: six months in ' +
    'Cairo, building dashboards and reporting on operational data.',
  coverNote: 'I built three dashboards in Python and led a four-person analytics project. ' +
    'I would like to work on your reporting pipeline.'
};

async function seedDemoHiring() {
  const employer = await one('SELECT id, full_name FROM app_users WHERE email = ?', ['employer@huntyourtrack.local']);
  const student = await one('SELECT id FROM app_users WHERE email = ?', ['student@huntyourtrack.local']);
  if (!employer || !student) return { skipped: 'the demo accounts are not in this database' };
  const admin = await one('SELECT id FROM app_users WHERE email = ?', ['youssef.kamal@example.com']);
  await insertIgnoreMany('employer_postings',
    ['posting_id', 'employer_user_id', 'employer_name', 'title', 'org', 'kind', 'faculty', 'location', 'description', 'status', 'decided_by', 'decided_at'],
    [[DEMO_POSTING_ID, employer.id, employer.full_name, DEMO_POSTING.title, DEMO_POSTING.org, 'internship',
      'computers-ai', 'Cairo', DEMO_POSTING.description, 'approved_permanent', admin ? admin.id : null, new Date()]]);
  /* A reseed refreshes the sample's wording. The insert above ignores an existing row, so without
     this a database seeded once keeps the copy it was born with, and a copy fix would never reach it. */
  await queryAll('UPDATE employer_postings SET description = ?, title = ?, org = ? WHERE posting_id = ?',
    [DEMO_POSTING.description, DEMO_POSTING.title, DEMO_POSTING.org, DEMO_POSTING_ID]);
  const posting = await one('SELECT posting_id FROM employer_postings WHERE posting_id = ?', [DEMO_POSTING_ID]);
  if (!posting) return { skipped: 'the demo posting could not be written' };
  /* target_key is generated from the target columns, so only the target is written here. */
  await insertIgnoreMany('applications',
    ['user_id', 'target_type', 'posting_id', 'status', 'cover_note'],
    [[student.id, 'posting', posting.posting_id, 'submitted', DEMO_POSTING.coverNote]]);
  const application = await one(
    "SELECT id FROM applications WHERE user_id = ? AND target_type = 'posting' AND posting_id = ?",
    [student.id, posting.posting_id]
  );
  return { posting: posting.posting_id, applicant: 'student@huntyourtrack.local', application: application ? application.id : null };
}

async function mysqlCounts() {
  const tables = ['app_users', 'app_sessions', 'providers', 'courses', 'course_attributes', 'arabic_courses', 'course_skills', 'internships', 'internship_skills', 'jobs', 'job_skills', 'applications', 'employer_postings', 'follows', 'saved_items', 'message_threads', 'messages', 'reports', 'moderation_queue', 'admin_scopes', 'notifications', 'course_completions', 'provider_connectors', 'provider_connector_runs', 'connector_sources'];
  const out = {};
  for (const t of tables) {
    const row = await one(`SELECT COUNT(*) AS c FROM ${t}`);
    out[t] = Number(row.c);
  }
  return out;
}

async function main() {
  const started = Date.now();
  // Every file this seed needs is present and parses before the first write. A missing input used
  // to leave an empty table behind and print success.
  const ready = inputs.preflight();
  console.log(`[seed] reading ${ready.dataDir} and ${ready.registryDir} (${ready.files} required file(s))`);

  /* What this database already holds, before anything is written, and what a second run does about
     it. Every stage below is an upsert or an insert-if-absent, so an interrupted run leaves a
     database the next run finishes rather than one that has to be started over. */
  const before = await mysqlCounts().catch((err) => {
    /* No schema yet is the one case where the counts cannot be read, and it is the next command's
       problem: say which command rather than dying on a bare ER_NO_SUCH_TABLE. */
    console.error(`[seed] could not read what this database holds (${err && err.code ? err.code : 'unknown error'}): run \`npm run migrate\` first.`);
    throw err;
  });
  console.log(`[seed] this database holds ${before.app_users} account(s) and ${before.courses} course(s) before this run.`);
  console.log('[seed] every stage below is an upsert, so a second run finishes what an interrupted one left.');

  const stage = (name) => console.log(`[seed] stage: ${name}`);

  /* ACCOUNTS FIRST, and this order is the point of this block.
   *
   * They used to be written last, after the whole catalogue and the Mongo mirror - fifty seconds of
   * work on the full 34,454 rows. A run interrupted before the end therefore left a database that
   * looked finished from every other angle: every page rendered, the API answered, health said ok,
   * and every sign-in was refused because the account table was empty. Written first, an
   * interrupted run leaves a database somebody can sign in to with a partial catalogue, which is a
   * state a person can see and understand.
   *
   * Nothing here reads the catalogue, and nothing below depends on this having run last. */
  stage('accounts');
  const demo = await seedDemoAccounts();
  for (const d of demo) console.log(`[seed] demo ${d.role.padEnd(8)} ${d.email} (${d.status})`);
  /* The password is printed when it is worth knowing: on a laptop it is the documented constant, and
     in production it is either what the operator set or a value generated for this run. A production
     re-seed that changed nothing prints nothing, because there is no new password to announce. */
  const created = demo.some((d) => d.status === 'created');
  const reset = demo.some((d) => String(d.status).startsWith('password reset'));
  if (created || reset || DEMO_PASSWORD_SET) {
    console.log(`[seed] demo password: ${DEMO_PASSWORD} (${DEMO_PLAN.why})`);
  } else {
    console.log(DEMO_PLAN.allowReset
      ? '[seed] the demo accounts already existed, so their passwords are unchanged and no password is printed'
      : '[seed] the demo accounts already existed and their passwords are unchanged: resetting them to the documented password needs an explicit NODE_ENV=development, test or local, and an unset NODE_ENV is not that signal');
  }
  const hiring = await seedDemoHiring();
  console.log(hiring.skipped
    ? `[seed] demo hiring skipped: ${hiring.skipped}`
    : `[seed] demo hiring: posting ${hiring.posting} (approved), application ${hiring.application} from ${hiring.applicant}`);

  /* The thirteen seats the demo is driven from, and only when asked for by name.
   *
   * They are not part of the ordinary seed because every one of them carries the password this
   * repository publishes, four of them are administrators, and a fresh database should not come up
   * with that on a public host. SEED_TEST_ACCOUNTS=true is the same word lite mode uses for the same
   * seats, and the production refusal lives in seedTestAccountsMysql, so this flag cannot bypass it:
   * with NODE_ENV=production the call throws and names the command that works instead. */
  if (String(process.env.SEED_TEST_ACCOUNTS || '').toLowerCase() === 'true') {
    stage('test accounts');
    const { seedTestAccountsMysql, credentialsText } = require('./test-accounts');
    const made = await seedTestAccountsMysql({});
    console.log(`[seed] test accounts: ${made.created.length} created, ${made.present.length} already present, ${made.reset.length} password(s) reset`);
    for (const note of made.notes || []) console.log(`[seed] test accounts: ${note}`);
    console.log(credentialsText({ password: made.password }));
  }

  /* Every employer account the seed leaves behind is on its own team, whichever stage created it:
     the demo seats, the people fixtures and the test accounts all insert employer rows, and a row
     with no seat is an account whose Team screen lists nobody and whose member count reads 0.
     One statement, the same one 071_employer_owner_seat.sql runs for the accounts that predate it,
     so the seed and the migration cannot disagree about what a seated employer is. Idempotent: a
     seat of any status is left alone. */
  const seated = await queryAll(
    `INSERT INTO employer_members (employer_user_id, member_user_id, role, status, joined_at)
     SELECT a.id, a.id, 'owner', 'active', a.created_at
       FROM accounts a
      WHERE a.role = 'employer'
        AND a.status <> 'deleted'
        AND NOT EXISTS (SELECT 1 FROM employer_members m WHERE m.member_user_id = a.id)`
  );
  if (seated && seated.affectedRows) {
    console.log(`[seed] employer seats: ${seated.affectedRows} owner seat(s) written for employers that had none`);
  }

  stage('providers');
  const providers = await seedProviders();
  console.log(`[seed] providers upserted: ${providers.count} (pruned: ${providers.pruned})`);
  stage('skills');
  const skills = await seedSkillIndex();
  stage('courses');
  const courses = await seedCourses(providers);
  console.log(`[seed] skill index: ${skills.count} skill(s) imported from database/registry/skill-list.json`);
  console.log(`[seed] courses upserted: ${courses.count} (skills: ${courses.skills}, source keys: ${courses.attributes}, listing entries: ${courses.listings})`);
  stage('internships');
  const internships = await seedInternships(providers.map);
  console.log(`[seed] internships upserted: ${internships.count} (skills: ${internships.skills}, pruned: ${internships.pruned})`);
  stage('jobs');
  const jobs = await seedJobs(providers.map);
  console.log(`[seed] jobs upserted: ${jobs.count} (skills: ${jobs.skills}, pruned: ${jobs.pruned})`);
  stage('arabic editions');
  const arabic = await seedArabicCourses();
  console.log(`[seed] arabic editions upserted: ${arabic.count} (pruned: ${arabic.pruned})`);
  // The connector inventory says how each provider's data can be read. It is rebuilt every seed
  // because the coverage record is what it is built from, and it is allowed to fail without
  // stopping the seed: an empty or stale registry must not block the nightly run.
  try {
    stage('connector inventory');
    const connectors = await seedProviderConnectors();
    const projected = await projectConnectorHealth();
    console.log(`[seed] connectors: ${connectors.rows} row(s) for ${connectors.providers} provider(s) ` +
      `(platform-partner ${connectors.platformPartner}, site-crawl ${connectors.siteCrawl}, both ${connectors.both}, ` +
      `ats ${connectors.ats}, unknown ${connectors.unknown}); ` +
      `${connectors.viaPlatformPartner} via a platform, ${connectors.withOwnCoursePages} with their own course pages; ` +
      `${connectors.boards} board(s) over ${connectors.systems} ATS system(s) ` +
      `(${connectors.boardsOnProviderRows} on a provider's row, ${connectors.boardsWithoutProvider} employer(s) with no provider row); ` +
      `${connectors.searchFeeds} search feed row(s) ` +
      `(${connectors.feedsOnProviderRows} on a provider's row, ${connectors.feedsWithoutProvider} employer(s) with no provider row); ` +
      `site_reachable projected for ${projected.projected}`);
  } catch (err) {
    console.warn(`[seed] connector inventory skipped: ${err.code || err.message}`);
  }
  // The sources carry the terms we may show, built from each connector's own spec so a licence
  // cannot drift from the code that states it. Like the inventory above, it is allowed to fail
  // without stopping the seed.
  try {
    stage('source licences');
    const sources = await seedConnectorSources();
    console.log(`[seed] sources: ${sources.rows} row(s) with terms ` +
      `(licensed ${sources.licensed}, unlicensed ${sources.unlicensed}, unknown ${sources.unknown})`);
  } catch (err) {
    console.warn(`[seed] source licences skipped: ${err.code || err.message}`);
  }
  stage('mongo mirror');
  const mongoStats = await seedMongo(courses.idMap, jobs.meta);
  console.log(`[seed] mongo course_details: ${mongoStats.counts.course_details}, localizations: ${mongoStats.counts.course_localizations}`);
  console.log('[seed] catalogue done; the accounts were written before it.');

  const counts = await mysqlCounts();
  await queryAll('INSERT INTO seed_runs (source, rows_json) VALUES (?, ?)', [
    'frontend/data',
    JSON.stringify({ mysql: counts, mongo: mongoStats.counts }),
  ]);
  console.log('\n=== MySQL row counts ===');
  for (const [t, c] of Object.entries(counts)) console.log(`  ${t.padEnd(22)} ${c}`);
  console.log('=== MongoDB document counts ===');
  for (const [t, c] of Object.entries(mongoStats.counts)) console.log(`  ${t.padEnd(22)} ${c}`);
  console.log(`[seed] done in ${Date.now() - started} ms`);
  /* A reset that leaves no account behind looks exactly like a broken server: the console cannot
     sign in, the recorder gets AUTH_BAD_CREDENTIALS, and the hunt starts at the wrong end. So the
     seed says what it did not create, in its own output, where the person who ran the reset reads it. */
  if (!SEED_DEMO_ADMIN) {
    /* The line says what this run did, and nothing it did not do. It used to announce that the demo
       seats were NOT created whenever the administrator was skipped - while the four seats had just
       been created and their password printed a few lines above. A reader on a fresh clone was told
       there was no account to sign in with, which is the opposite of what the run had done. */
    const headSeat = DEMO_ACCOUNTS.find((a) => a.role === 'admin' && !a.demo_password);
    const seats = demo.filter((d) => !headSeat || String(d.email).toLowerCase() !== String(headSeat.email).toLowerCase());
    const made = seats.filter((d) => d.status === 'created');
    const kept = seats.filter((d) => /^(already present|password reset)/.test(String(d.status)));
    const failed = seats.filter((d) => made.indexOf(d) < 0 && kept.indexOf(d) < 0);
    const passwordRef = (created || reset || DEMO_PASSWORD_SET)
      ? 'the password printed above'
      : 'the documented demo password';
    /* The administrator is not part of this run, and the way to add it is not a second run of this
       seed: that re-writes the whole catalogue to add one account. The command that adds only the
       administrator is named here, with the address and name from the one list of seats. */
    const adminSeat = DEMO_ACCOUNTS.find((a) => a.role === 'admin');
    const toCreate = adminSeat
      ? 'The administrator is created on its own, with no catalogue work: '
        + `node backend/seed/create-admin.js --email ${adminSeat.email} --name "${adminSeat.full_name}" `
        + '(set ADMIN_PASSWORD of 8 characters or more, or it prints one it generated).'
      : 'The administrator is created with node backend/seed/create-admin.js --email <address> --name "<name>".';
    if (failed.length) {
      console.log(`[seed] demo seats: ${made.length} of ${seats.length} created, ${failed.length} not created `
        + `(${failed.map((d) => `${d.role} ${d.email}: ${d.status}`).join('; ')}). ${toCreate}`);
    } else if (made.length) {
      console.log(`[seed] demo seats: ${made.length} of ${seats.length} created (${made.map((d) => d.email).join(', ')}) `
        + `and ready to sign in with ${passwordRef}. The administrator was skipped because `
        + `SEED_DEMO_ADMIN is not true. ${toCreate}`);
    } else if (reset) {
      console.log(`[seed] demo seats: all ${seats.length} already existed and their passwords were put back to `
        + `${passwordRef}. The administrator was skipped because SEED_DEMO_ADMIN is not true. ${toCreate}`);
    } else {
      console.log(`[seed] demo seats: all ${seats.length} already existed and their passwords are unchanged, so `
        + `sign in with the password they were given. The administrator was skipped because `
        + `SEED_DEMO_ADMIN is not true. ${toCreate}`);
    }
  }
  await pool.end();
  await mongo.close();
}

main().catch(async (err) => {
  console.error('[seed] failed:', err);
  process.exit(1);
});
