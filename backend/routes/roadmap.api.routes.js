'use strict';
/**
 * One saved roadmap per account per track.
 *
 *   GET  /roadmap?track=<track>   -> { success, projectId, name, roadmap }  roadmap is null when
 *                                    nothing is stored for that track
 *   GET  /roadmap                 -> the same for the plan saved most recently, named in the body
 *   PUT  /roadmap  { track, roadmap, projectId? }  -> { success, projectId, name }
 *   GET  /roadmaps                -> every saved project, with how much of each is done
 *   POST /roadmap/projects  { name, track, roadmap }  -> { success, project }
 *   PATCH /roadmap/projects/:id  { name }  -> { success, project }
 *
 * A plan is a project. It has a name, it belongs to one account, and it follows one track; a
 * track may hold more than one of them, which is why the row id - not the track - is the
 * identity the page carries back as `projectId`. PUT without a projectId keeps the older
 * behaviour every existing caller already gets: it writes the newest project for that track, and
 * creates one when the account holds none.
 *
 * The single read and the list both answer `progress: { boxes, done, percent }`, from the stored
 * payload by the rule the canvas uses (lib/roadmap-progress.js), so the dashboard tile and the
 * roadmap page print the same fraction of the same plan.
 *
 * The roadmap page draws from the browser's own copy first and saves here as well,
 * so the plan follows the student to another device. Both calls are scoped to the
 * session user: the user id comes from the token, never from the body or the query.
 * The payload is capped so a runaway client cannot post a megabyte into the database.
 */
const express = require('express');
const { queryAll, one, transaction } = require('../db/mysql');
const { asyncHandler, ApiError } = require('../lib/http');
const { MAX_PLAN_DEPTH, depthOf, planTooDeep } = require('../lib/json-depth');
const { requireAuth } = require('../middleware/auth');
const { refuseUnknown } = require('../lib/body-keys');
const { roadmapProgress } = require('../lib/roadmap-progress');
const roadmapSkills = require('../lib/roadmap-skills');
const proof = require('../lib/roadmap-proof');
const { newMediaId, ALLOWED_MIME, MAX_MEDIA_BYTES } = require('../lib/media');
const { isoAt } = require('../lib/timestamps');

const router = express.Router();

const MAX_TRACK = 120;
const MAX_NAME = 80;
const MAX_BYTES = 64 * 1024;

/* The project's name: the one thing a person types, so it is trimmed and bounded and nothing
   else. An empty name is refused rather than defaulted: a project called "" is a row nobody can
   find in the list, and the page asks for the name before it writes anything. */
function projectName(value) {
  const name = String(value === undefined || value === null ? '' : value).trim();
  if (!name) throw new ApiError(400, 'name is required.');
  if (name.length > MAX_NAME) throw new ApiError(400, `name must be ${MAX_NAME} characters or fewer.`);
  return name;
}

/* A folder is a label, and an empty label means "not in a folder" - which is a real answer, so this
   does not refuse an empty string the way a name refuses one. */
function folderOf(value) {
  const folder = String(value === undefined || value === null ? '' : value).trim();
  return folder ? folder.slice(0, MAX_NAME) : '';
}

/* The same field, from a payload that may not carry one: a save is not the place to refuse a
   plan for having no name, so this answers '' and the caller falls back to the name the row
   already has, then to the track. */
function projectNameOrEmpty(value) {
  const name = String(value === undefined || value === null ? '' : value).trim();
  return name ? name.slice(0, MAX_NAME) : '';
}

/* The project id as it arrives: a row id. Refused by shape before it reaches a query, so a
   string of SQL in the path is a 400 and not a parameter to think about. */
function projectIdOf(value) {
  const id = String(value === undefined || value === null ? '' : value).trim();
  if (!id) return null;
  if (!/^[0-9]{1,20}$/.test(id)) throw new ApiError(400, 'projectId must be the id of a project.');
  return id;
}

/* The empty track, in one place. It is a legal STORED state and not a legal REQUEST: a plan a
   student started before choosing a track is a plan, and it is written and kept under the empty
   track - but nothing asks for it by naming the empty string as a parameter. A page that wants that
   plan opens it by project id, and a GET that says ?track= is a client bug, so it is a 400 rather
   than a lookup. Two comments in this file used to read the contract in opposite directions, which
   is how the next person picks the wrong one: the state and the request are separated here. */
function storedTrackOf(value) {
  const track = String(value === undefined || value === null ? '' : value).trim();
  if (!track) return '';
  if (track.length > MAX_TRACK) throw new ApiError(400, `track must be ${MAX_TRACK} characters or fewer.`);
  return track;
}

/* A request that names a track has to name one: ?track= is refused rather than answered. */
function trackOf(value) {
  const track = storedTrackOf(value);
  if (!track) {
    throw new ApiError(400, 'track must name a track. Leave the parameter out to read the newest plan, or open a project by its id.');
  }
  return track;
}

/* The row's write time as a number of milliseconds, beside the DATETIME string.
 *
 * A client comparing "is my copy newer" needs a comparable value, and `updated_at` is not one:
 * "2026-12-12 18:08:38" read with Number() is NaN, which is 0, which makes every stored plan look
 * older than anything a browser holds. The student dashboard read that as "the browser wins" on
 * every load, so it drew its own default ladder instead of the account's plan - and, on a reload,
 * wrote the ladder over the plan. The epoch is answered here, where the row is, so no client has
 * to guess at a date format.
 */
function stampOf(value) {
  /* Read through the same normaliser the ISO answer uses (lib/timestamps.js): the row is UTC, and
     Date.parse of a naked 'YYYY-MM-DD HH:MM:SS' reads LOCAL time, which put this number two hours
     away from the instant the page was told in Cairo. */
  const iso = isoAt(value);
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

// mysql2 hands a JSON column back already parsed; anything else is parsed here so a
// stored payload is never returned as a bare string.
function payloadOf(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch (err) {
    return null;
  }
}

/* The skills a save awards, kept off the save's own answer.
 *
 * The plan is the person's data; the award is derived from it, and a derived step that throws must
 * not turn a stored plan into a 500 the page reads as "your plan was not saved". A failure is
 * logged and the account keeps the rows it had, which is fewer skills rather than a wrong claim.
 * See lib/roadmap-skills.js for the two rules this applies. */
async function awardQuietly({ accountId, projectId, plan, previous }) {
  try {
    return await roadmapSkills.sync({ accountId, projectId, plan, previous });
  } catch (err) {
    console.error('[roadmap] skills award failed:', err && err.message ? err.message : err);
    return null;
  }
}

router.get('/roadmap', requireAuth, asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  /* No ?track= means "whichever track I was last on". A browser that has never opened this account
     has no track to ask about, and the catalogue's first track is not the person's: without this the
     page opened an empty canvas on a track they had never chosen while their plan sat under another.
     Only an absent parameter means latest: an explicitly empty one is refused by trackOf below,
     which is also where the empty track's one comment lives. */
  if (req.query.track === undefined) {
    const latest = await one(
      'SELECT id, track, name, payload, updated_at FROM user_roadmaps WHERE user_id = ? ORDER BY updated_at DESC, id DESC LIMIT 1',
      [req.user.id]
    );
    /* empty is its own answer: a client that cannot tell "nothing saved" from "could not read"
       draws an empty canvas and means it */
    /* updated_at is a DATETIME with no fractional seconds, so two tracks saved in the same second
       tie on it; id is the row's write order and decides that case. It cannot decide a re-save of
       the SAME track - the row is updated in place, so id keeps its first write - and within one
       second only updated_at could, and cannot. Recorded here rather than fixed: a migration to
       DATETIME(3) is not worth it for this filter. */
    if (!latest) {
      return res.json({
        success: true, track: null, projectId: null, name: '', roadmap: null, updatedAt: null, updatedAtMs: null, empty: true,
        progress: roadmapProgress(null),
      });
    }
    const roadmap = payloadOf(latest.payload);
    return res.json({
      success: true,
      track: latest.track,
      projectId: String(latest.id),
      name: latest.name || '',
      roadmap,
      updatedAt: isoAt(latest.updated_at),
      updatedAtMs: stampOf(latest.updated_at),
      empty: false,
      progress: roadmapProgress(roadmap),
    });
  }
  const track = trackOf(req.query.track);
  /* The newest project on that track: a track may hold several now, and the page that asks by
     track is the dashboard tile and the map, which want the plan the student was last in. */
  const row = await one(
    'SELECT id, name, payload, updated_at FROM user_roadmaps WHERE user_id = ? AND track = ? ORDER BY updated_at DESC, id DESC LIMIT 1',
    [req.user.id, track]
  );
  res.set('Cache-Control', 'no-store');
  const roadmap = row ? payloadOf(row.payload) : null;
  res.json({
    success: true,
    track,
    projectId: row ? String(row.id) : null,
    name: row ? (row.name || '') : '',
    roadmap,
    updatedAt: row ? isoAt(row.updated_at) : null,
    updatedAtMs: row ? stampOf(row.updated_at) : null,
    progress: roadmapProgress(roadmap),
  });
}));

/* Every plan this account has saved, newest first, each with how much of it is done.
 *
 * The roadmap page and the dashboard both need the list: the page to draw its track switcher, the
 * dashboard to draw one row per plan. Without this the only read was one track at a time, so a
 * dashboard that wanted to show "3 of 8 done" had to ask once per track it guessed at - and the
 * browser, which cannot see the other rows, answered its own question from local storage.
 *
 * `progress` is the same object the single read answers. `empty` is true for a saved plan with no
 * boxes on it, which is a real state (a student who saved before adding anything) and not an
 * error. The totals block counts what the rows hold; `percent` there is null when no plan has a
 * box, because an average of nothing is not 0%. */
router.get('/roadmaps', requireAuth, asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const rows = await queryAll(
    'SELECT id, track, name, folder, payload, created_at, updated_at FROM user_roadmaps WHERE user_id = ? ORDER BY updated_at DESC, id DESC',
    [req.user.id]
  );
  const roadmaps = rows.map((row) => {
    const payload = payloadOf(row.payload);
    const progress = roadmapProgress(payload);
    return {
      projectId: String(row.id),
      name: row.name || '',
      folder: row.folder || '',
      track: row.track,
      boxes: progress.boxes,
      done: progress.done,
      percent: progress.percent,
      empty: progress.boxes === 0,
      savedAt: isoAt(row.created_at),
      updatedAt: isoAt(row.updated_at),
      updatedAtMs: stampOf(row.updated_at),
    };
  });
  const boxes = roadmaps.reduce((sum, r) => sum + r.boxes, 0);
  const done = roadmaps.reduce((sum, r) => sum + r.done, 0);
  res.json({
    success: true,
    mode: 'mysql',
    count: roadmaps.length,
    roadmaps,
    totals: {
      roadmaps: roadmaps.length,
      boxes,
      done,
      percent: boxes ? Math.round((done * 100) / boxes) : null,
    },
  });
}));

/* The account's skills, with the course and project each came from.
 *
 * This is the only read the profile needs, and there is no route that grants a skill: the award
 * rides on the roadmap save, so a skill is always the answer to "which step, which course". */
router.get('/roadmap/skills', requireAuth, asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const skills = await roadmapSkills.read(req.user.id);
  res.json({ success: true, count: skills.length, skills });
}));

/* The keys this route reads. Everything else used to be dropped in silence: a caller that posted
   { track, plan } got "roadmap must be a JSON object" and no hint that `plan` was the problem, and a
   caller that posted { track, roadmap, steps } had `steps` thrown away without a word. */
const ROADMAP_KEYS = ['track', 'roadmap', 'projectId'];

router.put('/roadmap', requireAuth, asyncHandler(async (req, res) => {
  if (!req.is('application/json')) throw new ApiError(415, 'Send the roadmap as application/json.');
  let body;
  try {
    body = refuseUnknown('A roadmap', req.body, ROADMAP_KEYS);
  } catch (err) {
    throw new ApiError(err.status || 400, err.message);
  }
  const track = storedTrackOf(body.track);
  const roadmap = body.roadmap;
  const projectId = projectIdOf(body.projectId);
  if (!roadmap || typeof roadmap !== 'object') throw new ApiError(400, 'roadmap must be a JSON object.');
  /* before the size check, which stringifies: stringifying a deeply nested payload is what used
     to throw the stack error and answer 500 where a 400 belongs */
  const depth = depthOf(roadmap);
  if (depth > MAX_PLAN_DEPTH) throw new ApiError(400, planTooDeep(depth));
  const payloadName = projectNameOrEmpty(roadmap.folderName);
  // A payload update and removal of its unused pictures are one transaction. Lock the same
  // project row as the upload route so an older save cannot replace a just-uploaded image.
  const saved = await transaction(async (conn) => {
    const [rows] = projectId
      ? await conn.execute('SELECT id, name, payload FROM user_roadmaps WHERE id = ? AND user_id = ? FOR UPDATE', [projectId, req.user.id])
      : await conn.execute('SELECT id, name, payload FROM user_roadmaps WHERE user_id = ? AND track = ? ORDER BY updated_at DESC, id DESC LIMIT 1 FOR UPDATE', [req.user.id, track]);
    const old = rows[0];
    if (projectId && !old) throw new ApiError(404, 'That project is not on this account.');
    const prior = old ? payloadOf(old.payload) : null;
    const plan = { ...roadmap };
    const removed = proof.reconcileProofs(plan, prior);
    const serialised = serialisePlan(plan);
    const name = payloadName || (old && old.name) || track;
    let id;
    if (old) {
      id = old.id;
      await conn.execute('UPDATE user_roadmaps SET payload = ?, name = ?, track = ?, saved_at = COALESCE(saved_at, NOW()) WHERE id = ? AND user_id = ?', [serialised, name, track, id, req.user.id]);
      await deleteProofs(conn, req.user.id, removed);
    } else {
      const [created] = await conn.execute('INSERT INTO user_roadmaps (user_id, track, name, payload, saved_at) VALUES (?, ?, ?, ?, NOW())', [req.user.id, track, name, serialised]);
      id = created.insertId;
    }
    const [written] = await conn.execute('SELECT updated_at FROM user_roadmaps WHERE id = ? AND user_id = ?', [id, req.user.id]);
    return { id: String(id), name, plan, prior, updatedAt: written[0] ? isoAt(written[0].updated_at) : null };
  });
  await awardQuietly({ accountId: req.user.id, projectId: saved.id, plan: saved.plan, previous: saved.prior });
  res.json({ success: true, track, projectId: saved.id, name: saved.name, updatedAt: saved.updatedAt });
}));

function serialisePlan(plan) {
  const serialised = JSON.stringify(plan);
  if (Buffer.byteLength(serialised, 'utf8') > MAX_BYTES) throw new ApiError(413, `roadmap must be ${MAX_BYTES / 1024} KB or smaller.`);
  return serialised;
}

async function deleteProofs(conn, accountId, ids) {
  if (!ids.length) return;
  await conn.execute(`DELETE FROM account_media WHERE account_id = ? AND kind = ? AND id IN (${ids.map(() => '?').join(',')})`, [accountId, proof.KIND, ...ids]);
}

async function lockedProject(conn, accountId, projectId) {
  const [rows] = await conn.execute('SELECT payload FROM user_roadmaps WHERE id = ? AND user_id = ? FOR UPDATE', [projectId, accountId]);
  if (!rows[0]) throw new ApiError(404, 'That project is not on this account.');
  return payloadOf(rows[0].payload);
}

async function updateStepProof(req, res, image) {
  const accountId = req.user.id;
  const projectId = projectIdOf(req.params.id);
  const step = req.params.step;
  const mediaId = image ? newMediaId() : null;
  await transaction(async (conn) => {
    const plan = await lockedProject(conn, accountId, projectId);
    const previous = proof.changeProof(plan, step, mediaId);
    if (image) {
      await conn.execute('INSERT INTO account_media (id, account_id, kind, mime, byte_size, bytes) VALUES (?, ?, ?, ?, ?, ?)', [mediaId, accountId, proof.KIND, image.mime, image.bytes.length, image.bytes]);
    }
    await conn.execute('UPDATE user_roadmaps SET payload = ? WHERE id = ? AND user_id = ?', [serialisePlan(plan), projectId, accountId]);
    if (previous) await deleteProofs(conn, accountId, [previous]);
  });
  res.json({ success: true, mediaId });
}

router.put('/roadmap/projects/:id/proof/:step', requireAuth, express.raw({ type: [...ALLOWED_MIME], limit: MAX_MEDIA_BYTES }),
  asyncHandler(async (req, res) => updateStepProof(req, res, proof.imageFrom(req))));
router.delete('/roadmap/projects/:id/proof/:step', requireAuth, asyncHandler(async (req, res) => updateStepProof(req, res, null)));

router.get('/roadmap/proof/:id', requireAuth, asyncHandler(async (req, res) => {
  const id = req.params.id;
  const row = proof.MEDIA_ID.test(id) && await one('SELECT mime, bytes FROM account_media WHERE id = ? AND account_id = ? AND kind = ?', [id, req.user.id, proof.KIND]);
  if (!row) throw new ApiError(404, 'No such picture.');
  proof.sendProof(res, row.mime, row.bytes);
}));

router.delete('/roadmap/projects/:id', requireAuth, asyncHandler(async (req, res) => {
  const id = projectIdOf(req.params.id);
  await transaction(async (conn) => {
    const plan = await lockedProject(conn, req.user.id, id);
    await deleteProofs(conn, req.user.id, Object.values(proof.proofMap(plan)));
    await conn.execute('DELETE FROM user_roadmaps WHERE id = ? AND user_id = ?', [id, req.user.id]);
  });
  res.json({ success: true, removed: id });
}));

/* A project, saved on purpose. This is the Save under the missing list: the page has been holding
   a draft in the browser until here, and this is the call that puts it in Projects. */
router.post('/roadmap/projects', requireAuth, asyncHandler(async (req, res) => {
  if (!req.is('application/json')) throw new ApiError(415, 'Send the project as application/json.');
  let body;
  try {
    body = refuseUnknown('A project', req.body, ['name', 'track', 'roadmap', 'folder']);
  } catch (err) {
    throw new ApiError(err.status || 400, err.message);
  }
  const name = projectName(body.name);
  const track = storedTrackOf(body.track);
  /* A folder is a label on the row: a roadmap that names one is in it, and a folder exists because
     a roadmap is in it. Nothing is created here but the roadmap. */
  const folder = folderOf(body.folder);
  const roadmap = body.roadmap;
  if (!roadmap || typeof roadmap !== 'object' || Array.isArray(roadmap)) {
    throw new ApiError(400, 'roadmap must be a JSON object, not a list.');
  }
  const depth = depthOf(roadmap);
  if (depth > MAX_PLAN_DEPTH) throw new ApiError(400, planTooDeep(depth));
  proof.reconcileProofs(roadmap, null);
  const serialised = serialisePlan(roadmap);
  const created = await queryAll(
    'INSERT INTO user_roadmaps (user_id, track, name, folder, payload, saved_at) VALUES (?, ?, ?, ?, ?, NOW())',
    [req.user.id, track, name, folder, serialised]
  );
  const id = created && created.insertId ? String(created.insertId) : '';
  const row = id ? await one('SELECT created_at, updated_at FROM user_roadmaps WHERE id = ? AND user_id = ?', [id, req.user.id]) : null;
  if (id) await awardQuietly({ accountId: req.user.id, projectId: id, plan: roadmap, previous: null });
  res.status(201).json({
    success: true,
    project: {
      projectId: id,
      name,
      folder,
      track,
      boxes: roadmapProgress(roadmap).boxes,
      done: roadmapProgress(roadmap).done,
      savedAt: row ? isoAt(row.created_at) : null,
      updatedAt: row ? isoAt(row.updated_at) : null,
    },
  });
}));

/* Renaming a project that is already saved. The canvas renames through the save it already sends
   (the name is in the payload), so this exists for the list itself and for a page that has the id
   and no plan. */
router.patch('/roadmap/projects/:id', requireAuth, asyncHandler(async (req, res) => {
  if (!req.is('application/json')) throw new ApiError(415, 'Send the name as application/json.');
  const projectId = projectIdOf(req.params.id);
  if (!projectId) throw new ApiError(400, 'projectId is required.');
  let body;
  try {
    body = refuseUnknown('A project name', req.body, ['name', 'folder']);
  } catch (err) {
    throw new ApiError(err.status || 400, err.message);
  }
  const wantsFolder = Object.prototype.hasOwnProperty.call(body, 'folder');
  const name = Object.prototype.hasOwnProperty.call(body, 'name') ? projectName(body.name) : '';
  if (!name && !wantsFolder) throw new ApiError(400, 'name or folder is required.');
  const owned = await one('SELECT id, name, folder FROM user_roadmaps WHERE id = ? AND user_id = ?', [projectId, req.user.id]);
  if (!owned) throw new ApiError(404, 'That project is not on this account.');
  /* Moving a roadmap into a folder, or out of one with an empty string: the row keeps its name and
     its plan, and the folder it lands in exists because this row is in it. */
  const folder = wantsFolder ? folderOf(body.folder) : (owned.folder || '');
  const nextName = name || owned.name || '';
  await queryAll('UPDATE user_roadmaps SET name = ?, folder = ? WHERE id = ? AND user_id = ?',
    [nextName, folder, projectId, req.user.id]);
  res.json({ success: true, project: { projectId: String(projectId), name: nextName, folder } });
}));

/* One project, by its id: what the Projects bar opens. Reading it by id rather than by track is
   the whole point of the id - a track can hold more than one project, and a list that opened
   "the newest plan on this track" would open the wrong one the moment there are two. */
router.get('/roadmap/projects/:id', requireAuth, asyncHandler(async (req, res) => {
  const projectId = projectIdOf(req.params.id);
  if (!projectId) throw new ApiError(400, 'projectId is required.');
  const row = await one(
    'SELECT id, track, name, folder, payload, created_at, updated_at FROM user_roadmaps WHERE id = ? AND user_id = ?',
    [projectId, req.user.id]
  );
  if (!row) throw new ApiError(404, 'That project is not on this account.');
  const roadmap = payloadOf(row.payload);
  res.set('Cache-Control', 'no-store');
  res.json({
    success: true,
    project: {
      projectId: String(row.id),
      name: row.name || row.track,
      /* The folder the row sits in, so the page that opened one project by id can say which
         folder it is in without asking for the whole list. Empty means not in a folder. */
      folder: row.folder || '',
      track: row.track,
      roadmap,
      savedAt: isoAt(row.created_at),
      updatedAt: isoAt(row.updated_at),
      progress: roadmapProgress(roadmap),
    },
  });
}));

module.exports = router;
module.exports.ROADMAP_KEYS = ROADMAP_KEYS;
