/* HuntYourTrack · one mobile shell, three shapes (prototype, injected at capture time)
   Reads the section list the app already built into #hyt-side-dock, so the names, the icons
   and the order stay the app's own. Only the grouping and the three shapes are new. */
(function () {
  'use strict';
  var PHONE_MAX = 960;

  var GROUPS = {
    student: {
      order: ['Now', 'Plan', 'Library', 'Help', 'Account'],
      of: { overview: 'Now', 'for-you': 'Now', roadmap: 'Plan', cv: 'Plan', saved: 'Library', jobs: 'Library', support: 'Help', settings: 'Account' },
      /* the bar reads short, the sheet reads the section's own name: a bar label that has to
         ellipsise is a label that failed */
      short: { overview: 'Overview', roadmap: 'Roadmap', saved: 'Saved', 'for-you': 'My Track', jobs: 'Jobs' },
      primary: ['overview', 'roadmap', 'saved', 'jobs']
    },
    admin: {
      order: ['Watch', 'People', 'Catalog', 'Queue', 'Account'],
      of: {
        overview: 'Watch', numbers: 'Watch', reports: 'Watch',
        users: 'People', employees: 'People', provision: 'People',
        catalog: 'Catalog', courses: 'Catalog', providers: 'Catalog', jobs: 'Catalog',
        approvals: 'Queue', messages: 'Queue',
        settings: 'Account'
      },
      /* each short matches the sheet group it lives under, so the bar word and the heading
         teach each other instead of inventing a third name */
      short: { overview: 'Overview', users: 'People', approvals: 'Approvals', employees: 'Employees',
               numbers: 'Numbers', reports: 'Reports', provision: 'Provision', catalog: 'Catalog',
               courses: 'Courses', providers: 'Providers', messages: 'Messages', settings: 'Settings', jobs: 'Jobs' },
      primary: ['overview', 'users', 'approvals', 'jobs']
    },
    employer: {
      order: ['Now', 'Hiring', 'Queue', 'Account'],
      of: {
        overview: 'Now',
        postings: 'Hiring', post: 'Hiring', applicants: 'Hiring', jobs: 'Hiring',
        approvals: 'Queue', messages: 'Queue',
        settings: 'Account'
      },
      short: { overview: 'Overview', postings: 'Postings', applicants: 'Applicants', post: 'Post job', jobs: 'Jobs' },
      primary: ['overview', 'postings', 'applicants', 'jobs']
    }
  };

  var PIN_KEY = 'hyt_mnav_pin';
  var SHAPE_KEY = 'hyt_mnav_shape';
  var state = { items: [], role: 'student', shape: 'bottom', open: false, pinned: false };

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function store(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function read(k, d) { try { return localStorage.getItem(k) || d; } catch (e) { return d; } }

  function readItems() {
    var dock = document.getElementById('hyt-side-dock');
    if (!dock) return [];
    var label = (dock.getAttribute('aria-label') || '').toLowerCase();
    state.role = /admin/.test(label) ? 'admin' : (/employer|company/.test(label) ? 'employer' : 'student');
    return Array.prototype.map.call(dock.querySelectorAll('.hyt-dock-btn'), function (b) {
      var svg = b.querySelector('svg');
      return {
        id: b.getAttribute('data-section') || '',
        label: (b.querySelector('.hyt-dock-label') || b).textContent.trim(),
        icon: svg ? svg.outerHTML : '',
        /* a mark that names a page outside this workspace carries its address; the dock paints
           it as a link and the bar and sheet follow it instead of selecting a section */
        href: b.getAttribute('data-href') || '',
        active: b.classList.contains('active'),
        /* the count the page put on the dock mark (the admin's unread support messages); empty
           for every mark that has nothing waiting, so nothing else changes shape */
        badge: b.getAttribute('data-badge') || ''
      };
    }).filter(function (i) { return i.id && i.id !== '__denied'; });
  }

  function groups() {
    var conf = GROUPS[state.role] || GROUPS.student;
    var out = [], seen = {};
    (conf.order || []).forEach(function (name) { seen[name] = { name: name, items: [] }; out.push(seen[name]); });
    state.items.forEach(function (it) {
      var g = conf.of[it.id] || 'More';
      if (!seen[g]) { seen[g] = { name: g, items: [] }; out.push(seen[g]); }
      seen[g].items.push(it);
    });
    return out.filter(function (g) { return g.items.length; });
  }

  function activeId() {
    var hit = state.items.filter(function (i) { return i.active; })[0];
    if (hit) return hit.id;
    return (String(location.hash || '').replace(/^#/, '') || '');
  }

  function rowHtml(it, act) {
    var page = it.href || '';
    return '<a class="mnav-row' + (it.id === act ? ' active' : '') + '" href="' + esc(page || ('#' + it.id)) +
      '" data-section="' + esc(it.id) + '"' + (page ? ' data-href="' + esc(page) + '"' : '') + (it.id === act ? ' aria-current="page"' : '') + '>' +
      it.icon + '<span>' + esc(it.label) + '</span>' +
      (it.badge ? '<span class="mnav-count is-unread">' + esc(it.badge) + '</span>' : '') +
      '<span class="mnav-chev"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></span></a>';
  }

  function buildSheet() {
    var act = activeId();
    var conf = GROUPS[state.role] || GROUPS.student;
    var roleName = state.role === 'admin' ? 'Admin' : (state.role === 'employer' ? 'Employer' : 'Student');
    var sheet = document.createElement('section');
    sheet.id = 'hyt-mnav-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', 'Dashboard sections');
    sheet.innerHTML =
      '<div class="mnav-grab" aria-hidden="true"></div>' +
      '<div class="mnav-head"><h2>Dashboard</h2><span class="mnav-role">' + roleName + '</span></div>' +
      '<div class="mnav-body">' +
      groups().map(function (g) {
        return '<div class="mnav-group"><h3>' + esc(g.name) + '</h3>' +
          g.items.map(function (it) { return rowHtml(it, act); }).join('') + '</div>';
      }).join('') +
      '</div>' +
      '<div class="mnav-foot">' +
      '<button type="button" id="hyt-mnav-theme"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg><span data-hyt-theme-label></span></button>' +
      '<button type="button" id="hyt-mnav-account"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>Account</button>' +
      '</div>';
    document.body.appendChild(sheet);
    sheet.querySelectorAll('.mnav-row').forEach(function (r) {
      r.addEventListener('click', function (e) {
        e.preventDefault();
        var page = r.getAttribute('data-href');
        if (page) { close(); if (window.HYT_NAV && window.HYT_NAV.go) window.HYT_NAV.go(page); else window.location.href = page; return; }
        var id = r.getAttribute('data-section');
        if (window.HYT_WORKSPACE) window.HYT_WORKSPACE.select(id);
        close();
      });
    });
    /* The row was labelled "Appearance" and flipped the theme when pressed: a menu row that names a
       panel and does not open one. It says what it does now, in the same sentence as the bar's
       control, and the sentence is filled by i18n.js from the live theme. */
    var th = sheet.querySelector('#hyt-mnav-theme');
    if (th) {
      var span = th.querySelector('[data-hyt-theme-label]');
      var dark = document.documentElement.getAttribute('data-theme') === 'dark';
      if (span) span.textContent = dark ? 'Switch to light theme' : 'Switch to dark theme';
      th.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
    }
    if (th) th.addEventListener('click', function () {
      if (window.hytI18n && window.hytI18n.toggleTheme) window.hytI18n.toggleTheme();
      else if (typeof window.toggleAppTheme === 'function') window.toggleAppTheme();
    });
    var ac = sheet.querySelector('#hyt-mnav-account');
    if (ac) ac.addEventListener('click', function () {
      if (window.HYT_WORKSPACE) window.HYT_WORKSPACE.select('settings');
      close();
    });
    return sheet;
  }

  /* The dock is paged. Page one is the tab bar: the destinations this surface carries.
     Page two is the dock for the section you are in: its own group, so a swipe right puts
     the siblings of where you are under your thumb. A divider sits on the seam between the
     two, and two dots under it say how many pages there are, so the divider never claims a
     count it does not have. */
  function dockPages() {
    var conf = GROUPS[state.role] || GROUPS.student;
    var act = activeId();
    var ids = (conf.primary || []).filter(function (id) { return state.items.some(function (i) { return i.id === id; }); });
    if (!ids.length) ids = state.items.slice(0, 3).map(function (i) { return i.id; });
    var pages = [{ name: 'Destinations', items: ids.map(byId) }];
    var group = (conf.of && conf.of[act]) || 'More';
    var siblings = state.items.filter(function (it) { return ((conf.of && conf.of[it.id]) || 'More') === group; });
    if (siblings.length > 1) pages.push({ name: group, items: siblings, group: true });
    return pages;
  }
  function byId(id) { return state.items.filter(function (i) { return i.id === id; })[0]; }

  /* All owns the four-square grid, so the overview tile needs a glyph of its own: a dashboard
     panel, not a grid. Two destinations never share one icon. */
  var ICON_OVERRIDE = {
    overview: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/>' +
      '<rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>'
  };

  function tabHtml(it, act, conf, extra) {
    var shortName = (conf.short && conf.short[it.id]) || it.label;
    var icon = ICON_OVERRIDE[it.id] || it.icon;
    var badge = it.badge ? '<span class="mnav-badge">' + esc(it.badge) + '</span>' : '';
    return '<button type="button" class="mnav-tab' + (it.id === act ? ' active' : '') + (extra || '') +
      '" data-section="' + esc(it.id) + '"' + (it.href ? ' data-href="' + esc(it.href) + '"' : '') + (it.id === act ? ' aria-current="page"' : '') +
      ' aria-label="' + esc(it.label) + (it.badge ? ' — ' + esc(it.badge) + ' unread' : '') + '">' +
      icon + badge + '<span>' + esc(shortName) + '</span></button>';
  }

  function buildBar() {
    var conf = GROUPS[state.role] || GROUPS.student;
    var act = activeId();
    var pages = dockPages();
    var bar = document.createElement('nav');
    bar.id = 'hyt-mnav-bar';
    bar.setAttribute('aria-label', 'Workspace dock');
    /* a three-row list mark, not a four-square grid: Overview is already a grid, and two
       grids three tiles apart in one pill read as the same icon at 30px. */
    var allBtn = '<button type="button" class="mnav-tab mnav-all" id="hyt-mnav-all" aria-expanded="false">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/></svg>' +
      '<span>All</span></button>';
    /* All is pinned at the left end and the divider sits immediately after it, so the paging
       track holds section tiles only: nothing to the left of the divider ever moves */
    bar.innerHTML =
      '<div class="mnav-track">' +
      '<div class="mnav-pages">' +
      pages.map(function (pg, idx) {
        return '<div class="mnav-page' + (idx === 0 ? ' is-first' : '') + '" data-page="' + idx + '">' +
          '<div class="mnav-page-row">' +
          pg.items.filter(Boolean).map(function (it) { return tabHtml(it, act, conf); }).join('') +
          '</div></div>';
      }).join('') +
      '</div>' +
      '</div>' +
      '<span class="mnav-div" aria-hidden="true"></span>' +
      allBtn;
    document.body.appendChild(bar);
    /* The dock's marks are the top bar's marks: the shared fit normalizes each glyph to the
       same 19px optical ink in a 24px box with a 2px stroke. Called here because the bar is
       built after the shared shell has already run its own pass. */
    try { window.HYT_NAV_FIT && window.HYT_NAV_FIT.fit(); } catch (e) {}
    bar.querySelectorAll('.mnav-tab[data-section]').forEach(function (t) {
      t.addEventListener('click', function () {
        /* a drag that happens to end on a tile is not a tap */
        if (Date.now() - lastDragEnd < 350) return;
        var page = t.getAttribute('data-href');
        if (page) { if (window.HYT_NAV && window.HYT_NAV.go) window.HYT_NAV.go(page); else window.location.href = page; return; }
        if (window.HYT_WORKSPACE) window.HYT_WORKSPACE.select(t.getAttribute('data-section'));
        close();
      });
    });
    var allEl = bar.querySelector('#hyt-mnav-all');
    if (allEl) allEl.addEventListener('click', function () { if (Date.now() - lastDragEnd < 350) return; toggle(); });
    wirePaging(bar);
    wirePress(bar);
    return bar;
  }

  /* The gesture. touch-action: pan-y on the dock hands vertical drags to the page and keeps
     horizontal ones for us, so a swipe across the dock never scrolls the page and a swipe
     down the dock still does. The drag follows the finger to 1:1, snaps to the nearer page on
     release, and stops dead at the first and last page: at the edge it gives 14px of rubber
     band and springs back, so there is never a page of nothing to swipe into. */
  var pageState = { index: 0, count: 1, dragging: false, startX: 0, startY: 0, dx: 0, locked: null, width: 1 };

  /* geometry: fixed tile width and a constant gap, so the pill is only as wide as its
     content. A page that needs more row than the phone has narrows its tiles rather than
     growing the pill or running off it.

     The budget is the bar's own max-width (calc(100vw - 24px), capped at 366) minus what sits
     outside the paging track - the two end insets, the All tile and the divider - and it is
     read from the viewport rather than fixed: a 344px budget was wider than the 366px a 390
     phone allows and far wider than the 336px a 360 one does, so a page with four tiles put
     the All tile under the bar's own overflow clip at both widths. */
  /* All and the divider sit outside the paging track. The divider's real footprint is 5px -
     1px wide with a 2px margin either side - and that is what DIVW has to be: it was 13, so
     every bar was 8px wider than its content and All floated 8px off the end inset. */
  var TILE = 58, TGAP = 4, PADX = 14, ALLW = 58, DIVW = 5;
  function maxRow() {
    var barMax = Math.min(366, Math.max(240, window.innerWidth - 24));
    return barMax - PADX * 2 - ALLW - DIVW;
  }
  function geomFor(n) {
    n = Math.max(1, n);
    var t = TILE, max = maxRow();
    if (n * t + (n - 1) * TGAP > max) t = Math.floor((max - (n - 1) * TGAP) / n);
    t = Math.max(1, t);
    return { tile: t, row: n * t + (n - 1) * TGAP };
  }
  function pageTiles(bar, i) {
    var pg = bar.querySelector('.mnav-page[data-page="' + i + '"]');
    return pg ? pg.querySelectorAll('.mnav-tab').length : 0;
  }
  function trackWidth(bar, i) { return geomFor(pageTiles(bar, i)).row; }
  function pageWidth(bar, i) { return PADX * 2 + ALLW + DIVW + trackWidth(bar, i); }
  function widestPage(bar) {
    var w = 0;
    for (var i = 0; i < pageState.count; i++) w = Math.max(w, pageWidth(bar, i));
    return w;
  }
  function setTrack(bar, i) {
    var tr = bar.querySelector('.mnav-track');
    if (tr) tr.style.width = trackWidth(bar, i) + 'px';
  }
  function setWidth(bar, w, pageIdx) {
    bar.style.width = w + 'px';
    pageState.width = trackWidth(bar, pageIdx || 0);
    setTrack(bar, pageIdx || 0);
  }

  function applyPage(bar, dx, animate) {
    var pagesEl = bar.querySelector('.mnav-pages');
    if (!pagesEl) return;
    var pct = -pageState.index * 100;
    var shift = dx ? (dx / pageState.width) * 100 : 0;
    pagesEl.style.transition = animate ? 'transform 320ms cubic-bezier(0.22,1,0.36,1)' : 'none';
    pagesEl.style.transform = 'translateX(calc(' + pct + '% + ' + (dx || 0) + 'px))';

  }

  var lastDragEnd = 0;
  function goPage(bar, next, animate) {
    pageState.index = Math.max(0, Math.min(pageState.count - 1, next));
    pageState.settling = true;
    window.setTimeout(function () { pageState.settling = false; }, 340);
    setWidth(bar, pageWidth(bar, pageState.index), pageState.index);
    applyPage(bar, 0, animate !== false);
  
    /* the tabs that were hidden when the bar was first measured could not be fitted: a hidden
       svg has no box, so fitNavIcon leaves it alone. Every page turn asks for a fresh pass. */
    try { window.HYT_NAV_FIT && window.HYT_NAV_FIT.fit(); } catch (e) {}}

  /* Press magnify. The tile scales up under the finger, and the click that follows does the
     navigating, so the magnify is a state on the way to the action rather than a replacement
     for it. A press only starts when the dock is still: not mid-drag, not settling after a
     page change, and a drag that travels more than 8px cancels it. */
  function wirePress(bar) {
    var press = null;
    function canPress() { return !pageState.dragging && !pageState.settling; }
    function clear() { if (press) { press.el.classList.remove('is-press'); press = null; } }
    bar.addEventListener('pointerdown', function (ev) {
      var t = ev.target && ev.target.closest ? ev.target.closest('.mnav-tab') : null;
      if (!t || !canPress()) return;
      clear();
      press = { el: t, x: ev.clientX, y: ev.clientY, t0: Date.now(), moved: false };
      t.classList.add('is-press');
    }, true);
    bar.addEventListener('pointermove', function (ev) {
      if (!press) return;
      if (Math.abs(ev.clientX - press.x) > 8 || Math.abs(ev.clientY - press.y) > 8) {
        press.moved = true;
        press.el.classList.remove('is-press');
      }
    }, true);
    bar.addEventListener('pointerup', function () {
      if (!press) return;
      var p = press; press = null;
      if (p.moved || Date.now() - p.t0 > 600) { p.el.classList.remove('is-press'); return; }
      window.setTimeout(function () { p.el.classList.remove('is-press'); }, 170);
    }, true);
    bar.addEventListener('pointercancel', clear, true);
  }

  function wirePaging(bar) {
    var pages = bar.querySelectorAll('.mnav-page');
    pageState.count = pages.length;
    pageState.index = 0;
    bar.querySelectorAll('.mnav-page').forEach(function (pg, i) {
      var row = pg.querySelector('.mnav-page-row');
      if (row) row.style.setProperty('--mnav-tile', geomFor(pageTiles(bar, i)).tile + 'px');
    });
    /* one width for the role, the widest page, so the pill never resizes between pages and
       the first tile never moves under the hand */
    setWidth(bar, pageWidth(bar, pageState.index), pageState.index);
    applyPage(bar, 0, false);

    function begin(x, y) {
      pageState.dragging = true; pageState.locked = null;
      pageState.startX = x; pageState.startY = y; pageState.dx = 0;
      /* hold the widest page's width for the length of the drag, so the page sliding in is
         never clipped by a pill that is narrower than it */
      setWidth(bar, pageWidth(bar, pageState.index), pageState.index);
    }
    function move(x, y, ev) {
      if (!pageState.dragging) return false;
      var dx = x - pageState.startX, dy = y - pageState.startY;
      if (!pageState.locked) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return false;
        pageState.locked = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      }
      if (pageState.locked !== 'x') return false;
      if (ev && ev.cancelable) ev.preventDefault();
      var atStart = pageState.index === 0 && dx > 0;
      var atEnd = pageState.index === pageState.count - 1 && dx < 0;
      pageState.dx = (atStart || atEnd) ? Math.max(-14, Math.min(14, dx * 0.18)) : dx;
      applyPage(bar, pageState.dx, false);
      return true;
    }
    function end() {
      if (!pageState.dragging) return;
      pageState.dragging = false;
      var dx = pageState.dx; pageState.dx = 0;
      /* Only a real horizontal drag swallows the click that follows it. Every pointerup used to
         stamp a drag end, so a finger that went down and up on the same tile was read as a drag
         and the tile's own click handler skipped it - every tab in this bar was dead to touch
         and to a mouse, on the shipped build, and only a scripted .click() got through. */
      if (pageState.locked === 'x') lastDragEnd = Date.now();
      if (pageState.locked !== 'x') { setWidth(bar, pageWidth(bar, pageState.index), pageState.index); applyPage(bar, 0, true); return; }
      var threshold = Math.min(70, pageState.width * 0.22);
      var next = pageState.index;
      if (dx <= -threshold) next = pageState.index + 1;
      else if (dx >= threshold) next = pageState.index - 1;
      goPage(bar, next, true);
      pageState.locked = null;
    }

    /* Touch first: on a phone these are the events that actually arrive, and the listener is
       non-passive so a horizontal drag can be claimed before the page starts scrolling. */
    bar.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      begin(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });
    bar.addEventListener('touchmove', function (e) {
      if (e.touches.length !== 1) return;
      move(e.touches[0].clientX, e.touches[0].clientY, e);
    }, { passive: false });
    bar.addEventListener('touchend', end);
    bar.addEventListener('touchcancel', end);
    /* Pointer events for a mouse or a pen; a touch drag is already handled above. */
    bar.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'touch') return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      begin(e.clientX, e.clientY);
    });
    bar.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      move(e.clientX, e.clientY, e);
    });
    bar.addEventListener('pointerup', function (e) { if (e.pointerType !== 'touch') end(); });
    bar.addEventListener('pointercancel', function (e) { if (e.pointerType !== 'touch') end(); });
    /* a drag must not also read as a tap on the tab under the finger */
    bar.addEventListener('click', function (e) {
      if (Math.abs(pageState.dx) > 6) { e.preventDefault(); e.stopPropagation(); }
    }, true);
  }

  function buildSideButton() {
    var b = document.createElement('button');
    b.type = 'button';
    b.id = 'hyt-mnav-menu-btn';
    b.setAttribute('aria-label', 'Open dashboard sections');
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="14" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/></svg>';
    b.addEventListener('click', function () { toggle(); });
    document.body.appendChild(b);
    return b;
  }

  function buildHandle() {
    var h = document.createElement('button');
    h.type = 'button';
    h.id = 'hyt-mnav-handle';
    h.setAttribute('aria-label', 'Show the dashboard');
    h.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 15 6-6 6 6"/></svg>' +
      '<span>Dashboard</span><span class="mnav-dots"><i></i><i></i><i></i></span>';
    h.addEventListener('click', function () { toggle(); });
    document.body.appendChild(h);
    return h;
  }

  function scrim() {
    var s = document.getElementById('hyt-mnav-scrim');
    if (!s) {
      s = document.createElement('div');
      s.id = 'hyt-mnav-scrim';
      s.addEventListener('click', function () { close(); });
      document.body.appendChild(s);
    }
    return s;
  }

  function open() {
    var sheet = document.getElementById('hyt-mnav-sheet');
    if (!sheet) return;
    state.open = true;
    requestAnimationFrame(function () {
      sheet.classList.add('on');
      scrim().classList.add('on');
    });
    document.documentElement.setAttribute('data-mnav-open', '1');
    var more = document.getElementById('hyt-mnav-all');
    if (more) { more.classList.add('is-open'); more.setAttribute('aria-expanded', 'true'); }
    var handle = document.getElementById('hyt-mnav-handle');
    if (handle) handle.classList.add('on');
  }

  function close() {
    var sheet = document.getElementById('hyt-mnav-sheet');
    if (!sheet) return;
    state.open = false;
    sheet.classList.remove('on');
    scrim().classList.remove('on');
    document.documentElement.removeAttribute('data-mnav-open');
    var more = document.getElementById('hyt-mnav-all');
    if (more) { more.classList.remove('is-open'); more.setAttribute('aria-expanded', 'false'); }
    var handle = document.getElementById('hyt-mnav-handle');
    if (handle) handle.classList.remove('on');
  }

  function toggle() { state.open ? close() : open(); }

  /* navigation goes through HYT_WORKSPACE.select, which pushes state rather than firing a
     hashchange, so the lit tile is updated by wrapping select instead of only listening */
  function hookSelect() {
    if (!window.HYT_WORKSPACE || typeof window.HYT_WORKSPACE.select !== 'function') return;
    if (window.HYT_WORKSPACE._hytMnavHooked) return;
    var orig = window.HYT_WORKSPACE.select;
    window.HYT_WORKSPACE.select = function () {
      var out = orig.apply(this, arguments);
      try { window.setTimeout(sync, 0); window.setTimeout(sync, 140); } catch (e) {}
      return out;
    };
    window.HYT_WORKSPACE._hytMnavHooked = true;
  }

  function sync() {
    /* re-read the dock so the lit tile follows navigation: the active flag on the items is
       captured when they are read, and a stale read left the old section lit after a move */
    var reread = readItems();
    if (reread.length) state.items = reread;
    var hashId = String(location.hash || '').replace(/^#/, '');
    var act = activeId();
    if (hashId && state.items.some(function (i) { return i.id === hashId; })) act = hashId;
    state.items.forEach(function (i) { i.active = (i.id === act); });
    var sheet = document.getElementById('hyt-mnav-sheet');
    if (sheet) {
      sheet.querySelectorAll('.mnav-row').forEach(function (r) {
        var on = r.getAttribute('data-section') === act;
        r.classList.toggle('active', on);
        if (on) r.setAttribute('aria-current', 'page'); else r.removeAttribute('aria-current');
      });
    }
    var bar = document.getElementById('hyt-mnav-bar');
    if (bar) {
      bar.querySelectorAll('.mnav-tab[data-section]').forEach(function (t) {
        var on = t.getAttribute('data-section') === act;
        t.classList.toggle('active', on);
        if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
      });
      /* page two is the group of the section you are in, so it is rebuilt when that changes */
      var pages = dockPages();
      if (pages.length !== pageState.count) {
        var was = pageState.index;
        var el = document.getElementById('hyt-mnav-bar');
        if (el) { el.remove(); buildBar(); goPage(document.getElementById('hyt-mnav-bar'), Math.min(was, pageState.count - 1), false); }
      } else {
        var pagesEl = bar.querySelector('.mnav-pages');
        if (pagesEl) {
          var second = pages[1];
          var rowEl = pagesEl.querySelector('.mnav-page[data-page="1"]');
          if (second && rowEl) {
            var conf = GROUPS[state.role] || GROUPS.student;
            /* All lives outside the paging track now, so a page holds section tiles only */
            rowEl.querySelector('.mnav-page-row').innerHTML = second.items.map(function (it) { return tabHtml(it, act, conf); }).join('');
            rowEl.querySelectorAll('.mnav-tab').forEach(function (t) {
              t.addEventListener('click', function () {
                if (window.HYT_WORKSPACE) window.HYT_WORKSPACE.select(t.getAttribute('data-section'));
                close();
              });
            });
          }
        }
      }
    }
  }

  /* The side drawer hangs below the top bar, and the bar's height is content-driven: it is 68px
     at 390 and 71px once the labels fit, and it grows if a phone's own text size makes it wrap.
     Measuring it is cheaper and truer than guessing a number in the stylesheet, so the drawer
     reads --mnav-top and re-reads it whenever the viewport changes. */
  function syncTop() {
    var tb = document.querySelector('.hyt-ws-topbar') || document.querySelector('.landing-nav') || document.querySelector('header');
    if (!tb) return;
    var h = tb.getBoundingClientRect().height;
    if (h > 0) document.documentElement.style.setProperty('--mnav-top', Math.round(h) + 'px');
  }

  function setShape(shape) {
    state.shape = ['bottom', 'side', 'arrow'].indexOf(shape) >= 0 ? shape : 'bottom';
    document.documentElement.setAttribute('data-mnav-shape', state.shape);
    ['#hyt-mnav-bar', '#hyt-mnav-menu-btn', '#hyt-mnav-handle'].forEach(function (sel) {
      var el = document.querySelector(sel);
      if (el) el.remove();
    });
    close();
    if (state.shape === 'bottom') buildBar();
    else if (state.shape === 'side') buildSideButton();
    else buildHandle();
    sync();
  }

  /* the paged dock this file used to own. Kept as mountOwn() because it is still the
     answer on a page that loads this file without js/dock.js, and because unmount()
     and the rest of the file are written against it. */
  function mountOwn() {
    if (document.getElementById('hyt-mnav-sheet')) return;
    if (window.innerWidth > PHONE_MAX) { document.documentElement.classList.remove('hyt-mnav-on'); return; }
    state.items = readItems();
    if (!state.items.length) return;
    watchDock();
    syncTop();
    state.pinned = false;
    document.documentElement.classList.add('hyt-mnav-on');
    scrim();
    buildSheet();
    setShape(read(SHAPE_KEY, state.shape));
    window.addEventListener('hashchange', sync);
    window.addEventListener('resize', syncTop);
    window.addEventListener('popstate', sync);
    hookSelect();
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    window.addEventListener('resize', function () {
      if (window.innerWidth > PHONE_MAX) {
        document.documentElement.classList.remove('hyt-mnav-on');
        close();
      } else {
        document.documentElement.classList.add('hyt-mnav-on');
      }
    });
  }

  /* the workspace dock is rewritten by admin-perms.js after load, so a mount-time read is not
     the last word: watch the dock and rebuild when its items change */
  function watchDock() {
    var dock = document.getElementById('hyt-side-dock');
    if (!dock || typeof MutationObserver === 'undefined') return;
    if (watchDock.el === dock) return;
    if (watchDock.obs) watchDock.obs.disconnect();
    var t = null;
    watchDock.obs = new MutationObserver(function () {
      window.clearTimeout(t);
      t = window.setTimeout(function () {
        if (document.getElementById('hyt-side-dock') === dock) { unmount(); mount(); }
      }, 150);
    });
    watchDock.obs.observe(dock, { childList: true, subtree: true });
    watchDock.el = dock;
  }

  /* mount() is called from boot() and from the dock's own mutation watcher, and either
     can run after js/dock.js has already drawn the one dock. */
  function mount() {
    if (window.HYT_DOCK || document.getElementById('hyt-dock')) return;
    return mountOwn();
  }

  function unmount() {
    if (watchDock.obs) { watchDock.obs.disconnect(); watchDock.obs = null; }
    watchDock.el = null;
    document.documentElement.classList.remove('hyt-mnav-on');
    ['hyt-mnav-bar', 'hyt-mnav-sheet', 'hyt-mnav-scrim', 'hyt-mnav-menu-btn', 'hyt-mnav-handle'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.remove();
    });
    state.items = [];
  }

  window.HYT_MNAV = {
    mount: mount,
    unmount: unmount,
    watch: watchDock,
    open: open,
    close: close,
    shape: function (s) { store(SHAPE_KEY, s); setShape(s); },
    page: function (n) { var bar = document.getElementById('hyt-mnav-bar'); if (bar) goPage(bar, n, true); },
    pages: function () { return pageState.count; },
    index: function () { return pageState.index; },
    state: function () { return { shape: state.shape, open: state.open, pinned: state.pinned, items: state.items.length, pages: pageState.count, page: pageState.index }; }
  };

  function boot() {
    /* js/dock.js is the one dock now: it draws the same bar on this page from the
       shared list, and merges the dashboard's destinations into the public five.
       Two docks on one page is the one outcome this file must never produce. */
    if (window.HYT_DOCK || document.getElementById('hyt-dock')) return;
    /* the dock is built by the workspace init that runs after the shell mounts */
    var tries = 0;
    (function wait() {
      if (readItems().length || tries > 40) { mount(); return; }
      tries += 1; setTimeout(wait, 50);
    })();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
