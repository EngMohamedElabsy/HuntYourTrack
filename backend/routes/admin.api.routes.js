'use strict';
/**
 * Admin surface: platform stats, user/course/provider listings, provider
 * moderation endpoints the existing admin page already calls, and the
 * catalogue sync check.
 */
const express = require('express');
const { queryAll, one } = require('../db/mysql');
const { asyncHandler, ApiError, pagination, paged, likeTerm } = require('../lib/http');
const { requireAuth, requireRole } = require('../middleware/auth');
const { courseOut, providerOut, userOut } = require('../lib/shapes');
const mongo = require('../db/mongo');
const { runReconcile, latestRun } = require('../sync/reconcile');
const syncState = require('../sync/state');

const router = express.Router();
const adminOnly = [requireAuth, requireRole('admin')];

router.get('/admin/stats', ...adminOnly, asyncHandler(async (req, res) => {
  const [providers, courses, internships, jobs, users, applications, reports, queue] = await Promise.all([
    one('SELECT COUNT(*) AS c FROM providers'),
    one('SELECT COUNT(*) AS c FROM courses WHERE stale = 0'),
    one('SELECT COUNT(*) AS c FROM internships WHERE stale = 0'),
    one('SELECT COUNT(*) AS c FROM jobs WHERE stale = 0'),
    one('SELECT COUNT(*) AS c FROM app_users'),
    one('SELECT COUNT(*) AS c FROM applications'),
    one('SELECT COUNT(*) AS c FROM reports WHERE status = "open"'),
    one('SELECT COUNT(*) AS c FROM moderation_queue WHERE state = "pending"'),
  ]);
  const byRole = await queryAll('SELECT role, COUNT(*) AS count FROM app_users GROUP BY role');
  const topTracks = await queryAll('SELECT track, COUNT(*) AS count FROM courses GROUP BY track ORDER BY count DESC LIMIT 8');
  let mongoCounts = {};
  try {
    const db = mongo.getDb();
    mongoCounts = {
      course_details: await db.collection('course_details').countDocuments(),
      course_localizations: await db.collection('course_localizations').countDocuments(),
      message_threads: await db.collection('message_threads').countDocuments(),
      event_log: await db.collection('event_log').countDocuments(),
      saved_searches: await db.collection('saved_searches').countDocuments(),
    };
  } catch (err) {
    mongoCounts = { error: err.message };
  }
  const roleCount = (role) => {
    const row = byRole.find((r) => String(r.role).toLowerCase() === role);
    return row ? Number(row.count) : 0;
  };
  const userTotals = {
    total: Number(users.c),
    admins: roleCount('admin'),
    students: roleCount('student'),
    employers: roleCount('employer'),
    others: Number(users.c) - roleCount('admin') - roleCount('student') - roleCount('employer'),
  };
  res.json({
    success: true,
    counts: {
      providers: Number(providers.c),
      courses: Number(courses.c),
      internships: Number(internships.c),
      jobs: Number(jobs.c),
      users: Number(users.c),
      applications: Number(applications.c),
      openReports: Number(reports.c),
      moderationPending: Number(queue.c),
    },
    // flat fields for the admin tiles (js/admin-stats-live.js reads these directly)
    users: userTotals,
    admins: userTotals.admins,
    students: userTotals.students,
    employers: userTotals.employers,
    openReports: Number(reports.c),
    moderationPending: Number(queue.c),
    pendingApprovals: Number(queue.c),
    usersByRole: byRole,
    topTracks,
    mongo: mongoCounts,
  });
}));

router.get('/admin/users', ...adminOnly, asyncHandler(async (req, res) => {
  const { page, limit, offset } = pagination(req.query);
  const where = ['1 = 1'];
  const params = [];
  if (req.query.q) {
    const like = likeTerm(req.query.q);
    where.push('(u.email LIKE ? OR u.full_name LIKE ?)');
    params.push(like, like);
  }
  if (req.query.role && req.query.role !== 'all') { where.push('u.role = ?'); params.push(req.query.role); }
  const whereSql = where.join(' AND ');
  const countRow = await one(`SELECT COUNT(*) AS total FROM app_users u WHERE ${whereSql}`, params);
  const rows = await queryAll(
    `SELECT u.* FROM app_users u WHERE ${whereSql} ORDER BY u.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
    params
  );
  res.json(paged(rows.map((r) => userOut(r)), countRow.total, page, limit, 'users'));
}));

router.patch('/admin/users/:id/role', ...adminOnly, asyncHandler(async (req, res) => {
  const role = String((req.body || {}).role || '');
  if (!['student', 'employer', 'admin'].includes(role)) throw new ApiError(400, 'role must be student, employer or admin.');
  const row = await one('SELECT id FROM app_users WHERE uuid = ? OR id = ?', [String(req.params.id), Number(req.params.id) || 0]);
  if (!row) throw new ApiError(404, 'User not found.');
  await queryAll('UPDATE app_users SET role = ? WHERE id = ?', [role, row.id]);
  await mongo.logEvent('admin.user.role', { actorId: req.user.id, targetId: row.id, role });
  res.json({ success: true, id: req.params.id, role });
}));

router.delete('/admin/users/:id', ...adminOnly, asyncHandler(async (req, res) => {
  const row = await one('SELECT id FROM app_users WHERE uuid = ? OR id = ?', [String(req.params.id), Number(req.params.id) || 0]);
  if (!row) throw new ApiError(404, 'User not found.');
  if (row.id === req.user.id) throw new ApiError(400, 'You cannot delete your own account.');
  await queryAll('DELETE FROM app_users WHERE id = ?', [row.id]);
  await mongo.logEvent('admin.user.delete', { actorId: req.user.id, targetId: row.id });
  res.json({ success: true, deleted: req.params.id });
}));

router.get('/admin/courses', ...adminOnly, asyncHandler(async (req, res) => {
  const { page, limit, offset } = pagination(req.query);
  const where = ['1 = 1'];
  const params = [];
  if (req.query.q) {
    const like = likeTerm(req.query.q);
    where.push('(c.title LIKE ? OR c.provider_name LIKE ?)');
    params.push(like, like);
  }
  if (req.query.track) { where.push('c.track = ?'); params.push(req.query.track); }
  const whereSql = where.join(' AND ');
  const countRow = await one(`SELECT COUNT(*) AS total FROM courses c WHERE ${whereSql}`, params);
  const rows = await queryAll(
    `SELECT c.*, p.slug AS provider_slug FROM courses c LEFT JOIN providers p ON p.id = c.provider_id
      WHERE ${whereSql} ORDER BY c.id ASC LIMIT ${limit} OFFSET ${offset}`,
    params
  );
  res.json(paged(rows.map((r) => courseOut(r, [], { slug: r.provider_slug })), countRow.total, page, limit, 'courses'));
}));

router.get('/admin/providers', ...adminOnly, asyncHandler(async (req, res) => {
  const { page, limit, offset } = pagination(req.query);
  const where = ['1 = 1'];
  const params = [];
  if (req.query.q) {
    const like = likeTerm(req.query.q);
    where.push('(p.name LIKE ? OR p.slug LIKE ?)');
    params.push(like, like);
  }
  if (req.query.status && req.query.status !== 'all') { where.push('p.status = ?'); params.push(req.query.status); }
  const whereSql = where.join(' AND ');
  const countRow = await one(`SELECT COUNT(*) AS total FROM providers p WHERE ${whereSql}`, params);
  const rows = await queryAll(
    `SELECT p.* FROM providers p WHERE ${whereSql} ORDER BY p.course_count DESC LIMIT ${limit} OFFSET ${offset}`,
    params
  );
  res.json(paged(rows.map(providerOut), countRow.total, page, limit, 'providers'));
}));
/** one connector row, as the admin page reads it */
function connectorOut(row) {
  let config = row.config;
  if (typeof config === 'string') {
    try { config = JSON.parse(config); } catch (err) { config = null; }
  }
  return {
    id: row.id,
    provider: row.provider_id === null ? null : { id: row.provider_id, name: row.provider_name, slug: row.provider_slug },
    employerName: row.employer_name,
    connectorType: row.connector_type,
    atsName: row.ats_name,
    boardRef: row.board_ref,
    // the name of a secret kept outside this database, never the secret itself
    secretRef: row.secret_ref,
    config: config === undefined ? null : config,
    enabled: Boolean(row.enabled),
    lastCheckedAt: row.last_checked_at,
    lastStatus: row.last_status,
    lastError: row.last_error,
    consecutiveFailures: Number(row.consecutive_failures || 0),
    nextCheckAt: row.next_check_at,
    unknownReason: row.unknown_reason,
  };
}

// Every provider's data source, and whether it works. This is the read the admin page lists:
// one row per provider, with the board it also runs on that row, and the last check and failure
// count beside it. An empty or stale registry answers an empty list, it never throws, so nothing
// that reads it can be blocked by it.
router.get('/admin/connectors', ...adminOnly, asyncHandler(async (req, res) => {
  const { page, limit, offset } = pagination(req.query);
  const where = ['1 = 1'];
  const params = [];
  if (req.query.q) {
    const like = likeTerm(req.query.q);
    where.push('(p.name LIKE ? OR p.slug LIKE ? OR c.employer_name LIKE ? OR c.board_ref LIKE ?)');
    params.push(like, like, like, like);
  }
  if (req.query.type && req.query.type !== 'all') {
    if (req.query.type === 'both') {
      // not a stored type: a provider read both through a platform catalogue and from its own
      // site is typed platform-partner, and the second route lives in config.also_reachable_via
      where.push("(c.connector_type = 'platform-partner' AND JSON_UNQUOTE(JSON_EXTRACT(c.config, '$.also_reachable_via')) LIKE '%site-crawl%')");
    } else {
      where.push('c.connector_type = ?');
      params.push(req.query.type);
    }
  }
  if (req.query.status === 'failing') where.push('c.consecutive_failures > 0');
  else if (req.query.status === 'unchecked') where.push('c.last_checked_at IS NULL');
  else if (req.query.status && req.query.status !== 'all') { where.push('c.last_status = ?'); params.push(req.query.status); }
  if (req.query.enabled === '0') where.push('c.enabled = 0');
  if (req.query.boards === '1') where.push('c.board_ref IS NOT NULL');
  const whereSql = where.join(' AND ');

  const countRow = await one(
    `SELECT COUNT(*) AS total FROM provider_connectors c LEFT JOIN providers p ON p.id = c.provider_id WHERE ${whereSql}`,
    params
  );
  const rows = await queryAll(
    `SELECT c.*, p.name AS provider_name, p.slug AS provider_slug
       FROM provider_connectors c LEFT JOIN providers p ON p.id = c.provider_id
      WHERE ${whereSql}
      ORDER BY c.consecutive_failures DESC, COALESCE(p.name, c.employer_name) ASC
      LIMIT ${limit} OFFSET ${offset}`,
    params
  );
  const byType = await queryAll(
    `SELECT connector_type,
            COUNT(*) AS connectors,
            SUM(enabled = 1) AS enabled,
            SUM(last_status = 'failed') AS failed,
            SUM(last_checked_at IS NULL) AS unchecked
       FROM provider_connectors GROUP BY connector_type ORDER BY connectors DESC`
  );
  const totals = await one(
    `SELECT COUNT(*) AS connectors,
            COUNT(DISTINCT provider_id) AS providers,
            SUM(board_ref IS NOT NULL) AS boards,
            COUNT(DISTINCT ats_name) AS systems,
            SUM(secret_ref IS NOT NULL) AS secretRefs,
            SUM(provider_id IS NOT NULL AND JSON_UNQUOTE(JSON_EXTRACT(config, '$.coverage')) IN ('platform-partner','both')) AS viaPlatformPartner,
            SUM(provider_id IS NOT NULL AND JSON_UNQUOTE(JSON_EXTRACT(config, '$.coverage')) IN ('provider-site','both')) AS withOwnCoursePages,
            SUM(connector_type = 'unknown') AS unknown,
            SUM(consecutive_failures > 0) AS failing,
            SUM(last_checked_at IS NULL) AS unchecked
       FROM provider_connectors`
  );
  const body = paged(rows.map(connectorOut), countRow.total, page, limit, 'connectors');
  res.json({
    ...body,
    summary: {
      connectors: Number(totals.connectors || 0),
      providers: Number(totals.providers || 0),
      boards: Number(totals.boards || 0),
      systems: Number(totals.systems || 0),
      // the coverage record's two answers, each counting the providers covered by both
      platformPartner: Number(totals.viaPlatformPartner || 0),
      ownCoursePages: Number(totals.withOwnCoursePages || 0),
      unknown: Number(totals.unknown || 0),
      secretRefs: Number(totals.secretRefs || 0),
      failing: Number(totals.failing || 0),
      unchecked: Number(totals.unchecked || 0),
      byType: byType.map((r) => ({
        type: r.connector_type,
        connectors: Number(r.connectors || 0),
        enabled: Number(r.enabled || 0),
        failed: Number(r.failed || 0),
        unchecked: Number(r.unchecked || 0),
      })),
    },
  });
}));


/**
 * The verification pass as the admin reads it: the last runs with their totals, the sources and
 * when each was last checked, and the records that did not verify. A source that was checked and
 * came back broken shows that it was checked, which is a different fact from never looked at.
 */
router.get('/admin/verifications', ...adminOnly, asyncHandler(async (req, res) => {
  const runs = await queryAll(
    `SELECT id, started_at, finished_at, source_key, records_total, checked, ok_count, mismatch_count,
            missing_count, error_count, status, note
       FROM verification_runs ORDER BY id DESC LIMIT 10`
  );
  const sources = await queryAll(
    `SELECT source_key, label, kind, last_check_at, last_check_status FROM connector_sources ORDER BY kind, label`
  );
  const failures = await queryAll(
    `SELECT r.record_kind, r.record_id, r.source_key, r.status, r.http_status, r.url, r.checked_at
       FROM record_verifications r
       JOIN (SELECT MAX(id) AS id FROM verification_runs) latest ON r.run_id = latest.id
      WHERE r.status <> 'ok'
      ORDER BY r.id DESC LIMIT 50`
  );
  res.json({ runs, sources, failures, latest: runs[0] || null });
}));

/**
 * The sources and the terms each one carries: who owns what we pulled, and what may be shown.
 * A licence and its terms are returned together, because a licence name with no terms beside it is
 * a claim without a source, and 'unknown' is returned as unknown rather than as a softer answer.
 */
router.get('/admin/sources', ...adminOnly, asyncHandler(async (req, res) => {
  const rows = await queryAll(
    `SELECT source_key, label, kind, licence_status, licence_name, licence_url, terms_display,
            terms_url, DATE_FORMAT(terms_checked_at, '%Y-%m-%d') AS terms_checked_at,
            records_pulled, last_check_at, last_check_status, unknown_reason
       FROM connector_sources
      ORDER BY kind, label`
  );
  const summary = { sources: rows.length, licensed: 0, unlicensed: 0, unknown: 0 };
  for (const row of rows) summary[row.licence_status] = (summary[row.licence_status] || 0) + 1;
  res.json({ sources: rows, summary });
}));


router.get('/admin/applications', ...adminOnly, asyncHandler(async (req, res) => {
  const { page, limit, offset } = pagination(req.query);
  const countRow = await one('SELECT COUNT(*) AS total FROM applications');
  const rows = await queryAll(
    `SELECT a.*, u.email, u.full_name FROM applications a JOIN app_users u ON u.id = a.user_id
      ORDER BY a.submitted_at DESC LIMIT ${limit} OFFSET ${offset}`
  );
  res.json(paged(rows, countRow.total, page, limit, 'applications'));
}));

// The admin page polls this after a catalogue refresh.
// Start a run and answer at once. The admin page polls /admin/sync/status while
// it runs, so the screen can show the work instead of a spinner.
router.post('/admin/sync', ...adminOnly, asyncHandler(async (req, res) => {
  if (syncState.isActive()) {
    return res.status(409).json({
      success: false,
      error: 'A sync is already running. Poll /api/v1/admin/sync/status for its progress.',
      runId: syncState.status().runId,
    });
  }
  const runId = syncState.reserve({
    sourcesTotal: 3,
    trigger: 'admin-page',
    mode: 'full',
    actorId: req.user.id,
  });
  runReconcile({ actorId: req.user.id, trigger: 'admin-page' }).catch((err) => syncState.fail(err.message));
  return res.status(202).json({
    success: true,
    started: true,
    runId,
    status: 'started',
    poll: '/api/v1/admin/sync/status',
    message: 'Sync started. Poll /api/v1/admin/sync/status for progress.',
  });
}));

// What the run is doing right now: phase, source, progress and running totals.
router.get('/admin/sync/status', ...adminOnly, asyncHandler(async (req, res) => {
  res.json({ success: true, ...syncState.status() });
}));

// What the health page and the admin dashboard read: the newest run plus how
// much arrived since the run before it.
router.get('/admin/sync/latest', ...adminOnly, asyncHandler(async (req, res) => {
  const latest = await latestRun();
  if (!latest) {
    return res.json({ success: true, lastRun: null, note: 'No reconciliation has run yet. POST /api/v1/admin/sync starts one.' });
  }
  res.json({
    success: true,
    lastRun: {
      startedAt: latest.startedAt,
      finishedAt: latest.finishedAt,
      durationMs: latest.durationMs,
      added: latest.added,
      updated: latest.updated,
      staled: latest.staled,
      unchanged: latest.unchanged,
      errors: latest.errors,
      sources: latest.sources,
    },
    summary: syncState.summarise(latest),
    running: syncState.isActive() ? syncState.status() : null,
    newSinceLastSync: latest.newSinceLastSync,
    staleNow: latest.staleNow,
    failedSources: (latest.sources || []).filter((s) => (s.errors || []).length).map((s) => s.source),
  });
}));

// Provider moderation endpoints used by the existing admin page.
router.patch('/providers/:id/status', ...adminOnly, asyncHandler(async (req, res) => {
  const status = String((req.body || {}).status || '');
  if (!['active', 'paused', 'blocked'].includes(status)) throw new ApiError(400, 'status must be active, paused or blocked.');
  const row = /^\d+$/.test(req.params.id)
    ? await one('SELECT id FROM providers WHERE id = ?', [Number(req.params.id)])
    : await one('SELECT id FROM providers WHERE slug = ?', [req.params.id]);
  if (!row) throw new ApiError(404, 'Provider not found.');
  await queryAll('UPDATE providers SET status = ? WHERE id = ?', [status, row.id]);
  await mongo.logEvent('provider.status', { actorId: req.user.id, providerId: row.id, status });
  res.json({ success: true, id: row.id, status });
}));

router.delete('/providers/:id', ...adminOnly, asyncHandler(async (req, res) => {
  const row = /^\d+$/.test(req.params.id)
    ? await one('SELECT id FROM providers WHERE id = ?', [Number(req.params.id)])
    : await one('SELECT id FROM providers WHERE slug = ?', [req.params.id]);
  if (!row) throw new ApiError(404, 'Provider not found.');
  // Soft delete keeps catalogue integrity: the provider is blocked and its courses stay linked.
  await queryAll('UPDATE providers SET status = "blocked" WHERE id = ?', [row.id]);
  await mongo.logEvent('provider.soft_delete', { actorId: req.user.id, providerId: row.id });
  res.json({ success: true, deleted: row.id, mode: 'soft', status: 'blocked' });
}));

module.exports = router;
