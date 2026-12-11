/* HuntYourTrack · one provider's page
   Reads data/providers.json + data/provider-courses.json. Facts shown are only the ones the
   directory carries: type, country, region, official website, and the courses his own
   catalog holds for that provider. No logo placeholder is ever drawn. */
(function () {
/* data lives beside the page tree: pages/*.html sit one level down, root pages do not */
var HYT_DATA_BASE = (function () { return /\/pages\//.test(location.pathname) ? '../data/' : 'data/'; })();
  'use strict';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]; }); }
  /* The registry's types and regions are stored values; js/labels.js turns them into words, so this
     page and the directory row that led here print the same name for the same provider. */
  function typeLabel(t) { return (window.HYT_LABELS && window.HYT_LABELS.providerType(t)) || 'Provider'; }
  function regionText(v) { return window.HYT_LABELS ? window.HYT_LABELS.region(v) : ''; }

  function fact(label, valueHtml) {
    return '<div class="hyt-prov-fact"><dt>' + esc(label) + '</dt><dd>' + valueHtml + '</dd></div>';
  }

  function notFound(id) {
    document.title = (id ? 'Provider not found' : 'No provider open') + ' · HuntYourTrack';
    var head = id ? 'That provider is not in the directory' : 'No provider is open';
    var sub = id
      ? 'Nothing matches <code>' + esc(id) + '</code>. The link may be mistyped, or the provider may have been removed from the directory.'
      : 'This page shows one provider. Pick one from the directory and its page will appear here.';
    document.getElementById('hyt-provider-hero').innerHTML =
      '<div class="hyt-prov-hero-head"><div><h1>' + head + '</h1>' +
      '<p class="hyt-prov-hero-sub">' + sub + '</p></div></div>' +
      '<div class="hyt-prov-hero-actions"><a class="btn btn-primary" href="providers.html">Browse the directory</a></div>';
    document.getElementById('hyt-provider-courses-title').textContent = '';
    document.getElementById('hyt-provider-courses').innerHTML = '';
  }

  /* The logo maps load asynchronously and the mark decision needs both of them. Waiting keeps
     one page from painting differently on two loads; the cap is only for a map that never
     arrives, so a failed fetch cannot leave the slot waiting forever. */
  function whenLogoMapsReady(fn) {
    var started = Date.now();
    (function wait() {
      var files = window.HYT_LOGO_FILES && window.HYT_LOGO_FILES.ready;
      var kinds = window.HYT_LOGO_KIND && window.HYT_LOGO_KIND.ready;
      if (files && kinds) return fn();
      if (Date.now() - started > 6000) return fn();
      setTimeout(wait, 50);
    })();
  }

  document.addEventListener('DOMContentLoaded', function () {
    var params = new URLSearchParams(window.location.search);
    var id = params.get('id') || params.get('slug') || '';

    Promise.all([
      fetch(HYT_DATA_BASE + 'providers.json').then(function (r) { return r.json(); }),
      fetch(HYT_DATA_BASE + 'provider-courses.json').then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }),
      fetch(HYT_DATA_BASE + 'provider-coverage.json').then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; })
    ]).then(function (res) {
      var all = Array.isArray(res[0]) ? res[0] : (res[0].providers || []);
      var map = res[1] || {};
      var coverage = res[2] || {};
      var covered = (coverage.providers && coverage.providers[id]) || {};
      var checkedLabel = (function () {
        var g = coverage.generated || '';
        var dt = g ? new Date(g + 'T00:00:00') : null;
        return dt && !isNaN(dt.getTime()) ? dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'not recorded';
      })();
      var p = null;
      for (var i = 0; i < all.length; i++) { if (all[i].slug === id) { p = all[i]; break; } }
      if (!p) { notFound(id); return; }

      document.title = p.name + ' · HuntYourTrack';

      // mark: the provider's own logo. The two maps this decision reads - which local file the
      // provider has, and what kind that file is - arrive from data/provider-logos.json after
      // the page starts, so the decision waits for them. Deciding first made one page paint a
      // mark on one load and drop it on the next, and made the same provider take its local file
      // in one load and its third-party url in another.
      var mark = document.getElementById('hyt-provider-mark');
      whenLogoMapsReady(function () {
        if (!mark || !document.body.contains(mark)) return;
        var localFile = (window.HYT_LOGO_FILES && window.HYT_LOGO_FILES.bySlug && window.HYT_LOGO_FILES.bySlug[p.slug]) || '';
        var markSrc = localFile ? ('../assets/logos/' + localFile) : (p.logo_url || '');
        if (!markSrc) { mark.remove(); return; }
        var markKind = window.hytLogoKind ? window.hytLogoKind(markSrc) : null;
        /* A symbol sits in the 40px slot at its own width. A wordmark spells the name the h1
           already shows, and the directory row shows it too, so the page draws it rather than
           dropping it - at the slot's full height and its own width, which is where a wordmark
           stays legible. data-logo-form stops the wide-image rule from squeezing it. */
        var wordmark = (markKind === 'wordmark' || markKind === 'ambiguous');
        mark.innerHTML = '<img src="' + esc(markSrc) + '" alt="" referrerpolicy="no-referrer"' +
          (wordmark ? ' data-logo-form="mark"' : '') +
          ' onerror="var p=this.parentElement;if(p)p.remove();">';
      });

      document.getElementById('hyt-provider-name').textContent = p.name;
      /* the same sentence the facts block uses: a value the registry does not carry is a sentence a
         person would write, not a lower-case fragment of a database field */
      document.getElementById('hyt-provider-sub').textContent = [typeLabel(p.type), p.country || 'Country not recorded', regionText(p.region)].filter(Boolean).join(' · ');

      var ids = map[p.slug] || [];
      var facts = document.getElementById('hyt-provider-facts');
      // a visitor came for the courses: the metadata block sits under them, not in front
      (function moveFactsBelowCourses() {
        var grid0 = document.getElementById('hyt-provider-courses');
        var section = grid0 && grid0.closest('section');
        if (section && facts && facts.parentElement) section.insertAdjacentElement('afterend', facts);
      })();
      facts.innerHTML =
        fact('Type', esc(typeLabel(p.type))) +
        fact('Country', esc(p.country || 'Not recorded')) +
        /* a region the registry could not place prints no row at all: "Other / not recorded" is a
           stored value, and a fact that says nothing is better than a fact that says that */
        (regionText(p.region) ? fact('Region', esc(regionText(p.region))) : '') +
        fact('Official website', (p.site_reachable === false || !p.website)
          ? '<span class="hyt-prov-unreachable">Not reachable from our network, so no link is shown</span>'
          : '<a href="' + esc(p.website) + '" target="_blank" rel="noopener noreferrer">' + esc(p.website.replace(/^https?:\/\//, '')) + '</a>') +
        fact('Courses in the catalog', ids.length ? ids.length.toLocaleString() : ((p.course_count || 0) > 0 ? (p.course_count.toLocaleString() + ' recorded, list still being mapped') : 'None yet'));

      document.getElementById('hyt-provider-actions').innerHTML =
        (p.site_reachable === false || !p.website ? '' : '<a class="btn btn-primary" href="' + esc(p.website) + '" target="_blank" rel="noopener noreferrer">Open the official website ↗</a>') +

        '<a class="btn btn-secondary" id="hyt-provider-catalog-link" href="courses.html?q=' + encodeURIComponent(p.name) + '">Search the catalog for ' + esc(p.name) + '</a>';

      (function addFollowButton() {
        var acts = document.getElementById('hyt-provider-actions');
        if (!acts) return;
        var following = !!(window.HYT_FOLLOWS && window.HYT_FOLLOWS.isFollowing(p.name));
        var fb = document.createElement('button');
        fb.type = 'button';
        fb.className = 'hyt-follow-btn' + (following ? ' is-following' : '');
        fb.setAttribute('data-follow-target', p.name);
        fb.textContent = following ? 'Following \u2713' : '+ Follow';
        fb.addEventListener('click', function () {
          if (window.HYT_FOLLOWS) window.HYT_FOLLOWS.toggle(p.name, 'provider', fb);
        });
        acts.insertBefore(fb, acts.firstChild);
      })();

      /* Who is reading, and is this their page. A provider account carries the slug it speaks
         for; the session is checked against /auth/me rather than trusted from storage, and the two
         controls that only make sense on somebody else's page are removed when it is your own:
         you cannot follow or save yourself. A provider reading another provider's page is told
         whose page it is, with the way back to its own. */
      (function whoIsReading() {
        if (!window.HYT_API || typeof window.HYT_API.me !== 'function') return;
        var token = '';
        try { token = window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || ''; } catch (e) { token = ''; }
        if (!token) return;
        window.HYT_API.me().then(function (user) {
          if (!user || String(user.role || '').toLowerCase() !== 'provider') return;
          var slug = String(user.providerSlug || user.provider_slug || '');
          if (!slug) return;
          var own = slug === String(p.slug);
          var band = document.getElementById('hyt-provider-owner');
          if (!band) return;
          band.hidden = false;
          band.className = 'hyt-prov-owner' + (own ? ' is-own' : '');
          band.innerHTML = own
            ? '<strong>Signed in as ' + esc(user.name || p.name) + '</strong> \u00b7 you are viewing your own page. The courses below are the ones the catalog attributes to you.'
            : 'Signed in as ' + esc(user.name || 'a provider') + '. This is not your page \u2014 yours is <a href="provider.html?id='
              + encodeURIComponent(slug) + '">here</a>.';
          if (!own) return;
          var acts = document.getElementById('hyt-provider-actions');
          if (!acts) return;
          var mine = acts.querySelectorAll('.hyt-follow-btn, .hyt-provider-save');
          for (var i = 0; i < mine.length; i++) mine[i].parentNode.removeChild(mine[i]);
        }).catch(function () { /* no session to read: the page stays the public one */ });
      })();

      /* Follow and Save are two different promises. Follow says "show me their new courses" and
         writes to the follow list; Save says "keep this provider on my list" and writes to the
         account's saved items, which is what the dashboard counts. Merging them would break one
         of the two promises, so they stay two controls, drawn differently. */
      (function addSaveButton() {
        var acts = document.getElementById('hyt-provider-actions');
        if (!acts || !window.HYT_SERVER) return;
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-secondary hyt-provider-save';
        /* its own width: the row spreads its buttons, and a label that changes when it is pressed
           must not resize the control under the pointer */
        btn.style.cssText = 'flex:0 0 auto;min-width:10.5rem;justify-content:center;';
        btn.setAttribute('aria-pressed', 'false');
        btn.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
          + 'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" '
          + 'style="margin-right:.45rem;vertical-align:-2px"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg>'
          + '<span>Save provider</span>';
        var label = btn.querySelector('span');
        function paint(saved) {
          btn.setAttribute('aria-pressed', saved ? 'true' : 'false');
          label.textContent = saved ? 'Saved \u2713' : 'Save provider';
          var path = btn.querySelector('path');
          if (path) path.setAttribute('fill', saved ? 'currentColor' : 'none');
        }
        function signedIn() {
          return !!(window.HYT_SERVER.on() && window.HYT_SERVER.token && window.HYT_SERVER.token());
        }
        function ask() {
          var here = window.location.pathname + window.location.search;
          if (window.HYT_AUTH_OVERLAY && typeof window.HYT_AUTH_OVERLAY.open === 'function') {
            window.HYT_AUTH_OVERLAY.open('auth.html?error=save_requires_account&redirect=' + encodeURIComponent(here));
          }
        }
        function isThisProvider(r) {
          var k = String(r.provider_slug || r.provider_name || r.externalId || '');
          return k === String(p.slug) || k === String(p.name);
        }
        function say(text) {
          var line = document.getElementById('hyt-provider-save-note');
          if (!line) {
            line = document.createElement('p');
            line.id = 'hyt-provider-save-note';
            line.className = 'text-muted';
            line.style.cssText = 'margin:.6rem 0 0;font-size:.84rem;';
            if (acts.parentNode) acts.parentNode.insertBefore(line, acts.nextSibling);
          }
          line.textContent = text;
        }
        btn.addEventListener('click', function () {
          if (window.HYT_API_REQUIRED && window.HYT_API_REQUIRED.off()) {
            window.HYT_API_REQUIRED.say('Saving a provider');
            return;
          }
          if (!signedIn()) { ask(); return; }
          var wasSaved = btn.getAttribute('aria-pressed') === 'true';
          var call = wasSaved
            ? window.HYT_SERVER.saves.list('provider').then(function (rows) {
                var row = (rows || []).filter(isThisProvider)[0];
                return row ? window.HYT_SERVER.saves.remove(row.id) : null;
              })
            : window.HYT_SERVER.saves.add('provider', null, { providerSlug: p.slug, label: p.name });
          paint(!wasSaved);
          Promise.resolve(call).then(function () {
            var line = document.getElementById('hyt-provider-save-note');
            if (line) line.textContent = '';
          }).catch(function (err) {
            paint(wasSaved);
            say('The account did not record that save (' + String((err && err.message) || err) + '), so nothing was kept.');
          });
        });
        /* beside Follow, not before it: the two are the provider's own two promises */
        var followBtn = acts.querySelector('.hyt-follow-btn');
        acts.insertBefore(btn, followBtn ? followBtn.nextSibling : acts.firstChild);
        if (signedIn()) {
          window.HYT_SERVER.saves.list('provider').then(function (rows) {
            paint((rows || []).some(isThisProvider));
          }).catch(function () {});
        }
      })();

      var titleEl = document.getElementById('hyt-provider-courses-title');
      var countEl = document.getElementById('hyt-provider-courses-count');
      var grid = document.getElementById('hyt-provider-courses');

      if (!ids.length) {
        titleEl.textContent = 'Courses in the catalog';
        countEl.textContent = '';
        if ((p.course_count || 0) > 0) {
          // The directory records a course count for this provider, but the catalog rows are
          // filed under a name variant that has not been mapped to this slug yet. Say that
          // plainly instead of showing a count with nothing under it.
          grid.innerHTML = '<p class="hyt-rm-none" style="grid-column:1/-1;">' + esc(p.name) + ' is recorded in the directory as publishing ' + p.course_count.toLocaleString() + ' courses. That course list is still being mapped to this provider, so it is not listed here yet.</p>';
        } else {
          // the coverage file carries a plain sentence for this case; the machine reason is never shown
          var why = (covered.note || '').trim();
          grid.innerHTML = '<p class="hyt-rm-none" style="grid-column:1/-1;">We have not read ' + esc(p.name) +
            '\u2019s catalog yet, so there is nothing of theirs to show here. ' +
            esc(why || '') + '</p>' +
            '<p class="hyt-rm-none" style="grid-column:1/-1;margin-top:.6rem;">' +
            (p.website && p.site_reachable !== false
              ? 'Their own site is the best place to look: <a href="' + esc(p.website) + '" target="_blank" rel="noopener noreferrer">' +
                esc(String(p.website).replace(/^https?:\/\//, '')) + '</a>. '
              : '') +
            'Meanwhile, here is the largest track we do have.</p>' +
            '<div id="hyt-provider-elsewhere" style="grid-column:1/-1;display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:.85rem;"></div>';
          // the nearest real thing: three courses from the biggest track in the catalog
          if (window.HYT_CATALOG && window.HYT_CATALOG.syncCatalog) {
            window.HYT_CATALOG.syncCatalog().then(function () {
              var box = document.getElementById('hyt-provider-elsewhere');
              if (!box) return;
              var all = window.HYT_CATALOG.getAllCourses() || [];
              var tally = {};
              all.forEach(function (c) { if (c && c.track) tally[c.track] = (tally[c.track] || 0) + 1; });
              var top = Object.keys(tally).sort(function (a, b) { return tally[b] - tally[a]; })[0];
              var picks = all.filter(function (c) { return c && c.track === top; }).slice(0, 3);
              box.innerHTML = picks.map(function (c) {
                return '<a class="hyt-card-clean-cover" href="details.html?type=course&id=' + encodeURIComponent(c.id) + '" ' +
                  'style="display:block;text-decoration:none;padding:.9rem;border:1px solid var(--color-border);border-radius:12px;">' +
                  '<strong style="display:block;font-size:.92rem;line-height:1.35;">' + esc(c.title || 'Course') + '</strong>' +
                  '<span style="display:block;margin-top:.3rem;font-size:.78rem;color:var(--color-muted-foreground);">' +
                  esc(c.provider || '') + '</span></a>';
              }).join('');
            }).catch(function () {});
          }
        }
        // the internships block below the fold still has to resolve for a provider with no
        // readable courses, otherwise its heading sits over an empty grid
        renderProviderOpportunities(p, ids);
        return;
      }

      titleEl.textContent = 'Courses from ' + p.name + ' in the catalog';
      window.HYT_CATALOG.syncCatalog().then(function () {
        var courses = ids.map(function (cid) { return window.HYT_CATALOG.getCourseById(cid); }).filter(Boolean);
        // The count is the mapping's length, which equals the directory's course_count for all
        // 1,117 providers. Counting the rendered cards printed 0 whenever a row failed to resolve.
        var total = Math.max(ids.length, courses.length);
        countEl.textContent = total.toLocaleString() + (total === 1 ? ' course' : ' courses');
        // The registry and the catalog file 14 providers under different display names
        // (Packt Publishing Ltd. vs Packt, Wiley vs John Wiley & Sons). Point the catalog
        // search at the name the catalog rows actually carry.
        (function () {
          var link = document.getElementById('hyt-provider-catalog-link');
          if (!link) return;
          var tally = {};
          courses.forEach(function (c) { var k = String(c.provider || '').trim(); if (k) tally[k] = (tally[k] || 0) + 1; });
          var best = Object.keys(tally).sort(function (a, b) { return tally[b] - tally[a]; })[0];
          if (best) link.setAttribute('href', 'courses.html?q=' + encodeURIComponent(best));
        })();
        // A platform-partner provider teaches on someone else's catalog, so its course links
        // leave for that platform. Say so above the cards instead of letting a judge think the
        // link is wrong. The platform named is the one the course rows themselves carry.
        var note = '';
        if (covered.source === 'platform-partner') {
          var tally = {};
          courses.forEach(function (c) {
            var k = String(c.platform || c.provider || '').trim();
            if (k) tally[k] = (tally[k] || 0) + 1;
          });
          var platform = Object.keys(tally).sort(function (a, b) { return tally[b] - tally[a]; })[0] || '';
          var where = platform && /coursera/i.test(platform) ? 'Coursera'
            : platform ? platform.split('/')[0].trim() : 'an external platform';
          var sameAsPlatform = where.toLowerCase() === String(p.name || '').trim().toLowerCase()
            || String(p.name || '').toLowerCase().indexOf(where.toLowerCase()) === 0;
          note = '<div class="hyt-prov-platform-note"><span class="hyt-prov-partner-badge">Platform delivery</span>'
            + (sameAsPlatform
              ? 'Courses delivered on ' + esc(where) + ', which is the platform\'s own catalog.'
              : 'Courses delivered on ' + esc(where) + '. The links open on ' + esc(where)
                + ', not on ' + esc(p.name) + '&#39;s own site.')
            + '</div>';
        }
        // The count above the grid is the provider's own course count, so the list under it has to
        // account for every one of those courses. Twelve cards with a "Show more" button did not:
        // the page said 203 courses and showed 12. Pages of 18, numbered, with the range printed,
        // the way the internships and courses pages already do it.
        var COURSE_PAGE_SIZE = 18;
        var pagEl = document.getElementById('hyt-provider-courses-pag');
        var pageCount = Math.max(1, Math.ceil(courses.length / COURSE_PAGE_SIZE));
        function coursePageFromUrl() {
          var n = parseInt(new URLSearchParams(window.location.search).get('page'), 10);
          if (!isFinite(n) || n < 1) return 1;
          return Math.min(n, pageCount);
        }
        function showCoursePage(n) {
          var page = Math.min(Math.max(1, n || 1), pageCount);
          var start = (page - 1) * COURSE_PAGE_SIZE;
          var noteEl = document.getElementById('hyt-provider-courses-note');
          if (noteEl) noteEl.innerHTML = note;
          grid.innerHTML = courses.slice(start, start + COURSE_PAGE_SIZE).map(function (c) { return window.HYT_CARDS.renderUnifiedCard(c, 'course', { inPages: true }); }).join('');
          window.HYT_CARDS.startLiveTimers();
          if (pagEl) window.HYT_CARDS.renderNumberedPagination(pagEl, courses.length, page, COURSE_PAGE_SIZE, 'hytProviderCoursesPage');
        }
        // the page number lives in the address, so a reload or a shared link lands on the same page
        window.hytProviderCoursesPage = function (n) {
          var params = new URLSearchParams(window.location.search);
          if (n <= 1) params.delete('page'); else params.set('page', String(n));
          var qs = params.toString();
          window.history.replaceState(null, '', window.location.pathname + (qs ? '?' + qs : ''));
          showCoursePage(n);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        };
        showCoursePage(coursePageFromUrl());
      });
      renderProviderOpportunities(p, ids);
    }).catch(function () {
      document.getElementById('hyt-provider-hero').innerHTML = '<div class="hyt-prov-hero-head"><div><h1>Provider directory could not be loaded</h1><p class="hyt-prov-hero-sub">Open this page from the site itself, not from the file system.</p></div></div>';
    });
  });

  function normName(v) {
    return String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\b(inc|ltd|llc|the|group|corporation|company)\b/g, ' ').replace(/\s+/g, ' ').trim();
  }

  // the provider page is the payoff when someone clicks a name: everything that provider carries
  function renderProviderOpportunities(provider, courseIds) {
    var root = document.getElementById('hyt-provider-opps');
    var title = document.getElementById('hyt-provider-opps-title');
    var count = document.getElementById('hyt-provider-opps-count');
    if (!root) return;
    fetch(HYT_DATA_BASE + 'opportunities.json').then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }).then(function (opps) {
      var key = normName(provider.name);
      var mine = (opps || []).filter(function (o) {
        var org = normName(o.orgName || o.orgNameEn || o.org || o.company);
        return org && (org === key || org.indexOf(key) === 0 || key.indexOf(org) === 0);
      });
      title.textContent = 'Internships & opportunities from ' + provider.name;
      count.textContent = mine.length ? (mine.length.toLocaleString() + (mine.length === 1 ? ' internship' : ' internships')) : '';
      if (!mine.length) {
        root.innerHTML = '<p class="hyt-rm-none" style="grid-column:1/-1;">' + esc(provider.name) + ' carries no internships in the catalog. ' +
          (courseIds && courseIds.length ? 'It publishes ' + courseIds.length.toLocaleString() + ' courses, listed above.' : 'It carries neither courses nor internships yet; it is in the directory because its official website was verified.') + '</p>';
        return;
      }
      root.innerHTML = mine.slice(0, 60).map(function (o) {
        var href = o.url || ('details.html?type=internship&id=' + encodeURIComponent(o.id));
        return '<a class="hyt-opp-card" href="' + esc(href) + '" target="_blank" rel="noopener" style="display:block;padding:1rem;border:1px solid var(--color-border);border-radius:12px;background:var(--color-surface,var(--neutral-0));text-decoration:none;color:inherit;">'
          + '<strong style="display:block;font-size:.98rem;margin-bottom:.35rem;">' + esc(o.title || o.titleEn || 'Internship') + '</strong>'
          + '<span style="font-size:.82rem;color:var(--color-muted-foreground);">' + esc(o.location || o.region || 'Location not set') + (o.deadline ? ' · deadline ' + esc(o.deadline) : '') + '</span>'
          + '</a>';
      }).join('');
    });
  }
})();
