/* HuntYourTrack · the dock's one destination list
   ---------------------------------------------------------------------------
   Every dock on the site is drawn from this file: the five public destinations a
   visitor sees signed out, and the dashboard destinations each role adds when a
   session is known. There used to be two lists in two systems - six entries
   hardcoded in js/mobile-nav.js for the public pages, and one items array per
   workspace page - which is why a signed-in reader on the catalog had a dock that
   knew nothing about their dashboard, and why dropping a destination meant editing
   a file per surface.

   The shape is the one the workspace pages already passed to the shared shell:
     { id, label, href?, group?, icon }
   id is a section on the role's own page, or a destination id for a public page.
   href is site-root relative ('pages/courses.html'); a role item without one is a
   section of that role's dashboard, and the renderer turns it into
   'pages/student.html#saved' when the reader is not on that page.

   Providers is deliberately absent from the public five: the owner asked for five
   destinations and pointed at the last one, which was Providers. The page and its
   top-bar link stay; only the dock entry is gone.
   =========================================================================== */
(function (window) {
    'use strict';

    var PUBLIC = [
        { id: 'home', label: 'Home', href: 'index.html', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-8 9 8v9a2 2 0 0 1-2 2h-4v-6H9v6H5a2 2 0 0 1-2-2z"/></svg>' },
        { id: 'courses', label: 'Courses', href: 'pages/courses.html', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>' },
        { id: 'internships', label: 'Internships', href: 'pages/internships.html', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12.5V17c0 1.7 2.7 3 6 3s6-1.3 6-3v-4.5"/></svg>' },
        { id: 'jobs', label: 'Jobs', href: 'pages/jobs.html', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="14" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/></svg>' },
        { id: 'roadmap', label: 'Roadmap', href: 'pages/roadmap.html', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>' }
    ];

    var ROLE_PAGE = {
        student: 'pages/student.html',
        employer: 'pages/employer.html',
        admin: 'pages/admin.html',
        provider: 'pages/provider.html'
    };

    var ROLES = {
        student:         [
        { id: 'overview', label: 'Overview', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>' },
        { id: 'for-you', label: 'For you', group: 'Discover', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2"/></svg>' },
        { id: 'saved', label: 'Saved', group: 'Discover', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg>' },
        { id: 'jobs', label: 'Jobs', group: 'Discover', href: 'jobs.html', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="7" width="18" height="14" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/></svg>' },
        { id: 'roadmap', label: 'My Roadmap', group: 'Progress', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 17l6-6 4 4 8-8"/><path d="M17 7h4v4"/></svg>' },
        { id: 'cv', label: 'CV & ATS', group: 'Progress', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg>' },
        { id: 'support', label: 'Support Chat', group: 'Account', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>' },
        { id: 'settings', label: 'Profile Settings', group: 'Account', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>' }
        ],
        employer:         [
        { id: 'overview', label: 'Hiring Overview', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>' },
        { id: 'postings', label: 'Manage Postings', group: 'Hiring', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/></svg>' },
        { id: 'jobs', label: 'Jobs', group: 'Hiring', href: 'jobs.html', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="7" width="18" height="14" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/></svg>' },
        { id: 'post', label: 'Publish Opportunity', group: 'Hiring', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14"/><path d="M5 12h14"/></svg>' },
        { id: 'applicants', label: 'Applicant Screening', group: 'Candidates', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>' },
        { id: 'approvals', label: 'Approvals', group: 'Candidates', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6L9 17l-5-5"/></svg>' },
        { id: 'messages', label: 'Messages', group: 'Account', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>' },
        { id: 'settings', label: 'Organization Settings', group: 'Account', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>' }
        ],
        /* A provider reads the catalog; its own page is the one destination it owns, and the
           renderer adds the slug from the session (see providerSlug() below) because the address
           of a provider page is not a constant. */
        provider:      [
        { id: 'my-page', label: 'My page', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/></svg>' }
        ],
        admin:         [
        { id: 'overview', label: 'Dashboard Overview', icon: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/></svg>' },
        { id: 'pipeline', label: 'Data Pipeline', group: 'Catalog', icon: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/></svg>' },
        { id: 'catalog', label: 'Catalog & Providers', group: 'Catalog', icon: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 2v6"/><path d="M15 2v6"/><path d="M6 8h12v3a6 6 0 0 1-12 0z"/><path d="M12 17v5"/></svg>' },
        { id: 'courses', label: 'Course records', group: 'Catalog', icon: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>' },
        { id: 'jobs', label: 'Jobs', group: 'Catalog', href: 'jobs.html', icon: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="7" width="18" height="14" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/></svg>' },
        { id: 'approvals', label: 'Post Approvals', group: 'Moderation', icon: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>' },
        { id: 'reports', label: 'Reported Courses', group: 'Moderation', icon: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>' },
        { id: 'users', label: 'Admin Team & Access', group: 'People & access', icon: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>' },
        { id: 'employees', label: 'Employees', group: 'People & access', icon: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>' },
        { id: 'provision', label: 'Provisioning', group: 'People & access', icon: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v4"/><path d="M12 18v4"/><path d="M4.9 4.9l2.8 2.8"/><path d="M16.3 16.3l2.8 2.8"/><path d="M2 12h4"/><path d="M18 12h4"/><path d="M4.9 19.1l2.8-2.8"/><path d="M16.3 7.7l2.8-2.8"/></svg>' },
        { id: 'messages', label: 'Support Messages', group: 'Account', icon: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>' },
        { id: 'settings', label: 'Admin Profile & Settings', group: 'Account', icon: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>' }
        ]
    };

    /* The role is read from the session the app already stores, and from nowhere else.
       Nothing here trusts a role for authorization - guard.js verifies the session
       against /auth/me on the pages that need it - this only decides which
       destinations a dock offers. An unknown or missing session returns '' and the
       dock stays public, which is the failure mode that matters: a signed-in reader
       whose role has not landed yet sees the five public destinations, never an
       empty bar. */
    function storedUser() {
        try {
            var raw = window.localStorage.getItem('hyt_session_user')
                || window.sessionStorage.getItem('hyt_session_user')
                || window.localStorage.getItem('hyt_mock_user')
                || window.localStorage.getItem('hyt_user');
            if (!raw) return null;
            var u = JSON.parse(raw);
            return u && typeof u === 'object' ? u : null;
        } catch (e) { return null; }
    }

    function role() {
        var u = storedUser();
        var r = u && u.role ? String(u.role).toLowerCase() : '';
        if (r === 'admin' || r === 'employer' || r === 'student' || r === 'provider') return r;
        /* a mock/demo session stores the role under user_type on some older records */
        var alt = u && (u.user_type || u.userType) ? String(u.user_type || u.userType).toLowerCase() : '';
        return (alt === 'admin' || alt === 'employer' || alt === 'student' || alt === 'provider') ? alt : '';
    }

    function hasToken() {
        try {
            return !!(window.localStorage.getItem('hyt_token') || window.sessionStorage.getItem('hyt_token'));
        } catch (e) { return false; }
    }

    function pageOf(r) { return ROLE_PAGE[r] || ''; }

    /* The tile is 54px wide, so a label that needs more than about nine characters
       ellipsises. The dock reads short and the sheet reads the destination's own name,
       the way the phone dock already did: a name that has to be cut is a name that
       failed, and "Profile Settings" becomes "Settings" rather than "Profile Se...". */
    var SHORT = {
        'Profile Settings': 'Settings',
        'CV & ATS': 'CV',
        'My Roadmap': 'Roadmap',
        'Support Chat': 'Support',
        'Dashboard Overview': 'Overview',
        'Hiring Overview': 'Overview',
        'Post an Opportunity': 'Post',
        'Platform Overview': 'Overview',
        'Provider Marks': 'Marks',
        'Data Pipeline': 'Pipeline',
        'Sync Health': 'Health',
        'Course Catalog': 'Catalog',
        'Approvals Queue': 'Approvals',
        'Applicant Review': 'Applicants',
        'Job Postings': 'Postings',
        'Admin Profile & Settings': 'Settings',
        'Admin Team & Access': 'Team',
        'Applicant Screening': 'Applicants',
        'Catalog & Providers': 'Catalog',
        'Manage Postings': 'Postings',
        'Organization Settings': 'Settings',
        'Post Approvals': 'Approvals',
        'Publish Opportunity': 'Publish',
        'Reported Courses': 'Reports',
        'Support Messages': 'Messages'
    };

    window.HYT_DOCK_MODEL = {
        shortOf: function (label) { return SHORT[label] || label; },
        public: PUBLIC,
        roles: ROLES,
        rolePage: ROLE_PAGE,
        items: function (r) { return ROLES[r] || []; },
        role: role,
        /* The provider a provider seat speaks for, from the same stored session role() reads. */
        providerSlug: function () {
            var u = storedUser();
            return (u && (u.providerSlug || u.provider_slug)) ? String(u.providerSlug || u.provider_slug) : '';
        },
        hasToken: hasToken,
        pageOf: pageOf,
        /* signed in with a recognised role: the only state in which the dock merges */
        signedIn: function () { return !!role(); }
    };
})(window);
