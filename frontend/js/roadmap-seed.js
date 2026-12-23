/* The one rule for turning a track's authored ladder into a plan.
 *
 * Which steps of a ladder become boxes, which layer each one sits in, and the arrows that run down
 * the path: the roadmap canvas draws this, and the questions page writes it to the account when the
 * questions end. Two callers, one rule - a plan the questions page gives a new account is the plan
 * the canvas would have drawn for the same track, so the page cannot promise one thing and store
 * another.
 *
 * Pure: a ladder in, a plan out. No DOM, no state, no storage.
 */
(function () {
  'use strict';

  /* A ladder that carries a nodes list has said which steps it holds, and an empty list is a
     statement too: this stage has nothing in the catalogue behind it, and a box for it would be a
     title with no course under it. A ladder written before the nodes existed gets the layer box,
     because its layer is all it has. */
  function stepBoxes(ladder) {
    var out = [];
    ((ladder && ladder.layers) || []).forEach(function (l) {
      if (!Array.isArray(l.nodes)) {
        out.push({ id: 'step:' + ladder.id + ':' + l.n, layer: Number(l.n), node: null, index: 0 });
        return;
      }
      var nodes = l.nodes.filter(function (n) { return n && String(n.name || '').trim(); });
      if (!nodes.length) return;
      nodes.forEach(function (n, i) {
        out.push({ id: 'step:' + ladder.id + ':' + l.n + ':' + (i + 1), layer: Number(l.n), node: n, index: i + 1 });
      });
    });
    return out;
  }

  /* The plan for one ladder. `track` is the value the row is stored under - the ladder's own id
     unless the caller says otherwise (a course track that the ladder covers). */
  function planFor(ladder, track) {
    if (!ladder) return null;
    var layers = (ladder.layers || []).slice();
    var last = layers.length ? Number(layers[layers.length - 1].n) : 0;
    var boxes = stepBoxes(ladder).filter(function (b) { return b.layer <= last; });
    var ids = boxes.map(function (b) { return b.id; });
    var edges = [];
    var prev = [];
    /* one arrow per step down the path, column to column: three steps side by side stay three
       readable lines instead of the nine crossed curves an every-to-every fan draws. A step with
       no partner below it reaches the nearest one, so no sibling is a dead end. */
    layers.forEach(function (l) {
      var here = boxes.filter(function (b) { return b.layer === Number(l.n); });
      if (prev.length && here.length) {
        here.forEach(function (b, i) {
          var a = prev[Math.min(i, prev.length - 1)];
          edges.push({ id: 'seed:' + a.id + '>' + b.id, chain: true, rel: '', from: a.id, to: b.id });
        });
        for (var j = here.length; j < prev.length; j++) {
          edges.push({ id: 'seed:' + prev[j].id + '>' + here[here.length - 1].id, chain: true, rel: '', from: prev[j].id, to: here[here.length - 1].id });
        }
      }
      prev = here;
    });
    return {
      track: String(track || ladder.id || ''),
      ids: ids,
      layers: layers.length || 1,
      edges: edges
    };
  }

  var api = { stepBoxes: stepBoxes, planFor: planFor };
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.HYT_ROADMAP_SEED = api;
})();
