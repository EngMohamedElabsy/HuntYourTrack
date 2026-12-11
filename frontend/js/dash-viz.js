/* HuntYourTrack — the chart rule set, written once.
 *
 * Three boards draw through two libraries: js/dash-vocab.js (HYT_VOCAB, the admin board) and
 * js/dash-charts.js (HYT_CHARTS, the student and employer boards). The rule that decides what
 * colour a mark gets used to live in both, and they disagreed — the vocabulary cycled six
 * saturated hues with no meaning across cards, the other painted every mark the role's accent
 * so nothing stood out. This module is that rule, in one place, read by both.
 *
 *   R1  A card answers one question, and its answer is a figure: a big number plus the line
 *       that says what it counts. Where a shape already prints its own figure in the middle
 *       (donut, gauge, ring) that centre IS the card's figure — a second one is a second total,
 *       and a card with two totals answers nothing.
 *   R2  The accent marks the subject. At most one mark in a card carries it: the one the
 *       figure names. Everything else is field.
 *   R3  The field is data, not grey. A composition (donut, stack, treemap, funnel) takes the
 *       quiet ramp in order, so its parts stay apart at a swatch's size; a labelled comparison
 *       (bars, columns) takes one quiet tone for every row that is not the subject, because two
 *       tones there would imply an order the rows do not have.
 *   R4  The accent is the palette's accent (--viz-accent, which is --brand), never a fixed
 *       semantic colour. This is the defect the palette lane measured: the student board
 *       painted its marks in --chart-2, a fixed success green, so on VOLT the page's one
 *       saturated colour appeared nowhere near a chart.
 *   R5  A card with no single subject carries no accent. Zero is a decision; one is the rule.
 *
 * No colour is named here: every value is a token from css/system.css section 3c.
 */
(function (window) {
  'use strict';

  var QUIET_STEPS = 5;

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (m) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
    });
  }

  /* The field, lightest first: step 1 is the faintest mark a card can hold, step 5 the heaviest. */
  function quiet(i) {
    var n = Math.abs(Number(i) || 0) % QUIET_STEPS;
    return 'var(--viz-quiet-' + (n + 1) + ')';
  }

  /* The field for a composition, heaviest first: the part that matters most gets the most ink,
     so the ramp reads as the ranking it already is. rank 0 -> step 5, rank 4 -> step 1. */
  function ramp(rank) {
    var n = Math.abs(Number(rank) || 0) % QUIET_STEPS;
    return 'var(--viz-quiet-' + (QUIET_STEPS - n) + ')';
  }

  function accent() { return 'var(--viz-accent)'; }
  function accentSoft() { return 'var(--viz-accent-soft)'; }

  /* The one quiet tone a labelled comparison puts on every row that is not the subject. Step 3:
     heavy enough to read as a bar on a white card, light enough that the accent beside it wins. */
  function field() { return 'var(--viz-quiet-3)'; }

  function valuesOf(segs) {
    return (segs || []).map(function (s) { return Number(s && s.value) || 0; });
  }

  /* The index of the largest value, or -1 for an empty set. Ties go to the first, so the same
     data always paints the same mark — a colour that moves between two renders of one figure is
     worse than no colour. */
  function leader(segs) {
    var v = valuesOf(segs), at = -1, best = -Infinity;
    for (var i = 0; i < v.length; i++) {
      if (v[i] > best) { best = v[i]; at = i; }
    }
    return at;
  }

  /* The colour each segment takes, in the caller's order. Never reorders: the legend order is
     the caller's content, not the module's.
     opts.at     index of the subject, 'leader' (default) for the largest, 'none' for no accent
     opts.ramp   true (default) for a composition, false for a labelled comparison */
  function colors(segs, opts) {
    opts = opts || {};
    var list = (segs || []).map(function () { return field(); });
    if (!list.length) return list;
    var at = opts.at;
    if (at == null || at === 'leader') at = leader(segs);
    if (at === 'none' || at === false) at = -1;
    at = Number(at);
    var others = valuesOf(segs).map(function (v, i) { return { v: v, i: i }; })
      .filter(function (r) { return r.i !== at; })
      .sort(function (a, b) { return b.v - a.v || a.i - b.i; });
    var rankOf = {};
    others.forEach(function (r, k) { rankOf[r.i] = k; });
    return list.map(function (_, i) {
      if (i === at) return accent();
      /* one step past the accent, so the subject is the heaviest mark in the card and the ramp
         below it still separates the parts */
      return opts.ramp === false ? field() : ramp(rankOf[i] + 1);
    });
  }

  /* The same segments with .color filled in, for a shape that takes [{ label, value, color }].
     A caller that already named a colour keeps it: the rule is a default, not a veto. */
  function subject(segs, opts) {
    var list = colors(segs, opts);
    return (segs || []).map(function (s, i) {
      var out = Object.assign({}, s);
      if (!out.color) out.color = list[i];
      return out;
    });
  }

  /* R1, as markup. The label is required in spirit: a figure with no line under it is the
     unexplained number this rule exists to stop, so a figure with no label is not printed. */
  function figure(value, label) {
    if (value == null || value === '' || !label) return '';
    return '<p class="hyt-vfigure"><b>' + esc(value) + '</b><span>' + esc(label) + '</span></p>';
  }

  /* A share of a whole, rounded the way the legend rounds it, so the figure and the legend row
     beside it cannot disagree by a point. */
  function share(part, whole) {
    return whole > 0 ? Math.round((Number(part) / Number(whole)) * 100) : 0;
  }

  window.HYT_VIZ = {
    quiet: quiet,
    ramp: ramp,
    field: field,
    accent: accent,
    accentSoft: accentSoft,
    colors: colors,
    subject: subject,
    leader: leader,
    figure: figure,
    share: share,
    esc: esc
  };
})(window);
