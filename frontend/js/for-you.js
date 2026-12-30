/* HuntYourTrack · the "for me" surface.
 *
 * One profile per account, kept in this browser under hyt.profile.<userId>. Nothing in it
 * is uploaded: a CV is read here, in the page, and only the words are kept.
 *
 * The match is arithmetic over fields the records already carry: the skills a record lists
 * against the skills the profile lists, the words of the target role against the title, the
 * record's track against the tracks the profile points at, and for postings the country and
 * the remote flag. A record that carries no skills field is never given a percentage: it
 * says "no skill data" and is ordered by the signals it does have. Nothing is invented to
 * fill a gap in the data, and a missing salary, deadline or level stays missing.
 */
(function (window, document) {
  'use strict';

  var PROFILE_KEY_PREFIX = 'hyt.profile.';
  var PAGE_PREFIX = window.location.pathname.indexOf('/pages/') >= 0 ? '../' : '';

  /* ── small helpers ────────────────────────────────────────────────────── */
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (m) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
    });
  }

  function fmtN(n) {
    return String(n == null ? 0 : n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function hasArabic(v) {
    return /[\u0600-\u06FF]/.test(String(v || ''));
  }

  // Words that carry no meaning for a role or a title. "Junior" and "intern" are levels,
  // not roles, so they are dropped before a title is compared with a target role.
  var STOPWORDS = ('the and of for a an in at to with my i me is are on as by or de el al ' +
    'junior senior intern internship entry level role job position work working student ' +
    'graduate traineeship training program programme').split(' ');

  /**
   * The words a phrase is compared by: lower case, punctuation stripped, one-letter words and
   * stopwords dropped.
   * @param {unknown} value the phrase, or nothing at all
   * @returns {string[]} the words that carry meaning
   */
  function tokens(value) {
    return String(value || '').toLowerCase()
      .replace(/[^a-z0-9+#.]+/g, ' ')
      .split(' ')
      .filter(function (t) { return t.length > 1 && STOPWORDS.indexOf(t) < 0; });
  }

  /**
   * How many words two token lists have in common.
   * @param {string[]} a one list of words
   * @param {string[]} b the other
   * @returns {number} the number of words in both, counting repeats in `a`
   */
  function overlapCount(a, b) {
    var n = 0;
    for (var i = 0; i < a.length; i++) if (b.indexOf(a[i]) >= 0) n++;
    return n;
  }

  /**
   * Hold a signal inside the range the weights are written for.
   * @param {number} v the raw signal
   * @returns {number} v, or the nearer end of 0 to 1
   */
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }

  /* A card the reader cannot read gives up a little fit.
   *
   * The reader this product is built for reads Arabic and English. A record in another language is
   * still a match - those rows are real catalogue rows - but it is a preference, not an equal: it
   * gives up enough to settle a tie against a card the reader can read, and never enough to lose to
   * a card that fits worse. Two per cent, so a 100% match reads 98% and a card two points better
   * still wins. A record that states no language is not penalised, because nothing was claimed. */
  var READABLE_LANGS = ['en', 'english', 'anglais', 'ar', 'arabic'];
  var LANGUAGE_PENALTY = 0.98;

  /**
   * Whether the reader can read a record's language.
   * @param {unknown} raw the record's language field; a record that states none counts as readable
   * @returns {boolean} true when any of the languages it names is one the reader reads
   */
  function readableLanguage(raw) {
    var s = String(raw || '').trim().toLowerCase();
    if (!s) return true;
    return s.split(/[;,/|]+/).map(function (w) { return w.trim(); })
      .some(function (w) { return READABLE_LANGS.indexOf(w) >= 0; });
  }

  function readJson(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeJson(key, value) {
    try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  function debounce(fn, ms) {
    var t = null;
    return function () {
      var args = arguments, self = this;
      window.clearTimeout(t);
      t = window.setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }

  function slugify(v) {
    return String(v || 'guest').toLowerCase().replace(/[^a-z0-9@._-]/g, '');
  }

  /* ── the words the data uses, printed for people ──────────────────────── */
  // The track names live in js/labels.js beside every other stored-to-words rule, so a reason on a
  // card, a chart label and the sub-track filter cannot disagree about what a track is called.
  function trackLabel(v) {
    return window.HYT_LABELS ? window.HYT_LABELS.trackLabel(v) : '';
  }

  function facultyLabel(v) {
    if (window.HYT_LABELS) return window.HYT_LABELS.facultyLabel(v);
    return typeof window.hytFacultyLabel === 'function' ? window.hytFacultyLabel(v) : trackLabel(v);
  }

  /* ── the profile ──────────────────────────────────────────────────────── */
  /* The guard on an account page resolves the session with /auth/me and publishes it on
     window.HYT_SESSION (and as hyt:session-ready) a moment after this file boots. Reading only
     the stored user here meant that on a slower answer the module decided there was nobody,
     built nothing, and never looked again: the section stayed an empty box on a page the guard
     had already opened. The verified session is the first thing read now, and boot() runs again
     when the guard publishes it. */
  function currentUser() {
    try {
      if (window.HYT_SESSION && (window.HYT_SESSION.id || window.HYT_SESSION.email)) return window.HYT_SESSION;
      if (window.HYTGuard && typeof window.HYTGuard.getSession === 'function') {
        var guarded = window.HYTGuard.getSession();
        if (guarded && (guarded.id || guarded.email)) return guarded;
      }
      if (window.HYT_CATALOG && typeof window.HYT_CATALOG.getCurrentUser === 'function') {
        var u = window.HYT_CATALOG.getCurrentUser();
        if (u && (u.id || u.email)) return u;
      }
      if (window.HYT_API && typeof window.HYT_API.getSession === 'function') {
        var s = window.HYT_API.getSession();
        if (s && (s.id || s.email)) return s;
      }
    } catch (e) {}
    return null;
  }

  function currentUserId() {
    var u = currentUser();
    if (!u) return '';
    return String(u.id || u.email || '');
  }

  function profileKey() {
    var id = currentUserId();
    return id ? PROFILE_KEY_PREFIX + slugify(id) : '';
  }

  /**
   * The browser copy of the reader's profile, which is also the shape the account's copy is read
   * into.
   * @typedef {Object} ForYouProfile
   * @property {number} v
   * @property {string} targetRole
   * @property {string[]} skills
   * @property {string} country
   * @property {string} city
   * @property {boolean} remoteOk
   * @property {string} level
   * @property {string[]|null} languages null when the reader never chose, [] when they chose none
   * @property {ForYouCv|null} cv
   * @property {string} updatedAt
   */

  /**
   * A profile with nothing in it, which is what a reader who has never saved one reads.
   * @returns {ForYouProfile} the empty profile
   */
  function emptyProfile() {
    return {
      v: 1,
      targetRole: '',
      skills: [],
      country: '',
      city: '',
      remoteOk: true,
      level: '',
      languages: null,
      cv: null,
      updatedAt: ''
    };
  }

  /**
   * The reader's profile, as the browser holds it.
   * @returns {ForYouProfile} the stored profile, or the empty one when nothing is stored
   */
  function readProfile() {
    var key = profileKey();
    var p = key ? readJson(key, null) : null;
    var base = emptyProfile();
    if (!p || typeof p !== 'object') return base;
    var out = {
      v: 1,
      targetRole: String(p.targetRole || ''),
      skills: Array.isArray(p.skills) ? p.skills.filter(function (s) { return typeof s === 'string' && s; }) : [],
      country: String(p.country || ''),
      city: String(p.city || ''),
      remoteOk: p.remoteOk !== false,
      level: String(p.level || ''),
      /* The languages this reader can read. The product's reader reads Arabic and English, so
         those are the default; an empty list means "no language constraint", which is what
         unchecking every box means and is different from never having chosen. */
      /* null is "the reader has not declared anything", which is different from an empty list: an
         empty list is a reader who chose every language, and it means no constraint. */
      languages: Array.isArray(p.languages)
        ? p.languages.map(function (x) { return String(x || '').trim(); }).filter(Boolean)
        : null,
      cv: p.cv && typeof p.cv === 'object' ? p.cv : null,
      updatedAt: String(p.updatedAt || '')
    };
    return out;
  }

  /**
   * Save a patch onto the profile, stamp it, and hand the result to the account.
   * @param {Partial<ForYouProfile>|null} patch the fields to change
   * @returns {ForYouProfile|null} the saved profile, or null when there is no key to save under
   */
  function writeProfile(patch) {
    var key = profileKey();
    if (!key) return null;
    var next = readProfile();
    if (patch && typeof patch === 'object') {
      Object.keys(patch).forEach(function (k) { next[k] = patch[k]; });
    }
    next.updatedAt = new Date().toISOString();
    writeJson(key, next);
    CTX_CACHE.key = '';
    queueServerWrite(next);
    return next;
  }

  /* ── the account's copy ─────────────────────────────────────────────────
   * The profile is on the account now (062_for_you_profile.sql), and the browser copy above stays
   * the cache: a page reads it synchronously, draws, and this replaces it with the account's record
   * when there is one. An account with no server profile - every account that existed before this
   * shipped - answers `profile: null`, and the browser copy stands untouched. That is the whole
   * point: nobody loses their For you answers on the first load after the deploy.
   *
   * Every call here is best-effort. No API, no token, a static host: the profile keeps working
   * exactly as it did, from localStorage, and nothing on the page waits for a network answer. */
  var SERVER = { key: '', reading: null };

  function serverRequest(path, options) {
    var api = window.HYT_API;
    if (!api || typeof api.request !== 'function') return Promise.reject(new Error('no api'));
    return api.request(path, options || {});
  }

  /** The account's profile, or null. Never rejects: a caller only has to decide what to draw. */
  function readServerProfile() {
    return serverRequest('/profile/for-you', { method: 'GET' })
      .then(function (body) { return body && body.profile ? body.profile : null; })
      .catch(function () { return null; });
  }

  /** Put this browser's copy on the account, so the record the matcher used exists on the server. */
  function queueServerWrite(profile) {
    var key = profileKey();
    if (!key || !profile || profileIsEmpty(profile)) return;
    serverRequest('/profile/for-you', {
      method: 'PUT',
      body: {
        targetRole: profile.targetRole,
        skills: profile.skills,
        country: profile.country,
        city: profile.city,
        remoteOk: profile.remoteOk !== false
      }
    }).catch(function () { /* offline or signed out: the browser copy is still the cache */ });
  }

  /* A rendered list, with the profile that produced it.
   *
   * The ranking happens here, so this page is the only thing that knows what it drew. After a list
   * is scored it posts the profile it scored under and the ids in the order they were drawn, and the
   * server keeps them together (072_for_you_renders.sql). That is what makes a list replayable and
   * what makes a list drawn under a changed profile detectably different rather than silently
   * re-ranked.
   *
   * Best-effort, like every other call here: no token, no API, offline - the page draws exactly as
   * it did. One record per distinct (tab, profile, items): the pool is cached per context key, so
   * without this the same list would be recorded again on every repaint. */
  var RENDER_RECORDED = {};

  /**
   * Record that a list was drawn under a profile, once per distinct pair.
   * @param {string} tab the tab the list was drawn on
   * @param {ForYouProfile} profile the profile it was drawn under
   * @param {ForYouScore[]} list the scored records that were drawn
   * @returns {void}
   */
  function recordRender(tab, profile, list) {
    if (!profile || profileIsEmpty(profile) || !list || !list.length) return;
    var ids = list.map(function (m) { return String((m.record && m.record.id) || ''); }).filter(Boolean);
    if (!ids.length) return;
    var key = [tab, profile.targetRole || '', (profile.skills || []).join('|'), profile.country || '',
      profile.city || '', profile.remoteOk !== false ? '1' : '0', ids.join(',')].join('~');
    if (RENDER_RECORDED[key]) return;
    RENDER_RECORDED[key] = 1;
    serverRequest('/profile/for-you/render', {
      method: 'POST',
      body: {
        tab: tab,
        profile: {
          targetRole: profile.targetRole || '',
          skills: profile.skills || [],
          country: profile.country || '',
          city: profile.city || '',
          remoteOk: profile.remoteOk !== false
        },
        items: list.map(function (m) {
          return { id: (m.record && m.record.id) || '', score: typeof m.sortKey === 'number' ? m.sortKey : undefined };
        })
      }
    }).catch(function () { delete RENDER_RECORDED[key]; });
  }

  /** Read the account's profile once per account and adopt it when it has one. */
  /**
   * Read the account's copy of the profile into the browser copy, once per account.
   * @returns {Promise<ForYouProfile|null>} the profile the account holds, or null when it holds
   *   nothing worth replacing the browser copy with
   */
  function hydrateFromServer() {
    var key = profileKey();
    if (!key || !currentUserId()) return Promise.resolve(null);
    if (SERVER.key === key) return SERVER.reading || Promise.resolve(null);
    SERVER.key = key;
    SERVER.reading = readServerProfile().then(function (server) {
      if (!server) return null;
      var base = emptyProfile();
      var merged = {
        v: 1,
        targetRole: server.targetRole || base.targetRole,
        skills: Array.isArray(server.skills) ? server.skills : base.skills,
        country: server.country || base.country,
        city: server.city || base.city,
        remoteOk: server.remoteOk !== false,
        level: readProfile().level,
        languages: readProfile().languages,
        cv: readProfile().cv,
        updatedAt: server.updatedAt || ''
      };
      /* Only when the account actually holds something: a null record must not blank the browser
         copy, and neither must a record whose fields are all empty. */
      if (profileIsEmpty(merged)) return null;
      writeJson(key, merged);
      CTX_CACHE.key = '';
      return merged;
    }).catch(function () { return null; });
    return SERVER.reading;
  }

  function clearProfile() {
    var key = profileKey();
    if (!key) return;
    try { window.localStorage.removeItem(key); } catch (e) {}
    CTX_CACHE.key = '';
  }

  /**
   * Whether the profile says nothing a match could use.
   * @param {ForYouProfile|null} p the profile
   * @returns {boolean} true when it names no role, no skill and no place
   */
  function profileIsEmpty(p) {
    return !p || (!p.targetRole && !(p.skills && p.skills.length) && !p.country && !p.city);
  }

  /* ── the data the match reads ─────────────────────────────────────────── */
  var DATA = {
    courses: [],
    opps: [],
    jobs: [],
    skillCourses: {},
    byCourseId: {},
    byOppId: {},
    byJobId: {},
    loaded: false
  };

  function fetchJson(rel) {
    return fetch(PAGE_PREFIX + rel).then(function (r) {
      return r.ok ? r.json() : null;
    }).catch(function () { return null; });
  }

  // the two rules the jobs page applies: a link a visitor can open, and not a posting the collector
  // marked stale because its own page answered 404 or 410. This page builds its own list, so without
  // the second rule a closed posting stays visible here after the jobs page has dropped it.
  function usableJob(j) {
    if (window.HYT_CATALOG && typeof window.HYT_CATALOG.usableJob === 'function') return window.HYT_CATALOG.usableJob(j);
    return j && typeof j.apply_url === 'string' && /^https?:\/\//i.test(j.apply_url) && !j.stale;
  }

  var DATA_PROMISE = null;

  function loadData() {
    if (DATA_PROMISE) return DATA_PROMISE;
    DATA_PROMISE = (function () {
      var store = window.HYT_CATALOG;
      /* A board that draws internships or jobs does not need the 10,520-course catalogue. Hydrating
         it here put the whole catalogue in memory on pages that can never draw a course - measured
         on the live build: a signed-in student tapping Jobs left jobs.html holding 10,520 courses,
         the exact state in which a phone-width keystroke stops answering. A page that has nothing
         to do with courses says so on its body: data-hyt-courses="off". Everything else, including
         every page with a for-you section, hydrates exactly as before. */
      var wantsCourses = !document.body || document.body.getAttribute('data-hyt-courses') !== 'off';
      /* The index carries one array per row for the fields this board ranks on, and it is 1.56 MB
         gzipped against the catalogue's 7.64 MB: a board that can be ranked from the index does not
         need the whole catalogue in memory first. syncCatalog() stays as the fallback for the day
         the index is absent or empty, and getAllCourses() below remains the last resort. */
      var INDEX_ROWS = null;
      var coursesReady = Promise.resolve();
      if (store && wantsCourses) {
        if (typeof store.loadCatalogueIndex === 'function') {
          coursesReady = store.loadCatalogueIndex().then(function (rows) {
            if (Array.isArray(rows) && rows.length) { INDEX_ROWS = rows; return; }
            return (typeof store.syncCatalog === 'function') ? store.syncCatalog().catch(function () {}) : null;
          }).catch(function () {
            return (typeof store.syncCatalog === 'function') ? store.syncCatalog().catch(function () {}) : null;
          });
        } else if (typeof store.syncCatalog === 'function') {
          coursesReady = store.syncCatalog().catch(function () {});
        }
      }

      return coursesReady.then(function () {
        var all = (Array.isArray(INDEX_ROWS) && INDEX_ROWS.length)
          ? INDEX_ROWS
          : ((store && typeof store.getAllCourses === 'function') ? store.getAllCourses() : []);
        // the catalog is English only: a compact (Arabic) record carries no skills and is
        // kept out of the catalog store, so it is kept out here too, never re-added
        DATA.courses = (Array.isArray(all) ? all : []).filter(function (c) {
          return c && c.compact !== true;
        });
        return Promise.all([
          fetchJson('data/opportunities.json'),
          fetchJson('data/jobs-live.json'),
          fetchJson('data/skill-courses.json')
        ]);
      }).then(function (res) {
        var opps = res[0];
        if (!Array.isArray(opps)) {
          var st = window.HYT_CATALOG;
          opps = (st && typeof st.getAllOpportunities === 'function') ? st.getAllOpportunities() : [];
        }
        DATA.opps = Array.isArray(opps) ? opps.slice() : [];

        var jobsFile = res[1];
        var rawJobs = (jobsFile && Array.isArray(jobsFile.jobs)) ? jobsFile.jobs : (Array.isArray(jobsFile) ? jobsFile : []);
        // the same order and the same filter the jobs page uses, so a details link built
        // here opens the same posting it does there
        DATA.jobs = rawJobs.filter(usableJob).map(function (j) {
          j.__jid = window.HYT_CATALOG.jobIdentity(j);
          return j;
        });

        var sc = res[2];
        DATA.skillCourses = (sc && sc.skills && typeof sc.skills === 'object') ? sc.skills : {};

        DATA.byCourseId = {};
        DATA.courses.forEach(function (c) { if (c && c.id) DATA.byCourseId[String(c.id)] = c; });
        DATA.byOppId = {};
        DATA.opps.forEach(function (o) { if (o && o.id) DATA.byOppId[String(o.id)] = o; });
        DATA.byJobId = {};
        DATA.jobs.forEach(function (j) { if (j && j.__jid) DATA.byJobId[j.__jid] = j; });

        DATA.loaded = true;
        return DATA;
      });
    })();
    return DATA_PROMISE;
  }

  /* ── the skill vocabulary, built from the catalog itself ────────────── */
  var VOCAB = null;
  var VOCAB_FOR = '';

  /* Built once per catalogue, not once per page.
   *
   * It used to be built once, full stop: the first caller won, and a caller that ran before the
   * catalogue arrived - anything that scored a record early, or read a skill frequency - froze an
   * empty vocabulary for the rest of the page's life. Then every skill was compared by its raw
   * spelling and every frequency was zero, which is invisible on a page that happens to load the
   * catalogue first and wrong on one that does not. The stamp is what the vocabulary was built
   * from, so it is rebuilt when the catalogue it describes changes. */
  function vocabStamp() {
    return [DATA.loaded ? 1 : 0, DATA.courses.length, DATA.opps.length, DATA.jobs.length].join(':');
  }

  function buildVocab() {
    var stamp = vocabStamp();
    if (VOCAB && VOCAB_FOR === stamp) return VOCAB;
    var freq = {};
    var canonical = {};

    function add(list) {
      if (!Array.isArray(list)) return;
      list.forEach(function (raw) {
        var name = String(raw || '').trim();
        if (!name) return;
        var low = name.toLowerCase();
        freq[low] = (freq[low] || 0) + 1;
        // the spelling the data uses most wins, so the chip prints the catalog's own word
        if (!canonical[low] || name.length < canonical[low].length) canonical[low] = name;
      });
    }

    DATA.courses.forEach(function (c) { add(c && c.skills); });
    DATA.opps.forEach(function (o) { add(o && o.skills); });
    DATA.jobs.forEach(function (j) { add(j && j.skills); });

    // Spellings a CV uses for a skill the catalog names differently. An alias only counts
    // when its target really is in the vocabulary; nothing new is introduced here.
    var ALIASES = {
      js: 'JavaScript', nodejs: 'Node.js', node: 'Node.js', py: 'Python', python3: 'Python',
      ml: 'Machine Learning', ai: 'AI Foundations', genai: 'LLMs', llm: 'LLMs', llms: 'LLMs',
      postgres: 'SQL', postgresql: 'SQL', mysql: 'SQL', 'sql server': 'SQL', tsql: 'SQL',
      rest: 'REST APIs', restful: 'REST APIs', api: 'REST APIs', apis: 'REST APIs',
      k8s: 'Kubernetes', cicd: 'DevOps', 'ci/cd': 'DevOps', ux: 'UX Design', ui: 'UI Design',
      figma: 'UI Design', tf: 'Terraform', 'gcp ': 'GCP', 'aws ': 'AWS'
    };

    var aliasMap = {};
    Object.keys(ALIASES).forEach(function (a) {
      var target = ALIASES[a].trim();
      if (freq[target.toLowerCase()]) aliasMap[a.trim()] = target;
    });

    VOCAB = { freq: freq, canonical: canonical, aliases: aliasMap, size: Object.keys(freq).length };
    VOCAB_FOR = stamp;
    return VOCAB;
  }

  /**
   * A skill's name as the catalogue spells it.
   * @param {unknown} name the skill as a record or a profile writes it
   * @returns {string} the catalogue's spelling, the name as given when the catalogue has no
   *   alias for it, or '' for nothing at all
   */
  function canonicalSkill(name) {
    var v = buildVocab();
    var raw = String(name || '').trim();
    if (!raw) return '';
    var low = raw.toLowerCase();
    if (v.canonical[low]) return v.canonical[low];
    if (v.aliases[low]) return v.aliases[low];
    return raw;
  }

  /* ── what the reader can use ─────────────────────────────────────────────────────────
   *
   * Language and level are constraints on the set, not nudges on the score. A card in a language
   * the reader cannot use is not a worse match, it is not a card for them; a 2% tie-break settled
   * ties between two cards that already fit and left a Spanish or Japanese row in the list.
   *
   * Measured over the shipped catalogue: language is 20 values with English 8,242, no language
   * 1,319, then Spanish 216, Chinese 47, Arabic 45 and a long tail; level is 13 values with 6,485
   * rows holding none, and it mixes two vocabularies (Undergraduate/Graduate/High School/Non-Credit
   * beside Beginner/Intermediate/Advanced). So language is a list the reader picks from, and level
   * is a choice with an honest "level not stated" option, because 64% of the catalogue has none and
   * a default level filter would either empty the list or quietly mean nothing.
   *
   * A row that records no language is kept: dropping 1,319 rows on a field nobody filled would be
   * the product inventing a fact about them. The card says so instead. */
  function languageOf(record) {
    return String((record && record.language) || '').trim();
  }

  function levelOf(record) {
    var raw = String((record && (record.level || record.experience_level)) || '').trim();
    // "Not Applicable" is the postings' way of saying the field was not filled, not a level
    if (!raw || /^not applicable$/i.test(raw)) return '';
    return raw;
  }

  /* The product's own reader reads Arabic and English, so those are the fallback when the reader has
     declared nothing - and only then. A declaration wins, including a declaration of one language,
     and the panel says on screen which of the two it is using, so a default is never mistaken for a
     fact about the reader. */
  var FALLBACK_LANGUAGES = ['English', 'Arabic'];

  function languagesDeclared() {
    return Array.isArray(readProfile().languages);
  }

  function readerLanguages() {
    var p = readProfile();
    return Array.isArray(p.languages) ? p.languages : FALLBACK_LANGUAGES.slice();
  }

  function languageAllowed(record) {
    var chosen = readerLanguages();
    if (!chosen.length) return true;                 // no constraint chosen
    var lang = languageOf(record);
    if (!lang) return true;                          // nothing claimed: kept, and the card says so
    for (var i = 0; i < chosen.length; i++) {
      if (String(chosen[i]).toLowerCase() === lang.toLowerCase()) return true;
    }
    return false;
  }

  function levelAllowed(record) {
    var want = String(readProfile().level || '').trim();
    if (!want) return true;
    var have = levelOf(record);
    if (!have) return want.toLowerCase() === 'not stated';
    return have.toLowerCase() === want.toLowerCase();
  }

  function readerConstrains() {
    var p = readProfile();
    return (Array.isArray(p.languages) ? p.languages.length : 2) > 0 || String(p.level || '').trim() !== '';
  }

  /* The values that exist in the set in hand, with how many rows each one leaves, so a reader is
     never offered a filter that empties the panel. */
  function valueCounts(list, of) {
    var t = {};
    list.forEach(function (m) {
      var v = of(m.record);
      var key = v || 'not stated';
      t[key] = (t[key] || 0) + 1;
    });
    return t;
  }

  /**
   * How many catalogue records list a skill.
   * @param {unknown} name the skill as written; case and spacing do not matter
   * @returns {number} the number of records that list it, 0 when none does
   */
  function skillFrequency(name) {
    var v = buildVocab();
    return v.freq[String(name || '').toLowerCase()] || 0;
  }

  function skillList(record) {
    var out = [];
    var seen = {};
    (record && Array.isArray(record.skills) ? record.skills : []).forEach(function (raw) {
      var name = String(raw || '').trim();
      if (!name) return;
      var low = name.toLowerCase();
      if (seen[low]) return;
      seen[low] = true;
      out.push({ name: name, lower: low });
    });
    return out;
  }

  /* ── what the profile points at ───────────────────────────────────────── */
  // The profile says a role and some skills. Those are turned into the catalog's own
  // vocabulary here: which tracks the role reads like, and which tracks carry the skills.
  // Everything else in this file compares records against that, so there is one place to
  // look when a match looks wrong.
  var CTX_CACHE = { key: '', stamp: '', ctx: null };

  /* The faculty vocabulary on an account is not the catalogue's. Settings and onboarding store
     either the catalogue's own value ('computers-ai', 'business') or the older short one
     ('computers', 'commerce'), and a value the catalogue never uses matches nothing: the student
     would sit in a faculty and the matcher would say no record is in it. */
  var FACULTY_ALIAS = {
    computers: 'computers-ai',
    commerce: 'business',
    it: 'computers-ai',
    cs: 'computers-ai',
    // the postings file names its discipline 'computing' where an account stores 'computers-ai'
    computing: 'computers-ai'
  };

  /**
   * The canonical faculty slug for a value a page holds.
   * @param {unknown} value a slug, a label, or whatever the caller has in hand
   * @returns {string} the canonical slug, or '' when the value names no faculty
   */
  function catalogueFaculty(value) {
    var k = String(value || '').trim().toLowerCase();
    if (!k) return '';
    return FACULTY_ALIAS[k] || k;
  }

  /* The evidence the account itself holds, which the matcher is allowed to use: the faculty on the
     account, the track the account is on, the skills the account carries, and the track and faculty
     of every course the student saved.
   *
   * All of them are records rather than guesses - the account row says the faculty, the wizard, an
   * enrolment or a CV check wrote the track, a CV check wrote the skills, and a saved course's own
   * row says which track and faculty it is filed under. They are read here, not handed in by each
   * page, because the surface that draws the cards (the three For you tabs) built its context from
   * the profile alone: the account's faculty reached no scorer, so a student who had set one got
   * nothing from it while the dashboard panel went on listing it as something the card knew.
   *
   * The track and the skills are the account's own answer about itself, and they were the two things
   * the matcher never read: a student whose CV named their track and their skills, and who had not
   * typed them into the For you form, was scored as if the account were empty. */
  function accountEvidence() {
    var out = { faculty: '', track: '', trackSource: '', skills: [], tracks: [], faculties: [] };
    var u = currentUser();
    if (u && u.faculty) out.faculty = String(u.faculty);
    var onb = (u && u.onboarding && typeof u.onboarding === 'object') ? u.onboarding : null;
    out.track = String((u && u.careerTrack) || (onb && onb.careerTrack) || '').trim();
    out.trackSource = String((u && u.careerTrackSource) || '').trim();
    out.skills = accountSkills(u, onb);
    var store = window.HYT_CATALOG;
    var favs = (store && typeof store.getFavorites === 'function') ? (store.getFavorites() || {}) : {};
    (Array.isArray(favs.courses) ? favs.courses : []).forEach(function (rawId) {
      var id = window.hytResolveCourseId ? window.hytResolveCourseId(rawId) : rawId;
      var c = (store && typeof store.getCourseById === 'function') ? store.getCourseById(id) : null;
      if (!c) return;
      if (c.track) out.tracks.push(c.track);
      if (c.faculty) out.faculties.push(c.faculty);
    });
    return out;
  }

  /* The skills the account itself holds, in one list: what the CV check read out of the student's
   * own file, and what the wizard's answer stored. Three shapes answer for the same fact because
   * the account row, the lite server and the demo store each put it somewhere slightly different,
   * and a surface that read only one of them would call an account empty that has skills on it. */
  function accountSkills(u, onb) {
    var out = [];
    var seen = {};
    function add(list) {
      if (!Array.isArray(list)) return;
      list.forEach(function (raw) {
        var v = String(raw == null ? '' : raw).trim();
        if (!v) return;
        var k = v.toLowerCase();
        if (seen[k]) return;
        seen[k] = true;
        out.push(v);
      });
    }
    add(u && u.skills);
    add(onb && onb.skills);
    add(u && u.cv && u.cv.skills);
    return out.slice(0, 40);
  }

  /* `extra` is for a surface that knows something the profile does not: the faculty on the
     student's account, and the tracks of the courses they have already saved. It adds to the same
     signals the profile sets, so a caller never keeps a second copy of the scoring rules. */
  /**
   * Build what the matcher reads from a profile, plus whatever a calling page knows that the
   * profile does not.
   * @param {ForYouProfile} p the profile
   * @param {{faculty?: string, faculties?: string[], tracks?: string[]}|null} [extra] what the
   *   calling page holds and the profile does not: the faculty on the account, the faculties it
   *   names, and the tracks it names. Each is used only when it has something in it.
   * @returns {ForYouContext} the context every scorer and the radar read
   */
  function buildContext(p, extra) {
    var ctx = {
      profile: p,
      empty: profileIsEmpty(p),
      skills: {},
      skillCount: 0,
      targetRole: String(p.targetRole || '').trim(),
      targetTokens: tokens(p.targetRole),
      targetTracks: {},
      targetFaculties: {},
      country: String(p.country || '').trim(),
      city: String(p.city || '').trim(),
      remoteOk: p.remoteOk !== false
    };

    (p.skills || []).forEach(function (raw) {
      var name = canonicalSkill(raw);
      if (!name) return;
      ctx.skills[name.toLowerCase()] = name;
      ctx.skillCount++;
    });

    var ex = extra || {};
    /* What the account holds, plus whatever the calling page handed in; the page's own facts are
       used first when it has them. */
    var evidence = accountEvidence();
    var extraFaculty = catalogueFaculty(ex.faculty || evidence.faculty);
    if (extraFaculty) ctx.targetFaculties[extraFaculty] = 'account';
    /* The account's own track, and the skills the account itself carries.
     *
     * The track is the strongest single thing the account says about itself - the student picked it
     * in the wizard, an enrolment set it, or a CV check read it out of their file - so it is kept as
     * its own source rather than folded in with the tracks the profile merely points at. The skills
     * are added to the same vocabulary the profile's own list fills, because a card that matches a
     * skill the student's CV named is a real match whether or not they retyped it here. */
    var accountTrack = String(evidence.track || '').trim().toLowerCase();
    if (accountTrack) ctx.targetTracks[accountTrack] = 'account';
    (evidence.skills || []).forEach(function (raw) {
      var name = canonicalSkill(raw);
      if (!name) return;
      var k = name.toLowerCase();
      if (ctx.skills[k]) return;
      ctx.skills[k] = name;
      ctx.skillCount++;
    });
    (ex.tracks && ex.tracks.length ? ex.tracks : evidence.tracks).forEach(function (t) {
      var k = String(t || '').trim().toLowerCase();
      if (k) ctx.targetTracks[k] = 'saved';
    });
    /* A saved course is the student's own choice and its row names its faculty, so the faculty it
       is filed under is evidence the card may quote. A track is not: see the note below. */
    (ex.faculties && ex.faculties.length ? ex.faculties : evidence.faculties).forEach(function (f) {
      var k = catalogueFaculty(f);
      if (k) ctx.targetFaculties[k] = ctx.targetFaculties[k] || 'saved';
    });

    // 1. tracks whose name reads like the target role
    if (ctx.targetTokens.length) {
      var byRole = {};
      DATA.courses.forEach(function (c) {
        if (!c || !c.track) return;
        var ov = overlapCount(tokens(trackLabel(c.track)), ctx.targetTokens);
        if (ov > 0) byRole[c.track] = Math.max(byRole[c.track] || 0, ov);
      });
      Object.keys(byRole)
        .sort(function (a, b) { return byRole[b] - byRole[a]; })
        .slice(0, 6)
        .forEach(function (t) { ctx.targetTracks[t] = 'role'; });
    }

    // 2. tracks that carry the skills the profile lists
    if (ctx.skillCount) {
      var skillTracks = {};
      DATA.courses.forEach(function (c) {
        if (!c || !c.track || !Array.isArray(c.skills)) return;
        var hit = 0;
        var t = skillTracks[c.track] || (skillTracks[c.track] = { hits: 0, skills: {}, faculties: {} });
        c.skills.forEach(function (s) {
          var key = String(s || '').trim().toLowerCase();
          if (!ctx.skills[key]) return;
          hit++;
          t.skills[key] = true;
        });
        if (hit > 0) {
          t.hits += hit;
          /* Which faculties this track's hitting rows are actually filed under, read row by row:
             the gate below asks whether one of them is the student's own faculty, so the answer has
             to come from the rows that matched rather than from one faculty guessed for the track. */
          var rowFaculty = catalogueFaculty(c.faculty || '');
          if (rowFaculty) t.faculties[rowFaculty] = true;
        }
      });
      /* A track qualifies on the number of the student's skills it actually teaches, not on how
         many rows happen to mention one of them.
       *
       * The old rule counted rows, so one common skill carried a whole track in: a profile of
       * Excel, Accounting and QuickBooks put Excel into nine tracks - software-engineering and
       * cloud-devops among them, on 10 and 9 rows - and the accountant's page 1 became Selenium
       * WebDriver and "Preprocessing Unstructured Data for LLM Applications". Measured over the
       * shipped catalogue, no track carries more than one of those three skills; an ML profile of
       * Python, Machine Learning and Docker has three of three in each of its real tracks. Two
       * shared skills are a pattern, one is a coincidence.
       *
       * A profile with a single skill can only offer one, so it is judged by share instead: the
       * track has to hold half of the hits the best track holds, which keeps Excel pointing at
       * business and data and drops the nine tracks it merely appears in. */
      var ranked = Object.keys(skillTracks).sort(function (a, b) { return skillTracks[b].hits - skillTracks[a].hits; });
      var top = ranked.length ? skillTracks[ranked[0]].hits : 0;
      var need = Math.min(2, ctx.skillCount);
      var share = need >= 2 ? 0.25 : 0.5;
      ranked.forEach(function (t) {
        var st = skillTracks[t];
        var distinct = Object.keys(st.skills).length;
        if (!(distinct >= need && st.hits >= Math.max(3, top * share))) return;
        /* A track the student's skills reach is still not their track when the account says they
           are in another faculty.
         *
         * This is the defect the owner reported as "the recommendations are wrong: on an account
           that is not engineering, they are engineering items". Two ordinary skills did it: a
           profile of Python, Excel and Communication qualified software-engineering, data-science,
           cloud-devops and ai-deeplearning at two distinct skills each, every course in those four
           tracks then scored a full track match, and a business student's page 1 became
           "Architecting for Performance, Security, and Operations" and "Build End-to-End RPA
           Solutions with UiPath". The faculty on the account only ever added half a signal and
           never excluded anything, so it could not outvote four tracks the skills had opened.
         *
         * The gate is row-level evidence, not a guess about the track: a skill-derived track stays
           only when one of the rows that taught the student's skills is filed under the student's
           own faculty. A profile with no faculty on the account is not gated - there is nothing to
           gate against - and a track the account names itself is never gated, because that is the
           student saying where they are. */
        if (extraFaculty && !st.faculties[extraFaculty]) return;
        ctx.targetTracks[t] = ctx.targetTracks[t] || 'skills';
      });
    }

    /* A faculty is never inferred from a track any more.
     *
     * It used to be: trackFaculty[track] was assigned once per catalogue row, so whichever row was
     * read last decided the faculty of the whole track. Measured over the shipped catalogue, 7 of
     * the 31 tracks were filed under a faculty most of their rows are not in - design on
     * engineering (7 of its 306 rows), business on general (100 of 983), data-science on business
     * (13 of 376), digital-marketing on general (6 of 160), humanities on science, and
     * global-languages and health on the wrong side of their own split. The card then told a
     * graphic designer that "Steam Turbine Thermodynamics, Design and Control Systems" was in
     * Engineering, "the faculty your saved courses are in", when the course they had saved was a
     * design course. A wrong recommendation is annoying; an explanation the student's own records
     * do not support is the product lying about them.
     *
     * A track now only ever points at itself. The two things that can put a faculty in this
     * context are the faculty on the account and the faculty of a course the student saved, and a
     * card names whichever one it used. */

    /* `empty` is the question every surface asks before it scores anything, and it used to be
     * answered by the profile alone.
     *
     * A student who had set a faculty, or saved a course, and had not yet written a target role or
     * a skill got the "Nothing can fit yet. Set a target role, add a few skills" box on all three
     * For you tabs - while the dashboard panel above them listed the faculty as something the card
     * knew and sent them there. The one surface that could pick for them refused, and the picks it
     * could have made were the faculty's own courses. The account evidence is collected above, so
     * the question is asked after it: a profile with nothing in it is only empty when the account
     * holds nothing either. */
    ctx.silent = !ctx.skillCount && !ctx.targetRole;
    ctx.empty = profileIsEmpty(p) && !Object.keys(ctx.targetTracks).length && !Object.keys(ctx.targetFaculties).length;

    ctx.key = [currentUserId(), ctx.targetRole, Object.keys(ctx.skills).sort().join('|'),
      Object.keys(ctx.targetTracks).sort().join('|'), Object.keys(ctx.targetFaculties).sort().join('|'),
      ctx.country, ctx.city, String(ctx.remoteOk)].join('~');
    return ctx;
  }

  /**
   * The context for the current profile, cached until the profile or the account changes.
   * @returns {ForYouContext} what the matcher reads
   */
  function context() {
    var p = readProfile();
    var key = profileKey();
    if (CTX_CACHE.ctx && CTX_CACHE.key === key && CTX_CACHE.stamp === p.updatedAt) return CTX_CACHE.ctx;
    var ctx = buildContext(p);
    CTX_CACHE = { key: key, stamp: p.updatedAt, ctx: ctx };
    return ctx;
  }

  /* ── one record against the profile ───────────────────────────────────── */
  /**
   * A catalogue row or a posting, as the scorer reads it. Every field is optional: a course, an
   * internship and a job each carry a different subset, and the scorer guards each one before it
   * uses it.
   * @typedef {Object} ForYouRecord
   * @property {string} [id]
   * @property {string[]} [skills] the skills the row names, in any spelling
   * @property {string} [title]
   * @property {string} [titleEn]
   * @property {string} [track]
   * @property {string} [faculty]
   * @property {string} [facultyTrack] the opportunities page's faculty, filled in even when a posting names no discipline
   * @property {string} [discipline]
   * @property {string} [country]
   * @property {string} [location]
   * @property {string} [locationEn]
   * @property {boolean} [remote]
   * @property {string} [language]
   * @property {number} [rating] the course's own rating, printed on the card
   * @property {number} [reviewsCount] how many reviews that rating is built from
   */

  /**
   * What the profile points at, built once per profile change (buildContext below).
   * @typedef {Object} ForYouContext
   * @property {Object<string, string>} skills the profile's skills, keyed by lower-case name
   * @property {number} skillCount
   * @property {string} targetRole
   * @property {string[]} targetTokens
   * @property {Object<string, string>} targetTracks track slug -> what pointed at it: 'saved', 'account' or 'skills'
   * @property {Object<string, string>} targetFaculties faculty -> what pointed at it: 'saved' or 'account'
   * @property {string} country
   * @property {string} city
   * @property {boolean} remoteOk
   * @property {ForYouProfile} profile the profile it was built from
   * @property {boolean} empty whether anything at all can be scored
   * @property {boolean} [silent] whether the profile names neither a role nor a skill
   * @property {string} [key] the profile this context was built from
   */

  /**
   * One record scored against the profile, and everything the card is allowed to say about it.
   * @typedef {Object} ForYouScore
   * @property {ForYouRecord|null} record
   * @property {'course'|'internship'|'job'} kind
   * @property {number} fit 0 to 1
   * @property {number} pct fit as the whole percentage a card prints
   * @property {boolean} hasSkillData whether the record lists any skill at all
   * @property {string[]} matched the record's skills the profile also has
   * @property {string[]} gaps the record's skills the profile lacks, rarest first
   * @property {string[]} reasons the sentences a card may print, in the order it found them
   * @property {boolean} fits whether the record may be listed at all
   * @property {boolean} recommended whether it is worth opening
   * @property {string} recReason why it was recommended, empty when it was not
   * @property {string} label the chip: '78% fit', 'no overlap', 'in your faculty', or ''
   * @property {number|null} skillSignal
   * @property {number|null} roleSignal
   * @property {number|null} trackSignal
   * @property {number|null} placeSignal
   * @property {number} sortKey records with skills sort above records without
   * @property {number} coherence 1 for the student's track, 0.5 for their faculty, 0 otherwise
   * @property {number} rarity how rare the rarest skill it matched is
   */
  // Weights: skills 0.5, title 0.2, track 0.2, place 0.1. A signal the record cannot supply
  // (no skills field, no country) is left out of the mean instead of counting as zero, and
  // the card says which signals were used. A record with no skills field never gets a
  // percentage at all: the one thing that would make this feel dishonest is a made-up 0%.
  var WEIGHTS = { skills: 0.5, role: 0.2, track: 0.2, place: 0.1 };

  /* How much of the target role a title carries, said out loud.
   *
   * "Marketing Analyst Intern" against the target role "Data Analyst" shares one word of two, and
   * the old line - "its title lines up with your target role, Data Analyst" - read as a full match
   * for a marketing job. The overlap itself is deliberate: a word the role names is a real signal,
   * and it is the only one a posting's title can give. So the match stays and the sentence stops
   * claiming more than it found: it names the shared word whenever the title does not carry the
   * whole role. */
  /**
   * The sentence a title's match with the target role earns.
   * @param {ForYouContext} ctx what the profile points at
   * @param {string[]} titleTokens the record's title words - read by nobody; the sentence only
   *   needs the count, which is passed as `ov`
   * @param {number} ov how many of the role's words the title carries
   * @param {string} [subject] which title was matched - read by nobody either; both call sites
   *   read "your target role" the same way
   * @returns {string} the sentence, or '' when there is no target role to match
   */
  function roleOverlapPhrase(ctx, titleTokens, ov, subject) {
    if (!ctx.targetTokens.length) return '';
    /* The rule the matcher applied is not a reason a reader accepts: "its title shares the word
       "data" with your target role, Data Analyst" tells a student how the scoring works, not why
       the record is worth their time. The sentence says what it found and no more - a title that
       carries the whole role matches it, a title that carries one word of it partly matches - and
       it stays one line, because a card's reason is a caption and not a paragraph. */
    var whole = ov >= ctx.targetTokens.length;
    return (whole ? 'Matches' : 'Partly matches') + ' your target role, ' + ctx.targetRole;
  }

  /**
   * Score one record against the profile.
   * @param {ForYouRecord|null} record the row as the page loaded it
   * @param {'course'|'internship'|'job'} kind which catalogue the row came from
   * @param {ForYouContext} ctx what the profile points at
   * @returns {ForYouScore} the score, and the sentences a card may print about it
   */
  function scoreRecord(record, kind, ctx) {
    /** @type {ForYouScore} */
    var out = {
      record: record,
      kind: kind,
      fit: 0,
      pct: 0,
      hasSkillData: false,
      matched: [],
      gaps: [],
      reasons: [],
      fits: false,
      recommended: false,
      recReason: '',
      label: '',
      skillSignal: null,
      roleSignal: null,
      trackSignal: null,
      placeSignal: null,
      sortKey: 0,
      coherence: 0,
      rarity: 0
    };
    if (!record || !ctx) return out;

    var parts = [];
    var skills = skillList(record);
    out.hasSkillData = skills.length > 0;

    if (out.hasSkillData) {
      var matched = [];
      var missing = [];
      skills.forEach(function (s) {
        if (ctx.skills[s.lower]) matched.push(s.name);
        else missing.push(s.name);
      });
      out.matched = matched;
      out.skillSignal = matched.length / skills.length;
      parts.push({ w: WEIGHTS.skills, v: out.skillSignal });
      /* His rule of 20 December: every line on a back is about this record or this reader, and where
         there is nothing specific to say it says nothing. "None of its 1 skills are on your profile
         yet" was the same sentence on every card he opened and named nothing; the gap below it names
         the skill and a course that teaches it, which is the specific form of the same fact. */
      if (matched.length) {
        out.reasons.push(matched.length + ' of its ' + skills.length + ' skills are on your profile: ' +
          matched.slice(0, 3).join(', '));
      }
      out.gaps = missing.sort(function (a, b) {
        return (skillFrequency(b) - skillFrequency(a)) || a.localeCompare(b);
      }).slice(0, 5);
    }

    var titleTokens = tokens(record.title || record.titleEn || '');
    if (ctx.targetTokens.length && titleTokens.length) {
      var ov = overlapCount(titleTokens, ctx.targetTokens);
      out.roleSignal = clamp01(ov / Math.min(ctx.targetTokens.length, 2));
      parts.push({ w: WEIGHTS.role, v: out.roleSignal });
      if (ov > 0) out.reasons.push(roleOverlapPhrase(ctx, titleTokens, ov));
    }

    /* A student who has set neither a target role nor a skill has nothing for the two signals
       above to compare: every record came back "no skill data", the role never matched, and the
       card under "Recommended For Your Track" was empty on an account that does have a faculty.
       The faculty on the account and the tracks of the courses they saved are the evidence there
       is, and they are read here rather than in a second scorer, so one rule still decides what a
       card may say. `silentProfile` is what keeps this off a profile that does have a role or
       skills: those two are scored and recommended exactly as they were. */
    var silentProfile = !ctx.skillCount && !ctx.targetRole;
    var track = String(record.track || '').trim().toLowerCase();
    /* A posting's own faculty is its `discipline`, and the opportunities page fills `facultyTrack`
       with 'computing' for a posting that names no discipline at all (js/opportunities.js, the
       normaliser's default). Matching on that default would put the FAO's agriculture internship
       in a computing student's faculty, so on a silent profile a posting is read from the field
       the data carries and the filled-in default is not quoted as evidence. A course is read as
       before. */
    var facultyRaw = (silentProfile && kind !== 'course')
      ? record.discipline
      : (record.faculty || record.facultyTrack || record.discipline);
    var faculty = String(facultyRaw || '').trim().toLowerCase();
    // the postings file names a discipline 'computing' where an account stores 'computers-ai': the
    // same faculty in two spellings, and only a silent profile reads the record's side of that map
    var facultyMatch = silentProfile ? catalogueFaculty(faculty) : faculty;
    if (Object.keys(ctx.targetTracks).length || Object.keys(ctx.targetFaculties).length) {
      if (track && ctx.targetTracks[track]) out.trackSignal = 1;
      else if (facultyMatch && ctx.targetFaculties[facultyMatch]) out.trackSignal = 0.5;
      else if (track || facultyMatch) out.trackSignal = 0;
      if (out.trackSignal !== null) {
        parts.push({ w: WEIGHTS.track, v: out.trackSignal });
        if (out.trackSignal === 1) {
          var trackWhy = ctx.targetTracks[track];
          out.reasons.push(trackWhy === 'saved'
            ? 'in the track of courses you saved: ' + trackLabel(track)
            : (trackWhy === 'account'
              ? 'in the track on your account: ' + trackLabel(track)
              : 'in a track your profile points at: ' + trackLabel(track)));
        } else if (out.trackSignal === 0.5) {
          /* Two facts can put a faculty here, and both are the student's own: the faculty on their
             account, or the faculty of a course they saved. The sentence names the one the match
             used, and there is no third wording, because a third wording would be a claim about
             the student's records that nothing in this function looked at. */
          out.reasons.push(ctx.targetFaculties[facultyMatch] === 'saved'
            ? 'in ' + facultyLabel(facultyMatch) + ', the faculty your saved courses are in'
            : 'in ' + facultyLabel(facultyMatch) + ', the faculty on your account');
        }
      }
    }

    if (kind === 'job' || kind === 'internship') {
      var country = String(record.country || '').trim();
      var location = String(record.location || record.locationEn || '');
      var remote = record.remote === true;
      if (remote && ctx.remoteOk) {
        out.placeSignal = 1;
        out.reasons.push('remote, and you said remote works for you');
      } else if (country && ctx.country && country.toLowerCase() === ctx.country.toLowerCase()) {
        out.placeSignal = 1;
        out.reasons.push('in ' + country + ', where you said you are');
      } else if (ctx.city && location && location.toLowerCase().indexOf(ctx.city.toLowerCase()) >= 0) {
        out.placeSignal = 1;
        out.reasons.push('in ' + ctx.city + ', where you said you are');
      } else if (country || location) {
        out.placeSignal = 0;
      }
      if (out.placeSignal !== null) parts.push({ w: WEIGHTS.place, v: out.placeSignal });
    }

    var wsum = 0;
    var vsum = 0;
    parts.forEach(function (p) { wsum += p.w; vsum += p.w * p.v; });
    out.fit = wsum ? vsum / wsum : 0;
    /* The language is a preference, applied where the fit is decided so the percentage a card
       prints and the order it is drawn in cannot disagree about it. */
    if (!readableLanguage(record.language)) out.fit = out.fit * LANGUAGE_PENALTY;
    out.pct = Math.round(out.fit * 100);
    /* No skills on the record, no words about skills: the chip used to read "no skill data", which
       narrates an absence and sits where a fact would be. It stays empty here, and the silent-profile
       branch below may still give it a real label ("in your faculty", "in the track you saved") for a
       reader whose own profile carries no skills to measure against. */
    out.label = out.hasSkillData ? (out.pct > 0 ? out.pct + '% fit' : 'no overlap') : '';
    /* A profile with no role and no skills has nothing to measure a percentage against, so the
     * chip names the record the pick actually used instead of printing a fit it cannot know. */
    if (silentProfile) {
      if (out.trackSignal === 1) out.label = ctx.targetTracks[track] === 'account' ? 'in your track' : 'in the track you saved';
      else if (out.trackSignal === 0.5) out.label = 'in your faculty';
    }

    var skillHit = out.hasSkillData && out.matched.length > 0;
    var roleHit = out.roleSignal !== null && out.roleSignal > 0;
    var trackHit = out.trackSignal !== null && out.trackSignal > 0;
    /* One shared skill is not a fit on its own.
     *
     * A course that lists exactly one skill, and lists one this student has, scores 100% on the
     * skills signal and reached page 1 on it: an accountant with Excel was shown "Selenium WebDriver
     * Advanced - Complete Framework" and "Preprocessing Unstructured Data for LLM Applications",
     * both filed under Programming, AI & Cybersecurity, both 78% fit. Twelve unrelated courses sat
     * at exactly 78% and the tie was settled alphabetically, so the page read as random as well as
     * wrong.
     *
     * The bar now depends on whether the record is somewhere the student already is. In a track they
     * point at, or in the faculty on their account or in a course they saved, one shared skill is
     * worth listing. Anywhere else it takes two: a single word in common between a profile and a
     * course two faculties away is a coincidence, not a match. */
    if (kind === 'course' && out.hasSkillData && out.matched.length === 1 && !(out.trackSignal > 0)) {
      skillHit = false;
    }
    out.fits = skillHit || roleHit || trackHit;
    // recommended means "this one is worth opening": a real skill overlap, or the role and
    // the track both pointing at it when the record carries no skills to compare. On a profile
    // with neither a role nor a skill, the faculty or the saved track is the whole signal there
    // is, so it is enough on its own - and the card says that is what picked it.
    out.recommended = out.hasSkillData
      ? (silentProfile ? trackHit : (out.fit >= 0.45 || out.matched.length >= 2))
      : (trackHit && (roleHit || silentProfile));
    if (silentProfile && out.recommended) {
      var picked = [];
      var facultySource = facultyMatch ? ctx.targetFaculties[facultyMatch] : '';
      if (facultySource === 'account') picked.push('your faculty (' + facultyLabel(facultyMatch) + ')');
      if (out.trackSignal === 1) {
        picked.push(ctx.targetTracks[track] === 'account'
          ? 'the track on your account (' + trackLabel(track) + ')'
          : 'the track of courses you saved');
      } else if (facultySource === 'saved') picked.push('the faculty your saved courses are in (' + facultyLabel(facultyMatch) + ')');
      if (picked.length) out.recReason = 'Picked from ' + picked.join(' and ');
    }
    // A posting carries no track and no faculty, so the two signals a course leans on are not
    // there to be had: measured against the course bar a job almost never qualifies. A job is
    // recommended on one real skill match plus a second signal, or on place alone when the
    // posting lists no skills at all. The bar is lower, and the evidence for it is printed on
    // the card, so a lower bar never means a reason nobody can see.
    var placeHit = out.placeSignal === 1;
    if (kind === 'job') {
      out.recommended = out.hasSkillData
        ? (out.matched.length >= 2 || (out.matched.length >= 1 && roleHit))
        : roleHit;
      if (out.recommended) {
        var why = [];
        if (out.hasSkillData && out.matched.length) {
          why.push(out.matched.length + ' of its ' + skills.length + ' skills are on your profile: ' +
            out.matched.slice(0, 3).join(', '));
        }
        if (roleHit) why.push(roleOverlapPhrase(ctx, titleTokens, ov, 'the title'));
        if (placeHit) {
          why.push(record.remote === true
            ? 'remote, and you said remote works for you'
            : 'in ' + String(record.country || record.location || '').trim());
        }
        out.recReason = why.filter(Boolean).slice(0, 2).join('; ');
      }
    }
    // records with skills sort above records without, so a percentage never sits under a
    // card that could not be scored
    out.sortKey = out.hasSkillData ? (1 + out.fit) : (0.9 * (((out.roleSignal || 0) + (out.trackSignal || 0)) / 2));
    /* Two cards at the same fit are not equally worth opening, and the tie used to be settled by
       the title - which is not evidence of anything, so page 1 of a profile with 7,000 equal fits
       came out alphabetical. The tie is now settled by the two things that are evidence: whether
       the record is in a track the student points at or in their faculty (1 for the track, 0.5 for
       the faculty), and then how rare the rarest skill it matched is. A course whose only match is
       Excel (103 catalogue rows) loses to one whose match is a skill 3 rows carry. The title stays
       as the last resort, only so two identical rows come out in a stable order. */
    out.coherence = out.trackSignal === 1 ? 1 : (out.trackSignal === 0.5 ? 0.5 : 0);
    out.rarity = 0;
    if (out.matched.length) {
      var rarest = Infinity;
      out.matched.forEach(function (name) {
        var f = skillFrequency(name);
        if (f < rarest) rarest = f;
      });
      out.rarity = 1 / (1 + (rarest === Infinity ? 0 : rarest));
    }
    return out;
  }

  /**
   * Score every record in a list and keep the ones that fit, best first.
   * @param {ForYouRecord[]} records the rows the tab loaded
   * @param {'course'|'internship'|'job'} kind which catalogue they came from
   * @param {ForYouContext} ctx what the profile points at
   * @returns {ForYouScore[]} the records that fit, sorted by sortKey
   */
  function scoreList(records, kind, ctx) {
    var out = [];
    records.forEach(function (r) {
      var m = scoreRecord(r, kind, ctx);
      if (m.fits) out.push(m);
    });
    out.sort(function (a, b) {
      if (b.sortKey !== a.sortKey) return b.sortKey - a.sortKey;
      if (b.coherence !== a.coherence) return b.coherence - a.coherence;
      if (b.rarity !== a.rarity) return b.rarity - a.rarity;
      return String(a.record.title || a.record.titleEn || '').localeCompare(String(b.record.title || b.record.titleEn || ''));
    });
    return out;
  }

  /* ── the course a missing skill can be learned in ─────────────── */
  // data/skill-courses.json is generated by scripts/build/skill-courses.js from the CV check's
  // own course finder (backend/cv/match.js createCourseFinder): an entry names a course only when
  // that course's own data names the skill, its own title names it, and it is taught in English or
  // Arabic. Where the catalogue has no such course the entry says so, and this returns that answer.
  // It used to fall back to a search link labelled "find a course for it", which reads as "there is
  // one" when the honest answer is that there is not.
  function gapCourseFor(skillName) {
    var sc = DATA.skillCourses || {};
    var hit = sc[skillName];
    if (!hit) {
      var lower = String(skillName || '').toLowerCase();
      Object.keys(sc).forEach(function (k) {
        if (!hit && k.toLowerCase() === lower) hit = sc[k];
      });
    }
    if (hit && hit.id && hit.url) {
      return {
        href: hit.url,
        title: hit.title || 'a course that teaches it',
        provider: hit.provider || '',
        free: hit.free === true
      };
    }
    return {
      href: '',
      title: '',
      free: false,
      none: true,
      why: (hit && hit.why) || '',
      refused: (hit && hit.refused) || null
    };
  }

  /* The sentence for a gap the catalogue cannot close. Each says which of the true things is the
   * case, in the same words the CV check uses, so a card and the CV panel never disagree. */
  function noCourseSentence(course) {
    if (course.refused === 'generic') return 'no course in the catalogue teaches this specifically';
    if (course.refused === 'title') return 'no course in the catalogue is about this';
    if (course.refused === 'language') return 'no course in the catalogue teaches this in English or Arabic';
    return 'no course in the catalogue lists this skill';
  }

  /* ── the marks on a card ──────────────────────────────────────────────── */
  var STAR_SVG = '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
    '<path d="m12 3 2.6 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.9 6.7 19.8l1.1-6.1L3.3 9.4l6.1-.8z"/></svg>';
  var INFO_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/></svg>';
  var FLIP_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 15.5-6.2"/><path d="M21 12a9 9 0 0 1-15.5 6.2"/><path d="M18 3v4h-4"/><path d="M6 21v-4h4"/></svg>';

  function fitTitle(m) {
    if (!m.hasSkillData) {
      return 'Chosen from what your profile says about your faculty and track';
    }
    var bits = ['Share of this record\'s skills that are on your profile, with the other signals'];
    if (m.matched.length) bits.push('matching: ' + m.matched.join(', '));
    return bits.join(' — ');
  }

  function fitChipHtml(m, extraClass) {
    /* Nothing to say, no element: a record with no skills and no other signal gets no chip at all
       (not an empty one), and a record that does have something to say gets it whether that is a
       percentage or the source the pick came from. */
    if (!m || !m.label) return '';
    /* His question of 20 December, and the answer: "NO OVERLAP" is a label that needs explaining to the
       person who owns the product, so it does not go on a card. The percentage stays; the absence of a
       match says nothing at all. */
    if (String(m.label).trim().toLowerCase() === 'no overlap') return '';
    var cls = extraClass || 'hyt-tag-pill hyt-fy-fit';
    return '<span class="' + cls + '" title="' + esc(fitTitle(m)) + '">' + esc(m.label) + '</span>';
  }

  // The back of the card answers the question the front raises: why this one, and what is
  // still missing. Wording is always a statement about the profile, never about the person.
  function whyHtml(m) {
    var rows = [];
    /* The heading is earned by a reason. With no reason there is nothing that says why this fits,
       and a heading over an empty list is the boilerplate he objected to on 20 December. */
    if (m.reasons.length) rows.push('<strong>Why this fits you</strong>');
    if (m.reasons.length) {
      rows.push('<ul>' + m.reasons.slice(0, 2).map(function (r) {
        return '<li>' + esc(r) + '</li>';
      }).join('') + '</ul>');
    }
    if (!m.hasSkillData) {
      /* Nothing about skills: see fitChipHtml. The block keeps only what the record does support,
         and the caller drops it entirely when that leaves nothing but the heading. */
    } else if (m.gaps.length) {
      rows.push('<strong>Not on your profile yet</strong>');
      /* Two gaps, not three: the back has to fit the height the front sets, and a third bullet
         pushed the last line past the bottom edge where it was sliced in half. */
      var shown = m.gaps.slice(0, 2);
      rows.push('<ul>' + shown.map(function (g) {
        var course = gapCourseFor(g);
        // A course is offered as a page to open, never as something that can be started here:
        // the catalogue indexes courses taught elsewhere, and nothing on this card enrols anyone.
        var answer = course.title
          ? 'a course that teaches it: <a href="' + esc(course.href) + '" target="_blank" rel="noopener">'
            + esc(course.title) + '</a>'
            + (course.provider ? ' <span class="hyt-fy-nodata">(' + esc(course.provider) + ')</span>' : '')
          : esc(noCourseSentence(course));
        return '<li>You don\'t list <b>' + esc(g) + '</b> — ' + answer + '</li>';
      }).join('') + '</ul>');
      if (m.gaps.length > shown.length) {
        rows.push('<div class="hyt-fy-nodata">and ' + (m.gaps.length - shown.length) +
          ' more not on your profile.</div>');
      }
    } else {
      rows.push('<div class="hyt-fy-nodata">Your profile already lists every skill this record asks for.</div>');
    }
    if (rows.length < 2) return '';
    return '<div class="hyt-fy-why">' + rows.join('') + '</div>';
  }

  /**
   * Paint the For you marks onto a unified catalogue card.
   * @param {Element|null} el the card
   * @param {ForYouScore|null} m its score, or null when it has none
   * @returns {void}
   */
  function decorateUnified(el, m) {
    if (!el || !m || el.getAttribute('data-fy') === '1') return;
    el.setAttribute('data-fy', '1');
    el.classList.add('hyt-fy-card');

    // a record written in Arabic has to read right to left whatever the page direction is
    ['.hyt-card-title', '.hyt-card-desc', '.hyt-clean-cover-title', '.hyt-compact-title'].forEach(function (sel) {
      var node = el.querySelector(sel);
      if (node) node.setAttribute('dir', 'auto');
    });

    var tags = el.querySelector('.hyt-card-tags');
    if (tags && !tags.querySelector('.hyt-fy-fit')) {
      tags.insertAdjacentHTML('afterbegin', fitChipHtml(m));
    }

    if (m.recommended) {
      el.classList.add('is-fy-rec');
      // on the card itself, not inside the cover: the cover is repainted when a logo or an
      // image settles, which would take the ribbon with it
      if (!el.querySelector('.hyt-fy-ribbon')) {
        el.insertAdjacentHTML('afterbegin', '<span class="hyt-fy-ribbon">' + STAR_SVG + 'Recommended for you</span>');
      }
    }

    var blocks = el.querySelector('.hyt-back-blocks');
    if (blocks && !blocks.querySelector('.hyt-fy-why')) {
      // first in the list: the reason is what the flip was for, the facts can follow it
      blocks.insertAdjacentHTML('afterbegin', whyHtml(m));
    }
  }

  /**
   * Paint the For you marks onto a compact card.
   * @param {Element|null} el the card
   * @param {ForYouScore|null} m its score, or null when it has none
   * @returns {void}
   */
  function decorateCompact(el, m) {
    if (!el || !m || el.getAttribute('data-fy') === '1') return;
    el.setAttribute('data-fy', '1');
    el.classList.add('hyt-fy-card');
    var title = el.querySelector('.hyt-compact-title');
    if (title) title.setAttribute('dir', 'auto');
    var meta = el.querySelector('.hyt-compact-meta');
    if (meta && !meta.querySelector('.hyt-fy-fit')) {
      meta.insertAdjacentHTML('afterbegin', fitChipHtml(m));
    }
  }

  /**
   * Paint the For you marks onto a posting card.
   * @param {Element|null} el the card
   * @param {ForYouScore|null} m its score, or null when it has none
   * @returns {void}
   */
  function decorateJob(el, m) {
    if (!el || !m || el.getAttribute('data-fy') === '1') return;
    el.setAttribute('data-fy', '1');
    el.classList.add('hyt-fy-card');
    ['.hyt-job-title', '.hyt-job-co', '.hyt-job-sum', '.hyt-job-field'].forEach(function (sel) {
      var nodes = el.querySelectorAll(sel);
      for (var i = 0; i < nodes.length; i++) nodes[i].setAttribute('dir', 'auto');
    });
    /* The fit percentage is a claim about the reader's own CV, and it belongs where the CV is
       being matched, not on every card in a list he browses. It comes off the catalogue card. */
    if (m.recommended) {
      el.classList.add('is-fy-rec');
      // a job card has no ribbon to hang the mark on, so the mark and the reason are one line
      // in the card's own flow, right under the head: nothing overlaps the cover or the flip
      var head = el.querySelector('.hyt-job-head');
      if (head && m.recReason && !el.querySelector('.hyt-fy-job-why')) {
        head.insertAdjacentHTML('afterend', '<p class="hyt-fy-job-why">' + STAR_SVG +
          '<span>' + esc(m.recReason) + '</span></p>');
      }
    }
    var back = el.querySelector('.hyt-job-face--back');
    if (back && !back.querySelector('.hyt-fy-why')) {
      var actions = back.querySelector('.hyt-job-actions');
      /* The why block belongs inside the back's scrolling body, after the skills panel. Inserted
         as a sibling of the action row it sat on top of the skills block and cut it in half, which
         is what he saw on the Chatbase card. */
      var backBody = back.querySelector('.hyt-job-back-body');
      if (backBody) backBody.insertAdjacentHTML('beforeend', whyHtml(m));
      else if (actions) actions.insertAdjacentHTML('beforebegin', whyHtml(m));
      else back.insertAdjacentHTML('beforeend', whyHtml(m));
    }
  }

  /* ── a job card, in the shape the jobs page uses ──────────────────────── */
  // The public jobs page builds its own cards inside js/jobs.js. This is the same markup
  // with the site's own classes, so a job looks the same in the student tabs as it does in
  // the catalog. The only addition is the fit chip and the why block.
  // The groups live in js/labels.js: this card and the public jobs board have to print the same
  // word for the same stored value, and two copies of the list is how they came to disagree.
  function jobTypeGroup(raw) {
    if (window.HYT_LABELS) return window.HYT_LABELS.jobTypeGroup(raw) || 'Not stated';
    return 'Not stated';
  }

  function jobPosted(value) {
    if (!value) return '';
    var d = new Date(value);
    if (isNaN(d.getTime())) return String(value);
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }

  // The stored text carries no bracket markup: the ingestion unwraps a bracketed segment into its
  // content and drops the ones an employer wrote to a recruiter, so this keeps the words as they
  // are. A second strip here is how the two surfaces came to disagree.
  // The card is one line and the stored text is blocks: a header that runs into the sentence under
  // it has no terminator, and a space there reads as one sentence, so that join is a separator.
  // A single line break is the same case as a blank line.
  var TERMINAL = /[.!?:;)\]"'\u2019\u201d]$/;
  function joinJobBlocks(value) {
    var blocks = String(value || '').split(/\n+/).map(function (b) { return b.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
    if (blocks.length < 2) return blocks[0] || '';
    var out = blocks[0];
    for (var i = 1; i < blocks.length; i += 1) {
      var endsClean = TERMINAL.test(out);
      var startsSentence = /^[A-Z\u00c0-\u00de]/.test(blocks[i]);
      out += (endsClean || !startsSentence ? ' ' : ' \u00b7 ') + blocks[i];
    }
    return out;
  }
  function cleanJobDesc(value) {
    var out = joinJobBlocks(String(value || '')).replace(/\s+/g, ' ').trim();
    out = out.replace(/^[·\-\u2013\u2014\s]+/, '').trim();
    return out.length > 12 ? out : '';
  }

  function jobMonogram(j) {
    var name = String((j && j.company) || '?').trim();
    var parts = name.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  }

  function ensureJobFlip() {
    if (typeof window.HYT_JOB_FLIP === 'function') return;
    window.HYT_JOB_FLIP = function (btn) {
      var card = btn && btn.closest ? btn.closest('.hyt-job-card') : null;
      if (!card) return;
      card.classList.toggle('is-flipped');
      var back = card.querySelector('.hyt-job-face--back');
      var front = card.querySelector('.hyt-job-face--front');
      if (back && front) {
        /* A back that carries more than fits opens at its top, never halfway down a panel. */
        if (card.classList.contains('is-flipped') && back) back.scrollTop = 0;
        back.inert = !card.classList.contains('is-flipped');
        front.inert = card.classList.contains('is-flipped');
      }
    };
  }

  function jobCardHtml(j, m) {
    ensureJobFlip();
    var jid = String(j.__jid || '');
    var detailsHref = 'details.html?type=job&id=' + encodeURIComponent(jid);
    var chips = (j.skills || []).slice(0, 4).map(function (s) {
      return '<span class="hyt-job-chip">' + esc(s) + '</span>';
    }).join('');
    var desc = cleanJobDesc(j.description);
    var applyHref = esc(j.apply_url);

    var front = '<div class="hyt-job-face hyt-job-face--front">' +
      '<div class="hyt-job-cover"><span class="hyt-job-kind">Job</span>' +
      '<span class="hyt-job-cover-mark">' + esc(jobMonogram(j)) + '</span></div>' +
      '<div class="hyt-job-card-body">' +
      '<div class="hyt-job-head"><div class="hyt-job-head-text">' +
      '<span class="hyt-job-field" dir="auto">' + esc(j.country || 'Remote / global') + '</span>' +
      '' +
      '</div></div>' +
      /* The why line is drawn on every card, empty when this record has no reason, so the cards
         in a tab keep one shape: a record that happens to carry a reason does not stand a line
         taller than the ones beside it. */
      '<p class="hyt-fy-job-why"' + ((m && m.recommended && m.recReason) ? '' : ' style="visibility:hidden"') + '>' + STAR_SVG + '<span>' + esc((m && m.recReason) || '') + '</span></p>' +
      '<h3 class="hyt-job-title" dir="auto"><a href="' + detailsHref + '">' + esc(j.title || 'Untitled posting') + '</a></h3>' +
      '<div class="hyt-job-co"><strong dir="auto">' + esc(j.company || '') + '</strong>' +
      (j.location ? '<span dir="auto">' + esc(window.HYT_PLACE ? window.HYT_PLACE(j.location) : j.location) + '</span>' : '') + '</div>' +
      (desc ? '<p class="hyt-job-sum" dir="auto">' + esc(window.HYT_CATALOG && typeof window.HYT_CATALOG.clipText === 'function' ? window.HYT_CATALOG.clipText(desc, 170) : desc.slice(0, 170)) + '</p>' : '') +
      '<div class="hyt-job-chips"' + (chips ? '' : ' style="visibility:hidden"') + '>' + chips + '</div>' +
      '<dl class="hyt-job-facts">' +
      '<div><dt>Type</dt><dd>' + esc(jobTypeGroup(j.employment_type)) + '</dd></div>' +
      '<div><dt>Workplace</dt><dd>' + (j.remote === true ? 'Remote' : 'On site') + '</dd></div>' +
      /* Salary and Posted are drawn whether or not the record carries them, saying "Not stated"
         when it does not - the same answer the back of the card gives - so the fact block is the
         same height on every card in the tab. */
      '<div><dt>Salary</dt><dd dir="auto">' + esc(j.salary_range || 'Not stated') + '</dd></div>' +
      '<div><dt>Posted</dt><dd>' + esc(j.posted_date ? jobPosted(j.posted_date) : 'Not stated') + '</dd></div>' +
      '</dl>' +
      '<div class="hyt-job-actions">' +
      /* The first press opens the details page: a reader who has not seen the posting yet is not
         sent off the site by the control that reads like the obvious one (US975). The employer's
         own page is the second, deliberate press, and it is offered only while the posting is live. */
      '<a class="btn btn-primary btn-sm hyt-job-apply" href="' + detailsHref + '">View details →</a>' +
      (usableJob(j) ? '<a class="btn btn-secondary btn-sm hyt-job-apply" href="' + applyHref + '" target="_blank" rel="noopener noreferrer" title="Apply on ' + esc(j.company || 'the employer') + '" aria-label="Apply on ' + esc(j.company || 'the employer') + '">Apply \u2197</a>' : '') +
      /* 23 December: the details icon went, with the one on every other card. The title above is
         this face's labelled stop and the only route it needs to the posting's own page. */
      '</div>' +
      '<div class="hyt-job-flip-row"><button type="button" class="hyt-flip-trigger" title="Turn the card over for more facts" aria-label="Turn the card over for more facts" onclick="window.HYT_JOB_FLIP(this)">' +
      FLIP_SVG + '</button></div>' +
      '</div></div>';

    var facts = [
      ['Type', jobTypeGroup(j.employment_type)],
      ['Workplace', j.remote === true ? 'Remote' : 'On site'],
      ['Salary', j.salary_range || 'Not stated'],
      ['Posted', j.posted_date ? jobPosted(j.posted_date) : 'Not stated'],
      ['Location', j.location ? (window.HYT_PLACE ? window.HYT_PLACE(j.location) : j.location) : 'Not stated'],
      ['Country', j.country || 'Not stated']
    ].map(function (f) {
      return '<span class="hyt-back-fact"><em>' + esc(f[0]) + '</em><b dir="auto">' + esc(f[1]) + '</b></span>';
    }).join('');

    var lines = String(cleanJobDesc(j.description) || '').split(/(?<=[.!?])\s+/)
      .filter(function (x) { return x.trim().length > 12; }).slice(0, 3);

    var back = '<div class="hyt-job-face hyt-job-face--back">' +
      '<div class="hyt-job-back-head"><span class="hyt-job-co"><strong dir="auto">' + esc(j.company || '') + '</strong></span>' +
      '<button type="button" class="hyt-flip-trigger" title="Turn the card back to the front" aria-label="Turn the card back to the front" onclick="window.HYT_JOB_FLIP(this)">' +
      '<span class="hyt-flip-label">Back</span>' + FLIP_SVG + '</button></div>' +
      '<h3 class="hyt-job-title" dir="auto">' + esc(j.title || '') + '</h3>' +
      '<div class="hyt-back-facts">' + facts + '</div>' +
      (lines.length ? '<div class="hyt-back-block"><strong>What the posting says</strong><ul class="hyt-back-bullets">' +
        lines.map(function (l) { return '<li dir="auto">' + esc(l.trim()) + '</li>'; }).join('') + '</ul></div>' : '') +
      (chips ? '<div class="hyt-back-block"><strong>Skills on this posting</strong><span class="hyt-back-chips">' +
        (j.skills || []).slice(0, 6).map(function (s) { return '<span class="hyt-job-chip">' + esc(s) + '</span>'; }).join('') +
        '</span></div>' : '') +
      whyHtml(m) +
      '<div class="hyt-job-actions">' +
      '<a class="btn btn-primary btn-sm hyt-job-apply" href="' + detailsHref + '">View details →</a>' +
      (usableJob(j) ? '<a class="btn btn-secondary btn-sm hyt-job-apply" href="' + applyHref + '" target="_blank" rel="noopener noreferrer" title="Apply on ' + esc(j.company || 'the employer') + '" aria-label="Apply on ' + esc(j.company || 'the employer') + '">Apply \u2197</a>' : '') +
      '</div></div>';

    return '<article class="hyt-job-card is-live hyt-job-flip hyt-fy-card' +
      ((m && m.recommended) ? ' is-fy-rec' : '') + '" data-jid="' + esc(jid) + '" data-fy="1">' +
      '<div class="hyt-job-flip-inner">' + front + back + '</div></article>';
  }

  /* ── painting the marks onto whatever the page rendered ───────────────── */
  var SCORE_CACHE = { key: '', byId: {} };

  function scoreFor(record, kind) {
    var ctx = context();
    if (!ctx || ctx.empty || !record) return null;
    if (SCORE_CACHE.key !== ctx.key) SCORE_CACHE = { key: ctx.key, byId: {} };
    var id = String(record.id || record.__jid || '');
    var cacheKey = kind + ':' + id;
    if (!SCORE_CACHE.byId[cacheKey]) SCORE_CACHE.byId[cacheKey] = scoreRecord(record, kind, ctx);
    return SCORE_CACHE.byId[cacheKey];
  }

  function cardRecord(el) {
    if (!el) return null;
    if (el.classList.contains('hyt-unified-card') || el.classList.contains('hyt-compact-card')) {
      var id = String(el.getAttribute('data-id') || '');
      var kind = el.getAttribute('data-kind') || 'course';
      if (!id) return null;
      if (kind === 'course' || kind === 'internship') {
        var rec = kind === 'course' ? DATA.byCourseId[id] : DATA.byOppId[id];
        if (rec) return { record: rec, kind: kind };
      }
      return null;
    }
    if (el.classList.contains('hyt-job-card')) {
      var jid = String(el.getAttribute('data-jid') || '');
      var job = jid ? DATA.byJobId[jid] : null;
      return job ? { record: job, kind: 'job' } : null;
    }
    return null;
  }

  /**
   * Paint every card under a scope, if there is a profile to paint from.
   * @param {ParentNode} [root] the scope to paint; the whole document when left out
   * @returns {void}
   */
  function decorateAll(root) {
    var scope = root || document;
    if (!DATA.loaded) return;
    var ctx = context();
    if (!ctx || ctx.empty) return;

    scope.querySelectorAll('.hyt-unified-card').forEach(function (el) {
      var hit = cardRecord(el);
      if (!hit) return;
      decorateUnified(el, scoreFor(hit.record, hit.kind));
      /* A row that records no language is kept when the reader has chosen languages, because dropping
         it would be the product inventing a fact. It is not narrated: this used to append a "language
         not stated" line to the card element, which is neither face, so the words printed in the gap
         under the card and a field nobody recorded was announced. A card whose record states a
         language carries it on its own facts, labelled; one that states none says nothing. */
    });
    scope.querySelectorAll('.hyt-compact-card').forEach(function (el) {
      var hit = cardRecord(el);
      if (!hit) return;
      decorateCompact(el, scoreFor(hit.record, hit.kind));
    });
    scope.querySelectorAll('.hyt-job-card[data-jid]').forEach(function (el) {
      var hit = cardRecord(el);
      if (!hit) return;
      decorateJob(el, scoreFor(hit.record, hit.kind));
    });
  }

  // Cards are rendered by several different pages at several different moments. Watching
  // the grids means one painter for all of them, and nothing has to be called by hand.
  var OBSERVER = null;

  function watchCards() {
    if (OBSERVER || typeof window.MutationObserver !== 'function') return;
    var queued = false;
    OBSERVER = new window.MutationObserver(function () {
      if (queued) return;
      queued = true;
      window.requestAnimationFrame(function () {
        queued = false;
        decorateAll(document);
      });
    });
    OBSERVER.observe(document.body, { childList: true, subtree: true });
  }

  /* ── the student surface: profile, then three tabs ────────────────────── */
  var TABS = [
    { id: 'courses', label: 'My Courses', kind: 'course' },
    { id: 'internships', label: 'My Internships', kind: 'internship' },
    { id: 'jobs', label: 'My Jobs', kind: 'job' }
  ];

  var PAGE_SIZE = { all: 12, courses: 12, internships: 12, jobs: 12 };

  var S = {
    mounted: false,
    wired: false,
    tab: 'courses',
    page: { all: 1, courses: 1, internships: 1, jobs: 1 },
    q: { courses: '', internships: '', jobs: '' },
    f: {
      courses: { discipline: 'all', subtrack: 'all', language: 'all', region: 'all' },
      internships: { discipline: 'all', region: 'all', type: 'all', org: 'all' },
      jobs: { country: 'all', workplace: 'all', type: 'all', skill: 'all' }
    },
    sort: { courses: 'fit', internships: 'fit', jobs: 'fit' },
    /* the courses tab's one judgement: only rows whose source published a rating of 4.5 or more */
    wellRated: false,
    /* The merged list keeps its own copy of the same three states - the kind the chips have on,
       one query, one order and one facet set per kind. A second set rather than the tabs' own, so a
       filter pressed in the merged list never moves a tab's list, and the reverse. */
    all: {
      kind: 'all',
      q: '',
      sort: 'fit',
      f: {
        courses: { discipline: 'all', subtrack: 'all', language: 'all', region: 'all' },
        internships: { discipline: 'all', region: 'all', type: 'all', org: 'all' },
        jobs: { country: 'all', workplace: 'all', type: 'all', skill: 'all' }
      }
    },
    /* the profile's own stamp at the moment the panel was last drawn from it: see
       redrawIfProfileMoved, which is what notices a profile written by another tab */
    drawnProfileStamp: null
  };

  function regionName(v) {
    var r = String(v || 'Global').trim();
    return r === 'USA' ? 'United States' : r;
  }

  /* The page's views: the profile that defines the track, the merged list of all three kinds, then
     the three kinds one at a time. One bar switches between them - the same .sf-secbar the Saved
     and Settings sections carry - so the page is not one long surface with the profile block on top
     of everything it is meant to filter. */
  var VIEWS = ['profile', 'all'].concat(TABS.map(function (t) { return t.id; }));

  function profileBoxMarkup() {
    return '' +
      '<div class="hyt-fy-box" id="hyt-fy-profile-box">' +
        /* No summary row and no Edit/Hide toggle: this is the profile's own view, so the fields are
           the view. Every pill in that row - the role, the skills, the country, "Remote is fine",
           the CV file name - repeated a field drawn open a few lines under it. */
        '<div class="hyt-fy-profile-body" id="hyt-fy-profile-body">' +
          '<div class="hyt-fy-grid2">' +
            '<div class="hyt-fy-field">' +
              '<label for="hyt-fy-role">Target role</label>' +
              '<input id="hyt-fy-role" type="text" dir="auto" autocomplete="off" placeholder="e.g. Data Analyst">' +
            '</div>' +
            '<div class="hyt-fy-field">' +
              '<label for="hyt-fy-country">Country</label>' +
              '<select id="hyt-fy-country"></select>' +
            '</div>' +
            '<div class="hyt-fy-field">' +
              '<label for="hyt-fy-city">City <span class="hyt-fy-hint">(optional)</span></label>' +
              '<input id="hyt-fy-city" type="text" dir="auto" autocomplete="off" placeholder="e.g. Cairo">' +
            '</div>' +
          '</div>' +
          '<div class="hyt-fy-field">' +
            '<span class="hyt-fy-label">Skills you already have</span>' +
            '<div class="hyt-fy-chips" id="hyt-fy-skills"></div>' +
            '<div class="hyt-fy-add">' +
              '<input id="hyt-fy-skill-input" list="hyt-fy-skill-options" autocomplete="off" dir="auto" placeholder="Type a skill the catalog uses, then press Enter">' +
              '<datalist id="hyt-fy-skill-options"></datalist>' +
              '<button type="button" class="btn btn-outline btn-sm" id="hyt-fy-skill-add">Add</button>' +
            '</div>' +

          '</div>' +
          '<label class="hyt-fy-check"><input type="checkbox" id="hyt-fy-remote"> Remote work is fine for me</label>' +
          '<div class="hyt-fy-field">' +
            '<span class="hyt-fy-label">Optional: a CV</span>' +
            '<div class="hyt-fy-drop" id="hyt-fy-drop" tabindex="0" role="button" aria-controls="hyt-fy-cv">' +
              '<strong>Drop a .pdf, .docx or .txt here</strong>' +
              '<span>or press to choose a file. It is read in this browser: the file is never uploaded, and only what it finds in it is kept in this browser.</span>' +
            '</div>' +
            '<input id="hyt-fy-cv" type="file" accept=".pdf,.docx,.txt,.md" hidden>' +
            '<p class="hyt-fy-hint" id="hyt-fy-cv-status"></p>' +
          '</div>' +
          '<div class="hyt-fy-actions">' +
            '<button type="button" class="btn btn-outline btn-sm" id="hyt-fy-clear">Clear my profile</button>' +
            '<span class="hyt-fy-hint" id="hyt-fy-saved"></span>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  function studentMarkup() {
    return '' +
      '<div class="hyt-section-head">' +
        '<div>' +
          '<h1>My Track</h1>' +
          /* 23 December: the line that stood here - "What you are aiming at, and what fits it." -
             described the page above the page. The tabs under the title say which list is which,
             and the profile strip says what it is aiming at. */
        '</div>' +
        /* The way to make the thing this section names. It stood everywhere else - the roadmap
           page's "+ New Roadmap" and the overview's "Your roadmaps" panel - and not here, so the
           section about his track had no control that starts a plan. The press opens the create
           box on the dashboard's own roadmap surface (the same one the roadmap page mounts), so a
           name is asked for on the page he is already on. */
        '<div class="hyt-fy-head-actions">' +
          '<button type="button" class="btn btn-primary btn-sm" id="hyt-fy-new-roadmap">New roadmap</button>' +
        '</div>' +
      '</div>' +
      '<div class="sf-secbar" role="tablist" aria-label="My Track" data-fy-bar="1">' +
        '<div class="sf-secbar-tabs">' +
          '<button type="button" class="sf-secbar-tab" role="tab" id="hyt-fy-tab-profile" data-fy-tab="profile" ' +
            'aria-controls="hyt-fy-panel-profile" aria-selected="false" tabindex="-1">My profile</button>' +
          /* One list of all three kinds, first: the question "what fits me" is not a question about
             one of the three catalogues. No count badge on this one. Its number is the three chips'
             sum at every moment - the chips sit a row below it and carry the same figure in each
             kind's own colour - so a badge here printed one number twice on one screen, which is the
             fault he has already flagged on this product. The three kind tabs keep theirs: that is
             what is behind each tab, and it is the only place that number is said when that tab is
             open. */
          '<button type="button" class="sf-secbar-tab" role="tab" id="hyt-fy-tab-all" ' +
            'aria-controls="hyt-fy-panel-all" aria-selected="false" tabindex="-1" data-fy-tab="all">' +
            'All</button>' +
          TABS.map(function (t) {
            return '<button type="button" class="sf-secbar-tab" role="tab" id="hyt-fy-tab-' + t.id + '" ' +
              'aria-controls="hyt-fy-panel-' + t.id + '" aria-selected="false" tabindex="-1" data-fy-tab="' + t.id + '">' +
              esc(t.label) + '<span class="hyt-fy-tab-count">\u2014</span></button>';
          }).join('') +
        '</div>' +
      '</div>' +
      '<p class="hyt-fy-count" id="hyt-fy-internship-basis" hidden></p>' +
      '<section id="hyt-fy-panel-profile" role="tabpanel" aria-labelledby="hyt-fy-tab-profile" data-fy-panel="profile" hidden>' +
        profileBoxMarkup() +
      '</section>' +
      /* The merged list. One grid holds cards of all three kinds, drawn by the same card code each
         kind already uses; the chips above it choose which kind is showing and carry each kind's own
         count, the same way the catalogue's own strip does on the courses page; one bar filters
         whatever is on screen and one line says how much of it there is. */
      '<section id="hyt-fy-panel-all" role="tabpanel" aria-labelledby="hyt-fy-tab-all" data-fy-panel="all" hidden>' +
        '<div class="hyt-subbar-row hyt-fy-kinds" id="hyt-fy-kinds-all" role="group" aria-label="Kind"></div>' +
        '<div class="hyt-fy-toolbar" id="hyt-fy-toolbar-all"></div>' +
        '<p class="hyt-fy-count" id="hyt-fy-count-all"></p>' +
        '<div class="hyt-unified-grid hyt-fy-all-grid" id="hyt-fy-grid-all"></div>' +
        '<div class="hyt-fy-pager" id="hyt-fy-pager-all"></div>' +
      '</section>' +
      TABS.map(function (t, i) {
        var gridClass = t.id === 'jobs' ? 'hyt-job-grid' : 'hyt-unified-grid';
        return '<section id="hyt-fy-panel-' + t.id + '" role="tabpanel" aria-labelledby="hyt-fy-tab-' + t.id + '" ' +
          'data-fy-panel="' + t.id + '"' + (i === 0 ? '' : ' hidden') + '>' +
          '<div class="hyt-fy-toolbar" id="hyt-fy-toolbar-' + t.id + '"></div>' +
          '<div class="hyt-fy-reader" id="hyt-fy-reader-' + t.id + '"></div>' +
          '<p class="hyt-fy-count" id="hyt-fy-count-' + t.id + '"></p>' +
          '<div class="' + gridClass + '" id="hyt-fy-grid-' + t.id + '"></div>' +
          '<div class="hyt-fy-pager" id="hyt-fy-pager-' + t.id + '"></div>' +
        '</section>';
      }).join('');
  }

  function renderProfileCard() {
    var p = readProfile();

    var roleEl = document.getElementById('hyt-fy-role');
    if (roleEl && document.activeElement !== roleEl) roleEl.value = p.targetRole;
    var cityEl = document.getElementById('hyt-fy-city');
    if (cityEl && document.activeElement !== cityEl) cityEl.value = p.city;
    var countryEl = document.getElementById('hyt-fy-country');
    if (countryEl) countryEl.value = p.country;
    var remoteEl = document.getElementById('hyt-fy-remote');
    if (remoteEl) remoteEl.checked = p.remoteOk !== false;

    renderSkillChips(p);

    var status = document.getElementById('hyt-fy-cv-status');
    if (status) {
      if (p.cv && p.cv.fileName) {
        var found = Array.isArray(p.cv.found) ? p.cv.found.length : 0;
        status.textContent = 'Read ' + p.cv.fileName + ' in this browser: ' + found + ' skill' + (found === 1 ? '' : 's') +
          ' found, nothing uploaded.' + (p.cv.levelHint ? ' Level suggested from it: ' + p.cv.levelHint + '.' : '');
      } else {
        status.textContent = 'No CV yet. The skills you type count as well.';
      }
    }
  }

  function renderSkillChips(p) {
    var host = document.getElementById('hyt-fy-skills');
    if (!host) return;
    if (!p.skills.length) {
      host.innerHTML = '<span class="hyt-fy-hint">No skills yet.</span>';
      return;
    }
    host.innerHTML = p.skills.map(function (s) {
      return '<span class="hyt-fy-chip" dir="auto">' + esc(s) +
        '<button type="button" data-fy-remove-skill="' + esc(s) + '" aria-label="Remove ' + esc(s) + '" title="Remove">&times;</button></span>';
    }).join('');
  }

  function fillCountrySelect() {
    var el = document.getElementById('hyt-fy-country');
    if (!el) return;
    var seen = {};
    DATA.jobs.forEach(function (j) { if (j.country) seen[j.country] = true; });
    DATA.opps.forEach(function (o) { if (o.country) seen[o.country] = true; });
    var names = Object.keys(seen).sort(function (a, b) { return a.localeCompare(b); });
    if (!seen.Egypt) names.unshift('Egypt');
    el.innerHTML = '<option value="">Not set</option>' + names.map(function (n) {
      return '<option value="' + esc(n) + '">' + esc(n) + '</option>';
    }).join('');
    el.value = readProfile().country;
  }

  function fillSkillDatalist() {
    var el = document.getElementById('hyt-fy-skill-options');
    if (!el) return;
    var v = buildVocab();
    var names = Object.keys(v.canonical).map(function (k) { return v.canonical[k]; })
      .sort(function (a, b) { return skillFrequency(b) - skillFrequency(a) || a.localeCompare(b); });
    el.innerHTML = names.map(function (n) { return '<option value="' + esc(n) + '"></option>'; }).join('');
  }

  function addSkill(raw) {
    var name = canonicalSkill(raw);
    if (!name) return;
    var p = readProfile();
    var exists = p.skills.some(function (s) { return s.toLowerCase() === name.toLowerCase(); });
    if (exists) return;
    writeProfile({ skills: p.skills.concat([name]) });
    afterProfileChange();
  }

  function removeSkill(name) {
    var p = readProfile();
    writeProfile({
      skills: p.skills.filter(function (s) { return s.toLowerCase() !== String(name).toLowerCase(); })
    });
    afterProfileChange();
  }

  function afterProfileChange() {
    var saved = document.getElementById('hyt-fy-saved');
    if (saved) {
      saved.textContent = 'Saved in this browser';
      window.setTimeout(function () { if (saved.textContent === 'Saved in this browser') saved.textContent = ''; }, 2200);
    }
    renderProfileCard();
    S.page = { all: 1, courses: 1, internships: 1, jobs: 1 };
    TABS.forEach(function (t) { renderTab(t.id); });
    if (S.tab === 'all') renderAll();
    repaintMarks();
  }

  /* ── the toolbar above each tab, built from the data it filters ───────── */
  function facetCounts(records, pick) {
    var counts = {};
    records.forEach(function (r) { var v = pick(r); counts[v] = (counts[v] || 0) + 1; });
    return counts;
  }

  /* ── sub-track: one option per subject, not one per spelling ─────────────
   * The filter was built from the raw track strings the catalogue carries, so a student met ninety
   * options: the same subject twice ("Web Development" and "Web development"), two spellings of one
   * ("Cyber Security" beside "Cybersecurity"), a vendor with and without its programme in the name
   * ("Cisco" beside "Cisco (digital Journey)"), and entries that are not subjects at all
   * ("Module One", "Module Two", "Module Three"). Case, punctuation and a bracketed programme name
   * are collapsed here and the counts are summed, so no course leaves the filter when two spellings
   * become one choice. Anything that still does not read as a subject is kept, in a trailing group
   * of its own, rather than deleted. */
  function subtrackKey(v) {
    if (v == null || v === '' || v === '__none') return '__none';
    var s = String(v).toLowerCase()
      .replace(/\((?:digital\s+)?journey\)/g, ' ')
      .replace(/[^a-z0-9]+/g, '');
    return s || '__none';
  }

  /* A module number is a unit inside a course, not a subject a student picks. */
  function notASubject(label) {
    return /^module\s*(one|two|three|four|five|six|seven|eight|nine|ten|\d+)$/i.test(String(label || '').trim());
  }

  function subtrackEntries(counts, labelFn, noneLabel) {
    var groups = {};
    Object.keys(counts).forEach(function (raw) {
      var key = subtrackKey(raw);
      var g = groups[key] || (groups[key] = { value: key, count: 0, raw: {} });
      g.count += counts[raw];
      g.raw[raw] = (g.raw[raw] || 0) + counts[raw];
    });
    var entries = Object.keys(groups).map(function (key) {
      var g = groups[key];
      /* the spelling most rows use names the subject: 157 rows say "Web Development" and 8 say
         "Web development", and the option should read the way the catalogue mostly writes it */
      var best = Object.keys(g.raw).sort(function (a, b) {
        return g.raw[b] - g.raw[a] || String(a).localeCompare(String(b));
      })[0];
      var label = key === '__none' ? (noneLabel || 'Not recorded') : (labelFn(best) || best);
      return { value: key, label: label, count: g.count, other: key !== '__none' && notASubject(best) };
    });
    var byCount = function (a, b) { return b.count - a.count || String(a.label).localeCompare(String(b.label)); };
    var none = entries.filter(function (e) { return e.value === '__none'; });
    var subjects = entries.filter(function (e) { return e.value !== '__none' && !e.other; }).sort(byCount);
    var other = entries.filter(function (e) { return e.other; }).sort(byCount);
    return none.concat(subjects).concat(other);
  }

  function entriesFrom(counts, labelFn, noneLabel) {
    return Object.keys(counts)
      .sort(function (a, b) { return counts[b] - counts[a] || String(a).localeCompare(String(b)); })
      .map(function (v) {
        return {
          value: v,
          label: v === '__none' ? (noneLabel || 'Not recorded') : labelFn(v),
          count: counts[v]
        };
      });
  }

  function opt(value, label, count, selected) {
    return '<option value="' + esc(value) + '"' +
      (String(selected) === String(value) ? ' selected' : '') + '>' +
      esc(label) + (count ? ' (' + fmtN(count) + ')' : '') + '</option>';
  }

  function facetSelect(id, label, key, entries, allLabel, selected) {
    var plain = entries.filter(function (e) { return !e.other; });
    var other = entries.filter(function (e) { return e.other; });
    var inner = opt('all', allLabel, 0, selected) + plain.map(function (e) {
      return opt(e.value, e.label, e.count, selected);
    }).join('');
    /* A string that is not a subject is not thrown away: it keeps its own group at the foot of the
       list, so the courses behind it stay reachable and the list above it reads as subjects. */
    if (other.length) {
      inner += '<optgroup label="Not a subject, kept so no course is lost">' + other.map(function (e) {
        return opt(e.value, e.label, e.count, selected);
      }).join('') + '</optgroup>';
    }
  /* The number beside each choice is that discipline's whole catalogue count, not what fits
       this profile: "General (3,853)" next to a list of 97 read as a contradiction, so the label
       says which question the numbers answer. */
    /* The label says the question, not the provenance: "(catalog totals)" was the console talking
       about itself. The sentence that used to sit under the row to explain the numbers is gone:
       the row is a set of controls, and a paragraph under a control is the page explaining
       itself rather than doing its job. */
    return '<div class="hyt-fy-field"><label for="' + id + '">' + esc(label) + '</label>' +
      '<select id="' + id + '" data-fy-filter="' + key + '">' + inner + '</select></div>';
  }

  function sortSelect(id, entries, selected) {
    return '<div class="hyt-fy-field"><label for="' + id + '">Sort by</label>' +
      '<select id="' + id + '" data-fy-sort="' + esc(id.replace('hyt-fy-sort-', '')) + '">' +
      entries.map(function (e) { return opt(e.value, e.label, 0, selected); }).join('') +
      '</select></div>';
  }

  /* Short on purpose: the field is one of five controls on a single row at 1280, and the old wording
     ("Search these courses by title, provider, skill or track") was cut mid-sentence in a 150px box,
     which reads as a rendering fault rather than a narrow field. The visible placeholder names the
     tab; the fuller wording is the field's accessible name, below. */
  var SEARCH_PLACEHOLDERS = {
    courses: 'Search courses',
    internships: 'Search internships',
    jobs: 'Search jobs'
  };
  var SEARCH_HINTS = {
    courses: 'Search these courses by title, provider, skill or track',
    internships: 'Search these internships by role, organization or skill',
    jobs: 'Search these jobs by role, company, skill or city'
  };

  /* The facets one kind filters by, as markup. One definition per kind, drawn by the kind's own tab
     and by the merged list's bar, so the two views cannot offer different filters for the same
     records. `f` is the state the choices are read from and `prefix` keeps the two sets of controls
     from sharing an element id, since both bars exist in the page at once. */
  function facetFields(tab, f, prefix) {
    var html = '';
    /* The counts beside an option are the number of records THE READER CAN SEE under it, not the
       number the catalogue holds. A student's board printed "(12,369)" beside a discipline, which
       is the whole catalogue's figure on a page that shows him six courses - the same fault as a
       table printing a date that is not in its file. The catalogue's own figures belong on the
       admin console and on the catalogue page, and the full catalogue is in the top bar. */
    var poolOf = function (kind) {
      try { return scoredPool(kind).map(function (m) { return m.record; }); } catch (e) { return []; }
    };
    if (tab === 'courses') {
      var courseRecs = poolOf('courses');
      var fc = facetCounts(courseRecs, function (c) { return String(c.faculty || '__none'); });
      var tc = facetCounts(courseRecs, function (c) { return String(c.track || '__none'); });
      /* a hand-added row names a world region at most, so its country comes from the provider
         registry: without it the 457 hand-added Egyptian rows are counted under Global here too */
      var rc = facetCounts(courseRecs, function (c) { return regionName(c.region || c.country); });
      /* The chip is always in the markup and its count and visibility are set when the list is
         drawn, not when this toolbar is built: the pool is scored after the toolbar exists, so a
         chip decided here was decided against an empty list and never appeared. No rated row in
         the student's own list means it stays hidden - a control that always answers nothing is
         the dead-control fault. */
      html += '<label class="hyt-fy-wellrated" hidden title="Only the courses whose source published a rating of 4.5 or more. No claim is made that the rating is current.">' +
        '<input type="checkbox" data-fy-wellrated="1"' + (S.wellRated ? ' checked' : '') + '>' +
        '<span class="hyt-fy-wellrated-word">Well rated</span>' +
        '<span class="hyt-fy-wellrated-note">rated 4.5+ from 0 reviews</span></label>';
      html += facetSelect(prefix + 'courses-discipline', 'Discipline', 'courses:discipline',
        entriesFrom(fc, facultyLabel, 'No discipline recorded'), 'All disciplines', f.discipline);
      html += facetSelect(prefix + 'courses-subtrack', 'Sub-track', 'courses:subtrack',
        subtrackEntries(tc, trackLabel, 'No sub-track recorded'), 'All sub-tracks', f.subtrack);
      /* No Language facet in this row. The page carried two language filters doing one job: this
         select, and the eighteen checkboxes under "What you can read", which are the reader's own
         languages and narrow the same list (languageAllowed, applied to every tab). The checkboxes
         win because they carry the counts, take more than one answer, and say what is assumed when
         nothing is picked; a second control for the same question is one too many. */
      html += facetSelect(prefix + 'courses-region', 'Region', 'courses:region',
        entriesFrom(rc, function (v) { return v; }), 'All regions', f.region);
    } else if (tab === 'internships') {
      var oppRecs = poolOf('internships');
      var dc = facetCounts(oppRecs, function (o) { return String(o.discipline || o.facultyTrack || '__none'); });
      var oc = facetCounts(oppRecs, function (o) { return regionName(o.region || 'Global'); });
      var tyc = facetCounts(oppRecs, function (o) { return oppTypeGroup(o.type); });
      var orgc = facetCounts(oppRecs, function (o) { return String(o.orgName || o.orgNameEn || '__none'); });
      html += facetSelect(prefix + 'internships-discipline', 'Discipline', 'internships:discipline',
        entriesFrom(dc, function (v) { return v.charAt(0).toUpperCase() + v.slice(1); }, 'Not recorded'),
        'All disciplines', f.discipline);
      html += facetSelect(prefix + 'internships-region', 'Region', 'internships:region',
        entriesFrom(oc, function (v) { return v; }), 'All regions', f.region);
      html += facetSelect(prefix + 'internships-type', 'Type', 'internships:type',
        entriesFrom(tyc, function (v) { return oppTypeLabel(v); }), 'All types', f.type);
      html += facetSelect(prefix + 'internships-org', 'Provider', 'internships:org',
        entriesFrom(orgc, function (v) { return v; }, 'Not recorded'), 'All providers', f.org);
    } else {
      var jobRecs = poolOf('jobs');
      var cc = facetCounts(jobRecs, function (j) { return String(j.country || '__none'); });
      var wc = facetCounts(jobRecs, function (j) { return j.remote === true ? 'Remote' : 'On site'; });
      var jtc = facetCounts(DATA.jobs, function (j) { return jobTypeGroup(j.employment_type); });
      var skc = {};
      DATA.jobs.forEach(function (j) {
        (j.skills || []).forEach(function (s) { skc[s] = (skc[s] || 0) + 1; });
      });
      var skillEntries = entriesFrom(skc, function (v) { return v; }).slice(0, 40);
      html += facetSelect(prefix + 'jobs-country', 'Country', 'jobs:country',
        entriesFrom(cc, function (v) { return v; }, 'Not stated'), 'All countries', f.country);
      html += facetSelect(prefix + 'jobs-workplace', 'Workplace', 'jobs:workplace',
        entriesFrom(wc, function (v) { return v; }), 'Anywhere', f.workplace);
      html += facetSelect(prefix + 'jobs-type', 'Type', 'jobs:type',
        entriesFrom(jtc, function (v) { return v; }), 'Any type', f.type);
      html += facetSelect(prefix + 'jobs-skill', 'Skill', 'jobs:skill',
        skillEntries, 'Any skill', f.skill);
    }
    return html;
  }

  /* The orders one kind offers. No "Deadline soonest" for internships: no internship row carries a
     closing date, because no page on the seed list publishes one, so the sort reordered nothing.
     Removed with the dates (2026-12-15). */
  function sortOptions(tab) {
    if (tab === 'courses') {
      return [
        { value: 'fit', label: 'Best fit first' },
        { value: 'az', label: 'Title A-Z' },
        { value: 'provider', label: 'Provider' }
      ];
    }
    if (tab === 'internships') {
      return [
        { value: 'fit', label: 'Best fit first' },
        { value: 'az', label: 'Title A-Z' }
      ];
    }
    return [
      { value: 'fit', label: 'Best fit first' },
      { value: 'newest', label: 'Newest posting' },
      { value: 'az', label: 'Title A-Z' }
    ];
  }

  function buildToolbar(tab) {
    var host = document.getElementById('hyt-fy-toolbar-' + tab);
    if (!host) return;
    var html = '<div class="hyt-fy-field is-search">' +
      '<label for="hyt-fy-q-' + tab + '">Search</label>' +
      '<input id="hyt-fy-q-' + tab + '" type="search" dir="auto" autocomplete="off" aria-label="' +
      esc(SEARCH_HINTS[tab] || 'Search') + '" placeholder="' +
      esc(SEARCH_PLACEHOLDERS[tab]) + '" value="' + esc(S.q[tab]) + '">' +
      '</div>';
    html += facetFields(tab, S.f[tab], 'hyt-fy-f-');
    html += sortSelect('hyt-fy-sort-' + tab, sortOptions(tab), S.sort[tab]);

    host.innerHTML = html;

    var search = document.getElementById('hyt-fy-q-' + tab);
    if (search) {
      search.addEventListener('input', debounce(function () {
        S.q[tab] = search.value;
        S.page[tab] = 1;
        renderTab(tab);
      }, 180));
    }
    host.querySelectorAll('[data-fy-filter]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        var bits = String(sel.getAttribute('data-fy-filter') || '').split(':');
        if (bits.length !== 2) return;
        S.f[bits[0]][bits[1]] = sel.value;
        S.page[bits[0]] = 1;
        renderTab(bits[0]);
      });
    });
    host.querySelectorAll('[data-fy-wellrated]').forEach(function (box) {
      box.addEventListener('change', function () {
        S.wellRated = !!box.checked;
        S.page.courses = 1;
        renderTab('courses');
      });
    });
    var sortEl = document.getElementById('hyt-fy-sort-' + tab);
    if (sortEl) {
      sortEl.addEventListener('change', function () {
        S.sort[tab] = sortEl.value;
        S.page[tab] = 1;
        renderTab(tab);
      });
    }
  }

  /* ── filtering and ordering one tab ───────────────────────────────────── */
  var POOL_CACHE = { key: '', byTab: {} };

  /* an opportunity's type is read through the one mapping the site shares, so a training
     program is never silently treated as an internship and a row with no type never throws */
  function oppTypeGroup(raw) {
    if (window.HYT_OPP_TYPE && typeof window.HYT_OPP_TYPE.group === 'function') return window.HYT_OPP_TYPE.group(raw);
    return String(raw == null ? '' : raw).toLowerCase().indexOf('train') >= 0 ? 'training' : 'internship';
  }
  function oppTypeLabel(group) {
    if (window.HYT_OPP_TYPE && typeof window.HYT_OPP_TYPE.label === 'function') return window.HYT_OPP_TYPE.label(group);
    return group === 'training' ? 'Training / Fellowship' : 'Internship';
  }

  /**
   * The rows and the kind behind one For you tab.
   * @param {string} tab 'courses', 'internships', or anything else for the postings tab
   * @returns {{records: ForYouRecord[], kind: 'course'|'internship'|'job', noun: string}} what to score, and the noun the tab prints
   */
  function tabSource(tab) {
    if (tab === 'courses') return { records: DATA.courses, kind: 'course', noun: 'courses' };
    if (tab === 'internships') return { records: DATA.opps, kind: 'internship', noun: 'internships' };
    return { records: DATA.jobs, kind: 'job', noun: 'postings' };
  }

  /* A silent profile has one signal, and it is a filing decision rather than a fit: the courses
   * under one faculty run to hundreds. A list of hundreds under a heading that reads "what fits
   * you" would be the filled-with-anything card in a new place, so a profile with no role and no
   * skills gets six, and the tab says where they came from and how many there were to choose from. */
  var SHORT_LIST = 6;

  /**
   * Every record on one tab that fits the profile, scored and sorted, cached per profile.
   * @param {string} tab the tab's name: 'courses', 'internships' or the postings tab
   * @returns {ForYouScore[]} the records that fit, best first
   */
  function scoredPool(tab) {
    var ctx = context();
    if (!ctx || ctx.empty) return [];
    if (POOL_CACHE.key !== ctx.key) POOL_CACHE = { key: ctx.key, byTab: {} };
    if (POOL_CACHE.byTab[tab]) return POOL_CACHE.byTab[tab];
    var src = tabSource(tab);
    var list = scoreList(src.records, src.kind, ctx);
    if (ctx.silent) list = list.slice(0, SHORT_LIST);
    POOL_CACHE.byTab[tab] = list;
    /* the list that was drawn, with the profile it was drawn under */
    recordRender(tab, readProfile(), list);
    return list;
  }

  /* What a silent profile's list was picked from, in the student's own terms: the faculty on their
   * account, the tracks of the courses they saved, or the faculty those courses are filed under.
   * The same three facts the matcher used, so the sentence and the list cannot disagree. */
  function silentBasisLine(ctx) {
    var parts = [];
    var faculties = Object.keys(ctx.targetFaculties);
    var ownFaculty = faculties.filter(function (k) { return ctx.targetFaculties[k] === 'account'; });
    var savedFaculty = faculties.filter(function (k) { return ctx.targetFaculties[k] === 'saved'; });
    var accountTracks = Object.keys(ctx.targetTracks).filter(function (k) { return ctx.targetTracks[k] === 'account'; });
    var savedTracks = Object.keys(ctx.targetTracks).filter(function (k) { return ctx.targetTracks[k] === 'saved'; });
    if (ownFaculty.length) parts.push('your faculty (' + facultyLabel(ownFaculty[0]) + ')');
    if (accountTracks.length) parts.push('the track on your account (' + trackLabel(accountTracks[0]) + ')');
    if (savedTracks.length) parts.push('the tracks of the courses you saved');
    else if (savedFaculty.length) parts.push('the faculty of the courses you saved');
    return parts.length ? 'Picked from ' + parts.join(' and ') : '';
  }

  function jobHaystack(j) {
    return [j.title, j.company, j.location, j.country, (j.skills || []).join(' '), j.description]
      .join(' ').toLowerCase();
  }

  /* The All panel filters its own list, so the query and the facets it filters with are handed in:
     the three tabs keep theirs in S.q/S.f and the merged list keeps a second set of the same shape,
     so pressing a filter in one view never moves the other. `scope` is 'all' for that second set and
     left out everywhere else. */
  /* A facet choice belongs to the kind whose bar offers it, and it narrows that kind only while that
     kind is showing. With All showing, the bar carries no facet - the three kinds are narrowed by
     different questions - so no facet may narrow the merged list behind a control that is not on
     screen. The reader's choices are kept, and come back with the kind chip that shows them. */
  var NO_FACETS = {
    discipline: 'all', subtrack: 'all', language: 'all', region: 'all',
    type: 'all', org: 'all', country: 'all', workplace: 'all', skill: 'all'
  };

  function filterState(tab, scope) {
    if (scope === 'all') return { q: S.all.q, f: S.all.kind === 'all' ? NO_FACETS : S.all.f[tab] };
    return { q: S.q[tab], f: S.f[tab] };
  }

  function applyFilters(tab, list, skip, scope) {
    var state = filterState(tab, scope);
    var q = String(state.q || '').trim();
    var out = list;
    if (q) {
      if (tab === 'jobs') {
        var needle = q.toLowerCase();
        out = out.filter(function (m) { return jobHaystack(m.record).indexOf(needle) >= 0; });
      } else if (window.HYT_SEARCH && typeof window.HYT_SEARCH.searchAndRank === 'function') {
        // the catalog's own ranking, so a search here behaves like the one on the public page
        var byId = {};
        out.forEach(function (m) { byId[String(m.record.id)] = m; });
        var ranked = window.HYT_SEARCH.searchAndRank(out.map(function (m) { return m.record; }), q);
        out = ranked.map(function (r) { return byId[String(r.id)]; }).filter(Boolean);
      } else {
        var needle2 = q.toLowerCase();
        out = out.filter(function (m) {
          return String(m.record.title || '').toLowerCase().indexOf(needle2) >= 0;
        });
      }
    }

    var f = state.f;
    if (tab === 'courses') {
      out = out.filter(function (m) {
        var r = m.record;
        if (f.discipline !== 'all' && String(r.faculty || '__none') !== f.discipline) return false;
        if (f.subtrack !== 'all' && subtrackKey(r.track || '__none') !== f.subtrack) return false;
        if (f.language !== 'all' && String(r.language || 'Not stated') !== f.language) return false;
        if (f.region !== 'all' && regionName(r.region) !== f.region) return false;
        return true;
      });
    } else if (tab === 'internships') {
      out = out.filter(function (m) {
        var r = m.record;
        if (f.discipline !== 'all' && String(r.discipline || r.facultyTrack || '__none') !== f.discipline) return false;
        if (f.region !== 'all' && regionName(r.region || 'Global') !== f.region) return false;
        if (f.type !== 'all' && oppTypeGroup(r.type) !== f.type) return false;
        if (f.org !== 'all' && String(r.orgName || r.orgNameEn || '__none') !== f.org) return false;
        return true;
      });
    } else {
      out = out.filter(function (m) {
        var r = m.record;
        if (f.country !== 'all' && String(r.country || '__none') !== f.country) return false;
        if (f.workplace !== 'all' && (r.remote === true ? 'Remote' : 'On site') !== f.workplace) return false;
        if (f.type !== 'all' && jobTypeGroup(r.employment_type) !== f.type) return false;
        if (f.skill !== 'all' && (r.skills || []).indexOf(f.skill) < 0) return false;
        return true;
      });
    }

    /* Well rated is the one judgement this page is allowed to make, because the data makes it:
       the chip shows only the rows whose source published a rating of 4.5 or more, and it prints
       how many reviews stand behind them. It makes no claim to freshness - no fetcher assigns
       these ratings today, and the rated count moved from 695 to 1,037 since 10 December. */
    if (tab === 'courses' && S.wellRated) out = out.filter(function (m) { return Number(m.record.rating) >= 4.5; });

    /* The reader's own language and level, last, so every count printed beside them is counted
       after the tab's own filters and before the constraint it is describing. */
    if (skip !== 'language') out = out.filter(function (m) { return languageAllowed(m.record); });
    if (skip !== 'level') out = out.filter(function (m) { return levelAllowed(m.record); });
    return out;
  }

  function titleOf(m) {
    return String(m.record.title || m.record.titleEn || '');
  }

  function applySort(tab, list) {
    var copy = list.slice();
    var s = S.sort[tab];
    if (s === 'az') {
      copy.sort(function (a, b) { return titleOf(a).localeCompare(titleOf(b)); });
    } else if (s === 'provider') {
      copy.sort(function (a, b) {
        return String(a.record.provider || '').localeCompare(String(b.record.provider || '')) ||
          titleOf(a).localeCompare(titleOf(b));
      });
    } else if (s === 'newest') {
      copy.sort(function (a, b) {
        return String(b.record.posted_date || '').localeCompare(String(a.record.posted_date || ''));
      });
    }
    return copy;
  }

  /* ── one tab, painted ─────────────────────────────────────────────────── */
  function emptyProfileHtml(tab) {
    void tab;   /* the sentence names no kind: the tab already says which list this is */
    /* The faculty is one of the answers, and it is the one a new account can give without writing
       anything: a sentence that offered only a role, a skill or a CV hid the setting that fills
       this tab on its own. */
    /* One sentence and the way out. It used to be a heading, a sentence listing four settings and a
       link, all inside a dashed box: the frame and the second sentence are what make an empty view
       read as a component that failed to load. */
    /* One sentence, then the way there. The sentence names the four answers because the faculty is
       the one an account can give without writing anything, and the matcher reads it; the frame the
       block used to sit in is gone. */
    return 'Nothing can fit yet. Set a target role, add a few skills, set your faculty in Settings, or drop a CV. ' +
      '<button type="button" class="btn btn-outline btn-sm" data-fy-open-profile="1">Set up my profile</button>';
  }

  /* Every number on this page answers one question: how many fit me, with the filters this view
     has on. The strip above the tabs used to print the fit counts from before the tab's own
     filters, so it promised a whole-catalogue course count directly above a panel reading "Nothing
     here fits yet" - three numbers on one screen and the biggest one wrong. The badge on the
     active tab and the strip both read what the panel lists now, not the pool behind it. */
  function refreshFitPill() {
    var pill = document.getElementById('hyt-fy-fit-pill');
    if (!pill) return;
    var ctx = context();
    if (!ctx || ctx.empty) return;
    var counts = {};
    var filtered = false;
    TABS.forEach(function (t) {
      var pool = scoredPool(t.id);
      var list = applyFilters(t.id, pool);
      counts[t.id] = list.length;
      if (list.length !== pool.length) filtered = true;
    });
    /* A silent profile's list is picked from the account's own records, not fitted to a profile,
       so the strip says that instead of "fit you". */
    pill.textContent = fmtN(counts.courses) + ' courses · ' + fmtN(counts.internships) + ' internships · '
      + fmtN(counts.jobs) + ' jobs ' + (ctx.silent ? 'picked from what your account holds' : 'fit you')
      + (filtered ? ' with these filters' : '');
  }

  /* ── the panel that says what the reader can use ──────────────────────────────────────
   *
   * He asked for this in his own words: a panel on the side with the region and the type beats a
   * paragraph, and it beats noticing the wrong cards and wondering why. Language and level are the
   * two that decide which cards he sees at all, so they are here, each with the count it leaves.
   *
   * Every count is counted against the set in hand - the tab's own filters applied, and the other
   * constraint applied, but not the one the count belongs to - so a number beside a box is what
   * pressing it leaves, not what the whole catalogue holds. */
  /* ── the track, and what you have of it ──────────────────────────────────────────────
   *
   * He asked for both dimensions at once: the track the reader is aiming at and the skills they
   * have actually picked up, on one view rather than a toggle between them.
   *
   * Two shapes on one scale, and the scale is the honest part: both are shares of the courses in
   * that track which record a skill. A share of the whole track would be a pinhead - Python is on
   * 47 of software-engineering's 522 rows - while a share of the 167 rows that record one reads as
   * a shape. The card names the denominator in words, because a share of a subset is only honest
   * when the subset is named.
   *
   * Nine of the catalogue's thirty-one tracks record no skills at all, design and engineering among
   * them, so a reader on one of those gets a sentence that says which thing is missing rather than
   * a chart that looks like a low score. Counted on the shipped catalogue, 2026-12-14:
   * frontend/data/courses-catalog.json, 10,063 rows, 817 of them record a skill, nine tracks none.
   */
  var RADAR_MAX_AXES = 8;
  /* Below these the shape is not drawn at all. A radar over one or two courses, or over one or two
     skills, is a polygon that reads as a low score for the reader when it is really a thin
     catalogue: public-health has one skilled course of 28, medicine-healthcare two of 23. The card
     says which of those two facts is true rather than printing one sentence for both. */
  var RADAR_MIN_COURSES = 3;
  var RADAR_MIN_AXES = 3;

  /**
   * The profile as the radar reads it: the skills the reader named, and the skills the CV check
   * found.
   *
   * `cv.found` is written in two shapes and read as one. The CV check's answer stores skill names
   * (cvFromCheck: `found: data.skills.slice(0, 40)`), and the browser-side read stores objects with
   * a `name` (the patch at the CV file input: `found: found.slice(0, 40)`, read there as `s.name`).
   * radarNamedSkills treats every entry as a name, so on the browser-read path the CV's skills are
   * not counted as evidence and one "[object Object]" joins the named list. The union says what is
   * actually stored; which of the two writers is right is a decision, not a type.
   * @typedef {Object} ForYouCv
   * @property {(string|{name: string})[]} [found] the skills it found, in either of the two shapes
   *   described above
   * @property {string} [fileName]
   * @property {string} [kind]
   * @property {number} [chars]
   * @property {string} [parsedAt]
   * @property {boolean} [fromCheck]
   * @property {string} [at]
   * @property {number} [skillCount]
   * @property {CvGap[]} [gaps]
   * @property {number|null} [atsScore]
   * @property {string} [atsScoreBasis]
   * @property {number} [postings]
   * @property {string} [roleHint]
   * @property {string} [levelHint]
   */

  /**
   * @typedef {Object} RadarProfile
   * @property {string[]} [skills]
   * @property {ForYouCv} [cv]
   */

  /**
   * One track's rows, counted once: how many of its rows record a skill, how many rows each skill
   * appears on, how many of the reader's own skills it carries, and how many of its rows they saved.
   * @typedef {Object} RadarRow
   * @property {string} track
   * @property {number} courses rows of this track that record a skill
   * @property {Object<string, number>} skills skill -> how many of those rows carry it
   * @property {number} overlap how many of the reader's named skills the track carries at all
   * @property {number} saved rows of this track the reader saved
   * @property {Object<string, number>} savedWithSkill skill -> how many of the saved rows carry it
   */

  /**
   * The track the card draws, and which of the four facts picked it.
   * @typedef {Object} RadarPick
   * @property {string} track the track slug, or '' when there is nothing to draw
   * @property {string} reason 'account', 'role', 'skills', 'saved', 'none', or one of the
   *   '-empty' reasons that say the reader's own track records no skills
   * @property {string} [roleTrack] the reader's own track, when the pick needs to name it
   */

  /**
   * What the chart plots: the axes, the track's share of each, the ones the reader has evidence
   * for, and which of the axes carry a coverage mark.
   * @typedef {Object} RadarShape
   * @property {string[]} axes skill names, most-leaned-on first
   * @property {number[]} values each axis as a percentage of the track's skilled rows
   * @property {string[]} have the axes the reader has evidence for
   * @property {number[]} marks the indexes of `axes` that carry a coverage mark
   * @property {number} courses how many of the track's rows record a skill
   */

  /**
   * The reader's skills, lower-cased and deduplicated, named and CV-found together.
   * @param {RadarProfile|null} p the profile
   * @returns {string[]} skill names, lower case, each once
   */
  function radarNamedSkills(p) {
    var out = [];
    var seen = {};
    /* cv.found holds two shapes and this reads both. The CV check's answer stores skill names
       (cvFromCheck: found: data.skills.slice(0, 40)); the browser-side CV read stores objects with
       a name (the patch at the CV file input: found: found.slice(0, 40), read there as s.name).
       Reading only the string shape dropped a browser-read CV's skills from the reader's evidence
       and put one "[object Object]" in the list of names, which is a skill that is not a skill.
       Both are read here; the two writers should still agree on one shape, and that change belongs
       in whichever of them the CV work lands next. */
    var add = function (raw) {
      var value = (raw && typeof raw === 'object') ? raw.name : raw;
      var name = String(value || '').trim();
      if (!name) return;
      var low = name.toLowerCase();
      if (seen[low]) return;
      seen[low] = true;
      out.push(low);
    };
    (p && Array.isArray(p.skills) ? p.skills : []).forEach(add);
    (p && p.cv && Array.isArray(p.cv.found) ? p.cv.found : []).forEach(add);
    return out;
  }

  /**
   * The ids of the courses the reader has saved.
   * @returns {Object<string, boolean>} course id -> true
   */
  function radarSavedIds() {
    var store = window.HYT_CATALOG;
    var favs = (store && typeof store.getFavorites === 'function') ? (store.getFavorites() || {}) : {};
    /** @type {Object<string, boolean>} */
    var ids = {};
    (Array.isArray(favs.courses) ? favs.courses : []).forEach(function (raw) {
      var id = window.hytResolveCourseId ? window.hytResolveCourseId(raw) : raw;
      if (id != null) ids[String(id)] = true;
    });
    return ids;
  }

  /* One pass over the catalogue, per track: how many of its rows record a skill, how many rows
     each skill appears on, how many of the reader's own skills it carries, and how many of its
     rows the reader has saved. */
  /**
   * One pass over the catalogue, per track.
   * @param {string[]} named the reader's skills, lower case
   * @param {Object<string, boolean>} saved the course ids they saved
   * @returns {Object<string, RadarRow>} track slug -> its counts
   */
  function radarTracks(named, saved) {
    /** @type {Object<string, RadarRow>} */
    var byTrack = {};
    DATA.courses.forEach(function (c) {
      var track = String((c && c.track) || '');
      if (!track) return;
      var row = byTrack[track];
      if (!row) row = byTrack[track] = { track: track, courses: 0, skills: {}, overlap: 0, saved: 0, savedWithSkill: {} };
      var isSaved = !!(c && c.id != null && saved[String(c.id)]);
      if (isSaved) row.saved += 1;
      var list = (c && Array.isArray(c.skills) ? c.skills : []).filter(Boolean);
      if (!list.length) return;
      row.courses += 1;
      var seen = {};
      list.forEach(function (raw) {
        var low = String(raw).trim().toLowerCase();
        if (!low || seen[low]) return;
        seen[low] = true;
        row.skills[low] = (row.skills[low] || 0) + 1;
        if (isSaved) row.savedWithSkill[low] = (row.savedWithSkill[low] || 0) + 1;
      });
    });
    Object.keys(byTrack).forEach(function (t) {
      var row = byTrack[t];
      row.overlap = named.reduce(function (n, skill) { return n + (row.skills[skill] ? 1 : 0); }, 0);
    });
    return byTrack;
  }

  /**
   * The one track the card draws.
   * @param {Object<string, RadarRow>} byTrack every track's counts
   * @param {string[]} named the reader's skills, lower case
   * @param {Object<string, string>} roleTracks the tracks the target role reads like
   * @param {string|null} accountTrack the track the account itself names, when it names one
   * @returns {RadarPick} the track, and which fact picked it
   */
  function radarPickTrack(byTrack, named, roleTracks, accountTrack) {
    /* The track the account itself carries comes first. The card's job is to show the track the
       reader is on and the skills that track teaches; drawing some other track because the reader's
       skills lean towards it would answer a question they did not ask, and it would put a track on
       the profile that the profile is not on. The skills still decide when the account names no
       track at all, and the card says which of the two it used. */
    var accountRow = accountTrack ? byTrack[accountTrack] : null;
    if (accountRow) {
      if (accountRow.courses === 0) return { track: '', reason: 'account-empty', roleTrack: accountTrack };
      return { track: accountTrack, reason: 'account' };
    }
    var list = Object.keys(byTrack).map(function (t) { return byTrack[t]; })
      .filter(function (row) { return row.courses > 0; });
    if (!list.length) return { track: '', reason: 'none' };
    var better = function (a, b) {
      if (!b) return true;
      if (a.overlap !== b.overlap) return a.overlap > b.overlap;
      return a.courses > b.courses;
    };
    /* The track the role reads like comes first: that is the same reading the cards use, so the
       chart and the list under it point at one track rather than two. Then the track whose courses
       carry most of the skills named, then the one they have saved the most courses in. The card
       says which of the three it used. */
    /* The reader's own track comes first even when it has nothing to draw: drawing another
       track's shape for them would answer a question they did not ask. */
    var roleNames = Object.keys(roleTracks || {});
    for (var r = 0; r < roleNames.length; r++) {
      var roleRow = byTrack[roleNames[r]];
      if (roleRow && roleRow.courses === 0) return { track: '', reason: 'role-empty', roleTrack: roleNames[r] };
    }
    var best = null;
    list.forEach(function (row) {
      if (!roleTracks[row.track]) return;
      if (better(row, best)) best = row;
    });
    if (best) return { track: best.track, reason: 'role' };
    best = null;
    if (named.length) {
      list.forEach(function (row) { if (better(row, best)) best = row; });
      if (best && best.overlap > 0) return { track: best.track, reason: 'skills' };
    }
    best = null;
    list.forEach(function (row) {
      if (row.saved <= 0) return;
      if (!best || row.saved > best.saved || (row.saved === best.saved && row.courses > best.courses)) best = row;
    });
    if (best) return { track: best.track, reason: 'saved' };
    return { track: '', reason: 'none' };
  }

  /* The box is 100 units square and the ring takes 34 of them; the rest is the room the axis names
     need. A name is HTML on top of the same box so it keeps its own size, and it is anchored to a
     column at the box's edge rather than to a point on the ring: a point anchor plus a centred
     label puts half the label's width past the box, which is how the first screenshot lost
     "generative ai" off the left edge. A column anchor cannot leave the box whatever the name is
     and however many axes there are. */
  var RADAR_RING = 27;         // radius of the outer ring, in the box's own units
  var RADAR_LABEL_PULL = 1.2;  // how far past the ring a name's anchor sits

  /**
   * Which side of the box an axis name sits on, for the label's own alignment.
   * @param {number} cos the axis angle's cosine
   * @returns {string} 'is-left', 'is-right' or 'is-center'
   */
  function radarLabelSide(cos) {
    if (cos < -0.34) return 'is-left';
    if (cos > 0.34) return 'is-right';
    return 'is-center';
  }

  /**
   * One polygon's points, in the box's own units.
   * @param {string[]} axes the axis names, one point each
   * @param {number[]} values each axis as a percentage, clamped to 0..1
   * @returns {string} the points attribute's value
   */
  function radarPoints(axes, values) {
    var n = axes.length;
    return values.map(function (v, i) {
      var a = (-90 + (360 * i / n)) * Math.PI / 180;
      var frac = Math.max(0, Math.min(1, Number(v) || 0));
      return (50 + Math.cos(a) * RADAR_RING * frac).toFixed(2) + ',' + (50 + Math.sin(a) * RADAR_RING * frac).toFixed(2);
    }).join(' ');
  }

  /**
   * The chart itself: rings, spokes, one polygon per series, and a dot on each covered axis.
   * @param {string[]} axes the axis names
   * @param {{values: number[], color: string}[]} series the polygons to draw
   * @param {number[]} marks the indexes of the axes the reader has evidence for
   * @returns {string} the chart's markup
   */
  function radarSvg(axes, series, marks) {
    var n = axes.length;
    var rings = [0.25, 0.5, 0.75, 1].map(function (f) {
      var pts = [];
      for (var i = 0; i < n; i++) {
        var a = (-90 + (360 * i / n)) * Math.PI / 180;
        pts.push((50 + Math.cos(a) * RADAR_RING * f).toFixed(2) + ',' + (50 + Math.sin(a) * RADAR_RING * f).toFixed(2));
      }
      return '<polygon points="' + pts.join(' ') + '" class="hyt-fy-radar-ring"/>';
    }).join('');
    var spokes = '';
    for (var i = 0; i < n; i++) {
      var a = (-90 + (360 * i / n)) * Math.PI / 180;
      spokes += '<line x1="50" y1="50" x2="' + (50 + Math.cos(a) * RADAR_RING).toFixed(2) + '" y2="' +
        (50 + Math.sin(a) * RADAR_RING).toFixed(2) + '" class="hyt-fy-radar-spoke"/>';
    }
    var shapes = series.map(function (s) {
      return '<polygon points="' + radarPoints(axes, s.values) + '" fill="' + s.color + '" fill-opacity="0.16" stroke="' +
        s.color + '" stroke-width="2"/>';
    }).join('');
    /* Coverage is drawn as a mark on the axis, not as a second polygon. A polygon of 100s against
       a track's 25s reads as "you are four times the track", which is not what coverage means. */
    var dots = (marks || []).map(function (i) {
      var a = (-90 + (360 * i / axes.length)) * Math.PI / 180;
      return '<circle cx="' + (50 + Math.cos(a) * RADAR_RING * 0.92).toFixed(2) + '" cy="' +
        (50 + Math.sin(a) * RADAR_RING * 0.92).toFixed(2) + '" r="2.1" class="hyt-fy-radar-mark"/>';
    }).join('');
    var labels = axes.map(function (name, i) {
      var a = (-90 + (360 * i / n)) * Math.PI / 180;
      var y = 50 + Math.sin(a) * RADAR_RING * RADAR_LABEL_PULL;
      return '<span class="' + radarLabelSide(Math.cos(a)) + '" style="--y:' + y.toFixed(1) + '%">' +
        esc(name) + '</span>';
    }).join('');
    return '<div class="hyt-fy-radar"><div class="hyt-fy-radar-box">' +
      '<svg viewBox="0 0 100 100" aria-hidden="true">' + rings + spokes + shapes + dots + '</svg>' +
      '<div class="hyt-fy-radar-labels" style="--edge:' + (50 + RADAR_RING) + '%">' + labels + '</div></div></div>';
  }

  /* The eight skills the track leans on most, each as a share of the track's skilled courses, and
     which of them the reader has evidence for. Pulled out of the card so a test can hold the
     numbers the chart plots against a recount of the shipped catalogue. */
  /**
   * The numbers the chart plots for one track, pulled out of the card so a test can hold them
   * against a recount of the shipped catalogue.
   * @param {RadarRow} row the track's counts
   * @param {string[]} named the reader's skills, lower case
   * @returns {RadarShape} the axes, the values, the coverage, and the marks
   */
  function radarShape(row, named) {
    var axes = Object.keys(row.skills).sort(function (a, b) {
      return row.skills[b] - row.skills[a] || a.localeCompare(b);
    }).slice(0, RADAR_MAX_AXES);
    var values = axes.map(function (s) { return row.skills[s] / row.courses * 100; });
    /* What the reader has evidence of, per axis: a skill they named, a skill the CV check found in
       the browser, or a skill on a course they saved. A share of the track's saved rows was the
       first shape here and it is a sliver for anyone with a normal number of saved courses - three
       saves out of 137 rows draws nothing at all - so the second shape is coverage, and the card
       says in words that it is coverage rather than a share of the same denominator. */
    var have = axes.filter(function (s) {
      return named.indexOf(s) >= 0 || (row.savedWithSkill[s] || 0) > 0;
    });
    var marks = axes.map(function (s, i) { return have.indexOf(s) >= 0 ? i : -1; })
      .filter(function (i) { return i >= 0; });
    return { axes: axes, values: values, have: have, marks: marks, courses: row.courses };
  }

  /* One sentence for "there is nothing to draw", and it says which of the two facts is true: the
     track records no skill at all, or it records too few for a shape to mean anything. The old
     sentence printed the first for both, so a track with one skilled course of 28 told the reader
     that none of its courses listed a skill. */
  /**
   * The sentence the radar prints when a track records too few skills to plot.
   * @param {string} track the track slug
   * @param {number} total how many courses the track holds
   * @param {number} skilled how many of them record a skill
   * @param {number} axes how many skills the track's courses record. The name says axes and the
   *   value is a count - it is printed as a number and compared to 1 below, so the count is what
   *   the function was written against.
   * @returns {string} the sentence, ready to print
   */
  function radarThinSentence(track, total, skilled, axes) {
    var name = trackLabel(track) || track;
    if (!skilled) {
      return 'This track\u2019s courses do not record skills yet: ' + fmtN(total) + ' ' + esc(name) +
        ' courses, and none of them lists a skill. That is a gap in the catalogue, not a reading of you, so there is nothing to plot.';
    }
    return 'Only ' + fmtN(skilled) + ' of this track\u2019s ' + fmtN(total) + ' ' + esc(name) + ' courses record a skill, and ' +
      (axes === 1 ? 'one skill is' : fmtN(axes) + ' skills are') +
      ' too few to draw a shape from: it would read as a low score for you rather than as a thin catalogue. ' +
      'That is a gap in the catalogue, not a reading of you.';
  }

  /* The track the account itself carries, out of the tracks the matcher points at. */
  function ctxAccountTrack(ctx) {
    var track = '';
    Object.keys((ctx && ctx.targetTracks) || {}).forEach(function (t) {
      if (!track && ctx.targetTracks[t] === 'account') track = t;
    });
    return track;
  }

  /* The card, or the sentence that says why there is no card. `onlyTrack` names the track to draw
     when the caller already knows which one it wants - the catalogue test asks for each track in
     turn - and the page passes nothing, so the pick below decides. */
  /**
   * The track card: the reader's track, what they have of it, and the chart.
   * @param {RadarProfile|null} p the profile
   * @param {string} [onlyTrack] draw this track instead of picking one
   * @returns {string} the card's markup
   */
  function radarCard(p, onlyTrack) {
    var named = radarNamedSkills(p);
    var saved = radarSavedIds();
    var byTrack = radarTracks(named, saved);
    var ctx = context();
    var pick = radarPickTrack(byTrack, named, onlyTrack ? {} : (ctx.targetTracks || {}),
      onlyTrack || ctxAccountTrack(ctx));
    var parts = [];
    var head = '<div class="hyt-fy-radar-head"><strong>Your track, and what you have of it</strong></div>';

    if (!pick.track) {
      var savedCount = Object.keys(saved).length;
      /* A reader whose own track is known, and whose track records no skills at all, is told which
         thing is missing rather than "nothing to show": that is a fact about the catalogue they can
         act on, and it is the difference between an empty chart and a broken one. */
      var roleTrack = pick.roleTrack || '';
      if (!roleTrack) {
        Object.keys(ctx.targetTracks || {}).forEach(function (t) {
          if (!roleTrack) roleTrack = t;
        });
      }
      var roleTotal = roleTrack ? DATA.courses.filter(function (c) {
        return String((c && c.track) || '') === roleTrack;
      }).length : 0;
      /* Nothing named, nothing saved and no track to name: there is no chart and no fact to state,
         so the block is not drawn at all. A heading with one sentence under it explaining what the
         chart would have been is a shape on the page with nothing behind it. */
      if (!(roleTrack && roleTotal) && !(named.length || savedCount)) return '';
      parts.push(head);
      parts.push('<p class="hyt-fy-radar-note">' + (roleTrack && roleTotal
        ? 'This track\u2019s courses do not record skills yet: ' + fmtN(roleTotal) + ' ' + esc(trackLabel(roleTrack) || roleTrack) +
          ' courses, and none of them lists a skill. That is a gap in the catalogue, not a reading of you, so there is nothing to plot.'
        : 'Your skills do not point at a track the catalogue records skills for yet, so there is nothing to plot here.') +
        '</p>');
      return parts.join('');
    }

    var row = byTrack[pick.track];
    var name = trackLabel(pick.track) || pick.track;
    var total = DATA.courses.filter(function (c) { return String((c && c.track) || '') === pick.track; }).length;
    var skillCount = Object.keys(row.skills).length;
    if (row.courses < RADAR_MIN_COURSES || skillCount < RADAR_MIN_AXES) {
      parts.push(head);
      parts.push('<div class="hyt-fy-radar-body"><p class="hyt-fy-radar-note">' +
        radarThinSentence(pick.track, total, row.courses, skillCount) + '</p></div>');
      return parts.join('');
    }

    var shape = radarShape(row, named);
    var axes = shape.axes;
    var have = shape.have;
    var marks = shape.marks;

    parts.push(head);
    parts.push(radarSvg(axes, [{ values: shape.values, color: 'var(--brand-500)' }], marks));
    /* 23 December, his photograph of this block: four blocks of prose explained a chart that says
       its own shape. They are gone and nothing prose took their place. What the sentences carried
       is now on the things they described:
         - the track's course count and how many of them record a skill ride on the chart itself,
           dated from counts.json the way every other dated figure on the site is;
         - the evidence count rides with the skills, as "5 of 8" against the axes drawn;
         - the legend stays a key: three words per colour. */
    var body = [];
    /* The chart is the person's track, not the list on the tab beside it. On My Jobs it used to read
       "4,064 Software Engineering courses - 2,421 record a skill", which named a population the page
       was not showing - the same fault as the internships count line over the jobs list. It now says
       whose numbers these are, so it reads as a fact about the track on every tab. */
    var figures = 'Your ' + esc(name) + ' track \u00b7 ' + fmtN(total) + ' courses \u00b7 ' + fmtN(row.courses) + ' record a skill';
    var stamp = (window.__hytCounts && window.__hytCounts.generated) || '';
    body.push('<div class="hyt-fy-radar-key">' +
      '<span class="hyt-fy-radar-key-item"><i class="hyt-fy-radar-dot hyt-fy-radar-dot--track"></i>' +
      '<span>share per skill</span></span>' +
      '<span class="hyt-fy-radar-key-item"><i class="hyt-fy-radar-dot hyt-fy-radar-dot--you"></i>' +
      '<span>your evidence</span></span>' +
      '<span class="hyt-fy-radar-key-count" title="' +
        'Skills with evidence, out of the skills this chart draws. Evidence means you named it, your ' +
        'CV check found it, or a course you saved teaches it.">' +
        fmtN(have.length) + ' of ' + fmtN(axes.length) + ' skills</span></div>');
    body.push('<p class="hyt-fy-radar-figures"' + (stamp ? ' title="Snapshot as of ' + esc(stamp) + '."' : '') + '>' +
      figures + '</p>');
    /* The key and the sentences share the chart's column rather than running the card's full
       width: on a 1,280px card the chart sat in the middle and the key started 575px to its left,
       which read as two unrelated blocks. */
    parts.push('<div class="hyt-fy-radar-body">' + body.join('') + '</div>');
    return parts.join('');
  }

  function renderReader(tab, pool) {
    var host = document.getElementById('hyt-fy-reader-' + tab);
    if (!host) return;
    var p = readProfile();
    var chosen = readerLanguages();
    var hasLanguage = tab !== 'jobs';                 // postings carry no language at all

    var langCounts = hasLanguage ? valueCounts(applyFilters(tab, pool, 'language'), languageOf) : {};
    var levelCounts = valueCounts(applyFilters(tab, pool, 'level'), levelOf);

    /* One row of controls, in the order a reader narrows: the languages the cards are in, then
       the level. No heading and no sentence above or below it: the checkboxes carry the languages
       and their counts, the select carries the level, and "Any language" clears the language
       filter. A paragraph explaining the controls is the page talking about itself.

       A control that cannot change the list is not drawn: postings record no language and no
       level, so their panel is the chart alone rather than a card holding one select whose only
       choice is "Any level (0)". */
    var parts = [];
    var controls = [];
    if (hasLanguage) {
      var langs = Object.keys(langCounts).filter(function (k) { return k !== 'not stated'; })
        .sort(function (a, b) { return langCounts[b] - langCounts[a] || a.localeCompare(b); });
      controls.push('<span class="hyt-fy-reader-langs">' + langs.map(function (lang) {
        var on = chosen.some(function (c) { return c.toLowerCase() === lang.toLowerCase(); });
        return '<label class="hyt-fy-reader-box"><input type="checkbox" data-fy-lang="' + esc(lang) + '"' +
          (on ? ' checked' : '') + '> <span>' + esc(lang) + '</span> <b>' + fmtN(langCounts[lang]) + '</b></label>';
      }).join('') +
        (langCounts['not stated']
          ? '<span class="hyt-fy-reader-note">' + fmtN(langCounts['not stated']) + ' with no language recorded</span>'
          : '') +
        '</span>');
      if (chosen.length) {
        controls.push('<button type="button" class="btn btn-outline btn-sm" data-fy-lang-any>Any language</button>');
      }
    }

    var levels = Object.keys(levelCounts).filter(function (k) { return k !== 'not stated'; })
      .sort(function (a, b) { return levelCounts[b] - levelCounts[a] || a.localeCompare(b); });
    if (levels.length) {
      var want = String(p.level || '').trim();
      controls.push('<label class="hyt-fy-reader-level">Level ' +
        '<select data-fy-level>' +
        '<option value="">Any level (' + fmtN(Object.keys(levelCounts).reduce(function (t, k) { return t + levelCounts[k]; }, 0)) + ')</option>' +
        levels.map(function (lv) {
          return '<option value="' + esc(lv) + '"' + (want.toLowerCase() === lv.toLowerCase() ? ' selected' : '') + '>' +
            esc(lv) + ' (' + fmtN(levelCounts[lv]) + ')</option>';
        }).join('') +
        '</select></label>');
    }
    if (controls.length) parts.push('<div class="hyt-fy-reader-row">' + controls.join('') + '</div>');

    parts.push(radarCard(p));
    var readerHtml = parts.join('');
    host.innerHTML = readerHtml;
    /* The panel is a card, so an empty one is a bordered box with nothing in it. It is taken out
       of the page rather than left standing: the rule that draws it sets display:flex, which is
       why this is a style and not the hidden attribute. */
    host.style.display = readerHtml.trim() ? '' : 'none';
    /* what this panel was drawn from, so a later look can tell whether the profile has moved */
    S.drawnProfileStamp = (p && p.updatedAt) || '';
  }

  /* Where the list comes from, without how big the catalogue is. The line used to read "307 from
     the catalogue + 1 posted by an employer": the split is a real asymmetry worth explaining - an
     employer's posting joins the list beside the catalogue's - but 307 is the catalogue's number on
     the student's page. Main's decision, 24 December: keep the explanation, drop the total. */
  function internshipBasis(records) {
    var posted = records.filter(function (row) { return row && row.source === 'employer'; }).length;
    if (!posted) return '';
    return 'from the catalogue and from ' + (posted === 1 ? 'an employer' : 'employers');
  }

  /* One order for both states, so the chart can never stand between the filters and the results.
   *
   * Results first, chart after: a person who pressed My Internships is asking for postings, and the
   * radar is a summary of their track, not a door to the list. The empty state keeps that order too
   * and takes the first position, because on a phone the sentence that explains the empty list was
   * below six dimmed filter fields and off the screen - the one thing worth reading arrived last.
   */
  function orderPanel(tab, grid, empty) {
    var panel = document.getElementById('hyt-fy-panel-' + tab);
    if (!panel || !grid) return;
    var bar = document.getElementById('hyt-fy-toolbar-' + tab);
    var reader = document.getElementById('hyt-fy-reader-' + tab);
    var count = document.getElementById('hyt-fy-count-' + tab);
    var pager = document.getElementById('hyt-fy-pager-' + tab);
    var order = empty ? [grid, bar, count, pager, reader] : [bar, count, grid, pager, reader];
    order.forEach(function (node) {
      if (node && node.parentElement === panel) panel.appendChild(node);
    });
  }

  /* Present and quiet: the bar stays where it is, its controls stop taking a press, and the reader
     can see at a glance that nothing in it can act yet. */
  function setToolbarQuiet(tab, quiet) {
    var bar = document.getElementById('hyt-fy-toolbar-' + tab);
    if (!bar) return;
    if (!quiet) bar.hidden = false;
    bar.classList.toggle('is-quiet', !!quiet);
    [].slice.call(bar.querySelectorAll('input,select,button')).forEach(function (c) {
      if (quiet) { if (!c.disabled) { c.dataset.fyWasEnabled = '1'; c.disabled = true; } }
      else if (c.dataset.fyWasEnabled) { c.disabled = false; delete c.dataset.fyWasEnabled; }
    });
    /* On a phone a quiet bar is six dimmed fields filling the first screen, with the sentence that
       explains the empty list underneath them. The bar keeps a control that is present and reachable
       - a disclosure naming how many filters it holds - and the fields stay behind it until the
       reader asks for them. The disclosure is only drawn while the bar is quiet; with results to
       filter the fields are the point and they are open. */
    var fold = bar.querySelector('.hyt-fy-fold');
    if (!quiet) {
      bar.classList.remove('is-folded');
      if (fold) fold.remove();
      return;
    }
    if (!fold) {
      fold = document.createElement('button');
      fold.type = 'button';
      fold.className = 'hyt-fy-fold';
      var count = bar.querySelectorAll('input,select').length;
      var paint = function (folded) {
        fold.setAttribute('aria-expanded', folded ? 'false' : 'true');
        fold.textContent = folded ? 'Filters (' + count + ')' : 'Hide filters';
      };
      paint(true);
      fold.addEventListener('click', function () {
        bar.classList.toggle('is-folded');
        paint(bar.classList.contains('is-folded'));
      });
      bar.insertBefore(fold, bar.firstChild);
      bar.classList.add('is-folded');
    }
  }

  /* The line under a list says how much of it is on screen and where the rest of that count comes
     from. One definition, used by the three tabs and by the merged list, so a number on this page is
     never described two ways. A silent profile's list is picked from the account's own records
     rather than fitted to a profile, so it says that instead of "fit you".

     The breakdown belongs to the basis line above the filter bar; restating it here printed the same
     numbers twice on one screen, ten pixels apart. The catalogue clause stays because it says which
     population the count came out of, which the basis line does not for two of the three kinds. */
  function countLine(tab, total, start, shown, ctx) {
    if (!total) return '';
    if (tab === 'all') {
      /* One number for three populations: the kind chips above carry the split, so this line does
         not repeat it. The merged list has no single catalogue to be a share of. */
      if (ctx && ctx.silent) {
        /* Where the list came from, then how much of it this is. Not how big the catalogue is: this
           is the student's board, and the catalogue's own figure belongs on the catalogue page. */
        return (silentBasisLine(ctx) ? silentBasisLine(ctx) + ': ' : '') + fmtN(total) + ' that fit you.';
      }
      return 'Showing ' + fmtN(start + 1) + '\u2013' + fmtN(Math.min(start + shown, total)) + ' of ' +
        fmtN(total) + ' that fit you';
    }
    if (ctx && ctx.silent) {
      return silentBasisLine(ctx) + ': ' + fmtN(total) + ' that fit you.';
    }
    return 'Showing ' + fmtN(start + 1) + '\u2013' + fmtN(Math.min(start + shown, total)) + ' of ' +
      fmtN(total) + ' that fit you';
  }

  /**
   * Draw one For you tab: its list, its count line and its pager.
   * @param {string} tab the tab's name, or 'all' for the merged list
   * @returns {void}
   */
  function renderTab(tab) {
    /* The merged list is one more view of the same page, drawn by its own function because its
       population is three lists rather than one. Everything that addresses a view by id - the pager,
       the clear-the-filters button, a catalog reload, the tab bar - reaches it through here. */
    if (tab === 'all') return renderAll();
    var grid = document.getElementById('hyt-fy-grid-' + tab);
    var countEl = document.getElementById('hyt-fy-count-' + tab);
    var pager = document.getElementById('hyt-fy-pager-' + tab);
    if (!grid) return;

    /* Nothing has been read yet: say that, rather than "nothing fits" about a catalog that has
       not arrived. */
    if (!DATA.loaded) {
      if (countEl) countEl.textContent = '';
      if (pager) pager.innerHTML = '';
      grid.innerHTML = '<div class="hyt-fy-empty" style="grid-column:1/-1;">Loading the catalog…</div>';
      return;
    }

    var src = tabSource(tab);
    var basis = tab === 'internships' ? internshipBasis(src.records) : '';
    /* The basis line belongs to the list on screen. It used to be written only while the internships
       tab rendered, so switching to My Jobs left "Internships: 307 from the catalogue + 1 posted by
       an employer" standing over an empty jobs list - the page stating a fact about a list it was
       not showing. Every render now sets it: internships has a split to describe, the other tabs do
       not, and their own count line under the grid names their population. */
    var basisEl = document.getElementById('hyt-fy-internship-basis');
    if (basisEl) {
      basisEl.textContent = (tab === 'internships' && basis) ? 'Internships that fit your track, ' + basis + '.' : '';
      basisEl.hidden = !basisEl.textContent;
    }
    var totalScope = basis ? ' (' + basis + ')' : '';
    var ctx = context();
    var pool = scoredPool(tab);
    renderReader(tab, pool);

    /* The Well rated chip, decided against the list the reader actually has: how many rows in it
       carry a source-published rating of 4.5 or more, and how many reviews stand behind them. */
    try {
      var wl = document.querySelector('#hyt-fy-toolbar-' + tab + ' .hyt-fy-wellrated');
      if (wl && tab === 'courses') {
        var ratedInPool = pool.filter(function (m) { return Number(m.record.rating) >= 4.5; });
        var reviewsInPool = ratedInPool.reduce(function (n, m) { return n + (Number(m.record.reviewsCount) || 0); }, 0);
        var note = wl.querySelector('.hyt-fy-wellrated-note');
        if (note) note.textContent = 'rated 4.5+ from ' + fmtN(reviewsInPool) + ' reviews';
        wl.hidden = !ratedInPool.length;
      }
    } catch (e) {}

    var chip = document.querySelector('#hyt-fy-tab-' + tab + ' .hyt-fy-tab-count');
    if (chip) chip.textContent = fmtN(applyFilters(tab, pool).length);
    /* Two numbers, each saying what it counts: what fits this profile, and how much there is in
       the catalogue to fit. A reader can then tell the fit count from the catalogue's own count,
       and neither number is doing the other's job. Neither is written here - both are read. */
    /* The tab used to print "6 of 34,589": the second number is the catalogue's, and this page is
       the student's board, not the catalogue's. What it shows is what fits him, and that is the only
       number the tab carries. The catalogue is in the top bar, with its own figures on its own page. */
    try {
      var btnEl = document.getElementById('hyt-fy-tab-' + tab);
      var staleTotal = btnEl ? btnEl.querySelector('.hyt-fy-tab-total') : null;
      if (staleTotal && staleTotal.parentNode) staleTotal.parentNode.removeChild(staleTotal);
      if (btnEl) btnEl.setAttribute('title', fmtN(applyFilters(tab, pool).length) + ' that fit you' + totalScope);
    } catch (e) {}
    refreshFitPill();

    if (!ctx || ctx.empty) {
      if (countEl) countEl.textContent = '';
      if (pager) pager.innerHTML = '';
      grid.innerHTML = '<div class="hyt-fy-empty hyt-fy-empty--bare" style="grid-column:1/-1;">' + emptyProfileHtml(tab) + '</div>';
      return;
    }

    orderPanel(tab, grid, false);
    setToolbarQuiet(tab, false);
    var list = applySort(tab, applyFilters(tab, pool));
    var total = list.length;
    var size = PAGE_SIZE[tab];
    var pages = Math.max(1, Math.ceil(total / size));
    var page = Math.min(S.page[tab], pages);
    S.page[tab] = page;
    var start = (page - 1) * size;
    var slice = list.slice(start, start + size);

    if (countEl) {
      countEl.textContent = countLine(tab, total, start, slice.length, ctx);
      /* 23 December: the line above is a caveat on a number - what the list holds, and where the
         rest of that count comes from - so it is also the title of the count it qualifies, where a
         reader who wants to check the number can find it without the line being a sentence under
         the grid. */
      countEl.title = countEl.textContent;
    }

    if (!slice.length) {
      /* The action follows the reason. When the filters cut the list down, the way out is clearing
         them. When nothing in the catalogue fits the profile at all, clearing filters cannot help -
         the way out is the profile, and the button goes there. */
      /* One sentence and the action that follows from it, with no frame around them. */
      /* The sentence and its action go above the reader, not under it. The radar card is drawn
         between the toolbar and the grid, and on My Jobs - 0 of 2,264 - the sentence that explains
         the empty list sat 983px down the page, under a chart, so a reader arriving on the tab saw a
         filter bar and a radar and nothing that said why there were no postings. The grid is moved
         in front of the reader while it holds the empty state, and put back when it holds cards. */
      grid.innerHTML = '<div class="hyt-fy-empty hyt-fy-empty--bare" style="grid-column:1/-1;">' +
        (pool.length
          ? 'Nothing here fits yet. '
          : 'Nothing here fits your track yet. ') +
        (pool.length
          ? '<button type="button" class="btn btn-outline btn-sm" data-fy-reset="' + esc(tab) + '">Clear the filters</button>'
          : '<button type="button" class="btn btn-outline btn-sm" data-fy-open-profile="1">Set up my profile</button>') +
        '</div>';
      orderPanel(tab, grid, true);
      /* Filters that cannot act are present and quiet when the emptiness is the filters' own doing:
         then clearing them is the way back and they are the controls that do it. When the tab holds
         nothing at all they GO - six selects and a search box above "nothing fits your track yet" is
         clutter on a page with nothing to filter, which is the fault he keeps reporting. The empty
         state carries the next step on its own. Main's decision, 24 December. */
      var tbEl = document.getElementById('hyt-fy-toolbar-' + tab);
      if (tbEl) tbEl.hidden = !pool.length;
      setToolbarQuiet(tab, !pool.length);
      if (pager) pager.innerHTML = '';
      return;
    }

    grid.innerHTML = slice.map(function (m) {
      if (m.kind === 'job') return jobCardHtml(m.record, m);
      return window.HYT_CARDS.renderUnifiedCard(m.record, m.kind === 'course' ? 'course' : 'internship', { inPages: true });
    }).join('');

    if (window.HYT_CARDS && typeof window.HYT_CARDS.startLiveTimers === 'function') {
      window.HYT_CARDS.startLiveTimers();
    }
    decorateAll(grid);
    /* the rows this draw produced: an empty result arms the grid again, a list of rows that is not
       the first one drawn into it is redrawn without the stagger (js/student-frame.js, HYT_ROWS_IN) */
    if (window.HYT_ROWS_IN) window.HYT_ROWS_IN.play(grid, slice.length > 0);
    renderPager(tab, pager, total, page, size);
  }

  function renderPager(tab, pager, total, page, size) {
    if (!pager) return;
    var pages = Math.max(1, Math.ceil(total / size));
    if (pages <= 1) { pager.innerHTML = ''; return; }

    function btn(p, label, opts) {
      opts = opts || {};
      return '<button type="button" class="hyt-fy-page-btn" data-fy-page="' + p + '" data-fy-page-tab="' + tab + '"' +
        (opts.current ? ' aria-current="true"' : '') + (opts.disabled ? ' disabled' : '') +
        ' aria-label="' + esc(opts.label || ('Page ' + p)) + '">' + label + '</button>';
    }

    var out = [btn(page - 1, '&lsaquo;', { disabled: page <= 1, label: 'Previous page' })];
    var from = Math.max(1, page - 2);
    var to = Math.min(pages, page + 2);
    if (from > 1) {
      out.push(btn(1, '1'));
      if (from > 2) out.push('<span class="hyt-fy-hint">\u2026</span>');
    }
    for (var i = from; i <= to; i++) out.push(btn(i, String(i), { current: i === page }));
    if (to < pages) {
      if (to < pages - 1) out.push('<span class="hyt-fy-hint">\u2026</span>');
      out.push(btn(pages, String(pages)));
    }
    out.push(btn(page + 1, '&rsaquo;', { disabled: page >= pages, label: 'Next page' }));
    pager.innerHTML = out.join('');
  }

  /* ── the merged list: all three kinds behind one bar ──────────────────────────────────────
   *
   * He asked for it in his own words: courses, internships and jobs are three tabs with three
   * toolbars, and what he wants is one filtered list of all three with its filter bar on the list.
   *
   * The shape is his own, from the courses page: an "All" chip carrying the total and one chip per
   * group carrying that group's own count. So the count line under the merged list reads one number
   * for the three lists together, and the chips above it carry the split. The alternative - a line
   * that describes one population while the grid holds three - is the fault that was taken out of
   * the courses figure on 23 December, and it is not repeated here.
   *
   * Nothing new decides what fits: each kind's list comes from the same scored pool its own tab
   * draws, through the same filters, and each card is drawn by the same card code. The only new
   * arithmetic is the order the three lists are interleaved in and the sum on the All chip.
   */
  var KIND_LABELS = { courses: 'Courses', internships: 'Internships', jobs: 'Jobs' };

  function allKindIds() {
    return TABS.map(function (t) { return t.id; });
  }

  /* Every kind's list under the merged list's own filters, plus the counts the chips carry. The
     counts are counted here, once, so a chip and the list under it cannot disagree: the chip is this
     number, and the list is this same list. */
  function allScored() {
    var byKind = {}, counts = {}, total = 0;
    allKindIds().forEach(function (id) {
      var list = applyFilters(id, scoredPool(id), null, 'all');
      byKind[id] = list;
      counts[id] = list.length;
      total += list.length;
    });
    return { byKind: byKind, counts: counts, total: total };
  }

  /* The matcher's own order, carried across kinds: the same three keys scoreList sorts one list by
     (fit, then how coherent the reason is, then how rare the matched skill is), then the title, so
     two rows that tie do not swap places between draws. */
  function compareFit(a, b) {
    if ((b.sortKey || 0) !== (a.sortKey || 0)) return (b.sortKey || 0) - (a.sortKey || 0);
    if ((b.coherence || 0) !== (a.coherence || 0)) return (b.coherence || 0) - (a.coherence || 0);
    if ((b.rarity || 0) !== (a.rarity || 0)) return (b.rarity || 0) - (a.rarity || 0);
    return titleOf(a).localeCompare(titleOf(b));
  }

  function allSorted(list) {
    var copy = list.slice();
    if (S.all.sort === 'az') copy.sort(function (a, b) { return titleOf(a).localeCompare(titleOf(b)); });
    else copy.sort(compareFit);
    return copy;
  }

  /* The kind chips: the same pill the catalogue's own strip draws (css/catalog-stream.css), with the
     count inside it, and the one that is on marked the way that strip marks it. */
  function paintKindChips(counts, total) {
    var host = document.getElementById('hyt-fy-kinds-all');
    if (!host) return;
    var chips = [{ key: 'all', label: 'All', count: total }];
    allKindIds().forEach(function (id) {
      chips.push({ key: id, label: KIND_LABELS[id], count: counts[id] });
    });
    host.innerHTML = chips.map(function (c) {
      var on = c.key === S.all.kind;
      return '<button type="button" class="hyt-subbar-chip" data-fy-kind="' + esc(c.key) + '"' +
        (on ? ' aria-current="true"' : '') + '>' + esc(c.label) + ' <em>' + fmtN(c.count) + '</em></button>';
    }).join('');
  }

  /* What the bar's search box says it searches. With a kind showing, it says what that kind's own
     toolbar says, word for word; with all three showing it names the three. */
  function allSearchPlaceholder() {
    return SEARCH_PLACEHOLDERS[S.all.kind] || 'Search all three';
  }
  function allSearchHint() {
    return SEARCH_HINTS[S.all.kind] || 'Search courses, internships and jobs by title, role, company or skill';
  }

  /* One bar over the merged grid. It holds the search and the order always, and the facets of the
     kind that is showing: the three kinds are narrowed by different questions (a course by its
     discipline and sub-track, a posting by its workplace and employment type), so a bar showing all
     of them at once would print controls that act on only some of the rows under it. With All
     showing, the search narrows all three and no facet claims to. */
  function buildAllToolbar() {
    var host = document.getElementById('hyt-fy-toolbar-all');
    if (!host) return;
    var html = '<div class="hyt-fy-field is-search">' +
      '<label for="hyt-fy-q-all">Search</label>' +
      '<input id="hyt-fy-q-all" type="search" dir="auto" autocomplete="off" aria-label="' +
      esc(allSearchHint()) + '" placeholder="' +
      esc(allSearchPlaceholder()) + '" value="' + esc(S.all.q) + '">' +
      '</div>';
    if (S.all.kind !== 'all') html += facetFields(S.all.kind, S.all.f[S.all.kind], 'hyt-fy-fa-');
    html += sortSelect('hyt-fy-sort-all', [
      { value: 'fit', label: 'Best fit first' },
      { value: 'az', label: 'Title A-Z' }
    ], S.all.sort);
    host.innerHTML = html;

    var search = document.getElementById('hyt-fy-q-all');
    if (search) {
      search.addEventListener('input', debounce(function () {
        S.all.q = search.value;
        S.page.all = 1;
        renderAll();
      }, 180));
    }
    host.querySelectorAll('[data-fy-filter]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        var bits = String(sel.getAttribute('data-fy-filter') || '').split(':');
        if (bits.length !== 2) return;
        S.all.f[bits[0]][bits[1]] = sel.value;
        S.page.all = 1;
        renderAll();
      });
    });
    host.querySelectorAll('[data-fy-wellrated]').forEach(function (box) {
      box.addEventListener('change', function () {
        S.wellRated = !!box.checked;
        S.page.all = 1;
        renderAll();
      });
    });
    var sortEl = document.getElementById('hyt-fy-sort-all');
    if (sortEl) {
      sortEl.addEventListener('change', function () {
        S.all.sort = sortEl.value;
        S.page.all = 1;
        renderAll();
      });
    }
  }

  function renderAll() {
    var grid = document.getElementById('hyt-fy-grid-all');
    var countEl = document.getElementById('hyt-fy-count-all');
    var pager = document.getElementById('hyt-fy-pager-all');
    if (!grid) return;

    /* The internships basis line belongs to the internships list. It sits outside the panels, so a
       tab render can leave it standing over whichever view is on screen; the merged view says
       nothing about one kind's provenance, so it clears it. */
    var basisEl = document.getElementById('hyt-fy-internship-basis');
    if (basisEl) { basisEl.textContent = ''; basisEl.hidden = true; }

    if (!DATA.loaded) {
      if (countEl) countEl.textContent = '';
      if (pager) pager.innerHTML = '';
      grid.innerHTML = '<div class="hyt-fy-empty" style="grid-column:1/-1;">Loading the catalog\u2026</div>';
      return;
    }

    var ctx = context();
    var set = allScored();
    paintKindChips(set.counts, set.total);

    if (!ctx || ctx.empty) {
      if (countEl) countEl.textContent = '';
      if (pager) pager.innerHTML = '';
      grid.innerHTML = '<div class="hyt-fy-empty hyt-fy-empty--bare" style="grid-column:1/-1;">' + emptyProfileHtml('all') + '</div>';
      return;
    }

    orderPanel('all', grid, false);
    setToolbarQuiet('all', false);

    var merged = S.all.kind === 'all'
      ? set.byKind.courses.concat(set.byKind.internships, set.byKind.jobs)
      : set.byKind[S.all.kind];
    /* How much there is to fit, before the filters: the same question the tabs ask of their own
       pool, so "nothing fits your track yet" and "nothing here fits yet" mean the same thing in both
       views. */
    var poolSize = (S.all.kind === 'all' ? allKindIds() : [S.all.kind]).reduce(function (n, id) {
      return n + scoredPool(id).length;
    }, 0);
    var list = allSorted(merged);
    var total = list.length;
    var size = PAGE_SIZE.all;
    var pages = Math.max(1, Math.ceil(total / size));
    var page = Math.min(S.page.all, pages);
    S.page.all = page;
    var start = (page - 1) * size;
    var slice = list.slice(start, start + size);

    if (countEl) {
      countEl.textContent = countLine('all', total, start, slice.length, ctx);
      countEl.title = countEl.textContent;
    }

    if (!slice.length) {
      /* The same two sentences the tabs use, and the same two ways out: when the filters cut the
         list down, clearing them is the way back; when nothing in the catalogues fits the profile at
         all, the way out is the profile. */
      grid.innerHTML = '<div class="hyt-fy-empty hyt-fy-empty--bare" style="grid-column:1/-1;">' +
        (poolSize
          ? 'Nothing here fits yet. '
          : 'Nothing here fits your track yet. ') +
        (poolSize
          ? '<button type="button" class="btn btn-outline btn-sm" data-fy-reset="all">Clear the filters</button>'
          : '<button type="button" class="btn btn-outline btn-sm" data-fy-open-profile="1">Set up my profile</button>') +
        '</div>';
      /* The bar does not move. The three tabs lift the empty sentence above their toolbar (a phone
         showed six dimmed fields before the sentence that explains them), but here the bar is the
         control that caused the emptiness and the way out of it, and the reader's own frame read the
         sentence jumping over the search box that produced it. The message takes the place the count
         line and the grid had; the chips and the bar stay exactly where they are. */
      orderPanel('all', grid, false);
      setToolbarQuiet('all', !poolSize);
      if (pager) pager.innerHTML = '';
      return;
    }

    /* Each row is drawn by the card code its own kind already uses: the job card for a posting, the
       unified card for a course or an internship. A merged list with a third card design in it would
       be a second way to read the same record. */
    grid.innerHTML = slice.map(function (m) {
      if (m.kind === 'job') return jobCardHtml(m.record, m);
      return window.HYT_CARDS.renderUnifiedCard(m.record, m.kind === 'course' ? 'course' : 'internship', { inPages: true });
    }).join('');

    if (window.HYT_CARDS && typeof window.HYT_CARDS.startLiveTimers === 'function') {
      window.HYT_CARDS.startLiveTimers();
    }
    decorateAll(grid);
    if (window.HYT_ROWS_IN) window.HYT_ROWS_IN.play(grid, slice.length > 0);
    renderPager('all', pager, total, page, size);
  }

  function resetFilters(tab) {
    if (tab === 'all') {
      /* The kind the reader chose stays chosen: the filters clear, not the chip. */
      S.all.q = '';
      S.all.sort = 'fit';
      S.all.f = {
        courses: { discipline: 'all', subtrack: 'all', language: 'all', region: 'all' },
        internships: { discipline: 'all', region: 'all', type: 'all', org: 'all' },
        jobs: { country: 'all', workplace: 'all', type: 'all', skill: 'all' }
      };
      S.page.all = 1;
      buildAllToolbar();
      renderAll();
      return;
    }
    S.q[tab] = '';
    S.sort[tab] = 'fit';
    if (tab === 'courses') S.f.courses = { discipline: 'all', subtrack: 'all', language: 'all', region: 'all' };
    else if (tab === 'internships') S.f.internships = { discipline: 'all', region: 'all', type: 'all', org: 'all' };
    else S.f.jobs = { country: 'all', workplace: 'all', type: 'all', skill: 'all' };
    S.page[tab] = 1;
    buildToolbar(tab);
    renderTab(tab);
  }

  /* ── mounting the section ─────────────────────────────────────────────── */
  /* The panel writes the profile and repaints: the constraint is the reader's own, it outlives the
     tab, and every other surface that reads the profile sees the same choice. */
  function wireReader(host) {
    if (!host || host.getAttribute('data-fy-reader-wired') === '1') return;
    host.setAttribute('data-fy-reader-wired', '1');
    host.addEventListener('change', function (e) {
      var t = e.target;
      if (!t) return;
      if (t.getAttribute && t.getAttribute('data-fy-lang')) {
        var lang = t.getAttribute('data-fy-lang');
        var chosen = readerLanguages().slice();
        var at = -1;
        chosen.forEach(function (c, i) { if (c.toLowerCase() === lang.toLowerCase()) at = i; });
        if (t.checked && at < 0) chosen.push(lang);
        if (!t.checked && at >= 0) chosen.splice(at, 1);
        writeProfile({ languages: chosen });
        afterProfileChange();
        return;
      }
      if (t.getAttribute && t.getAttribute('data-fy-level') !== null) {
        writeProfile({ level: String(t.value || '') });
        afterProfileChange();
      }
    });
    host.addEventListener('click', function (e) {
      if (!e.target || !e.target.closest) return;
      var any = e.target.closest('[data-fy-lang-any]');
      if (any) {
        writeProfile({ languages: [] });
        afterProfileChange();
        return;
      }
      /* "Set my languages" goes to the field itself: the checkboxes are the next row of the same
         panel, so the sentence about the fallback is also the way out of it. */
      var set = e.target.closest('[data-fy-lang-focus]');
      if (set) {
        var first = host.querySelector('[data-fy-lang]');
        if (first) first.focus();
        return;
      }
    });
  }

  function mountStudent() {
    var host = document.querySelector('[data-ws-section="for-you"]');
    if (!host || S.mounted) return;
    S.mounted = true;
    host.innerHTML = studentMarkup();
    wireReader(host);

    /* New roadmap: the section names a plan, so it carries the control that starts one. It selects
       the dashboard's roadmap section and opens the same create box the roadmap page's
       "+ New Roadmap" opens; nothing is created by the press itself. */
    var newRoadmapBtn = document.getElementById('hyt-fy-new-roadmap');
    if (newRoadmapBtn) {
      newRoadmapBtn.addEventListener('click', function () {
        if (window.HYT_WORKSPACE && typeof window.HYT_WORKSPACE.select === 'function') {
          window.HYT_WORKSPACE.select('roadmap');
        }
        var surface = window.HYT_ROADMAP_SURFACE;
        if (surface && typeof surface.openProjectForm === 'function') {
          setTimeout(function () { surface.openProjectForm(); }, 60);
        }
      });
    }
    fillCountrySelect();
    fillSkillDatalist();

    var editBtn = document.getElementById('hyt-fy-edit');
    var body = document.getElementById('hyt-fy-profile-body');

    function setOpen(open) {
      if (!body) return;
      body.hidden = !open;
      if (editBtn) {
        editBtn.textContent = open ? 'Hide my profile' : 'Edit my profile';
        editBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      }
    }
    if (editBtn) editBtn.addEventListener('click', function () { setOpen(body && body.hidden); });

    // The value is stored on every keystroke and the screen is repainted on a short delay:
    // repainting first would put the stored value back into the box the visitor is typing in.
    var repaintSoon = debounce(function () { afterProfileChange(); }, 400);

    var roleEl = document.getElementById('hyt-fy-role');
    if (roleEl) {
      roleEl.addEventListener('input', function () {
        writeProfile({ targetRole: roleEl.value.trim() });
        repaintSoon();
      });
    }
    var cityEl = document.getElementById('hyt-fy-city');
    if (cityEl) {
      cityEl.addEventListener('input', function () {
        writeProfile({ city: cityEl.value.trim() });
        repaintSoon();
      });
    }
    var countryEl = document.getElementById('hyt-fy-country');
    if (countryEl) {
      countryEl.addEventListener('change', function () {
        writeProfile({ country: countryEl.value });
        afterProfileChange();
      });
    }
    var remoteEl = document.getElementById('hyt-fy-remote');
    if (remoteEl) {
      remoteEl.addEventListener('change', function () {
        writeProfile({ remoteOk: remoteEl.checked });
        afterProfileChange();
      });
    }

    var skillInput = document.getElementById('hyt-fy-skill-input');
    var addBtn = document.getElementById('hyt-fy-skill-add');
    function commitSkill() {
      if (!skillInput) return;
      var v = skillInput.value.trim();
      if (!v) return;
      addSkill(v);
      skillInput.value = '';
      skillInput.focus();
    }
    if (addBtn) addBtn.addEventListener('click', commitSkill);
    if (skillInput) {
      skillInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); commitSkill(); }
      });
    }

    var chips = document.getElementById('hyt-fy-skills');
    if (chips) {
      chips.addEventListener('click', function (e) {
        var b = e.target.closest('[data-fy-remove-skill]');
        if (b) removeSkill(b.getAttribute('data-fy-remove-skill'));
      });
    }

    var drop = document.getElementById('hyt-fy-drop');
    var fileInput = document.getElementById('hyt-fy-cv');
    if (drop && fileInput) {
      drop.addEventListener('click', function () { fileInput.click(); });
      drop.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
      });
      ['dragenter', 'dragover'].forEach(function (ev) {
        drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('is-over'); });
      });
      ['dragleave', 'drop'].forEach(function (ev) {
        drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('is-over'); });
      });
      drop.addEventListener('drop', function (e) {
        var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) handleCv(f);
      });
      fileInput.addEventListener('change', function () {
        var f = fileInput.files && fileInput.files[0];
        if (f) handleCv(f);
        fileInput.value = '';
      });
    }

    var clearBtn = document.getElementById('hyt-fy-clear');
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        clearProfile();
        setOpen(true);
        renderProfileCard();
        afterProfileChange();
      });
    }

    var tablist = document.querySelector('[data-fy-bar]');
    /* Placed below, once the bar is on the page. Declared here so selectTab can move it. */
    var placePill = function () {};
    function selectTab(id, focus) {
      if (VIEWS.indexOf(id) < 0) id = 'courses';
      S.tab = id;
      VIEWS.forEach(function (v) {
        var btn = document.getElementById('hyt-fy-tab-' + v);
        var panel = document.getElementById('hyt-fy-panel-' + v);
        var on = v === id;
        if (btn) {
          btn.setAttribute('aria-selected', on ? 'true' : 'false');
          btn.classList.toggle('is-active', on);
          btn.tabIndex = on ? 0 : -1;
        }
        if (panel) panel.hidden = !on;
      });
      if (id !== 'profile') renderTab(id);
      if (focus) {
        var b = document.getElementById('hyt-fy-tab-' + id);
        if (b) b.focus();
      }
      placePill(true);
    }
    if (tablist) {
      tablist.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-fy-tab]');
        if (btn) selectTab(btn.getAttribute('data-fy-tab'), false);
      });
      tablist.addEventListener('keydown', function (e) {
        var keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
        if (keys.indexOf(e.key) < 0) return;
        e.preventDefault();
        var ids = VIEWS.slice();
        var idx = ids.indexOf(S.tab);
        if (e.key === 'ArrowRight') idx = (idx + 1) % ids.length;
        else if (e.key === 'ArrowLeft') idx = (idx - 1 + ids.length) % ids.length;
        else if (e.key === 'Home') idx = 0;
        else idx = ids.length - 1;
        selectTab(ids[idx], true);
      });
    }

    /* The fill that says which tab is open, drawn once and moved: the styles, and why only a one-row
       bar gets it, are on .sf-secbar-pill in css/student-frame.css. */
    (function mountPill() {
      if (!tablist) return;
      var tabs = tablist.querySelector('.sf-secbar-tabs');
      if (!tabs) return;
      var first = tabs.querySelector('[data-fy-tab]');
      if (!first) return;

      var dot = document.createElement('span');
      dot.className = 'sf-secbar-pill';
      dot.setAttribute('aria-hidden', 'true');
      tabs.insertBefore(dot, tabs.firstChild);

      function activeTab() {
        return tabs.querySelector('[data-fy-tab][aria-selected="true"]');
      }

      placePill = function (animate) {
        var btn = activeTab();
        if (!btn || btn.offsetTop !== first.offsetTop) {
          tablist.classList.remove('has-pill');
          return;
        }
        /* The first placement happens before the reader has done anything, so it is drawn where it
           belongs instead of sliding in from the left edge. */
        if (!animate) dot.style.transition = 'none';
        dot.style.width = btn.offsetWidth + 'px';
        dot.style.height = btn.offsetHeight + 'px';
        dot.style.transform = 'translate(' + btn.offsetLeft + 'px,' + btn.offsetTop + 'px)';
        tablist.classList.add('has-pill');
        if (!animate) {
          void dot.offsetWidth;
          dot.style.transition = '';
        }
      };

      placePill(false);
      /* A bar that wraps, a font that lands late and a window that changes width all move the tabs
         under the pill, so it is re-measured rather than guessed. */
      window.addEventListener('resize', function () { placePill(false); });
      if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
        document.fonts.ready.then(function () { placePill(false); });
      }
    })();

    // pagers, resets and the empty-state link, delegated once for the whole section
    document.addEventListener('click', function (e) {
      var pageBtn = e.target.closest('[data-fy-page]');
      if (pageBtn && pageBtn.getAttribute('data-fy-page-tab')) {
        var tab = pageBtn.getAttribute('data-fy-page-tab');
        S.page[tab] = parseInt(pageBtn.getAttribute('data-fy-page'), 10) || 1;
        renderTab(tab);
        var panel = document.getElementById('hyt-fy-panel-' + tab);
        if (panel && panel.scrollIntoView) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      var reset = e.target.closest('[data-fy-reset]');
      if (reset) { resetFilters(reset.getAttribute('data-fy-reset')); return; }
      /* A kind chip chooses which kind the merged list is showing. It is a filter on one list, not a
         change of view: the panel, the bar and the count line stay where they are. */
      var kindChip = e.target.closest('[data-fy-kind]');
      if (kindChip) {
        var kindKey = kindChip.getAttribute('data-fy-kind') || 'all';
        if (kindKey !== S.all.kind) {
          S.all.kind = kindKey;
          S.page.all = 1;
          /* the bar's facets and its search placeholder follow the kind that is showing */
          buildAllToolbar();
          renderAll();
        }
        return;
      }
      var open = e.target.closest('[data-fy-open-profile]');
      if (open) {
        e.preventDefault();
        /* the profile is a view of its own now, so the way to it is the bar */
        selectTab('profile', false);
        setOpen(true);
        var box = document.getElementById('hyt-fy-profile-body');
        if (box && box.scrollIntoView) box.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });

    TABS.forEach(function (t) { buildToolbar(t.id); });
    buildAllToolbar();
    renderProfileCard();
    TABS.forEach(function (t) { renderTab(t.id); });
    /* The merged list is drawn with the three kind lists, not when it is first opened: its chip row
       and its count belong on the tab that names it, and a reader who never opens it still sees the
       total on the bar. */
    renderAll();
    /* The page opens on what fits the track, never on a form. A profile with nothing in it
       opens its own view with the fields already showing, so the first click on My profile does
       not have to be followed by a second one on Edit. */
    if (profileIsEmpty(readProfile())) setOpen(true);
    selectTab('courses', false);
  }

  /* ── the CV, read here and never sent anywhere ────────────────────────── */
  // js/cv-text.js already pulls the words out of a PDF, a DOCX or a TXT in the page. This
  // uses that reader and nothing else: no upload, no scoring service, no file kept.
  function skillPattern(name, strictCase) {
    var escaped = String(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    return new RegExp('(^|[^a-z0-9+#])' + escaped + '(?![a-z0-9+#])', strictCase ? 'g' : 'gi');
  }

  function scanSkills(text) {
    var v = buildVocab();
    var hay = ' ' + String(text || '').replace(/\s+/g, ' ') + ' ';
    var hits = [];
    var byLower = {};

    Object.keys(v.canonical).forEach(function (low) {
      var name = v.canonical[low];
      // a one or two letter skill ("R", "Go") is a word in ordinary prose, so it only counts
      // when it is written the way the catalog writes it
      var strict = name.replace(/[^A-Za-z0-9]/g, '').length <= 2;
      var found = hay.match(skillPattern(name, strict));
      if (!found) return;
      var hit = { name: name, count: found.length };
      hits.push(hit);
      byLower[low] = hit;
    });

    Object.keys(v.aliases).forEach(function (alias) {
      var target = v.aliases[alias];
      var re = skillPattern(alias, alias.replace(/[^A-Za-z0-9]/g, '').length <= 2);
      if (!re.test(hay)) return;
      var low = target.toLowerCase();
      if (byLower[low]) byLower[low].count += 1;
      else {
        var hit = { name: target, count: 1 };
        hits.push(hit);
        byLower[low] = hit;
      }
    });

    hits.sort(function (a, b) { return b.count - a.count || a.name.localeCompare(b.name); });
    return hits;
  }

  var ROLE_WORDS = /(engineer|developer|analyst|designer|manager|scientist|architect|administrator|accountant|specialist|consultant|marketer|teacher|researcher|programmer|writer|auditor|technician|coordinator|director|officer)/i;

  function trackVocabularyTokens() {
    var out = [];
    Object.keys(TRACK_LABEL).forEach(function (k) {
      tokens(TRACK_LABEL[k]).forEach(function (t) { if (out.indexOf(t) < 0) out.push(t); });
    });
    return out;
  }

  // The target role is taken from the first lines of the CV: a short line that names a role
  // word and reads like one of the catalog's own tracks. It is only a suggestion, and the
  // field stays editable, because a CV header is not a reliable place to read a job title.
  function guessRole(text) {
    var vocab = trackVocabularyTokens();
    var lines = String(text || '').split(/\r?\n/)
      .map(function (s) { return s.replace(/^[\s\-\u2022*\u00b7:]+/, '').trim(); })
      .filter(function (s) {
        var words = s.split(/\s+/);
        return s.length >= 4 && s.length <= 60 && words.length <= 8;
      });

    var best = '';
    var bestScore = 0;
    lines.slice(0, 14).forEach(function (line, idx) {
      var score = 0;
      if (ROLE_WORDS.test(line)) score += 3;
      score += overlapCount(tokens(line), vocab);
      score += Math.max(0, 1 - idx * 0.08);
      if (score > bestScore) { bestScore = score; best = line; }
    });
    if (bestScore < 3) return '';
    return best.replace(/^(target|desired|objective|career)\s*(role|position|objective)?\s*[:\-]\s*/i, '').trim();
  }

  function guessLevel(text) {
    var t = String(text || '');
    var years = t.match(/\b(\d{1,2})\+?\s*(?:years?|yrs?)\b/i);
    if (years) {
      var n = parseInt(years[1], 10);
      if (n >= 3) return 'mid';
      if (n >= 1) return 'entry';
    }
    if (/\b(ph\.?d|master'?s|msc|m\.sc)\b/i.test(t)) return 'mid';
    if (/\b(final[\s-]?year|undergrad|bachelor|b\.?sc|student)\b/i.test(t)) return 'student';
    return '';
  }

  function handleCv(file) {
    var status = document.getElementById('hyt-fy-cv-status');
    function say(msg) { if (status) status.textContent = msg; }
    if (!file) return;

    var reader = window.hytCvText;
    if (!reader || typeof reader.fromFile !== 'function') {
      say('This page did not load its CV reader, so ' + file.name + ' was not read.');
      return;
    }

    say('Reading ' + file.name + ' in this browser\u2026');
    reader.fromFile(file).then(function (read) {
      if (!read || !read.text) {
        var reason = (read && read.reason) || 'read';
        say(reason === 'type'
          ? file.name + ' is not a PDF, DOCX or TXT file, so it was not read.'
          : file.name + ' carries no text a reader can see, which is what a scan or a photo of a CV looks like. ' +
            'Export a text-based PDF or a DOCX and try again.');
        return;
      }

      var found = scanSkills(read.text);
      var roleHint = guessRole(read.text);
      var levelHint = guessLevel(read.text);
      var p = readProfile();

      var merged = p.skills.slice();
      var known = {};
      merged.forEach(function (s) { known[s.toLowerCase()] = true; });
      found.forEach(function (s) {
        if (!known[s.name.toLowerCase()]) {
          merged.push(s.name);
          known[s.name.toLowerCase()] = true;
        }
      });

      var patch = {
        skills: merged,
        cv: {
          fileName: file.name,
          kind: read.kind || '',
          chars: read.text.length,
          found: found.slice(0, 40),
          parsedAt: new Date().toISOString(),
          roleHint: roleHint || '',
          levelHint: levelHint || ''
        }
      };
      var addedRole = '';
      if (!p.targetRole && roleHint) { patch.targetRole = roleHint; addedRole = roleHint; }
      if (!p.level && levelHint) patch.level = levelHint;

      writeProfile(patch);
      afterProfileChange();
      say('Read ' + file.name + ' here: ' + found.length + ' skill' + (found.length === 1 ? '' : 's') +
        ' found, nothing uploaded.' +
        (addedRole ? ' Target role suggested from it: ' + addedRole + ' \u2014 edit it if that is wrong.' : ''));
    }, function () {
      say(file.name + ' could not be read in this browser.');
    });
  }

  /* ── repainting the marks after the profile changes ───────────────────── */
  function repaintMarks() {
    var painted = document.querySelectorAll('[data-fy]');
    for (var i = 0; i < painted.length; i++) {
      var el = painted[i];
      el.removeAttribute('data-fy');
      el.classList.remove('is-fy-rec');
      var marks = el.querySelectorAll('.hyt-fy-fit, .hyt-fy-ribbon, .hyt-fy-why, .hyt-fy-job-fit');
      for (var j = 0; j < marks.length; j++) marks[j].parentNode.removeChild(marks[j]);
    }
    decorateAll(document);
    if (CATALOG && CATALOG.on) renderRecommendedView();
  }

  /* ── the public catalog, for someone who is signed in ───────────────── */
  // Two things happen on the catalog pages: every card that fits the signed-in visitor is
  // marked with its reason, and a "Recommended for me" switch narrows the listing to those
  // records. The switch reads the page's own filter controls and applies the page's own
  // rules, so the recommended view is the same search with one more condition on it.
  var CATALOG = { on: false, state: { page: 1 } };

  function cataloguePage() {
    if (document.getElementById('courses-results-grid')) return 'courses';
    if (document.getElementById('opp-results-grid')) return 'internships';
    if (document.getElementById('hyt-job-list')) return 'jobs';
    return '';
  }

  function inputValue(id, fallback) {
    var el = document.getElementById(id);
    return el ? el.value : fallback;
  }

  function courseFiltersFromPage() {
    return {
      q: String(inputValue('hyt-topbar-search-input', '') || '').trim(),
      discipline: inputValue('filter-discipline', 'all'),
      subtrack: inputValue('filter-subtrack', 'all'),
      region: inputValue('filter-region', 'all'),
      language: inputValue('filter-language', 'all'),
      provider: inputValue('filter-provider', 'all'),
    };
  }

  // the same rules the courses page applies, so the two views cannot disagree
  function courseListFor(f) {
    return DATA.courses.filter(function (c) {
      if (f.discipline !== 'all' && (c.faculty || '__none') !== f.discipline) return false;
      if (f.subtrack !== 'all' && subtrackKey(c.track || '__none') !== f.subtrack) return false;
      if (f.region !== 'all' && regionName(c.region || c.country) !== f.region) return false;
      if (f.language !== 'all' && (c.language || 'English') !== f.language) return false;
      if (f.provider !== 'all' && (c.provider || '') !== f.provider) return false;
      return true;
    });
  }

  /* The internships page's discipline face is its chip row, not a select: the select that stood
     for it was removed. Its group selection is the page's own state, read here so the For you view
     narrows to the same rows the page is showing. */
  function pageGroupValue() {
    try { return (typeof selectedOppGroup === 'string' && selectedOppGroup) ? selectedOppGroup : 'all'; }
    catch (e) { return 'all'; }
  }

  function oppFiltersFromPage() {
    return {
      q: String(inputValue('hyt-topbar-search-input', '') || '').trim(),
      discipline: pageGroupValue(),
      region: inputValue('opp-region', 'all'),
      type: inputValue('opp-type', 'all'),
      org: inputValue('opp-org', 'all')
    };
  }

  function oppListFor(f) {
    return DATA.opps.filter(function (o) {
      var disc = String(o.discipline || o.facultyTrack || '').toLowerCase();
      if (f.discipline !== 'all') {
        if (f.discipline === 'computing' && disc.indexOf('comput') < 0) return false;
        if (f.discipline !== 'computing' && disc.indexOf(f.discipline) < 0) return false;
      }
      if (f.region !== 'all' && (o.region || 'Global') !== f.region) return false;
      if (f.type !== 'all' && oppTypeGroup(o.type) !== f.type) return false;
      if (f.org !== 'all' && (o.orgName || o.orgNameEn || '') !== f.org) return false;
      return true;
    });
  }

  function ensureCatalogueHost() {
    var host = document.getElementById('hyt-fy-cat-view');
    if (host) return host;
    var anchor = document.getElementById('courses-results-grid') || document.getElementById('opp-results-grid');
    if (!anchor || !anchor.parentNode) return null;
    host = document.createElement('div');
    host.id = 'hyt-fy-cat-view';
    host.hidden = true;
    anchor.parentNode.insertBefore(host, anchor);
    return host;
  }

  function setCatalogueView(on) {
    var page = cataloguePage();
    var host = ensureCatalogueHost();
    if (!host) return;
    CATALOG.on = on;
    var ids = page === 'courses'
      ? ['courses-results-count', 'courses-count-note', 'courses-results-grid', 'courses-pagination']
      : ['opp-results-count', 'opp-results-grid', 'opp-pagination'];
    ids.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      if (on) {
        if (el.getAttribute('data-fy-display') === null) {
          el.setAttribute('data-fy-display', el.style.display || '');
        }
        el.style.display = 'none';
      } else {
        el.style.display = el.getAttribute('data-fy-display') || '';
        el.removeAttribute('data-fy-display');
      }
    });
    host.hidden = !on;
    if (on) renderRecommendedView();
  }

  /**
   * Draw the "recommended for you" view over a catalogue page's own list.
   * @returns {void}
   */
  function renderRecommendedView() {
    var host = document.getElementById('hyt-fy-cat-view');
    if (!host || host.hidden) return;
    var page = cataloguePage();
    var kind = page === 'courses' ? 'course' : 'internship';
    var f = page === 'courses' ? courseFiltersFromPage() : oppFiltersFromPage();
    var pool = page === 'courses' ? courseListFor(f) : oppListFor(f);
    if (f.q && window.HYT_SEARCH && typeof window.HYT_SEARCH.searchAndRank === 'function') {
      pool = window.HYT_SEARCH.searchAndRank(pool, f.q);
    }

    var scored = [];
    pool.forEach(function (r) {
      var m = scoreFor(r, kind);
      if (m && m.recommended) scored.push(m);
    });
    scored.sort(function (a, b) { return b.sortKey - a.sortKey; });

    var total = scored.length;
    var size = 12;
    var pages = Math.max(1, Math.ceil(total / size));
    var pageNo = Math.min(CATALOG.state.page, pages);
    CATALOG.state.page = pageNo;
    var slice = scored.slice((pageNo - 1) * size, (pageNo - 1) * size + size);

    var note = total
      ? 'Recommended for you: ' + fmtN(total) + ' of the ' + fmtN(pool.length) +
        ' records your filters leave. Each card says why it fits, and what is still missing on its back.'
      : 'None of the ' + fmtN(pool.length) + ' records your filters leave fit this profile yet. ' +
        '<a href="student.html#for-you">Open My Courses</a> to see what does fit.';

    host.innerHTML =
      '<p class="hyt-fy-note" id="hyt-fy-cat-count">' + note + '</p>' +
      (slice.length
        ? '<div class="hyt-unified-grid" id="hyt-fy-cat-grid">' + slice.map(function (m) {
            return window.HYT_CARDS.renderUnifiedCard(m.record, kind, { inPages: true });
          }).join('') + '</div>'
        : '') +
      '<div class="hyt-fy-pager" id="hyt-fy-cat-pager"></div>';

    if (slice.length) {
      if (window.HYT_CARDS && typeof window.HYT_CARDS.startLiveTimers === 'function') {
        window.HYT_CARDS.startLiveTimers();
      }
      decorateAll(host);
    }
    renderPager('cat', document.getElementById('hyt-fy-cat-pager'), total, pageNo, size);
  }

  function mountCatalogue() {
    var page = cataloguePage();
    if (!page) return;
    if (!currentUserId()) return;                     // a signed-out visitor gets no personal surface
    /* The faculty and the saved courses count as something to recommend from, so the toggle is
       offered on those accounts too - the same question the tabs ask, asked the same way. */
    var early = context();
    if (!early || early.empty) return;                // nothing to recommend from

    if (page === 'jobs') {
      // the jobs listing builds its own cards; the marks come from decorateAll
      decorateAll(document);
      return;
    }

    var toolbar = document.querySelector('.hyt-filter-toolbar');
    if (!toolbar || document.getElementById('hyt-fy-toggle')) return;

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'hyt-fy-toggle';
    btn.className = 'hyt-fy-toggle';
    btn.setAttribute('aria-pressed', 'false');
    btn.innerHTML = '<span class="hyt-fy-toggle-dot" aria-hidden="true"></span>Recommended for me';
    toolbar.appendChild(btn);

    btn.addEventListener('click', function () {
      var on = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      CATALOG.state.page = 1;
      setCatalogueView(on);
    });

    // the recommended view follows the page's own controls, so narrowing the search narrows both
    toolbar.querySelectorAll('select, input').forEach(function (el) {
      el.addEventListener('change', function () {
        if (!CATALOG.on) return;
        CATALOG.state.page = 1;
        renderRecommendedView();
      });
      el.addEventListener('input', debounce(function () {
        if (!CATALOG.on) return;
        CATALOG.state.page = 1;
        renderRecommendedView();
      }, 220));
    });

    var search = document.getElementById('hyt-topbar-search-input');
    if (search) {
      search.addEventListener('input', debounce(function () {
        if (!CATALOG.on) return;
        CATALOG.state.page = 1;
        renderRecommendedView();
      }, 220));
    }

    document.addEventListener('click', function (e) {
      var pageBtn = e.target.closest('[data-fy-page-tab="cat"]');
      if (!pageBtn) return;
      CATALOG.state.page = parseInt(pageBtn.getAttribute('data-fy-page'), 10) || 1;
      renderRecommendedView();
    });
  }

  /* ── boot ─────────────────────────────────────────────────────────────── */
  /* What the section says while the catalog is still being read, and what it says if that read
     fails. Either way it says something: an empty box under a heading reads as broken. */
  function sectionNote(host, line) {
    if (!host) return;
    host.innerHTML = '<div class="hyt-fy-box"><div class="hyt-fy-profile-head"><div>' +
      '<span class="hyt-fy-eyebrow">For you</span><h2 class="hyt-fy-h2">What fits you</h2>' +
      '<p class="hyt-fy-sub">' + esc(line) + '</p></div></div></div>';
  }

  /* Signed out, the dock still offers this section, so it has to say why it is not showing
     anything. An empty box under a heading reads as broken; a box that says the feed needs an
     account, and what it will show once there is one, is the truth. The button opens the same
     sign-in card the other pages open, in the overlay, so the visitor never leaves the page
     they were on; a page without the overlay falls back to auth.html itself. */
  function signedOutNote(host) {
    if (!host) return;
    host.innerHTML =
      '<div class="hyt-fy-box"><div class="hyt-fy-profile-head"><div>' +
        '<span class="hyt-fy-eyebrow">For you</span>' +
        '<h2 class="hyt-fy-h2">What fits you</h2>' +
        '<p class="hyt-fy-sub">This feed is built from your own profile: your track, your city and the ' +
          'role you are aiming at, matched against the catalog. It needs an account.</p>' +
        '<p class="hyt-fy-sub">Sign in and this section lists the courses, internships and jobs that fit ' +
          'you, and why each one matched.</p>' +
        '<button type="button" class="btn btn-primary" data-fy-signin>Sign in</button>' +
      '</div></div></div>';

    var button = host.querySelector('[data-fy-signin]');
    if (!button) return;
    button.addEventListener('click', function () {
      // auth.html is a sibling of this page: the section only exists on the student page
      var target = 'auth.html';
      // the overlay carries the ?api= base over by itself (js/auth-overlay.js); a page without
      // it navigates through HYT_NAV, which is the only sanctioned way to keep that base
      if (window.HYT_AUTH_OVERLAY && typeof window.HYT_AUTH_OVERLAY.open === 'function') {
        window.HYT_AUTH_OVERLAY.open(target, button);
        return;
      }
      if (window.HYT_NAV && typeof window.HYT_NAV.go === 'function') window.HYT_NAV.go(target);
    });
  }

  function boot() {
    var host = document.querySelector('[data-ws-section="for-you"]');
    var signedIn = Boolean(currentUserId());
    // signed out, and not on the student page: there is no personal surface to build
    if (!host && !signedIn) return;
    // already built for the account in hand
    if (host && signedIn && S.mounted) return;

    window.__hytForYouBooted = true;
    // signed out with the section on the page: say what it is and what it needs, then keep going
    // so the rest of the page's cards are still wired
    if (host && !signedIn) signedOutNote(host);
    if (host && signedIn) sectionNote(host, 'Loading the catalog to match it against your profile…');

    loadData().then(hydrateFromServer).then(function () {
      buildVocab();
      if (host && signedIn) mountStudent();
      if (S.wired) return;
      S.wired = true;
      watchCards();
      decorateAll(document);
      mountCatalogue();
    }).catch(function (err) {
      if (host && signedIn && !S.mounted) {
        sectionNote(host, 'This could not be built: ' + ((err && err.message) ? err.message : 'the catalog did not load') +
          '. Reload the page to try again.');
      }
      if (window.console && typeof console.warn === 'function') {
        console.warn('[for-you] could not build the section: ' + ((err && err.message) || err));
      }
    });
  }

  /* The CV check's answer, written into the profile the cards are scored against.
   *
   * Before this, a student could upload a CV and watch the cards beside it stay exactly as they
   * were: the check scored its own ten postings and threw the answer away, and the recommended
   * grid went on comparing records with whatever skills the profile held. The skills the check
   * found are in the same vocabulary the cards compare with, so they belong in the profile, and
   * the gaps it named travel with them so the panel can report what the check found without a
   * second read.
   *
   * Nothing of the CV's text is kept: the check sends text and receives skills, and only the
   * skills and the gap rows are written. */
  /**
   * One gap the CV check named, and the course it says teaches it.
   * @typedef {Object} CvGap
   * @property {string} [skill]
   * @property {number} [wantedByPostings]
   * @property {{title?: string, url?: string, provider?: string}|null} [course]
   * @property {string} [note]
   */

  /**
   * The CV check's answer, as this page reads it.
   * @typedef {Object} CvCheckAnswer
   * @property {string[]} skills the skills it found in the file
   * @property {CvGap[]} [gaps] what the postings want that the CV does not show
   * @property {{languages?: string[]}} [profile] what the check read as the reader's own facts
   * @property {number} [atsScore]
   * @property {string} [atsScoreBasis]
   * @property {unknown[]} [matches] the postings it matched, counted and never read
   */

  /**
   * What merging a check's answer into the profile did.
   * @typedef {Object} CvCheckResult
   * @property {string[]} added the skills the profile did not have
   * @property {number} skills how many skills the profile has now
   * @property {number} gaps how many gaps the check named
   */

  /**
   * Merge a CV check's answer into the profile: its skills, its languages, and the check itself.
   * @param {CvCheckAnswer|null} data the check's answer; anything without a skills list is ignored
   * @param {string} [fileName] the name of the file that was checked
   * @returns {CvCheckResult|null} what changed, or null when the answer had no skills list
   */
  function cvFromCheck(data, fileName) {
    if (!data || !Array.isArray(data.skills)) return null;
    var p = readProfile();
    var merged = p.skills.slice();
    var known = {};
    merged.forEach(function (s) { known[String(s).toLowerCase()] = true; });
    var added = [];
    data.skills.forEach(function (raw) {
      var name = String(raw || '').trim();
      if (!name || known[name.toLowerCase()]) return;
      merged.push(name);
      known[name.toLowerCase()] = true;
      added.push(name);
    });
    var gaps = (Array.isArray(data.gaps) ? data.gaps : []).map(function (g) {
      return {
        skill: String(g.skill || ''),
        wantedByPostings: Number(g.wantedByPostings) || 0,
        course: g.course
          ? { title: String(g.course.title || ''), url: String(g.course.url || ''), provider: String(g.course.provider || '') }
          : null,
        note: String(g.note || '')
      };
    });
    /* A CV that states the reader's languages declares them, and that declaration is what the
       constraint reads. A CV with no languages section declares nothing and leaves whatever the
       reader set by hand. */
    var declared = (data.profile && Array.isArray(data.profile.languages)) ? data.profile.languages : [];
    writeProfile({
      skills: merged,
      languages: declared.length ? declared : readProfile().languages,
      cv: {
        fileName: String(fileName || ''),
        fromCheck: true,
        at: new Date().toISOString(),
        found: data.skills.slice(0, 40),
        skillCount: data.skills.length,
        gaps: gaps,
        atsScore: (data.atsScore === undefined ? null : data.atsScore),
        atsScoreBasis: String(data.atsScoreBasis || ''),
        postings: Array.isArray(data.matches) ? data.matches.length : 0
      }
    });
    afterProfileChange();
    return { added: added, skills: merged.length, gaps: gaps.length };
  }

  /* The catalogue arrives after the first paint on a cold load, and the panel and the radar are
     drawn from it: without this the panel kept the frame it was first drawn with - "Any level (0)"
     beside a profile the page had not read yet - and only a press on a filter redrew it. */
  document.addEventListener('hyt:catalogUpdated', function () {
    if (!DATA.loaded) return;
    if (!S.tab || S.tab === 'profile') return;
    try { renderTab(S.tab); } catch (e) { console.error('for-you redraw:', e); }
  });

  /* The panel is built once per account, and it is drawn from the profile in this browser at that
     moment. A profile written somewhere else - another tab, the CV check in a second window - left
     it drawn from the old one, so a reader who then went to For you saw the panel from before their
     edit: a radar with no shape on it beside a role they had already named. This notices the move
     when the section is the one being opened and redraws it, which costs one string compare when
     nothing changed. */
  function redrawIfProfileMoved() {
    if (!DATA.loaded || !S.mounted) return;
    var p = readProfile();
    var stamp = (p && p.updatedAt) || '';
    if (stamp === S.drawnProfileStamp) return;
    if (!S.tab || S.tab === 'profile') return;
    try { renderTab(S.tab); } catch (e) { console.error('for-you redraw:', e); }
  }
  window.addEventListener('hashchange', function () {
    if (String(window.location.hash || '').indexOf('for-you') < 0) return;
    redrawIfProfileMoved();
  });

  window.HYT_FOR_YOU = {
    version: '1.2.0',
    profile: readProfile,
    saveProfile: writeProfile,
    /* The account's copy, for a caller that wants the round trip to finish before it draws. */
    syncFromAccount: hydrateFromServer,
    clearProfile: clearProfile,
    context: context,
    /* A context built from this profile plus what the caller knows: {faculty, tracks}. Not
       cached, because it is built for one call from state the profile does not hold. */
    /**
     * A context built from this profile plus what the caller knows that it does not.
     * @param {{faculty?: string, faculties?: string[], tracks?: string[]}|null} [extra] the
     *   account's faculty, faculties and tracks, when the page holds them
     * @returns {ForYouContext} what the matcher reads
     */
    contextFor: function (extra) { return buildContext(readProfile(), extra); },
    /* The CV check's skills and gaps, written where the cards are scored from. */
    cvFromCheck: cvFromCheck,
    catalogueFaculty: catalogueFaculty,
    /* How many records in the catalogue list a skill. A caller that prints a reason can say which
       of two matched skills is the rarer one instead of printing the same sentence on every card. */
    skillFrequency: skillFrequency,
    /**
     * One record scored against the profile, with the cached context when the caller has none.
     * @param {ForYouRecord|null} record the row as the page loaded it
     * @param {'course'|'internship'|'job'} kind which catalogue it came from
     * @param {ForYouContext} [ctx] the context, when the caller already holds one
     * @returns {ForYouScore} the score, and the sentences a card may print about it
     */
    scoreRecord: function (record, kind, ctx) { return scoreRecord(record, kind, ctx || context()); },
    /* The list and the order a tab draws, so a test can hold the ranking without a browser's grid. */
    /**
     * Every record in a list that fits, best first, with the cached context when the caller has none.
     * @param {ForYouRecord[]} records the rows the tab loaded; an empty list when left out
     * @param {'course'|'internship'|'job'} kind which catalogue they came from
     * @param {ForYouContext} [ctx] the context, when the caller already holds one
     * @returns {ForYouScore[]} the records that fit
     */
    scoreList: function (records, kind, ctx) { return scoreList(records || [], kind, ctx || context()); },
    /* The list a tab draws, through the same path the page uses - which is also the path that
       records the render, so a test can hold "a rendered list carries its profile" without a DOM. */
    /**
     * The records one tab would list for this profile.
     * @param {string} [tab] the tab; the postings tab when left out
     * @returns {ForYouScore[]} the records that fit, best first
     */
    /**
     * The records one tab would list for this profile.
     * @param {string} [tab] the tab; the postings tab when left out
     * @returns {ForYouScore[]} the records that fit, best first
     */
    renderedList: function (tab) { return scoredPool(tab || 'jobs'); },
    decorateAll: decorateAll,
    refresh: repaintMarks,
    /* The radar's arithmetic, the track it picks and the sentence it draws, so a test can hold
       them against the shipped catalogue without a browser's grid. */
    radar: {
      tracks: radarTracks,
      pick: radarPickTrack,
      shape: radarShape,
      thin: radarThinSentence,
      card: radarCard
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
  // the guard resolves the session after this file boots on a slow answer: build the section then
  document.addEventListener('hyt:session-ready', function () { boot(); });

})(window, document);
