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

    function renderBrandLogo(roleLabel) {
        return `
            <div class="hyt-ws-brand-group">
                <a href="../index.html" class="brand-wrapper" aria-label="HuntYourTrack Home">
                    <span class="brand-mark">
                        <img src="../assets/favicon.svg?v=2" alt="HuntYourTrack" width="24" height="24" style="display:block;object-fit:contain;">
                    </span>
                    <span class="brand-title"><span class="brand-word-hunt">Hunt</span><span class="brand-word-your">Your</span><span class="brand-word-track">Track</span></span>
                </a>
            </div>
        `;
    }

    function renderTopbar(role, roleLabel) {
        const roadmapsHref = 'roadmap.html';
        const savedHref = role === 'student' ? '#saved' : 'courses.html';
        return `
            <header class="hyt-ws-topbar" id="hyt-shared-topbar">
                <div class="hyt-ws-topbar-inner">
                    ${renderBrandLogo(roleLabel)}

                    <nav class="hyt-ws-nav-links" aria-label="Primary Navigation">
                        <a href="../index.html">${wsNavIcon('M3 11l9-8 9 8v9a2 2 0 0 1-2 2h-4v-6H9v6H5a2 2 0 0 1-2-2z')}<span>Home</span></a>
                        <a href="courses.html">${wsNavIcon('M4 19.5A2.5 2.5 0 0 1 6.5 17H20|M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z')}<span>Courses</span></a>
                        <a href="internships.html">${wsNavIcon('M22 10 12 5 2 10l10 5 10-5z|M6 12.5V17c0 1.7 2.7 3 6 3s6-1.3 6-3v-4.5')}<span>Internships</span></a>
                        <a href="jobs.html">${wsNavIcon('<rect x="3" y="7" width="18" height="14" rx="2"/>|M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2')}<span>Jobs</span></a>
                        <a href="roadmap.html">${wsNavIcon('M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z|M9 4v14M15 6v14')}<span>Roadmap</span></a>
                        <a href="providers.html">${wsNavIcon('M9 2v5M15 2v5|M6 7h12v4a6 6 0 0 1-12 0z|M12 17v5')}<span>Providers</span></a>
                    </nav>

                    <form id="hyt-ws-search-form" class="hyt-ws-search-form hyt-topbar-search-wrap" role="search">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="opacity:0.6;flex-shrink:0;"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
                        <input id="hyt-ws-search-input" type="search" placeholder="Search courses, tracks, or skills..." autocomplete="off">
                        <div id="hyt-ws-search-dropdown" class="hyt-search-dropdown" hidden></div>
                    </form>

                    <div class="hyt-ws-user-cluster">
                        <div class="hyt-notif-wrap" style="position:relative;display:inline-flex;">
                            <button type="button" class="nav-util-btn nav-icon-only-btn hyt-notif-bell-btn" id="hyt-ws-notif-btn" aria-label="Notifications" title="Notifications" onclick="window.HYT_NOTIFICATIONS && window.HYT_NOTIFICATIONS.toggleDropdown(this)">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
                                <span class="hyt-notif-badge" style="display:none;">0</span>
                            </button>
                            <div class="hyt-notif-dropdown" hidden></div>
                        </div>
                        <a href="${savedHref}" class="nav-util-btn nav-icon-only-btn hyt-ws-saved-btn" id="hyt-ws-bookmarks-btn" aria-label="Saved & Bookmarks" title="Saved & Bookmarks">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
                        </a>
                        <button id="hyt-theme-btn" class="nav-util-btn nav-icon-only-btn" type="button" aria-label="Toggle Dark/Light Mode" onclick="window.hytI18n && window.hytI18n.toggleTheme()">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>
                        </button>
                        <button type="button" class="hyt-ws-avatar-chip" id="hyt-ws-profile-chip" title="Account Settings" onclick="window.HYT_WORKSPACE && window.HYT_WORKSPACE.select('settings')">
                            <span class="hyt-ws-avatar-img" id="hyt-ws-avatar-box">${escapeHtml((roleLabel || 'U').charAt(0).toUpperCase())}</span>
                            <span id="hyt-ws-user-name">${escapeHtml(roleLabel)}</span>
                        </button>
                        <button type="button" id="hyt-ws-signout" class="nav-util-btn nav-icon-only-btn hyt-signout-btn" title="Sign Out" aria-label="Sign Out" onclick="window.HYT_WORKSPACE && window.HYT_WORKSPACE.signOut()">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
                        </button>
                        <!-- On a phone the bar holds the brand, the theme switch, the bell and the avatar;
                             sign out and saved items live in this menu under the avatar, the way the
                             account menus on GitHub, Linear and Vercel work. -->
                        <div class="hyt-account-menu" id="hyt-account-menu" role="menu" aria-label="Account" hidden>
                            <a class="hyt-account-menu-item" role="menuitem" href="#overview" data-hyt-section="overview">${menuIcon('M3 10.5 12 3l9 7.5|M5 9.5V21h14V9.5')}<span>My dashboard</span></a>
                            <a class="hyt-account-menu-item hyt-account-menu-saved" role="menuitem" href="${savedHref}" ${role === 'student' ? 'data-hyt-section="saved"' : ''}>${menuIcon('M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z')}<span>Saved items</span></a>
                            <a class="hyt-account-menu-item" role="menuitem" href="#settings" data-hyt-section="settings">${menuIcon('M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z|M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z')}<span>Settings</span></a>
                            <button type="button" class="hyt-account-menu-item hyt-account-menu-out" role="menuitem" id="hyt-account-menu-signout">${menuIcon('M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4|M16 17l5-5-5-5|M21 12H9')}<span>Log out</span></button>
                        </div>
                    </div>
                </div>
            </header>
            <aside id="hyt-side-dock" class="hyt-side-dock" aria-label="${escapeHtml(roleLabel)} Workspace Dock"></aside>
            <button type="button" id="hyt-dock-mobile-toggle" class="hyt-dock-mobile-toggle" aria-label="Toggle Workspace Dock" aria-expanded="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m6 9 6 6 6-6"/></svg>
            </button>
        `;
    }

    function bindAccountMenu() {
        const chip = document.getElementById('hyt-ws-profile-chip');
        const menu = document.getElementById('hyt-account-menu');
        const signOut = document.getElementById('hyt-account-menu-signout');
        if (!chip || !menu) return;

        function open() {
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
            e.stopPropagation();
            if (menu.hidden) open(); else close(true);
        });
        document.addEventListener('click', function (e) {
            if (!menu.hidden && !menu.contains(e.target) && e.target !== chip) close(false);
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && !menu.hidden) { e.preventDefault(); close(true); }
        });
        menu.querySelectorAll('[data-hyt-section]').forEach(function (item) {
            item.addEventListener('click', function (e) {
                e.preventDefault();
                close(false);
                const id = item.getAttribute('data-hyt-section');
                if (window.HYT_WORKSPACE && typeof window.HYT_WORKSPACE.select === 'function') window.HYT_WORKSPACE.select(id);
            });
        });
        if (signOut) signOut.addEventListener('click', function () {
            close(false);
            if (window.HYT_WORKSPACE) window.HYT_WORKSPACE.signOut();
        });
    }

    function applyDockLabelPref() {
        try {
            var v = localStorage.getItem('hyt_dock_labels');
            var on = v === null ? true : v === '1';
            document.body.classList.toggle('hyt-dock-labels-off', !on);
        } catch (e) {}
    }

    function mountSharedShell(config = {}) {
        const role = String(config.role || 'student').toLowerCase();
        const roleLabel = config.roleLabel || (role.charAt(0).toUpperCase() + role.slice(1));

        // Remove any legacy/duplicate headers or docks before mounting the canonical shell
        document.querySelectorAll('#hyt-shared-topbar, header.hyt-ws-topbar, header.navbar, aside#hyt-side-dock, #hyt-dock-mobile-toggle').forEach((el) => el.remove());

        const wrapper = document.createElement('div');
        wrapper.innerHTML = renderTopbar(role, roleLabel);
        const body = document.body;
        body.classList.add('hyt-ws-body');
        while (wrapper.lastElementChild) {
            body.insertBefore(wrapper.lastElementChild, body.firstChild);
        }

        bindAccountMenu();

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
        if (typeof window.HYT_WORKSPACE_INIT === 'function') {
            window.HYT_WORKSPACE_INIT(config);
        }
        if (window.HYT_NOTIFICATIONS && typeof window.HYT_NOTIFICATIONS.refreshBadges === 'function') {
            window.HYT_NOTIFICATIONS.refreshBadges();
        }
    }

    window.HYT_SHARED_SHELL = {
        mount: mountSharedShell,
        applyDockLabelPref: applyDockLabelPref
    };
})(window, document);
