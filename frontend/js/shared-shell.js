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

    function renderBrandLogo(roleLabel) {
        const uid = escapeHtml((roleLabel || 'ws').toLowerCase());
        return `
            <div class="hyt-ws-brand-group">
                <a href="../index.html" class="brand-wrapper" aria-label="HuntYourTrack Home">
                    <span class="brand-mark">
                        <svg class="brand-h-svg" width="24" height="24" viewBox="0 0 64 64" fill="none" aria-hidden="true">
                            <defs>
                                <linearGradient id="hytLogoL-${uid}" x1="12" y1="8" x2="26" y2="56" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#22F5EA"/><stop offset="55%" stop-color="#06B6D4"/><stop offset="100%" stop-color="#0284C7"/></linearGradient>
                                <linearGradient id="hytLogoR-${uid}" x1="36" y1="8" x2="50" y2="56" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#0EA5E9"/><stop offset="100%" stop-color="#1E3A8A"/></linearGradient>
                                <linearGradient id="hytLogoA-${uid}" x1="4" y1="42" x2="59" y2="22" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#0EA5E9"/><stop offset="35%" stop-color="#BAE6FD"/><stop offset="100%" stop-color="#FFFFFF"/></linearGradient>
                            </defs>
                            <path d="M12 16C12 11.6 15.6 8 20 8H24V48C24 52.4 20.4 56 16 56H12V16Z" fill="url(#hytLogoL-${uid})"/>
                            <path d="M22 28C27 23 34 22 39 24V33C34 31 27 32 22 36V28Z" fill="url(#hytLogoR-${uid})"/>
                            <path d="M37 8H45C47.2 8 49 9.8 49 12V48C49 52.4 45.4 56 41 56H37V8Z" fill="url(#hytLogoR-${uid})"/>
                            <path class="hyt-logo-arrow" d="M5.5 39.5C13.5 31.5 29.5 27.5 43.5 26.8L41.8 20.6L59.2 27.2L44.2 38.4L44.8 32.1C31.2 32.8 17.5 36.2 8.2 42.6C5.8 44.1 3.7 41.3 5.5 39.5Z" fill="url(#hytLogoA-${uid})"/>
                        </svg>
                    </span>
                    <span class="brand-title"><span class="brand-word-hunt">Hunt</span><span class="brand-word-your">Your</span><span class="brand-word-track">Track</span></span>
                </a>
                <span class="hyt-ws-role-pill">${escapeHtml(roleLabel)}</span>
            </div>
        `;
    }

    function renderTopbar(role, roleLabel) {
        const roadmapsHref = role === 'student' ? '#roadmap' : '../index.html#tracks';
        const savedHref = role === 'student' ? '#saved' : 'courses.html';
        return `
            <header class="hyt-ws-topbar" id="hyt-shared-topbar">
                <div class="hyt-ws-topbar-inner">
                    ${renderBrandLogo(roleLabel)}

                    <nav class="hyt-ws-nav-links" aria-label="Primary Navigation">
                        <a href="courses.html">Courses</a>
                        <a href="internships.html">Internships</a>
                        <a href="${roadmapsHref}" data-ws-nav-roadmaps="1">Roadmaps</a>
                    </nav>

                    <form id="hyt-ws-search-form" class="hyt-ws-search-form" role="search">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="opacity:0.6;flex-shrink:0;"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
                        <input id="hyt-ws-search-input" type="search" placeholder="Search tracks or skills... Ctrl K" autocomplete="off">
                    </form>

                    <div class="hyt-ws-user-cluster">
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
                        <button type="button" id="hyt-ws-signout" class="btn btn-outline btn-sm" onclick="window.HYT_WORKSPACE && window.HYT_WORKSPACE.signOut()">Sign Out</button>
                    </div>
                </div>
            </header>
            <aside id="hyt-side-dock" class="hyt-side-dock" aria-label="${escapeHtml(roleLabel)} Workspace Dock"></aside>
            <button type="button" id="hyt-dock-mobile-toggle" class="hyt-dock-mobile-toggle" aria-label="Toggle Workspace Dock" aria-expanded="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m6 9 6 6 6-6"/></svg>
            </button>
        `;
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

        if (typeof window.HYT_WORKSPACE_INIT === 'function') {
            window.HYT_WORKSPACE_INIT(config);
        }
    }

    window.HYT_SHARED_SHELL = {
        mount: mountSharedShell
    };
})(window, document);
