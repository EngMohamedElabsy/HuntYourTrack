/**
 * HuntYourTrack — Unified Workspace Shell & Floating Icon-Only Side Dock Controller
 */
(function (window) {
    'use strict';

    function escapeHtml(s) {
        return String(s || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function renderAvatarInner(user) {
        if (user && user.avatarUrl) {
            return `<img src="${escapeHtml(user.avatarUrl)}" alt="${escapeHtml(user.name || 'User')}" />`;
        }
        const letter = ((user && (user.name || user.email)) || 'U').trim().charAt(0).toUpperCase();
        return escapeHtml(letter);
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
        if (avatarEl) avatarEl.innerHTML = renderAvatarInner(user);
        if (nameEl) nameEl.textContent = user.name || user.email || 'Workspace User';
    }

    function compressAvatarFile(file) {
        return new Promise((resolve, reject) => {
            if (!file || !file.type.startsWith('image/')) {
                return reject(new Error('Please select a valid image file (PNG, JPG, WebP).'));
            }
            const reader = new FileReader();
            reader.onload = () => {
                const img = new Image();
                img.onload = () => {
                    const maxDim = 160;
                    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
                    const w = Math.max(1, Math.round(img.width * scale));
                    const h = Math.max(1, Math.round(img.height * scale));
                    const canvas = document.createElement('canvas');
                    canvas.width = w;
                    canvas.height = h;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0, w, h);
                    resolve(canvas.toDataURL('image/jpeg', 0.82));
                };
                img.onerror = () => reject(new Error('Could not decode image file.'));
                img.src = reader.result;
            };
            reader.onerror = () => reject(new Error('Failed to read image file.'));
            reader.readAsDataURL(file);
        });
    }

    function initWorkspace(config = {}) {
        const dockEl = document.getElementById('hyt-side-dock');
        const items = Array.isArray(config.items) ? config.items : [];
        // a section can exist without a dock button: folded routes stay reachable
        const validIds = new Set(items.map(i => i.id));
        document.querySelectorAll('.hyt-ws-section[data-ws-section]').forEach((sec) => {
            validIds.add(sec.getAttribute('data-ws-section'));
        });
        const initialHash = String(window.location.hash || '').replace(/^#/, '');
        let activeId = validIds.has(initialHash)
            ? initialHash
            : (config.defaultSection || (items[0] && items[0].id) || 'overview');

        function selectSection(sectionId, opts = {}) {
            if (!validIds.has(sectionId) && items.length > 0) {
                sectionId = config.defaultSection || items[0].id;
            }
            activeId = sectionId;
            if (dockEl) {
                dockEl.querySelectorAll('.hyt-dock-btn').forEach((btn) => {
                    btn.classList.toggle('active', btn.getAttribute('data-section') === sectionId);
                });
            }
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
        }

        window.addEventListener('hashchange', () => {
            const nextId = String(window.location.hash || '').replace(/^#/, '');
            if (validIds.has(nextId) && nextId !== activeId) {
                selectSection(nextId, { updateHash: false });
            }
        });

        if (dockEl && items.length > 0) {
            dockEl.innerHTML = items.filter((item) => item.hidden !== true).map((item) => `
                <a class="hyt-dock-btn ${item.id === activeId ? 'active' : ''}"
                        href="#${escapeHtml(item.id)}"
                        data-section="${escapeHtml(item.id)}"
                        aria-label="${escapeHtml(item.label)}"
                        ${item.id === activeId ? 'aria-current="true"' : ''}
                        onclick="window.HYT_WORKSPACE.select('${escapeHtml(item.id)}')">
                    ${item.icon}
                    <span class="hyt-dock-label">${escapeHtml(item.label)}</span>
                    <span class="hyt-dock-tooltip">${escapeHtml(item.label)}</span>
                </a>
            `).join('') + `
                <div class="hyt-dock-online-status" aria-label="System Online">
                    <span class="hyt-online-dot"></span>
                    <span>Online</span>
                </div>
            `;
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
                // the catalogue is 6MB: hydrate it when the search field is first used, not on load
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

        window.HYT_WORKSPACE = {
            select: selectSection,
            syncUserCluster,
            compressAvatarFile,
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
            notifyMessages: true,
            /* Which account-menu rows the user has shown beside the account. Empty means the bar
               is the theme switch and the avatar, which is the default. */
            pinnedBar: []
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

        selectSection(activeId, { replace: true });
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
    if (!dock || dock.dataset.magnify === '1') return;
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
    }

    function setTip(btn) {
      buttons().forEach(function (b) { b.classList.toggle('tip-active', b === btn); });
    }

    function reset() {
      dock.classList.remove('is-magnifying');
      buttons().forEach(function (b) {
        b.style.transform = '';
        var tip = b.querySelector('.hyt-dock-tooltip');
        if (tip) { tip.style.opacity = ''; tip.style.transform = ''; }
      });
      setTip(null);
      clearTimeout(dock._tipTimer);
    }

    function clampTips() {
      var h = window.innerHeight;
      buttons().forEach(function (b) {
        var r = b.getBoundingClientRect();
        b.classList.toggle('tip-top', r.top < 56);
        b.classList.toggle('tip-bottom', r.bottom > h - 56);
      });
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

    dock.addEventListener('pointermove', function (e) {
      clampTips();
      if (e.pointerType === 'touch') return;   // touch devices tap; see below
      dock.classList.add('is-magnifying');
      if (!rest.length) measure();
      for (var i = 0; i < rest.length; i++) {
        var d = Math.abs(e.clientY - rest[i].cy);
        var t = Math.max(0, 1 - d / RANGE);
        var scale = 1 + (MAX - 1) * t * t;
        rest[i].el.style.transform = 'scale(' + scale.toFixed(3) + ')';
      }
      // the name belongs to the icon under the pointer, and to no other
      setTip(pick(e.clientY));
    });

    /* touch has no hover and no mouseleave, so a tap reveals that one name and then
       takes it away again: the timer is the release, not the pointer leaving */
    dock.addEventListener('click', function (e) {
      var btn = e.target.closest && e.target.closest('.hyt-dock-btn');
      if (!btn) return;
      if (e.pointerType === 'mouse') return;
      measure();
      setTip(btn);
      clearTimeout(dock._tipTimer);
      // the tap navigates, and the navigation would otherwise wipe the name it just chose
      dock._tapHold = Date.now();
      dock._tipTimer = setTimeout(function () { setTip(null); dock._tapHold = 0; }, 1800);
    }, { passive: true });

    /* keyboard: the focused icon is the one being named */
    dock.addEventListener('focusin', function (e) {
      var btn = e.target.closest && e.target.closest('.hyt-dock-btn');
      if (btn) setTip(btn);
    });
    dock.addEventListener('focusout', function () {
      setTimeout(function () { if (!dock.contains(document.activeElement)) setTip(null); }, 0);
    });

    dock.addEventListener('mouseleave', reset);
    dock.addEventListener('pointerleave', function (e) {
      if (e && e.pointerType === 'touch') return;   // a lifted finger is not a pointer leaving
      reset();
    });
    window.addEventListener('blur', reset);
    window.addEventListener('scroll', reset, { passive: true });
    // the navigation a tap starts must not clear the name the tap just asked for
    var tapHold = function () { return dock._tapHold && Date.now() - dock._tapHold < 1600; };
    window.addEventListener('popstate', function () { if (!tapHold()) reset(); });
    window.addEventListener('hashchange', function () { if (!tapHold()) reset(); });
    window.addEventListener('resize', function () { rest = []; });
    // the rail is re-rendered and pruned by permissions: forget the old boxes
    if (window.MutationObserver) {
      new MutationObserver(function () { rest = []; }).observe(dock, { childList: true });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
  setTimeout(wire, 600);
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
