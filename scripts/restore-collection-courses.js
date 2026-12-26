'use strict';
/*
 * Put back the courses a collection blurb took out of the catalogue.
 *
 *   node scripts/restore-collection-courses.js            what it would do
 *   node scripts/restore-collection-courses.js --write    do it
 *
 * On 21 December 275 rows left the catalogue through database/registry/course-corrections.json,
 * 177 of them real courses whose card text was a collection paragraph shared verbatim by five or
 * more rows. The commit that removed them said the fix was a strip rule rather than an edit; the
 * rule is backend/lib/card-openings.js now, so the rows can come back with their own text.
 *
 * The rows are not in any copy and never were in a tree: the read that fetched them and the removal
 * that dropped them were the same run, so the only place they still exist is the provider. This
 * script asks the provider for exactly those ids, in the batches its own API answers, and maps what
 * comes back with the same functions the harvest uses - the row shape is one mapping, and a second
 * copy of it here would drift from the first.
 *
 * Three answers are possible for an id, and each is recorded rather than assumed:
 *   restored    the provider still publishes it and no row carries its enrollment URL: it goes back
 *   duplicate   a row already ships that course under another id for the same URL: it stays out,
 *               and the correction says so, because the fault was a second card and not the text
 *   gone        the provider answers no record for it: it stays out, and the correction says that
 */
const fs = require('fs');
const path = require('path');
const https = require('https');

const ROOT = path.join(__dirname, '..');
const CORRECTIONS = path.join(ROOT, 'database', 'registry', 'course-corrections.json');
const FRONTEND_CATALOGUE = path.join(ROOT, 'frontend', 'data', 'courses-catalog.json');
const REGISTRY_CATALOGUE = path.join(ROOT, 'database', 'registry', 'courses-catalog.json');
const MONGODB_CATALOGUE = path.join(ROOT, 'database', 'mongodb', 'courses-catalog.json');

const { stripPlatformAnnouncements } = require('./ingestion/platform-announcements');
const { stripSharedOpenings } = require('../backend/lib/card-openings');
const { excerptOf } = require('../backend/lib/course-text');
const {
  categoryFromDomainTypes,
  languageLabel,
  certificateLabel,
  inferSkills,
  regionForProvider,
} = require('./ingestion/reverse-api-ingestion');

const WRITE = process.argv.includes('--write');
/* The detail page reads a row's full text from a shard named after a hash of its id, and a row whose
   shipped excerpt ends in an ellipsis must have one. The export writes both from the database; a
   restore that writes only the catalogue leaves 127 cards whose "read more" has nothing behind it,
   which is exactly what the SHARDS check names. */
const SHARDS_ONLY = process.argv.includes('--shards');
const DESCRIPTIONS = path.join(ROOT, 'frontend', 'data', 'descriptions');
const FIELDS = 'name,slug,description,photoUrl,workload,certificates,domainTypes,partnerIds,primaryLanguages';
const COLLECTION_REASON = /card text belongs to a collection/i;
const LINK_CHECK = path.join(ROOT, 'database', 'checks', 'coursera-linkcheck-2026-12-08.csv');

/* The link check recorded which URLs redirect to /projects/<slug>: those rows are Guided Projects,
   and a row that says it is a course is a claim the site cannot stand behind. The harvest reads the
   same file for the same reason, and the guard fails on any row it did not label. */
function guidedProjectUrls() {
  const urls = new Set();
  if (!fs.existsSync(LINK_CHECK)) return urls;
  const lines = fs.readFileSync(LINK_CHECK, 'utf8').split('\n');
  lines.shift();
  for (const line of lines) {
    const cells = line.match(/^("[^"]*"|[^,]*),("[^"]*"|[^,]*),("[^"]*"|[^,]*),(\d+),/);
    if (!cells) continue;
    if (/\/projects\//.test(line.slice(cells[0].length))) urls.add(urlKey(cells[1]));
  }
  return urls;
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const urlKey = (value) => String(value || '').trim().replace(/\/+$/, '').toLowerCase();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function get(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'user-agent': 'HuntYourTrack-restore/1.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return resolve(get(res.headers.location));
      }
      /* Buffers, then one decode. Appending each chunk to a string decodes it on its own, and a
         multi-byte character split across two chunks becomes two U+FFFD: the Hindi descriptions came
         back with replacement characters in exactly the places a byte boundary fell. */
      const chunks = [];
      res.on('data', (chunk) => { chunks.push(chunk); });
      res.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode} for ${url}`));
        try { return resolve(JSON.parse(body)); } catch (err) { return reject(new Error(`unparsable JSON from ${url}`)); }
      });
    }).on('error', reject);
  });
}

/** The slug a course page URL names: coursera.org/learn/<slug>, and the /projects/ form too. */
function slugOf(url) {
  const match = String(url || '').match(/coursera\.org\/(?:learn|projects|specializations|professional-certificates)\/([^/?#]+)/i);
  return match ? decodeURIComponent(match[1]) : '';
}

/** The partner names an answer carries, resolved through the includes the request asked for. */
function withPartners(payload) {
  const partners = (payload.linked && payload.linked['partners.v1']) || [];
  const elements = payload.elements || [];
  for (const item of elements) {
    item.partnerNames = (item.partnerIds || []).map((id) => {
      const partner = partners.find((p) => String(p.id) === String(id));
      return partner ? String(partner.name || '').trim() : '';
    }).filter(Boolean);
  }
  return elements;
}

async function readFromProvider(ids) {
  const elements = [];
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50);
    const url = 'https://api.coursera.org/api/courses.v1'
      + `?ids=${batch.map(encodeURIComponent).join(',')}`
      + `&fields=${FIELDS}&includes=partnerIds`;
    const payload = await get(url);
    const answered = withPartners(payload);
    console.log(`  asked ${batch.length} by id, answered ${answered.length}`);
    elements.push(...answered);
    await sleep(400);
  }
  return elements;
}

/**
 * THE SAME QUESTION, ASKED THE WAY THE PROVIDER KNOWS THE COURSE.
 *
 * The removal list carries ids this tree minted - `coursera-<hash>` - and Coursera has never had
 * them. Asked by id on 24 December, every one of the 21 collection-blurb entries came back empty and
 * the dry run read that as "no longer published", which is a claim about the world drawn from a
 * lookup that could not have answered. The course pages answer 200, so the rows are there; the
 * identifier the page itself publishes is the slug in its URL, and that is what this asks with.
 */
async function readFromProviderBySlug(slugs) {
  const elements = [];
  for (const slug of slugs) {
    const url = 'https://api.coursera.org/api/courses.v1'
      + `?q=slug&slug=${encodeURIComponent(slug)}`
      + `&fields=${FIELDS}&includes=partnerIds`;
    const payload = await get(url);
    const answered = withPartners(payload);
    console.log(`  asked slug ${slug}, answered ${answered.length}`);
    elements.push(...answered);
    await sleep(400);
  }
  return elements;
}

/** The row the harvest would write for this record, from the harvest's own mapping. */
function rowFor(item) {
  const provider = item.partnerNames[0];
  const { faculty, track } = categoryFromDomainTypes(item.domainTypes || []);
  const certificate = certificateLabel(item.certificates);
  return {
    id: `coursera-${item.id}`,
    title: String(item.name || '').trim(),
    provider,
    platform: 'Coursera',
    track,
    faculty,
    isFree: certificate ? true : null,
    certificate,
    duration: String(item.workload || '').trim(),
    language: languageLabel(Array.isArray(item.primaryLanguages) ? item.primaryLanguages : []),
    region: regionForProvider(provider),
    enrollmentUrl: `https://www.coursera.org/learn/${item.slug}`,
    thumbnail: item.photoUrl,
    skills: inferSkills(item.name, item.description || '', track),
    description: stripPlatformAnnouncements(item.description || ''),
  };
}

/** The frontend copy ships a 300 character excerpt where the other two keep the full text. */
function asExcerpt(row) {
  const description = excerptOf(row.description);
  const source = description && description.endsWith('\u2026') ? 'excerpt' : null;
  const out = Object.assign({}, row, { description });
  if (source) out.descriptionSource = source;
  return out;
}

function writeJson(file, rows) {
  fs.writeFileSync(file, `${JSON.stringify(rows, null, 2)}\n`, 'utf8');
}

/** The shard file a row's full text belongs in, hashed the way backend/lib/dataset-files.js hashes it. */
function shardNameOf(id) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i += 1) {
    hash ^= id.charCodeAt(i) & 0xffff;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `0${(hash % 256).toString(16)}`.slice(-2);
}

/** Give every row whose shipped excerpt is cut the full text its detail page asks for. */
function repairDescriptionShards() {
  const frontend = readJson(FRONTEND_CATALOGUE);
  const full = new Map(readJson(REGISTRY_CATALOGUE).map((row) => [row.id, String(row.description || '')]));
  let written = 0;
  const touched = new Map();
  for (const row of frontend) {
    const excerpt = String(row.description || '');
    if (!excerpt.endsWith('\u2026')) continue;
    const text = full.get(row.id);
    if (!text || text.length <= excerpt.length) continue;
    const name = shardNameOf(row.id);
    if (!touched.has(name)) {
      const file = path.join(DESCRIPTIONS, `${name}.json`);
      touched.set(name, { file, shard: fs.existsSync(file) ? readJson(file) : {} });
    }
    const entry = touched.get(name);
    if (entry.shard[row.id] === text) continue;
    entry.shard[row.id] = text;
    written += 1;
  }
  for (const { file, shard } of touched.values()) fs.writeFileSync(file, JSON.stringify(shard));
  return written;
}

(async () => {
  if (SHARDS_ONLY) {
    console.log(`description shards: ${repairDescriptionShards()} entries written`);
    return;
  }
  const corrections = readJson(CORRECTIONS);
  const removed = Array.isArray(corrections.removed) ? corrections.removed : [];
  const collectionEntries = removed.filter((entry) => COLLECTION_REASON.test(String(entry.reason || '')));
  console.log(`${collectionEntries.length} rows in the removal list are collection-blurb removals`);

  const slugFor = new Map(collectionEntries.map((entry) => [String(entry.id), slugOf(entry.enrollmentUrl)]));
  const withSlug = collectionEntries.filter((entry) => slugFor.get(String(entry.id)));
  const withoutSlug = collectionEntries.filter((entry) => !slugFor.get(String(entry.id)));
  console.log(`asking the provider by slug for ${withSlug.length}, by id for the ${withoutSlug.length} whose url names no slug`);
  const records = await readFromProviderBySlug(withSlug.map((entry) => slugFor.get(String(entry.id))));
  if (withoutSlug.length) {
    records.push(...await readFromProvider(withoutSlug.map((entry) => String(entry.id).replace(/^coursera-/, ''))));
  }
  console.log(`answered ${records.length} record(s) for ${collectionEntries.length} entr(y/ies)`);
  const entryBySlug = new Map(withSlug.map((entry) => [slugFor.get(String(entry.id)), String(entry.id)]));
  const entryById = new Map(withoutSlug.map((entry) => [`coursera-${String(entry.id).replace(/^coursera-/, '')}`, String(entry.id)]));
  const answeredEntries = new Set();

  const guided = guidedProjectUrls();
  /* The shipped copy the site serves is the reference for what already exists: a run that stops
     between two copies must not read its own half-finished write as "this course already ships". */
  const shipped = readJson(FRONTEND_CATALOGUE);
  const shippedIds = new Set(shipped.map((row) => row.id));
  const shippedUrls = new Map(shipped.map((row) => [urlKey(row.enrollmentUrl), row.id]));

  const restored = [];
  const duplicate = [];
  const gone = [];
  /* the id the row is restored under is the provider's, not the one this tree minted for it, so the
     removal-list entry is retired through this map rather than by comparing ids */
  const restoredOf = new Map();
  for (const item of records) {
    const entryId = entryBySlug.get(String(item.slug)) || entryById.get(`coursera-${item.id}`);
    if (entryId) answeredEntries.add(entryId);
    const row = rowFor(item);
    if (!row.provider || !row.title || !row.thumbnail) { gone.push({ id: row.id, slug: item.slug, why: 'no partner, title or image on the record' }); continue; }
    if (shippedIds.has(row.id)) { duplicate.push({ id: row.id, of: row.id, slug: item.slug, entry: entryId }); continue; }
    const existing = shippedUrls.get(urlKey(row.enrollmentUrl));
    if (existing) { duplicate.push({ id: row.id, of: existing, slug: item.slug, entry: entryId }); continue; }
    if (guided.has(urlKey(row.enrollmentUrl))) row.type = 'Guided Project';
    restored.push(row);
    if (entryId) restoredOf.set(entryId, row.id);
  }
  for (const entry of collectionEntries) {
    if (answeredEntries.has(String(entry.id))) continue;
    const slug = slugFor.get(String(entry.id)) || '';
    gone.push({ id: entry.id, slug, why: slug ? 'the provider answers no record for that slug' : 'the row records no slug to ask by' });
  }

  console.log(`restorable ${restored.length}, already shipped under another id ${duplicate.length}, no longer published ${gone.length}`);
  for (const entry of gone) console.log(`  no record: ${entry.id} (slug ${entry.slug || 'none'}) - ${entry.why}`);
  for (const entry of duplicate) console.log(`  already ships: ${entry.id} is ${entry.of} (slug ${entry.slug})`);

  if (!WRITE) {
    if (!restored.length) {
      console.log('dry run: nothing written, and no row came back to sample.');
      return;
    }
    console.log('dry run: nothing written. Sample row:');
    console.log(JSON.stringify(restored[0], null, 1).slice(0, 900));
    return;
  }

  /* The three copies are written from their own rows, because they are not the same file: the
     frontend copy ships an excerpt and the other two keep the full text. Each one gets the rows it
     is missing, its own description shape, and the same strip pass, so a group of five cannot
     survive in one copy and be cleaned in another. */
  /* Every copy the tree holds, and only those: database/mongodb/courses-catalog.json left the tree on
     23 December, and a writer that insists on it fails on a tree that is correct. */
  const copies = [
    { file: REGISTRY_CATALOGUE, shape: (row) => row },
    { file: MONGODB_CATALOGUE, shape: (row) => row },
    { file: FRONTEND_CATALOGUE, shape: asExcerpt },
  ].filter((copy) => fs.existsSync(copy.file));
  const counts = [];
  for (const copy of copies) {
    const rows = readJson(copy.file);
    const ids = new Set(rows.map((row) => row.id));
    const urls = new Set(rows.map((row) => urlKey(row.enrollmentUrl)));
    const add = restored.filter((row) => !ids.has(row.id) && !urls.has(urlKey(row.enrollmentUrl)));
    /* A COPY WITH NOTHING TO ADD IS NOT REWRITTEN. The three copies do not share a byte format - the
       registry file and the shipped file are written by different serialisers - so writing a copy that
       gained no row reformats every one of its 32,645 rows to say exactly what it already said. On a
       retirement run, where the list is what changes and the catalogue does not, that is 61 MB of churn
       with no content in it, and it hides the one line that did change. */
    if (!add.length) {
      counts.push({ file: path.relative(ROOT, copy.file), before: rows.length, after: rows.length, added: 0, openings: 0, written: false });
      continue;
    }
    const next = rows.concat(add.map(copy.shape));
    const { rows: stripped, stripped: openings } = stripSharedOpenings(next);
    writeJson(copy.file, stripped);
    counts.push({ file: path.relative(ROOT, copy.file), before: rows.length, after: stripped.length, added: add.length, openings: openings.length, written: true });
  }
  console.log(JSON.stringify(counts, null, 1));
  console.log(`description shards: ${repairDescriptionShards()} entries written`);

  /* The list keeps what is still true. A restored row is no longer removed; a row the provider no
     longer publishes says that; a row whose course already ships under another id says which. */
  const restoredIds = new Set(restored.map((row) => row.id));
  /* keyed by the removal entry the answer belongs to, not by the row id: the entry carries the id
     this tree minted and the answer carries the provider's, and comparing the two retired nothing. */
  const duplicateOf = new Map(duplicate.filter((entry) => entry.entry).map((entry) => [String(entry.entry), entry.of]));
  const nextRemoved = [];
  let taken = 0;
  for (const entry of removed) {
    if (!COLLECTION_REASON.test(String(entry.reason || ''))) { nextRemoved.push(entry); continue; }
    if (restoredIds.has(entry.id) || restoredOf.has(String(entry.id))) { taken += 1; continue; }
    if (duplicateOf.has(entry.id)) {
      nextRemoved.push(Object.assign({}, entry, {
        reason: `the same course as ${duplicateOf.get(entry.id)}: both rows enrol to ${entry.enrollmentUrl}, so the catalogue keeps one card. The collection blurb that also made it removable is stripped at the writer now (backend/lib/card-openings.js), so this entry records a duplicate and not a bad card.`,
      }));
      continue;
    }
    /* Withdraw or leave, and nothing else. An entry this pass did not restore is left exactly as it
       was written: a tool that quietly edits records it was not asked to change is how a registry
       stops being trustworthy, and the edit is always plausible at the time. The first version of
       this branch rewrote the reason to say the provider no longer publishes the course, which was a
       claim about the world drawn from one API call by id; the course pages answer 200. */
    nextRemoved.push(entry);
  }
  corrections.removed = nextRemoved;
  fs.writeFileSync(CORRECTIONS, `${JSON.stringify(corrections, null, 2)}\n`, 'utf8');
  console.log(`removal list: ${taken} entries dropped, ${nextRemoved.length} left (was ${removed.length})`);
})();
