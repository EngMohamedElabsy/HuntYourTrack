/* The admin console's five groups, and the bar each one carries.
 *
 * Nine sections used to sit side by side in the dock with no sign of which answered the same
 * question. They are five questions now - is the platform healthy, who is here, is what is listed
 * right, does anyone need an answer, what are my settings - and each group's bar carries its own
 * pages, so a reader sees where they are and what else is in the same place.
 *
 * The bar is drawn into every member section of its group, from one list, so the five cannot drift
 * apart. It switches pages with the console's own select(), which is what the dock does: nothing
 * here re-implements navigation.
 */
(function () {
  'use strict';

  var GROUPS = [
    { key: 'platform', label: 'Platform', pages: [
      { id: 'overview', label: 'Overview' },
      /* The two queues the overview used to carry under its figures are a page of their own: what
         needs a decision is a different question from what the platform holds, and four zero rows
         under the figures said nothing four times. It lives in the overview section, which is where
         the cards are drawn, and shows only them. */
      { id: 'attention', label: 'Attention', inSection: 'overview' },
      { id: 'charts', label: 'Charts' }
      /* The nightly run is NOT a platform page, and it used to be listed here as well as in the
         dock, so the overview's bar offered a Pipeline chip beside a dock tile that opened the same
         section. It has its own group below, where the checks that read what the run wrote sit
         beside it - the owner asked for that on 23 December: "we'll have pipeline, data pipeline,
         beside it testing, so the results show right away and it is ordered". */
    ] },
    /* One question, two pages: what the nightly run did, and whether the repository's own checks
       still answer. Testing used to be a destination of its own in the dock, which put a page that
       only reads the pipeline's output two places away from the pipeline. */
    { key: 'pipeline', label: 'Pipeline', pages: [
      { id: 'pipeline', label: 'Data Pipeline' },
      { id: 'test', label: 'Testing' },
      /* The two tables of how data gets in: the machine-readable routes and the pages. They sit
         beside the run they belong to rather than in a group of their own, because a reader asking
         "did last night work" and "does this source answer now" is asking one question twice. */
      { id: 'reverse-api', label: 'Reverse API Engineering' },
      { id: 'scraping', label: 'Web Scraping' }
    ] },
    { key: 'people', label: 'People', pages: [
      { id: 'people', label: 'People' },
      { id: 'approvals', label: 'Approvals' }
    ] },
    { key: 'content', label: 'Content', pages: [
      { id: 'catalog', label: 'Catalog & Providers' },
      /* The postings board carries the export and the full-screen mode the owner asked to keep, and
         it had no route at all: no dock tile, no group page, and no control in the console that
         selected it, so the only way in was typing #postings into the address bar. It belongs in
         the Content bar beside Catalog, which is the group of pages about what is listed - the same
         move that put Testing beside Data Pipeline, and it gains a route without an eleventh dock
         entry. */
      { id: 'postings', label: 'Postings' },
      { id: 'reports', label: 'Reports' }
    ] },
    { key: 'support', label: 'Support', pages: [
      { id: 'messages', label: 'Messages' }
    ] },
    { key: 'account', label: 'Account', pages: [
      { id: 'settings', label: 'Settings' }
    ] }
  ];

  function groupOf(sectionId) {
    for (var i = 0; i < GROUPS.length; i++) {
      for (var j = 0; j < GROUPS[i].pages.length; j++) {
        if (GROUPS[i].pages[j].id === sectionId) return GROUPS[i];
      }
    }
    return null;
  }

  function barFor(g, current) {
    /* A bar that switches between one page is not a switch: it is a title band above a panel that
       then has to fit under it, which is the shape the Messages page was asked to stop being. A
       group with a single destination draws no bar at all. */
    if (!g.pages || g.pages.length < 2) return null;
    var bar = document.createElement('div');
    bar.className = 'hyt-cat-bar hyt-group-bar';
    bar.setAttribute('data-group', g.key);
    var title = document.createElement('div');
    title.className = 'hyt-cat-bar-title';
    var kicker = document.createElement('span');
    kicker.className = 'hyt-ws-kicker';
    kicker.textContent = g.label;
    var h = document.createElement('h2');
    h.textContent = (g.pages.filter(function (p) { return p.id === current; })[0] || g.pages[0]).label;
    title.appendChild(kicker);
    title.appendChild(h);
    bar.appendChild(title);

    if (g.pages.length > 1) {
      var strip = document.createElement('div');
      strip.className = 'hyt-cat-switch hyt-cat-pages';
      strip.setAttribute('role', 'tablist');
      strip.setAttribute('aria-label', g.label + ' pages');
      g.pages.forEach(function (p) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'hyt-cat-tab' + (p.id === current ? ' is-active' : '');
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-selected', p.id === current ? 'true' : 'false');
        b.setAttribute('data-group-page', p.id);
        b.textContent = p.label;
        b.addEventListener('click', function () {
          var target = p.inSection || p.id;
          if (window.HYT_WORKSPACE && typeof window.HYT_WORKSPACE.select === 'function') window.HYT_WORKSPACE.select(target);
          if (p.inSection) showAttention(true);
        });
        strip.appendChild(b);
      });
      bar.appendChild(strip);
    }
    return bar;
  }

  /* The page's actions belong in its bar. The console repaints a section after the bar is built,
     so the original row comes back under it; a copy goes into the bar and the loose row is hidden,
     which survives a repaint because the copy is ours. */
  /* ── the page bar ────────────────────────────────────────────────────────────
     Every page carries one, directly under its group bar, and it holds what this page actually has:
     the page's own actions on the right, the read facts behind its figures, and Full screen for the
     table it acts on. One builder and one set of classes for all of them, so no page can drift into
     a shape of its own; the catalog's bar is the same object, built from its own table strip. */
  function pageBarFor(sec) {
    var bar = sec.querySelector('.hyt-page-bar');
    if (bar) return bar;
    /* the catalog's toolbar is this bar: its own table strip already sits in it */
    var cat = sec.querySelector('#admin-cat-bar');
    if (cat) { cat.classList.add('hyt-page-bar'); return cat; }
    bar = document.createElement('div');
    bar.className = 'hyt-cat-bar hyt-page-bar';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'This page');
    bar.innerHTML = '<div class="hyt-page-bar-left"></div><div class="hyt-page-bar-right"></div>';
    var group = sec.querySelector('.hyt-group-bar');
    var card = sec.querySelector('.hyt-page-figures');
    if (group && group.nextSibling) sec.insertBefore(bar, group.nextSibling);
    else if (card) sec.insertBefore(bar, card);
    else sec.insertBefore(bar, sec.firstChild);
    return bar;
  }

  function pullActions(sec, bar) {
    if (bar.querySelector('.hyt-group-bar-actions')) return;
    var row = sec.querySelector('.hyt-page-actions');
    if (!row) return;
    var copy = row.cloneNode(true);
    copy.removeAttribute('id');
    copy.classList.add('hyt-page-bar-actions');
    var right = bar.querySelector('.hyt-page-bar-right');
    (right || bar).appendChild(copy);
    row.hidden = true;
    row.style.display = 'none';
  }


  /* ── the figures card, one per page ─────────────────────────────────────────
     Every page opens with the same object: a coloured, full-width card of four figures about the
     thing that page lists. Nothing here is typed in - each figure is measured from what the page
     has drawn (its own table) or from the file the page says it read, so a page that has not read
     anything shows a dash rather than a zero. */
  var PAGES = {
    overview:  { source: 'data/counts.json and GET /admin/stats', sel: null },
    charts:    { source: 'the shipped catalogue files', sel: '#admin-charts', mode: 'children', unit: 'charts' },
    /* The pipeline page has facts worth stating - what the record was read from, and the day it was
       written - but no table for a figures card to count: its panel draws its own figure tiles.
       `card: false` keeps the facts and leaves the card off. */
    pipeline:  { sel: null, card: false },
    /* Testing is the pipeline group's second page now (see the group list above). It counts the
       checks the page drew, and it carries no export stamp: the day counts.json was written says
       nothing about when these checks ran, and the page prints the run's own time at the top. */
    test:      { source: 'the record the checks write (scripts/ci/write-check-status.js)', sel: '#hyt-ck-rows .hyt-ck-row', mode: 'nodes', unit: 'checks', noStamp: true },
    /* The two ingestion tables count their own rows: the routes table one row per source, the
       pages table one row per site. The stamp is left off - the day counts.json was written says
       nothing about when a source last answered, and each row prints its own date. */
    'reverse-api': { source: 'GET /admin/ingestion/routes, read from the connector registry, the board table and the fetch script', sel: '#hyt-src-routes-rows', mode: 'table', unit: 'routes', noStamp: true },
    scraping:  { source: 'GET /admin/ingestion/routes, read from the curated page list and the postings file', sel: '#hyt-src-pages-rows', mode: 'table', unit: 'sources', noStamp: true },
    people:    { source: 'GET /admin/users', sel: '#admin-users-tbody', mode: 'table', unit: 'accounts' },
    approvals: { source: 'the postings queue', sel: '#admin-approvals-queue', mode: 'children', unit: 'waiting' },
    catalog:   { source: 'data/counts.json', sel: null },
    reports:   { source: 'GET /admin/reports', sel: '#admin-reports-list', mode: 'children', unit: 'reports' },
    messages:  { source: 'the message threads store', sel: '#admin-support-chats-list', mode: 'children', unit: 'threads' },
    settings:  { source: 'the signed-in account', sel: '#admin-settings-form', mode: 'fields', unit: 'fields' }
  };

  /* What this page holds, measured from the thing it draws. A table counts its body rows and its
     header cells; a list counts its rows; a form counts its fields. Nothing here knows a number
     the page has not drawn, so a page that has not painted yet shows a dash. */
  function measure(spec) {
    if (!spec || !spec.sel) return { rows: null, cols: null };
    var nodes = document.querySelectorAll(spec.sel);
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      /* measured whether or not the section is on screen: the console keeps every section in the
         document and shows one, and a page that is not showing still knows what it holds */
      if (spec.mode === 'table') {
        var rows = n.querySelectorAll('tr');
        var head = n.closest('table') ? n.closest('table').querySelectorAll('thead th').length : 0;
        return { rows: rows.length, cols: head };
      }
      /* A list that draws one row and one hidden panel per item counts its rows, not its
         children: the checks page printed twenty for ten checks. */
      if (spec.mode === 'nodes') return { rows: nodes.length, cols: null };
      if (spec.mode === 'fields') {
        var fields = n.querySelectorAll('input, select, textarea');
        return { rows: fields.length, cols: null };
      }
      /* A list counts its rows, not the block that says there are none. A block that says the
         read itself failed is not an empty list either: the page does not know what it holds, so
         the card shows a dash rather than a zero it did not read. The same goes for a list still
         being prepared: `aria-busy` on the container means nothing has been drawn into it yet, so
         a zero there would be a number nothing counted - the charts card printed 0 above fifteen
         charts because it measured the board before the board had drawn. */
      var kids = Array.prototype.slice.call(n.children);
      var unread = n.getAttribute('aria-busy') === 'true' ||
                   kids.some(function (c) { return c.hasAttribute && c.hasAttribute('data-unread'); });
      var rows = kids.filter(function (c) {
        /* the line that says there are none, the line that says the read failed, and the board's
           own heading are not rows: the charts page counted its title as a sixteenth chart */
        return !/^(P|SMALL)$/.test(c.tagName) && !c.classList.contains('hyt-empty') &&
               !c.classList.contains('is-empty') && !c.classList.contains('hyt-board-head');
      });
      return { rows: unread ? null : rows.length, cols: null };
    }
    return { rows: null, cols: null };
  }

  document.addEventListener('hyt:pipeline-record', paintAll);

  function figuresFor(id) {
    if (id === 'pipeline') return window.HYT_PIPELINE ? window.HYT_PIPELINE.recordFacts() : {};
    var spec = PAGES[id] || {};
    var m = measure(spec);
    var stamp = spec.noStamp ? null : ((window.__hytCounts && window.__hytCounts.generated) || null);
    return {
      unit: spec.unit || 'rows',
      rows: m.rows,
      cols: m.cols,
      source: spec.source || '\u2014',
      stamp: stamp
    };
  }

  /* Every page whose section holds a table gets a Full screen control in its bar, and the table's
     own wrapper becomes the thing that takes the window. One control, one rule, every page. */
  function addFullScreen(sec, bar) {
    /* one control per page: the catalog already carries its own in its toolbar */
    if (bar.querySelector('.hyt-full-btn')) return;
    var table = sec.querySelector('table');
    if (!table) return;
    var target = table.closest('.table-responsive, .hyt-users-table-wrap, .hyt-cat-view-scroll') || table.parentElement;
    if (!target) return;
    target.classList.add('hyt-table-full-target');
    /* it sits with the table it acts on, not in the bar: a reader who wants a bigger table is
       looking at the table */
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-secondary btn-sm hyt-full-btn';
    b.setAttribute('aria-pressed', 'false');
    b.textContent = 'Full screen';
    /* in the page's own toolbar row when it has one, so it sits beside the table's tabs; otherwise
       in a small row of its own directly above the table */
    var pageBar = pageBarFor(sec);
    if (pageBar) {
      b.style.marginLeft = 'auto';
      (pageBar.querySelector('.hyt-page-bar-right') || pageBar).appendChild(b);
    } else {
      var tools = document.createElement('div');
      tools.className = 'hyt-table-tools';
      tools.appendChild(b);
      if (target.parentNode) target.parentNode.insertBefore(tools, target);
    }
    /* The wrapper is chosen when the control is PRESSED, not when the page is built. Catalog &
       Providers draws its tables about five seconds after load, into `.hyt-cat-view-scroll`, so the
       wrapper that existed at init is not the one a reader is looking at: the class stayed on an
       empty element and Full screen flipped its label and expanded nothing - measured at 1440 and
       375, one target in the section, 0x0, holding no visible table, before and after the press.
       When two tables are visible in one section the first one takes the window, because a page is
       meant to carry one table at a time and the first is the one at the top. */
    function fullScreenTarget() {
      var tables = [].slice.call(sec.querySelectorAll('table'));
      var live = tables.filter(function (t) { return t.getBoundingClientRect().height > 5; })[0];
      if (!live) return null;
      return live.closest('.table-responsive, .hyt-users-table-wrap, .hyt-cat-view-scroll, .hyt-cat-table-wrap') || live.parentElement;
    }
    b.addEventListener('click', function () {
      var on = !sec.classList.contains('hyt-table-full');
      if (on) {
        var wrap = fullScreenTarget();
        if (wrap) {
          /* one target at a time: a stale wrapper keeps the class and would take the window with an
             empty table inside it */
          [].forEach.call(sec.querySelectorAll('.hyt-table-full-target'), function (el) {
            if (el !== wrap) el.classList.remove('hyt-table-full-target');
          });
          wrap.classList.add('hyt-table-full-target');
        }
      }
      sec.classList.toggle('hyt-table-full', on);
      document.documentElement.classList.toggle('hyt-table-full-lock', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.textContent = on ? 'Exit full screen' : 'Full screen';
    });
  }

  function paintFigures(sec, id) {
    var host = sec.querySelector('.hyt-page-figures');
    /* A page with no entry has nothing for this card to measure, and the fallback said so by
       drawing a box labelled "rows on this page" with a dash in it - a hole where a number should
       be, on a page that already states its own figures. No entry, no card. */
    if (!PAGES[id] || PAGES[id].card === false) {
      if (host && host.parentNode) host.parentNode.removeChild(host);
      if (PAGES[id]) paintFacts(sec, figuresFor(id));
      return;
    }
    if (!host) {
      host = document.createElement('section');
      host.className = 'hyt-page-figures hyt-cat-figures';
      host.setAttribute('aria-label', 'This page in figures');
      /* group bar, then the page bar, then the card: the bar says what the page reads, and the
         card is the number that came of it */
      var bar = sec.querySelector('.hyt-page-bar') || sec.querySelector('.hyt-group-bar');
      if (bar && bar.nextSibling) sec.insertBefore(host, bar.nextSibling);
      else if (bar) sec.appendChild(host);
      else sec.insertBefore(host, sec.firstChild);
    }
    var f = figuresFor(id);
    var n = function (v) { return v == null ? '\u2014' : Number(v).toLocaleString('en-US'); };
    host.innerHTML = '<div class="hyt-cat-fig-big">'
      + '<span class="hyt-cat-fig-label">' + f.unit + ' on this page</span>'
      + '<strong class="hyt-cat-fig-value">' + n(f.rows) + '</strong>'
      + '<div class="hyt-cat-fig-keys"></div>'
      + '</div>';
    /* what the card does not say - how many columns the table draws, which file the number came
       from, the day that file was written - is a fact about the page, not about the number, and it
       sits in the page bar with the rest of them. */
    paintFacts(sec, f);
  }

  /* The day the export was written is counts.json's own stamp, and it is the one figure no page
     draws for itself: every figures card prints it. Read once here, at boot, and the cards are
     repainted when it lands - read from the catalog page instead, it only arrived when someone
     opened that page, and every other page said "not recorded" until they did. */
  function readStamp() {
    if (window.__hytCounts || !window.HYT_FETCH_JSON) return;
    window.HYT_FETCH_JSON('../data/counts.json').then(function (c) {
      window.__hytCounts = c;
      paintAll();
    }).catch(function () { /* the cell says not recorded, which is true */ });
  }

  /* A table that has read its rows publishes them, and the figures cards are repainted from that
     read rather than from a second one. */
  document.addEventListener('hyt:catrows', function () { try { paintAll(); } catch (e) {} });

  function esc(t) {
    return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* The three facts every figures card used to carry in its own cells, said in the page bar
     instead: how many columns the table draws, which read the number came from, and the day that
     read was written. They are facts, not controls, so they are not buttons - nothing here invites
     a click on something that does nothing. */
  function paintFacts(sec, f) {
    var bar = pageBarFor(sec);
    var left = bar.querySelector('.hyt-page-bar-left');
    if (!left) return;
    /* A fact that does not exist on this page does not appear: a dash where a count cannot be
       reads as a number that went missing, and the reader is owed the absence, not a placeholder. */
    var facts = [];
    if (f.cols) facts.push({ label: 'Columns', value: String(f.cols) });
    /* A fact with no value is left out rather than drawn as a dash: "Read from —" says nothing and
       reads as a number that went missing. The value is what goes, never the fact that has one. */
    if (f.source && f.source !== '\u2014') facts.push({ label: 'Read from', value: f.source });
    if (f.stamp) facts.push({ label: 'Data written', value: f.stamp });
    var sig = JSON.stringify(facts);
    if (left.getAttribute('data-facts') !== sig) {
      left.setAttribute('data-facts', sig);
      left.innerHTML = facts.map(function (x) {
        return '<span class="hyt-page-fact"><span>' + esc(x.label) + '</span><strong>' + esc(x.value) + '</strong></span>';
      }).join('');
    }
    /* A bar with nothing in it is not drawn. It used to keep a border and a background for the sake
       of one control, which is a card holding nothing - the same defect as a figures card with a
       dash in it. The control it held (Full screen) sits on the table it expands now, so an empty
       bar has nothing left to hold. */
    var right = bar.querySelector('.hyt-page-bar-right');
    var busy = (right && right.children.length > 0) || bar.querySelector('.hyt-group-bar-actions, .hyt-cat-bar-tabs');
    if (sec.getAttribute('data-ws-section') === 'pipeline') bar.hidden = facts.length === 0 && !busy;
  }

  function paintAll() {
    GROUPS.forEach(function (g) {
      if (!g.pages || g.pages.length < 2) return;
      g.pages.forEach(function (p) {
        var sec = document.querySelector('[data-ws-section="' + p.id + '"]');
        if (!sec || !sec.querySelector('.hyt-group-bar')) return;
        /* the two pages that already draw their own coloured card keep it */
        if (p.inSection) return;
        if (sec.querySelector('#admin-kpis, #admin-cat-figures')) {
          /* it draws its own numbers, but the bar still says what the page reads: a page bar with
             nothing on its left reads as a hole, and the overview's reads are its own */
          if (p.id !== 'catalog') paintFacts(sec, figuresFor(p.id));
          return;
        }
        paintFigures(sec, p.id);
      });
    });
  }

  /* the Attention page: only the two queue cards in the overview section are on screen */
  function showAttention(on) {
    var sec = document.querySelector('[data-ws-section="overview"]');
    if (!sec) return;
    sec.classList.toggle('hyt-attention-only', !!on);
    /* The section shows one of its two pages, so the pill for the page on screen is the selected
       one - in both directions. Setting it only when Attention came on left Attention selected
       after the reader went back to Overview, which is a tab that says it is somewhere it is not. */
    var bar = sec.querySelector('.hyt-group-bar');
    if (!bar) return;
    bar.querySelectorAll('[data-group-page]').forEach(function (b) {
      var id = b.getAttribute('data-group-page');
      var active = on ? id === 'attention' : id === 'overview';
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  }
  /* any other page of the group clears it */
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-group-page]') : null;
    if (b && b.getAttribute('data-group-page') !== 'attention') showAttention(false);
  }, true);

  function build() {
    GROUPS.forEach(function (g) {
      g.pages.forEach(function (p) {
        var sec = document.querySelector('[data-ws-section="' + p.id + '"]');
        if (!sec) return;
        var existing = sec.querySelector('.hyt-group-bar');
        if (existing) { pullActions(sec, pageBarFor(sec)); return; }
        var bar = barFor(g, p.id);
        if (!bar) return;
        /* first thing in the section, above whatever it already draws */
        sec.insertBefore(bar, sec.firstChild);
        pullActions(sec, pageBarFor(sec));
        if (p.id !== 'pipeline') setTimeout(function () { addFullScreen(sec, pageBarFor(sec)); }, 1200);
      });
    });
    readStamp();
    [900, 1800, 3000, 4500, 6500].forEach(function (ms) { setTimeout(paintAll, ms); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(build, 400); });
  else setTimeout(build, 400);
  document.addEventListener('hyt:section-shown', function () { setTimeout(build, 40); });
  window.HYT_ADMIN_GROUPS = { groups: GROUPS, groupOf: groupOf };
})();
