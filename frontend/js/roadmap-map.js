/* HuntYourTrack · the connection map
   One canvas where the things a person has saved meet the things those lead to: the
   courses they saved, the providers who publish them (and the providers they follow),
   the skills those courses teach, and the live postings that ask for those skills.

   Three rules this file keeps:

   1. It reads what the site already stores. Saves are HYT_CATALOG.getFavorites() (the
      one store every card's bookmark writes), follows are HYT_FOLLOWS, and saved jobs
      are the key the jobs page writes. No second store, no API call: the catalogue is
      the file this page already fetched, and the postings are read once, on demand.

   2. Every line says why it is there. An edge carries a sentence ("this course teaches
      Python", "this posting asks for Python"), and hovering or tapping it prints that
      sentence. There is no unexplained line on this canvas.

   3. The layout is computed, never random. Four columns, ordered by the barycentre of
      each node's neighbours, so two courses that share a skill sit together and a
      course sits beside the postings its skills reach. The same graph redraws in the
      same place on reload because nothing about it is stored or sampled.

   A visitor who has saved nothing is the common case, not the edge case: with an empty
   store the map draws a deterministic sample taken from the catalogue itself, every
   node of it marked "sample", so the surface is worth looking at before anything is
   saved and never claims a save that did not happen. */
(function () {
  'use strict';

  var DATA_BASE = (function () { return /\/pages\//.test(location.pathname) ? '../data/' : 'data/'; })();
  var NS = 'http://www.w3.org/2000/svg';

  /* Card geometry is fixed per kind rather than measured, so the layout is a pure
     function of the graph: the same nodes always land on the same coordinates, and a
     node added later re-flows the columns instead of nudging everything off-centre. */
  var W = { provider: 190, course: 250, skill: 200, job: 250 };
  var H = { provider: 88, course: 128, skill: 88, job: 112 };
  var COLS = ['provider', 'course', 'skill', 'job'];
  var COL_GAP = 96, ROW_GAP = 20;
  var MAX_COURSES = 14, MAX_PROVIDERS = 8, MAX_JOBS = 12, PER_SKILL_JOBS = 2;
  var MAX_GAP_SKILLS = 3;

  var state = {
    built: false, loading: false, tab: false,
    catalogue: null, jobs: null, opps: null, graph: null,
    view: { x: 24, y: 24, k: 1 },
    focus: null, tip: null, seeded: false, saves: null, note: '',
    /* Which graph this canvas is drawing. 'plan' is the student's own project - the boxes and the
       arrows the plan stores - and it is what the Join boxes tab shows; 'catalogue' is what he has
       saved, joined by skill, and it lives on its own Explore tab. One canvas, one press, two
       graphs: the press means the same thing on both. */
    mode: 'plan', paintedMode: ''
  };
  var el = {};
  var nodeEls = {};
  var edgeEls = {};
  var pan = null, pinch = null, pointers = {};
  /* whether the reader has moved the view themselves: false until they zoom, pan or press Fit */
  state.viewTouched = false;
  /* the box being dragged, and the box whose removal the rail is asking to confirm */
  var dragNode = null;
  var suppressClick = 0;
  state.confirmRemove = null;

  /* ── small helpers ───────────────────────────────────────────────────────── */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
    });
  }

  function readJson(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }

  function clamp(k) { return Math.max(0.3, Math.min(2.2, k || 1)); }

  /* An animation is a courtesy, not a requirement: a reader who asked their system for less motion
     gets the arrow where it belongs without it travelling there. */
  function motionOff() {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }

  /* The scale at which the smallest word inside a card is drawn at 12px, measured from the cards
     as they are drawn rather than guessed. The map used to open at a width fit, which at 1280 is
     47% and draws that word at 4.4px: a picture of a map, not a map. Fit stays as the way back. */
  function readingScale() {
    var host = document.getElementById('hyt-map');
    if (!host) return 1;
    var smallest = 0;
    var nodes = host.querySelectorAll('.hyt-map-card *');
    for (var i = 0; i < nodes.length; i += 1) {
      var node = nodes[i];
      if (node.children.length) continue;
      if (!String(node.textContent || '').trim()) continue;
      var px = parseFloat(window.getComputedStyle(node).fontSize) || 0;
      if (px && (!smallest || px < smallest)) smallest = px;
    }
    if (!smallest) return 1;
    return clamp(12 / smallest);
  }

  /* The same switch every save on the site reads: with no server and no demo session a
     browser list is not a save, and the map must not draw one as if it were. */
  function savesAreReal() {
    return !(window.HYT_API_REQUIRED && window.HYT_API_REQUIRED.off());
  }

  function currentEmail() {
    var user = null;
    try {
      if (window.HYT_CATALOG && typeof window.HYT_CATALOG.getCurrentUser === 'function') user = window.HYT_CATALOG.getCurrentUser();
    } catch (e) { user = null; }
    if (!user) {
      try {
        var raw = window.sessionStorage.getItem('hyt_session_user') || window.localStorage.getItem('hyt_session_user') || window.localStorage.getItem('hyt_user');
        user = raw ? JSON.parse(raw) : null;
      } catch (e) { user = null; }
    }
    return String((user && (user.email || user.username)) || '').toLowerCase();
  }

  /* ── what the person has saved ───────────────────────────────────────────── */

  function readSaves() {
    var saves = { courses: [], opportunities: [], jobs: [], follows: [] };
    if (!savesAreReal()) return saves;
    try {
      if (window.HYT_CATALOG && typeof window.HYT_CATALOG.getFavorites === 'function') {
        var favs = window.HYT_CATALOG.getFavorites() || {};
        saves.courses = (favs.courses || []).map(String);
        saves.opportunities = (favs.opportunities || []).map(String);
      }
    } catch (e) { /* the map draws a sample instead */ }
    /* a posting saved before the browser and the server shared one id rule reads `job-<slug>`;
       the store translates those once, when the postings are loaded (catalog-store's
       migrateLegacyJobSaves), so an old save is a save here and not a dead id */
    var jobsKey = (window.HYT_USER_STATE && typeof window.HYT_USER_STATE.scopedKey === 'function')
      ? window.HYT_USER_STATE.scopedKey('hyt_job_saved_v1')
      : 'hyt_job_saved_v1_guest';
    var jobs = readJson(jobsKey, []);
    if (Array.isArray(jobs)) saves.jobs = jobs.map(String);
    try {
      if (window.HYT_FOLLOWS && typeof window.HYT_FOLLOWS.getAll === 'function') {
        var email = currentEmail();
        saves.follows = (window.HYT_FOLLOWS.getAll() || []).filter(function (row) {
          if (!row || !row.target) return false;
          var type = String(row.targetType || 'provider').toLowerCase();
          if (type && type !== 'provider' && type !== 'company' && type !== 'employer') return false;
          if (!email) return true;
          return String(row.userEmail || '').toLowerCase() === email;
        }).map(function (row) { return String(row.target); });
      }
    } catch (e) { saves.follows = []; }
    return saves;
  }

  /* Everything a person saved that this map could draw something from. An internship or an
     opportunity was read out of the store and then never counted, so an account whose only saves
     were internships was told "Nothing is saved in this browser yet" while it held three. */
  function savedCount(saves) {
    return saves.courses.length + saves.opportunities.length + saves.jobs.length + saves.follows.length;
  }

  /* ── the two files the map needs ─────────────────────────────────────────── */

  function fetchJson(url) {
    if (window.HYT_FETCH_JSON) return window.HYT_FETCH_JSON(url);
    return window.fetch(url).then(function (r) { return r.json(); });
  }

  function loadCatalogue() {
    if (state.catalogue) return Promise.resolve(state.catalogue);
    return fetchJson(DATA_BASE + 'courses-catalog.json').then(function (data) {
      var rows = Array.isArray(data) ? data : (data && data.courses) || [];
      var byId = {};
      rows.forEach(function (c) { if (c && c.id) byId[String(c.id)] = c; });
      // A saved roadmap node stores an id, and that id may have been merged into another row.
      // Register both key shapes so a node saved before the merge keeps its name and keeps opening.
      if (window.HYT_COURSE_ALIASES) {
        Object.keys(window.HYT_COURSE_ALIASES).forEach(function (old) {
          var target = window.HYT_COURSE_ALIASES[old];
          if (byId[target]) { byId[old] = byId[target]; byId['c:' + old] = byId[target]; }
        });
      }
      state.catalogue = { rows: rows, byId: byId };
      return state.catalogue;
    });
  }

  /* The postings are the one heavy file the map reads (2.8 MB), so it is read when the
     map is opened rather than with the page, and only the fields the map draws are kept. */
  function loadJobs() {
    if (state.jobs) return Promise.resolve(state.jobs);
    return fetchJson(DATA_BASE + 'jobs-live.json').then(function (data) {
      var rows = (data && (data.jobs || data)) || [];
      if (!Array.isArray(rows)) rows = [];
      var byId = {}, bySkill = {};
      rows.forEach(function (j) {
        if (!j || !j.title) return;
        /* one id rule for the whole site, and it is the id the account stores the posting under:
           js/job-identity.js, which the server re-exports. Anything else here and a save made on
           this page names a posting the server has never heard of. */
        var id = window.HYT_CATALOG.jobIdentity(j);
        if (!id) return;
        var row = {
          id: id, title: String(j.title), company: String(j.company || ''),
          location: String(j.location || ''), posted: String(j.posted_date || ''),
          url: String(j.apply_url || j.landed_url || ''),
          skills: (j.skills || []).map(String)
        };
        if (byId[id]) return;
        byId[id] = row;
        row.skills.forEach(function (s) {
          var key = s.trim().toLowerCase();
          if (!key) return;
          (bySkill[key] || (bySkill[key] = [])).push(row);
        });
      });
      Object.keys(bySkill).forEach(function (key) {
        bySkill[key].sort(function (a, b) {
          if (a.posted !== b.posted) return a.posted < b.posted ? 1 : -1;
          return a.title < b.title ? -1 : a.title > b.title ? 1 : 0;
        });
      });
      state.jobs = { rows: rows, byId: byId, bySkill: bySkill };
      return state.jobs;
    });
  }

  /* The internships and opportunities a person can save live in their own file (332 rows), which
     the map read nothing from: a saved internship was in the store, was read, and then vanished
     between readSaves and the canvas. Only the fields a card draws are kept, and a row with no
     skills teaches the map nothing it can join, so it is counted as unplaceable rather than drawn
     as a lone card. */
  function loadOpportunities() {
    if (state.opps) return Promise.resolve(state.opps);
    return fetchJson(DATA_BASE + 'opportunities.json').then(function (data) {
      var rows = Array.isArray(data) ? data : (data && (data.opportunities || data.rows)) || [];
      var byId = {};
      rows.forEach(function (o) {
        if (!o || !o.id || !o.title) return;
        byId[String(o.id)] = {
          id: String(o.id), title: String(o.title), company: String(o.orgName || ''),
          /* No date on an internship node. This slot carries a job's posted date, and it used to
             carry an internship's deadline - a date this project wrote into its own seed list,
             printed with no label under the company and the place. The dates are gone (2026-12-15)
             and the slot stays empty rather than borrowing another field's meaning. */
          location: String(o.region || ''), posted: '',
          url: String(o.applyUrl || ''), skills: (o.skills || []).map(String),
          kind: 'internship'
        };
      });
      state.opps = { rows: rows, byId: byId };
      return state.opps;
    }).catch(function () { state.opps = { rows: [], byId: {} }; return state.opps; });
  }

  /* ── the graph ───────────────────────────────────────────────────────────── */

  function keyOf(skill) { return String(skill == null ? '' : skill).trim().toLowerCase(); }

  /* a skill label: the catalogue's own capitalisation when it has one, and a title-cased
     key when the only place the name appears is a posting's lower-case skill list */
  function labelOf(key, display) {
    var shown = display[key];
    if (shown && /[A-Z]/.test(shown)) return shown;
    return bySkillLabel(shown || key);
  }

  /* Courses the catalogue can actually draw: a course with no skills teaches nothing the
     map can join it to, so it is counted and reported rather than drawn as a lone card. */
  function skillKeysOf(course, display) {
    var keys = [];
    (course.skills || []).forEach(function (s) {
      var key = keyOf(s);
      if (!key) return;
      if (!display[key]) display[key] = String(s).trim();
      if (keys.indexOf(key) < 0) keys.push(key);
    });
    return keys;
  }

  function coursesBySkill(cat) {
    var map = {};
    cat.rows.forEach(function (c) {
      (c.skills || []).forEach(function (s) {
        var key = keyOf(s);
        if (!key) return;
        (map[key] || (map[key] = [])).push(c);
      });
    });
    return map;
  }

  /* The sample a visitor with nothing saved sees. It is chosen by arithmetic, not by
     taste: the skills that carry both sides of the bridge (courses that teach them and
     postings that ask for them) rank first, and the courses and postings under each are
     the highest-rated and the most recent. Same catalogue in, same sample out. */
  function seedPlan(cat, jobs) {
    var bySkill = coursesBySkill(cat);
    var ranked = [];
    Object.keys(bySkill).forEach(function (key) {
      var postings = (jobs.bySkill[key] || []);
      if (!postings.length) return;
      var courses = bySkill[key].filter(function (c) { return c.title; });
      if (!courses.length) return;
      ranked.push({
        key: key,
        score: Math.min(courses.length, 12) * Math.min(postings.length, 60),
        courses: courses.slice().sort(function (a, b) {
          var ar = Number(a.rating) || 0, br = Number(b.rating) || 0;
          if (ar !== br) return br - ar;
          if (!!b.isFree !== !!a.isFree) return b.isFree ? 1 : -1;
          return String(a.title) < String(b.title) ? -1 : 1;
        }),
        postings: postings
      });
    });
    ranked.sort(function (a, b) { return b.score - a.score || (a.key < b.key ? -1 : 1); });
    var picked = ranked.slice(0, 3);
    var courses = [], seen = {};
    picked.forEach(function (r) {
      r.courses.slice(0, 2).forEach(function (c) {
        if (seen[c.id]) return;
        seen[c.id] = 1;
        courses.push(c);
      });
    });
    return { seeded: true, skills: picked.map(function (r) { return r.key; }), courses: courses, postings: picked };
  }

  function buildGraph(saves, cat, jobs, opps) {
    var nodes = [], edges = [], byId = {}, display = {};
    var meta = {
      sample: false, own: savedCount(saves) > 0, skippedCourses: 0, orphanJobs: 0,
      coursesWithoutSkills: 0, gapSkills: [], jobsShown: 0, jobsMatching: 0,
      /* every saved thing the catalogue could not name, by the words a reader understands:
         the rail says how many and that they are not drawn, instead of claiming the saves it
         does not have */
      unmatched: { course: 0, posting: 0, internship: 0 },
      /* saves the catalogue matched but the canvas cannot draw, with the reason */
      undrawn: [], foldedSaves: 0
    };

    function addNode(n) {
      if (byId[n.id]) return byId[n.id];
      n.out = [];
      byId[n.id] = n;
      nodes.push(n);
      return n;
    }

    function addEdge(from, to, kind, why) {
      if (!from || !to || from === to) return;
      var id = from + '>' + to;
      if (edges.some(function (e) { return e.id === id; })) return;
      edges.push({ id: id, from: from, to: to, kind: kind, why: why });
    }

    /* ── what the person saved ──────────────────────────────────────────────── */

    var own = { courses: [], postings: [], follows: saves.follows.slice() };
    var ownCourseIds = {}, ownJobIds = {}, ownFollows = {};
    /* A saved id is resolved through the merge map before anything is counted. Two ids that name
       the same course - the id it was merged away from and the id that answers for it - are one
       save, and counting them as two made the page say it held two courses it was not showing.
       A save the map cannot draw is remembered with the reason, so the rail can name it instead of
       the count dying in meta. */
    var seenSave = {};
    saves.courses.forEach(function (id) {
      var raw = String(id);
      var key = (typeof window.hytResolveCourseId === 'function') ? String(window.hytResolveCourseId(raw)) : raw;
      if (seenSave[key]) { meta.foldedSaves++; return; }
      seenSave[key] = 1;
      if (key !== raw) meta.foldedSaves++;
      var c = cat.byId[key];
      if (c && c.title) { own.courses.push(c); return; }
      /* counted once, in unmatched: a save whose course left the catalogue is the sentence the
         orphan line already writes, and listing it twice made the total a lie */
      meta.skippedCourses++;
      meta.unmatched.course++;
    });
    saves.jobs.forEach(function (id) {
      var row = jobs.byId[String(id)];
      if (row) own.postings.push(row); else meta.unmatched.posting++;
    });
    /* A saved internship or opportunity is drawn in the postings column, marked Saved, because
       what it asks for is the same thing a posting asks for. The store keeps internships and jobs
       in one bucket (an opportunity id and a posting id are both "a thing you aimed at"), so each
       id is resolved against the internships file first and then against the postings: that is how
       a job saved on another device, which arrives from the account in that same bucket, still
       finds its posting here. */
    (saves.opportunities || []).forEach(function (id) {
      var key = String(id);
      var row = (opps && opps.byId) ? opps.byId[key] : null;
      if (row) {
        if (!ownJobIds[row.id]) { own.postings.push(row); ownJobIds[row.id] = 1; }
        return;
      }
      var posting = jobs.byId[key];
      if (posting) {
        if (!ownJobIds[posting.id]) { own.postings.push(posting); ownJobIds[posting.id] = 1; }
        return;
      }
      meta.unmatched.internship++;
    });
    own.courses = own.courses.slice(0, MAX_COURSES);
    own.courses.forEach(function (c) { c.__keys = skillKeysOf(c, display); ownCourseIds[c.id] = 1; });
    own.postings.forEach(function (j) { ownJobIds[j.id] = 1; });
    own.follows.forEach(function (n) { ownFollows[String(n).trim().toLowerCase()] = 1; });

    /* ── the sample, when the person's own material cannot fill a map ─────────
       Two cases: nothing is saved at all (the common one, and the one a judge
       meets), or what is saved is too thin to connect - a single saved course
       whose skills the catalogue does not list. The sample is drawn from the
       catalogue itself, every node of it carries a "Sample" chip, and it never
       stands in for a save: a saved course is drawn as saved, a sampled one as
       sampled, side by side. */
    var ownSkills = {};
    own.courses.forEach(function (c) { c.__keys.forEach(function (k) { ownSkills[k] = 1; }); });
    own.postings.forEach(function (j) { j.skills.forEach(function (s) { var k = keyOf(s); if (k) ownSkills[k] = 1; }); });
    var ownMaterial = own.courses.filter(function (c) { return c.__keys.length; }).length +
      Object.keys(ownSkills).length + own.postings.length + own.follows.length;

    var sampleCourses = [], sampleFollows = [], sampleCourseIds = {};
    if (ownMaterial < 8) {
      var sample = seedPlan(cat, jobs);
      sample.courses.forEach(function (c) {
        if (ownCourseIds[c.id] || sampleCourseIds[c.id]) return;
        c.__keys = skillKeysOf(c, display);
        if (!c.__keys.length) return;
        sampleCourseIds[c.id] = 1;
        sampleCourses.push(c);
      });
      if (sampleCourses.length) meta.sample = true;
    }
    sampleCourses.forEach(function (c) {
      var name = String(c.provider || '').trim();
      if (!name) return;
      var key = name.toLowerCase();
      if (ownFollows[key] || sampleFollows.indexOf(key) >= 0) return;
      sampleFollows.push(key);
    });

    /* ── skills ─────────────────────────────────────────────────────────────── */

    var skillKeys = [], skill = {};
    function touch(k) {
      if (!skill[k]) { skill[k] = { key: k, ownTaught: 0, sampleTaught: 0, ownAsked: 0 }; skillKeys.push(k); }
      return skill[k];
    }
    own.courses.forEach(function (c) { c.__keys.forEach(function (k) { touch(k).ownTaught++; }); });
    sampleCourses.forEach(function (c) { c.__keys.forEach(function (k) { touch(k).sampleTaught++; }); });
    own.postings.forEach(function (j) {
      j.skills.forEach(function (s) {
        var k = keyOf(s);
        if (!k) return;
        if (!display[k]) display[k] = String(s).trim();
        touch(k).ownAsked = 1;
      });
    });

    /* a skill a saved posting asks for that nothing on the map teaches: a gap, and
       the rail names it instead of the map drawing a line to nothing */
    var gaps = [];
    skillKeys.forEach(function (k) {
      var rec = skill[k];
      if (rec.ownAsked && !rec.ownTaught && !rec.sampleTaught) gaps.push(k);
    });
    meta.gapSkills = gaps.slice(0, MAX_GAP_SKILLS);
    skillKeys = skillKeys.filter(function (k) {
      var rec = skill[k];
      return rec.ownTaught || rec.sampleTaught || meta.gapSkills.indexOf(k) >= 0;
    });

    /* ── postings ───────────────────────────────────────────────────────────── */

    var postings = own.postings.filter(function (j) {
      return j.skills.some(function (s) { return skillKeys.indexOf(keyOf(s)) >= 0; });
    });
    meta.orphanJobs = own.postings.length - postings.length;
    var haveJob = {};
    postings.forEach(function (j) { haveJob[j.id] = 1; });
    var perSkill = {};
    skillKeys.forEach(function (k) { perSkill[k] = 0; });
    for (var pass = 0; pass < PER_SKILL_JOBS && postings.length < MAX_JOBS; pass++) {
      skillKeys.forEach(function (k) {
        if (postings.length >= MAX_JOBS || perSkill[k] >= PER_SKILL_JOBS) return;
        var list = (jobs.bySkill[k] || []).filter(function (j) { return !haveJob[j.id]; });
        if (!list.length) return;
        haveJob[list[0].id] = 1;
        perSkill[k]++;
        postings.push(list[0]);
      });
    }
    meta.jobsMatching = skillKeys.reduce(function (n, k) { return n + (jobs.bySkill[k] || []).length; }, 0);
    meta.jobsShown = postings.length;

    /* ── providers: followed, and the ones whose course is on the map ───────── */

    var providers = [], providerAt = {};
    function providerNode(name, followed) {
      var clean = String(name || '').trim();
      if (!clean) return null;
      var key = clean.toLowerCase();
      if (!providerAt[key]) {
        if (providers.length >= MAX_PROVIDERS) return null;
        providerAt[key] = { name: clean, followed: !!followed, courses: 0, own: !!ownFollows[key], ownCourses: 0, sampleCourses: 0 };
        providers.push(providerAt[key]);
      } else if (followed) {
        providerAt[key].followed = true;
      }
      return 'p:' + providerAt[key].name;
    }
    own.follows.forEach(function (name) { providerNode(name, true); });
    sampleFollows.forEach(function (key) {
      var c = sampleCourses.filter(function (x) { return String(x.provider || '').trim().toLowerCase() === key; })[0];
      if (c) providerNode(c.provider, false);
    });

    /* ── cards ──────────────────────────────────────────────────────────────── */

    var courseNodes = [];
    function courseNode(c, isSample) {
      var node = addNode({
        id: 'c:' + c.id, kind: 'course', title: String(c.title),
        provider: String(c.provider || ''), platform: String(c.platform || ''),
        level: String(c.level || ''), duration: String(c.duration || ''),
        free: !!c.isFree, saved: !isSample, seeded: isSample,
        href: 'details.html?type=course&id=' + encodeURIComponent(c.id),
        keys: c.__keys
      });
      node.seeded = isSample;
      var pid = providerNode(c.provider, false);
      if (pid) {
        node.providerId = pid;
        var pkey = String(c.provider).trim().toLowerCase();
        if (providerAt[pkey]) {
          providerAt[pkey].courses++;
          if (isSample) providerAt[pkey].sampleCourses++; else providerAt[pkey].ownCourses++;
        }
      }
      courseNodes.push(node);
    }
    own.courses.forEach(function (c) {
      /* the canvas joins a course to a skill to a posting. A course the catalogue gives no skills
         to has nothing to join, so it cannot be drawn - and that is a fact about the course, not a
         failure, so it is named in the rail with its reason rather than counted and forgotten. */
      if (!c.__keys.length) {
        meta.coursesWithoutSkills++;
        meta.undrawn.push({ title: String(c.title || ''), why: 'no-skills' });
        return;
      }
      courseNode(c, false);
    });
    sampleCourses.forEach(function (c) { courseNode(c, true); });

    providers.forEach(function (p) {
      addNode({
        id: 'p:' + p.name, kind: 'provider', title: p.name, followed: p.followed,
        seeded: !p.own && !p.ownCourses && p.sampleCourses > 0, courses: p.courses,
        href: 'providers.html?q=' + encodeURIComponent(p.name)
      });
    });

    skillKeys.forEach(function (k) {
      var rec = skill[k];
      addNode({
        id: 's:' + k, kind: 'skill', title: labelOf(k, display),
        taught: rec.ownTaught + rec.sampleTaught, asked: (jobs.bySkill[k] || []).length,
        gap: !rec.ownTaught && !rec.sampleTaught,
        seeded: !rec.ownTaught && !rec.ownAsked
      });
    });

    postings.forEach(function (j) {
      addNode({
        id: 'j:' + j.id, kind: 'job', title: j.title, company: j.company,
        location: j.location, posted: j.posted, url: j.url,
        saved: !!ownJobIds[j.id], seeded: !ownJobIds[j.id]
      });
    });

    /* ── lines, each one a sentence ─────────────────────────────────────────── */

    courseNodes.forEach(function (n) {
      if (n.providerId && byId[n.providerId]) {
        addEdge(n.providerId, n.id, 'offers', 'This provider publishes the course "' + n.title + '".');
      }
      n.keys.forEach(function (k) {
        var sid = 's:' + k;
        if (!byId[sid]) return;
        addEdge(n.id, sid, 'teaches', 'The course "' + n.title + '" teaches ' + labelOf(k, display) + '.');
      });
    });

    postings.forEach(function (j) {
      var jid = 'j:' + j.id;
      if (!byId[jid]) return;
      j.skills.forEach(function (s) {
        var k = keyOf(s);
        var sid = 's:' + k;
        if (!byId[sid]) return;
        addEdge(sid, jid, 'asks', 'The posting "' + j.title + '"' + (j.company ? ' at ' + j.company : '') + ' asks for ' + labelOf(k, display) + '.');
      });
    });

    meta.courseNodes = courseNodes.length;
    meta.savedCourseNodes = courseNodes.filter(function (n) { return n.saved; }).length;
    meta.skillNodes = skillKeys.length;
    meta.providerNodes = providers.length;
    meta.savedCourses = own.courses.length;
    meta.savedJobs = own.postings.length;
    meta.savedFollows = own.follows.length;
    return { nodes: nodes, edges: edges, byId: byId, meta: meta, display: display };
  }

  /* a skill the catalogue names in lower case still reads as a name, not as a key */
  function bySkillLabel(key) {
    return String(key).replace(/(^|[\s/-])([a-z])/g, function (m, sep, ch) { return sep + ch.toUpperCase(); });
  }

  /* ── the plan's own map ──────────────────────────────────────────────────────
     The Join boxes tab draws the project: the same boxes My plan has, with the arrows the plan
     stores. A box the person has placed keeps the position they gave it; a box they have not is
     laid out in its layer's column, so a fresh plan is a picture of the path rather than a pile.
     Nothing here comes from the catalogue's skills: this is the student's own arrangement, which
     is the thing he said he could not see. */
  function buildPlanGraph() {
    var R = window.HYT_ROADMAP;
    var st = (R && R.state) ? R.state : { pos: {}, edges: [], done: {} };
    var items = (R && typeof R.items === 'function') ? (R.items() || []) : [];
    var nodes = [], edges = [], byId = {}, cols = { course: [], own: [], record: [] };
    var perLayer = {};
    items.forEach(function (it) {
      if (!it || !it.id) return;
      var layer = Number(it.layer) || 0;
      var placed = st.pos && st.pos[it.id];
      var node = {
        id: String(it.id),
        kind: it.own ? 'own' : (it.ach ? 'record' : 'course'),
        title: it.title || '',
        layer: layer,
        provider: it.provider || '',
        text: it.text || '',
        href: it.href || it.url || '',
        done: !!(st.done && st.done[it.id]),
        w: 300, h: 96, x: 0, y: 0, placed: false
      };
      if (placed && isFinite(placed.x) && isFinite(placed.y)) {
        node.x = Number(placed.x);
        node.y = Number(placed.y);
        node.placed = true;
      }
      byId[node.id] = node;
      nodes.push(node);
      (perLayer[layer] = perLayer[layer] || []).push(node);
      (cols[node.kind] = cols[node.kind] || []).push(node);
    });
    /* A box he has not placed is laid out the way My plan draws it: the layers stacked down the
       canvas, the boxes of one layer side by side. A column per layer with big gaps was a picture
       of a filing system, not of the plan he already knows. A position he gave a box always wins. */
    var bandY = 30;
    Object.keys(perLayer).map(Number).sort(function (a, b) { return a - b; }).forEach(function (n) {
      perLayer[n].forEach(function (node, i) {
        if (node.placed) return;
        node.x = 40 + i * 330;
        node.y = bandY;
      });
      bandY += 96 + 28;
    });
    (st.edges || []).forEach(function (e) {
      if (!byId[e.from] || !byId[e.to]) return;
      /* The relation is the person's own words or it is nothing: "comes before" on a line he never
         described would be this map asserting a link he did not state. An empty why prints no
         sentence, and the press still lists the connection. */
      edges.push({ id: e.id, from: e.from, to: e.to, kind: 'plan', why: String(e.rel || '').trim() });
    });
    var box = { w: 0, h: 0 };
    nodes.forEach(function (n) {
      box.w = Math.max(box.w, n.x + n.w);
      box.h = Math.max(box.h, n.y + n.h);
    });
    return {
      nodes: nodes, edges: edges, byId: byId, cols: cols, box: box, display: {},
      /* the shape the rail reads, filled with this graph's own numbers and nothing borrowed from
         the catalogue's: no gap skills, no unmatched saves, because this graph is the plan itself */
      meta: { plan: true, courseNodes: cols.course.length, providerNodes: 0, skillNodes: 0,
              jobsShown: 0, sample: false, own: true, gapSkills: [],
              unmatched: { course: 0, posting: 0, internship: 0 }, undrawn: [] }
    };
  }

  /* ── layout: four columns, ordered by the barycentre of their neighbours ─── */

  function cmpText(a, b) { return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0; }

  function mean(values) {
    if (!values.length) return null;
    var sum = 0;
    for (var i = 0; i < values.length; i++) sum += values[i];
    return sum / values.length;
  }

  function layout(g) {
    var cols = { provider: [], course: [], skill: [], job: [] };
    g.nodes.forEach(function (n) { cols[n.kind].push(n); });

    /* the base order is a property of the data, so a reload never reshuffles a column */
    cols.provider.sort(function (a, b) { return (b.followed ? 1 : 0) - (a.followed ? 1 : 0) || cmpText(a.title, b.title); });
    cols.course.sort(function (a, b) { return cmpText(a.title, b.title); });
    cols.skill.sort(function (a, b) { return (b.taught - a.taught) || cmpText(a.title, b.title); });
    cols.job.sort(function (a, b) { return cmpText(b.posted, a.posted) || cmpText(a.title, b.title); });

    var left = {}, right = {};
    g.edges.forEach(function (e) {
      (left[e.to] || (left[e.to] = [])).push(e.from);
      (right[e.from] || (right[e.from] = [])).push(e.to);
    });

    function index(column) {
      var at = {};
      column.forEach(function (n, i) { at[n.id] = i; });
      return at;
    }

    /* three sweeps, each column ordered by where its neighbours sit. This is what puts
       two courses that share a skill next to each other and a course beside the postings
       its skills reach; four sweeps settle it, and a fifth changes nothing. */
    for (var pass = 0; pass < 4; pass++) {
      var at = { provider: index(cols.provider), course: index(cols.course), skill: index(cols.skill), job: index(cols.job) };
      function orderBy(column, side, other) {
        var scored = column.map(function (n, i) {
          var ids = (side === 'right' ? right[n.id] : left[n.id]) || [];
          var values = ids.map(function (id) { return other[id]; }).filter(function (v) { return v != null; });
          var m = mean(values);
          return { n: n, i: i, m: m == null ? i : m };
        });
        scored.sort(function (a, b) { return (a.m - b.m) || (a.i - b.i); });
        return scored.map(function (s) { return s.n; });
      }
      cols.course = orderBy(cols.course, 'right', at.skill);
      cols.skill = orderBy(cols.skill, 'right', at.job);
      cols.skill = orderBy(cols.skill, 'left', at.course);
      cols.job = orderBy(cols.job, 'left', at.skill);
    }

    var x = 0;
    COLS.forEach(function (kind) {
      var column = cols[kind];
      /* columns start together at the top rather than being centred on each other: the
         reading is a chain (a provider, its course, the skills, the postings those
         reach), and a chain that starts at one edge reads better than four columns
         centred on their middles, which leaves the opening view half empty */
      var y = 0;
      column.forEach(function (n) {
        n.w = W[kind];
        n.h = H[kind];
        n.x = x;
        n.y = Math.round(y);
        y += H[kind] + ROW_GAP;
      });
      x += W[kind] + COL_GAP;
    });
    g.cols = cols;
    g.box = { w: x - COL_GAP, h: Math.max.apply(null, COLS.map(function (kind) {
      var column = cols[kind];
      return column.length ? column.reduce(function (sum, n) { return sum + n.h + ROW_GAP; }, -ROW_GAP) : 0;
    })) };
    return g;
  }

  function anchorOf(n, side) {
    return { x: side === 'out' ? n.x + n.w : n.x, y: n.y + n.h / 2 };
  }

  function curveOf(a, b) {
    var mid = a.x + Math.max(24, (b.x - a.x) / 2);
    return { d: 'M' + a.x + ' ' + a.y + ' C' + mid + ' ' + a.y + ' ' + mid + ' ' + b.y + ' ' + b.x + ' ' + b.y, c2: { x: mid, y: b.y } };
  }

  /* ── render ──────────────────────────────────────────────────────────────── */

  function kindLabel(kind) {
    return kind === 'job' ? 'Posting' : kind === 'skill' ? 'Skill' : kind === 'course' ? 'Course' : 'Provider';
  }

  function chipHtml(n) {
    var out = '';
    if (n.saved) out += '<span class="hyt-map-chip is-saved">Saved</span>';
    else if (n.seeded) out += '<span class="hyt-map-chip is-sample">Sample</span>';
    if (n.followed) out += '<span class="hyt-map-chip is-followed">Following</span>';
    if (n.gap) out += '<span class="hyt-map-chip is-gap">No course yet</span>';
    return out;
  }

  function metaLine(n, g) {
    if (n.kind === 'course') {
      return [n.provider, n.level, n.duration].filter(Boolean).join(' \u00b7 ');
    }
    if (n.kind === 'skill') {
      var bits = [];
      if (n.taught) bits.push(n.taught + (n.taught === 1 ? ' course' : ' courses') + ' teach it');
      if (n.asked) bits.push(n.asked + ' live posting' + (n.asked === 1 ? '' : 's') + ' ask for it');
      return bits.join(' \u00b7 ') || 'nothing on the map yet';
    }
    if (n.kind === 'job') {
      return [n.company, n.location, n.posted].filter(Boolean).join(' \u00b7 ');
    }
    if (n.kind === 'provider') {
      if (n.followed && n.courses) return 'You follow this provider \u00b7 ' + n.courses + ' course' + (n.courses === 1 ? '' : 's') + ' here';
      if (n.followed) return 'You follow this provider';
      return n.courses + ' course' + (n.courses === 1 ? '' : 's') + ' here';
    }
    return '';
  }

  function nodeHtml(n, g) {
    var title = n.kind === 'provider' ? esc(n.title) : esc(n.title);
    var link = '';
    if (n.kind === 'course' && n.href) link = ' href="' + esc(n.href) + '"';
    if (n.kind === 'provider' && n.href) link = ' href="' + esc(n.href) + '"';
    if (n.kind === 'job' && n.url) link = ' href="' + esc(n.url) + '" target="_blank" rel="noopener"';
    var head = '<div class="hyt-map-card-head"><span class="hyt-map-kind">' + kindLabel(n.kind) + '</span>' + chipHtml(n) + '</div>';
    var body = '<p class="hyt-map-title">' + (link ? '<a' + link + '>' + title + '</a>' : title) + '</p>';
    var meta = metaLine(n, g);
    return '<article class="hyt-map-card is-' + n.kind + '" data-node="' + esc(n.id) + '" tabindex="0" role="button" aria-label="' +
      esc(kindLabel(n.kind) + ': ' + n.title + (meta ? '. ' + meta : '')) + '">' + head + body +
      (meta ? '<p class="hyt-map-meta">' + esc(meta) + '</p>' : '') + '</article>';
  }

  function ensureCanvas() {
    var host = document.getElementById('hyt-map');
    if (!host) return null;
    if (el.cv && host.contains(el.cv)) return el.cv;
    host.innerHTML = '';
    var cv = document.createElement('div');
    cv.className = 'hyt-map-cv';
    cv.id = 'hyt-map-cv';
    cv.innerHTML =
      '<p id="hyt-map-help" class="hyt-sr-only">Connection map. Tab to a card to read it, Enter to list what it is joined to. Tab to a line to hear why the two are joined. Drag empty space to pan, and use + or - to zoom.</p>' +
      '<div class="hyt-map-world">' +
        '<svg class="hyt-map-edges" width="10" height="10" role="group" aria-label="Lines between cards"><g class="hyt-map-edge-layer"></g></svg>' +
        '<div class="hyt-map-nodes"></div>' +
      '</div>' +
      '<div class="hyt-map-tip" id="hyt-map-tip" hidden></div>';
    host.appendChild(cv);
    el.cv = cv;
    el.world = cv.querySelector('.hyt-map-world');
    el.svg = cv.querySelector('.hyt-map-edges');
    el.edgeLayer = cv.querySelector('.hyt-map-edge-layer');
    el.nodes = cv.querySelector('.hyt-map-nodes');
    el.tip = cv.querySelector('.hyt-map-tip');
    nodeEls = {}; edgeEls = {};
    wireCanvas(cv);
    el.nodes.addEventListener('click', onNodeClick);
    el.nodes.addEventListener('keydown', onNodeKey);
    return cv;
  }

  function paintNodes(g) {
    el.nodes.innerHTML = '';
    nodeEls = {};
    var frag = document.createDocumentFragment();
    g.nodes.forEach(function (n) {
      var box = document.createElement('div');
      box.className = 'hyt-map-node';
      box.style.transform = 'translate(' + n.x + 'px,' + n.y + 'px)';
      box.style.width = n.w + 'px';
      box.style.height = n.h + 'px';
      box.innerHTML = nodeHtml(n, g);
      frag.appendChild(box);
      nodeEls[n.id] = box;
    });
    el.nodes.appendChild(frag);
    /* a repaint must not lose what a press said */
    applyFocusClasses();
  }

  function edgePath(e, g) {
    var from = g.byId[e.from], to = g.byId[e.to];
    if (!from || !to) return null;
    /* The plan canvas already routes an arrow around the boxes it would cross; the map drew its
       own curve and ignored that, which is why arrows crossed boxes here. Same router, given this
       canvas's rectangles, so a line that would pass over a box goes around it instead. */
    var R = window.HYT_ROADMAP;
    if (g.meta && g.meta.plan && R && typeof R.routeBetween === 'function') {
      var others = [];
      g.nodes.forEach(function (n) {
        if (n.id === from.id || n.id === to.id) return;
        others.push({ x: n.x, y: n.y, w: n.w, h: n.h });
      });
      /* The visible rectangle, in the map's own coordinates: a route may hug a box, but it may not
         leave the canvas to do it. */
      var bounds = null;
      if (el.cv) {
        var rect = el.cv.getBoundingClientRect();
        var v = state.view || { k: 1, x: 0, y: 0 };
        bounds = {
          left: -v.x / v.k + 4,
          top: -v.y / v.k + 4,
          right: (-v.x + rect.width) / v.k - 4,
          bottom: (-v.y + rect.height) / v.k - 4
        };
      }
      var routed = R.routeBetween({ x: from.x, y: from.y, w: from.w, h: from.h },
                                  { x: to.x, y: to.y, w: to.w, h: to.h }, others, 0.5, bounds);
      if (routed && routed.d && routed.b) {
        var side = routed.sideB;
        return {
          d: routed.d,
          c2: { x: (routed.a.x + routed.b.x) / 2, y: (routed.a.y + routed.b.y) / 2 },
          tip: routed.b,
          dir: side === 't' ? 'down' : side === 'b' ? 'up' : side === 'l' ? 'right' : 'left'
        };
      }
    }
    /* Two boxes stacked one above the other: the line leaves the lower edge and enters the upper
       one. Drawn right-edge to left-edge instead, the curve swept out past the column and came
       back through the boxes below it, so on a plan - a column of boxes - every arrow was hidden
       behind a card. */
    var overlap = Math.min(from.x + from.w, to.x + to.w) - Math.max(from.x, to.x);
    if (overlap > 40 && to.y >= from.y + from.h) {
      var ax = from.x + from.w / 2, ay = from.y + from.h;
      var bx = to.x + to.w / 2, by = to.y;
      var my = ay + Math.max(14, (by - ay) / 2);
      return {
        d: 'M' + ax + ' ' + ay + ' C' + ax + ' ' + my + ' ' + bx + ' ' + my + ' ' + bx + ' ' + by,
        c2: { x: bx, y: my }, tip: { x: bx, y: by }, dir: 'down'
      };
    }
    var c = curveOf(anchorOf(from, 'out'), anchorOf(to, 'in'));
    c.tip = { x: to.x, y: to.y + to.h / 2 };
    c.dir = 'right';
    return c;
  }

  function paintEdges(g) {
    el.edgeLayer.innerHTML = '';
    edgeEls = {};
    var frag = document.createDocumentFragment();
    g.edges.forEach(function (e) {
      var curve = edgePath(e, g);
      if (!curve) return;
      var grp = document.createElementNS(NS, 'g');
      grp.setAttribute('class', 'hyt-map-edge is-' + e.kind);
      var hit = document.createElementNS(NS, 'path');
      hit.setAttribute('class', 'hyt-map-edge-hit');
      hit.setAttribute('d', curve.d);
      hit.setAttribute('tabindex', '0');
      hit.setAttribute('role', 'button');
      hit.setAttribute('aria-label', e.why + ' Press Enter to keep this line explained.');
      var line = document.createElementNS(NS, 'path');
      line.setAttribute('class', 'hyt-map-edge-line');
      line.setAttribute('d', curve.d);
      var to = g.byId[e.to];
      var tipX = curve.tip.x, tipY = curve.tip.y;
      var head = document.createElementNS(NS, 'path');
      head.setAttribute('class', 'hyt-map-edge-head');
      /* the head points the way the line arrives: down into the top of a box below, right into
         the left edge of a box beside it */
      head.setAttribute('d', curve.dir === 'down'
        ? 'M' + (tipX - 4) + ' ' + (tipY - 9) + ' L' + tipX + ' ' + tipY + ' L' + (tipX + 4) + ' ' + (tipY - 9) + ' z'
        : curve.dir === 'up'
        ? 'M' + (tipX - 4) + ' ' + (tipY + 9) + ' L' + tipX + ' ' + tipY + ' L' + (tipX + 4) + ' ' + (tipY + 9) + ' z'
        : curve.dir === 'left'
        ? 'M' + (tipX + 9) + ' ' + (tipY - 4) + ' L' + tipX + ' ' + tipY + ' L' + (tipX + 9) + ' ' + (tipY + 4) + ' z'
        : 'M' + (tipX - 9) + ' ' + (tipY - 4) + ' L' + tipX + ' ' + tipY + ' L' + (tipX - 9) + ' ' + (tipY + 4) + ' z');
      grp.appendChild(hit);
      grp.appendChild(line);
      grp.appendChild(head);
      frag.appendChild(grp);
      edgeEls[e.id] = { g: grp, hit: hit, line: line, mid: { x: curve.c2.x, y: curve.c2.y } };
      /* A join draws itself from the box it leaves to the box it lands on. It is the one moment
         the line is the thing being said, so it gets 340ms and nothing more; a reader who asked
         for less motion gets it in place. */
      if (state.animateEdge === e.id && !motionOff() && typeof line.getTotalLength === 'function') {
        try {
          var len = line.getTotalLength();
          line.style.strokeDasharray = len + ' ' + len;
          line.style.strokeDashoffset = String(len);
          void line.getBoundingClientRect();
          line.style.transition = 'stroke-dashoffset .34s ease-out';
          line.style.strokeDashoffset = '0';
          window.setTimeout(function () {
            line.style.transition = '';
            line.style.strokeDasharray = '';
            line.style.strokeDashoffset = '';
          }, 460);
        } catch (err) { /* an SVG that cannot measure itself simply draws */ }
      }
      (function (edge) {
        hit.addEventListener('pointerenter', function () { showTip(edge); });
        hit.addEventListener('pointerleave', function () { if (state.tip !== edge.id) hideTip(); });
        hit.addEventListener('focus', function () { showTip(edge); });
        hit.addEventListener('blur', function () { if (state.tip !== edge.id) hideTip(); });
        hit.addEventListener('click', function (ev) {
          ev.stopPropagation();
          state.tip = state.tip === edge.id ? null : edge.id;
          if (state.tip) showTip(edge); else hideTip();
        });
      })(e);
    });
    el.edgeLayer.appendChild(frag);
    state.animateEdge = null;
  }

  /* ── view: pan, zoom, fit ────────────────────────────────────────────────── */

  function applyView() {
    if (!el.world) return;
    var v = state.view;
    el.world.style.transform = 'translate(' + Math.round(v.x) + 'px,' + Math.round(v.y) + 'px) scale(' + v.k + ')';
    /* named: the map fits its own content, so its percentage is not the plan's and a person
       should not have to work that out */
    var level = document.getElementById('hyt-map-zoom-level');
    if (level) level.textContent = 'Map ' + Math.round(v.k * 100) + '%';
    if (state.tip) showTip(state.tip);
  }

  /* The percentage readout is a control: pressing it puts the map at 100%, the size the cards
     were drawn at, keeping the middle of the view where it is. */
  /* Every view the reader chose for themselves is marked here, so a measurement of the box they
     are in never takes it back off them. */
  function zoomTo(k) {
    state.viewTouched = true;
    if (!el.cv) return;
    var rect = el.cv.getBoundingClientRect();
    var cx = rect.width / 2;
    var cy = rect.height / 2;
    var wx = (cx - state.view.x) / state.view.k;
    var wy = (cy - state.view.y) / state.view.k;
    var next = clamp(k);
    state.view = { k: next, x: cx - wx * next, y: cy - wy * next };
    applyView();
  }

  function zoomAt(factor, clientX, clientY) {
    state.viewTouched = true;
    if (!el.cv) return;
    var rect = el.cv.getBoundingClientRect();
    var cx = (clientX == null ? rect.left + rect.width / 2 : clientX) - rect.left;
    var cy = (clientY == null ? rect.top + rect.height / 2 : clientY) - rect.top;
    var k = clamp(state.view.k * factor);
    var wx = (cx - state.view.x) / state.view.k;
    var wy = (cy - state.view.y) / state.view.k;
    state.view = { k: k, x: cx - wx * k, y: cy - wy * k };
    applyView();
  }

  function fitView() {
    var g = state.graph;
    if (!g || !el.cv) return;
    state.viewTouched = true;
    var rect = el.cv.getBoundingClientRect();
    var pad = 28;
    var k = clamp(Math.min((rect.width - pad * 2) / Math.max(1, g.box.w), (rect.height - pad * 2) / Math.max(1, g.box.h)));
    state.view = { k: k, x: (rect.width - g.box.w * k) / 2, y: (rect.height - g.box.h * k) / 2 };
    applyView();
  }

  /* A card has to be readable whole on a phone without dragging the map sideways to finish a
     course name, so at phone width the size is capped at the one where one card fits. Infinity on
     a wide canvas, where a card has room. */
  function oneCardCap(rect, g) {
    if (!rect || rect.width >= 720) return Infinity;
    var widest = 0;
    (g ? g.nodes : []).forEach(function (n) { widest = Math.max(widest, n.w); });
    return Math.max(0.55, (rect.width - 48) / (widest || 300));
  }

  /* On a phone a fitted four-column map is unreadable, so the map opens on the courses
     column at a size a thumb can read and the person pans from there. */
  var openedAt = 0;

  function openView() {
    var g = state.graph;
    if (!g || !el.cv) return;
    openedAt = Date.now();
    var rect = el.cv.getBoundingClientRect();
    /* The map opens at a size the words can be read at, fitted to the width, and the
       person pans down the columns. Fit is the whole-graph view, one press away: an
       opening that fits everything at 40% is a picture of a map, not a map. */
    var k = Math.max(readingScale(), rect.width < 720 ? 0.72 : 0);
    k = Math.min(k, oneCardCap(rect, g));
    var courses = (g.cols.course || [])[0];
    var x = courses ? (24 - courses.x * k) : 24;
    /* A plan is a column of boxes. Pinned to the left edge of a wide canvas it reads as a broken
       layout with an empty half beside it, so on a wide screen the column is centred; on a phone
       the column starts at the left edge because every pixel of width is the card's. */
    if (!narrow() && g.box.w * k < rect.width) x = (rect.width - g.box.w * k) / 2;
    state.view = { k: k, x: x, y: 20 };
    state.viewTouched = false;
    applyView();
  }

  /* ── the line's sentence, in place ───────────────────────────────────────── */

  function showTip(edge) {
    if (!el.tip || !edge) return;
    var e = (typeof edge === 'string') ? state.graph.edges.filter(function (x) { return x.id === edge; })[0] : edge;
    if (!e) return;
    var rec = edgeEls[e.id];
    if (!rec) return;
    var v = state.view;
    var left = rec.mid.x * v.k + v.x;
    var top = rec.mid.y * v.k + v.y;
    /* the sentence is pinned inside the canvas: a line at the edge of the view would
       otherwise print its reason outside the frame, which on a phone is the whole
       interaction and on a desktop is a reason nobody can read */
    var w = el.cv.clientWidth, h = el.cv.clientHeight;
    el.tip.textContent = e.why;
    el.tip.hidden = false;
    /* clamp by half the sentence's own width, not a guessed 96: on a phone the sentence is
       wider than that and a fixed inset pushed its left edge off the screen */
    var half = (el.tip.offsetWidth || 200) / 2 + 6;
    left = Math.max(half, Math.min(Math.max(half, w - half), left));
    el.tip.style.left = Math.round(left) + 'px';
    el.tip.style.top = Math.round(Math.max(84, Math.min(h - 16, top))) + 'px';
    el.tip.classList.toggle('is-below', top < 84);
    markEdges(state.tip || (e && e.id));
  }

  function hideTip() {
    if (!el.tip) return;
    el.tip.hidden = true;
    el.tip.textContent = '';
  }

  /* ── focus: one card, its neighbours, and why ────────────────────────────── */

  function markEdges(edgeId) {
    Object.keys(edgeEls).forEach(function (id) {
      edgeEls[id].g.classList.toggle('is-lit', id === edgeId);
    });
  }

  /* Which cards are connected to the pressed one, drawn. This is one rule, applied by the press
     and again by every repaint: a repaint after a press used to lose the classes, so the rail said
     "what this is joined to" and the canvas showed no difference at all. Both the wrapper (which
     carries the dimming) and the card (which carries the outline) are marked, because the two are
     separate elements and only the wrapper was being asked. */
  function applyFocusClasses() {
    var g = state.graph;
    var keep = {};
    if (state.focus && g) {
      keep[state.focus] = 1;
      g.edges.forEach(function (e) {
        if (e.from === state.focus) keep[e.to] = 1;
        if (e.to === state.focus) keep[e.from] = 1;
      });
    }
    Object.keys(nodeEls).forEach(function (nid) {
      var wrapper = nodeEls[nid];
      if (!wrapper) return;
      var dim = !!state.focus && !keep[nid];
      wrapper.classList.toggle('is-dim', dim);
      wrapper.classList.toggle('is-focus', nid === state.focus);
      var card = wrapper.querySelector('.hyt-map-card');
      if (card) {
        card.classList.toggle('is-dim', dim);
        card.classList.toggle('is-focus', nid === state.focus);
      }
    });
  }

  function focusNode(id) {
    var g = state.graph;
    if (!g) return;
    state.focus = state.focus === id ? null : id;
    var keep = {};
    if (state.focus) {
      keep[state.focus] = 1;
      g.edges.forEach(function (e) {
        if (e.from === state.focus) keep[e.to] = 1;
        if (e.to === state.focus) keep[e.from] = 1;
      });
    }
    applyFocusClasses();
    Object.keys(edgeEls).forEach(function (eid) {
      var rec = edgeEls[eid];
      var e = g.edges.filter(function (x) { return x.id === eid; })[0];
      var touches = !state.focus || (e && (e.from === state.focus || e.to === state.focus));
      rec.g.classList.toggle('is-dim', !touches);
    });
    renderRail();
    if (state.focus) hideTip();
  }

  function onNodeClick(ev) {
    if (Date.now() - suppressClick < 300) return;
    var card = ev.target.closest ? ev.target.closest('[data-node]') : null;
    if (!card) return;
    if (ev.target.closest('a')) return;
    ev.preventDefault();
    focusNode(card.getAttribute('data-node'));
  }

  function onNodeKey(ev) {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    var card = ev.target.closest ? ev.target.closest('[data-node]') : null;
    if (!card) return;
    ev.preventDefault();
    focusNode(card.getAttribute('data-node'));
  }

  /* ── pointer: drag to pan, wheel and pinch to zoom ───────────────────────── */

  function wireCanvas(cv) {
    cv.addEventListener('pointerdown', function (ev) {
      /* On the project map a box is his to place: a drag on the card moves the box, and a drag
         on empty canvas still pans. On the catalogue graph a card drag stays a pan. */
      var card = ev.target.closest ? ev.target.closest('[data-node]') : null;
      if (card && state.mode === 'plan' && state.graph && state.graph.meta && state.graph.meta.plan &&
          ev.button === 0 && !(ev.target.closest && ev.target.closest('a'))) {
        var dn = state.graph.byId[card.getAttribute('data-node')];
        if (dn) {
          cv.setPointerCapture(ev.pointerId);
          dragNode = { id: dn.id, sx: ev.clientX, sy: ev.clientY, nx: dn.x, ny: dn.y, moved: false };
          return;
        }
      }
      if (card) return;
      if (ev.target.closest && ev.target.closest('.hyt-map-edge-hit')) return;
      cv.setPointerCapture(ev.pointerId);
      pointers[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
      var ids = Object.keys(pointers);
      if (ids.length === 1) pan = { x: ev.clientX, y: ev.clientY, vx: state.view.x, vy: state.view.y };
      if (ids.length === 2) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: state.view.k };
        pan = null;
      }
      cv.classList.add('is-panning');
    });

    cv.addEventListener('pointermove', function (ev) {
      if (dragNode) {
        var v = state.view;
        var node = state.graph && state.graph.byId[dragNode.id];
        if (!node) return;
        var dx = (ev.clientX - dragNode.sx) / v.k;
        var dy = (ev.clientY - dragNode.sy) / v.k;
        if (Math.abs(ev.clientX - dragNode.sx) + Math.abs(ev.clientY - dragNode.sy) > 3) dragNode.moved = true;
        node.x = Math.max(0, Math.round(dragNode.nx + dx));
        node.y = Math.max(0, Math.round(dragNode.ny + dy));
        if (nodeEls[node.id]) nodeEls[node.id].style.transform = 'translate(' + node.x + 'px,' + node.y + 'px)';
        paintEdges(state.graph);
        return;
      }
      if (!pointers[ev.pointerId]) return;
      pointers[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
      var ids = Object.keys(pointers);
      if (pinch && ids.length === 2) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        var d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch.d > 0) zoomAt((pinch.k * (d / pinch.d)) / state.view.k, (a.x + b.x) / 2, (a.y + b.y) / 2);
        return;
      }
      if (!pan) return;
      state.viewTouched = true;
      state.view.x = pan.vx + (ev.clientX - pan.x);
      state.view.y = pan.vy + (ev.clientY - pan.y);
      applyView();
    });

    function endPointer(ev) {
      if (dragNode) {
        var moved = dragNode.moved;
        var id = dragNode.id;
        var dn2 = state.graph && state.graph.byId[id];
        dragNode = null;
        if (!moved) {
          /* Capturing the pointer for the drag sends the click to the canvas, so a press that
             never moved is answered here instead of by the click handler - and the click that
             follows must not be read as a press on empty canvas, which clears the press it was. */
          suppressClick = Date.now();
          focusNode(id);
          return;
        }
        if (dn2 && window.HYT_ROADMAP && typeof window.HYT_ROADMAP.moveBox === 'function') {
          /* the press that ends a drag must not also open the box's rail: the person was
             placing a box, not asking what it is joined to */
          suppressClick = Date.now();
          window.HYT_ROADMAP.moveBox(id, dn2.x, dn2.y);
          repaintPlan();
        }
        return;
      }
      delete pointers[ev.pointerId];
      if (Object.keys(pointers).length < 2) pinch = null;
      if (!Object.keys(pointers).length) { pan = null; cv.classList.remove('is-panning'); }
    }
    cv.addEventListener('pointerup', endPointer);
    cv.addEventListener('pointercancel', endPointer);

    cv.addEventListener('wheel', function (ev) {
      if (!ev.ctrlKey && !ev.metaKey && Math.abs(ev.deltaY) < 8) return;
      ev.preventDefault();
      zoomAt(ev.deltaY < 0 ? 1.08 : 0.92, ev.clientX, ev.clientY);
    }, { passive: false });

    cv.addEventListener('click', function (ev) {
      if (Date.now() - suppressClick < 300) return;
      if (ev.target.closest && ev.target.closest('[data-node], .hyt-map-edge-hit')) return;
      state.tip = null;
      hideTip();
      markEdges(null);
      if (state.focus) focusNode(state.focus);
    });
  }

  /* ── the rail: what you are looking at, numbered ─────────────────────────── */

  function setStatus(text, actionLabel, action, isCaption) {
    var box = document.getElementById('hyt-map-status');
    if (!box) return;
    box.textContent = '';
    /* Which of the two things this line is. A sentence that explains where the map came from is a
       caption, and the Connections tab is a full screen of map with no captions on it; a sentence
       that says the map could not be drawn is the answer to the reader's question and stays. The
       difference is marked here, so the stylesheet does not have to read the words. */
    if (isCaption) box.setAttribute('data-caption', '1');
    else box.removeAttribute('data-caption');
    if (!text) return;
    var span = document.createElement('span');
    span.textContent = text;
    box.appendChild(span);
    if (actionLabel && action) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'hyt-status-action';
      b.textContent = actionLabel;
      b.addEventListener('click', action);
      box.appendChild(b);
    }
  }

  function connectionsOf(id) {
    var g = state.graph;
    if (!g) return [];
    return g.edges.filter(function (e) { return e.from === id || e.to === id; });
  }

  /* The project map is his to change, so the block that answers a press also carries the
     editing: what is not joined to this box yet, a way to join it, a way to take the line off,
     and a way to take the box out of the project. The catalogue graph gets none of this - it is
     a picture of what he saved, not a thing he rearranges. */
  function planEditHtml(n, list) {
    var g = state.graph;
    var joined = {};
    (list || []).forEach(function (e) { joined[e.from === n.id ? e.to : e.from] = 1; });
    /* a record of an achievement is not a plan box and cannot be joined from the plan canvas
       either, so it is not offered here as if it could be */
    var others = g.nodes.filter(function (o) {
      return o.id !== n.id && !joined[o.id] && o.kind !== 'record';
    });
    var html = '';
    if (!list || !list.length) {
      html += '<p class="hyt-map-note">Nothing is joined to this box yet.</p>';
    }
    if (others.length) {
      html += '<h2 class="hyt-map-rail-title">Not joined yet</h2><ul class="hyt-map-join-list">' +
        others.map(function (o) {
          return '<li><span>' + esc(o.title) + '</span>' +
            '<button type="button" class="hyt-map-mini" data-hyt-join="' + esc(o.id) +
            '" aria-label="Join ' + esc(n.title) + ' to ' + esc(o.title) + '">Join</button></li>';
        }).join('') + '</ul>';
    }
    if (state.confirmRemove === n.id) {
      html += '<p class="hyt-map-note hyt-map-confirm">Take <b>' + esc(n.title) +
        '</b> out of this project? The step leaves the plan too, and Undo on My plan puts it back.' +
        '<button type="button" class="hyt-map-mini is-danger" data-hyt-remove-yes="' + esc(n.id) + '">Take it out</button>' +
        '<button type="button" class="hyt-map-mini" data-hyt-remove-no="1">Keep it</button></p>';
    } else {
      html += '<button type="button" class="hyt-map-remove" data-hyt-remove="' + esc(n.id) + '">Take this box out of the project</button>';
    }
    return html;
  }

  /* The block that answers a press. The rail shows it under its own heading; the phone
     sheet shows the same block under a heading of its own, so it takes the flag. */
  function focusBlockHtml(withHeading) {
    var g = state.graph;
    if (!g || !state.focus || !g.byId[state.focus]) return '';
    var n = g.byId[state.focus];
    var list = connectionsOf(state.focus);
    /* Editing belongs to the project map: the catalogue graph is not the student's to change. */
    var editable = !!(g.meta && g.meta.plan) && !!window.HYT_ROADMAP;
    return (withHeading ? '<h2 class="hyt-map-rail-title">What this is joined to</h2>' : '') +
      '<div class="hyt-map-focus"><h3>' + esc(n.title) + '</h3>' +
      '<ol class="hyt-map-why">' + list.map(function (e) {
        var other = g.byId[e.from === state.focus ? e.to : e.from];
        /* A plan arrow carries the relation the student typed, and nothing when he typed none:
           printing "asks" or "comes before" over a link he never described is this rail putting
           words in his mouth. The box it joins is still named, which is what the press asked. */
        var kind = e.kind === 'offers' ? 'offers' : e.kind === 'teaches' ? 'teaches'
          : e.kind === 'asks' ? 'asks' : '';
        var word = e.why ? String(e.why) : '';
        /* is-name-only says this item's whole content is the name of the box it joins. On a phone
           the rail is replaced by the sheet, and the sheet hides the name when a sentence already
           carries it - which left a numbered row with nothing in it on the project map, where an
           arrow often has no sentence. */
        return '<li' + (word ? '' : ' class="is-name-only"') + '>' +
          (kind ? '<span class="hyt-map-why-kind is-' + e.kind + '">' + kind + '</span>' : '') +
          (word ? '<span>' + esc(word) + '</span>' : '') +
          '<em>' + esc(other ? other.title : '') + '</em>' +
          (editable ? '<button type="button" class="hyt-map-row-x" data-hyt-unjoin="' + esc(e.id) +
            '" aria-label="Remove the line to ' + esc(other ? other.title : '') +
            '" title="Remove this line">&times;</button>' : '') +
          '</li>';
      }).join('') + '</ol>' +
      (editable ? planEditHtml(n, list) : '') +
      '<button type="button" class="hyt-map-clear" data-hyt-unfocus="1">Show the whole map</button></div>';
  }

  function railHtml() {
    var g = state.graph;
    if (!g) return '';
    var m = g.meta;
    /* A legend is a number and a label. The five sentences that used to sit under these rows
       explained the screen rather than telling the reader anything about their own map, and on the
       Connections tab - a full screen of map - they were five lines of text in the only column
       that is not the map. What each count is OF is in the label; what the reader saved is marked
       on the cards themselves. */
    /* Each row carries the colour of the thing it counts: the same four colours the cards and the
       lines already use on the canvas, so the legend is read against the map rather than beside it.
       The kinds are the classes the canvas draws with (is-course, is-provider, is-skill, is-job)
       plus the line colour. */
    /* The legend counts what this graph is made of. On the project map that is boxes and arrows,
       not the catalogue's four kinds: a row of zeros beside a full canvas is a legend describing
       the other graph. */
    var steps = m.plan
      ? [['Boxes', g.nodes.length, 'is-course'],
         ['Lines', g.edges.length, 'is-lines'],
         ['Done', g.nodes.filter(function (n) { return n.done; }).length, 'is-provider']]
      : [['Courses', m.courseNodes, 'is-course'],
         ['Providers', m.providerNodes, 'is-provider'],
         ['Skills', m.skillNodes, 'is-skill'],
         ['Postings', m.jobsShown, 'is-job'],
         ['Lines', g.edges.length, 'is-lines']];
    /* the card you pressed comes first: it is the answer to the press, and the rail
       scrolls, so a block appended under the reading list is a block nobody sees */
    var html = focusBlockHtml(true);
    html += '<h2 class="hyt-map-rail-title">Reading this map</h2><ol class="hyt-map-steps">';
    steps.forEach(function (s) {
      html += '<li class="' + s[2] + '"><span class="hyt-map-step-dot" aria-hidden="true"></span>' +
        '<span class="hyt-map-step-n">' + s[1] + '</span><span class="hyt-map-step-name">' + esc(s[0]) + '</span></li>';
    });
    html += '</ol>';

    /* A save the catalogue cannot name is not drawn and, until this line, was not mentioned
       either: the count lived in meta and died there. Saying how many, and why, is the difference
       between a map that is smaller than the person's saves and a map that pretends they are not
       there. This is a fact about the reader's own saves, so it stays; the paragraphs that
       described the screen around them went. */
    var un = m.unmatched || { course: 0, posting: 0, internship: 0 };
    var undrawn = m.undrawn || [];
    var unTotal = un.course + un.posting + un.internship + undrawn.length;
    if (unTotal) {
      var parts = [];
      var is = function (n) { return n === 1 ? ' is' : ' are'; };
      var s2 = function (n) { return n === 1 ? '' : 's'; };
      var noSkills = undrawn.filter(function (u) { return u.why === 'no-skills'; });
      var missing = undrawn.filter(function (u) { return u.why === 'missing'; });
      if (un.course) parts.push(un.course + ' course' + s2(un.course) + is(un.course) + ' no longer in the catalog');
      if (noSkills.length) {
        /* the three cases a save can be in, told apart: not in the catalogue, in the catalogue but
           with nothing to join it to, and never drawable here for any other reason */
        var names = noSkills.map(function (u) { return u.title; }).filter(Boolean);
        parts.push(noSkills.length + ' course' + s2(noSkills.length) + ' the catalog lists no skills for' +
          (names.length ? ' (' + names.slice(0, 3).join(', ') + (names.length > 3 ? ', and ' + (names.length - 3) + ' more' : '') + ')' : '') +
          ', so nothing on this map can join ' + (noSkills.length === 1 ? 'it' : 'them') + ' to anything');
      }
      if (un.posting) parts.push(un.posting + ' posting' + s2(un.posting) + is(un.posting) + ' no longer in the live postings file');
      if (un.internship) parts.push(un.internship + ' internship' + s2(un.internship) + is(un.internship) + ' no longer in the opportunities file');
      html += '<p class="hyt-map-note hyt-map-orphans"><b>' + unTotal + ' saved item' + (unTotal === 1 ? ' is' : 's are') +
        ' not on this map.</b> ' + esc(parts.join(', and ')) + '. The save itself is kept' +
        (missing.length ? '; a save whose course left the catalogue has nothing left to draw' : '') + '.</p>';
    }

    if (m.gapSkills.length) {
      html += '<p class="hyt-map-note"><b>' + m.gapSkills.length + ' gap' + (m.gapSkills.length === 1 ? '' : 's') + '.</b> ' +
        'A posting you saved asks for ' + esc(m.gapSkills.map(function (k) { return labelOf(k, g.display); }).join(', ')) +
        ', and no course on this map teaches ' + (m.gapSkills.length === 1 ? 'it' : 'them') + '.</p>';
    }

    return html;
  }

  function renderRail() {
    var host = document.getElementById('hyt-map-rail');
    if (!host) return;
    host.innerHTML = railHtml();
    host.scrollTop = 0;
    wireUnfocus(host);
    syncSheet();
  }

  /* After an edit the plan itself changed, so the graph is rebuilt from it rather than patched:
     a box that left the plan cannot be drawn, and one that joined another has a new line. */
  function repaintPlan() {
    if (state.mode !== 'plan') return;
    var keep = state.focus;
    state.graph = buildPlanGraph();
    if (keep && !state.graph.byId[keep]) state.focus = null;
    state.tip = null;
    paint();
  }

  /* The box the rail is talking about. The card carries the class the press put on it, so the
     DOM is the record of what the rail is showing; the state variable can be cleared by a
     repaint that came from somewhere else (a theme change repaints the page under the map), and
     an edit must still land on the box the person is looking at. */
  function pressedId() {
    var card = document.querySelector('.hyt-map-card.is-focus[data-node]');
    return (card && card.getAttribute('data-node')) || state.focus;
  }

  function wirePlanEdits() {
    document.addEventListener('click', function (ev) {
      var t = ev.target && ev.target.closest
        ? ev.target.closest('[data-hyt-join],[data-hyt-unjoin],[data-hyt-remove],[data-hyt-remove-yes],[data-hyt-remove-no]')
        : null;
      if (!t) return;
      var R = window.HYT_ROADMAP;
      if (!R || !state.graph || !state.graph.meta || !state.graph.meta.plan) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (t.hasAttribute('data-hyt-join')) {
        var from = pressedId();
        if (from) {
          var known = {};
          ((R.state && R.state.edges) || []).forEach(function (e2) { known[e2.id] = 1; });
          if (R.addEdge(from, t.getAttribute('data-hyt-join'))) {
            /* the line this press drew is the one that animates */
            ((R.state && R.state.edges) || []).forEach(function (e2) {
              if (!known[e2.id]) state.animateEdge = e2.id;
            });
            state.focus = from;
            repaintPlan();
          }
        }
        return;
      }
      if (t.hasAttribute('data-hyt-unjoin')) {
        R.removeEdge(t.getAttribute('data-hyt-unjoin'), true);
        repaintPlan();
        return;
      }
      if (t.hasAttribute('data-hyt-remove')) {
        state.confirmRemove = t.getAttribute('data-hyt-remove');
        renderRail();
        return;
      }
      if (t.hasAttribute('data-hyt-remove-no')) {
        state.confirmRemove = null;
        renderRail();
        return;
      }
      if (t.hasAttribute('data-hyt-remove-yes')) {
        var id = t.getAttribute('data-hyt-remove-yes');
        state.confirmRemove = null;
        if (typeof R.removeBox === 'function') R.removeBox(id);
        if (state.focus === id) state.focus = null;
        repaintPlan();
      }
    });
  }

  function wireUnfocus(host) {
    var un = host.querySelector('[data-hyt-unfocus]');
    if (un) un.addEventListener('click', function () { focusNode(state.focus); });
  }

  /* A phone is the case this exists for: the canvas is 58vh and the rail is under it, so the
     answer to a press would land below the fold. Under 720px the same block opens as a sheet
     pinned to the bottom of the screen, and closing it clears the press. */
  function narrow() {
    try { return window.matchMedia('(max-width: 720px)').matches; } catch (e) { return false; }
  }

  function syncSheet() {
    var sheet = document.getElementById('hyt-map-sheet');
    var body = document.getElementById('hyt-map-sheet-body');
    if (!sheet || !body) return;
    if (!state.focus || !narrow()) { sheet.classList.remove('is-open'); body.innerHTML = ''; return; }
    body.innerHTML = focusBlockHtml(false);
    /* the dock owns the bottom of a phone screen. The sheet sits flush on the dock's top
       edge, not above it: a few pixels of canvas between the two reads as a seam, not a
       sheet, and the last reason ends up behind the Home button either way */
    var dock = document.getElementById('hyt-dock');
    var dockTop = dock ? dock.getBoundingClientRect().top : 0;
    var lift = dockTop > 0 && dockTop < window.innerHeight ? Math.round(window.innerHeight - dockTop) : 0;
    sheet.style.bottom = lift + 'px';
    sheet.classList.add('is-open');
    sheet.scrollTop = 0;
    wireUnfocus(body);
  }

  function closeSheet() {
    var sheet = document.getElementById('hyt-map-sheet');
    var body = document.getElementById('hyt-map-sheet-body');
    if (sheet) sheet.classList.remove('is-open');
    if (body) body.innerHTML = '';
  }

  /* ── build, and the buttons that rebuild it ──────────────────────────────── */

  function paint() {
    var g = state.graph;
    if (!g) return;
    if (!ensureCanvas()) return;
    el.cv.style.minHeight = '';
    paintNodes(g);
    paintEdges(g);
    renderRail();
    /* the view belongs to the person once they have one: a repaint of the same graph keeps it, and
       a switch to the other graph opens on that graph's own content */
    if (state.paintedMode !== state.mode) {
      state.paintedMode = state.mode;
      openView();
    } else {
      applyView();
    }
  }

  function build(opts) {
    var quiet = opts && opts.quiet;
    if (state.loading) return Promise.resolve();
    state.loading = true;
    if (!quiet) setStatus('Reading the catalog and the live postings\u2026');
    return Promise.all([loadCatalogue(), loadJobs(), loadOpportunities()]).then(function (res) {
      var cat = res[0], jobs = res[1], opps = res[2];
      state.saves = readSaves();
      state.graph = state.mode === 'plan'
        ? buildPlanGraph()
        : layout(buildGraph(state.saves, cat, jobs, opps));
      state.focus = null;
      state.tip = null;
      state.built = true;
      state.loading = false;
      var m = state.graph.meta;
      paint();
      /* the count is of cards on the canvas, not of saves in the store: it said "Drawn from 2 saved
         courses" when both saves had been matched and neither drawn, which is the page describing
         a picture it is not showing */
      var drawn = m.savedCourseNodes || 0;
      var sampled = Math.max(0, (m.courseNodes || 0) - drawn);
      setStatus(m.sample && !m.own
        ? 'Nothing is saved yet, so this is a sample from the catalog.'
        : 'Drawn from ' + drawn + ' saved course' + (drawn === 1 ? '' : 's') +
          (sampled ? ' and ' + sampled + ' sample course' + (sampled === 1 ? '' : 's') : '') +
          ', with ' + m.jobsShown + ' posting' + (m.jobsShown === 1 ? '' : 's') + '.',
        /* The count of what was drawn is a caption and the Connections tab hides it. "Nothing is
           saved yet, so this is a sample from the catalog" is not a caption: it says the cards on
           the canvas are not the reader's, and on a phone the rail that repeats it is not on
           screen. So only the count is marked, and the warning stays. */
        'Refresh from my saves', refresh, !(m.sample && !m.own));
    }).catch(function () {
      state.loading = false;
      setStatus('The catalog could not be read, so the map cannot draw. Open the page from the site root, not the file system.');
    });
  }

  /* The button says "Refresh from my saves", so it asks the account first. It used to re-read
     the browser mirror and nothing else, which meant a student whose saves lived on the account
     pressed it and watched the same sample come back. */
  function refresh() {
    if (!state.built) return build();
    var pulled = (window.HYT_CATALOG && typeof window.HYT_CATALOG.refreshFavorites === 'function')
      ? Promise.resolve(window.HYT_CATALOG.refreshFavorites()).catch(function () { return null; })
      : Promise.resolve(null);
    return pulled.then(redraw);
  }

  function redraw() {
    var before = {};
    (state.graph ? state.graph.nodes : []).forEach(function (n) { before[n.id] = 1; });
    state.saves = readSaves();
    if (savedCount(state.saves) === 0 && state.graph.meta.sample) {
      setStatus('Nothing is saved yet, so the sample stays up. Save a course, an internship or a job, or follow a provider, and it joins the map.');
      return;
    }
    state.loading = false;
    var had = state.graph;
    state.graph = state.mode === 'plan'
      ? buildPlanGraph()
      : layout(buildGraph(state.saves, state.catalogue, state.jobs, state.opps));
    state.focus = null;
    state.tip = null;
    var added = state.graph.nodes.filter(function (n) { return !before[n.id]; }).length;
    var removed = had.nodes.filter(function (n) { return !state.graph.byId[n.id]; }).length;
    paint();
    if (added || removed) {
      setStatus((added ? added + ' added' : '') + (added && removed ? ', ' : '') + (removed ? removed + ' removed' : '') + ' since the last draw.');
    } else {
      setStatus('Nothing new to add: the map already shows everything you have saved.');
    }
  }

  /* ── the tab, and the first open ─────────────────────────────────────────── */

  /* The tabs belong to the surface (frontend/js/roadmap-surface.js), which both pages mount.
     This module only says what it does when the map becomes the visible one: build on the first
     visit, re-measure on every return, and put the phone sheet away on the way out. */
  function activate() {
    state.tab = true;
    if (!state.built && !state.loading) build();
    else if (state.built) requestAnimationFrame(function () { if (!state.graph) return; applyView(); });
  }

  function wire() {
    wirePlanEdits();
    document.addEventListener('hyt:roadmap-tab', function (ev) {
      var tab = ev && ev.detail && ev.detail.tab;
      /* Join boxes and Explore are the same canvas: one draws the project, the other draws what
         the person has saved. Both have to activate it, or the second tab shows a panel nobody
         ever built into. */
      state.tab = tab === 'map' || tab === 'explore';
      if (state.tab) activate(); else closeSheet();
    });
    var zin = document.getElementById('hyt-map-zoom-in');
    var zout = document.getElementById('hyt-map-zoom-out');
    var zfit = document.getElementById('hyt-map-zoom-fit');
    var level = document.getElementById('hyt-map-zoom-level');
    if (level && !level.getAttribute('data-hyt-wired')) {
      level.setAttribute('data-hyt-wired', '1');
      level.addEventListener('click', function () { zoomTo(1); });
      level.setAttribute('role', 'button');
      level.setAttribute('tabindex', '0');
      level.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); zoomTo(1); }
      });
    }
    if (zin) zin.addEventListener('click', function () { zoomAt(1.15); });
    if (zout) zout.addEventListener('click', function () { zoomAt(1 / 1.15); });
    if (zfit) zfit.addEventListener('click', fitView);
    /* Full screen for the map, wired the same way the plan's own control is: the panel becomes the
       screen, the button reports aria-expanded and says what pressing it does, Escape comes back,
       and leaving the tab puts the panel back where it was. Nothing here moves or rescales the
       view: the reader keeps looking at the corner they were looking at. */
    var fullBtn = document.getElementById('hyt-map-full');
    var mapFullHome = null;
    function setMapFull(on) {
      var panel = document.getElementById('hyt-map-panel');
      if (!panel) return;
      var isOn = panel.classList.contains('is-full');
      if (on === isOn) return;
      /* Lifted to the body while it is the screen, and put back exactly where it was: inside its
         section the panel sits in a stacking context the site bar owns, so a fixed panel with any
         z-index still drew under the navigation and stopped short of the bottom of the screen. The
         plan's own control learned this the same way and this follows it. */
      if (on && !mapFullHome) {
        mapFullHome = { parent: panel.parentNode, next: panel.nextSibling };
        try { document.body.appendChild(panel); } catch (e) { mapFullHome = null; }
      } else if (!on && mapFullHome) {
        try {
          if (mapFullHome.next && mapFullHome.next.parentNode === mapFullHome.parent) mapFullHome.parent.insertBefore(panel, mapFullHome.next);
          else mapFullHome.parent.appendChild(panel);
        } catch (e) { /* the page moved under it */ }
        mapFullHome = null;
      }
      panel.classList.toggle('is-full', !!on);
      document.documentElement.classList.toggle('hyt-full-lock', !!on);
      if (fullBtn) {
        fullBtn.setAttribute('aria-expanded', on ? 'true' : 'false');
        fullBtn.setAttribute('aria-label', on ? 'Leave full screen and return to the page' : 'Open the map full screen');
        fullBtn.setAttribute('title', on ? 'Leave full screen and return to the page' : 'Open the map full screen');
        fullBtn.classList.toggle('is-on', !!on);
      }
      /* the canvas has a new size, so the same view is drawn again in it */
      try { applyView(); } catch (e) { /* nothing drawn yet */ }
      var status = document.getElementById('hyt-map-status');
      if (on && status) status.textContent = 'Full screen. Escape, or the same button, comes back to exactly here.';
    }
    if (fullBtn && !fullBtn.getAttribute('data-hyt-wired')) {
      fullBtn.setAttribute('data-hyt-wired', '1');
      fullBtn.addEventListener('click', function () {
        setMapFull(!document.getElementById('hyt-map-panel').classList.contains('is-full'));
      });
    }
    document.addEventListener('keydown', function (ev) {
      var panel = document.getElementById('hyt-map-panel');
      if (ev.key === 'Escape' && panel && panel.classList.contains('is-full')) setMapFull(false);
    });
    document.addEventListener('hyt:roadmap-tab', function () { setMapFull(false); });

    var add = document.getElementById('hyt-map-add-saved');
    if (add) add.addEventListener('click', refresh);
    var sheetClose = document.getElementById('hyt-map-sheet-close');
    if (sheetClose) sheetClose.addEventListener('click', function () { focusNode(state.focus); });
    document.addEventListener('keydown', function (ev) {
      var sheet = document.getElementById('hyt-map-sheet');
      if (ev.key === 'Escape' && sheet && sheet.classList.contains('is-open')) { focusNode(state.focus); }
    });
    window.addEventListener('resize', function () {
      /* The surface only asks the map to re-measure above 720px, so a window narrowed to a phone
         lands here and nowhere else. Same rule as a measure: a view nobody touched reopens at the
         size this canvas allows, and a view that is now wider than one card is reopened too. */
      if (state.tab && state.graph) {
        var rect = el.cv ? el.cv.getBoundingClientRect() : null;
        if (!state.view || !state.viewTouched || (rect && state.view.k > oneCardCap(rect, state.graph) + 0.001)) openView();
        else applyView();
      }
      if (!narrow()) closeSheet(); else syncSheet();
    });
    /* a save made on another card while this page is open joins the map */
    window.addEventListener('hyt:favoritesChanged', function () { if (state.built && state.tab) refresh(); });
    /* the surface mounts before this module loads, so the first tab is already chosen: if it
       chose the map, build now rather than wait for a click nobody will make */
    var surf = window.HYT_ROADMAP_SURFACE;
    if (surf && typeof surf.tab === 'function' && (surf.tab() === 'map' || surf.tab() === 'explore')) activate();
  }

  /* Which graph the canvas draws. The surface calls this when the tab changes, so the Join boxes
     tab is the project and Explore is the catalogue. */
  function setMode(mode) {
    var next = mode === 'catalogue' ? 'catalogue' : 'plan';
    /* The plan changes on the other tab - a track chosen, a box added, a step marked done - and
       the map was drawn before any of it. Coming back to the map rebuilds it from the plan's own
       state instead of trusting the picture it left: on the deployed page that picture was "This
       project has no boxes yet" over a plan holding six, because choosing a track there did not
       touch the map at all. The view is kept, so a rebuild is not a jump back to the opening. */
    if (state.mode === next && state.paintedMode === next) {
      if (next === 'plan' && state.graph) {
        state.graph = buildPlanGraph();
        paint();
      }
      return;
    }
    state.mode = next;
    state.paintedMode = '';
    state.focus = null;
    state.tip = null;
    var savedBtn = document.getElementById('hyt-map-add-saved');
    if (savedBtn) savedBtn.textContent = next === 'plan' ? 'Refresh from my plan' : 'Refresh from my saves';
    if (next === 'plan') {
      state.graph = buildPlanGraph();
      state.built = true;
      paint();
      /* An empty plan is a state the map has to say out loud: a blank canvas reads as a broken
         page, and the boxes are one tab away. */
      if (!state.graph.nodes.length) {
        setStatus('This project has no boxes yet. Add them on My plan, and they are drawn here.',
          'Go to My plan', function () { if (window.HYT_ROADMAP_SURFACE) window.HYT_ROADMAP_SURFACE.showTab('plan'); });
      } else {
        setStatus('This is your project: the boxes My plan holds, and the arrows between them.',
          'Refresh from my plan', function () { setMode('plan'); }, true);
      }
      return;
    }
    build();
  }

  window.HYT_ROADMAP_MAP = {
    setMode: setMode,
    mode: function () { return state.mode; },
    open: function () {
      if (window.HYT_ROADMAP_SURFACE) window.HYT_ROADMAP_SURFACE.showTab('map');
      else activate();
    },
    activate: activate,
    refresh: refresh,
    /* Fitting the view to the box it is in. The surface calls this after it has given the map a
       new height (the Connections tab takes the viewport), because a view fitted to the old box
       leaves the graph in a corner of the new one. */
    /* The surface calls this when the panel it lives in has been measured. A moment after the tab
       opens that is the panel settling, not the person asking: fitting there is what put the map
       back at 47% over the reading size it had just opened at. The Fit button calls fitView()
       directly, so a person's press is never swallowed by this guard. */
    fit: function () {
      if (!state.tab || !state.graph || !el.cv) return;
      /* This call means the box the map sits in was measured, not that the person asked to see
         everything. Fitting here is what put the map back at 47% over the reading size it had
         just opened at, and at 71% over a phone-sized canvas that had been widened. A view the
         reader has not touched is reopened at reading size in the new box; a view they have
         zoomed or panned is theirs, and it is carried over unchanged. Fit is the button, and the
         button calls fitView() directly. */
      /* The box changed size. A view the reader has not touched reopens at reading size in the new
         box; one they zoomed or panned is theirs, unless it is now larger than a card can be on
         this canvas - a card cut in half by the edge of a phone is not a view anyone chose. */
      if (!state.view || !state.viewTouched || state.view.k > oneCardCap(el.cv.getBoundingClientRect(), state.graph) + 0.001) openView();
      else applyView();
    },
    get graph() { return state.graph; }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();
