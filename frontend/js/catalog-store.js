/**
 * HuntYourTrack — Unified Catalog & State Store
 * Hydrates real verified courses from MongoDB / Backend API (with static JSON fallback),
 * and manages per-user favorites, enrollments, onboarding preferences, and notifications.
 */
(function (window) {
    'use strict';

    const FAVORITES_KEY = 'hyt_favorites_v1';
    const ENROLLED_KEY = 'hyt_enrolled_courses_v1';
    const ONBOARDING_KEY = 'hyt_onboarding_prefs_v1';
    const NOTIF_READ_KEY = 'hyt_notifications_read_v1';

    // Compact verified core seed (used synchronously before async API/JSON hydration completes)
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
    let _syncStarted = false;

    function getCurrentUser() {
        try {
            const raw = window.sessionStorage.getItem('hyt_mock_user') || window.localStorage.getItem('hyt_user');
            if (raw && raw.startsWith('{')) return JSON.parse(raw);
        } catch (e) {}
        return null;
    }

    function isAuthenticated() {
        try {
            const hasToken = Boolean(window.sessionStorage.getItem('hyt_token'));
            return hasToken && Boolean(getCurrentUser());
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
        if (_syncStarted) return _coursesCache;
        _syncStarted = true;
        try {
            if (window.HYT_API && typeof window.HYT_API.getCoursesPaginated === 'function') {
                const res = await window.HYT_API.getCoursesPaginated({ page: 1, limit: 100 });
                if (res && Array.isArray(res.courses) && res.courses.length > VERIFIED_CORE_SEED.length) {
                    _coursesCache = res.courses;
                    window.dispatchEvent(new CustomEvent('hyt:catalogUpdated', { detail: { total: res.total || res.courses.length } }));
                    return _coursesCache;
                }
            }
        } catch (e) {}

        // Static GitHub Pages / local server fallback from database/nosql/courses-catalog.json
        const jsonPaths = window.location.pathname.includes('/pages/')
            ? ['../../database/nosql/courses-catalog.json', '../database/nosql/courses-catalog.json']
            : ['../database/nosql/courses-catalog.json', 'database/nosql/courses-catalog.json'];
        for (const p of jsonPaths) {
            try {
                const resp = await fetch(p);
                if (resp.ok) {
                    const data = await resp.json();
                    if (Array.isArray(data) && data.length > 0) {
                        _coursesCache = data;
                        window.dispatchEvent(new CustomEvent('hyt:catalogUpdated', { detail: { total: data.length } }));
                        return _coursesCache;
                    }
                }
            } catch (e) {}
        }
        return _coursesCache;
    }

    const CatalogStore = {
        getCurrentUser,
        isAuthenticated,
        syncCatalog: hydrateCatalogFromApiOrJson,

        requireAuthForAction(redirectPage) {
            if (isAuthenticated()) return true;
            const target = redirectPage || (window.location.pathname.split('/').pop() + window.location.search) || 'explore.html';
            const inPages = window.location.pathname.includes('/pages/');
            const authPath = inPages ? 'auth.html' : 'pages/auth.html';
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
                    link: 'explore.html'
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
            const user = getCurrentUser();
            if (isAuthenticated() && user) {
                const role = (user.role || 'student').toLowerCase();
                const dashPage = role === 'admin' ? 'admin.html' : (role === 'employer' ? 'employer.html' : 'student.html');
                box.innerHTML = `
                    <a href="${dashPage}" class="btn btn-secondary" style="padding: 0.45rem 0.9rem; font-size: 0.84rem;">Dashboard</a>
                    <button type="button" class="btn btn-primary" style="padding: 0.45rem 0.9rem; font-size: 0.84rem;" onclick="window.HYT_CATALOG.signOut()">Sign Out</button>
                `;
            } else {
                box.innerHTML = `<a href="auth.html" class="btn btn-primary" style="padding: 0.45rem 0.95rem; font-size: 0.85rem;">Sign In</a>`;
            }
        },

        signOut() {
            try {
                window.sessionStorage.removeItem('hyt_token');
                window.sessionStorage.removeItem('hyt_mock_user');
            } catch (e) {}
            window.location.href = 'auth.html';
        }
    };

    window.HYT_CATALOG = CatalogStore;
    if (typeof window.fetch === 'function') {
        hydrateCatalogFromApiOrJson();
    }
})(window);
