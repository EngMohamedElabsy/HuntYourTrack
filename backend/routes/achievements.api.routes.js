'use strict';
/**
 * Achievements and certificates, on the account.
 *
 * The table has existed since 039_student_achievements.sql; nothing read it. So the form on the
 * student page posted to a route that was not there, took the 404, and left the student looking
 * at an unchanged screen. These three routes are the missing half: the same rows, the same
 * account scoping and the same JSON shape the lite backend answers with, so a row written here
 * is the row the achievements list and the shared profile read back.
 *
 * What the server records is the evidence, not a verdict. It never decides that a line is true:
 * a kept file or an issuer link is evidence, a line typed by hand is a claim, and the page says
 * which is which from what is stored here.
 */
const crypto = require('crypto');
const express = require('express');
const { queryAll, one, query } = require('../db/mysql');
const { asyncHandler, ApiError } = require('../lib/http');
const { requireAuth } = require('../middleware/auth');
const { isoAt } = require('../lib/timestamps');
const { evidenceOf } = require('../lib/evidence');
const { parseEvidenceDataUrl, storeMedia, deleteMedia, mediaUrl, readMedia, MAX_MEDIA_BYTES } = require('../lib/media');

const router = express.Router();

const TITLE_MAX = 120;
const ISSUER_MAX = 80;
const LINK_MAX = 500;
const FILE_NAME_MAX = 140;
const FILE_CHARS_MAX = 420000; // about 315 KB of bytes once base64 is expanded
/* An image does not go in this row: it goes to account_media (058), the store the account photo
   already uses, and the row keeps the id. The cap is that store's own (backend/lib/media.js). */
const STORED_MIME = /^data:(image\/(png|jpe?g|webp)|application\/pdf|text\/plain);base64,/i;

/* The row the page draws. Same keys as the lite backend answers with, including the file block,
   so the achievements page does not need to know which backend it is talking to. */
function achievementOut(row) {
  return {
    id: row.id,
    title: row.title,
    issuer: row.issuer || '',
    profile_kind: row.profile_kind || null,
    finished: row.finished || '',
    completed_on: row.completed_on ? String(row.completed_on).slice(0, 10) : '',
    started_on: row.started_on ? String(row.started_on).slice(0, 10) : '',
    ended_on: row.ended_on ? String(row.ended_on).slice(0, 10) : '',
    hours: row.hours === null || row.hours === undefined ? null : Number(row.hours),
    repo_url: row.repo_url || '',
    linkedin_url: row.linkedin_url || '',
    evidence_type: row.evidence_type || 'none',
    evidence_url: row.evidence_url || '',
    file: row.file_name
      ? {
          name: row.file_name,
          type: row.file_type || '',
          size: Number(row.file_size) || 0,
          kept: !!(row.file_data || row.evidence_media_id),
          /* An image lives in account_media and this row carries its id (059): the page gets an
             address it can put in an <img>, not the bytes in every read. A file that is not an
             image - or one kept before 059 - is still the data URL this row always held. */
          url: row.evidence_media_id ? mediaUrl(row.evidence_media_id) : '',
          data: row.evidence_media_id ? '' : (row.file_data || ''),
        }
      : null,
    /* an instant, like every other timestamp the student's reads answer (lib/timestamps.js) */
    created_at: isoAt(row.created_at),
    /* Whether the record holds evidence, and whether its link is an issuer's own page - decided on
       the server (backend/lib/evidence.js) so a page reads the answer instead of matching URL
       shapes itself. The page's own rule and the badge's rule were two rules for one word. */
    evidence: evidenceOf({
      evidenceType: row.evidence_type,
      evidenceUrl: row.evidence_url,
      fileName: row.file_name,
    }),
  };
}

/* A date the reader chose, or nothing. Never today's date and never a guess: an empty answer is
   an honest one here, and a row that predates these columns carries NULL in all of them. */
function cleanDate(value, label) {
  if (value === undefined) return undefined;
  const raw = String(value || '').trim();
  if (!raw) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(raw))) {
    throw new ApiError(400, label + ' has to be a real date, written as YYYY-MM-DD.');
  }
  return raw;
}

/* A GitHub repository address, and nothing that merely looks like one. The host and the two path
   segments are what make it a repository; a profile page, a gist or a random github.com link is not
   one, and storing it as "the repo" would tell a reader something the row cannot back. */
function cleanRepoUrl(value) {
  if (value === undefined) return undefined;
  const raw = String(value || '').trim().slice(0, 300);
  if (!raw) return null;
  let url;
  try { url = new URL(raw); } catch (err) { throw new ApiError(400, 'A repository address has to be a full https://github.com/... address.'); }
  const parts = url.pathname.split('/').filter(Boolean);
  if (url.protocol !== 'https:' || !/^(www\.)?github\.com$/i.test(url.hostname) || parts.length < 2) {
    throw new ApiError(400, 'A repository address has to be a full https://github.com/owner/repository address.');
  }
  return 'https://github.com/' + parts[0] + '/' + parts[1].replace(/\.git$/i, '');
}

/* A LinkedIn post. Profiles, feeds and share links are not posts, so they are refused rather than
   stored as though the student had written something. */
function cleanLinkedInUrl(value) {
  if (value === undefined) return undefined;
  const raw = String(value || '').trim().slice(0, 300);
  if (!raw) return null;
  let url;
  try { url = new URL(raw); } catch (err) { throw new ApiError(400, 'A post address has to be a full https://www.linkedin.com/... address.'); }
  const path = url.pathname.replace(/\/+$/, '');
  const isPost = /^\/(posts|pulse|feed\/update)\//i.test(path);
  if (url.protocol !== 'https:' || !/^(www\.)?linkedin\.com$/i.test(url.hostname) || !isPost) {
    throw new ApiError(400, 'A LinkedIn address has to be a post, like https://www.linkedin.com/posts/... .');
  }
  return 'https://www.linkedin.com' + path;
}

/* Hours are what the student says they spent, not what the catalogue says the course takes. */
function cleanHours(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 100000) {
    throw new ApiError(400, 'Hours has to be a number of hours, or left empty.');
  }
  return Math.round(n * 10) / 10;
}

/* One id, never derived from the account or the title: the id travels in a delete path, so it
   must not carry anything about the person who owns it. */
function newId() {
  return 'ach-' + crypto.randomBytes(12).toString('hex');
}

/* The account's own record, and the public slice of it.
 *
 * These were two buckets, and the parameter chose between them: with no parameter the read returned
 * the rows whose profile_kind was NULL, and `?profile=1` returned the rest. Each surface read one of
 * them, so an item added on the Achievements card was invisible on the profile page and an item
 * added on the profile page was invisible on the card. Measured on one account: 9 rows in one
 * bucket, 2 in the other, and the Overview showed neither.
 *
 * The meaning is now the one the column always had. profile_kind says whether an item is on the
 * public profile; it does not decide what the student may see of their own work. So:
 *   GET /achievements              -> the account's whole record (the student's own view)
 *   GET /achievements?profile=1    -> public only (what a visitor's link may show)
 * The public boundary does not move: the visitor path is the only caller of ?profile=1. */
router.get('/achievements', requireAuth, asyncHandler(async (req, res) => {
  const publicOnly = req.query.profile === '1' || req.query.profile === 'public';
  const rows = await queryAll(
    'SELECT id, title, issuer, finished, completed_on, started_on, ended_on, hours, repo_url, linkedin_url, profile_kind, evidence_type, evidence_url, evidence_media_id, file_name, file_type, file_size, file_data, created_at '
      + 'FROM student_achievements WHERE account_id = ?'
      + (publicOnly ? ' AND profile_kind IS NOT NULL' : '')
      + ' ORDER BY created_at DESC, id DESC',
    [req.user.id]
  );
  res.json({ success: true, mode: 'mysql', scope: publicOnly ? 'public' : 'all', count: rows.length, achievements: rows.map(achievementOut) });
}));

router.post('/achievements', requireAuth, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const title = String(body.title || '').trim().slice(0, TITLE_MAX);
  if (!title) throw new ApiError(400, 'An achievement needs a title.');
  const issuer = String(body.issuer || '').trim().slice(0, ISSUER_MAX);
  const kind = body.profile_kind;
  if (kind != null && kind !== 'achievement' && kind !== 'certificate') {
    throw new ApiError(400, 'A profile item must be an achievement or a certificate.');
  }
  const dateFormat = kind ? /^\d{4}(-\d{2})?$/ : /^\d{4}-\d{2}$/;
  const finished = dateFormat.test(String(body.finished || '')) ? String(body.finished) : '';
  const link = String(body.link || body.evidence_url || '').trim().slice(0, LINK_MAX);
  if (link && !/^https:\/\/[^\s]+$/i.test(link)) {
    throw new ApiError(400, 'A verification link has to start with https://.');
  }
  /* The dates and the hours the reader chose, or nothing. Absent stays absent. */
  const completedOn = cleanDate(body.completed_on, 'The completion date');
  const startedOn = cleanDate(body.started_on, 'The start date');
  const endedOn = cleanDate(body.ended_on, 'The end date');
  const hours = cleanHours(body.hours);
  const repoUrl = cleanRepoUrl(body.repo_url);
  const linkedinUrl = cleanLinkedInUrl(body.linkedin_url);

  const file = body.file && typeof body.file === 'object' ? body.file : null;
  let fileRecord = null;
  let mediaId = null;
  if (file && file.name) {
    const data = typeof file.data === 'string' ? file.data : '';
    if (data && STORED_MIME.test(data)) {
      /* A certificate is a picture or a document, and both are kept once in account_media (up to
         that store's own 2 MB) with the row holding the id - so the bytes are not in every read of
         the rows, and the same address serves the owner and the page a link opens. */
      const stored = parseEvidenceDataUrl(data, 'achievement');
      if (!stored) {
        throw new ApiError(413, 'That file is too large to keep on the account. Keep a PDF, a text file or an image under '
          + Math.round(MAX_MEDIA_BYTES / (1024 * 1024)) + ' MB.');
      }
      mediaId = await storeMedia({ accountId: req.user.id, kind: 'achievement', mime: stored.mime, bytes: stored.bytes });
      fileRecord = {
        file_name: String(file.name).slice(0, FILE_NAME_MAX),
        file_type: stored.mime,
        file_size: stored.bytes.length,
        file_data: null,
      };
    } else {
      if (data && data.length > FILE_CHARS_MAX) {
        throw new ApiError(413, 'That certificate is too large to keep on the account. Use an image under 2 MB, or a file under 300 KB.');
      }
      if (data && !/^data:[a-z0-9.+-]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i.test(data)) {
        throw new ApiError(400, 'The certificate has to arrive as a base64 data URL.');
      }
      fileRecord = {
        file_name: String(file.name).slice(0, FILE_NAME_MAX),
        file_type: String(file.type || '').slice(0, 80),
        file_size: Number(file.size) || 0,
        file_data: data || '',
      };
    }
  }

  const id = newId();
  const evidenceType = fileRecord && (fileRecord.file_data || mediaId) ? 'file' : (link ? 'link' : 'none');
  await query(
    'INSERT INTO student_achievements '
      + '(id, account_id, title, issuer, finished, profile_kind, evidence_type, evidence_url, evidence_media_id, file_name, file_type, file_size, file_data, '
      + 'completed_on, started_on, ended_on, hours, repo_url, linkedin_url) '
      + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      id,
      req.user.id,
      title,
      issuer || null,
      finished || null,
      kind || null,
      evidenceType,
      link || null,
      mediaId,
      fileRecord ? fileRecord.file_name : null,
      fileRecord ? fileRecord.file_type : null,
      fileRecord ? fileRecord.file_size : null,
      fileRecord ? fileRecord.file_data : null,
      completedOn === undefined ? null : completedOn,
      startedOn === undefined ? null : startedOn,
      endedOn === undefined ? null : endedOn,
      hours === undefined ? null : hours,
      repoUrl === undefined ? null : repoUrl,
      linkedinUrl === undefined ? null : linkedinUrl,
    ]
  );

  /* Read the row back rather than echoing the request: what the page shows next is what the
     table holds, including the server's own created_at. */
  const row = await one(
    'SELECT id, title, issuer, finished, completed_on, started_on, ended_on, hours, repo_url, linkedin_url, profile_kind, evidence_type, evidence_url, evidence_media_id, file_name, file_type, file_size, file_data, created_at '
      + 'FROM student_achievements WHERE id = ? AND account_id = ?',
    [id, req.user.id]
  );
  res.status(201).json({ success: true, mode: 'mysql', achievement: achievementOut(row) });
}));

/* Changing a row that is already saved.
 *
 * Add and remove existed; nothing let a student correct a title they had typed wrong, add the link
 * they found later, or take an item off their public profile without deleting it. This is the same
 * validation as the create path, applied to the fields that are present: a PATCH that sends one
 * field changes one field, and a body with nothing in it is refused rather than answered with a
 * 200 that changed nothing. */
router.patch('/achievements/:id', requireAuth, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const sets = [];
  const args = [];
  if (body.title !== undefined) {
    const title = String(body.title || '').trim().slice(0, TITLE_MAX);
    if (!title) throw new ApiError(400, 'An achievement needs a title.');
    sets.push('title = ?');
    args.push(title);
  }
  if (body.issuer !== undefined) {
    sets.push('issuer = ?');
    args.push(String(body.issuer || '').trim().slice(0, ISSUER_MAX) || null);
  }
  if (body.finished !== undefined) {
    const raw = String(body.finished || '').trim();
    const wanted = body.profile_kind === undefined ? /^\d{4}(-\d{2})?$/ : /^\d{4}(-\d{2})?$/;
    sets.push('finished = ?');
    args.push(wanted.test(raw) ? raw : null);
  }
  if (body.link !== undefined) {
    const link = String(body.link || '').trim().slice(0, LINK_MAX);
    if (link && !/^https:\/\/[^\s]+$/i.test(link)) throw new ApiError(400, 'A verification link has to start with https://.');
    sets.push('evidence_url = ?');
    args.push(link || null);
    /* A row with no file and no link has no evidence, and saying 'file' about it would be a claim
       the row cannot back. A row that keeps its file keeps its evidence type. */
    sets.push('evidence_type = CASE WHEN evidence_type = ? THEN ? ELSE ? END');
    args.push('file', 'file', link ? 'link' : 'none');
  }
  if (body.profile_kind !== undefined) {
    const kind = body.profile_kind;
    if (kind !== null && kind !== '' && kind !== 'achievement' && kind !== 'certificate') {
      throw new ApiError(400, 'A profile item must be an achievement or a certificate.');
    }
    sets.push('profile_kind = ?');
    args.push(kind || null);
  }
  for (const [field, label] of [['completed_on', 'The completion date'], ['started_on', 'The start date'], ['ended_on', 'The end date']]) {
    if (body[field] === undefined) continue;
    sets.push(field + ' = ?');
    args.push(cleanDate(body[field], label));
  }
  if (body.hours !== undefined) {
    sets.push('hours = ?');
    args.push(cleanHours(body.hours));
  }
  if (body.repo_url !== undefined) {
    sets.push('repo_url = ?');
    args.push(cleanRepoUrl(body.repo_url));
  }
  if (body.linkedin_url !== undefined) {
    sets.push('linkedin_url = ?');
    args.push(cleanLinkedInUrl(body.linkedin_url));
  }
  if (!sets.length) throw new ApiError(400, 'Nothing to change: send a title, issuer, date, hours, link or kind.');
  args.push(String(req.params.id), req.user.id);
  const out = await query(
    'UPDATE student_achievements SET ' + sets.join(', ') + ' WHERE id = ? AND account_id = ?',
    args
  );
  if (!out || !out.affectedRows) throw new ApiError(404, 'No achievement of yours has that id.');
  const row = await one(
    'SELECT id, title, issuer, finished, completed_on, started_on, ended_on, hours, repo_url, linkedin_url, profile_kind, evidence_type, evidence_url, evidence_media_id, file_name, file_type, file_size, file_data, created_at '
      + 'FROM student_achievements WHERE id = ? AND account_id = ?',
    [String(req.params.id), req.user.id]
  );
  res.json({ success: true, mode: 'mysql', achievement: achievementOut(row) });
}));

/* The file itself, for the account that owns it.
 *
 * An <img> cannot send an Authorization header, so the page cannot point one at this route; it
 * fetches the bytes with the session it already has and draws the blob. That is what lets the
 * public address be published-only without taking a student's own unpublished certificate away
 * from them. */
router.get('/achievements/:id/file', requireAuth, asyncHandler(async (req, res) => {
  const row = await one(
    'SELECT evidence_media_id, file_data, file_type, file_name FROM student_achievements WHERE id = ? AND account_id = ?',
    [String(req.params.id), req.user.id]
  );
  if (!row) throw new ApiError(404, 'No achievement of yours has that id.');
  if (row.evidence_media_id) {
    const media = await readMedia(row.evidence_media_id);
    if (!media) throw new ApiError(404, 'That file is no longer on the account.');
    res.set('Content-Type', media.mime);
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Cache-Control', 'private, max-age=60');
    return res.send(media.bytes);
  }
  const data = String(row.file_data || '');
  const match = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,(.+)$/i.exec(data);
  if (!match) throw new ApiError(404, 'That row has no file on the account.');
  res.set('Content-Type', row.file_type || match[1]);
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Cache-Control', 'private, max-age=60');
  res.send(Buffer.from(match[2], 'base64'));
}));

router.delete('/achievements/:id', requireAuth, asyncHandler(async (req, res) => {
  /* Scoped to the account, so another account's id answers exactly like an id that never
     existed. The achievements page removes a row by this route, and a 404 here is the answer
     "not yours", not a hint that it exists. */
  const held = await one('SELECT evidence_media_id FROM student_achievements WHERE id = ? AND account_id = ?', [
    String(req.params.id),
    req.user.id,
  ]);
  if (!held) throw new ApiError(404, 'No achievement of yours has that id.');
  await query('DELETE FROM student_achievements WHERE id = ? AND account_id = ?', [
    String(req.params.id),
    req.user.id,
  ]);
  /* The picture went with the row that pointed at it. Left behind it would be an image nothing
     lists, still served at its URL. */
  if (held.evidence_media_id) await deleteMedia(held.evidence_media_id);
  res.json({ success: true, mode: 'mysql', removed: req.params.id });
}));

module.exports = router;
