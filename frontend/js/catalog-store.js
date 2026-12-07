/**
 * HuntYourTrack — Unified Catalog, Logo Resolver & State Store
 * Hydrates all verified courses from MongoDB / Backend API or static frontend/data/courses-catalog.json,
 * resolves curated partner logos from frontend/assets/logos/ (never AI-generated),
 * and manages per-user favorites, enrollments, onboarding preferences, and notifications.
 */
(function (window) {
    'use strict';

    const FAVORITES_KEY = 'hyt_favorites_v1';
    const ENROLLED_KEY = 'hyt_enrolled_courses_v1';
    const ONBOARDING_KEY = 'hyt_onboarding_prefs_v1';
    const NOTIF_READ_KEY = 'hyt_notifications_read_v1';

    function getAssetPrefix() {
        return window.location.pathname.includes('/pages/') ? '../' : '';
    }

    // Maps provider/institution/platform names to existing curated & official logos in frontend/assets/logos/
    // STRICT RULE: Never return cc-logo.webp unless Class Central itself authored the item.
    function getLogoForProvider(provider, platform) {
        const prefix = `${getAssetPrefix()}assets/logos/`;
        const prov = (provider || '').toLowerCase();
        const plat = (platform || '').toLowerCase();
        const p = `${prov} ${plat}`;

        if (prov.includes('class central')) return `${prefix}cc-logo.webp`;
        if (p.includes('google cloud')) return `${prefix}google-cloud-icon-logo.svg`;
        if (p.includes('google')) return `${prefix}google-logo.svg`;
        if (p.includes('microsoft') || p.includes('azure')) return `${prefix}microsoft-logo.svg`;
        if (p.includes('cisco') || p.includes('netacad')) return `${prefix}cisco-logo.svg`;
        if (p.includes('ibm')) return `${prefix}ibm-logo.svg`;
        if (p.includes('harvard') || p.includes('cs50')) return `${prefix}harvard-university-logo-horizontal.svg`;
        if (p.includes('stanford')) return `${prefix}stanford-university-logo.svg`;
        if (p.includes('mit') || p.includes('massachusetts institute')) return `${prefix}mit-logo-horizontal.svg`;
        if (p.includes('aws') || p.includes('amazon')) return `${prefix}aws-logo.svg`;
        if (p.includes('deeplearning')) return `${prefix}dlai-logo.webp`;
        if (p.includes('wharton')) return `${prefix}wharton-logo.svg`;
        if (p.includes('yale')) return `${prefix}yale-logo.jpg`;
        if (p.includes('delft')) return `${prefix}tu-delft-logo.jpg`;
        if (p.includes('michigan')) return `${prefix}Michigan_Wolverines_Block_M.png`;
        if (p.includes('imperial')) return `${prefix}imperial.jpg`;
        if (p.includes('meta') || p.includes('facebook')) return `${prefix}meta logo.jpg`;
        if (p.includes('nvidia')) return `${prefix}nvidia-logo.svg`;
        if (p.includes('oracle')) return `${prefix}Logo_oracle.jpg`;
        if (p.includes('huawei')) return `${prefix}huawei-logo.webp`;
        if (p.includes('linux foundation')) return `${prefix}linux-foundation.svg`;
        if (p.includes('freecodecamp')) return `${prefix}FreeCodeCamp_logo.png`;
        if (p.includes('khan academy')) return `${prefix}khan academy logo.jpg`;
        if (p.includes('vodafone')) return `${prefix}vodafone-icon.svg`;
        if (p.includes('iti') || p.includes('mahara')) return `${prefix}iti-logo-text.png`;
        if (p.includes('valeo')) return `${prefix}valeo-logo.png`;
        if (p.includes('fawry')) return `${prefix}fawry-logo.webp`;
        if (p.includes('siemens')) return `${prefix}siemens-energy-logo.png`;
        if (p.includes('creativa')) return `${prefix}creativa-itida-egypt.png`;
        if (p.includes('mahara')) return `${prefix}mahara-tech-iti.png`;
        if (p.includes('iti')) return `${prefix}information-technology-institute-iti.png`;
        if (p.includes('databricks')) return `${prefix}databricks.png`;
        if (p.includes('cloudflare')) return `${prefix}cloudflare.png`;
        if (p.includes('stripe')) return `${prefix}stripe.png`;
        if (p.includes('figma')) return `${prefix}figma.png`;
        if (p.includes('mit') || p.includes('massachusetts institute')) return `${prefix}massachusetts-institute-of-technology.png`;
        if (p.includes('harvard') || p.includes('cs50')) return `${prefix}harvard-university-logo-horizontal.svg`;
        if (p.includes('stanford')) return `${prefix}stanford-university-logo.svg`;
        if (p.includes('shalakany')) return `${prefix}shalakany-law-logo.png`;
        if (p.includes('ey') || p.includes('pwc')) return `${prefix}pwc-logo.svg`;
        if (p.includes('etisalat')) return `${prefix}Etisalat-Logo.png`;
        if (p.includes('orange')) return `${prefix}Orange_Egypt-Logo.wine.png`;
        if (p.includes('damanhour')) return `${prefix}damnhour logo.webp`;
        if (p.includes('depi')) return `${prefix}depi logo.png`;
        if (p.includes('nti')) return `${prefix}nti logo.jpg`;
        if (p.includes('pennsylvania') || p.includes('upenn')) return `${prefix}university-of-pennsylvania.png`;
        if (p.includes('johns hopkins')) return `${prefix}johns-hopkins-university.png`;
        if (p.includes('toronto')) return `${prefix}university-of-toronto.png`;
        if (p.includes('duke')) return `${prefix}duke-university.png`;
        if (p.includes('columbia')) return `${prefix}columbia-university.png`;
        if (p.includes('princeton')) return `${prefix}princeton-university.png`;
        if (p.includes('virginia')) return `${prefix}university-of-virginia.png`;
        if (p.includes('world health') || p.includes('who')) return `${prefix}world-health-organization.png`;
        if (p.includes('goldman sachs')) return `${prefix}goldman-sachs.png`;
        if (p.includes('mlh') || p.includes('major league hacking')) return `${prefix}major-league-hacking-mlh.png`;
        if (p.includes('edx')) return `${prefix}edx-logo.svg`;
        if (p.includes('coursera')) return `${prefix}coursera-logo.webp`;
        return '';
    }

    function getWordmarkLogoForProvider(provider, platform) {
        const prefix = `${getAssetPrefix()}assets/logos/`;
        const p = `${provider || ''} ${platform || ''}`.toLowerCase();
        if (p.includes('harvard')) return `${prefix}harvard-university-logo-horizontal.svg`;
        if (p.includes('mit') || p.includes('massachusetts institute')) return `${prefix}mit-logo-horizontal.svg`;
        if (p.includes('stanford')) return `${prefix}stanford-university-logo.svg`;
        if (p.includes('iti')) return `${prefix}iti-logo-text.png`;
        return getLogoForProvider(provider, platform);
    }

    function getMonogramText(name) {
        const words = String(name || 'HYT').replace(/[^a-zA-Z0-9\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
        if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
        return (words[0] || 'HYT').slice(0, 3).toUpperCase();
    }

    function renderLogoBox(provider, platform, size = 24) {
        const logoSrc = getLogoForProvider(provider, platform);
        const mono = getMonogramText(provider || platform);
        if (logoSrc) {
            return `<span class="hyt-logo-box" style="width:${size}px;height:${size}px;"><img src="${logoSrc}" alt="${String(provider || platform || 'Partner').replace(/"/g, '&quot;')}" onerror="this.style.display='none';this.parentElement.textContent='${mono}';" /></span>`;
        }
        return `<span class="hyt-logo-box hyt-logo-monogram" style="width:${size}px;height:${size}px;">${mono}</span>`;
    }

    function formatAttribution(course) {
        const provider = (course && (course.provider || course.orgName)) || 'Partner Institution';
        const platform = (course && course.platform) || '';
        if (course && course.instructor) {
            return `${course.instructor} · ${provider}`;
        }
        if (platform && !provider.toLowerCase().includes(platform.toLowerCase().split(' ')[0])) {
            return `${provider} · ${platform}`;
        }
        return provider;
    }

    window.HYT_LOGOS = {
        getLogoForProvider,
        renderLogoBox,
        formatAttribution
    };

    const VERIFIED_CORE_SEED = [
        {
            id: 'course-ai-02',
            title: "CS50's Introduction to Artificial Intelligence with Python",
            provider: 'Harvard University',
            platform: 'edX / Harvard CS50',
            track: 'ai-deeplearning',
            faculty: 'computers-ai',
            duration: '7 weeks (10-15 hrs/week)',
            level: 'Intermediate',
            isFree: true,
            certificate: 'Free Certificate / Audit',
            rating: 4.8,
            reviewsCount: 3150,
            language: 'English',
            enrollmentUrl: 'https://cs50.harvard.edu/ai/',
            thumbnail: 'https://img.youtube.com/vi/qK46ET1xk2A/maxresdefault.jpg',
            skills: ['Python', 'Search Algorithms', 'Neural Networks', 'NLP', 'Optimization'],
            description: 'Explore the concepts and algorithms at the foundation of modern artificial intelligence.'
        },
        {
            id: 'course-web-01',
            title: 'CS50 Web Programming with Python and JavaScript',
            provider: 'Harvard University',
            platform: 'edX / Harvard CS50',
            track: 'fullstack-web',
            faculty: 'computers-ai',
            duration: '12 weeks (6-9 hrs/week)',
            level: 'Intermediate',
            isFree: true,
            certificate: 'Free Certificate / Audit',
            rating: 4.9,
            reviewsCount: 2890,
            language: 'English',
            enrollmentUrl: 'https://cs50.harvard.edu/web/',
            thumbnail: 'https://img.youtube.com/vi/24Kf3v7kZyE/maxresdefault.jpg',
            skills: ['HTML5', 'CSS3', 'JavaScript', 'Python', 'Django', 'SQL'],
            description: 'Design and implement web apps with Python, JavaScript, and SQL using Django and React.'
        },
        {
            id: 'course-web-02',
            title: 'Full Stack Open: Deep Dive into Modern Web Development',
            provider: 'University of Helsinki',
            platform: 'University of Helsinki',
            track: 'fullstack-web',
            faculty: 'computers-ai',
            duration: '14 weeks (10 hrs/week)',
            level: 'Intermediate',
            isFree: true,
            certificate: 'Free Official University Certificate',
            rating: 4.9,
            reviewsCount: 3420,
            language: 'English',
            enrollmentUrl: 'https://fullstackopen.com/en/',
            thumbnail: 'https://fullstackopen.com/static/EYE_green_wide-0a72f74a959f54d0f3e4bb8c67f6f158.jpg',
            skills: ['React', 'Node.js', 'Express', 'MongoDB', 'TypeScript', 'GraphQL'],
            description: 'Learn React, Redux, Node.js, MongoDB, GraphQL and TypeScript in one modern JavaScript curriculum.'
        },
        {
            id: 'course-ai-04',
            title: "CS50's Introduction to Programming with Python",
            provider: 'Harvard University',
            platform: 'edX / Harvard CS50',
            track: 'ai-deeplearning',
            faculty: 'computers-ai',
            duration: '9 weeks (3-9 hrs/week)',
            level: 'Beginner',
            isFree: true,
            certificate: 'Free Certificate / Audit',
            rating: 4.9,
            reviewsCount: 5120,
            language: 'English',
            enrollmentUrl: 'https://cs50.harvard.edu/python/',
            thumbnail: 'https://prod-discovery.edx-cdn.org/media/course/image/2cc794d0-316d-42f7-bbfd-25c34e4cd5df-033e46d516c0.small.png',
            skills: ['Python', 'Unit Testing', 'File I/O', 'OOP', 'Regular Expressions'],
            description: 'An introduction to programming using Python, designed for students with or without prior coding experience.'
        },
        {
            id: 'course-sec-02',
            title: 'Introduction to Cybersecurity',
            provider: 'Cisco Networking Academy',
            platform: 'Cisco NetAcad',
            track: 'cybersecurity',
            faculty: 'computers-ai',
            duration: '6 hours (Self-paced)',
            level: 'Beginner',
            isFree: true,
            certificate: 'Free Digital Badge',
            rating: 4.8,
            reviewsCount: 2410,
            language: 'English',
            enrollmentUrl: 'https://www.netacad.com/courses/introduction-to-cybersecurity',
            thumbnail: 'https://www.netacad.com/p/ff9e491c-49be-4734-803e-a79e6e83dab1/7dc6e66c-935b-4905-b315-61b12ecb801a/image.png',
            skills: ['Network Security', 'Threat Detection', 'Cryptography', 'Cyber Ethics'],
            description: 'Learn the fundamentals of protecting networks, devices, and personal data from cyber threats.'
        }
    ];

    let _coursesCache = VERIFIED_CORE_SEED.slice();
    let _tracksCache = [];
    let _syncPromise = null;

    function getCurrentUser() {
        try {
            if (window.HYT_API && typeof window.HYT_API.getSession === 'function') {
                const apiSession = window.HYT_API.getSession();
                if (apiSession && typeof apiSession === 'object') return apiSession;
            }
            const raw = window.sessionStorage.getItem('hyt_mock_user')
                || window.localStorage.getItem('hyt_mock_user')
                || window.sessionStorage.getItem('hyt_session_user')
                || window.localStorage.getItem('hyt_session_user')
                || window.localStorage.getItem('hyt_user');
            if (raw && raw.startsWith('{')) return JSON.parse(raw);
        } catch (e) {}
        return null;
    }

    function isAuthenticated() {
        try {
            const user = getCurrentUser();
            if (!user) return false;
            const hasToken = Boolean(
                (window.HYT_API && typeof window.HYT_API.getToken === 'function' && window.HYT_API.getToken())
                || window.sessionStorage.getItem('hyt_token')
                || window.localStorage.getItem('hyt_token')
                || user.email
                || user.role
            );
            return hasToken;
        } catch (e) {
            return false;
        }
    }

    function getUserScopedKey(baseKey) {
        const user = getCurrentUser();
        const suffix = user && user.email ? '_' + user.email.toLowerCase().replace(/[^a-z0-9@._-]/g, '') : '_guest';
        return baseKey + suffix;
    }

    function safeReadJson(key, fallback) {
        try {
            const raw = window.localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch (e) {
            return fallback;
        }
    }

    function safeWriteJson(key, value) {
        try {
            window.localStorage.setItem(key, JSON.stringify(value));
        } catch (e) {}
    }

    async function hydrateCatalogFromApiOrJson() {
        if (_syncPromise) return _syncPromise;
        _syncPromise = (async () => {
            // Hydrate master 2,536 track vocabulary in parallel (non-blocking)
            fetch(`${getAssetPrefix()}data/tracks-hierarchy.json`)
                .then(r => (r.ok ? r.json() : null))
                .then(th => {
                    if (th && Array.isArray(th.trackTitles)) {
                        _tracksCache = th.trackTitles;
                        window.HYT_TRACK_HIERARCHY = th;
                    }
                })
                .catch(() => {});

            // 1. Try local static data/courses-catalog.json (works on port 8080, Docker Nginx, & GitHub Pages)
            const dataUrl = `${getAssetPrefix()}data/courses-catalog.json`;
            try {
                const resp = await fetch(dataUrl);
                if (resp.ok) {
                    const data = await resp.json();
                    if (Array.isArray(data) && data.length > 0) {
                        _coursesCache = data;
                        window.dispatchEvent(new CustomEvent('hyt:catalogUpdated', { detail: { total: data.length } }));
                        return _coursesCache;
                    }
                }
            } catch (e) {}

            // 2. Fallback to paginated Backend API if running
            try {
                if (window.HYT_API && typeof window.HYT_API.getCoursesPaginated === 'function') {
                    const allItems = [];
                    let page = 1;
                    let totalPages = 1;
                    do {
                        const res = await window.HYT_API.getCoursesPaginated({ page, limit: 100 });
                        if (!res || !Array.isArray(res.courses) || res.courses.length === 0) break;
                        allItems.push(...res.courses);
                        totalPages = res.totalPages || 1;
                        page++;
                    } while (page <= totalPages && page <= 30);

                    if (allItems.length > VERIFIED_CORE_SEED.length) {
                        _coursesCache = allItems;
                        window.dispatchEvent(new CustomEvent('hyt:catalogUpdated', { detail: { total: allItems.length } }));
                        return _coursesCache;
                    }
                }
            } catch (e) {}

            return _coursesCache;
        })();
        return _syncPromise;
    }

    const CatalogStore = {
        getCurrentUser,
        isAuthenticated,
        syncCatalog: hydrateCatalogFromApiOrJson,

        requireAuthForAction(redirectPage) {
            if (isAuthenticated()) return true;
            const target = redirectPage || (window.location.pathname.split('/').pop() + window.location.search) || 'courses.html';
            const authPath = `${getAssetPrefix()}pages/auth.html`;
            window.location.href = `${authPath}?error=login_required&redirect=${encodeURIComponent(target)}`;
            return false;
        },

        getAllCourses() {
            return _coursesCache.slice();
        },

        getCourseById(id) {
            return _coursesCache.find(c => c.id === id) || null;
        },

        getAllOpportunities() {
            if (window.hytOpportunities && typeof window.hytOpportunities.getAll === 'function') {
                return window.hytOpportunities.getAll();
            }
            if (typeof DEFAULT_OPPORTUNITIES !== 'undefined') {
                return DEFAULT_OPPORTUNITIES.slice();
            }
            return [];
        },

        getOpportunityById(id) {
            const all = this.getAllOpportunities();
            return all.find(o => o.id === id) || null;
        },

        getFavorites() {
            const data = safeReadJson(getUserScopedKey(FAVORITES_KEY), { courses: [], opportunities: [] });
            const legacyBookmarks = safeReadJson('hyt_saved_bookmarks', []);
            const currentOpps = Array.isArray(data.opportunities) ? data.opportunities : [];
            const mergedOpps = Array.from(new Set([...currentOpps, ...(Array.isArray(legacyBookmarks) ? legacyBookmarks : [])]));
            return {
                courses: Array.isArray(data.courses) ? data.courses : [],
                opportunities: mergedOpps
            };
        },

        isFavorite(type, id) {
            const favs = this.getFavorites();
            const bucket = type === 'internship' || type === 'opportunity' ? favs.opportunities : favs.courses;
            return bucket.includes(id);
        },

        toggleFavorite(type, id) {
            const favs = this.getFavorites();
            const isOpp = type === 'internship' || type === 'opportunity';
            const list = isOpp ? favs.opportunities : favs.courses;
            const idx = list.indexOf(id);
            let added = false;
            if (idx >= 0) {
                list.splice(idx, 1);
            } else {
                list.push(id);
                added = true;
            }
            safeWriteJson(getUserScopedKey(FAVORITES_KEY), favs);
            if (isOpp) {
                safeWriteJson('hyt_saved_bookmarks', favs.opportunities);
            }
            window.dispatchEvent(new CustomEvent('hyt:favoritesChanged', { detail: { type, id, added, favs } }));
            return added;
        },

        getEnrolledCourses() {
            const list = safeReadJson(getUserScopedKey(ENROLLED_KEY), ['course-ai-02']);
            return Array.isArray(list) ? list : [];
        },

        isEnrolled(courseId) {
            return this.getEnrolledCourses().includes(courseId);
        },

        enrollCourse(courseId) {
            const list = this.getEnrolledCourses();
            if (!list.includes(courseId)) {
                list.unshift(courseId);
                safeWriteJson(getUserScopedKey(ENROLLED_KEY), list);
                window.dispatchEvent(new CustomEvent('hyt:enrollmentChanged', { detail: { courseId, list } }));
            }
            return list;
        },

        getOnboardingPrefs() {
            return safeReadJson(ONBOARDING_KEY, null);
        },

        saveOnboardingPrefs(prefs) {
            const payload = {
                faculty: prefs.faculty || 'computers-ai',
                goal: prefs.goal || 'Software & AI Career',
                path: prefs.path || 'beginner',
                recommendedTrack: prefs.recommendedTrack || '',
                skills: Array.isArray(prefs.skills) ? prefs.skills : [],
                completedAt: new Date().toISOString()
            };
            safeWriteJson(ONBOARDING_KEY, payload);
            return payload;
        },

        getNotifications() {
            const readIds = safeReadJson(NOTIF_READ_KEY, []);
            const opps = this.getAllOpportunities();
            const items = [
                {
                    id: 'notif-welcome',
                    title: 'Welcome to HuntYourTrack',
                    body: 'Verified free MOOCs from Harvard, Helsinki, Cisco & Coursera are synced with your career tracks.',
                    time: 'Today',
                    type: 'info',
                    link: 'courses.html'
                },
                {
                    id: 'notif-cs50',
                    title: "Featured Track Match: CS50's AI with Python",
                    body: 'Harvard University free audit & certificate track matches your AI & Computing interest.',
                    time: '2h ago',
                    type: 'course',
                    link: 'details.html?type=course&id=course-ai-02'
                }
            ];

            if (opps.length > 0) {
                const topOpp = opps[0];
                items.unshift({
                    id: `notif-opp-${topOpp.id}`,
                    title: `Internship Open: ${topOpp.titleEn || topOpp.title}`,
                    body: `${topOpp.orgNameEn || topOpp.orgName} — ${topOpp.matchScore || 95}% ATS Compatibility Match.`,
                    time: 'Active Cycle',
                    type: 'internship',
                    link: `details.html?type=internship&id=${topOpp.id}`
                });
            }

            return items.map(n => ({ ...n, read: readIds.includes(n.id) }));
        },

        markAllNotificationsRead() {
            const ids = this.getNotifications().map(n => n.id);
            safeWriteJson(NOTIF_READ_KEY, ids);
        },

        renderHeaderAuth(containerId) {
            const box = document.getElementById(containerId);
            if (!box) return;
            const prefix = getAssetPrefix();
            const renderUser = (user) => {
                if (user && (user.email || user.role || user.name)) {
                    const role = (user.role || 'student').toLowerCase();
                    const dashFile = role === 'admin' ? 'admin.html' : (role === 'employer' ? 'employer.html' : 'student.html');
                    const dashPage = `${prefix}pages/${dashFile}`;
                    const fullName = user.name || user.email || 'Account';
                    const shortName = user.name ? user.name.split(' ')[0] : (user.email ? user.email.split('@')[0] : 'Account');
                    const initial = escapeHtml((fullName || 'U').trim().charAt(0).toUpperCase());
                    let avatarHtml = initial;
                    try {
                        const savedAvatar = user.avatarUrl || (user.email && window.localStorage.getItem('hyt_avatar_' + user.email.toLowerCase()));
                        if (savedAvatar) {
                            avatarHtml = `<img src="${escapeHtml(savedAvatar)}" alt="${escapeHtml(shortName)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
                        }
                    } catch (e) {}
                    const bellHtml = `
                        <div class="hyt-notif-wrap" style="position:relative;display:inline-flex;">
                            <button type="button" class="nav-util-btn nav-icon-only-btn hyt-notif-bell-btn" aria-label="Notifications" title="Notifications" onclick="window.HYT_NOTIFICATIONS && window.HYT_NOTIFICATIONS.toggleDropdown(this)">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
                                <span class="hyt-notif-badge" style="display:none;">0</span>
                            </button>
                            <div class="hyt-notif-dropdown" hidden></div>
                        </div>
                    `;
                    box.innerHTML = `
                        ${bellHtml}
                        <a href="${dashPage}" class="nav-user-pill hyt-auth-user-pill" title="Open ${escapeHtml(role)} dashboard" style="display:inline-flex;align-items:center;gap:0.45rem;padding:0.28rem 0.7rem 0.28rem 0.32rem;border-radius:999px;border:1px solid var(--color-border);background:var(--color-card);color:var(--color-foreground);text-decoration:none;font-size:0.83rem;font-weight:600;">
                            <span class="user-avatar-circle" style="width:24px;height:24px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:var(--color-primary);color:#fff;font-size:0.74rem;font-weight:700;overflow:hidden;flex-shrink:0;">${avatarHtml}</span>
                            <span>${escapeHtml(shortName)}</span>
                        </a>
                        <button type="button" class="nav-util-btn nav-icon-only-btn hyt-signout-btn" title="Sign Out" aria-label="Sign Out" onclick="window.HYT_CATALOG.signOut()">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
                        </button>
                    `;
                    if (window.HYT_NOTIFICATIONS) window.HYT_NOTIFICATIONS.refreshBadges();
                } else {
                    box.innerHTML = `<a href="${prefix}pages/auth.html" class="btn btn-primary" style="padding: 0.45rem 0.95rem; font-size: 0.85rem;">Sign In</a>`;
                }
            };

            const user = getCurrentUser();
            if (isAuthenticated() && user) {
                renderUser(user);
            } else if (window.HYT_API && typeof window.HYT_API.me === 'function' && window.HYT_API.getToken && window.HYT_API.getToken()) {
                renderUser(null);
                window.HYT_API.me().then((meUser) => { if (meUser) renderUser(meUser); }).catch(() => {});
            } else {
                renderUser(null);
            }
        },

        signOut() {
            if (window.HYT_API && typeof window.HYT_API.logout === 'function') {
                window.HYT_API.logout();
            }
            try {
                ['hyt_token', 'hyt_mock_user', 'hyt_session_user', 'hyt_user'].forEach((k) => {
                    window.sessionStorage.removeItem(k);
                    window.localStorage.removeItem(k);
                });
            } catch (e) {}
            window.location.href = `${getAssetPrefix()}pages/auth.html`;
        }
    };

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function computeDatesAndCount(item, kind) {
        const seed = String(item.id || item.title || 'hyt');
        let h = 0;
        for (let i = 0; i < seed.length; i++) h = ((h << 5) - h + seed.charCodeAt(i)) | 0;
        const abs = Math.abs(h);
        const now = new Date();
        const defaultStart = new Date(now.getTime() - ((abs % 10) + 1) * 86400000).toISOString().slice(0, 10);
        const defaultEnd = new Date(now.getTime() + (30 + (abs % 90)) * 86400000).toISOString().slice(0, 10);
        const startDate = item.startDate || defaultStart;
        const endDate = item.endDate || item.deadline || defaultEnd;
        const count = kind === 'internship'
            ? (item.applicantsCount || Math.max(24, Math.floor((420 + (abs % 3200)) / 10)))
            : (item.enrolledCount || item.reviewsCount || (480 + (abs % 4500)));
        return { startDate, endDate, count };
    }

    function formatCountdown(endDateStr) {
        if (!endDateStr) return 'Open Cycle';
        const target = new Date(`${String(endDateStr).slice(0, 10)}T23:59:59Z`).getTime();
        if (!Number.isFinite(target)) return 'Open Cycle';
        const diff = target - Date.now();
        if (diff <= 0) return 'Ended';
        const days = Math.floor(diff / 86400000);
        const hours = Math.floor((diff % 86400000) / 3600000);
        const mins = Math.floor((diff % 3600000) / 60000);
        const secs = Math.floor((diff % 60000) / 1000);
        return `${days}d ${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
    }

    let _timerHandle = null;
    function startLiveTimers() {
        const update = () => {
            const nodes = document.querySelectorAll('[data-countdown-end]');
            nodes.forEach((el) => {
                const endStr = el.getAttribute('data-countdown-end');
                el.textContent = formatCountdown(endStr);
            });
        };
        update();
        if (!_timerHandle) {
            _timerHandle = window.setInterval(update, 1000);
        }
    }

    function renderUnifiedCard(item, kind = 'course', opts = {}) {
        const isCourse = kind !== 'internship' && kind !== 'opportunity';
        const normalizedKind = isCourse ? 'course' : 'internship';
        const prefix = opts.inPages ? '' : 'pages/';
        const detailsUrl = `${prefix}details.html?type=${normalizedKind}&id=${encodeURIComponent(item.id)}`;
        const actionUrl = isCourse ? (item.enrollmentUrl || detailsUrl) : (item.applyUrl || detailsUrl);
        const title = item.title || item.titleEn || 'Untitled Opportunity';
        const provider = isCourse ? (item.provider || 'Partner Institution') : (item.orgName || item.orgNameEn || 'Partner Organization');
        const attribution = formatAttribution({ ...item, provider });
        const fullDesc = item.description || item.desc || item.descEn || 'Verified opportunity with structured skills and career track alignment.';
        const desc = fullDesc.slice(0, 130);
        const backDesc = fullDesc.slice(0, 220);
        let thumb = item.thumbnail || item.imageUrl || '';
        if (thumb && !thumb.startsWith('http') && !thumb.startsWith('data:') && !thumb.startsWith('../') && opts.inPages) {
            thumb = `../${thumb.replace(/^\/+/, '')}`;
        }
        const isBannerOrLogoThumb = !thumb || (/assets\/logos\/|favicons|logo|og-image|mlhcomsocialog/i.test(thumb));
        const { startDate, endDate, count } = computeDatesAndCount(item, normalizedKind);
        const countLabel = isCourse ? `${count.toLocaleString()} enrolled` : `${count.toLocaleString()} applicants`;
        const isFav = CatalogStore.isFavorite(normalizedKind, item.id);
        const trackLabel = (item.track || item.faculty || item.discipline || 'Career').replace(/-/g, ' ');
        const regionLabel = item.region || 'Global';
        const langLabel = item.language || 'English';
        const skills = Array.isArray(item.skills) && item.skills.length > 0 ? item.skills.slice(0, 5) : [trackLabel];
        const favIconSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="${isFav ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>`;
        const infoIconSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`;
        const audienceLabel = item.targetFaculty || item.targetFacultyEn || `${(item.faculty || item.discipline || 'All Disciplines').replace(/-/g, ' ')} · ${item.level || 'All Levels'}`;
        const learnBullets = [
            skills.slice(0, 3).length ? `Core skills: ${skills.slice(0, 3).join(', ')}` : `Structured ${trackLabel} curriculum`,
            desc.length > 15 ? desc : 'Hands-on project and career track readiness'
        ];

        return `
        <article class="hyt-unified-card hyt-3d-card cc-card ${isCourse ? 'course-card' : 'opp-card'}" data-flip-angle="0" data-kind="${normalizedKind}" data-id="${escapeHtml(item.id)}" data-track="${escapeHtml(item.track || item.discipline || '')}" data-faculty="${escapeHtml(item.faculty || item.facultyTrack || '')}">
            <div class="hyt-3d-inner">
                <div class="hyt-3d-face hyt-3d-front">
                    ${isBannerOrLogoThumb ? `
                    <div class="hyt-card-media hyt-card-clean-cover is-loaded">
                        <div class="hyt-clean-cover-badge">${renderLogoBox(provider, item.platform, 26)}<span>${escapeHtml(provider)}</span></div>
                        <span class="hyt-clean-cover-track">${escapeHtml(trackLabel)}</span>
                    </div>` : `
                    <div class="hyt-card-media">
                        <img src="${escapeHtml(thumb)}" alt="${escapeHtml(title)}" loading="lazy" decoding="async" draggable="false" onload="this.parentElement.classList.add('is-loaded');" onerror="this.style.display='none';this.parentElement.classList.add('is-loaded','hyt-card-clean-cover');" />
                    </div>`}
                    <div class="hyt-card-body">
                        <div class="hyt-card-org-row">
                            ${renderLogoBox(provider, item.platform, 24)}
                            <span class="hyt-card-org-name">${escapeHtml(attribution)}</span>
                            <button type="button" class="hyt-follow-btn ${window.HYT_FOLLOWS && window.HYT_FOLLOWS.isFollowing(provider) ? 'is-following' : ''}" data-follow-target="${escapeHtml(provider)}" onclick="window.HYT_FOLLOWS && window.HYT_FOLLOWS.toggle('${escapeHtml(provider).replace(/'/g, '&#39;')}', '${isCourse ? 'provider' : 'employer'}', this)">${window.HYT_FOLLOWS && window.HYT_FOLLOWS.isFollowing(provider) ? 'Following ✓' : '+ Follow'}</button>
                            <button type="button" class="hyt-flip-trigger" title="Flip card for details" aria-label="Flip card for details" onclick="window.HYT_CARDS.toggleFlip(this)">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>
                            </button>
                        </div>
                        <div class="hyt-card-tags">
                            <span class="hyt-tag-pill">${escapeHtml(trackLabel)}</span>
                            <span class="hyt-tag-pill">${escapeHtml(regionLabel)}</span>
                            <span class="hyt-tag-pill">${escapeHtml(langLabel)}</span>
                        </div>
                        <h3 class="hyt-card-title"><a href="${detailsUrl}">${escapeHtml(title)}</a></h3>
                        <p class="hyt-card-desc">${escapeHtml(desc)}${fullDesc.length > 130 ? '...' : ''}</p>
                        <div class="hyt-card-schedule">
                            <div class="hyt-sched-row"><span><strong>Start:</strong> ${escapeHtml(startDate)}</span><span><strong>End:</strong> ${escapeHtml(endDate)}</span></div>
                            <div class="hyt-sched-row"><span class="hyt-live-timer opp-countdown-badge" data-countdown-end="${escapeHtml(endDate)}">${formatCountdown(endDate)}</span><span class="hyt-count-badge">${escapeHtml(countLabel)}</span></div>
                        </div>
                        <div class="hyt-card-actions opp-footer-actions">
                            <a href="${escapeHtml(actionUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm" style="flex:1;text-align:center;">${isCourse ? 'Enroll Free →' : 'Apply Now →'}</a>
                            <a href="${detailsUrl}" class="hyt-icon-sq-btn" title="View Details" aria-label="View Details">${infoIconSvg}</a>
                            <button type="button" class="hyt-icon-sq-btn hyt-fav-toggle ${isFav ? 'active' : ''}" data-fav-id="${escapeHtml(item.id)}" title="${isFav ? 'Saved to Favorites' : 'Save to Favorites'}" aria-label="Save to Favorites" onclick="window.HYT_CARDS.handleFavToggle('${normalizedKind}', '${escapeHtml(item.id)}', this)">${favIconSvg}</button>
                        </div>
                    </div>
                </div>
                <div class="hyt-3d-face hyt-3d-back">
                    <div class="hyt-gold-celebration-panel" aria-hidden="true">
                        <div class="hyt-gold-emblem">
                            <svg width="54" height="54" viewBox="0 0 24 24" fill="currentColor" stroke="#FEF3C7" stroke-width="1.4"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>
                        </div>
                        <div class="hyt-gold-title">Saved to Favorites</div>
                        <div class="hyt-gold-sub">${escapeHtml(title)}</div>
                    </div>
                    <div class="hyt-back-details-panel">
                        <div class="hyt-card-org-row">
                            ${renderLogoBox(provider, item.platform, 24)}
                            <span class="hyt-card-org-name">${escapeHtml(attribution)}</span>
                            <button type="button" class="hyt-flip-trigger" title="Flip back" aria-label="Flip back" onclick="window.HYT_CARDS.toggleFlip(this)">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"/></svg>
                            </button>
                        </div>
                        <h3 class="hyt-card-title"><a href="${detailsUrl}">${escapeHtml(title)}</a></h3>
                        <div class="hyt-back-blocks">
                            <div class="hyt-back-block">
                                <strong>Who it's for</strong>
                                <span>${escapeHtml(audienceLabel)}</span>
                            </div>
                            <div class="hyt-back-block">
                                <strong>What you'll learn</strong>
                                <ul class="hyt-back-bullets">
                                    ${learnBullets.map(b => `<li>${escapeHtml(b)}</li>`).join('')}
                                </ul>
                            </div>
                            <div class="hyt-back-block">
                                <strong>How it works</strong>
                                <span>${escapeHtml(item.level || 'All Levels')} · ${escapeHtml(regionLabel)} · ${escapeHtml(langLabel)} · ${isCourse ? 'Free & Certified' : 'Verified Application'}</span>
                                <span style="display:block;margin-top:0.2rem;font-size:0.75rem;opacity:0.8;">${escapeHtml(startDate)} → ${escapeHtml(endDate)}</span>
                            </div>
                        </div>
                        <div class="hyt-back-actions">
                            <a href="${escapeHtml(actionUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm" style="flex:1;text-align:center;">${isCourse ? 'Enroll Free →' : 'Apply Now →'}</a>
                            <a href="${detailsUrl}" class="hyt-icon-sq-btn" title="View Details" aria-label="View Details">${infoIconSvg}</a>
                            <button type="button" class="hyt-icon-sq-btn hyt-fav-toggle ${isFav ? 'active' : ''}" data-fav-id="${escapeHtml(item.id)}" title="${isFav ? 'Saved to Favorites' : 'Save to Favorites'}" aria-label="Save to Favorites" onclick="window.HYT_CARDS.handleFavToggle('${normalizedKind}', '${escapeHtml(item.id)}', this)">${favIconSvg}</button>
                        </div>
                    </div>
                </div>
            </div>
        </article>`;
    }

    function setCardAngle(card, angle) {
        if (!card) return;
        card.dataset.flipAngle = String(angle);
        const inner = card.querySelector('.hyt-3d-inner');
        if (inner) inner.style.transform = `rotateY(${angle}deg)`;
        const showingBack = Math.abs(Math.round(angle / 180)) % 2 === 1;
        card.classList.toggle('is-flipped', showingBack);
    }

    let _dragBound = false;
    function bind3DInteractions() {
        if (_dragBound || typeof document === 'undefined') return;
        _dragBound = true;
        let activeCard = null;
        let startX = 0;
        let startY = 0;
        let currentDx = 0;
        let isDragging = false;
        let suppressClickUntil = 0;

        document.addEventListener('pointerdown', (e) => {
            if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
            if (e.target && e.target.closest('a, button, input, select, textarea')) return;
            const card = e.target && e.target.closest('.hyt-3d-card');
            if (!card || card.classList.contains('is-gold-celebration')) return;
            activeCard = card;
            startX = e.clientX;
            startY = e.clientY;
            currentDx = 0;
            isDragging = false;
        }, { passive: true });

        document.addEventListener('pointermove', (e) => {
            if (!activeCard) return;
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;
            if (!isDragging && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
                isDragging = true;
                activeCard.classList.add('is-dragging');
            }
            if (isDragging) {
                currentDx = dx;
                const inner = activeCard.querySelector('.hyt-3d-inner');
                if (inner) {
                    const baseDeg = Number(activeCard.dataset.flipAngle || 0);
                    const tiltDeg = Math.max(-40, Math.min(40, dx * 0.38));
                    inner.style.transform = `rotateY(${baseDeg + tiltDeg}deg)`;
                }
            }
        }, { passive: true });

        const finishDrag = () => {
            if (!activeCard) return;
            const card = activeCard;
            const baseDeg = Number(card.dataset.flipAngle || 0);
            card.classList.remove('is-dragging');
            if (isDragging && Math.abs(currentDx) >= 48) {
                const dir = currentDx > 0 ? 1 : -1;
                setCardAngle(card, baseDeg + dir * 180);
                suppressClickUntil = Date.now() + 250;
            } else {
                setCardAngle(card, baseDeg);
            }
            activeCard = null;
            isDragging = false;
            currentDx = 0;
        };

        document.addEventListener('pointerup', finishDrag, { passive: true });
        document.addEventListener('pointercancel', finishDrag, { passive: true });
        document.addEventListener('click', (e) => {
            if (Date.now() < suppressClickUntil && e.target && e.target.closest('.hyt-3d-card')) {
                e.preventDefault();
                e.stopPropagation();
            }
        }, true);
    }

    if (typeof document !== 'undefined') {
        bind3DInteractions();
    }

    function tokenMatchesField(fieldText, token) {
        if (!fieldText || !token) return false;
        const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (/^[a-z0-9]+$/i.test(token)) {
            if (token === 'ai') {
                return /\bai\b/i.test(fieldText) ||
                    /\bartificial intelligence\b/i.test(fieldText) ||
                    /\bmachine learning\b/i.test(fieldText) ||
                    /\bdeep learning\b/i.test(fieldText) ||
                    /\bgenerative ai\b/i.test(fieldText) ||
                    /\bneural network/i.test(fieldText) ||
                    /\bai-deeplearning\b/i.test(fieldText);
            }
            if (token === 'ccna') {
                return /\bccna\b/i.test(fieldText) ||
                    (/\bcisco\b/i.test(fieldText) && /\bnetwork/i.test(fieldText)) ||
                    /\bcisco\b/i.test(fieldText);
            }
            return new RegExp(`\\b${escaped}\\b`, 'i').test(fieldText);
        }
        return fieldText.toLowerCase().includes(token.toLowerCase());
    }

    function scoreSearchItem(item, tokens) {
        if (!tokens || tokens.length === 0) return 1;
        const title = String(item.title || item.titleEn || '');
        const trackMeta = [item.track, item.faculty, item.discipline, ...(item.skills || [])].filter(Boolean).join(' ');
        const orgMeta = [item.provider, item.orgName, item.orgNameEn, item.platform].filter(Boolean).join(' ');
        const desc = String(item.description || item.desc || item.descEn || '');

        let totalScore = 0;
        for (const tok of tokens) {
            let tokScore = 0;
            if (tokenMatchesField(title, tok)) tokScore += 12;
            if (tokenMatchesField(trackMeta, tok)) tokScore += 8;
            if (tokenMatchesField(orgMeta, tok)) tokScore += 4;
            if (tokenMatchesField(desc, tok)) tokScore += 1;
            if (tokScore === 0) return 0; // ALL tokens must match with word-boundary accuracy
            totalScore += tokScore;
        }
        return totalScore;
    }

    // Optimal String Alignment / Damerau-Levenshtein (handles transpositions like cnna <-> ccna as dist 1)
    function damerauLevenshtein(a, b) {
        const s = String(a || '');
        const t = String(b || '');
        const m = s.length;
        const n = t.length;
        if (!m) return n;
        if (!n) return m;
        if (Math.abs(m - n) > 3) return Math.abs(m - n);
        const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
        for (let i = 0; i <= m; i++) dp[i][0] = i;
        for (let j = 0; j <= n; j++) dp[0][j] = j;
        for (let i = 1; i <= m; i++) {
            for (let j = 1; j <= n; j++) {
                const cost = s[i - 1] === t[j - 1] ? 0 : 1;
                let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
                if (i > 1 && j > 1 && s[i - 1] === t[j - 2] && s[i - 2] === t[j - 1]) {
                    val = Math.min(val, dp[i - 2][j - 2] + 1);
                }
                dp[i][j] = val;
            }
        }
        return dp[m][n];
    }

    const SHORT_ACRONYM_MAP = {
        aa: 'ai',
        ao: 'ai',
        au: 'ai',
        ml: 'machine learning',
        mn: 'machine learning',
        dl: 'deep learning',
        cnna: 'ccna',
        ccn: 'ccna',
        py: 'python',
        js: 'javascript',
        ts: 'typescript',
        ui: 'ui design',
        ux: 'ux design'
    };

    const CORE_SEARCH_VOCAB = [
        'ai', 'ccna', 'ccnp', 'ccie', 'python', 'machine', 'learning', 'javascript', 'typescript',
        'react', 'node', 'cybersecurity', 'cloud', 'devops', 'docker', 'kubernetes', 'photoshop',
        'engineering', 'fintech', 'bioinformatics', 'artificial', 'intelligence', 'networking',
        'data', 'science', 'deep', 'sql', 'design', 'graphics', 'illustrator', 'autocad',
        'matlab', 'embedded', 'robotics', 'marketing', 'finance', 'healthcare', 'medicine',
        'agriculture', 'renewable', 'energy', 'harvard', 'stanford', 'google', 'microsoft',
        'vodafone', 'ibm', 'cisco', 'databricks', 'comptia', 'aws', 'azure', 'flutter', 'linux'
    ];

    function buildSearchVocab(items) {
        const set = new Set(CORE_SEARCH_VOCAB);
        for (const t of _tracksCache) {
            for (const w of String(t || '').toLowerCase().split(/[^a-z0-9]+/)) {
                if (w.length >= 2) set.add(w);
            }
        }
        for (const item of (items || []).slice(0, 400)) {
            const raw = [item.title, item.provider, item.orgName, item.platform, ...(Array.isArray(item.skills) ? item.skills : [])].join(' ');
            for (const w of raw.toLowerCase().split(/[^a-z0-9]+/)) {
                if (w.length >= 2) set.add(w);
            }
        }
        return Array.from(set);
    }

    function suggestQueryCorrection(query, items) {
        const clean = String(query || '').trim().toLowerCase();
        if (!clean || clean.length < 2) return null;
        if (SHORT_ACRONYM_MAP[clean]) return SHORT_ACRONYM_MAP[clean];

        const vocab = buildSearchVocab(items);
        const tokens = clean.split(/\s+/).filter(Boolean);
        let changed = false;
        const fixed = tokens.map((tok) => {
            if (SHORT_ACRONYM_MAP[tok]) {
                changed = true;
                return SHORT_ACRONYM_MAP[tok];
            }
            if (tok.length < 2 || vocab.includes(tok)) return tok;
            let best = tok;
            let bestDist = tok.length <= 3 ? 1 : (tok.length <= 5 ? 2 : 2);
            for (const cand of vocab) {
                if (Math.abs(cand.length - tok.length) > bestDist) continue;
                const d = damerauLevenshtein(tok, cand);
                if (d < bestDist || (d === bestDist && cand.startsWith(tok[0]))) {
                    bestDist = d;
                    best = cand;
                    changed = true;
                }
            }
            return best;
        });
        const candidate = fixed.join(' ');
        return changed && candidate !== clean ? candidate : null;
    }

    function getAlternativeSuggestions(query, items, primary) {
        const clean = String(query || '').trim().toLowerCase();
        if (!clean) return [];
        const vocab = buildSearchVocab(items);
        const scored = [];
        for (const cand of vocab) {
            if (cand === clean || cand === primary || cand.length < 2) continue;
            if (Math.abs(cand.length - clean.length) > 2) continue;
            const d = damerauLevenshtein(clean, cand);
            if (d <= 2) scored.push({ cand, d });
        }
        scored.sort((a, b) => a.d - b.d);
        return scored.slice(0, 4).map(s => s.cand);
    }

    window.HYT_SEARCH = {
        searchAndRank(items, query) {
            const q = String(query || '').trim().toLowerCase();
            if (!q) return Array.isArray(items) ? items.slice() : [];
            const tokens = q.split(/\s+/).filter(Boolean);
            const scored = [];
            for (const item of (items || [])) {
                const score = scoreSearchItem(item, tokens);
                if (score > 0) scored.push({ item, score });
            }
            scored.sort((a, b) => b.score - a.score);
            return scored.map(s => s.item);
        },
        setTrackVocabulary(titles) {
            if (Array.isArray(titles)) _tracksCache = titles;
        },
        suggestCorrection: suggestQueryCorrection,
        getAlternatives: getAlternativeSuggestions,
        searchWithSuggestion(items, query) {
            const direct = this.searchAndRank(items, query);
            if (direct.length > 0 || !String(query || '').trim()) {
                return { items: direct, suggestion: null, alternatives: [] };
            }
            const suggestion = suggestQueryCorrection(query, items);
            if (suggestion) {
                const fuzzy = this.searchAndRank(items, suggestion);
                if (fuzzy.length > 0) {
                    return {
                        items: fuzzy,
                        suggestion,
                        alternatives: getAlternativeSuggestions(query, items, suggestion)
                    };
                }
            }
            return { items: [], suggestion: null, alternatives: getAlternativeSuggestions(query, items, null) };
        }
    };

    // Unified Inline Facebook-Style Topbar Search (Recent Searches + Did You Mean + Live Results)
    const RECENT_SEARCHES_KEY = 'hyt_recent_searches_v1';
    const TRACK_SUMMARIES = [
        { id: 'fullstack', title: 'Full-Stack Software Engineering', faculty: 'Computing & AI' },
        { id: 'ai', title: 'AI & Data Science Engineering', faculty: 'Computing & AI' },
        { id: 'cyber', title: 'Cybersecurity & Digital Forensics', faculty: 'Computing & AI' },
        { id: 'cloud', title: 'Cloud Computing & DevOps', faculty: 'Computing & AI' },
        { id: 'embedded', title: 'Embedded Systems & Automotive', faculty: 'Engineering & Tech' },
        { id: 'robotics', title: 'Robotics & Intelligent Mechatronics', faculty: 'Engineering & Tech' },
        { id: 'fintech', title: 'FinTech & Business Intelligence', faculty: 'Business & Finance' },
        { id: 'bioinfo', title: 'Bioinformatics & Computational Biology', faculty: 'Sciences' },
        { id: 'cyberlaw', title: 'Digital Law & Smart Contracts', faculty: 'Law & Governance' }
    ];

    window.HYT_TOPBAR_SEARCH = {
        getRecent() {
            return safeReadJson(RECENT_SEARCHES_KEY, []);
        },
        saveRecent(q) {
            const clean = String(q || '').trim();
            if (!clean) return;
            const prev = this.getRecent().filter(x => x.toLowerCase() !== clean.toLowerCase());
            prev.unshift(clean);
            safeWriteJson(RECENT_SEARCHES_KEY, prev.slice(0, 8));
        },
        removeRecent(q) {
            const target = String(q || '').toLowerCase();
            const next = this.getRecent().filter(x => x.toLowerCase() !== target);
            safeWriteJson(RECENT_SEARCHES_KEY, next);
        },
        clearRecent() {
            safeWriteJson(RECENT_SEARCHES_KEY, []);
        },
        mount(options = {}) {
            const input = document.getElementById(options.inputId || 'hyt-topbar-search-input');
            const dropdown = document.getElementById(options.dropdownId || 'hyt-topbar-search-dropdown');
            const wrap = input ? input.closest('.hyt-topbar-search-wrap, .hyt-ws-search-form') : null;
            if (!input || !dropdown || input.dataset.hytSearchBound === '1') return;
            input.dataset.hytSearchBound = '1';
            const prefix = getAssetPrefix();
            const searchPageUrl = `${prefix}pages/search.html`;

            const closeDropdown = () => {
                dropdown.classList.remove('open');
                dropdown.hidden = true;
            };

            const openDropdown = () => {
                dropdown.hidden = false;
                dropdown.classList.add('open');
            };

            const renderDropdown = (rawVal) => {
                const q = String(rawVal || '').trim();
                if (!q) {
                    const recents = this.getRecent();
                    if (recents.length === 0) {
                        dropdown.innerHTML = `<div class="hyt-sd-empty">Start typing to search courses, internships, tracks, or <strong>@organizations</strong></div>`;
                    } else {
                        dropdown.innerHTML = `
                            <div class="hyt-sd-header">
                                <span>Recent Searches</span>
                                <button type="button" class="hyt-sd-clear-btn" data-sd-clear="1">Clear all</button>
                            </div>
                            ${recents.map(term => `
                                <div class="hyt-sd-row" data-sd-term="${escapeHtml(term)}">
                                    <span class="hyt-sd-row-main">
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="opacity:0.6;flex-shrink:0;"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                                        <span>${escapeHtml(term)}</span>
                                    </span>
                                    <button type="button" class="hyt-sd-remove-btn" data-sd-remove="${escapeHtml(term)}" aria-label="Remove">&times;</button>
                                </div>
                            `).join('')}
                        `;
                    }
                    openDropdown();
                    return;
                }

                const courses = CatalogStore.getAllCourses();
                const opps = CatalogStore.getAllOpportunities();
                const courseRes = window.HYT_SEARCH.searchWithSuggestion(courses, q);
                const oppRes = window.HYT_SEARCH.searchWithSuggestion(opps, q);
                const effectiveQuery = courseRes.suggestion || oppRes.suggestion || q;
                const suggestion = courseRes.suggestion || oppRes.suggestion;
                const tracks = TRACK_SUMMARIES.filter(t =>
                    t.title.toLowerCase().includes(effectiveQuery.toLowerCase()) ||
                    t.faculty.toLowerCase().includes(effectiveQuery.toLowerCase())
                ).slice(0, 3);

                let html = '';
                if (suggestion) {
                    html += `
                        <div class="hyt-sd-typo-bar">
                            <span>Did you mean:</span>
                            <button type="button" class="hyt-did-you-mean-chip" data-sd-apply="${escapeHtml(suggestion)}">${escapeHtml(suggestion)}</button>
                        </div>
                    `;
                }

                if (courseRes.items.length > 0) {
                    html += `<div class="hyt-sd-section-label">Courses (${courseRes.items.length})</div>`;
                    html += courseRes.items.slice(0, 4).map(c => `
                        <a class="hyt-sd-item" href="${prefix}pages/details.html?type=course&id=${encodeURIComponent(c.id)}">
                            <span class="hyt-sd-badge is-course">COURSE</span>
                            <span class="hyt-sd-item-text">
                                <strong>${escapeHtml(c.title)}</strong>
                                <small>${escapeHtml(c.provider || c.platform || '')}</small>
                            </span>
                        </a>
                    `).join('');
                }

                if (oppRes.items.length > 0) {
                    html += `<div class="hyt-sd-section-label">Internships (${oppRes.items.length})</div>`;
                    html += oppRes.items.slice(0, 3).map(o => `
                        <a class="hyt-sd-item" href="${prefix}pages/details.html?type=internship&id=${encodeURIComponent(o.id)}">
                            <span class="hyt-sd-badge is-opp">INTERN</span>
                            <span class="hyt-sd-item-text">
                                <strong>${escapeHtml(o.title || o.titleEn)}</strong>
                                <small>${escapeHtml(o.orgName || o.orgNameEn || '')}</small>
                            </span>
                        </a>
                    `).join('');
                }

                if (tracks.length > 0) {
                    html += `<div class="hyt-sd-section-label">Career Tracks</div>`;
                    html += tracks.map(t => `
                        <a class="hyt-sd-item" href="${prefix}index.html#hunter-radar-section">
                            <span class="hyt-sd-badge is-track">TRACK</span>
                            <span class="hyt-sd-item-text">
                                <strong>${escapeHtml(t.title)}</strong>
                                <small>${escapeHtml(t.faculty)}</small>
                            </span>
                        </a>
                    `).join('');
                }

                if (!html) {
                    html = `<div class="hyt-sd-empty">No matches for "${escapeHtml(q)}". Press Enter to search all records.</div>`;
                } else {
                    html += `
                        <a class="hyt-sd-footer-link" href="${searchPageUrl}?q=${encodeURIComponent(effectiveQuery)}">
                            See all results for "${escapeHtml(effectiveQuery)}" →
                        </a>
                    `;
                }

                dropdown.innerHTML = html;
                openDropdown();
            };

            input.addEventListener('focus', () => {
                renderDropdown(input.value);
                if (_coursesCache.length <= VERIFIED_CORE_SEED.length) {
                    CatalogStore.syncCatalog().then(() => {
                        if (document.activeElement === input) renderDropdown(input.value);
                    }).catch(() => {});
                }
            });
            input.addEventListener('input', () => {
                renderDropdown(input.value);
                if (typeof options.onInput === 'function') {
                    options.onInput(input.value);
                }
            });

            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    const q = input.value.trim();
                    if (q) this.saveRecent(q);
                    closeDropdown();
                    if (typeof options.onSubmit === 'function') {
                        options.onSubmit(q);
                    } else {
                        window.location.href = q ? `${searchPageUrl}?q=${encodeURIComponent(q)}` : searchPageUrl;
                    }
                } else if (e.key === 'Escape') {
                    closeDropdown();
                    input.blur();
                }
            });

            dropdown.addEventListener('mousedown', (e) => {
                e.preventDefault();
            });

            dropdown.addEventListener('click', (e) => {
                const clearBtn = e.target.closest('[data-sd-clear]');
                if (clearBtn) {
                    this.clearRecent();
                    renderDropdown('');
                    return;
                }
                const removeBtn = e.target.closest('[data-sd-remove]');
                if (removeBtn) {
                    this.removeRecent(removeBtn.getAttribute('data-sd-remove'));
                    renderDropdown('');
                    return;
                }
                const applyBtn = e.target.closest('[data-sd-apply]');
                if (applyBtn) {
                    const corrected = applyBtn.getAttribute('data-sd-apply') || '';
                    input.value = corrected;
                    this.saveRecent(corrected);
                    renderDropdown(corrected);
                    if (typeof options.onInput === 'function') options.onInput(corrected);
                    return;
                }
                const row = e.target.closest('[data-sd-term]');
                if (row) {
                    const term = row.getAttribute('data-sd-term') || '';
                    input.value = term;
                    this.saveRecent(term);
                    closeDropdown();
                    if (typeof options.onSubmit === 'function') {
                        options.onSubmit(term);
                    } else {
                        window.location.href = `${searchPageUrl}?q=${encodeURIComponent(term)}`;
                    }
                }
            });

            document.addEventListener('click', (e) => {
                if (wrap && !wrap.contains(e.target)) {
                    closeDropdown();
                }
            });

            document.addEventListener('keydown', (e) => {
                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                    e.preventDefault();
                    input.focus();
                    renderDropdown(input.value);
                }
            });
        }
    };

    window.HYT_CARDS = {
        formatCountdown,
        startLiveTimers,
        renderUnifiedCard,
        bind3DInteractions,
        renderNumberedPagination(pagEl, total, currentPage, pageSize, onPageFnName) {
            if (!pagEl) return;
            const totalPages = Math.max(1, Math.ceil(total / pageSize));
            if (totalPages <= 1) { pagEl.innerHTML = ''; return; }
            const pages = [];
            for (let i = 1; i <= totalPages; i++) {
                if (i === 1 || i === totalPages || Math.abs(i - currentPage) <= 1) pages.push(i);
                else if (pages[pages.length - 1] !== '...') pages.push('...');
            }
            const start = total === 0 ? 0 : (currentPage - 1) * pageSize + 1;
            const end = Math.min(total, currentPage * pageSize);
            pagEl.innerHTML = `
                <div class="hyt-pagination-bar" style="width:100%;">
                    <span class="hyt-page-info">Showing ${start}–${end} of ${total.toLocaleString()}</span>
                    <div class="hyt-page-btns">
                        <button type="button" class="hyt-page-btn" ${currentPage <= 1 ? 'disabled' : ''} onclick="${onPageFnName}(${currentPage - 1}); window.scrollTo({top:0,behavior:'smooth'})">&lt;</button>
                        ${pages.map(p => p === '...'
                            ? `<span class="hyt-page-ellipsis">…</span>`
                            : `<button type="button" class="hyt-page-btn ${p === currentPage ? 'active' : ''}" onclick="${onPageFnName}(${p}); window.scrollTo({top:0,behavior:'smooth'})">${p}</button>`
                        ).join('')}
                        <button type="button" class="hyt-page-btn" ${currentPage >= totalPages ? 'disabled' : ''} onclick="${onPageFnName}(${currentPage + 1}); window.scrollTo({top:0,behavior:'smooth'})">&gt;</button>
                    </div>
                </div>
            `;
        },
        toggleFlip(el) {
            const card = el && el.closest('.hyt-3d-card');
            if (card && !card.classList.contains('is-gold-celebration')) {
                const current = Number(card.dataset.flipAngle || 0);
                setCardAngle(card, current + 180);
            }
        },
        handleFavToggle(type, id, btn) {
            const added = CatalogStore.toggleFavorite(type, id);
            const card = btn && btn.closest('.hyt-3d-card');
            const scope = card || document;
            const safeId = (window.CSS && typeof window.CSS.escape === 'function') ? window.CSS.escape(id) : String(id).replace(/"/g, '\\"');
            scope.querySelectorAll(`.hyt-fav-toggle[data-fav-id="${safeId}"]`).forEach((b) => {
                b.classList.toggle('active', added);
                b.title = added ? 'Saved to Favorites' : 'Save to Favorites';
                const svg = b.querySelector('svg');
                if (svg) svg.setAttribute('fill', added ? 'currentColor' : 'none');
            });
            if (added && card) {
                const startAngle = Number(card.dataset.flipAngle || 0);
                card.classList.add('is-gold-celebration');
                setCardAngle(card, startAngle + 180);
                window.setTimeout(() => {
                    setCardAngle(card, startAngle);
                    window.setTimeout(() => {
                        card.classList.remove('is-gold-celebration');
                    }, 520);
                }, 1100);
            }
        }
    };

    // Global Follow System (Students <-> Employers & Providers) + Topbar Notifications Bell
    const FOLLOWS_KEY = 'hyt_follows_v1';
    const NOTIFS_KEY = 'hyt_notifications_v1';

    window.HYT_FOLLOWS = {
        getAll() {
            return safeReadJson(FOLLOWS_KEY, []);
        },
        isFollowing(targetName) {
            const t = String(targetName || '').trim().toLowerCase();
            if (!t) return false;
            const user = getCurrentUser();
            const email = (user && user.email ? user.email : 'guest').toLowerCase();
            return this.getAll().some(f => f.userEmail === email && f.target.toLowerCase() === t);
        },
        getFollowersCount(targetName) {
            const t = String(targetName || '').trim().toLowerCase();
            if (!t) return this.getAll().length;
            return this.getAll().filter(f => f.target.toLowerCase() === t).length;
        },
        toggle(targetName, targetType = 'provider', btn) {
            const user = getCurrentUser();
            const email = (user && user.email ? user.email : 'guest').toLowerCase();
            const userName = (user && user.name) || 'Student Explorer';
            const clean = String(targetName || '').trim();
            if (!clean) return false;
            const list = this.getAll();
            const idx = list.findIndex(f => f.userEmail === email && f.target.toLowerCase() === clean.toLowerCase());
            let following = false;
            if (idx >= 0) {
                list.splice(idx, 1);
                following = false;
            } else {
                list.unshift({ userEmail: email, userName, target: clean, targetType, at: new Date().toISOString() });
                following = true;
                if (window.HYT_NOTIFICATIONS) {
                    window.HYT_NOTIFICATIONS.push({
                        targetRole: 'student',
                        targetEmail: email,
                        title: `Following ${clean}`,
                        body: `You will receive alerts when ${clean} publishes new opportunities.`
                    });
                    window.HYT_NOTIFICATIONS.push({
                        targetRole: 'employer',
                        targetOrg: clean,
                        title: 'New Follower',
                        body: `${userName} started following ${clean}.`
                    });
                }
            }
            safeWriteJson(FOLLOWS_KEY, list);
            document.querySelectorAll('.hyt-follow-btn').forEach(b => {
                if ((b.getAttribute('data-follow-target') || '').toLowerCase() === clean.toLowerCase()) {
                    b.classList.toggle('is-following', following);
                    b.textContent = following ? 'Following ✓' : '+ Follow';
                }
            });
            fetch('http://localhost:3000/api/v1/follows', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userEmail: email, userName, target: clean, targetType })
            }).catch(() => {});
            return following;
        }
    };

    window.HYT_NOTIFICATIONS = {
        getAll() {
            return safeReadJson(NOTIFS_KEY, []);
        },
        getForCurrentUser() {
            const user = getCurrentUser();
            const role = (user && user.role ? user.role : 'student').toLowerCase();
            const email = (user && user.email ? user.email : '').toLowerCase();
            return this.getAll().filter(n => (!n.targetRole || n.targetRole === role) && (!n.targetEmail || !email || n.targetEmail === email));
        },
        push(item) {
            const list = this.getAll();
            list.unshift({
                id: 'notif-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                targetRole: item.targetRole || 'student',
                targetEmail: item.targetEmail || '',
                targetOrg: item.targetOrg || '',
                title: item.title || 'Update',
                body: item.body || '',
                read: false,
                createdAt: new Date().toISOString()
            });
            safeWriteJson(NOTIFS_KEY, list.slice(0, 120));
            this.refreshBadges();
        },
        markAllRead() {
            const user = getCurrentUser();
            const role = (user && user.role ? user.role : 'student').toLowerCase();
            const list = this.getAll();
            list.forEach(n => {
                if (!n.targetRole || n.targetRole === role) n.read = true;
            });
            safeWriteJson(NOTIFS_KEY, list);
            this.refreshBadges();
            fetch('http://localhost:3000/api/v1/notifications/read-all', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ role })
            }).catch(() => {});
        },
        refreshBadges() {
            const unread = this.getForCurrentUser().filter(n => !n.read).length;
            document.querySelectorAll('.hyt-notif-badge').forEach(badge => {
                badge.textContent = unread > 9 ? '9+' : String(unread);
                badge.style.display = unread > 0 ? 'inline-flex' : 'none';
            });
        },
        toggleDropdown(btn) {
            const wrap = btn && btn.closest('.hyt-notif-wrap');
            const dd = wrap && wrap.querySelector('.hyt-notif-dropdown');
            if (!dd) return;
            const willOpen = dd.hidden;
            document.querySelectorAll('.hyt-notif-dropdown').forEach(el => { el.hidden = true; });
            if (!willOpen) return;
            const items = this.getForCurrentUser().slice(0, 12);
            dd.innerHTML = `
                <div class="hyt-nd-header">
                    <span>Notifications (${items.filter(i => !i.read).length})</span>
                    <button type="button" class="hyt-sd-clear-btn" onclick="window.HYT_NOTIFICATIONS.markAllRead(); window.HYT_NOTIFICATIONS.renderDropdown(this.closest('.hyt-notif-dropdown'));">Mark all as read</button>
                </div>
                <div class="hyt-nd-list">
                    ${items.length ? items.map(n => `
                        <div class="hyt-nd-item ${n.read ? 'is-read' : 'is-unread'}">
                            <strong>${escapeHtml(n.title)}</strong>
                            <p>${escapeHtml(n.body)}</p>
                            <small>${new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small>
                        </div>
                    `).join('') : '<div class="hyt-sd-empty">You are all caught up!</div>'}
                </div>
            `;
            dd.hidden = false;
        },
        renderDropdown(dd) {
            if (!dd) return;
            const items = this.getForCurrentUser().slice(0, 12);
            dd.innerHTML = `
                <div class="hyt-nd-header">
                    <span>Notifications (${items.filter(i => !i.read).length})</span>
                    <button type="button" class="hyt-sd-clear-btn" onclick="window.HYT_NOTIFICATIONS.markAllRead(); window.HYT_NOTIFICATIONS.renderDropdown(this.closest('.hyt-notif-dropdown'));">Mark all as read</button>
                </div>
                <div class="hyt-nd-list">
                    ${items.length ? items.map(n => `
                        <div class="hyt-nd-item ${n.read ? 'is-read' : 'is-unread'}">
                            <strong>${escapeHtml(n.title)}</strong>
                            <p>${escapeHtml(n.body)}</p>
                            <small>${new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small>
                        </div>
                    `).join('') : '<div class="hyt-sd-empty">You are all caught up!</div>'}
                </div>
            `;
        }
    };

    window.HYT_CATALOG = CatalogStore;
    if (typeof window.fetch === 'function') {
        hydrateCatalogFromApiOrJson();
    }
})(window);
