'use strict';
/**
 * The skills a finished step earns, and the one thing the server may read the ladder for.
 *
 * Item 4 of the roadmap brief: a step a student marks done on his own board becomes the skills and
 * capabilities the course behind it teaches, stored on the account and shown on the profile. This
 * file owns the two rules that make that a record rather than a label:
 *
 * 1. A skill comes from `course_skills` for a course, never from the payload. The plan says which
 *    steps are done and which course satisfies each one; the skills are the catalogue's answer for
 *    that course, the same rows `GET /completions/skills` reads for a verified completion. Two
 *    labels on the profile - "verified" and "from your roadmap" - and one catalogue behind both.
 *
 * 2. The pair the plan claims is checked for membership. A step id in this project is
 *    `step:<ladder>:<layer>:<node>`, and the ladder file lists the courses under each node. A
 *    course id is honoured only when it appears under that step's own node. This is the whole of
 *    what the server does with the ladder: it answers "is this course listed under this step?"
 *    and nothing else. It never seeds a plan, expands a layer, orders steps, decides what a plan
 *    should contain, or writes a ladder back. The seeding rule stays in the client, in one place,
 *    and is not re-derived here in a second language.
 *
 * Why membership rather than "the course exists": a client that named any course it liked could
 * award itself the skills of a course that was never in that step, and the award would be a word
 * somebody typed by another route. Why not "the first course the ladder lists": 179 of the 403
 * step nodes list two courses, and nothing in the plan says which one the student opened. The
 * client carries the course he named for the step; a step he has not named earns nothing, and the
 * board says so on the box rather than naming a course he may never have seen.
 *
 * The diff is against what the account already held, so the award follows the board rather than
 * the save: a step that turned done writes its course's skills, a step that turned undone removes
 * exactly the rows that step wrote, and a step whose named course changed drops the old course's
 * rows and writes the new one's. Rows are unique on (account, skill, step), so re-marking a step
 * done cannot duplicate a skill and un-done then done again keeps the first award date.
 */
const fs = require('fs');
const path = require('path');
const env = require('../config/env');

/* The database is read through a lazy require: this module is also loaded in lite mode, where
   there is no pool to make and no schema to read, and the ladder helpers below (membership, the
   comparison spelling, the claims a plan makes) are the same in both modes. */
function queryAll(sql, params) {
  return require('../db/mysql').queryAll(sql, params);
}

const LADDERS_FILE = path.join(env.dataDir, 'track-ladders.json');

let cachedTracks = null;

/** The ladder file's tracks. A missing or broken file is no steps, not a crash: a save still
    stores the plan, and the award simply has nothing it can honour. */
function tracks() {
  if (cachedTracks) return cachedTracks;
  let out = [];
  try {
    const parsed = JSON.parse(fs.readFileSync(LADDERS_FILE, 'utf8'));
    out = Array.isArray(parsed && parsed.tracks) ? parsed.tracks : [];
  } catch (err) {
    out = [];
  }
  cachedTracks = out;
  return cachedTracks;
}

let cachedIndex = null;

/** `step:<ladder>:<layer>:<node>` -> the course ids the ladder lists under that node.
 *
 * Built the way the client builds the same ids (frontend/js/roadmap-graph.js stepBoxes): node i of
 * a layer is `i + 1`, and a node with no name is not a step, so it gets no box and no id. A ladder
 * written before nodes existed names its layer only, and it carries no course list of its own, so
 * it contributes no entry and nothing under it can be honoured - which is the honest answer: that
 * box is the whole layer, not a step with a course behind it. */
function stepIndex() {
  if (cachedIndex) return cachedIndex;
  const index = new Map();
  for (const track of tracks()) {
    const trackId = String((track && track.id) || '').trim();
    if (!trackId) continue;
    const layers = Array.isArray(track && track.layers) ? track.layers : [];
    for (const layer of layers) {
      const n = Number(layer && layer.n) || 1;
      const nodes = Array.isArray(layer && layer.nodes) ? layer.nodes : null;
      if (!nodes) continue;
      nodes.forEach((node, i) => {
        if (!node || !String(node.name || '').trim()) return;
        const courses = Array.isArray(node.courses) ? node.courses : [];
        index.set(`step:${trackId}:${n}:${i + 1}`, new Set(courses.map((id) => String(id))));
      });
    }
  }
  cachedIndex = index;
  return cachedIndex;
}

/** Whether the ladder lists this course under this step's own node. Membership, and only that. */
function courseInStep(stepId, courseId) {
  const set = stepIndex().get(String(stepId === undefined || stepId === null ? '' : stepId));
  if (!set) return false;
  return set.has(String(courseId === undefined || courseId === null ? '' : courseId));
}

/** The comparison spelling of a skill: lowercased, runs of whitespace collapsed. The same rule as
    frontend/js/course-skills.js key(), so "Data  Analysis" and "data analysis" are one skill here
    and one pill there. The stored `skill` keeps the catalogue's own spelling for the page. */
function skillKey(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** The done set of a stored or incoming plan. Anything that is not an object is no steps done,
    which is what a plan nobody has marked is. */
function doneOf(plan) {
  const done = plan && typeof plan === 'object' ? plan.done : null;
  return done && typeof done === 'object' && !Array.isArray(done) ? done : {};
}

/** The step -> course claims a plan makes that the ladder honours.
 *
 * A claim only counts for a step the plan says is done: a course named on a step nobody finished
 * is not an award. The map is the client's `stepCourses`, and a claim that fails membership is
 * dropped in silence here rather than refused - a save is not the place to fail a plan over a
 * course id, and the effect of a lie is that the step earns nothing. */
function claimsOf(plan) {
  const claims = plan && typeof plan === 'object' && plan.stepCourses && typeof plan.stepCourses === 'object'
    ? plan.stepCourses : {};
  const done = doneOf(plan);
  const out = new Map();
  for (const stepId of Object.keys(done)) {
    const courseId = claims[stepId];
    if (!courseId) continue;
    if (!courseInStep(stepId, courseId)) continue;
    out.set(String(stepId), String(courseId));
  }
  return out;
}

/** The skills each of these courses teaches, keyed by the course's external id.
 *
 * `course_skills.course_id` is the numeric key while the plan and the catalogue speak external
 * ids, and the two columns sit in different collations on this schema, so the course is resolved
 * first and the skills read from its id - the same two-step read GET /completions/skills makes. */
async function skillsByCourse(courseIds) {
  const ids = [...new Set(courseIds.map((id) => String(id || '')).filter(Boolean))];
  const out = new Map();
  if (!ids.length) return out;
  const rows = await queryAll(
    `SELECT c.external_id, cs.skill
       FROM courses c LEFT JOIN course_skills cs ON cs.course_id = c.id
      WHERE c.external_id IN (${ids.map(() => '?').join(',')})
      ORDER BY c.external_id, cs.skill`,
    ids
  );
  for (const row of rows) {
    const id = String(row.external_id);
    if (!out.has(id)) out.set(id, []);
    const skill = String(row.skill || '').trim();
    if (skill) out.get(id).push(skill);
  }
  return out;
}

/** Write the award the plan now holds, and remove what it no longer holds.
 *
 * `previous` is the payload the account held before this save, so the diff is against the board
 * the student actually had rather than against nothing. Called after the plan is stored: the plan
 * is the person's data and the award is derived from it, so a failure here never fails the save.
 * Returns what changed, for the caller's log. */
async function sync({ accountId, projectId, plan, previous }) {
  const done = doneOf(plan);
  const claims = claimsOf(plan);
  const previousDone = doneOf(previous);
  const previousClaims = claimsOf(previous);

  /* Steps to clear outright: no longer done, or done with no course the ladder honours (he
     reopened it, or he marked it and has not named a course yet). */
  const clear = [];
  for (const stepId of Object.keys(previousDone)) {
    if (!Object.prototype.hasOwnProperty.call(done, stepId)) clear.push(stepId);
  }
  for (const stepId of Object.keys(done)) {
    if (!claims.has(stepId)) clear.push(stepId);
  }

  /* Steps to write: newly done, or the course he named for a done step changed. A step that was
     already done with the same course writes nothing, so a save of an unchanged plan is no writes
     at all and cannot move an award date. */
  const write = new Map();
  for (const [stepId, courseId] of claims) {
    const wasDone = Object.prototype.hasOwnProperty.call(previousDone, stepId);
    const wasCourse = previousClaims.get(stepId);
    if (!wasDone || wasCourse !== courseId) write.set(stepId, courseId);
  }

  const removed = new Set(clear);
  const skills = await skillsByCourse([...write.values()]);
  let awarded = 0;

  for (const stepId of removed) {
    await queryAll('DELETE FROM student_skills WHERE account_id = ? AND source_step = ?', [accountId, stepId]);
  }

  for (const [stepId, courseId] of write) {
    /* The old course's rows for this step go first: he changed which course he did, so the skills
       the previous one taught are not his by that step any more. Rows of the course he now names
       survive, which is what keeps their first award date. */
    await queryAll(
      'DELETE FROM student_skills WHERE account_id = ? AND source_step = ? AND (source_course_id IS NULL OR source_course_id <> ?)',
      [accountId, stepId, courseId]
    );
    const taught = skills.get(courseId) || [];
    const rows = [];
    const seen = new Set();
    for (const skill of taught) {
      const key = skillKey(skill);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      rows.push([accountId, skill, key, projectId === null || projectId === undefined ? null : String(projectId), stepId, courseId]);
    }
    if (!rows.length) continue;
    await queryAll(
      `INSERT IGNORE INTO student_skills
         (account_id, skill, skill_key, source_project_id, source_step, source_course_id)
       VALUES ${rows.map(() => '(?, ?, ?, ?, ?, ?)').join(', ')}`,
      rows.flat()
    );
    awarded += rows.length;
  }

  return { awarded, cleared: removed.size, named: claims.size };
}

/** The account's skills, newest first, with the course and project each one came from.
 *
 * The row carries ids because those are what it holds; the names are read beside them so the page
 * never has to guess at a title, and a course or project that has gone says so rather than
 * printing an id at a reader. */
async function read(accountId) {
  const rows = await queryAll(
    `SELECT skill, skill_key, source_step, source_project_id, source_course_id, awarded_at, audience
       FROM student_skills WHERE account_id = ?
      ORDER BY awarded_at DESC, id DESC`,
    [accountId]
  );
  if (!rows.length) return [];

  const courseIds = [...new Set(rows.map((r) => String(r.source_course_id || '')).filter(Boolean))];
  const courses = new Map();
  if (courseIds.length) {
    const found = await queryAll(
      `SELECT external_id, title, provider_name FROM courses
        WHERE external_id IN (${courseIds.map(() => '?').join(',')})`,
      courseIds
    );
    /* The column is provider_name (001_schema.sql). This read asked for `provider` until the
       database suite ran it: the lite stack builds the same answer from the shipped catalogue and
       never touches this SQL, so the miss was invisible on every local proof and would have thrown
       on the first full-stack read of GET /roadmap/skills. */
    for (const row of found) courses.set(String(row.external_id), { title: row.title || '', provider: row.provider_name || '' });
  }

  const projectIds = [...new Set(rows.map((r) => String(r.source_project_id || '')).filter(Boolean))];
  const projects = new Map();
  if (projectIds.length) {
    const found = await queryAll(
      `SELECT id, name FROM user_roadmaps
        WHERE user_id = ? AND id IN (${projectIds.map(() => '?').join(',')})`,
      [accountId, ...projectIds]
    );
    for (const row of found) projects.set(String(row.id), row.name || '');
  }

  return rows.map((row) => {
    const courseId = row.source_course_id ? String(row.source_course_id) : '';
    const course = courseId ? courses.get(courseId) || null : null;
    const projectId = row.source_project_id ? String(row.source_project_id) : '';
    return {
      skill: row.skill,
      skillKey: row.skill_key,
      step: row.source_step,
      projectId: projectId || null,
      projectName: projectId ? projects.get(projectId) || null : null,
      courseId: courseId || null,
      courseTitle: course ? course.title : null,
      provider: course ? course.provider : null,
      awardedAt: row.awarded_at || null,
      audience: row.audience || 'everyone',
    };
  });
}

/** The skills another reader may see for one account, by the account's public id.
 *
 * Two rules, and both of them are this function's, because this is the only read a page makes:
 *
 *   1. The account has to have a live publication. Skills follow the profile switch: an account
 *      that never switched its profile on is answered nothing here, whatever its rows say. A skill
 *      earned on a plan is at least as personal as the bio and the country it sits beside, and
 *      those are already answered only while the publication is live. A person whose skills are
 *      hidden for a day can publish and get them back; a person whose skills were served without
 *      their say cannot un-serve them, so this is the safe direction to be wrong in.
 *   2. Each row's own audience. A row written by this slice says 'everyone'; item 7's switch
 *      narrows values on rows that already exist, so this read does not change shape when it
 *      lands - it starts honouring the value it already filters on.
 *
 * The owner is not affected: GET /roadmap/skills reads their own account and is behind auth. */
async function readForPerson(uuid) {
  const id = String(uuid === undefined || uuid === null ? '' : uuid).trim();
  if (!id) return [];
  const rows = await queryAll('SELECT id FROM app_users WHERE uuid = ? LIMIT 1', [id]);
  if (!rows.length) return [];
  const live = await queryAll(
    'SELECT id FROM profile_publications WHERE account_id = ? AND revoked_at IS NULL LIMIT 1',
    [rows[0].id]
  );
  if (!live.length) return [];
  const all = await read(rows[0].id);
  return all.filter((row) => String(row.audience || 'everyone') === 'everyone');
}

module.exports = {
  courseInStep,
  skillKey,
  doneOf,
  claimsOf,
  skillsByCourse,
  sync,
  read,
  readForPerson,
  /* exported for the checks in scripts/ci: the index the membership test reads */
  stepIndex,
};
