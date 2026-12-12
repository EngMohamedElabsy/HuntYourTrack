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

/* What makes two conversations the same conversation, the same three cases the lite stack keeps
   in threadPairKey: a report is one conversation keyed by the report; a pair of accounts is keyed
   by the pair; a conversation with the platform itself is keyed by the person. message_threads
   .pair_key is unique (033, 034), so this is the definition the database enforces. */
function threadPairKey({ userId, participantId, reportId } = {}) {
  if (reportId !== undefined && reportId !== null && String(reportId) !== '') return 'report:' + String(reportId);
  if (participantId !== undefined && participantId !== null && String(participantId) !== '') {
    const low = Math.min(Number(userId), Number(participantId));
    const high = Math.max(Number(userId), Number(participantId));
    return low + ':' + high;
  }
  return userId === undefined || userId === null ? null : 'platform:' + userId;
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
  /* The report opens its thread here, in the same call, so the student's Support lists it from
     the moment it is filed, with its status, and an admin's reply lands in a thread that exists. */
  const threadId = require('crypto').randomUUID();
  await queryAll(
    `INSERT INTO message_threads
       (id, subject, category, routed_to, status, created_by, participant_a, participant_b,
        message_count, last_message_at, pair_key, report_id, course_external)
     VALUES (?, ?, 'student_admin', 'admin', 'open', ?, ?, NULL, 0, NOW(), ?, ?, ?)`,
    [threadId, ('Report: ' + (entityId || 'a catalogue record')).slice(0, 250),
     req.user.id, req.user.id, threadPairKey({ reportId: result.insertId }), result.insertId, entityId]
  );
  await queryAll(
    'INSERT INTO messages (thread_id, sender_id, sender_role, body) VALUES (?, ?, ?, ?)',
    [threadId, req.user.id, 'student',
     (reason + (body.details || body.message ? ': ' + String(body.details || body.message) : '')).slice(0, 8000)]
  );
  await queryAll(
    'UPDATE message_threads SET message_count = message_count + 1, last_message_at = NOW() WHERE id = ?',
    [threadId]
  );
  /* The admins hear about the report through the notification path their bell already reads. */
  await queryAll(
    `INSERT INTO notifications (user_id, kind, title, body, link, read_at)
     SELECT id, 'report_filed', ?, ?, 'admin.html#reports', NULL FROM app_users WHERE role = 'admin'`,
    [('New report: ' + entityId).slice(0, 120), (reason + (body.details || body.message ? ': ' + String(body.details || body.message) : '')).slice(0, 500)]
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
    `SELECT r.*, u.full_name AS reporter_name, u.email AS reporter_email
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

/* A report's conversation, in the thread store the Support Chat already reads.
   One thread per report, found by report_id and created the first time an administrator answers,
   so a decision with words and a decision without them land in the same place.
   pair_key is 'report:<id>' - not the account-pair form and not 'platform:<participant_a>' - because
   two reports by the same student are two conversations and must not collide on the pair index. */
router.post('/reports/:id/reply', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const text = String((req.body || {}).message || '').trim().slice(0, 8000);
  if (!text) throw new ApiError(400, 'A reply needs a message.');
  const report = await one('SELECT * FROM reports WHERE id = ?', [Number(req.params.id)]);
  if (!report) throw new ApiError(404, 'Report not found.');
  const reporter = report.reporter_id ? await one('SELECT id, full_name, email FROM app_users WHERE id = ?', [report.reporter_id]) : null;
  if (!reporter) throw new ApiError(409, 'The account that filed this report is no longer here, so there is nobody to reply to.');

  const reportId = String(report.id);
  const courseExternal = String(report.entity_id || '');
  let thread = await one('SELECT * FROM message_threads WHERE report_id = ? LIMIT 1', [report.id]);
  let created = false;
  if (!thread) {
    const id = require('crypto').randomUUID();
    await queryAll(
      `INSERT INTO message_threads
         (id, subject, category, routed_to, status, created_by, participant_a, participant_b,
          message_count, last_message_at, pair_key, report_id, course_external)
       VALUES (?, ?, 'student_admin', 'admin', 'open', ?, ?, ?, 0, NOW(), ?, ?, ?)`,
      [id, ('Report: ' + (report.entity_title || courseExternal || 'a catalogue record')).slice(0, 250),
       reporter.id, reporter.id, req.user.id, threadPairKey({ reportId }), report.id, courseExternal]
    );
    thread = await one('SELECT * FROM message_threads WHERE id = ?', [id]);
    created = true;
  }
  /* A thread that opened with the report has no admin on it yet; the first reply puts one there. */
  await queryAll('UPDATE message_threads SET participant_b = COALESCE(participant_b, ?) WHERE id = ?', [req.user.id, thread.id]);
  const result = await queryAll(
    'INSERT INTO messages (thread_id, sender_id, sender_role, body) VALUES (?, ?, ?, ?)',
    [thread.id, req.user.id, 'admin', text]
  );
  await queryAll('UPDATE message_threads SET message_count = message_count + 1, last_message_at = NOW() WHERE id = ?', [thread.id]);
  const message = await one('SELECT * FROM messages WHERE id = ?', [result.insertId]);
  /* The student's bell stops saying they are caught up: one row, pointing at the thread. */
  await queryAll(
    'INSERT INTO notifications (user_id, kind, title, body, link, read_at) VALUES (?, ?, ?, ?, ?, NULL)',
    [reporter.id, 'report_reply', 'Reply on your report', text.slice(0, 500), 'student.html#support']
  );
  await mongo.logEvent('report.reply', { actorId: req.user.id, reportId: report.id, threadId: thread.id, created });
  res.status(created ? 201 : 200).json({ success: true, thread, message, created });
}));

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
  /* A decision is news the student has to be able to find. The lite layer has written this row
     since the report flow existed (backend/lite/routes.js, kind 'report_decision'); the SQL layer
     wrote none, so a report could be resolved on the real stack and the student's bell stayed
     silent - the same shape as the reply notification at the top of this file, which was added
     because a reply with no bell is a reply nobody sees. */
  if ((status === 'actioned' || status === 'dismissed') && report.reporter_id) {
    await queryAll(
      'INSERT INTO notifications (user_id, kind, title, body, link, read_at) VALUES (?, ?, ?, ?, ?, NULL)',
      [
        report.reporter_id,
        'report_decision',
        status === 'actioned' ? 'Your report was resolved' : 'Your report was dismissed',
        (report.reason || 'Your report') + ' on ' + (report.entity_id || 'a catalogue record')
          + (status === 'actioned' ? ' - an admin has acted on it.' : ' - an admin looked at it and closed it.'),
        'student.html#support',
      ]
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
    `SELECT m.*, r.reason, r.details, r.status AS report_status, u.full_name AS reporter_name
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
