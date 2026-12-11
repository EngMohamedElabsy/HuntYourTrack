'use strict';
/**
 * Messaging. MySQL owns the message rows (append log, read receipts, routing);
 * MongoDB holds one conversation document per thread (participants, last message,
 * transcript excerpt) so thread lists render in a single read.
 * Product rule: employer and provider conversations are routed to admin.
 */
const express = require('express');
const crypto = require('crypto');
const { queryAll, one } = require('../db/mysql');
const { asyncHandler, ApiError, pagination, paged } = require('../lib/http');
const { requireAuth } = require('../middleware/auth');
const mongo = require('../db/mongo');

const router = express.Router();

const CATEGORIES = new Set(['student_employer', 'student_admin', 'employer_admin', 'provider_admin', 'support']);

function routeFor(category) {
  // Admin triage for anything involving an employer, a provider or the platform itself.
  if (['student_employer', 'employer_admin', 'provider_admin', 'support'].includes(category)) return 'admin';
  return 'admin';
}

async function syncThreadDoc(threadId) {
  const { threads } = mongo.collections();
  const thread = await one('SELECT * FROM message_threads WHERE id = ?', [threadId]);
  if (!thread) return;
  const messages = await queryAll(
    /* A removed account keeps its messages so the thread stays whole, and stops being a name.
       messages.js:241 falls back to "Account" when the name is absent. */
    `SELECT m.id, m.sender_id, m.sender_role, m.body, m.created_at,
            CASE WHEN u.status = 'deleted' THEN NULL ELSE u.full_name END AS sender_name
       FROM messages m LEFT JOIN app_users u ON u.id = m.sender_id
      WHERE m.thread_id = ? ORDER BY m.created_at ASC`,
    [threadId]
  );
  const participants = await queryAll(
    /* The document copy of a thread is the second place a removed name survives: nulling it here
       is what stops the Mongo mirror from being the hiding place the row is not. */
    `SELECT id, uuid, role,
            CASE WHEN status = 'deleted' THEN NULL ELSE full_name END AS full_name,
            CASE WHEN status = 'deleted' THEN NULL ELSE email END AS email
       FROM app_users WHERE id IN (?, ?)`,
    [thread.participant_a || 0, thread.participant_b || 0]
  );
  await threads.updateOne(
    { _id: threadId },
    {
      $set: {
        subject: thread.subject,
        category: thread.category,
        routedTo: thread.routed_to,
        status: thread.status,
        participants,
        messageCount: messages.length,
        lastMessageAt: messages.length ? messages[messages.length - 1].created_at : thread.created_at,
        messages: messages.map((m) => ({
          messageId: m.id,
          senderId: m.sender_id,
          senderName: m.sender_name,
          senderRole: m.sender_role,
          body: m.body,
          at: m.created_at,
        })),
        updatedAt: new Date(),
      },
    },
    { upsert: true }
  );
}

router.post('/threads', requireAuth, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const category = CATEGORIES.has(body.category) ? body.category : 'support';
  const subject = String(body.subject || 'New conversation').slice(0, 255);
  let otherId = null;
  if (body.participantEmail) {
    const other = await one('SELECT id FROM app_users WHERE email = ?', [String(body.participantEmail).toLowerCase()]);
    if (!other) throw new ApiError(404, 'That participant has no account.');
    otherId = other.id;
  } else if (body.participantId) {
    const other = await one('SELECT id FROM app_users WHERE uuid = ?', [String(body.participantId)]);
    if (other) otherId = other.id;
  }
  const threadId = crypto.randomUUID();
  await queryAll(
    `INSERT INTO message_threads (id, subject, category, routed_to, created_by, participant_a, participant_b)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [threadId, subject, category, routeFor(category), req.user.id, req.user.id, otherId]
  );
  if (body.message || body.text) {
    await queryAll(
      'INSERT INTO messages (thread_id, sender_id, sender_role, body) VALUES (?, ?, ?, ?)',
      [threadId, req.user.id, req.user.role, String(body.message || body.text).slice(0, 8000)]
    );
    await queryAll('UPDATE message_threads SET message_count = message_count + 1, last_message_at = NOW() WHERE id = ?', [threadId]);
  }
  await syncThreadDoc(threadId);
  await mongo.logEvent('thread.create', { actorId: req.user.id, threadId, category, routedTo: routeFor(category) });
  res.status(201).json({ success: true, thread: await one('SELECT * FROM message_threads WHERE id = ?', [threadId]) });
}));

router.get('/threads', requireAuth, asyncHandler(async (req, res) => {
  const isAdmin = req.user.role === 'admin';
  const rows = await queryAll(
    /* Four columns, one rule: a removed participant is not a name on a thread row either.
       messages.js:259 falls back to "Account". */
    `SELECT t.*,
            CASE WHEN ua.status = 'deleted' THEN NULL ELSE ua.full_name END AS participant_a_name,
            CASE WHEN ub.status = 'deleted' THEN NULL ELSE ub.full_name END AS participant_b_name,
            CASE WHEN ua.status = 'deleted' THEN NULL ELSE ua.email END AS participant_a_email,
            CASE WHEN ub.status = 'deleted' THEN NULL ELSE ub.email END AS participant_b_email
       FROM message_threads t
       LEFT JOIN app_users ua ON ua.id = t.participant_a
       LEFT JOIN app_users ub ON ub.id = t.participant_b
      WHERE ${isAdmin ? '(t.routed_to = ? OR t.participant_a = ? OR t.participant_b = ?)' : '(t.participant_a = ? OR t.participant_b = ?)'}
      ORDER BY COALESCE(t.last_message_at, t.created_at) DESC LIMIT 100`,
    isAdmin ? ['admin', req.user.id, req.user.id] : [req.user.id, req.user.id]
  );
  res.json({ success: true, count: rows.length, threads: rows });
}));

router.get('/threads/:id', requireAuth, asyncHandler(async (req, res) => {
  const thread = await one('SELECT * FROM message_threads WHERE id = ?', [String(req.params.id)]);
  if (!thread) throw new ApiError(404, 'Thread not found.');
  const mine = thread.participant_a === req.user.id || thread.participant_b === req.user.id;
  if (!mine && req.user.role !== 'admin') throw new ApiError(403, 'Not your conversation.');
  const messages = await queryAll(
    `SELECT m.*, CASE WHEN u.status = 'deleted' THEN NULL ELSE u.full_name END AS sender_name
       FROM messages m LEFT JOIN app_users u ON u.id = m.sender_id
      WHERE m.thread_id = ? ORDER BY m.created_at ASC`,
    [thread.id]
  );
  let doc = null;
  try {
    doc = await mongo.collections().threads.findOne({ _id: thread.id });
  } catch (err) {
    doc = { error: err.message };
  }
  res.json({ success: true, thread, messages, document: doc });
}));

// POST /messages accepts the shape the existing admin page sends: { threadId, sender, senderName, text }
router.post('/messages', requireAuth, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const threadId = String(body.threadId || body.thread_id || '');
  const text = String(body.text || body.body || body.message || '').trim();
  if (!threadId) throw new ApiError(400, 'threadId is required.');
  if (!text) throw new ApiError(400, 'Message text is required.');
  const thread = await one('SELECT * FROM message_threads WHERE id = ?', [threadId]);
  if (!thread) throw new ApiError(404, 'Thread not found.');
  const mine = thread.participant_a === req.user.id || thread.participant_b === req.user.id;
  if (!mine && req.user.role !== 'admin') throw new ApiError(403, 'Not your conversation.');

  const result = await queryAll(
    'INSERT INTO messages (thread_id, sender_id, sender_role, body) VALUES (?, ?, ?, ?)',
    [threadId, req.user.id, req.user.role, text.slice(0, 8000)]
  );
  await queryAll(
    'UPDATE message_threads SET message_count = message_count + 1, last_message_at = NOW(), status = ? WHERE id = ?',
    ['open', threadId]
  );
  await syncThreadDoc(threadId);
  await mongo.logEvent('message.create', { actorId: req.user.id, threadId, messageId: result.insertId });
  res.status(201).json({
    success: true,
    message: {
      id: result.insertId,
      threadId,
      senderId: req.user.id,
      senderName: req.user.full_name,
      senderRole: req.user.role,
      text,
      createdAt: new Date().toISOString(),
    },
  });
}));

/* Marking a conversation read is an act on someone else's messages, so the same check GET
 * /threads/:id makes applies here: the thread must exist and be yours (an admin may touch any). */
router.post('/threads/:id/read', requireAuth, asyncHandler(async (req, res) => {
  const thread = await one('SELECT * FROM message_threads WHERE id = ?', [String(req.params.id)]);
  if (!thread) throw new ApiError(404, 'Thread not found.');
  const mine = thread.participant_a === req.user.id || thread.participant_b === req.user.id;
  if (!mine && req.user.role !== 'admin') throw new ApiError(403, 'Not your conversation.');
  const result = await queryAll(
    'UPDATE messages SET read_at = NOW() WHERE thread_id = ? AND read_at IS NULL AND sender_id <> ?',
    [thread.id, req.user.id]
  );
  res.json({ success: true, markedRead: result.affectedRows });
}));

module.exports = router;
