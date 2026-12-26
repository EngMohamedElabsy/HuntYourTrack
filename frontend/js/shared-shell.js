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

    /* One definition of the mark, drawn inline so its gradients read the palette.
     *
     * This bar used to render assets/favicon.svg as an <img>, and an external file cannot read a
     * custom property: the artwork stayed one fixed blue in all sixteen palettes. The bridge that
     * followed painted the img through a mask, and a mask has one fill for the whole silhouette, so
     * the arrow that crosses the H disappeared into it - the mark on these four pages was an H, not
     * the H+arrow every public page draws. The path data below is the same four paths, character for
     * character, that index.html, courses, internships and the rest carry inline; the gradients are
     * the same three, off the ramp. tests/brand-surface-literals.test.js holds both to that.
     *
     * The ids are suffixed per instance because index.html mounts two bars (one at each width) and
     * carries a static lockup as well: four copies of one id in a document is invalid, and the
     * suffix keeps each copy's gradients its own without changing a coordinate. */
    let brandMarkSeq = 0;
    function renderBrandLogo(roleLabel, homeHref, assetPrefix, publicMode) {
        const n = ++brandMarkSeq;
        const left = `hytNavL${n}`, right = `hytNavR${n}`, arrow = `hytNavA${n}`;
        return `
            <div class="hyt-ws-brand-group">
                <a href="${homeHref}" class="brand-wrapper" aria-label="HuntYourTrack Home">
                    <span class="brand-mark">
                        <svg class="brand-h-svg" width="24" height="24" viewBox="0 0 64 64" fill="none" aria-hidden="true">
                            <defs>
                                <linearGradient id="${left}" x1="12" y1="8" x2="26" y2="56" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="var(--brand)"/><stop offset="55%" stop-color="var(--brand-600)"/><stop offset="100%" stop-color="var(--brand-700)"/></linearGradient>
                                <linearGradient id="${right}" x1="36" y1="8" x2="50" y2="56" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="var(--brand-500)"/><stop offset="100%" stop-color="var(--brand-800)"/></linearGradient>
                                <linearGradient id="${arrow}" x1="4" y1="42" x2="59" y2="22" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="var(--brand-300)"/><stop offset="100%" stop-color="var(--brand-200)"/></linearGradient>
                            </defs>
                            <g transform="skewX(-9) translate(8, 0)">
                                <path d="M12 16C12 11.6 15.6 8 20 8H24V48C24 52.4 20.4 56 16 56H12V16Z" fill="url(#${left})"/>
                                <path d="M22 28C27 23 34 22 39 24V33C34 31 27 32 22 36V28Z" fill="url(#${right})"/>
                                <path d="M37 8H45C47.2 8 49 9.8 49 12V48C49 52.4 45.4 56 41 56H37V8Z" fill="url(#${right})"/>
                            </g>
                            <path class="hyt-logo-arrow" d="M5.5 39.5C13.5 31.5 29.5 27.5 43.5 26.8L41.8 20.6L59.2 27.2L44.2 38.4L44.8 32.1C31.2 32.8 17.5 36.2 8.2 42.6C5.8 44.1 3.7 41.3 5.5 39.5Z" fill="url(#${arrow})"/>
                        </svg>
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
        /* The account this browser is signed in to, read before anything is drawn: its photo is
           the chip's first face, not something the account read swaps in a moment later. */
        const cachedAccount = sessionUser();
        const cachedAvatar = cachedAccount && cachedAccount.avatarUrl;
        /* The bookmark goes to the saved list for a student and for a visitor with no session at
           all, and to the catalogue only for a seat that has no saved section to open (employer,
           admin, provider). It used to depend on the page as well as on the reader: the landing
           page opened the catalogue while the same control one click inside opened the saved
           list, so one bookmark meant two things. Which page draws it no longer decides. */
        const savedIsSavedList = !savedRole || savedRole === 'student';
        /* A workspace bar can stand on a page that is not the role's dashboard - the roadmap page
           and the CV page are their own documents. Those pages carry no sections, so a "#saved"
           or a "#overview" written by this bar is an address with nothing behind it: the control
           reads as working and does nothing. On such a page the same rows point at the section
           on the dashboard, which is where the section actually is. On the dashboard itself the
           hash is still the right answer, and every other page is unchanged. */
        const pageFile = (function () {
            try { return String(window.location.pathname || '').split('/').pop() || ''; } catch (e) { return ''; }
        })();
        const onOwnWorkspace = !pageFile || pageFile === 'student.html' || pageFile === 'employer.html' || pageFile === 'admin.html';
        const savedHref = publicMode
            ? (savedIsSavedList ? navPrefix + 'student.html#saved' : navPrefix + 'courses.html')
            : (savedIsSavedList ? (onOwnWorkspace ? '#saved' : 'student.html#saved') : 'courses.html');
        /* The workspace page for this role, so the dashboard and settings rows have somewhere to
           go from a page that does not carry those sections. */
        /* The page's own config knows the role on a workspace page; on a public page it does not, so
           the signed-in person's role is the better answer and it is the one that decides where
           their dashboard actually is. */
        let sessionRole = '';
        try { sessionRole = String((JSON.parse(localStorage.getItem('hyt_session_user') || '{}') || {}).role || '').toLowerCase(); } catch (e) { sessionRole = ''; }
        const effectiveRole = sessionRole || role;
        const rolePage = effectiveRole === 'admin' ? 'admin.html' : (effectiveRole === 'employer' ? 'employer.html' : 'student.html');
        const dashHref = publicMode ? navPrefix + rolePage + '#overview' : (onOwnWorkspace ? '#overview' : rolePage + '#overview');
        const settingsHref = publicMode ? navPrefix + rolePage + '#settings' : (onOwnWorkspace ? '#settings' : rolePage + '#settings');
        const navHref = (page) => navPrefix + page;
        /* Home is the one destination that does not live in pages/, so it cannot take the same
           prefix as the five that do: with navPrefix 'pages/' it was pages/index.html (a 404),
           and on a page inside pages/ it was index.html (also a 404). One '..' from the pages
           directory is the site root from both places. */
        const homeLink = navPrefix + '../index.html';
        /* Signed out, the public bar's chip is a link to the sign-in page and must stay one.
           Signed in it is the account menu's handle, like the workspace chip, so the marker
           below is what tells bindAccountMenu which of the two it is at click time. */
        const accountChip = publicMode
            ? `<a class="hyt-ws-avatar-chip" id="hyt-ws-profile-chip" data-guest="${opts.guest ? '1' : '0'}" href="${opts.accountHref || navPrefix + 'auth.html'}">
                            <span class="hyt-ws-avatar-img" id="hyt-ws-avatar-box">${opts.guest ? GUEST_GLYPH : firstPaintFace(cachedAvatar, escapeHtml(opts.accountInitial || '?'))}</span>
                            <span id="hyt-ws-user-name">${escapeHtml(opts.accountName || 'Sign in')}</span>
                        </a>`
            : `<button type="button" class="hyt-ws-avatar-chip" id="hyt-ws-profile-chip" title="Account menu" aria-haspopup="menu">
                            <span class="hyt-ws-avatar-img" id="hyt-ws-avatar-box">${firstPaintFace(cachedAvatar, escapeHtml((roleLabel || 'U').charAt(0).toUpperCase()))}</span>
                            <span id="hyt-ws-user-name">${escapeHtml(roleLabel)}</span>
                        </button>`;
        /* No Home row in this nav: the brand mark above it goes to the same place, and a second
           control to the same destination on the same bar is the duplicate the control audit keeps
           finding. The dock's own Home tile is a different control and stays. */
        const header = `
            <header class="hyt-ws-topbar${publicMode ? ' is-public-bar' : ''}" id="hyt-shared-topbar">
                <div class="hyt-ws-topbar-inner">
                    ${renderBrandLogo(roleLabel, homeHref, assetPrefix, publicMode)}

                    <nav class="hyt-ws-nav-links" aria-label="Primary Navigation">
                        <a href="${homeLink}" class="is-home">${wsNavIcon('M3 11l9-8 9 8v9a2 2 0 0 1-2 2h-4v-6H9v6H5a2 2 0 0 1-2-2z')}<span>Home</span></a>
                        <a href="${navHref('courses.html')}">${wsNavIcon('M4 19.5A2.5 2.5 0 0 1 6.5 17H20|M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z')}<span>Courses</span></a>
                        <a href="${navHref('internships.html')}">${wsNavIcon('M22 10 12 3 2 10l10 7 10-7z|M6 12.5V18.2c0 2.153 2.7 3.8 6 3.8s6-1.647 6-3.8v-5.7')}<span>Internships</span></a>
                        <a href="${navHref('jobs.html')}">${wsNavIcon('<rect x="3" y="7" width="18" height="14" rx="2"/>|M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2')}<span>Jobs</span></a>
                        <a href="${navHref('roadmap.html')}">${wsNavIcon('M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z|M9 4v14M15 6v14')}<span>Roadmap</span></a>
                        <a href="${navHref('providers.html')}">${wsNavIcon('M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16|M15 9h3a2 2 0 0 1 2 2v10M8 7h3M8 11h3M8 15h3M2 21h20')}<span>Providers</span></a>
                    </nav>

                    <form id="hyt-ws-search-form" class="hyt-ws-search-form hyt-topbar-search-wrap" role="search">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="opacity:0.6;flex-shrink:0;"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
                        <input id="hyt-ws-search-input" type="search" placeholder="Search courses, tracks, or skills..." autocomplete="off">
                        <div id="hyt-ws-search-dropdown" class="hyt-search-dropdown" hidden></div>
                    </form>

                    <div class="hyt-ws-user-cluster">
                        <button id="hyt-theme-btn" class="nav-util-btn nav-icon-only-btn" type="button" aria-label="Toggle Dark/Light Mode" onclick="window.hytI18n && window.hytI18n.toggleTheme(event)">
                            <span id="theme-btn-icon"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg></span>
                        </button>
                        <!-- At rest the bar is the saved list, the theme switch, the bell and the
                             avatar. Anything else here is beside the account because the user pinned
                             it from the menu (My dashboard, Settings), or because the bell showed
                             itself when something unread arrived. The saved link is drawn by
                             renderBarPins, not here, so it exists on every page from one place. -->
                        <div class="hyt-bar-pins" id="hyt-bar-pins" data-saved-href="${savedHref}" data-guest="${opts.guest ? '1' : '0'}"></div>
                        <div class="hyt-notif-wrap" id="hyt-public-bell" data-guest="${opts.guest ? '1' : '0'}" style="position:relative;display:${opts.guest ? 'none' : 'inline-flex'};">
                            <button type="button" class="nav-util-btn nav-icon-only-btn hyt-notif-bell-btn" aria-label="Notifications" title="Notifications" onclick="window.HYT_NOTIFICATIONS && window.HYT_NOTIFICATIONS.toggleDropdown(this)">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
                                <span class="hyt-notif-badge" style="display:none;">0</span>
                            </button>
                            <div class="hyt-notif-dropdown" hidden></div>
                        </div>
                        ${accountChip}
                        <!-- Every destination lives in this menu. Each row except Notifications carries a
                             pin control that shows it beside the account, and right-click on the row is the
                             same action. The bell carries none: it is a permanent member of the bar, so a
                             pin there wrote state and moved nothing. -->
                        <div class="hyt-account-menu" data-hyt-account-menu="1" role="menu" aria-label="Account" hidden>
                            <div class="hyt-account-menu-row" data-menu-key="bell">
                                <button type="button" class="hyt-account-menu-item" role="menuitem" id="hyt-account-menu-notif">${menuIcon('M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9|M13.73 21a2 2 0 0 1-3.46 0')}<span>Notifications</span></button>
                                <button type="button" class="hyt-account-menu-pin" data-pin="bell" aria-pressed="true" aria-label="Notifications: this shortcut is in the top bar. Press to take it out." title="Kept in the bar"><svg class="hyt-account-menu-pin-ico" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 4h6l-1.2 5.4 2.7 2.6H13v6l-1 2-1-2v-6H7.5l2.7-2.6z"/></svg></button>
                            </div>
                            <div class="hyt-account-menu-row" data-menu-key="dashboard">
                                <a class="hyt-account-menu-item" role="menuitem" href="${dashHref}" data-hyt-section="overview">${menuIcon('M3 10.5 12 3l9 7.5|M5 9.5V21h14V9.5')}<span>My dashboard</span></a>
                                <button type="button" class="hyt-account-menu-pin" data-pin="dashboard" aria-pressed="false" aria-label="Keep My dashboard in the top bar." title="Show beside account"><svg class="hyt-account-menu-pin-ico" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 4h6l-1.2 5.4 2.7 2.6H13v6l-1 2-1-2v-6H7.5l2.7-2.6z"/></svg></button>
                            </div>
                            <div class="hyt-account-menu-row" data-menu-key="saved">
                                <a class="hyt-account-menu-item hyt-account-menu-saved" role="menuitem" href="${savedHref}" data-saved-link aria-label="Saved" ${role === 'student' ? 'data-hyt-section="saved"' : ''}>${menuIcon('M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z')}<span data-saved-label>Saved</span></a>
                                <button type="button" class="hyt-account-menu-pin" data-pin="saved" aria-pressed="true" aria-label="Saved: this shortcut is in the top bar. Press to take it out." title="Kept in the bar"><svg class="hyt-account-menu-pin-ico" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 4h6l-1.2 5.4 2.7 2.6H13v6l-1 2-1-2v-6H7.5l2.7-2.6z"/></svg></button>
                            </div>
                            <div class="hyt-account-menu-row" data-menu-key="settings">
                                <a class="hyt-account-menu-item" role="menuitem" href="${settingsHref}" data-hyt-section="settings">${menuIcon('M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z|M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z')}<span>Settings</span></a>
                                <button type="button" class="hyt-account-menu-pin" data-pin="settings" aria-pressed="false" aria-label="Keep Settings in the top bar." title="Show beside account"><svg class="hyt-account-menu-pin-ico" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 4h6l-1.2 5.4 2.7 2.6H13v6l-1 2-1-2v-6H7.5l2.7-2.6z"/></svg></button>
                            </div>
                            <div class="hyt-account-menu-row" data-menu-key="logout">
                                <button type="button" class="hyt-account-menu-item hyt-account-menu-out" role="menuitem" id="hyt-account-menu-signout">${menuIcon('M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4|M16 17l5-5-5-5|M21 12H9')}<span>Sign out</span></button>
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
        return role === 'admin' ? 'admin.html' : (role === 'employer' ? 'employer.html' : 'student.html');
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

        /* 23 December: this open and close flipped [hidden] and nothing else, so the account menu
           on the pages the shared shell draws appeared between two frames while the same menu on a
           page js/topbar-account.js draws opened with hytAccountIn. One menu, two behaviours, and
           the plain one was the one the owner was looking at. The class is added after the panel is
           in the layout so the animation has somewhere to start, and the close holds the panel for
           the length of the exit before [hidden] takes it out - hiding first cut the exit at frame
           one, which is the same defect topbar-account.js fixed on its side. Reduced motion keeps
           the instant behaviour, from the stylesheet and from HYT_MOTION. */
        const CLOSE_MS = 130;
        let closeTimer = 0;
        function motionStill() {
            return window.HYT_MOTION && typeof window.HYT_MOTION.reduced === 'function'
                ? window.HYT_MOTION.reduced()
                : Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        }
        function open() {
            claimMenuId(menu);
            clearTimeout(closeTimer);
            menu.hidden = false;
            menu.classList.remove('is-closing');
            menu.classList.remove('is-opening');
            /* a frame between "in the layout" and "animate", or the animation is already over */
            requestAnimationFrame(function () { menu.classList.add('is-opening'); });
            chip.setAttribute('aria-expanded', 'true');
            const first = menu.querySelector('.hyt-account-menu-item');
            if (first) first.focus();
        }
        function close(returnFocus) {
            if (menu.hidden) return;
            chip.setAttribute('aria-expanded', 'false');
            if (returnFocus) chip.focus();
            menu.classList.remove('is-opening');
            if (motionStill()) { menu.hidden = true; return; }
            menu.classList.add('is-closing');
            clearTimeout(closeTimer);
            closeTimer = setTimeout(function () {
                menu.hidden = true;
                menu.classList.remove('is-closing');
            }, CLOSE_MS);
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
           there. That is what Sign out did on the home page - the menu closed and the reader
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
                   ends it, and go to the sign-in form. topbar-account.js carries that routine and
                   is loaded on the pages that need it; the inline copy is for the ones that are
                   not. */
                if (window.HYT_TOPBAR_ACCOUNT && typeof window.HYT_TOPBAR_ACCOUNT.signOut === 'function') {
                    window.HYT_TOPBAR_ACCOUNT.signOut();
                    return;
                }
                /* api.js is on every page, and it is the one routine that also ends the session on
                   the server and removes the state this browser kept for the account. The four
                   keys below are the fallback for a page that loads this file without it. */
                if (window.HYT_API && typeof window.HYT_API.logout === 'function') {
                    try { window.HYT_API.logout(); } catch (err) { /* the keys below still go */ }
                }
                try {
                    ['hyt_token', 'hyt_mock_user', 'hyt_session_user', 'hyt_user'].forEach(function (k) {
                        window.sessionStorage.removeItem(k);
                        window.localStorage.removeItem(k);
                    });
                } catch (err) { /* storage blocked: nothing to clear */ }
                var target = /\/pages\/[^/]*$/.test(window.location.pathname) ? 'auth.html' : 'pages/auth.html';
                if (window.HYT_NAV && window.HYT_NAV.go) window.HYT_NAV.go(target);
            });
        }
    }

    // ── Bar pins ─────────────────────────────────────────────────────────────
    // The bar is the theme switch and the avatar. Every row in the account menu can be shown
    // beside the account instead, and that choice persists with the other UI preferences under
    // the same key, so a pinned bell survives a reload the way a pinned accent does.
    var PIN_STORE_KEY = 'hyt_ui_prefs_v1';
    /* Sign out is an action, not a place. Pinning it put a permanent sign-out button in the bar
       and a pin control on the one menu row where a pin means nothing. */
    /* One destination, one name. The saved list is "Saved items" in the bar, in the account menu
       and in the accessible name of every bookmark to it, at both widths. It used to be three
       names for one place - "Saved items (6)" in the dashboard bar, "Saved items" in the menu,
       "Saved Favorites" on the catalogue pages - so a screen reader moving between pages heard a
       different shortcut each time. The count joins the name only where the number is known: a
       page that has not read the account's saves says "Saved items" and never "Saved items (0)". */
    function savedItemsLabel(count) {
        var n = Number(count);
        return n > 0 ? 'Saved (' + n + ')' : 'Saved';
    }
    window.hytSavedLabel = savedItemsLabel;
    /* Set the one name everywhere it is drawn, given a count the caller actually knows. */
    window.hytSetSavedLabels = function (count) {
        var label = savedItemsLabel(count);
        Array.prototype.forEach.call(document.querySelectorAll('a[data-saved-link], #hyt-ws-bookmarks-btn'), function (el) {
            el.setAttribute('aria-label', label);
            el.title = label;
        });
        Array.prototype.forEach.call(document.querySelectorAll('[data-saved-label]'), function (el) {
            el.textContent = label;
        });
    };
    /* The saved list is a pin like the others. It used to be unconditional - drawn by
       renderBarPins whether or not anyone wanted it there - so a bar that already had three marks
       could not be made to carry one fewer. The destination is still the same one, reached from
       the account menu when it is not pinned; what changed is that the person decides. */
    /* The count travels with the name, on every page that can read the account: the bar link, the
       account menu row and the public pages' bookmark all say "Saved items (6)" or all say "Saved
       items". A page that cannot read the account - signed out, or the API off - keeps the name
       without a number rather than claiming zero, which is the one thing a count must not do. */
    function syncSavedCount() {
        var api = window.HYT_SERVER;
        if (!api || typeof api.on !== 'function' || !api.on() || !api.saves || typeof api.saves.list !== 'function') return;
        Promise.resolve(api.saves.list()).then(function (rows) {
            if (!Array.isArray(rows)) return;
            window.hytSetSavedLabels(rows.length);
        }).catch(function () {});
    }
    window.hytSyncSavedCount = syncSavedCount;
    var PIN_ORDER = ['saved', 'bell', 'dashboard', 'settings'];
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
        bell: 'Notifications', saved: 'Saved', dashboard: 'My dashboard',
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
        /* The bell starts in the bar. It has always been there, so nothing moves for a person who
           never opens the menu; what changed is that it is now a choice like the other three rows
           instead of a control with no pin at all. Only an explicit list - including an empty one
           - is read as the user's decision. */
        if (!Array.isArray(raw)) return ['saved', 'bell'];
        return PIN_ORDER.filter(function (k) { return raw.indexOf(k) >= 0; });
    }
    function unreadCount() {
        try {
            if (!window.HYT_NOTIFICATIONS) return 0;
            /* the same number the panel's header prints: unread among the entries it lists */
            if (typeof window.HYT_NOTIFICATIONS.unreadVisible === 'function') return window.HYT_NOTIFICATIONS.unreadVisible();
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

    /* The destinations the dock rail draws, under the name the pin list uses for them. The rail
       names a destination with data-section and the bar names it with a bar key, so a test that
       asked only about bar keys could not see the rail's own Saved: pinning then put a second
       bookmark in the bar beside the rail's, which is the duplicate reported in issue #1990. One
       rule, asked of both kinds of mark: a pin may only add a destination the page does not
       already carry. The pin still records the choice, so it takes effect on a page with no dock. */
    var PIN_SECTION = { saved: 'saved', dashboard: 'overview', settings: 'settings' };
    function pageCarries(key) {
        var section = PIN_SECTION[key];
        if (!section) return false;
        return !!document.querySelector('#hyt-side-dock [data-section="' + section + '"], .hyt-side-dock [data-section="' + section + '"]');
    }

    function renderBarPins(options) {
        var host = document.getElementById('hyt-bar-pins');
        if (!host) return;
        /* the bell is a permanent member of the bar now, so the pin list must not draw a second one */
        /* The bell is drawn by its own wrap, and the saved list by its own link below: neither is
           a pin slot, or the bar would carry two bookmarks and two bells - the same "one
           destination, two controls" fault this file was rewritten to end. The pin still decides
           whether that link is drawn. */
        var keys = visibleBarKeys().filter(function (k) { return k !== 'bell' && k !== 'saved'; });
        var pinned = pinnedKeys();
        var animateKey = options && options.animate;
        var reduce = motionReduced();
        host.innerHTML = '';
        /* The saved list is in the bar on every page, always, and it is not a pin.
         *
         * The rule this bar keeps getting wrong: a pin that reproduces a destination is a second way
         * to do the same thing, and on a bar that already carries that destination it is either
         * invisible (the public bar drew nothing for a pinned Saved, so the press looked broken) or a
         * lookalike (the dashboard bar drew a section switch wearing the bookmark's face, so a new
         * control appeared when the user pinned). So the destination the bar always carries is drawn
         * here, once, unconditionally, and the pin list can only ever add destinations the bar does
         * not already have. */
        var savedHref = host.getAttribute('data-saved-href');
        /* One saved control per bar, on the destination: a page that already draws its own bookmark
           (index.html carries one in its static markup) must not get a second from here. This is the
           same rule the public bar applies to its pins. */
        /* Asked the same way the pin order asks it: does THIS bar already carry this destination?
           The static bookmarks declare themselves with data-bar-key="saved", so the answer does not
           depend on whether one happens to be visible at this width right now. A visibility test
           passed while the page's own bookmark was hidden and then drew a second one the moment a
           breakpoint showed it. */
        var barRoot = host.closest('header, nav, .hyt-ws-topbar, .landing-nav') || document;
        /* Both kinds of mark are asked: the bar's own, which declares data-bar-key, and the dock
           rail's, which declares data-section. A destination the page already draws is not drawn
           a second time here. */
        var alreadyHasSaved = !!barRoot.querySelector('[data-bar-key="saved"]') || pageCarries('saved');
        /* A provider account has no saved list, so this mark's destination falls back to the whole
           catalogue - a bookmark that opens courses.html is worse than no bookmark. The page states
           its own role on the body, so the rule reads that rather than inferring it from a session
           that may not have loaded yet. */
        var roleHasNoSavedList = !!(document.body && document.body.getAttribute('data-hyt-role') === 'provider');
        if (!roleHasNoSavedList && savedHref && host.getAttribute('data-guest') !== '1' && pinned.indexOf('saved') >= 0 && !alreadyHasSaved) {
            var savedLink = document.createElement('a');
            savedLink.className = 'nav-util-btn nav-icon-only-btn hyt-bar-item';
            savedLink.id = 'hyt-ws-bookmarks-btn';
            savedLink.href = savedHref;
            savedLink.setAttribute('data-saved-link', '');
            savedLink.setAttribute('data-bar-key', 'saved');
            savedLink.setAttribute('aria-label', savedItemsLabel());
            savedLink.title = savedItemsLabel();
            /* Signed out, there is no list to open, and this link is drawn by script rather than by
               the page's markup: the one rule that hides every Saved bookmark without a session
               (html:not(.hyt-has-session) [data-signed-in-only], css/system.css) can only reach it
               if it carries the same mark as the hand-written ones. The guest test above covers the
               public bar's render; this covers the frames before the session is known. */
            savedLink.setAttribute('data-signed-in-only', '');
            /* The list's own mark, drawn as an outline in the bar's ink - the same treatment as the
               theme switch and the bell. It used to reuse the pinned-item glyph, which is filled and
               accented, so the bar's link looked like a saved item rather than a way to the list. */
            savedLink.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>';
            host.appendChild(savedLink);
        }
        /* Every page that shows a count on this link has just had it thrown away with the old
           node, so tell them the bar was drawn again. */
        try { window.dispatchEvent(new CustomEvent('hyt:barPinsChanged')); } catch (e) {}
        syncSavedCount();
        keys.forEach(function (key) {
            /* The rail already carries it, so the bar does not draw a second one. */
            if (pageCarries(key)) return;
            var node = makeBarItem(key);
            if (animateKey === key && !reduce) node.classList.add('hyt-bar-pin-in');
            host.appendChild(node);
        });
        var unread = unreadCount();
        host.querySelectorAll('.hyt-notif-badge').forEach(function (badge) {
            badge.textContent = unread > 9 ? '9+' : String(unread);
            badge.style.display = unread > 0 ? 'inline-flex' : 'none';
        });
        /* The bell is drawn once, in the bar's own markup, and the pin list never draws a second
           copy of it. So its membership is applied here instead: pinned (the default) keeps it in
           the bar, unpinned takes it out. A guest page has no bell to begin with, and that stays. */
        var bellWrap = document.querySelector('.hyt-ws-user-cluster .hyt-notif-wrap');
        if (bellWrap && bellWrap.getAttribute('data-guest') !== '1') {
            bellWrap.style.display = visibleBarKeys().indexOf('bell') >= 0 ? 'inline-flex' : 'none';
        }
        document.querySelectorAll('.hyt-account-menu-pin').forEach(function (btn) {
            var key = btn.getAttribute('data-pin');
            // The menu row reports the user's own choice, never the transient reveal, so the
            // control says "not pinned" even while an unread has the bell on the bar.
            var on = pinned.indexOf(key) >= 0;
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
            /* The same words the public bar's copy of this control uses, so one state does not
               read two ways depending on which half of the site drew the menu. */
            /* One template for all four pins, in both states. The sentence is about the shortcut,
               never about the destination, so it reads the same whether the row is Notifications,
               Saved, My dashboard or Settings, and "take it out" can only mean the thing the
               sentence is about. */
            /* The row's own printed label, then the sentence: four pins sharing one accessible
               name is the same defect as four unlabelled buttons, only harder to see. */
            btn.setAttribute('aria-label', on
                ? PIN_LABELS[key] + ': this shortcut is in the top bar. Press to take it out.'
                : 'Keep ' + PIN_LABELS[key] + ' in the top bar.');
            btn.title = on ? 'Kept in the bar' : 'Keep in the bar';
            btn.classList.toggle('is-pinned', on);
            /* The row says it as well: the pin glyph cannot say "pinned" on a phone, and the
               public bar's row already spells it out, so the two menus describe one state alike. */
            var row = document.querySelector('[data-menu-key="' + key + '"] .hyt-account-menu-item span');
            /* The row keeps its own name. Pinned is a property of the row, not part of what the row
               is called, and the pin control already says it twice: a filled pin on a tinted seat
               (legible at 34px and at 44px on a coarse pointer, measured at 1440 and 375) and the
               button's own aria-label, "<name> is kept in the bar. Press to take it out." Writing
               "· pinned" into the label made one row in five read as a different kind of thing. */
            if (row) row.textContent = PIN_LABELS[key];
        });
    }

    ['hyt:serverSaveOk', 'hyt:serverSaveFailed', 'hyt:favoritesChanged'].forEach(function (name) {
        window.addEventListener(name, function () { syncSavedCount(); });
    });

    function togglePin(key) {
        /* Every row behaves the same way now, Notifications included. The bell used to have no pin
           at all, which is what he reached for and could not find; a pin that wrote a pref and
           moved nothing was the older fault, and this is neither: unpinning takes the bell out of
           the bar, pinning puts it back. */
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
    var SECTION_NAV = {};
    /* Empty, and it stays empty until a workspace section genuinely is one of the six
     * destinations. Three entries have been taken out of it, each for the same reason and each
     * measured in a signed-in frame rather than argued from the markup:
     *
     * `overview: 'index.html'` lit Home on every visit, because the dashboard opens on its
     * overview. Measured on ccd610c7: the Home item carried is-active, its label painted through
     * `.hyt-ws-topbar-inner .hyt-ws-nav-links a.is-active > span`, and aria-current said "page",
     * on the user's own dashboard rather than the landing page.
     * `'for-you': 'courses.html'` lit Courses when the reader picked the for-you section, and
     * `roadmap: 'roadmap.html'` lit Roadmap when they picked the roadmap section. Measured on
     * 134fcc0e: Courses is-active with aria-current="page" and a 55px painted label, then Roadmap
     * at 63px, while the reader was in the workspace and on neither page.
     *
     * The catalogue pages do not read this map. Their current-page mark is in the page's own
     * markup (`class="nav-link active" aria-current="page"`), so emptying the map leaves it as it
     * was - measured after this change on courses, roadmap and providers.
     * By the rule above a section that is not in this map lights nothing, which is now every
     * section, and that is the honest state: the workspace has no nav item that means "your
     * dashboard". */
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
        { key: 'palette', label: 'Palettes', caption: '',
          gallery: true,
          options: [['none', 'Current'], ['northwave', 'NORTHWAVE'],
                    ['volt', 'VOLT'], ['pearl', 'PEARL'], ['bloom', 'BLOOM'], ['drift', 'DRIFT'],
                    ['blue', 'BLUE'], ['pink', 'PINK'],
                    ['sage', 'SAGE'], ['brown', 'BROWN'], ['sand', 'SAND'], ['forest', 'FOREST'],
                    ['lime', 'LIME'], ['lavender', 'LAVENDER'], ['night-violet', 'NIGHT VIOLET'], ['oat', 'OAT'], ['charcoal', 'CHARCOAL']] },
        { key: 'theme', label: 'Theme', caption: '',
          customKey: 'themeCustom', customLabel: 'Your color',
          options: [['light', 'Light'], ['dark', 'Dark'], ['system', 'System']] },
        { key: 'accentColor', label: 'Accent', caption: '',
          customKey: 'accentCustom', customLabel: 'Your color',
          options: [['blue', 'Ocean Blue (Default)'], ['indigo', 'Indigo'], ['emerald', 'Emerald'],
                    ['violet', 'Violet'], ['amber', 'Amber'], ['rose', 'Rose']] },
        { key: 'typeface', label: 'Typeface', caption: '',
          options: [['sora', 'Sora'], ['inter', 'Inter'], ['jakarta', 'Plus Jakarta Sans']],
          specimen: true },
        { key: 'focusRing', label: 'Focus ring', caption: '',
          options: [['default', 'Default'], ['strong', 'Strong']] },
        { key: 'selection', label: 'Text selection', caption: '',
          options: [['default', 'Default'], ['accent', 'Accent tint']] },
        { key: 'transparency', label: 'Transparency', caption: '',
          options: [['on', 'Translucent'], ['solid', 'Solid']] },
        /* One row, five steps, and it moves the root font size - so it reaches the body copy,
           the headings, the tables, the field labels and the rail in one go instead of the one
           card a body-size selector would reach. It replaces the two-step Type scale row, which
           only lifted the workspace's own body size. */
        { key: 'textSize', label: 'Text size', caption: '',
          options: [['sm', 'Small'], ['md', 'Default'], ['lg', 'Large'], ['xl', 'Larger'], ['xxl', 'Largest']] },
        /* The Glass tint row is gone: it wrote data-glass-tint and --glass-tint, and no surface in
           the product paints from either. Its only consumer was .glass / .glass-strong, and neither
           class is used by any page or any script (measured: zero elements on student.html,
           courses.html, and zero matches in frontend/pages/*.html or frontend/js/*.js). A control
           that moves a variable nothing reads looks like a working feature in the panel, which is
           worse than a dead button. The default key stays in APPEARANCE_DEFAULTS so a stored choice
           does not error on the next load; the row is what goes. */
        { key: 'themeTransition', label: 'Theme change', caption: 'Sweep is a circle from the theme control.',
          options: [['sweep', 'Sweep'], ['fade', 'Fade'], ['none', 'None']] },
        { key: 'toast', label: 'Message position', caption: '',
          options: [['bottom', 'Bottom right'], ['top', 'Top right']] },
        { key: 'density', label: 'Density', caption: '',
          options: [['compact', 'Compact'], ['comfortable', 'Comfortable'], ['spacious', 'Spacious']] },
        { key: 'avatarShape', label: 'Avatar shape', caption: '',
          options: [['circle', 'Circle'], ['squircle', 'Squircle']] },
        { key: 'shadowDepth', label: 'Shadow depth', caption: '',
          options: [['deep', 'Deep'], ['flat', 'Flat']] },
        { key: 'dockLabels', label: 'Dock labels', caption: 'On a phone, this is the dock bar.',
          options: [['on', 'Shown'], ['off', 'Hidden']] },
        /* The dock and the list are one set of destinations drawn two ways, and the arrow in the
           dock's foot is the same switch. This row writes hyt_dock_mode, the key the dock reads at
           boot, so the row, the arrow and the next page load cannot disagree: whichever of the two
           a reader used last is the one the page opens in. */
        { key: 'dockMode', label: 'Navigation', caption: 'Dock is the icon column. List shows the same destinations as named rows.',
          options: [['rail', 'Dock'], ['list', 'List']] },
        /* Two options, because there are two behaviours. Everything that reads Motion asks one
           question - is it "full" - and answers it the same way for Reduced and for Off, so a third
           label was a choice that changed nothing. A stored "off" reads as Reduced. */
        { key: 'motion', label: 'Motion', caption: 'Includes the canvases.',
          options: [['full', 'Full'], ['reduced', 'Reduced']] },
        { key: 'contentWidth', label: 'Content width', caption: 'Narrower takes 80px off the column cap, so the table and the cards step in.',
          options: [['comfortable', 'Full'], ['contained', 'Narrower']] },
        { key: 'radius', label: 'Corners', caption: '',
          options: [['soft', 'Soft'], ['sharp', 'Sharp']] },
        /* The open navigation list has its own corners, and its own switch: he likes the curve, so
           Rounded is the default, and Square turns it off for anyone who wants the list to sit on
           the page as a rectangle. It flips one token the list reads for its panel and its rows
           together, so the head, the rows and the foot cannot disagree. */
        { key: 'dockCorners', label: 'List corners', caption: 'The open navigation list. Square drops its curve.',
          options: [['on', 'Rounded'], ['off', 'Square']] },
        { key: 'cardEdge', label: 'Card edge', caption: '',
          options: [['hairline', 'Hairline'], ['strong', 'Strong'], ['none', 'None']] },
        { key: 'lineHeight', label: 'Line height', caption: '',
          options: [['normal', 'Normal'], ['airy', 'Airy']] },
        { key: 'headingScale', label: 'Heading size', caption: '',
          options: [['normal', 'Normal'], ['large', 'Large']] },
        { key: 'headingInk', label: 'Heading color', caption: '',
          options: [['ink', 'Ink'], ['accent', 'Accent']] },
        { key: 'readingBar', label: 'Reading bar', caption: 'A thin accent bar at the top edge that fills as you scroll.',
          options: [['off', 'Off'], ['on', 'On']] },
        { key: 'topbar', label: 'Top bar', caption: '',
          options: [['sticky', 'Stays'], ['scroll', 'Scrolls away']] }
    ];
    /* Which card a row is drawn in. The registry above stays one list, because a row is one object;
       this map says where it goes. Fonts is the face and the sizes that go with it, Interface is how
       the page behaves, Design is what it looks like. A row missing from this map still renders - it
       joins Design - so a row added by another patch cannot vanish by being unclaimed. */
    var ROW_PANEL = {
        typeface: 'fonts', textSize: 'fonts', lineHeight: 'fonts', headingScale: 'fonts',
        motion: 'interface', themeTransition: 'interface', dockLabels: 'interface', dockMode: 'interface',
        topbar: 'interface', readingBar: 'interface', toast: 'interface',
        focusRing: 'interface', selection: 'interface',
        theme: 'design', palette: 'design', accentColor: 'design', headingInk: 'design',
        transparency: 'design', glassTint: 'design', shadowDepth: 'design', cardEdge: 'design',
        radius: 'design', density: 'design', contentWidth: 'design', avatarShape: 'design',
        dockCorners: 'design'
    };
    /* [id, title, note]. The id is the slot the page carries: #hyt-fonts, #hyt-interface, #hyt-design. */
    var APPEARANCE_PANELS = [
        ['fonts', 'Fonts', ''],
        ['interface', 'Interface', ''],
        ['design', 'Design', '']
    ];
    var APPEARANCE_DEFAULTS = {
        theme: 'dark', accentColor: 'blue', typeface: 'inter', textSize: 'md',
        palette: 'northwave',
        glassTint: 'neutral', motion: 'full', themeTransition: 'sweep',
        themeCustom: 'var(--neutral-50)', accentCustom: 'var(--brand-600)',
        focusRing: 'default', selection: 'default',         transparency: 'on', toast: 'bottom', dockLabels: 'on', dockMode: 'rail', avatarShape: 'circle', density: 'comfortable', shadowDepth: 'deep', contentWidth: 'comfortable',
        radius: 'soft', cardEdge: 'hairline', dockCorners: 'on', lineHeight: 'normal', headingScale: 'normal',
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
        /* Navigation is the dock's own key, not a second copy of it. The arrow in the dock's foot
           writes hyt_dock_mode, and this row writes the same key, so the row always shows the mode
           the reader is actually in however they got there. Reading a copy stored under dockMode
           would have let the arrow change the dock while the row went on saying Dock. */
        out.dockMode = storedDockMode();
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
        /* The two-step Type scale row is one five-step Text size row now. A stored "Large" is the
           Large step, so a choice made in the old panel is the same size on the new one instead of
           being read as Default and silently shrunk. */
        if (raw.textSize === undefined && raw.typeScale === 'large') out.textSize = 'lg';
        return out;
    }
    /* The mode the dock is in, from the one key it stores. 'circle' is the old name for the folded
       mode (see workspace-dock.js), so a browser that chose it then opens folded rather than
       silently back in the column. */
    function storedDockMode() {
        try {
            var v = localStorage.getItem('hyt_dock_mode');
            if (v === 'circle') return 'list';
            return v === 'list' ? 'list' : 'rail';
        } catch (e) { return 'rail'; }
    }
    function dockLabelsStored() {
        try {
            var v = localStorage.getItem('hyt_dock_labels');
            if (v === null) return null;
            return v === '1';
        } catch (e) { return null; }
    }
    // The theme row reveals the new palette as one circle growing out of the point that was pressed.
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
    /* Where the circle starts: the pointer that asked for the change, then the control's centre, then
       the middle of the viewport. The pointer comes first because it is where the person looked - the
       control's centre put the origin 640px from a click in the middle of a 1440 screen. Every branch
       is finite, because a NaN radius paints no circle and the reveal would vanish without a word. */
    var themeRevealPoint = null;
    document.addEventListener('pointerdown', function (e) {
        if (e && isFinite(e.clientX) && isFinite(e.clientY)) themeRevealPoint = { x: e.clientX, y: e.clientY, t: Date.now() };
    }, true);
    function themeRevealOrigin(el) {
        if (themeRevealPoint && (Date.now() - themeRevealPoint.t) < 1200) return { x: themeRevealPoint.x, y: themeRevealPoint.y };
        var r = el ? el.getBoundingClientRect() : null;
        if (r && isFinite(r.left) && isFinite(r.top) && r.width && r.height) {
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }
        return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    }
    /* The distance to the farthest viewport corner plus two pixels, so the last frame of the reveal
       is a circle that covers the screen. One pixel short leaves an arc in the corner. */
    function themeRevealRadius(x, y) {
        var w = window.innerWidth, h = window.innerHeight;
        var far = Math.hypot(Math.max(x, w - x), Math.max(y, h - y));
        if (!isFinite(far) || far <= 0) far = Math.max(w, h) * 1.5;
        return Math.ceil(far) + 2;
    }
    /* One duration at every width, and the same 1400ms theme-reveal.js uses on the public pages:
       inside the one-to-two-second band a theme change should take, and free to be that long because
       the reveal is a clip-path the compositor applies rather than per-frame main-thread paint. */
    var THEME_REVEAL_MS = 1400;
    function revealTheme(mutate, originEl) {
        var reduced = appearancePrefs().motion !== 'full';
        // The panel's own Motion row, and the system setting underneath it: a person who has asked
        // their machine for no motion should not get a 1.5s reveal because the panel still says Full.
        var osReduced = false;
        try { osReduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}
        var mode = themeTransitionMode();
        var canAnimate = typeof document.startViewTransition === 'function' && !reduced && !osReduced && mode !== 'none';
        var btn = originEl || document.getElementById('hyt-theme-btn');
        if (!canAnimate) { mutate(); return false; }
        var root = document.documentElement;
        if (mode === 'fade') {
            // A plain cross-fade: the same snapshot, no geometry, same clock and curve. The class
            // carries the duration to the pseudo-elements, which have no other way to read it.
            root.classList.add('hyt-reveal-fade');
            var tf = document.startViewTransition(mutate);
            clearOnClock(root, 'hyt-reveal-fade', tf);
            return true;
        }
        var o = themeRevealOrigin(btn);
        root.style.setProperty('--hyt-reveal-x', o.x + 'px');
        root.style.setProperty('--hyt-reveal-y', o.y + 'px');
        root.style.setProperty('--hyt-reveal-r', themeRevealRadius(o.x, o.y) + 'px');
        root.style.setProperty('--hyt-theme-dur', THEME_REVEAL_MS + 'ms');
        var done = function () {
            root.style.removeProperty('--hyt-reveal-x');
            root.style.removeProperty('--hyt-reveal-y');
            root.style.removeProperty('--hyt-reveal-r');
            root.style.removeProperty('--hyt-theme-dur');
        };
        try {
            root.classList.add('hyt-reveal-sweep');
            var t = document.startViewTransition(mutate);
            /* The theme button shares this document and the same snapshot space. Registering this
               transition with the reveal lets a theme press during it end it rather than stack a
               second snapshot on top - the two paths must not fight over the same frame. */
            if (window.HYTThemeReveal && typeof window.HYTThemeReveal.adopt === 'function') window.HYTThemeReveal.adopt(t);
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
        /* Navigation writes the key the dock reads, so the choice survives the page change and the
           arrow and this row keep saying the same thing. Picking List also opens the list, the way
           the arrow does: without that, choosing the mode whose whole point is the named rows left
           a folded strip with nothing out, and the reader had to hunt for the chevron to see what
           they had just chosen. Dock folds it back to the column and closes what List opened. */
        if (key === 'dockMode') {
            var wantMode = value === 'list' ? 'list' : 'rail';
            try { localStorage.setItem('hyt_dock_mode', wantMode); } catch (e) {}
            if (window.HYT_RAIL && typeof window.HYT_RAIL.setMode === 'function') {
                window.HYT_RAIL.setMode(wantMode, { open: wantMode === 'list' });
            }
        }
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
            /* The row's ring is set on the live cards (aria-checked and is-on), but the tick is
               markup and exists only once a card is built: for the moment after a pick the ring said
               PEARL while the tick still said NORTHWAVE, on the one screen a reader is looking at.
               The theme switch's restore path already rebuilds the row; the pick path rebuilds it
               here, the same way writeCustomColor does, so both paths land the same state. Measured
               before this on the local build at 1440 and 375: after pressing the PEARL card, pearl
               had aria-checked=true and no tick while northwave had aria-checked=false and a tick. */
            if (key === 'palette') renderAppearance();
            // The dock paints its own body classes from the same store, including the two booleans
            // the panel's Motion and Density rows project onto. Re-applying here is what makes a
            // choice made in the panel reach the rail on the same click.
            if (window.HYT_UI_PREFS && typeof window.HYT_UI_PREFS.apply === 'function') window.HYT_UI_PREFS.apply();
            // A panel click has to move the settings card too: one setting, one answer, whichever
            // door it was changed at.
            if (window.HYT_SETTINGS_CARD && window.HYT_SETTINGS_CARD.redrawAll) window.HYT_SETTINGS_CARD.redrawAll();
            if (typeof after === 'function') after();
        };
        /* The theme row writes plainly. It used to open the reveal, and the reveal is withdrawn:
           while a view transition runs the document cannot be hit-tested, so every control on the
           page - this row included - answers nothing until it ends. theme-reveal.js carries the
           measurement and the constraint for bringing it back. The palette row below keeps its
           reveal; that is the one reveal left on the theme path and the same fault is reported
           against it rather than quietly carried here. */
        if (key === 'theme' && resolvedTheme(value) !== before) { write(); return; }
        // A palette is a whole-page repaint, exactly like a theme, so it arrives the same way:
        // the circle grows out of the card that was pressed. Without this the theme animated and
        // the palette snapped, which read as the effect being half-built.
        if (key === 'palette' && value !== prevValue) { revealTheme(write, originEl); return; }
        write();
    }
    function isHex(v) { return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v); }
    /* The custom colour rows open on the colour they would paint if nothing is chosen, and that
       starting value is stored as a token ("var(--neutral-50)", "var(--brand-600)") because it is
       what the stylesheets read. A token is not a colour an <input type="color"> can hold: Chromium
       rejects it, opens the swatch at black and logs a warning, so both pickers looked broken
       before anyone touched them. This asks the browser to resolve the value it was given - token,
       hex or rgb() - and hands the input a real #rrggbb. The fallback is only reached when the
       value cannot be read at all, for example before a stylesheet has loaded. */
    function resolveColorHex(value, fallback) {
        if (isHex(value)) return value.toLowerCase();
        var probe = document.createElement('span');
        probe.setAttribute('aria-hidden', 'true');
        probe.style.cssText = 'position:absolute;left:-9999px;top:-9999px;width:0;height:0;';
        probe.style.color = String(value || '');
        (document.body || document.documentElement).appendChild(probe);
        var resolved = '';
        try { resolved = window.getComputedStyle(probe).color || ''; } catch (e) { resolved = ''; }
        if (probe.parentNode) probe.parentNode.removeChild(probe);
        var m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(resolved);
        if (!m) return fallback;
        var hex2 = function (n) { var x = Math.max(0, Math.min(255, Number(n))).toString(16); return x.length === 1 ? '0' + x : x; };
        return '#' + hex2(m[1]) + hex2(m[2]) + hex2(m[3]);
    }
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
        /* The mode the reader is on wins at load. A palette declares its own mode when it is chosen -
           setPref('palette') writes PALETTE_MODE into prefs.theme at that moment - and after that this
           load path reads the mode and nothing else.
           It used to re-apply the palette's mode on every load unless the store said the theme had
           been chosen by hand, and that is what made one page in a session disagree with the rest:
           the public pages resolve prefs.theme and never consult a palette, so a store holding
           {palette: 'northwave', theme: 'light'} painted courses light and the roadmap dark, with
           nothing on screen to explain it. A palette is a set of colours, not a mode the reader did
           not ask for. Measured on the deployed build before this: same session, courses #f8fafc,
           roadmap #06070b. */
        var wantTheme = resolvedTheme(prefs.theme);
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
        setRootAttr('data-text-size', prefs.textSize);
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
        /* One attribute, one token pair: the list's panel and its rows read --rail-corner and
           --rail-row-corner, so this switch reaches the head, the rows and the foot in one move. */
        setRootAttr('data-rail-corners', prefs.dockCorners === 'off' ? 'square' : 'round');
        applyDockLabelPref();
        /* The stored mode is applied here as well as at the dock's own boot, because this runs on
           every page that carries the panel and after every pick: choosing List in Settings folds
           the column on the same click instead of on the next page load. */
        if (window.HYT_RAIL && typeof window.HYT_RAIL.setMode === 'function'
            && typeof window.HYT_RAIL.mode === 'function' && window.HYT_RAIL.mode() !== prefs.dockMode) {
            window.HYT_RAIL.setMode(prefs.dockMode);
        }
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
            /* The action, not the state. This wrote "Theme: Dark", which tells the reader what they
               can already see and says nothing about what pressing it does - while every other page
               said "Switch to light theme". Measured on the deployed build at 13:50, that was three
               vocabularies for one control: the public pages said "Switch to light theme", the three
               dashboards said "Theme: Dark", and auth said "Switch to Light Mode". One control, one
               sentence, and the sentence is the action.
               'system' is resolved here rather than named, because a press from System goes to the
               mode that is not currently on screen. */
            /* The mode ON SCREEN, not the stored one. With a palette applied the page paints the
               palette's own mode while the stored preference can say the other one, so a label read
               from prefs announced the theme the reader was already looking at: measured on the
               deployed build at 15:47, dark on screen and the button said "Switch to dark theme".
               The attribute is what is painted; the preference is the fallback for a page that has
               not painted yet. */
            var shown = document.documentElement.getAttribute('data-theme') || resolvedTheme(prefs.theme);
            var dark = shown === 'dark';
            var label = dark ? 'Switch to light theme' : 'Switch to dark theme';
            themeBtn.setAttribute('aria-label', label);
            themeBtn.title = label;
            themeBtn.setAttribute('data-theme-state', shown);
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
        // a custom colour can be the theme's own accent or the palette's; neither opens a reveal now
        write();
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
        /* Counted from a full-page render of index.html in NORTHWAVE at 1440 on 12 Dec, every pixel
           bucketed to the nearest of the four tokens: ground 58.2, card 35.2, accent 3.7, ink 3.0.
           Home only - the dashboard's own screenshot stops at the viewport, so its figures are not
           in these four numbers and the row caption's "home page and the dashboard" is true of the
           other thirteen palettes and not of this one. */
        'northwave': { name: 'NORTHWAVE', group: 'current', radius: 18, bars: [['var(--pal-1)', 58.2, 'ground'], ['var(--pal-2)', 35.2, 'card'], ['var(--pal-3)', 3.7, 'accent'], ['var(--pal-4)', 3.0, 'ink']] },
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
        /* Counted the same way as the rest: a full-page render of index.html at 1440 in each
           palette, every pixel bucketed to the nearest of the four tokens. Both are paper palettes
           that were styled in style.css and never offered, so these are their first numbers. */
        'sand': { name: 'SAND', group: 'earthy', radius: 12, bars: [['var(--pal-1)', 51.3, 'ground'], ['var(--pal-2)', 28.5, 'card'], ['var(--pal-3)', 2.5, 'accent'], ['var(--pal-4)', 17.7, 'ink']] },
        'forest': { name: 'FOREST', group: 'earthy', radius: 12, bars: [['var(--pal-1)', 52.5, 'ground'], ['var(--pal-2)', 27.3, 'card'], ['var(--pal-3)', 2.3, 'accent'], ['var(--pal-4)', 17.8, 'ink']] },
    };
    /* A palette is judged in the mode it was drawn for. Nine of the sixteen are dark grounds and
       seven are light, and a palette opened in the wrong mode is the palette not working at all, so
       choosing one opens its own mode instead of leaving the visitor to find out. The theme row
       still works afterwards: this only writes the mode at the moment of choosing. */
    var PALETTE_MODE = {
        'northwave': 'dark',
        'volt': 'dark', 'pearl': 'dark', 'bloom': 'dark', 'drift': 'dark', 'pink': 'dark',
        'lime': 'dark', 'night-violet': 'dark', 'charcoal': 'dark',
        'blue': 'light', 'sage': 'light', 'brown': 'light', 'lavender': 'light', 'oat': 'light',
        'sand': 'light', 'forest': 'light'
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
    /* Grouped by what a person came to change, not by which module owns the row. The first group
       is the whole look in one place - the theme, the palette, the accent, the face, the text
       size - and Motion joins it instead of standing in a section of its own, because how a page
       moves is part of how it looks, and he asked for the look and the size together. What is
       left is what a row changes: the surface it sits on, the layout, the two access signals,
       and where a message appears. */
    var APPEARANCE_GROUPS = [
        ['Interface', '', 'lead',
            ['theme', 'palette', 'accentColor', 'typeface', 'textSize', 'headingScale', 'headingInk',
             'themeTransition', 'motion']],
        ['Surface', '', 'standard',
            ['transparency', 'glassTint', 'shadowDepth', 'cardEdge', 'radius']],
        ['Layout', '', 'standard',
            ['contentWidth', 'density', 'lineHeight', 'dockLabels', 'avatarShape', 'topbar', 'readingBar']],
        ['Access', '', 'compact',
            ['focusRing', 'selection']],
        ['Feedback', '', 'compact',
            ['toast']]
    ];

    function renderAppearance(focusRow, focusValue) {
        var host = document.getElementById('hyt-appearance');
        // A page that carries the three split slots has no single panel host, and must not need one.
        var splitHosts = ['fonts', 'interface', 'design'].map(function (k) { return document.getElementById('hyt-' + k); });
        var split = splitHosts.every(function (el) { return !!el; });
        if (!split && !host) return;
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
        /* Navigation switches the dock's shape, so it only renders where a dock is standing. The
           admin console draws its own header and mounts no dock: its navigation is the top bar and
           the page sections, so the row there would store a choice with nothing to move. The gate
           is the dock element, not the role, so the row appears by itself the day that page gains
           one. The dock is in the document before this runs on every page that has one - shared-shell
           builds it with the header - so this cannot miss it. */
        available.dockMode = !!document.getElementById('hyt-side-dock');
        var rowHtml = {};
        var rowOrder = [];
        APPEARANCE_ROWS.forEach(function (row) {
            if (available[row.key] === false) return;
            var current = prefs[row.key];
            /* Off and Reduced are one behaviour, so a value stored before this row had two
               options still finds its pill instead of leaving the row with nothing chosen. */
            if (row.key === 'motion' && current === 'off') current = 'reduced';
            rowOrder.push(row.key);
            var rowOut = '<div class="hyt-appear-row" data-row="' + row.key + '">'
                + '<div class="hyt-appear-copy"><span class="hyt-appear-label">' + row.label + '</span>'
                + (row.caption ? '<span class="hyt-appear-caption">' + row.caption + '</span>' : '') + '</div>'
                + '<div class="hyt-appear-control">';
            /* The custom color is the last choice in its row, so it belongs inside the same pill
               group as the presets. As a sibling it wrapped to a line of its own and read as a
               leftover rather than a fourth option. */
            var customHtml = '';
            if (row.customKey) {
                var customOn0 = String(current) === 'custom';
                /* A saved custom value wins, and it is always hex. With none saved the row opens on
                   the token it would paint, resolved to the #rrggbb the input can actually hold. */
                /* A saved custom value wins. Otherwise the swatch opens on what the row paints
                   right now, and when even that cannot be read it opens on the fallback token from
                   system.css - never on a colour written here, because a raw value in a script is
                   the same visual decision as a raw value in a stylesheet, and the guard keeps
                   those in system.css. If neither resolves, the input carries no value at all
                   rather than a colour this page invented. */
                var shown0 = customOn0 && isHex(prefs[row.customKey])
                    ? prefs[row.customKey]
                    : resolveColorHex(row.key === 'theme' ? 'var(--color-background)' : 'var(--color-primary)',
                        resolveColorHex(row.key === 'theme' ? 'var(--hyt-swatch-fallback-surface)' : 'var(--hyt-swatch-fallback-accent)', ''));
                customHtml = '<label class="hyt-color' + (customOn0 ? ' is-on' : '') + '" data-value="custom">'
                    + '<input type="color"' + (isHex(shown0) ? ' value="' + shown0 + '"' : '') + ' aria-label="' + row.customLabel + '" aria-checked="' + customOn0 + '" role="radio" data-custom="' + row.key + '">'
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
        if (split) {
            /* One card per thing a person came to change. The rows keep their registry entries and
               their order; only the card they are drawn in changes. A row whose panel has no slot
               on this page is not silently dropped: the page either carries all three slots or it
               carries none and takes the single grouped card below. */
            APPEARANCE_PANELS.forEach(function (p, i) {
                var keys = rowOrder.filter(function (k) { return (ROW_PANEL[k] || 'design') === p[0]; });
                if (!keys.length) { splitHosts[i].innerHTML = ''; return; }
                splitHosts[i].innerHTML = '<div class="hyt-appear-head"><h2>' + p[1] + '</h2>'
                    + (p[2] ? '<p>' + p[2] + '</p>' : '') + '</div>'
                    + '<div class="hyt-appear-groups"><section class="hyt-appear-group is-standard" aria-label="' + p[1] + '">'
                    + '<div class="hyt-appear-group-body">' + keys.map(function (k) { return rowHtml[k]; }).join('') + '</div>'
                    + '</section></div>';
            });
        } else if (host.getAttribute('data-folds') === 'on') {
        /* Three disclosures instead of one long card: Fonts, Interface and Design are the three
           things a person comes here to change, and the employer and admin pages had the whole
           card at 2,484px of scrolling with the four internal groups inside it. The rows and their
           order are untouched - only the box each one is drawn in changes - and the fold state is
           the page's own (js/settings-folds.js), so a re-render after a choice keeps the group the
           reader has open. The first group is open when nothing has been remembered, because a
           settings page that arrives as a column of closed bars says nothing about itself. */
        var noteAlready = !!document.querySelector('.hyt-settings-group-note');
        var foldHtml = APPEARANCE_PANELS.map(function (p, i) {
            var keys = rowOrder.filter(function (k) { return (ROW_PANEL[k] || 'design') === p[0]; });
            if (!keys.length) return '';
            var isOpen = (window.HYT_FOLDS && typeof window.HYT_FOLDS.open === 'function')
                ? window.HYT_FOLDS.open(p[0], i === 0)
                : i === 0;
            return '<details class="hyt-fold" data-fold="' + p[0] + '"' + (isOpen ? ' open' : '') + '>'
                + '<summary class="hyt-fold-summary">' + p[1] + '</summary>'
                + '<div class="hyt-appear-groups"><section class="hyt-appear-group is-standard" aria-label="' + p[1] + '">'
                + '<div class="hyt-appear-group-body">' + keys.map(function (k) { return rowHtml[k]; }).join('') + '</div>'
                + '</section></div></details>';
        }).join('');
        host.innerHTML = (noteAlready ? '' : '<div class="hyt-appear-head"><p>Saved in this browser only: another browser or device opens with the defaults.</p></div>')
            + '<div class="hyt-appear-folds">' + foldHtml + '</div>';
        } else {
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
        host.innerHTML = '<div class="hyt-appear-head"><h2>Interface</h2>'
            + '<p>Saved in this browser only: another browser or device opens with the defaults.</p></div>'
            + '<div class="hyt-appear-groups">' + groups + '</div>';
        }
        var panels = split ? splitHosts : [host];
        panels.forEach(function (panelEl) {
        panelEl.querySelectorAll('.hyt-appear-row').forEach(function (rowEl) {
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
        });
        // The folds the card just drew are new nodes, so their remembered state and their toggle
        // listeners are attached here; the page's own folds were bound when it loaded.
        if (window.HYT_FOLDS && typeof window.HYT_FOLDS.init === 'function') window.HYT_FOLDS.init();
        // A re-render replaces the buttons, so keyboard focus has to be put back on the option
        // that was just chosen or the next Tab press starts from the top of the page again.
        if (focusRow && focusValue) {
            var again = document.querySelector('.hyt-appear-row[data-row="' + focusRow + '"] [data-value="' + focusValue + '"]');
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
            + (row.caption ? '<span class="hyt-appear-caption">' + row.caption + '</span>' : '') + '</div>'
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
            caption: '',
            options: [['compact', 'Icon dock'], ['expanded', 'Expanded sidebar']],
            current: function () { var st = ui(); return (st && st.get().sidebarMode) || 'compact'; },
            write: function (v) { var st = ui(); if (st) st.save({ sidebarMode: v }); } });
        rows.push({ key: 'liquidGlass', label: 'Liquid glass',
            caption: '',
            options: [['on', 'Frosted'], ['off', 'Solid']],
            current: function () { return boolKey('liquidGlass', false) ? 'on' : 'off'; },
            write: function (v) { var st = ui(); if (st) st.save({ liquidGlass: v === 'on' }); } });
        /* Motion and Rail labels used to sit here as well, one card below the Interface panel that
           already carries both rows. Two controls for one setting on one page is the scattering
           this pass removes: the panel's Motion row (now in the Interface group) and its Dock
           labels row are the only doors, and this card keeps the two settings the panel has no
           home for - the rail's own shape and the glass behind it. */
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
    /* The Navigation row is drawn only while a dock is in the document, because a dock is the only
       thing it moves. Which comes first - the card or the dock - is the page's business, and on the
       admin console the answer changed after both: the shell mounts with a dock and the console's
       own header then takes it away, which left a row offering a choice the page could not show.
       Watching for the element instead of guessing at the order keeps the card describing the page
       it is actually on. Cheap: one comparison per mutation, redraw only when it flips. */
    (function watchDockForRow() {
        var start = function () {
            if (!document.body) return;
            /* The row is drawn by the gate above; this keeps it honest afterwards. A page can lose
               its dock after the card is drawn - the admin console mounts the shell, then its own
               header takes the dock away - and a redraw there would have to survive whatever threw
               in the page's own code. Hiding the row that is already there cannot fail, and the
               gate still keeps it out of a fresh render. */
            var sync = function () {
                var row = document.querySelector('[data-row="dockMode"]');
                if (!row) return;
                row.hidden = !document.getElementById('hyt-side-dock');
            };
            window.HYT_DOCK_ROW_SYNC = sync;
            if (window.MutationObserver) {
                /* kept on the window, not on a local: an observer with no other reference is garbage
                   and its callbacks stop, which is exactly how this row outlived its dock once. */
                window.HYT_DOCK_WATCH = new MutationObserver(function () { try { sync(); } catch (e) {} });
                window.HYT_DOCK_WATCH.observe(document.body, { childList: true, subtree: true });
            }
            try { sync(); } catch (e) {}
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
        else start();
    })();
    function mountAppearance() {
        adoptThemeKey();
        // The tokens go on <html> and the motion class on <body>, so they are the page's, not the
        // panel's. Applying them before the section is looked for means a stored choice paints on
        // every page, including the ones whose settings section is drawn later or never exists.
        // Before this, a stored Reduced motion was lost on reload until the panel was opened.
        applyAppearance();
        var section = document.querySelector('[data-ws-section="settings"]');
        if (!section) return;
        // A page with the three split slots carries its own cards and needs no panel built for it.
        var splitReady = !!document.getElementById('hyt-fonts') && !!document.getElementById('hyt-interface') && !!document.getElementById('hyt-design');
        var host = document.getElementById('hyt-appearance');
        if (!host && !splitReady) {
            host = document.createElement('div');
            host.id = 'hyt-appearance';
            host.className = 'hyt-panel-card hyt-appearance';
            // The section opens on the person: the card is mounted where the page says it goes,
            // which is under the profile block, not in front of the section heading. A page with
            // no slot keeps the old placement rather than losing the card.
            var slot = section.querySelector('#hyt-appearance-slot');
            /* The slot is where the page says how it wants the card drawn - a page that asks for
               the folded shape says so on the slot - so the request moves to the host with it. */
            if (slot && slot.getAttribute('data-folds')) host.setAttribute('data-folds', slot.getAttribute('data-folds'));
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

    /* palettes is the list of names this build actually ships. The theme switch asks it before it
       restores a remembered palette: a name that no longer exists - EMBER was removed for being
       DRIFT's twin - would otherwise be written to the root, answer no stylesheet, and drop the
       page to the light base instead of northwave. One list, read from the same object the panel
       draws its cards from. */
    window.HYT_APPEARANCE = { render: renderAppearance, apply: applyAppearance, prefs: appearancePrefs, palettes: Object.keys(PALETTES) };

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
    //
    // The bar's button is NOT wrapped any more. It used to have its inline onclick taken away and
    // be re-bound through revealTheme(), so that the shell could wrap the press in its own View
    // Transition. Two reveals then existed for one press - this one and the one theme-reveal.js
    // puts around i18n.applyTheme - and the inner one could only ever be skipped. It bought nothing
    // and it hid the real fault, which was that the transition overlay swallows every press made
    // while it runs: four presses read light,dark,dark,dark,dark, and removing this wrapper changed
    // none of the four rows. The button keeps its own onclick and the one reveal in
    // theme-reveal.js owns the animation for every page, this shell's pages included.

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

    function mountSharedShell(config = {}) {
        const role = String(config.role || 'student').toLowerCase();
        const roleLabel = config.roleLabel || (role.charAt(0).toUpperCase() + role.slice(1));

        // Remove any legacy/duplicate headers or docks before mounting the canonical shell
        if (window.HYT_MNAV && window.HYT_MNAV.unmount) { try { window.HYT_MNAV.unmount(); } catch (e) {} }
        document.querySelectorAll('#hyt-shared-topbar, header.hyt-ws-topbar, header.navbar, aside#hyt-side-dock, #hyt-dock-mobile-toggle, #hyt-rail-panel').forEach((el) => el.remove());

        const wrapper = document.createElement('div');
        wrapper.innerHTML = renderTopbar(role, roleLabel);
        const body = document.body;
        body.classList.add('hyt-ws-body');
        while (wrapper.lastElementChild) {
            body.insertBefore(wrapper.lastElementChild, body.firstChild);
        }

        /* A browser with no session has no account for this bar to show, and the workspace chip was
           drawn from the role label, which names the page rather than a person: a signed-out
           visitor read "S Student" beside nothing at all, an identity nobody has. It is the only
           account control this bar has, so it is not removed: it becomes the same chip the public
           bar shows a stranger - the person glyph and "Sign in", pointing at the sign-in page.
           Signed in, the chip is exactly what it was. */
        if (!sessionUser()) {
            const chip = document.getElementById('hyt-ws-profile-chip');
            if (chip && chip.tagName === 'BUTTON') {
                const signIn = document.createElement('a');
                signIn.className = 'hyt-ws-avatar-chip';
                signIn.id = 'hyt-ws-profile-chip';
                signIn.setAttribute('data-guest', '1');
                signIn.setAttribute('href', (config.navPrefix || '') + 'auth.html');
                signIn.setAttribute('aria-label', 'Sign in');
                signIn.innerHTML = '<span class="hyt-ws-avatar-img" id="hyt-ws-avatar-box">' + GUEST_GLYPH + '</span>'
                    + '<span id="hyt-ws-user-name">Sign in</span>';
                chip.replaceWith(signIn);
            }

            stripGuestChrome();
        }

        bindAccountMenu();
        /* The first account menu drawn on a page keeps the id the audits and the older code look
           for; the second (index.html has a bar at each width) is reachable by its class, and the
           id follows whichever one is open. */
        var accountMenu = accountMenuIn(document.getElementById('hyt-shared-topbar') || document);
        if (accountMenu && !document.getElementById('hyt-account-menu')) accountMenu.id = 'hyt-account-menu';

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

    /* One definition of what an avatar address may be, because two places now paint it: the first
       paint, straight into the bar's markup, and the account read that follows. An <img src> is
       not the place to discover that a string was not an address. */
    function isAccountAvatarUrl(value) {
        /* The one rule for a picture, from the file every page loads first: an https link, a data
           image, or the server's own media path. The path is what the account row carries now that
           the bytes live in account_media, and a bar that did not know it drew initials over a
           photo the account had saved. */
        if (window.HYT_MEDIA && typeof window.HYT_MEDIA.isImage === 'function') return window.HYT_MEDIA.isImage(value);
        return typeof value === 'string' && value.length <= 200000 &&
            /^(https:\/\/[^\s]+|data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+)$/i.test(value);
    }

    /* The address to load it from: the media path is relative, so a page pointed at an API on
       another origin has to ask that origin for the bytes. */
    function accountAvatarSrc(value) {
        if (window.HYT_MEDIA && typeof window.HYT_MEDIA.src === 'function') return window.HYT_MEDIA.src(value);
        return value;
    }

    /* The chip's face at the moment the bar is drawn. The account read has not answered yet, and
       an initial that swaps to the photo once it does is a flicker on every load of every page.
       The browser already holds the account it signed in, so the photo can be the first thing
       drawn; the read still repaints it afterwards, in case the account changed elsewhere. */
    function firstPaintFace(cachedAvatar, fallbackHtml) {
        return isAccountAvatarUrl(cachedAvatar)
            ? '<img src="' + escapeHtml(accountAvatarSrc(cachedAvatar)) + '" alt="">'
            : fallbackHtml;
    }

    function paintAccountAvatar(box, avatarUrl, initial) {
        if (!box) return;
        var fallback = String(initial || 'U').trim().charAt(0).toUpperCase() || 'U';
        var src = isAccountAvatarUrl(avatarUrl) ? accountAvatarSrc(avatarUrl) : '';
        /* The first paint may already have drawn this exact photo. Redrawing it would take the
           letter back for an instant and decode the image again. Only when that image actually
           decoded: an address that is shaped like an image but is not one has no error handler on
           it yet, and skipping it would leave a blank circle where the letter belongs. */
        var shown = box.querySelector('img');
        if (shown && shown.getAttribute('src') === src && shown.complete && shown.naturalWidth > 0) return;
        box.textContent = fallback;
        if (!src) return;
        var image = document.createElement('img');
        image.alt = '';
        image.addEventListener('error', function () {
            if (image.parentNode === box) box.textContent = fallback;
        }, { once: true });
        box.replaceChildren(image);
        image.src = src;
    }

    function updateAccount(o) {
        o = o || {};
        var chip = document.getElementById('hyt-ws-profile-chip');
        if (!chip) return;
        var box = document.getElementById('hyt-ws-avatar-box');
        var label = document.getElementById('hyt-ws-user-name');
        if (box) {
            if (o.signedOut) box.innerHTML = GUEST_GLYPH;
            else paintAccountAvatar(box, o.user && o.user.avatarUrl, o.initial);
        }
        if (label) label.textContent = o.signedOut ? 'Sign in' : (o.name || 'Account');
        chip.setAttribute('data-guest', o.signedOut ? '1' : '0');
        clearSeatMark();
        if (chip.tagName === 'A' && o.href) chip.setAttribute('href', o.href);
        /* The landing page had a bell in its own row. That row is the mobile bar now, so the bell
           lives beside the chip here for the same reason it did before: a signed-in reader should
           not lose their notifications by landing on the public page. Signed out there is nothing
           to notify, and the bar stays two controls wide. */
        var bell = document.getElementById('hyt-public-bell');
        if (bell) {
            bell.setAttribute('data-guest', o.signedOut ? '1' : '0');
            bell.style.display = !o.signedOut && visibleBarKeys().indexOf('bell') >= 0 ? 'inline-flex' : 'none';
        }
    }

    /* What a bar drawn for a visitor with no session must not carry: the workspace's own search
     * field, and - outside the published preview - the dock with its nine buttons. Both are
     * signed-in chrome, and the chip beside them already says "Sign in": a visitor reading a page
     * before making an account was shown the dock and the workspace search as if they were already
     * inside. It runs wherever the bar is drawn, because a page that re-renders its bar would
     * otherwise put them back after the first strip. */
    function stripGuestChrome() {
        if (sessionUser()) return;
        var searchForm = document.getElementById('hyt-ws-search-form');
        if (searchForm && searchForm.parentNode) searchForm.parentNode.removeChild(searchForm);
        /* the published export keeps its dock: there the page is the shipped preview, there is no
           API to ask, and the dock is how that preview is navigated */
        if (previewSurface()) return;
        ['hyt-side-dock', 'hyt-dock-mobile-toggle', 'hyt-rail-panel'].forEach(function (id) {
            var el = document.getElementById(id);
            if (el && el.parentNode) el.parentNode.removeChild(el);
        });
        /* the room the expanded sidebar reserved goes with it, or a 252px empty column is left */
        document.body.classList.remove('hyt-sidebar-expanded');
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
        /* The marks were markup a moment ago, so the one optical size (js/topbar-account.js) is
           applied here rather than at load. */
        if (window.HYT_NAV_FIT) window.HYT_NAV_FIT.fit(host);
        stripGuestChrome();
        return host;
    }

    /* One optical size for every nav mark - the same routine js/topbar-account.js carries, in this
     * file because the workspace pages (student, admin, employer, explore) load this script and not
     * that one, and the content pages load that one and not this. Two copies is one more than this
     * deserves; it is here so the workspace bar and the public bar cannot draw the marks at two
     * sizes, and it goes when the two bars become one component. The longest side of the drawing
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

    /* Which accounts are demo seats. The chip no longer says so - he decided against a pill
       reading the role beside the name - but the two callers still ask, because a demo seat is a
       fact about the account and not a label on it. */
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

    /* The account chip prints the account's name and nothing else. It used to carry a second pill
       reading the role the seat signs in as - STUDENT, EMPLOYER, ADMIN - drawn for a seeded seat or
       a surface with no server behind it, and the stylesheet then hid the name to make room for it,
       so the corner of the bar said STUDENT instead of who was signed in. He decided against the
       mark.

       Nothing reads the element: the callers ask for it through HYT_DEMO_MARK.mark and the
       stylesheet's rules are keyed on the class, so the export stays and does the only thing left
       for it - takes a pill back off a chip that a page drew before this change. */
    function clearSeatMark() {
        var chip = document.getElementById('hyt-ws-profile-chip');
        if (!chip) return false;
        var mark = chip.querySelector('.hyt-demo-mark');
        if (mark && mark.parentNode) mark.parentNode.removeChild(mark);
        chip.removeAttribute('data-demo');
        return false;
    }

    window.HYT_DEMO_MARK = { mark: clearSeatMark, isDemo: isDemoUser, preview: previewSurface };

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

    window.HYT_TOPBAR = { render: renderTopbar, mount: mountTopbar, updateAccount: updateAccount, paintAvatar: paintAccountAvatar };

    window.HYT_SHARED_SHELL = {
        mount: mountSharedShell,
        applyDockLabelPref: applyDockLabelPref
    };
})(window, document);
