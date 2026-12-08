/* HuntYourTrack · track ladders
   The roadmap's layered view. Each track is an authored ladder of layers; every
   course in the catalogue is placed in the layer its subject matter belongs to,
   and standing on a course shows what comes before and after it.
   The ladder is HuntYourTrack's recommended path, not a provider requirement. */
(function () {
/* data lives beside the page tree: pages/*.html sit one level down, root pages do not */
var HYT_DATA_BASE = (function () { return /\/pages\//.test(location.pathname) ? '../data/' : 'data/'; })();
  'use strict';

  var state = { trackId: '', data: null, catalog: [], placed: {}, openLayers: {}, focus: '' };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
    });
  }
  function hay(c) {
    return ((c.title || '') + ' | ' + ((c.skills || []).join(' ')) + ' | ' + (c.description || '')).toLowerCase();
  }
  function patW(p) { return String(p).replace(/[\\b()?]/g, '').length; }

  // The ladder is ours, so a course is placed by what its title says it teaches, not by
  // the track slug the catalogue files it under (those slugs are unreliable: the
  // embedded track, for instance, holds biology and waste-management courses).
  // The most specific layer wins; a deeper layer breaks a tie, so a course titled
  // "Deep Learning with Python" lands in deep learning rather than in Python.
  function matchOne(c, tr) {
    var h = String(c.title || '').toLowerCase();
    var best = null;
    tr.layers.forEach(function (lay) {
      (lay.match.any || []).forEach(function (p) {
        try {
          if (!new RegExp(p, 'i').test(h)) return;
        } catch (e) { return; }
        var spec = patW(p);
        if (!best || spec > best.spec || (spec === best.spec && lay.n > best.layer)) {
          best = { spec: spec, layer: lay.n, trackId: tr.id };
        }
      });
    });
    return best;
  }

  function scoreCourse(c, tr) { return matchOne(c, tr) || { score: 0, layer: null }; }

  function place(catalog, ladders) {
    var placed = {};
    catalog.forEach(function (c) {
      var best = null;
      ladders.tracks.forEach(function (tr, i) {
        var m = matchOne(c, tr);
        if (!m) return;
        var score = m.spec * 100 + m.layer * 4 - i;
        if (!best || score > best.score) best = { score: score, trackId: m.trackId, layer: m.layer };
      });
      if (best) placed[c.id] = { trackId: best.trackId, layer: best.layer };
    });
    return placed;
  }

  function logoFor(c) {
    var byName = state.logos || {};
    var key = String(c.provider || '').trim().toLowerCase();
    if (key && byName[key]) return '../assets/logos/' + byName[key];
    var plat = String(c.platform || '').trim().toLowerCase();
    if (plat && byName[plat]) return '../assets/logos/' + byName[plat];
    try {
      if (window.HYT_CATALOG && typeof window.HYT_CATALOG.getLogoForProvider === 'function') {
        return window.HYT_CATALOG.getLogoForProvider(c.provider, c.platform) || '';
      }
    } catch (e) {}
    return '';
  }

  function track() {
    return (state.data.tracks || []).filter(function (t) { return t.id === state.trackId; })[0] || state.data.tracks[0];
  }

  function coursesIn(tr, layerN) {
    return state.catalog.filter(function (c) {
      var p = state.placed[c.id];
      return p && p.trackId === tr.id && p.layer === layerN;
    }).sort(function (a, b) {
      return (b.rating || 0) - (a.rating || 0) || String(a.title).localeCompare(String(b.title));
    });
  }

  function mark(c, size) {
    var src = logoFor(c);
    var initial = esc(String(c.provider || '?').trim().charAt(0).toUpperCase());
    var ready = !!(window.HYT_LOGO_KIND && window.HYT_LOGO_KIND.ready);
    var showMark = ready && window.hytLogoShowMark ? window.hytLogoShowMark(src) : !!src;
    if (!src || !showMark) return '<span class="hyt-logo-box hyt-mark" style="height:' + size + 'px;width:' + size + 'px;">' + initial + '</span>';
    return '<span class="hyt-logo-box hyt-mark" style="height:' + size + 'px;">'
      + '<img src="' + esc(src) + '" alt="" loading="lazy" onerror="var p=this.parentNode;this.remove();if(p)p.textContent=\'' + initial + '\';">'
      + '</span>';
  }

  // a wordmark is the name already, so the lockup drops the printed name instead of repeating it
  function lockupName(c, src) {
    var ready = !!(window.HYT_LOGO_KIND && window.HYT_LOGO_KIND.ready);
    var show = ready && window.hytLogoShowName ? window.hytLogoShowName(src) : true;
    return show ? '<span class="hyt-lockup-name">' + esc(c.provider || c.platform || 'Provider') + '</span>' : '';
  }

  function courseCard(c, layerN) {
    var focus = state.focus === c.id ? ' is-focus' : '';
    return '<button type="button" class="hyt-ladder-card' + focus + '" data-course="' + esc(c.id) + '" data-layer="' + layerN + '">'
      + '<span class="hyt-lockup">' + mark(c, 18) + lockupName(c, logoFor(c)) + '</span>'
      + '<span class="hyt-ladder-card-title">' + esc(c.title) + '</span>'
      + '<span class="hyt-ladder-card-meta">'
      + (c.level ? '<span class="hyt-ladder-pill">' + esc(c.level) + '</span>' : '')
      + (c.duration ? '<span class="hyt-ladder-dur">' + esc(String(c.duration).split('(')[0].trim()) + '</span>' : '')
      + '</span>'
      + '</button>';
  }


  function extraBlock(tr) {
    var all = coursesIn(tr, 'extra');
    if (!all.length) return '';
    var open = !!state.openLayers[tr.id + ':extra'];
    var shown = open ? all : all.slice(0, 6);
    var more = all.length - shown.length;
    return '<article class="hyt-ladder-layer is-extra" data-layer="extra">'
      + '<header class="hyt-ladder-layer-head">'
      + '<span class="hyt-ladder-layer-no">Also here</span>'
      + '<div><h3>More in this track</h3><p>Courses the catalogue files under this track that no layer names directly. They sit alongside the ladder rather than inside a step.</p></div>'
      + '<span class="hyt-ladder-layer-count">' + all.length + (all.length === 1 ? ' course' : ' courses') + '</span>'
      + '</header>'
      + '<div class="hyt-ladder-grid">' + shown.map(function (c) { return courseCard(c, 'extra'); }).join('') + '</div>'
      + (more > 0 ? '<button type="button" class="hyt-ladder-more" data-more="' + tr.id + ':extra">Show ' + more + ' more in this track</button>' : '')
      + '</article>';
  }

  // A track ends at the last layer that actually holds courses: an honest shorter ladder
  // reads better than a labelled hole.
  function visibleLayers(tr) {
    var held = tr.layers.filter(function (l) { return coursesIn(tr, l.n).length > 0; });
    return held.length ? held : tr.layers.slice(0, 1);
  }

  function layerBlock(tr, lay, idx, arr) {
    var all = coursesIn(tr, lay.n);
    var open = !!state.openLayers[tr.id + ':' + lay.n];
    var shown = open ? all : all.slice(0, 6);
    var more = all.length - shown.length;
    var list = arr || tr.layers;
    var prev = list[idx - 1], next = list[idx + 1];
    return '<article class="hyt-ladder-layer" data-layer="' + lay.n + '">'
      + '<header class="hyt-ladder-layer-head">'
      + '<span class="hyt-ladder-layer-no">' + (lay.n === 1 ? 'Foundation' : 'Layer ' + lay.n) + '</span>'
      + '<div><h3>' + esc(lay.name) + '</h3><p>' + esc(lay.blurb) + '</p></div>'
      + '<span class="hyt-ladder-layer-count">' + all.length + (all.length === 1 ? ' course' : ' courses') + '</span>'
      + '</header>'
      + '<div class="hyt-ladder-grid">' + (shown.length ? shown.map(function (c) { return courseCard(c, lay.n); }).join('') : '<p class="hyt-ladder-empty">No course in the catalogue matches this layer yet.</p>') + '</div>'
      + (more > 0 ? '<button type="button" class="hyt-ladder-more" data-more="' + tr.id + ':' + lay.n + '">Show ' + more + ' more in this layer</button>' : '')
      + '<footer class="hyt-ladder-edges">'
      + (prev ? '<span class="hyt-edge is-before"><b>Comes before</b> ' + esc(prev.name) + '</span>' : '<span class="hyt-edge is-before"><b>Entry point</b> nothing before it</span>')
      + (next ? '<span class="hyt-edge is-after"><b>Comes after</b> ' + esc(next.name) + '</span>' : '<span class="hyt-edge is-after"><b>End of ladder</b> nothing after it</span>')
      + '</footer>'
      + '</article>'
      + (next ? '<div class="hyt-ladder-connector" aria-hidden="true"><span></span><svg width="14" height="22" viewBox="0 0 14 22" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 1v17"/><path d="m1 13 6 7 6-7"/></svg><span></span></div>' : '');
  }

  function focusPanel(tr) {
    var c = state.catalog.filter(function (x) { return x.id === state.focus; })[0];
    if (!c) return '<div class="hyt-ladder-focus is-idle"><b>Pick a course</b><p>Standing on any course shows the layer it sits in, what comes before it and what comes after it.</p></div>';
    var p = state.placed[c.id] || {};
    var list = visibleLayers(tr);
    var lay = (list.filter(function (l) { return l.n === p.layer; })[0]) || list[0];
    var idx = list.indexOf(lay);
    var prev = list[idx - 1], next = list[idx + 1];
    function titles(l) {
      if (!l) return '';
      var list = coursesIn(tr, l.n).slice(0, 3).map(function (x) { return esc(x.title); });
      return list.length ? list.join(' · ') : 'nothing listed in this layer yet';
    }
    return '<div class="hyt-ladder-focus">'
      + '<button type="button" class="hyt-ladder-focus-close" data-close aria-label="Close">&times;</button>'
      + '<span class="hyt-lockup">' + mark(c, 22) + '<span class="hyt-lockup-name">' + esc(c.provider || 'Provider') + '</span></span>'
      + '<h3>' + esc(c.title) + '</h3>'
      + '<p class="hyt-ladder-focus-layer"><b>' + (lay.n === 1 ? 'Foundation' : 'Layer ' + lay.n) + '</b> ' + esc(lay.name) + '</p>'
      + '<div class="hyt-ladder-focus-rows">'
      + '<div><span>Comes before</span><p>' + (prev ? '<b>' + esc(prev.name) + '</b><br>' + titles(prev) : 'Nothing: this is where the track starts.') + '</p></div>'
      + '<div><span>Comes after</span><p>' + (next ? '<b>' + esc(next.name) + '</b><br>' + titles(next) : 'Nothing: this is the end of the track.') + '</p></div>'
      + '</div>'
      + '<a class="btn btn-primary btn-sm" href="details.html?id=' + encodeURIComponent(c.id) + '">Open course</a>'
      + '</div>';
  }

  function render() {
    var host = document.getElementById('hyt-ladder');
    if (!host || !state.data) return;
    var tr = track();
    var chips = state.data.tracks.map(function (t) {
      var n = state.catalog.filter(function (c) { var p = state.placed[c.id]; return p && p.trackId === t.id; }).length;
      return '<button type="button" class="hyt-ladder-chip' + (t.id === tr.id ? ' is-on' : '') + '" data-track="' + esc(t.id) + '">'
        + '<span>' + esc(t.name) + '</span><em>' + n + '</em></button>';
    }).join('');

    host.innerHTML = '<header class="hyt-ladder-head">'
      + '<div>'
      + '<span class="hyt-ladder-eyebrow">Authored by HuntYourTrack</span>'
      + '<h2>The track ladder</h2>'
      + '<p>' + esc(state.data.meta.note) + '</p>'
      + '</div>'
      + '</header>'
      + '<div class="hyt-ladder-chips" role="tablist" aria-label="Tracks">' + chips + '</div>'
      + '<p class="hyt-ladder-tagline">' + esc(tr.tagline || '') + '</p>'
      + '<ol class="hyt-ladder-chain">' + (tr.chain || tr.layers.map(function (l) { return l.name; })).map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>'
      + '<div class="hyt-ladder-body">'
      + '<div class="hyt-ladder-layers">' + visibleLayers(tr).map(function (l, i, arr) { return layerBlock(tr, l, i, arr); }).join('') + extraBlock(tr) + '</div>'
      + '<aside class="hyt-ladder-side" aria-live="polite">' + focusPanel(tr) + '</aside>'
      + '</div>';
  }

  function wire() {
    var host = document.getElementById('hyt-ladder');
    if (!host) return;
    host.addEventListener('click', function (e) {
      var chip = e.target.closest('[data-track]');
      if (chip) { state.trackId = chip.getAttribute('data-track'); state.focus = ''; render(); return; }
      var more = e.target.closest('[data-more]');
      if (more) { var k = more.getAttribute('data-more'); state.openLayers[k] = !state.openLayers[k]; render(); return; }
      var card = e.target.closest('[data-course]');
      if (card) { state.focus = card.getAttribute('data-course'); render(); var side = document.querySelector('.hyt-ladder-side'); if (side) side.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return; }
      if (e.target.closest('[data-close]')) { state.focus = ''; render(); }
    });
  }

  function boot() {
    if (!document.getElementById('hyt-ladder')) return;
    Promise.all([
      fetch(HYT_DATA_BASE + 'track-ladders.json').then(function (r) { return r.json(); }),
      (window.HYT_FETCH_JSON ? window.HYT_FETCH_JSON(HYT_DATA_BASE + 'courses-catalog.json') : fetch(HYT_DATA_BASE + 'courses-catalog.json').then(function (r) { return r.json(); })),
      fetch(HYT_DATA_BASE + 'provider-logos.json').then(function (r) { return r.json(); }).catch(function () { return { byName: {} }; })
    ]).then(function (res) {
      state.data = res[0];
      state.catalog = res[1];
      state.logos = (res[2] && res[2].byName) || {};
      state.placed = place(state.catalog, state.data);
      state.trackId = state.data.tracks[0].id;
      wire();
      render();
    }).catch(function () {});
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  window.HYT_LADDER = { render: render, state: state };
})();
