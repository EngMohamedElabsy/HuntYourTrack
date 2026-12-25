'use strict';
/**
 * Admin surface: platform stats, user/course/provider listings, provider
 * moderation endpoints the existing admin page already calls, and the
 * catalogue sync check.
 */
const express = require('express');
const path = require('path');
const { queryAll, one, query, transaction } = require('../db/mysql');
const { asyncHandler, ApiError, pagination, paged, likeTerm } = require('../lib/http');
const failures = require('../lib/failures');
const { normaliseArabicName } = require('../lib/arabic-names');
const { requireAuth, requireRole } = require('../middleware/auth');
const { courseOut, providerOut, userOut, jobOut, internshipOut } = require('../lib/shapes');
const hierarchy = require('../lib/admin-hierarchy');
const deletion = require('../lib/account-deletion');
const mongo = require('../db/mongo');
const { runReconcile, latestRun } = require('../sync/reconcile');
const { buildHealth } = require('./health.api.routes');
const managed = require('../services/managed');
const syncState = require('../sync/state');
const pipeline = require('../lib/data-pipeline');
const steps = require('../lib/pipeline-steps');
const runner = require('../lib/pipeline-runner');
const github = require('../lib/pipeline-github');
const guards = require('../lib/pipeline-guards');
const connections = require('../lib/pipeline-connections');
const ingestionRoutes = require('../lib/ingestion-routes');

const router = express.Router();
/* Which administrator, not only whether one.
 *
 * The console hides every section an admin account holds no scope for (SECTION_PERM in
 * frontend/js/admin-perms.js), and the lite route layer enforces the same seven names
 * (backend/lite/routes.js). This layer only checked the administrator role, so an account
 * holding nothing but View numbers could read accounts, change a role, provision an
 * administrator, decide a report, pause a provider or run a sync - hidden in the interface and
 * 200 from the API. Each route below now names the scope its section uses.
 *
 * An account holding no scopes at all is refused rather than trusted: that is what the console
 * already does with it, and what the provisioning form grants when no box is ticked.
 */
const SCOPE_PLAIN = {
  view_numbers: 'seeing the platform numbers',
  manage_users: "changing other people's roles",
  approve_posts: 'approving posts',
  moderate_reports: 'handling reports',
  manage_content: 'editing content',
  manage_services: 'managing services',
  publish_roadmap: 'publishing the roadmap',
};
const adminScope = (scope) => [
  requireAuth,
  requireRole('admin'),
  (req, res, next) => {
    const held = Array.isArray(req.user && req.user.scopes) ? req.user.scopes : [];
    if (!held.includes(scope)) {
      const plain = SCOPE_PLAIN[scope] || 'this action';
      return next(new ApiError(403, `Your administrator seat does not include ${plain}. The primary administrator can add it to your seat.`, { code: 'FORBIDDEN_SCOPE' }));
    }
    next();
  },
];

router.get('/admin/stats', ...adminScope('view_numbers'), asyncHandler(async (req, res) => {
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

router.get('/admin/users', ...adminScope('manage_users'), asyncHandler(async (req, res) => {
  const { page, limit, offset } = pagination(req.query);
  const where = ['1 = 1'];
  const params = [];
  if (req.query.q) {
    const like = likeTerm(req.query.q);
    /* The Arabic name is searched on its folded form (lib/arabic-names.js), the Latin one as it is
       stored. A term in one script cannot match a name in the other, so an Arabic query answers
       Arabic names or nothing. */
    where.push('(u.email LIKE ? OR u.full_name LIKE ? OR u.full_name_ar_norm LIKE ?)');
    params.push(like, like, likeTerm(normaliseArabicName(req.query.q)));
  }
  if (req.query.role && req.query.role !== 'all') { where.push('u.role = ?'); params.push(req.query.role); }
  /* A removed account drops out of the list, and the list can be filtered by status the way the
     console's status filter expects. */
  const wantedStatus = String(req.query.status || '').trim();
  if (wantedStatus && wantedStatus !== 'all') { where.push('u.status = ?'); params.push(wantedStatus); }
  else if (!wantedStatus) { where.push("(u.status IS NULL OR u.status <> 'deleted')"); }
  const whereSql = where.join(' AND ');
  const countRow = await one(`SELECT COUNT(*) AS total FROM app_users u WHERE ${whereSql}`, params);
  const rows = await queryAll(
    `SELECT u.* FROM app_users u WHERE ${whereSql} ORDER BY u.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
    params
  );
  /* The scopes are the answer to "what may this admin do", so the listing carries them. It
     used to call userOut(row) with no scopes at all, which reported every administrator as
     holding none. */
  const scopesByUser = new Map();
  if (rows.length) {
    const scopeRows = await queryAll(
      `SELECT account_id, scope FROM admin_scopes WHERE account_id IN (${rows.map(() => '?').join(',')})`,
      rows.map((r) => r.id)
    );
    for (const row of scopeRows) {
      /* account_id, the name the column carries since 052: reading user_id here put every scope
         under the key NaN, so the listing reported every administrator as holding none. */
      if (!scopesByUser.has(row.account_id)) scopesByUser.set(row.account_id, []);
      scopesByUser.get(row.account_id).push(row.scope);
    }
  }
  res.json(paged(rows.map((r) => userOut(r, scopesByUser.get(r.id) || [])), countRow.total, page, limit, 'users'));
}));

/* The reported-courses panel reads GET /admin/reports, and this build had no such route: the
   page asked, the API answered 404, and the section showed "The report queue could not be read"
   while the lite build listed rows. This is the same answer the lite route gives, resolved
   against this database - a report names its target by id, and a row an admin can act on needs
   the record's name and a link to it, not two opaque ids. */
const REPORT_TARGETS = {
  course:     { table: 'courses',     keyColumn: 'external_id', label: 'title', href: (row) => `details.html?type=course&id=${encodeURIComponent(row.external_id || row.id)}` },
  internship: { table: 'internships', keyColumn: 'external_id', label: 'title', href: (row) => `details.html?type=internship&id=${encodeURIComponent(row.external_id || row.id)}` },
  job:        { table: 'jobs',        keyColumn: 'external_id', label: 'title', href: (row) => `details.html?type=job&id=${encodeURIComponent(row.external_id || row.id)}` },
  provider:   { table: 'providers',   keyColumn: 'slug',        label: 'name',  href: (row) => `provider.html?id=${encodeURIComponent(row.slug)}` },
};

/* One query per record type, never one per report: a queue of forty reports must not be forty
   round trips. A report's entity_id may hold either the record's public id or its row id - both
   are tried, because both are what callers have written over time. */
async function describeReportTargets(reports) {
  const wanted = new Map();
  for (const r of reports) {
    const type = String(r.entity_type || '');
    if (!REPORT_TARGETS[type]) continue;
    if (!wanted.has(type)) wanted.set(type, new Set());
    wanted.get(type).add(String(r.entity_id || ''));
  }
  const found = new Map();
  for (const [type, ids] of wanted) {
    const spec = REPORT_TARGETS[type];
    const list = [...ids];
    if (!list.length) continue;
    const marks = list.map(() => '?').join(',');
    const rows = await queryAll(
      `SELECT * FROM ${spec.table} WHERE ${spec.keyColumn} IN (${marks}) OR id IN (${marks})`,
      [...list, ...list.map((v) => Number(v) || 0)]
    );
    for (const row of rows) {
      const described = { label: row[spec.label] || String(row[spec.keyColumn] || row.id), href: spec.href(row) };
      found.set(`${type}:${String(row[spec.keyColumn])}`, described);
      found.set(`${type}:${String(row.id)}`, described);
    }
  }
  return found;
}

router.get('/admin/reports', ...adminScope('moderate_reports'), asyncHandler(async (req, res) => {
  const asked = String(req.query.status || 'all');
  const params = [];
  let whereSql = '';
  if (asked !== 'all') { whereSql = 'WHERE r.status = ?'; params.push(asked); }
  const rows = await queryAll(
    `SELECT r.*, u.full_name AS reporter_name, u.email AS reporter_email
       FROM reports r LEFT JOIN app_users u ON u.id = r.reporter_id
       ${whereSql} ORDER BY r.created_at DESC`,
    params
  );
  const targets = await describeReportTargets(rows);
  const openRow = await one("SELECT COUNT(*) AS c FROM reports WHERE status = 'open'");
  const out = rows.map((r) => {
    const target = targets.get(`${r.entity_type}:${String(r.entity_id)}`) || null;
    return {
      id: r.id,
      targetType: r.entity_type,
      targetId: r.entity_id,
      targetLabel: target ? target.label : r.entity_id,
      targetHref: target ? target.href : null,
      reason: r.reason,
      details: r.details,
      status: r.status,
      reporter: r.reporter_name || null,
      reporterEmail: r.reporter_email || null,
      createdAt: r.created_at,
      decidedAt: r.resolved_at,
    };
  });
  res.json({ success: true, count: out.length, openCount: Number(openRow.c || 0), reports: out });
}));

/* The team, and what each account may do: the two reads every hierarchy guard needs before it can
   answer. Two statements for the whole decision, never one per row - the console lists 200 accounts
   and a guard that ran a query per row would be the slowest thing on the page. */
async function adminTeam() {
  const rows = await queryAll('SELECT id, uuid, email, full_name, role, status, admin_head_id FROM accounts');
  const scopesByUser = new Map();
  for (const r of await queryAll('SELECT account_id, scope FROM admin_scopes')) {
    const id = Number(r.account_id);
    if (!scopesByUser.has(id)) scopesByUser.set(id, []);
    scopesByUser.get(id).push(r.scope);
  }
  return { rows, scopesByUser };
}

router.patch('/admin/users/:id/role', ...adminScope('manage_users'), asyncHandler(async (req, res) => {
  const role = String((req.body || {}).role || '');
  if (!['student', 'employer', 'admin'].includes(role)) throw new ApiError(400, 'role must be student, employer or admin.');
  const row = await transaction(async (conn) => {
    const [rows] = await conn.execute(
      'SELECT id, uuid, role, status, admin_head_id FROM accounts WHERE id = ? OR uuid = ? OR id = ? ORDER BY id FOR UPDATE',
      [req.user.id, String(req.params.id), Number(req.params.id) || 0]
    );
    const target = rows.find((r) => r.uuid === String(req.params.id) || Number(r.id) === Number(req.params.id));
    const actor = rows.find((r) => Number(r.id) === Number(req.user.id));
    if (!target) throw new ApiError(404, 'User not found.');
    if (hierarchy.isRemoved(target)) throw new ApiError(409, 'That account has been removed. Reload the list.');
    if (role === 'admin' && target.role !== 'admin') {
      if (!hierarchy.isRootAdmin(rows, req.user.id) || !hierarchy.isActive(actor)) {
        const [heads] = await conn.execute('SELECT email FROM accounts WHERE id = ?', [actor ? actor.admin_head_id : null]);
        const head = heads && heads[0] && heads[0].email;
        throw new ApiError(403, head
          ? `Only the primary administrator can make another account an administrator. Your seat answers to ${head}, so ask them to make the change.`
          : 'Only the primary administrator can make another account an administrator.');
      }
      await conn.execute('UPDATE accounts SET role = ?, admin_head_id = ? WHERE id = ?', [role, actor.id, target.id]);
    } else {
      if (target.role === 'admin' && role !== 'admin') {
        const [team] = await conn.execute('SELECT id, uuid, full_name, email, role, status, admin_head_id FROM accounts WHERE admin_head_id = ?', [target.id]);
        const refused = hierarchy.demoteRefusal({ target, rows: team });
        if (refused) throw new ApiError(refused.status, refused.message);
      }
      await conn.execute('UPDATE accounts SET role = ? WHERE id = ?', [role, target.id]);
    }
    return target;
  });
  await mongo.logEvent('admin.user.role', { actorId: req.user.id, targetId: row.id, role });
  res.json({ success: true, id: req.params.id, role });
}));

const { ADMIN_SCOPES } = require('../lib/admin-scopes');

function adminScopesFrom(body) {
  const asked = Array.isArray(body.scopes) ? body.scopes
    : Array.isArray(body.permissions) ? body.permissions
    : [];
  const out = [];
  for (const raw of asked) {
    const key = String(raw === undefined || raw === null ? '' : raw).trim();
    if (!key) continue;
    if (!ADMIN_SCOPES.includes(key)) {
      throw new ApiError(400, `Unknown permission scope "${key}". Known scopes: ${ADMIN_SCOPES.join(', ')}.`);
    }
    if (!out.includes(key)) out.push(key);
  }
  return out;
}

/* The permissions editor writes here. A caller may only change scopes if it holds manage_users
   itself, so a narrowly scoped admin cannot widen its own account. */
router.patch('/admin/users/:id/scopes', ...adminScope('manage_users'), asyncHandler(async (req, res) => {
  const callerScopes = await queryAll('SELECT scope FROM admin_scopes WHERE account_id = ?', [req.user.id]);
  if (!callerScopes.some((r) => r.scope === 'manage_users')) {
    throw new ApiError(403, 'Changing another account\'s permissions needs the manage_users scope.');
  }
  const row = await one('SELECT id, role, status FROM app_users WHERE uuid = ? OR id = ?', [String(req.params.id), Number(req.params.id) || 0]);
  if (!row) throw new ApiError(404, 'User not found.');
  if (String(row.status || '') === 'deleted') throw new ApiError(409, 'That account has been removed. Reload the list.');
  if (row.role !== 'admin') throw new ApiError(400, 'Only an administrator account holds permission scopes.');
  /* Permissions are the head administrator's to grant and revoke: a sub-admin cannot widen itself
     or anybody else. */
  const callerRow = await one('SELECT admin_head_id FROM app_users WHERE id = ?', [req.user.id]);
  if (!callerRow || callerRow.admin_head_id !== null) {
    throw new ApiError(403, 'Only the head administrator can change an administrator\'s permissions.');
  }
  const scopes = adminScopesFrom(req.body || {});
  await transaction(async (conn) => {
    await conn.execute('DELETE FROM admin_scopes WHERE account_id = ?', [row.id]);
    for (const scope of scopes) {
      await conn.execute('INSERT IGNORE INTO admin_scopes (account_id, scope, granted_by) VALUES (?, ?, ?)', [row.id, scope, req.user.id]);
    }
  });
  await mongo.logEvent('admin.user.scopes', { actorId: req.user.id, targetId: row.id, scopes });
  const user = await one('SELECT * FROM app_users WHERE id = ?', [row.id]);
  res.json({ success: true, user: userOut(user, scopes) });
}));

/* Suspending is a server-side decision: the account cannot sign in, and the sessions it already
   holds stop working instead of living until the token expires.

   The same hierarchy guards the delete route applies run here, because a suspended head is the
   same loss as a deleted one for everybody who answers to it. */
/* Taking a course out of the catalogue, and putting it back - the decision the report row makes.
   courses.visibility already exists (migration 002) and the catalogue, the provider pages and the
   detail route all read it, so this writes the one column they agree on. A state, not a delete:
   saves and follows that point at the course stay, and the report it answers is closed in the
   same step so the queue and the catalogue cannot disagree about whether anything was decided. */
router.patch('/admin/courses/:id/visibility', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const visibility = String((req.body || {}).visibility || '').toLowerCase();
  if (!['visible', 'hidden'].includes(visibility)) throw new ApiError(400, 'visibility must be "visible" or "hidden".');
  const key = String(req.params.id);
  const row = /^\d+$/.test(key)
    ? await one('SELECT id, external_id FROM courses WHERE id = ?', [Number(key)])
    : await one('SELECT id, external_id FROM courses WHERE external_id = ?', [key]);
  if (!row) throw new ApiError(404, 'Course not found.');
  await queryAll('UPDATE courses SET visibility = ? WHERE id = ?', [visibility, row.id]);
  let report = null;
  const reportId = (req.body || {}).reportId;
  if (reportId) {
    await queryAll(
      'UPDATE reports SET status = ?, resolved_at = ?, resolved_by = ? WHERE id = ?',
      [visibility === 'hidden' ? 'actioned' : 'open', visibility === 'hidden' ? new Date() : null, visibility === 'hidden' ? req.user.id : null, Number(reportId)]
    );
    report = await one('SELECT * FROM reports WHERE id = ?', [Number(reportId)]);
  }
  /* the file the pages read is built once and kept: a decision drops it, so the row leaves the
     site now rather than at the next export (backend/lib/catalogue-files.js) */
  require('../lib/catalogue-files').invalidate('courses-catalog.json');
  await mongo.logEvent('course.visibility', { actorId: req.user.id, courseId: row.id, externalId: row.external_id, visibility, reportId: reportId || null });
  res.json({ success: true, course: { id: row.external_id || row.id, visibility }, report });
}));

/* The same decision for the other two catalogue tables. The course route above is the pattern, and
   this copies it rather than inventing a second one: same path shape, same two values, same state
   rather than a delete, same event log. What differs is the table and the absence of the report
   block - the moderation queue holds course reports, so there is no report row for a posting to
   close. Nothing here deletes a row: an application that points at a hidden posting still resolves,
   and the row comes back with its own id when it is shown again. */
const opportunityVisibility = (table, eventName, noun) => asyncHandler(async (req, res) => {
  const visibility = String((req.body || {}).visibility || '').toLowerCase();
  if (!['visible', 'hidden'].includes(visibility)) throw new ApiError(400, 'visibility must be "visible" or "hidden".');
  const key = String(req.params.id);
  const row = /^\d+$/.test(key)
    ? await one(`SELECT id, external_id FROM ${table} WHERE id = ?`, [Number(key)])
    : await one(`SELECT id, external_id FROM ${table} WHERE external_id = ?`, [key]);
  if (!row) throw new ApiError(404, `${noun} not found.`);
  await queryAll(`UPDATE ${table} SET visibility = ? WHERE id = ?`, [visibility, row.id]);
  require('../lib/catalogue-files').invalidate(table === 'jobs' ? 'jobs-live.json' : 'opportunities.json');
  await mongo.logEvent(eventName, { actorId: req.user.id, id: row.id, externalId: row.external_id, visibility });
  res.json({ success: true, [table === 'jobs' ? 'job' : 'internship']: { id: row.external_id || row.id, visibility } });
});

router.patch('/admin/jobs/:id/visibility', ...adminScope('manage_catalogue'), opportunityVisibility('jobs', 'job.visibility', 'Job'));
router.patch('/admin/internships/:id/visibility', ...adminScope('manage_catalogue'), opportunityVisibility('internships', 'internship.visibility', 'Internship'));

router.patch('/admin/users/:id/status', ...adminScope('manage_users'), asyncHandler(async (req, res) => {
  const status = String((req.body || {}).status || '');
  if (!['active', 'suspended'].includes(status)) throw new ApiError(400, 'status must be active or suspended.');
  const row = await one('SELECT id, role, status, admin_head_id FROM app_users WHERE uuid = ? OR id = ?', [String(req.params.id), Number(req.params.id) || 0]);
  if (!row) throw new ApiError(404, 'User not found.');
  if (String(row.status || '') === 'deleted') throw new ApiError(409, 'That account has been removed. Reload the list.');
  if (row.id === req.user.id) {
    throw new ApiError(400, 'That is the account you are signed in with. Another administrator has to change it.');
  }
  if (status !== 'active') {
    const { rows: team, scopesByUser } = await adminTeam();
    const refused = hierarchy.suspendRefusal({ target: row, actorId: req.user.id, rows: team, scopesByUser });
    if (refused) throw new ApiError(refused.status, refused.message);
  }
  await queryAll('UPDATE app_users SET status = ? WHERE id = ?', [status, row.id]);
  let sessionsRevoked = 0;
  if (status !== 'active') {
    const ended = await queryAll('UPDATE app_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [row.id]);
    sessionsRevoked = Number((ended && ended.affectedRows) || 0);
  }
  await mongo.logEvent('admin.user.status', { actorId: req.user.id, targetId: row.id, status });
  /* Same answer the lite build gives, because the console reads sessionsRevoked to say how many
     open sessions the decision ended. */
  const updated = await one('SELECT * FROM app_users WHERE id = ?', [row.id]);
  res.json({ success: true, id: req.params.id, status, sessionsRevoked, user: userOut(updated) });
}));

/* The admin team, and who answers to whom. One small read of its own, because the console draws
   the relationship on every admin row and the promote control needs the names in it - neither of
   which belongs inside the account list's own read. */
router.get('/admin/team', ...adminScope('manage_users'), asyncHandler(async (req, res) => {
  const rows = await queryAll(
    'SELECT id, uuid, email, full_name, role, status, admin_head_id FROM accounts WHERE role = "admin" AND (status IS NULL OR status <> "deleted") ORDER BY id ASC'
  );
  const byId = new Map(rows.map((r) => [Number(r.id), r]));
  const subsByHead = new Map();
  for (const r of rows) {
    const head = hierarchy.headIdOf(r);
    if (!head) continue;
    if (!subsByHead.has(head)) subsByHead.set(head, []);
    subsByHead.get(head).push(r);
  }
  const team = rows.map((r) => {
    /* A head that points at the account itself is not a head: it is a row that would otherwise
       read "reports to <its own name>". Treated as a root here, so no screen can print that. */
    const selfHeaded = hierarchy.headIdOf(r) === Number(r.id);
    const head = selfHeaded ? null : (byId.get(hierarchy.headIdOf(r) || 0) || null);
    const subs = subsByHead.get(Number(r.id)) || [];
    return {
      id: r.uuid,
      name: r.full_name,
      email: r.email,
      /* accounts.status is NOT NULL DEFAULT 'active' (025_account_status.sql): the column's own
         value is the answer, and there is no missing case to invent a word for. */
      status: r.status,
      headId: head ? head.uuid : null,
      headName: head ? head.full_name : null,
      subAdmins: subs.map((s) => ({ id: s.uuid, name: s.full_name, email: s.email })),
      /* the other accounts under the same head: what a promotion takes over */
      siblingNames: head ? (subsByHead.get(Number(head.id)) || []).filter((s) => Number(s.id) !== Number(r.id)).map((s) => s.full_name) : [],
    };
  });
  /* The one account that heads the team, so a row can only call itself the head when the server
     says it is: two rows reading "Heads the admin team" is what sent a walker looking for a
     data fault that did not exist in the label. */
  const rootIds = rows.filter((r) => hierarchy.headIdOf(r) === null || hierarchy.headIdOf(r) === Number(r.id)).map((r) => Number(r.id));
  const headRow = rootIds.length === 1
    ? byId.get(rootIds[0])
    : (rows.find((r) => rootIds.includes(Number(r.id)) && (subsByHead.get(Number(r.id)) || []).length) || null);
  res.json({ success: true, count: team.length, headId: headRow ? headRow.uuid : null, team });
}));

/* Deleting an account is permanent: the row goes, and so does what belonged to it.

   This was a soft delete - the row stayed behind as a 'deleted' tombstone, the account could no
   longer sign in, and the console fired it on the FIRST CLICK of the kebab menu with no
   confirmation at all. On the surface a person demonstrates from, that is one slipped hand away
   from removing an account in front of an audience, which is why the confirmation comes with it.

   Three refusals come before anything is written, and they are the whole of the safety story:

     1. You cannot delete the account you are signed in with.
     2. An administrator that still heads sub-admins cannot be deleted until those sub-admins are
        removed or one of them is promoted to head over the rest. A head that vanishes leaves its
        subs answering to nobody, and no screen can then describe who they answer to.
     3. No delete may leave the platform with no active administrator holding manage_users. THIS
        is the invariant the whole rule exists for: the console must always keep somebody who can
        administer, or it has locked itself out of its own door for good.

   What the delete takes with it, and what it deliberately does not:

     - CASCADES with the account row (001_schema.sql, 016_accounts.sql): admin_scopes,
       app_sessions, saved_items, follows, applications, course_completions,
       completion_verifications, student_profiles, student_course_enrollments, user_roadmaps,
       notifications.
     - SET NULL: reports.reporter_id and resolved_by, message_threads.created_by/participant_a/b,
       messages.sender_id, moderation_queue.assigned_to, admin_scopes.granted_by. A report keeps
       its record and stops naming an account that no longer exists.
     - NOT covered by any foreign key, so they are handled here: employer_postings.employer_user_id
       (the employer's own postings go with it), employer_postings.decided_by and
       service_actions.requested_by (set to NULL - those rows are a record of a decision, not the
       account's property).
     - An application another student filed TO one of this employer's postings is KEPT.
       applications.posting_id carries no foreign key on purpose (027_application_posting_target):
       it records something that happened to that student, not a child row of the posting.

   WHAT A DELETE TAKES IS COUNTED FIRST (backend/lib/account-deletion.js). This used to purge the
   postings and leave every application to them sitting at 'submitted', waiting on a company that
   no longer existed, with nothing on screen having said so. Now an account that holds postings,
   waiting applications or other seats is refused with those counts, and only a caller that sends
   revokePostings: true in the same request may take them: the postings are stopped and deleted,
   and the applications still waiting on them are closed, which is the one status that tells the
   student the truth (the posting was taken down, nobody decided).
*/
router.delete('/admin/users/:id', ...adminScope('manage_users'), asyncHandler(async (req, res) => {
  const row = await one('SELECT * FROM app_users WHERE uuid = ? OR id = ?', [String(req.params.id), Number(req.params.id) || 0]);
  if (!row) throw new ApiError(404, 'User not found.');
  if (String(row.status || '') === 'deleted') throw new ApiError(409, 'That account has been removed. Reload the list.');

  const { rows: team, scopesByUser } = await adminTeam();
  const refused = hierarchy.deleteRefusal({ target: row, actorId: req.user.id, rows: team, scopesByUser });
  if (refused) throw new ApiError(refused.status, refused.message);

  const openSessions = await one(
    'SELECT COUNT(*) AS c FROM app_sessions WHERE user_id = ? AND revoked_at IS NULL',
    [row.id]
  );

  /* What this account owns and holds, counted before anything is written, so the refusal and the
     answer both describe rows that exist rather than rows that used to. */
  const [postingRow, waitingRow, seatRow, decisionRow] = await Promise.all([
    one('SELECT COUNT(*) AS n FROM employer_postings WHERE employer_user_id = ?', [row.id]),
    one(
      `SELECT COUNT(*) AS n FROM applications a
         JOIN employer_postings p ON p.posting_id = a.posting_id
        WHERE p.employer_user_id = ? AND a.status IN ('submitted','in_review')`,
      [row.id]
    ),
    one(
      `SELECT COUNT(*) AS n FROM employer_members
        WHERE employer_user_id = ? AND status = 'active' AND member_user_id <> ?`,
      [row.id, row.id]
    ),
    one(
      `SELECT COUNT(*) AS n FROM applications a
         JOIN employer_postings p ON p.posting_id = a.posting_id
        WHERE a.decided_by_user_id = ? AND p.employer_user_id <> ?`,
      [row.id, row.id]
    ),
  ]);
  const impact = {
    postings: Number((postingRow && postingRow.n) || 0),
    waiting: Number((waitingRow && waitingRow.n) || 0),
    seats: Number((seatRow && seatRow.n) || 0),
    decisions: Number((decisionRow && decisionRow.n) || 0),
  };
  /* The choice is the caller's, and it has to arrive with the request that deletes: a preview
     route would let the console show the counts and then forget to send the consent. */
  const body = req.body || {};
  const revokePostings = body.revokePostings === true
    || String(body.revokePostings || '').toLowerCase() === 'true'
    || String(req.query.revokePostings || '').toLowerCase() === 'true';
  const refusal = deletion.deleteRefusal({ impact, revokePostings });
  if (refusal) throw new ApiError(refusal.status, refusal.message, { code: refusal.code, impact: refusal.impact, choice: refusal.choice });

  const removed = await transaction(async (conn) => {
    /* The applications are closed BEFORE the postings go, because the join that finds them needs
       the postings to still be there. They are not deleted: an application is the student's record
       of something that happened to them (027_application_posting_target), and 'closed' is what it
       says when the company's account was removed while the student was still waiting. */
    const [closed] = await conn.execute(
      `UPDATE applications a
         JOIN employer_postings p ON p.posting_id = a.posting_id
          SET a.status = 'closed'
        WHERE p.employer_user_id = ? AND a.status IN ('submitted','in_review')`,
      [row.id]
    );
    /* Stopping first is the record of what the delete did, in the same column the employer's own
       "take it down" uses (057). The rows are then purged, so this survives only in the answer
       and the event log - which is the point of doing it in this order rather than silently. */
    const [stopped] = await conn.execute(
      'UPDATE employer_postings SET stopped_at = NOW() WHERE employer_user_id = ? AND stopped_at IS NULL',
      [row.id]
    );
    /* The two account references the schema does not cover with a foreign key. A posting a
       deleted employer filed is not a record anybody else needs, so it goes; a decision the
       account recorded about somebody else's posting stays, with no author named. */
    const [postings] = await conn.execute('DELETE FROM employer_postings WHERE employer_user_id = ?', [row.id]);
    await conn.execute('UPDATE employer_postings SET decided_by = NULL WHERE decided_by = ?', [row.id]);
    await conn.execute('UPDATE service_actions SET requested_by = NULL WHERE requested_by = ?', [row.id]);
    const [gone] = await conn.execute('DELETE FROM accounts WHERE id = ?', [row.id]);
    return {
      accounts: Number((gone && gone.affectedRows) || 0),
      postings: Number((postings && postings.affectedRows) || 0),
      stopped: Number((stopped && stopped.affectedRows) || 0),
      applicationsClosed: Number((closed && closed.affectedRows) || 0),
    };
  });

  await mongo.logEvent('admin.user.delete', { actorId: req.user.id, targetId: row.id, email: row.email, role: row.role, mode: 'purged', revokePostings, impact, ...removed });
  /* mode: 'purged' rather than the old 'soft', because the console reads this answer to say what
     happened, and "the account was deleted" is now the literal truth. */
  res.json({
    success: true,
    deleted: req.params.id,
    email: row.email,
    role: row.role,
    mode: 'purged',
    sessionsRevoked: Number(openSessions && openSessions.c ? openSessions.c : 0),
    impact,
    revoked: revokePostings ? { postings: removed.stopped, applicationsClosed: removed.applicationsClosed } : null,
    note: deletion.revokedNote(revokePostings
      ? { postings: removed.postings, waiting: removed.applicationsClosed }
      : { postings: 0, waiting: 0 }),
    removed,
  });
}));

/* The second way out of the delete rule: promote a sub-admin to head.

   The promoted account stops answering to anybody and takes over the sub-admins of the
   administrator it answered to, which is what "make one of them the head over the rest" means.
   After it, the old head heads nobody and can be deleted. Nobody is left without a head, which is
   the only state this whole file refuses to reach. */
router.post('/admin/users/:id/head', ...adminScope('manage_users'), asyncHandler(async (req, res) => {
  const { row, fromHead, moved } = await transaction(async (conn) => {
    const [rows] = await conn.execute(
      'SELECT id, uuid, email, full_name, role, status, admin_head_id FROM accounts WHERE id = ? OR uuid = ? OR id = ? ORDER BY id FOR UPDATE',
      [req.user.id, String(req.params.id), Number(req.params.id) || 0]
    );
    const row = rows.find((r) => r.uuid === String(req.params.id) || Number(r.id) === Number(req.params.id));
    if (!row) throw new ApiError(404, 'User not found.');
    const refused = hierarchy.promoteRefusal({ target: row, actorId: req.user.id, rows });
    if (refused) throw new ApiError(refused.status, refused.message);
    const fromHead = hierarchy.headIdOf(row);
    for (const scope of ADMIN_SCOPES) {
      await conn.execute(
        'INSERT INTO admin_scopes (account_id, scope, granted_by) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE scope = ?',
        [row.id, scope, req.user.id, scope]
      );
    }
    const [others] = await conn.execute(
      'UPDATE accounts SET admin_head_id = ? WHERE admin_head_id = ? AND id <> ? AND role = \'admin\'',
      [row.id, fromHead, row.id]
    );
    /* The administrator this one answered to stops being a head in the same write. Its
       admin_head_id was NULL, and NULL is what a root is, so leaving it alone left two roots
       behind: the walker pressed "Make head" and both rows then read "Heads the admin team" -
       that was the data, not the label. A promotion moves the headship, so exactly one root
       survives it. The old head now answers to the new one and can still be deleted. */
    if (fromHead && Number(fromHead) !== Number(row.id)) {
      await conn.execute('UPDATE accounts SET admin_head_id = ? WHERE id = ? AND admin_head_id IS NULL AND role = \'admin\'', [row.id, fromHead]);
    }
    /* AND ONLY NOW does the new head become a root. The order is the whole fix: accounts carries a
       unique index over "this row is an administrator with no head", so setting the new head to
       NULL while the old one still holds NULL made two roots for the length of one statement, and
       MySQL refused the write with "Duplicate entry '1' for key 'accounts.uq_accounts_single_root'"
       - the 500 a walker saw on "Make head". Clearing the old root first passes through zero roots,
       which the index permits, and lands on exactly one. */
    await conn.execute('UPDATE accounts SET admin_head_id = NULL WHERE id = ?', [row.id]);
    /* The database keeps the record of the handover, not only the event log: who held it, who
       holds it now, who did it, and how many sub-admins moved with it. Written inside the same
       transaction as the move, so a transfer and its record cannot disagree. */
    await conn.execute(
      'INSERT INTO admin_head_transfers (from_admin_id, to_admin_id, actor_id, moved_sub_admins) VALUES (?, ?, ?, ?)',
      [fromHead && Number(fromHead) !== Number(row.id) ? fromHead : null, row.id, req.user.id, Number((others && others.affectedRows) || 0)]
    );
    return { row, fromHead, moved: Number((others && others.affectedRows) || 0) };
  });

  await mongo.logEvent('admin.user.promote_head', { actorId: req.user.id, targetId: row.id, fromHead, moved });
  const updated = await one('SELECT * FROM app_users WHERE id = ?', [row.id]);
  res.json({ success: true, user: userOut(updated, ADMIN_SCOPES), movedSubAdmins: moved });
}));

router.get('/admin/courses', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const { page, limit, offset } = pagination(req.query);
  const where = ['1 = 1'];
  const params = [];
  if (req.query.q) {
    const like = likeTerm(req.query.q);
    where.push('(c.title LIKE ? OR c.provider_name LIKE ?)');
    params.push(like, like);
  }
  if (req.query.track) { where.push('c.track = ?'); params.push(req.query.track); }
  /* The catalogue's own moderation state is part of the administrator's read, and only part of
     it: the public list answers `visibility = 'visible'` for every caller, so a course taken out
     of the catalogue is a row no other list can show. The console's table that can take a course
     out is the one that has to be able to put it back, and it asks for that set by name here. */
  const visibility = String(req.query.visibility || '').toLowerCase();
  if (visibility === 'visible' || visibility === 'hidden') { where.push('c.visibility = ?'); params.push(visibility); }
  const whereSql = where.join(' AND ');
  const countRow = await one(`SELECT COUNT(*) AS total FROM courses c WHERE ${whereSql}`, params);
  const rows = await queryAll(
    `SELECT c.*, p.slug AS provider_slug FROM courses c LEFT JOIN providers p ON p.id = c.provider_id
      WHERE ${whereSql} ORDER BY c.id ASC LIMIT ${limit} OFFSET ${offset}`,
    params
  );
  res.json(paged(rows.map((r) => Object.assign(courseOut(r, [], { slug: r.provider_slug }), {
    /* `visible` is the column's default and what every row without a decision carries, so a row
       that answers nothing is visible rather than unknown */
    visibility: r.visibility || 'visible',
  })), countRow.total, page, limit, 'courses'));
}));

/* The other two catalogue tables, read the way the courses table is read. A course can be taken out
   of the catalogue from the console; the retirement routes for a job and an internship exist beside
   this one, and they had no surface to be pressed from because there was no list to draw. Same
   shape, same scope, same paging and the same field names as /admin/courses - the console draws all
   three with one table, and a second shape is how the three start disagreeing. */
router.get('/admin/jobs', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const { page, limit, offset } = pagination(req.query);
  const where = ['1 = 1'];
  const params = [];
  if (req.query.q) {
    const like = likeTerm(req.query.q);
    where.push('(j.title LIKE ? OR j.company LIKE ?)');
    params.push(like, like);
  }
  if (req.query.country && req.query.country !== 'all') { where.push('j.country = ?'); params.push(req.query.country); }
  const visibility = String(req.query.visibility || '').toLowerCase();
  if (visibility === 'visible' || visibility === 'hidden') { where.push('j.visibility = ?'); params.push(visibility); }
  const whereSql = where.join(' AND ');
  const countRow = await one(`SELECT COUNT(*) AS total FROM jobs j WHERE ${whereSql}`, params);
  const rows = await queryAll(
    `SELECT j.*, p.slug AS provider_slug FROM jobs j LEFT JOIN providers p ON p.id = j.provider_id
      WHERE ${whereSql} ORDER BY j.id ASC LIMIT ${limit} OFFSET ${offset}`,
    params
  );
  res.json(paged(rows.map((r) => Object.assign(jobOut(r, []), { visibility: r.visibility || 'visible' })),
    countRow.total, page, limit, 'jobs'));
}));

router.get('/admin/internships', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const { page, limit, offset } = pagination(req.query);
  const where = ['1 = 1'];
  const params = [];
  if (req.query.q) {
    const like = likeTerm(req.query.q);
    where.push('(i.title LIKE ? OR i.org_name LIKE ?)');
    params.push(like, like);
  }
  const visibility = String(req.query.visibility || '').toLowerCase();
  if (visibility === 'visible' || visibility === 'hidden') { where.push('i.visibility = ?'); params.push(visibility); }
  const whereSql = where.join(' AND ');
  const countRow = await one(`SELECT COUNT(*) AS total FROM internships i WHERE ${whereSql}`, params);
  const rows = await queryAll(
    `SELECT i.*, p.slug AS provider_slug FROM internships i LEFT JOIN providers p ON p.id = i.provider_id
      WHERE ${whereSql} ORDER BY i.id ASC LIMIT ${limit} OFFSET ${offset}`,
    params
  );
  res.json(paged(rows.map((r) => Object.assign(internshipOut(r, []), { visibility: r.visibility || 'visible' })),
    countRow.total, page, limit, 'internships'));
}));

router.get('/admin/providers', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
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
router.get('/admin/connectors', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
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
            SUM(feed_kind = 'search_feed') AS searchFeeds,
            COUNT(DISTINCT ats_name) AS systems,
            SUM(secret_ref IS NOT NULL) AS secretRefs,
            SUM(provider_id IS NOT NULL AND connector_type = 'platform-partner') AS viaPlatformPartner,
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
      // a search feed is a jobs source with no employer board behind it, so it is counted apart
      // from the boards rather than as one of them
      searchFeeds: Number(totals.searchFeeds || 0),
      systems: Number(totals.systems || 0),
      // The coverage record's two answers, and each one is counted from the fact it names. A
      // provider is reached through a platform partner when its row is typed platform-partner: the
      // seed derives that type from the coverage verdict, and, where the verdict found no source,
      // from the catalogue's platform column (backend/lib/platform-catalogue.js), which is the rule
      // the record's own note states. A provider has course pages of its own when the verdict says
      // so, which is a fact no row type carries on its own.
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
router.get('/admin/verifications', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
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
router.get('/admin/sources', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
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


router.get('/admin/applications', ...adminScope('manage_users'), asyncHandler(async (req, res) => {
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
router.post('/admin/sync', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  if (syncState.isActive()) {
    /* A refusal, so it answers like one: the same envelope as every other route, with the status it
     * already answered (409) and the runId the console polls for kept in the body. */
    throw new ApiError(409, 'A sync is already running. Poll /api/v1/admin/sync/status for its progress.', {
      code: 'CONFLICT',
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


/* ------------------------------------------------------------------ service controls */

const SERVICES = ['api', 'mysql', 'mongodb'];

/** the three cards the health page draws, with what this process may and may not control */
function serviceState(service, health) {
  const db = health.db || {};
  const component = service === 'api'
    ? { connected: true, latencyMs: null }
    : (service === 'mysql' ? db.mysql : db.mongodb) || { connected: false };
  const managedState = service === 'api'
    ? { managed: true, running: true, reason: 'this process is the API' }
    : managed.describe(service);
  return {
    service,
    connected: Boolean(component.connected),
    latencyMs: component.latencyMs === undefined ? null : component.latencyMs,
    error: component.error || null,
    // what this server can actually do to it, and the reason when the answer is nothing
    managed: Boolean(managedState.managed),
    running: managedState.running === undefined ? null : Boolean(managedState.running),
    pid: managedState.pid || null,
    managedReason: managedState.managed
      ? (service === 'api' ? 'this process is the API' : `started by this server (pid ${managedState.pid})`)
      : (managedState.reason || 'this server did not start it, so it cannot restart or stop it'),
  };
}

async function recordAction({ service, action, user, startedAtMs, outcome, detail, probe }) {
  // an action that happened but could not be written down is reported as unrecorded, never hidden
  try {
    await query(
    `INSERT INTO service_actions
       (service, action, requested_by, requested_by_email, requested_at, finished_at, duration_ms, outcome, detail, probe_latency_ms, probe_ok)
     VALUES (?, ?, ?, ?, NOW(), NOW(), ?, ?, ?, ?, ?)`,
    [service, action, user && user.id ? user.id : null, user && user.email ? user.email : null,
      Date.now() - startedAtMs, outcome, detail || null,
      probe && probe.latencyMs !== null && probe.latencyMs !== undefined ? Math.round(probe.latencyMs) : null,
      probe ? (probe.connected ? 1 : 0) : null]
    );
    return true;
  } catch (err) {
    console.error(`[services] ${service} ${action} could not be recorded: ${err.message}`);
    return false;
  }
}

/** the newest record for each service, so the page shows the last thing that happened */
async function lastActions() {
  const rows = await queryAll(
    `SELECT service, action, outcome, detail, requested_at, requested_by_email, duration_ms, probe_latency_ms, probe_ok
       FROM service_actions ORDER BY id DESC LIMIT 60`
  );
  const out = {};
  for (const row of rows) if (!out[row.service]) out[row.service] = row;
  return out;
}

router.get('/admin/services', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  // stamped at the probe, not at the render: a card that says "checked N seconds ago" is honest
  const probedAt = new Date().toISOString();
  const health = await buildHealth();
  const last = await lastActions();
  res.json({
    services: SERVICES.map((service) => ({ ...serviceState(service, health), lastAction: last[service] || null, probedAt })),
    note: 'A control acts only on a service this server started. Everything else is named as out of reach rather than offered.',
  });
}));

/**
 * Ping is the probe that already exists: buildHealth, the same call the health endpoint makes. It
 * is not a second probe and it reports the same measured latency.
 */
router.post('/admin/services/:service/ping', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const service = String(req.params.service || '');
  if (!SERVICES.includes(service)) throw new ApiError(404, 'no such service');
  const startedAtMs = Date.now();
  const health = await buildHealth();
  const state = serviceState(service, health);
  await recordAction({
    service, action: 'ping', user: req.user, startedAtMs,
    outcome: state.connected ? 'ok' : 'failed',
    detail: state.connected ? `answered in ${state.latencyMs === null ? 'under a millisecond' : state.latencyMs + ' ms'}` : (state.error || 'did not answer'),
    probe: { connected: state.connected, latencyMs: state.latencyMs },
  });
  res.json({ service, action: 'ping', ...state, probedAt: new Date().toISOString() });
}));

/** wait for the component to answer, or give up and say it is still restarting */
async function probeUntil(service, wantConnected, timeoutMs = 25000) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    const health = await buildHealth();
    last = serviceState(service, health);
    if (last.connected === wantConnected) return { state: last, settled: true };
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  return { state: last, settled: false };
}

router.post('/admin/services/:service/restart', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const service = String(req.params.service || '');
  if (!SERVICES.includes(service)) throw new ApiError(404, 'no such service');
  if (service === 'api') throw new ApiError(409, 'this server is the API: it cannot restart itself, and saying it had would be a lie');
  const startedAtMs = Date.now();
  try {
    managed.requireManaged(service);
  } catch (err) {
    // a refusal is recorded too: the page shows what was asked and why it was not done
    await recordAction({ service, action: 'restart', user: req.user, startedAtMs, outcome: 'refused', detail: err.message });
    throw new ApiError(409, err.message);
  }
  const result = await managed.restart(service);
  // a restart is not done until a probe says the service answers; until then it says restarting
  const probe = await probeUntil(service, true);
  const outcome = probe.settled ? 'restarted' : 'restarting';
  await recordAction({
    service, action: 'restart', user: req.user, startedAtMs, outcome,
    detail: probe.settled
      ? `answered in ${probe.state.latencyMs === null ? 'under a millisecond' : probe.state.latencyMs + ' ms'} after the restart`
      : 'the process was started again but has not answered yet',
    probe: { connected: probe.state.connected, latencyMs: probe.state.latencyMs },
  });
  res.json({ service, action: 'restart', outcome, pid: result.pid, previousPid: result.previousPid, ...probe.state });
}));

router.post('/admin/services/:service/stop', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const service = String(req.params.service || '');
  if (!SERVICES.includes(service)) throw new ApiError(404, 'no such service');
  if (service === 'api') throw new ApiError(409, 'this server is the API: stopping it from itself would drop the request that asked');
  const startedAtMs = Date.now();
  try {
    managed.requireManaged(service);
  } catch (err) {
    await recordAction({ service, action: 'stop', user: req.user, startedAtMs, outcome: 'refused', detail: err.message });
    throw new ApiError(409, err.message);
  }
  const result = await managed.stop(service);
  const probe = await probeUntil(service, false, 15000);
  const outcome = probe.settled ? 'stopped' : 'failed';
  await recordAction({
    service, action: 'stop', user: req.user, startedAtMs, outcome,
    detail: probe.settled ? 'stopped, and the probe agrees it is not answering' : 'the process was signalled but still answers',
    probe: { connected: probe.state.connected, latencyMs: probe.state.latencyMs },
  });
  res.json({ service, action: 'stop', outcome, pid: result.pid, ...probe.state });
}));

// What the run is doing right now: phase, source, progress and running totals.
router.get('/admin/sync/status', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  res.json({ success: true, ...syncState.status() });
}));

// What the health page and the admin dashboard read: the newest run plus how
// much arrived since the run before it.
router.get('/admin/sync/latest', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const latest = await latestRun();
  // The answer has the same shape whether or not a run has finished: `running` is always
  // present, so a caller that asks "is one in flight" cannot read `undefined` and mistake it
  // for "nothing is running" (which is what this route used to answer while a run was, in
  // fact, still going: the row is written when the run ends, not when it starts).
  const running = syncState.isActive() ? syncState.status() : null;
  if (!latest) {
    return res.json({
      success: true,
      lastRun: null,
      running,
      note: 'No reconciliation has run yet. POST /api/v1/admin/sync starts one.',
    });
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
    running,
    newSinceLastSync: latest.newSinceLastSync,
    staleNow: latest.staleNow,
    failedSources: (latest.sources || []).filter((s) => (s.errors || []).length).map((s) => s.source),
  });
}));

/* The data pipeline, as the pipeline itself records it.
 *
 * The console's Data pipeline section reads these three routes and nothing else. They are a read of
 * the checkout the server runs from: the stage list is parsed from
 * .github/workflows/daily-catalog-sync.yml, the counts come from the artefact each stage writes,
 * and a stage that leaves no record says so. Nothing here is a number the console supplies.
 *
 * verify runs the two stages that are checks rather than writers - the counts check and the floor
 * check - as the repository's own scripts, against the files on this machine, and returns what
 * they printed. It is the only route in this file that starts a process, and the command and its
 * arguments are fixed in backend/lib/data-pipeline.js: no path, flag or file name comes from the
 * request.
 */
router.get('/admin/pipeline', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  res.json(Object.assign({ success: true }, pipeline.pipelineState()));
}));

router.post('/admin/pipeline/verify', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const result = await pipeline.runVerify();
  res.json(Object.assign({ success: true }, result));
}));

router.get('/admin/pipeline/source', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const wanted = String((req.query && req.query.path) || '');
  const found = pipeline.sourceOf(path.join(__dirname, '..', '..'), wanted);
  if (!found) {
    throw new ApiError(404, 'That path is not one of the files this console names. It shows source only for the workflow, the stage scripts and the shipped data files it lists.');
  }
  res.json(Object.assign({ success: true }, found));
}));

/* The pipeline as numbered steps, and the two runners.
 *
 * The local runner executes the commands the workflow declares for that step's stages, in the
 * checkout the server was started from. The request names a step id and nothing else: no command,
 * path or argument travels from the browser. The GitHub runner reads the workflow's runs back from
 * the API, and says which variable is missing when there is no token rather than showing a stub. */
const PIPELINE_ROOT = path.join(__dirname, '..', '..');

router.get('/admin/pipeline/steps', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  res.json(Object.assign({ success: true }, steps.stepsState(PIPELINE_ROOT)));
}));

router.post('/admin/pipeline/run', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const stepId = String((req.body || {}).stepId || '');
  const step = stepId === 'guards'
    ? guards.guardStep()
    : steps.stepsState(PIPELINE_ROOT).steps.find((s) => s.id === stepId);
  if (!step) throw new ApiError(400, 'No step of the pipeline has that id.');
  const out = runner.start(PIPELINE_ROOT, step);
  if (!out.run) throw new ApiError(400, out.reason || 'That step has nothing to run.');
  res.json({ success: true, run: out.run, alreadyRunning: out.alreadyRunning });
}));

/* The whole pipeline, one step after another, with no press between them. The steps are the ones
 * the page numbers, taken from the workflow file at request time; the request carries no command.
 * `reviewed` says whether the result table has already been read and approved: if it has, the walk
 * does not stop to ask again, and if it has not, it waits at the database step for that decision. */
router.post('/admin/pipeline/walk', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const body = req.body || {};
  const all = steps.stepsState(PIPELINE_ROOT).steps;
  if (!all.length) throw new ApiError(400, 'The pipeline has no steps to run: the workflow file could not be read.');
  const out = runner.walk(PIPELINE_ROOT, all, {
    reviewStepId: 'database',
    reviewed: Boolean(body.reviewed),
  });
  if (!out.run) throw new ApiError(400, 'The pipeline could not start.');
  res.json({ success: true, run: out.run, alreadyRunning: out.alreadyRunning });
}));

router.get('/admin/pipeline/run/:id', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const run = runner.get(String(req.params.id || ''));
  if (!run) throw new ApiError(404, 'That run is not in memory. A run is kept while the server is up; the durable record is the run report.');
  res.json({ success: true, run });
}));

/* Stop, and the review.
 *
 * The stop answers with the run as it is rather than with a promise that it stopped: the run's
 * `currentCommand` is what the stop is waiting for, and the page prints it. Nothing is killed here.
 */
router.post('/admin/pipeline/run/:id/stop', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const run = runner.requestStop(String(req.params.id || ''));
  if (!run) throw new ApiError(404, 'That run is not in memory, so there is nothing to stop.');
  res.json({ success: true, run });
}));

/* The review of the result table: the decision that lets the upload follow from it. */
router.post('/admin/pipeline/run/:id/review', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const run = runner.review(String(req.params.id || ''));
  if (!run) throw new ApiError(404, 'That run is not in memory, so there is no review to record.');
  res.json({ success: true, run });
}));

router.get('/admin/pipeline/guards', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  res.json(Object.assign({ success: true }, { guards: guards.guardsState(PIPELINE_ROOT) }));
}));

router.get('/admin/pipeline/connections', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  res.json(Object.assign({ success: true }, { connections: connections.connectionsState(PIPELINE_ROOT) }));
}));

/* The two tables of the ingestion routes, and the one control that asks each source.
 *
 * The rows are read from the registry the collector runs, the board table the ingest reads and the
 * fetch script's own endpoint and page list; the last run comes from the report each run writes.
 * The check is the only route here that leaves this machine: it asks each source the smallest
 * question the connector asks it, and answers what came back. The ids are checked against the
 * inventory, so a request cannot make this server fetch an address it chose.
 */
router.get('/admin/ingestion/routes', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  res.json(Object.assign({ success: true }, ingestionRoutes.routesState(PIPELINE_ROOT)));
}));

router.post('/admin/ingestion/check', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const ids = Array.isArray(req.body && req.body.ids) ? req.body.ids : [];
  res.json(Object.assign({ success: true }, await ingestionRoutes.check(PIPELINE_ROOT, ids)));
}));

/* A GitHub read that failed answers with the status the failure has: 402 when GitHub's allowance for
 * a configured token is spent, 502 when GitHub itself failed. The body keeps the object the console
 * renders, so the page shows the reason beside whatever it did get, and a client reading only the
 * status still learns the truth. It used to answer 200 with the reason inside it, which made "GitHub
 * refused" and "GitHub has no runs yet" the same answer.
 *
 * A server with no GITHUB_TOKEN is not one of those failures: the reader still reads GitHub's public
 * API, on the deployment's anonymous allowance, but the reads are cached by a fifteen-minute window
 * and a commit's counts file is kept for good, so a view costs two requests instead of ten and an
 * idle console costs eight an hour instead of three hundred. When that allowance is spent anyway the
 * reader answers the state it is in, in a 200, with the variable to set
 * (backend/lib/pipeline-github.js, MISSING_TOKEN). It used to answer 402 for that, which is a payment
 * error on a product with no plan to pay for. */
router.get('/admin/pipeline/github', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const [runsOut, historyOut] = await Promise.all([
    github.runs(PIPELINE_ROOT, 8),
    github.history(PIPELINE_ROOT, 8),
  ]);
  const verdict = github.statusFor(runsOut, historyOut);
  if (verdict.failed) {
    return res.status(verdict.status).json(failures.envelope({
      code: verdict.failed.code,
      source: verdict.failed.source,
      path: req.path,
      /* The runs object keeps the reason GitHub gave, so the console still shows it beside what it
       * did get; the envelope's own sentence says which failure it is. */
      extra: { runs: runsOut, history: historyOut, upstream: { error: verdict.failed.error } },
    }));
  }
  res.status(200).json({ success: true, runs: runsOut, history: historyOut });
}));

router.get('/admin/pipeline/github/jobs', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const runId = String((req.query && req.query.runId) || '');
  if (!/^\d+$/.test(runId)) throw new ApiError(400, 'A numeric run id is required.');
  const out = await github.jobs(PIPELINE_ROOT, Number(runId));
  const verdict = github.statusFor(out);
  if (verdict.failed) {
    return res.status(verdict.status).json(failures.envelope({
      code: verdict.failed.code,
      source: verdict.failed.source,
      path: req.path,
      extra: { ...out, upstream: { error: verdict.failed.error } },
    }));
  }
  res.status(200).json({ success: true, ...out });
}));

router.get('/admin/pipeline/github/log', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const jobId = String((req.query && req.query.jobId) || '');
  if (!/^\d+$/.test(jobId)) throw new ApiError(400, 'A numeric job id is required.');
  const out = await github.jobLog(PIPELINE_ROOT, Number(jobId));
  const verdict = github.statusFor(out);
  if (verdict.failed) {
    return res.status(verdict.status).json(failures.envelope({
      code: verdict.failed.code,
      source: verdict.failed.source,
      path: req.path,
      extra: { ...out, upstream: { error: verdict.failed.error } },
    }));
  }
  res.status(200).json({ success: true, ...out });
}));

// Provider moderation endpoints used by the existing admin page.
router.patch('/providers/:id/status', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const status = String((req.body || {}).status || '');
  if (!['active', 'paused', 'blocked'].includes(status)) throw new ApiError(400, 'status must be active, paused or blocked.');
  const row = /^\d+$/.test(req.params.id)
    ? await one('SELECT id FROM providers WHERE id = ?', [Number(req.params.id)])
    : await one('SELECT id FROM providers WHERE slug = ?', [req.params.id]);
  if (!row) throw new ApiError(404, 'Provider not found.');
  await queryAll('UPDATE providers SET status = ? WHERE id = ?', [status, row.id]);
  await mongo.logEvent('provider.status', { actorId: req.user.id, providerId: row.id, status });
  const updated = await one('SELECT * FROM providers WHERE id = ?', [row.id]);
  res.json({ success: true, id: row.id, status, provider: updated });
}));

router.delete('/providers/:id', ...adminScope('manage_catalogue'), asyncHandler(async (req, res) => {
  const row = /^\d+$/.test(req.params.id)
    ? await one('SELECT id FROM providers WHERE id = ?', [Number(req.params.id)])
    : await one('SELECT id FROM providers WHERE slug = ?', [req.params.id]);
  if (!row) throw new ApiError(404, 'Provider not found.');
  // Soft delete keeps catalogue integrity: the provider is blocked and its courses stay linked.
  await queryAll('UPDATE providers SET status = "blocked" WHERE id = ?', [row.id]);
  await mongo.logEvent('provider.soft_delete', { actorId: req.user.id, providerId: row.id });
  res.json({ success: true, deleted: row.id, mode: 'soft', status: 'blocked' });
}));

/* An admin ping is stored in the same notifications table the bell already reads, one row per
   recipient, so it survives a restart and reaches that account on any machine. */
router.post('/admin/notifications', ...adminScope('answer_support'), asyncHandler(async (req, res) => {
  const body = req.body || {};
  const title = String(body.title || '').trim();
  /* THE MESSAGE IS `body`, NOT `text`. A caller sending {title, text} gets 400 "A message is
     required" and has no way to see why, because the field it sent is the one the reply route next
     door uses for the same thing. The name is kept (it matches the column and the page's form);
     this comment is the signpost. */
  const text = String(body.body || '').trim();
  const recipient = String(body.recipient || 'all').trim();
  if (!title) throw new ApiError(400, 'A title is required.');
  if (title.length > 120) throw new ApiError(400, 'Keep the title under 120 characters.');
  if (!text) throw new ApiError(400, 'A message is required.');
  if (text.length > 500) throw new ApiError(400, 'Keep the message under 500 characters.');

  const targets = recipient.toLowerCase() === 'all'
    ? await queryAll("SELECT id, email FROM app_users WHERE role = 'student' AND (status IS NULL OR status <> 'deleted')")
    : await queryAll("SELECT id, email FROM app_users WHERE email = ? AND (status IS NULL OR status <> 'deleted')", [recipient]);
  if (!targets.length) {
    throw new ApiError(404, recipient.toLowerCase() === 'all'
      ? 'There is no student account to notify yet.'
      : 'No account with the email ' + recipient + '.');
  }
  const ids = [];
  for (const u of targets) {
    const result = await query('INSERT INTO notifications (user_id, kind, title, body, link, read_at) VALUES (?, ?, ?, ?, NULL, NULL)', [u.id, 'admin_ping', title.slice(0, 120), text.slice(0, 500)]);
    ids.push(result && result.insertId ? result.insertId : null);
  }
  await mongo.logEvent('admin.notification', { actorId: req.user.id, recipients: targets.length, title: title.slice(0, 120) });
  res.status(201).json({ success: true, stored: ids.length, ids, recipients: targets.map((u) => u.email), title: title.slice(0, 120), createdAt: new Date().toISOString() });
}));

module.exports = router;
