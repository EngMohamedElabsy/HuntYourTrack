/**
 * HuntYourTrack — Unified Workspace Shell & Floating Icon-Only Side Dock Controller
 */
(function (window) {
    'use strict';

    /* The hash the document was loaded with, captured as this file runs. A section link has to
       survive anything that rewrites the address bar before the dock mounts (the roadmap surface
       clears the hash when it paints its plan tab, and it is not the only early writer), so the
       dock reads this if the live hash is empty by the time it looks. */
    var HASH_AT_LOAD = (function () {
        try { return String(window.location.hash || ''); } catch (e) { return ''; }
    })();

    function escapeHtml(s) {
        return String(s || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function syncUserCluster(user) {
        if (!user) return;
        /* The account name in the phone capsule is never cut with an ellipsis: it is the whole
           name when that fits, and the first name when it does not. */
        function fitAccountName() {
            const el = document.getElementById('hyt-ws-user-name');
            if (!el) return;
            const full = el.getAttribute('data-full-name') || el.textContent.trim();
            if (!full) return;
            el.setAttribute('data-full-name', full);
            el.textContent = full;
            /* whole name, then first name, then the initial: never an ellipsis, never an overflow */
            if (el.scrollWidth > el.clientWidth + 1) el.textContent = full.split(/\s+/)[0];
            if (el.scrollWidth > el.clientWidth + 1) el.textContent = full.charAt(0);
        }
        window.addEventListener('resize', fitAccountName);
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitAccountName);
        setTimeout(fitAccountName, 120);

        const avatarEl = document.getElementById('hyt-ws-avatar-box');
        const nameEl = document.getElementById('hyt-ws-user-name');
        if (avatarEl) {
            const initial = (user.name || user.email || 'U').trim().charAt(0) || 'U';
            if (window.HYT_TOPBAR && window.HYT_TOPBAR.paintAvatar) {
                window.HYT_TOPBAR.paintAvatar(avatarEl, user.avatarUrl, initial);
            } else avatarEl.textContent = initial.toUpperCase();
        }
        if (nameEl) nameEl.textContent = user.name || user.email || 'Workspace User';
        /* The workspace chip says so too, by the same rule as the public one: a seeded seat or a
           server-less surface, never a real account. */
        if (window.HYT_DEMO_MARK) {
            window.HYT_DEMO_MARK.mark(window.HYT_DEMO_MARK.isDemo(user) || (!user && window.HYT_DEMO_MARK.preview()));
        }
        if (window.HYT_RAIL) window.HYT_RAIL.setUser(user);
    }

    /* The most the page will hand to the server for a logo. The server refuses anything over
       200,000 characters; this leaves headroom and keeps a normal save to a few KB. */
    const AVATAR_MAX_CHARS = 60000;

    /* The photo is shrunk by the one module that shrinks photos: frontend/js/photo-prepare.js.
       It is loaded before this file on every page the dock runs on (layouts/assets.json, the dock
       tail), and it answers the account-sized data URL this bar needs from the same decode that
       makes the thumbnail. Nothing here draws to a canvas or encodes anything.

       If the module is missing the promise rejects rather than falling back to a local copy: a
       second implementation is the thing this fold removed, and a fallback would bring it back the
       first time a page forgot the script tag. */
    function prepareAvatar(file) {
        if (!window.HYT_PHOTO || typeof window.HYT_PHOTO.prepare !== 'function') {
            return Promise.reject(new Error('The photo module did not load, so this picture cannot be prepared.'));
        }
        return window.HYT_PHOTO.prepare(file).then((out) => out.account);
    }

    /* Every section announces itself the same way: its group above its own title, and one rule
     under the bar that divides the bar from the section. The group name is read from the rail
     button, so the bar and the rail can never disagree about which group a section is in, and a
     section with no group (the dashboard's own front page) gets the rule and no label.

     Additive on purpose: it creates its own element inside the header's first cell and adds one
     class to the header. It never rewrites a page's own heading, description or actions, and a
     page that has not opted in with data-secbar="1" on <body> is left exactly as it is. */
  function syncSectionBars() {
    if (!document.body || document.body.getAttribute('data-secbar') !== '1') return;
    var groupOf = {};
    Array.prototype.forEach.call(document.querySelectorAll('.hyt-dock-btn'), function (b) {
      groupOf[b.getAttribute('data-section')] = b.getAttribute('data-group') || '';
    });
    Array.prototype.forEach.call(document.querySelectorAll('.hyt-ws-section[data-ws-section]'), function (sec) {
      var head = sec.querySelector('.hyt-ws-header, .hyt-section-head');
      if (!head) return;
      var cell = head.querySelector('div') || head;
      var group = groupOf[sec.getAttribute('data-ws-section')] || '';
      var eb = cell.querySelector('.hyt-sec-eyebrow');
      if (group) {
        if (!eb) {
          eb = document.createElement('div');
          eb.className = 'hyt-sec-eyebrow';
          cell.insertBefore(eb, cell.firstChild);
        }
        if (eb.textContent !== group) eb.textContent = group;
      } else if (eb && eb.parentNode) {
        eb.parentNode.removeChild(eb);
      }
      head.classList.add('hyt-sec-bar');
    });
  }

  /* The role the app already stores, and nowhere else - the same reading js/dock-model.js does
     for the phone dock. An unknown or missing session returns '', which is what a visitor is. */
  function storedRole() {
    try {
      var raw = window.localStorage.getItem('hyt_session_user')
        || window.sessionStorage.getItem('hyt_session_user')
        || window.localStorage.getItem('hyt_mock_user')
        || window.localStorage.getItem('hyt_user');
      if (!raw) return '';
      var u = JSON.parse(raw);
      var r = u && u.role ? String(u.role).toLowerCase() : '';
      if (r === 'admin' || r === 'employer' || r === 'student') return r;
      var alt = u && (u.user_type || u.userType) ? String(u.user_type || u.userType).toLowerCase() : '';
      return (alt === 'admin' || alt === 'employer' || alt === 'student') ? alt : '';
    } catch (e) { return ''; }
  }

  function initWorkspace(config = {}) {
        let dockEl = document.getElementById('hyt-side-dock');

        /* A visitor gets the page, not the workspace.
         *
         * The rail is a student's navigation: nine destinations that all live inside the
         * workspace, and for a signed-out reader every one of them is a redirect to the sign-in
         * card. The page itself is a guest surface - pages/roadmap.html keeps a plan in the
         * browser under hyt_roadmap_v2::guest::<track>, the public header links to it, and the
         * suites load it with no session - so the page stays and the rail does not. The phone
         * dock already draws this line (js/dock-model.js returns the five public destinations
         * when no session is stored); the rail never got the same rule. */
        if (dockEl && !storedRole()) {
            dockEl.remove();
            dockEl = null;
            document.body.classList.remove('hyt-sidebar-compact', 'hyt-sidebar-expanded');
        }
        const items = Array.isArray(config.items) ? config.items : [];
        /* An item either names a section of this workspace or a page outside it (the jobs
           board). A page item is painted like any other destination, but it is not a section:
           selecting it would hide every section, so it never enters the section list. */
        const sectionItems = items.filter((i) => !i.href);
        // a section can exist without a dock button: folded routes stay reachable
        const validIds = new Set(sectionItems.map(i => i.id));
        document.querySelectorAll('.hyt-ws-section[data-ws-section]').forEach((sec) => {
            validIds.add(sec.getAttribute('data-ws-section'));
        });
        const initialHash = String(window.location.hash || HASH_AT_LOAD || '').replace(/^#/, '');
        let activeId = validIds.has(initialHash)
            ? initialHash
            : (config.defaultSection || (sectionItems[0] && sectionItems[0].id) || 'overview');

        /* Which sections have been on screen at least once. A section that has never been opened
           has never needed its data, and this is the record of that. */
        const openedOnce = Object.create(null);

        function selectSection(sectionId, opts = {}) {
            if (!validIds.has(sectionId) && sectionItems.length > 0) {
                sectionId = config.defaultSection || sectionItems[0].id;
            }
            activeId = sectionId;
            if (dockEl) {
                dockEl.querySelectorAll('.hyt-dock-btn').forEach((btn) => {
                    btn.classList.toggle('active', btn.getAttribute('data-section') === sectionId);
                });
            }
            if (window.HYT_RAIL) window.HYT_RAIL.setActive(sectionId);
            document.querySelectorAll('.hyt-ws-section').forEach((sec) => {
                sec.classList.toggle('active', sec.getAttribute('data-ws-section') === sectionId);
            });
            if (opts.updateHash !== false && window.location.hash !== `#${sectionId}`) {
                if (window.history && typeof window.history.pushState === 'function' && !opts.replace) {
                    window.history.pushState(null, '', `#${sectionId}`);
                } else {
                    window.location.hash = sectionId;
                }
            }
            if (typeof config.onSelect === 'function') {
                config.onSelect(sectionId);
            }
            /* One announcement every page can hear: this section is the one on screen. A section
               whose data costs six reads should not have spent them for a reader who never opened
               it, so the modules that read on behalf of a section wait for this instead of running
               at boot. `first` is true only the first time a section is opened, which is what a
               loader needs to know to run once. */
            const first = !openedOnce[sectionId];
            openedOnce[sectionId] = true;
            try {
                document.dispatchEvent(new CustomEvent('hyt:section-open', { detail: { id: sectionId, first } }));
            } catch (e) { /* no CustomEvent in this browser: loaders fall back to their own boot */ }
        }

        window.addEventListener('hashchange', () => {
            const nextId = String(window.location.hash || '').replace(/^#/, '');
            if (validIds.has(nextId) && nextId !== activeId) {
                selectSection(nextId, { updateHash: false });
            } else if (!nextId) {
                /* the hash was cleared (Back out of the first section, or a writer that strips it):
                   the panel follows the URL to the default rather than staying on a section the
                   address no longer names */
                selectSection(config.defaultSection || (sectionItems[0] && sectionItems[0].id) || 'overview', { updateHash: false });
            }
        });

        /* Messages is the one destination in this column that carries a count: an unread message
           is the only thing here that can be waiting for the reader. The mark is drawn empty and
           filled by the notifications store (js/catalog-store.js, paintDock), which owns the
           number and paints the bell from the same call - so this column and the bell cannot show
           two different counts. */
        /* The destination that opens the reader's messages: Support Chat on a student's rail,
           Messages on an employer's or an administrator's. A page carries one of them, never
           both, so the count is printed once. */
        const UNREAD_ITEMS = ['messages', 'support'];
        const isUnreadItem = (item) => UNREAD_ITEMS.indexOf(item.id) !== -1;
        const countMark = (item) => (isUnreadItem(item) ? '<span class="hyt-dock-count" hidden></span>' : '');

        if (dockEl && items.length > 0) {
            /* The dock model names every destination from the site root ("pages/jobs.html"),
               because that is where the pages live. A dock drawn on a /pages/ page resolves that
               string against /pages/ and lands on /pages/pages/jobs.html, which is a 404 -
               measured on student.html before this line. Resolve from the root instead, so one
               model entry is right on every page. */
            const rootPrefix = /\/pages\/[^/]*$/.test(window.location.pathname) ? '../' : '';
            dockEl.innerHTML = items.filter((item) => item.hidden !== true && item.railHidden !== true).map((item) => item.href ? `
                <a class="hyt-dock-btn hyt-dock-page"
                        href="${escapeHtml(rootPrefix + item.href)}"
                        data-section="${escapeHtml(item.id)}"
                        data-group="${escapeHtml(item.group || '')}"
                        data-href="${escapeHtml(rootPrefix + item.href)}"
                        aria-label="${escapeHtml(item.label)}"
                        title="${escapeHtml(item.label)}">
                    ${item.icon}
                    <span class="hyt-dock-label">${escapeHtml(item.label)}</span>
                    <span class="hyt-dock-tooltip">${escapeHtml(item.label)}</span>
                    ${countMark(item)}
                </a>
            ` : `
                <a class="hyt-dock-btn ${item.id === activeId ? 'active' : ''}"
                        href="#${escapeHtml(item.id)}"
                        data-section="${escapeHtml(item.id)}"
                        data-group="${escapeHtml(item.group || '')}"
                        aria-label="${escapeHtml(item.label)}"
                        ${item.id === activeId ? 'aria-current="true"' : ''}
                        onclick="window.HYT_WORKSPACE.select('${escapeHtml(item.id)}')"
                        ${isUnreadItem(item) ? `data-dock-unread="1" data-dock-label="${escapeHtml(item.label)}"` : ''}>
                    ${item.icon}
                    <span class="hyt-dock-label">${escapeHtml(item.label)}</span>
                    <span class="hyt-dock-tooltip">${escapeHtml(item.label)}</span>
                    ${countMark(item)}
                </a>
            `).join('');
        }

        if (dockEl && typeof window.HYT_NOTIFICATIONS !== 'undefined'
            && window.HYT_NOTIFICATIONS && typeof window.HYT_NOTIFICATIONS.paintDock === 'function') {
            window.HYT_NOTIFICATIONS.paintDock();
        }

        /* A page mark keeps the base as well: the anchor alone would drop ?api= on the hop, and
           this is the one dock mark whose destination is another document. A modified click is
           left to the browser, so open-in-new-tab still works. */
        if (dockEl) {
            dockEl.addEventListener('click', function (e) {
                var a = e.target.closest && e.target.closest('.hyt-dock-btn[data-href]');
                if (!a) return;
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                if (!window.HYT_NAV || !window.HYT_NAV.go) return;
                e.preventDefault();
                window.HYT_NAV.go(a.getAttribute('data-href'));
            });
        }

        // The rail's labels live in a fixed panel beside the icon column: one surface that never
        // resizes, revealed by clip-path, so a label cannot re-wrap while it moves and the blur
        // is not re-rastered every frame.
        if (dockEl && window.HYT_RAIL) window.HYT_RAIL.mount(dockEl, items);
        /* The rail carries every destination once, and the bar's pin list may only add the ones the
           page does not already carry. The shell draws the bar before this rail has any items in
           it, so at that moment the answer is "nothing here yet" and a pinned Saved would be drawn
           a second time beside the rail's own (issue #1990). Now that the rail is populated, the
           bar asks the question again. */
        if (dockEl && window.HYT_BAR && typeof window.HYT_BAR.render === 'function') {
            window.HYT_BAR.render({});
        }

        // Wire Global Workspace Search (Inline Dropdown + Enter -> pages/search.html?q=...)
        const searchForm = document.getElementById('hyt-ws-search-form');
        const searchInput = document.getElementById('hyt-ws-search-input');
        if (searchForm && searchInput) {
            if (window.HYT_TOPBAR_SEARCH && typeof window.HYT_TOPBAR_SEARCH.mount === 'function') {
                window.HYT_TOPBAR_SEARCH.mount({
                    inputId: 'hyt-ws-search-input',
                    dropdownId: 'hyt-ws-search-dropdown'
                });
                // the catalog is 6MB: hydrate it when the search field is first used, not on load
                if (window.HYT_CATALOG && typeof window.HYT_CATALOG.syncCatalog === 'function') {
                    const hydrate = () => { window.HYT_CATALOG.syncCatalog().catch(() => {}); };
                    searchInput.addEventListener('focus', hydrate, { once: true });
                    searchInput.addEventListener('input', hydrate, { once: true });
                }
            } else {
                searchForm.addEventListener('submit', (e) => {
                    e.preventDefault();
                    const q = searchInput.value.trim();
                    window.HYT_NAV.go(q ? `search.html?q=${encodeURIComponent(q)}` : 'search.html');
                });
                document.addEventListener('keydown', (e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                        e.preventDefault();
                        searchInput.focus();
                    }
                });
            }
        }

        // Hydrate User Cluster
        if (window.HYT_API && typeof window.HYT_API.me === 'function') {
            window.HYT_API.me().then(syncUserCluster).catch(() => {});
        }

        // The section bar: each section names the group it belongs to, above its own title,
        // with one rule under the bar. One call, and the function is additive: it reads the two
        // header classes the pages already use and writes nothing into them but its own label.
        syncSectionBars();

        window.HYT_WORKSPACE = {
            select: selectSection,
            syncUserCluster,
            prepareAvatar,
            signOut() {
                if (window.HYT_API && typeof window.HYT_API.logout === 'function') {
                    window.HYT_API.logout();
                }
                window.HYT_NAV.go('auth.html');
            }
        };

        const UI_PREFS_KEY = 'hyt_ui_prefs_v1';
        const DEFAULT_UI_PREFS = {
            sidebarMode: 'compact',
            liquidGlass: false,
            accentColor: 'blue',
            compactDensity: false,
            reducedMotion: false,
            notifyFollows: true,
            notifyOpps: true,
            // `pinnedBar` belongs to the account menu. Omit it until the reader makes a choice:
            // an explicit empty list must hide all pins, but saving another preference must not.
            notifyMessages: true
        };

        window.HYT_UI_PREFS = {
            get() {
                try {
                    const raw = localStorage.getItem(UI_PREFS_KEY);
                    return { ...DEFAULT_UI_PREFS, ...(raw ? JSON.parse(raw) : {}) };
                } catch {
                    return { ...DEFAULT_UI_PREFS };
                }
            },
            save(next) {
                const merged = { ...this.get(), ...(next || {}) };
                try { localStorage.setItem(UI_PREFS_KEY, JSON.stringify(merged)); } catch {}
                this.apply();
                return merged;
            },
            apply() {
                const prefs = this.get();
                /* The expanded rail is a desktop layout: its rules live in a min-width:960px block,
                   and below that the phone dock has its own shape. Setting the class where it means
                   nothing made a phone dock 60px tall while its buttons still wrapped to two rows,
                   against the 98px the page had reserved. */
                const wide = !window.matchMedia || window.matchMedia('(min-width: 960px)').matches;
                document.body.classList.toggle('hyt-sidebar-expanded', prefs.sidebarMode === 'expanded' && wide);
                document.body.classList.toggle('hyt-sidebar-compact', prefs.sidebarMode !== 'expanded');
                document.body.classList.toggle('hyt-liquid-glass', Boolean(prefs.liquidGlass));
                document.body.classList.toggle('hyt-compact-density', Boolean(prefs.compactDensity));
                document.body.classList.toggle('hyt-reduced-motion', Boolean(prefs.reducedMotion));
                document.documentElement.setAttribute('data-accent', prefs.accentColor || 'blue');
            }
        };
        window.HYT_UI_PREFS.apply();

        /* The first selection paints the panel the address asks for and writes nothing: the URL
           already names the section, and pushing #overview over an incoming #saved is what turned
           a shared link into the overview with the address bar quietly rewritten to match. */
        selectSection(activeId, { replace: true, updateHash: false });
        /* A page opened with no section at all gets #overview in the address, replaced rather than
           pushed so it adds no history entry: the first Back still leaves the page, as it did
           before, and a link that did name a section is never overwritten. */
        if (!initialHash && window.history && typeof window.history.replaceState === 'function') {
            try { window.history.replaceState(null, '', '#' + activeId); } catch (e) { /* file:// */ }
        }
    }

    window.HYT_WORKSPACE_INIT = initWorkspace;
})(window);

/* Dock magnification: icons grow as the pointer nears them, and exactly one name shows:
   the icon the pointer or focus is actually on. Nothing else may paint a chip. */
(function () {
  var DOCK_MAGNIFY = true;
  if (!DOCK_MAGNIFY) return;
  function wire() {
    var dock = document.getElementById('hyt-side-dock');
    if (!dock || dock.dataset.magnify === '1') return false;
    dock.dataset.magnify = '1';
    var RANGE = 78;   // px around the pointer where growth begins
    var MAX = 1.28;   // peak scale of the nearest icon

    function buttons() { return Array.prototype.slice.call(dock.querySelectorAll('.hyt-dock-btn')); }

    /* resting boxes: measured while nothing is scaled, so a magnified neighbour that
       overlaps the hovered icon can never be mistaken for the one under the pointer */
    var rest = [];
    function measure() {
      buttons().forEach(function (b) { b.style.transform = ''; });
      rest = buttons().map(function (b) {
        var r = b.getBoundingClientRect();
        return { el: b, top: r.top, bottom: r.bottom, cy: r.top + r.height / 2 };
      });
      clampTips();
    }

    function setTip(btn) {
      /* The chip is a name a reader will try to click, and it sits inside the icon's own
         anchor, so a click on it should do what the icon does. The stylesheet keeps it
         pointer-events: none so a label can never cover the page, and that also let a click
         aimed at the name fall through to whatever card was behind it. The chip that is
         showing takes the click; every other one, and every chip while the list is unfolded,
         keeps the stylesheet's none, so this adds a target and never a dead zone. */
      /* read off the panel itself: `state` is declared further down this file, so a
         reference here would be hoisted and undefined on the first pointermove */
      /* a name arriving cancels a release that was already scheduled for the last one, and
         takes the slow exit back off, so the enter is always the same one beat */
      if (btn) { clearTimeout(dock._leaveTimer); dock.classList.remove('is-tip-release'); }
      var panelEl = document.getElementById('hyt-rail-panel');
      var listOpen = !panelEl || panelEl.getAttribute('data-state') !== 'closed';
      buttons().forEach(function (b) {
        var on = b === btn;
        b.classList.toggle('tip-active', on);
        var tip = b.querySelector('.hyt-dock-tooltip');
        /* !important, because css/screens.css keeps the chip out of the way with
           `pointer-events: none !important` and an inline rule alone loses to that */
        if (tip) {
          if (on && !listOpen) tip.style.setProperty('pointer-events', 'auto', 'important');
          else tip.style.removeProperty('pointer-events');
        }
      });
    }

    /* The one place a name is taken away, and the only exit that fades. A tap holds the name
       and then releases it here; a pointer that leaves the dock releases it here after a
       linger, so a pointer crossing the dock on its way somewhere else does not flash a word
       and take it back in the same glance. The enter is untouched. */
    var RELEASE_MS = 420;   /* how long the name stays after the pointer has gone */
    var FADE_MS = 800;      /* how long the slow exit is armed for: the .34s fade plus room */
    function releaseTip() {
      dock.classList.add('is-tip-release');
      setTip(null);
      setTimeout(function () { dock.classList.remove('is-tip-release'); }, FADE_MS);
    }

    /* the pointer has left: the marks stop growing at once, and the name lingers */
    function lingerOut() {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      dock.classList.remove('is-magnifying');
      buttons().forEach(function (b) { b.style.transform = ''; });
      clearTimeout(dock._tipTimer);
      clearTimeout(dock._leaveTimer);
      dock._leaveTimer = setTimeout(releaseTip, RELEASE_MS);
    }

    function reset() {
      clearTimeout(dock._leaveTimer);
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      dock.classList.remove('is-magnifying');
      buttons().forEach(function (b) {
        b.style.transform = '';
        var tip = b.querySelector('.hyt-dock-tooltip');
        if (tip) { tip.style.opacity = ''; tip.style.transform = ''; }
      });
      setTip(null);
      clearTimeout(dock._tipTimer);
    }

    /* from the cached boxes, never from the DOM: this used to read twelve rects on every
       pointermove, which is a forced layout inside the event, and it is the reason the dock
       felt sticky. The boxes only move on resize, on open or close, and on scroll, and each
       of those invalidates the cache. */
    function clampTips() {
      var h = window.innerHeight;
      for (var i = 0; i < rest.length; i++) {
        var r = rest[i];
        if (r.top < 56) r.el.classList.add('tip-top'); else r.el.classList.remove('tip-top');
        if (r.bottom > h - 56) r.el.classList.add('tip-bottom'); else r.el.classList.remove('tip-bottom');
      }
    }

    function pick(y) {
      for (var i = 0; i < rest.length; i++) {
        if (y >= rest[i].top && y <= rest[i].bottom) return rest[i].el;
      }
      return null;   // in the gap between icons: name nothing
    }

    dock.addEventListener('pointerenter', function (e) {
      if (e.pointerType === 'touch') return;
      measure();
    });

    /* one frame of work per burst of pointermove, not one per event: a sweep across the dock
       used to write twelve transforms and toggle twelve chips for every event it produced */
    var raf = 0;
    var lastY = 0;

    function frame() {
      raf = 0;
      if (!rest.length) measure();
      dock.classList.add('is-magnifying');
      var y = lastY;
      for (var i = 0; i < rest.length; i++) {
        var d = Math.abs(y - rest[i].cy);
        var t = Math.max(0, 1 - d / RANGE);
        var scale = 1 + (MAX - 1) * t * t;
        var v = 'scale(' + scale.toFixed(3) + ')';
        if (rest[i].el.style.transform !== v) rest[i].el.style.transform = v;
      }
      // the name belongs to the icon under the pointer, and to no other
      setTip(pick(y));
    }

    /* the panel opening, closing or scrolling moves the icons under the pointer without
       moving the pointer, so the cached boxes are dropped there and re-measured on the next
       move rather than on a timer */
    dock._magnifyInvalidate = function () { rest = []; };

    dock.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;   // touch devices tap; see below
      lastY = e.clientY;
      if (!rest.length) measure();
      if (!raf) raf = requestAnimationFrame(frame);
    });

    /* touch has no hover and no mouseleave, so the finger is both the arrival and the exit:
       pressing an icon names it, and lifting the finger takes the name away. The name is the
       chip, which is painted over the page and moves nothing, so a thumb resting on a tile
       can read it for as long as it rests and no icon loses a pixel of its box. Nothing here
       runs on a timer, because a timer is what took the name away while the finger was still
       down: the release is the pointerup and nothing else. */
    var HOLD_MS = 220;   /* a press this long is a hold; anything shorter is a tap */
    dock.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse') return;
      var btn = e.target.closest && e.target.closest('.hyt-dock-btn');
      if (!btn) return;
      measure();
      clearTimeout(dock._tipTimer);
      clearTimeout(dock._leaveTimer);
      dock._pressed = btn;
      dock._pressAt = Date.now();
      setTip(btn);
    }, { passive: true });

    function endPress() {
      if (!dock._pressed) return;
      var held = Date.now() - (dock._pressAt || 0);
      dock._pressed = 0;
      dock._pressAt = 0;
      if (held < HOLD_MS) return;   /* a tap is the click handler's business, below */
      /* the name has been read for as long as the thumb asked for it, so it leaves with the
         finger, over the stylesheet's .34s fade rather than a cut */
      dock._releasedAt = Date.now();
      releaseTip();
    }
    /* on the window, not the dock: a thumb that slides off the column and lifts there would
       otherwise leave the name up with nothing left to take it down */
    window.addEventListener('pointerup', endPress);
    window.addEventListener('pointercancel', endPress);

    /* A tap keeps the reading time it has always had, because a tap's finger is gone before
       the eye has arrived and the name has to outlive it. A press long enough to be a hold
       has already been released above, and the click that follows must not put it back. */
    dock.addEventListener('click', function (e) {
      var btn = e.target.closest && e.target.closest('.hyt-dock-btn');
      if (!btn) return;
      if (e.pointerType === 'mouse') return;
      if (dock._releasedAt && Date.now() - dock._releasedAt < 600) { dock._releasedAt = 0; return; }
      measure();
      setTip(btn);
      clearTimeout(dock._tipTimer);
      // the tap navigates, and the navigation would otherwise wipe the name it just chose
      dock._tapHold = Date.now();
      dock._tipTimer = setTimeout(function () { releaseTip(); dock._tapHold = 0; }, 3500);
    }, { passive: true });

    /* keyboard: the focused icon is the one being named */
    dock.addEventListener('focusin', function (e) {
      var btn = e.target.closest && e.target.closest('.hyt-dock-btn');
      if (btn) setTip(btn);
    });
    dock.addEventListener('focusout', function () {
      setTimeout(function () { if (!dock.contains(document.activeElement)) setTip(null); }, 0);
    });

    dock.addEventListener('mouseleave', lingerOut);
    dock.addEventListener('pointerleave', function (e) {
      if (e && e.pointerType === 'touch') return;   // a lifted finger is not a pointer leaving
      lingerOut();
    });
    window.addEventListener('blur', reset);
    window.addEventListener('scroll', reset, { passive: true });
    // the navigation a tap starts must not clear the name the tap just asked for
    /* the window the name is protected from a navigation clearing it: the same hold the
       chip gets above, so a page that lands inside it does not wipe the name early */
    var tapHold = function () { return dock._tapHold && Date.now() - dock._tapHold < 3400; };
    window.addEventListener('popstate', function () { if (!tapHold()) reset(); });
    window.addEventListener('hashchange', function () { if (!tapHold()) reset(); });
    window.addEventListener('resize', function () { rest = []; });
    // the rail is re-rendered and pruned by permissions: forget the old boxes
    if (window.MutationObserver) {
      new MutationObserver(function () { rest = []; }).observe(dock, { childList: true });
    }
    return true;
  }
  /* The dock is not in the document when this file runs, and it is not injected on a schedule
     either: shared-shell.js builds the shell after the session resolves, so on a slow load the
     element can land after both attempts below have already been spent. Until this block has run
     there is no pointermove listener at all, and the failure is silent - a pointer over an icon
     matches :hover (that is CSS, no script needed) and nothing else happens: no name, no
     magnification, and the tooltip sits at opacity 0 for as long as the pointer stays there.
     Measured on a loaded runner: two page loads in ten never wired the dock.
     So the arrival of the dock is an event, not a schedule. Watch the document for it and stop
     watching the moment it is wired; the two attempts above stay, because they cover the fast path
     and cost nothing. */
  function wired() {
    var d = document.getElementById('hyt-side-dock');
    return !!(d && d.dataset.magnify === '1');
  }
  function watchForDock() {
    if (wired() || !window.MutationObserver || !document.documentElement) return;
    var mo = new MutationObserver(function () {
      if (wire() || wired()) mo.disconnect();
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
  setTimeout(wire, 600);
  watchForDock();
})();



/* A rail with more than seven destinations becomes two rows on a phone, because twelve
   icon-only buttons in one bar is under the touch minimum and easy to mis-tap. */
(function () {
  'use strict';
  function apply() {
    var dock = document.getElementById('hyt-side-dock');
    if (!dock) return;
    var n = dock.querySelectorAll('.hyt-dock-btn').length;
    dock.classList.toggle('is-multi-row', window.innerWidth <= 768 && n > 7);
  }
  function run() {
    apply();
    setTimeout(apply, 400);
    setTimeout(apply, 1500);
    window.addEventListener('resize', apply);
    window.addEventListener('orientationchange', apply);
    var dock = document.getElementById('hyt-side-dock');
    if (dock && window.MutationObserver) new MutationObserver(apply).observe(dock, { childList: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();


/* The phone bar is measured, never assumed. The page ends clear of it plus the
   home-indicator safe area, on every page that shows the dock. */
(function () {
  'use strict';
  function apply() {
    var dock = document.getElementById('hyt-side-dock');
    var root = document.documentElement;
    if (!dock || window.innerWidth > 768) { root.style.removeProperty('--hyt-dock-space'); return; }
    var h = Math.round(dock.getBoundingClientRect().height);
    if (!h) return;
    root.style.setProperty('--hyt-dock-space', h + 'px');
  }
  function run() {
    apply();
    setTimeout(apply, 300);
    setTimeout(apply, 1200);
    window.addEventListener('resize', apply);
    window.addEventListener('orientationchange', apply);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();

/* The expanding rail (ref 5).

   The icon column never changes size and never moves. The names live in a second fixed
   surface laid out at full width from the start and revealed by clip-path, so a label
   cannot re-wrap while it moves and the blur behind it is not re-rastered every frame.
   Hover and focus open the panel as an overlay (nothing beside it moves); a click on the
   rail background, or the chevron in its user block, pins it and the page makes room.
   Below 960px none of this exists: the dock is the phone bar at the bottom. */
(function (window, document) {
  'use strict';

  var PIN_KEY = 'hyt_rail_pinned';
  var PREFS_KEY = 'hyt_ui_prefs_v1';
  var INTENT_MS = 70;     // a pointer that only crosses the edge does not open it
  var CLOSE_MS = 240;     // slower than opening, so a pointer on the edge does not strobe
  var OPEN_MS = 180;

  var rail = null, panel = null, state = 'closed', pinned = false, mode = 'rail';
  var openTimer = 0, closeTimer = 0, settleTimer = 0;
  var overRail = false, overPanel = false;
  /* Where the pointer is, in client coordinates, kept because a pointer that has not moved is
     still where it was when a decision is taken. The enter and leave flags above are recorded in
     the frame their event fired in, and that is not evidence of where the pointer is 240ms later:
     pressing the arrow folds the column from 64 to 44 in the same frame, so a pointer resting on
     the arrow is outside the column before the panel has grown past it. The rail reports a leave,
     the panel never reports the enter that would cancel it (the browser does not re-run hit
     testing for a still pointer), and the timer then closes the list out from under a person who
     has not moved. Testing the position against the two boxes answers the question the flags only
     approximate: at the moment the timer fires the panel has grown past that point, so a pointer
     that stayed is inside it and one that really left is outside both.
     A press measured with element.click() places no pointer at all, so it cannot show this: the
     fault only appears when something real moves a mouse onto the arrow. */
  var pointerX = -1, pointerY = -1;
  function pointerOver(el) {
    if (!el || pointerX < 0) return false;
    var r = el.getBoundingClientRect();
    return pointerX >= r.left && pointerX <= r.right && pointerY >= r.top && pointerY <= r.bottom;
  }
  /* The panel's own box is not the list's box while the list is still arriving: the width
     transition starts a frame or more after the mode changes, so a timer that fires 240ms in can
     still find the panel at the rail's 44 and a pointer two pixels outside it (measured: 44 wide
     at +135ms, 162 at +181ms, 191 at +298ms). The box the list is arriving at is the panel's own
     left, top and bottom with the width the open rule will give it, so that is what this tests. */
  /* Two independent readings of the same question, because a stored position and a box test can
     each be fooled in its own way: the geometry says where the pointer is relative to the boxes,
     the hit test says what the browser would actually deliver a press to. A disagreement is
     recorded rather than hidden, so a run can show the frame where the two disagree. */
  function pointerOverHit() {
    if (pointerX < 0) return false;
    var hit = document.elementFromPoint(pointerX, pointerY);
    return !!(hit && ((panel && panel.contains(hit)) || (rail && rail.contains(hit))));
  }
  function pointerOverList() {
    if (!panel || pointerX < 0) return false;
    var r = panel.getBoundingClientRect();
    var css = window.getComputedStyle(document.documentElement);
    var open = parseFloat(css.getPropertyValue('--rail-list-w')) || parseFloat(css.getPropertyValue('--rail-list-open-w')) || 0;
    var right = open > 0 ? Math.max(r.right, r.left + open) : r.right;
    return pointerX >= r.left && pointerX <= right && pointerY >= r.top && pointerY <= r.bottom;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  var MODE_KEY = 'hyt_dock_mode';

  /* The mode is one thing: a name, the key it is stored under, and one control that switches
     it. What a mode looks like is a row here plus the CSS keyed off data-dock-mode on <html>,
     so a mode can be replaced or a third one added (a bottom bar on a narrow screen, say) by
     writing its row and its styles, without touching the switch, the key or the storage. The
     key is named for the concept, not for either shape. */
  var MODES = {
    rail: { label: 'Open the navigation as a list', next: 'list', pinOpensPanel: true },
    list: { label: 'Fold the list back into the dock', next: 'rail', pinOpensPanel: true }
  };

  function modePolicy() { return MODES[mode] || MODES.rail; }

  function storedMode() {
    try {
      var v = localStorage.getItem(MODE_KEY);
      /* 'circle' was the name of the folded mode before the dock had a list: the account shape is
         now the dock's handle and the list's head, so a stored circle is the folded state, which
         this file calls 'list'. Mapping it to 'rail' opened the column for a reader who had folded
         it, and left the stylesheet, which still speaks 'circle', with nothing to apply. */
      if (v === 'circle') return 'list';
      return MODES[v] ? v : 'rail';
    } catch (e) { return 'rail'; }
  }

  /* The dock has two modes. 'rail' is the column and its menu; 'circle' collapses it to the
     account circle with the mode arrow beside it, so the column leaves the screen. The panel is
     the same panel in both: hovering the circle still opens it over the page with the same
     clip-path, the same blur and the same rows. One key, so the settings panel can own a row
     for it later without a second preference existing. */
  function setMode(next, opts) {
    mode = MODES[next] ? next : 'rail';
    var policy = modePolicy();
    document.documentElement.setAttribute('data-dock-mode', mode);
    if (!opts || !opts.silent) { try { localStorage.setItem(MODE_KEY, mode); } catch (e) {} }
    var b = rail && rail.querySelector('.hyt-rail-mode');
    if (b) {
      /* the control names the state it goes to, and its expanded state comes from the panel it
         opens, in one place: syncModeExpanded() */
      b.setAttribute('aria-label', policy.label);
      b.title = policy.label;
      b.classList.toggle('is-list', mode === 'list');
    }
    /* Choosing the list used to pin it, which made the pin a second close button: if the only
       way to open the panel is also the thing that holds it open, the pin means nothing. The
       arrow now opens and closes the list and the pin is the separate promise that the list
       stays out across a page change. */
    if (mode === 'list') { if (!pinned && (opts && opts.open)) openNow(); }
    else if (pinned && !(opts && opts.keepPin)) setPinned(false);
    if (!policy.pinOpensPanel && state !== 'closed') closeNow();
    syncModeExpanded();
    if (rail && rail._magnifyInvalidate) rail._magnifyInvalidate();
  }

  /* The arrow is a disclosure, not a toggle button. What it says about itself has to be whether
     the list it opens is on screen: it carried aria-expanded from the mode instead, so a screen
     reader heard "expanded" while the panel was closed and inert, and "collapsed" while it was
     open and pinned - the state was the other way round, and aria-pressed said the same thing a
     second way. One function reads the panel's own state, and every path that moves it calls
     this: the mode switch, the pin, and open/close. */
  function syncModeExpanded() {
    var b = rail && rail.querySelector('.hyt-rail-mode');
    if (!b) return;
    var open = pinned || state === 'open' || state === 'opening';
    b.setAttribute('aria-expanded', open ? 'true' : 'false');
    b.removeAttribute('aria-pressed');
  }

  var SIZE_W_KEY = 'hyt_rail_list_w', SIZE_H_KEY = 'hyt_rail_list_h';

  /* The list's footprint. The dock is a pill of a known width that sits in a band between the
     topbar and the floor; the list is the same object opened out, so it takes that band and a
     height built from the column's own geometry - head, one row per destination, foot, plus the
     pill's padding - rather than growing to whatever its rows add up to. Sized by the reader, the
     stored size wins; double-clicking the grip goes back to the dock's own footprint. */
  function railToken(name, dflt) {
    var v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
    return isFinite(v) ? v : dflt;
  }
  /* What the pin reserves and what the list draws are the same number, measured from the panel
     itself: the page steps aside by the panel's right edge plus one gap, whatever size the reader
     gave it. A fixed 320 beside a panel that could be 232 or 420 wide is how the reserved space
     and the drawn surface came apart. */
  /* The last number this wrote. Reading the panel and writing a custom property on the document
     element are a read and a write on the same layout, and the callers are resize and paint paths,
     so every call paid for a forced synchronous layout - and then invalidated it for the next one
     even when the answer had not moved. Writing only when the number changes breaks that loop and
     keeps the measurement, which is there on purpose: the space the page reserves on its right edge
     has to equal the width of the list when it opens, or the list sits over the heading, so the
     panel is still measured. */
  var _pinnedPad = null;
  function syncPinnedPad() {
    if (!panel) return;
    var r = panel.getBoundingClientRect();
    if (!r.width) return;
    var gap = railToken('--rail-pair-gap', 12);
    /* The number the page reserves is the list's width, not the panel's box at the moment this
       runs. Measured from the live rect while the width is still animating, the panel is the
       rail's 44 and the page reserved 62 - the rail's width plus the gap - for a list that was
       arriving at 191: the same press reserved 204 on one run and 62 on another, decided by
       whichever rule ran while the box was mid-flight, and the open list then sat over the
       heading until the pin pressed the number to 210. The width the list will have is the number
       the open rule reads, so that is the one reserved, and the pin and the open press now
       reserve the same space by construction. */
    var open = railToken('--rail-list-w', 0) || railToken('--rail-list-open-w', 0) || r.width;
    var right = Math.max(r.right, r.left + open);
    var next = Math.round(right + gap) + 'px';
    if (next === _pinnedPad) return;
    _pinnedPad = next;
    document.documentElement.style.setProperty('--rail-pin-pad', next);
  }

  function storedPx(key) {
    try {
      var v = parseInt(localStorage.getItem(key), 10);
      return isFinite(v) && v > 0 ? v : 0;
    } catch (e) { return 0; }
  }
  /* The bar is whatever chrome the page actually paints: the top bar, plus the demo strip on a
     demo seat, plus anything else above the content. Measured from where the content starts, so
     the list's flush top edge is flush with the page and not with a bar that has something under
     it. */
  function syncRailBar() {
    var main = document.querySelector('.hyt-workspace-main');
    var top = main ? main.getBoundingClientRect().top : 0;
    if (!top || top < 40 || top > 240) top = 72;
    document.documentElement.style.setProperty('--rail-bar', Math.round(top) + 'px');
  }

  function listBand() {
    /* the band is the whole space between the bar and the floor, because the list is flush to
       both: nothing above it, nothing beneath it */
    return Math.max(240, Math.round(window.innerHeight - railToken('--rail-bar', 72)));
  }
  function naturalListHeight() {
    /* Measured by letting the panel be its own height for one frame: a flex column with a fixed
       height gives its rows the leftover space, so asking the rows how tall they are answers a
       question about the panel, not about the content. Removed, measured, clamped, put back. */
    if (!panel) return 0;
    var root = document.documentElement;
    /* 'auto' is not the content height here: the panel is fixed with both insets set, and an auto
       height fills the space between them. max-content is the content height, which is the number
       this needs. */
    root.style.setProperty('--rail-list-h', 'max-content');
    var h = Math.round(panel.getBoundingClientRect().height);
    h = Math.max(240, Math.min(h || 0, listBand()));
    root.style.setProperty('--rail-list-h', h + 'px');
    return h;
  }

  /* The list's own width in pixels, measured from its content once and kept, because a width has
     to be a number to be animated: max-content cannot interpolate, which is why the reveal used to
     be a clip-path wipe inside a box that was already full width. Written to --rail-list-open-w. */
  function measureListWidth() {
    if (!panel) return;
    var root = document.documentElement;
    if (storedPx(SIZE_W_KEY)) return;              /* a width he dragged wins, and is already px */
    var prev = panel.style.inlineSize;
    panel.style.inlineSize = 'max-content';
    var w = Math.round(panel.getBoundingClientRect().width);
    panel.style.inlineSize = prev;
    if (w > 0) root.style.setProperty('--rail-list-open-w', w + 'px');
  }

  function applyListSize(w, h) {
    var root = document.documentElement;
    var width = w || storedPx(SIZE_W_KEY) || 0;
    var height = h || storedPx(SIZE_H_KEY) || 0;
    if (width) root.style.setProperty('--rail-list-w', Math.round(width) + 'px');
    else root.style.removeProperty('--rail-list-w');
    if (height) root.style.setProperty('--rail-list-h', Math.round(height) + 'px');
    else root.style.removeProperty('--rail-list-h');
    /* nothing stored: the list is the whole band between the bar and the floor. He asked for a
       list flush to the bar with no gap above it and flush to the floor with no gap below, so its
       resting height is the page, not the sum of its rows; the grips are how it gets smaller, and
       a size he drags is what gets stored. */
    if (!height) root.style.setProperty('--rail-list-h', listBand() + 'px');
    syncPinnedPad();
  }
  function resetListSize() {
    try { localStorage.removeItem(SIZE_W_KEY); localStorage.removeItem(SIZE_H_KEY); } catch (e) {}
    var root = document.documentElement;
    root.style.removeProperty('--rail-list-w');
    root.style.removeProperty('--rail-list-h');
    applyListSize();
    if (rail && rail._magnifyInvalidate) rail._magnifyInvalidate();
  }
  function wireGrips() {
    if (!panel || panel.__hytGrips) return;
    panel.__hytGrips = true;
    var drag = null;
    function onDown(e) {
      var h = e.target && e.target.closest ? e.target.closest('[data-grip]') : null;
      if (!h) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      var r = panel.getBoundingClientRect();
      drag = { grip: h.getAttribute('data-grip'), x: e.clientX, y: e.clientY, w: r.width, h: r.height };
      document.body.classList.add('hyt-rail-resizing');
      if (h.setPointerCapture) { try { h.setPointerCapture(e.pointerId); } catch (err) {} }
    }
    function onMove(e) {
      if (!drag) return;
      e.preventDefault();
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      var w = drag.w, h = drag.h;
      if (drag.grip === 'e' || drag.grip === 'se') w = drag.w + dx;
      if (drag.grip === 'w') w = drag.w - dx;
      if (drag.grip === 's' || drag.grip === 'se') h = drag.h + dy;
      w = Math.max(232, Math.min(460, Math.round(w)));
      h = Math.max(200, Math.min(listBand(), Math.round(h)));
      applyListSize(w, h);
    }
    function onUp() {
      if (!drag) return;
      drag = null;
      document.body.classList.remove('hyt-rail-resizing');
      var r = panel.getBoundingClientRect();
      try {
        localStorage.setItem(SIZE_W_KEY, String(Math.round(r.width)));
        localStorage.setItem(SIZE_H_KEY, String(Math.round(r.height)));
      } catch (e) {}
      if (rail && rail._magnifyInvalidate) rail._magnifyInvalidate();
    }
    panel.addEventListener('pointerdown', onDown);
    panel.addEventListener('pointermove', onMove);
    panel.addEventListener('pointerup', onUp);
    panel.addEventListener('pointercancel', onUp);
    panel.addEventListener('dblclick', function (e) {
      var h = e.target && e.target.closest ? e.target.closest('[data-grip]') : null;
      if (!h) return;
      e.preventDefault();
      e.stopPropagation();
      resetListSize();
    });
    /* a keyboard can size it too: the same two arrow pairs the other resizable edges use */
    panel.addEventListener('keydown', function (e) {
      var h = e.target && e.target.closest ? e.target.closest('[data-grip]') : null;
      if (!h) return;
      var r = panel.getBoundingClientRect();
      var step = e.shiftKey ? 24 : 8;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        applyListSize(Math.max(232, Math.min(460, Math.round(r.width + (e.key === 'ArrowRight' ? step : -step)))), Math.round(r.height));
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        applyListSize(Math.round(r.width), Math.max(200, Math.min(listBand(), Math.round(r.height + (e.key === 'ArrowDown' ? step : -step)))));
      }
    });
  }

  function storedPin() {
    try {
      var v = localStorage.getItem(PIN_KEY);
      if (v === '1') return true;
      if (v === '0') return false;
      /* the old preference: expanded is a pinned rail, so a saved choice is not lost */
      var raw = localStorage.getItem(PREFS_KEY);
      if (raw && JSON.parse(raw).sidebarMode === 'expanded') return true;
    } catch (e) {}
    return false;
  }

  function savePin(on) {
    try { localStorage.setItem(PIN_KEY, on ? '1' : '0'); } catch (e) {}
  }

  function setState(next) {
    state = next;
    if (next === 'open' || next === 'opening') syncPinnedPad();
    if (rail) rail.setAttribute('data-state', next);
    if (!panel) return;
    panel.setAttribute('data-state', next);
    var open = next !== 'closed';
    if (open) {
      panel.removeAttribute('inert');
      panel.removeAttribute('aria-hidden');
    } else {
      panel.setAttribute('inert', '');
      panel.setAttribute('aria-hidden', 'true');
    }
    document.body.setAttribute('data-rail-open', open ? '1' : '0');
    syncModeExpanded();
    /* open and close move nothing in the column, but they change what paints over it, so the
       cached icon boxes are dropped and re-measured on the next pointermove */
    if (rail && rail._magnifyInvalidate) rail._magnifyInvalidate();
    var pinBtn = panel.querySelector('.hyt-rail-pin');
    if (pinBtn) pinBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  /* A destination was just chosen: the list gets out of the way, and stays out of the way for a
     moment, so the focus and the hover that the same press produced cannot open it straight
     back. Without this the panel closed and reopened inside one gesture. */
  var suppressOpenUntil = 0;
  function suppressOpen(ms) { suppressOpenUntil = Date.now() + (ms || 700); }

  function openNow() {
    ensureUser();
    syncRailBar();
    measureListWidth();
    clearTimeout(openTimer);
    if (Date.now() < suppressOpenUntil) return;
    clearTimeout(closeTimer);
    if (state === 'open' || state === 'opening') return;
    setState('opening');
    clearTimeout(settleTimer);
    settleTimer = setTimeout(function () { if (state === 'opening') setState('open'); }, OPEN_MS);
  }

  function closeNow() {
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
    if ((pinned && modePolicy().pinOpensPanel) || state === 'closed' || state === 'closing') return;
    setState('closing');
    clearTimeout(settleTimer);
    settleTimer = setTimeout(function () { if (state === 'closing') setState('closed'); }, CLOSE_MS);
  }

  function scheduleClose() {
    if (pinned && modePolicy().pinOpensPanel) return;
    clearTimeout(closeTimer);
    closeTimer = setTimeout(function () {
      /* the boxes, not the flags: see pointerOver above for why the flags cannot answer this */
      var boxed = pointerOver(rail) || pointerOverList();
      var hit = pointerOverHit();
      if (boxed !== hit) {
        (window.__hytDockCross = window.__hytDockCross || []).push({ t: Math.round(performance.now()), boxed: boxed, hit: hit, state: state, x: pointerX, y: pointerY });
      }
      if ((pinned && modePolicy().pinOpensPanel) || overRail || overPanel || boxed || hit) return;
      if (panel && panel.contains(document.activeElement)) return;
      closeNow();
    }, CLOSE_MS);
  }

  /* The one way back to the column. The arrow and Escape both take it, so the two cannot drift
     apart: the arrow's press used to inline this and Escape used to clear the pin and stop, which
     left the mode saying list with the list still standing and the page still stepped aside - the
     same neither-state, reached by a second path nobody had walked. It lives here, beside the
     state it moves, because the arrow is wired inside mount() and Escape inside wire(), and a
     helper declared inside one of them is invisible to the other. */
  function returnToColumn() {
    suppressOpen(300);
    if (pinned) setPinned(false);
    if (mode === 'list') setMode('rail', { keepPin: true });
    closeNow();
  }

  function setPinned(on) {
    pinned = !!on;
    savePin(pinned);
    document.body.setAttribute('data-rail', pinned ? 'pinned' : 'closed');
    document.documentElement.setAttribute('data-rail', pinned ? 'pinned' : 'closed');
    if (panel) {
      var pinBtn = panel.querySelector('.hyt-rail-pin');
      if (pinBtn) {
        pinBtn.setAttribute('aria-pressed', pinned ? 'true' : 'false');
        pinBtn.setAttribute('aria-label', pinned ? 'Unpin the rail' : 'Pin the rail open');
        pinBtn.title = pinned ? 'Unpin the rail' : 'Pin the rail open';
        pinBtn.classList.toggle('is-on', pinned);
      }
    }
    /* the collapsed mode's pin reserves the circle's own width and nothing else: the menu stays
       an overlay that opens on hover or click, so a pinned circle does not put it on screen for
       good the way a pinned column does */
    syncModeExpanded();
    /* The pin means "keep the dock open", so a pinned dock is never the folded one: pinning
       unfolds the column first and unpinning leaves it out. Before the folded state was called
       'list', this line read `pinned ? 'list' : 'rail'` and meant "pinned keeps the list out" -
       after the rename the same words folded the dock instead, so the pin became a control that
       reserved the circle's 90px and showed nobody anything. */
    /* The pin means "keep this out", so it holds the surface the reader is in. In the folded list
       that is the list: unfolding the column as well drew the icon strip beside the list, on top
       of its own head, which is two navigation surfaces where the reader asked for one. In the
       column mode there is nothing to hold - the column is always there - so a pin pressed there
       opens the list, which is the surface that needs it. */
    if (pinned && mode === 'rail') setMode('list', { keepPin: true, open: true });
    syncPinnedPad();
    if (pinned) { if (modePolicy().pinOpensPanel) openNow(); }
    else closeNow();
  }

  /* Selecting a destination goes through the workspace controller, the same door a row click
     uses, so a branch row and a row cannot take two different routes to the same section. */
  function goSection(id) {
    if (!id) return;
    if (window.HYT_WORKSPACE && typeof window.HYT_WORKSPACE.select === 'function') {
      window.HYT_WORKSPACE.select(id);
      return;
    }
    var btn = rail && rail.querySelector('.hyt-dock-btn[data-section="' + id + '"]');
    if (btn) btn.click();
  }

  /* The mark a destination already draws in the column, handed to its row. Read, not rebuilt:
     the icon is the button's own child, so the two can never drift apart. */
  function iconOf(btn) {
    var svg = btn && btn.querySelector ? btn.querySelector('svg') : null;
    return svg ? svg.outerHTML : '';
  }

  /* ── Branches ────────────────────────────────────────────────────────────────
     A destination that holds sub-sections says so in the list: the sub-items sit under it and
     open from it, instead of the reader having to remember that Profile Settings has three tabs
     and the catalogue has three tables. The children are read from the page's own sub-bar - the
     settings tabs, the achievements tabs, the catalogue tables - so the list can never invent a
     branch the page does not have, and a page that gains a tab gains a branch without this file
     changing. */
  var BRANCH_SELECTOR = '.hyt-subtab-btn[data-settings-view], .hyt-subtab-btn[data-ach-view], [data-cat-table]';
  var openBranches = {};

  function branchButtons(sectionId) {
    var sec = document.querySelector('[data-ws-section="' + sectionId + '"]');
    if (!sec) return [];
    return Array.prototype.slice.call(sec.querySelectorAll(BRANCH_SELECTOR)).filter(function (b) {
      var t = (b.textContent || '').replace(/\s+/g, ' ').trim();
      return t && t.length <= 30;
    });
  }
  function branchLabel(b) {
    return (b.textContent || '').replace(/\s+/g, ' ').trim();
  }
  function toggleBranch(sectionId, force) {
    var want = typeof force === 'boolean' ? force : !openBranches[sectionId];
    openBranches[sectionId] = want;
    if (!panel) return;
    var wrap = panel.querySelector('.hyt-rail-branch[data-branch="' + sectionId + '"]');
    var row = panel.querySelector('.hyt-rail-row[data-section="' + sectionId + '"]');
    if (wrap) wrap.hidden = !want;
    if (row) {
      var t = row.querySelector('.hyt-rail-branch-toggle');
      if (t) t.setAttribute('aria-expanded', want ? 'true' : 'false');
      row.classList.toggle('is-branch-open', want);
    }
    applyListSize();
  }

  function syncRows() {
    if (!panel || !rail) return;
    var rows = panel.querySelector('.hyt-rail-rows');
    if (!rows) return;
    var buttons = Array.prototype.slice.call(rail.querySelectorAll('.hyt-dock-btn'));

    /* Both columns are built in this one pass and the group boundary is a margin the row and
       its icon take from the same variable, so there is no block on either side that the
       other can lose. The earlier shape of this - a bar element in the panel and a spacer
       element in the dock - came apart when anything rebuilt or reordered the dock: the
       spacers went with the old children, the bars stayed, and every row past the first
       boundary sat one bar (37px at the compact metrics) off its icon. Rebuilding on every
       call, rather than only when the sections change, is what lets a rebuilt dock repair
       itself instead of keeping the rows from the previous one. */
    var html = '';
    var lastGroup = null;
    var grouped = false;
    buttons.forEach(function (b) {
      var id = b.getAttribute('data-section');
      if (!id) { b.classList.remove('is-group-start'); return; }
      var group = b.getAttribute('data-group') || '';
      if (group) grouped = true;
      /* A group bar: a label and a rule that runs to the edge. It is not a link and it does
         not fold, so the number of destinations on screen never changes. A group whose
         sections this account may not open has no buttons, so it draws no bar. */
      var startsGroup = !!group && group !== lastGroup;
      if (group) lastGroup = group;
      /* the same flag on the button and on the row, set here and nowhere else */
      b.classList.toggle('is-group-start', startsGroup);
      var labelEl = b.querySelector('.hyt-dock-label');
      var label = (labelEl && labelEl.textContent) || b.getAttribute('aria-label') || id;
      /* a page destination keeps its address in the row too, so the row can leave the workspace */
      var page = b.getAttribute('data-href') || '';
      /* the sub-sections this destination holds, read from the page's own sub-bar */
      var kids = (page ? [] : branchButtons(id)).map(function (k) { return { label: branchLabel(k) }; });
      html += '<div class="hyt-rail-row' + (b.classList.contains('active') ? ' is-active' : '') +
        (startsGroup ? ' is-group-start' : '') +
        '" data-section="' + esc(id) + '" data-group="' + esc(group) + '"' +
        (page ? ' data-href="' + esc(page) + '"' : '') + ' title="' + esc(label) + '">' +
        (startsGroup ? '<div class="hyt-rail-bar" role="presentation">' +
          '<span>' + esc(group) + '</span><i aria-hidden="true"></i></div>' : '') +
        /* the row carries its destination's own mark, because the folded dock has no icon
           column left to read it from: without it the list is eight bare words. In rail mode
           the stylesheet hides this copy and the column keeps drawing the icon, so the mark is
           never printed twice. */
        '<span class="hyt-rail-row-icon" aria-hidden="true">' + iconOf(b) + '</span>' +
        '<span class="hyt-rail-row-label">' + esc(label) + '</span>' +
        (kids.length
          ? '<button type="button" class="hyt-rail-branch-toggle" aria-expanded="' +
            (openBranches[id] ? 'true' : 'false') + '" aria-label="' + esc('Show ' + label + ' sections') + '" title="' +
            esc('Show ' + label + ' sections') + '"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>'
          : '') +
        '</div>' +
        (kids.length
          ? '<div class="hyt-rail-branch" data-branch="' + esc(id) + '"' + (openBranches[id] ? '' : ' hidden') + '>' +
            kids.map(function (k, ki) {
              return '<button type="button" class="hyt-rail-branch-row" data-branch-section="' + esc(id) +
                '" data-branch-index="' + ki + '">' + esc(k.label) + '</button>';
            }).join('') + '</div>'
          : '');
    });
    rows.innerHTML = html;

    /* the last two items pin to the bottom of both stacks. Marking the pair's first item on
       each side keeps the two columns in lockstep without counting children, because the dock
       carries a status element and a foot spacer after its buttons. A page that names its
       groups does not need it: the last bar is the separation, and a second gap under it would
       read as a group with no label. */
    buttons.forEach(function (b) { b.classList.remove('is-pair-start'); });
    if (grouped) return;
    var rowEls = rows.querySelectorAll('.hyt-rail-row');
    var btnEls = buttons;
    if (rowEls.length > 1) {
      rowEls[rowEls.length - 2].classList.add('is-pair-start');
      if (btnEls.length === rowEls.length) btnEls[btnEls.length - 2].classList.add('is-pair-start');
    }
    /* the footprint follows the rows: a role with ten destinations gets a taller list than one
       with eight, and both match the column they replace */
    applyListSize();
  }

  function setHover(id) {
    if (!panel) return;
    Array.prototype.forEach.call(panel.querySelectorAll('.hyt-rail-row'), function (r) {
      r.classList.toggle('is-hover', !!id && r.getAttribute('data-section') === id);
    });
  }

  function setActive(id) {
    if (!panel) return;
    Array.prototype.forEach.call(panel.querySelectorAll('.hyt-rail-row'), function (r) {
      r.classList.toggle('is-active', r.getAttribute('data-section') === id);
    });
  }

  /* the account name the top bar already shows, or the workspace label if it is not up yet */
  function currentUserName() {
    var el = document.getElementById('hyt-ws-user-name');
    var t = el && el.textContent ? el.textContent.trim() : '';
    return t || String((rail && rail.getAttribute('aria-label')) || 'Workspace').replace(/\s*Workspace Dock\s*$/i, '') || 'Workspace';
  }

  function initialOf(name) {
    var t = String(name == null ? '' : name).trim();
    return t ? t.charAt(0).toUpperCase() : '';
  }

  /* The seat arrives once, when the page resolves it, and the panel may not exist yet. Remembering
     it here is what lets a panel built afterwards show who is signed in; without it the account
     row at the foot was blank on every page, because the one call had already gone by. */
  var lastUser = null;

  function setUser(user) {
    if (!user) return;
    lastUser = user;
    if (!panel) return;
    var name = user.name || user.email || 'Workspace User';
    var nameEl = panel.querySelector('.hyt-rail-name');
    var avEl = panel.querySelector('.hyt-rail-avatar');
    var roleEl = panel.querySelector('.hyt-rail-role');
    if (nameEl) nameEl.textContent = name;
    if (avEl) avEl.textContent = initialOf(name);
    /* the seat's own word for itself, off the dock's accessible name ("Student Workspace Dock"),
       because the head says who is signed in and what they are looking at in one line */
    if (roleEl) roleEl.textContent = String((rail && rail.getAttribute('aria-label')) || '')
      .replace(/\s*Workspace Dock\s*$/i, '').trim();
  }

  /* The identity is written when the page hands the seat over, which can happen before the panel
     exists; a mount that came first left the account row blank. This fills it from the bar the
     page has already painted, and does nothing once it is filled. */
  function ensureUser() {
    if (!panel) return;
    var n = panel.querySelector('.hyt-rail-name');
    if (n && !String(n.textContent || '').trim()) setUser({ name: currentUserName() });
  }

  function buildPanel(dock) {
    var old = document.getElementById('hyt-rail-panel');
    if (old) old.remove();
    var p = document.createElement('div');
    p.id = 'hyt-rail-panel';
    p.className = 'hyt-rail-panel';
    p.setAttribute('data-state', 'closed');
    p.setAttribute('aria-hidden', 'true');
    p.setAttribute('inert', '');
    /* The head the stylesheet has always described: the account shape, the name and the role,
       at the top of the list. It was in every rule (--rail-head sizes it, the list mode pads it
       76px to clear the fold arrow, setUser() looks for .hyt-rail-name and .hyt-rail-avatar) and
       in no markup, so the panel opened as eight rows with no title, and in list mode the fold
       arrow sat at the list's vertical centre with no head to sit in: it landed on the row under
       it. One element, and the arrow has the slot the stylesheet reserved for it. */
    p.innerHTML =
      '<div class="hyt-rail-head">' +
        /* No title. The head said NAVIGATION above a list whose only content is navigation, which
           is a label naming the thing the reader is already looking at; what the head actually
           holds is the two controls, the way back and the pin. */

        /* The way back, in the head, for the mode where the column is folded. The dock\'s own
           arrow is the same control in rail mode, but folded the dock\'s box is only the head
           slot and it is centred on the viewport while the open list is taller, so that arrow
           landed halfway down the list on top of a row. Folded, the control belongs to the list
           it closes. */
        '<button type="button" class="hyt-rail-fold" aria-label="Fold the list back into the dock" title="Fold the list back into the dock">' +
          '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>' +
        '</button>' +
        '<button type="button" class="hyt-rail-pin" aria-label="Pin the list open" aria-pressed="false" aria-expanded="false" aria-controls="hyt-rail-panel" title="Pin the list open">' +
          '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>' +
        '</button>' +
      '</div>' +
      '<div class="hyt-rail-rows" role="presentation"></div>' +
      /* The account and the way out, at the bottom of the list where a side list keeps them: the
         head says what this surface is, the foot says who you are and how to leave. */
      '<div class="hyt-rail-foot">' +
        '<button type="button" class="hyt-rail-account" data-rail-account>' +
          '<span class="hyt-rail-avatar" aria-hidden="true"></span>' +
          '<span class="hyt-rail-id">' +
            '<span class="hyt-rail-name"></span>' +
            '<span class="hyt-rail-role"></span>' +
          '</span>' +
        '</button>' +
        /* The way out, as a small round control beside the account rather than a second labelled
           row under it: it is one action on the account, and a full-width row gave it the weight
           of a destination. The name lives in aria-label and title, where the pointer and a
           screen reader find it. */
        '<button type="button" class="hyt-rail-signout" data-rail-signout aria-label="Sign out" title="Sign out">' +
          '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></svg>' +
        '</button>' +
      '</div>' +
      /* Every edge that can move, moves: the two sides for width, the floor for height, and the
         corner for both. The top edge is not a handle because the list is flush to the bar - there
         is nothing above it to drag into. */
      '<button type="button" class="hyt-rail-grip hyt-rail-grip--w" data-grip="w" aria-label="Resize the list from its left edge"></button>' +
      '<button type="button" class="hyt-rail-grip hyt-rail-grip--e" data-grip="e" aria-label="Resize the list from its right edge"></button>' +
      '<button type="button" class="hyt-rail-grip hyt-rail-grip--s" data-grip="s" aria-label="Resize the list from its bottom edge"></button>' +
      '<button type="button" class="hyt-rail-grip hyt-rail-grip--se" data-grip="se" aria-label="Resize the list" title="Drag to resize. Double-click to fit the dock again."></button>';
    dock.parentNode.insertBefore(p, dock.nextSibling);
    return p;
  }

  function wire() {
    /* the head's fold control: the same switch the dock's arrow makes, in the surface it closes */
    panel.addEventListener('click', function (e) {
      var fold = e.target && e.target.closest && e.target.closest('.hyt-rail-fold');
      if (fold) {
        e.preventDefault();
        e.stopPropagation();
        suppressOpen(300);
        setMode('rail', { keepPin: true });
        setPinned(false);
        closeNow();
        return;
      }
      /* a branch opens under its destination without leaving the list */
      var toggle = e.target.closest && e.target.closest('.hyt-rail-branch-toggle');
      if (toggle) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        var row = toggle.closest('.hyt-rail-row');
        if (row) toggleBranch(row.getAttribute('data-section'));
        return;
      }
      /* a branch row selects its destination first, then presses the page's own tab: the list
         drives the page's control rather than a second copy of its state */
      var leaf = e.target.closest && e.target.closest('.hyt-rail-branch-row');
      if (leaf) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        var sec = leaf.getAttribute('data-branch-section');
        var idx = parseInt(leaf.getAttribute('data-branch-index'), 10) || 0;
        if (sec) goSection(sec);
        var btns = branchButtons(sec);
        if (btns[idx]) btns[idx].click();
        if (!pinned) { suppressOpen(260); closeNow(); }
        return;
      }
      var acct = e.target.closest && e.target.closest('[data-rail-account]');
      if (acct) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        /* the account entry is the settings destination: the same section the row above opens,
           because the account IS the profile page in this product */
        goSection('settings');
        if (!pinned) { suppressOpen(260); closeNow(); }
        return;
      }
      var out = e.target.closest && e.target.closest('[data-rail-signout]');
      if (out) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        /* one sign-out path, the top bar's own: the list presses the control that already exists
           rather than keeping a second copy of what leaving means */
        var real = document.getElementById('hyt-account-menu-signout');
        if (real) { real.click(); return; }
        if (window.HYT_API && typeof window.HYT_API.logout === 'function') {
          try { window.HYT_API.logout(); } catch (err) {}
        }
        /* through HYT_NAV like every other navigation in the product: a bare href drops the API
           base this tab was opened with, so signing out of the dock landed on a page that could
           not reach the server it had just been signed out of */
        /* HYT_NAV is defined by api-config.js, which all six pages that load this file load
           first (admin, cv-match, employer, provider-settings, roadmap, student), so there is no
           page here without it and the bare fallback was dead code - a fallback that can never
           run is a way for a bare navigation to survive without anyone noticing. */
        window.HYT_NAV.go('auth.html');
        return;
      }
    });
    rail.addEventListener('pointerenter', function (e) {
      if (e.pointerType === 'touch') return;
      if (!window.matchMedia('(min-width: 960px)').matches) return;
      overRail = true;
      clearTimeout(closeTimer);
      clearTimeout(openTimer);
      /* the dock names one destination with a tooltip; hovering it does not unfold the list.
         The list is a mode, chosen with the chevron or from settings, not a hover reveal. */
      if (mode === 'list') openTimer = setTimeout(openNow, INTENT_MS);
    });

    rail.addEventListener('pointerleave', function (e) {
      if (e.pointerType === 'touch') return;
      overRail = false;
      clearTimeout(openTimer);
      scheduleClose();
    });

    panel.addEventListener('pointerenter', function (e) {
      if (e.pointerType === 'touch') return;
      overPanel = true;
      clearTimeout(closeTimer);
    });

    panel.addEventListener('pointerleave', function (e) {
      if (e.pointerType === 'touch') return;
      overPanel = false;
      scheduleClose();
    });

    /* the rows are the menu itself, and they live in the panel rather than in the column, so
       a pointer over a row body never reached the icon listener above and the row was a dead
       rectangle that navigated: no name, no highlight. Both stacks now name the same row. */
    panel.addEventListener('pointerover', function (e) {
      var row = e.target.closest && e.target.closest('.hyt-rail-row');
      if (row) setHover(row.getAttribute('data-section'));
    });
    panel.addEventListener('pointerleave', function () { setHover(null); });

    /* the row under the pointer is the row the icon is on: the icons paint above the panel,
       so the panel cannot hear its own hover */
    rail.addEventListener('pointerover', function (e) {
      var btn = e.target.closest && e.target.closest('.hyt-dock-btn');
      setHover(btn ? btn.getAttribute('data-section') : null);
    });
    rail.addEventListener('pointerleave', function () { setHover(null); });

    /* touch has no hover: the first tap opens the panel and does not follow the link,
       the second tap is the navigation the person asked for */
    rail.addEventListener('click', function (e) {
      /* below 960 there is no panel: the dock is the phone bar, and swallowing the first tap
         there opens nothing while the person waits for a page to load */
      if (!window.matchMedia('(min-width: 960px)').matches) return;
      var btn = e.target.closest && e.target.closest('.hyt-dock-btn');
      /* the account circle and the mode arrow carry their own click handlers, and this one runs
         in the capture phase, so without this the pin toggled first and their handler toggled
         it straight back: the circle was a no-op and the arrow pinned instead of switching. */
      if (e.target.closest && e.target.closest('.hyt-rail-handle, .hyt-rail-mode')) return;
      if (e.pointerType === 'mouse' || e.pointerType == null) {
        if (!btn) setPinned(!pinned);
        /* a destination chosen from the column is a page change: the list gets out of the way
           unless the pin says it stays. The tile's own focus opens the list, so this runs after
           that and puts it back. */
        else if (!pinned) { suppressOpen(); closeNow(); }
        return;
      }
      if (state === 'closed' || state === 'closing') {
        e.preventDefault();
        e.stopPropagation();
        openNow();
      }
    }, true);

    /* A keyboard press on a tile is a click with no pointer behind it, and every path the dock
       had was a pointer path: Enter on a focused tile went nowhere and Space did nothing at all.
       The same destinations the pointer reaches are reached here, so a tile is a tile whatever
       pressed it. */
    rail.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
      var btn = e.target.closest && e.target.closest('.hyt-dock-btn');
      if (!btn) return;
      e.preventDefault();
      var page = btn.getAttribute('data-href');
      if (page) { if (window.HYT_NAV && window.HYT_NAV.go) window.HYT_NAV.go(page); else window.location.href = page; return; }
      var id = btn.getAttribute('data-section');
      if (id && window.HYT_WORKSPACE) window.HYT_WORKSPACE.select(id);
      if (!pinned) { suppressOpen(); closeNow(); }
    });

    /* Browsing: with the list out and the pin off, a page change puts it away again. The pin is
       what keeps it out, and nothing else. */
    window.addEventListener('hashchange', function () { if (!pinned) closeNow(); });

    /* the rows are the only scrolling box; the icon column follows it so the icons never
       drift off the rows, and the wheel over the icons scrolls the rows */
    var rowsBox = panel.querySelector('.hyt-rail-rows');
    if (rowsBox) {
      /* a write inside a scroll event, so it runs once per frame rather than once per event */
      var scrollRaf = 0;
      rowsBox.addEventListener('scroll', function () {
        if (scrollRaf) return;
        scrollRaf = requestAnimationFrame(function () {
          scrollRaf = 0;
          rail.scrollTop = rowsBox.scrollTop;
          if (rail._magnifyInvalidate) rail._magnifyInvalidate();
        });
      });
      rail.addEventListener('wheel', function (e) {
        if (rail.scrollHeight <= rail.clientHeight + 1) return;
        rail.scrollTop += e.deltaY;
        rowsBox.scrollTop = rail.scrollTop;
        e.preventDefault();
      }, { passive: false });
    }

    panel.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('.hyt-rail-pin')) {
        /* one control, both directions: pinned puts the list out and holds it, unpinned puts it
           away again. Before this, unpinning only cleared the flag and the list stayed on screen
           with nothing holding it, so the pin looked like it could open but not close. */
        var on = !pinned;
        setPinned(on);
        if (!on) { suppressOpen(300); closeNow(); }
        return;
      }
      var row = e.target.closest && e.target.closest('.hyt-rail-row');
      if (!row) return;
      /* a row that names a page goes there: it is a destination outside this workspace, so
         selecting a section would hide the section you are in and show nothing */
      var page = row.getAttribute('data-href');
      /* through HYT_NAV, so the base this tab was opened with survives the hop */
      if (page) { if (window.HYT_NAV && window.HYT_NAV.go) window.HYT_NAV.go(page); else window.location.href = page; return; }
      var id = row.getAttribute('data-section');
      if (id && window.HYT_WORKSPACE) window.HYT_WORKSPACE.select(id);
      if (!pinned) closeNow();
    });

    rail.addEventListener('focusin', function (e) {
      clearTimeout(closeTimer);
      if (mode !== 'list') {
        var fb = e.target && e.target.closest ? e.target.closest('.hyt-dock-btn') : null;
        rail.querySelectorAll('.hyt-dock-btn.tip-active').forEach(function (x) { x.classList.remove('tip-active'); });
        if (fb) fb.classList.add('tip-active');
        return;
      }
      openNow();
    });
    rail.addEventListener('focusout', function () {
      rail.querySelectorAll('.hyt-dock-btn.tip-active').forEach(function (x) { x.classList.remove('tip-active'); });
    });
    panel.addEventListener('focusin', function () {
      clearTimeout(closeTimer);
      openNow();
    });
    function onFocusOut() {
      setTimeout(function () {
        if (rail.contains(document.activeElement) || panel.contains(document.activeElement)) return;
        if (overRail || overPanel || (pinned && modePolicy().pinOpensPanel)) return;
        closeNow();
      }, 0);
    }
    rail.addEventListener('focusout', onFocusOut);
    panel.addEventListener('focusout', onFocusOut);

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (state === 'closed' && !pinned) return;
      /* Escape means "put it back", so it takes the same path the arrow does: unpin, return the
         column, close the panel. Clearing the pin and stopping left the list standing with the
         page still stepped aside for it - neither of the dock's two states. */
      if (mode === 'list' || pinned) returnToColumn();
      else closeNow();
      if (rail.contains(document.activeElement)) document.activeElement.blur();
    });

    /* every press and every move records where the pointer is, so the timer above can ask the
       boxes rather than trust an event that fired during a frame when they were moving */
    document.addEventListener('pointermove', function (e) { pointerX = e.clientX; pointerY = e.clientY; }, true);
    document.addEventListener('pointerdown', function (e) { pointerX = e.clientX; pointerY = e.clientY; }, true);

    document.addEventListener('pointerdown', function (e) {
      if (state === 'closed') return;
      if (rail.contains(e.target) || panel.contains(e.target)) return;
      if (pinned && modePolicy().pinOpensPanel) setPinned(false);
      else closeNow();
    }, true);

    if (window.MutationObserver) {
      new MutationObserver(syncRows).observe(rail, { childList: true });
    }
  }

  function mount(dock) {
    if (!dock) return;
    rail = dock;
    rail.classList.add('hyt-rail');
    /* the column follows the rows' scroll, which needs it to be a scroll container; set here
       rather than only in the stylesheet so a page with a stale cache still scrolls */
    rail.style.scrollbarWidth = 'none';
    rail.setAttribute('data-state', 'closed');

    /* the same two rows the panel has, so both columns are centered over the same height and
       every label lands on its icon */
    if (!rail.querySelector('.hyt-rail-spacer')) {
      var head = document.createElement('div');
      head.className = 'hyt-rail-spacer is-head';
      head.setAttribute('aria-hidden', 'true');
      rail.insertBefore(head, rail.firstChild);
      var foot = document.createElement('div');
      foot.className = 'hyt-rail-spacer is-foot';
      foot.setAttribute('aria-hidden', 'true');
      rail.appendChild(foot);
    }

    /* there is no handle. The dock opens on its first destination, and the only thing that
       opens the labeled list is the arrow in the foot, which is the dock-to-list toggle; the
       account itself lives in the top bar's own menu, not in this column. */

    /* the mode arrow: one control, always on screen in both modes. At rest in rail mode it
       sits in the empty foot slot of the column; collapsed, it sits beside the circle.
       It is a desktop control: below 960 the dock is the phone bar, which has no modes of its
       own yet, and an unstyled button there took a slot in the bar and read as a stray
       chevron at the end of the row. So it exists only while the desktop dock does. */
    function syncModeControl() {
      var wide = !window.matchMedia || window.matchMedia('(min-width: 960px)').matches;
      var existing = rail.querySelector('.hyt-rail-mode');
      if (wide && !existing) {
        var modeBtn = document.createElement('button');
        modeBtn.type = 'button';
        modeBtn.className = 'hyt-rail-mode';
        modeBtn.setAttribute('aria-controls', 'hyt-rail-panel');
        /* The glyph points the way the list will go: at rest the list opens to the right, so the
           chevron points right, and the .is-list rotation in the stylesheet turns it to point
           left once the list is out and the only thing left to do is fold it back. It pointed
           left at rest before, which read as "close" against an accessible name that says
           "Open the navigation as a list". */
        modeBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';
        modeBtn.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          /* a disclosure, not a pin: from the column it opens the list, from the list it puts the
             column back. The decision is read from the MODE, not from the panel: the list closes
             itself when the pointer leaves it, so a second press read "closed" and reopened the
             list, and the icon column could never come back - the mode stayed "list" (and stayed
             saved) with no control that returned it. Measured before this: fold, move the pointer
             away, press the arrow, and the mode was still "list". */
          /* From the list the arrow puts the column back, pinned or not; from the column it opens
             the list. The pin is the promise that the list stays out across a page change, the
             arrow is the promise that it goes back in now. */
          if (mode === 'list') { returnToColumn(); return; }
          setMode('list', { keepPin: true, open: true });
        });
        rail.insertBefore(modeBtn, rail.firstChild);
        /* a control that was just created needs the label for the mode it is in */
        setMode(document.documentElement.getAttribute('data-dock-mode'), { silent: true });
      } else if (!wide && existing) {
        existing.remove();
      }
    }
    syncModeControl();
    if (window.matchMedia) {
      var mqWide = window.matchMedia('(min-width: 960px)');
      var onWideChange = function () { syncModeControl(); };
      if (mqWide.addEventListener) mqWide.addEventListener('change', onWideChange);
      else if (mqWide.addListener) mqWide.addListener(onWideChange);
    }

    panel = buildPanel(dock);
    syncRows();
    wire();
    if (lastUser) setUser(lastUser); else ensureUser();
    applyListSize();
    syncRailBar();
    measureListWidth();
    applyListSize();
    wireGrips();
    /* a window that changes size changes the band the list may fill */
    if (!window.__hytListResizeBound) {
      window.__hytListResizeBound = true;
      window.addEventListener('resize', function () { syncRailBar(); applyListSize(); });
    }
    setState('closed');
    setMode(storedMode(), { silent: true });
    if (storedPin()) setPinned(true);
  }

  window.HYT_RAIL = {
    mount: mount,
    setMode: setMode,
    mode: function () { return document.documentElement.getAttribute('data-dock-mode') || 'rail'; },
    setActive: setActive,
    setUser: setUser,
    syncRows: syncRows,
    state: function () { return state; },
    pinned: function () { return pinned; }
  };
})(window, document);
