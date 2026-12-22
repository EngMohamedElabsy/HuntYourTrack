/* The account area of the top bar: one menu, on every surface.
 *
 * The rows are the workspace bar's five - Notifications, My dashboard, Saved items, Settings,
 * Log out - in that order, with the same icons and the same class names, so a signed-in person
 * opens one menu on the public page and in the workspace instead of two menus that only look
 * alike. Every row goes where it says: the workspace rows are sections of the role's own portal
 * (#overview, #saved, #settings), and a public page sends a reader who asks for Settings to that
 * same section, because a public page has no workspace behind it.
 *
 * shared-shell.js still draws its own copy of this list in the workspace bar; moving it onto this
 * module is the follow-up that makes the menu a single source. Until then this file matches it
 * row for row, and the icon paths below are the ones that file uses.
 */
(function (window, document) {
    'use strict';

    var SESSION_KEYS = ['hyt_session_user', 'hyt_mock_user', 'hyt_user'];
    var PORTALS = { student: 'student.html', employer: 'employer.html', admin: 'admin.html', provider: 'provider.html' };
    var BADGES = { student: 'Student', employer: 'Partner', admin: 'Admin', provider: 'Provider' };

    var ICONS = {
        bell: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9|M13.73 21a2 2 0 0 1-3.46 0',
        dashboard: 'M3 10.5 12 3l9 7.5|M5 9.5V21h14V9.5',
        saved: 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z',
        settings: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z|M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
        logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4|M16 17l5-5-5-5|M21 12H9'
    };

    // The pin that marks a row as kept in the bar. Same 16px, 1.9 weight as the row icons.
    var PIN_GLYPH = 'M9 4h6l-1.2 5.4 2.7 2.6H13v6l-1 2-1-2v-6H7.5l2.7-2.6z';
    /* Every row carries a pin except the one destination the bar already carries. Saved items is a
       link to the saved list and that list is in the bar on every page, so a pin for it would be a
       second way to reach the same place - invisible on this bar, which draws nothing extra for a
       destination it already carries. Notifications, My dashboard and Settings are the three the bar
       does not carry until the user asks. */
    /* Saved is pinnable here too, and the pin acts: it shows or hides the page's own bookmark, so
       unpinning on a catalogue page removes the shortcut instead of leaving a bookmark that no pin
       could take away. */
    var PINNABLE = ['bell', 'dashboard', 'saved', 'settings'];
    var BAR_ORDER = ['bell', 'dashboard', 'saved', 'settings'];
    var ROW_LABELS = { bell: 'Notifications', dashboard: 'My dashboard', saved: 'Saved items', settings: 'Settings', logout: 'Sign out' };

    var PIN_KEY = 'hyt_ui_prefs_v1';
    function readPrefs() {
        try { return JSON.parse(window.localStorage.getItem(PIN_KEY) || '{}') || {}; } catch (e) { return {}; }
    }
    function pinnedList() {
        var list = readPrefs().pinnedBar;
        // An empty list is an explicit choice, not a request to restore the defaults.
        var keys = Array.isArray(list) ? list : ['bell', 'saved'];
        return keys.filter(function (key) { return PINNABLE.indexOf(key) >= 0; });
    }

    function pinButton(key) {
        if (PINNABLE.indexOf(key) < 0) return '';
        return '<button type="button" class="hyt-menu-pin" data-pin="' + key + '" aria-pressed="false" '
            + 'aria-label="Keep ' + esc(ROW_LABELS[key]) + ' in the top bar">'
            + icon(PIN_GLYPH) + '</button>';
    }

    function fromStore(store) {
        for (var i = 0; i < SESSION_KEYS.length; i++) {
            try {
                var raw = store.getItem(SESSION_KEYS[i]);
                if (!raw) continue;
                var u = JSON.parse(raw);
                if (u && (u.email || u.name || u.role)) return u;
            } catch (e) {}
        }
        return null;
    }

    function currentUser() {
        try { return fromStore(window.sessionStorage) || fromStore(window.localStorage); } catch (e) { return null; }
    }

    function token() {
        try {
            return window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || '';
        } catch (e) { return ''; }
    }

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
        });
    }

    // These pages live in /pages/ on every deployment; resolve it rather than assume.
    function base() {
        // The root the page worked out for itself wins: the 404 page is served at a mistyped
        // address, and its address cannot say where /pages/ is. Every other page leaves
        // HYT_SITE_ROOT unset and keeps the address rule.
        if (window.HYT_SITE_ROOT) return window.HYT_SITE_ROOT + 'pages/';
        return /\/pages\/[^/]*$/.test(window.location.pathname) ? '' : 'pages/';
    }

    function apiQuery() {
        var c = window.HYT_API_CONFIG;
        return c && c.useServer && c.baseUrl ? '?api=' + encodeURIComponent(c.baseUrl) : '';
    }

    function roleOf(user) {
        var role = String((user && user.role) || 'student').toLowerCase();
        return PORTALS[role] ? role : 'student';
    }

    function icon(paths) {
        var shapes = String(paths || '').split('|').map(function (d) {
            return d.charAt(0) === '<' ? d : '<path d="' + d + '"/>';
        }).join('');
        return '<svg class="hyt-account-menu-ico" width="16" height="16" viewBox="0 0 24 24" fill="none" '
            + 'stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" '
            + 'aria-hidden="true" focusable="false">' + shapes + '</svg>';
    }

    function signOut() {
        /* Ending the session belongs to the API layer: it ends it on the server, clears the token
           and the account object, and removes what this browser kept for the account (js/api.js,
           purgeUserState - the roadmap plan, the track it remembered, the favourites, the profile
           record with the links the student typed, the saved jobs, the threads). This menu used to
           clear four session keys itself and navigate, so all of that stayed on the machine and the
           next person on it - or the next person into the same demo seat - was reading it. The four
           keys are still cleared below, for the one page that loads this file without api.js
           (404.html). */
        if (window.HYT_API && typeof window.HYT_API.logout === 'function') {
            try { window.HYT_API.logout(); } catch (e) { /* the keys below still go */ }
        }
        try {
            ['hyt_token', 'hyt_mock_user', 'hyt_session_user', 'hyt_user'].forEach(function (k) {
                window.sessionStorage.removeItem(k);
                window.localStorage.removeItem(k);
            });
        } catch (e) {}
        if (window.HYT_NAV && window.HYT_NAV.go) window.HYT_NAV.go(base() + 'auth.html' + apiQuery());
        else window.location.href = base() + 'auth.html' + apiQuery(); /* 404.html loads this file without api-config.js: HYT_NAV.go(base() + 'auth.html' + apiQuery()) is not an option there and there is no server base to preserve */
    }

    /* data-row-label is the row's own name, kept on the row so a seat whose destination is called
       something else (a provider's "My page" rather than "My dashboard") is not renamed by the
       pin painter below, which otherwise writes the shared label back over it. */
    function linkRow(key, label, href, danger) {
        return '<div class="hyt-account-menu-row" data-menu-key="' + key + '" data-row-label="' + esc(label) + '">'
            + '<a class="hyt-account-menu-item' + (danger ? ' hyt-account-menu-out' : '') + '" role="menuitem" href="'
            + href + '">' + icon(ICONS[key]) + '<span>' + esc(label) + '</span></a>'
            + pinButton(key) + '</div>';
    }

    function buttonRow(key, label, danger) {
        return '<div class="hyt-account-menu-row" data-menu-key="' + key + '">'
            + '<button type="button" class="hyt-account-menu-item' + (danger ? ' hyt-account-menu-out' : '')
            + '" role="menuitem">' + icon(ICONS[key]) + '<span>' + esc(label) + '</span></button>'
            + pinButton(key) + '</div>';
    }

    function menuHtml(role, portal) {
        var savedHref = role === 'student' ? portal + '#saved' : base() + 'courses.html';
        /* A provider seat has one page, and this menu links to it and to nothing that page does not
           have: a "Saved items" row would open the student dashboard, which a provider account is
           not allowed to read, and a settings row would open a section provider.html does not
           carry. Notifications and Sign out are the same two rows every seat has. */
        if (role === 'provider') {
            return '<div class="hyt-account-menu" data-hyt-account-menu="1" role="menu" aria-label="Account" hidden>'
                + buttonRow('bell', 'Notifications', false)
                + linkRow('dashboard', 'My page', portal, false)
                + buttonRow('logout', 'Sign out', true)
                + '</div>';
        }
        return '<div class="hyt-account-menu" data-hyt-account-menu="1" role="menu" aria-label="Account" hidden>'
            + buttonRow('bell', 'Notifications', false)
            + linkRow('dashboard', 'My dashboard', portal + '#overview', false)
            + linkRow('saved', 'Saved items', savedHref, false)
            + linkRow('settings', 'Settings', portal + '#settings', false)
            + buttonRow('logout', 'Sign out', true)
            + '</div>';
    }

    /* The chip is the account's name, and only its name. It used to carry the role it signs in as
       - STUDENT, EMPLOYER, ADMIN - in a second pill, and the stylesheet hid the name to make room
       for it, so the bar said STUDENT where the person's name belongs. He decided against the mark
       on the workspace bar too (js/shared-shell.js), and the two bars have to agree. */
    function chipHtml(user, role) {
        var full = user.name || user.email || BADGES[role];
        var short = user.name ? String(user.name).split(' ')[0] : String(user.email || '').split('@')[0];
        var avatar = esc(String(full).trim().charAt(0).toUpperCase() || 'U');
        try {
            var saved = user.avatarUrl || (user.email && window.localStorage.getItem('hyt_avatar_' + String(user.email).toLowerCase()));
            if (saved && !(window.HYT_TOPBAR && window.HYT_TOPBAR.paintAvatar)) avatar = '<img src="' + esc(saved) + '" alt="' + esc(short) + '" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">';
        } catch (e) {}
        return '<button type="button" class="nav-user-pill hyt-account-chip" id="hyt-account-chip" '
            + 'aria-haspopup="menu" aria-expanded="false" aria-label="Account menu" title="Account menu">'
            + '<span class="user-avatar-circle">' + avatar + '</span>'
            + '<span class="user-name-text">' + esc(short) + '</span>'
            + '<span class="dropdown-caret" aria-hidden="true">&#9662;</span>'
            + '</button>';
    }

    /* The bookmark in the content pages' bar is drawn by each page's own markup, and every one of
       them hardcodes the student page. An employer or an admin pressing it was sent to a page their
       role is refused at and landed back on the sign-in form, which reads as "it asks me to sign in
       while I am signed in". The destination is the signed-in role's own, and a role with no saved
       section gets the catalogue, which is where saving happens. */
    function fixSavedLink(role) {
        /* The destination is relative to the page that draws it, and this bar is drawn at two
           depths: the content pages live in /pages/, where a bare filename is right, and the home
           page is the site root, where the same bare filename resolved to /HuntYourTrack/student.html
           and 404'd - a dead bookmark in the top bar of the one page every visitor starts on.
           base() is the one place that knows the depth (it also honours HYT_SITE_ROOT on the 404
           page), so the link is built from it instead of from a filename that is only correct one
           directory down. shared-shell.js builds the same row the same way. */
        var href = base() + (role === 'student' || !role ? 'student.html#saved' : 'courses.html');
        var links = document.querySelectorAll('a[data-saved-link], #hyt-ws-bookmarks-btn');
        for (var i = 0; i < links.length; i++) {
            if (links[i].getAttribute('href') !== href) links[i].setAttribute('href', href);
        }
    }

    /* The id the audits and the older code look for follows the menu that is actually open. A page
       that draws two bars (index.html draws one at each width) has two menus, and the one behind
       the other bar is not the one anybody means when they ask for the account menu by id. */
    function claimMenuId(menu) {
        if (!menu || menu.id === 'hyt-account-menu') return;
        var current = document.getElementById('hyt-account-menu');
        if (current && current !== menu) current.removeAttribute('id');
        menu.id = 'hyt-account-menu';
    }

    /* The chip and the menu are drawn again on every mount, so their handlers belong to those
       elements and are attached on every mount. Only the document-level listeners are attached
       once per host, and they look the host's current menu up when they run rather than closing
       over the one this call saw. Returning early here on a second mount - which is what this
       function used to do - left the freshly drawn chip and menu with no handlers at all: a chip
       that opens nothing, on a page that had just learned who was signed in. */
    function bind(host, portal) {
        var chip = host.querySelector('.hyt-account-chip');
        var menu = host.querySelector('.hyt-account-menu');
        if (!chip || !menu) return;

        function unreadCount() {
            try {
                var api = window.HYT_NOTIFICATIONS;
                if (!api || typeof api.getForCurrentUser !== 'function') return 0;
                /* the same number the panel's header prints: unread among the entries it lists */
                if (typeof api.unreadVisible === 'function') return api.unreadVisible();
                return api.getForCurrentUser().filter(function (n) { return !n.read; }).length;
            } catch (e) { return 0; }
        }
        // ── Bar pins ────────────────────────────────────────────────────────────
        // The bar is the theme switch and the account chip. A menu row can be kept in the bar
        // instead of only living here: the same control, the same store, a different key. The
        // choice lives in hyt_ui_prefs_v1.pinnedBar, which is the key the workspace bar's own
        // pins already read, so it survives a reload the way a pinned accent does.
        function isPinned(key) { return pinnedList().indexOf(key) >= 0; }
        function paintRows() {
            var pinned = pinnedList();
            for (var i = 0; i < PINNABLE.length; i++) {
                var key = PINNABLE[i];
                var label = menu.querySelector('[data-menu-key="' + key + '"] .hyt-account-menu-item span');
                if (!label) continue;
                var row = menu.querySelector('[data-menu-key="' + key + '"]');
                var text = (row && row.getAttribute('data-row-label')) || ROW_LABELS[key];
                if (key === 'bell') {
                    var n = unreadCount();
                    if (n > 0) text += ' (' + n + ')';
                }
                // Pinned is a property, not part of the row's name: the pin control carries it - a
                // filled pin on a tinted seat, plus its own aria-label - and a label that changes
                // with state made one row read as a different kind of thing from the other four.
                label.textContent = text;
            }
        }
        function paintPins() {
            var pinned = pinnedList();
            var buttons = menu.querySelectorAll('.hyt-menu-pin');
            for (var i = 0; i < buttons.length; i++) {
                var key = buttons[i].getAttribute('data-pin');
                var on = pinned.indexOf(key) >= 0;
                buttons[i].setAttribute('aria-pressed', on ? 'true' : 'false');
                /* The row's own printed label, then the sentence, as the workspace bar's menu does. */
                buttons[i].setAttribute('aria-label', on
                    ? ROW_LABELS[key] + ': this shortcut is in the top bar. Press to take it out.'
                    : 'Keep ' + ROW_LABELS[key] + ' in the top bar.');
                buttons[i].title = on ? 'Kept in the bar' : 'Keep in the bar';
            }
            paintRows();
        }
        function applyPinsToBar() {
            var bar = document.querySelector('.landing-nav');
            if (!bar) return;
            ensureBell(bar);
            var pinned = pinnedList();
            /* Every pinned row is drawn, in the same order as the workspace bar, so the bar on a
               catalogue page and the bar on the home page show the same thing. It used to draw
               only the first pinned row in BAR_ORDER and leave the rest in the menu, which meant a
               second pin looked as if it had not taken - and it made this bar disagree with the
               workspace bar about what was pinned. */
            /* One control per destination. These pages ship their own Saved shortcut in the bar, so a
               pin for Saved used to draw a second bookmark beside it - the same destination twice,
               which read as the bar not knowing what was pinned and as the pin failing to unpin,
               because unpinning removed one copy and left the other. The rule is on the
               destination: a key the bar already carries is not drawn again. Only a control that is
               actually on screen counts, so on a narrow bar that hides the shortcut the pin still
               appears. */
            /* The page's own bookmark IS this bar's Saved control, so the pin shows and hides it
               rather than drawing a second one beside it. That is the same rule the workspace bar
               keeps: one destination, one control, and the pin decides whether it is there. */
            var savedPinned = pinned.indexOf('saved') >= 0;
            Array.prototype.forEach.call(bar.querySelectorAll('a[data-bar-key="saved"], a[data-saved-link]'), function (el) {
                el.style.display = savedPinned ? '' : 'none';
            });
            var shown = BAR_ORDER.filter(function (k) {
                return k !== 'saved' && pinned.indexOf(k) >= 0;
            });
            /* The bell is drawn by its own wrap, never by the pin slot, so it is not a bar pin for
               the purpose of where the slot goes. */
            var slotKeys = shown.filter(function (k) { return k !== 'bell'; });
            var first = slotKeys.length ? slotKeys[0] : null;
            var wrap = bar.querySelector('.hyt-notif-wrap');
            /* The bell is drawn by ensureBell, once, and never by the pin slot. Its membership is
               the pin list, so unpinning takes it out of the bar and pinning puts it back. */
            if (wrap) {
                var bellPinned = pinned.indexOf('bell') >= 0;
                wrap.classList.toggle('is-pinned', bellPinned);
                wrap.style.display = bellPinned ? 'inline-flex' : 'none';
            }
            bar.classList.toggle('has-bar-pin', !!first);
            var slot = bar.querySelector('.hyt-bar-pin-slot');
            if (!slot) {
                slot = document.createElement('span');
                slot.className = 'hyt-bar-pin-slot';
                var host = wrap ? wrap.parentNode : bar.querySelector('.nav-auth-actions');
                if (!host) return;
                host.insertBefore(slot, host.firstChild);
            }
            slot.innerHTML = '';
            shown.forEach(function (key) {
                if (key === 'bell') return; /* the bell has its own wrap in this bar */
                var btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'nav-util-btn nav-icon-only-btn hyt-bar-pin-btn';
                btn.setAttribute('data-bar-key', key);
                btn.setAttribute('aria-label', ROW_LABELS[key]);
                btn.title = ROW_LABELS[key];
                btn.innerHTML = icon(ICONS[key]);
                btn.addEventListener('click', function () {
                    var section = key === 'saved' ? 'saved' : (key === 'dashboard' ? 'overview' : 'settings');
                    if (window.HYT_WORKSPACE && window.HYT_WORKSPACE.select && document.getElementById(section)) {
                        window.HYT_WORKSPACE.select(section);
                        return;
                    }
                    if (window.HYT_NAV && window.HYT_NAV.go) window.HYT_NAV.go(portal + '#' + section);
                });
                slot.appendChild(btn);
            });
        }
        function setPinned(key, on) {
            var list = pinnedList().filter(function (k) { return k !== key; });
            if (on) list.push(key);
            var prefs = readPrefs();
            prefs.pinnedBar = list;
            try { window.localStorage.setItem(PIN_KEY, JSON.stringify(prefs)); } catch (e) {}
            applyPinsToBar();
            paintPins();
        }
        var pinButtons = menu.querySelectorAll('.hyt-menu-pin');
        for (var pb = 0; pb < pinButtons.length; pb++) {
            (function (btn) {
                btn.addEventListener('click', function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    var key = btn.getAttribute('data-pin');
                    setPinned(key, !isPinned(key));
                });
            })(pinButtons[pb]);
        }
        paintPins();
        applyPinsToBar();

        /* The menu opens with a transition instead of appearing between two frames: the class is
           added after the panel is in the layout, so the animation has something to start from,
           and the exit holds the panel for the length of the closing animation before [hidden]
           takes it out of the layout. Without the hold, hiding first cut the exit at frame one and
           the menu vanished exactly as it used to. */
        var CLOSE_MS = 130;
        var closeTimer = 0;
        function open() {
            claimMenuId(menu);
            clearTimeout(closeTimer);
            menu.hidden = false;
            menu.classList.remove('is-closing');
            paintRows();
            menu.classList.remove('is-opening');
            /* a frame between "in the layout" and "animate", or the animation is already over */
            requestAnimationFrame(function () { menu.classList.add('is-opening'); });
            chip.setAttribute('aria-expanded', 'true');
            var first = menu.querySelector('.hyt-account-menu-item');
            if (first) first.focus();
        }
        function close(returnFocus) {
            if (menu.hidden) return;
            chip.setAttribute('aria-expanded', 'false');
            if (returnFocus) chip.focus();
            var still = window.HYT_MOTION && typeof window.HYT_MOTION.reduced === 'function'
                ? window.HYT_MOTION.reduced()
                : Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
            menu.classList.remove('is-opening');
            if (still) { menu.hidden = true; return; }
            menu.classList.add('is-closing');
            clearTimeout(closeTimer);
            closeTimer = setTimeout(function () {
                menu.hidden = true;
                menu.classList.remove('is-closing');
            }, CLOSE_MS);
        }

        chip.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            if (menu.hidden) open(); else close(true);
        });
        /* The rows are a menu, so the arrow keys are the way through them. Before this the menu
           opened with focus on the first row and Tab was the only way down: the rows are buttons,
           so Tab does reach them, but it leaves the menu at the last one and a keyboard reader has
           no Home, End or arrow behaviour to expect from role="menu". */
        menu.addEventListener('keydown', function (e) {
            var rows = Array.prototype.slice.call(menu.querySelectorAll('.hyt-account-menu-item'));
            var at = rows.indexOf(document.activeElement);
            if (e.key === 'ArrowDown') { e.preventDefault(); rows[(at + 1 + rows.length) % rows.length].focus(); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); rows[(at - 1 + rows.length) % rows.length].focus(); }
            else if (e.key === 'Home') { e.preventDefault(); rows[0].focus(); }
            else if (e.key === 'End') { e.preventDefault(); rows[rows.length - 1].focus(); }
            else if (e.key === 'Escape' || e.key === 'Esc') {
                /* Escape belongs to the open menu and goes back to the control that opened it.
                   The document-level listener below closes every menu on Escape; without stopping
                   it here the panel was hidden by that path, focus fell to the body, and a keyboard
                   reader lost their place on the page. */
                e.preventDefault();
                e.stopPropagation();
                close(true);
            }
            else if (e.key === 'Tab') { close(false); }
        });

        if (host.getAttribute('data-bound') !== '1') {
            host.setAttribute('data-bound', '1');
            document.addEventListener('click', function (e) {
                if (!host.contains(e.target)) closeHost(host);
            });
            document.addEventListener('keydown', function (e) {
                if (e.key === 'Escape' || e.key === 'Esc') closeHost(host);
            });
        }

        var bell = menu.querySelector('[data-menu-key="bell"] .hyt-account-menu-item');
        if (bell) bell.addEventListener('click', function () {
            close(false);
            var barBell = document.querySelector('.hyt-notif-bell-btn');
            // The bell panel lives in the bar. A page whose bar has no bell (the content pages
            // draw a chip and nothing else) opens the workspace, where the bell is.
            if (barBell) barBell.click();
            else if (window.HYT_NAV && window.HYT_NAV.go) window.HYT_NAV.go(portal + '#overview');
            else window.location.href = portal + '#overview'; /* 404.html loads this file without api-config.js: HYT_NAV.go(portal + '#overview') is not an option there and there is no server base to preserve */
        });

        var out = menu.querySelector('[data-menu-key="logout"] .hyt-account-menu-item');
        if (out) out.addEventListener('click', function () {
            close(false);
            signOut();
        });
    }

    /* Mount the account area into a host element. Signed out, the host gets the Sign In chip the
     * bar already showed; signed in, it gets the chip and the menu. Safe to call again after the
     * session changes: it re-renders and binds once. */
    function mount(host, opts) {
        if (!host) return null;
        host.classList.add('hyt-account-mount');
        // A page that already verified the session (index.html asks the API) hands the user in,
        // so the menu and the bar cannot disagree about who is signed in.
        var user = (opts && opts.user) || currentUser();
        if (!user || (!(opts && opts.user) && !token())) {
            host.innerHTML = '<a href="' + base() + 'auth.html' + apiQuery() + '" class="btn btn-primary nav-auth-btn" data-i18n="navUnifiedAuth">Sign In</a>';
            return null;
        }
        var role = roleOf(user);
        /* The provider's own page is addressed by the provider the account is bound to, so the
           menu cannot send it to an address that names somebody else. */
        var portal = base() + PORTALS[role]
            + (role === 'provider' && user.providerSlug ? '?id=' + encodeURIComponent(user.providerSlug) : '');
        fixSavedLink(role);
        host.innerHTML = chipHtml(user, role) + menuHtml(role, portal);
        if (window.HYT_TOPBAR && window.HYT_TOPBAR.paintAvatar) {
            window.HYT_TOPBAR.paintAvatar(host.querySelector('.user-avatar-circle'), user.avatarUrl,
                user.name || user.email || BADGES[role]);
        }
        /* One menu per page carries the id older code and the audits look for. The first menu drawn
           on a page takes it; a page that draws two bars keeps the second on its class and its
           data-hyt-account-menu mark, so a lookup by id can never land on the menu that is hidden
           behind the other bar. */
        if (!document.getElementById('hyt-account-menu')) host.querySelector('.hyt-account-menu').id = 'hyt-account-menu';
        bind(host, portal);
        return host;
    }

    /* Rail labels is one stored preference (hyt_dock_labels), and the settings row writes it for
     * the rail. The top bar reveals its own names on hover by the same rule, so it reads the same
     * key and marks the document; screens.css keys the reveal off that mark, which is what makes
     * one switch govern both places instead of only the rail. */
    function applyRailLabels() {
        var on = true;
        try { on = window.localStorage.getItem('hyt_dock_labels') !== '0'; } catch (e) {}
        if (document.documentElement) document.documentElement.classList.toggle('hyt-dock-labels-off', !on);
        if (document.body) document.body.classList.toggle('hyt-dock-labels-off', !on);
    }
    applyRailLabels();
    window.addEventListener('storage', function (e) {
        if (!e.key || e.key === 'hyt_dock_labels') applyRailLabels();
    });

    /* One optical size for every nav mark, on both bars.
     *
     * The six marks are drawn in a 24-unit grid, but the artwork does not fill it: measured on the
     * served page, Home is 18x19 units, Courses 16x20, Internships 20x15, Jobs 18x18, Roadmap 18x16
     * and Providers 12x20. Rendered at one box size they came out between 13.5 and 15 pixels of ink
     * with the stroke falling with the scale, which is why the row read as uneven. So each mark is
     * measured and fitted instead of being trusted to fill its viewBox: the longest side of the
     * drawing renders at 19px, the stroke at 2.00px, and the drawing is centered in a 24px box. Both
     * bars run this - the shared bar's marks and the content pages' .nav-ico - so the two surfaces
     * cannot drift apart again, and the rule lives in one place rather than in 12 files of markup.
     */
    var ICON_INK = 19, ICON_BOX = 24, ICON_STROKE = 2;
    /* Keep the artwork's optical fit without changing the row's CSS-owned box. */
    function fitTarget(svg) {
        var box = parseFloat(window.getComputedStyle(svg).width);
        return { ink: ICON_INK, box: box > 0 ? box : ICON_BOX, floor: 17 };
    }

    function fitNavIcon(svg) {
        if (!svg || svg.getAttribute('data-hyt-fit') === '1') return;
        var bb;
        try { bb = svg.getBBox(); } catch (e) { return; }
        var target = fitTarget(svg);
        var longest = Math.max(bb.width, bb.height);
        if (!(longest > 1)) return;                 // hidden or not laid out yet
        var perUnit = target.ink / longest;         // screen px per drawing unit
        /* A floor on the shorter side keeps the wide, flat internship mark legible. */
        var shorter = Math.min(bb.width, bb.height) * perUnit;
        if (shorter < target.floor && Math.min(bb.width, bb.height) > 1) {
            perUnit = Math.min(target.floor / Math.min(bb.width, bb.height), target.box / longest);
        }
        var side = target.box / perUnit;            // that many units fill the box
        var cx = bb.x + bb.width / 2, cy = bb.y + bb.height / 2;
        var r = function (n) { return Math.round(n * 1000) / 1000; };
        svg.setAttribute('viewBox', [r(cx - side / 2), r(cy - side / 2), r(side), r(side)].join(' '));
        svg.setAttribute('stroke-width', r(ICON_STROKE / perUnit));
        svg.style.strokeWidth = r(ICON_STROKE / perUnit) + 'px';
        svg.setAttribute('data-hyt-fit', '1');
    }

/* The notification control is a permanent member of the bar, not a control that appears
   when something happens. Below 768 the sheet hides .hyt-notif-wrap unless it carries an
   unread or a pin, so the row is set visible inline here; the content pages never had the
   wrap at all, so it is built here from the same markup the workspace bar uses. */
var BELL_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>';
function ensureBell(bar) {
    if (!bar) return;
    var wrap = bar.querySelector('.hyt-notif-wrap');
    if (!wrap) {
        var host = bar.querySelector('.nav-auth-actions') || bar.querySelector('#nav-auth-actions') ||
            bar.querySelector('#subpage-auth-actions') || bar.querySelector('.nav-cta-group');
        if (!host) return;
        wrap = document.createElement('div');
        wrap.className = 'hyt-notif-wrap';
        wrap.style.position = 'relative';
        wrap.innerHTML = '<button type="button" class="nav-util-btn nav-icon-only-btn hyt-notif-bell-btn" aria-label="Notifications" title="Notifications">' +
            BELL_SVG + '<span class="hyt-notif-badge" style="display:none;">0</span></button><div class="hyt-notif-dropdown" hidden></div>';
        host.insertBefore(wrap, host.firstChild);
    }
    var btn = wrap.querySelector('.hyt-notif-bell-btn');
    /* A bar drawn by shared-shell.js already carries an inline onclick that calls the same
       toggle; wiring this listener as well ran it twice per click, so the panel opened and
       closed again and the bell looked dead (index.html at 375). Bind only a bell that has
       no handler of its own. */
    if (btn && !btn.getAttribute('data-hyt-bell-wired') && !btn.getAttribute('onclick')) {
        btn.setAttribute('data-hyt-bell-wired', '1');
        btn.addEventListener('click', function () {
            if (window.HYT_NOTIFICATIONS && window.HYT_NOTIFICATIONS.toggleDropdown) {
                window.HYT_NOTIFICATIONS.toggleDropdown(btn);
                return;
            }
            /* This page loads no notifications module (cv-match.html, profile.html), so the
               click used to do nothing at all. It now goes where the account menu's own
               Notifications row goes: the workspace, where the bell has its panel. */
            var chipEl = document.getElementById('hyt-ws-profile-chip');
            /* The chip is an anchor only for a guest; on a signed-in page it is a button with no
               href, so the default below is the path a signed-in student actually takes. A wrong
               destination is worse than a generic one, so this does not guess a role. */
            var dest = (chipEl && chipEl.getAttribute('href')) || (base() + 'student.html#overview');
            /* Through the helper, because it is the only place a page should assign location: it
               carries the API base with it. Every page that loads this file loads js/api-config.js,
               so the helper is there; there is deliberately no second path that navigates without
               it, which is the shape navigation-api-base.test.js exists to catch. */
            window.HYT_NAV.go(dest);
        });
    }
    var pinned = pinnedList().indexOf('bell') >= 0;
    wrap.classList.toggle('is-pinned', pinned);
    wrap.style.display = pinned ? 'inline-flex' : 'none';
}

    function fitNavIcons(root) {
        var marks = (root || document).querySelectorAll('.hyt-ws-nav-links a > svg, .landing-nav .nav-link > svg, .mobile-bottom-nav .mobile-bottom-link > svg, #hyt-mnav-bar .mnav-tab > svg');
        for (var i = 0; i < marks.length; i++) fitNavIcon(marks[i]);
    }
    /* shared-shell.js calls this after it draws the bar, because the bar's marks are markup that
       did not exist when this file first ran. */
    window.HYT_NAV_FIT = { fit: fitNavIcons, one: fitNavIcon };
    fitNavIcons();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { fitNavIcons(); });
    window.addEventListener('load', function () { fitNavIcons(); });

    /* Close whatever menu this host is drawing now. The document-level listeners are attached once
       per host, and a host whose account area was drawn again has a different menu than the one
       they were attached beside. */
    function closeHost(host) {
        var menu = host.querySelector('.hyt-account-menu');
        if (!menu || menu.hidden) return;
        menu.hidden = true;
        var chip = host.querySelector('.hyt-account-chip');
        if (chip) chip.setAttribute('aria-expanded', 'false');
    }

    /* A bar drawn before the session existed, or restored from the back/forward cache after a
       sign-in on another page, is a bar that says "Sign in" to someone who is signed in. Both are
       the same fix: draw the account area again from the session the browser holds. */
    function refreshMounted() {
        var hosts = document.querySelectorAll('.hyt-account-mount');
        for (var i = 0; i < hosts.length; i++) mount(hosts[i], {});
    }
    window.addEventListener('pageshow', function (e) { if (e.persisted) refreshMounted(); });
    window.addEventListener('storage', function (e) {
        if (!e.key || /^hyt_(token|mock_user|session_user|user)$/.test(e.key)) refreshMounted();
    });

    window.HYT_TOPBAR_ACCOUNT = { mount: mount, signOut: signOut, currentUser: currentUser, ensureBell: ensureBell, refresh: refreshMounted };
    /* the content pages draw their bar from their own markup and never reach the account mount,
       so the notification control is put in place here on a first load as well */
    function ensureBarBellNow() {
        var bar = document.querySelector('.landing-nav');
        if (!bar) return;
        var signedIn = false;
        try { signedIn = !!sessionStorage.getItem('hyt_token'); } catch (e) {}
        if (signedIn) ensureBell(bar);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensureBarBellNow);
    else ensureBarBellNow();
    window.addEventListener('load', ensureBarBellNow);

    /* The one name and the one count, for the bar these pages draw. shared-shell.js owns the same
       two functions for the workspace bar; they are defined per bar because a page loads one bar or
       the other, and a second definition would be the very drift this is here to stop. */
    if (!window.hytSavedLabel) {
        window.hytSavedLabel = function (count) {
            var n = Number(count);
            return n > 0 ? 'Saved items (' + n + ')' : 'Saved items';
        };
    }
    if (!window.hytSetSavedLabels) {
        window.hytSetSavedLabels = function (count) {
            var label = window.hytSavedLabel(count);
            Array.prototype.forEach.call(document.querySelectorAll('a[data-saved-link], #hyt-ws-bookmarks-btn'), function (el) {
                el.setAttribute('aria-label', label);
                el.title = label;
            });
            Array.prototype.forEach.call(document.querySelectorAll('[data-saved-label]'), function (el) {
                el.textContent = label;
            });
        };
    }
    /* The count is read from the account once this page has a session, so the catalogue's bookmark
       says "Saved items (6)" like the dashboard's does. Without a session it keeps the name and no
       number: a page that has not read the account must not claim zero. */
    function syncSavedCount() {
        var api = window.HYT_SERVER;
        if (!api || typeof api.on !== 'function' || !api.on() || !api.saves || typeof api.saves.list !== 'function') return;
        Promise.resolve(api.saves.list()).then(function (rows) {
            if (Array.isArray(rows)) window.hytSetSavedLabels(rows.length);
        }).catch(function () {});
    }
    ['hyt:serverSaveOk', 'hyt:serverSaveFailed', 'hyt:favoritesChanged'].forEach(function (name) {
        window.addEventListener(name, function () { syncSavedCount(); });
    });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(syncSavedCount, 900); });
    else setTimeout(syncSavedCount, 900);
    window.addEventListener('load', function () { setTimeout(syncSavedCount, 600); });

    /* The footer's last link in "Your workspace" is the page's only session-aware line, and it was
       not session-aware: a signed-in reader was offered "Sign in or create an account", which is an
       invitation to do the thing they have already done. The label follows the session now. Signed
       out it keeps the invitation and goes to auth.html; signed in it names the reader's own
       workspace and goes there, so the link is never an instruction to sign in again. It is
       relabelled, not removed: the footer still offers a way in to anyone who has not signed in. */
    function syncFooterAuthLink() {
        var link = document.querySelector('[data-i18n="footerAuthLink"]');
        if (!link) return;
        var user = currentUser();
        var signedIn = !!(user || token());
        if (!signedIn) {
            link.setAttribute('href', base() + 'auth.html');
            return;
        }
        /* The token carries no role of its own - its payload is a jti and two dates - so the role
           comes from the session the auth layer verified (HYT_SESSION) or from the user object it
           stored. If neither has arrived yet the label is set and the doorways are left alone:
           dropping one would guess which workspace this reader owns. */
        var sess = window.HYT_SESSION || null;
        var role = String((sess && sess.role) || (user && user.role) || '').toLowerCase();
        var target = role === 'employer' ? 'employer.html'
            : role === 'provider' ? 'provider-settings.html'
            : role === 'admin' ? 'admin.html'
            : 'student.html';
        link.setAttribute('href', base() + target);
        link.setAttribute('data-i18n', 'footerWorkspaceLink');
        link.textContent = 'Your workspace';
        /* The doorway for the reader's own role now says the same thing as the link above it and
           goes to the same page: "Student workspace" and "Your workspace" side by side, both to
           student.html. The generic doorway is the one that goes, because the reader's own link is
           the one that is true for them; the other role's doorway stays, since that is a page they
           are not on. The doorway is removed from this signed-in rendering only - signed out, the
           column still lists both. */
        var doorway = role === 'student' ? '[data-i18n="footerStudentHubLink"]'
            : role === 'employer' ? 'a[href$="employer.html"]:not([data-i18n])'
            : null;
        if (doorway) {
            var a = document.querySelector('footer ' + doorway);
            var li = a && a.closest('li');
            if (li && li.parentNode) li.parentNode.removeChild(li);
        }
    }
    /* A page that draws its own line to the saved list needs the same answer the bar's bookmark
       gets, and on a public page the bar is the page's own static nav - so the answer comes from
       the session this file already reads. The details page wrote "View saved favorites & progress"
       pointing at student.html#saved, and an employer who pressed it was sent to the student
       dashboard, which answered that the page is for a student: a dead end that told the person
       they were in the wrong place when the product was. A seat with no saved section to open gets
       the catalogue, which is where saving happens, and the label follows the destination because
       there is no progress for that seat to view. A visitor with no session keeps the student
       destination, which is where a sign-in will bring them back to. */
    function syncSavedProgressLink() {
        var link = document.querySelector('[data-saved-progress-link]');
        if (!link) return;
        var sess = window.HYT_SESSION || null;
        var user = currentUser();
        var role = String((sess && sess.role) || (user && user.role) || '').toLowerCase();
        if (!role || role === 'student') return;
        link.setAttribute('href', 'courses.html');
        link.textContent = 'View saved items';
    }
    function bootFooterAuthLink() {
        /* The line this re-points is drawn by the page's own renderer, which can be later than this
           file - the details page builds its aside after the record arrives - so it is asked again
           once the page has settled, the same way the footer label is. */
        syncSavedProgressLink();
        syncFooterAuthLink();
        setTimeout(syncSavedProgressLink, 1200);
        window.addEventListener('load', function () { setTimeout(syncSavedProgressLink, 600); });
        /* The session is settled by the auth layer after this file parses, so the label is set once
           now and once when the session announces itself. */
        ['hyt:sessionReady', 'hyt:sessionChanged', 'hyt:authChanged'].forEach(function (name) {
            window.addEventListener(name, syncFooterAuthLink);
        });
        setTimeout(syncFooterAuthLink, 900);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootFooterAuthLink);
    else bootFooterAuthLink();

    var auto = document.querySelector('[data-hyt-account-auto]');
    if (auto) {
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { mount(auto); });
        else mount(auto);
    }
})(window, document);
