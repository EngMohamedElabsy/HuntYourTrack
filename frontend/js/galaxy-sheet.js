/* What a galaxy node IS, on the card, plus a selected node you can see in the graph.
 *
 * Tapping a node marks it in the canvas (a filled amber node with a halo, drawn on an
 * overlay that follows the same zoom and pan), flies in, and opens a card that names
 * the node, its full ancestry as tappable crumbs, and how much sits under it.
 *
 * Mobile: the card rises from the bottom, above the dock, with the close under the
 * content. Desktop: a panel on the right with the same close at the bottom.
 */
(function (window, document) {
  'use strict';

  var ACCENT = '#F59E0B';
  var sheet = null, overlay = null, octx = null, selected = null, raf = 0;

  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function hunter() { return window.hytHunter || null; }

  function fieldOf(discId) {
    var h = hunter();
    if (!h || !Array.isArray(h.disciplines)) return null;
    return h.disciplines.find(function (d) { return d.id === discId; }) || null;
  }

  function subOf(discId, subId) {
    var f = fieldOf(discId);
    if (!f || !Array.isArray(f.subTracks)) return null;
    return f.subTracks.find(function (s) { return s.id === subId; }) || null;
  }

  function build() {
    if (sheet) return sheet;
    sheet = document.createElement('div');
    sheet.id = 'galaxy-node-sheet';
    sheet.className = 'hyt-galaxy-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'false');
    sheet.setAttribute('aria-hidden', 'true');
    document.body.appendChild(sheet);
    return sheet;
  }

  function ensureOverlay() {
    var canvas = document.getElementById('hunter-radar-canvas');
    if (!canvas || !canvas.parentElement) return false;
    if (overlay && overlay.parentElement === canvas.parentElement) return true;
    overlay = document.createElement('canvas');
    overlay.id = 'galaxy-selection-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;';
    if (getComputedStyle(canvas.parentElement).position === 'static') canvas.parentElement.style.position = 'relative';
    canvas.parentElement.appendChild(overlay);
    octx = overlay.getContext('2d');
    return true;
  }

  function paintSelection() {
    raf = requestAnimationFrame(paintSelection);
    var h = hunter();
    if (!h || !octx || !ensureOverlay()) return;
    var canvas = document.getElementById('hunter-radar-canvas');
    var w = h.width || canvas.clientWidth, ht = h.height || canvas.clientHeight;
    var dpr = window.devicePixelRatio || 1;
    if (overlay.width !== Math.round(w * dpr) || overlay.height !== Math.round(ht * dpr)) {
      overlay.width = Math.round(w * dpr);
      overlay.height = Math.round(ht * dpr);
    }
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    octx.clearRect(0, 0, w, ht);
    if (!selected || !Array.isArray(h.renderedNodes)) return;
    var node = h.renderedNodes.find(function (n) { return n.id === selected.id; });
    if (!node) return;
    var sx = node.x * h.zoom + w / 2 + h.panX;
    var sy = node.y * h.zoom + ht / 2 + h.panY;
    var r = Math.max(10, node.r * h.zoom);
    octx.save();
    octx.beginPath();
    octx.arc(sx, sy, r * 2.4, 0, Math.PI * 2);
    var grad = octx.createRadialGradient(sx, sy, r * 0.4, sx, sy, r * 2.4);
    grad.addColorStop(0, 'rgba(245,158,11,0.42)');
    grad.addColorStop(1, 'rgba(245,158,11,0)');
    octx.fillStyle = grad;
    octx.fill();
    octx.beginPath();
    octx.arc(sx, sy, r, 0, Math.PI * 2);
    octx.fillStyle = ACCENT;
    octx.fill();
    octx.lineWidth = 2.5;
    octx.strokeStyle = '#FFFFFF';
    octx.stroke();
    octx.restore();
  }

  function crumbs(chain) {
    return chain.map(function (c, i) {
      var last = i === chain.length - 1;
      return (i ? '<span class="hyt-crumb-sep" aria-hidden="true">›</span>' : '') +
        '<button type="button" class="hyt-crumb' + (last ? ' is-current' : '') + '" ' +
        (last ? 'aria-current="page"' : 'data-crumb="' + i + '"') + '>' + esc(c.label) + '</button>';
    }).join('');
  }

  function open(info) {
    var el = build();
    var chain = info.chain || [];
    el.innerHTML =
      '<div class="hyt-galaxy-sheet-grip" aria-hidden="true"></div>' +
      '<div class="hyt-galaxy-sheet-body">' +
        '<div class="hyt-crumbs" aria-label="Where this sits">' + crumbs(chain) + '</div>' +
        '<h3 class="hyt-galaxy-sheet-title">' + esc(info.name) + '</h3>' +
        '<p class="hyt-galaxy-sheet-line">' + esc(info.line) + '</p>' +
        (info.count !== null && info.count !== undefined
          ? '<p class="hyt-galaxy-sheet-count"><b>' + Number(info.count).toLocaleString() + '</b> ' + esc(info.countLabel || '') + '</p>'
          : '') +
        (info.list && info.list.length
          ? '<ul class="hyt-galaxy-sheet-list">' + info.list.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'
          : '') +
        (info.href ? '<a class="btn btn-primary btn-sm hyt-galaxy-sheet-link" href="' + esc(info.href) + '">' + esc(info.linkLabel || 'Open') + ' →</a>' : '') +
      '</div>' +
      '<button type="button" class="hyt-galaxy-sheet-close" id="galaxy-sheet-close">Close</button>';

    el.querySelectorAll('[data-crumb]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var c = chain[Number(btn.getAttribute('data-crumb'))];
        if (!c) return;
        var h = hunter();
        if (!h) return;
        if (c.kind === 'field') h.drillToDiscipline(c.id);
        else if (c.kind === 'sub') h.drillToSubTrack({ id: c.id, parentId: c.parentId, name: c.label });
      });
    });
    var close = el.querySelector('#galaxy-sheet-close');
    if (close) close.addEventListener('click', function () { hide(); });

    el.classList.add('is-open');
    el.setAttribute('aria-hidden', 'false');
  }

  function hide() {
    if (!sheet) return;
    sheet.classList.remove('is-open');
    sheet.setAttribute('aria-hidden', 'true');
    selected = null;
  }

  function describeField(disc) {
    var h = hunter();
    var subs = (disc.subTracks || []).map(function (s) { return s.name; }).slice(0, 6);
    return {
      name: disc.name,
      chain: [{ label: 'All fields', kind: 'root' }, { label: disc.name, kind: 'field', id: disc.id }],
      line: 'A field in the catalogue, split into ' + (disc.subTracks || []).length + ' sub-fields.',
      count: disc.trackCount,
      countLabel: 'tracks under this field',
      list: subs,
      href: 'pages/courses.html?q=' + encodeURIComponent(String(disc.name).split('&')[0].trim()),
      linkLabel: 'Browse courses in ' + disc.name
    };
  }

  function describeSub(sub, disc) {
    var tracks = (sub.sampleTracks || []).map(function (t) { return t.title; }).slice(0, 6);
    return {
      name: sub.name,
      chain: [
        { label: 'All fields', kind: 'root' },
        { label: disc ? disc.name : 'Field', kind: 'field', id: disc ? disc.id : '' },
        { label: sub.name, kind: 'sub', id: sub.id, parentId: disc ? disc.id : '' }
      ],
      line: disc ? ('A sub-field of ' + disc.name + '.') : 'A sub-field of the catalogue.',
      count: (sub.sampleTracks || []).length,
      countLabel: 'tracks shown under this sub-field',
      list: tracks,
      href: 'pages/courses.html?q=' + encodeURIComponent(sub.name),
      linkLabel: 'Browse courses in ' + sub.name
    };
  }

  function hook() {
    var h = hunter();
    if (!h || h.__sheetHooked) return !!h;
    h.__sheetHooked = true;

    var click = h.handleNodeClick.bind(h);
    h.handleNodeClick = function (node) {
      selected = { id: node.id };
      click(node);
      if (node.kind === 'discipline') {
        var disc = fieldOf(node.id);
        if (disc) open(describeField(disc));
      } else if (node.kind === 'subtrack') {
        var d = fieldOf(node.parentId) || fieldOf(h.expandedId);
        var s = subOf(node.parentId || h.expandedId, node.id) || node;
        open(describeSub(s, d));
      }
    };

    /* the card goes away when the view leaves the node */
    var reset = h.resetView ? h.resetView.bind(h) : null;
    if (reset) {
      h.resetView = function () { hide(); selected = null; return reset(); };
    }
    var lastZoom = h.zoom;
    setInterval(function () {
      if (!h.zoom) return;
      if (selected && h.zoom < 1.06 && lastZoom >= 1.06) hide();
      lastZoom = h.zoom;
    }, 400);

    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') hide(); });
    ensureOverlay();
    if (!raf) raf = requestAnimationFrame(paintSelection);
    return true;
  }

  function boot() {
    build();
    if (hook()) return;
    var tries = 0;
    var timer = setInterval(function () {
      tries += 1;
      if (hook() || tries > 40) clearInterval(timer);
    }, 250);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 400); });
  else setTimeout(boot, 400);
})(window, document);
