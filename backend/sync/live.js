'use strict';
/**
 * Live source sync: Coursera's public catalogue API.
 *
 * This is a real network call to https://api.coursera.org/api/courses.v1, not a
 * fixture. It pages through the live catalogue, keeps only courses that are not
 * already in the catalogue the harvest writes (matched by id, by course URL and
 * by slug), normalises them into the same row shape as the rest of the dataset
 * and appends them. A timestamped backup of the previous file is written to
 * server/.data/ before anything is replaced.
 */
const fs = require('fs');
const path = require('path');
const env = require('../config/env');

// SYNC_API_BASE exists so the failure path can be tested against a dead host.
// read at call time, so a test or an operator can point a run at another host
const apiBase = () => process.env.SYNC_API_BASE || 'https://api.coursera.org/api/courses.v1';
const PARTNERS = 'https://api.coursera.org/api/partners.v1';
const UA = 'HuntYourTrack/3.0 course-sync';
// The harvest writes the registry copy, which is the seed's input; the export builds the shipped
// excerpt from the database. Writing the shipped copy instead put the harvest's rows where the
// seed would not read them, so the next seed deleted them (pruneMissing) and the next export
// overwrote them - a scrape that survived nothing but the process that made it.
const catalogPath = () => path.join(env.registryDir, 'courses-catalog.json');
const backupDir = () => path.join(__dirname, '..', '..', '.data');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getJson(url) {
  let res;
  try {
    res = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(20000),
    });
  } catch (err) {
    const cause = err && err.cause ? err.cause.code || err.cause.message : null;
    const reason = err && err.name === 'TimeoutError' ? 'no answer within 20s' : cause || err.message;
    throw new Error(`${reason} (${url})`);
  }
  if (!res.ok) {
    const hint = res.status === 429 ? 'rate limited' : res.status >= 500 ? 'source error' : 'refused';
    throw new Error(`HTTP ${res.status} ${hint} (${url})`);
  }
  return res.json();
}

function normaliseUrl(value) {
  return String(value || '').trim().toLowerCase().replace(/[?#].*$/, '').replace(/\/+$/, '');
}

function slugOfUrl(value) {
  const match = /\/learn\/([^/?#]+)/i.exec(String(value || ''));
  return match ? match[1].toLowerCase() : '';
}

async function partnerNames(ids) {
  const out = new Map();
  const list = [...new Set(ids.map(String).filter(Boolean))];
  for (let i = 0; i < list.length; i += 40) {
    const batch = list.slice(i, i + 40);
    try {
      const data = await getJson(`${PARTNERS}?ids=${batch.join(',')}&fields=name`);
      for (const partner of data.elements || []) out.set(String(partner.id), partner.name || null);
    } catch (err) {
      // Partner names are a nicety; the course is still real without one.
    }
    await sleep(120);
  }
  return out;
}

function toRow(element, partnerName) {
  const slug = element.slug || element.id;
  return {
    id: `course-${slug}`.slice(0, 51),
    title: element.name || 'Untitled course',
    provider: partnerName || 'Coursera partner',
    platform: 'Coursera',
    track: null,
    faculty: null,
    duration: null,
    level: null,
    isFree: false,
    certificate: null,
    rating: null,
    reviewsCount: 0,
    language: (element.primaryLanguages && element.primaryLanguages[0]) || 'en',
    region: null,
    startDate: null,
    endDate: null,
    enrolledCount: 0,
    thumbnail: element.photoUrl || null,
    enrollmentUrl: slug ? `https://www.coursera.org/learn/${slug}` : null,
    description: String(element.description || '').slice(0, 1500),
    verifiedAt: new Date().toISOString(),
    skills: [],
    source: 'live:coursera',
  };
}

/**
 * Fetch live courses and append the ones the dataset does not have yet.
 * Returns counts so the caller can print before/after and write a sync log.
 */
async function syncLive({ pages = 10, pageSize = 100, maxNew = 300, log = () => {}, onProgress = () => {}, deadlineMs = Number(process.env.SYNC_TIMEOUT_MS || 120000), persist = 'file' } = {}) {
  const startedAt = Date.now();
  const file = catalogPath();
  const before = JSON.parse(fs.readFileSync(file, 'utf8'));
  const seenIds = new Set(before.map((row) => String(row.id || '').trim()));
  const seenUrls = new Set();
  const seenSlugs = new Set();
  for (const row of before) {
    const url = normaliseUrl(row.enrollmentUrl);
    if (url) seenUrls.add(url);
    const slug = slugOfUrl(row.enrollmentUrl);
    if (slug) seenSlugs.add(slug);
  }

  const added = [];
  const errors = [];
  let scanned = 0;

  for (let page = 0; page < pages && added.length < maxNew; page += 1) {
    if (Date.now() - startedAt > deadlineMs) {
      errors.push(`stopped after ${Math.round((Date.now() - startedAt) / 1000)}s (budget ${Math.round(deadlineMs / 1000)}s) having scanned ${scanned} records`);
      break;
    }
    const start = page * pageSize;
    let payload;
    try {
      payload = await getJson(
        `${apiBase()}?start=${start}&limit=${pageSize}&fields=name,slug,description,photoUrl,primaryLanguages,courseType,partnerIds`
      );
    } catch (err) {
      errors.push(err.message);
      break;
    }
    const elements = payload.elements || [];
    if (!elements.length) break;
    scanned += elements.length;
    const names = await partnerNames(elements.flatMap((el) => el.partnerIds || []));
    for (const element of elements) {
      const row = toRow(element, names.get(String((element.partnerIds || [])[0])));
      const url = normaliseUrl(row.enrollmentUrl);
      const slug = slugOfUrl(row.enrollmentUrl);
      if (!row.id || seenIds.has(row.id) || (url && seenUrls.has(url)) || (slug && seenSlugs.has(slug))) continue;
      seenIds.add(row.id);
      if (url) seenUrls.add(url);
      if (slug) seenSlugs.add(slug);
      added.push(row);
      if (added.length >= maxNew) break;
    }
    log(`  page ${page + 1}: scanned ${scanned} live records, ${added.length} new`);
    onProgress({ phase: 'fetching', page: page + 1, pages, rowsSeen: scanned, added: added.length });
    await sleep(250);
  }

  /* persist: 'file' is the CLI's path and writes the harvest's copy - the registry catalogue
     the seed reads. persist: 'none' is every request path: the caller stores the rows, and this
     function writes no catalogue file at all. The shipped copy is the export's, from the
     database, and nothing here writes it. */
  const after = before.concat(added);
  let backup = null;
  if (persist === 'file') {
    fs.mkdirSync(backupDir(), { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    backup = path.join(backupDir(), `courses-catalog-${stamp}.json`);
    fs.writeFileSync(backup, JSON.stringify(before, null, 1));
    if (added.length) {
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(after, null, 2) + '\n');
      fs.renameSync(tmp, file);
    }
  }

  return {
    before: before.length,
    after: persist === 'file' ? after.length : before.length,
    added: added.length,
    scanned,
    errors,
    backup,
    rows: added,
    persistedTo: persist === 'file' ? 'the harvest catalogue file' : 'the caller',
  };
}

module.exports = { syncLive, normaliseUrl, slugOfUrl };
