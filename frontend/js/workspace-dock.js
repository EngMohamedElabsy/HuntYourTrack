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
        const validIds = new Set(items.map(i => i.id));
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
            dockEl.innerHTML = items.map((item) => `
                <button type="button"
                        class="hyt-dock-btn ${item.id === activeId ? 'active' : ''}"
                        data-section="${escapeHtml(item.id)}"
                        aria-label="${escapeHtml(item.label)}"
                        onclick="window.HYT_WORKSPACE.select('${escapeHtml(item.id)}')">
                    ${item.icon}
                    <span class="hyt-dock-label">${escapeHtml(item.label)}</span>
                    <span class="hyt-dock-tooltip">${escapeHtml(item.label)}</span>
                </button>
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
                if (window.HYT_CATALOG && typeof window.HYT_CATALOG.syncCatalog === 'function') {
                    window.HYT_CATALOG.syncCatalog().catch(() => {});
                }
            } else {
                searchForm.addEventListener('submit', (e) => {
                    e.preventDefault();
                    const q = searchInput.value.trim();
                    window.location.href = q ? `search.html?q=${encodeURIComponent(q)}` : 'search.html';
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
                window.location.href = 'auth.html';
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
                document.body.classList.toggle('hyt-sidebar-expanded', prefs.sidebarMode === 'expanded');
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
