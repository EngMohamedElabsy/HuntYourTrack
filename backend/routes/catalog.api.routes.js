'use strict';
/**
 * Catalogue: courses, providers, tracks, facets and unified search.
 * MySQL does the filtering, sorting and pagination; MongoDB supplies the
 * course detail document and the Arabic localisation blob.
 */
const express = require('express');
const { queryAll, one } = require('../db/mysql');
const { asyncHandler, pagination, paged, likeTerm, ApiError } = require('../lib/http');
const { checkSort } = require('../lib/sort-param');
const { courseOut, providerOut } = require('../lib/shapes');

/* The record type lives in course_attributes with the rest of the source's keys, because the
   courses table has no column for it. One query for the page of rows, not one per row. */
async function courseTypesFor(ids) {
  const out = new Map();
  const wanted = (ids || []).filter((id) => id !== null && id !== undefined);
  if (!wanted.length) return out;
  const rows = await queryAll(
    `SELECT course_id, value_json FROM course_attributes WHERE name = 'type' AND course_id IN (${wanted.map(() => '?').join(',')})`,
    wanted
  );
  for (const row of rows) {
    const value = typeof row.value_json === 'string' ? row.value_json.replace(/^"|"$/g, '') : row.value_json;
    if (value) out.set(row.course_id, String(value));
  }
  return out;
}
const mongo = require('../db/mongo');

const router = express.Router();

async function skillsFor(courseIds) {
  if (!courseIds.length) return new Map();
  const rows = await queryAll(
    `SELECT course_id, skill FROM course_skills WHERE course_id IN (${courseIds.map(() => '?').join(',')}) ORDER BY skill`,
    courseIds
  );
  const map = new Map();
  for (const row of rows) {
    if (!map.has(row.course_id)) map.set(row.course_id, []);
    map.get(row.course_id).push(row.skill);
  }
  return map;
}

const COURSE_SORTS = {
  rating: 'c.rating DESC, c.reviews_count DESC',
  popular: 'c.enrolled_count DESC',
  newest: 'c.start_date DESC',
  title: 'c.title ASC',
  relevance: 'c.rating DESC, c.enrolled_count DESC',
};

function courseFilters(q) {
  // Moderation state is part of every catalogue read: hidden and removed courses
  // never reach the public list, and a blocked provider's catalogue disappears with it.
  const where = ["c.visibility = 'visible'", 'c.stale = 0', '(p.status IS NULL OR p.status = "active")'];
  const params = [];
  const filters = [];
  if (q.track && q.track !== 'all') { where.push('c.track = ?'); params.push(q.track); filters.push('track'); }
  if (q.faculty && q.faculty !== 'all') { where.push('c.faculty = ?'); params.push(q.faculty); filters.push('faculty'); }
  if (q.level && q.level !== 'all') { where.push('c.level = ?'); params.push(q.level); filters.push('level'); }
  if (q.language && q.language !== 'all') { where.push('c.language = ?'); params.push(q.language); filters.push('language'); }
  if (q.region && q.region !== 'all') { where.push('c.region = ?'); params.push(q.region); filters.push('region'); }
  if (q.provider) { where.push('(c.provider_name = ? OR p.slug = ?)'); params.push(q.provider, q.provider); filters.push('provider'); }
  if (q.free === 'true' || q.free === '1') where.push('c.is_free = 1');
  if (q.minRating) { where.push('c.rating >= ?'); params.push(Number(q.minRating)); }
  if (q.skill) {
    where.push('EXISTS (SELECT 1 FROM course_skills cs WHERE cs.course_id = c.id AND cs.skill LIKE ?)');
    params.push(likeTerm(q.skill));
    filters.push('skill');
  }
  if (q.q && String(q.q).trim()) {
    const term = String(q.q).trim();
    const booleanTerm = term.split(/\s+/).map((w) => `+${w.replace(/[+\-<>()~*"@]/g, '')}*`).join(' ');
    where.push('(MATCH(c.title, c.description) AGAINST (? IN BOOLEAN MODE) OR c.title LIKE ? OR c.provider_name LIKE ?)');
    params.push(booleanTerm, likeTerm(term), likeTerm(term));
    filters.push('q');
  }
  return { where, params, filters };
}

router.get('/courses', asyncHandler(async (req, res) => {
  // all=1 asks for the whole set in one page: a catalogue load paginates locally after
  // that, so walking a hundred pages only spends round trips. Same shape, same totals.
  const wantAll = String(req.query.all || '') === '1';
  const { page, limit, offset } = pagination(req.query);
  const { where, params, filters } = courseFilters(req.query);
  // A sort this route does not have is refused here, not answered with the rating order under the
  // caller's own label. The list comes from COURSE_SORTS, so the sentence cannot drift from the code.
  const sortKey = checkSort(req.query.sort, Object.keys(COURSE_SORTS), 'GET /api/v1/courses', 'rating');
  const sort = COURSE_SORTS[sortKey || 'rating'];
  const whereSql = where.join(' AND ');
  const countRow = await one(
    `SELECT COUNT(*) AS total FROM courses c LEFT JOIN providers p ON p.id = c.provider_id WHERE ${whereSql}`,
    params
  );
  const rows = await queryAll(
    `SELECT c.*, p.slug AS provider_slug, p.logo_url AS provider_logo
       FROM courses c LEFT JOIN providers p ON p.id = c.provider_id
      WHERE ${whereSql}
      ORDER BY ${sort}
      LIMIT ${wantAll ? countRow.total : limit} OFFSET ${wantAll ? 0 : offset}`,
    params
  );
  const skills = await skillsFor(rows.map((r) => r.id));
  /* the source's own keys, which is where a course's type lives: the courses table has no column
     for it, and a card that cannot read the type draws COURSE over a guided project */
  const types = await courseTypesFor(rows.map((r) => r.id));
  const courses = rows.map((row) => courseOut(row, skills.get(row.id) || [], { slug: row.provider_slug, logo_url: row.provider_logo }, { type: types.get(row.id) }));
  const held = wantAll ? courses.length : limit;
  res.json({ ...paged(courses, countRow.total, wantAll ? 1 : page, held, 'courses'), filters, sort: sortKey || 'rating' });
}));

router.get('/courses/:id', asyncHandler(async (req, res) => {
  const key = req.params.id;
  const row = /^\d+$/.test(key)
    ? await one('SELECT c.*, p.slug AS provider_slug, p.logo_url AS provider_logo FROM courses c LEFT JOIN providers p ON p.id = c.provider_id WHERE c.id = ?', [Number(key)])
    : await one('SELECT c.*, p.slug AS provider_slug, p.logo_url AS provider_logo FROM courses c LEFT JOIN providers p ON p.id = c.provider_id WHERE c.external_id = ?', [key]);
  if (!row || row.visibility !== 'visible') throw new ApiError(404, 'Course not found.');

  const skills = await skillsFor([row.id]);
  const provider = row.provider_id ? await one('SELECT * FROM providers WHERE id = ?', [row.provider_id]) : null;
  const related = await queryAll(
    'SELECT c.*, p.slug AS provider_slug FROM courses c LEFT JOIN providers p ON p.id = c.provider_id WHERE c.track = ? AND c.id <> ? ORDER BY c.rating DESC LIMIT 6',
    [row.track, row.id]
  );
  const relatedSkills = await skillsFor(related.map((r) => r.id));

  let detail = null;
  let localisation = null;
  try {
    const { courseDetails, localizations } = mongo.collections();
    detail = await courseDetails.findOne({ externalId: row.external_id });
    localisation = await localizations.findOne({ courseId: row.external_id });
  } catch (err) {
    detail = { error: err.message };
  }

  res.json({
    success: true,
    course: courseOut(row, skills.get(row.id) || [], provider, { type: (await courseTypesFor([row.id])).get(row.id) }),
    provider: provider ? providerOut(provider) : null,
    detail,
    localisation,
    related: related.map((r) => courseOut(r, relatedSkills.get(r.id) || [], { slug: r.provider_slug })),
  });
}));

router.get('/providers', asyncHandler(async (req, res) => {
  // all=1 asks for the whole set in one page, the same way /courses answers it. The guard in
  // app.js names both lists as supporting it and prints that sentence to any caller who asks
  // elsewhere, so a caller who follows it here must get every row: the directory loads the set
  // once and filters locally. This parameter was accepted and silently ignored, so asking for
  // everything returned twenty rows and a total that said 5,346 - the guard's promise, broken by
  // the handler it endorsed.
  const wantAll = String(req.query.all || '') === '1';
  const { page, limit, offset } = pagination(req.query);
  const where = ['1 = 1'];
  const params = [];
  if (req.query.q) {
    where.push('(p.name LIKE ? OR p.slug LIKE ? OR p.country LIKE ?)');
    const term = likeTerm(req.query.q);
    params.push(term, term, term);
  }
  if (req.query.type && req.query.type !== 'all') { where.push('p.type = ?'); params.push(req.query.type); }
  if (req.query.country && req.query.country !== 'all') { where.push('p.country = ?'); params.push(req.query.country); }
  if (req.query.region && req.query.region !== 'all') { where.push('p.region = ?'); params.push(req.query.region); }
  if (req.query.hasCourses === 'true' || req.query.hasCourses === '1') where.push('p.has_courses = 1');
  if (req.query.status && req.query.status !== 'all') { where.push('p.status = ?'); params.push(req.query.status); }
  const whereSql = where.join(' AND ');
  const sort = req.query.sort === 'name' ? 'p.name ASC'
    : req.query.sort === 'courses' ? 'p.course_count DESC, p.name ASC'
    : 'COALESCE(p.registry_rank, 999999) ASC, p.course_count DESC, p.name ASC';

  const countRow = await one(`SELECT COUNT(*) AS total FROM providers p WHERE ${whereSql}`, params);
  const rows = await queryAll(
    `SELECT p.* FROM providers p WHERE ${whereSql} ORDER BY ${sort} LIMIT ${wantAll ? countRow.total : limit} OFFSET ${wantAll ? 0 : offset}`,
    params
  );
  const providers = rows.map(providerOut);
  // One page holding everything, the same shape /courses?all=1 answers: page 1, a limit equal to
  // what was returned, and totalPages 1, so a client cannot read the answer as a first page.
  res.json(paged(providers, countRow.total, wantAll ? 1 : page, wantAll ? providers.length : limit, 'providers'));
}));

router.get('/providers/:slug', asyncHandler(async (req, res) => {
  const key = req.params.slug;
  const row = /^\d+$/.test(key)
    ? await one('SELECT * FROM providers WHERE id = ?', [Number(key)])
    : await one('SELECT * FROM providers WHERE slug = ?', [key]);
  if (!row) throw new ApiError(404, 'Provider not found.');

  const { page, limit, offset } = pagination(req.query);
  const countRow = await one("SELECT COUNT(*) AS total FROM courses WHERE provider_id = ? AND visibility = 'visible' AND stale = 0", [row.id]);
  const courseRows = await queryAll(
    `SELECT c.*, p.slug AS provider_slug FROM courses c LEFT JOIN providers p ON p.id = c.provider_id
      WHERE c.provider_id = ? AND c.visibility = 'visible' ORDER BY c.rating DESC LIMIT ${limit} OFFSET ${offset}`,
    [row.id]
  );
  const skills = await skillsFor(courseRows.map((r) => r.id));
  const internships = await queryAll(
    'SELECT external_id, title, org_name, deadline, location, apply_url FROM internships WHERE provider_id = ? LIMIT 10',
    [row.id]
  );
  res.json({
    success: true,
    provider: providerOut(row),
    courseCount: Number(countRow.total),
    courses: courseRows.map((r) => courseOut(r, skills.get(r.id) || [], { slug: r.provider_slug })),
    internships,
    page,
    limit,
  });
}));

router.get('/tracks', asyncHandler(async (req, res) => {
  let hierarchy = null;
  try {
    const { taxonomies } = mongo.collections();
    const doc = await taxonomies.findOne({ _id: 'tracks-hierarchy' });
    hierarchy = doc ? doc.data : null;
  } catch (err) {
    hierarchy = null;
  }
  const tracks = await queryAll(
    `SELECT track, faculty, COUNT(*) AS courses, ROUND(AVG(rating), 2) AS avg_rating, SUM(enrolled_count) AS learners
       FROM courses WHERE track IS NOT NULL GROUP BY track, faculty ORDER BY courses DESC`
  );
  res.json({ success: true, source: hierarchy ? 'mongodb:taxonomies' : 'mysql:courses', hierarchy, tracks });
}));

router.get('/meta/facets', asyncHandler(async (req, res) => {
  const [tracks, faculties, levels, languages, regions, types, countries, disciplines] = await Promise.all([
    queryAll('SELECT track AS value, COUNT(*) AS count FROM courses WHERE track IS NOT NULL GROUP BY track ORDER BY count DESC'),
    queryAll('SELECT faculty AS value, COUNT(*) AS count FROM courses WHERE faculty IS NOT NULL GROUP BY faculty ORDER BY count DESC'),
    queryAll('SELECT level AS value, COUNT(*) AS count FROM courses WHERE level IS NOT NULL GROUP BY level ORDER BY count DESC'),
    queryAll('SELECT language AS value, COUNT(*) AS count FROM courses WHERE language IS NOT NULL GROUP BY language ORDER BY count DESC LIMIT 20'),
    queryAll('SELECT region AS value, COUNT(*) AS count FROM courses WHERE region IS NOT NULL GROUP BY region ORDER BY count DESC LIMIT 30'),
    queryAll('SELECT type AS value, COUNT(*) AS count FROM providers GROUP BY type ORDER BY count DESC'),
    queryAll('SELECT country AS value, COUNT(*) AS count FROM providers WHERE country IS NOT NULL GROUP BY country ORDER BY count DESC LIMIT 40'),
    queryAll('SELECT discipline AS value, COUNT(*) AS count FROM internships WHERE discipline IS NOT NULL GROUP BY discipline ORDER BY count DESC'),
  ]);
  res.json({ success: true, facets: { tracks, faculties, levels, languages, regions, providerTypes: types, countries, disciplines } });
}));

router.get('/search', asyncHandler(async (req, res) => {
  const term = String(req.query.q || '').trim();
  if (!term) throw new ApiError(400, 'A search term (q) is required.');
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
  const like = likeTerm(term);
  const [courses, providers, internships, jobs] = await Promise.all([
    queryAll("SELECT c.*, p.slug AS provider_slug FROM courses c LEFT JOIN providers p ON p.id = c.provider_id WHERE (c.title LIKE ? OR c.provider_name LIKE ?) AND c.visibility = 'visible' ORDER BY c.rating DESC LIMIT ?", [like, like, limit]),
    queryAll('SELECT * FROM providers WHERE name LIKE ? OR country LIKE ? ORDER BY course_count DESC LIMIT ?', [like, like, limit]),
    queryAll("SELECT * FROM internships WHERE visibility = 'visible' AND (title LIKE ? OR org_name LIKE ?) ORDER BY deadline ASC LIMIT ?", [like, like, limit]),
    queryAll("SELECT * FROM jobs WHERE visibility = 'visible' AND (title LIKE ? OR company LIKE ?) ORDER BY posted_date DESC LIMIT ?", [like, like, limit]),
  ]);
  const skills = await skillsFor(courses.map((r) => r.id));
  // How many rows matched, separately from how many this page carries. The four lists above are
  // capped at `limit` (10 by default), and reporting their length as `counts` made the field mean
  // "page size": the same query answered 10 in full mode and 20 in lite mode whatever matched.
  // One COUNT(*) per list, with the same WHERE the list uses, is the number a caller prints.
  const [courseTotal, providerTotal, internshipTotal, jobTotal] = await Promise.all([
    one("SELECT COUNT(*) AS n FROM courses c WHERE (c.title LIKE ? OR c.provider_name LIKE ?) AND c.visibility = 'visible'", [like, like]),
    one('SELECT COUNT(*) AS n FROM providers WHERE name LIKE ? OR country LIKE ?', [like, like]),
    one("SELECT COUNT(*) AS n FROM internships WHERE visibility = 'visible' AND (title LIKE ? OR org_name LIKE ?)", [like, like]),
    one("SELECT COUNT(*) AS n FROM jobs WHERE visibility = 'visible' AND (title LIKE ? OR company LIKE ?)", [like, like]),
  ]);
  const total = (row) => Number((row && row.n) || 0);
  res.json({
    success: true,
    query: term,
    counts: {
      courses: total(courseTotal),
      providers: total(providerTotal),
      internships: total(internshipTotal),
      jobs: total(jobTotal),
    },
    returned: { courses: courses.length, providers: providers.length, internships: internships.length, jobs: jobs.length },
    pageSize: limit,
    courses: courses.map((r) => courseOut(r, skills.get(r.id) || [], { slug: r.provider_slug })),
    providers: providers.map(providerOut),
    internships,
    jobs,
  });
}));

module.exports = router;
