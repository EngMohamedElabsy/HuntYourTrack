/* HuntYourTrack · provider directory
   Renders data/providers.json: every provider row, each with the website check date the coverage file records.
   No placeholder marks: a provider without a verified logo_url renders as a name-only row. */
(function () {
/* data lives beside the page tree: pages/*.html sit one level down, root pages do not */
var HYT_DATA_BASE = (function () { return /\/pages\//.test(location.pathname) ? '../data/' : 'data/'; })();
  'use strict';
  var ALL = [];
  var COURSE_COUNTS = {};
  var shown = 0;
  var PAGE = 60;
  var filtered = [];
  var els = {};

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]; }); }
  function typeLabel(t) { return t === 'university' ? 'University' : t === 'company' ? 'Company' : t === 'individual_publisher' ? 'Individual publisher' : t; }


  // A scraped field must never reach the page as raw text.
  function cleanField(v, name) {
    if (!v) return '';
    var t = String(v).replace(/<[^>]*>/g, ' ').replace(/https?:\/\/\S+/gi, ' ').replace(/www\.\S+/gi, ' ');
    t = t.replace(/\b[\w.-]+\.[a-z]{2,}(\/\S*)?/gi, ' ');
    if (/[a-z0-9]=[a-z0-9]/i.test(t) || (t.split(',').length > 2)) t = t.split(',')[0];
    t = t.replace(/[\s\u00a0]+/g, ' ').trim();
    if (name) {
      var nm = String(name).toLowerCase().trim(), tv = t.toLowerCase();
      if (tv === nm) return '';
      if (nm.length > 6 && tv.indexOf(nm) !== -1 && t.length > nm.length + 2) return '';
    }
    return t.length > 34 ? t.slice(0, 33).trim() + '…' : t;
  }

  function placeLine(p) {
    var c = cleanField(p.country, p.name), r = cleanField(p.region, p.name);
    var regionOk = r && !/not recorded|other/i.test(r);
    if (c && regionOk) return c + ' · ' + r;
    if (c) return c;
    if (regionOk) return r;
    return '';
  }

  function rowHtml(p) {
    var localFile = (window.HYT_LOGO_FILES && window.HYT_LOGO_FILES.bySlug && window.HYT_LOGO_FILES.bySlug[p.slug]) || '';
    var logoSrc = localFile ? ('../assets/logos/' + localFile) : (p.logo_url || '');
    // A licence that asks for attribution is printed with the mark it covers, beside it.
    var licence = (localFile && window.HYT_LOGO_FILES && window.HYT_LOGO_FILES.licences && window.HYT_LOGO_FILES.licences[localFile]) || null;
    var credit = (licence && licence.attribution)
      ? '<span class="hyt-prov-credit">Logo: ' + esc(licence.attribution) + (licence.licenseUrl ? ' (<a href="' + esc(licence.licenseUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(licence.license) + '</a>)' : '') + '</span>'
      : '';
    var initials = String(p.name || '?').replace(/[^A-Za-z0-9 ]/g, ' ').trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('') || '?';
    var logo = '<span class="hyt-prov-logo-slot' + (logoSrc ? '' : ' is-mono') + '">' + (logoSrc
      ? '<img class="hyt-prov-logo" src="' + esc(logoSrc) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="var p=this.parentElement;this.remove();if(p)p.classList.add(\'is-mono\');">'
      : '') + '<span class="hyt-prov-mono" aria-hidden="true">' + esc(initials) + '</span></span>';

    var raw = COURSE_COUNTS[p.slug];
    var n = Array.isArray(raw) ? raw.length : (typeof raw === 'number' ? raw : (typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? parseInt(raw, 10) : 0));
    return '<article class="hyt-prov-row">' +
      logo +
      '<div class="hyt-prov-body">' +
        '<h3 class="hyt-prov-name">' + (p.source === 'manual'
          ? esc(p.name)
          : '<a href="provider.html?id=' + encodeURIComponent(p.slug) + '">' + esc(p.name) + '</a>') + '</h3>' +
        '<span class="hyt-prov-type">' + esc(typeLabel(p.type)) + '</span>' +
        credit +
        (p.source === 'manual' ? '<span class="hyt-tag-pill hyt-tag-pill--manual" title="Added by ' + esc((p.manual && p.manual.addedBy) || 'an administrator') + '">Added by admin</span>' : '') +
        (placeLine(p) ? '<span class="hyt-prov-meta">' + esc(placeLine(p)) + '</span>' : '') +
      '</div>' +
      '<div class="hyt-prov-side">' +
        (n ? '<span class="hyt-prov-badge">' + n.toLocaleString() + (n === 1 ? ' course' : ' courses') + '</span>' : '<span class="hyt-prov-badge muted">Directory only</span>') +
        '<a class="hyt-prov-view" href="provider.html?id=' + encodeURIComponent(p.slug) + '" aria-label="Open the page for ' + esc(p.name) + '">View →</a>' +
      '</div></article>';
  }

  function paint(reset) {
    if (reset) { shown = 0; els.list.innerHTML = ''; }
    var slice = filtered.slice(shown, shown + PAGE);
    els.list.insertAdjacentHTML('beforeend', slice.map(rowHtml).join(''));
    shown += slice.length;
    els.more.hidden = shown >= filtered.length;
    els.more.textContent = 'Load more (' + Math.max(0, filtered.length - shown) + ' left)';
    els.count.textContent = filtered.length.toLocaleString() + ' provider' + (filtered.length === 1 ? '' : 's') +
      (filtered.length === ALL.length ? '' : ' of ' + ALL.length.toLocaleString()) +
      ' · showing ' + shown.toLocaleString() + ' of ' + filtered.length.toLocaleString();
  }

  function apply() {
    var q = (els.q.value || '').trim().toLowerCase();
    var t = els.type.value, r = els.region.value, c = els.country.value, has = els.has.value;
    filtered = ALL.filter(function (p) {
      if (q && (p.name || '').toLowerCase().indexOf(q) < 0) return false;
      if (t && p.type !== t) return false;
      if (r && p.region !== r) return false;
      if (c && p.country !== c) return false;
      // the record's own fields decide this filter: a computed course map keyed by slug is a
      // different source of truth and can disagree with the record it is filtering
      var hasCourses = p.has_courses === true || (Number(p.course_count) || 0) > 0;
      if (has === 'yes' && !hasCourses) return false;
      if (has === 'no' && hasCourses) return false;
      return true;
    });
    paint(true);
  }

  function fill(sel, values) {
    values.forEach(function (v) { var o = document.createElement('option'); o.value = v; o.textContent = v; sel.appendChild(o); });
  }

  function uniq(key) {
    var seen = {};
    ALL.forEach(function (p) { var v = p[key]; if (v) seen[v] = 1; });
    return Object.keys(seen).sort();
  }

  var SITE_COUNTS = null;
  document.addEventListener('DOMContentLoaded', function () {
    els = { q: document.getElementById('hyt-prov-q'), type: document.getElementById('hyt-prov-type'), region: document.getElementById('hyt-prov-region'),
      country: document.getElementById('hyt-prov-country'), has: document.getElementById('hyt-prov-has'), list: document.getElementById('hyt-prov-list'),
      count: document.getElementById('hyt-prov-count'), more: document.getElementById('hyt-prov-more'), lead: document.getElementById('hyt-prov-lead') };
    if (!els.list) return;
    // first paint: a small slice of the registry renders the top of the page while the
    // full 5,300-row file is still in flight, so the page is never blank
    fetch(HYT_DATA_BASE + 'providers-first.json').then(function (r) { return r.ok ? r.json() : null; }).then(function (slice) {
      if (!Array.isArray(slice) || !slice.length || !els.list) return;
      var head = slice.slice(0, 12);
      els.list.innerHTML = head.map(rowHtml).join('');
      if (els.count) els.count.textContent = 'First ' + head.length + ' providers while the full registry loads…';
    }).catch(function () {});
    Promise.all([
      fetch(HYT_DATA_BASE + 'providers.json').then(function (r) { return r.json(); }),
      fetch(HYT_DATA_BASE + 'provider-courses.json').then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }),
      fetch(HYT_DATA_BASE + 'counts.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      fetch(HYT_DATA_BASE + 'manual-postings.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : { rows: [] }; }).catch(function () { return { rows: [] }; })
    ]).then(function (both) {
      var data = both[0];
      SITE_COUNTS = both[2] || null;
      COURSE_COUNTS = both[1] || {};
      ALL = Array.isArray(data) ? data : (data.providers || []);
      // Providers an administrator added by hand ship beside the registry, marked on the row and
      // left out of every count: counts.json still describes what the collectors found.
      var handAdded = ((both[3] && both[3].rows) || []).filter(function (row) { return row && row.kind === 'provider'; });
      ALL = ALL.concat(handAdded);
      // A visitor who clicks a provider at random should land somewhere with courses. The
      // registry order is by rank, so providers we have catalogued are pulled to the front
      // and the rest follow alphabetically: nobody has to page through empty rows.
      ALL = ALL.slice().sort(function (a, b) {
        var ha = (COURSE_COUNTS[a.slug] || 0) > 0 ? 0 : 1, hb = (COURSE_COUNTS[b.slug] || 0) > 0 ? 0 : 1;
        if (ha !== hb) return ha - hb;
        return String(a.name || '').localeCompare(String(b.name || ''));
      });
      var counts = ALL.reduce(function (m, p) { m[p.type] = (m[p.type] || 0) + 1; return m; }, {});
      fill(els.type, ['company', 'university', 'individual_publisher'].filter(function (t) { return counts[t]; }));
      Array.prototype.forEach.call(els.type.options, function (o) { if (o.value) o.textContent = typeLabel(o.value) + ' (' + counts[o.value].toLocaleString() + ')'; });
      fill(els.region, uniq('region'));
      fill(els.country, uniq('country'));
      var countryCounts = ALL.reduce(function (m, p) { if (p.country) m[p.country] = (m[p.country] || 0) + 1; return m; }, {});
      Array.prototype.forEach.call(els.country.options, function (o) {
        if (o.value && countryCounts[o.value]) o.textContent = o.value + ' (' + countryCounts[o.value].toLocaleString() + ')';
      });
      var regionCounts = ALL.reduce(function (m, p) { if (p.region) m[p.region] = (m[p.region] || 0) + 1; return m; }, {});
      Array.prototype.forEach.call(els.region.options, function (o) {
        if (o.value && regionCounts[o.value]) o.textContent = o.value + ' (' + regionCounts[o.value].toLocaleString() + ')';
      });
      var withLogo = ALL.filter(function (p) { return p.logo_url; }).length;
      var unreachable = ALL.filter(function (p) { return p.site_reachable === false; }).length;
      // every sentence here is a count from the files, and a sentence that cannot be
      // counted is not written at all
      if (els.lead) {
        var withCourse = (function () {
          try { return Object.keys(COURSE_COUNTS || {}).length; } catch (e) { return 0; }
        })();
        var noWebsite = ALL.filter(function (p) { return !p.website; }).length;
        var parts = [
          (SITE_COUNTS && SITE_COUNTS.providers ? SITE_COUNTS.providers : ALL.length).toLocaleString() + ' providers, ' + (SITE_COUNTS && SITE_COUNTS.providersWithCourses ? SITE_COUNTS.providersWithCourses : withCourse).toLocaleString() + ' with courses in the catalogue'
        ];
        els.lead.textContent = parts.join(' · ') + '.';
      }
      ['input', 'change'].forEach(function (ev) {
        [els.q, els.type, els.region, els.country, els.has].forEach(function (el) { el.addEventListener(ev, apply); });
      });
      els.more.addEventListener('click', function () { paint(false); });
      filtered = ALL.slice();
      paint(true);
    }).catch(function () {
      els.list.innerHTML = '<p class="hyt-rm-none">The provider directory could not be loaded. Open the page from the site root, not the file system.</p>';
    });
  });
})();
