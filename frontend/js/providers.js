/* HuntYourTrack · provider directory
   Renders data/providers.json: every provider row, each with the website check date the coverage file records.
   No placeholder marks: a provider without a verified logo_url renders as a name-only row. */
(function () {
/* data lives beside the page tree: pages/*.html sit one level down, root pages do not */
var HYT_DATA_BASE = (function () { return /\/pages\//.test(location.pathname) ? '../data/' : 'data/'; })();
/* Data files are served with cache-control: max-age=600 and carry no stamp of their own, so a
   direct fetch can hand this page last deploy's registry. The shared cache (js/data-cache.js)
   puts the page's build stamp on every json request it makes; go through it when it is there. */
function loadJSON(url) {
  if (window.HYT_FETCH_JSON) return window.HYT_FETCH_JSON(url);
  return fetch(url).then(function (r) { return r.ok ? r.json() : null; });
}
  'use strict';
  var ALL = [];
  var COURSE_COUNTS = {};
  /* Courses an administrator added by hand, by the provider name their rows carry. The catalogue
     lists them beside the collected rows and its filter counts them - MaharaTech (339) is 339
     hand-added rows and no collected ones - so a directory that counted only the collected map
     reported no courses at all for a provider the catalogue offers 339 of. */
  var HAND_COUNTS = {};
  /* How many internships and how many jobs each provider actually has, by slug, from
     data/provider-mix.json. The directory itself carries course_count and nothing else, so a card
     that printed a course count for Coursera was right and a card that printed it for Microsoft
     was half a sentence: Microsoft publishes courses and runs an internship programme. The tally is
     built at build time (scripts/build/provider-mix.js) because the rows it counts live in a 4MB
     posting file this page does not load. A provider with none of a kind has no line for it - a
     zero on a card is a fact nobody asked for. */
  var PROVIDER_MIX = {};
  /* What the two posting files hold and how much of it this directory can name, from the same file.
     A provider page can only show a provider the directory holds, so the internships and jobs pages
     count more rows than the cards here do; this is the sentence that says which number is which
     rather than printing a smaller one and leaving the reader to wonder. */
  var PROVIDER_MIX_TOTALS = {};
  var shown = 0;
  var PAGE = 60;
  var filtered = [];
  var els = {};

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]; }); }
  /* The registry's types are stored values (`university`, `company`, `individual_publisher`,
     `other`). The words come from js/labels.js, so this row, the provider's own page and the admin
     console print the same name for the same value, and a type nobody anticipated is still printed
     as words instead of as its stored spelling. */
  function typeLabel(t) { return window.HYT_LABELS ? window.HYT_LABELS.providerType(t) : ''; }
  /* A region the registry could not place is stored as "Other / not recorded". It is not a place, so
     the filter offers it under the sentence that says so rather than printing the stored value. */
  function regionLabel(r) {
    var v = window.HYT_LABELS ? window.HYT_LABELS.region(r) : '';
    return v || 'Region not recorded';
  }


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
    return t.length > 34 ? t.slice(0, 33).trim() + '\u2026' : t;
  }

  /* The provider's own address, shown as the host a reader recognises ("coursera.org") and linked
     to the full address. A record the file left without a website says so in words. This is on the
     card's back now: the front carries the mark, the name and the count, and nothing else. */
  function websiteCell(url) {
    var raw = String(url || '').trim();
    if (!raw) return 'not recorded';
    var host = raw;
    try { host = new URL(/^https?:/i.test(raw) ? raw : 'https://' + raw).hostname.replace(/^www\./i, ''); } catch (e) { host = raw; }
    return '<a href="' + esc(/^https?:/i.test(raw) ? raw : 'https://' + raw) + '" target="_blank" rel="noopener noreferrer">' + esc(host) + '</a>';
  }

  function placeLine(p) {
    var c = cleanField(p.country, p.name), r = cleanField(p.region, p.name);
    var regionOk = r && !/not recorded|other/i.test(r);
    if (c && regionOk) return c + ' \u00b7 ' + r;
    if (c) return c;
    if (regionOk) return r;
    return '';
  }

  // The image a row can draw, if it can draw one: the shipped file for this slug, else the
  // provider's own logo_url. The rank below asks the same question the row asks, so a row
  // cannot be ranked as marked and then drawn as a monogram.
  function markSrc(p) {
    var localFile = (window.HYT_LOGO_FILES && window.HYT_LOGO_FILES.bySlug && window.HYT_LOGO_FILES.bySlug[p.slug]) || '';
    return localFile ? ('../assets/logos/' + localFile) : (p.logo_url || '');
  }

  // How many courses this provider fills. The listing map ships each listing's published ids
  // as an array, and a bare number is read as a count; a row that arrives before the map does
  // (the first paint) still carries its own course_count, so the two answers agree.
  function courseCount(p) {
    var hand = (p && HAND_COUNTS[String(p.name || '').trim()]) || 0;
    var raw = COURSE_COUNTS[p.slug];
    if (Array.isArray(raw)) return raw.length + hand;
    if (typeof raw === 'number') return raw + hand;
    if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) return parseInt(raw, 10) + hand;
    var own = Number(p && p.course_count);
    return (isFinite(own) && own > 0 ? Math.floor(own) : 0) + hand;
  }

  // 100+ courses, 30-99, 10-29, 4-9, 1-3, none. The band is what keeps a provider with a big
  // catalog from falling behind a one-course provider that happens to have a logo.
  function sizeBand(n) { return n >= 100 ? 0 : n >= 30 ? 1 : n >= 10 ? 2 : n >= 4 ? 3 : n >= 1 ? 4 : 5; }

  // The order a visitor meets first. 23 December: a provider we can draw a mark for comes before
  // one we cannot, in every list and grid - a mark is what is recognized at a glance, and a row
  // without one is the row a reader skips. Inside the two groups the order is exactly what it was:
  // biggest catalog band, then the bigger catalog, then the name. Nothing is invented for a
  // provider that has no mark: it sorts last, it is not given a placeholder that pretends to be one.
  function byFame(a, b) {
    var mark = (markSrc(a) ? 0 : 1) - (markSrc(b) ? 0 : 1);
    if (mark) return mark;
    var band = sizeBand(courseCount(a)) - sizeBand(courseCount(b));
    if (band) return band;
    var courses = courseCount(b) - courseCount(a);
    if (courses) return courses;
    return String(a.name || '').localeCompare(String(b.name || '')) ||
      String(a.slug || '').localeCompare(String(b.slug || ''));
  }

  /* A provider card is the site's flip card with a provider's record in it, and it carries exactly
     what he asked for: on the front the mark, the name and the count under it; on the back where
     the provider is and a link to its main website, and nothing else. A fact the directory does
     not carry is absent rather than printed as "not recorded": the back is two lines and a link,
     or fewer.

     The turn is the site's own: the same .hyt-3d-card classes, the same press handler and the same
     HYT_CARDS.toggleFlip that every course and internship card uses, so there is one flip here
     and not a second one written for this page. */
  function cardHtml(p) {
    var logoSrc = markSrc(p);
    var tile = function () {
      return (window.HYT_LOGOS && typeof window.HYT_LOGOS.monogramMarkup === 'function')
        ? window.HYT_LOGOS.monogramMarkup(p.name, 40) : '';
    };
    var logo = '<span class="hyt-prov-logo-slot' + (logoSrc ? '' : ' is-mono') + '">' + (logoSrc
      ? '<img class="hyt-prov-logo" src="' + esc(logoSrc) + '" alt="" loading="lazy" referrerpolicy="no-referrer" data-mark-name="' + esc(p.name) + '" onerror="this.remove();">'
      : tile()) + '</span>';
    var name = p.source === 'manual'
      ? '<h2 class="hyt-prov-card-name">' + esc(p.name) + '</h2>'
      /* His order of 18 December: the name opens our own catalogue filtered to this provider, not
         the provider's own site. The courses page reads `q` from the URL, so the name carries the
         provider as the query and the reader lands on our list, not on somebody else's page. */
      : '<h2 class="hyt-prov-card-name"><a href="courses.html?q=' + encodeURIComponent(p.name) + '" title="Courses from ' + esc(p.name) + '">' + esc(p.name) + '</a></h2>';
    var n = courseCount(p);
    /* The figures the card carries, each one named. Courses first because that is the directory's
       own figure; internships and jobs after it, and only where there is at least one. A provider
       that publishes nothing of a kind says nothing about it. */
    var mix = PROVIDER_MIX[String(p.slug || '')] || {};
    var mixFigures = [];
    if (n > 0) mixFigures.push({ v: n.toLocaleString(), l: n === 1 ? 'course' : 'courses' });
    var internships = Number(mix.internships) || 0;
    var jobs = Number(mix.jobs) || 0;
    if (internships > 0) mixFigures.push({ v: internships.toLocaleString(), l: internships === 1 ? 'internship' : 'internships' });
    if (jobs > 0) mixFigures.push({ v: jobs.toLocaleString(), l: jobs === 1 ? 'job' : 'jobs' });
    var countLine = mixFigures.map(function (f) {
      return '<span class="hyt-prov-count-fig"><b>' + f.v + '</b> ' + f.l + '</span>';
    }).join('');
    var backFacts = '';
    var country = cleanField(p.country, p.name);
    if (country) backFacts += '<div><dt>Country</dt><dd>' + esc(country) + '</dd></div>';
    if (String(p.website || '').trim()) backFacts += '<div><dt>Website</dt><dd>' + websiteCell(p.website) + '</dd></div>';
    return '<article class="hyt-prov-card hyt-3d-card" data-flip-angle="0" data-id="' + esc(p.slug) + '">' +
      '<div class="hyt-3d-inner">' +
        '<div class="hyt-3d-face hyt-3d-front">' +
          /* His order of 18 December: the mark opens the provider's own page, where the full lockup is
             drawn large; the name keeps our filtered catalogue. */
          '<div class="hyt-prov-card-main">' + '<a class="hyt-prov-mark-link" href="provider.html?id=' + encodeURIComponent(p.slug) + '" aria-label="Open the ' + esc(p.name) + ' provider page">' + logo + '</a>' +
            '<div class="hyt-prov-card-words">' + name +
              '<a class="hyt-prov-card-count" href="provider.html?id=' + encodeURIComponent(p.slug) + '">' + (countLine || (n.toLocaleString() + (n === 1 ? ' course' : ' courses'))) + '</a>' +
            '</div>' +
          '</div>' +
          /* the turn a keyboard reader needs: the card turns on a press, and a keyboard has none */
          '<div class="hyt-flip-only"><button type="button" class="hyt-flip-trigger hyt-flip-trigger--sr" title="Turn the card over for where this provider is and how to reach it" aria-label="Turn the card over for where this provider is and how to reach it" onclick="window.HYT_CARDS.toggleFlip(this)"><span class="hyt-flip-label">Turn the card over</span></button></div>' +
        '</div>' +
        '<div class="hyt-3d-face hyt-3d-back">' +
          '<div class="hyt-prov-card-back">' +
            (backFacts ? '<dl class="hyt-prov-card-facts">' + backFacts + '</dl>' : '') +
            '<button type="button" class="hyt-flip-trigger hyt-prov-card-turn" title="Flip back to the front" aria-label="Flip back to the front" onclick="window.HYT_CARDS.toggleFlip(this)"><span class="hyt-flip-label">Back</span></button>' +
          '</div>' +
        '</div>' +
      '</div></article>';
  }

  /* A mark that fails to load used to leave an empty slot: the <img> removed itself and added a
     class no stylesheet paints, so the card showed a white box where a mark should be and nothing
     on the page said anything had gone wrong. A failure that renders as nothing is worse than one
     that renders as something wrong, because nobody reports it - the hero's version of this was
     found by looking at a page, and the directory's had been live for a year. So a failed mark
     draws the initials tile the cards draw, which is also what a provider with no mark draws.

     Bound in the capture phase on the list, because an image error does not bubble. */
  function fallbackMark(img) {
    var slot = img.parentElement;
    if (!slot || !slot.classList.contains('hyt-prov-logo-slot')) return;
    var name = img.getAttribute('data-mark-name') || '?';
    slot.innerHTML = (window.HYT_LOGOS && typeof window.HYT_LOGOS.monogramMarkup === 'function')
      ? window.HYT_LOGOS.monogramMarkup(name, 40) : '';
    slot.classList.add('is-mono');
  }

  function watchMarks() {
    if (!els.list || els.list.dataset.monoBound) return;
    els.list.dataset.monoBound = '1';
    els.list.addEventListener('error', function (e) {
      var t = e.target;
      if (t && t.classList && t.classList.contains('hyt-prov-logo')) fallbackMark(t);
    }, true);
  }

  function paint(reset) {
    if (reset) { shown = 0; els.list.innerHTML = ''; }
    var slice = filtered.slice(shown, shown + PAGE);
    els.list.insertAdjacentHTML('beforeend', slice.map(cardHtml).join(''));
    watchMarks();
    shown += slice.length;
    els.more.hidden = shown >= filtered.length;
    els.more.textContent = 'Load more (' + Math.max(0, filtered.length - shown) + ' left)';
    /* His order of 18 December: the provider total is printed once, in the header. This line
       answers the only question the header cannot - how many rows are drawn so far - so it names
       the shown count and the size of the filtered set, not the catalogue total again. */
    els.count.textContent = 'Showing ' + shown.toLocaleString() +
      (filtered.length === ALL.length ? '' : ' of ' + filtered.length.toLocaleString()) +
      (filtered.length === 1 ? ' provider' : ' providers');
  }

  /* A facet count answers "what would choosing this give me", so each one counts the rows the
     other filters leave. Counting once over the registry left "Afghanistan (21)" above three rows
     as soon as "Has courses" was set: a true number about a set the reader was no longer looking
     at. Each facet skips its own filter, so choosing one country does not zero the other 199. */
  function facetCounts(skip) {
    var q = (els.q.value || '').trim().toLowerCase();
    var t = els.type.value, r = els.region.value, c = els.country.value, has = els.has.value;
    var m = {};
    for (var i = 0; i < ALL.length; i++) {
      var p = ALL[i];
      if (q && (p.name || '').toLowerCase().indexOf(q) < 0) continue;
      if (t && skip !== 'type' && p.type !== t) continue;
      if (r && skip !== 'region' && p.region !== r) continue;
      if (c && skip !== 'country' && p.country !== c) continue;
      // the count decides this filter, as in apply() below: one question, one answer
      var hasCourses = courseCount(p) > 0;
      if (has === 'yes' && !hasCourses) continue;
      if (has === 'no' && hasCourses) continue;
      var v = p[skip];
      if (v) m[v] = (m[v] || 0) + 1;
    }
    return m;
  }

  function paintFacet(sel, counts, nameOf, unitOf) {
    Array.prototype.forEach.call(sel.options, function (o) {
      if (!o.value) return;
      var n = counts[o.value] || 0;
      o.textContent = nameOf(o.value) + ' (' + n.toLocaleString() + ')';
      /* the number beside a filter option counts providers; the title says so, and says of what */
      o.title = n.toLocaleString() + (n === 1 ? ' provider' : ' providers') + ' ' + unitOf(o.value);
    });
  }

  function paintFacets() {
    paintFacet(els.country, facetCounts('country'), function (v) { return v; }, function (v) { return 'in ' + v; });
    paintFacet(els.region, facetCounts('region'), function (v) { return regionLabel(v) || v; }, function (v) { return 'in ' + (regionLabel(v) || v); });
    paintFacet(els.type, facetCounts('type'), typeLabel, function (v) { return 'of type ' + typeLabel(v); });
    /* the closed menus print the selected option's words, so a count they are showing has to move
       with the count in the list they open */
    ['country', 'region', 'type'].forEach(function (k) {
      var el = els[k];
      if (el && el.__hytMenu && typeof el.__hytMenu.sync === 'function') el.__hytMenu.sync();
    });
  }

  function apply() {
    var q = (els.q.value || '').trim().toLowerCase();
    var t = els.type.value, r = els.region.value, c = els.country.value, has = els.has.value;
    filtered = ALL.filter(function (p) {
      if (q && (p.name || '').toLowerCase().indexOf(q) < 0) return false;
      if (t && p.type !== t) return false;
      if (r && p.region !== r) return false;
      if (c && p.country !== c) return false;
      // the same count the card prints decides this filter, so a row cannot say 339 courses and
      // be filtered out as a provider with none
      var hasCourses = courseCount(p) > 0;
      if (has === 'yes' && !hasCourses) return false;
      if (has === 'no' && hasCourses) return false;
      return true;
    });
    paintFacets();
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

  document.addEventListener('DOMContentLoaded', function () {
    els = { q: document.getElementById('hyt-prov-q'), type: document.getElementById('hyt-prov-type'), region: document.getElementById('hyt-prov-region'),
      country: document.getElementById('hyt-prov-country'), has: document.getElementById('hyt-prov-has'), list: document.getElementById('hyt-prov-list'),
      count: document.getElementById('hyt-prov-count'), more: document.getElementById('hyt-prov-more'), lead: document.getElementById('hyt-prov-lead') };
    if (!els.list) return;
    /* This page used to make the whole row a target for one destination: a click anywhere on it
       opened the provider. The row is a card now, and pressing a card on this site turns it over,
       so the page stops intercepting presses - the name is the link into the provider's page, and
       a press anywhere else turns the card to its back, where the rest of the record is. That is
       the same handler (catalog-store's, on .hyt-3d-card) every course and internship card uses,
       including the rule that a press which started on a link answers the link. */
    /* The slice and the registry are two requests that finish in either order, and the slice used to
       land after a failed registry: twelve cards under "First 12 providers while the full registry
       loads..." painted over the sentence saying the load had failed. A claim that something is
       still loading has to stop the moment the answer is known, so once the registry has answered
       either way the slice may not paint. */
    var settled = false;
    // first paint: a small slice of the registry renders the top of the page while the
    // full 5,300-row file is still in flight, so the page is never blank
    loadJSON(HYT_DATA_BASE + 'providers-first.json').then(function (slice) {
      if (settled || !Array.isArray(slice) || !slice.length || !els.list) return;
      // the slice is ranked with the same comparator the full file is, so the first paint
      // shows the head of the final order instead of a different order of the same rows
      var head = slice.slice().sort(byFame).slice(0, 12);
      els.list.innerHTML = head.map(cardHtml).join('');
      watchMarks();
      if (els.count) els.count.textContent = 'First ' + head.length + ' providers while the full registry loads…';
    }).catch(function () {});
    Promise.all([
      loadJSON(HYT_DATA_BASE + 'providers.json'),
      loadJSON(HYT_DATA_BASE + 'provider-courses.json').then(function (v) { return v || {}; }).catch(function () { return {}; }),
      fetch(HYT_DATA_BASE + 'manual-postings.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : { rows: [] }; }).catch(function () { return { rows: [] }; }),
      loadJSON(HYT_DATA_BASE + 'provider-mix.json').then(function (v) { return v || {}; }).catch(function () { return {}; })
    ]).then(function (both) {
      settled = true;
      var data = both[0];
      COURSE_COUNTS = both[1] || {};
      PROVIDER_MIX = (both[3] && both[3].counts) || {};
      PROVIDER_MIX_TOTALS = (both[3] && both[3].totals) || {};
      HAND_COUNTS = {};
      ((both[2] && both[2].rows) || []).forEach(function (row) {
        if (!row || row.kind !== 'course') return;
        // the same rule js/manual-postings.js applies: a row whose link no longer answers is in the
        // ledger but not in the list, so it is not in the count
        if (String((row.verification && row.verification.verdict) || '') === 'dead') return;
        var name = String(row.provider || '').trim();
        if (!name) return;
        HAND_COUNTS[name] = (HAND_COUNTS[name] || 0) + 1;
      });
      ALL = Array.isArray(data) ? data : (data.providers || []);
      // Providers an administrator added by hand ship beside the registry, marked on the row and
      // left out of every count: counts.json still describes what the collectors found.
      var handAdded = ((both[2] && both[2].rows) || []).filter(function (row) { return row && row.kind === 'provider'; });
      ALL = ALL.concat(handAdded);
      /* Present but empty is not the same as missing, and neither is "the live catalog did not
         answer so the shipped copy is on screen": the reader gets a different sentence for each,
         because each one promises something different. An empty list with a 0 of 0 count under the
         first-paint line, the one that says the head of the registry is on screen while the rest
         loads, told the reader nothing. */
      if (!ALL.length) {
        if (els.count) els.count.textContent = '';
        if (els.lead) els.lead.textContent = '';
        if (els.more) els.more.style.display = 'none';
        els.list.innerHTML = '<p class="hyt-rm-none">The provider file loaded but lists no providers.</p>';
        return;
      }
      var apiExpected = !!(window.HYT_API_CONFIG && window.HYT_API_CONFIG.useServer);
      if (apiExpected && document.documentElement.getAttribute('data-catalogue-source') === 'file') {
        var note = document.createElement('p');
        note.className = 'hyt-rm-none';
        note.textContent = 'Showing the copy of the directory that ships with the site: the live catalog is not answering right now.';
        els.list.parentNode.insertBefore(note, els.list);
      }
      // The directory is ranked, not alphabetical: byFame puts the biggest catalog bands
      // first and, inside a band, the providers we can draw a mark for. A visitor meets the
      // providers they are most likely to recognize, and the rows with nothing behind them
      // fall to the last pages. The shipped file keeps its harvest order; the order a page
      // shows is this page's decision, so no data file has to be re-exported to change it.
      ALL = ALL.slice().sort(byFame);
      var counts = ALL.reduce(function (m, p) { m[p.type] = (m[p.type] || 0) + 1; return m; }, {});
      /* every type the registry holds gets its option, so a row typed "other" is still reachable;
         the stored value stays on the option and only the words change */
      var typeOrder = ['university', 'company', 'individual_publisher'];
      Object.keys(counts).forEach(function (t) { if (typeOrder.indexOf(t) < 0) typeOrder.push(t); });
      fill(els.type, typeOrder.filter(function (t) { return counts[t]; }));
      Array.prototype.forEach.call(els.type.options, function (o) { if (o.value) o.textContent = typeLabel(o.value) + ' (' + counts[o.value].toLocaleString() + ')'; });
      fill(els.region, uniq('region'));
      fill(els.country, uniq('country'));
      paintFacets();
      // every number here is counted from the rows this page lists, so the sentence and the
      // list cannot quote different totals: counts.json counts the registry, and the providers
      // an administrator added by hand are on the page but not in that file (it read 5,277 in
      // the header and 5,279 in the count line beside it)
      /* The sentence after the provider count: how many providers here carry internships and jobs,
         and how many of the postings those pages list this directory can name. Two numbers about two
         different things, each one saying what it counts, instead of a page that prints the smaller
         number and leaves the reader to compare it with a bigger one elsewhere. */
      function postingLine() {
        var t = PROVIDER_MIX_TOTALS || {};
        var parts = [];
        if (t.providersWithInternships) parts.push(t.providersWithInternships.toLocaleString() + ' with internships');
        if (t.providersWithJobs) parts.push(t.providersWithJobs.toLocaleString() + ' with jobs');
        if (!parts.length) return '';
        var line = ' ' + parts.join(' and ') + '.';
        if (t.internships && t.internshipsWithProvider) {
          line += ' The internships page lists ' + t.internships.toLocaleString() + ' postings; ' +
            t.internshipsWithProvider.toLocaleString() + ' of them name a provider in this directory.';
        }
        return line;
      }
      /* 23 December: the numbers the header used to print as two lines of prose - how many
         providers, how many of them carry courses, internships and jobs, and how many of the
         internships page's postings name a provider here - are kept and the sentences are not. They
         ride on the count line ("Showing 60 providers") as its title, dated from the same field as
         the rest of the site, so nothing the page knows is lost and nothing is explained. The lead
         node stays in the page, hidden, for anything that still writes to it. */
      if (els.lead) els.lead.textContent = '';
      (function paintDirectoryTitle() {
        var withCourses = ALL.filter(function (p) { return courseCount(p) > 0; }).length;
        var t = PROVIDER_MIX_TOTALS || {};
        var line = ALL.length.toLocaleString() + ' providers, ' +
          withCourses.toLocaleString() + ' with courses on this site.';
        var bits = [];
        if (t.providersWithInternships) bits.push(t.providersWithInternships.toLocaleString() + ' with internships');
        if (t.providersWithJobs) bits.push(t.providersWithJobs.toLocaleString() + ' with jobs');
        if (bits.length) line += ' ' + bits.join(' and ') + '.';
        if (t.internships && t.internshipsWithProvider) {
          line += ' The internships page lists ' + t.internships.toLocaleString() + ' postings; ' +
            t.internshipsWithProvider.toLocaleString() + ' of them name a provider in this directory.';
        }
        var d = document.querySelector('[data-counts-date]');
        var day = d ? String(d.textContent || '').trim().replace(/^as of\s+/i, '') : '';
        if (day && !/unrecorded/i.test(day)) line += ' Snapshot as of ' + day + '.';
        if (els.count) els.count.title = line;
      })();
      ['input', 'change'].forEach(function (ev) {
        [els.q, els.type, els.region, els.country, els.has].forEach(function (el) { el.addEventListener(ev, apply); });
      });
      els.more.addEventListener('click', function () { paint(false); });
      /* the row's click handler is attached once, above, before anything is painted: it used to
         be attached here, so the twelve rows the first paint draws did nothing when they were
         clicked until the full registry landed */
      filtered = ALL.slice();
      paint(true);
    }).catch(function () {
      settled = true;
      /* The file is not there at all. The first-paint line above promised twelve providers while
         the registry loaded, so it has to go with the rows: leaving it said the opposite of the
         sentence underneath it. "Open the page from the site root" was advice for a file:// tab
         and is wrong for a reader on the served site. */
      if (els.count) els.count.textContent = '';
      if (els.more) els.more.style.display = 'none';
      els.list.innerHTML = '<p class="hyt-rm-none">The provider directory could not be loaded just now. Reload the page to try again.</p>';
    });
  });
})();
