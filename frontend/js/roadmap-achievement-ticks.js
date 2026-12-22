'use strict';
/**
 * A proven achievement ticks the plan box for the same course.
 *
 * WHY. An achievement with evidence draws a box beside the plan (js/achievements.js roadmapItems(),
 * appended by js/roadmap-graph.js) but never touches the plan itself, so a student who finished a
 * course that is on their own path saw two boxes for one completion: a ticked achievement box beside
 * the path and an open plan box on it. His words are the requirement - a proven completion should
 * appear as a box marked done, not just a line in a report.
 *
 * WHAT A TICK IS. done[<box id>] = { at, proof: 'ach:<achievement row id>' }. The proof is the
 * record of what marked the box: a tick this module wrote can be recognised later, shown to the
 * reader, and taken back without touching a tick the student made by hand. roadmap-progress.js
 * already counts any entry in done, so nothing on the progress side changes.
 *
 * UNDO IS THE POINT. Removing the achievement has to put the box back to open and leave the rest of
 * the plan exactly as it was. That is why this is a pure function over the done map: given the same
 * plan and no achievement, it returns the map it was given, untouched.
 *
 * A course finished but never planned still needs its own box, so the achievement box stays beside
 * the path; this only ever writes a tick for a box that is already on it.
 */
(function (window) {
  var PREFIX = 'ach:';

  function isOurs(entry) {
    return !!(entry && typeof entry.proof === 'string' && entry.proof.indexOf(PREFIX) === 0);
  }

  function achIdOf(entry) {
    return isOurs(entry) ? String(entry.proof).slice(PREFIX.length) : '';
  }

  /**
   * The done map after the achievements are known.
   *
   * done      the plan's own map, never mutated
   * boxes     [{ id, courseId }] - the plan's boxes and the catalogue course each one is for
   * proofs    [{ id, courseId, at }] - the achievements that count as proof (a proven record only)
   * at        today, for a tick that has no date of its own
   *
   * Returns { done, changed }. When nothing follows from the achievements, done is the object that
   * was passed in and changed is false - a removal therefore restores the plan exactly.
   */
  function reconcile(done, boxes, proofs, at) {
    var before = done || {};
    var next = {};
    Object.keys(before).forEach(function (key) { next[key] = before[key]; });

    var proven = {};
    (proofs || []).forEach(function (p) {
      if (p && p.id && p.courseId) proven[String(p.id)] = p;
    });
    var courseOfProof = {};
    Object.keys(proven).forEach(function (id) { courseOfProof[String(proven[id].courseId)] = proven[id]; });

    /* 1. a tick this module wrote whose achievement is gone goes back to open */
    Object.keys(next).forEach(function (boxId) {
      if (!isOurs(next[boxId])) return;
      if (!proven[achIdOf(next[boxId])]) delete next[boxId];
    });

    /* 2. a proven achievement ticks the box for its course, unless the student ticked it themselves */
    (boxes || []).forEach(function (box) {
      if (!box || !box.id || !box.courseId) return;
      var proof = courseOfProof[String(box.courseId)];
      if (!proof) return;
      var current = next[box.id];
      if (current && !isOurs(current)) return;          /* their own tick stays theirs */
      if (isOurs(current) && achIdOf(current) === String(proof.id)) return;
      next[box.id] = { at: proof.at || at || '', proof: PREFIX + String(proof.id) };
    });

    var changed = Object.keys(next).length !== Object.keys(before).length
      || Object.keys(next).some(function (k) {
        var a = next[k] || {};
        var b = before[k] || {};
        return a.at !== b.at || a.proof !== b.proof;
      });
    return { done: changed ? next : before, changed: changed };
  }

  /** What marked this box done, in words a reader can act on. */
  function proofLabel(entry, proofTitle) {
    if (!isOurs(entry)) return '';
    return proofTitle ? 'Marked done by your achievement: ' + proofTitle : 'Marked done by an achievement on your account';
  }

  window.HYT_ACH_TICKS = { reconcile: reconcile, proofLabel: proofLabel, isOurs: isOurs, achIdOf: achIdOf, PREFIX: PREFIX };
})(window);
