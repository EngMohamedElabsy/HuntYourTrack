/**
 * HuntYourTrack — Client API Layer (v2.1 Modular Architecture)
 * Provides unified interface for authentication, courses, roadmaps, opportunities, and CV keyword parsing.
 * Works seamlessly with modular backend server (`http://localhost:3000`) and falls back gracefully
 * to local catalog data for GitHub Pages / offline usage.
 */

(function (window) {
    'use strict';

    /* Same origin first: the site is served by the same Express app that answers /api/v1, so a
       relative base follows whatever port or hostname it is running on. The old hardcoded
       localhost:3000 sent every call to a different server whenever the port differed. */
    const API_BASE = (window.HYT_API_BASE || '/api/v1').replace(/\/+$/, '');
    const TOKEN_KEY = 'hyt_token';

    function getToken() {
        try {
            return window.sessionStorage.getItem(TOKEN_KEY) || window.localStorage.getItem(TOKEN_KEY) || '';
        } catch (err) {
            return '';
        }
    }

    function setToken(token) {
        try {
            window.sessionStorage.setItem(TOKEN_KEY, token);
            window.localStorage.setItem(TOKEN_KEY, token);
        } catch (err) {
            // Storage unavailable; the session remains memory-only.
        }
    }

    function clearToken() {
        try {
            window.sessionStorage.removeItem(TOKEN_KEY);
            window.localStorage.removeItem(TOKEN_KEY);
        } catch (err) {
            // Nothing to clear when storage is unavailable.
        }
    }

    function setSessionUser(user) {
        if (!user) return;
        const serialized = JSON.stringify(user);
        try {
            window.sessionStorage.setItem('hyt_mock_user', serialized);
            window.localStorage.setItem('hyt_mock_user', serialized);
            window.sessionStorage.setItem('hyt_session_user', serialized);
            window.localStorage.setItem('hyt_session_user', serialized);
        } catch (e) {}
    }

    function getSessionUser() {
        try {
            const raw = window.sessionStorage.getItem('hyt_mock_user')
                || window.localStorage.getItem('hyt_mock_user')
                || window.sessionStorage.getItem('hyt_session_user')
                || window.localStorage.getItem('hyt_session_user');
            return raw ? JSON.parse(raw) : null;
        } catch (e) {
            return null;
        }
    }

    function hashLocalPassword(raw) {
        const str = String(raw || '');
        let h1 = 0x811c9dc5;
        let h2 = 0x9e3779b9;
        for (let i = 0; i < str.length; i++) {
            const ch = str.charCodeAt(i);
            h1 = Math.imul(h1 ^ ch, 0x01000193);
            h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b);
        }
        return 'hyt1$' + (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
    }

    async function apiRequest(path, options) {
        // One switch for the whole page: unless the page was pointed at a server
        // (HYT_API_CONFIG.useServer), no call leaves the browser, so a page can
        // never half-use a server that happens to answer on this origin.
        if (window.HYT_API_CONFIG && window.HYT_API_CONFIG.useServer === false) {
            const off = new Error('Server mode is off: this page is using the shipped data.');
            off.status = 0;
            throw off;
        }
        const config = options || {};
        const headers = { Accept: 'application/json' };
        const hasBody = config.body !== undefined;

        if (hasBody) headers['Content-Type'] = 'application/json';
        if (config.auth) {
            const token = getToken();
            if (token) headers.Authorization = `Bearer ${token}`;
        }

        let response;
        try {
            response = await fetch(`${API_BASE}${path}`, {
                method: config.method || 'GET',
                headers,
                body: hasBody ? JSON.stringify(config.body) : undefined
            });
        } catch (err) {
            const networkError = new Error('Unable to reach the server. Please try again.');
            networkError.status = 0;
            throw networkError;
        }

        let data = null;
        const raw = await response.text();
        if (raw) {
            try {
                data = JSON.parse(raw);
            } catch (err) {
                data = null;
            }
        }

        if (!response.ok) {
            const requestError = new Error((data && data.error) || 'Request failed. Please try again.');
            requestError.status = response.status;
            if (response.status === 401 && config.auth) clearToken();
            throw requestError;
        }

        return data;
    }

    function getLocalRegisteredUsers() {
        try {
            const raw = localStorage.getItem('hyt_registered_users');
            return raw ? JSON.parse(raw) : {};
        } catch (e) {
            return {};
        }
    }

    function saveLocalRegisteredUser(user) {
        if (!user || !user.email) return;
        try {
            const users = getLocalRegisteredUsers();
            users[user.email.toLowerCase()] = user;
            localStorage.setItem('hyt_registered_users', JSON.stringify(users));
        } catch (e) {}
    }

    const PROFILES_STORE_KEY = 'hyt_user_profiles_v1';

    function getStoredProfiles() {
        try {
            const raw = localStorage.getItem(PROFILES_STORE_KEY);
            return raw ? JSON.parse(raw) : {};
        } catch (e) {
            return {};
        }
    }

    function saveStoredProfile(email, updates) {
        const cleanEmail = String(email || '').trim().toLowerCase();
        if (!cleanEmail) return {};
        try {
            const all = getStoredProfiles();
            const merged = { ...(all[cleanEmail] || {}), ...(updates || {}), email: cleanEmail, updatedAt: new Date().toISOString() };
            all[cleanEmail] = merged;
            localStorage.setItem(PROFILES_STORE_KEY, JSON.stringify(all));
            return merged;
        } catch (e) {
            return updates || {};
        }
    }

    function mergeStoredProfile(user) {
        if (!user || !user.email) return user;
        const all = getStoredProfiles();
        const saved = all[String(user.email).trim().toLowerCase()];
        if (!saved) return user;
        return { ...user, ...saved, role: user.role, id: user.id, email: user.email };
    }

    // Offline fallback catalog (verified courses from the major platforms)
    const FALLBACK_COURSES = [
        {
            id: 'course-ai-01',
            title: 'Machine Learning Specialization',
            provider: 'DeepLearning.AI & Stanford Online',
            platform: 'Coursera',
            track: 'ai-deeplearning',
            faculty: 'computers-ai',
            duration: '8 weeks (4-6 hrs/week)',
            level: 'Beginner to Intermediate',
            isFree: true,
            certificate: 'Free Audit Available',
            enrollmentUrl: 'https://www.coursera.org/specializations/machine-learning-introduction',
            thumbnail: 'https://img.youtube.com/vi/qK46ET1xk2A/maxresdefault.jpg',
            description: 'Master foundational machine learning concepts and algorithms taught by Andrew Ng.'
        },
        {
            id: 'course-ai-02',
            title: "CS50's Introduction to Artificial Intelligence with Python",
            provider: 'Harvard University',
            platform: 'edX / Harvard CS50',
            track: 'ai-deeplearning',
            faculty: 'computers-ai',
            duration: '7 weeks (10-15 hrs/week)',
            isFree: true,
            certificate: 'Free Audit / Verified Option',
            enrollmentUrl: 'https://cs50.harvard.edu/ai/',
            thumbnail: 'https://img.youtube.com/vi/qK46ET1xk2A/maxresdefault.jpg',
            description: 'Explore concepts and algorithms at the foundation of modern artificial intelligence.'
        },
        {
            id: 'course-ai-03',
            title: 'Deep Learning Specialization (Neural Networks & CNNs)',
            provider: 'DeepLearning.AI',
            platform: 'Coursera',
            track: 'ai-deeplearning',
            faculty: 'computers-ai',
            duration: '10 weeks (5 hrs/week)',
            level: 'Intermediate to Advanced',
            isFree: true,
            certificate: 'Free Audit Available',
            enrollmentUrl: 'https://www.coursera.org/specializations/deep-learning',
            thumbnail: 'https://prod-discovery.edx-cdn.org/media/course/image/2cc794d0-316d-42f7-bbfd-25c34e4cd5df-033e46d516c0.small.png',
            description: 'Build neural networks, optimize hyper-parameters, and master CNNs & sequence models.'
        },
        {
            id: 'course-sec-01',
            title: 'Google Cybersecurity Professional Certificate',
            provider: 'Google Career Certificates',
            platform: 'Coursera',
            track: 'cybersecurity',
            faculty: 'computers-ai',
            duration: '6 months (7 hrs/week)',
            isFree: true,
            certificate: 'Free Audit / Financial Aid',
            enrollmentUrl: 'https://www.coursera.org/professional-certificates/google-cybersecurity',
            thumbnail: 'https://www.netacad.com/p/ff9e491c-49be-4734-803e-a79e6e83dab1/7dc6e66c-935b-4905-b315-61b12ecb801a/image.png',
            description: 'Identify threats, mitigate vulnerabilities, and use SIEM tools for detection.'
        },
        {
            id: 'course-sec-02',
            title: 'Introduction to Cybersecurity',
            provider: 'Cisco Networking Academy',
            platform: 'Cisco NetAcad',
            track: 'cybersecurity',
            faculty: 'computers-ai',
            duration: '6 hours (Self-paced)',
            isFree: true,
            certificate: 'Free Digital Badge Included',
            enrollmentUrl: 'https://www.netacad.com/courses/introduction-to-cybersecurity',
            thumbnail: 'https://www.netacad.com/p/ff9e491c-49be-4734-803e-a79e6e83dab1/7dc6e66c-935b-4905-b315-61b12ecb801a/image.png',
            description: 'Learn packet analysis with Wireshark, firewall rules, and security operations.'
        },
        {
            id: 'course-cloud-01',
            title: 'Introduction to Linux (LFS101x)',
            provider: 'The Linux Foundation',
            platform: 'edX',
            track: 'cloud-devops',
            faculty: 'computers-ai',
            duration: '14 weeks (5-7 hrs/week)',
            isFree: true,
            certificate: 'Free Audit Available',
            enrollmentUrl: 'https://www.edx.org/learn/linux/the-linux-foundation-introduction-to-linux',
            thumbnail: 'https://images.unsplash.com/photo-1629654297299-c8506221ca97?w=600&auto=format&fit=crop&q=80',
            description: 'Master practical Linux command line operations and systems administration.'
        },
        {
            id: 'course-web-01',
            title: 'Full Stack Open (Modern Web Development)',
            provider: 'University of Helsinki',
            platform: 'FullStackOpen / Open Course',
            track: 'fullstack-web',
            faculty: 'computers-ai',
            duration: '12 weeks (10-15 hrs/week)',
            isFree: true,
            certificate: '100% Free Verified Certificate & ECTS Credits',
            enrollmentUrl: 'https://fullstackopen.com/en/',
            thumbnail: 'https://images.unsplash.com/photo-1498050108023-c5249f4df085?w=600&auto=format&fit=crop&q=80',
            description: 'Deep dive into React, Redux, Node.js, Express, REST APIs, GraphQL, and TypeScript.'
        }
    ];

    const ApiService = {
        /**
         * Return the in-memory session token (sessionStorage only)
         * @returns {string}
         */
        getToken,
        getSession: getSessionUser,

        /**
         * Sign in and persist the server-issued or resilient local session
         * @param {string} email
         * @param {string} password
         * @returns {Promise<Object>} user (id, email, name, role)
         */
        async login(email, password) {
            const cleanEmail = (email || '').trim().toLowerCase();

            try {
                const data = await apiRequest('/auth/login', {
                    method: 'POST',
                    body: { email: cleanEmail, password }
                });
                if (data && data.token && data.user) {
                    const hydrated = mergeStoredProfile(data.user);
                    setToken(data.token);
                    setSessionUser(hydrated);
                    saveLocalRegisteredUser({ ...hydrated, passwordHash: hashLocalPassword(password) });
                    return hydrated;
                }
            } catch (err) {
                // If it's a 401 invalid credentials error from a reachable server, rethrow it
                if (err && err.status === 401) {
                    throw err;
                }
                // Server is unreachable (offline / GitHub Pages) - activate seamless local simulation
            }

            // Offline Resilience Fallback — verify against hashed locally registered users
            const localUsers = getLocalRegisteredUsers();
            const found = localUsers[cleanEmail];
            let user = null;
            if (found) {
                if (found.passwordHash && hashLocalPassword(password) !== found.passwordHash) {
                    throw new Error('Invalid email or password. Please try again.');
                }
                if (!found.passwordHash && found.password && password !== found.password) {
                    throw new Error('Invalid email or password. Please try again.');
                }
                const { password: _pwd, passwordHash: _hash, ...safeFound } = found;
                user = safeFound;
            }

            if (!user) {
                throw new Error('Invalid email or account not found locally. Please sign up to create your account.');
            }

            const simulatedToken = 'simulated-token-' + user.role + '-' + btoa(unescape(encodeURIComponent(JSON.stringify(user))));
            const hydratedUser = mergeStoredProfile(user);
            setToken(simulatedToken);
            setSessionUser(hydratedUser);
            return hydratedUser;
        },

        /**
         * Create an account and persist session
         * @param {Object} payload name, email, password, role, faculty, department
         * @returns {Promise<Object>} user (id, email, name, role)
         */
        async register(payload) {
            const cleanEmail = (payload.email || '').trim().toLowerCase();

            try {
                const data = await apiRequest('/auth/register', {
                    method: 'POST',
                    body: { ...payload, email: cleanEmail }
                });
                if (data && data.token && data.user) {
                    setToken(data.token);
                    setSessionUser(data.user);
                    saveLocalRegisteredUser({ ...data.user, passwordHash: hashLocalPassword(payload.password) });
                    return data.user;
                }
            } catch (err) {
                // Server is unreachable (offline / GitHub Pages) - activate seamless local simulation
                if (err && (err.status === 400 || err.status === 409)) {
                    throw err;
                }
            }

            // Offline fallback registration (never stores plaintext password)
            const existingUsers = getLocalRegisteredUsers();
            if (existingUsers[cleanEmail]) {
                throw new Error('An account with this email already exists locally. Please sign in.');
            }
            const simulatedUser = {
                id: 'sim-' + Date.now(),
                email: cleanEmail,
                passwordHash: hashLocalPassword(payload.password),
                name: payload.name || cleanEmail.split('@')[0],
                role: payload.role || 'student',
                faculty: payload.faculty || 'computers',
                department: payload.department || 'cs'
            };
            saveLocalRegisteredUser(simulatedUser);

            const { passwordHash: _hash, ...safeUser } = simulatedUser;
            const simulatedToken = 'simulated-token-' + safeUser.role + '-' + btoa(JSON.stringify(safeUser));
            setToken(simulatedToken);
            setSessionUser(safeUser);
            return safeUser;
        },

        /**
         * Resolve the current identity from the server or local session
         * @returns {Promise<Object>} user (id, email, name, role)
         */
        async reportContent(payload) {
            // The server records the report against the session's account, so this
            // call carries the token and reports what the server said.
            try {
                const data = await apiRequest('/reports', { method: 'POST', body: payload || {}, auth: true });
                return { ok: true, report: (data && data.report) || null };
            } catch (err) {
                return { ok: false, status: err.status, message: err.message || 'The report could not be sent.' };
            }
        },

        async me() {
            const token = getToken();
            if (!token) {
                const authError = new Error('Authentication required.');
                authError.status = 401;
                throw authError;
            }

            if (!token.startsWith('simulated-token-')) {
                try {
                    const data = await apiRequest('/auth/me', { auth: true });
                    if (data && data.user) {
                        setSessionUser(data.user);
                        return data.user;
                    }
                } catch (err) {
                    if (err && err.status === 401) {
                        clearToken();
                        throw err;
                    }
                    // Server unreachable: inspect local session storage
                }
            }

            const storedUser = getSessionUser();
            if (storedUser) {
                return mergeStoredProfile(storedUser);
            }
            try {
                if (token.startsWith('simulated-token-')) {
                    const parts = token.split('-');
                    const b64 = parts.slice(3).join('-');
                    if (b64) return mergeStoredProfile(JSON.parse(decodeURIComponent(escape(atob(b64)))));
                }
            } catch (e) {}

            // Fallback default student if token exists
            return {
                id: 'session-user',
                email: 'explorer@example.com',
                name: 'Student Explorer',
                role: 'student',
                faculty: 'computers',
                department: 'ai'
            };
        },

        /**
         * Static-mode demo session launcher. The demo accounts are the same three in both
         * modes: student@huntyourtrack.local, employer@huntyourtrack.local and
         * admin@huntyourtrack.local. With no API there is nothing to check a password
         * against, so the button opens that account locally.
         * @param {string} role 'student' | 'employer' | 'admin'
         * @returns {Object} demo user session
         */
        startDemoSession(role = 'student') {
            const safeRole = ['student', 'employer', 'admin'].includes(role) ? role : 'student';
            const label = safeRole.charAt(0).toUpperCase() + safeRole.slice(1);
            const DEMO_NAMES = { student: 'Mohamed Elabsy', employer: 'Hiring Team', admin: 'Platform Admin' };
            const demoUser = {
                id: `demo-${safeRole}`,
                email: `${safeRole}@huntyourtrack.local`,
                name: DEMO_NAMES[safeRole] || label,
                role: safeRole,
                faculty: 'computers',
                department: 'ai'
            };
            const simulatedToken = `simulated-token-${safeRole}-${btoa(unescape(encodeURIComponent(JSON.stringify(demoUser))))}`;
            const hydratedDemo = mergeStoredProfile(demoUser);
            setToken(simulatedToken);
            setSessionUser(hydratedDemo);
            return hydratedDemo;
        },

        /**
         * Persist profile & avatar edits to Backend + permanent per-email localStorage store
         */
        async updateProfile(updates = {}) {
            const current = getSessionUser() || await this.me().catch(() => null);
            if (!current || !current.email) throw new Error('Authentication required.');
            const saved = saveStoredProfile(current.email, { ...updates, role: current.role });
            let nextUser = { ...current, ...saved };

            const token = getToken();
            if (token && !token.startsWith('simulated-token-')) {
                try {
                    const res = await apiRequest('/auth/profile', { method: 'PATCH', auth: true, body: updates });
                    if (res && res.user) {
                        nextUser = { ...nextUser, ...res.user };
                    }
                } catch (err) {
                    // Keep permanent local profile synced even if backend is offline
                }
            }

            // Also sync display name into hyt_registered_users
            const regUsers = getLocalRegisteredUsers();
            const key = current.email.toLowerCase();
            if (regUsers[key]) {
                regUsers[key] = { ...regUsers[key], name: nextUser.name, faculty: nextUser.faculty, department: nextUser.department };
                try { localStorage.setItem('hyt_registered_users', JSON.stringify(regUsers)); } catch (e) {}
            }

            setSessionUser(nextUser);
            return nextUser;
        },

        /**
         * Provision a new Admin account (strict RBAC: only existing Admins may call)
         */
        async provisionAdmin(payload = {}) {
            const current = getSessionUser() || await this.me().catch(() => null);
            if (!current || current.role !== 'admin') {
                throw new Error('Only existing administrators can provision new admin accounts.');
            }
            const cleanEmail = String(payload.email || '').trim().toLowerCase();
            if (!cleanEmail || !payload.name || !payload.password || payload.password.length < 8) {
                throw new Error('Valid name, email, and password (8+ characters) are required.');
            }

            const token = getToken();
            if (token && !token.startsWith('simulated-token-')) {
                const res = await apiRequest('/auth/admin/provision', {
                    method: 'POST',
                    auth: true,
                    body: { name: payload.name.trim(), email: cleanEmail, password: payload.password }
                });
                if (res && res.user) return res.user;
            }

            const existing = getLocalRegisteredUsers();
            if (existing[cleanEmail]) {
                throw new Error('An account with this email already exists.');
            }
            const newAdmin = {
                id: 'adm-' + Date.now(),
                email: cleanEmail,
                passwordHash: hashLocalPassword(payload.password),
                name: payload.name.trim(),
                role: 'admin',
                faculty: 'administration',
                department: 'platform-ops'
            };
            saveLocalRegisteredUser(newAdmin);
            saveStoredProfile(cleanEmail, { name: newAdmin.name, role: 'admin', faculty: 'administration' });
            const { passwordHash: _h, ...safeAdmin } = newAdmin;
            return safeAdmin;
        },

        /**
         * Return public-safe Student & Organization profiles for Unified Search
         */
        getDirectoryProfiles() {
            const profiles = getStoredProfiles();
            const reg = getLocalRegisteredUsers();
            const merged = {};
            for (const [email, u] of Object.entries(reg)) {
                merged[email] = { email, name: u.name, role: u.role || 'student', faculty: u.faculty || '', bio: '', industry: '', avatarUrl: '' };
            }
            for (const [email, p] of Object.entries(profiles)) {
                merged[email] = { ...(merged[email] || { email }), ...p };
            }
            return Object.values(merged).filter(u => u.role === 'student' || u.role === 'employer');
        },

        /**
         * Discard the session token; theme and language preferences are untouched
         */
        logout() {
            clearToken();
            try {
                const keysToClear = [
                    'user', 'role', 'user_role', 'user_name', 'user_email', 'hyt_user_email',
                    'faculty', 'department', 'auth_token', 'hyt_auth', 'hyt_user',
                    'hyt_mock_user', 'hyt_session_user'
                ];
                keysToClear.forEach((k) => {
                    window.sessionStorage.removeItem(k);
                    window.localStorage.removeItem(k);
                });
            } catch (e) {}
        },

        async getCoursesPaginated(params = {}) {
            const qs = new URLSearchParams();
            qs.set('page', String(params.page || 1));
            qs.set('limit', String(params.limit || 20));
            if (params.track && params.track !== 'all') qs.set('track', params.track);
            if (params.faculty && params.faculty !== 'all') qs.set('faculty', params.faculty);
            if (params.level && params.level !== 'all') qs.set('level', params.level);
            if (params.q) qs.set('q', params.q);
            try {
                const res = await fetch(`${API_BASE}/courses?${qs.toString()}`, { method: 'GET' });
                if (res.ok) return await res.json();
            } catch (e) {}
            const source = (window.HYT_CATALOG && typeof window.HYT_CATALOG.getAllCourses === 'function')
                ? window.HYT_CATALOG.getAllCourses()
                : FALLBACK_COURSES;
            const filtered = params.track && params.track !== 'all' ? source.filter(c => c.track === params.track) : source;
            const page = Math.max(1, Number(params.page) || 1);
            const limit = Math.max(1, Number(params.limit) || 20);
            const skip = (page - 1) * limit;
            const items = filtered.slice(skip, skip + limit);
            return { success: true, page, limit, total: filtered.length, totalPages: Math.max(1, Math.ceil(filtered.length / limit)), count: items.length, courses: items };
        },

        async getCourses(track) {
            const data = await this.getCoursesPaginated({ track, page: 1, limit: 100 });
            return data.courses || [];
        },

        async getOpportunitiesPaginated(params = {}) {
            const qs = new URLSearchParams();
            qs.set('page', String(params.page || 1));
            qs.set('limit', String(params.limit || 20));
            if (params.discipline && params.discipline !== 'all') qs.set('discipline', params.discipline);
            if (params.type && params.type !== 'all') qs.set('type', params.type);
            if (params.q) qs.set('q', params.q);
            try {
                const res = await fetch(`${API_BASE}/opportunities?${qs.toString()}`, { method: 'GET' });
                if (res.ok) return await res.json();
            } catch (e) {}
            const source = (window.DEFAULT_OPPORTUNITIES || []);
            const filtered = params.discipline && params.discipline !== 'all' ? source.filter(o => o.discipline === params.discipline) : source;
            const page = Math.max(1, Number(params.page) || 1);
            const limit = Math.max(1, Number(params.limit) || 20);
            const skip = (page - 1) * limit;
            const items = filtered.slice(skip, skip + limit);
            return { success: true, page, limit, total: filtered.length, totalPages: Math.max(1, Math.ceil(filtered.length / limit)), count: items.length, opportunities: items };
        },

        async getOpportunities(discipline) {
            const data = await this.getOpportunitiesPaginated({ discipline, page: 1, limit: 100 });
            return data.opportunities || [];
        },

        /**
         * Parse CV text keywords to detect matching track
         * @param {string} cvText
         * @returns {Promise<Object>}
         */
        async parseCvKeywords(cvText) {
            try {
                const res = await fetch(`${API_BASE}/cv/parse-keywords`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ text: cvText })
                });
                if (res.ok) {
                    return await res.json();
                }
            } catch (e) {
                // Fallback to local keyword matcher
            }
            return this.localParseCvKeywords(cvText);
        },

        /**
         * Local ATS keyword matcher
         * @param {string} text
         */
        localParseCvKeywords(text) {
            const raw = (text || '').toLowerCase();
            const keywords = {
                'ai-deeplearning': ['python', 'pytorch', 'tensorflow', 'machine learning', 'deep learning', 'cnn', 'transformer', 'pandas'],
                'cybersecurity': ['wireshark', 'nmap', 'siem', 'splunk', 'penetration testing', 'soc', 'cryptography', 'incident response'],
                'cloud-devops': ['docker', 'kubernetes', 'terraform', 'aws', 'gcp', 'azure', 'ci/cd', 'linux', 'bash'],
                'fullstack-web': ['javascript', 'typescript', 'react', 'node.js', 'express', 'mongodb', 'postgresql', 'html5', 'css3']
            };

            const matched = {};
            let topTrack = 'ai-deeplearning';
            let maxCount = -1;

            for (const [track, kws] of Object.entries(keywords)) {
                const m = kws.filter(k => raw.includes(k));
                matched[track] = m;
                if (m.length > maxCount) {
                    maxCount = m.length;
                    topTrack = track;
                }
            }

            return {
                matchedKeywords: matched,
                recommendedTrack: topTrack,
                totalMatches: maxCount > 0 ? maxCount : 0
            };
        },

        async getCourseQuiz(courseId) {
            try {
                return await apiRequest(`/courses/${encodeURIComponent(courseId)}/quiz`, { auth: true });
            } catch (err) {
                return { success: false, questions: [], message: err.message || 'The assessment could not be loaded.' };
            }
        },

        async verifyCourseCompletion(courseId, payload) {
            // The server decides whether this passed: the quiz key lives there and
            // an evidence URL is matched there. There is no local verdict to fall
            // back to, so an unreachable server is reported, not graded.
            try {
                const token = getToken();
                const res = await fetch(`${API_BASE}/courses/${encodeURIComponent(courseId)}/verify`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        ...(token ? { Authorization: `Bearer ${token}` } : {})
                    },
                    body: JSON.stringify(payload || {})
                });
                const data = await res.json().catch(() => null);
                if (res.ok || res.status === 422) {
                    return data || { success: false, verified: false, message: 'Verification failed.' };
                }
                if (res.status === 401) clearToken();
                return {
                    success: false,
                    verified: false,
                    status: res.status,
                    message: (data && (data.message || data.error)) || 'Verification could not be completed.'
                };
            } catch (err) {
                return {
                    success: false,
                    verified: false,
                    message: 'Unable to reach the server, so this could not be verified.'
                };
            }
        },

        async generateDynamicCv(payload) {
            try {
                const res = await fetch(`${API_BASE}/cv/generate`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload || {})
                });
                if (res.ok) return await res.json();
            } catch (e) {}
            const p = payload || {};
            const skills = Array.isArray(p.skills) ? p.skills : [];
            const completed = Array.isArray(p.completedCourses) ? p.completedCourses : [];
            return {
                success: true,
                poweredBy: 'structured-template',
                cv: {
                    fullName: p.name || 'Student Candidate',
                    faculty: p.faculty || 'Computing & AI',
                    track: p.track || 'ai-deeplearning',
                    summary: `${p.name || 'Student Candidate'} (${p.faculty || 'Computing & AI'}) — specializing in ${p.track || 'ai-deeplearning'} with skills in ${skills.join(', ') || 'foundational engineering'}${completed.length ? ` and ${completed.length} recorded course completion(s)` : ''}.`,
                    skills,
                    verifiedCourses: completed,
                    updatedAt: new Date().toISOString()
                }
            };
        }
    };

    window.HYT_API = ApiService;

})(window);
