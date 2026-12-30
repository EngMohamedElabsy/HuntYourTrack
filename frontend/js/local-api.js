/* The demo session: a real sign-in, real saves and real applications, kept in this browser.
 *
 * api-config.js is the one switch, and this file sits behind it. When a page is served by the
 * app itself, or pointed at an API with ?api=, HYT_API_CONFIG.useServer is true and nothing
 * here runs: every call goes over the network exactly as it did before this file existed. When
 * the page is the static build (github.io, a plain file server, file://), there is no server
 * on that origin, so the two places that talk to the API hand the call to send() below instead
 * of refusing it: apiRequest in api.js and request in server-mode.js.
 *
 * What this is: a demonstration account that lives in localStorage under one key of its own,
 * so a visitor can sign up, save a course, apply to an internship and still see all of it after
 * a reload. What this is not: a server. Nothing leaves the browser, no account follows anyone
 * to another device, and the password is checked here, in this browser, by this file.
 *
 * The endpoints are the ones the pages already call, with the shapes the pages already read:
 *
 *   POST   /auth/register            -> { success, token, user }
 *   POST   /auth/login               -> { success, token, user }
 *   GET    /auth/me                  -> { success, user }
 *   POST   /auth/logout              -> { success, loggedOut }
 *   PATCH  /auth/profile             -> { success, user }
 *   PUT    /auth/onboarding          -> { success, onboarding, user }
 *   GET    /auth/sessions            -> { success, sessions: [{ id, current, label, signedInAt }] }
 *   POST   /auth/sessions/revoke     -> { success, revoked }
 *   POST   /auth/password            -> { success, changed }
 *   GET    /saves[?type=]            -> { success, count, saved: [...] }
 *   POST   /saves                    -> { success, saved }
 *   DELETE /saves/:id                -> { success, deleted }
 *   GET    /applications             -> { success, count, applications: [...] }
 *   POST   /applications             -> { success, application }
 *   GET    /health                   -> { success, mode: 'demo' }
 *
 * Everything else answers 501 with one plain sentence. The demo is a sign-in, a saved list and
 * an application list; a page that asks for more than that is told so in words it can show,
 * rather than being handed a red wall or a silent failure.
 *
 * The exception is the set the console and the account pages cannot work without, answered
 * further down from this browser's own store or from a file this build ships:
 *
 *   GET    /admin/users             -> the accounts this browser holds, in the server's shape
 *   GET    /admin/stats             -> counts.json's catalogue figures + this browser's own
 *   GET    /admin/providers         -> the shipped registry, paged, with no invented status
 *   GET    /admin/reports, /reports -> the reports filed on this build
 *   POST   /reports                 -> files one, so the moderation queue has something to read
 *   PATCH  /reports/:id             -> the decision on one, in the server's own status words
 *   GET    /threads                 -> an empty list and the sentence that says why
 *   GET/POST/DELETE /achievements    -> the account's own records, kept where its saves are
 */
(function (window) {
  'use strict';

  /* One key for the whole demo, so it cannot collide with the keys the site already keeps:
     hyt_theme, hyt_lang, the view-mode key, the demo personas and hyt_token. */
  var KEY = 'hyt_demo_v1';
  var VERSION = 1;
  var MAX_SESSIONS = 20;
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  /* ── storage ────────────────────────────────────────────────────────────── */

  function storage() {
    try {
      return window.localStorage || null;
    } catch (err) {
      return null;
    }
  }

  /* The demo needs somewhere to keep the account. A browser with storage blocked cannot keep
     one, and saying so is better than a session that evaporates on the next click: active()
     returns false and every surface falls back to what it does today. */
  function storageWorks() {
    var store = storage();
    if (!store) return false;
    try {
      var probe = '__hyt_demo_probe__';
      store.setItem(probe, '1');
      store.removeItem(probe);
      return true;
    } catch (err) {
      return false;
    }
  }

  function blank() {
    return {
      version: VERSION,
      users: [],
      sessions: [],
      saves: [],
      applications: [],
      follows: [],
      roadmaps: [],
      postings: [],
      reports: [],
      achievements: [],
      courseVisibility: {},
      providerStatus: {},
      seq: { user: 0, save: 0, application: 0, follow: 0, posting: 0, report: 0, achievement: 0 }
    };
  }

  function looksRight(doc) {
    return !!(doc
      && typeof doc === 'object'
      && doc.version === VERSION
      && Array.isArray(doc.users)
      && Array.isArray(doc.sessions)
      && Array.isArray(doc.saves)
      && Array.isArray(doc.applications)
      && doc.seq && typeof doc.seq === 'object');
  }

  /* A value that is missing, half written, from another version, or edited by hand is not
     worth a thrown exception in the middle of a sign-in. It starts clean instead: the visitor
     gets an empty demo, not a page that cannot load. */
  function read() {
    var store = storage();
    if (!store) return blank();
    var raw = null;
    try {
      raw = store.getItem(KEY);
    } catch (err) {
      return blank();
    }
    if (!raw) return blank();
    var parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      return blank();
    }
    if (!looksRight(parsed)) return blank();
    /* A document written by an older build of this file is not corrupt: it simply has fewer
       lists. They are added empty rather than throwing the account away. */
    ['follows', 'roadmaps', 'postings', 'reports', 'achievements'].forEach(function (key) {
      if (!Array.isArray(parsed[key])) parsed[key] = [];
    });
    if (!parsed.seq || typeof parsed.seq !== 'object') parsed.seq = { user: 0, save: 0, application: 0, follow: 0, posting: 0, report: 0, achievement: 0 };
    parsed.users = parsed.users.filter(function (u) {
      return u && typeof u.email === 'string' && typeof u.hash === 'string' && typeof u.id === 'string';
    });
    parsed.sessions = parsed.sessions.filter(function (s) {
      return s && typeof s.token === 'string' && typeof s.userId === 'string';
    });
    return parsed;
  }

  function write(doc) {
    var store = storage();
    if (!store) return false;
    try {
      store.setItem(KEY, JSON.stringify(doc));
      return true;
    } catch (err) {
      /* Quota or a blocked write: the in-memory answer for this call is still returned, and
         the next page load will not have it. Nothing claims it was saved. */
      return false;
    }
  }

  function nextId(doc, kind) {
    doc.seq[kind] = (doc.seq[kind] || 0) + 1;
    return doc.seq[kind];
  }

  /* ── passwords and tokens ───────────────────────────────────────────────── */

  function randomHex(bytes) {
    var out = '';
    var i;
    var buf = new Uint8Array(bytes);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(buf);
      for (i = 0; i < buf.length; i++) out += ('0' + buf[i].toString(16)).slice(-2);
      return out;
    }
    for (i = 0; i < bytes; i++) out += ('0' + Math.floor(Math.random() * 256).toString(16)).slice(-2);
    return out;
  }

  /* A salted hash, so the password is not sitting in localStorage as typed. SHA-256 is not
     bcrypt and this is not a security boundary - there is no server, and anyone who can run a
     script on this origin can read the browser's storage anyway - but a demo should not store
     a password in the clear, and a hash costs nothing. */
  function hashPassword(password, salt) {
    var input = String(salt) + ':' + String(password);
    var subtle = window.crypto && window.crypto.subtle;
    if (subtle && typeof TextEncoder === 'function') {
      var bytes = new TextEncoder().encode(input);
      return subtle.digest('SHA-256', bytes).then(function (buf) {
        var view = new Uint8Array(buf);
        var out = '';
        for (var i = 0; i < view.length; i++) out += ('0' + view[i].toString(16)).slice(-2);
        return out;
      }).catch(function () {
        return weakHash(input);
      });
    }
    /* A page on a plain-http origin that is not localhost has no SubtleCrypto. */
    return Promise.resolve(weakHash(input));
  }

  function weakHash(text) {
    var h1 = 0x811c9dc5;
    var h2 = 0x01000193;
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i);
      h1 = (h1 ^ c) * 16777619 >>> 0;
      h2 = (h2 + c * 31 + (h2 << 5)) >>> 0;
    }
    return 'w' + h1.toString(16) + h2.toString(16);
  }

  function b64url(value) {
    var json = JSON.stringify(value);
    var b64 = window.btoa(unescape(encodeURIComponent(json)));
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  /* A token shaped like the ones the server issues, because api.js refuses anything that is
     not three parts: a token the server never issued is not a session, and that rule is right.
     This one is a session - of this browser. Its third part is random, and only the table in
     localStorage behind it decides what it opens. */
  function mintToken(user) {
    return b64url({ alg: 'none', typ: 'JWT', demo: true })
      + '.' + b64url({ sub: user.id, email: user.email, iat: Date.now() })
      + '.' + randomHex(16);
  }

  /* ── the account ────────────────────────────────────────────────────────── */

  /* The wizard's three answers, read off the demo user in the same shape the server answers
     with ({ path, careerTrack, skills } or null), so the settings block reads one field whether
     the page is talking to the API or to this browser. */
  function onboardingOf(user) {
    if (!user || !user.onboarding_path) return null;
    return {
      path: String(user.onboarding_path),
      careerTrack: user.career_track ? String(user.career_track) : '',
      skills: Array.isArray(user.detected_skills_json) ? user.detected_skills_json.map(String) : []
    };
  }

  function publicUser(user) {
    return {
      id: user.id,
      numericId: user.numericId,
      email: user.email,
      name: user.name,
      role: user.role,
      /* The provider an account is bound to, named the way the server names it. A page reads the
         session's binding, never a slug from the address. */
      providerSlug: user.providerSlug || null,
      faculty: user.faculty || null,
      department: user.department || null,
      country: user.country || null,
      bio: user.bio || null,
      avatarUrl: user.avatarUrl || null,
      emailVerified: false,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt || null,
      status: 'active',
      /* The scopes the account holds, not an empty list: the demo administrator is created with
         the console's seven, and reporting none of them hid every section behind a permission
         check the account already passed. */
      scopes: Array.isArray(user.scopes) ? user.scopes.slice() : [],
      onboarding: onboardingOf(user)
    };
  }

  function userFor(doc, token) {
    if (!token) return null;
    var session = null;
    for (var i = 0; i < doc.sessions.length; i++) {
      if (doc.sessions[i].token === token) { session = doc.sessions[i]; break; }
    }
    if (!session) return null;
    for (var j = 0; j < doc.users.length; j++) {
      if (doc.users[j].id === session.userId) return doc.users[j];
    }
    return null;
  }

  /* Is this token a session in the store right now? A page that draws "signed in" and a call
     that acts on the account both need the same answer, and only the session table has it. */
  function sessionLive(token) {
    if (!token) return false;
    var doc = read();
    for (var i = 0; i < doc.sessions.length; i++) {
      if (doc.sessions[i].token === token) return true;
    }
    return false;
  }

  function deviceLabel() {
    var ua = String(window.navigator && window.navigator.userAgent || '');
    var browser = /Edg\//.test(ua) ? 'Edge'
      : /OPR\//.test(ua) ? 'Opera'
      : /Firefox\//.test(ua) ? 'Firefox'
      : /Chrome\//.test(ua) ? 'Chrome'
      : /Safari\//.test(ua) ? 'Safari'
      : 'Unknown browser';
    var platform = /Windows NT/.test(ua) ? 'Windows'
      : /Android/.test(ua) ? 'Android'
      : /iPhone|iPad|iPod/.test(ua) ? 'iOS'
      : /Mac OS X/.test(ua) ? 'macOS'
      : /Linux/.test(ua) ? 'Linux'
      : 'this device';
    return browser + ' on ' + platform;
  }

  /* ── answers ────────────────────────────────────────────────────────────── */

  function reply(status, payload) {
    var text = payload === undefined ? '' : JSON.stringify(payload);
    var make = function () {
      return {
        ok: status >= 200 && status < 300,
        status: status,
        statusText: String(status),
        headers: {
          get: function (name) {
            return String(name || '').toLowerCase() === 'content-type' ? 'application/json' : null;
          }
        },
        text: function () { return Promise.resolve(text); },
        json: function () { return Promise.resolve(payload === undefined ? null : payload); },
        clone: function () { return make(); }
      };
    };
    return make();
  }

  function fail(status, message) {
    return reply(status, { success: false, error: message });
  }

  /* One sentence, and it names the thing rather than the missing machinery: no endpoint, no
     status code, and nothing that tells a visitor to run a server they cannot run. */
  var NOT_IN_DEMO = ' Nothing left this browser.';

  function notInDemo(what) {
    return fail(501, String(what || 'That') + ' is not available here.' + NOT_IN_DEMO);
  }

  /* The title of a saved item, for the list the dashboard draws. The catalogue is the shipped
     data on this page, so the name comes from it rather than from a guess. */
  function catalogTitle(type, id) {
    try {
      var key = String(id);
      if (type === 'course' && window.HYT_CATALOG && typeof window.HYT_CATALOG.getAllCourses === 'function') {
        var courses = window.HYT_CATALOG.getAllCourses() || [];
        for (var i = 0; i < courses.length; i++) if (String(courses[i].id) === key) return courses[i].title || null;
      }
      if (type !== 'course') {
        var opps = [];
        if (window.HYT_CATALOG && typeof window.HYT_CATALOG.getAllOpportunities === 'function') {
          opps = window.HYT_CATALOG.getAllOpportunities() || [];
        } else if (typeof window.DEFAULT_OPPORTUNITIES !== 'undefined' && Array.isArray(window.DEFAULT_OPPORTUNITIES)) {
          opps = window.DEFAULT_OPPORTUNITIES;
        }
        for (var j = 0; j < opps.length; j++) {
          if (String(opps[j].id) === key) return opps[j].titleEn || opps[j].title || null;
        }
      }
    } catch (err) {
      /* no catalogue on this page: the row keeps its id and the list says "Opportunity" */
    }
    return null;
  }

  function saveRow(doc, row) {
    var out = {
      id: row.id,
      item_type: row.itemType,
      note: row.note || null,
      created_at: row.createdAt
    };
    if (row.itemType === 'course') {
      out.course_external = row.externalId;
      out.course_title = catalogTitle('course', row.externalId);
    } else if (row.itemType === 'internship') {
      out.internship_external = row.externalId;
      out.internship_title = catalogTitle('internship', row.externalId);
    } else if (row.itemType === 'job') {
      out.job_external = row.externalId;
      out.job_title = row.label || catalogTitle('job', row.externalId);
    } else {
      out.provider_name = row.label || row.externalId;
      out.provider_slug = row.externalId;
    }
    return out;
  }

  function applicationRow(doc, row) {
    var out = {
      id: row.id,
      target_type: row.targetType,
      status: row.status || 'submitted',
      cover_note: row.coverNote || null,
      submitted_at: row.createdAt
    };
    var title = row.title || catalogTitle(row.targetType, row.externalId);
    if (row.targetType === 'course') {
      out.course_external = row.externalId;
      out.course_title = title;
    } else if (row.targetType === 'internship') {
      out.internship_external = row.externalId;
      out.internship_title = title;
    } else if (row.targetType === 'job') {
      out.job_external = row.externalId;
      out.job_title = title;
    }
    return out;
  }

  /* ── routes ─────────────────────────────────────────────────────────────── */

  function register(body) {
    var doc = read();
    var email = String(body.email || '').trim().toLowerCase();
    var password = String(body.password || '');
    var name = String(body.name || body.fullName || '').trim();
    /* The role, refused the way both real backends refuse it (backend/lite/routes.js POST
       /auth/register): an administrator is a 403 on authorization, a role the product does not
       have is a 400, and only an omitted role means student. This used to coerce anything
       unknown to student, so the demo answered 201 with an account nobody asked for - the same
       lie the server refuses to tell, in the one mode a visitor on the deployed link talks to. */
    var askedRole = String(body.role === undefined || body.role === null ? '' : body.role).trim().toLowerCase();
    if (askedRole === 'admin') {
      return Promise.resolve(fail(403, 'Admin accounts can only be provisioned by an existing admin.'));
    }
    /* A provider seat is a claim about a company, so the demo refuses a self-registered one
       exactly as both backends do: the seat is provisioned, with the provider bound to it by an
       administrator. This file does answer that seat once it exists - see the provider section
       below, which serves /provider/me and /provider/courses from the data this build ships. */
    if (askedRole === 'provider') {
      return Promise.resolve(fail(403, 'Provider accounts can only be provisioned by an existing admin.'));
    }
    if (askedRole && askedRole !== 'student' && askedRole !== 'employer') {
      return Promise.resolve(fail(400, 'Invalid role specified.'));
    }
    var role = askedRole === 'employer' ? 'employer' : 'student';

    if (!EMAIL_RE.test(email)) return Promise.resolve(fail(400, 'A valid email address is required.'));
    if (password.length < 8) return Promise.resolve(fail(400, 'Password must be at least 8 characters.'));
    if (!name) return Promise.resolve(fail(400, 'Your name is required.'));
    if (name.length > 120) return Promise.resolve(fail(400, 'Name must be 120 characters or fewer.'));
    /* The published demo addresses are not registrable: an account registered at one of them with
       a chosen password is exactly how the published table stops being true. */
    if (demoAccount(email)) {
      return Promise.resolve(fail(409, 'That address is one of this site\'s demo accounts. '
        + 'Sign in with the published demo password instead of registering it.'));
    }
    for (var i = 0; i < doc.users.length; i++) {
      if (doc.users[i].email === email) return Promise.resolve(fail(409, 'An account with this email already exists.'));
    }

    var salt = randomHex(12);
    return hashPassword(password, salt).then(function (hash) {
      /* Fresh read after the await, for the reason login gives: this store is shared by every
         tab of this browser, and a document read before the hash ran is stale by the time it is
         written back. A second registration of the same address that landed meanwhile is refused
         here rather than silently overwritten. */
      var fresh = read();
      for (var j = 0; j < fresh.users.length; j++) {
        if (fresh.users[j].email === email) return fail(409, 'An account with this email already exists.');
      }
      var user = {
        id: 'demo-user-' + randomHex(6),
        numericId: nextId(fresh, 'user'),
        email: email,
        name: name,
        role: role,
        faculty: body.faculty || null,
        department: body.department || null,
        country: body.country || null,
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
        salt: salt,
        hash: hash
      };
      fresh.users.push(user);
      var token = mintToken(user);
      fresh.sessions.unshift({ token: token, userId: user.id, createdAt: user.createdAt, label: deviceLabel() });
      fresh.sessions = fresh.sessions.slice(0, MAX_SESSIONS);
      write(fresh);
      return reply(201, { success: true, token: token, user: publicUser(user) });
    });
  }

  /* ── the demo accounts ────────────────────────────────────────────────────
   *
   * README publishes two accounts and their password. On this host nothing created them, so a
   * visitor who copied that table got "Invalid email or password." on the live site while the same
   * pair answered 200 on a server: the credentials were right and the accounts were absent. They
   * are seeded here lazily, on the first sign-in attempt with a published address, with the
   * published password, so the table is true wherever it is read. Each carries demo: true, so a
   * fixture is never mistaken for somebody's registration.
   *
   * The administrator is the exception, and it is the rule the README states: an administrator is
   * never seeded with a password that lives in this repository, and never appears because someone
   * typed an address into a form. It is created only when a person asks for it, with the control
   * on the sign-in page, which says what it will create.
   */
  var DEMO_PASSWORD = 'HuntYourTrack2026!';
  var DEMO_ADMIN_PASSWORD = 'DemoAdmin2026!';
  var DEMO_ACCOUNTS = [
    { email: 'student@huntyourtrack.local', name: 'Demo Student', role: 'student',
      faculty: 'computers-ai', department: 'Computer Science', country: 'Egypt' },
    { email: 'employer@huntyourtrack.local', name: 'Nadia Fahmy', role: 'employer',
      faculty: 'computers-ai', department: 'Talent Acquisition', country: 'Egypt' },
    /* A provider seat, provisioned with the binding an administrator sets on a server: the account
       carries the slug of the provider it reads, and that binding - not the address - decides what
       the page shows. Coursera because it is the provider the directory names first and a reader
       recognises it; its 337 course ids ship in data/provider-courses.json. */
    { email: 'provider@huntyourtrack.local', name: 'Laila Mansour', role: 'provider',
      providerSlug: 'coursera', country: 'United States' },
    { email: 'admin@demo.huntyourtrack.local', name: 'Demo Admin', role: 'admin', asksFirst: true,
      scopes: ['approve_posts', 'moderate_reports', 'answer_support', 'manage_users',
               'manage_catalogue', 'view_numbers', 'manage_settings'] }
  ];

  function demoAccount(email) {
    for (var i = 0; i < DEMO_ACCOUNTS.length; i++) {
      if (DEMO_ACCOUNTS[i].email === email) return DEMO_ACCOUNTS[i];
    }
    return null;
  }

  function seedDemoAccount(doc, spec) {
    var salt = randomHex(12);
    var password = spec.role === 'admin' ? DEMO_ADMIN_PASSWORD : DEMO_PASSWORD;
    return hashPassword(password, salt).then(function (hash) {
      var user = {
        id: 'demo-user-' + randomHex(6),
        numericId: nextId(doc, 'user'),
        email: spec.email,
        name: spec.name,
        role: spec.role,
        demo: true,
        faculty: spec.faculty || null,
        department: spec.department || null,
        country: spec.country || null,
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
        salt: salt,
        hash: hash
      };
      if (spec.scopes) user.scopes = spec.scopes.slice();
      if (spec.providerSlug) user.providerSlug = String(spec.providerSlug);
      doc.users.push(user);
      write(doc);
      return user;
    });
  }

  /* What the control on the sign-in page calls. Idempotent: asking twice creates nothing the
     second time and answers with the same address, so a double submit cannot make two
     administrators. It exists so the approval queue can answer at all on a host with no server. */
  function createDemoAdmin() {
    var doc = read();
    var spec = demoAccount('admin@demo.huntyourtrack.local');
    for (var i = 0; i < doc.users.length; i++) {
      if (doc.users[i].email === spec.email) {
        return Promise.resolve(reply(200, { success: true, created: false, email: spec.email,
          password: DEMO_ADMIN_PASSWORD, scopes: (spec.scopes || []).slice() }));
      }
    }
    return seedDemoAccount(doc, spec).then(function () {
      return reply(201, { success: true, created: true, email: spec.email,
        password: DEMO_ADMIN_PASSWORD, scopes: (spec.scopes || []).slice() });
    });
  }

  function login(body) {
    var doc = read();
    var email = String(body.email || '').trim().toLowerCase();
    var password = String(body.password || '');
    if (!email || !password) return Promise.resolve(fail(400, 'Email and password are required.'));
    var user = null;
    for (var i = 0; i < doc.users.length; i++) {
      if (doc.users[i].email === email) { user = doc.users[i]; break; }
    }
    var spec = demoAccount(email);
    if (!user && spec && !spec.asksFirst) {
      return seedDemoAccount(doc, spec).then(function () { return login(body); });
    }
    if (!user && spec && spec.asksFirst) {
      return Promise.resolve(fail(401, 'The demo administrator has not been created in this browser. '
        + 'Use "Create the demo administrator" on this page, then sign in with the password it shows.'));
    }
    if (!user) return Promise.resolve(fail(401, 'Email or password is not correct.'));
    /* A browser that registered one of the published addresses before this existed keeps the
       password its owner chose. Say that, instead of silently resetting a password someone set. */
    if (spec && user.demo !== true) {
      return Promise.resolve(fail(409, 'This browser already has an account at ' + spec.email
        + ' that was registered here, so the demo password does not open it. Clear this site\'s data to get the demo account back.'));
    }
    return hashPassword(password, user.salt).then(function (hash) {
      if (hash !== user.hash) return fail(401, 'Email or password is not correct.');
      /* The hash is computed asynchronously, and this browser is one store with several writers:
         another tab, or another call on this page, can have written it while the hash ran. The
         document read before the await is stale by now, and writing it back put that older
         sessions list over the newer one - dropping a session minted a moment earlier. That is
         how a signed-in person ends up holding a token this store no longer knows: the header
         says signed in, and every account call answers 401. So the write is built on a fresh
         read, and only the row this call owns is changed. */
      var fresh = read();
      var mine = null;
      for (var k = 0; k < fresh.users.length; k++) {
        if (fresh.users[k].id === user.id) { mine = fresh.users[k]; break; }
      }
      if (!mine) return fail(401, 'Email or password is not correct.');
      mine.lastLoginAt = new Date().toISOString();
      var token = mintToken(mine);
      fresh.sessions.unshift({ token: token, userId: mine.id, createdAt: mine.lastLoginAt, label: deviceLabel() });
      fresh.sessions = fresh.sessions.slice(0, MAX_SESSIONS);
      write(fresh);
      return reply(200, { success: true, token: token, user: publicUser(mine) });
    });
  }

  function profilePatch(body, token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    /* A name made of spaces is not a name. The API router and the lite router both refuse this
       with this sentence; the demo skipped the field and answered 200, so the settings form said
       it had saved a name it had not saved, and the account kept the old one. The same request
       cannot mean "refused" on the server and "saved" here. Refused before anything is written,
       so a save that trips the name does not half-apply the other fields either. `fullName` is the
       API's other spelling of the same column and used to be dropped here without a word. */
    if (body && Object.prototype.hasOwnProperty.call(body, 'fullName') && !Object.prototype.hasOwnProperty.call(body, 'name')) {
      body.name = body.fullName;
    }
    if (body && Object.prototype.hasOwnProperty.call(body, 'name')) {
      var askedName = body.name;
      if (askedName === null || typeof askedName !== 'string') return fail(400, 'name must be text.');
      if (!askedName.trim()) return fail(400, 'A name is required: it cannot be blank or only spaces.');
      body.name = askedName.trim();
    }
    ['name', 'faculty', 'department', 'bio', 'avatarUrl', 'country'].forEach(function (field) {
      if (body && Object.prototype.hasOwnProperty.call(body, field)) {
        var value = body[field];
        user[field] = value === '' ? null : value;
      }
    });
    write(doc);
    return reply(200, { success: true, user: publicUser(user) });
  }

  /* The CV a reader checked, kept on the demo account in this browser.
   *
   * The same route the lite and API builds answer, with the same rules and the same sentences, so
   * the demo cannot say "saved" where a server would refuse. A check used to live in one page
   * load: the dashboard's CV readiness card vanished on a reload and the card asked for the same
   * file again. The text is kept because a score with no CV behind it cannot be re-scored or shown
   * again; no page is sent the text, only the figure it draws. */
  var CV_MAX_TEXT = 200000;
  var CV_MAX_SKILLS = 80;

  function publicCv(user) {
    var cv = user && user.cv;
    if (!cv || !cv.text) return null;
    /* The shape the two servers answer, field for field. This build keeps the text and nothing
       else: there is no account here to hold a document, so `file` is null and the pages draw the
       record without offering a link that would not open. */
    return {
      fileName: cv.fileName || '',
      score: cv.score === undefined ? null : cv.score,
      max: cv.max === undefined ? null : cv.max,
      skills: Array.isArray(cv.skills) ? cv.skills : [],
      postings: cv.postings === undefined ? 0 : cv.postings,
      gaps: cv.gaps === undefined ? null : cv.gaps,
      checkedAt: cv.checkedAt || null,
      characters: String(cv.text || '').length,
      track: cv.track && cv.track.id ? cv.track : null,
      file: null,
      atsScore: cv.score === undefined ? null : cv.score,
      profileUpdatedAt: cv.checkedAt || null,
    };
  }

  function cvPut(body, token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    var text = String(body && body.text !== undefined && body.text !== null ? body.text : '');
    if (!text.trim()) return fail(400, 'A CV needs its text: read the file first.');
    if (text.length > CV_MAX_TEXT) return fail(400, 'The CV text must be ' + CV_MAX_TEXT + ' characters or fewer.');
    var score = body.score === undefined || body.score === null || body.score === '' ? null : Number(body.score);
    if (score !== null && (!isFinite(score) || score < 0 || score > 100)) {
      return fail(400, 'The CV score must be between 0 and 100.');
    }
    var max = body.max === undefined || body.max === null || body.max === '' ? null : Number(body.max);
    if (max !== null && (!isFinite(max) || max <= 0 || max > 100)) {
      return fail(400, 'The CV score scale must be between 1 and 100.');
    }
    var postings = body.postings === undefined || body.postings === null || body.postings === '' ? 0 : Number(body.postings);
    if (!isFinite(postings) || postings < 0 || Math.floor(postings) !== postings || postings > 100000) {
      return fail(400, 'The postings count must be a whole number, 0 or more.');
    }
    user.cv = {
      text: text,
      fileName: String(body.fileName === undefined || body.fileName === null ? '' : body.fileName).trim().slice(0, 160),
      score: score,
      max: max,
      skills: (Array.isArray(body.skills) ? body.skills : [])
        .map(function (s) { return String(s === undefined || s === null ? '' : s).trim(); })
        .filter(Boolean)
        .slice(0, CV_MAX_SKILLS),
      postings: postings,
      gaps: body.gaps === undefined || body.gaps === null ? null : Number(body.gaps),
      checkedAt: new Date().toISOString(),
    };
    write(doc);
    return reply(200, { success: true, cv: publicCv(user) });
  }

  function cvGet(token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    return reply(200, { success: true, cv: publicCv(user) });
  }

  /* Deleting your own account, in the demo store. The same cascade the two servers apply, so this
   * build cannot behave differently from them:
   *   - the login is soft-deleted: the row stays with status 'deleted', an address nothing can sign
   *     in with and a hash nothing can match;
   *   - personal content goes: the CV, the bio, the photo, the saved items and the follows;
   *   - the applications stay, because they are also the employer's applicant list, and the name on
   *     them reads "Deleted account" because it comes from this row;
   *   - every session is revoked, so this browser is signed out with the rest.
   * Messages are left as sent: a message is a record the other side of the conversation holds. */
  function accountDelete(body, token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return Promise.resolve(fail(401, 'Authentication required.'));
    if (String(body.confirm || '').trim() !== 'DELETE') {
      return Promise.resolve(fail(400, 'Type DELETE in the box to confirm: deleting an account cannot be undone.'));
    }
    var password = String(body.password || '');
    if (!password) return Promise.resolve(fail(400, 'Your current password is required to delete the account.'));
    return hashPassword(password, user.salt).then(function (hash) {
      if (hash !== user.hash) {
        return fail(400, 'That is not your current password, so nothing was deleted.');
      }
      var fresh = read();
      var mine = null;
      for (var i = 0; i < fresh.users.length; i++) {
        if (fresh.users[i].id === user.id) { mine = fresh.users[i]; break; }
      }
      if (!mine) return fail(404, 'Account not found.');
      var removed = {
        saves: (fresh.saves || []).filter(function (r) { return r.userId === mine.id; }).length,
        follows: (fresh.follows || []).filter(function (r) { return r.userId === mine.id; }).length,
        sessions: (fresh.sessions || []).filter(function (r) { return r.userId === mine.id; }).length,
      };
      /* The applications stay, counted with the key their writer uses, so the answer describes the
         rows rather than a number that merely looks plausible. */
      var kept = {
        applications: (fresh.applications || []).filter(function (r) {
          return String(r.user_id === undefined ? r.userId : r.user_id) === String(mine.id);
        }).length,
      };
      fresh.saves = (fresh.saves || []).filter(function (r) { return r.userId !== mine.id; });
      fresh.follows = (fresh.follows || []).filter(function (r) { return r.userId !== mine.id; });
      fresh.sessions = (fresh.sessions || []).filter(function (r) { return r.userId !== mine.id; });
      mine.status = 'deleted';
      mine.email = 'deleted+' + mine.id + '@deleted.invalid';
      mine.salt = 'deleted';
      mine.hash = 'deleted-' + Math.random().toString(36).slice(2);
      mine.name = 'Deleted account';
      mine.fullName = 'Deleted account';
      mine.avatarUrl = null;
      mine.bio = null;
      mine.faculty = null;
      mine.department = null;
      delete mine.cv;
      write(fresh);
      return reply(200, { success: true, deleted: true, mode: 'demo', removed: removed, kept: kept });
    });
  }

  /* The onboarding answers, with the server's own rules: a path the real API refuses is
     refused here too, so the demo can never store an answer the site would not accept. */
  function onboardingPut(body, token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    var path = String((body && body.path) || '').trim();
    if (path !== 'beginner' && path !== 'experienced') {
      return fail(400, 'The starting path must be beginner or experienced.');
    }
    var asked = body && Array.isArray(body.skills) ? body.skills : [];
    var skills = [];
    for (var i = 0; i < asked.length; i++) {
      var skill = String(asked[i] === undefined || asked[i] === null ? '' : asked[i]).trim().slice(0, 60);
      if (!skill || skills.indexOf(skill) !== -1) continue;
      skills.push(skill);
      if (skills.length >= 20) break;
    }
    user.onboarding_path = path;
    user.career_track = String((body && body.careerTrack) || '').trim().slice(0, 100);
    user.detected_skills_json = skills;
    /* The wizard may fill a faculty and may never overwrite one (the owner's call, 2026-12-12):
       the field is also set by an administrator, so re-running the wizard must not undo that. */
    var askedFaculty = String((body && body.faculty) || '').trim().slice(0, 80);
    if (askedFaculty && !String(user.faculty || '').trim()) user.faculty = askedFaculty;
    write(doc);
    return reply(200, { success: true, onboarding: onboardingOf(user), user: publicUser(user) });
  }

  function sessionsList(token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    var rows = doc.sessions.filter(function (s) { return s.userId === user.id; }).map(function (s) {
      return {
        id: s.token.slice(-12),
        current: s.token === token,
        label: s.label || deviceLabel(),
        signedInAt: s.createdAt,
        ip: null
      };
    });
    return reply(200, { success: true, sessions: rows });
  }

  function sessionRevoke(body, token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    var id = String((body && body.id) || '');
    var found = null;
    for (var i = 0; i < doc.sessions.length; i++) {
      if (doc.sessions[i].userId === user.id && doc.sessions[i].token.slice(-12) === id) { found = doc.sessions[i]; break; }
    }
    if (!found) return fail(404, 'That session is not one of yours, or it has already ended.');
    if (found.token === token) return fail(400, 'That is this device. Sign out to end it.');
    doc.sessions = doc.sessions.filter(function (s) { return s.token !== found.token; });
    write(doc);
    return reply(200, { success: true, revoked: id });
  }

  function changePassword(body, token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Your session is no longer valid.');
    var current = String((body && body.currentPassword) || '');
    var next = String((body && body.newPassword) || '');
    if (!current) return Promise.resolve(fail(400, 'Your current password is required.'));
    if (next.length < 8) return Promise.resolve(fail(400, 'The new password must be at least 8 characters.'));
    return hashPassword(current, user.salt).then(function (currentHash) {
      if (currentHash !== user.hash) return fail(400, 'That is not your current password.');
      var salt = randomHex(12);
      return hashPassword(next, salt).then(function (hash) {
        if (hash === user.hash) return fail(400, 'The new password must be different from the current one.');
        user.salt = salt;
        user.hash = hash;
        write(doc);
        return reply(200, { success: true, changed: true });
      });
    });
  }

  function savesList(query, token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    var type = query.type || '';
    var rows = doc.saves
      .filter(function (s) { return s.userId === user.id && (!type || type === 'all' || s.itemType === type); })
      .sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); })
      .map(function (row) { return saveRow(doc, row); });
    return reply(200, { success: true, count: rows.length, saved: rows });
  }

  function savesAdd(body, token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    var itemType = String((body && (body.itemType || body.type)) || '').toLowerCase();
    var externalId = String((body && (body.id || body.itemId || body.externalId)) || '');
    /* A provider is named by slug on the route (providerIdFrom), so the demo store accepts the
       same parameter the real one does instead of forcing the page to send the slug twice. */
    if (!externalId && itemType === 'provider' && body && body.providerSlug) externalId = String(body.providerSlug);
    if (!itemType || !externalId) return fail(400, 'itemType and id are required.');
    if (!/^(course|internship|job|provider)$/.test(itemType)) {
      return fail(400, 'itemType must be course, internship, job or provider.');
    }
    var existing = null;
    for (var i = 0; i < doc.saves.length; i++) {
      var row = doc.saves[i];
      if (row.userId === user.id && row.itemType === itemType && row.externalId === externalId) { existing = row; break; }
    }
    if (existing) {
      if (body && body.note) existing.note = body.note;
      write(doc);
      return reply(200, { success: true, saved: saveRow(doc, existing) });
    }
    var created = {
      id: nextId(doc, 'save'),
      userId: user.id,
      itemType: itemType,
      externalId: externalId,
      note: (body && body.note) || null,
      /* The label is what the real server gets by joining the row it saved: a job's title, a
         provider's display name. The demo store has no jobs or providers table to join, so the
         page hands it over instead of the dashboard having to invent a name later. */
      label: (body && typeof body.label === 'string' && body.label.trim()) ? body.label.trim().slice(0, 160) : null,
      createdAt: new Date().toISOString()
    };
    doc.saves.push(created);
    write(doc);
    return reply(201, { success: true, saved: saveRow(doc, created) });
  }

  function savesRemove(id, token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    var numeric = Number(id);
    var kept = [];
    var removed = false;
    doc.saves.forEach(function (row) {
      if (!removed && row.userId === user.id && (row.id === numeric || String(row.id) === String(id))) {
        removed = true;
        return;
      }
      kept.push(row);
    });
    if (!removed) return fail(404, 'Saved item not found.');
    doc.saves = kept;
    write(doc);
    return reply(200, { success: true, deleted: numeric });
  }

  function applicationsList(token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    var rows = doc.applications
      .filter(function (a) { return a.userId === user.id; })
      .sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); })
      .map(function (row) { return applicationRow(doc, row); });
    return reply(200, { success: true, count: rows.length, applications: rows });
  }

  function applicationsAdd(body, token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    var targetType = String((body && body.targetType) || '').toLowerCase();
    var externalId = String((body && (body.id || body.targetId || body.courseId || body.internshipId || body.jobId)) || '');
    if (!/^(course|internship|job)$/.test(targetType)) {
      return fail(400, 'targetType must be course, internship or job.');
    }
    if (!externalId) return fail(400, 'id is required.');
    for (var i = 0; i < doc.applications.length; i++) {
      var row = doc.applications[i];
      if (row.userId === user.id && row.targetType === targetType && row.externalId === externalId) {
        return reply(200, {
          success: true,
          alreadyApplied: true,
          application: { id: row.id, targetType: row.targetType, targetId: externalId, status: row.status }
        });
      }
    }
    var created = {
      id: nextId(doc, 'application'),
      userId: user.id,
      targetType: targetType,
      externalId: externalId,
      title: catalogTitle(targetType, externalId),
      status: 'submitted',
      coverNote: (body && body.coverNote) || null,
      createdAt: new Date().toISOString()
    };
    doc.applications.push(created);
    write(doc);
    return reply(201, {
      success: true,
      application: { id: created.id, targetType: created.targetType, targetId: externalId, status: created.status }
    });
  }

  /* ── follows and roadmaps ───────────────────────────────────────────────── */

  /* ── postings and the approval queue ──────────────────────────────────────
   *
   * What an employer publishes and what an administrator decides, kept in this browser
   * because on the static host there is no server to keep it. The directory pages read these
   * rows through the merge they already use for hand-added postings, so there is one store
   * here and no second data path beside it.
   */
  var POSTING_KINDS = { job: true, internship: true, course: true };
  var DECISIONS = { approved_permanent: true, approved_once: true, revoked: true };

  function orgNameOf(user) {
    return String((user && (user.orgName || user.name)) || 'Employer');
  }

  /* The row the directories already know how to draw: the same fields as a shipped posting,
     with source 'demo' so nothing can pass it off as something a collector fetched. */
  function postingRow(p) {
    return {
      id: p.id,
      title: p.title,
      orgName: p.orgName,
      type: p.kind,
      desc: p.description || '',
      deadline: p.deadline || '',
      applyUrl: p.applyUrl || '',
      region: p.location || '',
      language: '',
      /* the faculty the employer chose on the form: the posting has always carried it, and the
         details page prints the facts the record holds - this one was the only one missing from
         the row the page reads */
      faculty: p.faculty || '',
      source: 'demo'
    };
  }

  function liveRows(doc) {
    return (doc.postings || [])
      .filter(function (p) { return p && p.status === 'live'; })
      .map(postingRow);
  }

  function createPosting(body, token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return Promise.resolve(fail(401, 'Sign in to publish a posting.'));
    if (user.role !== 'employer') return Promise.resolve(fail(403, 'Only an employer account can publish a posting.'));
    var title = String(body.title || '').trim();
    var kind = String(body.kind || body.type || 'internship').trim().toLowerCase();
    if (!title) return Promise.resolve(fail(400, 'A title is required.'));
    if (!POSTING_KINDS[kind]) return Promise.resolve(fail(400, 'kind must be internship, course or job.'));
    /* Only an internship has a directory that reads this store. A free course is drawn from the
       course catalog and a job from the harvested board, and neither reads these rows, so
       accepting them here would publish something into a list nobody looks at. They are refused
       with the sentence the demo already uses for work that needs a server. */
    if (kind !== 'internship') {
      return Promise.resolve(fail(501, (kind === 'course' ? 'Publishing a free course' : 'Publishing a job posting')
        + ' is not available here.' + NOT_IN_DEMO));
    }
    var posting = {
      id: 'post-' + randomHex(6),
      employerId: user.id,
      /* The organisation the employer typed, under the name the form sends it as. The publish
         form builds { title, kind, faculty, location, deadline, url, description, org, seat } - the
         keys backend/lib/postings.normalize() reads - and this store read neither url nor org, so
         a posting reached the board credited to the account holder and with no apply link at all.
         The old names stay readable so a row written by an older build is not lost. */
      orgName: String(body.org || body.orgName || '').trim() || orgNameOf(user),
      title: title,
      kind: kind,
      location: String(body.location || '').trim(),
      faculty: String(body.faculty || '').trim(),
      description: String(body.description || '').trim(),
      applyUrl: String(body.url || body.applyUrl || body.apply_url || '').trim(),
      deadline: String(body.deadline || '').trim(),
      status: 'pending',
      approval: { status: 'pending', at: null, by: null },
      createdAt: new Date().toISOString()
    };
    doc.postings.unshift(posting);
    write(doc);
    return Promise.resolve(reply(201, { success: true, mode: 'demo', posting: posting }));
  }

  /* The employer's own posting: edit and delete, the two verbs the Manage Postings row offers.
   *
   * POST /opportunities creates a posting and an admin decides whether it goes live; without these
   * two the seat that wrote a posting could not fix a typo or take it down, and both controls were
   * on the row: Edit opened the form and Save answered "That needs the full version of the site",
   * and Delete answered the same after its confirmation. The server route does this in
   * backend/routes/postings.api.routes.js, including the rule that an edit puts the posting back in
   * front of an admin, because what was approved was the old text.
   */
  function ownedPosting(doc, id, user) {
    for (var i = 0; i < doc.postings.length; i += 1) {
      var row = doc.postings[i];
      if (row && String(row.id) === String(id)) {
        if (String(row.employerId) !== String(user.id) && user.role !== 'admin') {
          return { error: fail(403, 'That posting belongs to another employer.') };
        }
        return { row: row, index: i };
      }
    }
    return { error: fail(404, 'No posting with that id.') };
  }

  function updatePosting(id, body, token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return Promise.resolve(fail(401, 'Sign in to edit a posting.'));
    var found = ownedPosting(doc, id, user);
    if (found.error) return Promise.resolve(found.error);
    var row = found.row;
    var title = String((body && body.title) || '').trim();
    if (!title) return Promise.resolve(fail(400, 'A title is required.'));
    var kind = String((body && (body.kind || body.type)) || row.kind || 'internship').trim().toLowerCase();
    if (!POSTING_KINDS[kind]) return Promise.resolve(fail(400, 'kind must be internship, course or job.'));
    if (kind !== 'internship') {
      return Promise.resolve(fail(501, (kind === 'course' ? 'Publishing a free course' : 'Publishing a job posting')
        + ' is not available here.' + NOT_IN_DEMO));
    }
    /* The same rule the server route keeps: an edit of anything an admin has already decided goes
       back to review, and the page is told so it can say that rather than only "saved". */
    var backToReview = String(row.status) !== 'pending';
    row.title = title;
    row.kind = kind;
    row.location = String((body && body.location) || '').trim();
    row.faculty = String((body && body.faculty) || '').trim();
    row.description = String((body && body.description) || '').trim();
    row.deadline = String((body && body.deadline) || '').trim();
    row.applyUrl = String((body && (body.url || body.applyUrl || body.apply_url)) || '').trim();
    row.orgName = String((body && (body.org || body.orgName)) || '').trim() || row.orgName || orgNameOf(user);
    row.editedAt = new Date().toISOString();
    if (backToReview) {
      row.status = 'pending';
      row.approval = { status: 'pending', at: null, by: null };
      row.resubmittedAt = row.editedAt;
    }
    write(doc);
    return Promise.resolve(reply(200, {
      success: true,
      mode: 'demo',
      backToReview: backToReview,
      posting: approvalRow(row)
    }));
  }

  function deletePosting(id, token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return Promise.resolve(fail(401, 'Sign in to delete a posting.'));
    var found = ownedPosting(doc, id, user);
    if (found.error) return Promise.resolve(found.error);
    var removedId = found.row.id;
    doc.postings.splice(found.index, 1);
    write(doc);
    return Promise.resolve(reply(200, { success: true, mode: 'demo', deleted: removedId }));
  }

  function myPostings(token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return Promise.resolve(fail(401, 'Sign in to see your postings.'));
    /* The employer page reads its own rows in the shape the queue answers in: this store keeps
       the apply link as applyUrl and the submit time as createdAt, and the page reads url and
       submittedAt. Answering the raw row is what put the literal "undefined" in the apply-URL
       field when Edit opened. */
    var rows = (doc.postings || []).filter(function (p) { return p.employerId === user.id; }).map(approvalRow);
    return Promise.resolve(reply(200, { success: true, count: rows.length, postings: rows }));
  }

  /* An employer does not see the queue: it sees the state of its own postings, which is what
     the employer page's approval panel asks for. */
  /* The row /approvals and /employer/approvals answer with on the server. A stored posting keeps
     orgName, applyUrl and createdAt; the queue reads org, url and submittedAt. Without this the
     console printed "Posted by Partner Organization" for a posting whose own directory card named
     the employer - the console was reading a field this store never wrote. */
  function approvalRow(p) {
    return Object.assign({}, p, {
      org: p.orgName || p.org || 'Partner Organization',
      url: p.applyUrl || p.url || '',
      submittedAt: p.createdAt || p.submittedAt || null,
      seat: p.seat || 'Employer seat',
      posting: postingRow(p)
    });
  }

  function employerApprovals(token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return Promise.resolve(fail(401, 'Sign in to see your postings.'));
    var rows = (doc.postings || []).filter(function (p) { return p && p.employerId === user.id; })
      .map(approvalRow);
    return Promise.resolve(reply(200, {
      success: true,
      mode: 'demo',
      pending: rows.filter(function (r) { return !r.approval || r.approval.status === 'pending'; }),
      decided: rows.filter(function (r) { return r.approval && r.approval.status !== 'pending'; })
    }));
  }

  function approvalsList(token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return Promise.resolve(fail(401, 'Sign in to see the approval queue.'));
    if (user.role !== 'admin') return Promise.resolve(fail(403, 'The approval queue needs an administrator account.'));
    var pending = [];
    var decided = [];
    (doc.postings || []).forEach(function (p) {
      if (!p) return;
      var row = approvalRow(p);
      if (p.approval && p.approval.status && p.approval.status !== 'pending') decided.push(row);
      else pending.push(row);
    });
    return Promise.resolve(reply(200, { success: true, mode: 'demo', pending: pending, decided: decided }));
  }

  function approvalDecision(id, body, token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return Promise.resolve(fail(401, 'Sign in to decide a posting.'));
    if (user.role !== 'admin') return Promise.resolve(fail(403, 'Only an administrator can decide a posting.'));
    var decision = String((body && body.decision) || '').trim();
    if (!DECISIONS[decision]) return Promise.resolve(fail(400, 'decision must be approved_permanent, approved_once or revoked.'));
    var posting = null;
    for (var i = 0; i < doc.postings.length; i++) {
      if (doc.postings[i] && String(doc.postings[i].id) === String(id)) { posting = doc.postings[i]; break; }
    }
    if (!posting) return Promise.resolve(fail(404, 'No posting with that id.'));
    posting.approval = { status: decision, at: new Date().toISOString(), by: user.email };
    posting.status = decision === 'revoked' ? 'revoked' : 'live';
    write(doc);
    /* approvalRow, not the raw posting: every endpoint the console reads answers in the queue's
       shape, and this one did not. The store keeps the organisation as orgName, so a decision
       answered with the raw row reached the page with no organisation at all, and the decision
       record - the line whose whole job is saying who decided what about whose posting - printed
       "Partner Organization" under a queue row that named the employer. */
    return Promise.resolve(reply(200, { success: true, mode: 'demo', posting: approvalRow(posting) }));
  }

  function followRow(row) {
    var out = {
      id: row.id,
      target: row.target,
      targetType: row.targetType,
      target_type: row.targetType,
      created_at: row.createdAt
    };
    /* A company row answers with the courses it published, the way the server's GET does - an empty
       list here, because this store has no postings behind a follow to list. Without the field the
       page's courses group has nothing to read and reports the row as failed, and on this build
       there is no later answer to correct it: every company row on the static site stayed red. A
       person row is deliberately left as it was - it carries no targetId here, and that is its own
       question, not this one. */
    if (row.targetType === 'company' || row.targetType === 'employer') out.publishedCourses = [];
    return out;
  }

  function followsList(token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    var rows = doc.follows.filter(function (f) { return f.userId === user.id; }).map(followRow);
    return reply(200, { success: true, count: rows.length, follows: rows });
  }

  function followsAdd(body, token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    var target = String(body.target || body.targetId || body.providerName || body.trackSlug || '').trim();
    var targetType = String(body.targetType || body.type || body.entityType || 'provider').toLowerCase();
    if (!target) return fail(400, 'A follow needs a target.');
    for (var i = 0; i < doc.follows.length; i++) {
      var row = doc.follows[i];
      if (row.userId === user.id && row.target.toLowerCase() === target.toLowerCase() && row.targetType === targetType) {
        return reply(200, { success: true, follow: followRow(row) });
      }
    }
    var created = {
      id: nextId(doc, 'follow'),
      userId: user.id,
      target: target,
      targetType: targetType,
      createdAt: new Date().toISOString()
    };
    doc.follows.push(created);
    write(doc);
    return reply(201, { success: true, follow: followRow(created) });
  }

  function followsRemove(path, token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    var parts = path.split('/').filter(Boolean);
    var kept = [];
    var removed = null;
    doc.follows.forEach(function (row) {
      var match = row.userId === user.id && (
        (parts.length === 2 && String(row.id) === parts[1])
        || (parts.length === 3 && row.targetType === parts[1] && row.target.toLowerCase() === decodeURIComponent(parts[2]).toLowerCase())
      );
      if (!removed && match) { removed = row; return; }
      kept.push(row);
    });
    if (!removed) return fail(404, 'That follow is not one of yours.');
    doc.follows = kept;
    write(doc);
    return reply(200, { success: true, removed: removed.id });
  }

  /* The one plan the page is on, and the progress the canvas would draw for it
     (backend/routes/roadmap.api.routes.js GET /roadmap).
     No ?track= means "whichever track I was last on": this used to compare the absent track against
     the empty string, so a saved plan was invisible to the dashboard and the panel said "No roadmap
     saved yet" while the figure above it read the plan's own percentage from /roadmaps. `progress`
     is the same object both reads answer, computed by the one rule in roadmapProgress below. */
  function roadmapGet(query, token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    var mine = (doc.roadmaps || []).filter(function (r) { return r && r.userId === user.id; });
    if (query.track === undefined) {
      /* this store keeps the plans in the order they were saved, so the last one is the latest */
      var latest = mine.length ? mine[mine.length - 1] : null;
      if (!latest) {
        return reply(200, {
          success: true, track: null, roadmap: null, updatedAt: null, updatedAtMs: null,
          empty: true, progress: roadmapProgress(null)
        });
      }
      var latestPayload = latest.doc && typeof latest.doc === 'object' ? latest.doc : null;
      return reply(200, {
        success: true,
        track: latest.track || null,
        roadmap: latestPayload,
        updatedAt: null,
        updatedAtMs: null,
        empty: false,
        progress: roadmapProgress(latestPayload)
      });
    }
    var track = String(query.track || '');
    var row = null;
    mine.forEach(function (r) { if (String(r.track || '') === track) row = r; });
    var payload = row && row.doc && typeof row.doc === 'object' ? row.doc : null;
    return reply(200, {
      success: true,
      track: track,
      roadmap: payload,
      updatedAt: null,
      updatedAtMs: null,
      progress: roadmapProgress(payload)
    });
  }

  function roadmapPut(body, token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    var track = String(body.track || '');
    var roadmap = body.roadmap && typeof body.roadmap === 'object' ? body.roadmap : null;
    if (!roadmap) return fail(400, 'A roadmap is required.');
    var found = false;
    doc.roadmaps.forEach(function (r) {
      if (r.userId === user.id && r.track === track) { r.doc = roadmap; found = true; }
    });
    if (!found) doc.roadmaps.push({ userId: user.id, track: track, doc: roadmap });
    write(doc);
    return reply(200, { success: true, saved: true });
  }

  /* ── the CV check, run in this browser ────────────────────────────────────
   * POST /cv/analyze is the one endpoint a page needs that is not a session write. It is
   * pure text matching against the catalogue the demo already ships, and the engine that
   * does it is generated from the server's own (backend/cv/analyse.js and match.js ->
   * js/cv-engine.js, kept level by tests/cv-index.test.js). So this answers it with the
   * same rule and the server's exact payload shape, and the page does not know which one
   * answered: atsScore, atsScoreBasis, skills, matches and gaps all come from one function.
   *
   * Two things are narrower here, and the payload says each in a sentence the page prints.
   * The postings, and so the score, are the same set the server scores. The courses are not:
   * this bundle carries the courses the check can offer rather than the whole catalogue, so
   * the answer for every skill the vocabulary knows travels with the index as courseMap, built
   * once over the whole catalogue by scripts/build/skill-courses.js. That is what lets a gap
   * here say "no course in the catalogue covers this" and mean the catalogue rather than this
   * page's smaller set. */
  var cvLoading = null;
  var cvReadyState = null;

  function count(n) {
    try { return Number(n || 0).toLocaleString('en-US'); } catch (err) { return String(n || 0); }
  }

  /* Where js/cv-engine.js and data/cv-index.json sit, worked out from this script's own URL
     rather than from the page: the demo runs under a subpath on github.io and at the root
     locally, and both resolve correctly this way. */
  function assetBase() {
    var tag = document.querySelector('script[src*="local-api.js"]');
    var src = tag && tag.src ? String(tag.src) : '';
    return src.replace(/js\/local-api\.js(?:[?#].*)?$/, '');
  }

  function loadScript(url) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = url;
      s.async = true;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error('engine')); };
      document.head.appendChild(s);
    });
  }

  function cvCatalogue() {
    if (cvReadyState) return Promise.resolve(cvReadyState);
    if (cvLoading) return cvLoading;
    var base = assetBase();
    cvLoading = (window.CVEngine ? Promise.resolve() : loadScript(base + 'js/cv-engine.js'))
      .then(function () {
        if (!window.CVEngine || !window.CVEngine.analyse) throw new Error('engine');
        return fetch(base + 'data/cv-index.json', { credentials: 'omit' });
      })
      .then(function (res) {
        if (!res || !res.ok) throw new Error('index');
        return res.json();
      })
      .then(function (doc) {
        cvReadyState = { doc: doc, index: window.CVEngine.analyse.buildIndex(doc), stamp: null };
        /* The data's own date, the same counts.json the courses page prints, so the
         * sentence on the card says how old the rows are instead of implying they are live. */
        return fetch(base + 'data/counts.json', { credentials: 'omit' })
          .then(function (res) { return res.ok ? res.json() : null; })
          .catch(function () { return null; })
          .then(function (counts) {
            /* jobsGenerated is the postings' own date - the pipeline labels it "jobs
             * dated" - and the sentence below is about the postings, so this is the field
             * that measures what the sentence claims. */
            var stamp = counts && (counts.jobsGenerated || null);
            if (stamp) {
              try {
                cvReadyState.stamp = new Date(stamp + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
              } catch (err) { cvReadyState.stamp = null; }
            }
            return cvReadyState;
          });
      })
      .catch(function (err) {
        cvLoading = null; /* a second press tries again rather than keeping the failure */
        throw err;
      });
    return cvLoading;
  }

  function cvAnalyze(body) {
    var text = String((body && body.text) || '');
    if (!text.trim()) {
      return Promise.resolve(fail(400, 'No CV text was received, so there was nothing to score.'));
    }
    var started = Date.now();
    return cvCatalogue().then(function (ready) {
      var indexMs = Date.now() - started;
      var result = window.CVEngine.analyse.run({
        text: text,
        file: { name: 'cv-text.txt', bytes: text.length, type: 'text/plain', kind: 'txt', pasted: true },
        index: ready.index,
        mode: 'browser',
        readMs: 0,
        indexMs: indexMs,
        startedAt: started
      });
      /* One sentence, and it has to be true of both halves.
       *
       * The postings are the same set the server scores. The courses are not: this page carries
       * only the ones that can be drawn, so a course lookup run over this page alone answered
       * "no course in the catalogue covers this" for AWS, C++, CNN, CRM and Cybersecurity while
       * the catalogue has one for each. That is why the answer for every skill the check can ask
       * about is computed over the whole catalogue when the build is made and shipped as
       * courseMap: the sentence below can then say a gap's "none" is about the catalogue. */
      var totalCourses = Number(ready.doc.totals.courses) || 0;
      var shippedCourses = ready.doc.courses.length;
      result.narrowed = 'Scored in this browser against the ' + count(ready.doc.totals.postings)
        + ' postings that ship with the demo' + (ready.stamp ? ', dated ' + ready.stamp : '')
        + ', by the same rule the full site uses. The course offered for a gap was chosen over all '
        + count(totalCourses) + ' courses in the catalogue when this build was made, so a gap that says the catalogue has no course is a fact about the catalogue, not about the '
        + count(shippedCourses) + ' courses this page carries.';
      return reply(200, result);
    }, function () {
      return fail(503, 'The CV check could not load the catalog it matches against, so nothing was scored.');
    });
  }

  /* ── the provider seat ────────────────────────────────────────────────────
   *
   * A provider account reads its own page and its own courses, and nothing else. The static build
   * already has every piece of that except the two answers below: pages/provider.html draws the
   * page, provider-account.js asks /auth/me and then /provider/me before anything is drawn, and
   * provider.js draws the own-page from whatever those two answer. On a host with no server they
   * answered 501, so a provisioned provider seat could sign in and find no page at all.
   *
   * Nothing here is fetched from a server, because there is none: the directory and each
   * provider's course ids ship as data files beside the pages, and the catalogue rows are the
   * same ones every other page draws. What the two answers keep is the rule the server enforces -
   * the provider comes from the session's binding, never from the address, and a request that
   * names another provider is refused in the server's own words.
   *
   * Read-only. There is no management verb here, exactly as on the server-backed seat.
   */
  /* Read inside the function, not at load: this file is loaded by tests in a node VM that has no
     browser globals, and a bare `location` at module scope is a ReferenceError there - the same
     mistake the file avoids further down by asking window.location. Everything in this section
     that touches a browser global does it from inside a handler, so the file can be loaded where
     there is no page at all. */
  function dataBase() {
    var path = (window.location && window.location.pathname) || '';
    return /\/pages\//.test(path) ? '../data/' : 'data/';
  }

  function dataFile(name) {
    var url = dataBase() + name;
    if (typeof window.HYT_FETCH_JSON === 'function') return window.HYT_FETCH_JSON(url);
    return window.fetch(url).then(function (r) {
      if (!r.ok) throw new Error(url + ' -> HTTP ' + r.status);
      return r.json();
    });
  }

  /* The provider row the account is bound to. A binding that names a slug the directory does not
     carry is reported as that, in the server's sentence, rather than drawn as an empty page. */
  function providerRow(slug) {
    return dataFile('providers.json').then(function (doc) {
      var rows = Array.isArray(doc) ? doc : ((doc && doc.providers) || []);
      for (var i = 0; i < rows.length; i++) {
        if (String(rows[i].slug) === String(slug)) return rows[i];
      }
      return null;
    });
  }

  /* This provider's course rows, joined the way the catalogue already joins them: the ids come
     from provider-courses.json, the rows from courses-catalog.json. A row that is not in the
     catalogue is left out rather than drawn as a blank card, and the count says how many rows were
     actually found, so a count can never promise more cards than the page can draw. */
  function ownCourseRows(slug) {
    return Promise.all([dataFile('provider-courses.json'), dataFile('courses-catalog.json')])
      .then(function (res) {
        var map = res[0] || {};
        var cat = Array.isArray(res[1]) ? res[1] : ((res[1] && res[1].courses) || []);
        var ids = map[slug] || [];
        var byId = {};
        var i;
        for (i = 0; i < cat.length; i += 1) byId[String(cat[i].id)] = cat[i];
        var rows = [];
        var free = 0;
        for (i = 0; i < ids.length; i += 1) {
          var row = byId[String(ids[i])];
          if (!row) continue;
          if (row.isFree === true) free += 1;
          rows.push(row);
        }
        return { rows: rows, ids: ids.length, free: free };
      });
  }

  /* The account's binding, or the refusal the server would have sent. */
  function providerBinding(user) {
    var slug = String((user && user.providerSlug) || '').trim().toLowerCase();
    if (!slug) {
      return { fail: fail(403, 'This account is not bound to a provider yet. An administrator sets that when the account is provisioned.') };
    }
    return { slug: slug };
  }

  function providerMe(token) {
    var user = userFor(read(), token);
    if (!user) return Promise.resolve(fail(401, 'Authentication required.'));
    if (String(user.role || '') !== 'provider') {
      return Promise.resolve(fail(403, 'Only a provider account can read a provider page\'s own rows.'));
    }
    var bound = providerBinding(user);
    if (bound.fail) return Promise.resolve(bound.fail);
    return providerRow(bound.slug).then(function (p) {
      if (!p) {
        return fail(404, 'This account is bound to "' + bound.slug
          + '", and no provider in the directory has that slug.');
      }
      return ownCourseRows(bound.slug).then(function (own) {
        return reply(200, {
          success: true,
          account: { name: user.name, email: user.email, providerSlug: bound.slug },
          provider: p,
          /* what the catalogue holds of theirs, not what it holds in total */
          stats: { courses: own.rows.length, freeCourses: own.free, internships: 0 }
        });
      });
    }).catch(function () {
      return fail(503, 'The directory data did not load, so this page cannot show the provider it belongs to.');
    });
  }

  function providerCourses(token, query) {
    var user = userFor(read(), token);
    if (!user) return Promise.resolve(fail(401, 'Authentication required.'));
    if (String(user.role || '') !== 'provider') {
      return Promise.resolve(fail(403, 'Only a provider account can read a provider page\'s own rows.'));
    }
    var bound = providerBinding(user);
    if (bound.fail) return Promise.resolve(bound.fail);
    var asked = String((query && query.provider) || '').trim().toLowerCase();
    if (asked && asked !== bound.slug) {
      return Promise.resolve(fail(403, 'That page belongs to another provider. This account is signed in as '
        + bound.slug + ', and a provider account reads only its own page and its own courses.'));
    }
    var page = Math.max(1, Math.floor(Number((query && query.page) || 1)) || 1);
    var limit = Math.min(60, Math.max(1, Math.floor(Number((query && query.limit) || 24)) || 24));
    return ownCourseRows(bound.slug).then(function (own) {
      var start = (page - 1) * limit;
      return reply(200, {
        success: true,
        provider: bound.slug,
        courses: own.rows.slice(start, start + limit),
        total: own.rows.length,
        page: page,
        limit: limit
      });
    }).catch(function () {
      return fail(503, 'The catalogue did not load, so your courses could not be listed.');
    });
  }

/* ── the console, and the account's own record ────────────────────────────────
 *
 * Six paths the pages ask for used to fall through to the 501 sentence, and on the build a
 * visitor opens that sentence is what the console showed: "The report queue could not be read.
 * That needs the full version of the site." on the moderation panel, "the server's account list
 * could not be read" over People & Access, and an achievements card that refused to save.
 *
 * Each answer below is one of two things, and never a third:
 *   - a row this browser holds (the accounts signed in here, the reports filed here, the
 *     achievements saved here), in the shape the page already reads from the server;
 *   - a figure from a file this build ships (data/counts.json, data/providers.json).
 * Where neither exists the answer says so in a sentence. Nothing here prints a zero in place of
 * a number it did not read, and nothing here marks a record as decided that no row records.
 *
 * The administrator paths are gated on the session's role, the way the server gates them: a
 * student's token is refused with the server's own sentence rather than shown the account list.
 */

  /* The shape every list route answers with (backend/lib/http.js paged): page, limit, total,
     totalPages, count, and the rows under the key the caller reads. */
  function paged(items, query, key) {
    var page = Math.max(1, Math.floor(Number((query && query.page) || 1)) || 1);
    var limit = Math.min(200, Math.max(1, Math.floor(Number((query && query.limit) || 25)) || 25));
    var total = items.length;
    var start = (page - 1) * limit;
    var out = {
      success: true,
      mode: 'demo',
      page: page,
      limit: limit,
      total: total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      count: Math.max(0, Math.min(limit, total - start))
    };
    out[key] = items.slice(start, start + limit);
    return out;
  }

  /* The administrator the call is made as, or the refusal the server would have sent. */
  function adminFor(token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return { fail: fail(401, 'Authentication required.') };
    if (String(user.role || '').toLowerCase() !== 'admin') {
      return { fail: fail(403, 'An administrator session is required.') };
    }
    return { doc: doc, user: user };
  }

  /* ── GET /admin/users ──────────────────────────────────────────────────────
   * The account list on a build with no server is this browser's own account table: the
   * accounts somebody registered or signed in with here, in the shape the console reads from
   * the server (backend/lib/shapes.js userOut). A published demo address that nobody has signed
   * in with is not an account and is not listed: an address in a table is not a row. */
  /* The browser copy of the account fold, published by catalog-store.js; a page that has not loaded
     it keeps the plain comparison rather than failing. */
  function foldMatches(haystack, needle) {
    var fold = window.HYT_ARABIC_FOLD;
    if (fold && typeof fold.hasArabic === 'function' && fold.hasArabic(needle)) {
      return fold.fold(haystack).indexOf(fold.fold(needle)) >= 0;
    }
    return String(haystack || '').toLowerCase().indexOf(String(needle || '').toLowerCase()) >= 0;
  }
  function adminUsers(token, query) {
    var gate = adminFor(token);
    if (gate.fail) return gate.fail;
    var q = String((query && query.q) || '').trim().toLowerCase();
    var role = String((query && query.role) || 'all').toLowerCase();
    var status = String((query && query.status) || '').toLowerCase();
    var rows = gate.doc.users
      .filter(function (u) { return String(u.status || 'active').toLowerCase() !== 'deleted'; })
      /* The name is folded the way the account search folds it on the server (arabic-names.js,
         migration 070), so a demo answers a name typed without its hamza the same way production
         does. Before this the demo was the one build where the fold did not exist. */
      .filter(function (u) { return !q || foldMatches(String(u.email || '') + ' ' + String(u.name || ''), q); })
      .filter(function (u) { return role === 'all' || String(u.role || '').toLowerCase() === role; })
      .filter(function (u) { return !status || status === 'all' || String(u.status || 'active').toLowerCase() === status; })
      .sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); })
      .map(function (u) {
        return {
          id: u.id,
          numericId: u.numericId,
          email: u.email,
          name: u.name,
          role: u.role,
          providerSlug: u.providerSlug || null,
          faculty: u.faculty || null,
          department: u.department || null,
          country: u.country || null,
          createdAt: u.createdAt || null,
          lastLoginAt: u.lastLoginAt || null,
          /* accounts.status is NOT NULL on the server, so an account here carries one too rather
             than reading as "unknown" beside a server row that never does. */
          status: String(u.status || 'active'),
          scopes: Array.isArray(u.scopes) ? u.scopes.slice() : [],
          demo: u.demo === true
        };
      });
    return reply(200, paged(rows, query, 'users'));
  }

  /* ── GET /admin/stats ──────────────────────────────────────────────────────
   * The catalogue figures are the ones this build ships (data/counts.json), which is where the
   * console's own tiles read them; the account, application and report figures are counted in
   * this browser's store, which is the only place they exist here. A counts file that did not
   * load is a 503 with a sentence, not a board of zeros. */
  function adminStats(token) {
    var gate = adminFor(token);
    if (gate.fail) return Promise.resolve(gate.fail);
    var doc = gate.doc;
    return dataFile('counts.json').then(function (c) {
      var byRole = {};
      var order = ['admin', 'student', 'employer', 'provider'];
      doc.users.forEach(function (u) {
        var r = String(u.role || 'student').toLowerCase();
        byRole[r] = (byRole[r] || 0) + 1;
      });
      var usersByRole = order.filter(function (r) { return byRole[r]; })
        .map(function (r) { return { role: r, count: byRole[r] }; });
      Object.keys(byRole).forEach(function (r) {
        if (order.indexOf(r) < 0) usersByRole.push({ role: r, count: byRole[r] });
      });
      var open = (doc.reports || []).filter(function (r) { return String(r.status || 'open') === 'open'; }).length;
      var total = doc.users.length;
      var students = byRole.student || 0;
      var employers = byRole.employer || 0;
      var admins = byRole.admin || 0;
      return reply(200, {
        success: true,
        mode: 'demo',
        counts: {
          providers: Number(c.providers) || 0,
          courses: Number(c.courses) || 0,
          internships: Number(c.internships) || 0,
          jobs: Number(c.jobs) || 0,
          users: total,
          applications: (doc.applications || []).length,
          openReports: open,
          moderationPending: open
        },
        users: { total: total, admins: admins, students: students, employers: employers, others: total - admins - students - employers },
        admins: admins,
        students: students,
        employers: employers,
        openReports: open,
        moderationPending: open,
        pendingApprovals: (doc.postings || []).filter(function (p) { return p && p.approval && String(p.approval.status || '') === 'pending'; }).length,
        usersByRole: usersByRole,
        countsReadAt: c.generated || null
      });
    }, function () {
      return fail(503, 'The counts file did not load, so this build cannot print a catalogue figure it has not read.');
    });
  }

  /* ── GET /admin/providers ──────────────────────────────────────────────────
   * The registry this build ships (data/providers.json), in the shape the console reads from
   * the server (backend/lib/shapes.js providerOut). The shipped file has no status column, so a
   * status filter cannot narrow it: every row would be a guess about whether a provider is
   * active, and the answer says that instead of filtering on a value it does not hold. */
  function adminProviders(token, query) {
    var gate = adminFor(token);
    if (gate.fail) return Promise.resolve(gate.fail);
    return dataFile('providers.json').then(function (shipped) {
      var rows = Array.isArray(shipped) ? shipped : ((shipped && shipped.providers) || []);
      var q = String((query && query.q) || '').trim().toLowerCase();
      var wanted = String((query && query.status) || 'all').toLowerCase();
      var listed = rows
        .filter(function (p) { return !q || (String(p.name || '') + ' ' + String(p.slug || '')).toLowerCase().indexOf(q) >= 0; })
        .map(function (p) {
          return {
            id: p.id === undefined ? null : p.id,
            slug: p.slug,
            name: p.name,
            type: p.type || null,
            country: p.country || null,
            region: p.region || null,
            website: p.website || null,
            logo_url: p.logo_url || null,
            has_courses: p.has_courses === true,
            course_count: Number(p.course_count) || 0,
            site_reachable: p.site_reachable === undefined ? null : !!p.site_reachable,
            /* Absent, not 'active': the file this build ships carries no status column, and a
               provider painted active on no evidence is a decision nobody made. */
            status: null
          };
        })
        .sort(function (a, b) { return (b.course_count || 0) - (a.course_count || 0); });
      var out = paged(listed, query, 'providers');
      out.statusFilter = wanted === 'all' ? 'not asked' : 'not applied';
      out.note = wanted === 'all'
        ? 'The registry this build ships carries no status column.'
        : 'This build ships the registry without a status column, so the status filter cannot narrow it and no row was dropped.';
      return reply(200, out);
    }, function () {
      return fail(503, 'The provider registry did not load, so it could not be listed.');
    });
  }

  /* The console's course list, on this store: the shipped catalogue with this browser's own
     visibility decisions on it. /courses answers the visible rows only, so a course hidden here
     would be a row no list could show again, and Restore needs exactly that row. */
  function adminCourses(token, query) {
    var gate = adminFor(token);
    if (gate.fail) return Promise.resolve(gate.fail);
    return dataFile('courses-catalog.json').then(function (shipped) {
      var doc = gate.doc;
      var marks = (doc.courseVisibility && typeof doc.courseVisibility === 'object') ? doc.courseVisibility : {};
      var wanted = String((query && query.visibility) || '').toLowerCase();
      var listed = (Array.isArray(shipped) ? shipped : ((shipped && shipped.courses) || []))
        .map(function (c) {
          var mark = marks[String(c.id)];
          /* a decision is a word here and a record on the lite server; both are read as the word */
          var visibility = typeof mark === 'string' ? mark : ((mark && mark.visibility) || 'visible');
          return { row: c, visibility: visibility };
        })
        .filter(function (x) { return wanted !== 'visible' && wanted !== 'hidden' ? true : x.visibility === wanted; })
        .map(function (x) {
          var out = {};
          for (var k in x.row) if (Object.prototype.hasOwnProperty.call(x.row, k)) out[k] = x.row[k];
          out.visibility = x.visibility;
          return out;
        });
      return reply(200, paged(listed, query, 'courses'));
    }, function () {
      return fail(503, 'The catalogue did not load, so its rows could not be listed.');
    });
  }

  /* ── the console's two catalogue writes ───────────────────────────────────
   * PATCH /admin/courses/:id/visibility and PATCH /providers/:id/status are the decisions the
   * console's own buttons send. On a served build they write a column; here they write this
   * browser's demo catalogue, which is the only catalogue this build has, and the answer is the
   * server's shape so the console reads the state back the way it reads it from MySQL. Nothing is
   * deleted: the record and every save that points at it stay, which is what the endpoint says.
   */
  function adminCourseVisibility(id, body, token) {
    var gate = adminFor(token);
    if (gate.fail) return gate.fail;
    var visibility = String((body && body.visibility) || '').toLowerCase();
    if (visibility !== 'visible' && visibility !== 'hidden') {
      return fail(400, 'visibility must be "visible" or "hidden".');
    }
    var key = String(id || '').trim();
    if (!key) return fail(400, 'A course id is required.');
    var doc = gate.doc;
    if (!doc.courseVisibility || typeof doc.courseVisibility !== 'object') doc.courseVisibility = {};
    doc.courseVisibility[key] = visibility;
    /* The report this answers is closed in the same step, which is what the endpoint does on the
       server: the queue and the catalogue cannot disagree about whether anything was decided. */
    var report = null;
    var reportId = body && body.reportId;
    if (reportId) {
      for (var i = 0; i < (doc.reports || []).length; i += 1) {
        if (String(doc.reports[i].id) === String(reportId)) {
          doc.reports[i].status = visibility === 'hidden' ? 'actioned' : 'open';
          doc.reports[i].resolution = visibility === 'hidden' ? 'blocked' : null;
          doc.reports[i].decidedAt = visibility === 'hidden' ? new Date().toISOString() : null;
          report = reportRow(doc.reports[i]);
          break;
        }
      }
    }
    write(doc);
    return reply(200, { success: true, mode: 'demo', course: { id: key, visibility: visibility }, report: report });
  }

  var PROVIDER_STATUSES = { active: 1, paused: 1, blocked: 1 };

  function adminProviderStatus(slug, body, token) {
    var gate = adminFor(token);
    if (gate.fail) return gate.fail;
    var status = String((body && body.status) || '').toLowerCase();
    if (!PROVIDER_STATUSES[status]) return fail(400, 'status must be active, paused or blocked.');
    var key = String(slug || '').trim().toLowerCase();
    if (!key) return fail(400, 'A provider slug is required.');
    var doc = gate.doc;
    if (!doc.providerStatus || typeof doc.providerStatus !== 'object') doc.providerStatus = {};
    doc.providerStatus[key] = status;
    write(doc);
    return reply(200, { success: true, mode: 'demo', id: key, status: status, provider: { slug: key, status: status } });
  }

  /* GET /providers, the registry the console's provider table reads its statuses from. The rows
     are the shipped registry; the only column this build can answer for is the status, and it
     answers it from the decisions the console itself recorded here. A provider nobody has paused
     or blocked is 'active', which is the registry's own default on the server (migration 025). */
  function providersList(query, token) {
    var doc = read();
    var decided = (doc && doc.providerStatus) || {};
    return dataFile('providers.json').then(function (shipped) {
      var rows = Array.isArray(shipped) ? shipped : ((shipped && shipped.providers) || []);
      var q = String((query && query.q) || '').trim().toLowerCase();
      var wanted = String((query && query.status) || 'all').toLowerCase();
      var listed = rows.map(function (p) {
        var slug = String(p.slug || '').toLowerCase();
        return {
          slug: p.slug,
          name: p.name,
          type: p.type || null,
          country: p.country || null,
          region: p.region || null,
          website: p.website || null,
          logo_url: p.logo_url || null,
          has_courses: p.has_courses === true,
          course_count: Number(p.course_count) || 0,
          status: decided[slug] || 'active'
        };
      }).filter(function (p) {
        if (q && (String(p.name || '') + ' ' + String(p.slug || '')).toLowerCase().indexOf(q) < 0) return false;
        return wanted === 'all' || p.status === wanted;
      }).sort(function (a, b) { return (b.course_count || 0) - (a.course_count || 0); });
      return reply(200, paged(listed, query, 'providers'));
    }, function () {
      return fail(503, 'The provider registry did not load, so it could not be listed.');
    });
  }

  /* ── reports ──────────────────────────────────────────────────────────────
   * A report filed on this build is a row in this browser, and the console's queue reads it back
   * in the server's shape (backend/routes/admin.api.routes.js GET /admin/reports). That is the
   * whole loop a judge can walk: report a course from a course page, then open the moderation
   * panel and see it there with its reason and its target.
   *
   * The target's name and link come from the catalogue this page already carries, the same way
   * the server resolves them against its own tables; a target that is not in the catalogue keeps
   * its id and gets no link rather than a link to nothing. */
  var REPORT_TYPES = { course: 'course', internship: 'internship', job: 'job', provider: 'provider' };

  function reportTargetHref(type, id) {
    var key = encodeURIComponent(String(id));
    if (type === 'provider') return 'provider.html?id=' + key;
    if (type === 'course' || type === 'internship' || type === 'job') return 'details.html?type=' + type + '&id=' + key;
    return null;
  }

  function reportRow(r) {
    var type = String(r.entityType || '');
    return {
      id: r.id,
      targetType: type,
      targetId: r.entityId,
      targetLabel: catalogTitle(type, r.entityId) || String(r.entityId || 'a record'),
      targetHref: reportTargetHref(type, r.entityId),
      reason: r.reason || 'other',
      details: r.details || null,
      status: r.status || 'open',
      reporter: r.reporterName || null,
      reporterEmail: r.reporterEmail || null,
      createdAt: r.createdAt || null,
      decidedAt: r.decidedAt || null,
      resolution: r.resolution || null
    };
  }

  function reportsList(token, query) {
    var gate = adminFor(token);
    if (gate.fail) return gate.fail;
    var wanted = String((query && query.status) || 'all').toLowerCase();
    var rows = (gate.doc.reports || [])
      .filter(function (r) { return wanted === 'all' || String(r.status || 'open').toLowerCase() === wanted; })
      .sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); })
      .map(reportRow);
    var open = (gate.doc.reports || []).filter(function (r) { return String(r.status || 'open') === 'open'; }).length;
    return reply(200, { success: true, mode: 'demo', count: rows.length, openCount: open, reports: rows });
  }

  /* What a report is filed against, refused the way the server refuses it: an entity type it
     does not have is a 400, and a report with no target is not a report. */
  function reportsAdd(body, token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    var type = String(body.entityType || body.type || body.targetType || '').toLowerCase();
    var id = String(body.entityId || body.id || body.targetId || '').trim();
    if (!REPORT_TYPES[type]) return fail(400, 'entityType must be one of course, internship, job, provider.');
    if (!id) return fail(400, 'entityId is required.');
    var row = {
      id: nextId(doc, 'report'),
      userId: user.id,
      entityType: type,
      entityId: id.slice(0, 140),
      reason: (String(body.reason || '').trim() || 'other').slice(0, 120),
      details: String(body.details || body.message || '').slice(0, 2000) || null,
      status: 'open',
      resolution: null,
      decidedAt: null,
      createdAt: new Date().toISOString(),
      reporterName: user.name || null,
      reporterEmail: user.email || null
    };
    doc.reports.push(row);
    write(doc);
    return reply(201, {
      success: true,
      report: { id: row.id, entityType: row.entityType, entityId: row.entityId, reason: row.reason, status: 'open' },
      moderationItemId: row.id
    });
  }

  /* The decision on a report. reports.status is the server's ENUM
     (open/triaged/actioned/dismissed), so a word outside it is refused here exactly as the API
     refuses it - "resolved" is not in the enum and used to be sent by the console. */
  var REPORT_STATUSES = { open: 1, triaged: 1, actioned: 1, dismissed: 1 };

  function reportsPatch(id, body, token) {
    var gate = adminFor(token);
    if (gate.fail) return gate.fail;
    var status = String((body && body.status) || '').toLowerCase();
    if (!REPORT_STATUSES[status]) return fail(400, 'status must be open, triaged, actioned or dismissed.');
    var doc = gate.doc;
    var row = null;
    for (var i = 0; i < (doc.reports || []).length; i += 1) {
      if (String(doc.reports[i].id) === String(id)) { row = doc.reports[i]; break; }
    }
    if (!row) return fail(404, 'Report not found.');
    row.status = status;
    row.decidedAt = status === 'open' ? null : new Date().toISOString();
    row.decidedBy = gate.user.name || null;
    if (body && body.note) row.note = String(body.note).slice(0, 2000);
    write(doc);
    return reply(200, { success: true, report: reportRow(row) });
  }

  /* ── GET /roadmaps ────────────────────────────────────────────────────────
   * The plans this account holds, each with its own progress, ported from
   * backend/routes/roadmap.api.routes.js and backend/lib/roadmap-progress.js. The table is
   * user_roadmaps (track, payload); here it is this document's `roadmaps`.
   *
   * A row's figure is the stored plan's own: `ids` are the plan's boxes in order and `done` is the
   * student's record that a box is finished, so "2 of 5" is read off the payload rather than
   * invented. A box whose id starts `ach:` is an achievement on the canvas - finished by
   * definition - so it is left out of both halves of the count, exactly as the canvas leaves it
   * out; counting it would read as a box that is never done. `percent` is null for a plan with no
   * boxes, which is not 0 and not 100.
   */
  function roadmapProgress(payload) {
    var ids = payload && Array.isArray(payload.ids) ? payload.ids : [];
    ids = ids.map(function (id) { return String(id); }).filter(function (id) { return id && id.indexOf('ach:') !== 0; });
    if (!ids.length) return { boxes: 0, done: 0, percent: null };
    var doneMap = payload && payload.done && typeof payload.done === 'object' ? payload.done : {};
    var done = ids.filter(function (id) {
      return Object.prototype.hasOwnProperty.call(doneMap, id) && doneMap[id];
    }).length;
    return { boxes: ids.length, done: done, percent: Math.round((done * 100) / ids.length) };
  }

  function roadmapsList(token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    var mine = (doc.roadmaps || []).filter(function (r) { return r && r.userId === user.id; });
    var rows = mine.map(function (row) {
      var payload = row.doc && typeof row.doc === 'object' ? row.doc : null;
      var progress = roadmapProgress(payload);
      return {
        track: row.track || (payload && payload.track) || null,
        boxes: progress.boxes,
        done: progress.done,
        percent: progress.percent,
        empty: progress.boxes === 0,
        /* this store keeps no separate created/updated stamps: the plan it holds is the plan, and
           a date it never recorded is null rather than today */
        savedAt: null,
        updatedAt: null,
        updatedAtMs: null
      };
    }).sort(function (a, b) { return String(a.track || '').localeCompare(String(b.track || '')); });
    var boxes = rows.reduce(function (sum, r) { return sum + r.boxes; }, 0);
    var done = rows.reduce(function (sum, r) { return sum + r.done; }, 0);
    return reply(200, {
      success: true,
      mode: 'demo',
      count: rows.length,
      roadmaps: rows,
      totals: { roadmaps: rows.length, boxes: boxes, done: done, percent: boxes ? Math.round((done * 100) / boxes) : null }
    });
  }

  /* ── GET /saves/summary ───────────────────────────────────────────────────
   * The saved list counted by type, ported from backend/routes/social.api.routes.js GET
   * /saves/summary. The table is saved_items grouped by item_type; here it is this document's
   * `saves`. Every type the product has is answered, with 0 where nothing was saved under it, so a
   * page can draw the four figures without deciding which of them to leave out - and `lastSavedAt`
   * is the newest row of that type, or null when there is none.
   */
  var SAVED_TYPES = ['course', 'internship', 'job', 'provider'];

  function savesSummary(token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    var mine = (doc.saves || []).filter(function (r) { return r && r.userId === user.id; });
    var types = SAVED_TYPES.map(function (type) {
      var rows = mine.filter(function (r) { return String(r.itemType) === type; });
      var newest = rows.map(function (r) { return String(r.createdAt || ''); }).filter(Boolean).sort().pop() || null;
      return { type: type, count: rows.length, lastSavedAt: newest };
    });
    var counts = {};
    types.forEach(function (entry) { counts[entry.type] = entry.count; });
    return reply(200, {
      success: true,
      mode: 'demo',
      total: types.reduce(function (sum, entry) { return sum + entry.count; }, 0),
      counts: counts,
      types: types
    });
  }

  /* ── GET /badges ──────────────────────────────────────────────────────────
   * The badge set, ported from backend/routes/badges.api.routes.js: ten thresholds over rows the
   * product already stores, each answer carrying the count it read and the table it read it from,
   * so a badge that is not earned can be checked rather than believed. Nothing is stored and no
   * badge is awarded by hand, so deleting a row drops its badge on the next read.
   *
   * course-verified reads the same rows as the achievements strip's "checked at the issuer": an
   * achievement whose evidence the account marked issuer_checked. The badge and the strip are then
   * one number from one rule instead of two rules that happen to agree.
   *
   * profile_publications has no rows in this store - nothing on this build publishes a profile -
   * so that badge answers 0 and names the table it would have read. That is the truth about this
   * browser, and it is visible rather than hidden.
   */
  function badgeSet(doc, user) {
    var mine = function (list) {
      return (list || []).filter(function (r) { return r && achievementOwner(r) === user.id; });
    };
    var saves = mine(doc.saves);
    var applications = mine(doc.applications);
    var roadmaps = mine(doc.roadmaps);
    var achievements = mine(doc.achievements);
    var follows = mine(doc.follows);
    var evidence = achievements.map(function (r) { return evidenceOf(r); });
    var withEvidence = achievements.filter(function (r, i) { return evidence[i].present; });
    var issuerChecked = achievements.filter(function (r, i) { return evidence[i].issuer_checked; });

    function dayOf(row) {
      var text = String((row && (row.createdAt || row.created_at)) || '');
      return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : null;
    }
    /* The target-th row's own date, in date order: the day the count reached the target, not the
       day this endpoint first looked. */
    function countAndDate(rows, target) {
      var ordered = rows.slice().sort(function (a, b) {
        return String((a.createdAt || a.created_at) || '').localeCompare(String((b.createdAt || b.created_at) || ''));
      });
      return { current: ordered.length, at: ordered.length >= target ? dayOf(ordered[target - 1]) : null };
    }

    var finishedPlans = roadmaps.filter(function (r) {
      var steps = r && r.doc && Array.isArray(r.doc.steps) ? r.doc.steps : [];
      if (!steps.length) return false;
      return steps.every(function (step) { return step && (step.done === true || step.completed === true); });
    });

    var measured = [
      { key: 'first-save', label: 'First save', description: 'Saved a course, internship or job.', tier: 'bronze', target: 1, unit: 'saved item', evidence: { table: 'saved_items', column: 'created_at', where: 'user_id = the account' }, read: countAndDate(saves, 1) },
      { key: 'first-application', label: 'First application', description: 'Applied to one opportunity.', tier: 'bronze', target: 1, unit: 'application', evidence: { table: 'applications', column: 'submitted_at', where: 'user_id = the account' }, read: countAndDate(applications, 1) },
      { key: 'five-applications', label: 'In the running', description: 'Applied to five opportunities.', tier: 'silver', target: 5, unit: 'applications', evidence: { table: 'applications', column: 'submitted_at', where: 'user_id = the account' }, read: countAndDate(applications, 5) },
      { key: 'plan-started', label: 'Plan started', description: 'Saved a roadmap for a track.', tier: 'bronze', target: 1, unit: 'roadmap', evidence: { table: 'user_roadmaps', column: 'created_at', where: 'user_id = the account' }, read: { current: roadmaps.length, at: null } },
      { key: 'plan-completed', label: 'Plan finished', description: 'Finished every box on a saved roadmap.', tier: 'gold', target: 1, unit: 'finished roadmap', evidence: { table: 'user_roadmaps', column: 'updated_at', where: 'user_id = the account, payload done = payload boxes' }, read: { current: finishedPlans.length, at: null } },
      { key: 'course-verified', label: 'Course verified', description: 'Recorded a course completion that was verified.', tier: 'silver', target: 1, unit: 'verified course', evidence: { table: 'student_achievements', column: 'created_at', where: 'account_id = the account AND evidence.issuer_checked' }, read: countAndDate(issuerChecked, 1) },
      { key: 'achievement-recorded', label: 'On the record', description: 'Added an achievement or a certificate.', tier: 'bronze', target: 1, unit: 'achievement', evidence: { table: 'student_achievements', column: 'created_at', where: 'account_id = the account' }, read: countAndDate(achievements, 1) },
      { key: 'achievement-evidence', label: 'Proof kept', description: 'Three achievements with evidence attached.', tier: 'gold', target: 3, unit: 'achievements with evidence', evidence: { table: 'student_achievements', column: 'created_at', where: 'account_id = the account AND evidence present' }, read: countAndDate(withEvidence, 3) },
      { key: 'profile-published', label: 'Profile published', description: 'Published a profile link a company can open.', tier: 'silver', target: 1, unit: 'published profile', evidence: { table: 'profile_publications', column: 'published_at', where: 'account_id = the account AND revoked_at IS NULL' }, read: { current: 0, at: null } },
      { key: 'follows-three', label: 'Following', description: 'Followed three providers, tracks or companies.', tier: 'bronze', target: 3, unit: 'follows', evidence: { table: 'follows', column: 'created_at', where: 'user_id = the account' }, read: countAndDate(follows, 3) }
    ].map(function (b) {
      return {
        key: b.key,
        label: b.label,
        description: b.description,
        tier: b.tier,
        target: b.target,
        unit: b.unit,
        current: Number(b.read.current || 0),
        earned: Number(b.read.current || 0) >= b.target,
        earnedAt: b.read.at || null,
        evidence: b.evidence
      };
    });

    return {
      success: true,
      mode: 'demo',
      accountId: user.id,
      earned: measured.filter(function (b) { return b.earned; }).length,
      total: measured.length,
      badges: measured,
      computedAt: new Date().toISOString()
    };
  }

  function badgesList(token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    return reply(200, badgeSet(doc, user));
  }

  /* ── GET /threads ─────────────────────────────────────────────────────────
   * A conversation between two accounts is a row only a server can hold: the student's panel
   * writes to this browser (js/messages.js, on the static build) and an administrator on another
   * machine cannot read that. So the list here is empty and says why, rather than listing
   * nothing with no explanation. */
  function threadsList(token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    return reply(200, {
      success: true,
      mode: 'demo',
      count: 0,
      threads: [],
      note: 'A conversation between two accounts needs a server: on this build each account\'s messages stay in the browser that wrote them.'
    });
  }

  /* ── achievements ─────────────────────────────────────────────────────────
   * The achievements card on the account pages saves to the account, and on this build the
   * account is this browser's store - the same place its saves and applications live. It used to
   * post to a host with no server and answer 404, so the card said "Not saved: The account
   * answered 404." for a record it had every means to keep. The shape is the server's
   * (backend/routes/achievements.api.routes.js achievementOut), so the card reads one record
   * whether the row came from here or from MySQL. */
  /* A row on this document can be in either of two shapes. This file writes camelCase rows keyed
     userId; the build before it wrote the server's own snake_case row keyed user_id. They are the
     same record, so the reader takes either: a student's own achievement must not disappear from
     their card because of which build wrote it. */
  function achievementOwner(r) {
    return (r && (r.userId || r.user_id)) || null;
  }

  function dayOnly(value) {
    var text = String(value === null || value === undefined ? '' : value);
    return text ? text.slice(0, 10) : '';
  }

  /* The evidence block the account's rows carry (backend/routes/achievements.api.routes.js):
     kind, present, issuer_checked, issuer, issuer_page. This build has no server to compute it, so
     the demo store computes it the way a server does, from the row it holds - and the page then
     reads the answer instead of testing the URL again. That is what lets the strip's
     "checked at the issuer" and a badge's count be the same number: one rule, one answer, and the
     page only prints it.
     The rule itself is the page's own (js/achievements.js exports checkLink, and
     tests/achievements.test.js fails when its issuer list drifts from the backend's), so there is
     one copy of it in this bundle rather than two. */
  function evidenceOf(r) {
    var url = String(r.link || r.evidence_url || '');
    var kept = !!(r.file && (r.file.kept === undefined ? r.file.data : r.file.kept));
    var kind = url && kept ? 'both' : url ? 'link' : kept ? 'file' : 'none';
    var out = { kind: kind, present: kind !== 'none', issuer_checked: false, issuer: null, issuer_page: null };
    if (!url) return out;
    var check = null;
    try {
      if (window.HYT_ACHIEVEMENTS && typeof window.HYT_ACHIEVEMENTS.checkLink === 'function') {
        check = window.HYT_ACHIEVEMENTS.checkLink(url, r.issuer);
      }
    } catch (err) { check = null; }
    if (check) {
      out.issuer_checked = !!check.checked;
      out.issuer = check.issuer || null;
      out.issuer_page = check.page || null;
    }
    return out;
  }

  function achievementRow(r) {
    var file = r.file && r.file.name ? r.file : null;
    return {
      id: r.id,
      title: r.title,
      issuer: r.issuer || '',
      profile_kind: r.profileKind || r.profile_kind || null,
      finished: r.finished || '',
      completed_on: dayOnly(r.completedOn || r.completed_on),
      started_on: dayOnly(r.startedOn || r.started_on),
      ended_on: dayOnly(r.endedOn || r.ended_on),
      hours: r.hours === null || r.hours === undefined || r.hours === '' ? null : Number(r.hours),
      evidence_type: r.evidenceType || r.evidence_type || 'none',
      evidence_url: r.link || r.evidence_url || '',
      /* what the row proves, decided once, here */
      evidence: evidenceOf(r),
      /* `kept` is this file's word for "the bytes are here"; a row written by the earlier build
         carries the bytes without it, so the answer is read off the bytes themselves. */
      file: file
        ? {
            name: file.name,
            type: file.type || '',
            size: Number(file.size) || 0,
            kept: file.kept === undefined ? !!file.data : !!file.kept,
            data: file.data || ''
          }
        : null,
      created_at: r.createdAt || r.created_at || null
    };
  }

  function achievementsList(query, token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    var publicOnly = String((query && query.profile) || '') === '1' || String((query && query.profile) || '') === 'public';
    var rows = doc.achievements
      .filter(function (r) { return achievementOwner(r) === user.id; })
      .filter(function (r) { return !publicOnly || !!r.profileKind; })
      .sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); })
      .map(achievementRow);
    return reply(200, { success: true, mode: 'demo', scope: publicOnly ? 'public' : 'all', count: rows.length, achievements: rows });
  }

  /* The same refusals the API makes: a title is required, a link has to be https, a file has to
     arrive as a base64 data URL and fit. A record that fails one of them is refused, not stored
     with the field quietly dropped. */
  function achievementsAdd(body, token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    var title = String(body.title || '').trim().slice(0, 120);
    if (!title) return fail(400, 'An achievement needs a title.');
    var kind = body.profile_kind;
    if (kind != null && kind !== '' && kind !== 'achievement' && kind !== 'certificate') {
      return fail(400, 'A profile item must be an achievement or a certificate.');
    }
    var link = String(body.link || body.evidence_url || '').trim().slice(0, 500);
    if (link && !/^https:\/\/[^\s]+$/i.test(link)) return fail(400, 'A verification link has to start with https://.');
    var file = body.file && typeof body.file === 'object' && body.file.name ? body.file : null;
    var kept = null;
    if (file) {
      var data = typeof file.data === 'string' ? file.data : '';
      if (data && !/^data:[a-z0-9.+-]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i.test(data)) {
        return fail(400, 'The certificate has to arrive as a base64 data URL.');
      }
      kept = {
        name: String(file.name).slice(0, 140),
        type: String(file.type || ''),
        size: Number(file.size) || 0,
        kept: !!data,
        data: data
      };
    }
    var row = {
      id: nextId(doc, 'achievement'),
      userId: user.id,
      title: title,
      issuer: String(body.issuer || '').trim().slice(0, 80),
      profileKind: kind === '' ? null : (kind || null),
      finished: /^\d{4}(-\d{2}){0,2}$/.test(String(body.finished || '')) ? String(body.finished) : '',
      completedOn: /^\d{4}-\d{2}-\d{2}$/.test(String(body.completed_on || '')) ? String(body.completed_on) : '',
      startedOn: /^\d{4}-\d{2}-\d{2}$/.test(String(body.started_on || '')) ? String(body.started_on) : '',
      endedOn: /^\d{4}-\d{2}-\d{2}$/.test(String(body.ended_on || '')) ? String(body.ended_on) : '',
      hours: body.hours === null || body.hours === undefined || String(body.hours).trim() === ''
        ? null : (isFinite(Number(body.hours)) ? Math.round(Number(body.hours) * 10) / 10 : null),
      link: link,
      file: kept,
      evidenceType: link ? 'link' : (kept && kept.kept ? 'file' : 'none'),
      createdAt: new Date().toISOString()
    };
    doc.achievements.push(row);
    var stored = write(doc);
    if (!stored) {
      /* The row is in the answer but not in the store: saying it was saved would be the lie this
         card was built to remove. */
      return fail(507, 'This browser had no room for that record, so it was not saved.');
    }
    return reply(201, { success: true, mode: 'demo', achievement: achievementRow(row) });
  }

  function achievementsRemove(id, token) {
    var doc = read();
    var user = userFor(doc, token);
    if (!user) return fail(401, 'Authentication required.');
    var before = doc.achievements.length;
    doc.achievements = doc.achievements.filter(function (r) {
      return !(achievementOwner(r) === user.id && String(r.id) === String(id));
    });
    /* The API's own answer, word for word: an id that is not yours reads exactly like an id that
       never existed, and the body names what was removed. */
    if (doc.achievements.length === before) return fail(404, 'No achievement of yours has that id.');
    write(doc);
    return reply(200, { success: true, mode: 'demo', removed: String(id) });
  }

  /* ── the one entry point ────────────────────────────────────────────────── */

  function parse(path) {
    var raw = String(path || '');
    var at = raw.indexOf('?');
    var query = {};
    if (at >= 0) {
      var params = new URLSearchParams(raw.slice(at + 1));
      params.forEach(function (value, key) { query[key] = value; });
      raw = raw.slice(0, at);
    }
    return { path: raw.replace(/\/+$/, '') || '/', query: query };
  }

  function send(method, path, bodyText) {
    var m = String(method || 'GET').toUpperCase();
    var target = parse(path);
    var body = null;
    if (bodyText) {
      try {
        body = JSON.parse(bodyText);
      } catch (err) {
        return Promise.resolve(fail(400, 'The request body was not valid JSON.'));
      }
    }
    var token = readToken();

    if (target.path === '/health') {
      return Promise.resolve(reply(200, { success: true, mode: 'demo', note: 'No server: this is the browser demo session.' }));
    }
    if (target.path === '/auth/register' && m === 'POST') return register(body || {});
    if (target.path === '/auth/login' && m === 'POST') return login(body || {});
    if (target.path === '/demo/admin' && m === 'POST') return createDemoAdmin();
    if (target.path === '/auth/me' && m === 'GET') {
      var doc = read();
      var user = userFor(doc, token);
      if (!user) return Promise.resolve(fail(401, 'Authentication required.'));
      return Promise.resolve(reply(200, { success: true, user: publicUser(user) }));
    }
    if (target.path === '/provider/me' && m === 'GET') return providerMe(token);
    if (target.path === '/provider/courses' && m === 'GET') return providerCourses(token, target.query);
    if (target.path === '/auth/logout') {
      var out = read();
      out.sessions = out.sessions.filter(function (s) { return s.token !== token; });
      write(out);
      return Promise.resolve(reply(200, { success: true, loggedOut: true }));
    }
    if (target.path === '/auth/profile' && (m === 'PATCH' || m === 'PUT')) {
      return Promise.resolve(profilePatch(body || {}, token));
    }
    if (target.path === '/auth/onboarding' && m === 'PUT') {
      return Promise.resolve(onboardingPut(body || {}, token));
    }
    if (target.path === '/auth/cv' && m === 'PUT') return Promise.resolve(cvPut(body || {}, token));
    if (target.path === '/auth/cv' && m === 'GET') return Promise.resolve(cvGet(token));
    if (target.path === '/auth/account' && m === 'DELETE') return accountDelete(body || {}, token);
    if (target.path === '/auth/sessions' && m === 'GET') return Promise.resolve(sessionsList(token));
    if (target.path === '/auth/sessions/revoke' && m === 'POST') return Promise.resolve(sessionRevoke(body || {}, token));
    if (target.path === '/auth/password' && m === 'POST') return changePassword(body || {}, token);
    if (target.path === '/auth/forgot') {
      return Promise.resolve(notInDemo('A password reset email'));
    }
    if (target.path === '/auth/reset') {
      return Promise.resolve(notInDemo('Setting a password from an email link'));
    }
    if (target.path === '/auth/admin/provision') {
      return Promise.resolve(fail(403, 'Admin accounts are provisioned by the server, and this build has none. ' + NOT_IN_DEMO));
    }
    if (target.path === '/saves') {
      if (m === 'GET') return Promise.resolve(savesList(target.query, token));
      if (m === 'POST') return Promise.resolve(savesAdd(body || {}, token));
    }
    if (/^\/saves\/[^/]+$/.test(target.path) && m === 'DELETE') {
      return Promise.resolve(savesRemove(decodeURIComponent(target.path.split('/')[2]), token));
    }
    if (target.path === '/applications') {
      if (m === 'GET') return Promise.resolve(applicationsList(token));
      if (m === 'POST') return Promise.resolve(applicationsAdd(body || {}, token));
    }
    if (/^\/applications\/[^/]+\/status$/.test(target.path)) {
      return Promise.resolve(notInDemo('Changing an application status'));
    }
    if (target.path === '/follows') {
      if (m === 'GET') return Promise.resolve(followsList(token));
      if (m === 'POST') return Promise.resolve(followsAdd(body || {}, token));
    }
    if (/^\/follows\/[^/]+(\/[^/]+)?$/.test(target.path) && m === 'DELETE') {
      return Promise.resolve(followsRemove(target.path, token));
    }
    if (target.path === '/roadmap') {
      if (m === 'GET') return Promise.resolve(roadmapGet(target.query, token));
      if (m === 'PUT' || m === 'POST') return Promise.resolve(roadmapPut(body || {}, token));
    }
    if (target.path === '/cv/analyze' && m === 'POST') return cvAnalyze(body || {});
    /* Two lists a signed-in page asks for on every load. Neither has anything in it here, and
       an empty list is the true answer: this browser has no server rows and no follows. It is
       also quiet, where a 404 from the static host on every page load is not. */
    if (target.path === '/notifications' && m === 'GET') {
      return Promise.resolve(reply(200, { success: true, count: 0, notifications: [] }));
    }
    if (target.path === '/notifications/read-all' && m === 'POST') {
      return Promise.resolve(reply(200, { success: true, marked: 0 }));
    }
    if (target.path === '/follows' && m === 'GET') {
      return Promise.resolve(reply(200, { success: true, count: 0, follows: [] }));
    }
    if (target.path === '/notifications' || target.path === '/notifications/read-all' || target.path === '/follows') {
      return Promise.resolve(notInDemo('That'));
    }

    /* The console's own reads, the report loop and the account's own achievements. Each is
       answered from this browser's store, or from a file this build ships, by the section above;
       none of them is a page's guess about what a server would have said. */
    if (target.path === '/admin/users' && m === 'GET') return Promise.resolve(adminUsers(token, target.query));
    if (target.path === '/admin/stats' && m === 'GET') return adminStats(token);
    if (target.path === '/admin/providers' && m === 'GET') return adminProviders(token, target.query);
    if (target.path === '/admin/courses' && m === 'GET') return adminCourses(token, target.query);
    if ((target.path === '/admin/reports' || target.path === '/reports') && m === 'GET') {
      return Promise.resolve(reportsList(token, target.query));
    }
    if (target.path === '/reports' && m === 'POST') return Promise.resolve(reportsAdd(body || {}, token));
    if (/^\/reports\/[^/]+$/.test(target.path) && (m === 'PATCH' || m === 'PUT')) {
      return Promise.resolve(reportsPatch(decodeURIComponent(target.path.split('/')[2]), body || {}, token));
    }
    if (/^\/admin\/courses\/[^/]+\/visibility$/.test(target.path) && (m === 'PATCH' || m === 'PUT')) {
      return Promise.resolve(adminCourseVisibility(decodeURIComponent(target.path.split('/')[3]), body || {}, token));
    }
    if (/^\/providers\/[^/]+\/status$/.test(target.path) && (m === 'PATCH' || m === 'PUT')) {
      return Promise.resolve(adminProviderStatus(decodeURIComponent(target.path.split('/')[2]), body || {}, token));
    }
    if (target.path === '/providers' && m === 'GET') return providersList(target.query, token);
    if (/^\/reports\/[^/]+\/reply$/.test(target.path) && m === 'POST') {
      /* A reply is a message in the reporter's support conversation, and a conversation needs two
         accounts on one store. The report itself is recorded here; the reply says what it needs
         instead of failing with the generic sentence. */
      return Promise.resolve(fail(501, 'A reply goes into the reporter\'s support conversation, which needs a server: on this build each account\'s messages stay in the browser that wrote them. The report itself is recorded here.'));
    }
    if (target.path === '/threads' && m === 'GET') return Promise.resolve(threadsList(token));
    if (target.path === '/badges' && m === 'GET') return Promise.resolve(badgesList(token));
    if (target.path === '/roadmaps' && m === 'GET') return Promise.resolve(roadmapsList(token));
    if (target.path === '/saves/summary' && m === 'GET') return Promise.resolve(savesSummary(token));
    if (target.path === '/achievements' && m === 'GET') return Promise.resolve(achievementsList(target.query, token));
    if (target.path === '/achievements' && m === 'POST') return Promise.resolve(achievementsAdd(body || {}, token));
    if (/^\/achievements\/[^/]+$/.test(target.path) && m === 'DELETE') {
      return Promise.resolve(achievementsRemove(decodeURIComponent(target.path.split('/')[2]), token));
    }

    /* The publish-and-approve loop, on this store. Every verb below is the one the pages
       already call, answered from the same document the directories read, so a posting that is
       approved here is the row a student's page merges in. */
    if (target.path === '/opportunities' && m === 'POST') return createPosting(body || {}, token);
    if (target.path === '/opportunities/mine' && m === 'GET') return myPostings(token);
    /* The employer's own row, edited or taken down. Two verbs, and the page calls both of them:
       PATCH from Save Changes on the form, DELETE from the row's Delete after its confirmation. */
    if (/^\/opportunities\/[^/]+$/.test(target.path)) {
      var ownId = decodeURIComponent(target.path.split('/')[2]);
      if (m === 'PATCH' || m === 'PUT') return updatePosting(ownId, body || {}, token);
      if (m === 'DELETE') return deletePosting(ownId, token);
    }
    if (target.path === '/employer/approvals' && m === 'GET') return employerApprovals(token);
    if (target.path === '/approvals' && m === 'GET') return approvalsList(token);
    if (/^\/approvals\/[^/]+$/.test(target.path)) {
      var decidedId = decodeURIComponent(target.path.split('/').pop());
      if (m === 'PATCH' || m === 'PUT' || m === 'POST') return approvalDecision(decidedId, body || {}, token);
    }

    /* No endpoint name ever reaches the reader: the sentence names the job the control does,
       and an unknown path falls back to the plainest version of the same sentence. */
    var PHRASES = {
      '/opportunities': 'Posting a job',
      '/opportunities/mine': 'Your postings',
      '/employer/applicants': 'The applicant list',
      '/employer/approvals': 'The approval queue',
      '/approvals': 'The approval queue',
      '/reports': 'Sending a report',
      '/messages': 'Support messages',
      '/threads': 'Support messages',
      '/sessions': 'Signed-in devices',
      '/profile': 'Saving a profile',
      '/stats': 'The platform numbers'
    };
    return Promise.resolve(notInDemo(PHRASES[target.path] || 'That'));
  }

  function readToken() {
    try {
      return window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || '';
    } catch (err) {
      return '';
    }
  }

  function active() {
    if (!window.HYT_API_CONFIG || window.HYT_API_CONFIG.useServer) return false;
    /* A page the app served over http asked its own origin for the API and got no answer. That is a
       server that is not answering, not a static build, and answering its sign-in from this browser
       would sign the person in to nothing: the account, the saves and the applications would live in
       localStorage while every page said the site was fine. The demo is for a page that never had a
       server to ask - opened from disk, or served by the static host - where the probe never ran. */
    var probe = window.HYT_API_CONFIG.apiProbe;
    /* No answer at all is a server that should be answering and is not. An answer with a status is
       a host that answered and has no API at that address - the static host, where /api/v1/ping is
       a 404 - and that is exactly the page the demo is for. Gating on `attempted` alone turned the
       static host off as well, so the whole demo session died on every static page. */
    if (probe && probe.attempted && !probe.status) return false;
    return storageWorks();
  }

  /* Not every caller goes through apiRequest or HYT_SERVER.request. The follow button, the
     notification bell, the roadmap graph and the support panel each call fetch() on the API
     path themselves. On a page with no server those calls used to stop early because there was
     no token; with a session there is a token, so they would be sent to a host that answers
     nothing, and a page load would show failed requests in the console.

     So the same adapter answers them, at the transport they already use. The wrapper is
     installed only when active() is true, only for URLs on the API path, and the original
     fetch is called for everything else. A page with a server behind it never reaches this
     code at all. */
  var shimInstalled = false;

  function apiPathOf(url) {
    var raw = String(url || '');
    var base = String((window.HYT_API_CONFIG && window.HYT_API_CONFIG.baseUrl) || '/api/v1').replace(/\/+$/, '');
    var absolute = null;
    try {
      absolute = new URL(raw, window.location.href);
    } catch (err) {
      return null;
    }
    if (absolute.origin !== window.location.origin) return null;
    var path = absolute.pathname;
    if (path.indexOf(base) !== 0) return null;
    return path.slice(base.length) + absolute.search;
  }

  function installFetch() {
    if (shimInstalled || typeof window.fetch !== 'function') return;
    shimInstalled = true;
    var realFetch = window.fetch;
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : ((input && input.url) || '');
      var path = apiPathOf(url);
      if (path === null) return realFetch.apply(window, arguments);
      var method = (init && init.method) || (input && input.method) || 'GET';
      return send(method, path, init && init.body);
    };
  }

  if (active()) installFetch();

  window.HYT_LOCAL_API = {
    /* true only on a page with no server behind it, and only when this browser can keep a
       session at all. Every surface asks this instead of asking about useServer directly. */
    active: active,
    /* Whether this browser can keep a session at all. `active()` answers a different question - can
       the demo run here - and folds in the probe, so a page that needs to say WHY nothing can be
       saved has to ask this one instead of guessing that the server is at fault. */
    canKeepSession: storageWorks,
    /* Whether a token is still a session here: the one answer api.js reconciles the page's
       signed-in appearance against, so a token the store no longer knows cannot be drawn as
       an account. */
    sessionLive: sessionLive,
    /* The transport: the same request the pages already make, answered from localStorage.
       apiRequest and server-mode.request hand their call here and keep their own handling of
       the answer, so nothing about how a page reads a response changes. */
    send: send,
    /* The reader half: the rows a directory page merges in, and one row by id for a details
       page. Both are synchronous reads of the same document the verbs above write. */
    postings: function () { try { return liveRows(read()); } catch (e) { return []; } },
    postingById: function (id) {
      try {
        var rows = liveRows(read());
        for (var i = 0; i < rows.length; i += 1) if (String(rows[i].id) === String(id)) return rows[i];
      } catch (e) {}
      return null;
    },
    demoAdmin: { email: 'admin@demo.huntyourtrack.local', password: DEMO_ADMIN_PASSWORD },
    demoAccounts: DEMO_ACCOUNTS.map(function (a) {
      return { email: a.email, role: a.role, password: a.role === 'admin' ? DEMO_ADMIN_PASSWORD : DEMO_PASSWORD, asksFirst: Boolean(a.asksFirst) };
    }),
    key: KEY
  };
})(window);
