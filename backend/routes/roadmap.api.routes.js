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
const { queryAll, one } = require('../db/mysql');
const { asyncHandler, ApiError } = require('../lib/http');
const { MAX_PLAN_DEPTH, depthOf, planTooDeep } = require('../lib/json-depth');
const { requireAuth } = require('../middleware/auth');
const { refuseUnknown } = require('../lib/body-keys');
const { roadmapProgress } = require('../lib/roadmap-progress');
const roadmapSkills = require('../lib/roadmap-skills');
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

function trackOf(value) {
  const track = String(value === undefined || value === null ? '' : value).trim();
  if (!track) throw new ApiError(400, 'track is required.');
  if (track.length > MAX_TRACK) throw new ApiError(400, `track must be ${MAX_TRACK} characters or fewer.`);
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
     Only an absent parameter means latest - ?track= is still the empty track, and still a 400. */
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
    'SELECT id, track, name, payload, created_at, updated_at FROM user_roadmaps WHERE user_id = ? ORDER BY updated_at DESC, id DESC',
    [req.user.id]
  );
  const roadmaps = rows.map((row) => {
    const payload = payloadOf(row.payload);
    const progress = roadmapProgress(payload);
    return {
      projectId: String(row.id),
      name: row.name || '',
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
  const track = trackOf(body.track);
  const roadmap = body.roadmap;
  const projectId = projectIdOf(body.projectId);
  if (!roadmap || typeof roadmap !== 'object') throw new ApiError(400, 'roadmap must be a JSON object.');
  /* before the size check, which stringifies: stringifying a deeply nested payload is what used
     to throw the stack error and answer 500 where a 400 belongs */
  const depth = depthOf(roadmap);
  if (depth > MAX_PLAN_DEPTH) throw new ApiError(400, planTooDeep(depth));
  const serialised = JSON.stringify(roadmap);
  if (Buffer.byteLength(serialised, 'utf8') > MAX_BYTES) {
    throw new ApiError(413, `roadmap must be ${MAX_BYTES / 1024} KB or smaller.`);
  }
  /* The name the plan carries is the project's name, so a save that arrives with one in the
     payload does not leave the row called something else. It is the same field the chip row has
     written since it shipped (`folderName`), read once here rather than in two places. */
  const payloadName = projectNameOrEmpty(roadmap.folderName);
  if (projectId) {
    /* A project the caller names: it must be this account's, and a miss is a 404 rather than a
       quiet write somewhere else. */
    const owned = await one('SELECT id, name, payload FROM user_roadmaps WHERE id = ? AND user_id = ?', [projectId, req.user.id]);
    if (!owned) throw new ApiError(404, 'That project is not on this account.');
    const name = payloadName || owned.name || track;
    await queryAll(
      'UPDATE user_roadmaps SET payload = ?, name = ?, track = ?, saved_at = COALESCE(saved_at, NOW()) WHERE id = ? AND user_id = ?',
      [serialised, name, track, projectId, req.user.id]
    );
    const row = await one('SELECT updated_at FROM user_roadmaps WHERE id = ? AND user_id = ?', [projectId, req.user.id]);
    await awardQuietly({ accountId: req.user.id, projectId, plan: roadmap, previous: payloadOf(owned.payload) });
    return res.json({ success: true, track, projectId: String(projectId), name, updatedAt: row ? isoAt(row.updated_at) : null });
  }
  /* No project named: the newest project on this track, which is the plan every existing caller
     means, and a new row when the account holds none. This is the path server-mode.js and the
     pages that add a course to the roadmap already take, so it has to keep working unchanged. */
  const newest = await one(
    'SELECT id, name, payload FROM user_roadmaps WHERE user_id = ? AND track = ? ORDER BY updated_at DESC, id DESC LIMIT 1',
    [req.user.id, track]
  );
  if (newest) {
    const name = payloadName || newest.name || track;
    await queryAll(
      'UPDATE user_roadmaps SET payload = ?, name = ?, saved_at = COALESCE(saved_at, NOW()) WHERE id = ? AND user_id = ?',
      [serialised, name, newest.id, req.user.id]
    );
    const row = await one('SELECT updated_at FROM user_roadmaps WHERE id = ? AND user_id = ?', [newest.id, req.user.id]);
    await awardQuietly({ accountId: req.user.id, projectId: newest.id, plan: roadmap, previous: payloadOf(newest.payload) });
    return res.json({ success: true, track, projectId: String(newest.id), name, updatedAt: row ? isoAt(row.updated_at) : null });
  }
  const created = await queryAll(
    'INSERT INTO user_roadmaps (user_id, track, name, payload, saved_at) VALUES (?, ?, ?, ?, NOW())',
    [req.user.id, track, payloadName || track, serialised]
  );
  const id = created && created.insertId ? String(created.insertId) : '';
  const row = id ? await one('SELECT updated_at, name FROM user_roadmaps WHERE id = ? AND user_id = ?', [id, req.user.id]) : null;
  /* A plan that arrives with steps already done awards them here too: the first save of a plan a
     student built before this shipped is the same fact as the tenth. */
  if (id) await awardQuietly({ accountId: req.user.id, projectId: id, plan: roadmap, previous: null });
  res.json({ success: true, track, projectId: id, name: row ? row.name : (payloadName || track), updatedAt: row ? isoAt(row.updated_at) : null });
}));

/* A project, saved on purpose. This is the Save under the missing list: the page has been holding
   a draft in the browser until here, and this is the call that puts it in Projects. */
router.post('/roadmap/projects', requireAuth, asyncHandler(async (req, res) => {
  if (!req.is('application/json')) throw new ApiError(415, 'Send the project as application/json.');
  let body;
  try {
    body = refuseUnknown('A project', req.body, ['name', 'track', 'roadmap']);
  } catch (err) {
    throw new ApiError(err.status || 400, err.message);
  }
  const name = projectName(body.name);
  const track = trackOf(body.track);
  const roadmap = body.roadmap;
  if (!roadmap || typeof roadmap !== 'object' || Array.isArray(roadmap)) {
    throw new ApiError(400, 'roadmap must be a JSON object, not a list.');
  }
  const depth = depthOf(roadmap);
  if (depth > MAX_PLAN_DEPTH) throw new ApiError(400, planTooDeep(depth));
  const serialised = JSON.stringify(roadmap);
  if (Buffer.byteLength(serialised, 'utf8') > MAX_BYTES) {
    throw new ApiError(413, `roadmap must be ${MAX_BYTES / 1024} KB or smaller.`);
  }
  const created = await queryAll(
    'INSERT INTO user_roadmaps (user_id, track, name, payload, saved_at) VALUES (?, ?, ?, ?, NOW())',
    [req.user.id, track, name, serialised]
  );
  const id = created && created.insertId ? String(created.insertId) : '';
  const row = id ? await one('SELECT created_at, updated_at FROM user_roadmaps WHERE id = ? AND user_id = ?', [id, req.user.id]) : null;
  if (id) await awardQuietly({ accountId: req.user.id, projectId: id, plan: roadmap, previous: null });
  res.status(201).json({
    success: true,
    project: {
      projectId: id,
      name,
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
    body = refuseUnknown('A project name', req.body, ['name']);
  } catch (err) {
    throw new ApiError(err.status || 400, err.message);
  }
  const name = projectName(body.name);
  const owned = await one('SELECT id FROM user_roadmaps WHERE id = ? AND user_id = ?', [projectId, req.user.id]);
  if (!owned) throw new ApiError(404, 'That project is not on this account.');
  await queryAll('UPDATE user_roadmaps SET name = ? WHERE id = ? AND user_id = ?', [name, projectId, req.user.id]);
  res.json({ success: true, project: { projectId: String(projectId), name } });
}));

/* One project, by its id: what the Projects bar opens. Reading it by id rather than by track is
   the whole point of the id - a track can hold more than one project, and a list that opened
   "the newest plan on this track" would open the wrong one the moment there are two. */
router.get('/roadmap/projects/:id', requireAuth, asyncHandler(async (req, res) => {
  const projectId = projectIdOf(req.params.id);
  if (!projectId) throw new ApiError(400, 'projectId is required.');
  const row = await one(
    'SELECT id, track, name, payload, created_at, updated_at FROM user_roadmaps WHERE id = ? AND user_id = ?',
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
