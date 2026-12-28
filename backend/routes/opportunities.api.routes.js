'use strict';
/**
 * Internships, jobs and applications. All of it lives in MySQL.
 */
const express = require('express');
const postingsLib = require('../lib/postings');
const { queryAll, one } = require('../db/mysql');
const { asyncHandler, pagination, paged, likeTerm, ApiError } = require('../lib/http');
const { internshipOut, jobOut } = require('../lib/shapes');
const { requireAuth } = require('../middleware/auth');
const { isoAt } = require('../lib/timestamps');
const mongo = require('../db/mongo');

const router = express.Router();

/* HOW MANY PEOPLE APPLIED, per posting, for the page being served.
 *
 * The card and the details dialog print "Applicants: N candidates", and that N used to be the
 * dataset's applicants_count - a published figure, not a count of anything that happened here. One
 * query per page reads the application rows instead, keyed by the column that names the posting:
 * internship_id, job_id, or posting_id for an employer's approved posting. A posting with no rows is
 * absent from the map and reads as 0, which the card prints as nothing. */
async function applicationCounts(column, ids) {
  const wanted = (ids || []).filter((id) => id !== null && id !== undefined);
  if (!wanted.length) return new Map();
  const rows = await queryAll(
    `SELECT ${column} AS id, COUNT(*) AS n FROM applications WHERE ${column} IN (${wanted.map(() => '?').join(',')}) GROUP BY ${column}`,
    wanted
  );
  return new Map(rows.map((row) => [String(row.id), Number(row.n)]));
}

async function skillsMap(table, column, ids) {
  if (!ids.length) return new Map();
  const rows = await queryAll(
    `SELECT ${column} AS id, skill FROM ${table} WHERE ${column} IN (${ids.map(() => '?').join(',')}) ORDER BY skill`,
    ids
  );
  const map = new Map();
  for (const row of rows) {
    if (!map.has(row.id)) map.set(row.id, []);
    map.get(row.id).push(row.skill);
  }
  return map;
}

router.get('/internships', asyncHandler(async (req, res) => {
  const { page, limit, offset } = pagination(req.query);
  /* Retired internships are not in the list, the same rule the jobs list and the catalogue keep. */
  const where = ['i.stale = 0', "i.visibility = 'visible'"];
  const params = [];
  if (req.query.q) {
    const like = likeTerm(req.query.q);
    where.push('(i.title LIKE ? OR i.org_name LIKE ? OR i.description LIKE ?)');
    params.push(like, like, like);
  }
  if (req.query.discipline && req.query.discipline !== 'all') { where.push('i.discipline = ?'); params.push(req.query.discipline); }
  if (req.query.type && req.query.type !== 'all') { where.push('i.type = ?'); params.push(req.query.type); }
  if (req.query.region && req.query.region !== 'all') { where.push('i.region = ?'); params.push(req.query.region); }
  if (req.query.faculty && req.query.faculty !== 'all') { where.push('i.faculty_track = ?'); params.push(req.query.faculty); }
  if (req.query.verified === 'true') where.push('i.verified = 1');
  const whereSql = where.join(' AND ');
  const sort = req.query.sort === 'newest' ? 'i.created_at DESC' : 'i.deadline ASC';
  const countRow = await one(`SELECT COUNT(*) AS total FROM internships i WHERE ${whereSql}`, params);
  // Approved employer postings (database/mysql/employer/010_employer_postings.sql) join the
  // same list, so a posting an admin approved is reachable from the one read path the
  // page uses. A database that has not run that migration contributes nothing.
  //
  // They lead the list and they are merged in BEFORE the window, not appended to each page
  // after it. Appending meant every page carried them: measured on 992e1aaf at limit=200, page 1
  // answered 201 rows and page 2 answered 133, 334 rows for 333 ids, with the one approved
  // posting the last row of both pages. That is also where the row a demo looks for ended up -
  // after the catalogue on the page it was on - while GET /opportunities, the read the student's
  // page actually makes, had already been changed to lead with it
  // (backend/controllers/opportunities.controller.js, held by tests/opportunities-controller-order.test.js).
  // Same rule here, so the two reads of one list agree.
  let extra = [];
  try {
    const approved = await queryAll("SELECT * FROM employer_postings WHERE status IN ('approved_permanent','approved_once') AND stopped_at IS NULL ORDER BY created_at DESC");
    extra = approved.map(postingsLib.toOpportunity);
  } catch (err) {
    extra = [];
  }
  /* A search term filters the postings as well. They are merged in before the window, so while
     they went in unfiltered every query answered at least one row that did not match what was
     typed, and the total counted it: `?q=zzzznomatch` answered the demo posting. The comparison
     here is the same substring test the LIKE above applies to the catalogue, over the fields the
     posting card shows, so one term searches the whole list the way it searches the catalogue. */
  if (req.query.q) {
    const term = String(req.query.q).trim().toLowerCase();
    extra = extra.filter((posting) => [posting.title, posting.orgName, posting.desc, posting.location]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(term)));
  }
  /* The window over the merged list. `offset` counts from the first posting, so a page that starts
     inside the postings takes the rest of them and fills up from the top of the catalogue; a page
     past them is a catalogue page shifted by how many there are. */
  const leading = Math.max(0, Math.min(extra.length - offset, limit));
  const fromCatalogue = limit - leading;
  const catalogueOffset = Math.max(0, offset - extra.length);
  /* `, i.id` is not decoration. 313 of the catalogue's 332 rows have a NULL deadline, so
     `ORDER BY deadline ASC` leaves the order of most of the list to the server, and the same row
     landed on two pages while another never appeared at all: walking every page at limit=20
     collected 333 rows holding 311 distinct ids, 22 rows served twice and 22 never served. A tie
     break makes each page a window over one order instead of a window over seventeen of them. */
  const rows = fromCatalogue > 0
    ? await queryAll(
      `SELECT i.*, p.slug AS provider_slug FROM internships i LEFT JOIN providers p ON p.id = i.provider_id
        WHERE ${whereSql} ORDER BY ${sort}, i.id LIMIT ${fromCatalogue} OFFSET ${catalogueOffset}`,
      params
    )
    : [];
  const skills = await skillsMap('internship_skills', 'internship_id', rows.map((r) => r.id));
  const applied = await applicationCounts('internship_id', rows.map((r) => r.id));
  const appliedPostings = await applicationCounts('posting_id', extra.map((p) => p.id));
  const items = extra.slice(offset, offset + leading)
    .map((posting) => Object.assign({}, posting, { applicantsCount: appliedPostings.get(String(posting.id)) || 0 }))
    .concat(rows.map((r) => internshipOut(r, skills.get(r.id) || [], applied.get(String(r.id)) || 0)));
  /* The total names its parts. This list is the harvested catalogue plus the employer postings an
     admin approved, and the two counts are not the same figure: counts.json counts only what a
     collector fetched (310), while this list also carries a posting an employer submitted (1), so
     the page printed 310 in one place and 311 in another with nothing saying why. The parts travel
     with the total, so every surface can print "311 internships & programs · 310 from the catalogue
     + 1 posted by an employer" from one answer. */
  res.json(Object.assign(paged(items, countRow.total + extra.length, page, limit, 'opportunities'), {
    totalCatalogue: Number(countRow.total) || 0,
    totalPostings: extra.length,
  }));
}));

router.get('/internships/:id', asyncHandler(async (req, res) => {
  const key = req.params.id;
  const row = /^\d+$/.test(key)
    ? await one('SELECT i.*, p.slug AS provider_slug FROM internships i LEFT JOIN providers p ON p.id = i.provider_id WHERE i.id = ?', [Number(key)])
    : await one('SELECT i.*, p.slug AS provider_slug FROM internships i LEFT JOIN providers p ON p.id = i.provider_id WHERE i.external_id = ?', [key]);
  if (!row) throw new ApiError(404, 'Internship not found.');
  const skills = await skillsMap('internship_skills', 'internship_id', [row.id]);
  const similar = await queryAll(
    'SELECT external_id, title, org_name, deadline, location FROM internships WHERE discipline = ? AND id <> ? ORDER BY deadline ASC LIMIT 5',
    [row.discipline, row.id]
  );
  res.json({ success: true, opportunity: internshipOut(row, skills.get(row.id) || []), similar });
}));

router.get('/jobs', asyncHandler(async (req, res) => {
  const { page, limit, offset } = pagination(req.query);
  /* Retired rows are not in the list, exactly as a hidden course is not in the catalogue: the
     console's visibility decision has to mean the same thing on all three tables. */
  const where = ['j.stale = 0', "j.visibility = 'visible'"];
  const params = [];
  if (req.query.q) {
    const like = likeTerm(req.query.q);
    where.push('(j.title LIKE ? OR j.company LIKE ? OR j.description LIKE ?)');
    params.push(like, like, like);
  }
  if (req.query.country && req.query.country !== 'all') { where.push('j.country = ?'); params.push(req.query.country); }
  if (req.query.company) { where.push('j.company = ?'); params.push(req.query.company); }
  if (req.query.employmentType && req.query.employmentType !== 'all') { where.push('j.employment_type = ?'); params.push(req.query.employmentType); }
  if (req.query.remote === 'true') where.push('j.remote = 1');
  if (req.query.remote === 'false') where.push('j.remote = 0');
  const whereSql = where.join(' AND ');
  const sort = req.query.sort === 'title' ? 'j.title ASC' : 'j.posted_date DESC';
  const countRow = await one(`SELECT COUNT(*) AS total FROM jobs j WHERE ${whereSql}`, params);
  const rows = await queryAll(
    `SELECT j.*, p.slug AS provider_slug FROM jobs j LEFT JOIN providers p ON p.id = j.provider_id
      WHERE ${whereSql} ORDER BY ${sort} LIMIT ${limit} OFFSET ${offset}`,
    params
  );
  const skills = await skillsMap('job_skills', 'job_id', rows.map((r) => r.id));
  const applied = await applicationCounts('job_id', rows.map((r) => r.id));
  res.json(paged(rows.map((r) => jobOut(r, skills.get(r.id) || [], applied.get(String(r.id)) || 0)), countRow.total, page, limit, 'jobs'));
}));

router.get('/jobs/:id', asyncHandler(async (req, res) => {
  const key = req.params.id;
  const row = /^\d+$/.test(key)
    ? await one('SELECT j.*, p.slug AS provider_slug FROM jobs j LEFT JOIN providers p ON p.id = j.provider_id WHERE j.id = ?', [Number(key)])
    : await one('SELECT j.*, p.slug AS provider_slug FROM jobs j LEFT JOIN providers p ON p.id = j.provider_id WHERE j.external_id = ?', [key]);
  if (!row) throw new ApiError(404, 'Job not found.');
  const skills = await skillsMap('job_skills', 'job_id', [row.id]);
  res.json({ success: true, job: jobOut(row, skills.get(row.id) || []) });
}));

/* The id decides the target, not the type the page sends. A board row is not always an
 * internships row: GET /internships appends the approved employer postings to the same list, and
 * the apply dialog posts the id it was given with targetType 'internship'. An id that matches no
 * internship is looked up in employer_postings, and a live posting is stored as a posting target
 * (database/mysql/student/027_application_posting_target.sql) instead of being refused. The client never
 * has to know which table the row it applied to came from. */
async function resolveTarget(targetType, id) {
  if (targetType === 'course') {
    const row = /^\d+$/.test(String(id))
      ? await one('SELECT id FROM courses WHERE id = ?', [Number(id)])
      : await one('SELECT id FROM courses WHERE external_id = ?', [String(id)]);
    if (!row) throw new ApiError(404, 'Course not found.');
    return { targetType, column: 'course_id', value: row.id };
  }
  if (targetType === 'internship') {
    const row = /^\d+$/.test(String(id))
      ? await one('SELECT id FROM internships WHERE id = ?', [Number(id)])
      : await one('SELECT id FROM internships WHERE external_id = ?', [String(id)]);
    if (row) return { targetType, column: 'internship_id', value: row.id };
    const posting = await one(
      "SELECT posting_id FROM employer_postings WHERE posting_id = ? AND status IN ('approved_permanent','approved_once') AND stopped_at IS NULL",
      [String(id)]
    );
    if (posting) return { targetType: 'posting', column: 'posting_id', value: posting.posting_id };
    throw new ApiError(404, 'Internship not found.');
  }
  if (targetType === 'job') {
    const row = /^\d+$/.test(String(id))
      ? await one('SELECT id FROM jobs WHERE id = ?', [Number(id)])
      : await one('SELECT id FROM jobs WHERE external_id = ?', [String(id)]);
    if (row) return { targetType, column: 'job_id', value: row.id };
    /* An employer's live posting is a job too, and it was not looked up here: the internship branch
       below has done this since postings existed, so an employer's Internship could be applied to
       and its Job answered "Job not found" while sitting on the jobs board. Same fallback, same
       column, so the application is filed against the posting rather than a catalogue row. */
    const posting = await one(
      "SELECT posting_id FROM employer_postings WHERE posting_id = ? AND status IN ('approved_permanent','approved_once') AND stopped_at IS NULL",
      [String(id)]
    );
    if (posting) return { targetType: 'posting', column: 'posting_id', value: posting.posting_id };
    throw new ApiError(404, 'Job not found.');
  }
  /* A posting is a target type in its own right. The route already STORES target_type 'posting' -
     it resolves a posting id sent as 'internship' or 'job' into one - but it refused the caller who
     named the type it stores, with "targetType must be course, internship or job." A reader of this
     route therefore concluded there was no way to apply to an employer's posting at all, and the
     employer's applicant pipeline looked empty by construction. It was not: the page sends
     'internship' and the row is filed correctly. The name is accepted now, so the vocabulary and the
     stored value agree, and 'internship'/'job' keep working for the pages that send them today. */
  if (targetType === 'posting') {
    const posting = await one(
      "SELECT posting_id FROM employer_postings WHERE posting_id = ? AND status IN ('approved_permanent','approved_once') AND stopped_at IS NULL",
      [String(id)]
    );
    if (posting) return { targetType: 'posting', column: 'posting_id', value: posting.posting_id };
    throw new ApiError(404, 'Posting not found.');
  }
  throw new ApiError(400, 'targetType must be course, internship, job or posting.');
}

/* POST /opportunities/apply is retired, and this route is what retires it.
 *
 * It is the last writer of opportunity_applications, a table no read in this project lists: an
 * application filed through it was stored and then invisible to the student, the employer and the
 * admin alike. It also took the applicant from the body's own `applicantEmail` in the original
 * handler, which is a different account's application written by anyone who asked. Its own
 * controller now refuses a posting id (410) and requires a session, so what was left was the
 * legacy opportunity catalogue's ids, filed where nothing reads them.
 *
 * Answering here, in the API, means the legacy module behind it never runs for this path: one
 * application store (applications, written by POST /applications) and no second table to drift.
 * 410 rather than 404 because the path existed and callers deserve to be told what replaced it.
 * An anonymous caller gets 401 first, from the same middleware every other write uses.
 */
router.post('/opportunities/apply', requireAuth, asyncHandler(async (req, res) => {
  throw new ApiError(410,
    'POST /opportunities/apply is retired. It filed rows in opportunity_applications, a table no '
    + 'read in this project lists, so the application was stored and never shown. Apply through '
    + 'POST /applications with targetType course, internship, job or posting.');
}));

router.post('/applications', requireAuth, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const targetType = String(body.targetType || '').toLowerCase();
  const target = await resolveTarget(targetType, body.id || body.targetId || body.courseId || body.internshipId || body.jobId);
  let result;
  try {
    result = await queryAll(
      `INSERT INTO applications (user_id, target_type, ${target.column}, status, cover_note)
       VALUES (?, ?, ?, 'submitted', ?)`,
      [req.user.id, target.targetType, target.value, body.coverNote || null]
    );
  } catch (err) {
    /* uq_applications_user_target (database/mysql/student/028_application_target_unique.sql): one
       application per student per target. A second call is not an error and not a second row: it
       answers with the application that already exists, so the dialog can say what is true (it is
       on the server) instead of telling the student nothing was saved. */
    if (err && err.code === 'ER_DUP_ENTRY') {
      const existing = await one(
        'SELECT id, target_type, status FROM applications WHERE user_id = ? AND target_key = ?',
        [req.user.id, `${target.targetType}:${target.value}`]
      );
      return res.status(200).json({
        success: true,
        alreadyApplied: true,
        application: { id: existing.id, targetType: existing.target_type, targetId: body.id || null, status: existing.status },
      });
    }
    throw err;
  }
  await mongo.logEvent('application.create', { actorId: req.user.id, targetType: target.targetType, targetId: target.value, applicationId: result.insertId });
  res.status(201).json({
    success: true,
    application: { id: result.insertId, targetType: target.targetType, targetId: body.id || null, status: 'submitted' },
  });
}));

router.get('/applications', requireAuth, asyncHandler(async (req, res) => {
  const rows = await queryAll(
    `SELECT a.*, c.external_id AS course_external, c.title AS course_title,
            i.external_id AS internship_external, i.title AS internship_title,
            j.external_id AS job_external, j.title AS job_title,
            a.posting_id AS posting_external, p.title AS posting_title,
            p.org AS posting_org, p.employer_name AS posting_employer
       FROM applications a
       LEFT JOIN courses c ON c.id = a.course_id
       LEFT JOIN internships i ON i.id = a.internship_id
       LEFT JOIN jobs j ON j.id = a.job_id
       LEFT JOIN employer_postings p ON p.posting_id = a.posting_id
      WHERE a.user_id = ?
      ORDER BY a.submitted_at DESC`,
    [req.user.id]
  );
  /* An application to an employer's posting outlives the posting: the application is the student's
     record of something that happened to them, so a deleted posting does not delete it. What is left
     is a row naming an id nothing can resolve, and the page used to print its fallback word for it -
     "Opportunity" - which reads like a title. The read says so instead: the id is there, the posting
     it names is not. */
  /* The two timestamps this row carries leave as instants, the same shape GET /employer/applicants
     answers for the same row: a page that prints one and sorts by the other must not have to know
     which endpoint it came from. */
  const out = rows.map((r) => Object.assign({}, r, {
    submitted_at: isoAt(r.submitted_at),
    updated_at: isoAt(r.updated_at),
    postingRemoved: !!(r.posting_external && !r.posting_title),
  }));
  res.json({ success: true, count: out.length, applications: out });
}));

router.patch('/applications/:id/status', requireAuth, asyncHandler(async (req, res) => {
  const status = String((req.body || {}).status || '');
  const allowed = ['draft', 'submitted', 'in_review', 'accepted', 'rejected', 'withdrawn'];
  if (!allowed.includes(status)) throw new ApiError(400, `status must be one of ${allowed.join(', ')}`);
  const row = await one('SELECT * FROM applications WHERE id = ?', [Number(req.params.id)]);
  if (!row) throw new ApiError(404, 'Application not found.');
  if (req.user.role !== 'admin' && row.user_id !== req.user.id) throw new ApiError(403, 'Not your application.', { code: 'FORBIDDEN_OTHER_ACCOUNT' });
  await queryAll('UPDATE applications SET status = ? WHERE id = ?', [status, row.id]);
  await mongo.logEvent('application.status', { actorId: req.user.id, applicationId: row.id, status });
  res.json({ success: true, id: row.id, status });
}));

module.exports = router;
