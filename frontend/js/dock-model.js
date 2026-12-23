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
        { id: 'internships', label: 'Internships', href: 'pages/internships.html', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10 12 3 2 10l10 7 10-7z"/><path d="M6 12.5V18.2c0 2.153 2.7 3.8 6 3.8s6-1.647 6-3.8v-5.7"/></svg>' },
        { id: 'jobs', label: 'Jobs', href: 'pages/jobs.html', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="14" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/></svg>' },
        { id: 'roadmap', label: 'Roadmap', href: 'pages/roadmap.html', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>' },
    ];

    var ROLE_PAGE = {
        student: 'pages/student.html',
        employer: 'pages/employer.html',
        admin: 'pages/admin.html',
        /* A provider seat has a page too, and it is the one page that seat owns: pages/provider.html
           draws that provider's own record and refuses a page that names a different one. Without
           this line a signed-in provider was given the five public destinations and no route to
           its own page, which is the report this fixes. */
        provider: 'pages/provider.html'
    };

    /* No role list carries a Jobs tile any more. Each of the three had one - `href:
       'pages/jobs.html'` - and it was the only entry in a role dock that left the workspace for a
       page the top bar already links, so the bar offered a second button to a place the reader
       could already see above it. Measured at 375 before this change: the employer sheet listed
       Jobs twice, once as its own row and once in the Site group.

       The bar no longer draws a Jobs tile for any role; the sheet still lists Jobs once, from the
       public list in the Site group, and the top bar keeps its link. The student list used to hide
       the public copy because it kept a tile of its own; that is why js/dock.js no longer filters
       the public copy for students. */
    var ROLES = {
        student:         [
        { id: 'overview', label: 'Overview', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>' },
        { id: 'for-you', label: 'My track', group: 'Discover', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2"/></svg>' },
        { id: 'saved', label: 'Saved', group: 'Discover', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg>' },
        { id: 'roadmap', label: 'My Roadmap', group: 'Progress', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 17l6-6 4 4 8-8"/><path d="M17 7h4v4"/></svg>' },
        /* Projects is a destination of its own, the same weight as the roadmap: a page item, not a
           section, because pressing it opens the list of every project file saved on the account. */
        { id: 'cv', label: 'CV & ATS', group: 'Progress', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg>' },
        { id: 'achievements', label: 'Achievements', group: 'Progress', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="9" r="6"/><path d="M8.6 14.6 7 22l5-3 5 3-1.6-7.4"/></svg>' },
        { id: 'support', label: 'Support Chat', group: 'Account', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>' },
        /* The student's own profile page has no tile here any more. It had one under Account, above
           the settings, because the page existed with nothing on the student side pointing at it.
           What that missed is that the settings section already carries it: the Profile tab's "Your
           public profile" card holds "Open my profile", which opens pages/profile.html, and the
           Settings destination below is how a reader gets to that card. Two dock entries for one
           page read as two pages, so the owner asked for the settings one and the dock tile is
           gone (js/dock.js draws the phone sheet and the rail from this list, so both lose it). */
        { id: 'settings', label: 'Profile Settings', group: 'Account', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>' }
        ],
        employer:         [
        { id: 'overview', label: 'Hiring Overview', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>' },
        { id: 'postings', label: 'Manage Postings', group: 'Hiring', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/></svg>' },
        { id: 'post', label: 'Publish Opportunity', group: 'Hiring', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14"/><path d="M5 12h14"/></svg>' },
        { id: 'applicants', label: 'Applicant Screening', group: 'Candidates', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>' },
        { id: 'approvals', label: 'Approvals', group: 'Candidates', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6L9 17l-5-5"/></svg>' },
        { id: 'messages', label: 'Messages', group: 'Account', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>' },
        /* The people on this account. A destination of its own because it answers a question none
           of the others do - who else works here, and what each of them may do. */
        { id: 'team', label: 'Team', group: 'Account', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>' },
        { id: 'settings', label: 'Organization Settings', group: 'Account', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>' }
        ],
        admin:         [
        /* The console's own dock, in the order its five groups read, and each destination carries
           the group it belongs to. The group names are the ones js/admin-groups.js draws its bars
           from - Platform, Pipeline, Content, People, Support, Account - because there used to be
           two taxonomies: the bar said a page was Platform while the dock filed the same page under
           Catalog, and a reader who learned one was told something different by the other. One
           list, one set of names, in the order the bars print them. */
        { id: 'overview', label: 'Dashboard Overview', icon: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/></svg>' },
        /* The chart board is a destination of its own. It used to sit inside the overview under
           the KPI row, and on a phone that was five screens of scrolling before a reader reached
           the two panels that say what needs doing. The figures stay on the overview; the
           charts - which are the same figures drawn - get their own page. */
        { id: 'charts', label: 'Charts', group: 'Platform', icon: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><rect x="7" y="12" width="3" height="6"/><rect x="12" y="8" width="3" height="10"/><rect x="17" y="5" width="3" height="13"/></svg>' },
        /* Every dependency, measured on each read: what the probe found, how long it took and
           when. Its own section because a reader checking whether the database is up should not
           have to scroll through the connector registry to find it. */
        { id: 'health', label: 'System Health', group: 'Platform', icon: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12h4l2 5 4-10 2 5h6"/></svg>' },
        /* The nightly run keeps its dock tile: it is the page an administrator opens to ask what
           happened last night. It is filed under its own group now, and the group's second page -
           the repository's own checks - is not a dock destination. Testing is a chip beside the
           pipeline in that section's bar (js/admin-groups.js), which is where the owner put it on
           23 December: a page that only reads what the run wrote does not need a route of its own
           two places away from the run. */
        { id: 'pipeline', label: 'Data Pipeline', group: 'Pipeline', icon: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/></svg>' },
        { id: 'catalog', label: 'Catalog & Providers', group: 'Content', icon: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 2v6"/><path d="M15 2v6"/><path d="M6 8h12v3a6 6 0 0 1-12 0z"/><path d="M12 17v5"/></svg>' },
        /* Course records used to be a destination of its own beside Catalog & Providers, and the
           two answered one question: which rows the catalogue holds. They are one page now, and
           its bar switches between the tables (frontend/pages/admin.html, setCatalogTable). The
           id stays reachable - ?table=courses and an old #courses link still land on the table -
           but the bar is the only navigation between them. */
        { id: 'reports', label: 'Reported Courses', group: 'Content', icon: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>' },
        /* Three destinations became one. Users, employees and provisioning all answer "who can
           act on this platform", and two of the three were mostly empty tables: one page with a
           strip of counts, then the team table, the employee directory and the form. */
        { id: 'people', label: 'People & Access', group: 'People', icon: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>' },
        { id: 'approvals', label: 'Post Approvals', group: 'People', icon: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>' },
        { id: 'messages', label: 'Support Messages', group: 'Support', icon: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>' },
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
        if (r === 'admin' || r === 'employer' || r === 'student') return r;
        /* a mock/demo session stores the role under user_type on some older records */
        var alt = u && (u.user_type || u.userType) ? String(u.user_type || u.userType).toLowerCase() : '';
        return (alt === 'admin' || alt === 'employer' || alt === 'student') ? alt : '';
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
        /* "My map" read like a map, and the dock carried a separate Roadmap tile beside this one,
           so the two read as one thing shortened two ways. It was then shortened to "Roadmap",
           which was worse in the one way that matters: the top bar's Roadmap opens
           pages/roadmap.html and this destination opens the student's own plan, so one word stood
           for two different pages on the surface a phone user actually presses. It keeps its own
           name now - the one the sheet prints - and the row may hold both, because they no longer
           share a word (js/dock.js keeps two tiles apart by name, not by destination). */
        /* "Course records" came out as "Course re...", which reads as text that did not fit. The
           console's own word for the section is Courses. */
        'Course records': 'Courses',
        'People & Access': 'People',
        'Support Chat': 'Support',
        /* The page is "Achievements & Certificates". Nine characters is the most a 54px tile
           holds, and "Achievements" came out as "Achievem...", which reads as text that did not
           fit rather than as a short name. "Certs" is the page's own word, shortened. */
        'Achievements': 'Certs',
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

    /* What leads a role's own dock on the role's page, in the order it leads. The row at 375
       holds five tiles, and the order a role's list happens to be written in is the order the
       sheet groups read in, not the order someone works in: an admin's moderation queue sat
       sixth, behind the console's plumbing, so approving a post was All, then the sheet, then a
       swipe, then the row. Naming the lead here puts it on the bar without touching the sheet. */
    var LEAD = {
        admin: ['overview', 'approvals']
    };

    window.HYT_DOCK_MODEL = {
        shortOf: function (label) { return SHORT[label] || label; },
        leadFor: function (r) { return (LEAD[r] || []).slice(); },
        /* The public destinations, with one rule: a visitor with no session is not offered
           Roadmap. It is a student's page now - opened signed out it leaves for the sign-in card -
           so a dock entry for it would send the visitor straight back to the page they came from,
           which is what the phone dock on the sign-in card was doing. The top-bar link stays where
           it is; only the dock's entry goes, the way the note at the top of this file describes.
           A session that has not landed yet still counts as no session, which is the safe side:
           the destination comes back as soon as the role does. */
        public: function () {
            return PUBLIC.filter(function (item) {
                return item.id !== 'roadmap' || !!role();
            });
        },
        roles: ROLES,
        rolePage: ROLE_PAGE,
        items: function (r) { return ROLES[r] || []; },
        role: role,
        hasToken: hasToken,
        pageOf: pageOf,
        /* signed in with a recognised role: the only state in which the dock merges */
        signedIn: function () { return !!role(); }
    };
})(window);
