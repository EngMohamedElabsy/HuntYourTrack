'use strict';
/**
 * Follows, saved items, saved searches (MongoDB payloads) and notifications.
 */
const express = require('express');
const { queryAll, one } = require('../db/mysql');
const { asyncHandler, ApiError, pagination, paged } = require('../lib/http');
const { requireAuth } = require('../middleware/auth');
const { slugify } = require('../lib/shapes');
const { FOLLOW_TYPES, normalizeFollowType, followTargetId, isFollowType } = require('../lib/follows');
const mongo = require('../db/mongo');
const { providerIdFrom: providerIdIn } = require('../lib/provider-lookup');

const router = express.Router();

/* The decision lives in lib/provider-lookup.js, which is pure and unit-tested; this is only the
   query it is handed. `id` is in the list because every other item type is addressed by it, so
   {itemType: 'provider', id: 'coursera'} must mean providerSlug 'coursera' rather than a 404. */
function findProvider(key) {
  return key.column === 'id'
    ? one('SELECT id FROM providers WHERE id = ?', [key.value])
    : one('SELECT id FROM providers WHERE slug = ?', [key.value]);
}

function providerIdFrom(body) {
  return providerIdIn(body, findProvider);
}

router.post('/follows', requireAuth, asyncHandler(async (req, res) => {
  const body = req.body || {};
  /* The same vocabulary lite mode accepts (backend/lib/follows.js): targetType or entityType, and
     `employer` is `company`. A follow that answers 201 in lite must not answer 400 here. */
  const entityType = normalizeFollowType(body);
  if (!isFollowType(entityType)) {
    throw new ApiError(400, `entityType must be ${FOLLOW_TYPES.join(', ')}.`);
  }
  let providerId = null;
  let trackSlug = null;
  if (entityType === 'provider') {
    providerId = await providerIdFrom(body);
    if (!providerId) throw new ApiError(404, 'Provider not found for the supplied id/slug/name.');
  } else if (entityType === 'company') {
    /* A company is not always a provider row: the Hiring Hub follows an employer by name. When no
       provider matches, the follow is still real and is kept under its slug, which is what
       GET /follows joins back to the page (provider_name is null, track_slug carries the name). */
    providerId = await providerIdFrom(body);
    if (!providerId) {
      const slug = slugify(followTargetId(body)).slice(0, 80);
      if (!slug) throw new ApiError(400, 'A company follow needs a name, id or slug.');
      trackSlug = slug;
    }
  } else {
    trackSlug = String(body.trackSlug || body.track || followTargetId(body) || '').trim();
    if (!trackSlug) throw new ApiError(400, 'trackSlug is required to follow a track.');
  }
  const targetKey = `${entityType}:${providerId || 0}:${trackSlug || ''}`;
  await queryAll(
    'INSERT INTO follows (user_id, entity_type, provider_id, track_slug, target_key) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE created_at = created_at',
    [req.user.id, entityType, providerId, trackSlug, targetKey]
  );
  const row = await one('SELECT * FROM follows WHERE user_id = ? AND target_key = ?', [req.user.id, targetKey]);
  await mongo.logEvent('follow.create', { actorId: req.user.id, entityType, providerId, trackSlug });
  res.status(201).json({ success: true, follow: row });
}));

/* People: find another student by name.
 *
 * The question a person actually asks is "where is my friend", and until this route the answer was
 * "know their exact email or nothing". It searches accounts by name and returns a student - never
 * an administrator, and the exclusion is in the WHERE clause, not in a filter here or in the
 * browser. An admin is support; support is not someone people look up, and a rule that lives in a
 * screen is a rule that disappears the next time a screen is written.
 *
 * Three things this route will not do:
 *  - return an email address. A name search that hands back emails is a harvesting tool for anyone
 *    with a student login, and finding a person does not need one.
 *  - return the viewer. A student who types their own name is not a search result; if this ever
 *    looks like a bug, it is not - do not "fix" it by dropping the uuid condition.
 *  - return an administrator, however exactly the name matches.
 */
router.get('/people', requireAuth, asyncHandler(async (req, res) => {
  const term = String(req.query.q || '').trim();
  // one letter is not a search: it is a directory dump with extra steps
  if (term.length < 2) return res.json({ success: true, people: [] });
  const like = '%' + term.replace(/[\\%_]/g, (m) => '\\' + m) + '%';
  const rows = await queryAll(
    `SELECT u.uuid, u.full_name, u.faculty, u.department
       FROM app_users u
      WHERE u.role = 'student'
        AND u.uuid <> ?
        AND u.full_name LIKE ?
      ORDER BY (u.full_name = ?) DESC, (u.full_name LIKE ?) DESC, u.full_name ASC
      LIMIT 10`,
    [req.user.uuid, like, term, term + '%']
  );
  res.json({
    success: true,
    people: rows.map((r) => ({
      id: r.uuid,
      name: r.full_name,
      faculty: r.faculty || '',
      department: r.department || '',
    })),
  });
}));

router.get('/follows', requireAuth, asyncHandler(async (req, res) => {
  const rows = await queryAll(
    `SELECT f.*, p.name AS provider_name, p.slug AS provider_slug, p.logo_url, p.type AS provider_type,
            p.course_count, p.country
       FROM follows f LEFT JOIN providers p ON p.id = f.provider_id
      WHERE f.user_id = ? ORDER BY f.created_at DESC`,
    [req.user.id]
  );
  res.json({ success: true, count: rows.length, follows: rows });
}));

router.delete('/follows/:id', requireAuth, asyncHandler(async (req, res) => {
  const result = await queryAll('DELETE FROM follows WHERE id = ? AND user_id = ?', [Number(req.params.id), req.user.id]);
  if (!result.affectedRows) throw new ApiError(404, 'Follow not found.');
  res.json({ success: true, deleted: Number(req.params.id) });
}));

router.get('/follows/feed', requireAuth, asyncHandler(async (req, res) => {
  const { page, limit, offset } = pagination(req.query);
  const followed = await queryAll(
    'SELECT provider_id FROM follows WHERE user_id = ? AND provider_id IS NOT NULL',
    [req.user.id]
  );
  const ids = followed.map((r) => r.provider_id);
  if (!ids.length) return res.json(paged([], 0, page, limit, 'courses'));
  const placeholders = ids.map(() => '?').join(',');
  const countRow = await one(`SELECT COUNT(*) AS total FROM courses WHERE provider_id IN (${placeholders})`, ids);
  const rows = await queryAll(
    `SELECT c.*, p.slug AS provider_slug FROM courses c JOIN providers p ON p.id = c.provider_id
      WHERE c.provider_id IN (${placeholders}) ORDER BY c.start_date DESC LIMIT ${limit} OFFSET ${offset}`,
    ids
  );
  res.json(paged(rows, countRow.total, page, limit, 'courses'));
}));

router.post('/saves', requireAuth, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const itemType = String(body.itemType || body.type || '').toLowerCase();
  if (!['course', 'internship', 'job', 'provider'].includes(itemType)) {
    throw new ApiError(400, 'itemType must be course, internship, job or provider.');
  }
  const rawId = body.id || body.itemId || body.externalId;
  let column = null;
  let value = null;
  if (itemType === 'course') {
    const row = /^\d+$/.test(String(rawId)) ? await one('SELECT id FROM courses WHERE id = ?', [Number(rawId)]) : await one('SELECT id FROM courses WHERE external_id = ?', [String(rawId)]);
    if (!row) throw new ApiError(404, 'Course not found.');
    column = 'course_id'; value = row.id;
  } else if (itemType === 'internship') {
    const row = /^\d+$/.test(String(rawId)) ? await one('SELECT id FROM internships WHERE id = ?', [Number(rawId)]) : await one('SELECT id FROM internships WHERE external_id = ?', [String(rawId)]);
    if (!row) throw new ApiError(404, 'Internship not found.');
    column = 'internship_id'; value = row.id;
  } else if (itemType === 'job') {
    const row = /^\d+$/.test(String(rawId)) ? await one('SELECT id FROM jobs WHERE id = ?', [Number(rawId)]) : await one('SELECT id FROM jobs WHERE external_id = ?', [String(rawId)]);
    if (!row) throw new ApiError(404, 'Job not found.');
    column = 'job_id'; value = row.id;
  } else {
    const providerId = await providerIdFrom(body);
    if (!providerId) throw new ApiError(404, 'Provider not found.');
    column = 'provider_id'; value = providerId;
  }
  const targetKey = `${itemType}:${column === 'course_id' ? value : 0}:${column === 'internship_id' ? value : 0}:${column === 'job_id' ? value : 0}:${column === 'provider_id' ? value : 0}`;
  await queryAll(
    `INSERT INTO saved_items (user_id, item_type, ${column}, note, target_key) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE note = VALUES(note)`,
    [req.user.id, itemType, value, body.note || null, targetKey]
  );
  const row = await one('SELECT * FROM saved_items WHERE user_id = ? AND target_key = ?', [req.user.id, targetKey]);
  await mongo.logEvent('save.create', { actorId: req.user.id, itemType, id: value });
  res.status(201).json({ success: true, saved: row });
}));

router.get('/saves', requireAuth, asyncHandler(async (req, res) => {
  const where = ['s.user_id = ?'];
  const params = [req.user.id];
  if (req.query.type && req.query.type !== 'all') { where.push('s.item_type = ?'); params.push(req.query.type); }
  const rows = await queryAll(
    `SELECT s.*, c.external_id AS course_external, c.title AS course_title, c.thumbnail_url,
            i.external_id AS internship_external, i.title AS internship_title,
            j.external_id AS job_external, j.title AS job_title, j.company AS job_company,
            p.name AS provider_name, p.slug AS provider_slug
       FROM saved_items s
       LEFT JOIN courses c ON c.id = s.course_id
       LEFT JOIN internships i ON i.id = s.internship_id
       LEFT JOIN jobs j ON j.id = s.job_id
       LEFT JOIN providers p ON p.id = s.provider_id
      WHERE ${where.join(' AND ')}
      ORDER BY s.created_at DESC`,
    params
  );
  res.json({ success: true, count: rows.length, saved: rows });
}));

router.delete('/saves/:id', requireAuth, asyncHandler(async (req, res) => {
  const result = await queryAll('DELETE FROM saved_items WHERE id = ? AND user_id = ?', [Number(req.params.id), req.user.id]);
  if (!result.affectedRows) throw new ApiError(404, 'Saved item not found.');
  res.json({ success: true, deleted: Number(req.params.id) });
}));

// Saved search payloads live in MongoDB: the filter document is the payload.
router.post('/saved-searches', requireAuth, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const { savedSearches } = mongo.collections();
  const doc = {
    userId: req.user.id,
    name: String(body.name || 'Untitled search').slice(0, 120),
    query: String(body.q || body.query || ''),
    filters: body.filters || {},
    resultCount: Number(body.resultCount || 0),
    createdAt: new Date(),
    lastRunAt: new Date(),
  };
  const result = await savedSearches.insertOne(doc);
  res.status(201).json({ success: true, savedSearch: { id: result.insertedId, ...doc } });
}));

router.get('/saved-searches', requireAuth, asyncHandler(async (req, res) => {
  const { savedSearches } = mongo.collections();
  const rows = await savedSearches.find({ userId: req.user.id }).sort({ createdAt: -1 }).limit(50).toArray();
  res.json({ success: true, count: rows.length, savedSearches: rows });
}));

router.get('/notifications', requireAuth, asyncHandler(async (req, res) => {
  const rows = await queryAll(
    'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50',
    [req.user.id]
  );
  res.json({ success: true, count: rows.length, notifications: rows });
}));

router.post('/notifications/read-all', requireAuth, asyncHandler(async (req, res) => {
  const result = await queryAll('UPDATE notifications SET read_at = NOW() WHERE user_id = ? AND read_at IS NULL', [req.user.id]);
  res.json({ success: true, markedRead: result.affectedRows });
}));

module.exports = router;
