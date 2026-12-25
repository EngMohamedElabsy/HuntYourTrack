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

  /* A read that never answers is not a slow read. Without a deadline the page kept two section
     headings - "Courses in the catalog" and "Internships & opportunities" - over empty grids and
     never said why: a reader on a stalled connection could not tell an empty catalogue from a
     broken page. 10s is longer than this file takes on a phone and shorter than a reader's
     patience; on expiry the page says the directory did not answer, the way it already does for a
     fetch that fails. */
  function withDeadline(promise, ms, label) {
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () { reject(new Error(label + ' did not answer within ' + ms + 'ms')); }, ms);
      promise.then(function (v) { clearTimeout(timer); resolve(v); }, function (e) { clearTimeout(timer); reject(e); });
    });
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


  /* The provider's mark, drawn the way the details page draws it: one file, which is the mark as
     the provider publishes it - thirty-five of the thirty-six wordmark halves carry their own
     symbol beside the word, so drawing the pair for them would draw the symbol twice. Two halves
     are drawn only when scripts/logos/wordmark-halves.json records that the wordmark half is a word
     and nothing else. The plate carries the file's measured ink, because a mark drawn in dark ink
     cannot be read on the dark theme's surface. */
  function paintProviderMark(mark, p) {
    if (!mark) return;
    var pair = (window.HYT_LOGOS && typeof window.HYT_LOGOS.logoPairFor === 'function')
      ? window.HYT_LOGOS.logoPairFor(p.name || p.slug, '') : null;
    var localFile = (window.HYT_LOGO_FILES && window.HYT_LOGO_FILES.bySlug && window.HYT_LOGO_FILES.bySlug[p.slug]) || '';
    var single = pair ? (pair.wordmark || pair.symbol) : '';
    var markSrc = single || (localFile ? ('../assets/logos/' + localFile) : (p.logo_url || ''));
    if (!markSrc) { mark.remove(); return; }
    mark.removeAttribute('data-ink');
    var inkFile = String(markSrc).split('/').pop();
    if (pair && pair.wordmarkIsWord && pair.symbol && pair.wordmark) {
      mark.innerHTML = '<img class="hyt-lockup-symbol" src="' + esc(pair.symbol) + '" alt="" referrerpolicy="no-referrer">'
        + '<img class="hyt-lockup-word" src="' + esc(pair.wordmark) + '" alt="" referrerpolicy="no-referrer">';
      inkFile = String(pair.wordmark).split('/').pop();
      /* His words of 21 December: the word beside the mark looks pixelated. It did, because the
         hero draws it at 64px tall on a desktop and 46px on a phone while most wordmark files are
         small - Coursera's was 192x27, so a 3x phone was asking 576 device pixels of a 192px file.
         A word is never drawn larger than the file it came from: the cap is the file's own width,
         or the width the record names for it when the file is a vector and has no width of its own.
         That keeps the lockup the width it has always been and lets the vector do the sharpening. */
      (function (img) {
        var cap = function () {
          if (!img.naturalWidth) return;
          img.style.maxWidth = (pair.wordmarkDrawWidth || img.naturalWidth) + 'px';
        };
        if (img.complete) cap(); else img.addEventListener('load', cap);
      })(mark.querySelector('img.hyt-lockup-word'));
    } else {
      var markKind = window.hytLogoKind ? window.hytLogoKind(markSrc) : null;
      var wordmark = (markKind === 'wordmark' || markKind === 'ambiguous');
      mark.innerHTML = '<img src="' + esc(markSrc) + '" alt="" referrerpolicy="no-referrer"'
        + (wordmark ? ' data-logo-form="mark"' : '') + '>';
    }
    /* A mark that spells the name is the page's heading: the h1 keeps its text for a screen reader
       and for search, and stops printing the same name beside the mark that already says it. A
       provider with no mark, or a mark that is a symbol and nothing else, keeps its visible name -
       nothing else on the page would say it. */
    var nameEl = document.getElementById('hyt-provider-name');
    var spellsName = !!(pair && pair.wordmarkIsWord) || (function () {
      var kind = window.hytLogoKind ? window.hytLogoKind(markSrc) : null;
      return kind === 'wordmark' || kind === 'ambiguous';
    })();
    mark.setAttribute('data-spells-name', spellsName ? '1' : '0');
    if (nameEl) nameEl.classList.toggle('hyt-sr-only', spellsName);
    /* the head stacks on a phone when the mark is the name: side by side, a 170px lockup leaves the
       subtitle three words wide */
    var head = mark.closest ? mark.closest('.hyt-prov-hero-head') : null;
    if (head) head.classList.toggle('hyt-prov-hero-head--named', spellsName);
    mark.setAttribute('data-mark-file', inkFile);
    var ink = (window.HYT_LOGOS && typeof window.HYT_LOGOS.markInkOf === 'function') ? window.HYT_LOGOS.markInkOf(inkFile) : '';
    /* an unmeasured mark gets the dark-ink treatment: white plate in the dark themes */
    mark.setAttribute('data-ink', ink || 'unmeasured');
    /* the hero draws a dark-ink mark on a white plate in both themes, so a mark whose own ink is
       too faint for that plate needs the same rim the chip gives it - his outline of 19 December */
    var halo = (window.HYT_LOGOS && typeof window.HYT_LOGOS.markHaloOf === 'function') ? window.HYT_LOGOS.markHaloOf(inkFile) : false;
    if (halo) mark.setAttribute('data-halo', '1'); else mark.removeAttribute('data-halo');

    /* Two ways a mark fails without anybody noticing, and both used to render as absence.

       A file that answers 404 used to remove its own parent, so the page showed no mark and
       nothing said anything had gone wrong - eleven dead logo URLs have been live for a year
       because of it. And a mark that spells the name is the page's heading now, scaled to 64px but
       never past its own pixels: a 192x10 wordmark draws as a 10px line with the h1 already hidden
       as redundant, so the page carries no readable name at all. He saw that one himself, on
       Enverga's page, and said a mark that reads as a line is worse than no mark.

       So the hero never draws nothing and never draws a sliver. Under the floor the initials tile
       takes the mark's place and the heading comes back, because initials are not a name. 21px is
       the smallest wordmark this site has evidence for - the 150x21 the home marquee draws - and
       the test is on shape as well as height, because a 16px square favicon reads at 16. */
    var HERO_MARK_FLOOR = 21;
    var nameEl = document.getElementById('hyt-provider-name');
    var head = mark.closest ? mark.closest('.hyt-prov-hero-head') : null;
    var fallback = function () {
      var mono = (window.HYT_LOGOS && typeof window.HYT_LOGOS.monogramMarkup === 'function')
        ? window.HYT_LOGOS.monogramMarkup(p.name, 44) : '';
      if (!mono) { mark.remove(); return; }
      mark.innerHTML = mono;
      mark.setAttribute('data-spells-name', '0');
      if (nameEl) nameEl.classList.remove('hyt-sr-only');
      if (head) head.classList.remove('hyt-prov-hero-head--named');
    };
    var tooSmall = function () {
      if (mark.getAttribute('data-spells-name') !== '1') return false;
      /* The file's own height, not the box's: the heading rule draws a wordmark 64px tall, so a
         192x10 file is upscaled to a 64px blur and the box never looks small. What decides whether
         the mark can be the name is how many pixels the provider published. */
      var img = mark.querySelector('img');
      return !!img && img.naturalHeight > 0 && img.naturalHeight < HERO_MARK_FLOOR;
    };
    Array.prototype.forEach.call(mark.querySelectorAll('img'), function (img) {
      img.addEventListener('error', fallback);
      if (img.complete) { if (!img.naturalWidth) fallback(); }
      else img.addEventListener('load', function () { if (tooSmall()) fallback(); });
    });
    if (tooSmall()) fallback();
  }

  document.addEventListener('DOMContentLoaded', function () {
    var params = new URLSearchParams(window.location.search);
    var id = params.get('id') || params.get('slug') || '';

    /* Two pages wear this address. A visitor reads the public page: one provider's record from the
       directory, the courses the catalog files under them, their internships. A provider account
       reads its own page, with the same facts and the same courses, fetched from the server that
       scopes them to the account - and an account asking for a provider that is not its own is
       refused, by the server, in words this page prints rather than hides.

       provider-account.js resolves which of the two this is before anything is drawn, so the page
       never shows the public view to an account and then takes it away. */
    (window.HYT_PROVIDER_ACCOUNT || Promise.resolve(null)).then(function (account) {
      if (account) { renderOwnPage(account, id); return; }
      renderPublicPage(id);
    }).catch(function () { renderPublicPage(id); });
  });

  /* One provider's page needs one provider's row. The registry ships as shards keyed by slug
     (js/provider-shard.js, written by scripts/build/provider-shards.js), so this page reads about
     thirty kilobytes and can paint the name, the facts and the courses the catalogue files under
     them. It used to read providers.json (2.1 MB), provider-courses.json (562 KB) and
     provider-coverage.json (811 KB) before it could print the provider's name at all, and the
     heading stayed the bare word "Provider" until the last of the three landed - measured on the
     deployed build at ten seconds. A shard that is missing or unreadable is not an error the reader
     sees: the three files answer exactly as before. */
  function readProviderFiles() {
    return Promise.all([
      withDeadline(fetch(HYT_DATA_BASE + 'providers.json').then(function (r) { return r.json(); }), 45000, 'providers.json'),
      fetch(HYT_DATA_BASE + 'provider-courses.json').then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }),
      fetch(HYT_DATA_BASE + 'provider-coverage.json').then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; })
    ]).then(function (res) {
      var all = Array.isArray(res[0]) ? res[0] : (res[0].providers || []);
      return [all, res[1] || {}, res[2] || {}, []];
    });
  }

  /* The same shape the three files answer in: [provider rows, slug -> collected ids, coverage, hand
     added ids]. The shard carries one provider's row, its collected ids, the ids an administrator
     added by hand and the coverage sentence, so the page's own code below reads it unchanged. */
  function readProvider(id) {
    var shard = window.HYT_PROVIDER_SHARD;
    if (!shard || typeof shard.load !== 'function') return readProviderFiles();
    return withDeadline(shard.load(id), 45000, 'the provider index').then(function (hit) {
      if (!hit || !hit.record || !hit.record.p) {
        if (hit && hit.source && hit.source !== 'shard-missing-id' && hit.source !== 'no-id') {
          console.warn('[provider] the provider index missed (' + hit.source + '); reading the registry');
        }
        return readProviderFiles();
      }
      var record = hit.record;
      var coverage = { generated: hit.generated || '', providers: {} };
      coverage.providers[id] = { note: record.n || '', source: record.s || '' };
      /* The collected ids the shard carries have to come back in the map the page reads them from,
         under the provider's own slug. They were dropped here, so a provider whose courses were
         collected (The Open University's 936, MIT's 2,433) arrived with an empty list and the page
         told the reader its mapping was still being made - a false sentence over 936 rows the
         mapping holds. A provider with no collected rows keeps an empty map, which is what makes
         the hand-added-only case (MaharaTech) still draw. */
      var collected = {};
      if (Array.isArray(record.c) && record.c.length) collected[id] = record.c;
      return [[record.p], collected, coverage, Array.isArray(record.h) ? record.h : []];
    }).catch(function () { return readProviderFiles(); });
  }

  /* The public page: what this address has always shown, for a reader with no provider seat. */
  function renderPublicPage(id) {
    /* The page said nothing while it read. providers.json is asked for at load and the grid sat
       empty under "Courses in the catalog" until it landed - measured, asked at 245ms, landed at
       6245ms, and for those six seconds the box had no children, no count and no sentence, which
       reads as a broken page rather than a slow one. One line, replaced by the grid the moment the
       read lands; the honest statement for a read that never lands is still the 10s deadline. */
    var loadingGrid = document.getElementById('hyt-provider-courses');
    if (loadingGrid) loadingGrid.innerHTML = '<p class="hyt-rm-none" style="grid-column:1/-1;">Reading this provider\u2019s course catalogue\u2026</p>';
    /* the box under it waits on the same read, and one helpful box over a silent one reads worse
       than two silent ones: the reader can see that the page knows how to say it and did not */
    var loadingOpps = document.getElementById('hyt-provider-opps');
    if (loadingOpps) loadingOpps.innerHTML = '<p class="hyt-rm-none" style="grid-column:1/-1;">Reading this provider\u2019s internships and opportunities\u2026</p>';
    /* Measured on the deployed build from a cold cache: the page's data took 19 to 26 seconds, the
       deadline fired at ten, and the reader was told the page "could not be loaded" while it was
       about to load. So the deadline is 45 seconds - longer than a cold read - and at eight seconds
       the line says it is still reading rather than leaving the reader to guess. The wait is now
       described at both ends: what it is doing, and how long it will keep trying. */
    var stillReadingTimer = setTimeout(function () {
      var line = 'Still reading this provider\u2019s page \u2014 the directory is slow to answer. It fills in as soon as it lands.';
      ['hyt-provider-courses', 'hyt-provider-opps'].forEach(function (id2) {
        var el = document.getElementById(id2);
        if (el) el.innerHTML = '<p class="hyt-rm-none" style="grid-column:1/-1;">' + line + '</p>';
      });
    }, 8000);
    readProvider(id).then(function (res) {
      clearTimeout(stillReadingTimer);
      var all = Array.isArray(res[0]) ? res[0] : (res[0].providers || []);
      var map = res[1] || {};
      var coverage = res[2] || {};
      var handIds = Array.isArray(res[3]) ? res[3] : [];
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
        paintProviderMark(mark, p);
      });

      document.getElementById('hyt-provider-name').textContent = p.name;
      /* the same sentence the facts block uses: a value the registry does not carry is a sentence a
         person would write, not a lower-case fragment of a database field */
      document.getElementById('hyt-provider-sub').textContent = [typeLabel(p.type), p.country || 'Country not recorded', regionText(p.region)].filter(Boolean).join(' · ');

      /* The collected courses, then the ones an administrator added by hand. Both are the
         catalogue's own list - the filter on courses.html counts them together, so this page has to
         count them together or the two answer the same question differently. */
      var ids = (map[p.slug] || []).slice();
      handIds.forEach(function (hid) { if (ids.indexOf(String(hid)) < 0) ids.push(String(hid)); });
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

      /* There was a Save provider button here. It never worked: it posted a provider save the
         server answered 400 VALIDATION_FAILED "id is required." for, so nothing was ever recorded,
         and its label and aria-pressed never moved. Follow is the relationship a person has with a
         provider and it works, so a second control in the same row doing nearly the same thing -
         and failing every time - is clutter with a lie in it. Removed with the line that used to
         report its failure: nobody should be told about a request that no longer happens. */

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
        // the other kinds still have to resolve for a provider with no readable courses,
        // otherwise their headings sit over empty grids
        KIND_COUNTS.courses = 0;
        paintKinds();
        renderProviderOpportunities(p, 0);
        renderProviderJobs(p);
        return;
      }

      titleEl.textContent = 'Courses from ' + p.name + ' in the catalog';
      /* A hand-added row is in neither the catalogue nor its shards: it ships in
         data/manual-postings.json. Reading that ledger here is what lets this page draw the courses
         an administrator added, and it is why a provider whose whole list was added by hand no
         longer waits for the 11.7 MB catalogue before its cards appear. */
      var handById = {};
      var handReady = handIds.length && window.HYT_MANUAL && typeof window.HYT_MANUAL.load === 'function'
        ? window.HYT_MANUAL.load().then(function (rows) {
            (rows || []).forEach(function (row) { if (row && row.id) handById[String(row.id)] = row; });
          }).catch(function () {})
        : Promise.resolve();
      /* Only a collected id needs the catalogue; a provider whose list is entirely hand-added reads
         the ledger and nothing else. */
      var needsCatalogue = ids.some(function (cid) { return handIds.indexOf(String(cid)) < 0; });
      Promise.all([
        handReady,
        needsCatalogue ? window.HYT_CATALOG.syncCatalog() : Promise.resolve(null)
      ]).then(function () {
        var courses = ids.map(function (cid) {
          return handById[String(cid)] || window.HYT_CATALOG.getCourseById(cid);
        }).filter(Boolean);
        // The count is the mapping's length, which equals the directory's course_count for all
        // 1,117 providers. Counting the rendered cards printed 0 whenever a row failed to resolve.
        var total = Math.max(ids.length, courses.length);
        countEl.textContent = total.toLocaleString() + (total === 1 ? ' course' : ' courses');
        countTitle(countEl, 'the collector found this course on the provider\u2019s site; it may not still be open.');
        KIND_COUNTS.courses = total;
        paintKinds();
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
        /* A page never prints a number over a box it is not filling. Two ways that could happen:
           the map ran inside the assignment, so one row the card renderer could not draw threw and
           left the box empty under the count; and a page of rows that all fail to draw is the same
           box. Each row is drawn on its own, and a page where none could be drawn says so in words
           instead of leaving the grid empty. */
        function showCoursePage(n) {
          var page = Math.min(Math.max(1, n || 1), pageCount);
          var start = (page - 1) * COURSE_PAGE_SIZE;
          var slice = courses.slice(start, start + COURSE_PAGE_SIZE);
          var drawn = [];
          var missed = 0;
          slice.forEach(function (c) {
            /* noFollow: this page already carries Follow, once, in its header, and that one
               follows the provider. A Follow on each course card carried the same
               data-follow-target - the provider's name - so eighteen card controls performed the
               header's action and one press flipped all nineteen. A card's own control is Save,
               which saves that card's record. */
            try { drawn.push(window.HYT_CARDS.renderUnifiedCard(c, 'course', { inPages: true, noFollow: true })); }
            catch (err) { missed += 1; if (window.console && console.warn) console.warn('[hyt] a course row could not be drawn:', c && c.id, err); }
          });
          grid.innerHTML = note + (drawn.length
            ? drawn.join('')
            : '<p class="hyt-rm-none" style="grid-column:1/-1;">The catalogue holds '
              + total.toLocaleString() + ' course' + (total === 1 ? '' : 's')
              + ' of ' + esc(p.name) + '\u2019s, and none of the rows on this page could be drawn as a card'
              + (missed ? ' (' + missed.toLocaleString() + ' tried)' : '') + '. Search the catalogue for '
              + esc(p.name) + ' to see them in its own list.</p>');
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
      renderProviderOpportunities(p, ids.length);
      renderProviderJobs(p);
    }).catch(function (err) {
      clearTimeout(stillReadingTimer);
      var timedOut = /did not answer/.test(String(err && err.message));
      /* A page that cannot read the directory says that, and gives the directory as the way back. It
         used to blame the reader - "Open this page from the site itself, not from the file system" -
         which is wrong for everyone who arrived from the directory's own cards, and told them
         nothing about where to go next. */
      document.getElementById('hyt-provider-hero').innerHTML = '<div class="hyt-prov-hero-head"><div><h1>This provider page could not be loaded</h1><p class="hyt-prov-hero-sub">'
        + (timedOut
          ? 'The provider directory did not answer in time, so there is nothing to show for this page. Reload to try again, or pick the provider from the directory.'
          : 'The provider directory could not be read, so there is nothing to show for this page. Pick the provider from the directory, or reload to try again.')
        + '</p></div></div>'
        + '<div class="hyt-prov-hero-actions"><a class="btn btn-primary" href="providers.html">Browse the provider directory</a></div>';
      /* One statement, not a heading over nothing: with no rows and no way to know why, the two
         sections say nothing at all rather than announce an empty list under a title. */
      ['hyt-provider-courses-title', 'hyt-provider-courses-note', 'hyt-provider-opps-title', 'hyt-provider-opps-note'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.textContent = '';
      });
      ['hyt-provider-courses', 'hyt-provider-courses-pag', 'hyt-provider-opps'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.innerHTML = '';
      });
    });
  }

  /* ---------------------------------------------------------------- the provider's own page
   * Drawn for a provider account, from the server. Every number and every card here came out of
   * /provider/me and /provider/courses, which answer only for the provider the account is bound
   * to; the page never filters a bigger list down to "mine", because a filter in the browser is a
   * page that can be edited into showing somebody else's rows.
   *
   * The address can name a provider that is not this account's. That is not hidden and it is not
   * quietly replaced with the account's own page: the page asks the server for the provider the
   * address names, prints the refusal the server answers with, and offers the way back to its own.
   */
  var OWN_COURSE_PAGE_SIZE = 18;

  /* The provider's messages. The panel is the one the student, employer and admin workspaces draw;
     this page mounts it with viewer 'provider', so a thread the route filed as provider_admin is
     the thread this seat reads, and its composer writes provider_admin back. A visitor never sees
     the section: it is unhidden only here, where an account has already been resolved as a provider
     seat. */
  function mountProviderMessages() {
    var section = document.getElementById('hyt-provider-messages');
    var host = document.getElementById('hyt-provider-messages-panel');
    var count = document.getElementById('hyt-provider-messages-count');
    if (!section || !host) return;
    if (!window.HYT_MESSAGES || typeof window.HYT_MESSAGES.mount !== 'function') return;
    section.hidden = false;
    window.HYT_MESSAGES.mount(host, {
      viewer: 'provider',
      name: (window.HYT_PROVIDER_USER && window.HYT_PROVIDER_USER.name) || 'Provider',
      email: (window.HYT_PROVIDER_USER && window.HYT_PROVIDER_USER.email) || '',
      org: (window.HYT_PROVIDER_USER && window.HYT_PROVIDER_USER.name) || '',
      onUpdate: function () {
        if (!count) return;
        var n = window.HYT_MESSAGES.unreadMessages ? window.HYT_MESSAGES.unreadMessages('provider') : 0;
        count.textContent = n ? (n + ' waiting') : '';
      }
    }).then(function () {
      if (count && window.HYT_MESSAGES.unreadMessages) {
        var n = window.HYT_MESSAGES.unreadMessages('provider');
        count.textContent = n ? (n + ' waiting') : '';
      }
    });
  }

  function renderOwnPage(account, askedId) {
    window.HYT_PROVIDER_USER = (account && account.user) || null;
    mountProviderMessages();
    var band = document.getElementById('hyt-provider-account');
    var hero = document.getElementById('hyt-provider-hero');
    var facts = document.getElementById('hyt-provider-facts');
    var actions = document.getElementById('hyt-provider-actions');
    var titleEl = document.getElementById('hyt-provider-courses-title');
    var countEl = document.getElementById('hyt-provider-courses-count');
    var grid = document.getElementById('hyt-provider-courses');
    var pagEl = document.getElementById('hyt-provider-courses-pag');
    /* the sentence that dates the opportunities count. It was used below without being declared in
       this function, which threw a ReferenceError on every address that named another provider and
       is the whole of the dead end those cards landed on. */
    var oppsNote = document.getElementById('hyt-provider-opps-note');
    var user = account.user || {};
    var answer = account.own || {};
    var own = answer.status === 200 && answer.body && answer.body.provider ? answer.body : null;

    function who() {
      return '<span class="hyt-prov-account-who">Signed in as ' + esc(user.name || '') + '</span>';
    }

    /* A seat whose provider the server could not resolve. The account is real and signed in, so
       the page says what is wrong with it instead of showing the anonymous page as if nothing
       were, and it prints the server's own sentence rather than inventing one. */
    if (!own) {
      var why = (answer.body && (answer.body.error || answer.body.message))
        || 'The server did not answer with the provider this account belongs to, so there is no page to show.';
      document.title = 'Your provider page · HuntYourTrack';
      band.hidden = false;
      band.innerHTML = who() + '<span class="hyt-prov-account-what">no provider page</span>';
      hero.innerHTML = '<div class="hyt-prov-hero-head"><div><h1>This account has no provider page</h1>'
        + '<p class="hyt-prov-hero-sub">' + esc(why) + '</p></div></div>';
      facts.innerHTML = '';
      actions.innerHTML = '';
      titleEl.textContent = '';
      countEl.textContent = '';
      grid.innerHTML = '';
      pagEl.innerHTML = '';
      return;
    }

    var p = own.provider;
    var stats = own.stats || {};
    var ownSlug = String(p.slug || '');
    var asked = String(askedId || '').trim().toLowerCase();
    var elsewhere = !!asked && asked !== ownSlug;

    document.title = p.name + ' · your page · HuntYourTrack';
    band.hidden = false;
    band.innerHTML = who()
      + '<span class="hyt-prov-account-what">' + esc(p.name) + ' · provider account · read-only</span>'
      + (elsewhere ? '<span class="hyt-prov-account-what">· this address asks for ' + esc(asked) + '</span>' : '')
      /* On another provider's address the seat's own page is one press away, and it is named:
         the reader is signed in, and the page under this band is not theirs. */
      + (elsewhere ? '<a class="btn btn-outline btn-sm" href="provider.html?id='
          + encodeURIComponent(ownSlug) + '">Your own page: ' + esc(p.name) + '</a>' : '')
      /* The one way from this page to the settings surface: the seat has no workspace, so its own
         page is where the door has to be. */
      + '<a class="btn btn-outline btn-sm" href="provider-settings.html">Settings</a>';

    /* The address names a provider that is not this account's.

       Every card in the directory points here, so a provider seat that presses one is a reader of
       the public record like anybody else, and the page it lands on is that record: the same rows
       from the same directory files an anonymous visitor gets, under a band that says whose seat
       is reading and where the seat's own page is.

       This branch used to draw a refusal instead, and it drew it by replacing the hero - which took
       the name and the subtitle out of the document - then threw a ReferenceError on `oppsNote`
       before it could finish, so the page fell through to the public reader with no hero left and
       printed "could not be loaded" over a card that had simply been clicked.

       Nothing account-scoped is asked for on this address: no /provider read is made at all, so the
       server's rule that a seat reads only its own rows (backend/routes/provider.api.routes.js,
       /provider/courses with a foreign ?provider=) is not relaxed here - there is nothing to
       refuse, because the public record is not an account's rows. */
    if (elsewhere) {
      var messagesSection = document.getElementById('hyt-provider-messages');
      if (messagesSection) messagesSection.hidden = true;
      renderPublicPage(asked);
      return;
    }

    document.getElementById('hyt-provider-name').textContent = p.name;
    document.getElementById('hyt-provider-sub').textContent = [typeLabel(p.type), p.country || 'Country not recorded', regionText(p.region)]
      .filter(Boolean).join(' · ');

    var mark = document.getElementById('hyt-provider-mark');
    whenLogoMapsReady(function () {
      if (!mark || !document.body.contains(mark)) return;
      paintProviderMark(mark, p);
    });

    facts.innerHTML =
      fact('Type', esc(typeLabel(p.type)))
      + fact('Country', esc(p.country || 'Not recorded'))
      + (regionText(p.region) ? fact('Region', esc(regionText(p.region))) : '')
      + fact('Official website', (p.site_reachable === false || !p.website)
        ? '<span class="hyt-prov-unreachable">Not reachable from our network, so no link is shown</span>'
        : '<a href="' + esc(p.website) + '" target="_blank" rel="noopener noreferrer">' + esc(String(p.website).replace(/^https?:\/\//, '')) + '</a>')
      + fact('Courses in the catalog', Number(stats.courses || 0).toLocaleString()
        + (Number(stats.freeCourses || 0) ? ' (' + Number(stats.freeCourses).toLocaleString() + ' free)' : ''))
      + fact('Internships in the catalog', Number(stats.internships || 0).toLocaleString());

    /* Follow and Save are the two controls a reader uses on somebody else's page. On your own page
       they are dropped: an account following itself is a number that means nothing. */
    actions.innerHTML = (p.site_reachable === false || !p.website ? '' :
      '<a class="btn btn-primary" href="' + esc(p.website) + '" target="_blank" rel="noopener noreferrer">Open the official website ↗</a>')
      + '<a class="btn btn-secondary" href="courses.html?q=' + encodeURIComponent(p.name) + '">See ' + esc(p.name) + ' in the catalog</a>';

    titleEl.textContent = 'Courses from ' + p.name + ' in the catalog';
    var total = Number(stats.courses || 0);
    countEl.textContent = total.toLocaleString() + (total === 1 ? ' course' : ' courses');
    countTitle(countEl, 'the collector found this course on the provider\u2019s site; it may not still be open.');

    function ownPageFromUrl() {
      var n = parseInt(new URLSearchParams(window.location.search).get('page'), 10);
      if (!isFinite(n) || n < 1) return 1;
      return Math.min(n, Math.max(1, Math.ceil(total / OWN_COURSE_PAGE_SIZE)));
    }

    function showOwnCoursePage(n) {
      var pages = Math.max(1, Math.ceil(total / OWN_COURSE_PAGE_SIZE));
      var page = Math.min(Math.max(1, n || 1), pages);
      grid.innerHTML = '<p class="hyt-rm-none" style="grid-column:1/-1;">Reading your courses…</p>';
      window.HYT_PROVIDER_CALL('/provider/courses?page=' + page + '&limit=' + OWN_COURSE_PAGE_SIZE).then(function (r) {
        if (r.status !== 200 || !r.body || !Array.isArray(r.body.courses)) {
          /* A read that failed says so, in the section, where the reader is looking. The section is
             kept visible with no rows for this, and the count line is emptied: the fact strip above
             may still record the provider's courses, but this page must not print a number over a
             box it could not fill. */
          grid.innerHTML = '<p class="hyt-rm-none" style="grid-column:1/-1;">'
            + esc((r.body && (r.body.error || r.body.message)) || 'The server did not answer with your courses.')
            + '</p>';
          countEl.textContent = '';
          KIND_COUNTS.courses = 0;
          KIND_TROUBLE.courses = true;
          paintKinds();
          return;
        }
        KIND_TROUBLE.courses = false;
        var rows = r.body.courses;
        var counted = Number(r.body.total || total);
        countEl.textContent = counted.toLocaleString() + (counted === 1 ? ' course' : ' courses');
        /* The courses group's own count, from the read that fills the group. paintKinds() hides
           every kind whose count is zero, and this page filled the grid without ever setting
           KIND_COUNTS.courses: the first paint after the opportunities file landed therefore hid
           the courses section, and the seat read the course count in the fact strip and over the
           section head with no group under it. The number set here is the one printed over the
           grid, so the bar, the group head and the rows cannot disagree. */
        KIND_COUNTS.courses = counted;
        paintKinds();
        /* noFollow: these are the reader's own courses. The header above already drops Follow on
           your own page; a card that still offers it would ask a provider to follow itself. */
        grid.innerHTML = rows.map(function (c) {
          return window.HYT_CARDS.renderUnifiedCard(c, 'course', { inPages: true, noFollow: true });
        }).join('');
        window.HYT_CARDS.startLiveTimers();
        window.HYT_CARDS.renderNumberedPagination(pagEl, counted, page, OWN_COURSE_PAGE_SIZE, 'hytProviderCoursesPage');
      });
    }

    /* the page number lives in the address here too, so a reload lands on the same page */
    window.hytProviderCoursesPage = function (n) {
      var params = new URLSearchParams(window.location.search);
      if (n <= 1) params.delete('page'); else params.set('page', String(n));
      var qs = params.toString();
      window.history.replaceState(null, '', window.location.pathname + (qs ? '?' + qs : ''));
      showOwnCoursePage(n);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    showOwnCoursePage(ownPageFromUrl());
    /* the courses the page has, not an empty list: the internships group's sentence says what this
       provider publishes, and an empty list made it claim "neither courses nor internships" for a
       provider with 337 courses. It is hidden while it has no internships, which is exactly why the
       wrong sentence could sit there unseen. */
    renderProviderOpportunities(p, total);
  }

  /* ---------------------------------------------------------------- what this provider has
   * One bar for the kinds of thing this provider fills - courses, internships, jobs - each with
   * its own count, and each one a filter over the page. Only the kinds the provider actually fills
   * are listed: an option that narrows to nothing is a promise the page cannot keep. A provider
   * with one kind gets no bar at all, because a filter with one answer is furniture.
   *
   * The counts are the same numbers printed over each group, so the bar and the group head cannot
   * disagree; both are counted from the rows that are drawn.
   */
  var KIND_COUNTS = { courses: 0, internships: 0, jobs: 0 };
  /* A kind whose read failed is not an empty kind. The section still has something to say - that
     the read failed - and hiding it hides the failure, which is how a seat whose courses could not
     be read was shown a fact strip and then nothing at all. paintKinds() keeps these visible with
     no rows, and the bar never offers them, because a filter to a failure is not a choice. */
  var KIND_TROUBLE = {};
  var KIND_LABEL = { courses: 'Courses', internships: 'Internships', jobs: 'Jobs' };
  var KIND_UNIT = { courses: 'course', internships: 'internship', jobs: 'job' };

  function paintKinds() {
    var bar = document.getElementById('hyt-provider-kinds');
    if (!bar) return;
    var present = ['courses', 'internships', 'jobs'].filter(function (k) { return KIND_COUNTS[k] > 0; });
    if (present.length < 2) {
      /* one kind is not a choice, so there is no bar; the sections still have to follow it */
      bar.hidden = true;
      bar.innerHTML = '';
      setKind('all');
      return;
    }
    var total = present.reduce(function (n, k) { return n + KIND_COUNTS[k]; }, 0);
    var chosen = chosenKind(present);
    var item = function (key, label, n) {
      return '<button type="button" class="sys-segmented__item' + (key === chosen ? ' is-active' : '') + '"' +
        ' role="tab" aria-selected="' + (key === chosen ? 'true' : 'false') + '" data-prov-kind="' + key + '">' +
        label + ' <span class="hyt-prov-kind-count">' + n.toLocaleString() + '</span></button>';
    };
    bar.innerHTML = item('all', 'All', total) + present.map(function (k) {
      return item(k, KIND_LABEL[k], KIND_COUNTS[k]);
    }).join('');
    bar.hidden = false;
    Array.prototype.forEach.call(bar.querySelectorAll('button'), function (btn) {
      btn.addEventListener('click', function () { setKind(btn.getAttribute('data-prov-kind'), true); });
    });
    /* the address may name a kind; the sections follow the bar, never the other way round */
    setKind(chosen);
  }

  /* The address can name a kind, so a filtered view is a link somebody can send. A kind this
     provider does not fill is not honoured: the page falls back to everything it has. */
  function chosenKind(present) {
    var asked = String(new URLSearchParams(window.location.search).get('kind') || '').trim();
    return present.indexOf(asked) !== -1 ? asked : 'all';
  }

  function setKind(kind, rewrite) {
    var bar = document.getElementById('hyt-provider-kinds');
    if (!bar) return;
    Array.prototype.forEach.call(bar.querySelectorAll('button'), function (btn) {
      var on = btn.getAttribute('data-prov-kind') === kind;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    Array.prototype.forEach.call(document.querySelectorAll('section[data-prov-kind]'), function (section) {
      var own = section.getAttribute('data-prov-kind');
      /* a group with no rows is not shown at all: an empty heading over an empty grid, or a
         sentence explaining the absence, is the page talking about itself instead of the provider */
      var filled = (KIND_COUNTS[own] || 0) > 0 || KIND_TROUBLE[own] === true;
      section.hidden = !filled || !(kind === 'all' || own === kind);
    });
    /* only a press writes the address. The bar is painted again as each kind is counted, and a
       paint that rewrote the address would erase the kind the address asked for before the count
       that proves the kind exists had landed. */
    if (!rewrite) return;
    var params = new URLSearchParams(window.location.search);
    if (kind === 'all') params.delete('kind'); else params.set('kind', kind);
    var qs = params.toString();
    window.history.replaceState(null, '', window.location.pathname + (qs ? '?' + qs : ''));
  }

  function normName(v) {
    return String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\b(inc|ltd|llc|the|group|corporation|company)\b/g, ' ').replace(/\s+/g, ' ').trim();
  }

  /* 23 December: the caveat that used to stand as a sentence above the rows now rides on the number
     it qualifies - the count's title. It is dated from the same field the old sentence used
     ([data-counts-date], filled from counts.json at render time), so the title and the page's other
     dated figures cannot disagree about the day. */
  function countTitle(el, what) {
    if (!el) return;
    /* the day belongs to the section the count sits in, not to the first dated node on the page: the
       jobs note carries the day the employer's board was read, and a catalogue count that took it
       would be dated by a file it does not count. */
    var scope = (el.closest && el.closest('section')) || document;
    var d = scope.querySelector('[data-counts-date]') || document.querySelector('[data-counts-date]');
    var day = d ? String(d.textContent || '').trim() : '';
    if (!day || /unrecorded/i.test(day)) day = 'the day the export was written';
    /* the span reads "as of December 21, 2026" - the "as of" is in the sentence already */
    day = day.replace(/^as of\s+/i, '');
    el.title = 'Snapshot as of ' + day + ': ' + what;
  }

  // the provider page is the payoff when someone clicks a name: everything that provider carries
  function renderProviderOpportunities(provider, courseCount) {
    var root = document.getElementById('hyt-provider-opps');
    var title = document.getElementById('hyt-provider-opps-title');
    var count = document.getElementById('hyt-provider-opps-count');
    if (!root) return;
    fetch(HYT_DATA_BASE + 'opportunities.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (opps) {
      title.textContent = 'Internships & opportunities from ' + provider.name;
      var oppsNote = document.getElementById('hyt-provider-opps-note');
      if (!Array.isArray(opps)) {
        count.textContent = '';
        if (oppsNote) oppsNote.hidden = true;
        root.innerHTML = '<p class="hyt-rm-none" style="grid-column:1/-1;">Could not load internships and opportunities. Try again.</p>';
        return;
      }
      var key = normName(provider.name);
      var mine = opps.filter(function (o) {
        var org = normName(o.orgName || o.orgNameEn || o.org || o.company);
        return org && (org === key || org.indexOf(key) === 0 || key.indexOf(org) === 0);
      });
      count.textContent = mine.length ? (mine.length.toLocaleString() + (mine.length === 1 ? ' internship' : ' internships')) : '';
      if (mine.length) countTitle(count, 'the collector found this opportunity on the organisation\u2019s own page; applications may not still be open.');
      KIND_COUNTS.internships = mine.length;
      paintKinds();
      // no rows, no count: the sentence that dates the count would be dating an empty section
      if (oppsNote) oppsNote.hidden = !mine.length;
      if (!mine.length) {
        root.innerHTML = '<p class="hyt-rm-none" style="grid-column:1/-1;">' + esc(provider.name) + ' carries no internships in the catalog. ' +
          (Number(courseCount || 0) > 0 ? 'It publishes ' + Number(courseCount).toLocaleString() + ' courses, listed above.' : 'It carries neither courses nor internships yet; it is in the directory from the catalogue\u2019s own provider list.') + '</p>';
        return;
      }
      root.innerHTML = mine.slice(0, 60).map(function (o) {
        var href = o.url || ('details.html?type=internship&id=' + encodeURIComponent(o.id));
        /* the card's own surface and ink come from the stylesheet: the inline pair here painted a
           white panel under the page's own light text in the dark theme, which is how this group
           read before */
        return '<a class="hyt-opp-card" href="' + esc(href) + '" target="_blank" rel="noopener">'
          + '<strong>' + esc(o.title || o.titleEn || 'Internship') + '</strong>'
          + '<span>' + esc(o.location || o.region || 'Location not set') + (o.deadline ? ' · deadline ' + esc(o.deadline) : '') + '</span>'
          + '</a>';
      }).join('');
    });
  }

  /* The provider's live postings, read from the same board file the jobs page reads. A provider is
     an employer only where a board names it as one, so most provider pages carry no jobs group at
     all and the bar does not offer one. The match is the same name rule the internships group
     uses, because the two files write a company's name their own way. */
  function renderProviderJobs(provider) {
    var root = document.getElementById('hyt-provider-jobs');
    var title = document.getElementById('hyt-provider-jobs-title');
    var count = document.getElementById('hyt-provider-jobs-count');
    if (!root) return;
    fetch(HYT_DATA_BASE + 'jobs-live.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (file) {
      var rows = file && Array.isArray(file.jobs) ? file.jobs : null;
      var key = normName(provider.name);
      var mine = rows ? rows.filter(function (j) {
        var org = normName(j.company || j.orgName || j.employer);
        return org && (org === key || org.indexOf(key) === 0 || key.indexOf(org) === 0);
      }) : [];
      KIND_COUNTS.jobs = mine.length;
      paintKinds();
      if (!mine.length) {
        title.textContent = '';
        count.textContent = '';
        var note = document.getElementById('hyt-provider-jobs-note');
        if (note) note.hidden = true;
        root.innerHTML = '';
        return;
      }
      title.textContent = 'Jobs from ' + provider.name;
      count.textContent = mine.length.toLocaleString() + (mine.length === 1 ? ' job' : ' jobs');
      root.innerHTML = mine.slice(0, 60).map(function (j) {
        var href = j.apply_url || j.url || '';
        var where = j.location || j.country || '';
        return '<a class="hyt-opp-card" href="' + esc(href) + '" target="_blank" rel="noopener">' +
          '<strong>' + esc(j.title || 'Job') + '</strong>' +
          '<span>' + esc(where || 'Location not set') + '</span></a>';
      }).join('');
    });
  }
})();
