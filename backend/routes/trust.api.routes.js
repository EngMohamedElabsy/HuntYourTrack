'use strict';
/**
 * Trust and safety: reports, moderation queue and the moderation actions that
 * actually change catalogue state (hide/remove/restore).
 */
const express = require('express');
const { queryAll, one } = require('../db/mysql');
const { asyncHandler, ApiError, pagination, paged } = require('../lib/http');
const { optionalAuth, requireAuth, requireRole } = require('../middleware/auth');
const mongo = require('../db/mongo');

const router = express.Router();

const ENTITY_TYPES = new Set(['course', 'provider', 'internship', 'job', 'message', 'user']);

function priorityFor(reason) {
  const r = String(reason || '').toLowerCase();
  if (r.includes('fraud') || r.includes('scam') || r.includes('phishing')) return 1;
  if (r.includes('broken') || r.includes('dead')) return 3;
  return 2;
}

router.post('/reports', requireAuth, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const entityType = String(body.entityType || body.type || '').toLowerCase();
  const entityId = String(body.entityId || body.id || body.targetId || '').trim();
  const reason = String(body.reason || '').trim() || 'other';
  if (!ENTITY_TYPES.has(entityType)) throw new ApiError(400, `entityType must be one of ${[...ENTITY_TYPES].join(', ')}`);
  if (!entityId) throw new ApiError(400, 'entityId is required.');

  const result = await queryAll(
    'INSERT INTO reports (reporter_id, entity_type, entity_id, reason, details) VALUES (?, ?, ?, ?, ?)',
    [req.user.id, entityType, entityId.slice(0, 140), reason.slice(0, 120), body.details || body.message || null]
  );
  const queue = await queryAll(
    'INSERT INTO moderation_queue (report_id, target_type, target_id, action, priority, notes) VALUES (?, ?, ?, ?, ?, ?)',
    [result.insertId, entityType, entityId.slice(0, 140), 'review', priorityFor(reason), body.details || null]
  );
  await mongo.logEvent('report.create', {
    actorId: req.user.id,
    reportId: result.insertId,
    queueId: queue.insertId,
    entityType,
    entityId,
    reason,
  });
  res.status(201).json({
    success: true,
    report: { id: result.insertId, entityType, entityId, reason, status: 'open' },
    moderationItemId: queue.insertId,
  });
}));

router.get('/reports', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const { page, limit, offset } = pagination(req.query);
  const where = ['1 = 1'];
  const params = [];
  if (req.query.status && req.query.status !== 'all') { where.push('r.status = ?'); params.push(req.query.status); }
  if (req.query.entityType) { where.push('r.entity_type = ?'); params.push(req.query.entityType); }
  const whereSql = where.join(' AND ');
  const countRow = await one(`SELECT COUNT(*) AS total FROM reports r WHERE ${whereSql}`, params);
  const rows = await queryAll(
    /* A removed account is a tombstone (database/sql/core/025_account_status.sql): the report keeps
       pointing at a real account, and that account is not a person any more. The row still prints,
       because the report is a record somebody filed and moderating it needs the report, not the
       reporter's name. The identity goes: the admin page falls back to "an account that is no
       longer listed" (frontend/pages/admin.html:3460). NULL status is a database that has not run
       025, and it prints the name as before. */
    `SELECT r.*,
            CASE WHEN u.status = 'deleted' THEN NULL ELSE u.full_name END AS reporter_name,
            CASE WHEN u.status = 'deleted' THEN NULL ELSE u.email END AS reporter_email
       FROM reports r LEFT JOIN app_users u ON u.id = r.reporter_id
      WHERE ${whereSql} ORDER BY r.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
    params
  );
  res.json(paged(rows, countRow.total, page, limit, 'reports'));
}));

async function applyModerationAction(targetType, targetId, action) {
  const applied = [];
  if (targetType === 'provider') {
    const row = /^\d+$/.test(targetId)
      ? await one('SELECT id FROM providers WHERE id = ?', [Number(targetId)])
      : await one('SELECT id FROM providers WHERE slug = ?', [targetId]);
    if (row) {
      const status = action === 'restore' ? 'active' : action === 'hide' ? 'paused' : action === 'remove' ? 'blocked' : null;
      if (status) {
        await queryAll('UPDATE providers SET status = ? WHERE id = ?', [status, row.id]);
        applied.push({ table: 'providers', id: row.id, status });
      }
    }
  }
  if (targetType === 'course') {
    const row = /^\d+$/.test(targetId)
      ? await one('SELECT id FROM courses WHERE id = ?', [Number(targetId)])
      : await one('SELECT id FROM courses WHERE external_id = ?', [targetId]);
    if (row && (action === 'hide' || action === 'remove' || action === 'restore')) {
      const visibility = action === 'restore' ? 'visible' : action === 'hide' ? 'hidden' : 'removed';
      await queryAll('UPDATE courses SET visibility = ? WHERE id = ?', [visibility, row.id]);
      applied.push({ table: 'courses', id: row.id, visibility });
    }
  }
  return applied;
}

router.patch('/reports/:id', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const status = String((req.body || {}).status || '');
  const allowed = ['open', 'triaged', 'actioned', 'dismissed'];
  if (!allowed.includes(status)) throw new ApiError(400, `status must be one of ${allowed.join(', ')}`);
  const report = await one('SELECT * FROM reports WHERE id = ?', [Number(req.params.id)]);
  if (!report) throw new ApiError(404, 'Report not found.');
  await queryAll(
    'UPDATE reports SET status = ?, resolved_at = IF(? IN ("actioned","dismissed"), NOW(), NULL), resolved_by = ? WHERE id = ?',
    [status, status, req.user.id, report.id]
  );
  if (status === 'actioned' || status === 'dismissed') {
    await queryAll(
      'UPDATE moderation_queue SET state = ?, decided_at = NOW() WHERE report_id = ? AND state IN ("pending","in_progress")',
      [status === 'actioned' ? 'done' : 'rejected', report.id]
    );
  }
  await mongo.logEvent('report.status', { actorId: req.user.id, reportId: report.id, status });
  res.json({ success: true, report: await one('SELECT * FROM reports WHERE id = ?', [report.id]) });
}));

router.get('/moderation/queue', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const { page, limit, offset } = pagination(req.query);
  const where = ['1 = 1'];
  const params = [];
  if (req.query.state && req.query.state !== 'all') { where.push('m.state = ?'); params.push(req.query.state); }
  if (req.query.targetType) { where.push('m.target_type = ?'); params.push(req.query.targetType); }
  const whereSql = where.join(' AND ');
  const countRow = await one(`SELECT COUNT(*) AS total FROM moderation_queue m WHERE ${whereSql}`, params);
  const rows = await queryAll(
    `SELECT m.*, r.reason, r.details, r.status AS report_status,
            CASE WHEN u.status = 'deleted' THEN NULL ELSE u.full_name END AS reporter_name
       FROM moderation_queue m
       LEFT JOIN reports r ON r.id = m.report_id
       LEFT JOIN app_users u ON u.id = r.reporter_id
      WHERE ${whereSql}
      ORDER BY m.state = 'pending' DESC, m.priority ASC, m.created_at ASC
      LIMIT ${limit} OFFSET ${offset}`,
    params
  );
  res.json(paged(rows, countRow.total, page, limit, 'queue'));
}));

router.post('/moderation/:id/decision', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const body = req.body || {};
  const state = String(body.state || 'done');
  const action = String(body.action || 'review');
  if (!['pending', 'in_progress', 'done', 'rejected'].includes(state)) throw new ApiError(400, 'Invalid state.');
  if (!['review', 'hide', 'remove', 'warn', 'restore'].includes(action)) throw new ApiError(400, 'Invalid action.');
  const item = await one('SELECT * FROM moderation_queue WHERE id = ?', [Number(req.params.id)]);
  if (!item) throw new ApiError(404, 'Moderation item not found.');

  const applied = ['done', 'rejected'].includes(state) ? await applyModerationAction(item.target_type, item.target_id, action) : [];
  await queryAll(
    'UPDATE moderation_queue SET state = ?, action = ?, notes = ?, assigned_to = ?, decided_at = IF(? IN ("done","rejected"), NOW(), NULL) WHERE id = ?',
    [state, action, body.notes || item.notes, req.user.id, state, item.id]
  );
  if (item.report_id && state === 'done') {
    await queryAll('UPDATE reports SET status = "actioned", resolved_at = NOW(), resolved_by = ? WHERE id = ?', [req.user.id, item.report_id]);
  }
  await mongo.logEvent('moderation.decision', { actorId: req.user.id, queueId: item.id, state, action, applied });
  res.json({
    success: true,
    item: await one('SELECT * FROM moderation_queue WHERE id = ?', [item.id]),
    applied,
  });
}));

module.exports = router;
