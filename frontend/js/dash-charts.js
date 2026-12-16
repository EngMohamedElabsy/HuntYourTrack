/* HuntYourTrack dashboard charts.
 *
 * Small SVG and CSS charts, no library. The one rule: a chart plots a field the app already
 * holds, and every card prints where that field comes from. A chart with nothing real to plot
 * does not draw an empty frame or a zero line; it says so in one sentence.
 *
 *   HYT_CHARTS.card({ title, sub, body, source })      -> html of a chart card
 *   HYT_CHARTS.bars(rows, { max, muted })                -> horizontal bars, rows: [{ label, value }]
 *   HYT_CHARTS.columns(rows)                             -> vertical columns, rows: [{ label, value, tip }]
 *   HYT_CHARTS.ring({ value, total, big, small })        -> one ratio ring
 *   HYT_CHARTS.donut(segments, { big, small })           -> split ring, segments: [{ label, value }]
 *   HYT_CHARTS.stack(segments)                           -> one stacked bar
 *   HYT_CHARTS.arm(root)                                 -> plays the grow-in once, unless motion is reduced
 *
 * Colors are the page's palette tokens mixed with the card color; nothing here sets a hex.
 */
(function (window, document) {
  'use strict';

  /* Five series hues from the palette's own steps (system.css section 10). The first is the
     role's accent, so a single-series chart is painted in the room's colour and a second series
     is a different hue rather than a lighter one. */
  /* The hues a multi-series chart may use, resolved at paint time and de-duplicated. The accent IS
     one of the ramp steps - student's accent is --chart-2, employer's is --chart-3 - so a fixed
     list of ['accent','chart-2','chart-3',...] hands the same colour to two different series, and a
     ring with two identical greens reads as one arc. Reading the resolved values and skipping any
     that repeat the accent keeps every series its own hue whichever role is on the page. */
  /* The field a multi-series chart paints with, from the rule set in js/dash-viz.js: the quiet
     ramp, in order. It used to be [accent, chart-1..chart-5] read out of the stylesheet and
     de-duplicated at paint time, which is why two different series could end up the same green
     and why a chart's colours changed when the palette did. The accent is not in this list any
     more: it belongs to the one subject of a card, and it is handed out by seriesColors(). */
  function hues() {
    var V = window.HYT_VIZ;
    var out = [];
    for (var i = 0; i < 5; i++) out.push(V ? V.ramp(i) : 'var(--viz-quiet-' + (5 - i) + ')');
    return out;
  }
  function swatch(i) {
    var l = hues();
    return l[Math.min(Math.max(0, Number(i) || 0), l.length - 1)];
  }
  /* R2/R3 for a composition: the largest part takes the accent, the rest take the ramp in size
     order. Returned in the caller's order, because the legend order is the caller's content. */
  function seriesColors(segs) {
    var V = window.HYT_VIZ;
    if (V) return V.colors(segs);
    return (segs || []).map(function (_, i) { return swatch(i); });
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (m) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
    });
  }
  function n(v) { return Number(v || 0).toLocaleString('en-US'); }

  /* A numeral that counts up to its figure once, on the same beat as the bars. The final text is
     in the markup, so a reader with no JavaScript, a screenshot and a reduced-motion reader all
     see the real number and never a zero. */
  function bigNum(value, caption, size) {
    var v = Number(value);
    if (!isFinite(v)) return empty('Nothing to show yet.');
    return '<p class="hyt-bignum">' +
      '<b class="hyt-count" data-count-to="' + v + '"' + (size ? ' style="font-size:' + size + '"' : '') + '>' + n(v) + '</b>' +
      (caption ? ' <span class="text-muted">' + esc(caption) + '</span>' : '') + '</p>';
  }
  function pct(a, b) { return b > 0 ? Math.max(0, Math.min(100, (a / b) * 100)) : 0; }

  /* The index of the largest value in a list of rows, or -1. Ties go to the first, so the same
     data always paints the same mark. */
  function topIndex(rows) {
    var at = -1, best = -Infinity;
    (rows || []).forEach(function (r, i) {
      var v = Number(r && r.value) || 0;
      if (v > best) { best = v; at = i; }
    });
    return at;
  }

  function card(o) {
    /* The line under the title is the card's subtitle, and a card that has none takes the source
       sentence in its place: a chart's provenance is a sentence about the chart, and it belongs at
       the head with the title, at the title's size, not in a figcaption under the plot. What used
       to sit there was a paragraph explaining the plot to a reader who had just read the title and
       the axis, on every card on the board. */
    var sub = o.sub || o.source || '';
    return '<figure class="hyt-chart-card hyt-panel-card is-arming"' + (o.id ? ' id="' + esc(o.id) + '"' : '') +
      (o.label ? ' role="group" aria-label="' + esc(o.label) + '"' : '') + ' style="margin:0;">' +
      '<div class="hyt-chart-head"><div><h3>' + esc(o.title) + '</h3>' +
      (sub ? '<p class="hyt-chart-sub">' + esc(sub) + '</p>' : '') + '</div></div>' +
      figure(o.figure) +
      o.body +
      '</figure>';
  }

  /* R1, the same markup the admin board prints: the card's answer, then the line that says what
     it counts. No label, no figure — an unexplained number is what this rule exists to stop. */
  function figure(f) {
    if (!f || !f.label) return '';
    var V = window.HYT_VIZ;
    if (V) return V.figure(f.value, f.label);
    return '<p class="hyt-vfigure"><b>' + esc(f.value) + '</b><span>' + esc(f.label) + '</span></p>';
  }

  function empty(text) { return '<p class="hyt-chart-empty">' + esc(text) + '</p>'; }

  /* A strip of figures for the top of one panel. items: [{ value, label, basis, goto, empty }].
     Every figure carries the one line that says what it counts, so a strip cannot be three
     unexplained numbers; a figure with `goto` is a button that scrolls to the rows it counts.
     A figure with nothing behind it prints the words in `empty`, and a strip whose figures are
     all empty is not drawn at all - the panel underneath already says so in its own words, and
     a row of zeros over that sentence is the worst of both. */
  /* A figure is absent in two different ways, and this used to print one word for both:
     "we never looked" (no value at all) and "we looked and found none" (a real 0). The two are
     not the same sentence, and a reader cannot tell them apart once they share a word. An item
     that carries `zero: true` says its 0 is a reading, so it prints 0 in the figure's own weight;
     an item with no value, or a 0 without that flag, is absence and prints the empty word. */
  function stripAbsent(it) {
    if (it.value == null || it.value === '') return true;
    if (it.zero) return false;
    return it.value === 0 || it.value === '0';
  }

  function strip(items) {
    var always = !!(items && items.always);
    items = (items || []).filter(Boolean);
    var live = items.filter(function (it) { return !stripAbsent(it); });
    /* A caller that says `items.always = true` wants the band drawn even when every figure is
       absent, because its figures are readings the page has already taken and their absence is the
       answer ("None checked at the issuer"). Every other caller keeps the rule above: a strip of
       nothing is not drawn over a panel that already says so. */
    if (!live.length && !always) return '';
    return '<div class="hyt-strip">' + items.map(function (it) {
      var zero = stripAbsent(it);
      var big = zero ? (it.empty || 'None yet') : String(it.value);
      /* One of a thing is not "1 saved items". A figure that counts something a person can hold
         carries the singular in `one`, and only an exact 1 uses it: 0 prints the empty sentence,
         2 and up keep the plural. Guessing the singular from the label would turn "applications
         sent" into "applications sent" and "conversations" into "conversation" only by luck. */
      var label = (!zero && String(it.value) === '1' && it.one) ? it.one : it.label;
      var tag = it.goto ? 'button' : 'div';
      var attrs = it.goto ? ' type="button" data-goto="' + esc(it.goto) + '"' : '';
      return '<' + tag + ' class="hyt-strip-item' + (zero ? ' is-empty' : '') + '"' + attrs + '>'
        + '<b>' + esc(big) + '</b>'
        + '<span>' + esc(label)
        + (it.basis ? '<em>' + esc(it.basis) + '</em>' : '') + '</span>'
        + '</' + tag + '>';
    }).join('') + '</div>';
  }

  /* One listener for every strip on the page: a figure that names rows scrolls to them. */
  if (!window.__hytStripWired) {
    window.__hytStripWired = true;
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest && e.target.closest('.hyt-strip-item[data-goto]');
      if (!t) return;
      var el = document.getElementById(t.getAttribute('data-goto'));
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function bars(rows, opt) {
    opt = opt || {};
    rows = (rows || []).filter(function (r) { return r && Number(r.value) >= 0; });
    if (!rows.length) return empty('Nothing to plot yet.');
    var max = opt.max || rows.reduce(function (m, r) { return Math.max(m, Number(r.value) || 0); }, 0) || 1;
    /* The one bar the card's figure names carries the accent; every other bar is the field, in
       one tone, because two tones on a ranked list imply a grouping the list does not have. */
    var at = opt.subject == null ? topIndex(rows) : Number(opt.subject);
    return '<div class="hyt-hbars">' + rows.map(function (r, i) {
      return '<div class="hyt-hbar' + (r.muted ? ' is-muted' : '') + (i === at ? ' is-subject' : '') + '" title="' + esc(r.label) + ': ' + n(r.value) + '">' +
        '<span class="hyt-hbar-name">' + esc(r.label) + '</span>' +
        '<span class="hyt-hbar-track"><i style="--w:' + pct(Number(r.value), max).toFixed(1) + '%"></i></span>' +
        '<b>' + n(r.value) + '</b></div>';
    }).join('') + '</div>';
  }

  function columns(rows, opt) {
    opt = opt || {};
    rows = rows || [];
    if (!rows.length) return empty('Nothing to plot yet.');
    var max = rows.reduce(function (m, r) { return Math.max(m, Number(r.value) || 0); }, 0);
    if (max <= 0) return empty('Nothing to plot yet.');
    var at = opt.subject == null ? topIndex(rows) : Number(opt.subject);
    return '<div class="hyt-cols" role="img" aria-label="' + esc(rows.map(function (r) { return r.tip || (r.label + ': ' + r.value); }).join('; ')) + '">' +
      rows.map(function (r, i) {
        var v = Number(r.value) || 0;
        return '<div class="hyt-col' + (v === 0 ? ' is-zero' : '') + (i === at ? ' is-subject' : '') + '" title="' + esc(r.tip || (r.label + ': ' + n(v))) + '"><i style="--h:' + pct(v, max).toFixed(1) + '%"></i></div>';
      }).join('') + '</div>' +
      '<div class="hyt-cols-axis">' + rows.map(function (r) { return '<span>' + esc(r.axis == null ? '' : r.axis) + '</span>'; }).join('') + '</div>';
  }

  /* segments around one circle. r=42 in a 100 box, so the circumference is 2*pi*42. */
  function arcs(segs, total, flat) {
    var r = 42, c = 2 * Math.PI * r, start = 0, out = '';
    var cols = seriesColors(segs);
    segs.forEach(function (s, i) {
      var len = total > 0 ? (s.value / total) * c : 0;
      if (len <= 0) return;
      var gap = segs.length > 1 ? Math.min(2.2, len * 0.3) : 0;
      flat = flat || segs.length > 1;
      out += '<circle class="hyt-ring-seg' + (flat ? ' is-flat' : '') + '" cx="50" cy="50" r="' + r + '" stroke="' + (s.color || cols[i]) + '"' +
        ' data-len="' + Math.max(0, len - gap).toFixed(2) + '" data-c="' + c.toFixed(2) + '"' +
        ' stroke-dasharray="' + Math.max(0, len - gap).toFixed(2) + ' ' + (c - Math.max(0, len - gap)).toFixed(2) + '"' +
        ' stroke-dashoffset="' + (-start).toFixed(2) + '"/>';
      start += len;
    });
    return out;
  }

  function ring(o) {
    var total = Number(o.total), value = Number(o.value);
    if (!(total > 0) || !(value >= 0)) return empty(o.emptyText || 'Nothing to plot yet.');
    var p = Math.round(pct(value, total));
    return '<div class="hyt-ring" role="img" aria-label="' + esc(o.aria || (n(value) + ' of ' + n(total))) + '">' +
      '<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="hyt-ring-bg" cx="50" cy="50" r="42"/>' +
      arcs([{ value: value, color: 'var(--viz-accent)' }], total, false) + '</svg>' +
      '<div class="hyt-ring-mid"><b>' + esc(o.big == null ? p + '%' : o.big) + '</b>' + (o.small ? '<span>' + esc(o.small) + '</span>' : '') + '</div></div>';
  }

  function legend(segs) {
    var cols = seriesColors(segs);
    return '<ul class="hyt-legend">' + segs.map(function (s, i) {
      return '<li><i style="--sw:' + (s.color || cols[i]) + '"></i><span>' + esc(s.label) + '</span><b>' + n(s.value) + '</b></li>';
    }).join('') + '</ul>';
  }

  function donut(segs, o) {
    o = o || {};
    segs = (segs || []).filter(function (s) { return Number(s.value) > 0; });
    var total = segs.reduce(function (t, s) { return t + Number(s.value); }, 0);
    if (!(total > 0)) return empty(o.emptyText || 'Nothing to plot yet.');
    return '<div class="hyt-ring-wrap"><div class="hyt-ring" role="img" aria-label="' + esc(segs.map(function (s) { return s.label + ' ' + n(s.value); }).join(', ')) + '">' +
      '<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="hyt-ring-bg" cx="50" cy="50" r="42"/>' + arcs(segs, total, false) + '</svg>' +
      '<div class="hyt-ring-mid"><b>' + esc(o.big == null ? n(total) : o.big) + '</b>' + (o.small ? '<span>' + esc(o.small) + '</span>' : '') + '</div></div>' +
      legend(segs) + '</div>';
  }

  function stack(segs) {
    segs = (segs || []).filter(function (s) { return Number(s.value) > 0; });
    var total = segs.reduce(function (t, s) { return t + Number(s.value); }, 0);
    if (!(total > 0)) return '';
    var cols = seriesColors(segs);
    return '<div class="hyt-stack" role="img" aria-label="' + esc(segs.map(function (s) { return s.label + ' ' + n(s.value); }).join(', ')) + '">' +
      segs.map(function (s, i) { return '<i style="--w:' + pct(s.value, total).toFixed(2) + '%;--sw:' + (s.color || cols[i]) + '"></i>'; }).join('') + '</div>';
  }

  /* A line with a head. rows: [{ label, value }] in time order. The last segment ends in an arrow
     that points the way the last two real points went: up, down or level. Needs at least two points. */
  function trend(rows, o) {
    o = o || {};
    rows = (rows || []).filter(function (r) { return r && isFinite(Number(r.value)); });
    if (rows.length < (o.min || 2)) return empty(o.emptyText || 'Not enough real points to draw a line yet.');
    var W = 300, H = 120, px = 10, top = 14, bot = 12;
    var max = rows.reduce(function (m, r) { return Math.max(m, Number(r.value)); }, 0) || 1;
    var pts = rows.map(function (r, i) {
      return [px + (rows.length === 1 ? 0 : i * (W - 2 * px - 6) / (rows.length - 1)), top + (H - top - bot) * (1 - Number(r.value) / max)];
    });
    var line = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
    var area = line + ' L' + pts[pts.length - 1][0].toFixed(1) + ' ' + (H - bot) + ' L' + pts[0][0].toFixed(1) + ' ' + (H - bot) + ' Z';
    var a = pts[pts.length - 2], b = pts[pts.length - 1];
    var ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
    var last = Number(rows[rows.length - 1].value), prev = Number(rows[rows.length - 2].value);
    var dir = last > prev ? 'up' : last < prev ? 'down' : 'level';
    return '<div class="hyt-trend" role="img" aria-label="' + esc(rows.map(function (r) { return r.label + ' ' + r.value; }).join(', ') + '. Last step ' + dir) + '">' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<path class="hyt-trend-area" d="' + area + '"/><path class="hyt-trend-line" pathLength="1" d="' + line + '"/>' +
      '<path class="hyt-trend-head" d="M-7 -5 L3 0 L-7 5 Z" transform="translate(' + b[0].toFixed(1) + ' ' + b[1].toFixed(1) + ') rotate(' + ang.toFixed(1) + ')"/></svg>' +
      '<div class="hyt-trend-axis"><span>' + esc(rows[0].label) + '</span><span>' + esc(rows[rows.length - 1].label) + '</span></div></div>';
  }

  /* dots on a ranked list: a position along a shared scale, no bar. rows: [{ label, value }] */
  function lollipop(rows) {
    rows = (rows || []).filter(function (r) { return r && Number(r.value) >= 0; });
    if (!rows.length) return empty('Nothing to plot yet.');
    var max = rows.reduce(function (m, r) { return Math.max(m, Number(r.value) || 0); }, 0) || 1;
    return '<div class="hyt-lolli">' + rows.map(function (r) {
      return '<div class="hyt-lolli-row" title="' + esc(r.label) + ': ' + n(r.value) + '"><span>' + esc(r.label) + '</span>' +
        '<span class="hyt-lolli-rail"><i style="--x:' + pct(Number(r.value), max).toFixed(1) + '%"></i></span><b>' + n(r.value) + '</b></div>';
    }).join('') + '</div>';
  }

  /* big-number tiles, one per category; the share of the total is the little squircle fill */
  function chips(rows) {
    rows = (rows || []).filter(function (r) { return r && Number(r.value) > 0; });
    if (!rows.length) return empty('Nothing to plot yet.');
    var total = rows.reduce(function (t, r) { return t + Number(r.value); }, 0);
    return '<div class="hyt-chips">' + rows.map(function (r, i) {
      return '<div class="hyt-chip" style="--sw:' + swatch(i) + ';--p:' + pct(Number(r.value), total).toFixed(0) + '%"><b>' + n(r.value) + '</b><span>' + esc(r.label) + '</span></div>';
    }).join('') + '</div>';
  }

  /* ---- the vocabulary -------------------------------------------------------------------------
   * Primitives (each returns a string of svg or html and takes numbers, never invents any):
   *   scale(values, lo, hi)    -> function value -> 0..1 along a shared range (baseline is lo, default 0)
   *   track(x, y, w, h)        -> a rounded rail the fill sits on
   *   fill(x, y, w, h, cls)    -> a rounded filled span
   *   marker(x, y, angle)      -> the head: an arrowhead at an angle
   *   segment(from, to, ...)   -> one slice of a whole
   * Recipes built from them. A card names its question, then picks the recipe that answers it:
   *   compare categories       bars, lollipop
   *   direction over time      trend (line + head), spark
   *   composition              stack, donut, waterfall
   *   share of a fixed whole   ring
   *   density over time        heatrow
   *   distribution             smallBars
   *   share against a target   bullet      (only when the target is a real number the product holds)
   *   before and after         dumbbell    (needs two real readings per category)
   *   composition over time    stackedArea (needs at least two real readings of every part)
   * A recipe with too few real points returns the empty sentence, never a drawn guess. */
  function scale(values, lo, hi) {
    var a = lo == null ? 0 : lo;
    var b = hi == null ? values.reduce(function (m, v) { return Math.max(m, Number(v) || 0); }, 0) : hi;
    return function (v) { return b > a ? Math.max(0, Math.min(1, (Number(v) - a) / (b - a))) : 0; };
  }

  /* a small line with the head, no axes: for a tile */
  function spark(rows) {
    rows = (rows || []).filter(function (r) { return isFinite(Number(r.value)); });
    if (rows.length < 3) return empty('Needs at least three real points.');
    return trend(rows, { min: 3 }).replace('class="hyt-trend"', 'class="hyt-trend is-spark"');
  }

  /* one row of cells in time order; the cell's tone is its count on a shared scale. rows: [{ label, value }] */
  function heatrow(rows) {
    rows = rows || [];
    var max = rows.reduce(function (m, r) { return Math.max(m, Number(r.value) || 0); }, 0);
    if (rows.length < 7 || max <= 0) return empty('Needs at least seven real days with something in them.');
    var sc = scale(rows.map(function (r) { return r.value; }), 0, max);
    return '<div class="hyt-heat" role="img" aria-label="' + esc(rows.length + ' cells, busiest ' + n(max)) + '">' + rows.map(function (r) {
      var t = sc(r.value);
      return '<i title="' + esc(r.label + ': ' + n(r.value)) + '" style="--t:' + Math.round(t * 100) + '%"></i>';
    }).join('') + '</div><div class="hyt-trend-axis"><span>' + esc(rows[0].label) + '</span><span>' + esc(rows[rows.length - 1].label) + '</span></div>';
  }

  /* years down, months across; the tone of a cell is its count on one shared scale.
     rows: [{ label, values: [12 counts] }], cols: month labels */
  function heatgrid(rows, cols) {
    rows = rows || [];
    var max = 0; rows.forEach(function (r) { r.values.forEach(function (v) { max = Math.max(max, Number(v) || 0); }); });
    if (rows.length < 2 || max <= 0) return empty('Needs at least two real years.');
    return '<div class="hyt-hg" style="--cols:' + cols.length + '"><span></span>' + cols.map(function (c) { return '<em>' + esc(c) + '</em>'; }).join('') +
      rows.map(function (r) {
        return '<span class="hyt-hg-y">' + esc(r.label) + '</span>' + r.values.map(function (v, i) {
          return '<i title="' + esc(r.label + ' ' + (cols[i] || '') + ': ' + n(v)) + '" style="--t:' + Math.round(pct(Number(v), max)) + '%"></i>';
        }).join('');
      }).join('') + '</div>';
  }

  /* how a total is made: each step starts where the last stopped; the last bar is the total.
     parts: [{ label, value }] */
  function waterfall(parts, o) {
    parts = (parts || []).filter(function (p) { return Number(p.value) > 0; });
    if (parts.length < 2) return empty('Needs at least two real parts.');
    var total = parts.reduce(function (t, p) { return t + Number(p.value); }, 0), run = 0;
    return '<div class="hyt-fall">' + parts.map(function (p, i) {
      var left = pct(run, total), w = pct(Number(p.value), total); run += Number(p.value);
      return '<div class="hyt-fall-row" title="' + esc(p.label + ': ' + n(p.value)) + '"><span>' + esc(p.label) + '</span>' +
        '<span class="hyt-fall-rail"><i style="--l:' + left.toFixed(2) + '%;--w:' + w.toFixed(2) + '%;--sw:' + swatch(Math.min(i, 3)) + '"></i></span><b>' + n(p.value) + '</b></div>';
    }).join('') + '<div class="hyt-fall-row is-total"><span>' + esc((o && o.totalLabel) || 'Total') + '</span><span class="hyt-fall-rail"><i style="--l:0%;--w:100%;--sw:var(--role-accent)"></i></span><b>' + n(total) + '</b></div></div>';
  }

  /* a tiny bar per bucket, side by side, all on one scale: for a distribution. rows: [{ label, value }] */
  function smallBars(rows) {
    rows = (rows || []).filter(function (r) { return Number(r.value) >= 0; });
    var max = rows.reduce(function (m, r) { return Math.max(m, Number(r.value) || 0); }, 0);
    if (rows.length < 3 || max <= 0) return empty('Needs at least three real buckets.');
    return '<div class="hyt-smalls">' + rows.map(function (r) {
      return '<div class="hyt-small" title="' + esc(r.label + ': ' + n(r.value)) + '"><i style="--h:' + pct(Number(r.value), max).toFixed(1) + '%"></i><span>' + esc(r.label) + '</span></div>';
    }).join('') + '</div>';
  }

  /* a share against a target. Only for a target the product really holds: target is required. */
  function bullet(o) {
    var v = Number(o.value), t = Number(o.target), max = Number(o.max) || Math.max(v, t);
    if (!(t > 0) || !(v >= 0) || !(max > 0)) return empty('There is no real target to measure against.');
    return '<div class="hyt-bullet" role="img" aria-label="' + esc(n(v) + ' against a target of ' + n(t)) + '"><i class="hyt-bullet-fill" style="--w:' + pct(v, max).toFixed(1) + '%"></i><i class="hyt-bullet-mark" style="--x:' + pct(t, max).toFixed(1) + '%"></i></div>' +
      '<div class="hyt-trend-axis"><span>' + n(v) + '</span><span>target ' + n(t) + '</span></div>';
  }

  /* before and after for each category. rows: [{ label, before, after }] both real readings */
  function dumbbell(rows) {
    rows = (rows || []).filter(function (r) { return isFinite(Number(r.before)) && isFinite(Number(r.after)); });
    if (!rows.length) return empty('Needs two real readings per category.');
    var vals = []; rows.forEach(function (r) { vals.push(Number(r.before), Number(r.after)); });
    var sc = scale(vals, 0);
    return '<div class="hyt-lolli">' + rows.map(function (r) {
      var a = sc(r.before) * 100, b = sc(r.after) * 100;
      return '<div class="hyt-lolli-row"><span>' + esc(r.label) + '</span><span class="hyt-lolli-rail"><u style="--a:' + Math.min(a, b).toFixed(1) + '%;--b:' + Math.abs(b - a).toFixed(1) + '%"></u><i class="is-before" style="--x:' + a.toFixed(1) + '%"></i><i style="--x:' + b.toFixed(1) + '%"></i></span><b>' + n(r.after) + '</b></div>';
    }).join('') + '</div>';
  }

  /* composition over time. series: [{ label, points: [numbers] }], every part with the same number of real points (>= 2) */
  function stackedArea(series, axis) {
    series = (series || []).filter(function (s) { return s && s.points && s.points.length >= 2; });
    if (!series.length) return empty('Needs at least two real readings of every part.');
    var len = series[0].points.length;
    if (series.some(function (s) { return s.points.length !== len; })) return empty('The parts do not share the same dates.');
    var W = 300, H = 120, totals = [];
    for (var i = 0; i < len; i++) totals.push(series.reduce(function (t, s) { return t + Number(s.points[i] || 0); }, 0));
    var max = Math.max.apply(null, totals) || 1, base = totals.map(function () { return 0; }), out = '';
    series.forEach(function (s, k) {
      var top = base.map(function (b, i) { return b + Number(s.points[i] || 0); });
      var up = top.map(function (v, i) { return (i * W / (len - 1)).toFixed(1) + ' ' + (H - v / max * (H - 8)).toFixed(1); });
      var dn = base.map(function (v, i) { return (i * W / (len - 1)).toFixed(1) + ' ' + (H - v / max * (H - 8)).toFixed(1); }).reverse();
      out += '<path d="M' + up.join(' L') + ' L' + dn.join(' L') + ' Z" fill="' + swatch(k) + '"><title>' + esc(s.label) + '</title></path>';
      base = top;
    });
    return '<div class="hyt-trend"><svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' + out + '</svg>' +
      (axis ? '<div class="hyt-trend-axis"><span>' + esc(axis[0]) + '</span><span>' + esc(axis[1]) + '</span></div>' : '') + '</div>';
  }

  /* a tinted block: one real numeral and a caption. tone is a palette index 0..4 */
  function panel(o) {
    if (o == null || !isFinite(Number(o.value))) return empty('Nothing to show yet.');
    return '<div class="hyt-panel-tint" style="--sw:' + swatch(o.tone || 0) + '"><b>' + n(o.value) + '</b><span>' + esc(o.caption || '') + '</span></div>';
  }

  function reduced() {
    return Boolean(window.HYT_MOTION && window.HYT_MOTION.reduced && window.HYT_MOTION.reduced());
  }

  /* Count a numeral up to the figure it already carries. The animation itself lives in
     js/count-up.js now, because every figure on the page counts, not only the one card a caller
     armed: this asks it to look at the same subtree, and a page that loads without it keeps the
     final number it already has. */
  function countUp(root) {
    if (window.HYT_COUNT && typeof window.HYT_COUNT.scan === 'function') window.HYT_COUNT.scan(root || document);
  }

  /* bars and columns start at zero (class is-arming) and grow once; reduced motion shows them as they are */
  function arm(root) {
    countUp(root);
    (root || document).querySelectorAll('.is-arming').forEach(function (el) {
      var segs = el.querySelectorAll('.hyt-ring-seg');
      if (reduced()) { el.classList.remove('is-arming'); return; }
      segs.forEach(function (s) { s.setAttribute('stroke-dasharray', '0 ' + s.getAttribute('data-c')); });
      window.requestAnimationFrame(function () {
        window.requestAnimationFrame(function () {
          el.classList.remove('is-arming');
          segs.forEach(function (s) { s.setAttribute('stroke-dasharray', s.getAttribute('data-len') + ' ' + (Number(s.getAttribute('data-c')) - Number(s.getAttribute('data-len'))).toFixed(2)); });
        });
      });
    });
  }

  window.HYT_CHARTS = { panel: panel, bigNum: bigNum, countUp: countUp, scale: scale, spark: spark, heatrow: heatrow, heatgrid: heatgrid, waterfall: waterfall, smallBars: smallBars, bullet: bullet, dumbbell: dumbbell, stackedArea: stackedArea, trend: trend, lollipop: lollipop, chips: chips, card: card, bars: bars, columns: columns, ring: ring, donut: donut, stack: stack, empty: empty, arm: arm, legend: legend, swatch: swatch, hues: hues, seriesColors: seriesColors, topIndex: topIndex, figure: figure, strip: strip, stripAbsent: stripAbsent, esc: esc, n: n };
})(window, document);
