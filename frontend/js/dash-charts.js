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
 * Colours are the page's palette tokens mixed with the card colour; nothing here sets a hex.
 */
(function (window, document) {
  'use strict';

  var MIX = [100, 74, 52, 36, 24];
  function swatch(i) {
    var p = MIX[Math.min(i, MIX.length - 1)];
    return p === 100 ? 'var(--color-primary)' : 'color-mix(in srgb, var(--color-primary) ' + p + '%, var(--color-card))';
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (m) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
    });
  }
  function n(v) { return Number(v || 0).toLocaleString('en-US'); }
  function pct(a, b) { return b > 0 ? Math.max(0, Math.min(100, (a / b) * 100)) : 0; }

  function card(o) {
    return '<figure class="hyt-chart-card hyt-panel-card is-arming"' + (o.id ? ' id="' + esc(o.id) + '"' : '') +
      (o.label ? ' role="group" aria-label="' + esc(o.label) + '"' : '') + ' style="margin:0;">' +
      '<div class="hyt-chart-head"><div><h3>' + esc(o.title) + '</h3>' +
      (o.sub ? '<p class="hyt-chart-sub">' + esc(o.sub) + '</p>' : '') + '</div></div>' +
      o.body +
      (o.source ? '<figcaption class="hyt-chart-src"><b>Plots</b> ' + esc(o.source) + '</figcaption>' : '') +
      '</figure>';
  }

  function empty(text) { return '<p class="hyt-chart-empty">' + esc(text) + '</p>'; }

  function bars(rows, opt) {
    opt = opt || {};
    rows = (rows || []).filter(function (r) { return r && Number(r.value) >= 0; });
    if (!rows.length) return empty('Nothing to plot yet.');
    var max = opt.max || rows.reduce(function (m, r) { return Math.max(m, Number(r.value) || 0); }, 0) || 1;
    return '<div class="hyt-hbars">' + rows.map(function (r) {
      return '<div class="hyt-hbar' + (r.muted ? ' is-muted' : '') + '" title="' + esc(r.label) + ': ' + n(r.value) + '">' +
        '<span class="hyt-hbar-name">' + esc(r.label) + '</span>' +
        '<span class="hyt-hbar-track"><i style="--w:' + pct(Number(r.value), max).toFixed(1) + '%"></i></span>' +
        '<b>' + n(r.value) + '</b></div>';
    }).join('') + '</div>';
  }

  function columns(rows) {
    rows = rows || [];
    if (!rows.length) return empty('Nothing to plot yet.');
    var max = rows.reduce(function (m, r) { return Math.max(m, Number(r.value) || 0); }, 0);
    if (max <= 0) return empty('Nothing to plot yet.');
    return '<div class="hyt-cols" role="img" aria-label="' + esc(rows.map(function (r) { return r.tip || (r.label + ': ' + r.value); }).join('; ')) + '">' +
      rows.map(function (r) {
        var v = Number(r.value) || 0;
        return '<div class="hyt-col' + (v === 0 ? ' is-zero' : '') + '" title="' + esc(r.tip || (r.label + ': ' + n(v))) + '"><i style="--h:' + pct(v, max).toFixed(1) + '%"></i></div>';
      }).join('') + '</div>' +
      '<div class="hyt-cols-axis">' + rows.map(function (r) { return '<span>' + esc(r.axis == null ? '' : r.axis) + '</span>'; }).join('') + '</div>';
  }

  /* segments around one circle. r=42 in a 100 box, so the circumference is 2*pi*42. */
  function arcs(segs, total, flat) {
    var r = 42, c = 2 * Math.PI * r, start = 0, out = '';
    segs.forEach(function (s, i) {
      var len = total > 0 ? (s.value / total) * c : 0;
      if (len <= 0) return;
      var gap = segs.length > 1 ? Math.min(2.2, len * 0.3) : 0;
      flat = flat || segs.length > 1;
      out += '<circle class="hyt-ring-seg' + (flat ? ' is-flat' : '') + '" cx="50" cy="50" r="' + r + '" stroke="' + (s.color || swatch(i)) + '"' +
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
      arcs([{ value: value, color: 'var(--color-primary)' }], total, false) + '</svg>' +
      '<div class="hyt-ring-mid"><b>' + esc(o.big == null ? p + '%' : o.big) + '</b>' + (o.small ? '<span>' + esc(o.small) + '</span>' : '') + '</div></div>';
  }

  function legend(segs) {
    return '<ul class="hyt-legend">' + segs.map(function (s, i) {
      return '<li><i style="--sw:' + (s.color || swatch(i)) + '"></i><span>' + esc(s.label) + '</span><b>' + n(s.value) + '</b></li>';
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
    return '<div class="hyt-stack" role="img" aria-label="' + esc(segs.map(function (s) { return s.label + ' ' + n(s.value); }).join(', ')) + '">' +
      segs.map(function (s, i) { return '<i style="--w:' + pct(s.value, total).toFixed(2) + '%;--sw:' + (s.color || swatch(i)) + '"></i>'; }).join('') + '</div>';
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
      '<path class="hyt-trend-area" d="' + area + '"/><path class="hyt-trend-line" d="' + line + '"/>' +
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

  function reduced() {
    return Boolean(window.HYT_MOTION && window.HYT_MOTION.reduced && window.HYT_MOTION.reduced());
  }

  /* bars and columns start at zero (class is-arming) and grow once; reduced motion shows them as they are */
  function arm(root) {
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

  window.HYT_CHARTS = { trend: trend, lollipop: lollipop, chips: chips, card: card, bars: bars, columns: columns, ring: ring, donut: donut, stack: stack, empty: empty, arm: arm, legend: legend, esc: esc, n: n };
})(window, document);
