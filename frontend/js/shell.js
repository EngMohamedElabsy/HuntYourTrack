/**
 * HuntYourTrack — Single-Source-of-Truth Shared Workspace Shell (DRY)
 * Renders the unified hover-reveal H logo, topbar navigation, search (Ctrl+K),
 * bookmarks shortcut, theme toggle, user cluster, and floating icon-only side dock
 * identically across student.html, employer.html, and admin.html.
 */
(function (window, document) {
    'use strict';

    function escapeHtml(s) {
        return String(s || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // The same six marks the public header draws, so a signed-in topbar reads like the signed-out
    // one instead of dropping to bare words. Paths are the ones index.html uses.
    function wsNavIcon(paths) {
        const shapes = String(paths || '').split('|').map((d) => (d.charAt(0) === '<' ? d : '<path d="' + d + '"/>')).join('');
        return '<svg class="hyt-ws-nav-ico" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + shapes + '</svg>';
    }

    // Line icons for the account menu. Same stroke weight as the workspace nav icons so the
    // menu reads as part of the bar rather than a separate widget.
    function menuIcon(paths) {
        const shapes = String(paths || '').split('|').map((d) => (d.charAt(0) === '<' ? d : '<path d="' + d + '"/>')).join('');
        return '<svg class="hyt-account-menu-ico" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + shapes + '</svg>';
    }

    /* Where the site root is, from the page's own address. The bar is drawn at two depths -
       /index.html and /pages/*.html - and the mark it draws is one file at the root. A prefix
       passed in by the caller is one more thing that can be wrong (the public page passed '' and
       still rendered ../assets, which 404s from the home page); the document always knows its own
       directory, so the prefix is derived here and the caller does not have to be trusted. */
    function assetBase() {
        try {
            return /\/pages\/[^/]*$/.test(window.location.pathname) ? '../' : '';
        } catch (e) { return ''; }
    }

    /* Whether this browser holds an account, read from the same keys api.js writes and guard.js
       clears. Read here rather than asked for, because the bar is drawn before any account call
       answers, and a bar that waits for one is a bar that draws the wrong thing first. */
    function sessionUser() {
        var keys = ['hyt_mock_user', 'hyt_session_user', 'hyt_user'];
        var stores = [];
        try { if (window.sessionStorage) stores.push(window.sessionStorage); } catch (e) {}
        try { if (window.localStorage) stores.push(window.localStorage); } catch (e) {}
        for (var i = 0; i < stores.length; i++) {
            for (var j = 0; j < keys.length; j++) {
                var raw = null;
                try { raw = stores[i].getItem(keys[j]); } catch (e) { raw = null; }
                if (!raw) continue;
                var parsed = null;
                try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
                if (parsed && (parsed.id || parsed.email)) return parsed;
            }
        }
        return null;
    }

    function renderBrandLogo(roleLabel, homeHref, assetPrefix, publicMode) {
        return `
            <div class="hyt-ws-brand-group">
                <a href="${homeHref}" class="brand-wrapper" aria-label="HuntYourTrack Home">
                    <span class="brand-mark">
                        <img src="${assetPrefix}assets/favicon.svg?v=2" alt="HuntYourTrack" width="24" height="24" style="display:block;object-fit:contain;">
                    </span>
                    <span class="brand-title"><span class="brand-word-hunt">Hunt</span><span class="brand-word-your">Your</span><span class="brand-word-track">Track</span></span>
                </a>
            </div>
        `;
    }

    /* One bar for every page. A workspace page lives one directory down and reaches the site root
       with ../; the public page is the site root and reaches the workspace pages through pages/.
       Those path prefixes are the only difference, so they are arguments rather than a second copy
       of this markup. opts.public also drops the account menu: its rows are workspace sections
       (#overview, #settings) that do not exist on the landing page, so on the public page the same
       chip is a link to the portal when signed in and to the sign-in page when signed out. */
    function renderTopbar(role, roleLabel, opts) {
        opts = opts || {};
        const homeHref = opts.homeHref || '../index.html';
        const navPrefix = opts.navPrefix || '';
        /* A caller may point the bar at another root; otherwise the document's own depth decides. */
        const assetPrefix = (typeof opts.assetPrefix === 'string' && opts.assetPrefix) ? opts.assetPrefix : assetBase();
        const publicMode = !!opts.public;
        const roadmapsHref = navPrefix + 'roadmap.html';
        /* Where the bookmark goes depends on who is signed in. It was hardcoded to the student
           page, so an employer pressing it was sent to a page its role is refused at and landed
           back on the sign-in form - which reads as "it asks me to sign in while I am signed in".
           A role with no saved section of its own gets the catalogue, which is where saving
           happens, and the account menu's own row already worked that way. */
        const sessionRoleForSaved = (function () {
            try { return String((JSON.parse(localStorage.getItem('hyt_session_user') || '{}') || {}).role || '').toLowerCase(); } catch (e) { return ''; }
        })();
        const savedRole = sessionRoleForSaved || String(role || '').toLowerCase();
        const savedHref = publicMode
            ? (savedRole === 'student' ? navPrefix + 'student.html#saved' : navPrefix + 'courses.html')
            : (role === 'student' ? '#saved' : 'courses.html');
        /* The workspace page for this role, so the dashboard and settings rows have somewhere to
           go from a page that does not carry those sections. */
        /* The page's own config knows the role on a workspace page; on a public page it does not, so
           the signed-in person's role is the better answer and it is the one that decides where
           their dashboard actually is. */
        let sessionRole = '';
        try { sessionRole = String((JSON.parse(localStorage.getItem('hyt_session_user') || '{}') || {}).role || '').toLowerCase(); } catch (e) { sessionRole = ''; }
        const effectiveRole = sessionRole || role;
        const rolePage = effectiveRole === 'admin' ? 'admin.html'
            : (effectiveRole === 'employer' ? 'employer.html'
                : (effectiveRole === 'provider' ? 'provider.html' : 'student.html'));
        const dashHref = publicMode ? navPrefix + rolePage + '#overview' : '#overview';
        const settingsHref = publicMode ? navPrefix + rolePage + '#settings' : '#settings';
        const navHref = (page) => navPrefix + page;
        /* A provider seat has one page, and this menu links to it and to nothing that page does not
           have: a "Saved items" row would open the student dashboard a provider account may not
           read, and a settings row would open a section provider.html does not carry. The portal is
           addressed by the provider the account is bound to, so the menu cannot send it to an
           address that names somebody else. Notifications and Log out are the two rows every seat
           has. */
        const isProvider = effectiveRole === 'provider';
        let providerSlug = '';
        try { providerSlug = String(((opts.user || sessionUser()) || {}).providerSlug || ''); } catch (e) { providerSlug = ''; }
        const providerPortal = navPrefix + 'provider.html' + (providerSlug ? '?id=' + encodeURIComponent(providerSlug) : '');
        const middleRows = isProvider
            ? `<div class="hyt-account-menu-row" data-menu-key="dashboard" data-row-label="My page">
                                <a class="hyt-account-menu-item" role="menuitem" href="${providerPortal}">${menuIcon('M3 10.5 12 3l9 7.5|M5 9.5V21h14V9.5')}<span>My page</span></a>
                                <button type="button" class="hyt-account-menu-pin" data-pin="dashboard" aria-pressed="false" aria-label="Show page beside the account" title="Show beside account"><svg class="hyt-account-menu-pin-ico" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 4h6l-1.2 5.4 2.7 2.6H13v6l-1 2-1-2v-6H7.5l2.7-2.6z"/></svg></button>
                            </div>`
            : `<div class="hyt-account-menu-row" data-menu-key="dashboard">
                                <a class="hyt-account-menu-item" role="menuitem" href="${dashHref}" data-hyt-section="overview">${menuIcon('M3 10.5 12 3l9 7.5|M5 9.5V21h14V9.5')}<span>My dashboard</span></a>
                                <button type="button" class="hyt-account-menu-pin" data-pin="dashboard" aria-pressed="false" aria-label="Show dashboard beside the account" title="Show beside account"><svg class="hyt-account-menu-pin-ico" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 4h6l-1.2 5.4 2.7 2.6H13v6l-1 2-1-2v-6H7.5l2.7-2.6z"/></svg></button>
                            </div>
                            <div class="hyt-account-menu-row" data-menu-key="saved">
                                <a class="hyt-account-menu-item hyt-account-menu-saved" role="menuitem" href="${savedHref}" ${role === 'student' ? 'data-hyt-section="saved"' : ''}>${menuIcon('M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z')}<span>Saved items</span></a>
                                <button type="button" class="hyt-account-menu-pin" data-pin="saved" aria-pressed="false" aria-label="Show saved beside the account" title="Show beside account"><svg class="hyt-account-menu-pin-ico" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 4h6l-1.2 5.4 2.7 2.6H13v6l-1 2-1-2v-6H7.5l2.7-2.6z"/></svg></button>
                            </div>
                            <div class="hyt-account-menu-row" data-menu-key="settings">
                                <a class="hyt-account-menu-item" role="menuitem" href="${settingsHref}" data-hyt-section="settings">${menuIcon('M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z|M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z')}<span>Settings</span></a>
                                <button type="button" class="hyt-account-menu-pin" data-pin="settings" aria-pressed="false" aria-label="Show settings beside the account" title="Show beside account"><svg class="hyt-account-menu-pin-ico" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 4h6l-1.2 5.4 2.7 2.6H13v6l-1 2-1-2v-6H7.5l2.7-2.6z"/></svg></button>
                            </div>`;
        /* Signed out, the public bar's chip is a link to the sign-in page and must stay one.
           Signed in it is the account menu's handle, like the workspace chip, so the marker
           below is what tells bindAccountMenu which of the two it is at click time. */
        const accountChip = publicMode
            ? `<a class="hyt-ws-avatar-chip" id="hyt-ws-profile-chip" data-guest="${opts.guest ? '1' : '0'}" href="${opts.accountHref || navPrefix + 'auth.html'}">
                            <span class="hyt-ws-avatar-img" id="hyt-ws-avatar-box">${opts.guest ? GUEST_GLYPH : escapeHtml(opts.accountInitial || '?')}</span>
                            <span id="hyt-ws-user-name">${escapeHtml(opts.accountName || 'Sign in')}</span>
                        </a>`
            : `<button type="button" class="hyt-ws-avatar-chip" id="hyt-ws-profile-chip" title="Account menu" aria-haspopup="menu">
                            <span class="hyt-ws-avatar-img" id="hyt-ws-avatar-box">${escapeHtml((roleLabel || 'U').charAt(0).toUpperCase())}</span>
                            <span id="hyt-ws-user-name">${escapeHtml(roleLabel)}</span>
                        </button>`;
        const header = `
            <header class="hyt-ws-topbar${publicMode ? ' is-public-bar' : ''}" id="hyt-shared-topbar">
                <div class="hyt-ws-topbar-inner">
                    ${renderBrandLogo(roleLabel, homeHref, assetPrefix, publicMode)}

                    <nav class="hyt-ws-nav-links" aria-label="Primary Navigation">
                        <a href="${homeHref}">${wsNavIcon('M3 11l9-8 9 8v9a2 2 0 0 1-2 2h-4v-6H9v6H5a2 2 0 0 1-2-2z')}<span>Home</span></a>
                        <a href="${navHref('courses.html')}">${wsNavIcon('M4 19.5A2.5 2.5 0 0 1 6.5 17H20|M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z')}<span>Courses</span></a>
                        <a href="${navHref('internships.html')}">${wsNavIcon('M22 10 12 5 2 10l10 5 10-5z|M6 12.5V17c0 1.7 2.7 3 6 3s6-1.3 6-3v-4.5')}<span>Internships</span></a>
                        <a href="${navHref('jobs.html')}">${wsNavIcon('<rect x="3" y="7" width="18" height="14" rx="2"/>|M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2')}<span>Jobs</span></a>
                        <a href="${navHref('roadmap.html')}">${wsNavIcon('M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z|M9 4v14M15 6v14')}<span>Roadmap</span></a>
                        <a href="${navHref('providers.html')}">${wsNavIcon('M9 2v5M15 2v5|M6 7h12v4a6 6 0 0 1-12 0z|M12 17v5')}<span>Providers</span></a>
                    </nav>

                    <form id="hyt-ws-search-form" class="hyt-ws-search-form hyt-topbar-search-wrap" role="search">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="opacity:0.6;flex-shrink:0;"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
                        <input id="hyt-topbar-search-input" type="search" placeholder="Search courses, tracks, or skills..." autocomplete="off">
                        <div id="hyt-topbar-search-dropdown" class="hyt-search-dropdown" hidden></div>
                    </form>

                    <div class="hyt-ws-user-cluster">
                        <!-- Below 768 the field is hidden and this is the way to it: one row, the
                             icon where the field would be, and the field opens over the bar. -->
                        <button type="button" id="hyt-search-toggle" class="nav-util-btn nav-icon-only-btn" aria-label="Search" aria-expanded="false">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
                        </button>
                        <button id="hyt-theme-btn" class="nav-util-btn nav-icon-only-btn" type="button" aria-label="Toggle Dark/Light Mode" onclick="window.hytI18n && window.hytI18n.toggleTheme()">
                            <span id="theme-btn-icon"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg></span>
                        </button>
                        <!-- At rest the bar is the theme switch and the avatar. Anything else here is
                             beside the account because the user pinned it from the menu, or because the
                             bell showed itself when something unread arrived. -->
                        <div class="hyt-bar-pins" id="hyt-bar-pins"></div>
                        ${publicMode ? `<a href="${savedHref}" class="nav-util-btn nav-icon-only-btn" aria-label="Saved Favorites" title="Saved Favorites">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
                        </a>` : ''}
                        <div class="hyt-notif-wrap" id="hyt-public-bell" style="position:relative;display:${opts.guest ? 'none' : 'inline-flex'};">
                            <button type="button" class="nav-util-btn nav-icon-only-btn hyt-notif-bell-btn" aria-label="Notifications" title="Notifications" onclick="window.HYT_NOTIFICATIONS && window.HYT_NOTIFICATIONS.toggleDropdown(this)">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
                                <span class="hyt-notif-badge" style="display:none;">0</span>
                            </button>
                            <div class="hyt-notif-dropdown" hidden></div>
                        </div>
                        ${accountChip}
                        <!-- Every destination lives in this menu. Each row carries a pin control that
                             shows it beside the account, and right-click on the row is the same action. -->
                        <div class="hyt-account-menu" data-hyt-account-menu="1" role="menu" aria-label="Account" hidden>
                            <div class="hyt-account-menu-row" data-menu-key="bell">
                                <button type="button" class="hyt-account-menu-item" role="menuitem" id="hyt-account-menu-notif">${menuIcon('M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9|M13.73 21a2 2 0 0 1-3.46 0')}<span>Notifications</span></button>
                                <button type="button" class="hyt-account-menu-pin" data-pin="bell" aria-pressed="false" aria-label="Show bell beside the account" title="Show beside account"><svg class="hyt-account-menu-pin-ico" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 4h6l-1.2 5.4 2.7 2.6H13v6l-1 2-1-2v-6H7.5l2.7-2.6z"/></svg></button>
                            </div>
${middleRows}
                            <div class="hyt-account-menu-row" data-menu-key="logout">
                                <button type="button" class="hyt-account-menu-item hyt-account-menu-out" role="menuitem" id="hyt-account-menu-signout">${menuIcon('M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4|M16 17l5-5-5-5|M21 12H9')}<span>Log out</span></button>
                            </div>
                        </div>
                    </div>
                </div>
            </header>
        `;
        /* The landing page has no dock: it has its own mobile bar and drawer below 768, and its own
           content above. Drawing the empty dock and its toggle there left a bare chevron button
           sitting under the bar with no dock to open. */
        if (opts.public) return header;
        return header + `
            <aside id="hyt-side-dock" class="hyt-side-dock" aria-label="${escapeHtml(roleLabel)} Workspace Dock"></aside>
            <button type="button" id="hyt-dock-mobile-toggle" class="hyt-dock-mobile-toggle" aria-label="Toggle Workspace Dock" aria-expanded="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m6 9 6 6 6-6"/></svg>
            </button>
        `;
    }

    /* Where a pinned mark goes on a bar that has no workspace controller. The public bar draws the
       same five rows as the workspace bar, but there is no section to select on the page it is
       standing on, so a pinned mark has to be a link to the workspace page for the signed-in
       person's role. Filled by mountTopbar; null on a workspace page, where the dock is the
       destination and the sections exist. */
    var PUBLIC_BAR_TARGET = null;

    function rolePageFromSession(fallbackRole) {
        var role = '';
        try { role = String((JSON.parse(localStorage.getItem('hyt_session_user') || '{}') || {}).role || '').toLowerCase(); } catch (e) { role = ''; }
        role = role || String(fallbackRole || '').toLowerCase();
        return role === 'admin' ? 'admin.html'
            : (role === 'employer' ? 'employer.html'
                : (role === 'provider' ? 'provider.html' : 'student.html'));
    }

    /* The account menu, looked up by class: a page that draws two bars (index.html draws one at
       each width) has two of them, and only one of the two carries the id older code and the
       audits look for. Reading the class keeps this bar's menu this bar's menu. */
    function accountMenuIn(root) {
        return (root || document).querySelector('.hyt-account-menu');
    }

    /* The id the audits and the older code look for follows the menu that is actually open; see the
       same rule in js/topbar-account.js, which draws the other bar a page can carry. */
    function claimMenuId(menu) {
        if (!menu || menu.id === 'hyt-account-menu') return;
        var current = document.getElementById('hyt-account-menu');
        if (current && current !== menu) current.removeAttribute('id');
        menu.id = 'hyt-account-menu';
    }

    function bindAccountMenu() {
        const chip = document.getElementById('hyt-ws-profile-chip');
        const menu = accountMenuIn(document.getElementById('hyt-shared-topbar') || document);
        const signOut = (menu && menu.querySelector('.hyt-account-menu-out')) || document.getElementById('hyt-account-menu-signout');
        if (!chip || !menu) return;

        function open() {
            claimMenuId(menu);
            menu.hidden = false;
            chip.setAttribute('aria-expanded', 'true');
            const first = menu.querySelector('.hyt-account-menu-item');
            if (first) first.focus();
        }
        function close(returnFocus) {
            if (menu.hidden) return;
            menu.hidden = true;
            chip.setAttribute('aria-expanded', 'false');
            if (returnFocus) chip.focus();
        }
        chip.setAttribute('aria-haspopup', 'menu');
        chip.setAttribute('aria-expanded', 'false');
        chip.addEventListener('click', function (e) {
            /* A public bar's chip is an anchor. Signed out it is the way to the sign-in page and
               keeps that job; signed in it opens this menu, which is what the workspace chip has
               always done. One handler, decided by the marker rather than by the page.
               The guest click must not be swallowed here: the page's auth overlay opens the card
               by intercepting that click at the document, and stopPropagation above this line is
               what turned the home page's Sign In into a full page load (issue #1236). */
            if (chip.getAttribute('data-guest') === '1') return;
            e.stopPropagation();
            e.preventDefault();
            if (menu.hidden) open(); else close(true);
        });
        document.addEventListener('click', function (e) {
            if (!menu.hidden && !menu.contains(e.target) && e.target !== chip) close(false);
        });
        /* The menu floats over the settings panel, and at phone widths it covers most of it. A
           press outside the menu is a press to dismiss it, so the press itself must not also land
           on the row underneath: closing on the press and swallowing the click that follows is
           what keeps a dismissal from quietly flipping a setting the person never aimed at. */
        document.addEventListener('pointerdown', function (e) {
            if (menu.hidden || menu.contains(e.target) || chip.contains(e.target)) return;
            close(false);
            document.addEventListener('click', function swallow(ev) {
                ev.stopPropagation();
                ev.preventDefault();
            }, { capture: true, once: true });
        }, true);
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && !menu.hidden) { e.preventDefault(); close(true); }
        });
        /* A section row only takes over the click when this page actually has that section and a
           workspace controller to open it. Before this, the handler cancelled the click every time:
           on a page without the section - the home page, or any public page - the menu closed and
           the person went nowhere, which is exactly the report that the dashboard and settings
           rows do nothing. Now the anchor's own href does the work when the section is not here. */
        menu.querySelectorAll('[data-hyt-section]').forEach(function (item) {
            item.addEventListener('click', function (e) {
                const id = item.getAttribute('data-hyt-section');
                const ws = window.HYT_WORKSPACE;
                /* Close on activation, not only on the workspace-controller path below. The
                   native anchor path is often a same-document hash change, which does not load a
                   document and otherwise leaves the menu open over the destination section. */
                close(false);
                if (!ws || typeof ws.select !== 'function' || !document.getElementById(id)) return;
                e.preventDefault();
                ws.select(id);
            });
        });
        /* The menu's own rows are actions, so they are wired here rather than left to the
           workspace controller: a page can draw this bar with no workspace behind it (the home
           page draws exactly this bar), and a row that only asks the controller does nothing
           there. That is what Log out did on the home page - the menu closed and the reader
           stayed signed in, with the chip still naming them. */
        var menuNotif = menu.querySelector('#hyt-account-menu-notif');
        if (menuNotif && menuNotif.getAttribute('data-hyt-bound') !== '1') {
            menuNotif.setAttribute('data-hyt-bound', '1');
            menuNotif.addEventListener('click', function (e) {
                e.preventDefault();
                close(false);
                var barBell = document.querySelector('.hyt-notif-bell-btn');
                if (barBell && window.HYT_NOTIFICATIONS && typeof window.HYT_NOTIFICATIONS.toggleDropdown === 'function') {
                    barBell.click();
                    return;
                }
                /* This page carries no notification panel (the home page loads no notifications
                   module), so the row does what the same row does everywhere else: it opens the
                   workspace, where the bell is. Before this it closed the menu and went nowhere. */
                var chipEl = document.getElementById('hyt-ws-profile-chip');
                var dest = (chipEl && chipEl.getAttribute('href')) || 'pages/student.html#overview';
                if (window.HYT_NAV && window.HYT_NAV.go) window.HYT_NAV.go(dest);
            });
        }
        if (signOut && signOut.getAttribute('data-hyt-bound') !== '1') {
            signOut.setAttribute('data-hyt-bound', '1');
            signOut.addEventListener('click', function (e) {
                e.preventDefault();
                close(false);
                if (window.HYT_WORKSPACE && typeof window.HYT_WORKSPACE.signOut === 'function') {
                    window.HYT_WORKSPACE.signOut();
                    return;
                }
                /* No workspace on this page: end the session here, the way every other surface
                   ends it, and go to the sign-in form. This used to be delegated to
                   topbar-account.js, the second bar's module; that file is gone and the routine
                   lives in this one, so every page ends a session the same way. */
                signOutEverywhere();
            });
        }
    }

    /* Sign out from a page that is not a workspace: clear what the sign-in page wrote and
       go to the sign-in page, keeping the API base the address carries so a preview does
       not come back as a gate. Same keys api.js writes and guard.js clears. */
    function signOutEverywhere() {
        try {
            if (window.HYT_API && typeof window.HYT_API.logout === 'function') window.HYT_API.logout();
        } catch (e) {}
        try {
            ['hyt_token', 'hyt_mock_user', 'hyt_session_user', 'hyt_user'].forEach(function (k) {
                window.sessionStorage.removeItem(k);
                window.localStorage.removeItem(k);
            });
        } catch (e) {}
        /* One route out, through the helper. Every page that mounts this bar loads
           js/api-config.js first, which is what defines window.HYT_NAV, so the helper is there and
           the navigation keeps the API base. A second assignment as a fallback is a second way to
           drop that base, which is the bug the navigation guard exists to stop. */
        var dest = shellPaths().navPrefix + 'auth.html';
        if (window.HYT_NAV && typeof window.HYT_NAV.go === 'function') { window.HYT_NAV.go(dest); return; }
        if (window.console && window.console.warn) window.console.warn('shell: no HYT_NAV on this page, log out did not navigate');
    }

    // ── Bar pins ─────────────────────────────────────────────────────────────
    // The bar is the theme switch and the avatar. Every row in the account menu can be shown
    // beside the account instead, and that choice persists with the other UI preferences under
    // the same key, so a pinned bell survives a reload the way a pinned accent does.
    var PIN_STORE_KEY = 'hyt_ui_prefs_v1';
    /* Log out is an action, not a place. Pinning it put a permanent sign-out button in the bar
       and a pin control on the one menu row where a pin means nothing. */
    var PIN_ORDER = ['bell', 'saved', 'dashboard', 'settings'];
    var PIN_ICONS = {
        bell: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9|M13.73 21a2 2 0 0 1-3.46 0',
        saved: 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z',
        dashboard: 'M3 10.5 12 3l9 7.5|M5 9.5V21h14V9.5',
        /* The whole gear, not the circle at its centre: this mark is what a pinned Settings looks
           like in the bar, and the short path drew a dot beside the avatar. Same geometry as the
           menu row's icon. */
        settings: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z|M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
        logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4|M16 17l5-5-5-5|M21 12H9'
    };
    var PIN_LABELS = {
        bell: 'Notifications', saved: 'Saved items', dashboard: 'My dashboard',
        settings: 'Settings'
    };

    function readPrefsRaw() {
        try { return JSON.parse(localStorage.getItem(PIN_STORE_KEY) || '{}') || {}; } catch (e) { return {}; }
    }
    function writePinned(list) {
        var prefs = readPrefsRaw();
        prefs.pinnedBar = list;
        try { localStorage.setItem(PIN_STORE_KEY, JSON.stringify(prefs)); } catch (e) {}
    }
    function pinnedKeys() {
        var raw = readPrefsRaw().pinnedBar;
        if (!Array.isArray(raw)) return [];
        return PIN_ORDER.filter(function (k) { return raw.indexOf(k) >= 0; });
    }
    function unreadCount() {
        try {
            if (!window.HYT_NOTIFICATIONS) return 0;
            return window.HYT_NOTIFICATIONS.getForCurrentUser().filter(function (n) { return !n.read; }).length;
        } catch (e) { return 0; }
    }
    function motionReduced() {
        try { return !!(window.HYT_MOTION && window.HYT_MOTION.reduced && window.HYT_MOTION.reduced()); } catch (e) { return false; }
    }

    function makeBarItem(key) {
        if (key === 'bell') {
            var wrap = document.createElement('div');
            wrap.className = 'hyt-notif-wrap hyt-bar-item';
            wrap.setAttribute('data-bar-key', 'bell');
            wrap.innerHTML = '<button type="button" class="nav-util-btn nav-icon-only-btn hyt-notif-bell-btn" id="hyt-ws-notif-btn" aria-label="Notifications" title="Notifications">'
                + wsNavIcon(PIN_ICONS.bell)
                + '<span class="hyt-notif-badge" style="display:none;">0</span></button>';
            wrap.querySelector('button').addEventListener('click', function () {
                if (window.HYT_NOTIFICATIONS && window.HYT_NOTIFICATIONS.toggleDropdown) window.HYT_NOTIFICATIONS.toggleDropdown(this);
            });
            // Right-click on a pinned mark is the way back into the menu. On a phone the same
            // toggle is the pin control on that mark's menu row, which stays visible because the
            // row never leaves the menu.
            wrap.addEventListener('contextmenu', function (e) {
                e.preventDefault();
                togglePin('bell');
            });
            return wrap;
        }
        /* On a page with no workspace, a pinned mark is a way into the workspace rather than a
           section switch, so it is an anchor with a real href. A button whose handler has to
           decide where to go is one more thing that can silently do nothing, which is what the
           pinned mark in the public bar was doing. */
        var sectionOf = function (k) { return k === 'saved' ? 'saved' : (k === 'dashboard' ? 'overview' : 'settings'); };
        var linkMode = !!(PUBLIC_BAR_TARGET && key !== 'logout' && key !== 'bell');
        var btn = document.createElement(linkMode ? 'a' : 'button');
        if (linkMode) btn.href = PUBLIC_BAR_TARGET.prefix + PUBLIC_BAR_TARGET.page + '#' + sectionOf(key);
        else btn.type = 'button';
        btn.className = 'nav-util-btn nav-icon-only-btn hyt-bar-item';
        btn.setAttribute('data-bar-key', key);
        btn.setAttribute('aria-label', PIN_LABELS[key]);
        btn.title = PIN_LABELS[key];
        btn.innerHTML = wsNavIcon(PIN_ICONS[key]);
        if (key === 'saved') btn.id = 'hyt-ws-bookmarks-btn';
        if (key === 'logout') btn.id = 'hyt-ws-signout';
        // The way back in, for a pointer: right-click the mark.
        btn.addEventListener('contextmenu', function (e) {
            e.preventDefault();
            togglePin(key);
        });
        btn.addEventListener('click', function (e) {
            if (linkMode) return; /* the anchor's own href is the destination */
            if (key === 'logout') {
                if (window.HYT_WORKSPACE) window.HYT_WORKSPACE.signOut();
                return;
            }
            var section = key === 'saved' ? 'saved' : (key === 'dashboard' ? 'overview' : 'settings');
            if (window.HYT_WORKSPACE && typeof window.HYT_WORKSPACE.select === 'function' && document.getElementById(section)) {
                window.HYT_WORKSPACE.select(section);
                return;
            }
            /* No workspace on this page: the public bar's pinned mark is a way into the workspace,
               so it goes to the signed-in person's page at that section instead of doing nothing.
               This was the pin report - a pinned mark in the public bar was a button with no
               destination at all. It goes through the navigation helper like every other hop on
               the site, because a bare location assignment drops the API base the page was
               pointed at. In practice a pinned mark on a public bar is an anchor with this same
               href (see makeBarItem), so this branch only runs where the mark stayed a button. */
            if (PUBLIC_BAR_TARGET && window.HYT_NAV && typeof window.HYT_NAV.go === 'function') {
                window.HYT_NAV.go(PUBLIC_BAR_TARGET.prefix + PUBLIC_BAR_TARGET.page + '#' + section);
            }
        });
        return btn;
    }

    function renderBarPins(options) {
        var host = document.getElementById('hyt-bar-pins');
        if (!host) return;
        /* the bell is a permanent member of the bar now, so the pin list must not draw a second one */
        var keys = visibleBarKeys().filter(function (k) { return k !== 'bell'; });
        var pinned = pinnedKeys();
        var animateKey = options && options.animate;
        var reduce = motionReduced();
        host.innerHTML = '';
        keys.forEach(function (key) {
            var node = makeBarItem(key);
            if (animateKey === key && !reduce) node.classList.add('hyt-bar-pin-in');
            host.appendChild(node);
        });
        var unread = unreadCount();
        host.querySelectorAll('.hyt-notif-badge').forEach(function (badge) {
            badge.textContent = unread > 9 ? '9+' : String(unread);
            badge.style.display = unread > 0 ? 'inline-flex' : 'none';
        });
        document.querySelectorAll('.hyt-account-menu-pin').forEach(function (btn) {
            var key = btn.getAttribute('data-pin');
            // The menu row reports the user's own choice, never the transient reveal, so the
            // control says "not pinned" even while an unread has the bell on the bar.
            var on = pinned.indexOf(key) >= 0;
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
            btn.setAttribute('aria-label', (on ? 'Hide ' : 'Show ') + PIN_LABELS[key] + (on ? ' from the bar' : ' beside the account'));
            btn.title = on ? 'Hide from the bar' : 'Show beside account';
            btn.classList.toggle('is-pinned', on);
        });
    }

    function togglePin(key) {
        if (PIN_ORDER.indexOf(key) < 0) return;
        var keys = pinnedKeys();
        var at = keys.indexOf(key);
        var added = at < 0;
        if (added) keys.push(key); else keys.splice(at, 1);
        writePinned(PIN_ORDER.filter(function (k) { return keys.indexOf(k) >= 0; }));
        if (key === 'bell') {
            // Pinning takes the bell over from the reveal; unpinning clears the reveal and takes
            // the current count as the baseline, so the unread he already saw cannot bring the
            // bell back on the next load. Only a genuinely new unread can.
            writeBellState({ bellReveal: null, bellSeenUnread: added ? null : unreadCount() });
        }
        renderBarPins({ animate: added ? key : null });
        if (!added && key === 'bell' && window.HYT_NOTIFICATIONS && window.HYT_NOTIFICATIONS.closePanel) {
            window.HYT_NOTIFICATIONS.closePanel();
        }
    }

    // Two behaviors, two pieces of state. pinnedBar records only what the user chose. A new
    // unread arriving while the bell is unpinned sets a transient flag instead, and the bar shows
    // the bell when it is pinned OR that flag is set - so the auto-reveal never overwrites the
    // user's own decision, which is what made a deliberate unpin come back on reload.
    // bellSeenUnread is the count the user has already been shown, so loading a page with unread
    // rows waiting does not count as something new arriving.
    function bellRevealed() { return readPrefsRaw().bellReveal === true; }
    function bellBaseline() {
        var v = readPrefsRaw().bellSeenUnread;
        return typeof v === 'number' ? v : null;
    }
    function writeBellState(patch) {
        var prefs = readPrefsRaw();
        Object.keys(patch).forEach(function (k) {
            if (patch[k] === null) delete prefs[k]; else prefs[k] = patch[k];
        });
        try { localStorage.setItem(PIN_STORE_KEY, JSON.stringify(prefs)); } catch (e) {}
    }
    function visibleBarKeys() {
        var keys = pinnedKeys();
        if (bellRevealed() && keys.indexOf('bell') < 0) {
            return PIN_ORDER.filter(function (k) { return k === 'bell' || keys.indexOf(k) >= 0; });
        }
        return keys;
    }
    function syncBell() {
        var unread = unreadCount();
        var pinned = pinnedKeys().indexOf('bell') >= 0;
        var revealed = bellRevealed();
        var baseline = bellBaseline();
        if (unread < 1) {
            // Everything is read, so the reveal has done its job and the bell leaves the bar.
            if (revealed || baseline !== 0) writeBellState({ bellReveal: null, bellSeenUnread: 0 });
            if (revealed) renderBarPins({});
            return;
        }
        if (pinned) {
            if (revealed) writeBellState({ bellReveal: null });
            if (baseline !== unread) writeBellState({ bellSeenUnread: unread });
            return;
        }
        if (baseline === null) { writeBellState({ bellSeenUnread: unread }); return; }
        if (unread > baseline && !revealed) {
            writeBellState({ bellReveal: true, bellSeenUnread: unread });
            renderBarPins({ animate: 'bell' });
            return;
        }
        if (unread !== baseline) writeBellState({ bellSeenUnread: unread });
    }

    // The current page keeps its name in the bar. The six marks are icon-only at rest and reveal
    // their name on hover or keyboard focus, so the active one is the only label that is always
    // there - the one thing that tells a person walking someone through a demo where they are.
    // It follows the workspace section, not the URL, because the workspace pages are not any of
    // the six destinations. aria-current carries the same fact for a screen reader, and the label
    // span keeps the link's accessible name whether or not it is painted.
    // One entry per workspace section that genuinely is a nav destination. There is no fallback
    // and no default: a section that is not in this map lights nothing, because a CV tool or a
    // saved list is not the Courses page and lighting it would say the user is somewhere they
    // are not. Adding a destination is one line here.
    var SECTION_NAV = {
        overview: 'index.html',
        'for-you': 'courses.html',
        roadmap: 'roadmap.html'
    };
    function markActiveNav(sectionId) {
        var nav = document.querySelector('.hyt-ws-nav-links');
        if (!nav) return;
        var section = String(sectionId || (location.hash || '').replace('#', '') || '').toLowerCase();
        var wanted = SECTION_NAV[section] || '';
        nav.querySelectorAll('a').forEach(function (link) {
            var href = (link.getAttribute('href') || '').split('/').pop().split('#')[0].toLowerCase();
            var active = !!wanted && href === wanted;
            link.classList.toggle('is-active', active);
            if (active) link.setAttribute('aria-current', 'page');
            else link.removeAttribute('aria-current');
        });
    }

    // ── Appearance ───────────────────────────────────────────────────────────
    // Eight rows as a registry, rendered by one loop, so a ninth row is one object rather than a
    // new block of markup. Each row writes the token it names and nothing else.
    var APPEARANCE_ROWS = [
        /* The palette gallery. The reference draws each study as three stacked bars labelled with
           the share of the page each colour covers, the last one marked as the accent, so the card
           here is that diagram: a bar per colour, its width the share. The shares are measured
           from a rendered page rather than copied from a spec - see PALETTE_SHARE_NOTE. */
        { key: 'palette', label: 'Palettes', caption: 'One saturated colour, the rest neutral, and the corners follow the palette. Each strip is the measured share of a rendered page - ground, card, accent, ink - counted at 1440 on the home page and the dashboard, 11 December 2026.',
          gallery: true,
          options: [['none', 'Current'],
                    ['volt', 'VOLT'], ['pearl', 'PEARL'], ['bloom', 'BLOOM'], ['drift', 'DRIFT'],
                    ['blue', 'BLUE'], ['pink', 'PINK'],
                    ['sage', 'SAGE'], ['brown', 'BROWN'],
                    ['lime', 'LIME'], ['lavender', 'LAVENDER'], ['night-violet', 'NIGHT VIOLET'], ['oat', 'OAT'], ['charcoal', 'CHARCOAL']] },
        { key: 'theme', label: 'Theme', caption: 'The surface and the ink on every page. Pick a preset or your own color.',
          customKey: 'themeCustom', customLabel: 'Your color',
          options: [['light', 'Light'], ['dark', 'Dark'], ['system', 'System']] },
        { key: 'accentColor', label: 'Accent', caption: 'Buttons, the active pill and links use it. Pick a preset or your own color.',
          customKey: 'accentCustom', customLabel: 'Your color',
          options: [['blue', 'Ocean Blue (Default)'], ['indigo', 'Indigo'], ['emerald', 'Emerald'],
                    ['violet', 'Violet'], ['amber', 'Amber'], ['rose', 'Rose']] },
        { key: 'typeface', label: 'Typeface', caption: 'The face the headings and the body copy are set in, with the weight and tracking that go with it.',
          options: [['sora', 'Sora'], ['inter', 'Inter'], ['jakarta', 'Plus Jakarta Sans']],
          specimen: true },
        { key: 'focusRing', label: 'Focus ring', caption: 'How a keyboard focus looks. Strong is a thicker accent ring. Seen when you tab to a control.',
          options: [['default', 'Default'], ['strong', 'Strong']] },
        { key: 'selection', label: 'Text selection', caption: 'The color behind text when you drag across it. Seen while text is selected.',
          options: [['default', 'Default'], ['accent', 'Accent tint']] },
        { key: 'transparency', label: 'Transparency', caption: 'Solid makes every translucent surface opaque.',
          options: [['on', 'Translucent'], ['solid', 'Solid']] },
        { key: 'typeScale', label: 'Type scale', caption: 'Body text size across the app.',
          options: [['normal', 'Normal'], ['large', 'Large']] },
        { key: 'glassTint', label: 'Glass tint', caption: 'The hue of the glass surfaces. Blur stays as it is.',
          options: [['neutral', 'Neutral'], ['cool', 'Cool'], ['warm', 'Warm']] },
        { key: 'themeTransition', label: 'Theme change', caption: 'How a new theme arrives. Sweep is a circle from the theme control. Seen while the theme changes.',
          options: [['sweep', 'Sweep'], ['fade', 'Fade'], ['none', 'None']] },
        { key: 'toast', label: 'Message position', caption: 'Where the small confirmations appear. Seen when one appears.',
          options: [['bottom', 'Bottom right'], ['top', 'Top right']] },
        { key: 'density', label: 'Density', caption: 'How much air the cards, the fields and the table rows get.',
          options: [['compact', 'Compact'], ['comfortable', 'Comfortable'], ['spacious', 'Spacious']] },
        { key: 'avatarShape', label: 'Avatar shape', caption: 'The account avatar: a circle or a rounded square.',
          options: [['circle', 'Circle'], ['squircle', 'Squircle']] },
        { key: 'shadowDepth', label: 'Shadow depth', caption: 'How far the cards and fields sit off the page.',
          options: [['deep', 'Deep'], ['flat', 'Flat']] },
        { key: 'dockLabels', label: 'Dock labels', caption: 'The names on the dock menu. On a phone, where the dock bar is.',
          options: [['on', 'Shown'], ['off', 'Hidden']] },
        { key: 'motion', label: 'Motion', caption: 'Animation across the site, including the canvases.',
          options: [['full', 'Full'], ['reduced', 'Reduced'], ['off', 'Off']] },
        { key: 'contentWidth', label: 'Content width', caption: 'Narrower takes 80px off the column cap, so the table and the cards step in.',
          options: [['comfortable', 'Full'], ['contained', 'Narrower']] },
        { key: 'radius', label: 'Corners', caption: 'How round the cards, the buttons and the fields are.',
          options: [['soft', 'Soft'], ['sharp', 'Sharp']] },
        { key: 'cardEdge', label: 'Card edge', caption: 'The hairline around every card. Strong doubles it, None takes it off.',
          options: [['hairline', 'Hairline'], ['strong', 'Strong'], ['none', 'None']] },
        { key: 'lineHeight', label: 'Line height', caption: 'The space between the lines of body text.',
          options: [['normal', 'Normal'], ['airy', 'Airy']] },
        { key: 'headingScale', label: 'Heading size', caption: 'Section headings at their own size, or a size up.',
          options: [['normal', 'Normal'], ['large', 'Large']] },
        { key: 'headingInk', label: 'Heading color', caption: 'Headings in the page ink, or in your accent color.',
          options: [['ink', 'Ink'], ['accent', 'Accent']] },
        { key: 'readingBar', label: 'Reading bar', caption: 'A thin accent bar at the top edge that fills as you scroll.',
          options: [['off', 'Off'], ['on', 'On']] },
        { key: 'topbar', label: 'Top bar', caption: 'Keep the top bar in place while you scroll, or let it go.',
          options: [['sticky', 'Stays'], ['scroll', 'Scrolls away']] }
    ];
    var APPEARANCE_DEFAULTS = {
        theme: 'light', accentColor: 'blue', typeface: 'inter', typeScale: 'normal',
        palette: 'none',
        glassTint: 'neutral', motion: 'full', themeTransition: 'sweep',
        themeCustom: 'var(--neutral-50)', accentCustom: 'var(--brand-600)',
        focusRing: 'default', selection: 'default',         transparency: 'on', toast: 'bottom', dockLabels: 'on', avatarShape: 'circle', density: 'comfortable', shadowDepth: 'deep', contentWidth: 'comfortable',
        radius: 'soft', cardEdge: 'hairline', lineHeight: 'normal', headingScale: 'normal',
        headingInk: 'ink', readingBar: 'off', topbar: 'sticky'
    };
    /* body is the same family as display in all three: the row sets the reading face too, and the
       specimen's body line is drawn in it so the card shows what a paragraph will actually read
       like rather than a sample of a face the copy never uses. */
    var SPECIMENS = {
        sora: { name: 'Sora', display: "'Sora', 'Inter', 'Cairo', sans-serif", body: "'Sora', 'Inter', 'Cairo', sans-serif", weight: 600, chips: 'Display 600 / Body 400' },
        inter: { name: 'Inter', display: "'Inter', 'Cairo', sans-serif", body: "'Inter', 'Cairo', sans-serif", weight: 650, chips: 'Display 650 / Body 400' },
        jakarta: { name: 'Plus Jakarta Sans', display: "'Plus Jakarta Sans', 'Inter', 'Cairo', sans-serif", body: "'Plus Jakarta Sans', 'Inter', 'Cairo', sans-serif", weight: 700, chips: 'Display 700 / Body 400' }
    };

    function appearancePrefs() {
        var raw = readPrefsRaw();
        var out = {};
        Object.keys(APPEARANCE_DEFAULTS).forEach(function (k) {
            out[k] = raw[k] === undefined ? APPEARANCE_DEFAULTS[k] : raw[k];
        });
        // The dock's label key and the rail pages' checkbox are a second way to set this one value,
        // so they are a fallback for a choice made there, not an override of a choice made here.
        // Overriding was the bug: the row wrote Shown, this line replaced it with the key's stale
        // off before applyAppearance could mirror the key, and the row could turn labels off but
        // never back on.
        if (raw.dockLabels === undefined) {
            var storedLabels = dockLabelsStored();
            if (storedLabels !== null) out.dockLabels = storedLabels ? 'on' : 'off';
        }
        // Motion has a second writer for the same concept: the rail's checkbox and the canvas
        // readers store a boolean under reducedMotion, and workspace-dock.js paints the body class
        // from it. The panel's row stores motion. Adopt the boolean when the row has never been
        // touched, so a choice made on either control is the choice the page paints.
        if (raw.motion === undefined && typeof raw.reducedMotion === 'boolean') {
            out.motion = raw.reducedMotion ? 'reduced' : 'full';
        }
        // Density had a second writer for the same concept too: the retired "Compact Table & Card
        // Density" checkbox stored compactDensity and workspace-dock.js painted a body class from
        // it, while this row stores density. appearance-boot.js adopts that choice once and takes
        // the key out; this is the same adoption for a page the boot script has not reached.
        if (raw.density === undefined && typeof raw.compactDensity === 'boolean') {
            out.density = raw.compactDensity ? 'compact' : 'comfortable';
        }
        /* A stored palette that no longer exists - EMBER was removed for being DRIFT's twin - is
           read as "Current". Left alone it sets data-palette to a name no stylesheet answers, so
           the page paints the default tokens while the picker marks no card at all: the reader
           sees fourteen cards, none of them chosen, and no way to tell whether they picked one. */
        if (out.palette && out.palette !== 'none' && !PALETTES[out.palette]) out.palette = 'none';
        return out;
    }
    function dockLabelsStored() {
        try {
            var v = localStorage.getItem('hyt_dock_labels');
            if (v === null) return null;
            return v === '1';
        } catch (e) { return null; }
    }
    // The theme row reveals the new palette as a circle growing out of the top bar's theme button.
    // Everything else swaps immediately; the reveal is skipped for reduced motion and for browsers
    // without startViewTransition, where the theme still changes, just without the animation.
    function themeTransitionMode() {
        var mode = appearancePrefs().themeTransition;
        return (mode === 'fade' || mode === 'none') ? mode : 'sweep';
    }
    // The reveal class and the circle's geometry come off when the transition says it is finished -
    // and on the same clock regardless, because a transition that never reports finished (a browser
    // that skips the animation, a tab that was hidden mid-swap) would otherwise leave the class on
    // the document for the rest of the session.
    function clearOnClock(root, cls, transition, also) {
        var done = false;
        var clean = function () {
            if (done) return;
            done = true;
            root.classList.remove(cls);
            if (typeof also === 'function') also();
        };
        if (transition && transition.finished && transition.finished.then) transition.finished.then(clean, clean);
        var ms = parseInt(getComputedStyle(root).getPropertyValue('--hyt-theme-dur'), 10) || 1500;
        setTimeout(clean, ms + 120);
    }
    function revealTheme(mutate, originEl) {
        var reduced = appearancePrefs().motion !== 'full';
        // The panel's own Motion row, and the system setting underneath it: a person who has asked
        // their machine for no motion should not get a 1.5s reveal because the panel still says Full.
        var osReduced = false;
        try { osReduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}
        var mode = themeTransitionMode();
        var canAnimate = typeof document.startViewTransition === 'function' && !reduced && !osReduced && mode !== 'none';
        var btn = originEl || document.getElementById('hyt-theme-btn');
        if (!canAnimate || !btn) { mutate(); return false; }
        var root = document.documentElement;
        if (mode === 'fade') {
            // A plain cross-fade: the same snapshot, no geometry, same clock and curve. The class
            // carries the duration to the pseudo-elements, which have no other way to read it.
            root.classList.add('hyt-reveal-fade');
            var tf = document.startViewTransition(mutate);
            clearOnClock(root, 'hyt-reveal-fade', tf);
            return true;
        }
        var r = btn.getBoundingClientRect();
        var x = r.left + r.width / 2;
        var y = r.top + r.height / 2;
        var far = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
        root.style.setProperty('--hyt-reveal-x', x + 'px');
        root.style.setProperty('--hyt-reveal-y', y + 'px');
        root.style.setProperty('--hyt-reveal-r', Math.ceil(far) + 'px');
        var done = function () {
            root.style.removeProperty('--hyt-reveal-x');
            root.style.removeProperty('--hyt-reveal-y');
            root.style.removeProperty('--hyt-reveal-r');
        };
        try {
            root.classList.add('hyt-reveal-sweep');
            var t = document.startViewTransition(mutate);
            var clean = function () { root.classList.remove('hyt-reveal-sweep'); done(); };
            clearOnClock(root, 'hyt-reveal-sweep', t, done);
        } catch (e) { root.classList.remove('hyt-reveal-sweep'); done(); mutate(); return false; }
        return true;
    }
    function writeAppearance(key, value, after, clearKey, originEl) {
        var prefs = readPrefsRaw();
        var before = resolvedTheme(appearancePrefs().theme);
        var prevValue = prefs[key];
        prefs[key] = value;
        // Motion is one field. The settings card writes this same key through the same store, and
        // the dock and the canvas readers still ask for the boolean, so the boolean is kept as a
        // projection of the field: whichever surface writes it, every reader sees the same choice.
        // Density is not projected onto a boolean any more: it has one field, one attribute and
        // one control, and the compactDensity key it used to write is retired.
        if (key === 'motion') prefs.reducedMotion = value !== 'full';
        // a palette opens in the mode it was built for; the theme row still overrides it afterwards
        if (key === 'theme') prefs.themePinned = true;
        if (key === 'palette') {
            delete prefs.themePinned;
            if (PALETTE_MODE[value]) prefs.theme = PALETTE_MODE[value];
        }
        // A preset and a custom color are two ways to set the same thing, so choosing the preset
        // removes the stored custom value rather than leaving a stale hex behind it.
        if (clearKey) delete prefs[clearKey];
        var write = function () {
            try { localStorage.setItem(PIN_STORE_KEY, JSON.stringify(prefs)); } catch (e) {}
            applyAppearance();
            // The dock paints its own body classes from the same store, including the two booleans
            // the panel's Motion and Density rows project onto. Re-applying here is what makes a
            // choice made in the panel reach the rail on the same click.
            if (window.HYT_UI_PREFS && typeof window.HYT_UI_PREFS.apply === 'function') window.HYT_UI_PREFS.apply();
            // A panel click has to move the settings card too: one setting, one answer, whichever
            // door it was changed at.
            if (window.HYT_SETTINGS_CARD && window.HYT_SETTINGS_CARD.redrawAll) window.HYT_SETTINGS_CARD.redrawAll();
            if (typeof after === 'function') after();
        };
        if (key === 'theme' && resolvedTheme(value) !== before) { revealTheme(write); return; }
        // A palette is a whole-page repaint, exactly like a theme, so it arrives the same way:
        // the circle grows out of the card that was pressed. Without this the theme animated and
        // the palette snapped, which read as the effect being half-built.
        if (key === 'palette' && value !== prevValue) { revealTheme(write, originEl); return; }
        write();
    }
    function isHex(v) { return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v); }
    // Relative luminance, used only to decide which of the two existing palettes stays readable on a
    // custom surface. The ink is never derived from the color itself, so contrast comes from the
    // palette that is already tested rather than from a formula I invented here.
    function luminance(hex) {
        var ch = [1, 3, 5].map(function (i) {
            var v = parseInt(hex.substr(i, 2), 16) / 255;
            return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
    }
    function resolvedTheme(theme) {
        if (theme !== 'system') return theme;
        try { return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; }
        catch (e) { return 'light'; }
    }
    // Glass tint. The value is a colour-mix the panel owns, one per theme, because an inline
    // --glass-tint on <html> outrides the theme's own value: pick warm in light, switch to dark, and
    // a light-tuned tint paints the dark glass wrong. So the row stores the preset name and the value
    // is re-derived for whichever theme is current, on every theme change, not just on a panel click.
    /* The three tints are surfaces, so their values live in system.css and are re-derived
       per theme there: this row only names which one is on. */
    var GLASS_TINT = {
        light: { neutral: 'var(--glass-tint-neutral)', cool: 'var(--glass-tint-cool)', warm: 'var(--glass-tint-warm)' },
        dark:  { neutral: 'var(--glass-tint-neutral)', cool: 'var(--glass-tint-cool)', warm: 'var(--glass-tint-warm)' }
    };
    function applyGlassTint() {
        var root = document.documentElement;
        var prefs = appearancePrefs();
        var mode = root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
        var set = GLASS_TINT[mode] || GLASS_TINT.light;
        root.style.setProperty('--glass-tint', set[prefs.glassTint] || set.neutral);
    }

    // Every attribute write on <html> invalidates style for the whole document, and a toggle used to
    // re-set all twenty of them whether or not they changed. Writing only the ones that differ keeps
    // the panel's blurred surface on its existing layer.
    /* A theme or palette change swaps values; it is not a journey. body carries a 250ms
       background/colour transition and every pressed surface carries its own, so without this the
       browser interpolates each surface from one palette's hue to the next and the page sweeps
       through colours that belong to neither palette. For the frames in which the new values are
       painted the transitions are off, so the change lands at once. Motion is untouched: only
       transition-property is suppressed, and only while the class is on. */
    var themeSwapTimer = null;
    function markThemeSwap() {
        var root = document.documentElement;
        root.classList.add('hyt-theme-swap');
        if (themeSwapTimer) clearTimeout(themeSwapTimer);
        themeSwapTimer = setTimeout(function () {
            themeSwapTimer = null;
            root.classList.remove('hyt-theme-swap');
        }, 60);
    }

    function setRootAttr(name, value) {
        var root = document.documentElement;
        if (name === 'data-theme' || name === 'data-palette') markThemeSwap();
        if (value === null || value === undefined) {
            if (root.hasAttribute(name)) root.removeAttribute(name);
            return;
        }
        var v = String(value);
        if (root.getAttribute(name) !== v) root.setAttribute(name, v);
    }

    // The reading bar is one element that the shell owns: On creates it and paints it from the
    // scroll position, Off takes it out of the page again. It carries nothing when the row is Off,
    // which is the difference between a feature and a decoration every page has to pay for.
    function applyReadingBar(mode) {
        var on = mode !== 'off';
        var bar = document.getElementById('hyt-reading-bar');
        if (!on) {
            if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
            return;
        }
        if (bar) return;
        bar = document.createElement('div');
        bar.id = 'hyt-reading-bar';
        bar.setAttribute('role', 'progressbar');
        bar.setAttribute('aria-label', 'Reading position');
        bar.setAttribute('aria-valuemin', '0');
        bar.setAttribute('aria-valuemax', '100');
        var paint = function () {
            var doc = document.documentElement;
            var max = doc.scrollHeight - window.innerHeight;
            var pct = max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0;
            bar.style.width = pct.toFixed(2) + '%';
            bar.setAttribute('aria-valuenow', String(Math.round(pct)));
        };
        document.body.appendChild(bar);
        paint();
        window.addEventListener('scroll', paint, { passive: true });
        window.addEventListener('resize', paint);
    }

    function applyAppearance() {
        var prefs = appearancePrefs();
        var raw = readPrefsRaw();
        var root = document.documentElement;
        var customSurface = prefs.theme === 'custom' && isHex(prefs.themeCustom) ? prefs.themeCustom : '';
        /* A palette that declares its mode opens in it on every load, not only on the click that
           chose it: a stored dark palette came back light because the mode was written at selection
           and nothing re-applied it on the next load. The theme row still wins once it has been
           used by hand, which is what themePinned records. */
        var paletteMode = (typeof PALETTE_MODE === 'object' && PALETTE_MODE) ? PALETTE_MODE[prefs.palette] : null;
        var wantTheme = (paletteMode && !readPrefsRaw().themePinned) ? paletteMode : resolvedTheme(prefs.theme);
        setRootAttr('data-theme', customSurface ? (luminance(customSurface) > 0.35 ? 'light' : 'dark') : wantTheme);
        applyGlassTint();
        // hyt_theme is read by the i18n script and by the admin page before this shell runs. It is a
        // mirror of the store, never a second source: written here on every apply so the two agree
        // whichever one the next page load reads first.
        try { localStorage.setItem('hyt_theme', root.getAttribute('data-theme')); } catch (e) {}
        if (customSurface) {
            setRootAttr('data-surface', 'custom');
            root.style.setProperty('--hyt-surface-custom', customSurface);
        } else {
            root.removeAttribute('data-surface');
            root.style.removeProperty('--hyt-surface-custom');
        }
        var customAccent = prefs.accentColor === 'custom' && isHex(prefs.accentCustom) ? prefs.accentCustom : '';
        setRootAttr('data-accent', prefs.accentColor);
        if (customAccent) {
            root.style.setProperty('--brand', customAccent);
            root.style.setProperty('--color-primary', customAccent);
        } else {
            root.style.removeProperty('--brand');
            root.style.removeProperty('--color-primary');
        }
        setRootAttr('data-typeface', prefs.typeface);
        setRootAttr('data-type-scale', prefs.typeScale);
        setRootAttr('data-focus-ring', prefs.focusRing);
        setRootAttr('data-selection', prefs.selection);
        setRootAttr('data-transparency', prefs.transparency);
        setRootAttr('data-toast', prefs.toast);
        // The dock's own label key is the storage for this row: the panel adopts it at boot and
        // writes it only when the row actually changes, so it never creates the key for a user who
        // has not touched this row and never overrides the page's own checkbox.
        var wantLabels = prefs.dockLabels !== 'off';
        var haveLabels = dockLabelsStored();
        if (haveLabels === null ? !wantLabels : haveLabels !== wantLabels) {
            try { localStorage.setItem('hyt_dock_labels', wantLabels ? '1' : '0'); } catch (e) {}
        }
        setRootAttr('data-avatar', prefs.avatarShape);
        setRootAttr('data-density', prefs.density);
        setRootAttr('data-shadow', prefs.shadowDepth);
        setRootAttr('data-width', prefs.contentWidth);
        applyDockLabelPref();
        setRootAttr('data-palette', prefs.palette && prefs.palette !== 'none' ? prefs.palette : null);
        setRootAttr('data-glass-tint', prefs.glassTint);
        setRootAttr('data-radius', prefs.radius);
        setRootAttr('data-card-edge', prefs.cardEdge);
        setRootAttr('data-line-height', prefs.lineHeight);
        setRootAttr('data-heading-scale', prefs.headingScale);
        setRootAttr('data-heading-ink', prefs.headingInk);
        setRootAttr('data-topbar', prefs.topbar);
        applyReadingBar(prefs.readingBar);
        // The body class is the app switch as far as js/motion-pref.js is concerned, and that
        // file ORs it with the device preference, re-reading both every time it is asked. Do not
        // replace HYT_MOTION.reduced with the app value here: that dropped the device preference
        // for every canvas on the page, and with it the listener that reacts when someone changes
        // it in their settings while the page is open.
        var wantReduced = prefs.motion !== 'full';
        document.body.classList.toggle('hyt-reduced-motion', wantReduced);
        // Mirror it into the boolean the canvases and the rail checkbox read, so one press of the
        // row reaches them and so the choice is still there on the next page load.
        if (typeof raw.reducedMotion !== 'boolean' || raw.reducedMotion !== wantReduced) {
            raw.reducedMotion = wantReduced;
            try { localStorage.setItem(PIN_STORE_KEY, JSON.stringify(raw)); } catch (e) {}
        }
        // the top bar's own button must agree with the row, System included
        var themeBtn = document.getElementById('hyt-theme-btn');
        if (themeBtn) {
            var label = prefs.theme === 'system' ? 'Theme: System' : ('Theme: ' + prefs.theme.charAt(0).toUpperCase() + prefs.theme.slice(1));
            themeBtn.setAttribute('aria-label', label);
            themeBtn.title = label;
            themeBtn.setAttribute('data-theme-state', prefs.theme);
        }
    }

    function writeCustomColor(key, customKey, hex) {
        if (!isHex(hex)) return;
        var prefs = readPrefsRaw();
        prefs[key] = 'custom';
        prefs[customKey] = hex.toLowerCase();
        var write = function () {
            try { localStorage.setItem(PIN_STORE_KEY, JSON.stringify(prefs)); } catch (e) {}
            applyAppearance();
            // The dock paints its own body classes from the same store, including the two booleans
            // the panel's Motion and Density rows project onto. Re-applying here is what makes a
            // choice made in the panel reach the rail on the same click.
            if (window.HYT_UI_PREFS && typeof window.HYT_UI_PREFS.apply === 'function') window.HYT_UI_PREFS.apply();
            // A panel click has to move the settings card too: one setting, one answer, whichever
            // door it was changed at.
            if (window.HYT_SETTINGS_CARD && window.HYT_SETTINGS_CARD.redrawAll) window.HYT_SETTINGS_CARD.redrawAll();
            renderAppearance(key, 'custom');
        };
        if (key === 'theme') revealTheme(write); else write();
    }

    /* One card per palette: the three colours as a stacked bar whose widths are the share of the
       page each one covers, the name, and a corner chip drawn at that palette's radius so the
       shape reads before it is applied. */
    /* Measured, not declared: each bar is the share of a rendered courses.html at 1440 that each
       palette colour covers, counted by bucketing every sampled pixel to its nearest of the three.
       The reference draws 60/30/10 as the intent; the page a reader gets is the numbers below,
       because the surface carries the page and the accent is a button. Showing the measured share
       on the card is the only way the picture can be checked against the product. */
    /* The share the card states is the reference's own 60/30/10 - the diagram he drew twice and
       asked to see on the card. What a rendered courses.html at 1440 actually paints, counted by
       bucketing every sampled pixel to its nearest of the three colours, is surface-heavy: VOLT
       88/1/11, DRIFT 90/10/0, kareemecom blue 88/11/1, pink 89/10/0, sage 87/11/1, carbon 18/72/11.
       Those numbers are in the patch message, not on the card: the card is the design intent, the
       measurement is what the page does, and they are not the same number. */
    /* The share each card draws is what the reference's own product screen paints, measured by
       bucketing every sampled pixel to its nearest palette colour - not the 60/30/10 their cards
       print as a teaching diagram. Where a colour measured under 2% it is drawn as a swatch beside
       the bar with its number, because a 0.1% sliver reads as nothing and a bar that shows nothing
       is a lie. Colours that measured absent have no segment at all. */
    /* MEASURED SHARES, not a reference's. Every number below is the share of a rendered page that
       the colour actually paints, counted by taking a full-page screenshot of our own build at
       1440, counting each pixel at its exact RGB, and bucketing every pixel to its nearest of the
       palette's own painted tokens. Measured 11 December 2026 on the home page and the student
       dashboard, pooled across the two, demo banner excluded, at commit 5dc4caee. Four numbers per
       palette and they add to 100: ground, card, accent, ink.

       courses.html is deliberately not in the pool. Its first page is a per-tab random slice -
       catalogSeed() stores a random seed in sessionStorage, picks one of sixteen shard files with
       it and shuffles the rows - so two tabs of the same build paint different courses, different
       card heights and a document height that swings up to 165px. With courses in the pool VOLT's
       ground share moved 4.5 points between two runs. A figure a reader is told is exact has to
       come from pages that render the same way twice; home and the dashboard are identical to the
       pixel across runs.

       The accent is a family, not one hex. The primary button is a gradient and the chart bars and
       chips are tints, so the solid brand colour alone paints 0.1 to 2.1 percent. The number here
       is solid + gradient end + light tint together, which is what a reader sees.

       The colours are still read from the stylesheet - html[data-pal-card="<id>"] carries
       --pal-1/2/3/4 in system.css - so no hex lives in this script and a retuned palette moves its
       own card. Before this, --pal-1/2/3 were the reference image's colours: pal-2 disagreed with
       the card the page actually paints on all thirteen palettes, and charcoal carried the same
       hex twice. Both are fixed by pointing those tokens at what we paint. */
    var PALETTES = {
        'none':        { name: 'Current', group: 'current', radius: null, bars: [] },
        'volt': { name: 'VOLT', group: 'airborne', radius: 16, bars: [['var(--pal-1)', 66.2, 'ground'], ['var(--pal-2)', 27.8, 'card'], ['var(--pal-3)', 2.1, 'accent'], ['var(--pal-4)', 3.8, 'ink']] },
        'pearl': { name: 'PEARL', group: 'airborne', radius: 16, bars: [['var(--pal-1)', 67.5, 'ground'], ['var(--pal-2)', 26.4, 'card'], ['var(--pal-3)', 4.8, 'accent'], ['var(--pal-4)', 1.3, 'ink']] },
        'bloom': { name: 'BLOOM', group: 'airborne', radius: 16, bars: [['var(--pal-1)', 65.7, 'ground'], ['var(--pal-2)', 27.7, 'card'], ['var(--pal-3)', 4.0, 'accent'], ['var(--pal-4)', 2.5, 'ink']] },
        'drift': { name: 'DRIFT', group: 'airborne', radius: 16, bars: [['var(--pal-1)', 59.5, 'ground'], ['var(--pal-2)', 33.6, 'card'], ['var(--pal-3)', 4.2, 'accent'], ['var(--pal-4)', 2.6, 'ink']] },
        'blue': { name: 'BLUE', group: 'kareem', radius: 3, bars: [['var(--pal-1)', 51.7, 'ground'], ['var(--pal-2)', 30.0, 'card'], ['var(--pal-3)', 2.6, 'accent'], ['var(--pal-4)', 15.7, 'ink']] },
        'pink': { name: 'PINK', group: 'kareem', radius: 3, bars: [['var(--pal-1)', 64.3, 'ground'], ['var(--pal-2)', 28.7, 'card'], ['var(--pal-3)', 4.0, 'accent'], ['var(--pal-4)', 2.9, 'ink']] },
        'sage': { name: 'SAGE', group: 'earthy', radius: 12, bars: [['var(--pal-1)', 54.1, 'ground'], ['var(--pal-2)', 27.6, 'card'], ['var(--pal-3)', 4.0, 'accent'], ['var(--pal-4)', 14.3, 'ink']] },
        'brown': { name: 'BROWN', group: 'earthy', radius: 12, bars: [['var(--pal-1)', 51.8, 'ground'], ['var(--pal-2)', 29.3, 'card'], ['var(--pal-3)', 5.8, 'accent'], ['var(--pal-4)', 13.1, 'ink']] },
        'lime': { name: 'LIME', group: 'app', radius: 18, bars: [['var(--pal-1)', 57.5, 'ground'], ['var(--pal-2)', 35.6, 'card'], ['var(--pal-3)', 4.7, 'accent'], ['var(--pal-4)', 2.2, 'ink']] },
        'lavender': { name: 'LAVENDER', group: 'app', radius: 18, bars: [['var(--pal-1)', 51.7, 'ground'], ['var(--pal-2)', 29.0, 'card'], ['var(--pal-3)', 4.7, 'accent'], ['var(--pal-4)', 14.5, 'ink']] },
        'night-violet': { name: 'NIGHT VIOLET', group: 'app', radius: 18, bars: [['var(--pal-1)', 58.5, 'ground'], ['var(--pal-2)', 34.4, 'card'], ['var(--pal-3)', 5.6, 'accent'], ['var(--pal-4)', 1.5, 'ink']] },
        'oat': { name: 'OAT', group: 'app', radius: 18, bars: [['var(--pal-1)', 51.8, 'ground'], ['var(--pal-2)', 29.0, 'card'], ['var(--pal-3)', 5.3, 'accent'], ['var(--pal-4)', 13.8, 'ink']] },
        'charcoal': { name: 'CHARCOAL', group: 'app', radius: 18, bars: [['var(--pal-1)', 51.8, 'ground'], ['var(--pal-2)', 41.3, 'card'], ['var(--pal-3)', 4.3, 'accent'], ['var(--pal-4)', 2.6, 'ink']] },
    };
    /* A palette is judged in the mode it was drawn for. Eight of the thirteen are dark grounds and
       five are light, and a palette opened in the wrong mode is the palette not working at all, so
       choosing one opens its own mode instead of leaving the visitor to find out. The theme row
       still works afterwards: this only writes the mode at the moment of choosing. */
    var PALETTE_MODE = {
        'volt': 'dark', 'pearl': 'dark', 'bloom': 'dark', 'drift': 'dark', 'pink': 'dark',
        'lime': 'dark', 'night-violet': 'dark', 'charcoal': 'dark',
        'blue': 'light', 'sage': 'light', 'brown': 'light', 'lavender': 'light', 'oat': 'light'
    };

    var PALETTE_GROUPS = [['airborne', 'Airborne'], ['kareem', 'kareemecom'], ['earthy', 'Sorrel and Brown'], ['app', 'The app, five colourways']];

    /* One decimal for every figure, including 35.0 and 14.0: four numbers that disagree about how
       precise they are read as four different measurements, and these are one. */
    function share(n) {
        return (Math.round(n * 10) / 10).toFixed(1) + '%';
    }

    function paletteCard(id, label, current, groupLabel) {
        var p = PALETTES[id] || { bars: [], radius: null };
        var on = String(current) === String(id);
        /* The card is the picture: the name on top, then a strip whose segments are the palette's
           own colours at the share each one paints, then the same four numbers written out under
           it, each beside a dot in its own colour so a reader can match a number to a segment. The
           strip and the numbers are one reading of one measurement, so the picture can be checked
           against the figures without trusting either alone. The widths come from the bars array
           and the tokens from the stylesheet, so no hex lives here. */
        var hasBars = !!(p.bars && p.bars.length);
        var strip = hasBars
            ? '<span class="hyt-pal-bar" aria-hidden="true">' + p.bars.map(function (b) {
                return '<i style="background:' + b[0] + ';flex:' + b[1] + ' 0 0"></i>';
            }).join('') + '</span>'
            : '<span class="hyt-pal-bar is-none" aria-hidden="true"></span>';
        /* Every colour carries its own number, not only a sub-two-percent swatch: a 0.1% sliver and
           a 0.1% figure say the same thing, and a figure is the one that can be added up. */
        var legend = hasBars
            ? '<span class="hyt-pal-legend" aria-hidden="true">' + p.bars.map(function (b) {
                return '<span class="hyt-pal-leg"><i class="hyt-pal-dot" style="background:' + b[0] + '"></i>' + share(b[1]) + '</span>';
            }).join('') + '</span>'
            : '<span class="hyt-pal-note">as it is now</span>';
        var chip = p.radius
            ? '<span class="hyt-pal-chip" aria-hidden="true" style="border-radius:' + p.radius + 'px"></span>'
            : '<span class="hyt-pal-chip is-none" aria-hidden="true"></span>';
        return (groupLabel ? '<span class="hyt-pal-group">' + groupLabel + '</span>' : '')
            + '<button type="button" role="radio" aria-checked="' + on + '" data-pal-card="' + id + '" class="hyt-pal-card sys-press' + (on ? ' is-on' : '') + '" data-value="' + id + '">'
            + '<span class="hyt-pal-head">' + chip + '<span class="hyt-pal-name">' + label + '</span>'
            // A ring alone is a colour, and the card is a block of colour: the tick is the part that
            // survives a monochrome screen. The selection itself is aria-checked, which every
            // screen reader already announces - a hidden "selected" word on top of it would make
            // the card read "SAGE, selected, selected".
            + (on ? '<span class="hyt-pal-tick" aria-hidden="true">&#10003;</span>' : '')
            + '</span>'
            + strip + legend + '</button>';
    }

    function specimenCard(key, prefs) {
        var sp = SPECIMENS[key];
        return '<button type="button" class="hyt-spec sys-press' + (prefs.typeface === key ? ' is-selected' : '') + '" role="radio" aria-checked="' + (prefs.typeface === key) + '" data-value="' + key + '">'
            + '<span class="hyt-spec-name" style="font-family:' + sp.display + ';font-weight:' + sp.weight + '">' + sp.name + '</span>'
            + '<span class="hyt-spec-head" style="font-family:' + sp.display + ';font-weight:' + sp.weight + '">Verified internships, matched to your roadmap</span>'
            + '<span class="hyt-spec-body" style="font-family:' + sp.body + '">Every course you finish moves a skill forward.</span>'
            + '<span class="hyt-spec-chips"><span>' + sp.chips + '</span></span>'
            + '</button>';
    }

    // One changed row, not twenty: flip the checked option and move the tab stop, which leaves the
    // rest of the panel's DOM - and its blurred backing layer - untouched.
    function updateRowState(key, value) {
        var rowEl = document.querySelector('.hyt-appear-row[data-row="' + key + '"]');
        if (!rowEl) { renderAppearance(key, value); return; }
        [].slice.call(rowEl.querySelectorAll('[data-value]')).forEach(function (b) {
            var on = b.getAttribute('data-value') === value;
            /* The lit pill is the only thing that tells a person their press landed. It used to be
               written at render time only, so the value applied to the page while the highlight sat
               on the old choice until a reload. Move it with the value. */
            var litClass = b.classList.contains('hyt-spec') ? 'is-selected' : 'is-on';
            b.classList.toggle(litClass, on);
            b.setAttribute('aria-checked', on ? 'true' : 'false');
            b.tabIndex = on ? 0 : -1;
        });
        var again = rowEl.querySelector('[data-value="' + value + '"]');
        if (again && again.focus) again.focus();
    }

    // [title, note, weight, keys]. The keys are the rows' own keys, so a row added by another patch
    // joins a group by adding one string here.
    var APPEARANCE_GROUPS = [
        ['Appearance', '', 'lead',
            ['theme', 'palette', 'accentColor', 'typeface', 'typeScale', 'headingScale', 'headingInk']],
        ['Surface', 'What the page sits on, and how far it sits off it.', 'standard',
            ['transparency', 'glassTint', 'shadowDepth', 'cardEdge', 'radius']],
        ['Layout', 'Space, size and shape.', 'standard',
            ['contentWidth', 'density', 'lineHeight', 'dockLabels', 'avatarShape', 'topbar', 'readingBar']],
        ['Motion', '', 'compact',
            ['themeTransition', 'motion']],
        ['Access', '', 'compact',
            ['focusRing', 'selection']],
        ['Feedback', '', 'compact',
            ['toast']]
    ];

    function renderAppearance(focusRow, focusValue) {
        var host = document.getElementById('hyt-appearance');
        if (!host) return;
        var prefs = appearancePrefs();
        // A row only renders if it can change something visible. Glass tint has no token of its
        // own until the dock lane's stylesheet is loaded, and a switch that changes nothing is
        // worse than an absent one.
        var cssHas = function (name) {
            try { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() !== ''; } catch (e) { return false; }
        };
        // --glass-tint is written by this panel, so testing it would be self-fulfilling: the row
        // would appear the first time it painted its own token. The gate is the dock lane's own
        // alias, which only exists once its stylesheet is loaded and actually paints the glass.
        // Background material was a record here and never a feature: --material-layer is an alias
        // for --glass-tint with one value per theme, no stylesheet ever read a [data-material]
        // selector, and the three presets would all have painted the same tint. The record is gone
        // rather than gated, so the registry and the page carry the same number.
        var available = { glassTint: cssHas('--material-layer') };
        // Table stripes only renders where there is a table to stripe. The pages that carry the
        // panel are not all tables - the student workspace has none - and a row that changes
        // nothing on the page it is standing on is the one thing this panel must not do.
        available.tables = !!document.querySelector('table');
        var rowHtml = {};
        var rowOrder = [];
        APPEARANCE_ROWS.forEach(function (row) {
            if (available[row.key] === false) return;
            var current = prefs[row.key];
            rowOrder.push(row.key);
            var rowOut = '<div class="hyt-appear-row" data-row="' + row.key + '">'
                + '<div class="hyt-appear-copy"><span class="hyt-appear-label">' + row.label + '</span>'
                + '<span class="hyt-appear-caption">' + row.caption + '</span></div>'
                + '<div class="hyt-appear-control">';
            /* The custom color is the last choice in its row, so it belongs inside the same pill
               group as the presets. As a sibling it wrapped to a line of its own and read as a
               leftover rather than a fourth option. */
            var customHtml = '';
            if (row.customKey) {
                var customOn0 = String(current) === 'custom';
                var shown0 = customOn0 && isHex(prefs[row.customKey]) ? prefs[row.customKey] : (row.key === 'theme' ? 'var(--neutral-50)' : 'var(--brand-600)');
                customHtml = '<label class="hyt-color' + (customOn0 ? ' is-on' : '') + '" data-value="custom">'
                    + '<input type="color" value="' + shown0 + '" aria-label="' + row.customLabel + '" aria-checked="' + customOn0 + '" role="radio" data-custom="' + row.key + '">'
                    + '<span>' + row.customLabel + '</span></label>';
            }
            if (row.specimen) {
                rowOut += '<div class="hyt-spec-row" role="radiogroup" aria-label="' + row.label + '">'
                    + row.options.map(function (o) { return specimenCard(o[0], prefs); }).join('')
                    + '</div>';
            } else if (row.gallery) {
                var seen = {};
                rowOut += '<div class="hyt-pal-row" role="radiogroup" aria-label="' + row.label + '">'
                    + row.options.map(function (o) {
                        var p = PALETTES[o[0]] || {};
                        var g = p.group || 'current';
                        var label = seen[g] ? null : (PALETTE_GROUPS.filter(function (x) { return x[0] === g; })[0] || [g, ''])[1];
                        seen[g] = 1;
                        return paletteCard(o[0], o[1], current, label);
                    }).join('')
                    + '</div>';
            } else {
                rowOut += '<div class="hyt-seg" role="radiogroup" aria-label="' + row.label + '">'
                    + row.options.map(function (o) {
                        var on = String(current) === String(o[0]);
                        return '<button type="button" role="radio" aria-checked="' + on + '" class="hyt-seg-btn sys-press' + (on ? ' is-on' : '') + '" data-value="' + o[0] + '">' + o[1] + '</button>';
                    }).join('')
                    + customHtml + '</div>';
            }
            rowHtml[row.key] = rowOut + '</div></div>';
        });
        // Sections, not one list, and not six equal ones. Appearance leads at full width because it
        // holds the specimens and the two color rows; Surface and Layout are the working middle;
        // Motion, Access and Feedback are short enough to sit quieter, with no rules between rows and
        // a smaller label. A row's group comes from its key, never from its value, so the panel cannot
        // rearrange itself while it is being used, and a row nobody has claimed still renders under
        // Other instead of disappearing.
        var used = {};
        var groups = '';
        APPEARANCE_GROUPS.forEach(function (g) {
            var keys = g[3].filter(function (k) { return rowHtml[k] !== undefined; });
            if (!keys.length) return;
            // The lead group has no heading of its own: the panel's own title is its heading, and a
            // second "Appearance" directly under it says nothing twice.
            var titled = g[2] !== 'lead';
            groups += '<section class="hyt-appear-group is-' + g[2] + '" aria-label="' + g[0] + '">'
                + (titled ? '<h3 class="hyt-appear-group-title"><span>' + g[0] + '</span></h3>' : '')
                + (titled && g[1] ? '<p class="hyt-appear-group-note">' + g[1] + '</p>' : '')
                + '<div class="hyt-appear-group-body">'
                + keys.map(function (k) { used[k] = 1; return rowHtml[k]; }).join('')
                + '</div></section>';
        });
        var rest = rowOrder.filter(function (k) { return !used[k]; });
        if (rest.length) {
            groups += '<section class="hyt-appear-group is-standard" aria-label="Other">'
                + '<h3 class="hyt-appear-group-title"><span>Other</span></h3>'
                + '<div class="hyt-appear-group-body">'
                + rest.map(function (k) { return rowHtml[k]; }).join('')
                + '</div></section>';
        }
        host.innerHTML = '<div class="hyt-appear-head"><h2>Appearance</h2>'
            + '<p>These change the site itself. They follow you from page to page.</p></div>'
            + '<div class="hyt-appear-groups">' + groups + '</div>';
        host.querySelectorAll('.hyt-appear-row').forEach(function (rowEl) {
            var key = rowEl.getAttribute('data-row');
            var row = APPEARANCE_ROWS.filter(function (r) { return r.key === key; })[0] || {};
            // One wiring block per radiogroup, so the segmented rows and the typeface specimens behave
            // the same way: one tab stop each, arrows move the choice, and a click writes the value.
            [].slice.call(rowEl.querySelectorAll('[role="radiogroup"]')).forEach(function (group) {
                var buttons = [].slice.call(group.querySelectorAll('[data-value]'));
                // When a custom color is in effect no preset is checked, so the first preset keeps the
                // tab stop; otherwise the presets would be unreachable from the keyboard.
                var anyChecked = buttons.some(function (b) { return b.getAttribute('aria-checked') === 'true'; });
                buttons.forEach(function (btn, i) {
                    var on = btn.getAttribute('aria-checked') === 'true' || (!anyChecked && i === 0);
                    btn.tabIndex = on ? 0 : -1;
                    btn.addEventListener('click', function () {
                        var val = btn.getAttribute('data-value');
                        if (val === 'custom') return;
                        writeAppearance(key, val, function () { updateRowState(key, val); }, row.customKey, btn);
                    });
                });
                group.addEventListener('keydown', function (e) {
                    var k = e.key;
                    var step = (k === 'ArrowRight' || k === 'ArrowDown') ? 1 : (k === 'ArrowLeft' || k === 'ArrowUp') ? -1 : 0;
                    if (step === 0 && k !== 'Home' && k !== 'End') return;
                    var idx = buttons.indexOf(document.activeElement);
                    e.preventDefault();
                    if (idx < 0) idx = buttons.findIndex(function (b) { return b.getAttribute('aria-checked') === 'true'; });
                    if (idx < 0) idx = 0;
                    var next = k === 'Home' ? 0 : k === 'End' ? buttons.length - 1 : (idx + step + buttons.length) % buttons.length;
                    var target = buttons[next];
                    if (!target) return;
                    writeAppearance(key, target.getAttribute('data-value'), function () {
                        updateRowState(key, target.getAttribute('data-value'));
                    }, row.customKey, target);
                });
            });
            var colorInput = rowEl.querySelector('input[type="color"]');
            if (colorInput && row.customKey) {
                var applyColor = function () { writeCustomColor(key, row.customKey, colorInput.value); };
                colorInput.addEventListener('input', applyColor);
                colorInput.addEventListener('change', applyColor);
            }
        });
        // A re-render replaces the buttons, so keyboard focus has to be put back on the option
        // that was just chosen or the next Tab press starts from the top of the page again.
        if (focusRow && focusValue) {
            var again = host.querySelector('.hyt-appear-row[data-row="' + focusRow + '"] [data-value="' + focusValue + '"]');
            if (again) (focusValue === 'custom' ? again.querySelector('input') || again : again).focus();
        }
    }

    /* The theme has two writers: this panel stores the whole appearance object, and the i18n theme
       dropdown knows only the hyt_theme key. Every apply mirrors the resolved theme into that key,
       so when the two disagree the key is the later write. Adopt it once at boot, before the first
       apply, or the stored default repaints the page light over a dark choice already made and the
       mirror is overwritten with it. A custom surface and the system choice cannot be expressed in
       the key (it holds what they resolved to), so those two are left alone. */
    function adoptThemeKey() {
        var key = null;
        try { key = localStorage.getItem('hyt_theme'); } catch (e) { return; }
        if (!key) return;
        var prefs = readPrefsRaw();
        if (prefs.theme === 'custom' || prefs.theme === 'system') return;
        if (prefs.theme === key) return;
        prefs.theme = key;
        try { localStorage.setItem(PIN_STORE_KEY, JSON.stringify(prefs)); } catch (e) {}
    }


    // ── Settings card rows ───────────────────────────────────────────────────
    // The settings section used to hold two selects and five checkboxes beside the Appearance
    // panel's named pills, which read as two systems on one page. A row here is the panel's row:
    // a label, a caption, and a group of pills with one current value. Motion and Density are the
    // panel's fields written through the panel's writer; Sidebar style, Liquid glass and the
    // notification rows have no panel row and write the store directly. Nothing here writes a key
    // the panel does not read, so there is one answer per setting and one door per answer.
    var SETTINGS_CARD_ROWS = {};
    function prefRowHtml(row) {
        var cur = String(row.current());
        return '<div class="hyt-appear-row" data-row="' + row.key + '">'
            + '<div class="hyt-appear-copy"><span class="hyt-appear-label">' + row.label + '</span>'
            + '<span class="hyt-appear-caption">' + row.caption + '</span></div>'
            + '<div class="hyt-appear-control"><div class="hyt-seg" role="radiogroup" aria-label="' + row.label + '">'
            + row.options.map(function (o) {
                var on = cur === String(o[0]);
                return '<button type="button" role="radio" aria-checked="' + (on ? 'true' : 'false') + '"'
                    + ' class="hyt-seg-btn sys-press' + (on ? ' is-on' : '') + '" data-value="' + o[0] + '">' + o[1] + '</button>';
            }).join('')
            + '</div></div></div>';
    }
    function mountSettingsCard(spec) {
        var rows = [];
        // Resolved on use, not at mount: this card is drawn on DOMContentLoaded and the dock that
        // owns the store may not have run yet, which made every row that reads it fall back to its
        // default and then write nothing at all.
        var ui = function () { return window.HYT_UI_PREFS || null; };
        var boolKey = function (k, dflt) {
            var st = ui();
            if (!st) return dflt;
            var v = st.get()[k];
            return v === undefined ? dflt : v;
        };
        rows.push({ key: 'sidebarMode', label: 'Sidebar style',
            caption: 'The rail beside the page: an icon dock, or an expanded sidebar with names.',
            options: [['compact', 'Icon dock'], ['expanded', 'Expanded sidebar']],
            current: function () { var st = ui(); return (st && st.get().sidebarMode) || 'compact'; },
            write: function (v) { var st = ui(); if (st) st.save({ sidebarMode: v }); } });
        rows.push({ key: 'liquidGlass', label: 'Liquid glass',
            caption: 'The frosted blur behind the dock, the bar and the panels.',
            options: [['on', 'Frosted'], ['off', 'Solid']],
            current: function () { return boolKey('liquidGlass', false) ? 'on' : 'off'; },
            write: function (v) { var st = ui(); if (st) st.save({ liquidGlass: v === 'on' }); } });
        rows.push({ key: 'motion', label: 'Motion',
            caption: 'Animation across the site, including the canvases and the theme sweep.',
            options: [['full', 'Full'], ['reduced', 'Reduced'], ['off', 'Off']],
            current: function () { return appearancePrefs().motion; },
            write: function (v) { writeAppearance('motion', v); } });
        rows.push({ key: 'dockLabels', label: 'Rail labels',
            caption: 'The name of a rail icon on hover. On by default, on every workspace rail on this device.',
            options: [['on', 'Shown'], ['off', 'Hidden']],
            current: function () { return appearancePrefs().dockLabels; },
            write: function (v) {
                try { localStorage.setItem('hyt_dock_labels', v === 'on' ? '1' : '0'); } catch (e) {}
                document.body.classList.toggle('hyt-dock-labels-off', v !== 'on');
                writeAppearance('dockLabels', v);
            } });
        (spec.notify || []).forEach(function (n) {
            rows.push({ key: n[0], label: n[1], caption: n[2],
                options: [['on', 'On'], ['off', 'Off']],
                current: function () { return boolKey(n[0], true) ? 'on' : 'off'; },
                write: function (v) { var st = ui(); var o = {}; o[n[0]] = v === 'on'; if (st) st.save(o); } });
        });
        // Density is not a row here: the Appearance panel above carries the one Density control,
        // and a second one on the same page is the duplication this card was rebuilt to end.
        var PREF_ROW_COUNT = rows.length - (spec.notify || []).length;
        var draw = function () {
            var host = document.getElementById(spec.rowsHost);
            if (host) host.innerHTML = rows.slice(0, PREF_ROW_COUNT).map(prefRowHtml).join('');
            var nh = document.getElementById(spec.notifyHost);
            if (nh) nh.innerHTML = rows.slice(PREF_ROW_COUNT).map(prefRowHtml).join('');
        };
        var pick = function (e) {
            var btn = e.target && e.target.closest ? e.target.closest('.hyt-seg-btn') : null;
            if (!btn) return;
            var rowEl = btn.closest('.hyt-appear-row');
            if (!rowEl) return;
            var key = rowEl.getAttribute('data-row');
            var row = rows.filter(function (r) { return r.key === key; })[0];
            if (!row) return;
            rowEl.querySelectorAll('.hyt-seg-btn').forEach(function (b) {
                var on = b === btn;
                b.classList.toggle('is-on', on);
                b.setAttribute('aria-checked', on ? 'true' : 'false');
            });
            row.write(btn.getAttribute('data-value'));
            // The panel's own writer repaints its tokens; both surfaces then redraw from the store,
            // so a change made in either place shows in both without a reload.
            if (window.HYT_APPEARANCE_REFRESH) window.HYT_APPEARANCE_REFRESH();
            setTimeout(draw, 0);
        };
        draw();
        [spec.rowsHost, spec.notifyHost].forEach(function (id) {
            var host = document.getElementById(id);
            if (host && !host.__hytPrefBound) { host.__hytPrefBound = 1; host.addEventListener('click', pick); }
        });
        SETTINGS_CARD_ROWS[spec.rowsHost] = draw;
    }
    window.HYT_SETTINGS_CARD = {
        mount: mountSettingsCard,
        redraw: function (id) { if (SETTINGS_CARD_ROWS[id]) SETTINGS_CARD_ROWS[id](); },
        // Every card on the page, for a write that came from the panel.
        redrawAll: function () { Object.keys(SETTINGS_CARD_ROWS).forEach(function (id) { SETTINGS_CARD_ROWS[id](); }); }
    };

    // The panel's rows are drawn from the store, so a choice made in the settings card has to redraw
    // them: two controls on one page showing two different values for one setting is the bug this
    // whole surface is being fixed for.
    window.HYT_APPEARANCE_REFRESH = function () { renderAppearance(); };
    function mountAppearance() {
        adoptThemeKey();
        // The tokens go on <html> and the motion class on <body>, so they are the page's, not the
        // panel's. Applying them before the section is looked for means a stored choice paints on
        // every page, including the ones whose settings section is drawn later or never exists.
        // Before this, a stored Reduced motion was lost on reload until the panel was opened.
        applyAppearance();
        var section = document.querySelector('[data-ws-section="settings"]');
        if (!section) return;
        var host = document.getElementById('hyt-appearance');
        if (!host) {
            host = document.createElement('div');
            host.id = 'hyt-appearance';
            host.className = 'hyt-panel-card hyt-appearance';
            // The section opens on the person: the card is mounted where the page says it goes,
            // which is under the profile block, not in front of the section heading. A page with
            // no slot keeps the old placement rather than losing the card.
            var slot = section.querySelector('#hyt-appearance-slot');
            if (slot && slot.parentNode) slot.parentNode.replaceChild(host, slot);
            else section.insertBefore(host, section.firstChild);
        }
        renderAppearance();
        if (window.matchMedia) {
            try {
                window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
                    if (appearancePrefs().theme === 'system') applyAppearance();
                });
            } catch (e) {}
        }
        if (window.MutationObserver) {
            try {
                new MutationObserver(function () { applyGlassTint(); })
                    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
            } catch (e) {}
        }
    }

    window.HYT_APPEARANCE = { render: renderAppearance, apply: applyAppearance, prefs: appearancePrefs };

    function initBarPins() {
        var menu = accountMenuIn(document.getElementById('hyt-shared-topbar') || document);
        if (menu && menu.getAttribute('data-hyt-pins-bound') === '1') {
            /* Mounted a second time on the same page (the session arrived late and the bar was
               redrawn). The listeners are delegated on the menu element, so they are already
               right; only the marks need repainting. */
            renderBarPins({});
            syncBell();
            return;
        }
        if (menu) menu.setAttribute('data-hyt-pins-bound', '1');
        if (menu) {
            menu.addEventListener('click', function (e) {
                var pin = e.target.closest && e.target.closest('.hyt-account-menu-pin');
                if (pin) {
                    e.preventDefault();
                    e.stopPropagation();
                    togglePin(pin.getAttribute('data-pin'));
                    return;
                }
                var notif = e.target.closest && e.target.closest('#hyt-account-menu-notif');
                if (notif) {
                    e.preventDefault();
                    e.stopPropagation();
                    menu.hidden = true;
                    var chip = document.getElementById('hyt-ws-profile-chip');
                    if (chip) chip.setAttribute('aria-expanded', 'false');
                    if (window.HYT_NOTIFICATIONS && window.HYT_NOTIFICATIONS.openPanel) window.HYT_NOTIFICATIONS.openPanel(notif);
                }
            });
            // Right-click on a row is the shortcut to the same pin action.
            menu.addEventListener('contextmenu', function (e) {
                var row = e.target.closest && e.target.closest('.hyt-account-menu-row');
                if (!row) return;
                e.preventDefault();
                togglePin(row.getAttribute('data-menu-key'));
            });
        }
        renderBarPins({});
        syncBell();
    }

    window.HYT_BAR = {
        pinned: pinnedKeys,
        toggle: togglePin,
        render: renderBarPins,
        syncBell: syncBell
    };

    // The theme is written by more than one control - the bar's own button and the appearance row -
    // so the clock is driven off the attribute itself rather than off any one handler. When
    // data-theme changes, every layer animates on the same duration and easing for that window,
    // and the class comes off again when the last of them would have finished.
    function wrapBarThemeButton() {
        var btn = document.getElementById('hyt-theme-btn');
        if (!btn || btn.__hytWrapped) return;
        var original = btn.onclick;
        if (typeof original !== 'function') return;
        btn.onclick = null;
        btn.__hytWrapped = true;
        btn.addEventListener('click', function (e) {
            revealTheme(function () { original.call(btn, e); });
        });
    }

    function watchThemeClock() {
        if (window.__hytThemeClock) return;
        var root = document.documentElement;
        var timer = 0;
        var last = root.getAttribute('data-theme');
        var obs = new MutationObserver(function () {
            var now = root.getAttribute('data-theme');
            if (now === last) return;
            last = now;
            if (motionReduced()) return;
            root.classList.add('hyt-theme-anim');
            clearTimeout(timer);
            var ms = parseInt(getComputedStyle(root).getPropertyValue('--hyt-theme-dur'), 10) || 280;
            timer = setTimeout(function () { root.classList.remove('hyt-theme-anim'); }, ms + 40);
        });
        obs.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
        window.__hytThemeClock = obs;
    }

    // The bar's theme button is i18n's, not this shell's: it writes hyt_theme and data-theme and
    // announces it with hyt:themeChanged. The panel's store knew nothing about it, so on the next
    // load the panel put its own stale theme back and the button's choice was lost. Rather than have
    // the panel read hyt_theme as well - which is how you end up with two sources and then three -
    // the announcement is adopted into the store, and from then on there is one value.
    function syncThemeStore() {
        if (window.__hytThemeSync) return;
        window.__hytThemeSync = true;
        window.addEventListener('hyt:themeChanged', function (e) {
            var announced = e && e.detail && e.detail.theme;
            if (!announced) return;
            var mode = /^(dark|abyss|reef|nebula|ember)$/.test(announced) ? 'dark' : 'light';
            var prefs = appearancePrefs();
            if (resolvedTheme(prefs.theme) === mode) return;
            var raw = readPrefsRaw();
            raw.theme = mode;
            try { localStorage.setItem(PIN_STORE_KEY, JSON.stringify(raw)); } catch (err) {}
            applyAppearance();
            renderAppearance();
        });
    }

    // The rail pages carry their own dock-labels checkbox, which writes the key directly. It keeps
    // working by writing the store as well, so the panel row shows what the checkbox did.
    function bindDockLabelToggles() {
        [].slice.call(document.querySelectorAll('.dock-labels-toggle')).forEach(function (t) {
            if (t.__hytBound) return;
            t.__hytBound = true;
            t.addEventListener('change', function () {
                var raw = readPrefsRaw();
                raw.dockLabels = t.checked ? 'on' : 'off';
                try { localStorage.setItem(PIN_STORE_KEY, JSON.stringify(raw)); } catch (e) {}
                applyDockLabelPref();
                // the panel row reports the value, so it has to be re-rendered to report the new one
                renderAppearance();
            });
        });
    }

    function applyDockLabelPref() {
        try {
            var v = localStorage.getItem('hyt_dock_labels');
            var on = v === null ? true : v === '1';
            document.body.classList.toggle('hyt-dock-labels-off', !on);
            // rail-prepaint.js reads the key once in <head> and nothing writes this attribute at
            // runtime, so without this line the row only reaches the rail after a reload.
            document.documentElement.setAttribute('data-rail-labels', on ? 'on' : 'off');
            // The rail pages carry their own checkbox for this; it reads the same key, so it shows
            // the same state as the panel row instead of drifting from it.
            document.querySelectorAll('.dock-labels-toggle').forEach(function (t) { t.checked = on; });
        } catch (e) {}
    }

    /* ── One mount for every page ──────────────────────────────────────────────
       A page names its role and carries no bar markup of its own:

         <html data-page-role="public">          (or student | employer | admin)
         <div id="hyt-shell"></div>
         <script src="js/shell.js"></script>

       The role decides the mode. student, employer and admin have a workspace behind
       them: their bar opens sections of the page it is on, and the page calls
       mountWorkspace so its sections and dock come up with it. Anything else gets the
       public bar, whose rows are links to the workspace pages. One bar, one chip id,
       one menu id, the same five rows, whichever page it is on - before this there were
       three bars in three files and no two pages agreed on the account area.
    */
    var WORKSPACE_ROLES = ['student', 'employer', 'admin'];

    function pageRole() {
        var attr = document.documentElement.getAttribute('data-page-role');
        if (!attr && document.body) attr = document.body.getAttribute('data-page-role');
        return String(attr || 'public').toLowerCase();
    }

    /* Where the site root is. 404.html is served at whatever address was mistyped, so it
       works the root out for itself and publishes it as HYT_SITE_ROOT; every other page
       can be trusted to know its own depth. */
    function shellPaths() {
        if (window.HYT_SITE_ROOT) {
            var root = String(window.HYT_SITE_ROOT);
            return { homeHref: root + 'index.html', navPrefix: root + 'pages/', assetPrefix: root };
        }
        if (/\/pages\/[^/]*$/.test(window.location.pathname)) {
            return { homeHref: '../index.html', navPrefix: '', assetPrefix: '../' };
        }
        return { homeHref: 'index.html', navPrefix: 'pages/', assetPrefix: '' };
    }

    function displayName(user) {
        var name = String((user && (user.name || user.fullName)) || '').trim();
        if (name) return name;
        var email = String((user && user.email) || '');
        return email ? email.split('@')[0] : 'Account';
    }

    function initialOf(user) { return (displayName(user).charAt(0) || '?').toUpperCase(); }

    /* The chip prints the account's name. It is the same string on every page, so the same
       account is the same chip; the stylesheet is what keeps it from overflowing. */
    function chipName(user) { return displayName(user); }

    /* The bar's own search field, wired to the same module the workspace bar used. The
       module lives in catalog-store.js, which loads after this file on most pages, so a
       page that has not loaded it yet gets the wiring on load instead. */
    function mountSearch() {
        if (!window.HYT_TOPBAR_SEARCH || typeof window.HYT_TOPBAR_SEARCH.mount !== 'function') return false;
        try {
            window.HYT_TOPBAR_SEARCH.mount({ inputId: 'hyt-topbar-search-input', dropdownId: 'hyt-topbar-search-dropdown' });
        } catch (e) { return false; }
        return true;
    }

    /* The phone bar is one row: brand, the icons and the chip. The search field does not fit in
       it, so the icon opens the same field over the bar - it does not push the dock or the page,
       and Escape or a press outside closes it. Above 768 the field is always there and the icon
       is not drawn. */
    function bindPhoneSearch(host) {
        var toggle = document.getElementById('hyt-search-toggle');
        var form = document.getElementById('hyt-ws-search-form');
        var bar = host.querySelector('.hyt-ws-topbar');
        if (!toggle || !form || !bar) return;
        var input = document.getElementById('hyt-topbar-search-input');
        function setOpen(on) {
            bar.classList.toggle('is-search-open', on);
            toggle.setAttribute('aria-expanded', on ? 'true' : 'false');
            if (on && input) { try { input.focus(); } catch (e) {} }
        }
        toggle.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(!bar.classList.contains('is-search-open'));
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && bar.classList.contains('is-search-open')) setOpen(false);
        });
        document.addEventListener('pointerdown', function (e) {
            if (!bar.classList.contains('is-search-open')) return;
            if (form.contains(e.target) || toggle.contains(e.target)) return;
            setOpen(false);
        }, true);
    }

    function mount(hostOrOpts, maybeOpts) {
        var opts = {};
        var host = null;
        if (hostOrOpts && hostOrOpts.nodeType === 1) { host = hostOrOpts; opts = maybeOpts || {}; }
        else { opts = hostOrOpts || {}; }
        host = host || document.getElementById('hyt-shell');
        if (!host) return null;

        var role = String(opts.role || pageRole()).toLowerCase();
        var isWorkspace = WORKSPACE_ROLES.indexOf(role) >= 0 && !opts.public;
        var paths = shellPaths();
        var user = opts.user || sessionUser();

        /* A page that still carries a bar of its own would draw two. They are gone from the
           markup; this is what keeps a page added later from quietly reintroducing one. */
        Array.prototype.forEach.call(
            document.querySelectorAll('#hyt-shared-topbar, header.hyt-ws-topbar, nav.landing-nav, header.landing-nav, header.auth-top-bar'),
            function (el) { if (!host.contains(el)) el.remove(); }
        );

        host.innerHTML = renderTopbar(role, role.charAt(0).toUpperCase() + role.slice(1), {
            public: !isWorkspace,
            guest: !user,
            accountName: user ? chipName(user) : 'Sign in',
            accountInitial: user ? initialOf(user) : '?',
            homeHref: opts.homeHref || paths.homeHref,
            navPrefix: opts.navPrefix != null ? opts.navPrefix : paths.navPrefix,
            assetPrefix: opts.assetPrefix || paths.assetPrefix,
            accountHref: opts.accountHref || paths.navPrefix + 'auth.html'
        });
        host.setAttribute('data-hyt-mounted', '1');

        /* Signed out, the chip is the way to the sign-in page on every page, not a button
           that opens a menu about an account nobody has. The workspace bar draws it as a
           button, so it is swapped for the same anchor the public bar already draws. */
        if (!user) {
            var chip = document.getElementById('hyt-ws-profile-chip');
            if (chip && chip.tagName === 'BUTTON') {
                var signIn = document.createElement('a');
                signIn.className = 'hyt-ws-avatar-chip';
                signIn.id = 'hyt-ws-profile-chip';
                signIn.setAttribute('data-guest', '1');
                signIn.setAttribute('aria-label', 'Sign in');
                signIn.setAttribute('href', opts.accountHref || paths.navPrefix + 'auth.html');
                signIn.innerHTML = '<span class="hyt-ws-avatar-img" id="hyt-ws-avatar-box">' + GUEST_GLYPH + '</span>'
                    + '<span id="hyt-ws-user-name">Sign in</span>';
                chip.replaceWith(signIn);
            }
        }

        /* The name, the initial and the demo mark, so the same account is the same chip on
           every page. The workspace controller sets the same three on its own pages; doing it
           here as well is what stops the catalogue from being the odd one out. */
        if (user) {
            var box = document.getElementById('hyt-ws-avatar-box');
            var label = document.getElementById('hyt-ws-user-name');
            if (box) box.textContent = initialOf(user);
            if (label) label.textContent = chipName(user);
            markDemoChip(isDemoUser(user));
        }

        bindPhoneSearch(host);
        bindAccountMenu();

        /* The bar is drawn while the page parses, which on a page with no stored session is before
           anyone has signed in. A sign-in through the card - and a session that arrives a moment
           after the bar does - then leaves the chip saying "Sign in" on a page the person is
           signed in on, until something reloads it. Redraw the bar when the session lands, once,
           and only when what the chip says would actually change. The flag lives on the host,
           which survives a redraw, so a page cannot end up with two listeners. */
        if (!host.__hytSessionBound) {
            host.__hytSessionBound = 1;
            var redrawIfChanged = function (e) {
                var chip = document.getElementById('hyt-ws-profile-chip');
                if (!chip) return;
                /* The chip is an anchor on a public page whether or not there is a session, so
                   its tag cannot say whether it is the guest link: data-guest is the marker that
                   can, and it is the same one bindAccountMenu reads. Comparing the tag instead
                   made a signed-in public page look wrong on every event and redraw the bar in a
                   loop, which stole the caret out of the search field on every keystroke. */
                var signedInNow = Boolean((e && e.detail && e.detail.id) ? e.detail : sessionUser());
                var isGuestChip = chip.getAttribute('data-guest') === '1';
                if (signedInNow === !isGuestChip) return;
                mount(host, opts);
            };
            document.addEventListener('hyt:session-ready', redrawIfChanged);
            /* On a page with no guard, the user is a cache write a moment after the bar is drawn:
               the token exists at parse time and the name does not. */
            document.addEventListener('hyt:session-user', redrawIfChanged);
            /* The card reports its own success before it navigates, and the page it was opened on
               stays where it is, so the session-ready the page saw at boot is not repeated. */
            document.addEventListener('hyt:auth-done', function () { setTimeout(redrawIfChanged, 0); });
        }
        applyDockLabelPref();
        syncThemeStore();
        wrapBarThemeButton();
        watchThemeClock();
        markActiveNav();
        initBarPins();
        if (window.HYT_NOTIFICATIONS && typeof window.HYT_NOTIFICATIONS.refreshBadges === 'function') {
            try { window.HYT_NOTIFICATIONS.refreshBadges(); } catch (e) {}
        }
        if (!mountSearch()) window.addEventListener('load', mountSearch);
        try { fitNavIcons(host); } catch (e) {}
        return host;
    }

    /* The mount a page with a workspace calls: the same bar, then what only a workspace
       has - its sections, its dock, its appearance panel. */
    function mountSharedShell(config = {}) {
        const role = String(config.role || 'student').toLowerCase();
        const roleLabel = config.roleLabel || (role.charAt(0).toUpperCase() + role.slice(1));

        if (window.HYT_MNAV && window.HYT_MNAV.unmount) { try { window.HYT_MNAV.unmount(); } catch (e) {} }
        const host = mount({ role: role, public: false, host: config.host });
        if (!host) return null;
        document.body.classList.add('hyt-ws-body');

        const dockToggle = document.getElementById('hyt-dock-mobile-toggle');
        const sideDock = document.getElementById('hyt-side-dock');
        if (dockToggle && sideDock) {
            dockToggle.addEventListener('click', () => {
                const collapsed = sideDock.classList.toggle('is-collapsed');
                dockToggle.classList.toggle('is-collapsed', collapsed);
                dockToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
            });
        }

        if (role === 'student') {
            const roadmapLink = document.querySelector('[data-ws-nav-roadmaps="1"]');
            const savedBtn = document.getElementById('hyt-ws-bookmarks-btn');
            if (roadmapLink) {
                roadmapLink.addEventListener('click', (e) => {
                    e.preventDefault();
                    if (window.HYT_WORKSPACE) window.HYT_WORKSPACE.select('roadmap');
                });
            }
            if (savedBtn) {
                savedBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    if (window.HYT_WORKSPACE) window.HYT_WORKSPACE.select('saved');
                });
            }
        }

        applyDockLabelPref();
        bindDockLabelToggles();
        syncThemeStore();
        wrapBarThemeButton();
        watchThemeClock();
        markActiveNav();
        initBarPins();
        mountAppearance();
        if (typeof window.HYT_WORKSPACE_INIT === 'function') {
            window.HYT_WORKSPACE_INIT(config);
        }
        if (window.HYT_WORKSPACE && typeof window.HYT_WORKSPACE.select === 'function' && !window.HYT_WORKSPACE._hytNavMarked) {
            var originalSelect = window.HYT_WORKSPACE.select;
            window.HYT_WORKSPACE.select = function (id, opts) {
                var out = originalSelect.call(window.HYT_WORKSPACE, id, opts);
                try { markActiveNav(id); } catch (e) {}
                return out;
            };
            window.HYT_WORKSPACE._hytNavMarked = true;
        }
        if (window.HYT_NOTIFICATIONS && typeof window.HYT_NOTIFICATIONS.refreshBadges === 'function') {
            window.HYT_NOTIFICATIONS.refreshBadges();
        }
        /* the phone dock reads the workspace dock's items, so it mounts once they exist */
        if (window.HYT_MNAV && window.HYT_MNAV.mount) { try { window.HYT_MNAV.mount(); } catch (e) {} }
        /* the marks are in the document now, so the one optical size can be measured onto them */
        try { fitNavIcons(document); } catch (e) {}
    }

    /* The same bar, for the one page that is not a workspace: index.html renders it through this
       and keeps its own mobile bar and drawer below 768. updateAccount lets the public page's
       session code put the reader's name and portal link into the same chip the workspaces use. */
    /* Nobody is signed in yet, so there is no initial to show. A question mark in the circle reads
       as a broken image; a person reads as "you, when you sign in". */
    var GUEST_GLYPH = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';

    function updateAccount(o) {
        o = o || {};
        var chip = document.getElementById('hyt-ws-profile-chip');
        if (!chip) return;
        var box = document.getElementById('hyt-ws-avatar-box');
        var label = document.getElementById('hyt-ws-user-name');
        if (box) {
            if (o.signedOut) box.innerHTML = GUEST_GLYPH;
            else box.textContent = o.initial || '?';
        }
        if (label) label.textContent = o.signedOut ? 'Sign in' : (o.name || 'Account');
        chip.setAttribute('data-guest', o.signedOut ? '1' : '0');
        markDemoChip(o.signedOut ? previewSurface() : isDemoUser(o.user || o));
        if (chip.tagName === 'A' && o.href) chip.setAttribute('href', o.href);
        /* The landing page had a bell in its own row. That row is the mobile bar now, so the bell
           lives beside the chip here for the same reason it did before: a signed-in reader should
           not lose their notifications by landing on the public page. Signed out there is nothing
           to notify, and the bar stays two controls wide. */
        var bell = document.getElementById('hyt-public-bell');
        if (bell) bell.style.display = o.signedOut ? 'none' : 'inline-flex';
    }

    /* render() draws the bar; mount() draws it and wires it. The public page called render() on
     * its own, so it got a bar whose account chip and menu were never bound - the menu existed in
     * the DOM and nothing opened it. Every surface that draws this bar uses mount(). */
    function mountTopbar(host, role, roleLabel, opts) {
        if (!host) return null;
        host.innerHTML = renderTopbar(role, roleLabel, opts);
        bindAccountMenu();
        /* The pin control in this bar's menu had no handler at all: initBarPins was only ever
           called by the workspace mount, so on the home page a press on the pin did nothing and a
           pinned mark never appeared. Same bar, same menu, so it gets the same wiring. */
        PUBLIC_BAR_TARGET = { prefix: /\/pages\/[^/]*$/.test(window.location.pathname) ? '' : 'pages/', page: rolePageFromSession(role) };
        initBarPins();
        /* The marks were markup a moment ago, so the one optical size is applied here rather
           than at load. */
        if (window.HYT_NAV_FIT) window.HYT_NAV_FIT.fit(host);
        return host;
    }

    /* One optical size for every nav mark. It lived in two files, one per bar, because each set of
     * pages loaded one and not the other; there is one bar and one copy now. The longest side of the drawing
     * renders at 19px, the stroke at 2.00px, and the drawing is centered in a 24px box. */
    function fitNavIcon(svg) {
        if (!svg || svg.getAttribute('data-hyt-fit') === '1') return;
        var bb;
        try { bb = svg.getBBox(); } catch (e) { return; }
        var longest = Math.max(bb.width, bb.height);
        if (!(longest > 1)) return;
        /* One optical size, with a floor on the shorter side. Fitting only the longest side made a
           wide mark read smaller than a square one: the internships drawing is 20 by 15 units, so
           it rendered 19 wide and 14 tall beside five marks that fill their box, and it looked
           undersized next to them. The shorter side now has to reach 17px, which widens a wide mark
           instead of shrinking its ink, and leaves every near-square mark exactly where it was. */
        var perUnit = 19 / longest;
        var shorter = Math.min(bb.width, bb.height) * perUnit;
        if (shorter < 17 && Math.min(bb.width, bb.height) > 1) {
            /* Widen it, but never past the box: a mark that grows out of its 24px seat overlaps its
               neighbours, which is worse than reading a little small. */
            perUnit = Math.min(17 / Math.min(bb.width, bb.height), 24 / longest);
        }
        var side = 24 / perUnit;
        var cx = bb.x + bb.width / 2, cy = bb.y + bb.height / 2;
        var r = function (n) { return Math.round(n * 1000) / 1000; };
        svg.setAttribute('viewBox', [r(cx - side / 2), r(cy - side / 2), r(side), r(side)].join(' '));
        svg.setAttribute('stroke-width', r(2 / perUnit));
        /* inline as well as the attribute: the dock's own sheets set stroke-width on these
           svgs by CSS, and CSS beats a presentation attribute. Inline style beats the sheet,
           so the optical weight the fit just computed is the one that renders. */
        svg.style.strokeWidth = r(2 / perUnit) + 'px';
        svg.setAttribute('width', 24);
        svg.setAttribute('height', 24);
        svg.setAttribute('data-hyt-fit', '1');
    }

    function fitNavIcons(root) {
        var marks = (root || document).querySelectorAll('.hyt-ws-nav-links a > svg, .landing-nav .nav-link > svg, .mobile-bottom-nav .mobile-bottom-link > svg, #hyt-mnav-bar .mnav-tab > svg');
        for (var i = 0; i < marks.length; i++) fitNavIcon(marks[i]);
    }
    if (!window.HYT_NAV_FIT) window.HYT_NAV_FIT = { fit: fitNavIcons, one: fitNavIcon };

    /* A demo seat and a real person look the same in the top-right corner: the chip prints a
       name, and a seeded name reads like the reader's own account. So the chip says so, in one
       word, and only when it is true: a seeded seat, or a surface with no server behind it where
       every account on it is a demo one. A person signed in as themselves never gets the mark -
       labelling a real account as a demo is the same lie pointing the other way. */
    function isDemoUser(user) {
        if (!user) return false;
        if (user.demo === true) return true;
        /* The row carries the flag - backend/lite/routes.js writes `demo: true` on every seeded
           seat - but the account shape the browser receives (backend/lib/shapes.js userOut) does
           not carry it yet, so the seats are also recognised by the domain they are seeded under.
           Both lists in the repo (app.js DEMO_ACCOUNTS and lite/routes.js DEMO_ACCOUNTS) use that
           domain and nothing else. When userOut passes `demo` through, the first branch takes
           over and this one stops mattering. */
        return /@huntyourtrack\.local$/i.test(String(user.email || ''));
    }

    /* True where there is no server session to have: the static preview and the browser-local
       store. On those surfaces every account is a demo one, including nobody signed in. */
    function previewSurface() {
        try {
            if (window.HYT_API_REQUIRED && typeof window.HYT_API_REQUIRED.off === 'function' && window.HYT_API_REQUIRED.off()) return true;
            if (window.HYT_LOCAL_API && typeof window.HYT_LOCAL_API.active === 'function' && window.HYT_LOCAL_API.active()) return true;
        } catch (e) {}
        return false;
    }

    function markDemoChip(on) {
        var chip = document.getElementById('hyt-ws-profile-chip');
        if (!chip) return false;
        var mark = chip.querySelector('.hyt-demo-mark');
        if (!on) {
            if (mark && mark.parentNode) mark.parentNode.removeChild(mark);
            chip.removeAttribute('data-demo');
            return false;
        }
        if (!mark) {
            mark = document.createElement('span');
            mark.className = 'hyt-demo-mark';
            mark.textContent = 'Demo';
            mark.setAttribute('title', 'A demo account on seeded data, not your own account');
            chip.appendChild(mark);
        }
        chip.setAttribute('data-demo', '1');
        return true;
    }

    window.HYT_DEMO_MARK = { mark: markDemoChip, isDemo: isDemoUser, preview: previewSurface };

    /* A workspace page that comes back from the back/forward cache keeps the bar it was drawn
     * with. If the session changed while it was parked - signed in on another page, or signed out
     * in another tab - the bar is then wrong about who is looking at it. Re-drawing the whole
     * shell is not safe on these pages (it re-runs the workspace's own setup), so the page is
     * reloaded instead, which draws it from the session that exists now.
     */
    function accountBarIsStale() {
        var chip = document.getElementById('hyt-ws-profile-chip');
        if (!chip) return false;
        return !!sessionUser() !== (chip.tagName === 'BUTTON');
    }
    window.addEventListener('pageshow', function (e) {
        if (e.persisted && accountBarIsStale()) window.location.reload();
    });

    window.HYT_TOPBAR = { render: renderTopbar, mount: mountTopbar, updateAccount: updateAccount };

    /* The one entry point. A page with no workspace needs nothing but the host element and
       the role attribute: the shell mounts itself. A workspace page calls mountWorkspace so
       its sections and dock come up with the bar. */
    window.HYT_SHELL = {
        mount: mount,
        mountWorkspace: mountSharedShell,
        updateAccount: updateAccount,
        signOut: signOutEverywhere,
        paths: shellPaths,
        role: pageRole
    };

    /* The bar is drawn as this file runs, not when the document is ready. It matters: a page's
       own DOMContentLoaded handler mounts the bar's search field to its own filter, and if the
       field is not in the document yet that handler finds nothing and the page loses the
       behaviour. This script is the last thing in the body, so the host above it exists.
       A page that mounts the shell itself (the workspace pages, which pass their sections and
       dock to mountWorkspace) marks its host data-hyt-manual="1" and this stands down. */
    (function autoMount() {
        var host = document.getElementById('hyt-shell');
        if (!host) return;
        if (host.getAttribute('data-hyt-manual') === '1') return;
        if (host.getAttribute('data-hyt-mounted') === '1') return;
        mount(host);
    })();

    window.HYT_SHARED_SHELL = {
        mount: mountSharedShell,
        applyDockLabelPref: applyDockLabelPref
    };
})(window, document);
