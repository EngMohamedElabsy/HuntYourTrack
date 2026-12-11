'use strict';
/**
 * Lite mode: the whole catalogue served from the JSON dataset that ships in
 * frontend/data, held in memory. No MySQL, no MongoDB, no Docker. The rows are
 * shaped exactly like their MySQL tables so the same output mappers work and
 * the API responses are identical between the two modes.
 */
const fs = require('fs');
const { jobExternalId } = require('../lib/job-identity');
const path = require('path');
const env = require('../config/env');
const { slugify } = require('../lib/shapes');

const readJson = (file) => JSON.parse(fs.readFileSync(path.join(env.dataDir, file), 'utf8'));

/* The catalogue ships in two copies. The harvest writes database/registry/courses-catalog.json -
   its full text, and what the seed reads in full mode - and the export writes the excerpt in
   frontend/data from the database. Lite reads the harvest's copy when it is there, so a scrape is
   visible without a database at all, and falls back to the shipped copy when it is not, which is
   the case on a tree whose registry copy has been removed. The rows a page check took out are
   filtered exactly as the seed filters them, so both modes serve the same catalogue. */
const registryFile = (file) => path.join(env.registryDir, file);
const removedCourseIds = () => {
  try {
    const doc = JSON.parse(fs.readFileSync(registryFile('course-corrections.json'), 'utf8'));
    return new Set((doc.removed || []).map((row) => String(row.id)));
  } catch (err) {
    return new Set();
  }
};
const readCatalogue = () => {
  /* the shipped copy is the reconciled catalogue: every row in it agrees with the other shipped
     files (provider listings, provider names). The harvest's copy adds the rows a scrape brought
     in, which the export has not folded into the shipped files yet, so lite serves the shipped
     rows plus the harvest rows it does not already have - and the rows a page check removed are
     filtered out either way. On a tree that has never been scraped the two copies agree and this
     is exactly the shipped catalogue. */
  const shipped = JSON.parse(fs.readFileSync(path.join(env.dataDir, 'courses-catalog.json'), 'utf8'));
  const removed = removedCourseIds();
  const seen = new Set(shipped.map((c) => String(c.id)));
  let harvested = [];
  const harvestedFile = registryFile('courses-catalog.json');
  if (fs.existsSync(harvestedFile)) {
    try {
      harvested = JSON.parse(fs.readFileSync(harvestedFile, 'utf8')).filter((c) => !seen.has(String(c.id)));
    } catch (err) {
      harvested = [];
    }
  }
  const rows = shipped.concat(harvested);
  return removed.size ? rows.filter((c) => !removed.has(String(c.id))) : rows;
};

function uniqueId(seen, raw, limit) {
  let id = String(raw || '').trim();
  if (!id) return null;
  if (limit) id = id.slice(0, limit);
  if (seen.has(id)) {
    let n = 2;
    while (seen.has(`${id}--${n}`)) n += 1;
    id = `${id}--${n}`;
  }
  seen.add(id);
  return id;
}

let cache = null;

function build() {
  const started = Date.now();
  const providers = [];
  const bySlug = new Map();
  const byName = new Map();
  // provider-coverage.json marks every provider platform-partner / provider-site / both / none
  const coverageSource = new Map();
  for (const [slug, entry] of Object.entries(readJson('provider-coverage.json').providers || {})) {
    if (entry && typeof entry === 'object' && entry.source) coverageSource.set(slug, entry.source);
  }
  for (const p of readJson('providers.json')) {
    const name = String(p.name || '').trim();
    if (!name) continue;
    const slug = String(p.slug || slugify(name));
    if (bySlug.has(slug)) continue;
    const row = {
      id: providers.length + 1,
      slug,
      name,
      type: p.type || null,
      country: p.country || null,
      region: p.region || null,
      website: p.website || null,
      logo_url: p.logo_url || null,
      local_logo: null,
      has_courses: !!p.has_courses,
      course_count: Number(p.course_count || 0),
      site_reachable: p.site_reachable === undefined || p.site_reachable === null ? null : !!p.site_reachable,
      status: 'active',
      registry_rank: null,
      coverage_source: coverageSource.get(slug) || p.coverage_source || null,
    };
    providers.push(row);
    bySlug.set(slug, row);
    byName.set(name.toLowerCase(), row);
  }

  /* An admin's pause is a decision about a shipped row, so it is stored in the lite state file
     and applied here: without this a pause answered success and the next start served the row
     as active again. */
  let providerStatus = {};
  try { providerStatus = require('./state').loadState().providerStatus || {}; } catch (err) { providerStatus = {}; }
  for (const row of providers) {
    const decided = providerStatus[row.slug];
    if (decided === 'active' || decided === 'paused' || decided === 'blocked') row.status = decided;
  }

  const providerCourses = readJson('provider-courses.json');
  const courseToSlug = new Map();
  for (const [slug, ids] of Object.entries(providerCourses)) {
    if (!Array.isArray(ids)) continue;
    for (const id of ids) courseToSlug.set(id, slug);
  }

  const courses = [];
  const courseById = new Map();
  const seenCourse = new Set();
  /* the shipped catalogue plus anything a pull stored in the lite state file: a request never
     writes the shipped file, so a pulled row has to live somewhere the store can read it */
  let pulledCourses = [];
  try { pulledCourses = require('./state').loadState().pulledCourses || []; } catch (err) { pulledCourses = []; }
  for (const c of readCatalogue().concat(pulledCourses)) {
    const externalId = uniqueId(seenCourse, c.id, 51);
    if (!externalId) continue;
    let provider = byName.get(String(c.provider || '').toLowerCase()) || null;
    if (!provider) {
      const slug = courseToSlug.get(externalId) || slugify(c.provider || '');
      provider = bySlug.get(slug) || null;
    }
    const row = {
      id: courses.length + 1,
      external_id: externalId,
      title: c.title || 'Untitled course',
      provider_id: provider ? provider.id : null,
      provider_name: c.provider || 'Unknown provider',
      platform: c.platform || null,
      track: c.track || null,
      faculty: c.faculty || null,
      level: c.level || null,
      duration: c.duration || null,
      is_free: c.isFree ? 1 : 0,
      certificate: c.certificate || null,
      rating: c.rating === undefined || c.rating === null ? null : Number(c.rating),
      reviews_count: Number(c.reviewsCount || 0),
      language: c.language || null,
      region: c.region || null,
      start_date: c.startDate || null,
      end_date: c.endDate || null,
      enrolled_count: Number(c.enrolledCount || 0),
      thumbnail_url: c.thumbnail || null,
      enrollment_url: c.enrollmentUrl || null,
      description: c.description || null,
      verified_at: c.verifiedAt || null,
      skills: Array.isArray(c.skills) ? c.skills : [],
      provider_slug: provider ? provider.slug : null,
      stale: 0,
    };
    courses.push(row);
    courseById.set(row.id, row);
    courseById.set(externalId, row);
  }

  const internships = [];
  const internshipById = new Map();
  const seenInternship = new Set();
  for (const o of readJson('opportunities.json')) {
    const externalId = uniqueId(seenInternship, o.id, 51);
    if (!externalId) continue;
    const provider = byName.get(String(o.orgName || '').toLowerCase()) || null;
    const row = {
      id: internships.length + 1,
      external_id: externalId,
      title: o.title || 'Untitled opportunity',
      provider_id: provider ? provider.id : null,
      org_name: o.orgName || 'Unknown organisation',
      org_logo_text: o.orgLogoText || null,
      type: o.type || 'internship',
      discipline: o.discipline || null,
      faculty_track: o.facultyTrack || null,
      target_faculty: o.targetFaculty || null,
      description: o.desc || null,
      deadline: o.deadline || null,
      apply_url: o.applyUrl || null,
      stipend: o.stipend || null,
      term: o.term || null,
      location: o.location || null,
      region: o.region || null,
      language: o.language || null,
      start_date: o.startDate || null,
      end_date: o.endDate || null,
      applicants_count: Number(o.applicantsCount || 0),
      image_url: o.imageUrl || o.thumbnail || null,
      verified: o.verified ? 1 : 0,
      verified_at: o.verifiedAt || null,
      skills: Array.isArray(o.skills) ? o.skills : [],
      provider_slug: provider ? provider.slug : null,
      stale: 0,
    };
    internships.push(row);
    internshipById.set(row.id, row);
    internshipById.set(externalId, row);
  }

  const jobs = [];
  const jobById = new Map();
  const seenJob = new Set();
  for (const j of readJson('jobs-live.json').jobs || []) {
    /* the same rule the full-mode seed and the browser use (frontend/js/job-identity.js, which
       backend/lib/job-identity.js re-exports): a copy here keyed the row by the raw apply url and
       fell back to the bare title, so a posting the browser could name was not a posting this
       store would accept a save for */
    const externalId = jobExternalId(j);
    if (!externalId || seenJob.has(externalId)) continue;
    seenJob.add(externalId);
    const provider = byName.get(String(j.company || '').toLowerCase()) || null;
    const row = {
      id: jobs.length + 1,
      external_id: externalId,
      title: j.title || 'Untitled role',
      company: j.company || 'Unknown company',
      provider_id: provider ? provider.id : null,
      location: j.location || null,
      country: j.country || null,
      remote: j.remote ? 1 : 0,
      employment_type: j.employment_type || null,
      salary_range: j.salary_range || null,
      posted_date: j.posted_date || null,
      description: j.description || null,
      apply_url: j.apply_url || null,
      source: j.source || null,
      landed_url: j.landed_url || null,
      verification: j.verification || null,
      department: j.department || null,
      industry: j.industry || null,
      experience_level: j.experience_level || null,
      skills: Array.isArray(j.skills) ? j.skills : [],
      provider_slug: provider ? provider.slug : null,
      /* The shipped row's own mark, not a constant. The collector marks a posting stale when its
         own page answered 404 or 410 (scripts/ingestion/ats-jobs-ingestion.js), the full-mode API
         answers only `stale = 0` rows, and this store used to answer 0 for every row - so the
         demo server listed and counted postings the site had already dropped. */
      stale: j.stale ? 1 : 0,
      stale_since: j.stale_since || null,
    };
    jobs.push(row);
    jobById.set(row.id, row);
    jobById.set(externalId, row);
  }

  const arabic = readJson('courses-arabic.json');
  const localisationById = new Map();
  for (const a of arabic) {
    if (!a || !a.id) continue;
    localisationById.set(String(a.id), a);
  }

  const tracks = readJson('tracks-hierarchy.json');
  const ladders = readJson('track-ladders.json');
  const coverage = readJson('provider-coverage.json');
  const syncDiff = readJson('sync-diff.json');

  const byProvider = new Map();
  for (const c of courses) {
    if (!c.provider_id) continue;
    if (!byProvider.has(c.provider_id)) byProvider.set(c.provider_id, []);
    byProvider.get(c.provider_id).push(c);
  }

  const pageChecked = jobs.filter((j) => !j.stale && String(j.verification || '').includes('page loaded')).length;
  const atsFeed = jobs.filter((j) => !j.stale && String(j.verification || '').includes('ATS feed')).length;
  const verifiedProviders = providers.filter((p) => p.has_courses).length;

  cache = {
    providers,
    bySlug,
    byName,
    courses,
    courseById,
    internships,
    internshipById,
    jobs,
    jobById,
    arabic,
    localisationById,
    tracks,
    ladders,
    coverage,
    syncDiff,
    byProvider,
    counts: {
      courses: courses.length,
      providers: providers.length,
      internships: internships.length,
      /* what the catalog offers: a row the collector marked stale is still in the file and is not
         a posting this build lists, which is the same rule the full-mode API applies (`stale = 0`) */
      jobs: jobs.filter((row) => !row.stale).length,
      localizations: arabic.length,
      pageChecked,
      atsFeed,
      verifiedProviders,
      providersWithCourses: providers.filter((p) => p.has_courses).length,
    },
    loadedAt: new Date().toISOString(),
    loadMs: Date.now() - started,
  };
  return cache;
}

function store() {
  return cache || build();
}

/** Re-read the dataset after a sync has rewritten it. */
function reload() {
  cache = null;
  return store();
}

module.exports = { store, build, reload };
