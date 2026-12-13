'use strict';
/**
 * How much of one saved roadmap is done, from the plan the student stored.
 *
 * The plan is the payload the roadmap canvas writes (frontend/js/roadmap-graph.js):
 *
 *   { ids: [...], done: { <id>: { at, proof } }, cards: [...], ... }
 *
 * `ids` is the plan's boxes in order. `done` is the student's own record that a box is finished,
 * keyed by the same id. So "3 of 8" is a figure the stored row holds, not one this module invents:
 * it counts boxes and the boxes marked done among them.
 *
 * Two rules are copied from the canvas rather than invented here, because a percentage the page
 * draws and a percentage the API answers must be the same number for the same plan:
 *
 *   An achievement on the canvas is an id prefixed `ach:`. An achievement is finished by
 *   definition and cannot be reopened, so the canvas leaves it out of both halves of the count
 *   (roadmap-graph.js, progress()). It is left out here for the same reason: counting it would
 *   read as a box that is never done.
 *
 *   A done entry whose box is no longer on the plan does not count. Deleting a box does not
 *   necessarily delete its done record, and counting that record would put the percentage above
 *   the number of boxes a person can see.
 *
 * `percent` is null when the plan has no boxes. That is not 0 and not 100: a caller prints
 * nothing rather than "0% of an empty plan", which reads like a student who has done nothing.
 */

const ACHIEVEMENT_PREFIX = 'ach:';

function planIds(payload) {
  const ids = payload && Array.isArray(payload.ids) ? payload.ids : [];
  return ids.map((id) => String(id)).filter((id) => id && id.indexOf(ACHIEVEMENT_PREFIX) !== 0);
}

function roadmapProgress(payload) {
  const ids = planIds(payload);
  if (!ids.length) return { boxes: 0, done: 0, percent: null };
  const doneMap = payload && payload.done && typeof payload.done === 'object' ? payload.done : {};
  const done = ids.filter((id) => Object.prototype.hasOwnProperty.call(doneMap, id) && doneMap[id]).length;
  return { boxes: ids.length, done, percent: Math.round((done * 100) / ids.length) };
}

/** The day a box was marked done, when the plan records one, as YYYY-MM-DD. */
function doneDates(payload) {
  const doneMap = payload && payload.done && typeof payload.done === 'object' ? payload.done : {};
  const out = {};
  for (const id of Object.keys(doneMap)) {
    const entry = doneMap[id];
    const at = entry && typeof entry === 'object' ? entry.at : entry;
    out[id] = at ? String(at).slice(0, 10) : null;
  }
  return out;
}

module.exports = { roadmapProgress, planIds, doneDates, ACHIEVEMENT_PREFIX };
