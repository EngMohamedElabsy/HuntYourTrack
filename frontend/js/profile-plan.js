/* HuntYourTrack · how much of a plan is done
   ---------------------------------------------------------------------------
   A roadmap is a canvas of boxes: `state.ids` is the plan, and `state.done[id] = { at, proof }` is
   the student's own record that a box is finished, with the day they said so
   (frontend/js/roadmap-graph.js, which writes it and draws the Done panel from it).

   This is the same rule that file's progress() applies, written out here because the profile page
   does not load the roadmap's canvas, its ladders or the catalogue it draws from:

     - an achievement box is finished by definition and cannot be reopened, so it is in neither the
       done count nor the total, where it would read as a box forever undone;
     - a done record for a box that has since left the plan is not counted;
     - a plan with no boxes has no progress to report at all, so it returns null and the caller
       prints nothing rather than "0 of 0".

   If the roadmap lane's rule changes, this file changes with it: there is one store, and two
   readers of it, never two stores.
   =========================================================================== */
(function (root) {
    'use strict';

    function progressOf(plan) {
        if (!plan || typeof plan !== 'object') return null;
        var ids = Array.isArray(plan.ids)
            ? plan.ids.filter(function (id) { return typeof id === 'string' && id; })
            : [];
        var boxes = ids.filter(function (id) { return id.indexOf('ach:') !== 0; });
        if (!boxes.length) return null;
        var done = plan.done && typeof plan.done === 'object' ? plan.done : {};
        var marked = boxes.filter(function (id) { return !!done[id]; }).length;
        return { done: marked, total: boxes.length };
    }

    root.HYT_PROFILE_PLAN = { progressOf: progressOf };
    if (typeof module !== 'undefined' && module.exports) module.exports = root.HYT_PROFILE_PLAN;
})(typeof globalThis !== 'undefined' ? globalThis : this);
