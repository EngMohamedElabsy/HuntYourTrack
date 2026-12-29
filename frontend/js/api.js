/**
 * HuntYourTrack — Client API Layer (v2.1 Modular Architecture)
 * Provides unified interface for authentication, courses, roadmaps, opportunities, and CV keyword parsing.
 *
 * The account side of this file has no offline mode. Unless api-config.js turned the API on
 * (HYT_API_CONFIG.useServer, which needs ?api=... or a stored hytApiBase), signing in, creating
 * an account, reading the session, saving a profile and provisioning an admin all fail with the
 * one sentence in api-required.js. Nothing here mints a token the server never issued, and
 * nothing writes a local success.
 *
 * The catalog reads below (courses, opportunities) still fall back to the shipped JSON, and the
 * CV helpers (parseCvKeywords, generateDynamicCv) still work with no server: they are analysis on
 * this device, and they say so where the page shows their result.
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

    /* The one answer to "who is signed in" for this page, and the token it was asked with. */
    let _meCache = null;

    function setToken(token) {
        _meCache = null;
        try {
            window.sessionStorage.setItem(TOKEN_KEY, token);
            window.localStorage.setItem(TOKEN_KEY, token);
        } catch (err) {
            // Storage unavailable; the session remains memory-only.
        }
    }

    function clearToken() {
        _meCache = null;
        try {
            window.sessionStorage.removeItem(TOKEN_KEY);
            window.localStorage.removeItem(TOKEN_KEY);
        } catch (err) {
            // Nothing to clear when storage is unavailable.
        }
    }

    /* The stored token when the server would accept it, otherwise ''. "simulated-token-*" is the
       static build's client-side session and backend/middleware/auth.js refuses it by design, so
       sending it is worse than sending nothing: it looks like a session and answers 401. */
    function usableToken() {
        const token = getToken();
        if (!token) return '';
        return String(token).startsWith('simulated-token-') ? '' : token;
    }

    /* Ask the server for the session token behind this browser's cookie.
     *
     * The page gate serves a document on the session cookie, and the cookie carries the same token
     * the API wants in the Authorization header (backend/lib/session-cookie.js). The copy this
     * browser stores can be missing or stale - cleared storage, a simulated-token-* left by the
     * static build, a second tab that signed in - and then the page opens and every call answers
     * 401, which reads as "signed in, and told to sign in". GET /auth/session-token answers the one
     * question the page cannot answer for itself, and returns the token the cookie already holds.
     *
     * Resolves true when a token was stored, false when there is no live session behind the cookie.
     */
    async function reconcileSession() {
        if (demoOn()) return false;
        try {
            /* credentials: 'include' - the cookie is the whole point of this call, and a page
               served from another origin (a dev server, the static host) only sends it when the
               request asks for it. Same-origin deployments are unaffected: 'include' sends the
               same cookies 'same-origin' does. */
            const response = await fetch(`${API_BASE}/auth/session-token`, {
                headers: { Accept: 'application/json' },
                credentials: 'include'
            });
            if (!response.ok) return false;
            const data = await response.json().catch(() => null);
            if (!data || !data.token) return false;
            setToken(data.token);
            return true;
        } catch (err) {
            return false;
        }
    }

    /* The account object the pages draw from is part of the session, not a decoration: the pill,
       the menu and "signed in" all read it. A 401 used to clear the token and leave the object
       behind, so a removed or expired account kept being drawn as signed in on every page that
       does not ask the server (catalog-store's isAuthenticated took a cached user as a session).
       Both go together, under the names the top bar's menu and the guard's bounce clear. */
    const SESSION_USER_KEYS = ['hyt_mock_user', 'hyt_session_user', 'hyt_user'];

    function clearLocalSession() {
        clearToken();
        try {
            SESSION_USER_KEYS.forEach((key) => {
                window.sessionStorage.removeItem(key);
                window.localStorage.removeItem(key);
            });
        } catch (err) {
            // Storage unavailable: the token is gone, which is what authentication reads.
        }
    }

    function setSessionUser(user) {
        if (!user) return;
        /* A second person on the same browser, signed in without the first having signed out:
           the account that was here leaves nothing behind. Same identity, same session refresh,
           so this does nothing on the ordinary path. */
        const previous = getSessionUser();
        if (previous && identityTokens(previous).length
            && identityTokens(previous).join('|') !== identityTokens(user).join('|')) {
            purgeUserState(previous);
        }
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

    /* ── what this browser kept for one account ────────────────────────────────────────────────
       Signing out ends the session, and it has to end the account's own state with it. Until this
       existed it ended only the token and the account object: the roadmap plan and the track it
       remembered, the achievements mirror, the profile record with the links the student typed,
       the favourites, the enrolled list and the onboarding answers all stayed on the machine, so
       the next person to use the browser was reading them - and signing into the same demo seat,
       which is how a shared laptop is used, showed them the previous person's plan outright.

       The rule is the identity, not a list of names: a key that carries the account's uuid or
       email is that account's key, so every module that keys its state the way the roadmap, the
       achievements, the profile record, the favourites and the onboarding draft already do is
       covered by one rule, including modules written after this one. A key scoped to `guest`
       belongs to the browser rather than to a person and stays: a plan built before signing in is
       still there to be adopted afterwards. */
    const LEGACY_ACCOUNT_KEYS = [
        /* Names that hold one account's state without the account in them. Nothing writes them any
           more (catalog-store.js and messages.js now put the account in the name), but a browser
           that was used before this change still has them, and they are exactly the ones a second
           person would read. */
        'hyt_follows_v1',
        'hyt_notifications_v1',
        'hyt_follow_feed_v1',
        'hyt_notifications_read_v1',
        'hyt_threads_v1',
        /* Lists an older version kept under one name before the account's own list existed: the
           bookmark control's list (folded into the account's favourites), the course-page support
           chats (folded into the account's threads), the reports a person filed and an
           administrator's own action trail. Each has a server-side home, so removing them here
           costs the person nothing. */
        'hyt_saved_bookmarks',
        'hyt_support_chats_v1',
        'hyt_course_reports_v1',
        'hyt_admin_activity_v1'
    ];

    function isGuestScoped(key) {
        const name = String(key || '');
        return name.indexOf('::guest') !== -1 || /_guest$/.test(name);
    }

    function identityTokens(user) {
        const out = [];
        if (!user || typeof user !== 'object') return out;
        ['id', 'uuid', 'email'].forEach((field) => {
            const value = user[field];
            if (value) out.push(String(value).toLowerCase());
        });
        return out;
    }

    function purgeUserState(user) {
        const tokens = identityTokens(user);
        const removed = [];
        const stores = [];
        try { stores.push(window.localStorage); } catch (e) { /* no store */ }
        try { stores.push(window.sessionStorage); } catch (e) { /* no store */ }
        stores.forEach((store) => {
            if (!store) return;
            let keys = [];
            try {
                for (let i = 0; i < store.length; i += 1) keys.push(store.key(i));
            } catch (e) {
                return;
            }
            keys.forEach((key) => {
                if (!key || isGuestScoped(key)) return;
                const lower = String(key).toLowerCase();
                const owns = tokens.some((token) => token && lower.indexOf(token) !== -1);
                if (!owns) return;
                try { store.removeItem(key); removed.push(key); } catch (e) { /* nothing to remove */ }
            });
        });
        if (tokens.length) {
            LEGACY_ACCOUNT_KEYS.forEach((key) => {
                try {
                    if (window.localStorage.getItem(key) !== null) {
                        window.localStorage.removeItem(key);
                        removed.push(key);
                    }
                } catch (e) { /* no store */ }
            });
            /* One plan was kept under a single name with no account in it (hyt_roadmap_v1, the
               shape before the per-account one). Every page still adopts it when the reader has no
               plan of their own, so it is the one record a signed-out visitor could read that
               belonged to somebody else. */
            try {
                if (window.localStorage.getItem('hyt_roadmap_v1') !== null) {
                    window.localStorage.removeItem('hyt_roadmap_v1');
                    removed.push('hyt_roadmap_v1');
                }
            } catch (e) { /* no store */ }
        }
        return removed;
    }

    /* The demo session, when this page has no server and this browser can keep one. One
       question, asked in one place: local-api.js owns the answer (a page served by the app, or
       pointed at an API with ?api=, never reaches it, and neither does a browser whose storage
       is blocked). */
    function demoOn() {
        return !!(window.HYT_LOCAL_API && typeof window.HYT_LOCAL_API.active === 'function' && window.HYT_LOCAL_API.active());
    }

    async function apiRequest(path, options) {
        return apiRequestOnce(path, options, false);
    }

    async function apiRequestOnce(path, options, retried) {
        // One switch for the whole page: unless the page was pointed at a server
        // (HYT_API_CONFIG.useServer), no call leaves the browser, so a page can
        // never half-use a server that happens to answer on this origin. With no
        // server, the call is answered from this browser by local-api.js when the
        // demo session can run, and refused when it cannot (storage blocked).
        if (window.HYT_API_CONFIG && window.HYT_API_CONFIG.useServer === false && !demoOn()) {
            const off = new Error('This browser is not keeping a session, so nothing was sent or saved.');
            off.code = 'api-required';
            off.status = 0;
            throw off;
        }
        const config = options || {};
        const headers = { Accept: 'application/json' };
        /* A FormData body writes its own Content-Type, boundary and all: setting the header here
           would make the request unreadable to the route that parses it. */
        const hasForm = config.formData !== undefined;
        const hasBody = config.body !== undefined && !hasForm;

        if (hasBody) headers['Content-Type'] = 'application/json';
        if (config.auth) {
            /* A page the server's gate served was served on a session cookie. When the stored copy
               of the token is gone or unusable, take it back from the cookie before sending a
               request that would answer 401. */
            if (!usableToken()) await reconcileSession();
            const token = usableToken();
            if (token) headers.Authorization = `Bearer ${token}`;
        }

        let response;
        if (demoOn()) {
            response = await window.HYT_LOCAL_API.send(
                config.method || 'GET',
                path,
                hasBody ? JSON.stringify(config.body) : undefined
            );
        } else {
            try {
                response = await fetch(`${API_BASE}${path}`, {
                    method: config.method || 'GET',
                    headers,
                    body: hasForm ? config.formData : (hasBody ? JSON.stringify(config.body) : undefined)
                });
            } catch (err) {
                // The base is named because the two failures are different jobs for the reader:
                // a server that is down is a server to start, not a page to reload.
                const networkError = new Error('Unable to reach the server at ' + API_BASE + '. Please try again.');
                networkError.status = 0;
                throw networkError;
            }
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
            /* The stable code, and the one detail the server gives outside production (which of the
               two refusals this was). A caller that only wants the sentence still reads .message. */
            if (data && data.code) requestError.code = data.code;
            if (data && data.detail) requestError.detail = data.detail;
            if (response.status === 401 && config.auth) {
                /* One more try, with the token the cookie carries: the stored one can be stale
                   while the session behind it is alive. Only when that fails is the browser
                   actually signed out, and then it is told once, by the page that asked. */
                if (!retried && await reconcileSession()) return apiRequestOnce(path, options, true);
                clearLocalSession();
            }
            throw requestError;
        }

        return data;
    }

    /* One error for every surface that cannot run without the API. It carries the
       sentence the page shows, so the message never drifts from the rule. */
    function apiRequired(what) {
        const err = new Error(
            (window.HYT_API_REQUIRED && typeof window.HYT_API_REQUIRED.message === 'function')
                ? window.HYT_API_REQUIRED.message(what)
                : what + ' is not available here. Nothing was sent or saved.'
        );
        err.code = 'api-required';
        err.status = 0;
        return err;
    }

    function serverIsOff() {
        if (demoOn()) return false;
        if (window.HYT_API_REQUIRED && typeof window.HYT_API_REQUIRED.off === 'function') {
            return window.HYT_API_REQUIRED.off();
        }
        return !!(window.HYT_API_CONFIG && window.HYT_API_CONFIG.useServer === false);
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
        reconcileSession,

        /* One authenticated call, for a surface that needs an endpoint no named method covers
         * (the track cards' enrolment). It goes through apiRequest, so it carries the same token,
         * asks the cookie for one when storage has none, and retries once after a 401 exactly as
         * every other account call does. */
        async request(path, options = {}) {
            return apiRequest(path, Object.assign({}, options, { auth: true }));
        },

        /* The account object a write answered with, kept as this browser's session. Every write
         * that changes who the student is (the profile, the wizard's answers) comes back with the
         * server's own row; the surfaces that read the session - the roadmap's opening track, the
         * For you scorer - should read that row rather than the copy from before the write. */
        rememberUser(user) {
            if (!user) return null;
            setSessionUser(user);
            return user;
        },

        /**
         * Sign in and persist the server-issued or resilient local session
         * @param {string} email
         * @param {string} password
         * @returns {Promise<Object>} user (id, email, name, role)
         */
        async login(email, password) {
            if (serverIsOff()) throw apiRequired('Signing in');
            const cleanEmail = (email || '').trim().toLowerCase();
            const data = await apiRequest('/auth/login', {
                method: 'POST',
                body: { email: cleanEmail, password }
            });
            if (!data || !data.token || !data.user) {
                throw new Error('The server did not return a session. Please try again.');
            }
            setToken(data.token);
            setSessionUser(data.user);
            return data.user;
        },

        /**
         * Create an account and persist session
         * @param {Object} payload name, email, password, role, faculty, department
         * @returns {Promise<Object>} user (id, email, name, role)
         */
        async register(payload) {
            if (serverIsOff()) throw apiRequired('Creating an account');
            const cleanEmail = (payload.email || '').trim().toLowerCase();
            const data = await apiRequest('/auth/register', {
                method: 'POST',
                body: { ...payload, email: cleanEmail }
            });
            if (!data || !data.token || !data.user) {
                throw new Error('The server did not return a session. Please try again.');
            }
            setToken(data.token);
            setSessionUser(data.user);
            return data.user;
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

        /* One authenticated call for an endpoint that has no named method yet. It goes through the
           same apiRequest as everything else here, so the token, the 401 retry and the demo switch
           behave identically. A page that reached for fetch() itself would get none of that. */
        async request(path, options) {
            const config = options || {};
            return apiRequest(path, {
                method: config.method || 'GET',
                body: config.body,
                /* Authenticated by default. A page a stranger opens passes auth: false for the one
                   read that does not need a session, so it does not fire a token probe that answers
                   401 before the visitor has done anything. */
                auth: config.auth !== false
            });
        },

        /* One session question per page. guard.js, the store and the header all ask who is signed
           in, and each was a GET /auth/me: three on the console, on every load, for an answer that
           cannot change without the token changing. The promise is kept and handed to the next
           caller; setToken and clearToken drop it, so a sign-in or a sign-out is asked again. */
        me() {
            const token = getToken();
            if (_meCache && _meCache.token === token) return _meCache.promise;
            const promise = this._meUncached();
            _meCache = { token, promise };
            promise.catch(() => { if (_meCache && _meCache.promise === promise) _meCache = null; });
            return promise;
        },

        async _meUncached() {
            const token = getToken();
            // A token the server never issued is not a session: drop it instead of
            // reading a role out of it. The server issues JWTs, so anything that is not
            // three base64url parts was written by something else.
            if (token && !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) clearToken();
            if (!getToken()) {
                const authError = new Error('Authentication required.');
                authError.status = 401;
                throw authError;
            }
            const data = await apiRequest('/auth/me', { auth: true });
            if (!data || !data.user) {
                const authError = new Error('Authentication required.');
                authError.status = 401;
                throw authError;
            }
            setSessionUser(data.user);
            return data.user;
        },

        /**
         * Persist profile & avatar edits to Backend + permanent per-email localStorage store
         */
        async updateProfile(updates = {}) {
            if (serverIsOff()) throw apiRequired('Saving profile changes');
            const res = await apiRequest('/auth/profile', { method: 'PATCH', auth: true, body: updates });
            if (!res || !res.user) throw new Error('The server did not return the updated profile.');
            setSessionUser(res.user);
            return res.user;
        },

        /**
         * The CV a reader checked, saved with the account.
         * The file is read in the browser (js/cv-text.js) and the text, the score and the skills
         * are what the check is scored from; the file itself goes with them when the page still
         * has it, so the account holds the document that was checked and not only its name. Before
         * this existed a check lived in one page load: the dashboard's CV readiness card vanished
         * on a reload and the card asked for the same file again.
         */
        async saveCv(cv = {}, file = null) {
            if (serverIsOff()) throw apiRequired('Saving your CV');
            /* The file goes with the record when the page has it, and the server reads its own copy
               for the text: the account then holds the document that was checked, not its name. */
            let res;
            if (file && typeof FormData !== 'undefined') {
                const form = new FormData();
                form.append('file', file, file.name || 'cv');
                ['fileName', 'score', 'max', 'postings', 'gaps'].forEach((key) => {
                    if (cv[key] === undefined || cv[key] === null) return;
                    form.append(key, String(cv[key]));
                });
                if (Array.isArray(cv.skills)) form.append('skills', JSON.stringify(cv.skills));
                if (cv.text) form.append('text', String(cv.text));
                res = await apiRequest('/auth/cv', { method: 'PUT', auth: true, formData: form });
            } else {
                res = await apiRequest('/auth/cv', { method: 'PUT', auth: true, body: cv });
            }
            if (!res || !res.cv) throw new Error('The server did not return the saved CV.');
            return res.cv;
        },

        async getCv() {
            const res = await apiRequest('/auth/cv', { method: 'GET', auth: true });
            return (res && res.cv) || null;
        },

        /**
         * Deleting your own account. The confirmation is a typed word and the current password,
         * because this is the one action in the product that cannot be undone.
         */
        async deleteAccount({ confirm = '', password = '' } = {}) {
            if (serverIsOff()) throw apiRequired('Deleting your account');
            const res = await apiRequest('/auth/account', { method: 'DELETE', auth: true, body: { confirm, password } });
            if (!res || !res.deleted) throw new Error('The server did not confirm the deletion, so nothing was deleted.');
            return res;
        },

        /**
         * The devices this account is signed in on, one row per live session.
         */
        async sessions() {
            if (serverIsOff()) throw apiRequired('Showing your signed-in devices');
            const res = await apiRequest('/auth/sessions', { auth: true });
            return (res && res.sessions) || [];
        },

        /**
         * End another device's session on the server. Not this one: signing out ends this one.
         */
        async revokeSession(id) {
            if (serverIsOff()) throw apiRequired('Signing another device out');
            const res = await apiRequest('/auth/sessions/revoke', { method: 'POST', auth: true, body: { id } });
            if (!res || !res.revoked) throw new Error('The server did not confirm that sign-out.');
            return res.revoked;
        },

        /**
         * Change your own password. The current password is the proof; the new one is
         * refused by the server with the reason it was refused.
         */
        async changePassword(payload = {}) {
            if (serverIsOff()) throw apiRequired('Changing your password');
            const res = await apiRequest('/auth/password', { method: 'POST', auth: true, body: payload });
            if (!res || !res.changed) throw new Error('The server did not confirm the change.');
            return res;
        },

        /**
         * Ask for a reset link. The server answers the same way whether or not the address
         * has an account, so nothing here can be used to find out which addresses exist.
         */
        /**
         * Whether this build can send mail, for the sentence the sign-in card writes above its
         * address field. Null when the question cannot be asked or was not answered: the card's
         * own sentence is true of any build and stands when this returns nothing.
         */
        async mailStatus() {
            if (serverIsOff()) return null;
            try {
                const res = await apiRequest('/auth/mail-status', { method: 'GET' });
                return res && typeof res.configured === 'boolean' ? res : null;
            } catch (err) {
                return null;
            }
        },

        async requestPasswordReset(email) {
            if (serverIsOff()) throw apiRequired('Sending a reset link');
            const clean = String(email || '').trim().toLowerCase();
            const res = await apiRequest('/auth/forgot', { method: 'POST', body: { email: clean } });
            return res || { success: true };
        },

        /**
         * Spend a reset link: set the new password. The server refuses an expired or
         * already-used link and ends every session the account had.
         */
        async resetPassword(payload = {}) {
            if (serverIsOff()) throw apiRequired('Setting a new password');
            const res = await apiRequest('/auth/reset', {
                method: 'POST',
                body: { token: payload.token, newPassword: payload.newPassword }
            });
            if (!res || !res.reset) throw new Error('The server did not confirm the new password.');
            return res;
        },

        /**
         * Provision a new Admin account (strict RBAC: only existing Admins may call)
         */
        async provisionAdmin(payload = {}) {
            if (serverIsOff()) throw apiRequired('Provisioning an admin account');
            const cleanEmail = String(payload.email || '').trim().toLowerCase();
            if (!cleanEmail || !payload.name || !payload.password || payload.password.length < 8) {
                throw new Error('Valid name, email, and password (8+ characters) are required.');
            }
            /* The scopes are part of the request, not something the browser adds afterwards: an
               account the server was never told about cannot hold them. */
            const scopes = Array.isArray(payload.scopes) ? payload.scopes.slice() : [];
            const res = await apiRequest('/auth/admin/provision', {
                method: 'POST',
                auth: true,
                body: { name: payload.name.trim(), email: cleanEmail, password: payload.password, scopes }
            });
            if (res && res.user) return res.user;
            if (res && res.account) return res.account;
            throw new Error('The server did not return the new account.');
        },

        /**
         * Discard the session token; theme and language preferences are untouched
         */
        logout(options) {
            /* End it on the server first. Clearing local storage alone leaves the session
             * alive on the server until it expires, which is a sign-out that does not sign
             * anything out. keepalive keeps the request alive across the navigation that
             * every caller does immediately afterwards.
             *
             * `{ server: false }` is for the one caller whose session is already gone: deleting
             * an account destroys every session it had, so asking the server to end one of them
             * afterwards is a request that can only come back 401. The local half - purge this
             * browser's account state and drop the token - is still exactly what is needed. */
            const endOnServer = !(options && options.server === false);
            const token = getToken();
            if (endOnServer && token && demoOn()) {
                /* The demo's own session table has to forget this token too, or a token that was
                   signed out would still open /auth/me from this browser. */
                try {
                    window.HYT_LOCAL_API.send('POST', '/auth/logout');
                } catch (err) {
                    /* the local session is still cleared below */
                }
            } else if (endOnServer && token && !serverIsOff() && typeof API_BASE === 'string' && API_BASE) {
                try {
                    fetch(`${API_BASE}/auth/logout`, {
                        method: 'POST',
                        headers: { Authorization: `Bearer ${token}` },
                        keepalive: true
                    }).catch(() => {});
                } catch (err) {
                    /* the local session is still cleared below */
                }
            }
            /* The account's own state goes with the session: see purgeUserState above. Read the
               account before the token and the object are cleared, because it is what names the
               keys that have to go. */
            purgeUserState(getSessionUser());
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
            } catch (e) {
                /* The shipped catalogue below is the right answer for a site with no server, but a
                   server that refused this read is a different thing, and it used to look the same.
                   The fallback stays; the reason it was needed is written down. */
                console.warn('[hyt] the course list came from the shipped catalogue: /courses did not answer', e);
            }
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
            } catch (e) {
                console.warn('[hyt] the opportunities came from the shipped list: /opportunities did not answer', e);
            }
            const source = (window.DEFAULT_OPPORTUNITIES || []);
            const filtered = params.discipline && params.discipline !== 'all' ? source.filter(o => o.discipline === params.discipline) : source;
            const page = Math.max(1, Number(params.page) || 1);
            const limit = Math.max(1, Number(params.limit) || 20);
            const skip = (page - 1) * limit;
            const items = filtered.slice(skip, skip + limit);
            return { success: true, page, limit, total: filtered.length, totalPages: Math.max(1, Math.ceil(filtered.length / limit)), count: items.length, opportunities: items };
        },

        async getOpportunities(discipline) {
            /* One page of 100 was the whole answer for every caller, and the site has 309
               internships, so two thirds of them never reached a page that asked for all of them. */
            const all = [];
            let page = 1;
            let totalPages = 1;
            do {
                const data = await this.getOpportunitiesPaginated({ discipline, page, limit: 100 });
                const rows = (data && data.opportunities) || [];
                if (!rows.length) break;
                all.push(...rows);
                totalPages = (data && data.totalPages) || 1;
                page++;
            } while (page <= totalPages && page <= 50);
            return all;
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
                /* The local matcher is the answer offline. When there is a server and it failed,
                   that is worth a line: the score a student sees came from the smaller matcher. */
                console.warn('[hyt] CV keywords came from the local matcher: /cv/parse-keywords did not answer', e);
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
            } catch (e) {
                console.warn('[hyt] the CV was built locally: /cv/generate did not answer', e);
            }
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

    /* A token is not a session, and this page must not draw one as the other.
     *
     * On a host with no server, the demo store's session table is the only thing that says a
     * token opens anything. A token can outlive its row - the store is reset or rewritten, or a
     * sign-in's row is lost to a concurrent write - and every page went on drawing the cached
     * account object as "signed in" while every account call answered 401. The header said the
     * person was signed in, the save said "you are signed out", and a guarded page bounced them
     * to the sign-in form: the site asking a signed-in person to sign in. The two states are
     * reconciled here, once, before a bar is drawn, so the browser is either signed in or drawn
     * as signed out, never signed in to nothing. */
    function reconcileDemoSession() {
        try {
            if (!demoOn()) return;
            const token = getToken();
            if (!token) return;
            const api = window.HYT_LOCAL_API;
            if (!api || typeof api.sessionLive !== 'function') return;
            if (api.sessionLive(token)) return;
            clearLocalSession();
        } catch (err) {
            /* storage unavailable: there is no session to reconcile */
        }
    }
    reconcileDemoSession();

    // merge rather than replace: api-config.js put use/off/current on this namespace, and a
    // plain assignment here took them away on every page that loads this file (docs/run-locally.md
    // told people to call HYT_API.use, which then did not exist).
    /* The purge is also reachable on its own, so a page that ends a session by another route
       (the demo's own sign-out, a 401 handler) can end the account's state the same way. */
    /* One way to name a key that belongs to an account: the account's email (lowercased, and safe
       to put in a key) or `guest` when nobody is signed in. Modules that keep state per account use
       this, so the name carries the owner and purgeUserState above can find it without a list. */
    function scopedKey(base) {
        const user = getSessionUser();
        const email = user && user.email ? String(user.email).toLowerCase().replace(/[^a-z0-9@._-]/g, '') : '';
        return String(base) + '_' + (email || 'guest');
    }

    window.HYT_USER_STATE = { purge: purgeUserState, identity: identityTokens, scopedKey: scopedKey };

    window.HYT_API = Object.assign(window.HYT_API || {}, ApiService);

})(window);
