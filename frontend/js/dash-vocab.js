/* HuntYourTrack chart vocabulary.
 *
 * One place that knows how to draw a shape, so a panel is a question plus its data and never a
 * block of hand-written markup. The admin console loads this file today; the student and employer
 * boards keep dash-charts.js until their own lane asks for these shapes.
 *
 * The rules this file is built on:
 *   - a shape plots numbers it is handed. Nothing here invents a value, a baseline or a target.
 *     A shape with nothing behind it returns one sentence, and the caller is expected to drop the
 *     card rather than print the sentence in a frame.
 *   - every chart that measures a quantity carries a labelled y axis with its unit, and a labelled
 *     x axis. A chart of shares carries a percentage axis.
 *   - a chart with more than one series carries a legend, and the legend names the same unit.
 *   - text is HTML, never SVG, so a label stays readable at 375px instead of scaling with the plot.
 *   - colour comes from the --v1..--v6 categorical ramp and the --vh1..--vh5 sequential ramp,
 *     defined once in dash-vocab.css for light and dark.
 *
 *   card({ title, sub, unit, body, source, legend, span, id })   -> one panel
 *     `source` is the card's subtitle when it passes no `sub`: a chart says what it counts at the
 *     head, in one line, and nothing under the plot explains the plot back to the reader.
 *   legend([{ label, value, color }], { unit, share })           -> swatch legend
 *   donut(segments, { big, small, unit })                        -> ring + percentage legend
 *   hbar(rows, { unit, max })                                    -> horizontal bars, value at the end
 *   treemap(rows, { unit })                                      -> block grid, area = value
 *   line(series, { xLabels, unit, points })                      -> multi-series line, y ticks
 *   area(rows, { xLabels, unit })                                -> filled area, y ticks
 *   stackCols(rows, { keys, unit })                              -> stacked columns, y ticks, legend
 *   pairedCols(rows, { keys, unit })                             -> grouped columns, y ticks, legend
 *   radar(axes, series, { max, unit })                           -> radar, axis labels, legend
 *   gauge({ value, total, unit, label })                         -> 270-degree gauge with ticks
 *   progress(rows, { unit })                                     -> share rows: bar + percentage
 *   pareto(rows, { unit })                                       -> bars + cumulative share line
 *   scatter(points, { xLabel, yLabel, xUnit, yUnit })            -> two measured axes
 *   heat(rows, cols, { unit })                                   -> grid, sequential ramp, scale
 *   funnel(steps, { unit })                                      -> narrowing stages
 *   spark(rows)                                                  -> inline line for a KPI card
 */
(function (window, document) {
  'use strict';

  /* ── helpers ─────────────────────────────────────────────────────────────── */

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (m) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
    });
  }
  function num(v) { return Number(v || 0).toLocaleString('en-US'); }
  function pct(a, b) { return b > 0 ? Math.max(0, Math.min(100, (a / b) * 100)) : 0; }
  function share(a, b) { return b > 0 ? Math.round((a / b) * 100) : 0; }

  /* Axis numbers are short: 4,000 becomes 4K, 1,250,000 becomes 1.3M. A tick label is a scale,
     not a figure, so it is rounded; the figure itself is printed in the card's head or legend. */
  function tick(v) {
    var x = Math.abs(Number(v) || 0);
    if (x >= 1e6) return (v / 1e6).toFixed(x >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
    if (x >= 1e4) return Math.round(v / 1e3) + 'K';
    if (x >= 1e3) return (v / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    return num(Math.round(v * 10) / 10);
  }

  /* A round maximum and four steps to it, so the top gridline is a number a reader can hold. */
  function niceMax(v) {
    if (!(v > 0)) return 1;
    var exp = Math.pow(10, Math.floor(Math.log(v) / Math.LN10));
    var f = v / exp;
    var step = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
    return step * exp;
  }
  /* Four steps where four divides the round maximum evenly, five where it does not: 5,000 splits
     as 1,000 a step and 4,574 splits as 1,000 a step too, while 2,500 would print 625s. */
  function axisTicks(max, count) {
    var top = niceMax(max);
    var steps = count || 4;
    if (!count) {
      var per = top / steps;
      var mag = Math.pow(10, Math.floor(Math.log(per) / Math.LN10));
      var lead = per / mag;
      if (Math.abs(lead - Math.round(lead)) > 1e-9) steps = 5;
    }
    var out = [];
    for (var i = 0; i <= steps; i++) out.push(top * i / steps);
    return { top: top, values: out };
  }

  /* The colour a series takes when the caller names none. It used to cycle --v1..--v6, so the
     same hue meant "other faculties" in one card and "with a country recorded" in the next.
     Now it is the rule set in js/dash-viz.js: a composition takes the quiet ramp in the order it
     is given (callers sort by size, so index is rank), and the subject of a card takes the
     accent through V.subject() at the call site, where the reason for it is visible. */
  function hue(i) {
    var V = window.HYT_VIZ;
    return V ? V.ramp(i) : 'var(--viz-quiet-3)';
  }

  /* R2/R3 at the call site: hand this the segments and the index of the one the card's figure
     names, and it returns the same segments with .color filled in — accent on the subject, the
     quiet ramp on the rest. opts.ramp false is a labelled comparison, which takes one tone. */
  function subject(segs, opts) {
    var V = window.HYT_VIZ;
    return V ? V.subject(segs, opts) : segs;
  }

  function field() {
    var V = window.HYT_VIZ;
    return V ? V.field() : 'var(--viz-quiet-3)';
  }

  function unitLine(unit) { return unit ? '<span class="hyt-vunit">' + esc(unit) + '</span>' : ''; }

  /* ── panel and legend ────────────────────────────────────────────────────── */

  /* The x axis under a plot. At 375px a twelve-label axis has about 18px a column, where "May"
     wraps into "Ma" and "y", so a crowded axis turns its labels and a sparse one does not: four
     group names on a paired column set read better flat than tilted into each other. */
  function xaxis(labels, cls) {
    var many = labels.length > 6 ? ' data-many="1"' : '';
    return '<div class="hyt-vxaxis' + (cls ? ' ' + cls : '') + '" aria-hidden="true"' + many + '>'
      + labels.map(function (l) { return '<span>' + esc(l) + '</span>'; }).join('') + '</div>';
  }

  function card(o) {
    if (!o || !o.body) return '';
    /* A card that names its own subtitle keeps it; a card that only passes a source sentence gets
       that sentence in the subtitle's place. The paragraph that used to sit under the plot - a
       "Plots ..." line explaining what the shape already says - is gone from every card on this
       board: the title, the subtitle and the axis are where a chart says what it is. */
    var sub = o.sub || o.source || '';
    return '<figure class="hyt-vcard' + (o.span ? ' is-span-' + esc(o.span) : '') + (o.cls ? ' ' + esc(o.cls) : '') + '"'
      + (o.id ? ' id="' + esc(o.id) + '"' : '')
      + ' role="group" aria-label="' + esc(o.title) + '">'
      + '<div class="hyt-vhead"><h3>' + esc(o.title) + '</h3>'
      + (sub ? '<p>' + esc(sub) + '</p>' : '')
      + '</div>'
      + figure(o.figure)
      + (o.legend || '')
      + '<div class="hyt-vbody">' + o.body + '</div>'
      + '</figure>';
  }

  /* items: [{ label, value, color }]. share: print each item's part of the total as a percentage.
     unit: the thing counted, printed once at the end of the list. */
  function legend(items, o) {
    o = o || {};
    items = (items || []).filter(Boolean);
    if (!items.length) return '';
    var total = items.reduce(function (t, it) { return t + Number(it.value || 0); }, 0);
    /* A series legend names the colour, not a figure: when the item carries no value the entry
       prints the label alone instead of a 0 that looks like a reading. */
    var counted = items.some(function (it) { return it.value !== '' && it.value != null; });
    return '<ul class="hyt-vlegend">' + items.map(function (it, i) {
      var hasValue = it.value !== '' && it.value != null;
      return '<li><i style="--c:' + (it.color || hue(i)) + '"></i>'
        + '<span>' + esc(it.label) + '</span>'
        + (hasValue ? '<b>' + num(it.value) + (o.share ? ' <em>' + share(it.value, total) + '%</em>' : '') + '</b>' : '<b aria-hidden="true"></b>')
        + '</li>';
    }).join('') + '</ul>';
  }

  /* R1. o.figure is { value, label }: the card's answer, and the line that says what it counts.
     A figure with no label is not printed — an unexplained number is the thing this rule is for.
     A card whose shape prints its own figure in the middle (donut, gauge, ring) passes none. */
  function figure(f) {
    if (!f || !f.label) return '';
    var V = window.HYT_VIZ;
    if (V) return V.figure(f.value, f.label);
    return '<p class="hyt-vfigure"><b>' + esc(f.value) + '</b><span>' + esc(f.label) + '</span></p>';
  }

  function empty(text) { return '<p class="hyt-vempty">' + esc(text) + '</p>'; }

  /* A plot box with a labelled y axis on the left and an x axis under it. Everything inside is
     positioned in percentages, so the frame is the same code at 375 and at 1440. */
  function frame(o) {
    var y = axisTicks(o.max, o.steps || 4);
    var ticksHtml = y.values.slice().reverse().map(function (v) {
      return '<span>' + esc(o.yFormat ? o.yFormat(v) : tick(v)) + '</span>';
    }).join('');
    return '<div class="hyt-vframe" style="--hyt-vh:' + (o.height || 150) + 'px">'
      + '<div class="hyt-vyaxis" aria-hidden="true">' + ticksHtml + '</div>'
      + '<div class="hyt-vplot">'
      + '<div class="hyt-vgridlines" aria-hidden="true">' + y.values.map(function () { return '<i></i>'; }).join('') + '</div>'
      + (o.inner || '')
      + '</div></div>'
      + (o.xLabels && o.xLabels.length
        ? xaxis(o.xLabels)
        : '')
      + (o.yUnit ? '<p class="hyt-vaxname">' + esc(o.yUnit) + '</p>' : '');
  }

  /* ── composition ─────────────────────────────────────────────────────────── */

  /* Segments around one circle. r=42 inside a 100 box, so the circumference is 2*pi*42. */
  function arcs(segs, total) {
    var r = 42, c = 2 * Math.PI * r, start = 0, out = '';
    segs.forEach(function (s, i) {
      var len = total > 0 ? (Number(s.value) / total) * c : 0;
      if (len <= 0) return;
      var gap = segs.length > 1 ? Math.min(1.8, len * 0.28) : 0;
      out += '<circle class="hyt-varc" cx="50" cy="50" r="' + r + '" stroke="' + (s.color || hue(i)) + '"'
        + ' stroke-dasharray="' + Math.max(0, len - gap).toFixed(2) + ' ' + (c - Math.max(0, len - gap)).toFixed(2) + '"'
        + ' stroke-dashoffset="' + (-start).toFixed(2) + '"/>';
      start += len;
    });
    return out;
  }

  function donut(segs, o) {
    o = o || {};
    segs = (segs || []).filter(function (s) { return Number(s.value) > 0; });
    var total = segs.reduce(function (t, s) { return t + Number(s.value); }, 0);
    if (!(total > 0)) return empty(o.emptyText || 'Nothing to split yet.');
    var body = '<div class="hyt-vdonut"><div class="hyt-vring">'
      + '<svg viewBox="0 0 100 100" aria-hidden="true">'
      + '<circle class="hyt-vring-bg" cx="50" cy="50" r="42"/>' + arcs(segs, total) + '</svg>'
      + '<div class="hyt-vring-mid"><b>' + esc(o.big == null ? num(total) : o.big) + '</b>'
      + (o.small ? '<span>' + esc(o.small) + '</span>' : '') + '</div></div>'
      + legend(segs, { share: true })
      + '</div>';
    return body;
  }

  /* One 100% bar, split by part. For a composition whose parts are few and ordered. */
  function stack(segs, o) {
    o = o || {};
    segs = (segs || []).filter(function (s) { return Number(s.value) > 0; });
    var total = segs.reduce(function (t, s) { return t + Number(s.value); }, 0);
    if (!(total > 0)) return empty(o.emptyText || 'Nothing to split yet.');
    return '<div class="hyt-vstack" role="img" aria-label="' + esc(segs.map(function (s) { return s.label + ' ' + num(s.value); }).join(', ')) + '">'
      + segs.map(function (s, i) {
        return '<i style="--w:' + pct(s.value, total).toFixed(2) + '%;--c:' + (s.color || hue(i)) + '" title="' + esc(s.label + ': ' + num(s.value)) + '"></i>';
      }).join('') + '</div>'
      + legend(segs, { share: true });
  }

  /* Blocks whose area is their value. Sorted descending; the two halves of each rectangle are
     split by area, so a big block is visibly big and the labels stay on top of it. */
  function squarify(items, x, y, w, h, out) {
    if (!items.length) return;
    if (items.length === 1) { out.push({ item: items[0], x: x, y: y, w: w, h: h }); return; }
    var total = items.reduce(function (t, it) { return t + Number(it.value); }, 0);
    var acc = 0, cut = 0;
    for (var i = 0; i < items.length - 1; i++) {
      acc += Number(items[i].value);
      cut = i + 1;
      if (acc >= total / 2) break;
    }
    var a = items.slice(0, cut), b = items.slice(cut);
    var aTotal = a.reduce(function (t, it) { return t + Number(it.value); }, 0);
    var f = total > 0 ? aTotal / total : 0.5;
    if (w >= h) {
      squarify(a, x, y, w * f, h, out);
      squarify(b, x + w * f, y, w * (1 - f), h, out);
    } else {
      squarify(a, x, y, w, h * f, out);
      squarify(b, x, y + h * f, w, h * (1 - f), out);
    }
  }

  function treemap(rows, o) {
    o = o || {};
    rows = (rows || []).filter(function (r) { return Number(r.value) > 0; })
      .slice().sort(function (a, b) { return b.value - a.value; });
    if (!rows.length) return empty(o.emptyText || 'Nothing to plot yet.');
    var total = rows.reduce(function (t, r) { return t + Number(r.value); }, 0);
    var out = [];
    squarify(rows, 0, 0, 100, 100, out);
    return '<div class="hyt-vtreemap" role="img" aria-label="' + esc(rows.map(function (r) { return (r.full || r.label) + ' ' + num(r.value); }).join(', ')) + '">'
      + out.map(function (b, i) {
        /* A block only carries text when it has room for it: the label when the block is
           taller than two lines, the count as well once it clears both. A block too small
           for either stays a plain coloured block instead of showing a clipped label. */
        var area = b.w * b.h;
        var showLabel = area >= 120 && b.h >= 9 && b.w >= 11;
        var showValue = area >= 260 && b.h >= 13 && b.w >= 13;
        /* The ink follows the block's own weight: the accent takes the palette's ink for a
           filled surface, the heaviest quiet step still carries white, and everything lighter
           carries the card's own foreground. A white label on a 22%-ink block is invisible. */
        var tone = b.item.color || hue(i);
        var ink = i === 0 ? ' is-accent' : (i >= 2 ? ' is-soft' : '');
        return '<div class="hyt-vtile' + (area < 260 ? ' is-tight' : '') + ink + '" style="--x:' + b.x.toFixed(2) + '%;--y:' + b.y.toFixed(2) + '%;--w:' + b.w.toFixed(2) + '%;--h:' + b.h.toFixed(2) + '%;--c:' + tone + '" title="' + esc((b.item.full || b.item.label) + ': ' + num(b.item.value) + ' ' + (o.unit || '')) + '">'
          + (showLabel ? '<b>' + esc(b.item.label) + '</b>' : '')
          + (showValue ? '<span>' + num(b.item.value) + '</span>' : '')
          + '</div>';
      }).join('') + '</div>'
      + '<p class="hyt-vfoot">' + num(total) + ' ' + esc(o.unit || '') + ' across ' + rows.length + ' blocks</p>';
  }

  /* ── comparison ──────────────────────────────────────────────────────────── */

  function hbar(rows, o) {
    o = o || {};
    rows = (rows || []).filter(function (r) { return Number(r.value) >= 0; });
    if (!rows.length) return empty(o.emptyText || 'Nothing to plot yet.');
    var max = o.max || rows.reduce(function (m, r) { return Math.max(m, Number(r.value) || 0); }, 0) || 1;
    return '<div class="hyt-vhbars">' + rows.map(function (r, i) {
      return '<div class="hyt-vhbar">'
        + '<span class="hyt-vhbar-name">' + esc(r.label) + '</span>'
        + '<span class="hyt-vhbar-track"><i style="--w:' + pct(r.value, max).toFixed(1) + '%;--c:' + (r.color || hue(i)) + '"></i></span>'
        + '<em class="hyt-vhbar-value">' + num(r.value) + '</em>'
        + '</div>';
    }).join('') + '</div>'
      + (o.unit ? '<p class="hyt-vfoot">' + esc(o.unit) + ' · longest bar ' + num(max) + '</p>' : '');
  }

  /* rows: [{ label, values: [n, n] }], keys: [{ label }]. Grouped columns, one group per label. */
  function pairedCols(rows, o) {
    o = o || {};
    rows = (rows || []).filter(Boolean);
    var keys = (o.keys || []).filter(Boolean);
    if (!rows.length || keys.length < 2) return empty(o.emptyText || 'Needs two series to compare.');
    var max = 0;
    rows.forEach(function (r) { (r.values || []).forEach(function (v) { max = Math.max(max, Number(v) || 0); }); });
    if (!(max > 0)) return empty(o.emptyText || 'Nothing to plot yet.');
    var y = axisTicks(max, o.steps || 4);
    return '<div class="hyt-vframe" style="--hyt-vh:' + (o.height || 150) + 'px">'
      + '<div class="hyt-vyaxis" aria-hidden="true">' + y.values.slice().reverse().map(function (v) { return '<span>' + tick(v) + '</span>'; }).join('') + '</div>'
      + '<div class="hyt-vplot"><div class="hyt-vgridlines" aria-hidden="true">' + y.values.map(function () { return '<i></i>'; }).join('') + '</div>'
      + '<div class="hyt-vgroups">' + rows.map(function (r) {
        return '<div class="hyt-vgroup">' + keys.map(function (k, ki) {
          var v = Number((r.values || [])[ki] || 0);
          return '<i style="--h:' + pct(v, y.top).toFixed(1) + '%;--c:' + (k.color || hue(ki)) + '" title="' + esc(r.label + ' · ' + k.label + ': ' + num(v)) + '"></i>';
        }).join('') + '</div>';
      }).join('') + '</div></div></div>'
      + xaxis(rows.map(function (r) { return r.label; }))
      + legend(keys.map(function (k, ki) { return { label: k.label, value: '', color: k.color || hue(ki) }; }), {})
      + (o.unit ? '<p class="hyt-vaxname">' + esc(o.unit) + '</p>' : '');
  }

  /* rows: [{ label, parts: [n, n, ...] }], keys: [{ label }]. Columns stacked by part. */
  function stackCols(rows, o) {
    o = o || {};
    rows = (rows || []).filter(Boolean);
    var keys = (o.keys || []).filter(Boolean);
    if (!rows.length || !keys.length) return empty(o.emptyText || 'Nothing to plot yet.');
    var totals = rows.map(function (r) { return (r.parts || []).reduce(function (t, v) { return t + (Number(v) || 0); }, 0); });
    var max = Math.max.apply(null, totals.concat([0]));
    if (!(max > 0)) return empty(o.emptyText || 'Nothing to plot yet.');
    var y = axisTicks(max, o.steps || 4);
    var totalsByKey = keys.map(function (k, ki) {
      return { label: k.label, value: rows.reduce(function (t, r) { return t + (Number((r.parts || [])[ki]) || 0); }, 0), color: k.color || hue(ki) };
    });
    return '<div class="hyt-vframe" style="--hyt-vh:' + (o.height || 170) + 'px">'
      + '<div class="hyt-vyaxis" aria-hidden="true">' + y.values.slice().reverse().map(function (v) { return '<span>' + tick(v) + '</span>'; }).join('') + '</div>'
      + '<div class="hyt-vplot"><div class="hyt-vgridlines" aria-hidden="true">' + y.values.map(function () { return '<i></i>'; }).join('') + '</div>'
      + '<div class="hyt-vgroups">' + rows.map(function (r) {
        return '<div class="hyt-vgroup is-stacked" style="--h:' + pct(totals[rows.indexOf(r)], y.top).toFixed(1) + '%">' + keys.map(function (k, ki) {
          var v = Number((r.parts || [])[ki] || 0);
          return '<i style="--h:' + pct(v, totals[rows.indexOf(r)] || 1).toFixed(2) + '%;--c:' + (k.color || hue(ki)) + '" title="' + esc(r.label + ' · ' + k.label + ': ' + num(v)) + '"></i>';
        }).reverse().join('') + '</div>';
      }).join('') + '</div></div></div>'
      + xaxis(rows.map(function (r) { return r.label; }))
      + legend(totalsByKey, {})
      + (o.unit ? '<p class="hyt-vaxname">' + esc(o.unit) + '</p>' : '');
  }

  /* Rows as a share of a whole, with the percentage beside the bar. For "how much of each group
     reaches the next step", which is a different question from "which group is biggest". */
  function progress(rows, o) {
    o = o || {};
    rows = (rows || []).filter(Boolean);
    if (!rows.length) return empty(o.emptyText || 'Nothing to measure yet.');
    return '<div class="hyt-vprog">' + rows.map(function (r, i) {
      var p = pct(r.value, r.total);
      return '<div class="hyt-vprog-row">'
        + '<span class="hyt-vprog-name">' + esc(r.label) + '</span>'
        + '<span class="hyt-vprog-track"><i style="--w:' + p.toFixed(1) + '%;--c:' + (r.color || hue(i)) + '"></i></span>'
        + '<b>' + Math.round(p) + '%</b>'
        + '<em>' + num(r.value) + ' of ' + num(r.total) + '</em>'
        + '</div>';
    }).join('') + '</div>'
      + (o.unit ? '<p class="hyt-vfoot">' + esc(o.unit) + '</p>' : '');
  }

  /* ── direction over time ─────────────────────────────────────────────────── */

  function pathFor(points, W, H) {
    return points.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(2) + ' ' + p[1].toFixed(2); }).join(' ');
  }

  /* series: [{ label, points: [n, ...] }] — every series shares xLabels and has the same length. */
  function line(series, o) {
    o = o || {};
    series = (series || []).filter(function (s) { return s && s.points && s.points.length >= 2; });
    if (!series.length) return empty(o.emptyText || 'Not enough real points to draw a line.');
    var len = series[0].points.length;
    if (series.some(function (s) { return s.points.length !== len; })) return empty('The series do not share the same dates.');
    var max = 0;
    series.forEach(function (s) { s.points.forEach(function (v) { max = Math.max(max, Number(v) || 0); }); });
    if (!(max > 0)) return empty(o.emptyText || 'Nothing to plot yet.');
    var y = axisTicks(max, o.steps || 4);
    var W = 100, H = 100;
    var inner = '<svg class="hyt-vline" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">'
      + series.map(function (s, si) {
        var pts = s.points.map(function (v, i) {
          return [len === 1 ? 0 : i * W / (len - 1), H - (Number(v) / y.top) * H];
        });
        return '<path d="' + pathFor(pts, W, H) + '" fill="none" stroke="' + (s.color || hue(si)) + '" vector-effect="non-scaling-stroke" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';
      }).join('') + '</svg>'
      + (o.points
        ? '<div class="hyt-vdots">' + series.map(function (s, si) {
          return s.points.map(function (v, i) {
            return '<i style="--x:' + (len === 1 ? 0 : i * 100 / (len - 1)).toFixed(2) + '%;--y:' + (100 - (Number(v) / y.top) * 100).toFixed(2) + '%;--c:' + (s.color || hue(si)) + '"></i>';
          }).join('');
        }).join('') + '</div>'
        : '');
    return frame({ max: max, steps: o.steps, inner: inner, xLabels: o.xLabels, yUnit: o.unit, height: o.height || 160 })
      + (series.length > 1 ? legend(series.map(function (s, si) { return { label: s.label, value: '', color: s.color || hue(si) }; }), {}) : '');
  }

  /* rows: [n, ...] filled to the baseline. For a running total, where the area is the quantity. */
  function area(rows, o) {
    o = o || {};
    rows = (rows || []).filter(function (v) { return isFinite(Number(v)); });
    if (rows.length < 2) return empty(o.emptyText || 'Not enough real points to draw an area.');
    var max = Math.max.apply(null, rows.map(Number).concat([0]));
    if (!(max > 0)) return empty(o.emptyText || 'Nothing to plot yet.');
    var y = axisTicks(max, o.steps || 4);
    var len = rows.length;
    var pts = rows.map(function (v, i) { return [i * 100 / (len - 1), 100 - (Number(v) / y.top) * 100]; });
    var d = pathFor(pts, 100, 100);
    var inner = '<svg class="hyt-varea" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">'
      + '<path d="' + d + ' L100 100 L0 100 Z" fill="' + (o.color || 'var(--viz-accent)') + '" fill-opacity="0.18"/>'
      + '<path d="' + d + '" fill="none" stroke="' + (o.color || 'var(--viz-accent)') + '" vector-effect="non-scaling-stroke" stroke-width="2"/>'
      + '</svg>';
    return frame({ max: max, steps: o.steps, inner: inner, xLabels: o.xLabels, yUnit: o.unit, height: o.height || 160 });
  }

  /* A small line for a KPI card: no axes, no labels, only the shape of the last few readings. */
  function spark(rows, o) {
    o = o || {};
    rows = (rows || []).filter(function (v) { return isFinite(Number(v)); });
    if (rows.length < 3) return '';
    var max = Math.max.apply(null, rows.map(Number).concat([0]));
    if (!(max > 0)) return '';
    var len = rows.length;
    var pts = rows.map(function (v, i) { return [i * 100 / (len - 1), 100 - (Number(v) / max) * 88 - 6]; });
    return '<span class="hyt-vspark" role="img" aria-label="' + esc(o.label || 'Last ' + len + ' readings') + '">'
      + '<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">'
      + '<path d="' + pathFor(pts, 100, 100) + ' L100 100 L0 100 Z" fill="' + (o.color || 'var(--viz-accent)') + '" fill-opacity="0.16"/>'
      + '<path d="' + pathFor(pts, 100, 100) + '" fill="none" stroke="' + (o.color || 'var(--viz-accent)') + '" vector-effect="non-scaling-stroke" stroke-width="2"/>'
      + '</svg></span>';
  }

  /* ── concentration and distribution ──────────────────────────────────────── */

  /* Bars, sorted, with the running share drawn over them on a 0-100% axis. Answers "how much of
     the total sits in the first few", which a plain bar chart does not. */
  function pareto(rows, o) {
    o = o || {};
    rows = (rows || []).filter(function (r) { return Number(r.value) > 0; })
      .slice().sort(function (a, b) { return b.value - a.value; });
    if (rows.length < 3) return empty(o.emptyText || 'Needs at least three categories.');
    var drawn = rows.reduce(function (t, r) { return t + Number(r.value); }, 0);
    /* o.total is the whole population the line is a share of. Without it the line would climb to
       100% over the bars drawn and claim the tail does not exist. */
    var total = Number(o.total) > 0 ? Number(o.total) : drawn;
    var max = rows[0].value;
    var y = axisTicks(max, 4);
    var run = 0;
    var cum = rows.map(function (r) { run += Number(r.value); return pct(run, total); });
    var pts = cum.map(function (c, i) { return [(i + 0.5) * 100 / rows.length, 100 - c]; });
    return '<div class="hyt-vframe is-pareto" style="--hyt-vh:' + (o.height || 165) + 'px">'
      + '<div class="hyt-vyaxis" aria-hidden="true">' + y.values.slice().reverse().map(function (v) { return '<span>' + tick(v) + '</span>'; }).join('') + '</div>'
      + '<div class="hyt-vplot"><div class="hyt-vgridlines" aria-hidden="true">' + y.values.map(function () { return '<i></i>'; }).join('') + '</div>'
      + '<div class="hyt-vgroups">' + rows.map(function (r, i) {
        return '<div class="hyt-vgroup"><i style="--h:' + pct(r.value, y.top).toFixed(1) + '%;--c:' + (r.color || hue(i)) + '" title="' + esc(r.label + ': ' + num(r.value)) + '"></i></div>';
      }).join('') + '</div>'
      + '<svg class="hyt-vline is-overlay" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">'
      + '<path d="' + pathFor(pts, 100, 100) + '" fill="none" stroke="' + (o.lineColor || 'var(--viz-quiet-5)') + '" vector-effect="non-scaling-stroke" stroke-width="2"/>'
      + '</svg></div>'
      + '<div class="hyt-vyaxis is-right" aria-hidden="true"><span>100%</span><span>75%</span><span>50%</span><span>25%</span><span>0%</span></div>'
      + '</div>'
      + xaxis(rows.map(function (r) { return r.label; }))
      + '<p class="hyt-vaxname">' + esc(o.unit || '') + ' · bars; line is the running share of ' + num(total) + (total > drawn ? ' (' + num(drawn) + ' of them in the bars)' : '') + '</p>';
  }

  /* points: [{ x, y, label }] — two measured axes, one dot per item. */
  function scatter(points, o) {
    o = o || {};
    points = (points || []).filter(function (p) { return isFinite(Number(p.x)) && isFinite(Number(p.y)); });
    if (points.length < 3) return empty(o.emptyText || 'Needs at least three pairs to compare.');
    var xMax = Math.max.apply(null, points.map(function (p) { return Number(p.x); }));
    var yMax = Math.max.apply(null, points.map(function (p) { return Number(p.y); }));
    var x = axisTicks(xMax, 4), y = axisTicks(yMax, 4);
    return '<div class="hyt-vscatter">'
      + '<div class="hyt-vyaxis" aria-hidden="true">' + y.values.slice().reverse().map(function (v) { return '<span>' + tick(v) + '</span>'; }).join('') + '</div>'
      + '<div class="hyt-vplot">'
      + '<div class="hyt-vgridlines" aria-hidden="true">' + y.values.map(function () { return '<i></i>'; }).join('') + '</div>'
      + '<div class="hyt-vdots">' + points.map(function (p) {
        return '<i style="--x:' + pct(p.x, x.top).toFixed(2) + '%;--y:' + (100 - pct(p.y, y.top)).toFixed(2) + '%;--c:var(--viz-quiet-4)" title="' + esc(p.label + ': ' + num(p.x) + ' ' + (o.xUnit || '') + ', ' + num(p.y) + ' ' + (o.yUnit || '')) + '"></i>';
      }).join('') + '</div></div></div>'
      + xaxis(x.values.map(tick))
      + '<p class="hyt-vaxname">' + esc(o.yLabel || '') + ' (up) against ' + esc(o.xLabel || '') + ' (across) · ' + points.length + ' countries</p>';
  }

  /* A grid of cells: rows down, columns across, tone from one sequential ramp. */
  function heat(rows, cols, o) {
    o = o || {};
    rows = (rows || []).filter(Boolean);
    cols = (cols || []).filter(Boolean);
    if (!rows.length || !cols.length) return empty(o.emptyText || 'Nothing to plot yet.');
    var max = 0;
    rows.forEach(function (r) { (r.values || []).forEach(function (v) { max = Math.max(max, Number(v) || 0); }); });
    if (!(max > 0)) return empty(o.emptyText || 'Nothing to plot yet.');
    return '<div class="hyt-vheat" style="--cols:' + cols.length + '">'
      + '<span class="hyt-vheat-corner"></span>'
      + cols.map(function (c) { return '<em>' + esc(c) + '</em>'; }).join('')
      + rows.map(function (r) {
        return '<span class="hyt-vheat-row">' + esc(r.label) + '</span>' + cols.map(function (c, i) {
          var v = Number((r.values || [])[i] || 0);
          return '<i class="hyt-vheat-cell" style="--t:' + Math.round(pct(v, max)) + '%" title="' + esc(r.label + ' ' + c + ': ' + num(v) + ' ' + (o.unit || '')) + '"></i>';
        }).join('');
      }).join('')
      + '</div>'
      + '<div class="hyt-vheat-scale"><span>0</span><i></i><i></i><i></i><i></i><i></i><span>' + num(max) + ' ' + esc(o.unit || '') + '</span></div>';
  }

  /* Narrowing stages: each step is a share of the first. */
  function funnel(steps, o) {
    o = o || {};
    steps = (steps || []).filter(function (s) { return Number(s.value) > 0; });
    if (steps.length < 2) return empty(o.emptyText || 'Needs at least two stages.');
    var top = Number(steps[0].value);
    return '<div class="hyt-vfunnel">' + steps.map(function (s, i) {
      var p = pct(s.value, top);
      return '<div class="hyt-vfunnel-row">'
        + '<span class="hyt-vfunnel-name">' + esc(s.label) + '</span>'
        + '<span class="hyt-vfunnel-track"><i style="--w:' + Math.max(3, p).toFixed(1) + '%;--c:' + (s.color || hue(i)) + '"></i>'
        + '<b>' + num(s.value) + '</b></span>'
        + '<em>' + Math.round(p) + '% of ' + esc(o.from || 'the first step') + '</em>'
        + '</div>';
    }).join('') + '</div>'
      + (o.unit ? '<p class="hyt-vfoot">' + esc(o.unit) + '</p>' : '');
  }

  /* ── single figure ───────────────────────────────────────────────────────── */

  /* A 270-degree gauge with five tick marks, the share in the middle, and the two real numbers
     under it. Only for a ratio the data holds: value out of total. */
  function gauge(o) {
    var value = Number(o.value), total = Number(o.total);
    if (!(total > 0) || !(value >= 0)) return empty(o.emptyText || 'There is no total to measure against.');
    var p = pct(value, total);
    var r = 40, c = 2 * Math.PI * r;
    var arc = c * 0.75;
    var ticks = [];
    for (var i = 0; i <= 4; i++) {
      var a = (-225 + (270 * i / 4)) * Math.PI / 180;
      ticks.push('<line x1="' + (50 + Math.cos(a) * 44).toFixed(2) + '" y1="' + (50 + Math.sin(a) * 44).toFixed(2)
        + '" x2="' + (50 + Math.cos(a) * 48).toFixed(2) + '" y2="' + (50 + Math.sin(a) * 48).toFixed(2) + '"/>');
    }
    return '<div class="hyt-vgauge">'
      + '<svg viewBox="0 0 100 100" aria-hidden="true">'
      + '<g class="hyt-vgauge-ticks">' + ticks.join('') + '</g>'
      + '<circle class="hyt-vgauge-bg" cx="50" cy="50" r="' + r + '" stroke-dasharray="' + arc.toFixed(2) + ' ' + c.toFixed(2) + '" transform="rotate(135 50 50)"/>'
      + '<circle class="hyt-vgauge-fill" cx="50" cy="50" r="' + r + '" stroke="' + (o.color || 'var(--viz-accent)') + '" stroke-dasharray="' + (arc * p / 100).toFixed(2) + ' ' + c.toFixed(2) + '" transform="rotate(135 50 50)"/>'
      + '</svg>'
      + '<div class="hyt-vgauge-mid"><b>' + (o.big == null ? Math.round(p) + '%' : esc(o.big)) + '</b>'
      + (o.label ? '<span>' + esc(o.label) + '</span>' : '') + '</div>'
      + '</div>'
      + '<p class="hyt-vfoot">' + num(value) + ' of ' + num(total) + (o.unit ? ' ' + esc(o.unit) : '') + '</p>';
  }

  /* ── radar ───────────────────────────────────────────────────────────────── */

  /* axes: ['General', 'Business', ...] — series: [{ label, points: [n per axis] }], all on one
     scale (the largest value sets the outer ring). Labels sit outside the ring in HTML. */
  function radar(axes, series, o) {
    o = o || {};
    axes = (axes || []).filter(Boolean);
    series = (series || []).filter(function (s) { return s && s.points && s.points.length === axes.length; });
    if (axes.length < 3 || !series.length) return empty(o.emptyText || 'Needs at least three axes and one series.');
    var max = o.max || 0;
    if (!max) series.forEach(function (s) { s.points.forEach(function (v) { max = Math.max(max, Number(v) || 0); }); });
    if (!(max > 0)) return empty(o.emptyText || 'Nothing to plot yet.');
    var n = axes.length;
    /* 32 of the 100 box is the ring; the rest is the room the axis names need. The names are
       HTML on top of the same box, so they stay at their own size and cannot leave the card. */
    function xy(i, frac) {
      var a = (-90 + (360 * i / n)) * Math.PI / 180;
      return [50 + Math.cos(a) * 31 * frac, 50 + Math.sin(a) * 31 * frac];
    }
    var rings = [0.25, 0.5, 0.75, 1].map(function (f) {
      var pts = axes.map(function (_, i) { return xy(i, f).map(function (v) { return v.toFixed(2); }).join(','); }).join(' ');
      return '<polygon points="' + pts + '" class="hyt-vradar-ring"/>';
    }).join('');
    var spokes = axes.map(function (_, i) {
      var p = xy(i, 1);
      return '<line x1="50" y1="50" x2="' + p[0].toFixed(2) + '" y2="' + p[1].toFixed(2) + '" class="hyt-vradar-spoke"/>';
    }).join('');
    var shapes = series.map(function (s, si) {
      var pts = s.points.map(function (v, i) { return xy(i, pct(v, max) / 100).map(function (x) { return x.toFixed(2); }).join(','); }).join(' ');
      return '<polygon points="' + pts + '" fill="' + (s.color || hue(si)) + '" fill-opacity="0.16" stroke="' + (s.color || hue(si)) + '" stroke-width="2"/>';
    }).join('');
    var labels = axes.map(function (a, i) {
      var p = xy(i, 1.52);
      return '<span style="--x:' + p[0].toFixed(1) + '%;--y:' + p[1].toFixed(1) + '%">' + esc(a) + '</span>';
    }).join('');
    return '<div class="hyt-vradar"><div class="hyt-vradar-box">'
      + '<svg viewBox="0 0 100 100" aria-hidden="true">' + rings + spokes + shapes + '</svg>'
      + '<div class="hyt-vradar-labels">' + labels + '</div>'
      + '</div></div>'
      + legend(series.map(function (s, si) { return { label: s.label, value: '', color: s.color || hue(si) }; }), {})
      + (o.unit ? '<p class="hyt-vaxname">' + esc(o.unit) + ' · outer ring is ' + num(max) + '</p>' : '');
  }

  window.HYT_VOCAB = {
    card: card, legend: legend, empty: empty, frame: frame,
    donut: donut, stack: stack, treemap: treemap, hbar: hbar, pairedCols: pairedCols, stackCols: stackCols,
    progress: progress, line: line, area: area, spark: spark, pareto: pareto, scatter: scatter,
    heat: heat, funnel: funnel, gauge: gauge, radar: radar,
    esc: esc, num: num, pct: pct, share: share, tick: tick, niceMax: niceMax, axisTicks: axisTicks,
    hue: hue, subject: subject, field: field, figure: figure
  };
})(window, document);
