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
        if (p.includes('helsinki')) return `${prefix}university-of-helsinki.png`;
        if (p.includes('illinois')) return `${prefix}university-of-illinois.png`;
        if (p.includes('duke')) return `${prefix}duke-university.png`;
        if (p.includes('columbia')) return `${prefix}columbia-university.png`;
        if (p.includes('princeton')) return `${prefix}princeton-university.png`;
        if (p.includes('edinburgh')) return `${prefix}university-of-edinburgh.png`;
        if (p.includes('virginia')) return `${prefix}university-of-virginia.png`;
        if (p.includes('california')) return `${prefix}university-of-california.png`;
        if (p.includes('fao') || p.includes('food and agriculture')) return `${prefix}food-and-agriculture-organization-fao.png`;
        if (p.includes('world health') || p.includes('who')) return `${prefix}world-health-organization.png`;
        if (p.includes('goldman sachs')) return `${prefix}goldman-sachs.png`;
        if (p.includes('mlh') || p.includes('major league hacking')) return `${prefix}major-league-hacking-mlh.png`;
        if (p.includes('edx')) return `${prefix}edx-logo.svg`;
        if (p.includes('coursera')) return `${prefix}coursera-logo.webp`;
        return '';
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
    let _syncPromise = null;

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
        if (_syncPromise) return _syncPromise;
        _syncPromise = (async () => {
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
            const target = redirectPage || (window.location.pathname.split('/').pop() + window.location.search) || 'explore.html';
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
                window.localStorage.removeItem('hyt_token');
                window.localStorage.removeItem('hyt_mock_user');
            } catch (e) {}
            window.location.href = 'auth.html';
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
        const desc = (item.description || item.desc || item.descEn || '').slice(0, 130);
        const thumb = item.thumbnail || item.imageUrl || '';
        const { startDate, endDate, count } = computeDatesAndCount(item, normalizedKind);
        const countLabel = isCourse ? `${count.toLocaleString()} enrolled` : `${count.toLocaleString()} applicants`;
        const isFav = CatalogStore.isFavorite(normalizedKind, item.id);
        const trackLabel = (item.track || item.faculty || item.discipline || 'Career').replace(/-/g, ' ');
        const regionLabel = item.region || 'Global';
        const langLabel = item.language || 'English';

        return `
        <article class="hyt-unified-card cc-card ${isCourse ? 'course-card' : 'opp-card'}" data-kind="${normalizedKind}" data-track="${escapeHtml(item.track || item.discipline || '')}" data-faculty="${escapeHtml(item.faculty || item.facultyTrack || '')}">
            <div class="hyt-card-media">
                ${thumb ? `<img src="${escapeHtml(thumb)}" alt="${escapeHtml(title)}" loading="lazy" onerror="this.style.display='none';" />` : ''}
            </div>
            <div class="hyt-card-body">
                <div class="hyt-card-org-row">
                    ${renderLogoBox(provider, item.platform, 24)}
                    <span class="hyt-card-org-name">${escapeHtml(attribution)}</span>
                </div>
                <div class="hyt-card-tags">
                    <span class="hyt-tag-pill">${escapeHtml(trackLabel)}</span>
                    <span class="hyt-tag-pill">${escapeHtml(regionLabel)}</span>
                    <span class="hyt-tag-pill">${escapeHtml(langLabel)}</span>
                </div>
                <h3 class="hyt-card-title"><a href="${detailsUrl}">${escapeHtml(title)}</a></h3>
                <p class="hyt-card-desc">${escapeHtml(desc)}${desc.length >= 130 ? '...' : ''}</p>
                <div class="hyt-card-schedule">
                    <div class="hyt-sched-row"><span><strong>Start:</strong> ${escapeHtml(startDate)}</span><span><strong>End:</strong> ${escapeHtml(endDate)}</span></div>
                    <div class="hyt-sched-row"><span class="hyt-live-timer opp-countdown-badge" data-countdown-end="${escapeHtml(endDate)}">${formatCountdown(endDate)}</span><span class="hyt-count-badge">${escapeHtml(countLabel)}</span></div>
                </div>
                <div class="hyt-card-actions opp-footer-actions">
                    <a href="${escapeHtml(actionUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">${isCourse ? 'Enroll Free →' : 'Apply Now →'}</a>
                    <a href="${detailsUrl}" class="btn btn-secondary btn-sm">View Details</a>
                    <button type="button" class="hyt-fav-toggle ${isFav ? 'active' : ''}" aria-label="Save to Favorites" onclick="window.HYT_CARDS.handleFavToggle('${normalizedKind}', '${escapeHtml(item.id)}', this)">${isFav ? 'Saved' : 'Save'}</button>
                </div>
            </div>
        </article>`;
    }

    window.HYT_CARDS = {
        formatCountdown,
        startLiveTimers,
        renderUnifiedCard,
        handleFavToggle(type, id, btn) {
            const added = CatalogStore.toggleFavorite(type, id);
            if (btn) {
                btn.textContent = added ? 'Saved' : 'Save';
                btn.classList.toggle('active', added);
            }
        }
    };

    window.HYT_CATALOG = CatalogStore;
    if (typeof window.fetch === 'function') {
        hydrateCatalogFromApiOrJson();
    }
})(window);
