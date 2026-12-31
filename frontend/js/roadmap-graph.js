/* HuntYourTrack · roadmap canvas
   The roadmap is a node canvas the user owns: drag a box anywhere, drag from a
   box's dot onto another box to draw a directed arrow, click an arrow to remove
   it, pan and zoom the surface, and Reset layout puts the boxes back where the
   default arrangement puts them. Boxes, positions, arrows and notes are kept per
   user and per track: the API when it answers, localStorage otherwise.
   Vanilla JS, no build step, no dependency. */
(function () {
/* data lives beside the page tree: pages/*.html sit one level down, root pages do not */
var HYT_DATA_BASE = (function () { return /\/pages\//.test(location.pathname) ? '../data/' : 'data/'; })();
  'use strict';

  var LEGACY_KEY = 'hyt_roadmap_v1';
  var KEY_PREFIX = 'hyt_roadmap_v2';
  var API_PATH = '/roadmap';
  var NS = 'http://www.w3.org/2000/svg';
  var MIN_K = 0.35, MAX_K = 2.2, NODE_W = 232;
  // desktop boxes are wider so a step's sub-line reads in full at 1:1
  function syncNodeW() { NODE_W = window.innerWidth > 720 ? 360 : 288; }
  var COLORS = ['var(--viz-1)', 'var(--viz-3)', 'var(--brand-500)', 'var(--viz-4)', 'var(--viz-5)', 'var(--viz-2)', 'var(--viz-3)', 'var(--danger-600)'];
  var CURRENT_COLOR = 'var(--success-600)';

  var CATALOG = [];
  /* The track menu's other source. The page builds its tracks out of the course catalogue, which is
     a static file; a stack that serves the courses from its API and not as that file left the menu
     with nothing in it, so no track could be chosen and a roadmap could not be created at all. The
     API answers /tracks from its own tables, and this is that answer. */
  var API_TRACKS = null;
  var apiTracksAsked = false;

  /* The box the reader clicked, if any. Not part of the plan: it is a view of the board, it is
     never saved, and it is cleared by clicking the canvas again. */
  var focusId = '';
  var CATALOG_INDEX = null;
  var LADDERS = null;
  /* achievements with evidence, read from js/achievements.js at boot and on every change */
  var ACH = [];
  var layerCountCache = {};
  var openSteps = {};
  var openRail = null;
  /* set once the person opens a document, so a read already on the wire cannot adopt over it */
  var personPickedProject = false;
  var state = blank();
  /* Whose plan is in `state`. A page outlives the session it was opened with: signing out
     navigates away, but the unload handler still runs, and it used to write the plan it had loaded
     for the account into whatever key was current at that moment - after sign-out, the guest key.
     The plan a person built while signed in is not the next visitor's plan, so a save from a page
     whose account is no longer the current one is not written at all. */
  var stateOwner = null;
  var el = {};
  var nodeEls = {};
  /* the notes on the canvas, by id: a note is not a box and is not in nodeEls */
  var noteNodes = {};
  /* one path per saved stroke, keyed by its id, so a render updates the ink instead of rebuilding it */
  var strokeEls = {};
  var drawNoteArmed = false, noteDraw = null;
  var nodeHtmlCache = {};
  var edgeEls = {};
  var markerIds = {};
  var undoStack = [];
  var redoStack = [];
  /* the two canvas tools that stay armed until they are told to stop */
  var eraseArmed = false, cutArmed = false, textArmed = false, shapeArmed = '';
  /* The pen: the sheet's own choice of shape, size and colour, used for the next shape it places and
     for nothing else. The toolbar's shape buttons keep placing their plain default - the pen adds a
     way to say what the shape is before it goes down, it does not change what those buttons do. */
  /* Ink: the pen draws freehand, so a stroke in progress is the pointer id, the points so far in
     board coordinates, and the path being drawn live. Nothing is committed to the plan until the
     hand comes up, so a stroke is one undo step and one save, not one per point. */
  var inkArmed = false, inkStroke = null;
  var INK_MIN_STEP = 2;
  var connectFrom = null;
  /* ── one answer, one rule ─────────────────────────────────────────────────────
     A read is requested, the person works, the answer lands. Every local write bumps this number,
     and every read carries the number it was requested at; an answer older than the last write is
     never put in place of the live plan. Seven sites used to do "state = incoming" with nothing
     asked in between, and each decided for itself what "later" meant. */
  var planRevision = 0;
  /* HOW MANY TIMES THE PERSON HAS LEFT A PLAN. planRevision moves on any write, so it cannot answer
     "has the person left since this write went out"; this moves only on a leave, which is exactly
     the question a save's answer has to ask before it adopts an id. */
  var leaveRevision = 0;
  /* THE PERSON'S OWN WRITES, COUNTED APART FROM THE PAGE'S.
   *
   * planRevision answers "has anything changed since this read was asked", and any write bumps it -
   * a fit, a ladder, a seed, the person's own box. That is right for a read, which must not land on
   * top of work. It is wrong for a press: a press is the person's, and the page's own bookkeeping
   * finishing a moment later is not the person writing. Measured on 2026-12-26 in a full run of the
   * suite: pressing a roadmap in the picker while the boot's own save was still to land left the
   * answer to that press dropped (asked at revision 0, answered at 1) and the page stayed on the
   * plan it had been on, for good - the strip said one plan and the canvas showed another. The
   * press's answer is compared against this counter instead, so only the person's own work outranks
   * the person's own press. */
  var personRevision = 0;
  function revisionNow() { return planRevision; }
  function personRevisionNow() { return personRevision; }
  /* Answers whether the answer was adopted. A stale one is dropped and the caller re-reads or keeps
     what the person wrote - the plan on the board is the newer of the two by construction. */
  function adoptAnswer(incoming, askedAt, site, counter) {
    if (!incoming) return false;
    var now = counter === 'person' ? personRevision : planRevision;
    if (askedAt !== undefined && askedAt !== now) {
      try {
        window.dispatchEvent(new CustomEvent('hyt:roadmap-answer-dropped', { detail: { site: site || '', askedAt: askedAt, revision: now, counter: counter || 'plan' } }));
      } catch (e) { /* old browser */ }
      return false;
    }
    noteAdopt(site || 'adoptAnswer', incoming.projectId, state.projectId);
    state = incoming;
    return true;
  }

  /* WHICH PATH PUT A PROJECT ID ON THE PAGE, WHEN A PRESS AND THE PAGE DISAGREE ABOUT WHICH PLAN IS
     OPEN. Two cases in tests/roadmap-project-files.spec.ts report that disagreement in opposite
     directions - the leave case leaves an id behind after the press, the press case opens a newer
     project than the chip that was pressed - and neither reproduces on demand: the ids in a log say
     what the page ended on, never which write or read put it there. So with window.__HYT_ADOPT_LOG
     set before the page loads - a flag no page sets, only a spec - every adoption of a project id is
     recorded with the path that made it, the id adopted, the id the page held before, the leave
     revision and the moment. Nothing is recorded, and nothing is exposed, when the flag is absent.
     Every name in here is this file's own: state and leaveRevision are the module's, declared above,
     and the callers pass their own locals rather than reaching into another function's. */
  var adoptLog = [];
  function noteAdopt(path, adopted, from) {
    if (!window.__HYT_ADOPT_LOG) return;
    try {
      adoptLog.push({ t: Date.now(), path: String(path || ''), adopted: String(adopted == null ? '' : adopted),
        from: String(from == null ? '' : from), leave: leaveRevision, held: String(state.projectId || '') });
      if (adoptLog.length > 60) adoptLog.shift();
      window.__HYT_ADOPT_LOG_ENTRIES = adoptLog;
    } catch (e) { /* a diagnostic must never break the page */ }
  }
  /* the saved course being dragged right now, if any: what lets the page take a drop the board
     cannot see */
  var dragCourseId = '';
  var suppressClick = false;
  var pan = null;
  var drag = null;
  /**
   * The arrow being drawn from one box to another while the pointer is down.
   *
   * `anchor` is set in beginLink right after the record is built, and every reader is an event
   * handler that cannot run before that tick ends - so a drag always has its anchor by the time
   * anything reads it. It is part of the shape rather than an afterthought because the two reads
   * that draw the temporary line need it, and the type that omitted it was the type that was wrong.
   * @typedef {Object} LinkDrag
   * @property {string} from the box the arrow leaves
   * @property {number} id the pointer drawing it
   * @property {number} sx where the pointer went down
   * @property {number} sy where the pointer went down
   * @property {boolean} moved whether it has moved far enough to count as a drag
   * @property {Element} temp the line drawn while it moves
   * @property {string|null} target the box it is over, if any
   * @property {{x: number, y: number}} anchor the point on the box it leaves from
   */
  /** @type {LinkDrag|null} */
  var link = null;
  var pendingDraw = {};
  var pointers = {};
  var pinch = null;
  var apiTimer = null;
  var remote = 'local';   // 'local' | 'server'
  /* Where the plan on the canvas came from: 'account' (the row this page read),
     'browser' (this browser's own copy, kept because it is newer), 'empty' (the account
     holds nothing for this track, so the ladder is the honest empty state), 'unread' (the
     account could not be read, so the ladder is drawn but is not claimed to be a plan). */
  var planSource = 'browser';
  /* true from the first line of the page until it has finished opening: see apiPush */
  var opening = true;
  /* the track a ?track= link asked for, held until the plan read answers */
  var linkSeedTrack = '';
  /* A change made while the gate is closed is held, not dropped: the person's box is written the
     moment the page has finished opening, without waiting for a next change that may never come. */
  var heldPush = false;
  /* Every write this page makes, newest last, so a failure can say which one made a second plan
     instead of only that two exist. Measured 26 December: the create flow came back with "Python
     path" beside "My first roadmap" and nothing on the page said which write created the second.
     A write that carries no projectId while the page already has a row creates one; this records
     what each carried, for whom, and how much it held. */
  var writeLog = [];
  try { window.HYT_ROADMAP_WRITES = writeLog; } catch (e) { /* no window, no log */ }
  function noteWrite(carried, why) {
    try {
      writeLog.push({ at: Date.now(), projectId: carried || null, name: String(state.folderName || ''), boxes: (state.ids || []).length, why: why });
      if (writeLog.length > 20) writeLog.shift();
    } catch (e) { /* a log that cannot be written is not a reason to fail a save */ }
  }
  /* the timer that opens the gate if the read it waits on never answers: see apiPush */
  /** @type {ReturnType<typeof setTimeout>|number} */
  var holdTimer = 0;
  /* A change that arrived while the gate was closed, so the seed marker must not adopt it and the
     write is owed the moment the gate opens. */
  var changedWhileOpening = false;
  /* A write owed while the plan read is still out. The gate stays closed until the answer, so a
     page that has not yet been told what the account holds cannot write over it. */
  var deferredGate = false;
  var lastReadDoc = null;
  function settleGate(remoteDoc) {
    if (!deferredGate) return;
    deferredGate = false;
    var holds = !!(remoteDoc && ((Array.isArray(remoteDoc.ids) && remoteDoc.ids.length)
      || (Array.isArray(remoteDoc.cards) && remoteDoc.cards.length)));
    /* A HELD CHANGE IS NOT DISCARDED WHEN IT IS ABOUT THE PLAN THIS READ ANSWERED FOR. The gate is
       there so a page that has not been told what the account holds cannot write over it, and that
       is still true for a read that came back with somebody else's boxes. It is not true for a row
       this page wrote a moment ago: there the state on screen IS that row, and a change held while
       the read was out is newer than the read. Measured on the rename case under load: choose a
       track, name the plan, press Create - the name was held by the gate, the read answered with
       the row the track had just created, and this line threw the name away; the page said
       "Created ..." and the account kept "My first roadmap". */
    var sameProject = !!(remoteDoc && state.projectId
      && String(remoteDoc.projectId || '') === String(state.projectId));
    if (holds && !sameProject) { opening = false; heldPush = false; return; }
    openGate();
  }
  function openGate() {
    opening = false;
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; }
    /* The gate is a queue, not a flag. One flush was enough while the only thing held was a change
       already in the state, but a change can also arrive between the flush and the end of the
       opening, and a flag consumed once leaves that change held for ever: measured, a box added
       with no pause between the press and the typing produced no request at all. Every request made
       while the gate is closed sets heldPush again, and the flush runs until nothing is waiting. */
    var guard = 0;
    while (heldPush && guard < 3) { heldPush = false; apiPush(); guard += 1; }
  }
  /* true once the plan's own record has been read for this page: a plan that was loaded and is now
     empty is not the same thing as a plan that has not been loaded yet */
  var planLoaded = false;
  /* the Layers view's coordinates, computed from the bands on every render and never saved:
     a box in Layers has no position of its own, and the free canvas keeps the ones it has */
  var flowPos = {};
  var flowBox = null;

  /* What "Clear roadmap" takes off the board: everything the person put on it, and nothing that
     says which plan it is. Read off blank() rather than written out here, because the hand-list this
     replaces had already lost the shapes, the frames and the ink - a plan that said it was cleared
     still had drawings on it. */
  var KEPT_BY_CLEAR = { track: 1, layout: 1, view: 1, folderName: 1, projectId: 1, draft: 1, mine: 1, updatedAt: 1 };
  function clearBoardFields() {
    var base = blank();
    Object.keys(base).forEach(function (k) {
      if (KEPT_BY_CLEAR[k]) return;
      state[k] = base[k];
    });
  }

  /* "Empty" means nothing on the board at all: no boxes, no notes, no words, no drawings, no ink.
     It used to mean "no boxes", and two definitions of empty in one page is how a plan holding only
     a drawing came to have an eraser nobody could press and a Clear button that could not be
     clicked. Every reader asks this one function - the page's own empty state, the tools row, and
     the figures above the board. */
  function boardEmpty(plan) {
    var p = plan || state;
    if (!p) return true;
    return !((p.ids || []).length || (p.cards || []).length || (p.texts || []).length
      || (p.shapes || []).length || (p.frames || []).length || (p.strokes || []).length);
  }

  function blank() {
    return {
      ids: [], track: '', layout: 'canvas', pos: {}, notes: {}, custom: {}, cardText: {}, proofMedia: Object.create(null),
      /* notes are boxes the person wrote on the canvas: text, where it sits, how big it is.
         They are not plan boxes - no course, no number, no layer - so they live apart from ids. */
      cards: [],
      /* text objects: the person's own words placed on the board, with where they sit and how wide
         they are. Saved with the plan like a note, and not a plan box: no course, no number. */
      texts: [],
      /* shapes the person drew: plain geometry with its own paint, and frames that hold boxes.
         Neither is a plan box - no course, no number, no layer. */
      shapes: [], frames: [],
      /* ink the pen drew: points in board coordinates, a width and a paint. Not a shape and not a
         step - no kind, no box, no layer - so it lives beside the shapes the way the notes do. */
      strokes: [],
      /* done is the student's own record that a box is finished, with the day they said so.
         placed is the layer a student put a searched-for course in: the catalogue carries no
         layer for a course, so putting one somewhere is a decision, and it is kept as one. */
      done: {}, placed: {},
      /* Set when the person pressed something that wrote a ladder into the plan. The page draws
         a ladder for a track on its own, and that derived write is not pushed to the account;
         a ladder the person asked for is their work and is. Without this flag a press on "Put
         all 15 steps on my plan" looked exactly like the page's own seed and never reached the
         account at all. */
      mine: false,
      /* A step carries its own five things, and these are three of them: the one date it is due,
         the proof that it is finished (a link the person gives), and the sub-steps that break it
         in two without a new layer. The note is `notes` and the done toggle is `done`; they were
         here first. */
      due: {}, proof: {}, subs: {},
      /* nums is a box's own number, given once and kept; seq is the last number handed out,
         so a number is never reused for a different box */
      nums: {}, seq: 0, showNums: true,
      layers: 1, edges: [], view: { x: 28, y: 18, k: 1 }, updatedAt: 0,
      /* Which project on the account this plan is. '' means this plan is not in Projects yet: it
         is a draft this browser holds (see startProject) or a visitor's own canvas. */
      projectId: '',
      /* A draft is a project he named in this page and has not saved. It is a flag rather than
         "has a name and no id", because a plan imported from a file carries a name too - and an
         imported plan is his work, which must reach the account the way any other edit does. */
      draft: false
    };
  }

  /* ── storage: one record per user, per track ─────────────────────────────── */

  function userKey() {
    var raw = null;
    try {
      raw = window.sessionStorage.getItem('hyt_session_user')
        || window.localStorage.getItem('hyt_session_user')
        || window.localStorage.getItem('hyt_mock_user')
        || window.localStorage.getItem('hyt_user');
    } catch (e) { raw = null; }
    if (!raw) return 'guest';
    var id = raw;
    try {
      var u = JSON.parse(raw);
      if (u && typeof u === 'object') id = u.id || u.userId || u.email || u.username || 'guest';
      else if (typeof u === 'string') id = u;
    } catch (e) { /* plain string id */ }
    return String(id || 'guest').replace(/[^A-Za-z0-9._@-]/g, '_').slice(0, 80) || 'guest';
  }

  /* The track the student chose in the onboarding wizard, if the session carries one. The wizard's
     answers are shaped onto the signed-in user as user.onboarding = { path, careerTrack, skills }
     (backend/lib/shapes.js), and auth.js keeps that user in this browser, so reading it costs no
     request. '' means "no answer", which the caller must treat as no track rather than as a
     default: a guessed family is worse than an empty canvas. */
  function accountOnboardingTrack() {
    var raw = null;
    try {
      raw = window.sessionStorage.getItem('hyt_session_user')
        || window.localStorage.getItem('hyt_session_user')
        || window.localStorage.getItem('hyt_mock_user')
        || window.localStorage.getItem('hyt_user');
    } catch (e) { return ''; }
    if (!raw) return '';
    try {
      var u = JSON.parse(raw);
      /* careerTrack is the account's own column, written by the wizard, by an enrolment and by a
         CV check; onboarding.careerTrack is the wizard's answer alone. The first is what the CV
         page writes, so it is the one that answers when the wizard was never used. */
      if (u && u.careerTrack) return String(u.careerTrack).trim();
      var o = u && u.onboarding;
      return o && o.careerTrack ? String(o.careerTrack).trim() : '';
    } catch (e) { return ''; }
  }

  function storeKey(track) {
    return KEY_PREFIX + '::' + userKey() + '::' + (track || 'all');
  }

  /* Which track the person is on, remembered per account. The plan is stored per track, so
     without this every page load opened the catalogue's first track: a plan drawn on any other
     track was gone after a reload, and the dashboard's Roadmap section and pages/roadmap.html
     read like two different roadmaps. Both surfaces mount this same file, so one memory of the
     track is what keeps them on the same saved plan. */
  function trackMemoryKey() { return 'hyt_roadmap_track::' + userKey(); }

  function rememberedTrack() {
    var t = '';
    try { t = window.localStorage.getItem(trackMemoryKey()) || ''; } catch (e) { t = ''; }
    /* Trust it only while this account still holds a plan under that track, so a cleared or
       renamed track falls back to the catalogue's first track instead of opening empty. */
    return t && readJson(storeKey(t)) ? t : '';
  }

  function rememberTrack(track) {
    try { if (track) window.localStorage.setItem(trackMemoryKey(), track); } catch (e) { /* no store */ }
  }

  /* Where a roadmap built with nobody signed in lives. Once there is a session the page reads the
     account's key instead, so that record is never looked at again unless something adopts it. */
  function guestKey(track) {
    return KEY_PREFIX + '::guest::' + (track || 'all');
  }

  function readJson(key) {
    try {
      var raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function load(track, projectId) {
    var next = blank();
    var stored = readJson(storeKey(track));
    if (!stored && !track) stored = readJson(LEGACY_KEY);
    if (!stored && track) {
      var legacy = readJson(LEGACY_KEY);
      if (legacy && (!legacy.track || legacy.track === track)) stored = legacy;
    }
    /* A track can hold several projects now, and this browser keeps one copy per track: a copy
       recorded for another project on the same track is not this one's, so it is not read as if
       it were. Only when the caller says which project it wants - the browser copy is the plan's
       own fallback when the account cannot be read, and a fallback that hands over somebody
       else's plan is worse than none. */
    if (stored && projectId && stored.projectId
        && String(stored.projectId) !== String(projectId)) stored = null;
    /* The person's pick outranks a read that was already in flight. The page's own boot read names
       no project and waits on the catalogue, so on a fast press it landed after the roadmap had been
       opened and put back the browser copy for the track - the plan the page starts on, not the
       roadmap the person had just chosen. Same rule as the picker: a press is not undone by a read. */
    if (personPickedProject && state.projectId && !projectId) return state;
    state = adopt(stored, next);
    planLoaded = true;
    stateOwner = userKey();
    rememberRecordedWidth(state);
    if (!state.track) state.track = track || '';
    return state;
  }

  function adopt(raw, base) {
    var s = base || blank();
    if (!raw || typeof raw !== 'object') return s;
    s.ids = Array.isArray(raw.ids) ? raw.ids.filter(function (x) { return typeof x === 'string' && x; }) : [];
    s.pos = (raw.pos && typeof raw.pos === 'object') ? raw.pos : {};
    s.notes = (raw.notes && typeof raw.notes === 'object') ? raw.notes : {};
    s.cardText = {};
    if (raw.cardText && typeof raw.cardText === 'object') s.ids.forEach(function (id) {
      var value = Object.prototype.hasOwnProperty.call(raw.cardText, id) && raw.cardText[id];
      if (!value || typeof value !== 'object' || typeof value.title !== 'string' || !value.title.trim()) return;
      s.cardText[id] = { title: value.title.trim().slice(0, 90), blurb: String(value.blurb || '').slice(0, 600) };
    });
    s.proofMedia = pictureMap(raw, s.ids);
    s.custom = (raw.custom && typeof raw.custom === 'object') ? raw.custom : {};
    /* an own box is a title and the words the student typed, and both are theirs: they are
       kept as written, trimmed of nothing but length. */
    Object.keys(s.custom).forEach(function (id) {
      var c = s.custom[id];
      if (!c || typeof c !== 'object') { delete s.custom[id]; return; }
      s.custom[id] = {
        label: String(c.label || '').slice(0, 90),
        text: String(c.text || '').slice(0, 600),
        url: String(c.url || '').slice(0, 500),
        layer: Math.max(1, Math.min(24, Math.round(Number(c.layer) || 1)))
      };
    });
    s.done = {};
    if (raw.done && typeof raw.done === 'object') {
      Object.keys(raw.done).forEach(function (id) {
        var d = raw.done[id];
        if (!d || typeof d !== 'object') return;
        var at = String(d.at || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(at)) return;
        /* The course he named for the step travels with the mark. It was dropped here - the
           reader rebuilt every entry as { at, proof } - so a plan that carried it lost it on the
           next load and the award could never be made from the record. Kept as a bounded string:
           whether it is a course that step really lists is the server's check, not this one's. */
        var course = String(d.course || '').slice(0, 160);
        s.done[id] = course
          ? { at: at, proof: String(d.proof || '').slice(0, 500), course: course }
          : { at: at, proof: String(d.proof || '').slice(0, 500) };
      });
    }
    s.placed = {};
    if (raw.placed && typeof raw.placed === 'object') {
      Object.keys(raw.placed).forEach(function (id) {
        var n = Math.round(Number(raw.placed[id]));
        if (n > 0 && n <= 24) s.placed[id] = n;
      });
    }
    /* The date a step is due, the proof that it is done, and the sub-steps that break it in two.
       Each is normalised the way everything else the person typed is: an address that is not an
       address is not kept, a date that is not a date is not kept, and a sub-step with no words is
       not a sub-step. */
    s.due = {};
    if (raw.due && typeof raw.due === 'object') Object.keys(raw.due).forEach(function (id) {
      var d = String(raw.due[id] || '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) s.due[id] = d;
    });
    s.proof = {};
    if (raw.proof && typeof raw.proof === 'object') Object.keys(raw.proof).forEach(function (id) {
      var u = String(raw.proof[id] || '').trim().slice(0, 500);
      if (/^https?:\/\//i.test(u)) s.proof[id] = u;
    });
    s.subs = {};
    if (raw.subs && typeof raw.subs === 'object') Object.keys(raw.subs).forEach(function (id) {
      var list = Array.isArray(raw.subs[id]) ? raw.subs[id] : [];
      var kept = list.slice(0, 12).map(function (r) {
        return { t: String((r && r.t) || '').trim().slice(0, 120), d: (r && r.d) ? 1 : 0 };
      }).filter(function (r) { return !!r.t; });
      if (kept.length) s.subs[id] = kept;
    });
    s.nums = {};
    if (raw.nums && typeof raw.nums === 'object') {
      Object.keys(raw.nums).forEach(function (id) {
        var n = Number(raw.nums[id]);
        if (n > 0 && isFinite(n)) s.nums[id] = Math.round(n);
      });
    }
    s.mine = raw.mine === true;
    s.seq = Math.max(0, Math.round(Number(raw.seq) || 0));
    /* a plan saved before this setting existed has numbers on, which is what it was drawn with */
    s.showNums = raw.showNums !== false;
    s.layers = Math.max(1, Math.min(24, Number(raw.layers) || 1));
    /* Layers replaced the old vertical tree, which grouped boxes by course track and called
       that a tree. A plan saved as 'tree' opens in Layers: it is the same plan, drawn by
       layer instead of by track. */
    s.layout = raw.layout === 'tree' ? 'layers'
      : (['layers', 'chain', 'canvas'].indexOf(raw.layout) >= 0 ? raw.layout : 'canvas');
    s.track = typeof raw.track === 'string' ? raw.track : '';
    /* The name he gave this roadmap. It lives in the plan itself, so a folder is the plan and not
       a label kept somewhere else that could disagree with what the plan holds. */
    s.folderName = typeof raw.folderName === 'string' ? raw.folderName.slice(0, 80) : '';
    /* The project this plan belongs to. It is the row's id on the account, carried so a save
       lands on the project it came from rather than on whatever is newest for the track. */
    s.projectId = typeof raw.projectId === 'string' ? raw.projectId.slice(0, 40) : (raw.projectId ? String(raw.projectId).slice(0, 40) : '');
    s.draft = raw.draft === true;
    s.updatedAt = Number(raw.updatedAt) || 0;
    /* The marker that says this plan is the ladder the page drew, not the person's work. It was
       dropped here, so the guard that keeps a ladder from being written over an account's plan
       only worked until the next reload - and the second visit to the dashboard is exactly when
       it wrote custom: {} over a student's own boxes. */
    if (raw.seeded && typeof raw.seeded === 'object' && typeof raw.seeded.track === 'string') {
      s.seeded = {
        track: raw.seeded.track,
        ids: String(raw.seeded.ids || ''),
        edges: Number(raw.seeded.edges) || 0,
        pos: String(raw.seeded.pos || ''),
        done: String(raw.seeded.done || '')
      };
    }
    if (raw.view && isFinite(raw.view.k)) {
      /* w is the width the view was recorded at: without it a plan carried from a phone to a
         desktop cannot tell that its scale belongs to a different screen */
      s.view = { x: Number(raw.view.x) || 0, y: Number(raw.view.y) || 0, k: clampK(Number(raw.view.k) || 1) };
      if (Number(raw.view.w) > 0) s.view.w = Math.round(Number(raw.view.w));
    }
    s.cards = (Array.isArray(raw.cards) ? raw.cards : []).filter(function (n) {
      return n && typeof n.id === 'string' && n.id && isFinite(n.x) && isFinite(n.y);
    }).slice(0, 60).map(function (n) {
      return {
        id: n.id,
        x: Math.round(Number(n.x) || 0), y: Math.round(Number(n.y) || 0),
        w: Math.max(180, Math.min(900, Math.round(Number(n.w) || 260))),
        h: Math.max(100, Math.min(700, Math.round(Number(n.h) || 150))),
        text: String(n.text || '').slice(0, 2000)
      };
    });
    /* Shapes: plain geometry with its own paint. Every field is checked to its own range, and a
       shape that fails is dropped rather than repaired into something nobody drew. */
    /* line and arrow are read back like the closed shapes: they are drawn differently, but a board
       that kept them only until the next reload would be a board that loses work */
    var KINDS = { rect: 1, diamond: 1, ellipse: 1, line: 1, arrow: 1 };
    var HEADS = { none: 1, end: 1, both: 1 };
    var STYLES = { solid: 1, dashed: 1, dotted: 1 };
    s.shapes = (Array.isArray(raw.shapes) ? raw.shapes : []).filter(function (k) {
      return k && typeof k === 'object' && typeof k.id === 'string' && k.id && KINDS[k.kind]
        && isFinite(k.x) && isFinite(k.y) && isFinite(k.w) && isFinite(k.h) && k.w >= 8 && k.h >= 8;
    }).slice(0, 200).map(function (k) {
      return {
        id: String(k.id),
        kind: k.kind,
        x: Math.max(0, Math.round(Number(k.x) || 0)), y: Math.max(0, Math.round(Number(k.y) || 0)),
        w: Math.max(8, Math.min(4000, Math.round(Number(k.w) || 180))),
        h: Math.max(8, Math.min(4000, Math.round(Number(k.h) || 110))),
        stroke: isPaint(k.stroke) ? String(k.stroke) : 'var(--color-foreground)',
        bg: isPaint(k.bg) ? String(k.bg || 'transparent') : 'transparent',
        width: Math.max(1, Math.min(8, Math.round(Number(k.width) || 2))),
        style: STYLES[k.style] ? k.style : 'solid',
        edges: k.edges === 'sharp' ? 'sharp' : 'round',
        opacity: Math.max(10, Math.min(100, Math.round(Number(k.opacity) || 100))),
        /* which ends carry a head; an arrow that came back without one would be a line */
        head: HEADS[k.head] ? k.head : (k.kind === 'arrow' ? 'end' : 'none'),
        /* the step a drawing was drawn over, and where it sat relative to it: without these a
           reload would keep the picture and forget what it was about */
        bind: typeof k.bind === 'string' ? k.bind : '',
        ox: isFinite(k.ox) ? Math.round(Number(k.ox)) : 0,
        oy: isFinite(k.oy) ? Math.round(Number(k.oy)) : 0,
        /* a drawing the person has pinned: it still selects and still edits from the panel, it
           just cannot be moved by a stray drag */
        lock: k.lock === true
      };
    });
    /* Ink: what the pen drew. A stroke is points in board coordinates, the width of the nib and its
       paint - no kind, no box, no layer, because ink is not a step. A field that cannot be read is
       dropped rather than repaired into a line nobody drew, and the stroke COUNT is what is bounded,
       never a stroke's own length: a line that stops dead at a cap is a broken line on the board.
       What keeps a real stroke small is the pen's own sampler - a point is recorded only when the
       hand has moved, and the points that sit on a straight line between their neighbours are
       dropped - so the bound here is only a guard against a hostile or broken file. */
    s.strokes = (Array.isArray(raw.strokes) ? raw.strokes : []).filter(function (k) {
      return k && typeof k === 'object' && typeof k.id === 'string' && k.id
        && Array.isArray(k.points) && k.points.length > 1;
    }).slice(0, 400).map(function (k) {
      return {
        id: String(k.id),
        points: k.points.filter(function (p) {
          return Array.isArray(p) && p.length === 2 && isFinite(p[0]) && isFinite(p[1]);
        }).slice(0, 10000).map(function (p) {
          return [Math.max(0, Math.round(Number(p[0]))), Math.max(0, Math.round(Number(p[1])))];
        }),
        width: Math.max(0.5, Math.min(40, Number(k.width) || 2.5)),
        nib: PEN_NIBS[k.nib] ? k.nib : 'pen',
        stroke: isPaint(k.stroke) ? String(k.stroke) : 'var(--color-foreground)'
      };
    }).filter(function (k) { return k.points.length > 1; });
    /* Text on the board: the words as written, where they sit and how wide they were placed.
       Kept in the same record as everything else, so a reload puts them back where they were. */
    s.texts = (Array.isArray(raw.texts) ? raw.texts : []).filter(function (t) {
      /* a text with no words in it is nothing anyone can see or find again: it is not read back,
         so a save that caught one mid-edit can never leave an invisible object on the board */
      return t && typeof t === 'object' && typeof t.id === 'string' && t.id && isFinite(t.x) && isFinite(t.y)
        && String(t.text || '').trim();
    }).slice(0, 80).map(function (t) {
      return {
        id: String(t.id),
        x: Math.max(0, Math.round(Number(t.x) || 0)), y: Math.max(0, Math.round(Number(t.y) || 0)),
        w: Math.max(120, Math.min(600, Math.round(Number(t.w) || 240))),
        text: String(t.text || '').slice(0, 2000)
      };
    });
    var seen = {};
    s.edges = (Array.isArray(raw.edges) ? raw.edges : []).filter(function (e) {
      if (!e || typeof e.from !== 'string' || typeof e.to !== 'string') return false;
      if (e.from === e.to) return false;
      if (s.ids.indexOf(e.from) < 0 || s.ids.indexOf(e.to) < 0) return false;
      var key = e.from + '>' + e.to;
      if (seen[key]) return false;
      seen[key] = 1;
      return true;
    }).map(function (e) {
      return { id: typeof e.id === 'string' && e.id ? e.id : newEdgeId(), from: e.from, to: e.to,
               rel: typeof e.rel === 'string' ? e.rel.slice(0, 80) : '',
               chain: e.chain === true || (!('chain' in e) && isStepId(e.from) && isStepId(e.to)) };
    });
    return s;
  }

  /* A save that would write what is already written is not a change: boot, a re-layout and a
     section opening all save, and each one stamped a fresh updatedAt and queued a PUT - one write
     per view of a plan nobody touched. The snapshot is the fields a person can change; if none of
     them moved, nothing is stamped and nothing is sent. */
  /* The fingerprint is what save() compares to decide whether anything changed, so it is built from
     the plan itself - every field it carries as it is saved - and not from a list somebody keeps by
     hand beside it. That hand-written list lost a field a person can set three times: showNums and
     the view, then layout, then track, and each time the symptom was the same - the page drew the
     change, said it was saved, and the next load had the old value. Strokes would have been the
     fourth, and the fifth is whatever is added next.
     One field is left out: the stamp the save itself writes, which would make every plan look
     changed the moment it was saved. Everything else is in, so a field joins the fingerprint in the
     same step it joins the plan - one rule instead of two that can disagree. */
  function planSnapshot(st) {
    var v = st || state;
    var out = {};
    Object.keys(v).filter(function (k) { return k !== 'updatedAt'; }).sort().forEach(function (k) {
      out[k] = v[k];
    });
    return JSON.stringify(out);
  }

  var lastSavedSnap = null;

  function save(opts) {
    /* Nobody's plan is written under somebody else's name: see stateOwner. The page keeps drawing
       what it has; it just stops owning it once the account it was opened for has signed out. */
    if (stateOwner !== null && stateOwner !== userKey()) return;
    /* A save is the person's work leaving the page. Anything a read answers from here on was
       requested before it and is older news; adoptAnswer checks that. A derived write - a fit, a
       ladder, the numbers a plan arrived without - is the page positioning its own canvas, so it
       is newer than a read but it is not newer than the person's press. */
    var derived = !!(opts && opts.derived);
    planRevision += 1;
    if (!derived) personRevision += 1;
    var snap = planSnapshot();
    if (snap === lastSavedSnap) return;
    lastSavedSnap = snap;
    /* ── the rule for a derived write ───────────────────────────────────────────────
       A derived write is right when the page positioned, numbered or seeded the board by
       itself, and wrong the moment a person pressed something, because the press is the work.
       A fit, a phone's opening view, the numbers a plan arrived without, and the ladder this
       page lays out for a track are the page's own; a press on a button that puts that ladder
       on the plan is the person's, and it is saved for real. Two data-loss paths were found
       on this page by getting this wrong: a press that sent no write, and a plan that came
       back empty after a tab close. */
    var localOnly = !!(opts && opts.localOnly);
    /* A save that stays on this device must not advance the stamp that says "this browser's copy
       is newer than the account's". It did, and that stamp was the trap: the first dashboard visit
       wrote the ladder locally with Date.now(), so on the next visit the local copy looked newer
       than the row whatever the row held, and the read path pushed it. The stamp is a claim about
       the person's work, and a derived write is not work. */
    if (!localOnly) state.updatedAt = Date.now();
    rememberTrack(state.track);
    try { window.localStorage.setItem(storeKey(state.track), JSON.stringify(state)); } catch (e) { /* quota or private mode */ }
    setSaveState(remote);
    if (!localOnly) queueApiPush();
  }

  /* A roadmap built before signing in is real work, and signing in used to leave it behind under
   * the guest key while the page showed the account's own (empty) roadmap. Adopt it when the account
   * has nothing for this track: never when it already holds something, so nothing is overwritten.
   * The guest record is cleared after the copy is written, so a second sign-in cannot adopt stale
   * work a second time. */
  function adoptGuestRoadmap(track) {
    var guest = readJson(guestKey(track));
    if (!guest) return false;
    var incoming = adopt(guest, blank());
    if (!incoming.ids.length && !incoming.cards.length) return false;
    incoming.track = track || incoming.track || '';
    adoptAnswer(incoming, revisionNow(), 'adoptGuestRoadmap');
    save();
    try { window.localStorage.removeItem(guestKey(track)); } catch (e) { /* nothing to clear */ }
    render();
    return true;
  }

  /* Where the plan is, in the page's own words. It had two states, so every load of a
     signed-in student's page said "Saved in this browser" until an edit pushed - which reads
     as "this plan is not on your account", on the one page where the plan is the point. The
     label now says what is true: on the account, on its way there, not there yet, or nothing
     saved at all. "Saved in this browser" is kept for the case it describes - a visitor with
     no session, whose plan really does live in this browser. */
  function setSaveState(kind) {
    remote = kind === 'server' ? 'server' : (kind === 'pending' ? 'pending' : (kind === 'none' ? 'none' : 'local'));
    var badge = document.getElementById('hyt-save-state');
    if (!badge) return;
    /* One word, in every state but the empty one. The label used to change with the state -
       "Saved to your account", "Saving to your account...", "Not saved to your account yet",
       "Saved in this browser" - so the thing beside the plan kept rewriting itself as a person
       worked, and reading it told you what the last event was rather than whether the plan is safe.
       The word says the one fact that matters; the state is carried by the dot's colour and by the
       tooltip, which says where it is saved and, when it is not, what that means. */
    var label = remote === 'none' ? 'Not saved yet' : 'Saved';
    var title = remote === 'server' ? 'Saved to your account: this plan follows you to any device you sign in on.'
      : remote === 'pending' ? 'Saving to your account...'
        : remote === 'none' ? 'Nothing here yet: add a box and it is saved.'
          : (hasToken() ? 'Saved in this browser. It reaches your account with the next save.'
            : 'Saved in this browser: sign in to keep it in your account.');
    if (badge.textContent !== label) badge.textContent = label;
    if (badge.getAttribute('title') !== title) badge.setAttribute('title', title);
    badge.setAttribute('data-state', remote);
  }

  /* What the badge should say for the plan as it stands. */
  function paintSaveState() {
    if (planSource === 'account') { setSaveState('server'); return; }
    var holdsSomething = state.ids.length
      || Object.keys(state.custom || {}).length
      || (state.cards || []).length
      || Object.keys(state.notes || {}).length;
    if (!holdsSomething) { setSaveState('none'); return; }
    setSaveState('local');
  }

  /* ── API: used when the server answers, localStorage is the floor ────────── */

  function apiBase() {
    var b = window.HYT_API_BASE;
    return typeof b === 'string' ? b.replace(/\/+$/, '') : '';
  }

  /**
   * The headers every roadmap request carries: the account's token, when the page holds one.
   * @returns {Record<string, string>} the headers, empty for a visitor with no token
   */
  function apiHeaders() {
    /* Typed as a record rather than left as {}, because a fetch takes HeadersInit and an object
       built by assigning one property at a time does not satisfy it: the six call sites that pass
       these headers were each TS2322 until this said what the object is. */
    /** @type {Record<string, string>} */
    var h = {};
    try {
      var t = window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token');
      if (t) h.Authorization = 'Bearer ' + t;
    } catch (e) { /* no token store */ }
    return h;
  }

  /* The roadmap row belongs to an account, and the server answers 401 when there is no
     session. apiHeaders() already attached the token only when one existed, but both calls
     below fired anyway, so a signed-out visitor opened the page and the console showed two
     red 401s (GET /roadmap?track=... and PUT /roadmap) on every viewport. The page has its
     own path for that visitor - the shipped track ladder - so it must not ask. */
  function hasToken() {
    try {
      return !!(window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token'));
    } catch (e) { return false; }
  }

  /* A timestamp from the API and a timestamp from this browser are not the same kind of value.
     The row's updated_at arrives as "2026-12-12 18:08:38"; this page stamps Date.now(). Comparing
     them with Number() read the server's copy as NaN, which is 0, so the account's plan always
     looked older than whatever the browser held: the read lost every time, the strip drew the
     ladder instead of the account's plan, and a ladder the page had drawn itself was written over
     a student's own boxes. One reader for both shapes; a stamp it cannot read is 0, never newer. */
  function stampMs(value) {
    if (value === null || value === undefined || value === '') return 0;
    if (typeof value === 'number') return isFinite(value) ? value : 0;
    if (Object.prototype.toString.call(value) === '[object Date]') {
      var t = value.getTime();
      return isFinite(t) ? t : 0;
    }
    var text = String(value).trim();
    if (/^\d+$/.test(text)) return Number(text);
    /* a bare DATETIME is not ISO 8601: Date.parse reads "2026-12-12T18:08:38" as local time,
       which is the clock the row was written with */
    var parsed = Date.parse(text.indexOf('T') >= 0 ? text : text.replace(' ', 'T'));
    return isFinite(parsed) ? parsed : 0;
  }

  /* the row's own stamp, whichever shape the API hands over: updatedAtMs when the server sent it,
     the DATETIME string otherwise */
  function rowStampMs(doc) {
    if (!doc) return 0;
    return stampMs(doc.updatedAtMs) || stampMs(doc.updatedAt);
  }

  /* latest === true asks the account which track holds its newest plan instead of asking about one
     track: a browser that has never opened this account has no track to ask about.

     Answers { ok, doc }. ok says whether the account was asked and answered at all; doc is the
     plan, null when the account holds none for the track. The two used to be one value - null for
     both - so a page could not tell "you have no plan here" from "I could not read yours", and it
     drew its own ladder for both. */
  /**
   * What one read of the account's plan answered.
   *
   * `ok` says whether the read got an answer at all, `doc` is the plan it carried (null when the
   * account holds none), and `projectId` and `name` identify the row the answer came from - the
   * caller writes the next save onto that row rather than onto whatever is newest. They are
   * optional because the answers that carry no plan carry no row either, and the caller reads them
   * only after `ok`.
   * @typedef {Object} PlanRead
   * @property {boolean} ok
   * @property {Object|null} doc the plan, or null
   * @property {string} [projectId]
   * @property {string} [name]
   * @property {boolean} [skipped] true when the page did not ask: no token, or no track chosen
   */

  /**
   * Read the account's plan for the current track.
   * @param {boolean} [latest] read the newest row rather than the one for this track
   * @returns {Promise<PlanRead>} the answer
   */
  function apiGet(latest) {
    var base = apiBase();
    if (!base || !window.fetch || !hasToken()) return Promise.resolve({ ok: false, skipped: true, doc: null });
    /* no track chosen is a state the page can hold now, and asking the API about "" is a 400 in
       the console on every plain load: there is no plan to read for a track nobody picked */
    if (!latest && !state.track) return Promise.resolve({ ok: false, skipped: true, doc: null });
    var url = base + API_PATH + (latest ? '' : '?track=' + encodeURIComponent(state.track || ''));
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 2500) : null;
    return window.fetch(url, {
      method: 'GET', headers: apiHeaders(), cache: 'no-store',
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      var type = res.headers && res.headers.get ? (res.headers.get('content-type') || '') : '';
      if (!res.ok || type.indexOf('json') < 0) return { ok: false, doc: null };
      return res.json().then(function (body) {
        if (!body) return { ok: true, doc: null };
        /* the project the plan belongs to, and its name: the page carries the id back on every
           save, so a track that holds more than one project cannot be written through the wrong
           row */
        var pid = body.projectId ? String(body.projectId) : '';
        var pname = body.name ? String(body.name) : '';
        if (latest) return { ok: true, doc: body, projectId: pid, name: pname };
        return { ok: true, doc: body.roadmap || body.data || (body.success && body.roadmap) || null, projectId: pid, name: pname };
      });
    }).catch(function () { return { ok: false, doc: null }; }).then(function (v) {
      if (timer) clearTimeout(timer);
      return v;
    });
  }

  /* A plan with no name of its own is not written to the account.
   The row used to be named after its track - "agriculture" - because the track menu writes the plan
   before any form is opened, and the server fills a missing name with the track. A name nobody typed
   is a name he cannot recognise in the picker three weeks later. So the page asks for the one thing
   it is missing, in the form it already has, and writes once it has it. */
  var askedName = false;
  /* The name the Projects list already gives a new plan, so the default a box is saved under is the
     product's own language rather than a new phrase invented here. */
  var DEFAULT_PLAN_NAME = 'My first roadmap';
  /* A box added to a plan must reach the account without waiting for a name. The page used to ask
     for one and hold the write until it came, so a person who added a box and then closed the tab
     or signed out lost it - the sweep lane's spec added a course, signed out and back in, and found
     an empty board. The plan takes the default name on its first write, and the form that used to
     be the gate is a rename. */
  function ensurePlanName() {
    if (!needsName()) return;
    state.folderName = DEFAULT_PLAN_NAME;
    try { document.dispatchEvent(new CustomEvent('hyt:roadmap-project')); } catch (e) { /* old browser */ }
    /* The default name is written, and the form opens beside it as a RENAME, not a gate: without
       this the plan is on the account under a name nobody chose and the page offers no way to
       change it - the naming form is the only surface that names a plan, and it only opened for a
       plan that had none. The write has already gone by the time this fires. */
    try { document.dispatchEvent(new CustomEvent('hyt:roadmap-needs-name')); } catch (e) { /* old browser */ }
  }
  function needsName() {
    return !state.projectId && !String(state.folderName || '').trim();
  }
  function askForName() {
    if (askedName) return;
    askedName = true;
    setSaveState('local');
    try { document.dispatchEvent(new CustomEvent('hyt:roadmap-needs-name')); } catch (e) { /* old browser */ }
  }

  function queueApiPush() {
    if (!apiBase() || !hasToken()) return;
    /* A project he has named and not saved yet is a draft: it lives in this browser until Save,
       and pushing it would put a row in Projects before he said so. The badge says which it is. */
    if (isDraftProject()) { setSaveState('local'); return; }
    ensurePlanName();
    if (apiTimer) clearTimeout(apiTimer);
    /* An edit is pushed as it happens. The 900ms debounce existed to coalesce edits, and the
       cost was a plan stranded in one browser: a reload inside the window cancelled the timer,
       and a load never writes. A seed has nothing to send and says nothing.
       The badge follows: on its way, or on the account, never left on "Saving". */
    if (!isUntouchedSeed()) setSaveState('pending');
    apiTimer = setTimeout(apiPush, 0);
  }

  /* What the page drew for a track, taken after the layout has run, so a reconcile can tell a
     plan nobody has touched from the person's own work. */
  function markSeed() {
    state.seeded = {
      track: state.track,
      ids: state.ids.join('|'),
      edges: state.edges.length,
      pos: JSON.stringify(state.pos || {}),
      done: JSON.stringify(state.done || {})
    };
    /* The marker has to reach the stored record. It was only ever held in memory, and the record
       written by the layout a moment earlier had no marker in it: the next load read that record
       back as if the person had authored the ladder, which is the copy that was pushed over the
       account's plan. Written here, beside the marker, so the two cannot drift. */
    try { window.localStorage.setItem(storeKey(state.track), JSON.stringify(state)); } catch (e) { /* quota */ }
  }

  /* See the rule above save(): a plan the person asked for is never a seed, however much it
     looks like one. */
  function isUntouchedSeed() {
    /* A plan he has named is his from that moment, even before a box is marked: the name is the
       folder, and a folder that exists only in this browser is not a folder. Without this, naming
       a new roadmap and leaving it pushed nothing, so the list the account answers with never held
       the roadmap he had just made. */
    if (state.folderName) return false;
    /* A plan that arrived in a file is the person's, not the ladder this page drew - even when it
       holds nothing but the track's own steps, which is exactly what a freshly seeded ladder looks
       like. importPlanText marks it, and the mark is never part of a file. */
    if (state.imported) return false;
    /* a plan the person asked for is theirs, even when what it holds is a ladder this page could
       have drawn by itself */
    if (state.mine) return false;
    if (state.cards.length || Object.keys(state.cardText).length || Object.keys(state.notes).length) return false;
    if (state.seeded && state.seeded.track === state.track) {
      var same = state.ids.join('|') === state.seeded.ids
        && state.edges.length === state.seeded.edges
        && JSON.stringify(state.pos || {}) === state.seeded.pos
        && JSON.stringify(state.done || {}) === state.seeded.done;
      if (same) return true;
    }
    /* The marker is one way to know a ladder; the shape is the other, and it has to be, because a
       ladder is also read back from a record the marker did not reach. A plan that holds nothing
       but this track's authored steps - no own box, nothing marked done, no note, no arrow of the
       person's - is the ladder this page drew, whatever the marker says. */
    if (!state.ids.length) return false;
    var ladder = ladderForTrack(state.track);
    if (!ladder) return false;
    var prefix = 'step:' + ladder.id + ':';
    var onlySteps = state.ids.every(function (id) { return String(id).indexOf(prefix) === 0; });
    if (!onlySteps) return false;
    return !Object.keys(state.custom || {}).length
      && !Object.keys(state.done || {}).length
      && !Object.keys(state.notes || {}).length
      && !(state.edges || []).length;
  }

  /* A ladder the page drew for a track is not the person's work, and it carries a fresh updatedAt,
     so it used to be pushed on every plain load - one write per view of a plan nobody edited, and
     the write that made a seeded track look like the track they were last on. An edited plan is
     not an untouched seed and still pushes on every change. */
  function apiPush() {
    var base = apiBase();
    if (!base || !window.fetch || !hasToken()) return;
    /* Nothing is written while the page is still opening. The first write used to leave during the
       load, before the first-run handoff had put the track's ladder on the board: measured on a
       fresh account opening roadmap.html?track=data-science, the account held the plan with 0 boxes
       at 1.87s and with its 15 boxes at 3.14s - a second and a quarter in which the plan on the
       account was empty and the board was not. A student who reloaded in that window, or whose
       connection dropped, kept the empty one. The opening finishes with one write, and it carries
       what the page put on the canvas. */
    if (opening) {
      heldPush = true;
      changedWhileOpening = true;
      /* A HELD WRITE IS NOT HELD FOR EVER. The gate waits on the plan read, and a read that never
         answers leaves it closed with the person's change inside it: measured under load, a track
         chosen while the page was still opening was held, the boot's read never settled, nothing
         opened the gate, and the project kept track "" while the page showed the track it had been
         given. The wait is a wait, not a lock - after a few seconds the page writes what it has,
         which is newer than the read it is waiting for. It is armed only for a plan that already has
         a row on the account: there the state on screen IS that plan, so the write cannot be a blank
         page landing on somebody's boxes, which is what the gate exists to prevent. */
      if (!holdTimer && state.projectId) {
        holdTimer = setTimeout(function () {
          holdTimer = 0;
          if (heldPush) openGate();
        }, 3000);
      }
      return;
    }
    if (isUntouchedSeed()) return;
    if (isDraftProject()) { setSaveState('local'); return; }
    ensurePlanName();
    /* The plan as stored, plus the one map the award needs: which course he did for each finished
       step. The server checks those pairs for membership in the step's own ladder node and awards
       from the course it finds - see backend/lib/roadmap-skills.js. A step he has not named is not
       in the map, and the server awards nothing for it. */
    var plan = Object.assign({}, state, { stepCourses: stepCoursesOf() });
    /* Which plan this write is for. A PUT sent for the plan being left can answer after the person
       has opened another one, and adopting that answer put the page back on the old plan. */
    var sentProject = String(state.projectId || '');
    /* THE LEAVE THIS WRITE WAS ISSUED UNDER. A create sent before the person left can answer after
       they left, and its answer carries the id of the row it made; adopting that id puts the page
       back into the plan they just closed - measured on a mobile shard, 29 December: "Leave this
       plan" was pressed, a save that was already out answered, and the strip carried p5 where the
       case expects none. The row on the account is right either way; the page is what must not
       follow it. */
    var sentLeave = leaveRevision;
    var body = JSON.stringify({ track: state.track || '', roadmap: plan, projectId: state.projectId || undefined });
    noteWrite(sentProject, sentProject ? 'a write for the plan the page knows' : 'a write that creates the row');
    var headers = apiHeaders();
    headers['Content-Type'] = 'application/json';
    window.fetch(base + API_PATH, {
      method: 'PUT', headers: headers, body: body, keepalive: true
    }).then(function (res) {
      var type = res.headers && res.headers.get ? (res.headers.get('content-type') || '') : '';
      if (!res.ok || type.indexOf('json') < 0) {
        /* The write did not land. Saying "Saved" over a plan the account does not hold is the one
           thing this badge must never do: the figures above the canvas read their answer from
           planSource, so it moves to 'local' and the tile says where the plan really is. */
        planSource = 'local';
        setSaveState('local');
        announce('That did not reach your account. The plan is saved in this browser.');
        try { document.dispatchEvent(new CustomEvent('hyt:roadmap-change')); } catch (e) { /* old browser */ }
        return;
      }
      return res.json().then(function (answer) {
        /* AN ANSWER IS THE PAGE'S OWN NEWS ONLY WHILE THE PAGE IS STILL ON THAT PLAN. A write sent
           for the plan being left can land after the person opened another one; adopting it set the
           page back to the old project - measured on roadmap-project-files' "the press decides which
           roadmap opens": the press opened the second roadmap and the id stayed on the first. */
        if (!sentProject || String(state.projectId || '') === sentProject) adoptProjectAnswer(answer, sentProject ? 'save-answer' : 'create-answer', sentLeave);
        planSource = 'account';
        setSaveState('server');
        /* The figures above the canvas say where the plan is kept, and they are drawn from
           planSource. It moved to 'account' here and nothing told them, so a box that had just
           been saved to the account still read "Nothing saved" in the header strip - the tile
           disagreeing with the row the PUT had just written. One event, the same one the canvas
           dispatches whenever it renders. */
        try { document.dispatchEvent(new CustomEvent('hyt:roadmap-change')); } catch (e) { /* old browser */ }
      }).catch(function () {
        planSource = 'account';
        setSaveState('server');
        try { document.dispatchEvent(new CustomEvent('hyt:roadmap-change')); } catch (e) { /* old browser */ }
      });
    }).catch(function () {
      /* it did not reach the account: the badge and the figure row say so rather than claiming a
         save that did not happen */
      planSource = 'local';
      setSaveState('local');
      announce('That did not reach your account. The plan is saved in this browser.');
      try { document.dispatchEvent(new CustomEvent('hyt:roadmap-change')); } catch (e) { /* old browser */ }
    });
  }

  /* A project he named in this page and has not saved: Save is the call that writes the row, so
     until then nothing goes to the account. The flag, not the name - an imported plan has a name
     and is his work, and it has to reach the account like any other edit. */
  function isDraftProject() { return !state.projectId && state.draft === true; }

  /* The account answers a save with the project it landed on, which is how a plan written without
     a project id - the path every older caller takes - learns the id of the row it created. */
  function adoptProjectAnswer(answer, path, issuedLeave) {
    if (!answer || !answer.projectId) return;
    /* A LEAVE IS NEWER NEWS THAN THIS ANSWER. The row this write made is on the account, and the
       page declines to go back into it: the person closed that plan while the write was out, and
       opening it again is the page overruling them. */
    if (issuedLeave !== undefined && issuedLeave !== leaveRevision) {
      noteAdopt(String(path || 'save-answer') + '-after-leave (declined)', answer.projectId, state.projectId);
      return;
    }
    var id = String(answer.projectId);
    if (String(state.projectId || '') === id) return;
    noteAdopt(path || 'save-answer', id, state.projectId);
    state.projectId = id;
    if (answer.name && !state.folderName) state.folderName = String(answer.name).slice(0, 80);
    lastSavedSnap = planSnapshot();
    try { window.localStorage.setItem(storeKey(state.track), JSON.stringify(state)); } catch (e) { /* quota */ }
    document.dispatchEvent(new CustomEvent('hyt:roadmap-project', { detail: { projectId: id, name: state.folderName || '' } }));
  }

  /* ── helpers ─────────────────────────────────────────────────────────────── */

  function clampK(k) { return Math.max(MIN_K, Math.min(MAX_K, k || 1)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
    });
  }
  function newEdgeId() { return 'e' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36); }
  function byId(id) {
    var key = String(id == null ? '' : id);
    if (CATALOG_INDEX && CATALOG_INDEX[key]) return CATALOG_INDEX[key];
    for (var i = 0; i < CATALOG.length; i++) if (CATALOG[i].id === key) return CATALOG[i];
    return null;
  }

  /* A box on the canvas stores a course id, and a plan saved before the merge stores an id that
     no longer names a row. Read raw, that box drew nothing and its name, its link and the course
     list behind it were gone - the merge deleting something the student put there. The alias map
     is the one rule the site resolves an id through, so every alias is registered here against the
     row that answers for it, under both key shapes a node can carry: the raw id the canvas writes
     and the 'c:' prefix the map surface writes. One resolver, no second copy of the rule. */
  function indexCatalogue(rows) {
    var index = {};
    rows.forEach(function (c) { if (c && c.id) { index[String(c.id)] = c; index['c:' + c.id] = c; } });
    var resolve = window.hytResolveCourseId;
    var aliases = window.HYT_COURSE_ALIASES;
    if (resolve && aliases) {
      Object.keys(aliases).forEach(function (old) {
        var target = index[String(resolve(old))];
        if (target) { index[old] = target; index['c:' + old] = target; }
      });
    }
    return index;
  }

  function ladderById(id) {
    if (!LADDERS || !Array.isArray(LADDERS.tracks)) return null;
    for (var i = 0; i < LADDERS.tracks.length; i++) if (LADDERS.tracks[i].id === id) return LADDERS.tracks[i];
    return null;
  }

  function ladderForTrack(track) {
    if (!LADDERS || !Array.isArray(LADDERS.tracks)) return null;
    var t = String(track == null ? '' : track).trim();
    if (!t) return null;
    for (var i = 0; i < LADDERS.tracks.length; i++) {
      if ((LADDERS.tracks[i].courseTracks || []).indexOf(t) >= 0) return LADDERS.tracks[i];
    }
    /* A stored plan can name the family itself ("data-ai") rather than one of the course tracks
       that family covers ("ai-deeplearning", "bioinformatics"): the family id is what the
       first-run flow hands over and what the profile card prints, and the row keeps whatever
       track it was written under. The scan above only knew course tracks, so a plan stored under
       the family id resolved to no ladder at all: the account held it, the profile card read
       "40% 2 of 5 steps done", and the roadmap page told the student their own saved plan was not
       in the catalog and drew nothing. The family's ladder is the right answer for its own id. */
    for (var j = 0; j < LADDERS.tracks.length; j++) {
      if (String(LADDERS.tracks[j].id || '').trim() === t) return LADDERS.tracks[j];
    }
    return null;
  }

  /* The words a stored track value is shown under. A family id is not a slug the labels file
     knows, so it printed as "Data Ai"; the ladder carries the name people see on the card. */
  function labelForTrack(track) {
    var L = ladderById(String(track == null ? '' : track).trim());
    if (L && L.name) return L.name;
    return window.HYT_LABELS ? window.HYT_LABELS.trackLabel(track) : String(track == null ? '' : track);
  }

  /* the courses the authored ladder places in one layer: the step's own courses when the ladder
     names them, and the layer's title pattern when it does not. One rule, in roadmap-layers.js,
     so the count here and the count the plan prints are the same number */
  function layerMatches(ladderId, layer) {
    var key = ladderId + ':' + layer.n;
    if (layerCountCache[key]) return layerCountCache[key];
    var api = window.HYT_ROADMAP_LAYERS;
    var hits;
    if (api && typeof api.layerCourses === 'function') {
      hits = api.layerCourses(layer, CATALOG, byId);
    } else {
      var pats = ((layer.match && layer.match.any) || []).map(function (p) {
        try { return new RegExp(p, 'i'); } catch (e) { return null; }
      }).filter(Boolean);
      hits = pats.length ? CATALOG.filter(function (c) {
        var t = String(c.title || '');
        for (var i = 0; i < pats.length; i++) if (pats[i].test(t)) return true;
        return false;
      }) : [];
    }
    /* the same pool the onboarding plan draws from (roadmap-layers.js owns the rule): a step that
       counted a course the plan refuses to print would show two numbers for one step */
    var eligible = (api && typeof api.planEligible === 'function') ? api.planEligible : function () { return true; };
    hits = hits.filter(function (c) { return eligible(c); });
    if (CATALOG.length) layerCountCache[key] = hits;
    return hits;
  }

  /* ── the boxes an authored layer draws ─────────────────────────────────────
     A layer that holds three steps is three boxes side by side, each one openable: the drawing
     is the plan, and a plan that hides two of three steps behind one box is not the plan.

     `step:<ladder>:<layer>:<node>` names one node of a layer (node 1 is the first). The shorter
     `step:<ladder>:<layer>` still names the layer and opens its first node, which is what a plan
     saved before the nodes existed holds, so an old roadmap keeps its boxes and gains nothing
     it did not have. */
  function nodeCourses(ladderId, layer, node) {
    var ids = (node && Array.isArray(node.courses)) ? node.courses : [];
    var out = [];
    for (var i = 0; i < ids.length; i++) {
      var row = byId(String(ids[i]));
      if (row) out.push(row);
    }
    return out.length ? out : layerMatches(ladderId, layer);
  }

  /* The steps a ladder becomes: the rule lives in frontend/js/roadmap-seed.js, which the questions
     page calls too, so the plan a new account is given and the plan this canvas draws cannot
     disagree. */
  function stepBoxes(L) {
    return (window.HYT_ROADMAP_SEED && window.HYT_ROADMAP_SEED.stepBoxes)
      ? window.HYT_ROADMAP_SEED.stepBoxes(L)
      : [];
  }

  function dominantProvider(courses) {
    var counts = {}, platform = '';
    courses.forEach(function (c) {
      var p = String(c.provider || '').trim();
      if (!p) return;
      counts[p] = (counts[p] || 0) + 1;
    });
    var names = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
    if (!names.length) return { provider: '', platform: '' };
    // the biggest provider that actually has a mark in the repo, else the biggest one at all
    var withMark = names.filter(function (n) { return !!logoFileFor(n); });
    var pick = withMark[0] || names[0];
    courses.forEach(function (c) { if (String(c.provider || '').trim() === pick) platform = c.platform || ''; });
    return { provider: pick, platform: platform };
  }

  function cardItem(c, id) {
    var edit = Object.prototype.hasOwnProperty.call(state.cardText, id) && state.cardText[id];
    return edit ? Object.assign({}, c, { id: id, title: edit.title, blurb: edit.blurb, customBlurb: true }) : c;
  }

  function itemFor(id) {
    var c = byId(id);
    if (c) return cardItem(c, id);
    if (id.indexOf('step:') === 0) {
      var bits = id.split(':');
      var L = ladderById(bits[1]);
      var n = Number(bits[2]) || 1;
      if (!L) return null;
      var layer = null;
      for (var i = 0; i < L.layers.length; i++) if (Number(L.layers[i].n) === n) layer = L.layers[i];
      if (!layer) return null;
      /* the node this box is, when the id names one: the box then carries the step's own name
         and the step's own courses, and its title is the step rather than the layer */
      var nodes = (Array.isArray(layer.nodes) ? layer.nodes : []);
      var idx = Number(bits[3]) || 0;
      var node = idx >= 1 && nodes[idx - 1] ? nodes[idx - 1] : null;
      if (!node && nodes.length) node = nodes[0];
      var hits = node ? nodeCourses(L.id, layer, node) : layerMatches(L.id, layer);
      var top = dominantProvider(hits);
      return cardItem({
        id: id, step: true, ladder: L.id, ladderName: L.name,
        layer: n, layers: L.layers.length,
        node: node ? String(node.name || '') : '',
        nodeCount: nodes.length,
        title: node ? String(node.name || ('Step ' + n)) : (layer.name || ('Step ' + n)),
        layerName: layer.name || ('Step ' + n),
        /* a node box says which layer it belongs to rather than repeating the layer's blurb
           three times down the band */
        blurb: node ? ('Step ' + n + ' \u00b7 ' + (layer.name || '')) : (layer.blurb || ''),
        count: hits.length,
        courses: hits,
        provider: top.provider,
        platform: top.platform,
        track: 'step-' + L.id
      }, id);
    }
    if (id.indexOf('ach:') === 0) {
      var hit = null;
      for (var k = 0; k < ACH.length; k++) if (ACH[k].id === id) hit = ACH[k];
      return hit;
    }
    var own = state.custom[id];
    if (!own) return null;
    return {
      id: id, own: true,
      title: own.label || 'Your box',
      text: own.text || '',
      url: own.url || '',
      layer: own.layer || 1,
      track: 'layer-' + (own.layer || 1),
      provider: own.url ? 'Your link' : 'Your own box'
    };
  }

  /* The plan is state.ids. The achievements are not part of it and are never written into it:
     they are read from their own store and drawn beside the plan, so clearing a roadmap cannot
     delete a student's achievements and an achievement cannot be saved into a plan record. */
  function items() { return state.ids.map(itemFor).filter(Boolean).concat(ACH); }

  function readAchievements() {
    try {
      ACH = (window.HYT_ACHIEVEMENTS && typeof window.HYT_ACHIEVEMENTS.roadmapItems === 'function')
        ? window.HYT_ACHIEVEMENTS.roadmapItems()
        : [];
    } catch (err) { ACH = []; }
  }

  /* ── layers: the authored path, and what the catalogue does not say ─────────
     The layer model comes from the authored ladder file through roadmap-layers.js, which is
     the only place that decides what a layer is. Nothing here invents a layer for a course:
     a course box is in a layer only because its student put it there. */

  function layerModel() {
    var api = window.HYT_ROADMAP_LAYERS;
    if (!api) return { authored: false, family: { id: '', name: '', tagline: '' }, layers: [], authoredFamilies: 0 };
    return api.layersFor(LADDERS, state.track);
  }

  function layerOf(c) {
    if (!c) return null;
    if (c.step || c.own) {
      var n = Number(c.layer);
      return isFinite(n) && n > 0 ? n : null;
    }
    return state.placed[c.id] || null;
  }

  /* How many of the catalogue's track families an authored ladder answers for, counted from
     the data rather than typed: the number the empty state quotes has to be able to change
     when a ladder is written or a track is retired. */
  function ladderCoverage() {
    var api = window.HYT_ROADMAP_LAYERS;
    var values = {};
    CATALOG.forEach(function (c) {
      var t = String((c && c.track) || '').trim();
      if (t) values[t] = 1;
    });
    var keys = Object.keys(values);
    var reached = 0;
    keys.forEach(function (t) { if (api && api.ladderFor(LADDERS, t)) reached += 1; });
    return { reached: reached, total: keys.length };
  }

  function familyLabel() {
    var m = layerModel();
    if (m.authored && m.family.name) return m.family.name;
    return window.HYT_LABELS ? window.HYT_LABELS.trackLabel(state.track) : (state.track || 'This track');
  }

  /* ── done: the student's own record, with the day and whatever they have to show ──── */

  function today() {
    var d = new Date();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }

  /* The name of this roadmap, which is the folder it lives in. Renaming is a change like any
     other: it goes through save(), so it lands on the account the same way a marked box does. */
  function setFolderName(name) {
    var next = String(name == null ? '' : name).trim().slice(0, 80);
    state.folderName = next;
    save();
    render();
    if (next) announce('This roadmap is called "' + next + '".');
  }

  /* ── projects: naming one, saving it, opening it ─────────────────────────────
     A project is a named plan, and it is what the Projects bar lists. Starting one writes
     nothing: the draft lives in this browser until Save, because a project in the list before he
     had planned anything would be a row he did not make. Save posts it, and from then on every
     edit lands on it through the project id. */

  function projectId() { return state.projectId || ''; }
  function projectName() { return String(state.folderName || ''); }

  /* What a project still needs before it can be saved. Only what the record can prove is on this
     list: the name he typed, the track it follows, and one step on the plan. A check that asked
     for a marked box or a drawn arrow would be this page inventing a requirement he never set. */
  function missingChecks() {
    var name = projectName().trim();
    var track = String(state.track || '').trim();
    var steps = state.ids.length + Object.keys(state.custom || {}).length;
    return [
      { key: 'name', label: 'A name', done: !!name, value: name },
      { key: 'track', label: 'A track', done: !!track, value: track ? labelForTrack(track) : '' },
      { key: 'steps', label: 'A first step', done: steps > 0, value: steps ? steps + (steps === 1 ? ' step' : ' steps') : '' }
    ];
  }

  /* Begin a project: the name he typed, and the track it follows when the page has one. The plan
     it replaces is not thrown away - it stays on the account, or in this browser under its own
     record, and it is still in Projects.

     A track is not required to begin. Choosing a track is his decision, and a Create that refuses
     until he makes it is a press that does nothing. A project with no track opens on the free
     canvas with nothing on it - not the track, not its list of steps, not the layers - and the
     panel says the track is what it still needs. */
  /* Give the plan on the canvas the name the student typed. This is not startProject: that one
     begins a plan and blanks the board, and a board with a course already on it must keep it. */
  function namePlan(name) {
    var clean = String(name == null ? '' : name).trim().slice(0, 80);
    if (!clean) return { ok: false, why: 'name' };
    state.folderName = clean;
    state.draft = false;
    askedName = false;
    save();
    try { document.dispatchEvent(new CustomEvent('hyt:roadmap-change')); } catch (e) { /* old browser */ }
    return { ok: true, name: clean };
  }

  function startProject(name, track) {
    var clean = String(name == null ? '' : name).trim().slice(0, 80);
    var next = String(track == null ? '' : track).trim();
    if (!clean) return { ok: false, why: 'name' };
    if (state.projectId || state.folderName) save({ localOnly: true });
    state = blank();
    state.track = next;
    state.folderName = clean;
    state.projectId = '';
    state.draft = true;
    askedName = false;
    if (next) { rememberTrack(next); syncTrackSelect(); }
    renderRail();
    render();
    save({ localOnly: true });
    document.dispatchEvent(new CustomEvent('hyt:roadmap-change'));
    return { ok: true };
  }

  /* A new project begun from the plan on screen. The arrangement is copied, not moved: the boxes,
     where they sit, the arrows, the notes, the done marks and the view all come across, and the
     project they came from is left exactly as it was. A copy is the plan's own shape - the shape a
     file carries - so nothing here invents a second one, and the copy that becomes the new project
     is the same thing an export would have written. */
  function copyIntoNewProject(plan) {
    if (!plan || !plan.ids || !plan.ids.length) return false;
    var incoming = adopt(plan, blank());
    /* the name is the one just given to the new project, not the one the copy came from */
    incoming.folderName = state.folderName || incoming.folderName || '';
    incoming.projectId = '';
    incoming.draft = true;
    /* it is the person's own arrangement, so the page must not read it as the ladder it drew */
    incoming.imported = true;
    adoptAnswer(incoming, revisionNow(), 'copyIntoNewProject');
    renderRail();
    render();
    save({ localOnly: true });
    document.dispatchEvent(new CustomEvent('hyt:roadmap-change'));
    return true;
  }

  /* Save is the call that puts the draft in Projects. It answers what happened rather than
     throwing, because the page prints the reason under the list. */
  var saveInFlight = null;
  /**
   * What a write of the plan answered.
   *
   * `ok` says the row was written, `projectId` is the row it landed on, `left` says the person had
   * already left this plan while the write was out (the answer is older news than the press), and
   * `why` says which kind of refusal it was. Every field is optional because the answers are: a
   * refusal carries no row, an answer to a leave carries no name.
   * @typedef {Object} PlanWrite
   * @property {boolean} ok
   * @property {string} [why]
   * @property {number} [status]
   * @property {string} [projectId]
   * @property {boolean} [left]
   */

  function saveProject() {
    /* One press is one project. Two callers reach this for the same press - the Projects panel's
       auto-save, which fires on the change the Create button causes, and the Create button itself
       a moment later - and both of them saw a draft with no projectId yet, so both wrote one: two
       rows with the same name in the picker, and nothing on the page saying which was which. The
       write that is already running is the answer to the second call. */
    if (saveInFlight) return saveInFlight;
    /* The name the write needs is given here, in the function that writes, not only at the two
       places that happen to call it today. A caller added next month - a button, a spec, a page -
       must not be refused for a missing name, and a refusal here is silent: the caller gets
       {ok:false, why:'missing'} and nothing on screen says the box was never saved. */
    ensurePlanName();
    /* A project needs a name and a track. It does not need a step: pressing Create is a person
       saying "make this project", and a project with nothing on it yet is a project. The step was
       the one thing that kept Create from creating anything - the draft sat there, the board went
       empty, and nothing appeared in Projects, which reads as a button that does not work. */
    /* A name is the only thing that has to be there. A track is a decision the student makes when
       they make it: a plan with no track yet is a plan they can start, and refusing to save it is
       the first-run wall the page is not supposed to have. "No track yet" is a state the plan
       reports, not a gap that blocks it. */
    var missing = missingChecks().filter(function (c) { return !c.done && c.key !== 'steps' && c.key !== 'track'; });
    if (missing.length) return Promise.resolve({ ok: false, why: 'missing', missing: missing });
    var base = apiBase();
    if (!base || !window.fetch || !hasToken()) return Promise.resolve({ ok: false, why: 'account' });
    if (state.projectId) return Promise.resolve({ ok: true, projectId: state.projectId });
    var headers = apiHeaders();
    headers['Content-Type'] = 'application/json';
    /* The name this write carries. The answer comes back with the row's name, and a person can type
       a new one while it is in flight - the form is open beside it. Taking the answer's name then
       put the old one back over the new one, which is how a rename disappeared under load: measured,
       the POST carried "My first roadmap", the field said "Cloud Foundations", the answer set the
       state back to "My first roadmap", and no later write had anything to send. */
    var sentName = projectName();
    var issuedLeave = leaveRevision;
    /** @type {Promise<PlanWrite>} */
    var write = window.fetch(base + API_PATH + '/projects', {
      method: 'POST', headers: headers, credentials: 'omit',
      /* THE TRACK THE PAGE IS ON, WHICH IS THE TRACK THE READ WILL ASK FOR. The page reads its
         plan back by track (GET /roadmap?track=...), so a row written with state.track empty while
         the select above the canvas says "Other" cannot be found again: measured, the account held
         the named plan with its box under track "", the reload asked for ?track=Other, the answer
         was null, and the reader saw an empty canvas over a plan that exists. The select is the
         page's own statement of which track it is on, so the write records it when state has not
         caught up yet. */
      body: JSON.stringify({ name: projectName(), track: state.track || String((document.getElementById('hyt-rm-track') || {}).value || ''), roadmap: state })
    }).then(/** @returns {PlanWrite|Promise<PlanWrite>} */ function (res) {
      if (!res.ok) return { ok: false, why: 'refused', status: res.status };
      return res.json().then(/** @returns {PlanWrite} */ function (body) {
        var project = body && body.project ? body.project : null;
        if (!project || !project.projectId) return { ok: false, why: 'refused' };
        /* THE PERSON MAY HAVE LEFT WHILE THIS WRITE WAS OUT. An answer to a write issued before the
           leave is older news than the press, and adopting its id put the reader back into the
           roadmap they had just left: measured on tests/roadmap-project-files.spec.ts:173, where
           "Leave this plan" was pressed and the plan was open again a moment later, which is why
           the poll for an empty projectId ran its full thirty seconds. clearProject already marks
           the choice for the reads; this is the write that was not asking. The row is on the
           account either way - this declines to re-open it, not to save it. */
        if (issuedLeave !== leaveRevision) {
          noteAdopt('create-answer-after-leave (declined)', project.projectId, state.projectId);
          return { ok: true, projectId: String(project.projectId), left: true };
        }
        noteAdopt('post-create-answer', project.projectId, state.projectId);
        state.projectId = String(project.projectId);
        state.draft = false;
        /* the row's name is taken only while it is still the name the person is on */
        if (project.name && (!state.folderName || state.folderName === sentName)) {
          state.folderName = String(project.name).slice(0, 80);
        }
        save({ localOnly: true });
        lastSavedSnap = planSnapshot();
        planSource = 'account';
        setSaveState('server');
        document.dispatchEvent(new CustomEvent('hyt:roadmap-project', { detail: { projectId: state.projectId, name: state.folderName } }));
        document.dispatchEvent(new CustomEvent('hyt:roadmap-change'));
        /* the row exists now, so a change the gate held while this write was out is safe to send:
           it is about this plan, and the page's state is this plan */
        if (heldPush) openGate();
        return { ok: true, projectId: state.projectId };
      });
    /* THE CATCH IS ALSO WHERE A BUG IN THE HANDLER GOES TO LOOK LIKE A FAILED WRITE. On 28 December
       a call added between the response and the adoption named a var of the plan-save function
       instead of one of this one, so it threw ReferenceError before the id was adopted; the
       rejection landed here as { why: 'unreachable' }, the badge said Saved, and the next write for
       that plan carried no projectId, which put a second row on the account for the same project.
       Keep the handler free of names from another function, and read this catch as "the write did
       not land OR the handler broke". */
    }).catch(function () { return { ok: false, why: 'unreachable' }; });
    /* The in-flight write is handed to whoever asks while it runs, and dropped the moment it
       settles, so a later press is a new project rather than a stale answer. */
    saveInFlight = write.then(function (result) { saveInFlight = null; return result; },
      function (err) { saveInFlight = null; throw err; });
    return saveInFlight;
  }

  /* Close the roadmap you are in and go back to the plan the page starts on. The row on the account
     keeps everything it had; the plan stays exactly as it is on the canvas, now as this browser's
     own plan for the track. Closing is not deleting, and nothing is reloaded, so nothing a person
     arranged moves. */
  function clearProject() {
    /* THE PRESS DECIDES, INCLUDING WHEN THERE IS NOTHING TO CLEAR. A read that was already on the
       wire is older news than this press, and a read issued after it must not put the person back
       into a roadmap: measured on 2026-12-26 in a full run of the suite, "Leave this plan" pressed
       while the boot's read was still out ended with the page on the newest plan, and the strip
       claimed the person was in a roadmap they had just left. Marking the choice here is what the
       open press already does; leaving is the same kind of choice. */
    personPickedProject = true;
    planRevision += 1;
    personRevision += 1;
    leaveRevision += 1;
    noteAdopt('leave', '', state.projectId);
    if (!state.projectId) return false;
    state.projectId = '';
    state.draft = false;
    state.folderName = '';
    setSaveState('local');
    save({ localOnly: true });
    document.dispatchEvent(new CustomEvent('hyt:roadmap-change'));
    return true;
  }

  /* Open a saved project from the list: its own row, read by id, so a track that holds two of
     them opens the one that was pressed. */
  /* Every open is numbered when it is issued, and an answer that comes back after a newer open was
     issued is dropped on arrival. The revision check below cannot see this one, and its own comment
     says so: the older open was issued before the press, so by the time it lands its revision is
     current and its answer counts as newer. Measured on a loaded mobile shard: a press opened one
     roadmap and the page went back to the one before it. The guard is taken here, where the open is
     issued, because adopting the answer is the write that used to move the page. */
  var openIssue = 0;
  /* WHICH PATH ASKED FOR AN OPEN, AND WHAT THE PAGE HELD WHEN IT DID. A red case says which plan the
     page ended on, never which call moved it: four openings in 550ms looked like two presses racing
     and could not have been, because a press for the plan already open never reaches here. With
     window.__HYT_ADOPT_LOG set before the page loads - a flag no page sets, only a spec - every open
     is recorded with the plan it wanted, the plan the page held, whether it came from a press, and
     which of the entry points asked for it. Nothing is recorded when the flag is absent. */
  var openLog = [];
  function noteOpen(wanted, from, press) {
    /* the flag and the log are window names no page declares, only a spec sets them: read them
       through a cast so checkJs does not count a diagnostic as a missing declaration */
    var w = /** @type {any} */ (window);
    if (!w.__HYT_ADOPT_LOG) return;
    try {
      openLog.push({ t: Date.now(), wanted: String(wanted == null ? '' : wanted), held: String(state.projectId || ''),
        press: !!press, from: String(from || 'unknown'), issue: openIssue, leave: leaveRevision });
      if (openLog.length > 80) openLog.shift();
      w.__HYT_OPEN_LOG_ENTRIES = openLog;
    } catch (e) { /* a diagnostic must never break the page */ }
  }
  /** THE PROJECT THE ACCOUNT ALREADY HOLDS FOR THIS TRACK, IF THERE IS EXACTLY ONE. The first-run
     flow writes the plan as a project and hands the page roadmap.html?track=<track>; the page then
     asked the track's own plan, found nothing, seeded the ladder again and saved - so a student who
     had just finished the questions found his Projects list holding the same plan twice, under two
     names. The account's own list is the only thing that can answer "is this plan already here", so
     the page asks it before it writes anything. Two projects on a track is a person with two plans,
     and that person decides which one is open; the page does not guess. Answers with the project id,
     or '' when there is not exactly one.
     @param {string} track
     @param {(found: string) => void} done */
  function soleTrackProject(track, done) {
    var base = apiBase();
    var wanted = String(track || '');
    if (!base || !window.fetch || !hasToken() || !wanted) { done(''); return; }
    window.fetch(base + '/roadmaps', { headers: /** @type {any} */ (apiHeaders()), credentials: 'omit', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (body) {
        var rows = (body && body.roadmaps) || [];
        var same = rows.filter(/** @param {any} x */ function (x) {
          return x && x.projectId && String(x.track || '') === wanted;
        });
        done(same.length === 1 ? String(same[0].projectId) : '');
      })
      .catch(function () { done(''); });
  }

  /* A READ THE SERVER ASKED US TO SLOW DOWN ON IS NOT A PRESS THAT FAILED. The lite API answers 429
     when it is busy - the suite's own helpers carry the same retry for their setup calls - and an
     open that met one said "That roadmap could not be opened just now" and left the page on the
     roadmap the person had pressed away from. One more ask, six hundred milliseconds later, and
     never a loop. */
  function fetchProject(base, wanted) {
    var url = base + API_PATH + '/projects/' + encodeURIComponent(wanted);
    var opts = /** @type {any} */ ({ headers: apiHeaders(), cache: 'no-store' });
    return window.fetch(url, opts).then(function (res) {
      /* 429 is the server saying "slow down"; the 5xx pair is the same refusal wearing another
         number. A 401, 403 or 404 is an answer, not a slow-down, and asking again would only repeat
         it. */
      var transient = res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504;
      if (!transient) return res;
      return new Promise(function (done) { setTimeout(done, 600); }).then(function () {
        return window.fetch(url, opts);
      });
    });
  }

  function openProject(id, opts) {
    /* The person's choice outranks a read that was already in flight: the boot read adopts the
       account's newest plan for the track, and at a phone width it lands late enough that it used
       to overwrite the document the person had just opened - the click opened one roadmap and the
       page stayed on another. */
    personPickedProject = true;
    var base = apiBase();
    var wanted = String(id == null ? '' : id).trim();
    if (!base || !window.fetch || !hasToken() || !wanted) return Promise.resolve(false);
    /* the person's own counter: the page's derived writes cannot outrank a press */
    var askedAt = personRevisionNow();
    /* A COUNTER THAT MOVES ON AN OPEN COUNTS THE PAGE'S OWN ACTIVITY, NOT THE READER'S. It moved on
       every open, so a repaint that re-opened the plan the page was already on superseded a press
       that was still in flight and threw away the answer the press was waiting for - the fault of
       29 December, one layer down. It moves on a press that changes which plan is open. An open of
       the plan the page is already on is not a press: it is the page catching up with itself. */
    var mine = String(state.projectId || '') !== wanted ? (openIssue += 1) : openIssue;
    noteOpen(wanted, opts && opts.from, !!(opts && opts.press));
    /* WHAT THE PAGE WAS ON WHEN THIS PRESS WAS MADE, AND WHETHER A LEAVE CAME AFTER IT. The press is
       the newest thing the person said, and these two are what say so when the answer arrives late:
       see the refusal below. */
    var pressFrom = String(state.projectId || '');
    var pressLeave = leaveRevision;
    return fetchProject(base, wanted).then(function (res) { return res.ok ? res.json() : null; }).then(function (body) {
      var project = body && body.project ? body.project : null;
      if (!project) return false;
      /* A NEWER OPEN WAS ISSUED WHILE THIS ONE WAS OUT: the person's last press decides, and this
         answer is not allowed to set the page. Checked before the adoption below, because adopting
         it is the write that used to put the page back on the roadmap they had just left. */
      if (mine !== openIssue) {
        try {
          window.dispatchEvent(new CustomEvent('hyt:roadmap-answer-dropped', { detail: { site: 'openProject-superseded', issued: mine, current: openIssue } }));
        } catch (e) { /* old browser */ }
        return false;
      }
      /* THE PERSON MAY HAVE LEFT WHILE THIS WAS OUT. A leave is newer news than this answer, and
         taking it puts the reader back in the plan they just closed: measured on a mobile shard on
         29 December, "Leave this plan" was pressed, the open that was already in flight answered,
         and the strip carried a plan where the case expects none. The leave guard belongs on every
         answer that sets a plan, not only on the account's read. */
      if (pressLeave !== leaveRevision) {
        try {
          window.dispatchEvent(new CustomEvent('hyt:roadmap-answer-dropped', { detail: { site: 'openProject-after-leave', issued: mine, current: openIssue } }));
        } catch (e) { /* old browser */ }
        return false;
      }
      /* WHAT THE PAGE IS ON, BEFORE THIS ANSWER REPLACES IT. The track a person has just chosen is
         theirs, and an open of the project they are already on must not put the row's older track
         back over it: measured under load, the track was chosen while the boot's open was out, the
         answer carried the row's empty track, and the project kept "" while the page showed the
         track it had been given. The revision check below cannot see this one - the open was issued
         after the choice, so its revision is current and its answer is "newer" by that test. */
      var wasPid = String(state.projectId || '');
      var wasTrack = String(state.track || '');
      var incoming = adopt(project.roadmap, blank());
      rememberRecordedWidth(incoming);
      /* THE PERSON WROTE WHILE THIS WAS OUT. Their box belongs to the plan they were in, and putting
         this answer in place of it would delete work they can see. The answer is dropped, the plan
         they are working on stays, and the open is offered again rather than repeated behind their
         back. Measured: without this, a box added after pressing a project went 1 -> 0. */
      if (!adoptAnswer(incoming, askedAt, 'openProject', 'person')) {
        /* A PERSON'S OWN WRITE IS NEVER REPLACED BY AN ANSWER THAT IS OLDER THAN IT, AND A PRESS IS
           NOT AN EXCEPTION TO THAT. Between 29 and 30 December this refusal had an override: when no
           newer press had happened, no leave had happened, and the page was still on the plan it was
           on when the press was made, the answer was taken anyway. That was meant to rescue a press
           whose answer a derived write had delayed, and it went further than that - the counter it
           stepped over moves for the person's own work too. Measured on roadmap-adopt-race's picker
           case: the reader pressed a roadmap, the answer was still out while they added a box, and
           the override let the stale answer land on top of it, so the box the reader had just made
           went from one to none. A press says which plan to open; it does not say the reader's work
           since then may be discarded. A newer press still supersedes an older answer through
           openIssue, and a leave still refuses one through pressLeave. */
        announce('Your change was saved first. Open that roadmap again when you are ready and it will come up as it is.');
        return false;
      }
      incoming.projectId = String(project.projectId);
      noteAdopt('openProject', incoming.projectId, wasPid);
      incoming.track = project.track || incoming.track || '';
      /* the same project, and the page already knows the track it was given: that is newer news */
      if (wasTrack && wasPid && wasPid === String(project.projectId)) incoming.track = wasTrack;
      incoming.folderName = String(project.name || incoming.folderName || '').slice(0, 80);
      incoming.layout = state.layout;
      rememberTrack(state.track);
      syncTrackSelect();
      renderRail();
      render();
      if (state.view && isFinite(state.view.k)) applyView();
      else if (ladderForTrack(state.track)) { stackChain({ localOnly: true }); freshView(); }
      else fitView();
      lastSavedSnap = planSnapshot();
      planSource = 'account';
      setSaveState('server');
      /* the open laid its own canvas out; that is not the person writing */
      save({ localOnly: true, derived: true });
      document.dispatchEvent(new CustomEvent('hyt:roadmap-change'));
      return true;
    }).catch(function () { return false; });
  }

  /* ── which course a step's skills come from ────────────────────────────────
     A step box names the step, not the course: the ladder lists the courses that satisfy it, and a
     node with two of them (179 of the 403 nodes) leaves the choice to the person who did it. The
     board records the choice on the step's own done record - `done[stepId].course` - so the award
     can follow the course he actually named rather than the first one the ladder happens to list,
     and so the box can print it. A save carries the same map as `stepCourses`, which is what the
     server checks for membership. */
  function onlyCourseOf(c) {
    if (!c || !c.step || !Array.isArray(c.courses) || c.courses.length !== 1) return '';
    var row = c.courses[0];
    return row && row.id ? String(row.id) : '';
  }

  function courseOfStep(id) {
    var rec = state.done[id];
    return rec && rec.course ? String(rec.course) : '';
  }

  function courseRowOf(c, courseId) {
    if (!c || !Array.isArray(c.courses) || !courseId) return null;
    for (var i = 0; i < c.courses.length; i += 1) {
      if (String(c.courses[i].id) === String(courseId)) return c.courses[i];
    }
    return null;
  }

  /* Naming the course he did for a step. It marks the step done if it was not, because naming the
     course is a stronger statement than the mark, and it is reachable at any time from the step's
     own list - a prompt he dismissed is not a fact he lost. */
  function pickCourse(id, courseId) {
    var c = itemFor(id);
    var row = courseRowOf(c, courseId);
    if (!c || !row) return;
    pushUndo();
    var rec = state.done[id] && typeof state.done[id] === 'object' ? state.done[id] : null;
    state.done[id] = Object.assign({ at: today(), proof: '' }, rec || {}, { course: String(courseId) });
    openSteps[id] = true;
    save(); render();
    announce('That step is ' + row.title + '. Its skills come from that course.');
  }

  /* The map a save carries: the step -> course pairs the board holds. A step nobody finished, or
     one whose course he has not named, is not in it, and the server awards nothing for it. */
  function stepCoursesOf() {
    var out = {};
    Object.keys(state.done || {}).forEach(function (id) {
      var rec = state.done[id];
      if (rec && rec.course) out[id] = String(rec.course);
    });
    return out;
  }

  /* One sub-step ticked or unticked. It is the person's own record of half a step, kept beside the
     step it belongs to, and it does not mark the step done: half a step is not the step. */
  function toggleSub(id, index) {
    var rows = state.subs && state.subs[id];
    if (!rows || !rows[index]) return;
    pushUndo();
    rows[index].d = rows[index].d ? 0 : 1;
    var left = rows.filter(function (r) { return !r.d; }).length;
    save(); render();
    announce(left ? (rows[index].d ? 'Ticked: ' : 'Unticked: ') + rows[index].t + '. ' + left + ' of ' + rows.length + ' left on this step.'
      : 'Every part of that step is ticked. The step itself is still yours to mark done.', 'Undo', undo);
  }

  /* The achievements that count as proof of a box on this plan, folded into the done map.
   *
   * A box is ticked only when the plan already says which course that box is for - the record on
   * the step - and an achievement backs that same course. Nothing here decides what a completion
   * is; that rule lives in js/roadmap-achievement-ticks.js as a pure function over the done map,
   * and this is the one place the board hands it the three lists it needs. A tick this wrote is
   * recognisable by its proof prefix, so removing the achievement takes back exactly that tick and
   * leaves a tick the student made by hand alone.
   */
  function syncAchievementTicks() {
    var ticks = window.HYT_ACH_TICKS;
    if (!ticks || typeof ticks.reconcile !== 'function') return;
    /* Which course a box is for. A box the student named carries it on its tick; a box that IS one
       course - a catalogue course they added, or a step the ladder gives a single course - already
       says it, and reading only the tick meant an open box was never attributed to anything, so a
       proven completion had nothing to tick. A step listing two courses stays unattributed on
       purpose: naming either one would be naming a course he may never have opened. */
    var boxes = items().filter(function (c) { return c && !c.ach; }).map(function (c) {
      var rec = state.done && state.done[c.id];
      var course = (rec && rec.course) ? String(rec.course) : String(c.courseId || '');
      if (!course) course = onlyCourseOf(c);
      /* a box that IS a catalogue course - the student added it from the catalogue - carries its
         course in its own id: the box and the course are the same record */
      if (!course && byId(c.id)) course = String(c.id);
      return course ? { id: c.id, courseId: course } : null;
    }).filter(Boolean);
    var proofs = [];
    try {
      if (window.HYT_ACHIEVEMENTS && typeof window.HYT_ACHIEVEMENTS.roadmapItems === 'function') {
        proofs = window.HYT_ACHIEVEMENTS.roadmapItems().filter(function (a) {
          return a && a.courseId;
        }).map(function (a) {
          /* roadmapItems() names the box 'ach:<row id>'; the tick stores 'ach:' + what it is
             given, so passing the prefixed id wrote 'ach:ach:<row>' into the plan. The row id is
             what the proof names. */
          return { id: String(a.id).replace(/^ach:/, ''), courseId: String(a.courseId), at: a.at || '' };
        });
      }
    } catch (err) { proofs = []; }
    /* reconcile answers { done, changed } - the map and whether it moved. Assigning its answer
       straight to state.done put the wrapper where the map belongs, and every tick on the board
       read as undefined. */
    var out = ticks.reconcile(state.done || {}, boxes, proofs, today());
    if (out && out.changed && out.done) {
      /* applied, not saved: this runs inside a render, and a save there re-entered the render and
         rewrote the plan before the undrawn notice had been drawn. The tick is derived from the
         achievements, so it is recomputed on the next load and written by the next save. */
      state.done = out.done;
    }
  }

  function toggleDone(id) {
    var c = itemFor(id);
    if (!c) return;
    if (c.ach) {
      announce('An achievement is finished in the achievements section. This plan cannot reopen it.');
      return;
    }
    pushUndo();
    if (state.done[id]) {
      delete state.done[id];
      announce('Reopened: ' + c.title + ' is a plan again.', 'Undo', undo);
    } else {
      state.done[id] = { at: today(), proof: String(c.url || '').slice(0, 500) };
      /* The course the step is, when there is only one it can be: a step whose node lists a single
         course has no question to ask, and leaving it unnamed would withhold skills for a fact the
         ladder already answers. A node that lists two asks (see pickCourse) - naming either one
         without being told would be naming a course he may never have opened. */
      var only = onlyCourseOf(c);
      if (only) state.done[id].course = only;
      var n = layerOf(c);
      var after = only ? '' : ' Pick the course you did so it can earn its skills.';
      if (n && layerComplete(n)) announce('Marked done: ' + c.title + '. That finishes layer ' + n + ', so the plan marks it done.' + after, 'Undo', undo);
      else announce('Marked done: ' + c.title + '. It moves to Done.' + after, 'Undo', undo);
      if (!only && c.step) openSteps[id] = true;
    }
    save();
    render();
  }

  /* ── progress: how much of the plan is done ──────────────────────────────────────────
     A box the student marks done is a stored record - state.done[id] = { at, proof }, saved
     per account and per track - so "3 of 8 done" is a figure the records hold, not a number
     this file derived. It counts the plan's own boxes, the ones a student can mark done; an
     achievement is finished by definition and cannot be reopened, so it is in neither number,
     where it would otherwise read as a box forever undone. null when there is no plan, so a
     caller prints nothing rather than "0 of 0". */
  function progress() {
    var boxes = state.ids.map(itemFor).filter(function (c) { return c && !c.ach; });
    if (!boxes.length) return null;
    var done = boxes.filter(function (c) { return !!state.done[c.id]; }).length;
    return { done: done, total: boxes.length };
  }

  /**
   * Everything in the Done panel, newest first: the boxes the student marked done, then the
   * records their achievements section holds.
   * @returns {DoneRow[]} the rows, sorted by day and then by title
   */
  function doneList() {
    /** @type {DoneRow[]} */
    var rows = items().filter(function (c) { return !!state.done[c.id]; }).map(function (c) {
      return {
        id: c.id, title: c.title, own: !!c.own, step: !!c.step,
        layer: layerOf(c),
        layerName: (function () {
          var n = layerOf(c);
          if (!n) return '';
          var m = layerModel();
          for (var i = 0; i < m.layers.length; i++) if (m.layers[i].n === n) return m.layers[i].name;
          return 'Layer ' + n;
        })(),
        at: state.done[c.id].at,
        proof: state.done[c.id].proof || c.url || '',
        text: c.text || state.notes[c.id] || '',
        provider: c.provider || ''
      };
    });
    /* An achievement is finished by definition: it is a record the achievements section holds,
       with the evidence that put it there. It is listed here too, so the canvas and this panel
       say the same thing about the same record, and it is never reopened from here - its
       evidence belongs to that section, not to this plan. */
    ACH.forEach(function (c) {
      rows.push({
        id: c.id, title: c.title, own: false, step: false, record: true,
        layer: null, layerName: '',
        at: String(c.finished || '').slice(0, 10),
        proof: c.url || '', proofKind: c.proof || 'attached',
        text: '', provider: c.provider || ''
      });
    });
    return rows.sort(function (a, b) {
      if (a.at !== b.at) return a.at < b.at ? 1 : -1;
      return String(a.title).localeCompare(String(b.title));
    });
  }

  function doneChip(c) {
    var d = state.done[c.id];
    if (!d) return '';
    return '<span class="hyt-node-done"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg><span>Done</span>' +
      (d.at ? '<time datetime="' + esc(d.at) + '">' + esc(d.at) + '</time>' : '') + '</span>';
  }

  function doneButton(c) {
    if (c.ach) return '';
    var done = !!state.done[c.id];
    return '<button type="button" class="hyt-node-btn hyt-node-done-btn' + (done ? ' is-done' : '') + '" data-done="' + esc(c.id) +
      '" title="' + (done ? 'Mark this box not done' : 'Mark this box done') + '" aria-label="' +
      (done ? 'Mark ' + esc(c.title) + ' not done' : 'Mark ' + esc(c.title) + ' done') + '" aria-pressed="' + (done ? 'true' : 'false') + '">' +
      '<span class="hyt-node-btn-glyph" aria-hidden="true">' + (done ? '&#8634;' : '&#10003;') + '</span>' +
      '<span class="hyt-node-btn-word">' + (done ? 'Undo' : 'Done') + '</span></button>';
  }

  /* A course box can be put in a layer by hand because the catalogue has no layer to read.
     The select says "Not in a layer" until someone decides, and it never guesses. */
  function layerSelect(c) {
    if (c.step || c.ach) return '';
    var model = layerModel();
    if (!model.layers.length) return '';
    var cur = layerOf(c) || 0;
    var html = '<label class="hyt-node-layer"><span>Layer</span>' +
      '<select data-layer="' + esc(c.id) + '" aria-label="Layer for ' + esc(c.title) + '">' +
      '<option value="0"' + (cur ? '' : ' selected') + '>Not in a layer</option>';
    model.layers.forEach(function (l) {
      html += '<option value="' + l.n + '"' + (cur === l.n ? ' selected' : '') + '>' + l.n + '. ' + esc(l.name) + '</option>';
    });
    return html + '</select></label>';
  }

  /* The boxes on this plan that cannot be drawn: the course they name is not in the catalogue
     any more (or the step's ladder is gone). They are not a hole in the canvas to be tidied away,
     they are a save the person made that this page can no longer open. */
  function undrawnIds() {
    return state.ids.filter(function (id) {
      if (itemFor(id)) return false;
      var key = String(id);
      return key.indexOf('step:') !== 0 && key.indexOf('own-') !== 0;
    });
  }

  /* Says so, under the canvas, and lets the person decide. Before this, render() deleted those
     ids from the plan on its own next pass and saved the plan without them: a course that left
     the catalogue took the box with it, and nothing on the page ever mentioned it. */
  function syncUndrawn(undrawn) {
    var host = document.getElementById('hyt-rm-orphans');
    if (!host) return;
    host.textContent = '';
    if (!undrawn || !undrawn.length) { host.hidden = true; return; }
    host.hidden = false;
    var span = document.createElement('span');
    span.textContent = undrawn.length + (undrawn.length === 1
      ? ' box on this plan points at a course that is no longer in the catalog, so it is not drawn. The box is kept.'
      : ' boxes on this plan point at courses that are no longer in the catalog, so they are not drawn. The boxes are kept.');
    host.appendChild(span);
    var drop = document.createElement('button');
    drop.type = 'button';
    drop.className = 'hyt-status-action';
    drop.textContent = undrawn.length === 1 ? 'Remove it' : 'Remove them';
    drop.addEventListener('click', function () {
      var gone = undrawn.slice();
      pushUndo();
      state.ids = state.ids.filter(function (id) { return gone.indexOf(id) < 0; });
      gone.forEach(function (id) { delete state.pos[id]; });
      save();
      render();
      announce((gone.length === 1 ? 'Box removed from the plan.' : gone.length + ' boxes removed from the plan.'));
    });
    host.appendChild(drop);
  }

  function colorFor(track, isCurrent) {
    if (isCurrent) return CURRENT_COLOR;
    var h = 0;
    for (var i = 0; i < String(track).length; i++) h = (h * 31 + String(track).charCodeAt(i)) % 9973;
    return COLORS[h % COLORS.length];
  }
  function colorOf(item) {
    if (item.step) return CURRENT_COLOR;
    /* an achievement box is green when its issuer address was checked and blue when a
       certificate is only on file, so the colour on the canvas says the same thing as the
       chip inside the box and the pill in the achievements card */
    if (item.ach) return item.proof === 'checked' ? 'var(--state-ok)' : 'var(--state-info)';
    return colorFor(item.track || 'other', !item.own && item.track === state.track);
  }

  /* Every transition on this canvas asks the same question the other canvases ask: HYT_MOTION
     answers for the in-app switch and the device preference together, so nothing here animates
     for someone who asked for less motion. */
  function motionOff() {
    if (window.HYT_MOTION && typeof window.HYT_MOTION.reduced === 'function') return window.HYT_MOTION.reduced();
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /* a card that has just joined the plan settles into the spot it landed in */
  function arrive(id) {
    if (motionOff()) return;
    var node = nodeEls[id];
    if (!node) return;
    node.classList.remove('is-arriving');
    void node.offsetWidth;
    node.classList.add('is-arriving');
    setTimeout(function () { if (node) node.classList.remove('is-arriving'); }, 420);
  }

  /* boxes moving to new places in one motion, rather than jumping there */
  function withMove(fn) {
    var world = el.world;
    if (!motionOff() && world) {
      world.classList.add('hyt-moving');
      setTimeout(function () { world.classList.remove('hyt-moving'); }, 320);
    }
    fn();
  }

  function announce(text, actionLabel, action) {
    var status = document.getElementById('hyt-rm-status');
    if (!status) return;
    status.textContent = '';
    var span = document.createElement('span');
    span.textContent = text;
    status.appendChild(span);
    if (actionLabel && action) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'hyt-status-action';
      b.textContent = actionLabel;
      b.addEventListener('click', action);
      status.appendChild(b);
    }
  }

  /* ── undo: one snapshot per change, the last 20 kept ─────────────────────── */

  /* Undo carries the plan, not a list of fields written beside it. That list had lost the shapes,
     the texts and the ink - so a stroke could not be taken back at all, and the same hand-written
     habit is what had already cost the save side four fields. Whatever the plan carries is what an
     undo carries, minus the stamp the save writes: one rule, in the same place as the fingerprint. */
  function snapshot() {
    return planSnapshot(state);
  }
  function pushUndo() {
    undoStack.push(snapshot());
    if (undoStack.length > 20) undoStack.shift();
    /* A new change is a new present: whatever was taken back can no longer be redone onto it. */
    redoStack.length = 0;
    syncHistory();
  }
  function restore(raw) {
    var snap;
    try { snap = JSON.parse(raw); } catch (e) { return false; }
    /* the same walk, the other way: every field the plan has takes the snapshot's value, and a field
       the snapshot does not carry goes back to what a blank plan holds rather than keeping a value
       nobody asked for */
    var base = blank();
    Object.keys(base).forEach(function (k) {
      state[k] = Object.prototype.hasOwnProperty.call(snap, k) ? snap[k] : base[k];
    });
    save(); render();
    return true;
  }
  function undo() {
    var raw = undoStack.pop();
    if (!raw) { syncHistory(); announce('Nothing to undo.'); return; }
    redoStack.push(snapshot());
    if (!restore(raw)) return;
    syncHistory();
    announce('Undone.', redoStack.length ? 'Redo' : '', redoStack.length ? redo : null);
  }
  /* Redo is the same snapshot walked the other way: the state before the undo goes back on the undo
     stack, so a redo can itself be undone. It is built here rather than left out, because an undo
     button beside a hole is a worse bar than no button. */
  function redo() {
    var raw = redoStack.pop();
    if (!raw) { syncHistory(); announce('Nothing to redo.'); return; }
    undoStack.push(snapshot());
    if (undoStack.length > 20) undoStack.shift();
    if (!restore(raw)) return;
    syncHistory();
    announce('Redone.', undoStack.length ? 'Undo' : '', undoStack.length ? undo : null);
  }
  /* The two buttons say whether they can act. A button that looks pressable and answers "nothing to
     undo" is a control that lied about the state of the page. */
  function syncHistory() {
    var u = document.getElementById('hyt-undo');
    var r = document.getElementById('hyt-redo');
    if (u) u.disabled = !undoStack.length;
    if (r) r.disabled = !redoStack.length;
  }

  /* ── the canvas tools: connect, number, erase, cut ──────────────────────────
     Four presses for the four mistakes a person makes while arranging a plan by hand. They act on
     the plan on this canvas and on the person's own record of it, and on nothing else: the ladder a
     track ships lives in frontend/data and is read here, never written. A shipped track's ladder is
     data; what these four change is his plan, which is his.

     Each one takes exactly one snapshot before it changes anything, so the page's own Undo takes the
     whole press back in one step - a bulk connect of thirteen boxes is one undo, not thirteen. */

  /* The order the boxes are drawn in: rows top to bottom, and left to right inside a row. Read off
     the drawing rather than off state.ids, because that is the order the person can see and check in
     any of the three layouts. A plan drawn as bands (Layers) has no box of its own to measure, so it
     falls back to the plan's own order, which is the order those bands are laid out in. */
  function orderOnScreen() {
    var rows = [];
    stepIds().forEach(function (id) {
      var node = nodeEls[id];
      if (!node || typeof node.getBoundingClientRect !== 'function') return;
      var r = node.getBoundingClientRect();
      if (!r.height) return;
      rows.push({ id: id, top: Math.round(r.top), left: Math.round(r.left), h: Math.round(r.height) });
    });
    if (rows.length < 2) return stepIds();
    var sorted = rows.slice().sort(function (a, b) { return a.top - b.top || a.left - b.left; });
    var out = [], line = [], lineTop = null, tol = 0;
    function flush() {
      line.sort(function (a, b) { return a.left - b.left; });
      line.forEach(function (x) { out.push(x.id); });
      line = [];
    }
    sorted.forEach(function (r) {
      /* half a box is the tolerance: two boxes on the same row are never half a card apart
         vertically, and two rows never overlap by that much, whatever the zoom */
      var t = Math.max(8, Math.round(r.h * 0.5));
      if (lineTop === null) { lineTop = r.top; tol = t; }
      if (Math.abs(r.top - lineTop) > tol) { flush(); lineTop = r.top; tol = t; }
      line.push(r);
    });
    flush();
    return out;
  }

  function renumberInOrder() {
    var order = orderOnScreen();
    if (!order.length) {
      announce('There is no box on this plan to number. Add a box and it takes a number of its own.');
      return false;
    }
    var same = order.every(function (id, i) { return numOf(id) === i + 1; });
    if (same) {
      announce(order.length === 1
        ? 'One box, and it is already number 1.'
        : 'The boxes are already numbered 1 to ' + order.length + ' in the order they sit.');
      return false;
    }
    pushUndo();
    order.forEach(function (id, i) { state.nums[id] = i + 1; });
    /* a number is never handed to a different box by itself; this press is the person asking for
       the sequence to be rewritten, so the next new box continues after the last one here */
    state.seq = order.length;
    save(); render();
    announce('Renumbered ' + order.length + (order.length === 1 ? ' box' : ' boxes') +
      ' in the order they sit on the canvas: 1 at the top left.', 'Undo', undo);
    return true;
  }

  function connectInNumberOrder() {
    var numbered = stepIds().filter(function (id) { return numOf(id) > 0; })
      .sort(function (a, b) { return numOf(a) - numOf(b); });
    if (numbered.length < 2) {
      announce('Two numbered boxes are needed to join a sequence. Number the boxes first, then press this.');
      return false;
    }
    var pairs = [], already = 0;
    for (var i = 1; i < numbered.length; i += 1) {
      var from = numbered[i - 1], to = numbered[i];
      /* a pair that is already joined either way is left alone: an arrow back the other way is a
         different claim, and drawing both would say the two boxes come before each other */
      if (hasEdge(from, to) || hasEdge(to, from)) { already += 1; continue; }
      pairs.push([from, to]);
    }
    if (!pairs.length) {
      announce('Every pair of numbered boxes is already joined, so there is nothing to connect.');
      return false;
    }
    pushUndo();
    pairs.forEach(function (p) {
      /* the same rule the Join row uses: a meaning is only kept when the data backs it for this
         pair, and two steps in number order do carry "comes before" */
      var rel = relationsFor(p[0], p[1]).some(function (k) { return k.rel === 'order'; }) ? 'order' : '';
      /* chain: false is written out, not left to the default. adopt() reads an arrow between two
         steps with no chain flag as one the page drew for the ladder, and a plan that is a seeded
         ladder hides those: the lines this press drew would be gone on the next reload. These are
         the person's arrows, so they say so. */
      state.edges.push({ id: newEdgeId(), from: p[0], to: p[1], rel: rel, chain: false });
    });
    save(); render();
    announce('Joined ' + pairs.length + (pairs.length === 1 ? ' pair' : ' pairs') +
      ' of numbered boxes, ' + numOf(numbered[0]) + ' first' +
      (already ? '. ' + already + ' pair' + (already === 1 ? ' was' : 's were') + ' already joined' : '') +
      '.', 'Undo', undo);
    return true;
  }

  /* Erase and Scissors are modes rather than presses: the person arms one, does it to the box or the
     line they mean, and it stays armed until they say otherwise, so a run of mistakes is a run of
     clicks. Escape, or the same button, stops it. */
  function setErase(on) {
    eraseArmed = !!on;
    if (eraseArmed) disarmInk();
    if (eraseArmed && cutArmed) cutArmed = false;
    syncTools();
    if (eraseArmed) {
      announce('Erase: click a box to take it off your plan. Escape, or the same button, stops erasing.');
    } else if (!cutArmed) {
      announce('Erase off.');
    }
  }

  function setCut(on) {
    var next = !!on;
    if (next && !edgesToDraw().length) {
      announce('There is no line on this plan to cut. Auto-connect draws the numbered sequence, or drag a box\u2019s dot onto another box.');
      return;
    }
    cutArmed = next;
    if (cutArmed && eraseArmed) eraseArmed = false;
    syncTools();
    if (cutArmed) {
      announce('Scissors: click a line to cut it. Escape, or the same button, stops cutting.');
    } else if (!eraseArmed) {
      announce('Scissors off.');
    }
  }

  function syncTools() {
    var erase = document.getElementById('hyt-tool-erase');
    var cut = document.getElementById('hyt-tool-cut');
    if (erase) {
      erase.setAttribute('aria-pressed', eraseArmed ? 'true' : 'false');
      erase.classList.toggle('is-on', eraseArmed);
    }
    if (cut) {
      cut.setAttribute('aria-pressed', cutArmed ? 'true' : 'false');
      cut.classList.toggle('is-on', cutArmed);
    }
    if (el.cv) {
      el.cv.classList.toggle('erasing', eraseArmed);
      el.cv.classList.toggle('cutting', cutArmed);
    }
  }

  /* One tooltip for the whole page, drawn by us rather than by the browser.
     The bar scrolls sideways on a phone, and a browser title tooltip cannot be styled, is drawn
     after a second's delay and sits wherever the pointer is. This one says the name, the one line
     and the shortcut, in the product's own type, above the control it belongs to, and it goes as
     soon as the pointer does. The accessible name stays the button's aria-label; this is the same
     words made visible. */
  function installTooltips() {
    var bubble = document.createElement('div');
    bubble.className = 'hyt-tip';
    bubble.setAttribute('role', 'tooltip');
    bubble.hidden = true;
    document.body.appendChild(bubble);

    function show(host) {
      var text = host.getAttribute('data-tip');
      if (!text) return;
      bubble.textContent = text;
      bubble.hidden = false;
      var r = host.getBoundingClientRect();
      var b = bubble.getBoundingClientRect();
      var left = r.left + r.width / 2 - b.width / 2;
      left = Math.max(8, Math.min(left, window.innerWidth - b.width - 8));
      var top = r.top - b.height - 8;
      if (top < 8) top = r.bottom + 8;
      bubble.style.left = Math.round(left) + 'px';
      bubble.style.top = Math.round(top) + 'px';
    }
    function hide() { bubble.hidden = true; }

    document.addEventListener('pointerover', function (e) {
      var host = e.target && e.target.closest ? e.target.closest('[data-tip]') : null;
      if (host) show(host); else hide();
    });
    document.addEventListener('pointerout', function (e) {
      var host = e.target && e.target.closest ? e.target.closest('[data-tip]') : null;
      if (host) hide();
    });
    document.addEventListener('focusin', function (e) {
      var host = e.target && e.target.closest ? e.target.closest('[data-tip]') : null;
      if (host) show(host);
    });
    document.addEventListener('focusout', hide);
    window.addEventListener('scroll', hide, true);
    window.HYT_TIP = { show: show, hide: hide, node: bubble };
  }

    /**
   * Wire the toolbar once: the tools, the modes and the press handler.
   * @type {(() => void) & {done: boolean}} the function, and the flag that says it has run
   */
  var wireTools = Object.assign(function() {
    var undoBtn = document.getElementById('hyt-undo');
    var redoBtn = document.getElementById('hyt-redo');
    var joinBtn = document.getElementById('hyt-tool-join');
    if (undoBtn && !undoBtn.getAttribute('data-hyt-wired')) {
      undoBtn.setAttribute('data-hyt-wired', '1');
      undoBtn.addEventListener('click', function () { undo(); });
    }
    if (redoBtn && !redoBtn.getAttribute('data-hyt-wired')) {
      redoBtn.setAttribute('data-hyt-wired', '1');
      redoBtn.addEventListener('click', function () { redo(); });
    }
    /* The Join row is the visible way to draw an arrow, so it has a tool on the bar that opens and
       closes it rather than a control that only exists somewhere below the fold. */
    if (joinBtn && !joinBtn.getAttribute('data-hyt-wired')) {
      joinBtn.setAttribute('data-hyt-wired', '1');
      joinBtn.addEventListener('click', function () {
        var bar = document.getElementById('hyt-join-bar');
        if (!bar) return;
        var closed = bar.classList.toggle('is-collapsed');
        joinBtn.setAttribute('aria-expanded', closed ? 'false' : 'true');
        joinBtn.classList.toggle('is-on', !closed);
        if (!closed) { var from = document.getElementById('hyt-join-from'); if (from) from.focus(); }
      });
    }
    /* The numbers switch, as a tool on the strip. It writes the same checkbox the rest of the page
       reads, so there is one setting and two ways to see it rather than two settings. */
    var numbersBtn = document.getElementById('hyt-numbers-toggle');
    var numbersBox = document.getElementById('hyt-setting-numbers');
    if (numbersBtn && numbersBox && !numbersBtn.getAttribute('data-hyt-wired')) {
      numbersBtn.setAttribute('data-hyt-wired', '1');
      /* The button reads the plan, not the hidden checkbox: the checkbox is painted from the plan a
         moment later than this runs, so at boot it is unchecked while the plan shows numbers. */
      var paintNumbers = function () {
        var on = state.showNums !== false;
        numbersBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
        numbersBtn.classList.toggle('is-on', on);
      };
      paintNumbers();
      numbersBtn.addEventListener('click', function () {
        /* one control, two states: turning the numbers on numbers the boxes in the order they sit
           on the board, and turning them off takes the numbers away. The "#" that used to renumber
           on its own is gone - it did the same thing this does on its way on, and two controls for
           one setting was what made the row read as a duplicate. */
        var turningOn = state.showNums === false;
        numbersBox.checked = turningOn;
        numbersBox.dispatchEvent(new Event('change', { bubbles: true }));
        if (turningOn) renumberInOrder();
        paintNumbers();
      });
      numbersBox.addEventListener('change', paintNumbers);
      document.addEventListener('hyt:roadmap-change', paintNumbers);
    }
    var connect = document.getElementById('hyt-tool-connect');
    var erase = document.getElementById('hyt-tool-erase');
    var cut = document.getElementById('hyt-tool-cut');
    if (connect && !connect.getAttribute('data-hyt-wired')) {
      connect.setAttribute('data-hyt-wired', '1');
      connect.addEventListener('click', function () { setDrawNote(false); connectInNumberOrder(); });
    }
    /* The five plain shapes are not buttons in this row any more: they are the list behind the
       shapes door, wired once in bindShapesMenu, and a shape pressed there arms the same tool this
       loop used to arm. One door, one place that listens for it. */
    bindShapesMenu();
    bindPen();
    var textTool = document.getElementById('hyt-tool-text');
    if (textTool && !textTool.getAttribute('data-hyt-wired')) {
      textTool.setAttribute('data-hyt-wired', '1');
      textTool.addEventListener('click', function () { setTextTool(!textArmed); });
    }
    if (erase && !erase.getAttribute('data-hyt-wired')) {
      erase.setAttribute('data-hyt-wired', '1');
      erase.addEventListener('click', function () { setDrawNote(false); setErase(!eraseArmed); });
    }
    if (cut && !cut.getAttribute('data-hyt-wired')) {
      cut.setAttribute('data-hyt-wired', '1');
      cut.addEventListener('click', function () { setDrawNote(false); setCut(!cutArmed); });
    }
    if (wireTools.done) return;
    wireTools.done = true;
    /* The modes are read on the way down, before any box or line sees the press: an armed eraser
       must not also start a drag, and an armed pair of scissors must not open the courses of the box
       it was clicked over. The listener sits on the document so it runs ahead of the canvas, the
       boxes and the arrows, whichever of them the press landed on. */
    document.addEventListener('pointerdown', function (e) {
      /* A press anywhere else commits the text being edited. The canvas swallows the press (it
         preventDefaults so a drag does not select the page), which means focus never moves and
         blur never fires - so leaving the text is read here, from the press itself. */
      var editingText = document.querySelector('.hyt-text.is-editing');
      if (editingText && e.target && e.target.closest && !e.target.closest('.hyt-text')) {
        commitText(editingText.getAttribute('data-text'));
      }
      if (shapeArmed) {
        var hostS = document.getElementById('hyt-graph');
        if (!hostS || !hostS.contains(e.target) || !e.target.closest) return;
        /* a press on something already on the board belongs to that thing, not to a new shape */
        if (e.target.closest('.hyt-cnode') || e.target.closest('.hyt-note') || e.target.closest('.hyt-text') || e.target.closest('.hyt-shape')) return;
        e.preventDefault();
        e.stopPropagation();
        var penAt = worldPoint(e.clientX, e.clientY);
        addShapeAt(shapeArmed, penAt);
        setShapeTool('');
        return;
      }
      if (textArmed) {
        var hostT = document.getElementById('hyt-graph');
        if (!hostT || !hostT.contains(e.target) || !e.target.closest) return;
        /* a press on a box, a note or a text object is not a placement: it belongs to that object */
        if (e.target.closest('.hyt-cnode') || e.target.closest('.hyt-note') || e.target.closest('.hyt-text')) return;
        e.preventDefault();
        e.stopPropagation();
        addTextAt(worldPoint(e.clientX, e.clientY));
        setTextTool(false);
        return;
      }
      /* a press on the board with nothing armed puts the panel away - a press on the panel itself
         is that panel being used, and must not close it */
      var hostClear = document.getElementById('hyt-graph');
      if (!eraseArmed && !cutArmed && shapeSelected && hostClear && hostClear.contains(e.target)
          && e.target.closest && !e.target.closest('.hyt-shape')) selectShape('');
      if (!eraseArmed && !cutArmed) return;
      var host = document.getElementById('hyt-graph');
      if (!host || !host.contains(e.target) || !e.target.closest) return;
      var hitEdge = e.target.closest('.hyt-edge-hit');
      var note = e.target.closest('.hyt-note');
      var box = e.target.closest('.hyt-cnode');
      /* ink is something the eraser can take: a drawing with no way out is a drawing nobody dares
         make. The path only answers the pointer while the eraser is armed, so a stroke under a card
         cannot swallow the card's own press. */
      var ink = e.target.closest('.hyt-ink');
      if (ink && !cutArmed) {
        e.preventDefault(); e.stopPropagation();
        removeStroke(ink.getAttribute('data-ink'));
        return;
      }
      if (cutArmed) {
        if (hitEdge) {
          e.preventDefault(); e.stopPropagation();
          var group = hitEdge.closest('.hyt-edge');
          var edgeId = group ? group.getAttribute('data-edge') : '';
          if (edgeId) removeEdge(edgeId, true);
          return;
        }
        if (note || box) {
          e.preventDefault(); e.stopPropagation();
          announce('Scissors cut a line, not a box. Click a line between two boxes, or press the button again to stop cutting.');
        }
        return;
      }
      if (!note && !box) return;
      e.preventDefault(); e.stopPropagation();
      if (note) { removeNote(note.getAttribute('data-note')); return; }
      var id = box.getAttribute('data-id');
      var c = itemFor(id);
      if (!c) return;
      if (c.ach) {
        announce('An achievement is a record, not a plan box: Erase leaves it where it is. Remove it from the achievements section instead.');
        return;
      }
      removeNode(id);
    }, true);
    /* Escape stops a mode before it leaves full screen: a person who armed the eraser and changed
       their mind must not be thrown out of the plan for pressing the one key that stops things. */
    /* The five shape tools answer to the keys a drawing tool answers to: r, d, o, l, a. They are
       inert while a field has the caret, while a dialog is open, and with a modifier held, so typing
       "a" in a note is a letter and not a tool. Escape still puts the armed tool down. */
    document.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var key = String(e.key || '').toLowerCase();
      var kind = { r: 'rect', d: 'diamond', o: 'ellipse', l: 'line', a: 'arrow' }[key];
      if (!kind) return;
      var t = e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) return;
      if (document.querySelector('dialog[open]')) return;
      var host = document.getElementById('hyt-graph');
      if (!host) return;
      e.preventDefault();
      setShapeTool(kind);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' && e.key !== 'Esc') return;
      /* A floating list is the first thing Escape puts away: it is what is on top of the page, and
         a person who opened it to look and changed their mind keeps the tool they had armed. */
      if (shapesSheetEl && !shapesSheetEl.hidden) { e.preventDefault(); e.stopPropagation(); closeShapes(); return; }
      if (textArmed) { e.preventDefault(); e.stopPropagation(); setTextTool(false); return; }
      if (!eraseArmed && !cutArmed) return;
      e.preventDefault(); e.stopPropagation();
      if (eraseArmed) setErase(false);
      if (cutArmed) setCut(false);
    }, true);
  }, { done: false })

  /* ── node markup ─────────────────────────────────────────────────────────── */

  var PORT_SVG = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h12"/><path d="m12 7 5 5-5 5"/></svg>';

  /* the provider's mark, through the same helper every other card on the site
     uses, so a missing logo degrades to a monogram exactly as it does there */
  function logoFileFor(provider) {
    var files = window.HYT_LOGO_FILES || {};
    var key = String(provider || '').trim().toLowerCase();
    if (!key) return '';
    if (files.byName && files.byName[key]) return files.byName[key];
    var slug = key.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (files.bySlug && files.bySlug[slug]) return files.bySlug[slug];
    if (files.bySlug && files.bySlug[key]) return files.bySlug[key];
    return '';
  }

  function monogramOf(name) {
    /* The rule is card-identity.js's, read at this chip's size: the step chip drew MIT for a
       provider the card above it drew MI for, because the two kept their own function. */
    if (window.HYT_CARD_IDENTITY && typeof window.HYT_CARD_IDENTITY.initials === 'function') {
      return window.HYT_CARD_IDENTITY.initials(name, { max: 3 });
    }
    var words = String(name || 'HYT').replace(/[^A-Za-z0-9\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
    return (words[0] || 'HYT').slice(0, 3).toUpperCase();
  }

  /* the provider's mark, from the repo's own provider-to-file map (the files
     every other card on the site uses), and initials when the map has none */
  // a mark that turns into a dark block at chip size is worse than the name in type
  var NAME_ONLY_LOGOS = { 'Massachusetts Institute of Technology': 1 };

  function logoHtml(c) {
    var provider = String(c.provider || '').trim();
    if (!provider) return '';
    if (NAME_ONLY_LOGOS[provider]) return '';
    var file = logoFileFor(provider);
    if (!file) {
      return '<span class="hyt-step-logo hyt-step-mono" data-provider="' + esc(provider) + '" title="' + esc(provider) + '" aria-hidden="true">' + esc(monogramOf(provider)) + '</span>';
    }
    var src = '../assets/logos/' + encodeURIComponent(file);
    var fallback = '';
    try {
      if (window.HYT_LOGOS && typeof window.HYT_LOGOS.getLogoForProvider === 'function') {
        fallback = window.HYT_LOGOS.getLogoForProvider(provider, '') || '';
        // some repo files are thumbnails too small to read; the site already keeps a
        // wordmark under the provider's short name, so try that before giving up
        var ac = acronymOf(provider);
        if (ac) {
          var acFile = window.HYT_LOGOS.getLogoForProvider(ac, '') || '';
          if (acFile && acFile.indexOf(file) < 0) fallback = acFile;
        }
      }
    } catch (e) { fallback = ''; }
    if (fallback && fallback.indexOf(file) >= 0) fallback = '';
    return '<span class="hyt-step-logo" data-provider="' + esc(provider) + '" title="' + esc(provider) + '"><img class="hyt-step-img" src="' + src + '"' +
      (fallback ? ' data-fallback="' + esc(fallback) + '"' : '') + ' alt="" loading="lazy"></span>';
  }

  // "Massachusetts Institute of Technology" -> "MIT", for the short-name logo lookup
  function acronymOf(name) {
    var words = String(name || '').replace(/[^A-Za-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
    words = words.filter(function (w) { return !/^(of|the|and|for|de|du|at|in)$/i.test(w); });
    if (words.length < 2) return '';
    var ac = words.map(function (w) { return w.charAt(0); }).join('').toUpperCase();
    return ac.length >= 2 && ac.length <= 6 ? ac : '';
  }

  function logoToMonogram(img) {
    var host = img.parentElement;
    if (!host) return;
    host.className = 'hyt-step-logo hyt-step-mono';
    host.textContent = monogramOf(host.getAttribute('data-provider') || '');
  }

  /* the repo's slug file wins; if that file is too small to read at chip size,
     the site's own curated file for the provider is tried before initials */
  function wireLogoImg(img) {
    function apply() {
      var nat = img.naturalWidth;
      var box = img.getBoundingClientRect().width;
      // an svg can report no intrinsic width and still draw fine: judge by its box
      if (!nat && !(img.complete && box > 4)) { logoToMonogram(img); return; }
      if (nat && nat < 48) {
        var alt = img.getAttribute('data-fallback');
        if (alt) { img.removeAttribute('data-fallback'); img.setAttribute('src', alt); }
      }
    }
    img.addEventListener('error', function () { logoToMonogram(img); });
    img.addEventListener('load', apply);
    if (img.complete) apply();
  }

  /* A step card is a course box like any other box on the plan, so it carries the same two things
     a course box carries and it did not: its own note, written by the person and shown under the
     card, and the control that adds the next box after it. Its chevron already opens the panel
     with the courses in the step; the panel now carries the note as well, so opening a box shows
     everything about it in one place. Draw-arrow and mark-done are untouched. */
  /* Which course the step's skills came from, on the box itself.
   *
   * A done step that has not named a course says so, in its own words, and carries the control that
   * answers it - the choice is reachable at any time from the step, not only at the moment it was
   * marked, because a prompt somebody dismissed is not a fact they lost. A step whose course is
   * named prints that course, so the award can always be traced to the box it came from. */
  function stepCourseLine(c) {
    if (!c || !c.step || !state.done[c.id]) return '';
    var chosen = courseRowOf(c, courseOfStep(c.id));
    if (chosen) {
      return '<p class="hyt-node-course">Course you did: <strong>' + esc(chosen.title) + '</strong></p>';
    }
    /* A step that lists a single course already has its answer (onlyCourseOf records it when it is
       marked), so an unnamed box here is one of two things: a node with two courses, or a step
       marked done before this shipped. Both are answered the same way. */
    return '<p class="hyt-node-course is-open">Which course did you do? ' +
      '<button type="button" class="hyt-node-pick-open" data-openstep="' + esc(c.id) + '">Pick it</button>' +
      ' so the step can earn its skills.</p>';
  }

  /* One row of a step's course list: the course, and the control that names it as the one he did.
     The row he named says so instead of offering the control again. */
  function courseRowHtml(step, course) {
    var chosen = String(courseOfStep(step.id)) === String(course.id);
    return '<a href="details.html?id=' + encodeURIComponent(course.id) + '">' + esc(course.title) +
      '<span>' + esc(course.provider || '') + '</span></a>' +
      (chosen
        ? '<span class="hyt-node-course-yours">The one you did</span>'
        : '<button type="button" class="hyt-node-pick" data-pick="' + esc(step.id) + '" data-course="' + esc(course.id) + '"' +
          ' title="This is the course I did" aria-label="This is the course I did: ' + esc(course.title) + '">I did this</button>');
  }

  /* ── the five a step carries ─────────────────────────────────────────────────
     The note is `state.notes` and the done toggle is `state.done`; both were here before this.
     These three were not: the one date the step is due, the proof that it is finished, and the
     sub-steps that break it in two. All three are drawn on the step itself, not on the canvas
     toolbar, because they are facts about this step and not about the board. */

  function readableDate(iso) {
    var parts = String(iso || '').split('-');
    if (parts.length !== 3) return String(iso || '');
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    try { return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return String(iso); }
  }

  /* A step that is done is never overdue: finishing late is finishing, and the record already says
     the day it was marked. */
  function dueLine(c) {
    var d = state.due[c.id];
    if (!d) return '';
    var done = !!state.done[c.id] || !!c.ach;
    var overdue = !done && d < today();
    return '<p class="hyt-node-due' + (overdue ? ' is-overdue' : '') + '">' +
      '<span class="hyt-node-due-word">' + (overdue ? 'Overdue' : 'Due') + '</span>' +
      '<time datetime="' + esc(d) + '">' + esc(readableDate(d)) + '</time></p>';
  }

  function proofOf(id) {
    var rec = state.done[id];
    return String((state.proof && state.proof[id]) || (rec && rec.proof) || '').trim();
  }

  /* The proof is the address the person gave: a page that shows the work, or a picture of it. It is
     drawn as the link it is, with the site's name, so pressing it opens what they meant to show. */
  function proofLine(c) {
    var u = proofOf(c.id);
    if (!u) return '';
    /* A tick written by an achievement carries 'ach:<row id>', not an address. Read as a URL it
       parsed to an empty host and a dead 'ach:' link, so the card drew the word Proof over nothing:
       a section promising evidence and showing none. The proof of that tick is the achievement, so
       the line names the page the achievement was proven at when there is one. */
    if (u.indexOf('ach:') === 0) {
      var row = u.replace(/^ach:/, '').replace(/^ach:/, '');
      var rec = null;
      try {
        var proofs = window.HYT_ACHIEVEMENTS && typeof window.HYT_ACHIEVEMENTS.roadmapItems === 'function'
          ? window.HYT_ACHIEVEMENTS.roadmapItems() : [];
        rec = (proofs || []).filter(function (a) {
          return a && String(a.id).replace(/^ach:/, '') === row;
        })[0] || null;
      } catch (err) { rec = null; }
      var link = rec && rec.url ? String(rec.url) : '';
      if (link) {
        var where = link;
        try { where = new URL(link).host.replace(/^www\./, ''); } catch (e) { where = 'the link you gave'; }
        return '<a class="hyt-node-proof" href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">' +
          '<span class="hyt-node-proof-word">Proof</span><span class="hyt-node-proof-host">' + esc(where) + '</span></a>';
      }
      return '<span class="hyt-node-proof is-achievement">' +
        '<span class="hyt-node-proof-word">Proof</span><span class="hyt-node-proof-host">' +
        esc((rec && rec.provider) || 'achievement') + '</span></span>';
    }
    var host = u;
    try { host = new URL(u).host.replace(/^www\./, ''); } catch (e) { host = 'the link you gave'; }
    return '<a class="hyt-node-proof" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' +
      '<span class="hyt-node-proof-word">Proof</span><span class="hyt-node-proof-host">' + esc(host) + '</span></a>';
  }

  /* A step broken into two. The rows live on the card - no layer, no number, no course - because
     the whole point is to break a step in two without adding a layer, and each row is ticked where
     it is read. */
  function subsHtml(c) {
    var rows = (state.subs && state.subs[c.id]) || [];
    if (!rows.length) return '';
    return '<ul class="hyt-subs" aria-label="Sub-steps of ' + esc(c.title) + '">' + rows.map(function (r, i) {
      return '<li class="hyt-sub' + (r.d ? ' is-done' : '') + '">' +
        '<button type="button" class="hyt-sub-tick" data-sub="' + esc(c.id) + '" data-subi="' + i + '"' +
        ' aria-pressed="' + (r.d ? 'true' : 'false') + '" aria-label="' + (r.d ? 'Mark not done: ' : 'Mark done: ') + esc(r.t) + '">' +
        (r.d ? '&#10003;' : '') + '</button>' +
        '<span class="hyt-sub-title">' + esc(r.t) + '</span></li>';
    }).join('') + '</ul>';
  }

  function pictureMap(plan, ids) {
    var found = Object.create(null), map = plan && plan.proofMedia;
    if (!map || typeof map !== 'object') return found;
    ids.forEach(function (id) {
      var value = Object.prototype.hasOwnProperty.call(map, id) && map[id];
      if (typeof value === 'string' && /^[A-Za-z0-9_-]{22}$/.test(value)) found[id] = value;
    });
    return found;
  }

  function proofPictureHtml(c) {
    var id = state.proofMedia[c.id];
    if (!id || !apiBase() || !hasToken() || stateOwner !== userKey()) return '';
    return '<figure class="hyt-step-proof-picture"><img data-proof-picture="' + esc(id) +
      '" alt="Picture proof for ' + esc(c.title) + '"><figcaption>Picture proof</figcaption></figure>';
  }

  function readProofPicture(img) {
    if (img.dataset.requested || !hasToken() || stateOwner !== userKey()) return;
    var owner = stateOwner;
    img.dataset.requested = '1';
    window.fetch(apiBase() + '/roadmap/proof/' + encodeURIComponent(img.dataset.proofPicture), {
      headers: apiHeaders(), cache: 'no-store'
    }).then(function (res) {
      if (!res.ok) throw new Error('Picture unavailable');
      return res.blob();
    }).then(function (blob) {
      if (!img.isConnected || owner !== userKey()) return;
      var objectUrl = URL.createObjectURL(blob);
      var release = function () { URL.revokeObjectURL(objectUrl); };
      img.addEventListener('load', release, { once: true });
      img.addEventListener('error', release, { once: true });
      img.src = objectUrl;
    }).catch(function () {
      if (img.isConnected && owner === userKey()) img.closest('figure').querySelector('figcaption').textContent = 'Picture unavailable';
    });
  }

  function addProofPictureField(form, dialog, plan, step) {
    var field = document.createElement('div');
    field.className = 'hyt-step-picture-field';
    field.innerHTML = '<label><span>Proof picture</span><input type="file" accept="image/png,image/jpeg,image/webp" name="proofPicture"></label>' +
      '<p role="status"></p>' + (plan.proofMedia[step] ? '<label class="hyt-step-picture-remove"><input type="checkbox" name="removeProofPicture"> Remove saved picture</label>' : '');
    form.insertBefore(field, form.querySelector('.hyt-node-edit-actions'));
    var input = field.querySelector('input[type="file"]');
    var remove = field.querySelector('input[type="checkbox"]');
    var status = field.querySelector('[role="status"]');
    var submit = form.querySelector('button[type="submit"]');
    var cancel = form.querySelector('.hyt-node-edit-cancel');
    var allowed = Boolean(apiBase() && hasToken() && plan.projectId && !plan.draft && userKey() === stateOwner);
    input.disabled = !allowed;
    if (remove) remove.disabled = !allowed;
    status.textContent = allowed ? 'PNG, JPEG or WebP, up to 2 MB. Only you can see this picture.' : 'Save this project to your account before adding a picture.';
    var working = false, completed = false;
    dialog.addEventListener('cancel', function (e) { if (working) e.preventDefault(); });
    return function () {
      var file = input.files && input.files[0];
      if (!allowed || completed || (!file && !(remove && remove.checked))) return false;
      if (working) return true;
      if (file && (!/^(image\/(png|jpeg|webp))$/.test(file.type) || file.size > 2 * 1024 * 1024)) {
        status.textContent = 'Choose a PNG, JPEG or WebP picture of 2 MB or less.';
        return true;
      }
      var owner = userKey(), headers = apiHeaders();
      if (file) headers['Content-Type'] = file.type;
      working = true;
      submit.disabled = cancel.disabled = input.disabled = true;
      if (remove) remove.disabled = true;
      status.textContent = file ? 'Uploading picture...' : 'Removing picture...';
      var url = apiBase() + '/roadmap/projects/' + encodeURIComponent(plan.projectId) + '/proof/' + encodeURIComponent(step);
      window.fetch(url, { method: file ? 'PUT' : 'DELETE', headers: headers, body: file || undefined }).then(function (res) {
        return res.json().then(function (body) {
          if (!res.ok || !body.success) throw new Error(body.message || 'The picture was not saved. Try again.');
          return body;
        });
      }).then(function (body) {
        if (plan !== state || owner !== userKey()) { dialog.close(); return; }
        if (body.mediaId) plan.proofMedia[step] = body.mediaId; else delete plan.proofMedia[step];
        save({ localOnly: true }); render();
        announce(file ? 'Proof picture saved.' : 'Proof picture removed.');
        completed = true;
      }).catch(function (err) {
        status.textContent = err && err.message ? err.message : 'The picture was not saved. Try again.';
      }).finally(function () {
        working = false;
        submit.disabled = cancel.disabled = input.disabled = false;
        if (remove) remove.disabled = false;
        if (completed && dialog.open) form.requestSubmit();
      });
      return true;
    };
  }

  function stepBodyHtml(c) {
    var color = colorOf(c);
    var open = !!openSteps[c.id];
    var shown = open ? c.courses.slice(0, 5) : [];
    var note = state.notes[c.id];
    return '<div class="hyt-node-head">' + (state.showNums === false ? '' :
          '<span class="hyt-step-badge" aria-hidden="true">' + (numOf(c.id) || '') + '</span>') +
        '<h2 class="hyt-node-title">' + esc(c.title) + '</h2></div>' +
      '<span class="hyt-node-doneslot">' + doneChip(c) + '</span>' +
      (c.blurb ? '<p class="hyt-node-blurb' + (c.customBlurb ? ' is-custom' : '') + '">' + esc(c.blurb) + '</p>' : '') +
      dueLine(c) + proofLine(c) + subsHtml(c) +
      /* the card truncates a long provider name, so the whole name is on the element: a student
         who needs to know whether that is MIT or Michigan Tech does not have to leave the board */
      '<span class="hyt-node-meta hyt-node-prov" title="' + esc(c.provider || 'Several providers') + '">' +
        logoHtml(c) + '<span class="hyt-node-prov-name">' +
        esc(c.provider || 'Several providers') + '</span>' +
        '<span class="hyt-step-chev" aria-hidden="true">' + (open ? '&#9662;' : '&#9656;') + '</span></span>' +
      (note ? '<p class="hyt-node-note">' + esc(note) + '</p>' : '') +
      stepCourseLine(c) +
      proofPictureHtml(c) +
      (open ? '<div class="hyt-node-courses"><ul>' + shown.map(function (k) {
        return '<li>' + courseRowHtml(c, k) + '</li>';
      }).join('') + '</ul>' +
        (c.count > shown.length ? '<p class="hyt-node-more">' + (c.count - shown.length) + ' more in this step</p>' : '') +
        '<button type="button" class="hyt-node-note-btn" data-card-settings="' + esc(c.id) + '">' +
          'Edit this roadmap card</button>' +
        '</div>' : '') +
      '<div class="hyt-node-actions">' +
        doneButton(c) +
        '<button type="button" class="hyt-node-btn" data-card-settings="' + esc(c.id) + '" title="Edit this roadmap card" aria-label="Edit roadmap card: ' + esc(c.title) + '">&#9998;</button>' +
        '<button type="button" class="hyt-node-btn" data-chain="' + esc(c.id) + '" title="Add the next box after this one" aria-label="Add the next box after ' + esc(c.title) + '">&#65291;</button>' +
        '<button type="button" class="hyt-node-btn hyt-node-x" data-remove="' + esc(c.id) + '" title="Remove this block" aria-label="Remove ' + esc(c.title) + '">&times;</button>' +
      '</div>' +
      '<span class="hyt-node-lane" aria-hidden="true" style="--lane-color:' + color + '"></span>';
  }

  /* An achievement box. It is drawn as done, and the chip inside it says which evidence put it
     there, because a green box with nothing else on it would be this page claiming a
     verification nobody performed. */
  function achBodyHtml(c) {
    var checked = c.proof === 'checked';
    var when = (window.HYT_ACHIEVEMENTS && typeof window.HYT_ACHIEVEMENTS.monthLabel === 'function')
      ? window.HYT_ACHIEVEMENTS.monthLabel(c.finished)
      : '';
    var meta = [c.provider || 'Achievement', when ? 'finished ' + when : ''].filter(Boolean).join(' \u00b7 ');
    return '<span class="hyt-node-track">Achievement</span>' +
      '<h2 class="hyt-node-title">' + (c.url
        ? '<a href="' + esc(c.url) + '" target="_blank" rel="noopener noreferrer">' + esc(c.title) + '</a>'
        : esc(c.title)) + '</h2>' +
      '<span class="hyt-node-meta hyt-node-prov"><span class="hyt-node-prov-name">' + esc(meta) + '</span></span>' +
      '<span class="hyt-ach-proof" data-proof="' + esc(c.proof) + '">' +
        (checked ? 'Done \u00b7 checked at the issuer' : 'Done \u00b7 certificate on file') + '</span>' +
      '<span class="hyt-node-lane" aria-hidden="true" style="--lane-color:' + colorOf(c) + '"></span>';
  }

  function bodyHtml(c) {
    if (c.ach) return achBodyHtml(c);
    if (c.step) return stepBodyHtml(c);
    var color = colorOf(c);
    var note = state.notes[c.id];
    var trackLabel = c.own ? ('Layer ' + (c.layer || 1)) : (window.HYT_LABELS ? window.HYT_LABELS.trackLabel(c.track) : '');
    var titleHtml = c.own
      ? (c.url ? '<a href="' + esc(c.url) + '" target="_blank" rel="noopener noreferrer">' + esc(c.title) + '</a>' : esc(c.title))
      : '<a href="details.html?id=' + encodeURIComponent(c.id) + '">' + esc(c.title) + '</a>';
    var actions = c.own
      ? doneButton(c) +
        '<button type="button" class="hyt-node-btn" data-edit="' + esc(c.id) + '" title="Edit this box" aria-label="Edit ' + esc(c.title) + '">&#9998;</button>' +
        '<button type="button" class="hyt-node-btn" data-chain="' + esc(c.id) + '" title="Add the next box after this one" aria-label="Add the next box after ' + esc(c.title) + '">&#65291;</button>' +
        '<button type="button" class="hyt-node-btn hyt-node-x" data-remove="' + esc(c.id) + '" title="Remove" aria-label="Remove ' + esc(c.title) + '">&times;</button>'
      : doneButton(c) +
        '<a class="hyt-node-btn" href="details.html?id=' + encodeURIComponent(c.id) + '" title="Details" aria-label="Details for ' + esc(c.title) + '">i</a>' +
        /* The node's ↗ button opens the provider's page in a new tab, and it said "Enroll free" in
           both its tooltip and its aria-label. A screen reader heard a promise nothing on this page
           keeps: the roadmap cannot enrol anybody, and the label now says where the press goes. */
        '<a class="hyt-node-btn" href="' + esc(c.enrollmentUrl || '#') + '" target="_blank" rel="noopener noreferrer" title="Open on the provider\'s site" aria-label="Open ' + esc(c.title) + ' on the provider\'s site">&#8599;</a>' +
        '<button type="button" class="hyt-node-btn" data-card-settings="' + esc(c.id) + '" title="Edit this roadmap card" aria-label="Edit roadmap card: ' + esc(c.title) + '">&#9998;</button>' +
        '<button type="button" class="hyt-node-btn" data-chain="' + esc(c.id) + '" title="Add the next box after this one" aria-label="Add the next box after ' + esc(c.title) + '">&#65291;</button>' +
        '<button type="button" class="hyt-node-btn hyt-node-x" data-remove="' + esc(c.id) + '" title="Remove" aria-label="Remove ' + esc(c.title) + '">&times;</button>';
    return '<span class="hyt-node-track">' + esc(trackLabel) + '</span>' +
      '<h2 class="hyt-node-title">' + titleHtml + '</h2>' +
      '<span class="hyt-node-meta hyt-node-prov">' + logoHtml(c) + '<span class="hyt-node-prov-name">' +
        esc(c.provider || 'Provider not recorded') + (c.level ? ' &middot; ' + esc(c.level) : '') + '</span></span>' +
      ((c.own ? c.text : c.blurb) ? '<p class="hyt-node-text">' + esc(c.own ? c.text : c.blurb) + '</p>' : '') +
      (note ? '<p class="hyt-node-note">' + esc(note) + '</p>' : '') +
      /* The editor asks every card for a deadline, a proof and its sub-steps, not only for a card
         that arrived as a step. A card added from the plan bar's search is a course somebody put on
         their plan, which is a step in everything but the variable name, and it was the one card
         whose editor offered three fields its face never showed. What the editor offers, the card
         shows. */
      dueLine(c) + proofLine(c) + subsHtml(c) +
      '<span class="hyt-node-doneslot">' + doneChip(c) + '</span>' +
      layerSelect(c) +
      '<div class="hyt-node-actions">' + actions + '</div>' +
      '<span class="hyt-node-lane" aria-hidden="true" style="--lane-color:' + color + '"></span>';
  }

  function createNode(c) {
    var node = document.createElement('div');
    node.className = 'hyt-cnode';
    node.setAttribute('data-id', c.id);
    node.setAttribute('tabindex', '0');
    node.setAttribute('role', 'group');
    node.setAttribute('aria-describedby', 'hyt-cv-help');
    var article = document.createElement('article');
    article.className = 'hyt-node';
    node.appendChild(article);
    var port = document.createElement('button');
    port.type = 'button';
    port.className = 'hyt-port';
    port.innerHTML = PORT_SVG;
    node.appendChild(port);
    wireNode(node);
    return node;
  }

  function paintNode(node, c) {
    var html = bodyHtml(c);
    var article = node.querySelector('.hyt-node');
    if (nodeHtmlCache[c.id] !== html) {
      article.innerHTML = html;
      nodeHtmlCache[c.id] = html;
      Array.prototype.forEach.call(article.querySelectorAll('a'), function (a) { a.setAttribute('draggable', 'false'); });
      wireNodeActions(node);
    }
    article.classList.toggle('current', !c.own && !c.ach && c.track === state.track);
    article.classList.toggle('ach', !!c.ach);
    node.classList.toggle('is-done', !!state.done[c.id] || !!c.ach);
    if (c.ach) article.setAttribute('data-proof', c.proof || 'attached');
    article.classList.toggle('own', !!c.own);
    article.classList.toggle('step', !!c.step);
    node.classList.toggle('step', !!c.step);
    article.style.setProperty('--lane-color', colorOf(c));
    node.setAttribute('aria-label', nodeLabel(c));
    if (c.step) {
      node.setAttribute('aria-expanded', openSteps[c.id] ? 'true' : 'false');
      node.classList.toggle('is-open', !!openSteps[c.id]);
    }
    Array.prototype.forEach.call(node.querySelectorAll('img.hyt-step-img'), wireLogoImg);
    Array.prototype.forEach.call(node.querySelectorAll('img[data-proof-picture]'), readProofPicture);
    var port = node.querySelector('.hyt-port');
    if (port && c.ach) port.remove();
    if (port && !c.ach) {
      /* the dot is a control with no words on it, so it says what it does on hover as well as to
         a screen reader: an unlabelled circle on the card someone is looking at is a mystery */
      port.setAttribute('aria-label', 'Draw an arrow from ' + c.title);
      port.setAttribute('title', 'Draw an arrow from this box');
    }
  }

  function editCardSettings(id, trigger) {
    var c = itemFor(id);
    if (!c || c.ach || c.own) return;
    var plan = state;
    var dialog = document.createElement('dialog');
    dialog.className = 'hyt-card-settings';
    dialog.setAttribute('aria-label', 'Edit roadmap card');
    dialog.innerHTML = '<form class="hyt-node-edit">' +
      '<h2>Edit roadmap card</h2><p>Changes apply to your roadmap only, not the course catalogue.</p>' +
      '<label><span>Card title</span><input name="title" maxlength="90" required autofocus></label>' +
      '<label><span>Card description</span><textarea name="blurb" maxlength="600" rows="2"></textarea></label>' +
      '<label><span>Note</span><textarea name="note" maxlength="2000" rows="3"></textarea></label>' +
      /* The three a step carries beside its note: the one date it is due, the link that proves it
         is done, and the sub-steps that break it in two without a new layer. */
      '<label><span>Deadline</span><input name="due" type="date"></label>' +
      '<label><span>Proof link</span><input name="proof" type="url" maxlength="500" placeholder="https://"></label>' +
      '<label><span>Sub-steps, one per line</span><textarea name="subs" maxlength="1200" rows="3" placeholder="One part of this step on each line"></textarea></label>' +
      '<div class="hyt-node-edit-actions"><button class="btn btn-primary btn-sm" type="submit">Save</button>' +
      '<button type="button" class="hyt-node-edit-cancel">Cancel</button></div></form>';
    var form = dialog.querySelector('form');
    var updatePicture = c.step ? addProofPictureField(form, dialog, plan, id) : null;
    var title = form.elements.namedItem('title');
    var blurb = form.elements.namedItem('blurb');
    var note = form.elements.namedItem('note');
    title.value = c.title || '';
    blurb.value = c.blurb || '';
    note.value = state.notes[id] || '';
    var due = form.elements.namedItem('due');
    var proof = form.elements.namedItem('proof');
    var subs = form.elements.namedItem('subs');
    due.value = state.due[id] || '';
    proof.value = (state.proof && state.proof[id]) || '';
    subs.value = ((state.subs && state.subs[id]) || []).map(function (r) { return r.t; }).join('\n');
    title.addEventListener('input', function () { title.setCustomValidity(''); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!title.value.trim()) { title.setCustomValidity('Enter a card title.'); title.reportValidity(); return; }
      if (plan !== state || state.ids.indexOf(id) < 0) { dialog.close(); return; }
      if (updatePicture && updatePicture()) return;
      var nextTitle = title.value.trim(), nextBlurb = blurb.value.trim(), nextNote = note.value.trim();
      /* A proof that is not an address is said so here rather than stored and drawn as a link that
         goes nowhere. The box is a url field, which a browser checks loosely; this is the check the
         record needs. */
      var nextProof = String(proof.value || '').trim();
      if (nextProof && !/^https?:\/\//i.test(nextProof)) {
        proof.setCustomValidity('A proof has to be an address that starts with http:// or https://.');
        proof.reportValidity();
        proof.addEventListener('input', function () { proof.setCustomValidity(''); }, { once: true });
        return;
      }
      var nextDue = String(due.value || '').trim();
      if (nextDue && !/^\d{4}-\d{2}-\d{2}$/.test(nextDue)) { due.setCustomValidity('Pick a date, or leave it empty.'); due.reportValidity(); return; }
      var nextSubs = String(subs.value || '').split('\n').map(function (line) { return line.trim().slice(0, 120); })
        .filter(Boolean).slice(0, 12)
        .map(function (line, i) {
          var was = (state.subs && state.subs[id] && state.subs[id][i]) || null;
          return { t: line, d: was && was.t === line && was.d ? 1 : 0 };
        });
      var hadSubs = ((state.subs && state.subs[id]) || []).map(function (r) { return r.t; }).join('\n');
      var changed = nextTitle !== c.title || nextBlurb !== (c.blurb || '') || nextNote !== (state.notes[id] || '')
        || nextDue !== (state.due[id] || '') || nextProof !== ((state.proof && state.proof[id]) || '')
        || nextSubs.map(function (r) { return r.t; }).join('\n') !== hadSubs;
      if (changed) {
        pushUndo();
        if (nextTitle !== c.title || nextBlurb !== (c.blurb || '')) state.cardText[id] = { title: nextTitle, blurb: nextBlurb };
        if (nextNote) state.notes[id] = nextNote; else delete state.notes[id];
        if (nextDue) state.due[id] = nextDue; else delete state.due[id];
        if (nextProof) state.proof[id] = nextProof; else delete state.proof[id];
        if (nextSubs.length) state.subs[id] = nextSubs; else delete state.subs[id];
        save(); render();
        announce('Roadmap card saved.', 'Undo', undo);
      }
      dialog.close();
    });
    dialog.querySelector('.hyt-node-edit-cancel').addEventListener('click', function () { dialog.close(); });
    dialog.addEventListener('keydown', function (e) { if (e.key === 'Escape') e.stopPropagation(); });
    dialog.addEventListener('close', function () {
      dialog.remove();
      var next = trigger.isConnected ? trigger : Array.prototype.find.call(document.querySelectorAll('[data-card-settings]'), function (b) {
        return b.getAttribute('data-card-settings') === id;
      });
      if (next) next.focus({ preventScroll: true });
    });
    document.body.appendChild(dialog);
    dialog.showModal();
  }

  function wireNodeActions(node) {
    Array.prototype.forEach.call(node.querySelectorAll('[data-card-settings]'), function (b) {
      b.addEventListener('click', function (e) { e.stopPropagation(); editCardSettings(b.getAttribute('data-card-settings'), b); });
    });
    Array.prototype.forEach.call(node.querySelectorAll('[data-remove]'), function (b) {
      b.addEventListener('click', function (e) { e.stopPropagation(); removeNode(b.getAttribute('data-remove')); });
    });
    Array.prototype.forEach.call(node.querySelectorAll('[data-edit]'), function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        startEdit(b.getAttribute('data-edit'));
      });
    });
    Array.prototype.forEach.call(node.querySelectorAll('[data-done]'), function (b) {
      b.addEventListener('click', function (e) { e.stopPropagation(); toggleDone(b.getAttribute('data-done')); });
    });
    Array.prototype.forEach.call(node.querySelectorAll('[data-sub]'), function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        toggleSub(b.getAttribute('data-sub'), Number(b.getAttribute('data-subi')));
      });
    });
    Array.prototype.forEach.call(node.querySelectorAll('[data-openstep]'), function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        openSteps[b.getAttribute('data-openstep')] = true;
        render();
        announce('Pick the course you did for this step.');
      });
    });
    Array.prototype.forEach.call(node.querySelectorAll('[data-pick]'), function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        pickCourse(b.getAttribute('data-pick'), b.getAttribute('data-course'));
      });
    });
    Array.prototype.forEach.call(node.querySelectorAll('[data-layer]'), function (sel) {
      sel.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
      sel.addEventListener('change', function () {
        var id = sel.getAttribute('data-layer');
        var n = Math.round(Number(sel.value) || 0);
        pushUndo();
        if (state.custom[id]) state.custom[id].layer = n || 1;
        else if (n > 0) state.placed[id] = n;
        else delete state.placed[id];
        save(); render();
        announce(n ? 'Moved to layer ' + n + '.' : 'Taken out of its layer.');
      });
    });
    Array.prototype.forEach.call(node.querySelectorAll('[data-chain]'), function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        var src = itemFor(b.getAttribute('data-chain'));
        var layer = src && src.own ? (src.layer || 1) : state.layers;
        var label = window.prompt('Label for the next box', '');
        if (label === null || !String(label).trim()) return;
        var newId = addOwn(label, '', layer);
        if (newId && src) addEdge(src.id, newId);
      });
    });
  }

  /* The own box is a box its student writes. Editing happens in the card, where the words
     will be read, instead of in a browser prompt that hides the plan and cannot say what the
     field is for. Nothing typed here is checked by the site, and the placeholder says so. */
  function startEdit(id) {
    var own = state.custom[id];
    var node = nodeEls[id];
    if (!own || !node) return;
    var model = layerModel();
    var article = node.querySelector('.hyt-node');
    if (!article) return;
    var layerField = '';
    if (model.layers.length) {
      layerField = '<label><span>Layer</span><select name="layer">' + model.layers.map(function (l) {
        return '<option value="' + l.n + '"' + (l.n === own.layer ? ' selected' : '') + '>' + l.n + '. ' + esc(l.name) + '</option>';
      }).join('') + '</select></label>';
    }
    article.innerHTML = '<form class="hyt-node-edit" novalidate>' +
      '<label><span>Title</span><input name="label" type="text" maxlength="90" value="' + esc(own.label) + '"></label>' +
      '<label><span>What you did</span><textarea name="text" rows="3" maxlength="600" placeholder="In your own words. This is your record; the site does not check it.">' + esc(own.text || '') + '</textarea></label>' +
      '<label><span>Link (optional)</span><input name="url" type="url" maxlength="500" value="' + esc(own.url || '') + '" placeholder="https://"></label>' +
      layerField +
      '<div class="hyt-node-edit-actions"><button type="submit" class="btn btn-primary btn-sm">Save</button>' +
      '<button type="button" class="hyt-node-edit-cancel">Cancel</button></div></form>';
    var form = article.querySelector('form');
    var first = form.querySelector('input[name="label"]');
    if (first) { try { first.focus(); first.select(); } catch (e) { first.focus(); } }
    form.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
    form.addEventListener('click', function (ev) { ev.stopPropagation(); });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var labelEl = form.querySelector('input[name="label"]');
      var textEl = form.querySelector('textarea[name="text"]');
      var urlEl = form.querySelector('input[name="url"]');
      var layerEl = form.querySelector('select[name="layer"]');
      var label = String(labelEl ? labelEl.value : '').trim();
      if (!label) { announce('Give the box a title first.'); if (labelEl) labelEl.focus(); return; }
      pushUndo();
      own.label = label.slice(0, 90);
      own.text = String(textEl ? textEl.value : '').trim().slice(0, 600);
      own.url = String(urlEl ? urlEl.value : '').trim().slice(0, 500);
      if (layerEl) own.layer = Math.max(1, Math.min(24, Math.round(Number(layerEl.value) || 1)));
      delete nodeHtmlCache[id];
      save(); render();
      announce('Box saved: ' + own.label + '.');
    });
    var cancel = form.querySelector('.hyt-node-edit-cancel');
    if (cancel) cancel.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation(); delete nodeHtmlCache[id]; render();
    });
  }

  /* ── canvas skeleton ─────────────────────────────────────────────────────── */

  function ensureCanvas(host) {
    if (el.cv && host.contains(el.cv)) return;
    host.innerHTML = '';
    var cv = document.createElement('div');
    cv.className = 'hyt-cv';
    cv.id = 'hyt-cv';
    cv.innerHTML =
      '<p id="hyt-cv-help" class="hyt-sr-only">Roadmap canvas. Tab to a box, arrow keys move it, C starts a connection, C again on another box finishes it, Delete removes a selected arrow. Drag empty space to pan.</p>' +
      '<div class="hyt-cv-world">' +
        '<svg class="hyt-cv-bands" width="10" height="10" aria-hidden="true" focusable="false"></svg>' +
        /* ink sits over the bands and under the arrows and the boxes: a stroke is something drawn on
           the board, and a card on top of it must stay readable */
        '<svg class="hyt-cv-ink" width="10" height="10" aria-hidden="true" focusable="false"><g class="hyt-ink-layer"></g></svg>' +
        '<svg class="hyt-cv-edges" width="10" height="10" role="group" aria-label="Arrows between boxes"><defs></defs><g class="hyt-edge-layer"></g></svg>' +
        '<div class="hyt-cv-nodes"></div>' +
        '<div class="hyt-cv-band-cta"></div>' +
      '</div>';
    host.appendChild(cv);
    el.cv = cv;
    el.svg = cv.querySelector('.hyt-cv-edges');
    el.defs = cv.querySelector('defs');
    el.edgeLayer = cv.querySelector('.hyt-edge-layer');
    el.bands = cv.querySelector('.hyt-cv-bands');
    el.inkLayer = cv.querySelector('.hyt-ink-layer');
    el.bandCta = cv.querySelector('.hyt-cv-band-cta');
    el.world = cv.querySelector('.hyt-cv-world');
    el.nodes = cv.querySelector('.hyt-cv-nodes');
    nodeEls = {}; nodeHtmlCache = {}; edgeEls = {}; markerIds = {}; noteNodes = {}; strokeEls = {};
    wireViewport(cv);
    applyView();
  }

  /* The container the bands put their buttons in. It is looked up once when the canvas is built,
     and a canvas that is rebuilt leaves that reference pointing at a node that is no longer on the
     page: a control appended to it is appended to nothing, with no error and nothing in the
     console. That is how the ladder's offer went missing - a band drawn with no way to use it. So
     the container is resolved from the canvas that is on the page now, every time the bands are
     drawn, and a canvas that has lost it gets one back rather than losing the control. */
  function bandCtaHost() {
    var live = el.cv ? el.cv.querySelector('.hyt-cv-band-cta') : null;
    if (live) { el.bandCta = live; return live; }
    if (el.bandCta && el.bandCta.isConnected) return el.bandCta;
    if (!el.cv) return null;
    var made = document.createElement('div');
    made.className = 'hyt-cv-band-cta';
    el.cv.appendChild(made);
    el.bandCta = made;
    return made;
  }

  /* ── notes on the canvas ──────────────────────────────────────────────────
     A note is a box the person drew and wrote in - the thing he asked for so he can paste a
     YouTube link beside the step he is on while he watches it. It is on the free canvas only:
     the ordered views are the plan's own shape and a note has no place in that order.
     It is drawn deliberately unlike a card - dashed edge, paper tint, no lane colour, no step
     number - so it can never be read as part of the plan's progress. */
  function noteUrl(text) {
    var m = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/i.exec(String(text || ''));
    if (!m) return '';
    var url = m[1].replace(/[.,;:)\]]+$/, '');
    return /^www\./i.test(url) ? 'https://' + url : url;
  }

  /* The note's text is rendered, not just dumped in a textarea, because a link has to be a link:
     the URL the person pasted becomes an anchor where it was typed, so it appears once and inside
     the note. Pressing the text swaps it for a textarea to edit in; leaving it renders it again. */
  function noteViewHtml(text) {
    var raw = String(text || '');
    if (!raw) return '<span class="hyt-note-empty">Write a note, or paste a link</span>';
    var m = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/i.exec(raw);
    if (!m) return esc(raw);
    var token = m[1].replace(/[.,;:)\]]+$/, '');
    var i = raw.indexOf(token);
    if (i < 0) return esc(raw);
    var href = noteUrl(token);
    return esc(raw.slice(0, i)) + '<a class="hyt-note-link" href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' +
      esc(token) + '</a>' + esc(raw.slice(i + token.length));
  }

  function paintNote(node, c) {
    node.style.width = c.w + 'px';
    node.style.transform = 'translate(' + Math.round(c.x) + 'px,' + Math.round(c.y) + 'px)';
    var view = node.querySelector('.hyt-note-view');
    var text = node.querySelector('.hyt-note-text');
    if (view && !view.hidden) view.innerHTML = noteViewHtml(c.text);
    if (text && text.value !== c.text) text.value = c.text || '';
    /* the height follows the words: a URL that wraps to three lines used to hang over the bottom
       edge of the note, so the box grows to hold what is written in it */
    var need = 0;
    if (view && !view.hidden) need = view.scrollHeight + 30;
    else if (text && !text.hidden) need = text.scrollHeight + 30;
    if (need > c.h) c.h = Math.min(700, Math.round(need));
    node.style.height = c.h + 'px';
  }

  function noteCard(id) {
    var list = state.cards || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function removeNote(id) {
    var c = noteCard(id);
    if (!c) return;
    pushUndo();
    state.cards = (state.cards || []).filter(function (n) { return n.id !== id; });
    save(); render();
    announce('Note removed.', 'Undo', undo);
  }

  function wireNote(node, id) {
    var bar = node.querySelector('.hyt-note-bar');
    var grip = node.querySelector('.hyt-note-resize');
    var del = node.querySelector('[data-note-del]');
    var text = node.querySelector('.hyt-note-text');
    function drag(e, mode) {
      var c = noteCard(id);
      if (!c) return;
      e.preventDefault();
      e.stopPropagation();
      var sx = e.clientX, sy = e.clientY, ox = c.x, oy = c.y, ow = c.w, oh = c.h;
      var k = state.view.k || 1;
      try { node.setPointerCapture(e.pointerId); } catch (err) { /* no capture */ }
      function move(ev) {
        var dx = (ev.clientX - sx) / k, dy = (ev.clientY - sy) / k;
        if (mode === 'move') { c.x = Math.round(ox + dx); c.y = Math.round(oy + dy); }
        else {
          c.w = Math.max(180, Math.min(900, Math.round(ow + dx)));
          c.h = Math.max(100, Math.min(700, Math.round(oh + dy)));
        }
        paintNote(node, c);
      }
      function up() {
        node.removeEventListener('pointermove', move);
        node.removeEventListener('pointerup', up);
        node.removeEventListener('pointercancel', up);
        try { node.releasePointerCapture(e.pointerId); } catch (err) { /* already released */ }
        save();
      }
      node.addEventListener('pointermove', move);
      node.addEventListener('pointerup', up);
      node.addEventListener('pointercancel', up);
    }
    if (bar) bar.addEventListener('pointerdown', function (e) {
      if (e.target && e.target.closest && e.target.closest('[data-note-del]')) return;
      drag(e, 'move');
    });
    if (grip) grip.addEventListener('pointerdown', function (e) { drag(e, 'resize'); });
    if (del) {
      /* the remove button sits inside the bar that drags the note, so it stops the press before
         the bar ever sees it: otherwise a press on the button starts a drag and the note moves
         instead of being removed */
      del.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
      del.addEventListener('click', function (e) { e.stopPropagation(); removeNote(id); });
    }
    var view = node.querySelector('.hyt-note-view');
    function enterEdit() {
      if (!text || !view || !text.hidden) return;
      view.hidden = true;
      text.hidden = false;
      node.classList.add('is-editing');
      try { text.focus(); text.setSelectionRange(text.value.length, text.value.length); } catch (err) { text.focus(); }
    }
    function leaveEdit() {
      if (!text || text.hidden) return;
      text.hidden = true;
      view.hidden = false;
      node.classList.remove('is-editing');
      var c = noteCard(id);
      if (!c) return;
      c.text = String(text.value || '').slice(0, 2000);
      paintNote(node, c);
      save();
    }
    if (view) {
      view.addEventListener('pointerdown', function (e) {
        /* a press on the link opens it; a press anywhere else starts editing */
        if (e.target && e.target.closest && e.target.closest('a')) return;
        e.stopPropagation();
      });
      view.addEventListener('click', function (e) {
        if (e.target && e.target.closest && e.target.closest('a')) return;
        enterEdit();
      });
      view.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); enterEdit(); }
      });
    }
    if (text) {
      var timer = null;
      text.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
      text.addEventListener('input', function () {
        var c = noteCard(id);
        if (!c) return;
        c.text = String(text.value || '').slice(0, 2000);
        /* typing is a change, and a save per keystroke is a write per keystroke: the note is
           written once the typing stops. The height follows the words while typing. */
        var need = text.scrollHeight + 30;
        if (need > c.h) { c.h = Math.min(700, Math.round(need)); node.style.height = c.h + 'px'; }
        if (timer) clearTimeout(timer);
        timer = setTimeout(function () { save(); }, 500);
      });
      text.addEventListener('blur', leaveEdit);
      text.addEventListener('keydown', function (e) {
        /* Escape leaves the note, and stops there: the page's own Escape closes full screen, and
           a person finishing a note must not be thrown out of the plan for it */
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); leaveEdit(); }
      });
    }
  }

  function createNote(c) {
    var node = document.createElement('div');
    node.className = 'hyt-note';
    node.setAttribute('data-note', c.id);
    node.innerHTML =
      '<div class="hyt-note-bar"><span class="hyt-note-grip" aria-hidden="true"></span>' +
        '<button type="button" class="hyt-note-x" data-note-del="' + esc(c.id) + '" title="Remove this note" aria-label="Remove this note">&times;</button>' +
      '</div>' +
      '<div class="hyt-note-view" tabindex="0" role="textbox" aria-label="Note text"></div>' +
      '<textarea class="hyt-note-text" maxlength="2000" placeholder="Write a note, or paste a link" aria-label="Note text" hidden></textarea>' +
      '<span class="hyt-note-resize" title="Drag to resize" aria-hidden="true"></span>';
    wireNote(node, c.id);
    return node;
  }

  /* A note belongs to the free canvas. The ordered views are the plan's own shape - a band per
     layer, a column per layer - and a note has no place in that order; the comment above the note
     code has said so since notes shipped. Nothing removed them when the page switched views, so a
     note stayed drawn on top of the Layers bands and, once the chain became a canvas view too, on
     top of its columns: measured on the merged main at 1280, two notes covered LAYER 3 and LAYER 4.
     The notes are not deleted, and they are back the moment the canvas is. */
  function clearNotes() {
    Object.keys(noteNodes).forEach(function (id) {
      noteNodes[id].remove();
      delete noteNodes[id];
    });
  }

  function syncNotes() {
    if (!el.nodes) return;
    var cards = state.cards || [];
    var seen = {};
    cards.forEach(function (c) {
      seen[c.id] = 1;
      var node = noteNodes[c.id];
      if (!node) {
        node = createNote(c);
        el.nodes.appendChild(node);
        noteNodes[c.id] = node;
      }
      paintNote(node, c);
    });
    Object.keys(noteNodes).forEach(function (id) {
      if (!seen[id]) { noteNodes[id].remove(); delete noteNodes[id]; }
    });
  }

  /* One press adds a note where the person is looking. It is placed at the middle of the visible
     canvas, in world units, so it lands in front of them at any scale. */
  function addNote(box) {
    if (!el.cv) return;
    if (state.cards.length >= 60) { announce('This plan already has 60 canvas notes.'); return; }
    pushUndo();
    var rect = el.cv.getBoundingClientRect();
    var k = state.view.k || 1;
    var w = 280, h = 160;
    var c = {
      id: 'n' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
      x: box ? box.x : Math.round((rect.width / 2 - state.view.x) / k - w / 2),
      y: box ? box.y : Math.round((rect.height / 2 - state.view.y) / k - h / 2),
      w: box ? box.w : w, h: box ? box.h : h, text: ''
    };
    state.cards = (state.cards || []).concat([c]);
    save(); render();
    /* a new note opens ready to type in: the rendered view is what a note shows once it has
       words, and a blank one would otherwise need a second press before anything could be typed */
    var node = noteNodes[c.id];
    if (node) {
      var view = node.querySelector('.hyt-note-view');
      var field = node.querySelector('.hyt-note-text');
      if (view && field) {
        view.hidden = true;
        field.hidden = false;
        node.classList.add('is-editing');
        try { field.focus(); } catch (e) { /* no focus */ }
      }
    }
    announce('Note added. Drag it by its bar, resize it from its corner.');
  }

  /* ── text on the board ─────────────────────────────────────────────────────
     A text object is the person's own words placed where they clicked, not a note: no bar, no
     border, no title - it reads as writing on the board. It is a plan object like a box: it is in
     the saved state under `texts`, so it goes through save() with everything else and comes back on
     reload. Dragging is a press and a move; editing is a double press, which puts the caret in it
     with the words selected. An empty one deletes itself rather than leaving an invisible object
     nobody can find again. */
  var textNodes = {};

  function textWidthForBoard() {
    var w = el.cv ? el.cv.clientWidth : 600;
    return Math.max(150, Math.min(260, w - 80));
  }

  function syncTexts() {
    if (!el.nodes) return;
    var list = state.texts || [];
    var seen = {};
    list.forEach(function (t) {
      seen[t.id] = 1;
      var node = textNodes[t.id];
      if (!node) { node = createTextNode(t); el.nodes.appendChild(node); textNodes[t.id] = node; }
      if (!node.isContentEditable) node.textContent = t.text || '';
      node.style.left = t.x + 'px';
      node.style.top = t.y + 'px';
      node.style.width = (t.w || textWidthForBoard()) + 'px';
    });
    Object.keys(textNodes).forEach(function (id) {
      if (!seen[id]) { textNodes[id].remove(); delete textNodes[id]; }
    });
  }

  function clearTexts() {
    Object.keys(textNodes).forEach(function (id) { textNodes[id].remove(); delete textNodes[id]; });
  }

  function textFor(id) {
    var list = state.texts || [];
    for (var i = 0; i < list.length; i += 1) if (list[i].id === id) return list[i];
    return null;
  }

  function createTextNode(t) {
    var n = document.createElement('div');
    n.className = 'hyt-text';
    n.setAttribute('data-text', t.id);
    n.setAttribute('role', 'textbox');
    n.setAttribute('aria-label', 'Text on the board');
    n.textContent = t.text || '';
    n.addEventListener('pointerdown', function (e) {
      if (n.isContentEditable) return;
      if (textArmed) return;
      e.preventDefault();
      e.stopPropagation();
      var start = worldPoint(e.clientX, e.clientY);
      var ox = t.x, oy = t.y;
      try { n.setPointerCapture(e.pointerId); } catch (err) { /* no capture */ }
      n.classList.add('is-dragging');
      var move = function (ev) {
        var p = worldPoint(ev.clientX, ev.clientY);
        t.x = Math.max(0, Math.round(ox + (p.x - start.x)));
        t.y = Math.max(0, Math.round(oy + (p.y - start.y)));
        n.style.left = t.x + 'px';
        n.style.top = t.y + 'px';
      };
      var up = function () {
        n.removeEventListener('pointermove', move);
        n.removeEventListener('pointerup', up);
        n.removeEventListener('pointercancel', up);
        n.classList.remove('is-dragging');
        save();
      };
      n.addEventListener('pointermove', move);
      n.addEventListener('pointerup', up);
      n.addEventListener('pointercancel', up);
    });
    n.addEventListener('dblclick', function (e) { e.preventDefault(); e.stopPropagation(); editText(t.id); });
    n.addEventListener('blur', function () { commitText(t.id); });
    n.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' && e.key !== 'Esc') return;
      e.preventDefault();
      e.stopPropagation();
      n.blur();
    });
    return n;
  }

  function editText(id) {
    var n = textNodes[id];
    if (!n) return;
    n.contentEditable = 'true';
    n.classList.add('is-editing');
    try { n.focus({ preventScroll: true }); } catch (e) { /* no focus */ }
    try {
      var range = document.createRange();
      range.selectNodeContents(n);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    } catch (e) { /* selection is a convenience */ }
  }

  function commitText(id) {
    var n = textNodes[id];
    var t = textFor(id);
    if (!n || !t) return;
    var words = String(n.textContent || '').replace(/\u00a0/g, ' ').trim();
    n.contentEditable = 'false';
    n.classList.remove('is-editing');
    if (!words) {
      /* an empty text object is not a thing anyone can find again: it removes itself */
      state.texts = (state.texts || []).filter(function (x) { return x.id !== id; });
      save(); render();
      return;
    }
    t.text = words;
    n.textContent = words;
    save();
  }

  function addTextAt(p) {
    var id = 't' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
    state.texts = (state.texts || []).concat([{
      id: id, x: Math.max(0, Math.round(p.x)), y: Math.max(0, Math.round(p.y)), w: textWidthForBoard(), text: ''
    }]);
    save(); render();
    editText(id);
    announce('Type the text. Escape or a press outside puts it on the board.');
  }

  function setTextTool(on) {
    textArmed = !!on;
    if (textArmed) { disarmInk(); setErase(false); setCut(false); setDrawNote(false); ensureBoard(); }
    /* Text is placed in board coordinates. Layers and the chain compute every box position on each
       render, so a text placed there would have no position to keep and would never be drawn.
       Arming the tool moves the board to the free canvas, where the click means what it looks like. */
    if (textArmed && ordered()) {
      state.layout = 'canvas';
      withMove(function () { save(); render(); });
      fitView();
    }
    var b = document.getElementById('hyt-tool-text');
    if (b) { b.setAttribute('aria-pressed', textArmed ? 'true' : 'false'); b.classList.toggle('is-on', textArmed); }
    if (el.cv) el.cv.classList.toggle('texting', textArmed);
    /* Armed says what to do next; off says nothing. "Text tool off." was a line of developer
       language on a student's page, and the status line is for things he needs to know. */
    announce(textArmed ? 'Text tool on: click the board where the text should go.' : '');
  }

  /* ── shapes on the board ───────────────────────────────────────────────────
     A shape is a plain object the person drew: no course, no number, no layer. It lives in the
     saved state under `shapes`, so it goes through save() with everything else and comes back on
     reload. It is drawn as an SVG inside a positioned wrapper, which is what lets stroke, fill,
     width, dash, corners and opacity be attributes rather than a style string, and lets the whole
     thing scale with the board's zoom the way the boxes do. */
  var shapeNodes = {};
  var shapeSelected = '';
  /* The plain shapes the row can put on the board. A line and an arrow are drawn differently from
     the three closed shapes - a stroke across the box rather than a fill - but they live in the same
     list, move the same way, and are edited by the same panel. */
  var SHAPE_KINDS = ['rect', 'diamond', 'ellipse', 'line', 'arrow'];
  var SHAPE_HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
  function isOpenShape(kind) { return kind === 'line' || kind === 'arrow'; }
  /* A line and an arrow are a stroke on their box's centre line. The box is the strip a hand grabs,
     not the ink, so it keeps a height whatever the drawing needs. */
  var OPEN_SHAPE_H = 24;
  var SHAPE_MIN = 24;
  function shapeFor(id) {
    var list = state.shapes || [];
    for (var i = 0; i < list.length; i += 1) if (list[i].id === id) return list[i];
    return null;
  }
  /* a paint is either a theme token or a colour the person picked */
  function isPaint(v) {
    return /^#[0-9a-f]{6}$/i.test(String(v || '')) || /^var\(--[a-z0-9-]+\)$/i.test(String(v || '')) || /^grad:[a-z-]+$/i.test(String(v || '')) || String(v) === 'transparent';
  }

  function dashFor(style) {
    if (style === 'dashed') return '10 6';
    if (style === 'dotted') return '2 6';
    return '';
  }
  function syncShapes() {
    if (!el.nodes) return;
    var list = state.shapes || [];
    var seen = {};
    list.forEach(function (s) {
      seen[s.id] = 1;
      var node = shapeNodes[s.id];
      if (!node) { node = createShapeNode(s); shapeNodes[s.id] = node; }
      /* the canvas group is rebuilt when the board changes shape or the page re-renders, so a node
         that is no longer in it is put back rather than left detached and invisible */
      /* the stack the person set is the order they are painted in: later in the list is on top */
      if (node.parentNode !== el.nodes) el.nodes.appendChild(node);
      paintShape(node, s);
      node.classList.toggle('is-selected', shapeSelected === s.id);
      node.classList.toggle('is-locked', !!s.lock);
    });
    /* The order in the list is the order they are painted in, and the DOM is what paints: a drawing
       sent to the back has to be behind the others on the board, not only in the saved plan. The
       nodes are re-appended in that order when they are out of it, and never while one is being
       dragged or resized - re-appending a node mid-drag drops the pointer capture. */
    var live = el.nodes.querySelector('.hyt-shape.is-dragging, .hyt-shape.is-resizing');
    if (!live) {
      var painted = Array.prototype.map.call(el.nodes.querySelectorAll('.hyt-shape'), function (n) { return n.getAttribute('data-shape'); });
      var wanted = list.map(function (x) { return x.id; });
      var differs = painted.length !== wanted.length || wanted.some(function (id, i) { return painted[i] !== id; });
      if (differs) wanted.forEach(function (id) { if (shapeNodes[id]) el.nodes.appendChild(shapeNodes[id]); });
    }
    Object.keys(shapeNodes).forEach(function (id) {
      if (!seen[id]) { shapeNodes[id].remove(); delete shapeNodes[id]; if (shapeSelected === id) shapeSelected = ''; }
    });
    syncProps();
  }
  function clearShapes() {
    Object.keys(shapeNodes).forEach(function (id) { shapeNodes[id].remove(); delete shapeNodes[id]; });
    shapeSelected = '';
  }
  function paintShape(node, s) {
    var svg = node.firstChild;
    var inner = svg && svg.firstChild;
    if (!inner) return;
    var boxH = isOpenShape(s.kind) ? Math.max(s.h, OPEN_SHAPE_H) : s.h;
    node.style.width = s.w + 'px';
    node.style.height = boxH + 'px';
    node.style.left = s.x + 'px';
    node.style.top = s.y + 'px';
    svg.setAttribute('width', s.w);
    svg.setAttribute('height', boxH);
    svg.setAttribute('viewBox', '0 0 ' + s.w + ' ' + boxH);
    var pad = Math.max(1, s.width / 2);
    if (isOpenShape(s.kind)) {
      /* A line runs from the left of its box to the right, on the box's centre line. The arrowhead
         is a second node in the same svg, filled with the stroke's own colour, so a themed stroke
         keeps a themed head. */
      var y = boxH / 2;
      var x1 = pad, x2 = Math.max(pad + 1, s.w - pad);
      inner.setAttribute('x1', x1); inner.setAttribute('y1', y);
      inner.setAttribute('x2', x2); inner.setAttribute('y2', y);
      inner.style.fill = 'none';
      inner.style.stroke = s.stroke || 'currentColor';
      inner.style.strokeWidth = s.width;
      inner.style.strokeDasharray = dashFor(s.style);
      inner.style.strokeLinecap = 'round';
      svg.setAttribute('opacity', String((s.opacity == null ? 100 : s.opacity) / 100));
      var headEl = svg.querySelector('.hyt-arrowhead');
      if (headEl) {
        var ends = s.head || (s.kind === 'arrow' ? 'end' : 'none');
        var size = 7 + s.width * 2.2;
        var poly = '';
        if (ends === 'end' || ends === 'both') poly += x2 + ',' + y + ' ' + (x2 - size) + ',' + (y - size * 0.55) + ' ' + (x2 - size) + ',' + (y + size * 0.55);
        if (ends === 'both') {
          if (poly) poly += ' ';
          poly += x1 + ',' + y + ' ' + (x1 + size) + ',' + (y - size * 0.55) + ' ' + (x1 + size) + ',' + (y + size * 0.55);
        }
        headEl.setAttribute('points', poly);
        headEl.style.fill = s.stroke || 'currentColor';
        headEl.style.display = poly ? '' : 'none';
      }
      return;
    }
    /* painted through the style property, not attributes, so a theme token such as
       var(--color-foreground) resolves the same way it would in CSS */
    inner.style.fill = s.bg && s.bg !== 'transparent' ? s.bg : 'none';
    inner.style.stroke = s.stroke || 'currentColor';
    inner.style.strokeWidth = s.width;
    inner.style.strokeDasharray = dashFor(s.style);
    inner.style.strokeLinejoin = 'round';
    svg.setAttribute('opacity', String((s.opacity == null ? 100 : s.opacity) / 100));
    if (s.kind === 'ellipse') {
      inner.setAttribute('cx', s.w / 2); inner.setAttribute('cy', s.h / 2);
      inner.setAttribute('rx', Math.max(1, s.w / 2 - pad)); inner.setAttribute('ry', Math.max(1, s.h / 2 - pad));
    } else if (s.kind === 'diamond') {
      inner.setAttribute('points', [[s.w / 2, pad], [s.w - pad, s.h / 2], [s.w / 2, s.h - pad], [pad, s.h / 2]].join(' '));
    } else {
      inner.setAttribute('x', pad); inner.setAttribute('y', pad);
      inner.setAttribute('width', Math.max(1, s.w - pad * 2));
      inner.setAttribute('height', Math.max(1, s.h - pad * 2));
      inner.setAttribute('rx', s.edges === 'round' ? 14 : 0);
    }
  }
  function createShapeNode(s) {
    var n = document.createElement('div');
    n.className = 'hyt-shape';
    n.setAttribute('data-shape', s.id);
    n.setAttribute('role', 'img');
    n.setAttribute('aria-label', 'Shape on the board');
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    var inner = document.createElementNS('http://www.w3.org/2000/svg',
      isOpenShape(s.kind) ? 'line'
        : (s.kind === 'ellipse' ? 'ellipse' : (s.kind === 'diamond' ? 'polygon' : 'rect')));
    svg.appendChild(inner);
    if (isOpenShape(s.kind)) {
      /* always present, shown or hidden by the ends it is given: a node that gained a child on the
         first paint would make the next paint's firstChild the wrong element */
      var headEl = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      headEl.setAttribute('class', 'hyt-arrowhead');
      svg.appendChild(headEl);
    }
    n.appendChild(svg);
    /* ── the handles a selected shape carries ────────────────────────────────
       Eight, one per corner and one per side, drawn on the selection and nowhere else. A shape used
       to be fixed at the size it was placed: making a frame bigger round a cluster of boxes, or a
       rectangle wider than the card it circles, meant deleting it and drawing it again, which is
       the one thing a drawing tool must not do. Each handle resizes from the edge it sits on, the
       opposite edge staying where it is; the size is kept on the shape, so it survives a save and a
       reload like every other fact about it. */
    SHAPE_HANDLES.forEach(function (dir) {
      var h = document.createElement('span');
      h.className = 'hyt-shape-handle hyt-shape-handle-' + dir;
      h.setAttribute('data-handle', dir);
      h.setAttribute('aria-hidden', 'true');
      h.addEventListener('pointerdown', function (e) {
        if (shapeArmed) return;
        e.preventDefault();
        e.stopPropagation();
        selectShape(s.id);
        if (s.lock) { announce('That drawing is pinned. Unpin it in its panel to resize it.'); return; }
        var start = worldPoint(e.clientX, e.clientY);
        var ox = s.x, oy = s.y, ow = s.w, oh = s.h;
        var floorH = isOpenShape(s.kind) ? OPEN_SHAPE_H : SHAPE_MIN;
        var before = JSON.stringify([s.x, s.y, s.w, s.h]);
        try { h.setPointerCapture(e.pointerId); } catch (err) { /* no capture */ }
        n.classList.add('is-resizing');
        var move = function (ev) {
          var p = worldPoint(ev.clientX, ev.clientY);
          var dx = Math.round(p.x - start.x), dy = Math.round(p.y - start.y);
          var nx = ox, ny = oy, nw = ow, nh = oh;
          if (dir.indexOf('w') >= 0) { nx = ox + dx; nw = ow - dx; }
          if (dir.indexOf('e') >= 0) { nw = ow + dx; }
          if (dir.indexOf('n') >= 0) { ny = oy + dy; nh = oh - dy; }
          if (dir.indexOf('s') >= 0) { nh = oh + dy; }
          /* a shape never turns inside out: the edge being dragged stops at the smallest size the
             kind allows, and the edge it is dragging towards stays put */
          if (nw < SHAPE_MIN) { if (dir.indexOf('w') >= 0) nx = ox + ow - SHAPE_MIN; nw = SHAPE_MIN; }
          if (nh < floorH) { if (dir.indexOf('n') >= 0) ny = oy + oh - floorH; nh = floorH; }
          if (nx < 0) { nw += nx; nx = 0; if (nw < SHAPE_MIN) nw = SHAPE_MIN; }
          if (ny < 0) { nh += ny; ny = 0; if (nh < floorH) nh = floorH; }
          s.x = Math.round(nx); s.y = Math.round(ny); s.w = Math.round(nw); s.h = Math.round(nh);
          paintShape(n, s);
        };
        var up = function () {
          h.removeEventListener('pointermove', move);
          h.removeEventListener('pointerup', up);
          h.removeEventListener('pointercancel', up);
          n.classList.remove('is-resizing');
          if (JSON.stringify([s.x, s.y, s.w, s.h]) !== before) {
            /* a shape resized over a different box is a drawing about that box now */
            rebindShape(s);
            save();
            render();
          }
        };
        h.addEventListener('pointermove', move);
        h.addEventListener('pointerup', up);
        h.addEventListener('pointercancel', up);
      });
      n.appendChild(h);
    });
    n.addEventListener('pointerdown', function (e) {
      if (shapeArmed) return;
      e.preventDefault();
      e.stopPropagation();
      selectShape(s.id);
      if (s.lock) { announce('That drawing is pinned. Unpin it in its panel to move it.'); return; }
      var start = worldPoint(e.clientX, e.clientY);
      var ox = s.x, oy = s.y, moved = false;
      try { n.setPointerCapture(e.pointerId); } catch (err) { /* no capture */ }
      n.classList.add('is-dragging');
      var move = function (ev) {
        var p = worldPoint(ev.clientX, ev.clientY);
        var nx = Math.max(0, Math.round(ox + (p.x - start.x)));
        var ny = Math.max(0, Math.round(oy + (p.y - start.y)));
        if (nx !== s.x || ny !== s.y) moved = true;
        s.x = nx; s.y = ny;
        n.style.left = s.x + 'px';
        n.style.top = s.y + 'px';
      };
      var up = function () {
        n.removeEventListener('pointermove', move);
        n.removeEventListener('pointerup', up);
        n.removeEventListener('pointercancel', up);
        n.classList.remove('is-dragging');
        if (moved) { rebindShape(s); save(); render(); }
      };
      n.addEventListener('pointermove', move);
      n.addEventListener('pointerup', up);
      n.addEventListener('pointercancel', up);
    });
    return n;
  }
  function selectShape(id) {
    shapeSelected = id || '';
    syncShapes();
  }
  /* Which box a drawing was drawn over.
   *
   * A rectangle drawn round a step is a statement about that step. When the board changes shape the
   * step moves, and a drawing that stayed at its old coordinates would then be a mark about empty
   * space - worse than the drawing vanishing, because it looks deliberate. So a shape remembers the
   * box it was drawn over and its offset from it, and the offset is what is kept when the box moves.
   *
   * It binds to the box it covers most, and it binds to nothing when that is ambiguous: a drawing
   * that jumps to the wrong box is worse than one that stays where it was put. Nothing is snapped
   * to a box it was not drawn over. */
  function boxUnder(rect) {
    var best = null, bestArea = 0, second = 0;
    items().forEach(function (c) {
      if (!c || c.ach) return;
      var pos = posFor(c.id);
      if (!pos) return;
      var size = measure(c.id);
      var w = size.w || 220, h = size.h || 152;
      var ox = Math.max(0, Math.min(rect.x + rect.w, pos.x + w) - Math.max(rect.x, pos.x));
      var oy = Math.max(0, Math.min(rect.y + rect.h, pos.y + h) - Math.max(rect.y, pos.y));
      var area = ox * oy;
      if (!area) return;
      if (area > bestArea) { second = bestArea; bestArea = area; best = { id: c.id, x: pos.x, y: pos.y }; }
      else if (area > second) second = area;
    });
    if (!best) return null;
    /* a near-tie is not a decision: two boxes covered about as much as each other means the
       drawing was not about one of them */
    if (second && second >= bestArea * 0.9) return null;
    return best;
  }

  /* Put a drawing down over a step, or leave it free: the same rule as placing it, asked again
     after it is dragged, because dragging it over a box is how a person says "this mark is about
     that step". */
  function rebindShape(s) {
    var over = boxUnder(s);
    if (over) {
      s.bind = over.id;
      s.ox = s.x - over.x;
      s.oy = s.y - over.y;
    } else {
      s.bind = '';
      s.ox = 0;
      s.oy = 0;
    }
  }

  /* A plain shape, at the default size and in the default ink: the pen draws now, so the only road
     to a shape is the shapes door, and what it places is the same default it has always placed. */
  function addShapeAt(kind, p) {
    var id = 's' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
    var w = kind === 'ellipse' ? 150 : 180;
    var h = kind === 'ellipse' ? 150 : 110;
    if (isOpenShape(kind)) { w = 200; h = OPEN_SHAPE_H; }
    var shape = {
      id: id, kind: kind, x: Math.max(0, Math.round(p.x)), y: Math.max(0, Math.round(p.y)),
      w: w, h: h, stroke: 'var(--color-foreground)', bg: 'transparent',
      width: 2, style: 'solid',
      edges: 'round', opacity: 100,
      head: kind === 'arrow' ? 'end' : 'none'
    };
    /* drawn over a step: the shape keeps its offset from that step, and follows it */
    var over = boxUnder(shape);
    if (over) {
      shape.bind = over.id;
      shape.ox = shape.x - over.x;
      shape.oy = shape.y - over.y;
    }
    state.shapes = (state.shapes || []).concat([shape]);
    pushUndo();
    save(); render();
    selectShape(id);
    announce(kind === 'arrow' ? 'Arrow on the board. Pick it to change its colour, its line or its ends.'
      : (kind === 'line' ? 'Line on the board. Pick it to change its colour, its line or its thickness.'
        : 'Shape on the board. Pick it to change its colour, its line or its fill.'));
    return id;
  }
  function setShapeProp(key, value) {
    var s = shapeFor(shapeSelected);
    if (!s) return;
    if (s[key] === value) return;
    pushUndo();
    s[key] = value;
    save(); render();
  }
  function duplicateShape(id) {
    var s = shapeFor(id || shapeSelected);
    if (!s) return null;
    var copy = {};
    Object.keys(s).forEach(function (k) { copy[k] = s[k]; });
    copy.id = 's' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
    copy.x = s.x + 24; copy.y = s.y + 24;
    pushUndo();
    state.shapes = (state.shapes || []).concat([copy]);
    save(); render();
    selectShape(copy.id);
    return copy.id;
  }
  function deleteShape(id) {
    var target = id || shapeSelected;
    if (!target) return;
    pushUndo();
    state.shapes = (state.shapes || []).filter(function (x) { return x.id !== target; });
    if (shapeSelected === target) shapeSelected = '';
    save(); render();
  }
  /* The stack a person sees is the order of `shapes`, later on top, and the board is painted in
     that order. Two commands are enough for a plan: behind everything, in front of everything. */
  function moveShapeInStack(dir) {
    var list = state.shapes || [];
    var at = -1;
    for (var i = 0; i < list.length; i += 1) if (list[i].id === shapeSelected) { at = i; break; }
    if (at < 0) return;
    var to = dir > 0 ? list.length - 1 : 0;
    if (at === to) { announce(dir > 0 ? 'That drawing is already in front.' : 'That drawing is already at the back.'); return; }
    pushUndo();
    var moved = list.splice(at, 1)[0];
    if (dir > 0) list.push(moved); else list.unshift(moved);
    state.shapes = list;
    save(); render();
    announce(dir > 0 ? 'That drawing is in front of the others.' : 'That drawing is behind the others.', 'Undo', undo);
  }

  /* Pinning a drawing in place. The flag rides on the shape, so it is saved with the plan and comes
     back on reload; the panel's own control says which state it is in rather than changing its word
     to match, so the same button undoes itself. */
  function toggleShapeLock() {
    var s = shapeFor(shapeSelected);
    if (!s) return;
    pushUndo();
    s.lock = !s.lock;
    save(); render();
    announce(s.lock ? 'Pinned: that drawing will not move by accident. Unpin it in its panel.' : 'Unpinned: that drawing moves again.', 'Undo', undo);
  }

  /* Taking one stroke off the board. The undo step is pushed first, so an eraser that caught the
     wrong line is one press to put back - and since undo now carries the plan's own fields, the
     stroke really does come back. */
  function removeStroke(id) {
    if (!id) return;
    var before = (state.strokes || []).length;
    pushUndo();
    state.strokes = (state.strokes || []).filter(function (k) { return k.id !== id; });
    if ((state.strokes || []).length === before) return;
    save(); render();
    announce('Stroke erased.', 'Undo', undo);
  }

  function setShapeTool(kind) {
    shapeArmed = shapeArmed === kind ? '' : kind;
    if (shapeArmed) { disarmInk(); setTextTool(false); setErase(false); setCut(false); setDrawNote(false); ensureBoard(); }
    SHAPE_KINDS.forEach(function (k) {
      var b = document.getElementById('hyt-tool-' + k);
      if (b) { b.setAttribute('aria-pressed', shapeArmed === k ? 'true' : 'false'); b.classList.toggle('is-on', shapeArmed === k); }
    });
    /* the door wears the armed shape's glyph and the pen wears the same pressed state while its
       shape is armed, so clearing the tool clears both */
    paintShapesDoor();
    var penButton = document.getElementById('hyt-tool-pen');
    if (penButton && !shapeArmed) { penButton.setAttribute('aria-pressed', 'false'); penButton.classList.remove('is-on'); }
    /* a shape chosen from the list is a choice made: the list goes, and the next press is the shape
       going down. Armed from the keyboard with the list shut, there is nothing to close. */
    if (shapeArmed) closeShapes();
    if (el.cv) el.cv.classList.toggle('shaping', !!shapeArmed);
    announce(shapeArmed ? 'Click the board where the shape should go.' : '');
  }

  /* ── a board to work on ────────────────────────────────────────────────────
     A plan with no boxes, no notes and no drawings is drawn as its own "add your first box" panel
     instead of a canvas, because a blank board with nothing to press is a dead end. The cost is
     that a tool which places something has nothing to place it on: the pen grew its own special
     case for that and the note tool had one before it, so this is the one place they all ask, and
     a third tool cannot grow a third. */
  function ensureBoard() {
    var host = document.getElementById('hyt-graph');
    if (!host) return;
    if (el.cv && host.contains(el.cv)) return;
    render();
  }

  /* ── ink on the board ──────────────────────────────────────────────────────
     The pen draws. A stroke is what the hand made: points in board coordinates, the width of the
     nib and its colour, kept in the plan's own `strokes` list beside the notes and the shapes.
     Nothing is written until the hand comes up, so a stroke is one save and one undo step.

     Two rules keep a stroke small without ever shortening it: a point is recorded only after the
     hand has moved a couple of board pixels from the last one, and when the stroke ends the points
     that sit on a straight line between their neighbours are dropped. A thousand-point curve and a
     sixty-point curve that look the same save as the sixty - and the last point is always kept, so
     a long stroke is still drawn end to end. */
  /* what a stroke actually draws at: the chosen width, times what the nib weighs. A saved stroke
     without a nib is a pen, and its width is its own - which is what every stroke drawn before the
     nibs existed is. */
  function inkWidthFor(nibName, width) {
    var w = Number(width);
    if (!isFinite(w) || w <= 0) w = 2.5;
    return Math.round(w * nibFor(nibName).weight * 100) / 100;
  }

  /* A stroke's paint is either a colour or a gradient, and a gradient is a reference to a
     definition inside the same SVG: url(#id) resolves against the document, so the definition is
     written once into the board's ink layer and once into the sheet's sample, and both are the same
     two stops. objectBoundingBox units are the default, so one definition paints every stroke that
     names it however big the stroke is - which is why the gradient is defined per gradient and not
     per stroke. */
  var INK_GRADIENTS = [
    { id: 'dawn', label: 'Dawn', from: 'var(--pen-ink-amber)', to: 'var(--pen-ink-pink)' },
    { id: 'sea', label: 'Sea', from: 'var(--pen-ink-teal)', to: 'var(--pen-ink-blue)' },
    { id: 'moss', label: 'Moss', from: 'var(--pen-ink-green)', to: 'var(--pen-ink-teal)' }
  ];
  function inkGradientOf(paint) {
    var m = /^grad:([a-z-]+)$/.exec(String(paint || ''));
    if (!m) return null;
    for (var i = 0; i < INK_GRADIENTS.length; i += 1) if (INK_GRADIENTS[i].id === m[1]) return INK_GRADIENTS[i];
    return null;
  }
  function inkPaintOn(svgRoot, paint) {
    var g = inkGradientOf(paint);
    if (!g || !svgRoot) return paint;
    var id = 'hyt-ink-grad-' + g.id;
    if (!svgRoot.querySelector('#' + id)) {
      var defs = svgRoot.querySelector('defs');
      if (!defs) {
        defs = document.createElementNS(NS, 'defs');
        svgRoot.insertBefore(defs, svgRoot.firstChild);
      }
      var grad = document.createElementNS(NS, 'linearGradient');
      grad.setAttribute('id', id);
      grad.setAttribute('x1', '0'); grad.setAttribute('y1', '0');
      grad.setAttribute('x2', '1'); grad.setAttribute('y2', '1');
      [[g.from, '0'], [g.to, '1']].forEach(function (stop) {
        var el2 = document.createElementNS(NS, 'stop');
        el2.setAttribute('offset', stop[1]);
        el2.setAttribute('stop-color', stop[0]);
        grad.appendChild(el2);
      });
      defs.appendChild(grad);
    }
    return 'url(#' + id + ')';
  }

  /* The stroke is a curve, not a chain of straight pieces.

     A hand moves in arcs and a pointer reports points along them; joined with straight lines those
     points read as corners, which is what a drawn circle looked like - a polygon with the hand's own
     tremor in it. Each point is a control point of a Catmull-Rom spline instead, converted to the
     cubic curves an SVG path takes: the path passes through every recorded point but arrives and
     leaves each one along the direction of its neighbours, so the corners are gone.

     One function for both surfaces: the live stroke and the saved one, so what the hand sees while
     drawing is what the board keeps. */
  function inkPath(points) {
    if (!points || !points.length) return '';
    var at = function (p) { return Math.round(p[0] * 10) / 10 + ' ' + Math.round(p[1] * 10) / 10; };
    if (points.length === 1) return 'M' + at(points[0]) + ' l0.01 0';
    if (points.length === 2) return 'M' + at(points[0]) + ' L' + at(points[1]);
    /* a stroke that comes back to where it started is a ring, and a ring has no ends: relaxing it
       with its first and last points pinned would pull the rest of the curve in and leave the point
       where the hand started and stopped standing out as a spike on an otherwise round shape */
    var ring = inkGap(points[0], points[points.length - 1]) <= INK_CLOSE_GAP;
    if (ring) points = points.slice(0, -1);
    points = inkRelax(points, ring);
    var n = points.length;
    var near = function (i) { return ring ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))]; };
    var d = 'M' + at(points[0]);
    for (var i = 0; i < (ring ? n : n - 1); i += 1) {
      var p0 = near(i - 1);
      var p1 = near(i);
      var p2 = near(i + 1);
      var p3 = near(i + 2);
      var c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      var c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += 'C' + at(c1) + ' ' + at(c2) + ' ' + at(p2);
    }
    return d;
  }

  /* Corner cutting, bounded, and only where the hand did not mean a corner.

     A spline through the reported points is only as round as the points are dense. A fast flick
     hands over a handful of them, and those points are the corners of the polygon the hand's arc
     was sampled into, so the stroke keeps the polygon's shape however smooth the curve between
     them is - which is what a circle flicked quickly looked like: a heptagon with its corners
     softened.

     Two rules, and the second is what keeps a deliberate corner a corner:
      - A turn sharper than INK_CORNER_TURN is a corner the hand meant, and it is held fixed; the
        stroke is relaxed in the stretches between such corners, not across them. A circle sampled
        at seven points turns about 51 degrees at each point, an L turns 90.
      - Between the corners, a pass of Chaikin cuts a quarter off each side of every remaining
        corner, and the passes stop as soon as the curve would sit further than
        INK_SMOOTH_TOLERANCE from a point the hand actually reported. A slow stroke's points are a
        fraction of a pixel apart, so relaxing it changes nothing a reader can see; a fast one gets
        the few pixels it needs to read as the circle the hand drew.

     A ring is relaxed as a ring, so no point of it is pinned. An open stroke's first and last
     points are never moved, so it still starts and ends where the pointer went down and up. */
  var INK_SMOOTH_TOLERANCE = 14;
  var INK_CORNER_TURN = 70 * Math.PI / 180;
  var INK_CLOSE_GAP = 6;
  function inkGap(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
  function inkTurn(a, b, c) {
    var ux = b[0] - a[0], uy = b[1] - a[1];
    var vx = c[0] - b[0], vy = c[1] - b[1];
    var lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
    if (!lu || !lv) return 0;
    var cos = Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (lu * lv)));
    return Math.acos(cos);
  }
  function inkCutCorners(points, ring) {
    var out = [];
    var last = ring ? points.length : points.length - 1;
    if (!ring) out.push(points[0]);
    for (var i = 0; i < last; i += 1) {
      var a = points[i];
      var b = points[(i + 1) % points.length];
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    if (!ring) out.push(points[points.length - 1]);
    return out;
  }
  function inkAwayFrom(p, a, b) {
    var vx = b[0] - a[0], vy = b[1] - a[1];
    var len = vx * vx + vy * vy;
    var t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / len)) : 0;
    return Math.hypot(p[0] - (a[0] + vx * t), p[1] - (a[1] + vy * t));
  }
  function inkRelaxSpan(span, ring) {
    if (span.length < 3) return span;
    var out = span;
    for (var pass = 0; pass < 3; pass += 1) {
      var next = inkCutCorners(out, ring);
      var worst = 0;
      for (var i = 0; i < span.length && worst <= INK_SMOOTH_TOLERANCE; i += 1) {
        var near = Infinity;
        /* a ring's polyline closes on itself, and leaving the closing segment out of the measure
           made every ring look further from the hand than it is - which rejected the relaxation the
           ring needs most, since a ring is a shape the hand drew in one go */
        for (var j = 0; j < (ring ? next.length : next.length - 1); j += 1) {
          var d = inkAwayFrom(span[i], next[j], next[(j + 1) % next.length]);
          if (d < near) near = d;
          if (near === 0) break;
        }
        if (near > worst) worst = near;
      }
      if (worst > INK_SMOOTH_TOLERANCE) break;
      out = next;
    }
    return out;
  }
  function inkRelax(points, ring) {
    if (!points || points.length < 3 || points.length > 600) return points;
    if (ring) return inkRelaxSpan(points, true);
    var spans = [[]];
    for (var i = 0; i < points.length; i += 1) {
      spans[spans.length - 1].push(points[i]);
      if (i > 0 && i < points.length - 1 && inkTurn(points[i - 1], points[i], points[i + 1]) > INK_CORNER_TURN) spans.push([]);
    }
    if (spans.length === 1) return inkRelaxSpan(points, false);
    var out = [];
    for (var s = 0; s < spans.length; s += 1) {
      var relaxed = inkRelaxSpan(spans[s], false);
      for (var k = (s === 0 ? 0 : 1); k < relaxed.length; k += 1) out.push(relaxed[k]);
    }
    return out;
  }

  /* how far a point sits from the line through its neighbours: the test for "this point says
     nothing the two around it do not already say" */
  function inkOffLine(b, a, c) {
    var dx = c[0] - a[0], dy = c[1] - a[1];
    var len = Math.sqrt(dx * dx + dy * dy);
    if (!len) return Math.hypot(b[0] - a[0], b[1] - a[1]);
    return Math.abs(dy * b[0] - dx * b[1] + c[0] * a[1] - c[1] * a[0]) / len;
  }

  function inkSimplify(points) {
    if (points.length < 3) return points.map(function (p) { return [Math.round(p[0]), Math.round(p[1])]; });
    var out = [points[0]];
    for (var i = 1; i < points.length - 1; i += 1) {
      if (inkOffLine(points[i], out[out.length - 1], points[i + 1]) >= 0.75) out.push(points[i]);
    }
    /* the end of the stroke is never dropped: a line that stops short of where the hand stopped is
       a broken line, and that is the one fault a cap on points would cause */
    out.push(points[points.length - 1]);
    return out.map(function (p) { return [Math.round(p[0]), Math.round(p[1])]; });
  }

  function beginInk(cv, e) {
    var at = worldPoint(e.clientX, e.clientY);
    var path = document.createElementNS(NS, 'path');
    path.setAttribute('class', 'hyt-ink-live');
    path.setAttribute('fill', 'none');
    var nib = nibFor(penChoice.nib);
    path.setAttribute('stroke', inkPaintOn(/** @type {SVGElement} */ (path).ownerSVGElement, penChoice.stroke));
    path.setAttribute('stroke-width', String(inkWidthFor(penChoice.nib, penChoice.width)));
    path.setAttribute('stroke-opacity', String(nib.opacity));
    path.setAttribute('stroke-linecap', nib.cap);
    path.setAttribute('stroke-linejoin', nib.join);
    path.setAttribute('d', 'M' + at.x + ' ' + at.y);
    if (el.inkLayer) el.inkLayer.appendChild(path);
    inkStroke = { id: e.pointerId, cv: cv, points: [[at.x, at.y]], path: path };
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
    cv.classList.add('inking-live');
  }

  function extendInk(e) {
    var at = worldPoint(e.clientX, e.clientY);
    var last = inkStroke.points[inkStroke.points.length - 1];
    if (Math.hypot(at.x - last[0], at.y - last[1]) < INK_MIN_STEP) return;
    inkStroke.points.push([at.x, at.y]);
    inkStroke.path.setAttribute('d', inkPath(inkStroke.points.map(function (p) {
      return [Math.round(p[0]), Math.round(p[1])];
    })));
  }

  function endInk(e) {
    var s2 = inkStroke;
    if (!s2) return;
    inkStroke = null;
    if (e && isFinite(e.clientX)) {
      var end = worldPoint(e.clientX, e.clientY);
      var last = s2.points[s2.points.length - 1];
      if (Math.hypot(end.x - last[0], end.y - last[1]) >= 1) s2.points.push([end.x, end.y]);
    }
    try { if (s2.cv.hasPointerCapture && s2.cv.hasPointerCapture(s2.id)) s2.cv.releasePointerCapture(s2.id); } catch (err) { /* gone */ }
    s2.cv.classList.remove('inking-live');
    if (s2.path.parentNode) s2.path.parentNode.removeChild(s2.path);
    var points = inkSimplify(s2.points);
    if (points.length < 2) {
      announce('A tap is not a stroke: drag on the board to draw.');
      return;
    }
    pushUndo();
    state.strokes = (state.strokes || []).concat([{
      id: 'k' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
      points: points,
      width: penChoice.width,
      nib: penChoice.nib,
      stroke: penChoice.stroke
    }]);
    save(); render();
    announce('Ink on the board. It saves with the plan.');
  }

  function syncStrokes() {
    if (!el.inkLayer) return;
    var list = state.strokes || [];
    var seen = {};
    list.forEach(function (k) {
      if (!k || !k.points || k.points.length < 2) return;
      seen[k.id] = 1;
      var p = strokeEls[k.id];
      if (!p) {
        p = document.createElementNS(NS, 'path');
        p.setAttribute('class', 'hyt-ink');
        p.setAttribute('fill', 'none');
        p.setAttribute('stroke-linecap', 'round');
        p.setAttribute('stroke-linejoin', 'round');
        p.setAttribute('aria-hidden', 'true');
        el.inkLayer.appendChild(p);
        strokeEls[k.id] = p;
      }
      p.setAttribute('data-ink', k.id);
      p.setAttribute('d', inkPath(k.points));
      var nib = nibFor(k.nib);
      p.setAttribute('stroke', inkPaintOn(p.ownerSVGElement, k.stroke || 'var(--color-foreground)'));
      p.setAttribute('stroke-width', String(inkWidthFor(k.nib, k.width)));
      p.setAttribute('stroke-opacity', String(nib.opacity));
      p.setAttribute('stroke-linecap', nib.cap);
      p.setAttribute('stroke-linejoin', nib.join);
    });
    Object.keys(strokeEls).forEach(function (id) {
      if (!seen[id]) { strokeEls[id].remove(); delete strokeEls[id]; }
    });
  }

  /* The pen is a mode: pressing it arms the ink, pressing it again puts it down, and every other
     tool's press takes it down too - two tools armed at once is a press that does two things. */
  function paintInkButton() {
    var b = document.getElementById('hyt-tool-pen');
    if (!b) return;
    b.setAttribute('aria-pressed', inkArmed ? 'true' : 'false');
    b.classList.toggle('is-on', inkArmed);
    if (el.cv) el.cv.classList.toggle('inking', inkArmed);
  }
  function disarmInk() {
    if (!inkArmed) return;
    inkArmed = false;
    paintInkButton();
  }
  function setInkTool(on) {
    inkArmed = !!on;
    if (inkArmed) {
      setShapeTool('');
      setTextTool(false);
      setErase(false);
      setCut(false);
      setDrawNote(false);
      closeShapes();
      closePen();
      /* a pen with nothing to draw on is a mode that cannot draw */
      ensureBoard();
    }
    paintInkButton();
    announce(inkArmed ? 'Pen on: drag on the board to draw.' : '');
  }

  /* ── the pen sheet ─────────────────────────────────────────────────────────
     The toolbar's shape buttons place one plain shape and let you change it afterwards. The pen is
     the other order: choose the shape, its size and its colour first, in a sheet that opens from the
     pen's own arrow, then draw it with a click or drag it out. Both roads end in the same saved
     `shapes` list, so a pen shape is not a second kind of object - it is the same shape with its
     paint decided before it landed. */
  /* The nibs: what the line looks like, drawn as themselves in the sheet. A nib is a character and
     the width is a separate row that applies to whichever nib is chosen - the way every note app
     keeps the two apart, because a nib that pins its own size means switching pencil to marker also
     jumps the width in the middle of a drawing. The weight here multiplies the chosen width; the
     rest is how the line ends and how solid it is, which is what makes a pencil read as a pencil
     rather than as a thinner pen. */
  var PEN_NIBS = {
    pen: { label: 'Pen', weight: 1, opacity: 1, cap: 'round', join: 'round' },
    pencil: { label: 'Pencil', weight: 0.7, opacity: 0.8, cap: 'round', join: 'round' },
    marker: { label: 'Marker', weight: 1.5, opacity: 0.95, cap: 'butt', join: 'bevel' },
    calligraphy: { label: 'Calligraphy', weight: 1.25, opacity: 1, cap: 'square', join: 'miter' },
    brush: { label: 'Brush', weight: 1.1, opacity: 0.88, cap: 'round', join: 'round' }
  };
  var PEN_NIB_ORDER = ['pen', 'pencil', 'marker', 'calligraphy', 'brush'];
  /* the names the shapes door and the shape's own menu use; they were here before the nibs and
     they stay where they were */
  var SHAPE_LABELS = { rect: 'Rectangle', diamond: 'Diamond', ellipse: 'Ellipse', line: 'Line', arrow: 'Arrow' };
  var PEN_WIDTH = { min: 1, max: 20, step: 0.5 };
  function nibFor(name) { return PEN_NIBS[name] || PEN_NIBS.pen; }
  function nibIcon(name) {
    if (name === 'pencil') return '<path d="M3.6 20.4 5.3 15.2 15.7 4.8a2 2 0 0 1 2.8 0l1.7 1.7a2 2 0 0 1 0 2.8L9.8 19.7Z"/><path d="m14.3 6.2 3.5 3.5"/>';
    if (name === 'marker') return '<path d="M6.2 17.8 10.4 6.2l8.2 3-2.6 8.6Z"/><path d="M6.2 17.8 4.6 20.4l3.2-1"/><path d="M10.4 6.2l8.2 3"/>';
    if (name === 'calligraphy') return '<path d="M4.2 19.8 13.6 4.6l6.2 3.6-9.4 15.2Z"/><path d="m8.9 12.2 6.2 3.6"/><path d="M13.6 4.6 10 20"/>';
    if (name === 'brush') return '<path d="M18.6 4.4c-3.2 1.1-6.6 3.3-9.2 6-1.6 1.6-2.7 3.4-3.3 5.2l2.3 2.3c1.8-.6 3.6-1.7 5.2-3.3 2.7-2.6 4.9-6 6-9.2Z"/><path d="M6.1 15.6c-.9.9-1.4 2.3-1.5 4.3 2-.1 3.4-.6 4.3-1.5"/>';
    return '<path d="M12 2.6 17.4 9v5.6L12 21.4 6.6 14.6V9Z"/><path d="M12 10.6v6"/>';
  }
  var penChoice = { nib: 'pen', width: 2.5, stroke: 'var(--color-foreground)' };
  /* The pen's own settings, remembered in this browser: a person who draws in teal with a large nib
     should not have to say so again on every visit. They are a tool preference, not part of the plan,
     so they live beside it rather than inside it - two plans drawn in the same hand should not carry
     each other's ink. */
  var PEN_CHOICE_KEY = 'hyt_pen_choice';
  function readPenChoice() {
    try {
      var raw = window.localStorage.getItem(PEN_CHOICE_KEY);
      if (!raw) return;
      var v = JSON.parse(raw);
      if (v && PEN_NIBS[v.nib]) penChoice.nib = v.nib;
      if (v && isFinite(v.width)) penChoice.width = Math.max(PEN_WIDTH.min, Math.min(PEN_WIDTH.max, Number(v.width)));
      if (v && isPaint(v.stroke)) penChoice.stroke = v.stroke;
    } catch (e) { /* private mode, or a value from an older shape: the default stands */ }
  }
  function rememberPenChoice() {
    try { window.localStorage.setItem(PEN_CHOICE_KEY, JSON.stringify(penChoice)); } catch (e) { /* quota */ }
  }
  readPenChoice();
  var penSheetEl = null;

  function penShapeIcon(kind) {
    if (kind === 'diamond') return '<polygon points="12 3 21 12 12 21 3 12" fill="none" stroke="currentColor" stroke-width="1.9"/>';
    if (kind === 'ellipse') return '<ellipse cx="12" cy="12" rx="9" ry="7" fill="none" stroke="currentColor" stroke-width="1.9"/>';
    if (kind === 'line') return '<line x1="4" y1="19" x2="20" y2="5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>';
    if (kind === 'arrow') return '<line x1="4" y1="19" x2="19" y2="6" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><polyline points="11 5.5 19.5 5.5 19.5 14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>';
    return '<rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.9"/>';
  }

  function penSheet() {
    if (penSheetEl) return penSheetEl;
    var d = document.createElement('div');
    d.id = 'hyt-pen-sheet';
    d.className = 'hyt-pen-sheet';
    d.setAttribute('role', 'dialog');
    d.setAttribute('aria-label', 'Pen — shape, size and colour');
    d.hidden = true;
    d.innerHTML =
      '<p class="hyt-pen-title">Pen</p>' +
      '<div class="hyt-pen-row"><span class="hyt-pen-label" id="hyt-pen-nib-label">Nib</span>' +
        '<span class="hyt-pen-nibs" role="group" aria-labelledby="hyt-pen-nib-label">' +
          PEN_NIB_ORDER.map(function (k) {
            return '<button type="button" class="hyt-pen-nib" data-pen-nib="' + k + '" aria-pressed="' + (k === 'pen' ? 'true' : 'false') + '" aria-label="' + PEN_NIBS[k].label + '"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">' + nibIcon(k) + '</svg></button>';
          }).join('') +
        '</span>' +
      '</div>' +
      '<div class="hyt-pen-row"><span class="hyt-pen-label" id="hyt-pen-width-label">Width</span>' +
        '<span class="hyt-pen-widths">' +
          '<input type="number" class="hyt-pen-width" data-pen-width min="' + PEN_WIDTH.min + '" max="' + PEN_WIDTH.max + '" step="' + PEN_WIDTH.step + '" value="2.5" aria-label="Stroke width in pixels">' +
          '<span class="hyt-pen-px" aria-hidden="true">px</span>' +
          '<button type="button" class="hyt-pen-gear" data-pen-gear aria-label="Set the width exactly" aria-expanded="false">' +
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.1-1.55 1.7 1.7 0 0 0-1.88.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1.1 1.7 1.7 0 0 0-.34-1.88l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.88-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1Z"/></svg>' +
          '</button>' +
          '<input type="range" class="hyt-pen-slider" data-pen-slider min="' + PEN_WIDTH.min + '" max="' + PEN_WIDTH.max + '" step="' + PEN_WIDTH.step + '" value="2.5" aria-label="Stroke width" hidden>' +
        '</span>' +
      '</div>' +
      '<div class="hyt-pen-row"><span class="hyt-pen-label" id="hyt-pen-colour-label">Colour</span>' +
        '<span class="hyt-pen-colours" role="group" aria-labelledby="hyt-pen-colour-label">' +
          STROKE_SWATCHES.map(function (c, i) {
            return '<button type="button" class="hyt-pen-colour" data-pen-colour="' + c + '" style="--sw:' + c + '" aria-pressed="' + (i === 0 ? 'true' : 'false') + '" aria-label="Colour ' + (i + 1) + '"></button>';
          }).join('') +
          INK_GRADIENTS.map(function (g) {
            return '<button type="button" class="hyt-pen-colour hyt-pen-gradient" data-pen-grad="grad:' + g.id + '" style="--sw:linear-gradient(135deg,' + g.from + ',' + g.to + ')" aria-pressed="false" aria-label="' + g.label + ' gradient"></button>';
          }).join('') +
          '<label class="hyt-pen-add" title="Another colour"><span aria-hidden="true">+</span>' +
            '<input type="color" class="hyt-pen-picker" aria-label="Another colour" />' +
          '</label>' +
        '</span>' +
      '</div>' +
      '<div class="hyt-pen-sample" aria-hidden="true">' +
        '<svg viewBox="0 0 296 40" width="296" height="40"><path class="hyt-pen-sample-line" d="M10 22 C 46 8, 82 30, 118 18 S 190 8, 226 22 S 268 30, 288 14" fill="none"/></svg>' +
      '</div>' +
      '<div class="hyt-pen-actions">' +
        '<button type="button" class="btn btn-primary hyt-pen-draw" data-pen-action="draw">Draw</button>' +
        '<button type="button" class="hyt-pen-close" data-pen-action="close" aria-label="Close the pen">&times;</button>' +
      '</div>';
    document.body.appendChild(d);
    d.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target : null;
      if (!t) return;
      var nibBtn = t.closest('[data-pen-nib]');
      if (nibBtn) { penChoice.nib = nibBtn.getAttribute('data-pen-nib'); rememberPenChoice(); paintPenSheet(); return; }
      var gearBtn = t.closest('[data-pen-gear]');
      if (gearBtn) {
        var slider = d.querySelector('[data-pen-slider]');
        if (slider) {
          slider.hidden = !slider.hidden;
          gearBtn.setAttribute('aria-expanded', slider.hidden ? 'false' : 'true');
        }
        return;
      }
      var gradBtn = /** @type {Element} */ (t).closest('[data-pen-grad]');
      if (gradBtn) { penChoice.stroke = gradBtn.getAttribute('data-pen-grad'); rememberPenChoice(); paintPenSheet(); return; }
      var colourBtn = t.closest('[data-pen-colour]');
      if (colourBtn) { penChoice.stroke = colourBtn.getAttribute('data-pen-colour'); rememberPenChoice(); paintPenSheet(); return; }
      var act = t.closest('[data-pen-action]');
      if (!act) return;
      var what = act.getAttribute('data-pen-action');
      if (what === 'close') { closePen(); return; }
      /* Draw is the one action: it arms the ink and puts the sheet away, so the next press on the
         board is the stroke going down. The nibs and their widths are the sheet's own rows. */
      setInkTool(true);
      closePen();
    });
    d.addEventListener('input', function (e) {
      var widthField = e.target && e.target.closest ? e.target.closest('[data-pen-width],[data-pen-slider]') : null;
      if (widthField) {
        var w = Number(widthField.value);
        if (isFinite(w)) {
          penChoice.width = Math.max(PEN_WIDTH.min, Math.min(PEN_WIDTH.max, w));
          rememberPenChoice();
          paintPenSheet();
        }
        return;
      }
      if (e.target && e.target.classList && e.target.classList.contains('hyt-pen-picker')) {
        penChoice.stroke = e.target.value;
        rememberPenChoice();
        paintPenSheet();
      }
    });
    penSheetEl = d;
    return d;
  }

  /* the sheet draws itself from the choice, so the pressed state and the sample line are the same
     answer the shape will be drawn with - there is no second copy of the choice to drift */
  function paintPenSheet() {
    var d = penSheet();
    Array.prototype.forEach.call(d.querySelectorAll('[data-pen-nib]'), function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-pen-nib') === penChoice.nib ? 'true' : 'false');
    });
    var numField = d.querySelector('[data-pen-width]');
    if (numField && document.activeElement !== numField) numField.value = String(penChoice.width);
    var slider = d.querySelector('[data-pen-slider]');
    if (slider) slider.value = String(penChoice.width);
    /* the sample is the line itself: same nib, same width, same colour, so the sheet answers what
       a nib does before a stroke is drawn with it */
    /* the picker only holds a hex; a palette token is not one, so it keeps the colour it last had */
    var picker = d.querySelector('.hyt-pen-picker');
    if (picker && /^#[0-9a-f]{6}$/i.test(String(penChoice.stroke))) picker.value = penChoice.stroke;
    var line = d.querySelector('.hyt-pen-sample-line');
    if (line) {
      var nib = nibFor(penChoice.nib);
      line.setAttribute('stroke', inkPaintOn(line.ownerSVGElement, penChoice.stroke));
      line.setAttribute('stroke-width', String(inkWidthFor(penChoice.nib, penChoice.width)));
      line.setAttribute('stroke-opacity', String(nib.opacity));
      line.setAttribute('stroke-linecap', nib.cap);
      line.setAttribute('stroke-linejoin', nib.join);
    }
    Array.prototype.forEach.call(d.querySelectorAll('[data-pen-colour]'), function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-pen-colour') === penChoice.stroke ? 'true' : 'false');
    });
    Array.prototype.forEach.call(d.querySelectorAll('[data-pen-grad]'), function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-pen-grad') === penChoice.stroke ? 'true' : 'false');
    });
  }

  function openPen() {
    var d = penSheet();
    paintPenSheet();
    d.hidden = false;
    placePenSheet();
    var penBtn = document.getElementById('hyt-tool-pen');
    if (penBtn) { penBtn.setAttribute('aria-expanded', 'true'); penBtn.classList.add('is-open'); }
  }
  function closePen() {
    var d = penSheet();
    d.hidden = true;
    var penBtn = document.getElementById('hyt-tool-pen');
    if (penBtn) { penBtn.setAttribute('aria-expanded', 'false'); penBtn.classList.remove('is-open'); }
  }
  /* Under the pen on a wide screen, and a sheet across the bottom on a phone: a panel anchored to a
     button that has scrolled off the strip would land in the wrong place, so it is clamped into the
     window either way. */
  function placeUnder(btn, d, width) {
    var r = btn.getBoundingClientRect();
    var narrow = window.innerWidth <= 640;
    if (narrow) {
      d.style.left = '8px';
      d.style.right = '8px';
      d.style.width = 'auto';
      d.style.bottom = '12px';
      d.style.top = 'auto';
      return;
    }
    d.style.right = 'auto';
    d.style.bottom = 'auto';
    d.style.width = width + 'px';
    var left = Math.min(Math.max(8, r.left), window.innerWidth - (width + 8));
    var top = r.bottom + 8;
    var height = d.offsetHeight || 240;
    if (top + height > window.innerHeight - 8) top = Math.max(8, r.top - height - 8);
    d.style.left = left + 'px';
    d.style.top = top + 'px';
  }
  function placePenSheet() {
    var d = penSheet();
    var btn = document.getElementById('hyt-tool-pen');
    if (!btn || d.hidden) return;
    placeUnder(btn, d, 320);
  }
  function placeShapesSheet() {
    var d = shapesSheet();
    var btn = document.getElementById('hyt-tool-shapes');
    if (!btn || d.hidden) return;
    placeUnder(btn, d, 236);
  }

  function bindPen() {
    var penBtn = document.getElementById('hyt-tool-pen');
    if (penBtn && !penBtn.getAttribute('data-hyt-wired')) {
      penBtn.setAttribute('data-hyt-wired', '1');
      penBtn.addEventListener('click', function (e) {
        /* The pen is an ink tool: pressing it arms the ink, pressing it again puts it down. Width
           and colour are behind the arrow, so a press that only wants to draw does not have to walk
           through a sheet first. */
        if (penSheetEl && !penSheetEl.hidden) { closePen(); return; }
        setInkTool(!inkArmed);
      });
      var caret = document.getElementById('hyt-pen-caret');
      if (caret) caret.addEventListener('click', function (e) { e.stopPropagation(); openPen(); });
    }
    var sheet = penSheet();
    if (sheet && !sheet.getAttribute('data-hyt-sheet-wired')) {
      sheet.setAttribute('data-hyt-sheet-wired', '1');
      /* a press outside the sheet puts it away, the way every other panel on the board does */
      document.addEventListener('pointerdown', function (e) {
        if (!penSheetEl || penSheetEl.hidden) return;
        if (penSheetEl.contains(e.target)) return;
        if (e.target && e.target.closest && e.target.closest('#hyt-tool-pen')) return;
        closePen();
      }, true);
      window.addEventListener('resize', placePenSheet);
      window.addEventListener('scroll', placePenSheet, true);
    }
  }

  /* ── the shapes menu ───────────────────────────────────────────────────────
     The five plain shapes used to be five buttons in the toolbar, one per shape, and the row read
     as a paragraph of glyphs. They are one door now, the way the pen beside them is one door: the
     button carries the family's glyph with an arrow at its corner, the arrow opens the list, and a
     shape pressed in the list arms the same tool the five buttons armed. Nothing about a shape
     changed - the same five, in the same order, on the same keys - only the door they are reached
     from.

     The list is built from SHAPE_KINDS, which is the list the buttons were built from, so a shape
     cannot be in one place and missing from the other. Each row carries the shape's own glyph, its
     name and the key that arms it: a menu with nothing in it but glyphs is a menu a phone cannot
     read, and the row this replaces said all three in a tooltip only a mouse could find. */
  var SHAPE_KEYS = { rect: 'R', diamond: 'D', ellipse: 'O', line: 'L', arrow: 'A' };
  var SHAPE_NAMES = {
    rect: 'Rectangle: a plain shape on the board',
    diamond: 'Diamond: a plain shape on the board',
    ellipse: 'Ellipse: a plain shape on the board',
    line: 'Line: a plain line on the board',
    arrow: 'Arrow: a line with a head on it'
  };
  var shapesSheetEl = null;
  /* the door's own glyph, read once so the armed shape can be taken off it again without a second
     copy of that markup living down here */
  var shapesGlyph = '';

  function shapesSheet() {
    if (shapesSheetEl) return shapesSheetEl;
    var d = document.createElement('div');
    d.id = 'hyt-shapes-sheet';
    /* the pen's sheet look, borrowed: two floating lists on one board should read as one kind of
       thing, and the list itself is the only part that differs */
    d.className = 'hyt-pen-sheet hyt-shapes-sheet';
    d.setAttribute('role', 'dialog');
    d.setAttribute('aria-label', 'Shapes');
    d.hidden = true;
    d.innerHTML =
      '<p class="hyt-pen-title">Shapes</p>' +
      '<div class="hyt-shapes-list" role="group" aria-label="The plain shapes">' +
        SHAPE_KINDS.map(function (k) {
          /* the ids are the ones the five buttons carried, so the tool, its pressed state and the
             keys are the same object they always were - only the element it is worn by moved */
          return '<button type="button" id="hyt-tool-' + k + '" class="hyt-shapes-item" data-shape="' + k + '"'
            + ' aria-pressed="false" aria-label="' + SHAPE_NAMES[k] + '">'
            + '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">' + penShapeIcon(k) + '</svg>'
            + '<span class="hyt-shapes-name">' + SHAPE_LABELS[k] + '</span>'
            + '<kbd class="hyt-shapes-key">' + SHAPE_KEYS[k] + '</kbd>'
            + '</button>';
        }).join('') +
      '</div>';
    document.body.appendChild(d);
    d.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-shape]') : null;
      if (!t) return;
      /* the same press the button made: arm that shape. setShapeTool puts the list away itself,
         because the keyboard arms a shape with the list already shut and there is nothing to close */
      setShapeTool(t.getAttribute('data-shape'));
    });
    shapesSheetEl = d;
    return d;
  }

  /* The door says which shape is armed by wearing its glyph. Five buttons said it by lighting one
     of five; one button says it by becoming that shape, which is the same sentence in less room. */
  function paintShapesDoor() {
    var btn = document.getElementById('hyt-tool-shapes');
    var svg = document.getElementById('hyt-shapes-glyph');
    if (!btn || !svg) return;
    if (!shapesGlyph) shapesGlyph = svg.innerHTML;
    svg.innerHTML = shapeArmed ? penShapeIcon(shapeArmed) : shapesGlyph;
    btn.setAttribute('aria-pressed', shapeArmed ? 'true' : 'false');
    btn.classList.toggle('is-on', !!shapeArmed);
  }

  function openShapes() {
    var d = shapesSheet();
    /* one floating list at a time: two of them open is a page with two doors ajar */
    closePen();
    d.hidden = false;
    placeShapesSheet();
    var btn = document.getElementById('hyt-tool-shapes');
    if (btn) { btn.setAttribute('aria-expanded', 'true'); btn.classList.add('is-open'); }
  }
  function closeShapes() {
    var d = shapesSheet();
    d.hidden = true;
    var btn = document.getElementById('hyt-tool-shapes');
    if (btn) { btn.setAttribute('aria-expanded', 'false'); btn.classList.remove('is-open'); }
  }

  function bindShapesMenu() {
    /* built here rather than on first press, the way the pen's sheet is: the list's own ids have to
       exist for the pressed state the toolbar paints to have something to paint */
    shapesSheet();
    var btn = document.getElementById('hyt-tool-shapes');
    if (btn && !btn.getAttribute('data-hyt-wired')) {
      btn.setAttribute('data-hyt-wired', '1');
      btn.addEventListener('click', function () {
        /* the body of the door and its arrow do the same thing: a person who presses the shapes
           wants the shapes, and an arrow that is the only way in is a hit target the size of a dot */
        if (shapesSheetEl && !shapesSheetEl.hidden) closeShapes(); else openShapes();
      });
    }
    var sheet = shapesSheet();
    if (sheet && !sheet.getAttribute('data-hyt-sheet-wired')) {
      sheet.setAttribute('data-hyt-sheet-wired', '1');
      /* a press outside the list puts it away, the way the pen's sheet does */
      document.addEventListener('pointerdown', function (e) {
        if (!shapesSheetEl || shapesSheetEl.hidden) return;
        if (shapesSheetEl.contains(e.target)) return;
        if (e.target && e.target.closest && e.target.closest('#hyt-tool-shapes')) return;
        closeShapes();
      }, true);
      window.addEventListener('resize', placeShapesSheet);
      window.addEventListener('scroll', placeShapesSheet, true);
    }
  }

  /* The properties panel: it appears when something on the board is selected and goes when nothing
     is. One panel for the board, built once, so its controls are not rebuilt on every render and a
     slider keeps its focus while it is dragged. */
  var propsEl = null;
  /* The swatches are theme tokens, not hexes: a shape drawn tonight reads in the same ink as the
     board whether the page is light or dark. A colour the person picks from the picker is a value,
     and it is stored as the value they chose. */
  /* Ten colours a hand can tell apart, plus whatever the picker hands back. The first is the ink
     the board already writes in, so the plain pen is still the plain pen; the rest are the pen's own
     palette tokens, which carry a tone for each theme. */
  var STROKE_SWATCHES = [
    'var(--color-foreground)',
    'var(--pen-ink-red)', 'var(--pen-ink-orange)', 'var(--pen-ink-amber)', 'var(--pen-ink-green)',
    'var(--pen-ink-teal)', 'var(--pen-ink-blue)', 'var(--pen-ink-violet)', 'var(--pen-ink-pink)',
    'var(--pen-ink-slate)'
  ];
  var FILL_SWATCHES = ['var(--danger-100)', 'var(--success-100)', 'var(--brand-100)'];
  function propsPanel() {
    if (propsEl) return propsEl;
    /* on the body, not inside the surface: the surface and the panels above it carry transforms,
       and a fixed element inside a transformed ancestor is positioned by that ancestor instead of
       the screen - which put the panel off the bottom of a phone */
    var host = document.body;
    var p = document.createElement('div');
    p.className = 'hyt-props';
    p.id = 'hyt-props';
    p.hidden = true;
    p.setAttribute('role', 'group');
    p.setAttribute('aria-label', 'Properties of what is selected');
    p.innerHTML = '' +
      '<p class="hyt-props-title">Shape</p>' +
      '<div class="hyt-props-row"><span class="hyt-props-label">Stroke</span>' +
        '<span class="hyt-props-swatches" data-prop="stroke">' +
          STROKE_SWATCHES.map(function (c, i) { return '<button type="button" class="hyt-props-swatch" data-color="' + c + '" style="--sw:' + c + '" aria-label="Stroke colour ' + (i + 1) + '"></button>'; }).join('') +
          '<input type="color" class="hyt-props-color" data-prop-input="stroke" aria-label="Stroke colour" />' +
        '</span></div>' +
      '<div class="hyt-props-row" data-row="bg"><span class="hyt-props-label">Background</span>' +
        '<span class="hyt-props-swatches" data-prop="bg">' +
          '<button type="button" class="hyt-props-swatch is-none" data-color="transparent" aria-label="No background"></button>' +
          FILL_SWATCHES.map(function (c, i) { return '<button type="button" class="hyt-props-swatch" data-color="' + c + '" style="--sw:' + c + '" aria-label="Background colour ' + (i + 1) + '"></button>'; }).join('') +
          '<input type="color" class="hyt-props-color" data-prop-input="bg" aria-label="Background colour" />' +
        '</span></div>' +
      '<div class="hyt-props-row"><span class="hyt-props-label">Line</span>' +
        '<span class="hyt-props-group" data-prop="width">' +
          '<button type="button" data-value="1" aria-label="Thin line"><span class="hyt-line thin"></span></button>' +
          '<button type="button" data-value="2" aria-label="Medium line"><span class="hyt-line mid"></span></button>' +
          '<button type="button" data-value="4" aria-label="Bold line"><span class="hyt-line bold"></span></button>' +
        '</span></div>' +
      '<div class="hyt-props-row"><span class="hyt-props-label">Style</span>' +
        '<span class="hyt-props-group" data-prop="style">' +
          '<button type="button" data-value="solid" aria-label="Solid line"><span class="hyt-dash solid"></span></button>' +
          '<button type="button" data-value="dashed" aria-label="Dashed line"><span class="hyt-dash dashed"></span></button>' +
          '<button type="button" data-value="dotted" aria-label="Dotted line"><span class="hyt-dash dotted"></span></button>' +
        '</span></div>' +
      '<div class="hyt-props-row" data-row="edges"><span class="hyt-props-label">Edges</span>' +
        '<span class="hyt-props-group" data-prop="edges">' +
          '<button type="button" data-value="sharp" aria-label="Sharp corners"><span class="hyt-corner sharp"></span></button>' +
          '<button type="button" data-value="round" aria-label="Round corners"><span class="hyt-corner round"></span></button>' +
        '</span></div>' +
      '<div class="hyt-props-row" data-row="head"><span class="hyt-props-label">Ends</span>' +
        '<span class="hyt-props-group" data-prop="head">' +
          '<button type="button" data-value="none" aria-label="No arrowhead"><span class="hyt-ends none"></span></button>' +
          '<button type="button" data-value="end" aria-label="Arrowhead at the end"><span class="hyt-ends end"></span></button>' +
          '<button type="button" data-value="both" aria-label="Arrowheads at both ends"><span class="hyt-ends both"></span></button>' +
        '</span></div>' +
      '<div class="hyt-props-row"><span class="hyt-props-label">Opacity</span>' +
        '<input type="range" min="10" max="100" step="5" data-prop-input="opacity" aria-label="Opacity" /></div>' +
      '<div class="hyt-props-row hyt-props-actions">' +
        '<button type="button" class="hyt-props-btn" data-action="duplicate">Duplicate</button>' +
        '<button type="button" class="hyt-props-btn" data-action="delete">Delete</button>' +
      '</div>' +
      /* Where a shape sits in the stack, for the drawings that overlap: a frame drawn round a
         box must go behind it, and a mark drawn on top of one must come forward. Four controls,
         all present, dimmed at the ends of the stack where they cannot act. */
      '<div class="hyt-props-row hyt-props-order">' +
        '<button type="button" class="hyt-props-btn" data-action="back">Send to back</button>' +
        '<button type="button" class="hyt-props-btn" data-action="forward">Bring to front</button>' +
      '</div>' +
      /* Pinning: an arrangement that is finished should survive a stray drag, and a drawing that
         cannot be moved is still selectable and still editable from this panel. */
      '<div class="hyt-props-row hyt-props-lock">' +
        '<button type="button" class="hyt-props-btn" data-action="lock" aria-pressed="false">Pin in place</button>' +
      '</div>';
    host.appendChild(p);
    p.addEventListener('click', function (e) {
      var sw = e.target.closest ? e.target.closest('[data-color]') : null;
      if (sw) {
        var box = sw.closest('[data-prop]');
        setShapeProp(box.getAttribute('data-prop'), sw.getAttribute('data-color'));
        return;
      }
      var opt = e.target.closest ? e.target.closest('[data-value]') : null;
      if (opt) {
        var grp = opt.closest('[data-prop]');
        var raw = opt.getAttribute('data-value');
        setShapeProp(grp.getAttribute('data-prop'), /^\d+$/.test(raw) ? Number(raw) : raw);
        return;
      }
      var act = e.target.closest ? e.target.closest('[data-action]') : null;
      if (act) {
        var action = act.getAttribute('data-action');
        if (action === 'duplicate') duplicateShape();
        else if (action === 'back') moveShapeInStack(-1);
        else if (action === 'forward') moveShapeInStack(1);
        else if (action === 'lock') toggleShapeLock();
        else deleteShape();
      }
    });
    p.addEventListener('input', function (e) {
      var t = e.target;
      if (!t || !t.getAttribute) return;
      var key = t.getAttribute('data-prop-input');
      if (!key) return;
      setShapeProp(key, key === 'opacity' ? Number(t.value) : t.value);
    });
    propsEl = p;
    return p;
  }
  /* A row that cannot act is dimmed and inert, never taken away: a control that disappears is a
     control the person thinks was deleted, and he has read it that way on this page before. */
  function setRowLive(row, live, why) {
    if (!row) return;
    row.hidden = false;
    row.classList.toggle('is-off', !live);
    if (why) row.setAttribute('title', live ? '' : why);
    row.querySelectorAll('button, input, select').forEach(function (c) {
      c.disabled = !live;
      if (live) c.removeAttribute('aria-disabled'); else c.setAttribute('aria-disabled', 'true');
    });
  }

  function syncProps() {
    var p = propsPanel();
    var s = shapeFor(shapeSelected);
    if (!s) { p.hidden = true; return; }
    p.hidden = false;
    /* A line has no fill and no corners, and only an arrow has ends. Those rows used to be taken
       out of the panel for the shape that cannot use them, and taking a control out is what the
       owner reads as the tool being deleted - he said so twice. They stay, dimmed and inert, and
       the row says why in its title, so the panel is the same panel for every shape. */
    var open = isOpenShape(s.kind);
    setRowLive(p.querySelector('[data-row="bg"]'), !open, 'A line has no fill.');
    setRowLive(p.querySelector('[data-row="edges"]'), !open, 'A line has no corners.');
    setRowLive(p.querySelector('[data-row="head"]'), s.kind === 'arrow', 'Only an arrow has ends.');
    var title = p.querySelector('.hyt-props-title');
    if (title) title.textContent = s.kind === 'arrow' ? 'Arrow' : (s.kind === 'line' ? 'Line' : 'Shape');
    var lockBtn = p.querySelector('[data-action="lock"]');
    if (lockBtn) {
      lockBtn.setAttribute('aria-pressed', s.lock ? 'true' : 'false');
      lockBtn.textContent = s.lock ? 'Pinned' : 'Pin in place';
      lockBtn.classList.toggle('is-on', !!s.lock);
    }
    p.querySelectorAll('[data-prop]').forEach(function (box) {
      var key = box.getAttribute('data-prop');
      var want = s[key];
      box.querySelectorAll('[data-color],[data-value]').forEach(function (b) {
        var v = b.getAttribute('data-color') || b.getAttribute('data-value');
        var on = String(v) === String(want);
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    });
    var strokeIn = p.querySelector('[data-prop-input="stroke"]');
    if (strokeIn && /^#[0-9a-f]{6}$/i.test(s.stroke || '')) strokeIn.value = s.stroke;
    var bgIn = p.querySelector('[data-prop-input="bg"]');
    if (bgIn && /^#[0-9a-f]{6}$/i.test(s.bg || '')) bgIn.value = s.bg;
    var op = p.querySelector('[data-prop-input="opacity"]');
    if (op) op.value = String(s.opacity == null ? 100 : s.opacity);
  }

  function syncNodes() {
    var list = items();
    var seen = {};
    list.forEach(function (c) {
      seen[c.id] = 1;
      var node = nodeEls[c.id];
      if (!node) {
        node = createNode(c);
        el.nodes.appendChild(node);
        nodeEls[c.id] = node;
      }
      paintNode(node, c);
      placeNode(node, c.id);
    });
    Object.keys(nodeEls).forEach(function (id) {
      if (!seen[id]) { nodeEls[id].remove(); delete nodeEls[id]; delete nodeHtmlCache[id]; }
    });
  }

  /* The two ordered views: Layers, which lays the plan out as bands, and the horizontal chain,
     which lays the same tree out as columns. Neither keeps a stored position for a box - where a
     box sits there is what the layout computed on this render - so everything that asks "may a
     hand move this box" or "where is this box" asks this, not the layout's name. */
  function ordered() { return state.layout === 'layers' || state.layout === 'chain'; }

  /* Where a box is drawn. The free canvas reads the position the student set; an ordered view is
     computed from its own layout every render, so its boxes have no stored position at all. */
  function posFor(id) {
    if (ordered() && flowPos[id]) return flowPos[id];
    return state.pos[id];
  }

  function placeNode(node, id) {
    var p = posFor(id);
    if (!p) return;
    node.style.transform = 'translate(' + Math.round(p.x) + 'px,' + Math.round(p.y) + 'px)';
  }

  function measure(id) {
    var node = nodeEls[id];
    if (!node) return { w: NODE_W, h: 152 };
    return { w: node.offsetWidth || NODE_W, h: node.offsetHeight || 152 };
  }

  /* ── default arrangement: rows of boxes, one block per track ─────────────── */

  function perRowFor() {
    var w = el.cv ? el.cv.getBoundingClientRect().width : 900;
    if (w >= 860) return 3;
    if (w >= 540) return 2;
    return 1;
  }

  function defaultPositions() {
    var list = items().filter(function (c) { return !c.ach; });
    var groups = {}, order = [];
    list.forEach(function (c) {
      var t = c.track || 'other';
      if (!groups[t]) { groups[t] = []; order.push(t); }
      groups[t].push(c);
    });
    order.sort(function (a, b) {
      if (a === state.track) return -1;
      if (b === state.track) return 1;
      return 0;
    });
    var pos = {}, y0 = 36;
    order.forEach(function (t) {
      var perRow = perRowFor(), x = 36, y = y0, rowH = 0;
      groups[t].forEach(function (c, i) {
        if (i && i % perRow === 0) { y += rowH + 28; x = 36; rowH = 0; }
        pos[c.id] = { x: x, y: y };
        x += NODE_W + 64;
        rowH = Math.max(rowH, measure(c.id).h);
      });
      y0 = y + rowH + 60;
    });
    return pos;
  }

  function ensurePositions() {
    var list = items().filter(function (c) { return !c.ach; });
    var missing = list.filter(function (c) {
      var p = state.pos[c.id];
      return !p || !isFinite(p.x) || !isFinite(p.y);
    });
    if (!missing.length) return;
    var defaults = defaultPositions();
    missing.forEach(function (c) {
      state.pos[c.id] = defaults[c.id] || { x: 36, y: 36 };
    });
  }

  function freeSpot() {
    var y = 36;
    items().forEach(function (c) {
      var p = state.pos[c.id];
      if (!p) return;
      y = Math.max(y, p.y + measure(c.id).h + 28);
    });
    return { x: 36, y: y };
  }

  function bounds(includeNotes) {
    if (state.layout === 'layers' && flowBox) return { x: flowBox.x, y: flowBox.y, w: flowBox.w, h: flowBox.h };
    var list = items();
    var notes = includeNotes ? (state.cards || []) : [];
    if (!list.length && !notes.length) return { x: 0, y: 0, w: 1, h: 1 };
    var x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    list.forEach(function (c) {
      var p = state.pos[c.id] || { x: 0, y: 0 };
      var m = measure(c.id);
      x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y);
      x2 = Math.max(x2, p.x + m.w); y2 = Math.max(y2, p.y + m.h);
    });
    notes.forEach(function (n) {
      x1 = Math.min(x1, n.x); y1 = Math.min(y1, n.y);
      x2 = Math.max(x2, n.x + n.w); y2 = Math.max(y2, n.y + n.h);
    });
    return { x: x1, y: y1, w: Math.max(1, x2 - x1), h: Math.max(1, y2 - y1) };
  }

  /* ── edges: SVG paths that follow both boxes ─────────────────────────────── */

  function round(n) { return Math.round(n * 10) / 10; }

  function anchorPair(a, b, tIn, tOut) {
    var f = (typeof tIn === 'number' && isFinite(tIn)) ? Math.max(0.12, Math.min(0.88, tIn)) : 0.5;
    var g = (typeof tOut === 'number' && isFinite(tOut)) ? Math.max(0.12, Math.min(0.88, tOut)) : 0.5;
    var ma = measure(a.id), mb = measure(b.id);
    var pa = state.pos[a.id] || { x: 0, y: 0 }, pb = state.pos[b.id] || { x: 0, y: 0 };
    var acx = pa.x + ma.w / 2, acy = pa.y + ma.h / 2;
    var bcx = pb.x + mb.w / 2, bcy = pb.y + mb.h / 2;
    var dx = bcx - acx, dy = bcy - acy;
    var p1, p2;
    if (Math.abs(dx) >= Math.abs(dy)) {
      if (dx >= 0) {
        p1 = { x: pa.x + ma.w, y: pa.y + ma.h * g };
        p2 = { x: pb.x, y: pb.y + mb.h * f };
      } else {
        p1 = { x: pa.x, y: pa.y + ma.h * g };
        p2 = { x: pb.x + mb.w, y: pb.y + mb.h * f };
      }
    } else if (dy >= 0) {
      p1 = { x: pa.x + ma.w * g, y: pa.y + ma.h };
      p2 = { x: pb.x + mb.w * f, y: pb.y };
    } else {
      p1 = { x: pa.x + ma.w * g, y: pa.y };
      p2 = { x: pb.x + mb.w * f, y: pb.y + mb.h };
    }
    return { a: p1, b: p2 };
  }

  function curvePath(a, b) {
    var dx = b.x - a.x, dy = b.y - a.y;
    var dist = Math.sqrt(dx * dx + dy * dy) || 1;
    // keep the bend inside the gap so short arrows do not loop back on themselves
    var k = Math.min(150, dist * 0.42);
    var c1, c2;
    if (Math.abs(dx) >= Math.abs(dy)) {
      var sx = dx >= 0 ? 1 : -1;
      c1 = { x: a.x + sx * k, y: a.y };
      c2 = { x: b.x - sx * k, y: b.y };
    } else {
      var sy = dy >= 0 ? 1 : -1;
      c1 = { x: a.x, y: a.y + sy * k };
      c2 = { x: b.x, y: b.y - sy * k };
    }
    return 'M' + round(a.x) + ' ' + round(a.y) +
      ' C' + round(c1.x) + ' ' + round(c1.y) +
      ' ' + round(c2.x) + ' ' + round(c2.y) +
      ' ' + round(b.x) + ' ' + round(b.y);
  }

  /* ── routing: a curve that never runs through a box it is not joining ──────
     Every arrow leaves its handle, bows out and arrives at the target with a
     gap. Ten side combinations and two bend sizes are tried, then four channel
     routes that bow right around the whole cluster. The cheapest path that
     touches no other box wins. */

  var EDGE_GAP = 9;
  var fastEdges = false;
  /* What the router must go around besides the cards. The chain's column headers are drawn paper,
     not boxes, so without this an arrow between two shelves crossed a layer's name and its count
     on the way - measured on the Web Development ladder, the arrow into React ran over LAYER 5. */
  var flowObstacles = [];

  function rectOfId(id) {
    var p = posFor(id) || { x: 0, y: 0 };
    var m = measure(id);
    return { x: p.x, y: p.y, w: m.w, h: m.h };
  }

  /* t is where along that side the line lands, 0 to 1, so three arrows arriving at one card can
     each have their own point on it instead of stacking on the middle and reading as one line */
  function anchorOf(r, side, gap, t) {
    var f = (typeof t === 'number' && isFinite(t)) ? Math.max(0.12, Math.min(0.88, t)) : 0.5;
    if (side === 'r') return { x: r.x + r.w + gap, y: r.y + r.h * f, dx: 1, dy: 0 };
    if (side === 'l') return { x: r.x - gap, y: r.y + r.h * f, dx: -1, dy: 0 };
    if (side === 'b') return { x: r.x + r.w * f, y: r.y + r.h + gap, dx: 0, dy: 1 };
    return { x: r.x + r.w * f, y: r.y - gap, dx: 0, dy: -1 };
  }

  function cubicAt(a, c1, c2, b, t) {
    var u = 1 - t;
    return {
      x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x,
      y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y
    };
  }

  function hits(pts, rects, pad) {
    var n = 0;
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i];
      for (var j = 0; j < rects.length; j++) {
        var r = rects[j];
        if (p.x > r.x - pad && p.x < r.x + r.w + pad && p.y > r.y - pad && p.y < r.y + r.h + pad) { n++; break; }
      }
    }
    return n;
  }

  function polylinePath(pts, radius) {
    var d = 'M' + round(pts[0].x) + ' ' + round(pts[0].y);
    var corners = [pts[0]];
    for (var i = 1; i < pts.length; i++) {
      var p = pts[i];
      if (i < pts.length - 1) {
        var prev = pts[i - 1], next = pts[i + 1];
        var l1 = Math.hypot(p.x - prev.x, p.y - prev.y) || 1;
        var l2 = Math.hypot(next.x - p.x, next.y - p.y) || 1;
        var r1 = Math.min(radius, l1 / 2), r2 = Math.min(radius, l2 / 2);
        var q1 = { x: p.x + (prev.x - p.x) / l1 * r1, y: p.y + (prev.y - p.y) / l1 * r1 };
        var q2 = { x: p.x + (next.x - p.x) / l2 * r2, y: p.y + (next.y - p.y) / l2 * r2 };
        d += ' L' + round(q1.x) + ' ' + round(q1.y) + ' Q' + round(p.x) + ' ' + round(p.y) + ' ' + round(q2.x) + ' ' + round(q2.y);
        corners.push(q1, p, q2);
      } else {
        d += ' L' + round(p.x) + ' ' + round(p.y);
        corners.push(p);
      }
    }
    var dense = [];
    for (var k = 0; k < corners.length; k++) {
      dense.push(corners[k]);
      if (!k) continue;
      var a = corners[k - 1], b = corners[k];
      var steps = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 10));
      for (var s = 1; s < steps; s++) dense.push({ x: a.x + (b.x - a.x) * s / steps, y: a.y + (b.y - a.y) * s / steps });
    }
    return { d: d, samples: dense };
  }

  /* Routes already drawn this pass, as sampled points. An arrow that could reach its target without
     crossing one of them must not cross: a crossing that can be routed around is a line drawn on top
     of another line, which is what he saw. A crossing that cannot be helped stays. */
  var drawnRoutes = [];
  /* The ports already drawn this render: a port is a place on a box's side, and two lines that take
     the same one are one line as far as a reader is concerned. Measured on the seeded plan in the
     layers view at 375, three boxes carried an arrival and a departure at the very same point -
     step:data-ai:3:2 on its right side at (305, 1692.5), step:data-ai:4:1 on its bottom at
     (25, 2116.5), step:data-ai:4:3 on its right side at (305, 2446.5) - so the arrival read as the
     box pointing at itself. routeBetween prices a candidate by the boxes it crosses and the lines
     it would run along, and it knew nothing about ports, so the second line took the same point as
     the first. It is told here, and it pays for it. */
  var usedPorts = [];

  function portNear(a, ports) {
    var n = 0;
    for (var i = 0; i < ports.length; i += 1) {
      if (Math.abs(ports[i].x - a.x) < 9 && Math.abs(ports[i].y - a.y) < 9) n += 1;
    }
    return n;
  }

  function routeEdge(fromId, toId, tIn, tOut) {
    var A = rectOfId(fromId), B = rectOfId(toId);
    var others = [];
    items().forEach(function (c) {
      if (c.id === fromId || c.id === toId) return;
      others.push(rectOfId(c.id));
    });
    flowObstacles.forEach(function (r) { others.push(r); });
    var res = routeBetween(A, B, others, tIn, null, tOut, drawnRoutes);
    if (res.samples && res.samples.length) drawnRoutes.push(res.samples);
    /* the ports this line took are taken, for every line after it */
    if (res.a) usedPorts.push(res.a);
    if (res.b) usedPorts.push(res.b);
    return res.d;
  }

  /* How many times a candidate actually crosses an arrow already drawn. Proximity alone let a
     shallow crossing through: two strokes can pass through each other and still spend only a few
     sampled points close together. A crossing is one segment intersection, and that is what the
     candidate pays for. */
  function crossesRoutes(pts, routes) {
    if (!routes || !routes.length) return 0;
    var n = 0;
    for (var k = 0; k < routes.length; k++) {
      var route = routes[k];
      for (var i = 1; i < pts.length; i++) {
        var a1 = pts[i - 1], a2 = pts[i];
        for (var j = 1; j < route.length; j++) {
          var b1 = route[j - 1], b2 = route[j];
          var d = (a2.x - a1.x) * (b2.y - b1.y) - (a2.y - a1.y) * (b2.x - b1.x);
          if (Math.abs(d) < 1e-9) continue;
          var t = ((b1.x - a1.x) * (b2.y - b1.y) - (b1.y - a1.y) * (b2.x - b1.x)) / d;
          var u = ((b1.x - a1.x) * (a2.y - a1.y) - (b1.y - a1.y) * (a2.x - a1.x)) / d;
          if (t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98) n++;
        }
      }
    }
    return n;
  }

  function nearRoutes(pts, routes, r) {
    if (!routes || !routes.length) return 0;
    var n = 0;
    for (var i = 0; i < pts.length; i += 2) {
      for (var k = 0; k < routes.length; k++) {
        var route = routes[k];
        for (var j = 0; j < route.length; j += 2) {
          if (Math.abs(pts[i].x - route[j].x) < r && Math.abs(pts[i].y - route[j].y) < r) { n++; break; }
        }
      }
    }
    return n;
  }

  /* The same routing, for a surface that has its own rectangles: the map draws its boxes from the
     plan but at its own positions, and it must not draw an arrow through a box either. Rectangles
     in, a path out, and the two sides it lands on so the caller can point its arrowhead. */
  /**
   * A box on the board, in the board's own units.
   * @typedef {Object} RoadmapRect
   * @property {number} x
   * @property {number} y
   * @property {number} w
   * @property {number} h
   */

  /**
   * A point on a path, and for an anchor the direction the side faces.
   * @typedef {Object} RoadmapPoint
   * @property {number} x
   * @property {number} y
   * @property {number} [dx]
   * @property {number} [dy]
   */

  /**
   * One way a line could get from one box to another, and what it would cost.
   * @typedef {Object} RouteCandidate
   * @property {string} d the path itself
   * @property {number} [cost] what the router priced it at
   * @property {number} [bad] how many boxes it runs over
   * @property {RoadmapPoint|null} a where it leaves
   * @property {RoadmapPoint|null} b where it arrives
   * @property {string[]|null} pair the two sides it lands on, when the router chose them
   * @property {RoadmapPoint[]|null} samples the path as points, for the next line's collision test
   */

  /**
   * One layer of a plan, as the rail reads it.
   * @typedef {Object} RoadmapLayer
   * @property {number} n
   * @property {string} [name]
   * @property {Object[]} [nodes] the steps this layer holds
   */

  function routeBetween(A, B, others, tIn, bounds, tOut, avoid) {
    others = others || [];
    avoid = avoid || [];
    /* Where along its side a line leaves the box it starts at. Lines used to leave from the middle
       of the side every time, so three arrows from one box to boxes in the same column all set off
       from the same point: they crossed within a few pixels of the card and then ran as one stroke.
       The arrival side has had its own fan for a while (tIn); this is the same idea on the way out,
       and it is what makes a fan read as three lines rather than one. */
    var outF = (typeof tOut === 'number' && isFinite(tOut)) ? Math.max(0.12, Math.min(0.88, tOut)) : 0.5;
    var inF = (typeof tIn === 'number' && isFinite(tIn)) ? Math.max(0.12, Math.min(0.88, tIn)) : 0.5;
    /* The edges of what the reader can see, when the caller knows them. A channel that clears the
       obstacle by going outside the canvas draws a line the reader cannot follow, which looks
       broken in a way a line crossing a box does not; clamped, it becomes a tight bump beside the
       box, inside the frame. */
    function clampPt(p) {
      if (!bounds) return p;
      return {
        x: Math.max(bounds.left, Math.min(bounds.right, p.x)),
        y: Math.max(bounds.top, Math.min(bounds.bottom, p.y))
      };
    }
    var pairs = [['r', 'l'], ['l', 'r'], ['b', 't'], ['t', 'b'], ['r', 'r'], ['l', 'l'], ['r', 't'], ['l', 'b'], ['b', 'r'], ['t', 'l']];
    /* The candidate the router is holding on to. Typed, because every assignment to it happens
       inside `consider` below and TypeScript does not follow a write from a nested function: read
       after the candidates are built it had been narrowed to never, and the twelve reads of its
       fields were errors about a value the router had all along. */
    /** @type {RouteCandidate|null} */
    var best = null;
    function consider(d, cost, bad, a, b, pair, samples) {
      /* a candidate that runs over an arrow already drawn is dearer than one that does not, so the
         router takes the way round when there is one */
      /* going over a box is worse than crossing a line: the reader loses the box, not just the
         line's legibility, so a candidate that hits a box is priced out of the running */
      if (bad) cost += bad * 6;
      /* a port another line already uses is the same point twice on one side, which reads as one
         line rather than two: it costs more than any detour the candidates can offer. Only the plan
         board keeps the registry (the map draws its own boxes at its own positions and passes
         bounds), so a surface with its own geometry is priced exactly as it was. */
      if (!bounds) {
        if (a) cost += portNear(a, usedPorts) * 60000;
        if (b) cost += portNear(b, usedPorts) * 60000;
      }
      if (samples && avoid.length) {
        cost += nearRoutes(samples, avoid, 12) * 3000;
        cost += crossesRoutes(samples, avoid) * 5000;
      }
      if (!best || cost < best.cost) best = { d: d, cost: cost, bad: bad, a: a, b: b, pair: pair, samples: samples || null };
    }

    /* A straight line first, when the two boxes face each other and nothing stands between them:
       the shortest honest description of the relation, and the cheapest thing to read. A curve
       that wobbles between two boxes on one axis says something about the pair that is not true. */
    var overlapX = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
    var overlapY = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
    function straight(a, b, pair) {
      var len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      var pts = [];
      for (var i = 0; i <= 16; i++) {
        pts.push({ x: a.x + (b.x - a.x) * (i / 16), y: a.y + (b.y - a.y) * (i / 16) });
      }
      var bad = hits(pts, others, 4) * 1000;
      /* 40 off the cost is the preference: an equally clean straight line always beats a curve */
      consider('M' + round(a.x) + ' ' + round(a.y) + ' L' + round(b.x) + ' ' + round(b.y),
        bad + len * 0.5 - 40, bad, a, b, pair, pts);
    }
    if (overlapX > 40 && (B.y >= A.y + A.h || A.y >= B.y + B.h)) {
      /* siblings are separated inside the band the two boxes share, so a straight line is still
         straight and two of them are not the same line */
      var cx = (Math.max(A.x, B.x) + Math.min(A.x + A.w, B.x + B.w)) / 2;
      var spreadX = Math.min(overlapX, 160);
      var ax = cx + (outF - 0.5) * spreadX;
      var bx = cx + (inF - 0.5) * spreadX;
      if (B.y >= A.y + A.h) straight({ x: ax, y: A.y + A.h }, { x: bx, y: B.y }, ['b', 't']);
      else straight({ x: ax, y: A.y }, { x: bx, y: B.y + B.h }, ['t', 'b']);
    }
    if (overlapY > 40 && (B.x >= A.x + A.w || A.x >= B.x + B.w)) {
      var cy = (Math.max(A.y, B.y) + Math.min(A.y + A.h, B.y + B.h)) / 2;
      var spreadY = Math.min(overlapY, 160);
      var ay = cy + (outF - 0.5) * spreadY;
      var by = cy + (inF - 0.5) * spreadY;
      if (B.x >= A.x + A.w) straight({ x: A.x + A.w, y: ay }, { x: B.x, y: by }, ['r', 'l']);
      else straight({ x: A.x, y: ay }, { x: B.x + B.w, y: by }, ['l', 'r']);
    }

    /* Then a channel that clears the boxes in the way by a small margin and hugs them. The curve
       candidates below can only bow, and a bow that clears a wide box has to keep going: it avoids
       the obstacle and then swings a hundred pixels past it, which reads as a detour rather than
       as an arrow. */
    var CLEAR = 14;
    var bandTop = Math.min(A.y, B.y), bandBottom = Math.max(A.y + A.h, B.y + B.h);
    var bandLeft = Math.min(A.x, B.x), bandRight = Math.max(A.x + A.w, B.x + B.w);
    var inBand = others.filter(function (r) { return r.y < bandBottom && r.y + r.h > bandTop; });
    var inRow = others.filter(function (r) { return r.x < bandRight && r.x + r.w > bandLeft; });
    function channel(poly, pair) {
      poly = poly.map(clampPt);
      var built = polylinePath(poly, 12);
      var bad = hits(built.samples, others, 6) * 1000;
      var len = 0;
      for (var i = 1; i < poly.length; i++) len += Math.hypot(poly[i].x - poly[i - 1].x, poly[i].y - poly[i - 1].y);
      consider(built.d, bad + len * 0.55, bad, poly[0], poly[poly.length - 1], pair, built.samples);
    }
    var chRight = bandRight;
    inBand.forEach(function (r) { chRight = Math.max(chRight, r.x + r.w); });
    var chLeft = bandLeft;
    inBand.forEach(function (r) { chLeft = Math.min(chLeft, r.x); });
    var chBottom = bandBottom;
    inRow.forEach(function (r) { chBottom = Math.max(chBottom, r.y + r.h); });
    var chTop = bandTop;
    inRow.forEach(function (r) { chTop = Math.min(chTop, r.y); });
    /* WHICH SIDE THE LINE GOES ROUND, AND WHY IT SOMETIMES HUGS A CARD'S EDGE.
       A box that stands between two others and spans the full width of the column cannot be
       passed between its own edges: the only ways past it are the gutter on its left and the
       gutter on its right. So the route takes the side with the room, and where neither side has
       a full 14px it tightens to as little as 4px and still stays inside the canvas, because a
       line pinned to the edge of the frame reads as a mistake even when it is inside it.
       This is why a phone-width map shows an arrow running close to a card's edge. That is the
       tightest route the geometry allows; the alternative is drawing over the box, which is the
       one thing an arrow here must not do. Do not "fix" the hugging line into a crossing one. */
    var roomRight = bounds ? (bounds.right - Math.max(A.x + A.w, B.x + B.w)) : Infinity;
    var roomLeft = bounds ? (Math.min(A.x, B.x) - bounds.left) : Infinity;
    var roomBottom = bounds ? (bounds.bottom - Math.max(A.y + A.h, B.y + B.h)) : Infinity;
    var roomTop = bounds ? (Math.min(A.y, B.y) - bounds.top) : Infinity;
    var sideX = roomRight >= roomLeft ? 'r' : 'l';
    var sideY = roomBottom >= roomTop ? 'b' : 't';
    var clearX = Math.max(4, Math.min(CLEAR, (sideX === 'r' ? roomRight : roomLeft) - 2));
    var clearY = Math.max(4, Math.min(CLEAR, (sideY === 'b' ? roomBottom : roomTop) - 2));
    var aMidY = A.y + A.h * outF, bMidY = B.y + B.h * inF;
    var aMidX = A.x + A.w * outF, bMidX = B.x + B.w * inF;
    if (sideX === 'r' && chRight + clearX > Math.max(A.x + A.w, B.x + B.w)) {
      channel([{ x: A.x + A.w, y: aMidY }, { x: chRight + clearX, y: aMidY },
               { x: chRight + clearX, y: bMidY }, { x: B.x + B.w, y: bMidY }], ['r', 'r']);
    }
    if (sideX === 'l' && chLeft - clearX < Math.min(A.x, B.x)) {
      channel([{ x: A.x, y: aMidY }, { x: chLeft - clearX, y: aMidY },
               { x: chLeft - clearX, y: bMidY }, { x: B.x, y: bMidY }], ['l', 'l']);
    }
    if (sideY === 'b' && chBottom + clearY > Math.max(A.y + A.h, B.y + B.h)) {
      channel([{ x: aMidX, y: A.y + A.h }, { x: aMidX, y: chBottom + clearY },
               { x: bMidX, y: chBottom + clearY }, { x: bMidX, y: B.y + B.h }], ['b', 'b']);
    }
    if (sideY === 't' && chTop - clearY < Math.min(A.y, B.y)) {
      channel([{ x: aMidX, y: A.y }, { x: aMidX, y: chTop - clearY },
               { x: bMidX, y: chTop - clearY }, { x: bMidX, y: B.y + B.h }], ['t', 't']);
    }
    pairs.forEach(function (pair) {
      var a = anchorOf(A, pair[0], EDGE_GAP, outF), b = anchorOf(B, pair[1], EDGE_GAP, inF);
      var dist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      var tx = -(b.y - a.y) / dist, ty = (b.x - a.x) / dist;
      var bowBase = Math.max(0, Math.min(26, dist * 0.22));
      [0.45, 0.78].forEach(function (kf) {
        [1, -1].forEach(function (sign) {
          // keep the control points inside the gap so the curve cannot swing back into either box
          /* How far a bend that goes round something reaches.
           *
           * Three reaches were drawn side by side on one seeded plan on 27 December. A fixed
           * 240px made the wide arc the owner had already called strange; a fixed 48px pinched the
           * bend, and he said so in his own words - he wants the turn to look natural, and the
           * generous curve was much better than the tight one. A fixed number cannot be right for
           * both a wide gap and a narrow one, so the reach follows the gap between the two boxes:
           * half the distance between them, never less than 28px, never more than 240. On the
           * seeded plan that reproduces the generous curve exactly; on a narrow gap it stops short
           * of pinching.
           *
           * Only a pair that leaves and enters on the SAME side is going round something; the
           * facing pairs keep the full reach they always had. */
          var sameSide = pair[0] === pair[1];
          var kCap = sameSide ? Math.max(28, Math.min(240, dist * 0.5)) : 240;
          var k = Math.max(12, Math.min(kCap, dist * kf, (dist - 4) / 2));
          var bow = bowBase * sign;
          var c1 = { x: a.x + a.dx * k + tx * bow, y: a.y + a.dy * k + ty * bow };
          var c2 = { x: b.x + b.dx * k + tx * bow, y: b.y + b.dy * k + ty * bow };
          var pts = [];
          for (var i = 0; i <= 18; i++) pts.push(cubicAt(a, c1, c2, b, i / 18));
          var bad = hits(pts, others, 7) * 1000 + hits(pts, [A, B], 1) * 500;
          /* The cost is the length this curve actually travels, not the straight distance between
             its ends. Measured from the chord, a bow that swings a hundred pixels out looked
             cheaper than the hugging channel beside it and won, which is how an arrow that clears
             a box ended up going far past it. */
          var plen = 0;
          for (var pi = 1; pi < pts.length; pi++) plen += Math.hypot(pts[pi].x - pts[pi - 1].x, pts[pi].y - pts[pi - 1].y);
          /* A curve whose first move is away from its target's side of the card crosses the one
             next to it: two arrows leaving one edge, one for a box above and one for a box below,
             used to set off in the same direction and swap over just outside the card. The curve
             now pays for leaving the wrong way, so the arrow to the higher box leaves upward. */
          var dyToB = b.y - a.y, dyLeave = c1.y - a.y;
          var wrongWay = (Math.abs(dyToB) > 30 && Math.abs(dyLeave) > 2 && Math.sign(dyToB) !== Math.sign(dyLeave)) ? 600 : 0;
          /* and the same rule at the far end: an arrow from a box above should arrive at the target
             from above, not swing past it and come back. Two arrows arriving at one box used to
             swap over just before it, which is the crossing left on the seeded plan. */
          var dyArrive = b.y - c2.y;
          if (Math.abs(dyToB) > 30 && Math.abs(dyArrive) > 2 && Math.sign(dyToB) !== Math.sign(dyArrive)) wrongWay += 600;
          consider('M' + round(a.x) + ' ' + round(a.y) +
            ' C' + round(c1.x) + ' ' + round(c1.y) +
            ' ' + round(c2.x) + ' ' + round(c2.y) +
            ' ' + round(b.x) + ' ' + round(b.y), bad + plen * 0.55 + wrongWay, bad, a, b, pair, pts);
        });
      });
    });
    if (best && best.bad > 0) {
      var all = others.concat([A, B]);
      var right = Math.max.apply(null, all.map(function (r) { return r.x + r.w; })) + 26;
      var left = Math.min.apply(null, all.map(function (r) { return r.x; })) - 26;
      var top = Math.min.apply(null, all.map(function (r) { return r.y; })) - 26;
      var bottom = Math.max.apply(null, all.map(function (r) { return r.y + r.h; })) + 26;
      [{ side: 'r', x: right }, { side: 'l', x: left }, { side: 'b', y: bottom }, { side: 't', y: top }].forEach(function (ch) {
        var a = anchorOf(A, ch.side, EDGE_GAP, outF), b = anchorOf(B, ch.side, EDGE_GAP, inF);
        var mid1, mid2;
        if (ch.x != null) { mid1 = { x: ch.x, y: a.y }; mid2 = { x: ch.x, y: b.y }; }
        else { mid1 = { x: a.x, y: ch.y }; mid2 = { x: b.x, y: ch.y }; }
        var poly = [a, mid1, mid2, b];
        var built = polylinePath(poly, 22);
        var bad = hits(built.samples, others, 7) * 1000;
        var len = 0;
        for (var i = 1; i < poly.length; i++) len += Math.hypot(poly[i].x - poly[i - 1].x, poly[i].y - poly[i - 1].y);
        consider(built.d, bad + len * 0.6, bad, a, b, [ch.side, ch.side], built.samples);
      });
    }
    if (!best) return { d: '', a: null, b: null, sideA: 'r', sideB: 'l', samples: null };
    return { d: best.d, a: best.a, b: best.b, samples: best.samples,
             sideA: (best.pair && best.pair[0]) || 'r', sideB: (best.pair && best.pair[1]) || 'l' };
  }

  function markerFor(color) {    var key = String(color).replace(/[^A-Za-z0-9]/g, '');
    if (markerIds[key]) return markerIds[key];
    var id = 'hyt-arrow-' + key;
    var marker = document.createElementNS(NS, 'marker');
    marker.setAttribute('id', id);
    marker.setAttribute('viewBox', '0 0 12 12');
    marker.setAttribute('refX', '11');
    marker.setAttribute('refY', '6');
    marker.setAttribute('markerWidth', '14');
    marker.setAttribute('markerHeight', '14');
    marker.setAttribute('markerUnits', 'userSpaceOnUse');
    marker.setAttribute('orient', 'auto-start-reverse');
    var head = document.createElementNS(NS, 'path');
    head.setAttribute('d', 'M1 1 L11 6 L1 11 z');
    head.setAttribute('fill', color);
    marker.appendChild(head);
    el.defs.appendChild(marker);
    markerIds[key] = id;
    return id;
  }

  /* ── what a line can say ──────────────────────────────────────────────────
     A line between two boxes is a claim about them, so the claims offered are only the ones the
     shipped catalogue can stand behind: the order two steps come in, and a skill both steps teach
     (read from the skills the catalogue lists on the courses in each layer). A pair the data says
     nothing about still gets a plain line, and it is drawn as exactly that - a line, with no
     sentence invented for it. Nothing here is guessed from a title or a name. */
  var stepSkillCache = {};
  var skillDisplay = {};

  /* the catalogue's own spelling wins, so a skill it writes as "SQL" is not renamed "Sql" here */
  function skillLabel(key) {
    if (skillDisplay[key]) return skillDisplay[key];
    return String(key).replace(/(^|[\s/-])([a-z])/g, function (m, sep, ch) { return sep + ch.toUpperCase(); });
  }

  function stepSkills(id) {
    if (stepSkillCache[id]) return stepSkillCache[id];
    var c = itemFor(id);
    var out = [];
    if (c && c.step && Array.isArray(c.courses)) {
      c.courses.forEach(function (row) {
        (row.skills || []).forEach(function (skill) {
          var raw = String(skill || '').trim();
          var k = raw.toLowerCase();
          if (!k) return;
          if (!skillDisplay[k]) skillDisplay[k] = raw;
          if (out.indexOf(k) < 0) out.push(k);
        });
      });
    }
    stepSkillCache[id] = out;
    return out;
  }

  function nameOf(c) { return c ? c.title : 'a removed box'; }

  /* the kinds of line this pair can carry, most meaningful first */
  function relationsFor(fromId, toId) {
    var a = itemFor(fromId), b = itemFor(toId);
    var out = [];
    if (a && b && a.step && b.step) {
      out.push({ rel: 'order', label: 'Comes first', sentence: a.title + ' comes before ' + b.title + '.' });
      var mine = stepSkills(fromId);
      var theirs = stepSkills(toId);
      mine.forEach(function (k) {
        if (theirs.indexOf(k) < 0) return;
        out.push({ rel: 'skill:' + k, label: 'Both teach ' + skillLabel(k), sentence: 'Both teach ' + skillLabel(k) + '.' });
      });
    }
    out.push({ rel: '', label: 'Just a line', sentence: 'A plain line from ' + nameOf(a) + ' to ' + nameOf(b) + '.' });
    return out;
  }

  function relationOf(edge) {
    var from = itemFor(edge.from), to = itemFor(edge.to);
    var rel = String(edge.rel || '');
    if (rel === 'order' && from && to && from.step && to.step) {
      return { rel: rel, sentence: from.title + ' comes before ' + to.title + '.', short: from.title + ' comes before ' + to.title };
    }
    if (rel.indexOf('skill:') === 0 && from && to && from.step && to.step) {
      var k = rel.slice(6);
      if (stepSkills(edge.from).indexOf(k) >= 0 && stepSkills(edge.to).indexOf(k) >= 0) {
        return { rel: rel, sentence: 'Both teach ' + skillLabel(k) + '.', short: 'Both teach ' + skillLabel(k) };
      }
    }
    return { rel: '', sentence: 'A plain line from ' + nameOf(from) + ' to ' + nameOf(to) + '.',
             short: 'Line from ' + nameOf(from) + ' to ' + nameOf(to) };
  }

  function edgeLabel(edge) { return relationOf(edge).short; }

  /* A ladder the page built does not need lines to say what order it is in: the layer bands
     already say it. Its chain edges were drawn as curves that left a box, looped out over the
     canvas and crossed other boxes and their text - at 1440 they swept the whole board and at 375
     they ran across the cards - which read as a drawing that had broken rather than as an order.
     So the auto chain is not drawn for a plan the page built; a line a student joined between two
     boxes is still drawn, because that one is theirs and says something the bands cannot. */
  /* The courses a step is connected to. A ladder the page built has no stored lines - the board
     draws none, because the bands carry the order - so clicking a box used to show nothing at
     all, which is what he described at length: no arrows, no connected courses. The ladder's own
     order is the connection: every box in the layer before this one leads to it, and it leads to
     every box in the layer after. A line a student joined is theirs and is drawn on top. */
  function stepNeighbours(id) {
    var parts = String(id || '').split(':');
    if (parts[0] !== 'step') return [];
    var layerN = Number(parts[2]);
    var L = ladderForTrack(parts[1]);
    if (!L || !isFinite(layerN)) return [];
    var out = [];
    stepBoxes(L).forEach(function (b) {
      if (b.layer === layerN - 1) out.push({ id: b.id, dir: 'from' });
      else if (b.layer === layerN + 1) out.push({ id: b.id, dir: 'to' });
    });
    return out;
  }

  function focusEdges() {
    if (!focusId) return [];
    var out = [], seen = {};
    (state.edges || []).forEach(function (e) {
      if (e.from === focusId || e.to === focusId) { out.push(e); seen[e.from + '>' + e.to] = 1; }
    });
    stepNeighbours(focusId).forEach(function (n) {
      var from = n.dir === 'from' ? n.id : focusId;
      var to = n.dir === 'from' ? focusId : n.id;
      var key = from + '>' + to;
      if (seen[key]) return;
      seen[key] = 1;
      out.push({ id: 'focus:' + key, from: from, to: to, chain: false, focus: true });
    });
    return out;
  }

  function edgesToDraw() {
    var built = !!(state.seeded && state.seeded.track === state.track);
    var list = (state.edges || []).filter(function (e) { return !(built && e.chain === true); });
    focusEdges().forEach(function (e) {
      var dup = list.some(function (x) { return x.from === e.from && x.to === e.to; });
      if (!dup) list.push(e);
    });
    return list;
  }

  /* Clicking a box is a question about one course: what is it joined to. The rest of the board
     steps back, and the status separates saved arrows from suggested neighbours. */
  function setFocus(id) {
    var next = (id && id !== focusId) ? String(id) : '';
    focusId = next;
    var links = {}, joined = new Set(), suggested = new Set();
    if (focusId) {
      focusEdges().forEach(function (e) {
        var other = e.from === focusId ? e.to : e.from;
        if (!nodeEls[other]) return;
        (e.focus ? suggested : joined).add(other);
        if (e.from === focusId) links[e.to] = 1;
        if (e.to === focusId) links[e.from] = 1;
      });
    }
    Object.keys(nodeEls).forEach(function (nid) {
      var node = nodeEls[nid];
      if (!node) return;
      node.classList.toggle('is-focused', !!focusId && nid === focusId);
      node.classList.toggle('is-linked', !!focusId && !!links[nid]);
      node.classList.toggle('is-muted', !!focusId && nid !== focusId && !links[nid]);
    });
    syncEdges();
    if (!focusId) { announce(''); return; }
    var summary = [];
    if (joined.size) summary.push(joined.size + ' joined');
    if (suggested.size) summary.push(suggested.size + ' suggested');
    announce(summary.length ? summary.join(' · ') : 'No connections');
  }

  /* A sub track is a layer, and it is done when every box in it is marked: nothing to click,
     nothing to save separately. The band says so in its own header, so the plan shows finished
     stages without a second list of them. */
  function layerComplete(n) {
    var boxes = items().filter(function (c) { return layerOf(c) === Number(n); });
    if (!boxes.length) return false;
    return boxes.every(function (c) { return !!state.done[c.id] || !!c.ach; });
  }

  function syncEdges() {
    var seen = {};
    /* how many lines arrive at each card, and which of them this one is: three cards pointing at
       one card get three different landing points on it, so the fan-in reads as three lines and
       the card does not look like it has a single connection */
    var drawn = edgesToDraw();
    drawnRoutes = [];
    usedPorts = [];
    /* The fan is ordered by where the other end is, not by the order the arrows were added. Three
       arrows leaving one box for one column take three points down the same edge, and the one that
       goes to the box highest up has to take the highest point: assigned in the order they were
       drawn, two of them crossed within a few pixels of the card and read as one line again. The
       angle to the other box orders them for either edge - down the side for a column, along the
       top or bottom for a row. */
    function centreOf(id) {
      var p = posFor(id) || { x: 0, y: 0 };
      var m = measure(id);
      return { x: p.x + m.w / 2, y: p.y + m.h / 2 };
    }
    var outAt = {}, inAt = {};
    var byFrom = {}, byTo = {};
    drawn.forEach(function (edge) {
      (byFrom[edge.from] = byFrom[edge.from] || []).push(edge);
      (byTo[edge.to] = byTo[edge.to] || []).push(edge);
    });
    Object.keys(byFrom).forEach(function (id) {
      var mine = centreOf(id);
      var list = byFrom[id].slice().sort(function (p, q) {
        var pc = centreOf(p.to), qc = centreOf(q.to);
        return Math.atan2(pc.y - mine.y, pc.x - mine.x) - Math.atan2(qc.y - mine.y, qc.x - mine.x);
      });
      list.forEach(function (edge, i) {
        outAt[edge.id] = list.length > 1 ? 0.5 + (i - (list.length - 1) / 2) * (0.8 / list.length) : 0.5;
      });
    });
    Object.keys(byTo).forEach(function (id) {
      var mine = centreOf(id);
      var list = byTo[id].slice().sort(function (p, q) {
        var pc = centreOf(p.from), qc = centreOf(q.from);
        return Math.atan2(pc.y - mine.y, pc.x - mine.x) - Math.atan2(qc.y - mine.y, qc.x - mine.x);
      });
      list.forEach(function (edge, i) {
        inAt[edge.id] = list.length > 1 ? 0.5 + (i - (list.length - 1) / 2) * (0.8 / list.length) : 0.5;
      });
    });
    drawn.forEach(function (edge) {
      var from = itemFor(edge.from), to = itemFor(edge.to);
      if (!from || !to) return;
      var tIn = inAt[edge.id] == null ? 0.5 : inAt[edge.id];
      var tOut = outAt[edge.id] == null ? 0.5 : outAt[edge.id];
      seen[edge.id] = 1;
      var color = colorOf(from);
      var rec = edgeEls[edge.id];
      if (!rec) {
        var g = document.createElementNS(NS, 'g');
        g.setAttribute('class', edge.focus ? 'hyt-edge is-guide' : 'hyt-edge');
        g.setAttribute('data-edge', edge.id);
        var hit = document.createElementNS(NS, 'path');
        hit.setAttribute('class', 'hyt-edge-hit');
        if (!edge.focus) {
          hit.setAttribute('tabindex', '0');
          hit.setAttribute('role', 'button');
        }
        var line = document.createElementNS(NS, 'path');
        line.setAttribute('class', 'hyt-edge-line');
        if (!edge.focus) g.appendChild(hit);
        else {
          var title = document.createElementNS(NS, 'title');
          title.textContent = 'Suggested connection · not a saved arrow';
          g.appendChild(title);
        }
        g.appendChild(line);
        el.edgeLayer.appendChild(g);
        rec = { g: g, hit: hit, line: line };
        edgeEls[edge.id] = rec;
        (function (edgeId) {
          hit.addEventListener('click', function (ev) {
            ev.stopPropagation();
            removeEdge(edgeId, true);
          });
          hit.addEventListener('keydown', function (ev) {
            if (ev.key === 'Delete' || ev.key === 'Backspace' || ev.key === 'Enter') {
              ev.preventDefault();
              ev.stopPropagation();
              removeEdge(edgeId, true);
            }
          });
          g.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
        })(edge.id);
      }
      var pair = anchorPair(from, to, tIn, tOut);
      var d = (fastEdges ? '' : routeEdge(from.id, to.id, tIn, tOut)) || curvePath(pair.a, pair.b);

      rec.hit.setAttribute('d', d);
      rec.line.setAttribute('d', d);
      /* a new arrow draws itself from its source to its target; an arrow that was already there
         just follows the boxes. Nothing is animated when motion is off. */
      if (pendingDraw[edge.id]) {
        delete pendingDraw[edge.id];
        if (!motionOff() && typeof rec.line.getTotalLength === 'function') {
          var len = rec.line.getTotalLength();
          rec.line.style.transition = 'none';
          rec.line.style.strokeDasharray = len + ' ' + len;
          rec.line.style.strokeDashoffset = String(len);
          void rec.line.getBoundingClientRect();
          rec.line.style.transition = 'stroke-dashoffset .34s ease-out';
          rec.line.style.strokeDashoffset = '0';
          setTimeout(function () {
            rec.line.style.transition = '';
            rec.line.style.strokeDasharray = '';
            rec.line.style.strokeDashoffset = '';
          }, 460);
        }
      }
      rec.line.setAttribute('stroke', color);
      rec.line.setAttribute('marker-end', 'url(#' + markerFor(color) + ')');
      if (!edge.focus) rec.hit.setAttribute('aria-label', edgeLabel(edge) + '. Delete removes it.');
    });
    Object.keys(edgeEls).forEach(function (id) {
      if (!seen[id]) { edgeEls[id].g.remove(); delete edgeEls[id]; }
    });
    syncHitWidth();
  }

  function hasEdge(from, to) {
    return state.edges.some(function (e) { return e.from === from && e.to === to; });
  }

  function addEdge(from, to, opts) {
    var quiet = !!(opts && opts.quiet);
    if (!from || !to || from === to) return false;
    var a = itemFor(from), b = itemFor(to);
    if (!a || !b) return false;
    if (a.ach || b.ach) {
      if (!quiet) announce('An achievement is a record, not a plan box, so it cannot be joined from this canvas.');
      return false;
    }
    if (hasEdge(from, to)) {
      if (!quiet) announce('Those two boxes are already joined.');
      return false;
    }
    var rel = (opts && typeof opts.rel === 'string') ? opts.rel.slice(0, 80) : '';
    /* a meaning is only kept when the data backs it for this pair; anything else is a plain line */
    var allowed = relationsFor(from, to).some(function (k) { return k.rel === rel; });
    if (!allowed) rel = '';
    pushUndo();
    /* both fields a stored edge carries, written here rather than left to the reader: an edge that
       reaches the account without them comes back with them, and the row and the plan a file
       carries would then differ by a field nobody chose.

       chain is false, and written out rather than inferred from the two ends. adopt() reads an
       arrow between two steps with no chain flag as one the page drew for a ladder, and a seeded
       ladder hides those, so an arrow a person joins between two numbered boxes was saved, counted
       in state.edges, and then not drawn at all on the next paint. This is the person's arrow, so
       it says so - the same rule the Join row's own lines follow a few hundred lines up. */
    var edge = { id: newEdgeId(), from: from, to: to, rel: rel, chain: false };
    pendingDraw[edge.id] = 1;
    state.edges.push(edge);
    save();
    syncEdges();
    if (!quiet) announce(relationOf(edge).sentence, 'Undo', undo);
    return true;
  }

  function removeEdge(id, askUndo) {
    var idx = state.edges.map(function (e) { return e.id; }).indexOf(id);
    if (idx < 0) return;
    var label = edgeLabel(state.edges[idx]);
    pushUndo();
    state.edges.splice(idx, 1);
    save();
    syncEdges();
    /* The line said the same sentence it printed when the arrow was added, so a reader who removed
       one read "A comes before B" again and could not tell whether the arrow was gone. It says what
       happened, then the sentence it was, so the undo still names the thing being put back. */
    announce('Arrow removed: ' + label, askUndo ? 'Undo' : '', askUndo ? undo : null);
  }

  /* A box dragged on the map. Same field, same save, same undo as a drag on the canvas. */
  function moveBox(id, x, y) {
    if (!itemFor(id) || !isFinite(x) || !isFinite(y)) return false;
    pushUndo();
    state.pos[id] = { x: Math.round(x), y: Math.round(y) };
    save();
    render();
    return true;
  }

  /* Taking a box off the map is taking it out of the plan: there is one list of steps, and a box
     that stayed in the plan while vanishing from its picture would be the two views drifting. */
  function removeBox(id) {
    if (!itemFor(id)) return false;
    removeNode(id);
    return true;
  }

  function removeNode(id) {
    var item = itemFor(id);
    if (state.proofMedia[id] && !window.confirm('Remove this step and permanently delete its proof picture?')) return;
    pushUndo();
    delete state.proofMedia[id];
    state.ids = state.ids.filter(function (x) { return x !== id; });
    delete state.pos[id]; delete state.notes[id]; delete state.custom[id]; delete state.cardText[id];
    state.edges = state.edges.filter(function (e) { return e.from !== id && e.to !== id; });
    if (connectFrom === id) cancelConnect(true);
    save(); render();
    announce('Removed ' + (item ? item.title : 'the box') + '.', 'Undo', undo);
  }

  /* ── view: pan and zoom ──────────────────────────────────────────────────── */

  /* A pan that leaves the content's right or bottom edge outside the canvas is a sentence cut in
     half: the family's own line sits at the band's right end, so 28px of pan is enough to hide it.
     When the content fits inside the canvas the pan is clamped so it does; when it does not fit the
     person pans, which is what the canvas is for. */
  function clampViewToCanvas() {
    if (!el.cv || !el.world) return;
    var box = el.cv.getBoundingClientRect();
    var content = flowBox && flowBox.w ? flowBox : null;
    var k = state.view.k || 1;
    if (!content) return;
    var roomX = box.width - content.w * k;
    var roomY = box.height - content.h * k;
    var x = Math.min(0, Math.max(roomX > 0 ? 0 : roomX, state.view.x));
    var y = Math.min(0, Math.max(roomY > 0 ? 0 : roomY, state.view.y));
    if (x !== state.view.x || y !== state.view.y) { state.view.x = x; state.view.y = y; }
  }

  /* the width the stored view was recorded at, kept with the view itself */
  /* The width the view was RECORDED at, captured before anything can rewrite it. applyView() stamps
     state.view.w with the canvas's current width on every render, and the check used to run after a
     render - so it compared the record against the width it had just been overwritten with, the
     difference was always zero, and the branch could never fire. Nothing here may read state.view.w. */
  var recordedViewWidth = 0;

  function rememberRecordedWidth(doc) {
    recordedViewWidth = Number(doc && doc.view && doc.view.w) || 0;
  }

  function viewWidthMoved() {
    if (!recordedViewWidth || !el.cv) return false;
    var now = Math.round(el.cv.getBoundingClientRect().width);
    return now > 0 && Math.abs(now - recordedViewWidth) > 40;
  }

  function applyView() {
    if (el.cv) { state.view.w = Math.round(el.cv.getBoundingClientRect().width) || state.view.w; }
    clampViewToCanvas();
    if (el.world) {
      el.world.style.transform = 'translate(' + state.view.x + 'px,' + state.view.y + 'px) scale(' + state.view.k + ')';
    }
    if (el.cv) {
      el.cv.style.backgroundSize = (22 * state.view.k) + 'px ' + (22 * state.view.k) + 'px';
      el.cv.style.backgroundPosition = state.view.x + 'px ' + state.view.y + 'px';
    }
    /* named, because the plan and the connection map fit their own content and a person reading
       two different percentages for one plan should not have to guess which is which */
    var level = document.getElementById('hyt-zoom-level');
    if (level) level.textContent = 'Plan ' + Math.round(state.view.k * 100) + '%';
    syncHitWidth();
  }

  /* the arrow's click/tap target keeps a constant size on screen, so it stays
     easy to hit on a phone even when the canvas is zoomed out */
  function syncHitWidth() {
    var w = 26 / state.view.k;
    Object.keys(edgeEls).forEach(function (id) { edgeEls[id].hit.setAttribute('stroke-width', w); });
  }

  function zoomAt(factor, clientX, clientY) {
    if (!el.cv) return;
    var rect = el.cv.getBoundingClientRect();
    var k2 = clampK(state.view.k * factor);
    if (k2 === state.view.k) return;
    var sx = (clientX == null ? rect.width / 2 : clientX - rect.left);
    var sy = (clientY == null ? rect.height / 2 : clientY - rect.top);
    state.view.x = sx - (sx - state.view.x) * (k2 / state.view.k);
    state.view.y = sy - (sy - state.view.y) * (k2 / state.view.k);
    state.view.k = k2;
    applyView();
    save({ localOnly: false });
  }

  function fitView(opts) {
    if (!el.cv) return;
    /* a fit that leaves a note off the canvas is a fit that hid something the person wrote, so a
       caller that has just arranged the notes asks for them to be in the frame too */
    var b = bounds(!!(opts && opts.notes));
    var rect = el.cv.getBoundingClientRect();
    var pad = 28;
    var k = Math.min((rect.width - pad * 2) / b.w, (rect.height - pad * 2) / b.h, 1);
    if (opts && opts.minK) k = Math.max(k, opts.minK);
    state.view.k = clampK(k);
    var k2 = state.view.k;
    var fitsX = b.w * k2 <= rect.width - pad * 2;
    var fitsY = b.h * k2 <= rect.height - pad * 2;
    state.view.x = pad - b.x * k2 + (fitsX ? (rect.width - pad * 2 - b.w * k2) / 2 : 0);
    state.view.y = pad - b.y * k2 + (fitsY ? (rect.height - pad * 2 - b.h * k2) / 2 : 0);
    applyView();
    /* a fit is derived: the page positioned the canvas, the person did not. It is kept on this
       device and not pushed to the account - a fit on every load was one write per view. */
    save({ localOnly: true, derived: true });
  }

  /* ── from an ordered board to the free canvas ───────────────────────────────
     He drew a plan in Layers and could not get it out: pressing Free canvas threw away the
     arrangement the ordered view had computed, because a box's place in Layers and the chain is
     derived on every draw and never written to `state.pos`. The cards reappeared stacked at the
     default spots and the lines the bands had drawn were gone, so the plan he had built read as a
     pile. Pressing Free canvas now carries the board across instead of discarding it: every box
     keeps the place it had on screen, and the reading order it was drawn in becomes the arrows
     that hold it together. It is one press, it is undoable, and it says what it did. */
  function orderedBoard() { return state.layout === 'layers' || state.layout === 'chain'; }

  function adoptOrderedPositions() {
    var moved = 0;
    items().forEach(function (c) {
      var p = flowPos[c.id];
      if (!p || !isFinite(p.x) || !isFinite(p.y)) return;
      state.pos[c.id] = { x: Math.round(p.x), y: Math.round(p.y) };
      moved += 1;
    });
    return moved;
  }

  function hasEdgeBetween(a, b) {
    return state.edges.some(function (e) {
      return (e.from === a && e.to === b) || (e.from === b && e.to === a);
    });
  }

  /* The connections the ordered board was drawing, as edges the canvas can draw. A ladder's bands
     are shelves, not arrows, so nothing was stored; the order the boxes were laid out in is the
     only record of what was joined to what, and a path through that order is what keeps the cards
     reading as one plan instead of a scatter. An arrow the person drew is never duplicated and
     never replaced, in either direction. */
  function connectInReadingOrder() {
    var order = items().filter(function (c) { return !c.ach; }).slice().sort(function (a, b) {
      var pa = state.pos[a.id] || flowPos[a.id] || { x: 0, y: 0 };
      var pb = state.pos[b.id] || flowPos[b.id] || { x: 0, y: 0 };
      if (Math.abs(pa.y - pb.y) > 24) return pa.y - pb.y;
      if (pa.x !== pb.x) return pa.x - pb.x;
      return 0;
    });
    var added = 0;
    for (var i = 0; i + 1 < order.length; i++) {
      /* Only boxes the track put there: a box with no layer is one he added himself, and a line
         between two of his own boxes is a connection he did not draw. On a hand-made plan the
         conversion used to chain every consecutive pair in reading order, so a plan with three
         arrows of his own came out of the press claiming eleven. The ladder's own boxes all carry
         a layer, so its progression is still drawn. */
      if (layerOf(order[i]) === null || layerOf(order[i + 1]) === null) continue;
      var from = order[i].id, to = order[i + 1].id;
      if (from === to || hasEdgeBetween(from, to)) continue;
      state.edges.push({ id: newEdgeId(), from: from, to: to, rel: '', chain: true });
      added += 1;
    }
    return added;
  }

  function resetLayout() {
    pushUndo();
    state.pos = {};
    render();
    ensurePositions();
    withMove(function () { items().forEach(function (c) { placeNode(nodeEls[c.id], c.id); }); });
    syncEdges();
    fitView();
    save();
    announce('Layout reset to the default arrangement.', 'Undo', undo);
  }

  /* Tidy: one press that organises what the person already arranged.
     He asked for a control "like a dice" - press it and the layout becomes easy to read, with
     the arrows kept and not turned around. So it does not choose a new order for him: it keeps
     the order the boxes are already in, and the arrows are never touched. state.edges is the
     person's own record of what points at what, and a tidy that redrew them would be a
     different plan.

     The arrangement is the plan's own levels, one row per layer, because that is the shape its
     arrows already have: a ladder's edges run from one layer to the next, so a row per layer
     puts every arrow between two neighbouring rows, where it is a short step through the gutter.
     Arranging by reading order instead - which is what this did first - scattered the layers
     across rows and every arrow then had to cross the arrangement to reach its target: measured
     on the Data Science ladder, 8 of 12 arrows passed over a card that was not one of their two
     ends. A tidy whose arrows look scrambled is the thing he asked us to prevent, so the levels
     decide the rows.
     A plan with no layers at all (only boxes of his own) has no such shape to follow, and falls
     back to a grid whose column count is the one closest to the shape of the panel. */
  function tidyLayout() {
    if (!el.cv) return;
    var list = items().filter(function (c) { return !c.ach; });
    if (!list.length) { announce('Nothing to tidy yet.'); return; }
    pushUndo();
    var rect = el.cv.getBoundingClientRect();
    /* Wider gutters than the default 28px spacing, because an arrow has to be able to run between
       two boxes without touching either: the router keeps 9px of clearance at each end and bends
       up to 26px, so a 28px gutter leaves it no clean route and it falls back to going around the
       outside of the whole arrangement. */
    var gapX = 64, gapY = 52;
    var pad = 36;
    /* The order the person sees: rows first, and within a row left to right. A 24px tolerance
       keeps two boxes that are meant to be side by side in the same row instead of splitting
       them because one sits a few pixels higher. */
    var order = list.slice().sort(function (a, b) {
      var pa = state.pos[a.id] || { x: 0, y: 0 }, pb = state.pos[b.id] || { x: 0, y: 0 };
      if (Math.abs(pa.y - pb.y) > 24) return pa.y - pb.y;
      if (pa.x !== pb.x) return pa.x - pb.x;
      return list.indexOf(a) - list.indexOf(b);
    });
    var widest = 0;
    order.forEach(function (c) { widest = Math.max(widest, measure(c.id).w); });
    var colW = widest + gapX;

    /* the rows: one per level, and a box the catalogue gives no layer goes under the last one */
    var levels = {}, levelOrder = [], anyLayer = false;
    order.forEach(function (c) {
      var n = layerOf(c);
      if (n) anyLayer = true;
      var key = n ? String(n) : 'x';
      if (!levels[key]) { levels[key] = []; levelOrder.push(key); }
      levels[key].push(c);
    });
    levelOrder.sort(function (a, b) {
      if (a === 'x') return 1;
      if (b === 'x') return -1;
      return Number(a) - Number(b);
    });

    var rows = [];
    if (anyLayer) {
      rows = levelOrder.map(function (k) { return levels[k]; });
    } else {
      /* no layers to follow: a grid whose shape matches the panel's. Filling the width instead
         put the fourteen boxes of a ladder into seven columns two deep and the fit that followed
         shrank them to 45%, which is a tidy that makes the plan unreadable. */
      var totalH = 0;
      order.forEach(function (c) { totalH += measure(c.id).h; });
      var avgRowH = totalH / order.length + gapY;
      var panelAspect = rect.width / Math.max(1, rect.height);
      var cols = 1, best = Infinity;
      for (var n = 1; n <= order.length; n++) {
        var score = Math.abs(Math.log(((n * colW) / (Math.ceil(order.length / n) * avgRowH)) / panelAspect));
        if (score < best - 1e-9) { best = score; cols = n; }
      }
      for (var i = 0; i < order.length; i += cols) rows.push(order.slice(i, i + cols));
    }

    /* A phone cannot hold two 232px cards side by side in a 306px canvas: laid out in columns the
       arrangement is wider than the board, the fit shrinks it to 39%, and the plan is unreadable.
       On a narrow board the arrangement is one card per row instead - which is also what "fits the
       whole screen lengthwise" means there - and the rows then fill the height. */
    if (rect.width < 560 && anyLayer) rows = order.map(function (c) { return [c]; });

    /* A column of one card per row on a narrow board is the arrangement the phone already had: the
       card is as wide as the board can hold, and the only thing left to fit is height, which the
       board answers by growing. So it is placed flush to the board's left edge with no side pad -
       measured at 375 before this, the pad and the gap pushed the column 35px past the board and
       the width fit then scaled the whole plan to 83%, shrinking the text to fit a width the
       column would have fitted if it had been placed inside it. */
    var singleColumn = rect.width < 560 && rows.length === order.length;
    var positions = {}, y = pad, maxRowW = 0;
    rows.forEach(function (row) { maxRowW = Math.max(maxRowW, row.length * colW - gapX); });
    rows.forEach(function (row) {
      var rowH = 0;
      row.forEach(function (c) { rowH = Math.max(rowH, measure(c.id).h); });
      var rowW = row.length * colW - gapX;
      var x0 = singleColumn ? 0 : pad + Math.max(0, (maxRowW - rowW) / 2);
      row.forEach(function (c, i) { positions[c.id] = { x: Math.round(x0 + i * colW), y: Math.round(y) }; });
      y += rowH + gapY;
    });

    /* A note is part of what he arranged, so the tidy arranges it too: it goes in its own column
       to the right of the boxes, in the order the person was reading them, at the size they made
       it. Left where it was, a note ended up underneath the tidied arrangement - measured at 1280,
       the note sat across two cards and hid their titles, which is a tidy that broke the thing it
       was tidying. Nothing is deleted and no note changes its words.
       The column is reserved before the boxes are spread, because the spread is what decides how
       far right the boxes reach: measured at 1280 with three notes, the note was placed against
       the arrangement the grid had just built and the spread then ran the boxes over it. */
    var notes = (state.cards || []).slice();
    var widestNote = 0;
    var noteStackH = 0;
    notes.forEach(function (n) {
      n.w = Math.max(140, Math.round(Number(n.w) || 280));
      n.h = Math.max(90, Math.round(Number(n.h) || 160));
      widestNote = Math.max(widestNote, n.w);
    });
    notes.sort(function (a, b) {
      if (Math.abs(a.y - b.y) > 24) return a.y - b.y;
      if (a.x !== b.x) return a.x - b.x;
      return 0;
    });
    notes.forEach(function (n, i) { noteStackH += n.h + (i ? gapY : 0); });
    /* Beside the boxes when the panel can hold a column and a plan at the same time, under them
       when it cannot. A note column squeezed against the right edge of the panel is a note that is
       clipped or that shrinks the whole plan to fit - measured at 1280 with four boxes in two rows,
       the column landed at 884 in a 1151 canvas and the note's text ran past the frame. */
    var notesBeside = notes.length > 0 && widestNote > 0 &&
      (rect.width - pad * 2 - (widestNote + gapX)) >= Math.min(rect.width - pad * 2, 2 * NODE_W) &&
      noteStackH <= Math.max(0, rect.height - pad * 2);
    var noteColumn = notesBeside ? widestNote + gapX : 0;

    /* Fill the room, from two numbers and nothing else. A tidy that only shrank left the plan
       perched at 100% in the corner of a large canvas; the attempts that spread it by measuring
       where the cards had landed gave 0.91 on one run and 0.64 on the next for the same plan,
       because the measurement moved while the page was still settling. So the row's width is the
       card's own width times how many cards are in it - a constant and a count - and the spare
       room is the board's width minus that, divided by the number of gaps between the cards.
       Cards keep the size they are drawn at, so the zoom stays at 100%. */
    var availW = Math.max(0, rect.width - pad * 2 - noteColumn);
    var availH = Math.max(0, rect.height - pad * 2);
    var cardW = NODE_W;
    var rowHeights = rows.map(function (row) {
      return row.reduce(function (tallest, c) { return Math.max(tallest, measure(c.id).h); }, 0);
    });
    var rowGap = gapY;
    if (rows.length > 1) {
      var stacked = rowHeights.reduce(function (a, b) { return a + b; }, 0);
      /* the rows stay related: a vertical gap that fills the whole board puts the second row so
         far from the first that the plan reads as two plans. The width is what fills. */
      rowGap = Math.min(220, Math.max(gapY, (availH - stacked) / (rows.length - 1)));
    }
    /* The rows keep a readable distance from each other, and what is left of the height centres
       them: a plan perched at the top of a tall board reads as unfinished, and stretching the gaps
       to the board's full height made two rows read as two separate plans. The width is what
       fills; the height is what balances. */
    var usedH = rowHeights.reduce(function (a, b) { return a + b; }, 0) + rowGap * Math.max(0, rows.length - 1);
    var spreadY = pad + Math.max(0, (availH - usedH) / 2);
    rows.forEach(function (row, ri) {
      var gap = gapX;
      /* the cards' own widths, not the nominal one: a card is as wide as its title makes it, and
         spreading rows by NODE_W left a 1280 plan 1208px wide in a 1151px board with eight of its
         fifteen cards outside the surface */
      var rowCardsW = row.reduce(function (t, c) { return t + measure(c.id).w; }, 0);
      if (row.length > 1) gap = Math.max(gapX, (availW - rowCardsW) / (row.length - 1));
      var spreadX = pad;
      row.forEach(function (c) {
        positions[c.id] = { x: Math.round(spreadX), y: Math.round(spreadY) };
        spreadX += measure(c.id).w + gap;
      });
      spreadY += rowHeights[ri] + rowGap;
    });

    /* Where the arrangement actually ended up, after the spread. The notes are placed against
       that: beside its right edge, or in rows under its bottom. */
    if (notes.length) {
      var arrRight = pad;
      var arrBottom = pad;
      Object.keys(positions).forEach(function (id) {
        arrRight = Math.max(arrRight, positions[id].x + measure(id).w);
        arrBottom = Math.max(arrBottom, positions[id].y + measure(id).h);
      });
      var nx = notesBeside ? arrRight + gapX : pad;
      var ny = notesBeside ? pad : arrBottom + gapY;
      var rowH2 = 0;
      notes.forEach(function (n) {
        if (notesBeside) {
          n.x = Math.round(nx); n.y = Math.round(ny);
          ny += n.h + gapY;
          return;
        }
        if (nx > pad && nx + n.w > arrRight) { nx = pad; ny += rowH2 + gapY; rowH2 = 0; }
        n.x = Math.round(nx); n.y = Math.round(ny);
        nx += n.w + gapX; rowH2 = Math.max(rowH2, n.h);
      });
      /* A note under the arrangement makes the arrangement taller than the canvas, and the tidy
         leaves the view at 100% from the origin - so a note past the canvas's bottom edge is a
         note drawn outside the surface the person is looking at, and "reachable by panning" is
         not reachable. The canvas grows to hold the note instead of the note hanging off it. */
      var contentBottom = arrBottom;
      notes.forEach(function (n) { contentBottom = Math.max(contentBottom, n.y + n.h); });
      var needH = Math.round(contentBottom + pad);
      if (needH > rect.height) el.cv.style.height = Math.min(2800, needH) + 'px';
    }

    withMove(function () {
      order.forEach(function (c) {
        state.pos[c.id] = positions[c.id];
        placeNode(nodeEls[c.id], c.id);
      });
      if (notes.length) syncNotes();
    });
    syncEdges();
    /* A fit that shrinks a plan just laid out to the board's own edges is the tidy undoing itself:
       the rows were placed against that board, so the view that shows them is the board at 100%
       from its origin. The canvas was grown above to hold any note placed under the arrangement,
       so the whole of it is on the surface; the arrangement itself is what the press promised. */
    /* and if the arrangement still does not fit - rows taller than the board, or a wide card that
       no gap can absorb - the view is scaled to hold it rather than left showing part of it. The
       press promises the whole plan on the screen, and a tidy that leaves cards past the edge has
       not done what its name says. */
    var contentW = 0, contentH = 0;
    Object.keys(positions).forEach(function (id) {
      contentW = Math.max(contentW, positions[id].x + measure(id).w);
      contentH = Math.max(contentH, positions[id].y + measure(id).h);
    });
    (state.cards || []).forEach(function (n) {
      contentW = Math.max(contentW, Number(n.x || 0) + Number(n.w || 0));
      contentH = Math.max(contentH, Number(n.y || 0) + Number(n.h || 0));
    });
    /* Height is answered by the surface, not by shrinking: a phone holding fifteen rows needs a
       board a screen and a half long, and a plan shrunk to 27% to fit 917px is a plan nobody can
       read. The board grows to hold the arrangement - the same rule it already follows for its own
       drawing - and the page scrolls. Only width shrinks the view, because a card wider than the
       board is a card with no readable size at any zoom. */
    if (contentH > 0 && el.cv && contentH + pad > rect.height) {
      el.cv.style.height = Math.round(contentH + pad) + 'px';
    }
    var fitK = 1;
    if (contentW > 0) {
      fitK = Math.min(1, (rect.width - (singleColumn ? 0 : pad)) / contentW);
      /* ...and on the single column the test is the cards' own rects, not the arrangement's derived
         bounds: contentW carries the row's gaps and the arrow overshoot, which at 375 measured 363
         against a 343px board and scaled the column to 94% although the widest card was 288. A
         column whose cards fit the board is a column that fits. */
      if (singleColumn) {
        var widestCard = 0;
        order.forEach(function (c) { widestCard = Math.max(widestCard, measure(c.id).w); });
        if (widestCard && widestCard <= rect.width) fitK = 1;
      }
      if (fitK > 0.999) fitK = 1;
    }
    state.view.x = 0;
    state.view.y = 0;
    state.view.k = fitK;
    applyView();
    save();
    announce('Tidied into ' + rows.length + (rows.length === 1 ? ' row' : ' rows') +
      (anyLayer ? ', one per layer' : '') + '. Every arrow kept.' +
      (notes.length ? (notesBeside ? ' Your notes are beside the boxes.' : ' Your notes are under the boxes.') : ''),
      'Undo', undo);
  }

  /* the boxes must be reachable when the page is opened on a narrower screen
     than the one the view was saved on: fit only when they do not fit */
  function contentFits() {
    if (!el.cv) return true;
    var b = bounds();
    var rect = el.cv.getBoundingClientRect();
    var left = state.view.x + b.x * state.view.k;
    var top = state.view.y + b.y * state.view.k;
    return left >= -2 && top >= -2 &&
      left + b.w * state.view.k <= rect.width + 2 &&
      top + b.h * state.view.k <= rect.height + 2;
  }

  function ensureVisibleView() {
    if (!el.cv || !items().length) return;
    if (contentFits()) return;
    // a roadmap laid out on a desktop is wider than a phone screen: shrink to fit
    // but not below a readable size, and let him pan for the rest
    fitView({ minK: 0.62 });
  }

  /* ── pointer interaction: pan, pinch, node drag, arrow drawing ───────────── */

  function worldPoint(clientX, clientY) {
    /* A plan with nothing on it is drawn as its empty state, which carries no canvas element - so
       a point is read against the board itself. Without this the first shape drawn on a new plan,
       and the first saved course dropped on one, threw here instead of landing. */
    var surface = el.cv || document.getElementById('hyt-graph');
    if (!surface) return { x: 0, y: 0 };
    var rect = surface.getBoundingClientRect();
    return {
      x: (clientX - rect.left - state.view.x) / state.view.k,
      y: (clientY - rect.top - state.view.y) / state.view.k
    };
  }

  function setDrawNote(on) {
    drawNoteArmed = !!on;
    if (drawNoteArmed) { disarmInk(); ensureBoard(); }
    if (noteDraw) {
      var drawing = noteDraw;
      noteDraw = null;
      drawing.ghost.remove();
      if (drawing.cv.hasPointerCapture(drawing.id)) drawing.cv.releasePointerCapture(drawing.id);
    }
    syncDrawNote();
  }

  function syncDrawNote() {
    var b = document.getElementById('hyt-draw-note');
    if (b) b.setAttribute('aria-pressed', drawNoteArmed ? 'true' : 'false');
    if (el.cv) el.cv.classList.toggle('drawing-note', drawNoteArmed);
  }

  function drawNoteBounds(cv, e) {
    var r = cv.getBoundingClientRect();
    var end = worldPoint(Math.max(r.left, Math.min(r.right, e.clientX)), Math.max(r.top, Math.min(r.bottom, e.clientY)));
    var start = noteDraw.start;
    var w = Math.max(180, Math.min(900, Math.round(Math.abs(end.x - start.x))));
    var h = Math.max(100, Math.min(700, Math.round(Math.abs(end.y - start.y))));
    return { x: Math.round(end.x < start.x ? start.x - w : start.x),
      y: Math.round(end.y < start.y ? start.y - h : start.y), w: w, h: h };
  }

  function wireViewport(cv) {
    cv.addEventListener('pointerdown', function (e) {
      if (ordered()) return;
      if (e.target.closest('.hyt-cnode, .hyt-note')) return;
      if (e.target.closest('.hyt-edge-hit')) return;
      if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
      if (inkArmed) {
        /* a press on the board starts a stroke; a press on something already on it belongs to that
           thing, so a card, a shape or a note is not drawn over by accident */
        if (e.button !== 0 || inkStroke) return;
        if (e.target.closest('.hyt-cnode, .hyt-note, .hyt-shape, .hyt-text, .hyt-edge-hit')) return;
        beginInk(cv, e);
        e.preventDefault();
        return;
      }
      if (drawNoteArmed) {
        if (e.button !== 0 || noteDraw) return;
        var ghost = document.createElement('div');
        ghost.className = 'hyt-note-outline';
        ghost.setAttribute('aria-hidden', 'true');
        ghost.hidden = true;
        el.world.appendChild(ghost);
        noteDraw = { id: e.pointerId, cv: cv, ghost: ghost, start: worldPoint(e.clientX, e.clientY), x: e.clientX, y: e.clientY };
        try { cv.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
        e.preventDefault();
        return;
      }
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (Object.keys(pointers).length >= 2) { beginPinch(); return; }
      pan = { id: e.pointerId, x: e.clientX, y: e.clientY, vx: state.view.x, vy: state.view.y, moved: false };
      cv.classList.add('panning');
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
      e.preventDefault();
    });

    cv.addEventListener('pointermove', function (e) {
      if (inkStroke && inkStroke.id === e.pointerId) { extendInk(e); return; }
      if (noteDraw && noteDraw.id === e.pointerId) {
        if (Math.hypot(e.clientX - noteDraw.x, e.clientY - noteDraw.y) < 5 && noteDraw.ghost.hidden) return;
        var box = drawNoteBounds(cv, e);
        var ghost = noteDraw.ghost;
        ghost.style.transform = 'translate(' + box.x + 'px,' + box.y + 'px)';
        ghost.style.width = box.w + 'px'; ghost.style.height = box.h + 'px';
        ghost.hidden = false;
        return;
      }
      if (pointers[e.pointerId]) { pointers[e.pointerId].x = e.clientX; pointers[e.pointerId].y = e.clientY; }
      if (pinch && Object.keys(pointers).length >= 2) { movePinch(); e.preventDefault(); return; }
      if (!pan || pan.id !== e.pointerId) return;
      var dx = e.clientX - pan.x, dy = e.clientY - pan.y;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) pan.moved = true;
      state.view.x = pan.vx + dx;
      state.view.y = pan.vy + dy;
      applyView();
    });

    function endPointer(e) {
      if (inkStroke && inkStroke.id === e.pointerId) { endInk(e); return; }
      if (noteDraw && noteDraw.id === e.pointerId) {
        var box = null;
        if (e.type === 'pointerup') {
          box = Math.hypot(e.clientX - noteDraw.x, e.clientY - noteDraw.y) >= 5
            ? drawNoteBounds(cv, e) : { x: Math.round(noteDraw.start.x), y: Math.round(noteDraw.start.y), w: 280, h: 160 };
        }
        setDrawNote(false);
        if (box) addNote(box);
        return;
      }
      delete pointers[e.pointerId];
      if (pinch && Object.keys(pointers).length < 2) { pinch = null; save(); }
      if (pan && pan.id === e.pointerId) {
        if (pan.moved) save();
        pan = null;
        cv.classList.remove('panning');
      }
    }
    cv.addEventListener('pointerup', endPointer);
    cv.addEventListener('pointercancel', endPointer);
    cv.addEventListener('lostpointercapture', endPointer);
    cv.addEventListener('wheel', function (e) {
      if (ordered()) return;
      e.preventDefault();
      if (!noteDraw) zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX, e.clientY);
    }, { passive: false });
    cv.addEventListener('dblclick', function (e) {
      if (drawNoteArmed || e.target.closest('.hyt-cnode, .hyt-note, .hyt-edge-hit')) return;
      zoomAt(1.25, e.clientX, e.clientY);
    });
  }

  function beginPinch() {
    var ids = Object.keys(pointers);
    if (ids.length < 2) return;
    var p1 = pointers[ids[0]], p2 = pointers[ids[1]];
    var rect = el.cv.getBoundingClientRect();
    pinch = {
      dist: Math.hypot(p1.x - p2.x, p1.y - p2.y) || 1,
      k: state.view.k,
      mid: { x: (p1.x + p2.x) / 2 - rect.left, y: (p1.y + p2.y) / 2 - rect.top },
      view: { x: state.view.x, y: state.view.y }
    };
    pan = null;
    el.cv.classList.remove('panning');
  }

  function movePinch() {
    var ids = Object.keys(pointers);
    if (ids.length < 2 || !pinch) return;
    var p1 = pointers[ids[0]], p2 = pointers[ids[1]];
    var rect = el.cv.getBoundingClientRect();
    var dist = Math.hypot(p1.x - p2.x, p1.y - p2.y) || 1;
    var k2 = clampK(pinch.k * (dist / pinch.dist));
    var mid = { x: (p1.x + p2.x) / 2 - rect.left, y: (p1.y + p2.y) / 2 - rect.top };
    state.view.k = k2;
    state.view.x = mid.x - (pinch.mid.x - pinch.view.x) * (k2 / pinch.k);
    state.view.y = mid.y - (pinch.mid.y - pinch.view.y) * (k2 / pinch.k);
    applyView();
  }

  var lastUndoAt = 0;
  function pushUndoThrottled() {
    var now = Date.now();
    if (now - lastUndoAt < 800) return;
    lastUndoAt = now;
    pushUndo();
  }

  function wireNode(node) {
    var id = node.getAttribute('data-id');

    /* A click on the card asks what this course is joined to. The title is a link and the action
       buttons do their own thing, so those are left alone. */
    node.addEventListener('click', function (e) {
      if (e.target.closest('a, button, select, input, textarea, label')) return;
      setFocus(id);
    });

    // Grab the box anywhere except its own action buttons: the title is a link, so
    // a drag from it moves the box and a plain click still opens the course. No
    // pointer capture here: capture would retarget the click and eat that link.
    node.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.hyt-node-actions')) return;
      if (e.target.closest('.hyt-node-edit') || e.target.closest('select')) return;
      /* An ordered view places a box by its layer, not by a hand: there is nothing to drag
         there, and a drag that fought the layout would put a box where the next render cannot
         keep it. */
      if (ordered()) return;
      var p = state.pos[id];
      if (!p) return;
      drag = { id: e.pointerId, node: node, sx: e.clientX, sy: e.clientY, x0: p.x, y0: p.y, moved: false };
      try { node.focus({ preventScroll: true }); } catch (err) { node.focus(); }
      document.addEventListener('pointermove', onDragMove);
      document.addEventListener('pointerup', endDrag);
      document.addEventListener('pointercancel', endDrag);
      e.stopPropagation();
    });

    // a step box opens its own courses in place: no new boxes, just the list
    node.addEventListener('click', function (e) {
      if (suppressClick) return;
      var c = itemFor(id);
      if (!c || !c.step) return;
      if (e.target.closest('a') || e.target.closest('.hyt-node-actions')) return;
      e.preventDefault();
      var wasH = measure(id).h;
      openSteps[id] = !openSteps[id];
      render();
      if (pushDownAfter(id, wasH)) {
        items().forEach(function (x) { placeNode(nodeEls[x.id], x.id); });
        syncEdges();
        save();
      }
      // an opened box is taller than the closed one: bring it back into view without shrinking
      // the canvas under the person's hands, which is what moved boxes away from where they were
      if (window.innerWidth <= 720) {
        // a phone keeps 1:1 and gets a taller canvas instead of a smaller one
        sizeCanvas();
        phoneView();
      } else {
        keepNodeInView(id);
      }
      applyView();
    });

    function onDragMove(e) {
      if (!drag || drag.id !== e.pointerId) return;
      var dx = (e.clientX - drag.sx) / state.view.k;
      var dy = (e.clientY - drag.sy) / state.view.k;
      if (!drag.moved && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
        drag.moved = true;
        fastEdges = true;
        node.classList.add('dragging');
        pushUndoThrottled();
      }
      if (!drag.moved) return;
      var p = state.pos[id];
      if (!p) return;
      p.x = Math.max(0, drag.x0 + dx);
      p.y = Math.max(0, drag.y0 + dy);
      placeNode(node, id);
      syncEdges();
      e.preventDefault();
    }

    function endDrag(e) {
      if (!drag || drag.id !== e.pointerId) return;
      var moved = drag.moved;
      drag = null;
      node.classList.remove('dragging');
      document.removeEventListener('pointermove', onDragMove);
      document.removeEventListener('pointerup', endDrag);
      document.removeEventListener('pointercancel', endDrag);
      if (moved) {
        fastEdges = false;
        syncEdges();
        settleDrop(id);
        if (keepNodeInView(id)) save();
        suppressClick = true;
        setTimeout(function () { suppressClick = false; }, 0);
        save();
        var item = itemFor(id);
        announce('Moved ' + (item ? item.title : 'the box') + '.');
      }
    }
    node.addEventListener('click', function (e) {
      if (!suppressClick) return;
      e.preventDefault();
      e.stopPropagation();
      suppressClick = false;
    }, true);

    node.addEventListener('keydown', function (e) {
      if (e.target !== node) return;
      if (ordered() && /^Arrow/.test(e.key)) return;
      var step = e.shiftKey ? 40 : 10;
      var p = state.pos[id];
      var handled = true;
      if (!p) return;
      switch (e.key) {
        case 'ArrowLeft': pushUndoThrottled(); p.x = Math.max(0, p.x - step); break;
        case 'ArrowRight': pushUndoThrottled(); p.x += step; break;
        case 'ArrowUp': pushUndoThrottled(); p.y = Math.max(0, p.y - step); break;
        case 'ArrowDown': pushUndoThrottled(); p.y += step; break;
        case 'c': case 'C': connectKey(id); return;
        case 'Enter': case ' ':
          if (connectFrom && connectFrom !== id) { addEdge(connectFrom, id); cancelConnect(true); }
          return;
        case 'Escape':
          if (connectFrom) cancelConnect(); else handled = false;
          break;
        case 'Delete': case 'Backspace':
          /* Delete on the box you are in removes it. It did nothing: the key was only wired to the
             arrow being drawn, so a reader who selected a box and pressed Delete got no change at
             all and no word about it, and the only way out was the small × in the box's own row. */
          if (connectFrom) cancelConnect();
          else removeNode(id);
          break;
        default: handled = false;
      }
      if (!handled) return;
      e.preventDefault();
      e.stopPropagation();
      placeNode(node, id);
      syncEdges();
      save();
    });

    var port = node.querySelector('.hyt-port');
    port.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      e.stopPropagation();
      beginLink(id, e, port);
    });
    port.addEventListener('click', function (e) {
      if (e.detail === 0) { e.preventDefault(); e.stopPropagation(); connectKey(id); }
    });
  }

  function beginLink(fromId, e, port) {
    if (!itemFor(fromId)) return;
    var temp = document.createElementNS(NS, 'path');
    temp.setAttribute('class', 'hyt-edge-line hyt-edge-temp');
    temp.setAttribute('stroke', colorOf(itemFor(fromId)));
    el.edgeLayer.appendChild(temp);
    var m = measure(fromId), p = state.pos[fromId];
    link = {
      from: fromId, id: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false, temp: temp,
      target: null, anchor: { x: p.x + m.w, y: p.y + m.h / 2 }
    };
    el.cv.classList.add('linking');
    try { port.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
    document.addEventListener('pointermove', onLinkMove);
    document.addEventListener('pointerup', onLinkUp);
    document.addEventListener('pointercancel', cancelLink);
    temp.setAttribute('d', curvePath(link.anchor, worldPoint(e.clientX, e.clientY)));
    announce('Drawing an arrow from ' + itemFor(fromId).title + '. Drop it on another box.');
  }

  function onLinkMove(e) {
    if (!link) return;
    if (!link.moved && (Math.abs(e.clientX - link.sx) > 3 || Math.abs(e.clientY - link.sy) > 3)) link.moved = true;
    var wp = worldPoint(e.clientX, e.clientY);
    link.temp.setAttribute('d', curvePath(link.anchor, wp));
    var hit = document.elementFromPoint(e.clientX, e.clientY);
    var node = hit ? hit.closest('.hyt-cnode') : null;
    var targetId = node && node.getAttribute('data-id') !== link.from ? node.getAttribute('data-id') : null;
    if (link.target && link.target !== targetId) {
      var prev = nodeEls[link.target];
      if (prev) prev.classList.remove('drop-target');
    }
    if (targetId) {
      var next = nodeEls[targetId];
      if (next) next.classList.add('drop-target');
    }
    link.target = targetId;
    e.preventDefault();
  }

  function onLinkUp(e) {
    if (!link) return;
    var from = link.from, moved = link.moved;
    var hit = document.elementFromPoint(e.clientX, e.clientY);
    var node = hit ? hit.closest('.hyt-cnode') : null;
    var targetId = node ? node.getAttribute('data-id') : null;
    var ok = false;
    if (targetId && targetId !== from) ok = addEdge(from, targetId);
    cleanupLink();
    if (!ok && !moved) connectKey(from);
    else if (!ok && moved) announce('Arrow canceled. Drop the dot on another box to join them.');
  }

  function cancelLink() {
    cleanupLink();
    announce('Arrow canceled.');
  }

  function cleanupLink() {
    if (!link) return;
    if (link.temp) link.temp.remove();
    if (link.target && nodeEls[link.target]) nodeEls[link.target].classList.remove('drop-target');
    if (el.cv) el.cv.classList.remove('linking');
    document.removeEventListener('pointermove', onLinkMove);
    document.removeEventListener('pointerup', onLinkUp);
    document.removeEventListener('pointercancel', cancelLink);
    link = null;
  }

  function connectKey(id) {
    if (connectFrom === id) { cancelConnect(); return; }
    if (connectFrom) {
      var from = connectFrom;
      cancelConnect(true);
      addEdge(from, id);
      return;
    }
    connectFrom = id;
    if (nodeEls[id]) nodeEls[id].classList.add('connecting');
    var item = itemFor(id);
    announce('Connecting from ' + (item ? item.title : 'the box') + '. Tab to another box and press C to finish, or Escape to cancel.');
  }

  function cancelConnect(quiet) {
    if (connectFrom && nodeEls[connectFrom]) nodeEls[connectFrom].classList.remove('connecting');
    connectFrom = null;
    if (!quiet) announce('Connection canceled.');
  }

  /* ── Layers: the plan drawn as the path it is ──────────────────────────────
     One band per authored layer, the family at the root, the ladder's own order down the
     trunk, and the student's arrows between the boxes. Drawn rather than nested: the bands
     are an SVG under the cards, the cards are the same ones the free canvas draws, and every
     connection is a path between two anchors. A family with no authored ladder gets one band
     that says so and no invented steps. */

  function svgEl(name, attrs) {
    var n = document.createElementNS(NS, name);
    if (attrs) Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }

  /* SVG text does not wrap, so a sentence that has to fit a phone is broken here, by words,
     at a width the caller knows. Nothing measures the glyphs: this is a reading line, not a
     layout engine. */
  /* The sentence a plan band carries when the catalog has no authored ladder for its family. One
     builder, because the layout reserves the header height from its wrapped line count and the draw
     paints it: two copies of this string is how the text ended up running under the first card. */
  /* the layout measures this same sentence to size the band, so the band cannot be sized for one
     string and painted with another */
  function EMPTY_PLAN_NOTICE() { return window.HYT_ROADMAP_LAYERS.EMPTY_PLAN; }

  /* What the family band says when the track has an authored ladder and the plan holds none of it:
     the band is showing the ladder as an offer, so it says that, and the button under it puts the
     steps on the plan. One definition, because the layout reserves the room the sentence wraps to
     and the draw paints it - two copies is how a band gets sized for one line and painted with
     three. */
  /* What the board is not showing.
   *
   * There is no cap any more - the board seeds every layer of a ladder - so this line covers the
   * case it was always true for: a plan that holds fewer steps than its ladder has, because boxes
   * were erased from it. It says how many are missing rather than letting the board look complete.
   *
   * The count is the truth and it costs one line: the root band carries it, where the eye already
   * is. An empty plan gets no note, because the band already says the ladder is not on the plan and
   * one sentence is enough; a plan that holds every step gets no note either, so the line only ever
   * appears when something is actually missing.
   */
  function undrawnNote() {
    var L = ladderForTrack(state.track);
    if (!L || !Array.isArray(L.layers)) return '';
    var all = stepBoxes(L).length;
    if (!all) return '';
    var onPlan = state.ids.filter(function (id) { return String(id).indexOf('step:' + L.id + ':') === 0; }).length;
    if (!onPlan || onPlan >= all) return '';
    return (all - onPlan) + ' more steps in this track are not on this plan.';
  }

  /* The count in the root band's corner. It used to say "N layers" where N was what the board had
     drawn, not what the ladder holds, which is the same omission in a smaller font. */
  function rootCount() {
    var L = ladderForTrack(state.track);
    if (!L || !Array.isArray(L.layers) || !L.layers.length) return 'No authored ladder for this family';
    /* An empty board has no layers drawn to count, and "0 of 5 layers drawn" describes the page
       rather than the plan. It says where the number comes from instead: the ladder, which the
       band below offers in one press. */
    if (!state.ids.length) return L.layers.length + ' layers in this track\u2019s ladder';
    /* "drawn", not a bare "15 of 26 layers": the line above the board counts the courses and step
       boxes that are on the plan, so a second bare count of layers would read as the same number
       done twice and disagreeing. This one says what it counts. */
    if (state.layers && state.layers < L.layers.length) return state.layers + ' of ' + L.layers.length + ' layers drawn';
    return L.layers.length + ' layers, authored by HuntYourTrack';
  }

  /* How many boxes the ladder actually puts on the plan. The offer is a promise about what pressing
     it draws, so both the sentence and the button count boxes, not layers: a five-layer ladder of
     three steps each is a fifteen-step ladder, and calling it five was the number lying about the
     thing he questioned. */
  function ladderBoxCount() {
    var L = ladderForTrack(state.track);
    if (!L || !Array.isArray(L.layers) || !L.layers.length) return 0;
    var last = L.layers[L.layers.length - 1].n;
    return stepBoxes(L).filter(function (b) { return b.layer <= last; }).length;
  }

  /* The offer is the button and nothing else. The sentence that used to stand here said how many
     steps the ladder held and that none were on the plan - both of which the button already says,
     in its own words and with the count on it. A page does not explain itself. */
  function ladderOfferText() {
    /* nothing: the band draws the button, and the button carries the count and the act */
    return '';
  }
  function ladderOffer() {
    /* true when there is a ladder to offer, so the band draws its button */
    return ladderBoxCount() ? 'offer' : '';
  }

  function planSentence() {
    /* With no track chosen there is no family to compare against, and the sentence below would be
       making a claim about one: "this is not one of them" says nothing when "this" is nothing.
       The band says what the reader can do instead. */
    if (!state.track) {
      return 'No track chosen yet. Pick one above to start from the ladder written for it.';
    }
    var coverage = ladderCoverage();
    /* every family has a ladder now, so a band that says otherwise is a data fault rather than a
       gap in the paths: it says what the student can do instead of counting paths that all exist */
    if (coverage.reached >= coverage.total) {
      return 'This track family has no authored path on file, so this roadmap is what you put in it.';
    }
    return 'HuntYourTrack has written a ladder for ' + coverage.reached + ' of the ' + coverage.total +
      ' track families in the catalog, and this is not one of them. So this roadmap is what you put in it.';
  }

  /* how tall a plan band's header has to be for the sentence it will paint: the draw puts line i at
     b.y + 74 + i*17, so the reservation is the last line's baseline plus room for its descenders. */
  function planHeadHeight(bandWidth) {
    var lines = bandWidth >= 620 ? 1 : wrapText(planSentence(), 44).length;
    return 74 + (lines - 1) * 17 + 24;
  }

  function wrapText(text, max) {
    var words = String(text || '').split(/\s+/);
    var lines = [];
    var line = '';
    words.forEach(function (w) {
      if (line && (line + ' ' + w).length > max) { lines.push(line); line = w; }
      else line = line ? line + ' ' + w : w;
    });
    if (line) lines.push(line);
    return lines;
  }

  function svgText(cls, x, y, text, anchor) {
    var t = svgEl('text', { 'class': cls, x: x, y: y });
    if (anchor) t.setAttribute('text-anchor', anchor);
    t.textContent = text;
    return t;
  }

  function drawBands(res, model) {
    if (!el.bands) return;
    /* Every control a band carries is appended to el.bandCta, so the reference is resolved here,
       once, from the canvas that is on the page - see bandCtaHost. Without this the offer is drawn
       into a container the page no longer holds and the band appears with no button in it. */
    bandCtaHost();
    /* An empty plan draws no band, no kicker, no heading and no sentence: the canvas holds one
       control and nothing else. The tab strip already says where the reader is and the search
       field already says what it does, so a bordered card with a paragraph in it was the third
       time the same empty box came back in a frame. */
    /* An empty plan with a track chosen is not a blank canvas: the family band is where the ladder
       is offered, with the one button that draws it. The one-control empty state is for a board with
       nothing to offer - no track, no ladder - and it stays that. */
    if (!items().length && !(model && model.authored)) {
      el.bands.innerHTML = '';
      if (el.bandCta) el.bandCta.innerHTML = '';
      drawEmptyCta();
      return;
    }
    clearEmptyCta();
    el.bands.innerHTML = '';
    el.bands.setAttribute('width', res.width);
    el.bands.setAttribute('height', res.height);
    el.bands.setAttribute('viewBox', '0 0 ' + res.width + ' ' + res.height);
    if (el.bandCta) el.bandCta.innerHTML = '';
    var coverage = ladderCoverage();
    var counts = {};
    items().forEach(function (c) { var n = layerOf(c); if (n) counts[n] = (counts[n] || 0) + 1; });

    res.bands.forEach(function (b) {
      var g = svgEl('g', { 'class': 'hyt-band hyt-band-' + b.kind });
      g.appendChild(svgEl('rect', {
        'class': 'hyt-band-face', x: b.x + 0.5, y: b.y + 0.5,
        width: Math.max(1, b.w - 1), height: Math.max(1, b.h - 1), rx: 18
      }));
      /* The layer's own colour runs down the band's left side, so the container and the boxes in
         it are visibly the same family - the relation he said was implied by an indent. */
      if (b.kind === 'layer') {
        g.appendChild(svgEl('rect', {
          'class': 'hyt-band-edge', x: b.x + 1.5, y: b.y + 10,
          width: 3, height: Math.max(8, b.h - 20), rx: 1.5, fill: CURRENT_COLOR, 'fill-opacity': '0.55'
        }));
      }
      var trunkX = res.gutter / 2;
      var cy = b.y + (b.kind === 'root' ? 48 : 32);
      g.appendChild(svgEl('path', { 'class': 'hyt-band-arm', d: 'M' + trunkX + ' ' + cy + ' H' + b.x }));
      g.appendChild(svgEl('circle', { 'class': 'hyt-band-knot', cx: trunkX, cy: cy, r: 4.5 }));

      var inset = res.pad;
      var roomy = b.w >= 620;
      if (b.kind === 'root') {
        g.appendChild(svgText('hyt-band-kicker', b.x + inset, b.y + 24, 'TRACK FAMILY'));
        g.appendChild(svgText('hyt-band-title', b.x + inset, b.y + 52, familyLabel()));
        if (model.family.tagline) {
          /* wrapped, not truncated: the ellipsis version still measured past the canvas edge, so the
             family's own sentence ran off the side even while it looked shortened */
          window.HYT_ROADMAP_LAYERS.wrapLines(model.family.tagline, b.w - inset * 2).forEach(function (line, i) {
            g.appendChild(svgText('hyt-band-sub', b.x + inset, b.y + 74 + i * 17, line));
          });
        }
        /* The count says what this plan is made of, so a phone gets it too. Beside the name it has
           nowhere to go under 620px of canvas, so there it takes its own line under the tagline and
           the sentences below it move down by the room it took - the same room the layout reserved. */
        var countLines = [];
        if (roomy) {
          g.appendChild(svgText('hyt-band-count', b.x + b.w - inset, b.y + 52, rootCount(), 'end'));
        } else {
          countLines = window.HYT_ROADMAP_LAYERS.wrapLines(rootCount(), b.w - inset * 2);
        }
        var countRoom = countLines.length * 17;
        /* The line that keeps the board honest about what it is not drawing. Sized by the layout,
           which builds the same sentence into the band's own lines, so the band cannot be measured
           for one line and painted with two. */
        if (countLines.length) {
          var countTop = b.y + 74 + (model.family.tagline
            ? window.HYT_ROADMAP_LAYERS.wrapLines(model.family.tagline, b.w - inset * 2).length : 1) * 17;
          countLines.forEach(function (line, i) {
            g.appendChild(svgText('hyt-band-count', b.x + inset, countTop + i * 17, line));
          });
        }
        if (b.note) {
          var noteLines = window.HYT_ROADMAP_LAYERS.wrapLines(b.note, b.w - inset * 2);
          var noteTop = b.y + 74 + (model.family.tagline
            ? window.HYT_ROADMAP_LAYERS.wrapLines(model.family.tagline, b.w - inset * 2).length : 0) * 17 + 12 + countRoom;
          noteLines.forEach(function (line, i) {
            g.appendChild(svgText('hyt-band-note', b.x + inset, noteTop + i * 17, line));
          });
        }
        /* The ladder is drawn here and none of it is on the plan: the band says that in its own
           words and carries the one control that puts the steps on, so nothing above it has to
           announce an empty plan as a second, separate voice. */
        /* The offer is the button alone. The sentence that used to introduce it said how many steps
           the ladder held and that none of them were on the plan, and the button already carries
           both, with the count on it. A page does not explain itself. */
        var offer = items().length ? '' : ladderOffer();
        var offerText = items().length ? '' : ladderOfferText();
        if (offer || offerText) {
          var taglineLines = model.family.tagline
            ? window.HYT_ROADMAP_LAYERS.wrapLines(model.family.tagline, b.w - inset * 2).length : 1;
          var offerTop = b.y + 74 + taglineLines * 17 + 12 + countRoom;
          var offerLines = offerText ? window.HYT_ROADMAP_LAYERS.wrapLines(offerText, b.w - inset * 2) : [];
          offerLines.forEach(function (line, i) {
            g.appendChild(svgText('hyt-band-empty', b.x + inset, offerTop + i * 17, line));
          });
          if (el.bandCta) {
            var octa = document.createElement('div');
            octa.className = 'hyt-band-cta-btn';
            octa.style.left = (b.x + inset) + 'px';
            octa.style.top = (offerTop + offerLines.length * 17 + 14) + 'px';
            var obtn = document.createElement('button');
            obtn.type = 'button';
            obtn.className = 'btn btn-primary btn-sm';
            /* the number on the button is the number of boxes that appear when it is pressed */
            obtn.textContent = 'Put all ' + ladderBoxCount() + ' steps on my plan';
            obtn.addEventListener('click', function () {
              if (!state.track) return;
              seedTrack(state.track);
              /* The press is the person's. The ladder is theirs from this moment, so the seed marker
                 goes, the flag says a person asked for it, and the plan is saved for real: the
                 page's own seeding is a derived write, a press on this button is work. */
              state.seeded = null;
              state.mine = true;
              renderRail();
              render();
              if (ladderForTrack(state.track)) stackChain();
              freshView();
              save();
            });
            octa.appendChild(obtn);
            el.bandCta.appendChild(octa);
          }
        }
      } else if (b.kind === 'notice') {
        var noticeLines = window.HYT_ROADMAP_LAYERS.wrapLines(EMPTY_PLAN_NOTICE(), b.w - inset * 2);
        noticeLines.forEach(function (line, i) {
          g.appendChild(svgText('hyt-band-empty', b.x + inset, b.y + 30 + i * 17, line));
        });
        if (el.bandCta) {
          var ncta = document.createElement('div');
          ncta.className = 'hyt-band-cta-btn';
          ncta.style.left = (b.x + inset) + 'px';
          ncta.style.top = (b.y + 30 + noticeLines.length * 17 + 14) + 'px';
          var nbtn = document.createElement('button');
          nbtn.type = 'button';
          nbtn.className = 'btn btn-primary btn-sm';
          nbtn.textContent = 'Add your first box';
          nbtn.addEventListener('click', function () {
            /* the same reachability the empty canvas learned: the field this focuses lives inside
               the "your own box" kind, and only the chosen kind is on screen, so the kind is chosen
               first. Without it the press fires into a hidden panel and nothing is created. */
            if (window.HYT_ADD_TYPES && typeof window.HYT_ADD_TYPES.choose === 'function') window.HYT_ADD_TYPES.choose('own');
            var input = document.getElementById('hyt-own-label');
            var bar = document.querySelector('.hyt-own-bar');
            if (bar) bar.open = true;
            if (input) { try { input.focus(); input.scrollIntoView({ block: 'center' }); } catch (e) { input.focus(); } }
          });
          ncta.appendChild(nbtn);
          el.bandCta.appendChild(ncta);
        }
      } else if (b.kind === 'plan') {
        g.appendChild(svgText('hyt-band-kicker', b.x + inset, b.y + 24, 'YOUR PLAN'));
        g.appendChild(svgText('hyt-band-title', b.x + inset, b.y + 52, b.name));
        /* the sentence is the point of this band, so on a phone it is broken into lines
           rather than clipped */
        var sentence = planSentence();
        var lines = roomy ? [sentence] : wrapText(sentence, 44);
        lines.forEach(function (line, i) {
          g.appendChild(svgText('hyt-band-sub', b.x + inset, b.y + 74 + i * 17, line));
        });
        if (!items().length) {
          /* wrapped like every other band's sentence: at 298 the single line was 396px wide and
             lost its last 132px off the edge of the canvas */
          var emptyLines = window.HYT_ROADMAP_LAYERS.wrapLines(EMPTY_PLAN_NOTICE(), b.w - inset * 2);
          emptyLines.forEach(function (line, i) {
            g.appendChild(svgText('hyt-band-empty', b.x + inset, b.y + 74 + lines.length * 17 + 22 + i * 17, line));
          });
          if (el.bandCta) {
            var cta = document.createElement('div');
            cta.className = 'hyt-band-cta-btn';
            cta.style.left = (b.x + inset) + 'px';
            cta.style.top = (b.y + 74 + lines.length * 17 + 22 + (emptyLines.length - 1) * 17 + 22) + 'px';
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn btn-primary btn-sm';
            btn.textContent = 'Add your first box';
            btn.addEventListener('click', function () {
              /* the band's own "Add your first box" had the dead-press shape the empty canvas had:
                 the kind is chosen first, or the field it focuses is in a hidden panel */
              if (window.HYT_ADD_TYPES && typeof window.HYT_ADD_TYPES.choose === 'function') window.HYT_ADD_TYPES.choose('own');
              var input = document.getElementById('hyt-own-label');
              var bar = document.querySelector('.hyt-own-bar');
              if (bar) bar.open = true;
              if (input) { try { input.focus(); input.scrollIntoView({ block: 'center' }); } catch (e) { input.focus(); } }
            });
            cta.appendChild(btn);
            el.bandCta.appendChild(cta);
          }
        }
      } else {
        /* A layer whose step box is on the canvas does not name itself twice: the card below
           is that layer, and it already carries the name and the blurb. A layer with no box
           yet is named by its header, because nothing else on the canvas would name it. */
        var hasStep = (b.boxes || []).some(function (x) { return x.step; });
        var label = b.kind === 'loose' ? 'NOT IN A LAYER' : 'LAYER ' + b.n;
        g.appendChild(svgText('hyt-band-kicker', b.x + inset, b.y + 24, label));
        var L = window.HYT_ROADMAP_LAYERS;
        var textW = b.w - inset * 2;
        var blurbLines = [];
        if (!hasStep) {
          g.appendChild(svgText('hyt-band-title', b.x + inset, b.y + 48, b.name));
          if (b.blurb) {
            /* wrapped to the band, not clipped at the canvas edge: the blurb is the sentence that
               says what the layer is, and half of it was running off the side on every phone */
            blurbLines = L.wrapLines(b.blurb, textW);
            blurbLines.forEach(function (line, i) {
              g.appendChild(svgText('hyt-band-sub', b.x + inset, b.y + 66 + i * 17, line));
            });
          }
        }
        var n = counts[b.n] || 0;
        /* the count and the instruction sit BELOW the name and blurb, left-aligned. They used to be
           end-anchored on the name's own baseline, so "Defensive operations" and "Nothing here yet"
           were drawn over each other - two texts that never checked each other's width. */
        var tailY = b.y + 66 + Math.max(1, blurbLines.length) * 17;
        if (b.kind === 'layer') {
          /* A band whose boxes are steps draws no name and no blurb, so its count takes the line
             under the kicker. It used to sit at b.y + 24, which is the kicker's own baseline and its
             own x: "LAYER 1" and "1 box" were painted on top of each other, 33x13px of overlap on
             every layer band with a box in it, and at reading size it looked like a rule struck
             through the label. Before the count moved to the left, it was end-anchored at the far
             right of the band, which is why this could not happen. */
          /* A finished sub track says so in the line that already counts it: "Done - 2 boxes".
             It was a word end-anchored at the band's right edge, which is where the band's own
             "Add a box" button sits, and the two painted over each other. */
          var countLine = n ? n + (n === 1 ? ' box' : ' boxes') : 'Nothing here yet';
          var finished = b.kind === 'layer' && layerComplete(b.n);
          var countText = svgText('hyt-band-count' + (finished ? ' hyt-band-count-done' : ''),
            b.x + inset, hasStep ? b.y + 44 : tailY, (finished ? 'Done \u00b7 ' : '') + countLine);
          g.appendChild(countText);
          if (finished) g.setAttribute('data-layer-done', '1');
          /* a layer with room in it says so: the button opens the own-box form with this
             layer already chosen, so adding to a layer is one click and not a hunt */
          if (el.bandCta && roomy) {
            var add = document.createElement('button');
            add.type = 'button';
            add.className = 'hyt-band-add';
            add.style.left = (b.x + b.w - 132) + 'px';
            add.style.top = (b.y + 8) + 'px';
            add.textContent = 'Add a box';
            add.setAttribute('aria-label', 'Add a box to layer ' + b.n + ', ' + b.name);
            (function (layerN, layerName) {
              add.addEventListener('click', function () {
                var bar = document.querySelector('.hyt-own-bar');
                var input = document.getElementById('hyt-own-label');
                var sel = document.getElementById('hyt-own-layer');
                if (bar) bar.open = true;
                if (sel) sel.value = String(layerN);
                if (input) { try { input.focus(); input.scrollIntoView({ block: 'center' }); } catch (e) { input.focus(); } }
                announce('New box for layer ' + layerN + ', ' + layerName + '. Type what you did.');
              });
            })(b.n, b.name);
            el.bandCta.appendChild(add);
          }
        }
        if (!b.boxes.length) {
          var hint = b.kind === 'loose'
            ? 'Every course box you add by search starts here until you give it a layer.'
            : window.HYT_ROADMAP_LAYERS.EMPTY_HINT;
          window.HYT_ROADMAP_LAYERS.wrapLines(hint, textW).forEach(function (line, i) {
            g.appendChild(svgText('hyt-band-empty', b.x + inset, tailY + 24 + i * 17, line));
          });
        }
      }
      el.bands.appendChild(g);
    });

    var first = res.bands[0];
    var last = res.bands[res.bands.length - 1];
    if (first && last && last !== first) {
      el.bands.appendChild(svgEl('path', {
        'class': 'hyt-band-trunk',
        d: 'M' + (res.gutter / 2) + ' ' + (first.y + (first.kind === 'root' ? 48 : 32)) + ' V' + (last.y + 32)
      }));
    }
  }

  /* the bands belong to Layers and to nothing else: a canvas that switched away from it must
     not keep yesterday's paper under its boxes */
  function clearBands() {
    flowObstacles = [];
    if (el.bands) { el.bands.innerHTML = ''; el.bands.setAttribute('width', '10'); el.bands.setAttribute('height', '10'); }
    if (el.bandCta) el.bandCta.innerHTML = '';
    if (el.world) el.world.style.removeProperty('--hyt-node-w');
  }

  /* the tree is laid out from the canvas width, so a phone that rotates, a window that is
     resized, or a dashboard section that becomes visible has to lay it out again */
  var orderedWidth = 0;
  /* The canvas changes width without the window changing: a scrollbar arrives, a dock measures
     itself, a section opens, phone browser chrome hides on scroll. This listened to window resize
     alone with a 12px threshold, so a canvas that narrowed kept bands laid out for its old width.
     A ResizeObserver on the canvas follows the surface itself instead of guessing when it settled;
     it re-attaches when the canvas element is rebuilt. */
    /**
   * Lay the ordered bands out again when the canvas changes width.
   * @type {(() => void) & {observed: Element|null, ro: ResizeObserver|null, raf: number, done: boolean}} the function, and the surface it watches
   */
  var watchOrderedWidth = Object.assign(function() {
    var cv = el.cv;
    if (!cv) return;
    if (watchOrderedWidth.observed === cv) return;
    watchOrderedWidth.observed = cv;
    if (typeof ResizeObserver === 'function') {
      if (watchOrderedWidth.ro) watchOrderedWidth.ro.disconnect();
      watchOrderedWidth.ro = new ResizeObserver(function () {
        if (!ordered()) return;
        var w = Math.round(cv.getBoundingClientRect().width);
        if (!w || Math.abs(w - orderedWidth) < 1) return;
        if (watchOrderedWidth.raf) return;
        watchOrderedWidth.raf = window.requestAnimationFrame(function () {
          watchOrderedWidth.raf = 0;
          render();
        });
      });
      watchOrderedWidth.ro.observe(cv);
      return;
    }
    if (watchOrderedWidth.done) return;
    watchOrderedWidth.done = true;
    var timer = null;
    window.addEventListener('resize', function () {
      if (!ordered()) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () {
        var w = el.cv ? Math.round(el.cv.getBoundingClientRect().width) : 0;
        if (w && Math.abs(w - orderedWidth) > 1) render();
      }, 180);
    });
  }, { observed: null, ro: null, raf: 0, done: false })

  /* How far down the canvas the furthest card on this plan actually ends, from the positions the
     layout just computed. The layout's own height is usually the same number; it is not when the
     canvas was measured at a width it no longer has, and a board shorter than its cards hides them
     outside the page. */
  function lowestCardBottom(list) {
    var lowest = 0;
    (list || []).forEach(function (c) {
      var p = flowPos[c.id];
      if (!p) return;
      var m = measure(c.id);
      lowest = Math.max(lowest, p.y + m.h);
    });
    return Math.round(lowest);
  }

    /**
   * Draw the layers of one host.
   * @type {((host: any, list: any) => void) & {retried: boolean}} the function, and whether it has asked for a second frame
   */
  var renderLayers = Object.assign(function(host, list) {
    ensureCanvas(host);
    host.style.minHeight = '';
    /* an empty board is as tall as the one card it shows; see .hyt-cv-empty */
    if (el.cv) el.cv.classList.toggle('hyt-cv-empty', !items().length);
    clearNotes();
    var model = layerModel();
    /* the cards must exist before their heights can be measured, and their heights decide
       how tall each band is */
    syncNodes();
    /* A card whose title fits on one line was shorter than the two-line card beside it, so the
       provider rows in a band did not line up; reserving a second title line fixed the alignment
       and put an empty band under every short title. Instead every card in a layer is given the
       height of the tallest in it, measured here before the layout uses it, and the card itself is
       a column with its provider line pushed to the bottom - the provider rows line up, and a short
       title leaves its space above the provider rather than inside the title. */
    var byLayer = {}, order = [];
    list.forEach(function (c) {
      var m = measure(c.id), key = String(layerOf(c));
      if (!byLayer[key]) { byLayer[key] = []; order.push(key); }
      byLayer[key].push({ id: c.id, h: m.h || 150, step: !!c.step });
    });
    var boxes = [];
    order.forEach(function (key) {
      var row = byLayer[key];
      var tallest = row.reduce(function (a, b) { return Math.max(a, b.h); }, 0);
      row.forEach(function (b) {
        b.h = tallest;
        var n = nodeEls[b.id];
        if (n) {
          /* the wrapper is the positioned box; the card inside it is what the eye reads as the
             box, so both are given the layer's height */
          n.style.minHeight = tallest + 'px';
          var card = n.querySelector ? n.querySelector('.hyt-node') : null;
          if (card) card.style.minHeight = tallest + 'px';
        }
        boxes.push({ id: b.id, layer: key, h: tallest, step: b.step });
      });
    });
    /* The 340 floor is a desktop floor: a phone canvas is narrower than that (298 at 375px), and a
       band laid out at 340 inside a 298 canvas runs off its own edge - the track family's right-hand
       line cut in half on every phone. The layout gets the canvas it has. */
    var width = Math.max(220, Math.round((el.cv ? el.cv.getBoundingClientRect().width : 900) || 900));
    orderedWidth = width;
    watchOrderedWidth();
    var narrow = width < 520;
    var gutter = narrow ? 24 : 48;
    var pad = narrow ? 10 : 20;
    /* a phone cannot hold a 360px card beside a trunk: the card narrows to the room the band
       has, and the band is laid out at the same width, so nothing runs off the canvas */
    var nodeW = Math.min(NODE_W, Math.max(200, width - gutter - pad * 2));
    if (el.world) el.world.style.setProperty('--hyt-node-w', nodeW + 'px');
    var res = window.HYT_ROADMAP_LAYERS.layout({
      width: width, nodeW: nodeW, layers: model.layers, boxes: boxes,
      gutter: gutter, pad: pad,
      authored: model.authored, familyName: familyLabel(), familyTagline: model.family.tagline,
      rootNote: undrawnNote(), rootCount: rootCount(),
      planHead: planHeadHeight(width - gutter),
      /* A track's ladder and an empty plan used to be announced twice on one screen: a notice band
         saying nothing was here, and immediately below it the family band drawing that ladder as
         if it were. The family band now carries that sentence itself, with the control that puts
         the steps on the plan, so the canvas says one thing at a time. */
      /* An empty plan that has a ladder to offer lays out the family card alone: the layers are
         handed over only once there is a box for one of them to hold, so the board is not drawn
         before the person has put anything on it. */
      offerOnly: !items().length,
      rootEmpty: (model.authored && !items().length) ? ladderOfferText() : '',
      notice: ''
    });
    flowPos = res.pos;
    flowBox = { x: 0, y: 0, w: res.width, h: res.height };
    flowObstacles = [];
    drawBands(res, model);
    list.forEach(function (c) { placeNode(nodeEls[c.id], c.id); });
    syncEdges();
    /* the canvas grows to hold the tree; the page scrolls it, and nothing shrinks to a thumbnail.
       It used to stop at 2800px, and a phone-width plan of fifteen boxes needs more than that: the
       last cards were laid out below the canvas's own box, so they fell outside the document and no
       amount of scrolling could reach them - measured at 375, the card that had just been added sat
       527px below the bottom of the document. The board is exactly as tall as what it draws, and no
       taller: the height is the layout's own height plus its 24px of room, or where the cards
       actually end when that is lower still. The second number matters after a resize: a canvas
       measured at the old width can hand back a height that does not cover the cards this render
       just placed, and then the last cards are outside the board again. */
    el.cv.style.height = Math.round(Math.max(320, res.height + 24, lowestCardBottom(list) + 24)) + 'px';
    /* A page that is still settling - the phone dock measuring itself, a dashboard section
       opening - can hand this function a width the canvas does not keep. Laying the tree out
       again once, at the width it actually has, is cheaper and truer than a band that runs off
       the side of its own canvas. One retry, never a loop. */
    var settled = Math.round(el.cv.getBoundingClientRect().width);
    if (Math.abs(settled - width) > 8 && !renderLayers.retried) {
      renderLayers.retried = true;
      window.requestAnimationFrame(function () { renderLayers.retried = false; render(); });
    }
    if (el.world) el.world.style.transform = 'translate(0px,0px) scale(1)';
    /* The layout writes positions and the world transform on every draw, and those are derived:
       they must not look like an edit the person made, or every draw would push. A drag or a pan
       saves before it renders, so the derived writes are marked here, after them. */
    lastSavedSnap = planSnapshot();
    if (el.cv) {
      el.cv.style.backgroundSize = '22px 22px';
      el.cv.style.backgroundPosition = '0px 0px';
    }
  }, { retried: false })

  function emptyHtml(undrawnCount) {
    /* A board that draws no box is not always a plan with no boxes on it: a box whose course left
       the catalogue is kept and cannot be drawn, and the notice under the board says so. The board
       used to say "No boxes yet" beside that notice - the page telling the person two different
       things about the same plan in one frame. It now explains the empty canvas and sends the eye
       down; the notice explains the kept box and offers the way out, so the two do different jobs
       rather than saying the same sentence twice. */
    if (undrawnCount > 0) {
      return '<div class="hyt-graph-empty"><p>Nothing to draw here yet. The note below says why.</p></div>';
    }
    return '<div class="hyt-graph-empty"><p>No boxes yet. Pick a block from the rail above, search a course, or add a box of your own.</p></div>';
  }

  /* The one control an empty plan carries, on the canvas itself rather than inside the scaled
     world, so it is a control at reading size in the middle of an empty board. Two views draw an
     empty plan (Layers and the chain) and both draw this, so it is one function. */
  /* The ladder's own offer, for the canvas view.
   *
   * The offer is a band control and the band is drawn on the layers; the canvas draws no band at
   * all, so an empty board whose track carries a ladder had nothing to offer it with and fell back
   * to the plain "Add your first box" state. Measured 27 December on a project created by name and
   * then given its track: offer 0, no band, empty state. The canvas's empty state now carries the
   * same offer - same words, same handler as the band's button - so the ladder is offered wherever
   * the person is standing. Nothing about the layout or the write changes: only what the empty
   * state draws.
   */
  function drawLadderOfferCta() {
    var hostBox = document.getElementById('hyt-graph');
    if (!hostBox || hostBox.querySelector('.hyt-empty-cta')) return;
    var count = ladderBoxCount();
    if (!count) return;
    var wrap = document.createElement('div');
    wrap.className = 'hyt-empty-cta';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-primary btn-sm';
    btn.textContent = 'Put all ' + count + ' steps on my plan';
    btn.addEventListener('click', function () {
      if (!state.track) return;
      seedTrack(state.track);
      state.seeded = null;
      state.mine = true;
      renderRail();
      render();
      if (ladderForTrack(state.track)) stackChain();
      freshView();
      save();
    });
    wrap.appendChild(btn);
    hostBox.appendChild(wrap);
  }

  function drawEmptyCta() {
    var hostBox = document.getElementById('hyt-graph');
    if (!hostBox || hostBox.querySelector('.hyt-empty-cta')) return;
    var wrap = document.createElement('div');
    wrap.className = 'hyt-empty-cta';
    var start = document.createElement('button');
    start.type = 'button';
    start.className = 'btn btn-primary btn-sm';
    /* A plan that keeps a box it cannot draw still has a box on it, so this control may not call the
       next one the first. What decides the word is whether anything exists on the plan, not what the
       board managed to draw. */
    start.textContent = (undrawnIds() || []).length ? 'Add another box' : 'Add your first box';
    start.addEventListener('click', function () {
      /* The panel this button is for lives inside the "your own box" kind, and only the chosen
         kind is on screen. Opening the bar without choosing the kind put the cursor in an input
         inside a hidden panel: the press produced nothing visible, nothing typed and no request,
         which is exactly how a dead control reads. Choosing the kind first is what makes the
         button do what its words say. */
      if (window.HYT_ADD_TYPES && typeof window.HYT_ADD_TYPES.choose === 'function') window.HYT_ADD_TYPES.choose('own');
      var surface = document.getElementById('hyt-roadmap-surface');
      if (surface) surface.classList.add('own-open');
      var bar = document.querySelector('.hyt-own-bar');
      if (bar) bar.open = true;
      var input = document.getElementById('hyt-own-label');
      if (input) { try { input.focus(); } catch (e) {} }
    });
    wrap.appendChild(start);
    /* The sentence above the control: a board with nothing on it and one button in the middle of
       it does not say what the board is for, and a new account meets this state first. It names the
       three ways to put the first box there, in the order they are on the page. */
    hostBox.appendChild(wrap);
    if (!hostBox.querySelector('.hyt-graph-empty')) {
      var line = document.createElement('p');
      line.className = 'hyt-graph-empty';
      line.textContent = 'No boxes yet. Pick a block from the rail above, search a course, or add a box of your own.';
      /* after the control is in the page, never before: insertBefore with a node that is not a
         child yet throws, and that threw before the control was ever added - which is why a fresh
         account was left with an empty canvas and no button at all */
      hostBox.insertBefore(line, wrap);
    }
  }

  function clearEmptyCta() {
    var hostBox = document.getElementById('hyt-graph');
    if (!hostBox) return;
    var stale = hostBox.querySelector('.hyt-empty-cta');
    if (stale) stale.remove();
    var line = hostBox.querySelector('.hyt-graph-empty');
    if (line) line.remove();
  }

  /* ── the horizontal chain: the Layers tree, read left to right ────────────────
     He said the horizontal view does not read well and asked for it to read the way Layers does,
     so this is not a third arrangement: it is the same tree on the other axis. The track family
     comes first, then one column per layer, each carrying the layer's own number, name and count
     in its header, the boxes of that layer stacked in it in the plan's order, and the trunk
     running along the top with an arm into every column - the Layers trunk and arms, laid flat.
     The person's own arrows are drawn by the canvas's router, so an arrow that skips a layer goes
     around the boxes instead of through them, which the old row-and-glyph chain could not do: it
     drew an arrow only between two cards that happened to sit next to each other.
     The columns wrap onto a second shelf rather than squeezing: a card keeps the width its own
     words need, which is the rule this view already learned once (14 cards at 46px on a 14-step
     ladder). */
    /**
   * Draw the chain of one host.
   * @type {((host: any, list: any) => void) & {retried: boolean}} the function, and whether it has asked for a second frame
   */
  var renderChain = Object.assign(function(host, list) {
    ensureCanvas(host);
    host.style.minHeight = '';
    if (el.cv) el.cv.classList.toggle('hyt-cv-empty', !items().length);
    clearNotes();
    var model = layerModel();
    var width = Math.max(220, Math.round((el.cv ? el.cv.getBoundingClientRect().width : 900) || 900));
    orderedWidth = width;
    watchOrderedWidth();
    /* one card wide: 232 is where a card's own title and provider fit without the squeeze that
       made this view unreadable, and a narrow canvas takes the room it has */
    var nodeW = Math.min(window.HYT_ROADMAP_LAYERS.CHAIN_NODE, Math.max(180, width - 64));
    /* the cards have to exist before their heights can be measured, and their heights decide how
       tall each column is. The width is set first, or every card is measured at the width the
       previous view gave it. */
    if (el.world) el.world.style.setProperty('--hyt-node-w', nodeW + 'px');
    syncNodes();
    var boxes = list.map(function (c) {
      var m = measure(c.id);
      return { id: c.id, layer: layerOf(c), h: m.h || 150, step: !!c.step };
    });
    var res = window.HYT_ROADMAP_LAYERS.chainColumns({
      width: width, nodeW: nodeW, layers: model.layers, boxes: boxes,
      authored: model.authored, familyName: familyLabel(), familyTagline: model.family.tagline
    });
    flowPos = res.pos;
    flowBox = { x: 0, y: 0, w: res.width, h: res.height };
    /* the headers are paper the arrows must not cross: the router avoids cards, and a column's
       name and count are not cards */
    flowObstacles = res.columns.map(function (c) { return { x: c.x, y: c.y, w: c.w, h: c.headH + 8 }; });
    drawColumns(res);
    list.forEach(function (c) { placeNode(nodeEls[c.id], c.id); });
    syncEdges();
    /* the canvas grows to hold the tree; the page scrolls it, and nothing shrinks to a thumbnail.
       It used to stop at 2800px, and a phone-width plan of fifteen boxes needs more than that: the
       last cards were laid out below the canvas's own box, so they fell outside the document and no
       amount of scrolling could reach them - measured at 375, the card that had just been added sat
       527px below the bottom of the document. The board is exactly as tall as what it draws, and no
       taller: the height is the layout's own height plus its 24px of room, or where the cards
       actually end when that is lower still. The second number matters after a resize: a canvas
       measured at the old width can hand back a height that does not cover the cards this render
       just placed, and then the last cards are outside the board again. */
    el.cv.style.height = Math.round(Math.max(320, res.height + 24, lowestCardBottom(list) + 24)) + 'px';
    /* A page that is still settling can hand this function a width the canvas does not keep, and
       a card measured at the wrong width makes a column taller or shorter than the one below it.
       One retry at the width it actually has, never a loop. */
    var settled = Math.round(el.cv.getBoundingClientRect().width);
    if (Math.abs(settled - width) > 8 && !renderChain.retried) {
      renderChain.retried = true;
      window.requestAnimationFrame(function () { renderChain.retried = false; render(); });
    }
    if (el.world) el.world.style.transform = 'translate(0px,0px) scale(1)';
    lastSavedSnap = planSnapshot();
    if (el.cv) {
      el.cv.style.backgroundSize = '22px 22px';
      el.cv.style.backgroundPosition = '0px 0px';
    }
  }, { retried: false })

  /* The columns' paper: the trunk, the arms, each column's face and the words its header prints.
     The words come from the layout, which sized the header for exactly these lines. */
  function drawColumns(res) {
    if (!el.bands) return;
    if (!items().length) {
      el.bands.innerHTML = '';
      if (el.bandCta) el.bandCta.innerHTML = '';
      drawEmptyCta();
      return;
    }
    clearEmptyCta();
    el.bands.innerHTML = '';
    el.bands.setAttribute('width', res.width);
    el.bands.setAttribute('height', res.height);
    el.bands.setAttribute('viewBox', '0 0 ' + res.width + ' ' + res.height);
    if (el.bandCta) el.bandCta.innerHTML = '';
    var spineX = res.gutter / 2;
    /* the spine is what makes this a tree and not a row of cards: it holds the shelves together
       the way Layers' trunk holds its bands together */
    if (res.shelves.length > 1) {
      el.bands.appendChild(svgEl('path', {
        'class': 'hyt-band-trunk',
        d: 'M' + spineX + ' ' + res.shelves[0].busY + ' V' + res.shelves[res.shelves.length - 1].busY
      }));
    }
    res.shelves.forEach(function (shelf) {
      el.bands.appendChild(svgEl('path', {
        'class': 'hyt-band-trunk', d: 'M' + spineX + ' ' + shelf.busY + ' H' + shelf.to
      }));
      shelf.arms.forEach(function (armX) {
        el.bands.appendChild(svgEl('circle', { 'class': 'hyt-band-knot', cx: armX, cy: shelf.busY, r: 4.5 }));
        el.bands.appendChild(svgEl('path', {
          'class': 'hyt-band-arm', d: 'M' + armX + ' ' + shelf.busY + ' V' + (shelf.busY + res.bus)
        }));
      });
    });
    res.columns.forEach(function (c) {
      var g = svgEl('g', {
        'class': 'hyt-col hyt-col-' + c.kind + ' hyt-band-' + c.kind,
        'data-col-kind': c.kind, 'data-col-count': String(c.count)
      });
      if (c.n) g.setAttribute('data-col-n', String(c.n));
      g.appendChild(svgEl('rect', {
        'class': 'hyt-band-face', x: c.x + 0.5, y: c.y + 0.5,
        width: Math.max(1, c.w - 1), height: Math.max(1, c.h - 1), rx: 18
      }));
      c.lines.forEach(function (line) {
        g.appendChild(svgText(line.cls, c.x + res.pad, c.y + line.y, line.text));
      });
      el.bands.appendChild(g);
    });
  }

  /* ── render ─────────────────────────────────────────────────────────────── */

  function render() {
    showCourseGrouping();
    renderNow();
    syncTitle();
    /* Done reads the same state this just drew. One event rather than a second copy of the
       rule for what is done, so a box marked on the canvas appears there without a reload. */
    try { document.dispatchEvent(new CustomEvent('hyt:roadmap-change')); } catch (e) { /* old browser */ }
  }

  /* The browser tab says which plan this is. Two plans open at once are two tabs that read
     "Computer science" and "Data analysis", not two identical ones; an unnamed plan keeps the
     page's own title. */
  function syncTitle() {
    var name = projectName().trim();
    /* An unnamed plan on a track is still a plan a person can have open beside another one, so
       the tab says which track it is: two tabs reading "Your Roadmap" told him nothing about
       which was which. With neither a name nor a track, the page's own title stands. */
    if (!name) {
      var track = String(state.track || '').trim();
      if (track) name = (window.HYT_LABELS ? window.HYT_LABELS.trackLabel(track) : track) || '';
    }
    var next = name ? name + ' \u00b7 Roadmap \u00b7 HuntYourTrack' : 'HuntYourTrack \u00b7 Your Roadmap';
    if (document.title !== next) document.title = next;
  }

  /* A bound drawing sits where its box is now, plus the offset it was drawn at. This runs after the
     boxes have been laid out, because in Layers and the chain a box's position is computed on the
     render - asking before the layout is drawn answers with the previous layout's positions, which
     put the drawings beside their boxes instead of on them. A box that has left the plan leaves the
     drawing where it last was rather than deleting it. */
  function placeBoundShapes() {
    (state.shapes || []).forEach(function (s) {
      if (!s || !s.bind) return;
      var host = posFor(s.bind);
      if (!host) return;
      var nx = Math.max(0, Math.round(host.x + (Number(s.ox) || 0)));
      var ny = Math.max(0, Math.round(host.y + (Number(s.oy) || 0)));
      if (nx === s.x && ny === s.y) return;
      s.x = nx; s.y = ny;
      var node = shapeNodes[s.id];
      if (node) { node.style.left = s.x + 'px'; node.style.top = s.y + 'px'; }
    });
  }

  function renderNow() {
    var host = document.getElementById('hyt-graph');
    if (!host) return;
    /* every box has its own number before it is drawn, and a plan that arrived without one
       is given it here once and saved, so the same plan reads the same on the next visit */
    if (ensureNums()) save({ localOnly: true, derived: true });
    stepSkillCache = {};
    skillDisplay = {};
    syncJoin();
    syncSettings();
    syncLayoutButtons();
    renderRail();
    var list = items();
    syncUndrawn(undrawnIds());
    /* after the boxes are drawn: a proven achievement ticks the plan's own box for its course, so
       the tick is on the board the first time the page draws it */
    syncAchievementTicks();
    /* The drawings are drawn in every layout, and a bound one is placed after that layout has put
       its boxes down - the early returns here used to leave the shapes at the positions of the
       layout that was on screen before, which is why a rectangle drawn round a step stayed behind
       when the board changed shape. */
    if (state.layout === 'layers') {
      renderLayers(host, list);
      syncShapes();
      syncStrokes();
      placeBoundShapes();
      syncControls();
      return;
    }
    if (state.layout === 'chain') {
      renderChain(host, list);
      syncShapes();
      syncStrokes();
      placeBoundShapes();
      syncControls();
      return;
    }
    clearBands();
    host.style.minHeight = '';
    /* The empty board's one control is drawn by the ordered views as well, and this path used to
       leave it where it was: a board that had boxes then drew them underneath a "No boxes yet"
       panel with an "Add your first box" button across them, which read as a page that had lost
       the plan it was showing. It is cleared here for the same reason the bands are. */
    if (list.length || state.cards.length) clearEmptyCta();
    /* A plan carrying a drawing is not an empty plan: a shape on a board with no boxes used to be
       wiped by this branch on the next render, so the pen's first shape on a new plan vanished the
       moment it was drawn. */
    if (boardEmpty() && !drawNoteArmed && !inkArmed && !textArmed && !shapeArmed) {
      host.innerHTML = emptyHtml((undrawnIds() || []).length);
      el.cv = null;
      /* Every empty state that tells a person to add a box lets them add one. Free canvas was the
         one view that carried the sentence without the button, so a new plan in the canvas had
         nothing on it to press at all. Same control, same handler as the other two views.
         An empty board whose track carries a ladder is offered that ladder here, because the band
         that normally carries the offer is a layers control and this view draws no band. */
      if (ladderBoxCount()) drawLadderOfferCta(); else drawEmptyCta();
      /* An empty canvas is a short host, and the sentence and the button are placed against it, so
         they floated up over the join bar. The empty board keeps the height of a board. */
      /* Tall enough for the sentence that sits above the control. The sentence is placed at 45% of
         the board's height minus its own height and 38px, so on a 260px board its top came out 18px
         above the board's own top - measured, the board started at 624 and the sentence at 606, and
         the spec that says the sentence is inside the board was right to fail. 360 leaves it inside
         with room to spare: measured after, board 624, sentence 651, control 764. */
      host.style.minHeight = '360px';
      syncControls();
      return;
    }
    ensureCanvas(host);
    if (full) { el.cv.classList.add('is-full'); sizeFullCanvas(); } else sizeCanvas();
    syncNodes();
    syncNotes();
    syncTexts();
    syncShapes();
    syncStrokes();
    ensurePositions();
    list.forEach(function (c) { placeNode(nodeEls[c.id], c.id); });
    syncEdges();
    placeBoundShapes();
    applyView();
    syncControls();
  }

  function syncLayoutButtons() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-layout]'), function (b) {
      var on = b.getAttribute('data-layout') === state.layout;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function syncControls() {
    /* The canvas-only controls stay in the row on every board shape and dim instead of going: a
       control that disappears reads as a control that was taken away, which is how he read the
       empty board. paintToolState decides whether they can act. */
    Array.prototype.forEach.call(document.querySelectorAll('.hyt-tools-bar [data-canvas-only]'), function (n) {
      n.hidden = false;
    });
    Array.prototype.forEach.call(document.querySelectorAll('.hyt-zoom-float[data-canvas-only]'), function (n) {
      n.hidden = state.layout !== 'canvas';
    });
    syncLayoutButtons();
    syncDrawNote();
    syncTools();
    syncPlanFileControls();
  }

  /* Clear and Export act on the plan. With nothing on the plan they cannot act - Clear wipes a
     board that is already empty and then announces that it cleared it, and Export writes a file
     holding nothing - so both are disabled and dimmed with the reason in their title, which is the
     owner's rule: a control that cannot act is present and dimmed, never absent. They come back the
     moment there is a box, a note or an own box to act on. */
  function syncPlanFileControls() {
    /* "holds something" is the canvas's own answer, not a list written here: this list had lost the
       drawings and the ink, so a plan holding only a drawing had a Clear button that could not be
       pressed and a title saying it had nothing to clear. */
    var holds = !boardEmpty();
    var clear = document.getElementById('hyt-rm-clear');
    if (clear) {
      clear.disabled = !holds;
      clear.setAttribute('aria-disabled', holds ? 'false' : 'true');
      clear.setAttribute('title', holds
        ? 'Remove every box from this plan. Undo puts it back.'
        : 'Nothing to clear yet: this plan has no boxes.');
    }
    var exp = document.getElementById('hyt-rm-export');
    if (exp) {
      exp.disabled = !holds;
      exp.setAttribute('aria-disabled', holds ? 'false' : 'true');
      exp.setAttribute('title', holds
        ? 'Save this plan as one .json file you can keep or hand to somebody else'
        : 'Nothing to export yet: this plan has no boxes.');
    }
  }

  /* ── add, remove, templates, own boxes, search, drop ─────────────────────── */

  /* A card that arrives belongs where the person is looking. In the ordered views the layer a
     course sits in decides how far down the board it is drawn, and a band nine layers in is a
     screen or more below the fold: the card was added, the page stayed at the top, and the press
     looked like nothing happened. The page follows the new card instead. */
  function showWhatArrived(id) {
    var tries = 0;
    /* A TRY COUNT IS NOT A SETTLE BUDGET. The board lays its bands out over more than two frames:
       measured on a mobile shard on 28 December, the page followed the card while it was still high
       up, the bands then grew and left it at y=1549 in an 812-tall screen, and both tries were spent
       before that happened - the press looked dead with the card on the board. So the loop runs on a
       deadline instead, and stops the moment the card is inside the screen, so it never drags a
       person back who has scrolled away. */
    var deadline = Date.now() + 1500;
    /* the board is still settling when the card arrives - a band grows, a column measures - so the
       card can move after the page has followed it. It is checked again on the next frame, twice,
       rather than trusted to have landed inside the screen on the first scroll. */
    function settle() {
      var node = nodeEls[id];
      if (!node || typeof node.scrollIntoView !== 'function') return;
      var r = node.getBoundingClientRect();
      var vh = window.innerHeight || 0;
      var vw = window.innerWidth || 0;
      if (r.top >= 8 && r.bottom <= vh - 8 && r.left >= 0 && r.right <= vw) return;
      if (tries >= 8 || Date.now() > deadline) return;
      tries += 1;
      /* the card is inside the board's own scrolling box, so scrollIntoView scrolls that box and
         leaves the page where it was. The page is moved by the number the card's own position
         gives: the card's top, less half the room it leaves in the screen. */
      /* the box the page scrolls is not always the window: the plan sits in a panel that can scroll
         on its own. The nearest scrollable ancestor is the one that has to move. */
      var box = null;
      for (var p2 = node.parentElement; p2 && p2 !== document.body && p2 !== document.documentElement; p2 = p2.parentElement) {
        var st = window.getComputedStyle(p2);
        if (/(auto|scroll)/.test(st.overflowY) && p2.scrollHeight > p2.clientHeight + 2) { box = p2; break; }
      }
      var room = box ? box.clientHeight : vh;
      var top = box ? (r.top - box.getBoundingClientRect().top) : r.top;
      var target = Math.round((box ? box.scrollTop : (window.pageYOffset || 0)) + top - Math.max(8, (room - r.height) / 2));
      try {
        if (box) box.scrollTop = Math.max(0, target);
        else window.scrollTo(0, Math.max(0, target));
      } catch (e) { /* the board is where it is */ }
      if (window.requestAnimationFrame) window.requestAnimationFrame(settle);
    }
    settle();
    /* the board finishes settling after the arrival animation, and the page can be moved once more
       by whatever lays the band out; one late check, after that, is the last word. */
    setTimeout(settle, 320);
    /* the last word, after the arrival animation and the band layout that follows it */
    setTimeout(settle, 900);
  }

  function add(id, at) {
    if (!id || state.ids.indexOf(id) >= 0) return;
    var c = byId(id);
    if (!c) return;
    pushUndo();
    state.ids.push(id);
    state.pos[id] = at || freeSpot();
    /* A course naming its own track does not make that track the plan's. The plan's track is the
       student's statement about their plan, and writing one in here ended the "no track yet" state
       the moment the first course landed, without a word. The course keeps its track on the box,
       where it belongs; the page may offer it as a suggestion, never as a silent write. */
    save(); render();
    arrive(id);
    showWhatArrived(id);
    keepCardsOnBoard();
    announce('Added ' + c.title + '.');
  }

  function addOwn(label, url, layer, text) {
    var clean = String(label || '').trim();
    if (!clean) return null;
    var id = 'own-' + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36);
    pushUndo();
    state.custom[id] = {
      label: clean.slice(0, 90),
      text: String(text || '').trim().slice(0, 600),
      url: String(url || '').trim().slice(0, 500),
      layer: layer || 1
    };
    state.ids.push(id);
    lastLayer = Number(layer) || lastLayer;
    state.pos[id] = freeSpot();
    /* the same rule for a box of his own: a box is not a track */
    save(); render();
    arrive(id);
    showWhatArrived(id);
    return id;
  }

  function seedTrack(track) {
    var L = ladderForTrack(track);
    state.track = track;
    state.notes = {};
    state.cardText = {};
    state.custom = {};
    state.pos = {};
    state.edges = [];
    openSteps = {};
    openRail = null;
    if (!L) {
      /* No authored ladder for this track. The band above says so - "this roadmap is what you put
         in it" - and seeding four catalog courses under that sentence made the page describe
         something other than what it showed. The plan starts empty, which is what the sentence
         promises, and the empty state invites the first box. */
      state.ids = [];
      state.layers = 1;
      save({ localOnly: true, derived: true });
      return;
    }
    /* One box per node, and the arrows down the path: both come from frontend/js/roadmap-seed.js,
       the same rule the questions page writes a new account's plan with. */
    var seeded = window.HYT_ROADMAP_SEED ? window.HYT_ROADMAP_SEED.planFor(L, track) : null;
    if (!seeded) { state.ids = []; state.layers = 1; save({ localOnly: true, derived: true }); return; }
    state.ids = seeded.ids.slice();
    state.layers = seeded.layers;
    seeded.edges.forEach(function (e) {
      state.edges.push({ id: newEdgeId(), chain: true, rel: e.rel || '', from: e.from, to: e.to });
    });
    save({ localOnly: true });
  }

  function addStep(id, at) {
    if (state.ids.indexOf(id) >= 0) { announce('That block is already on the canvas.'); return; }
    noteLayerOf(id);
    var item = itemFor(id);
    if (!item) return;
    pushUndo();
    state.ids.push(id);
    state.pos[id] = at || freeSpot();
    state.layers = Math.max(state.layers, item.layers || 1);
    save(); render();
    arrive(id);
    showWhatArrived(id);
    announce('Added step ' + item.layer + ', ' + item.title + '.');
  }

  function showCourseGrouping() {
    var caption = document.getElementById('hyt-plan-course-count');
    if (!caption) return;
    var steps = items().filter(function (c) { return c.step && Array.isArray(c.courses); });
    var seen = new Set();
    steps.forEach(function (step) {
      step.courses.forEach(function (course) { if (course && course.id) seen.add(String(course.id)); });
    });
    caption.hidden = !steps.length;
    if (!steps.length) { caption.textContent = ''; return; }
    var boxes = steps.length + (steps.length === 1 ? ' step box' : ' step boxes');
    var courses = seen.size + (seen.size === 1 ? ' course' : ' courses');
    caption.textContent = courses + ' in ' + boxes;
  }

  /* The person's own saves, as a drag source on the rail. The rail offered only the ladder's steps,
     so a course someone had already saved could not be brought onto the plan from this page at all:
     the saves lived on another page and the map's "Refresh from my saves" only redrew the map. */
  function savedCourseIds() {
    try {
      var favs = (window.HYT_CATALOG && typeof window.HYT_CATALOG.getFavorites === 'function')
        ? (window.HYT_CATALOG.getFavorites() || {}) : {};
      return (favs.courses || []).map(String).filter(function (id) { return !!byId(id); });
    } catch (e) { return []; }
  }

  function savedRailHtml() {
    var ids = savedCourseIds();
    if (!ids.length) return '';
    return '<div class="hyt-rail-saves" aria-label="Your saved courses">' +
      '<p class="hyt-rail-saves-title">Your saves</p>' +
      ids.slice(0, 40).map(function (id) {
        var c = byId(id) || {};
        return '<button type="button" class="hyt-rail-saved" draggable="true" data-saved-course="' + esc(id) + '"' +
          ' title="Drag onto the canvas, or click to add this box">' + esc(String(c.title || id)) +
          (c.provider ? '<span>\u00b7 ' + esc(String(c.provider)) + '</span>' : '') + '</button>';
      }).join('') +
      (ids.length > 40 ? '<p class="hyt-rail-more">' + (ids.length - 40) + ' more saved</p>' : '') +
      '</div>';
  }

  function renderRail() {
    var host = document.getElementById('hyt-rail-list');
    var panel = document.getElementById('hyt-rail-courses');
    if (!host) return;
    var savesHtml = savedRailHtml();
    var L = ladderForTrack(state.track);
    if (!L) {
      host.innerHTML = savesHtml + '<p class="hyt-rail-hint">No ready-made blocks for this track yet. Search a course above to add boxes.</p>';
      if (panel) { panel.hidden = true; panel.innerHTML = ''; }
      wireSavedRail(host);
      return;
    }
    /* one card per node, not per layer: the rail is how a box gets onto the canvas, and a layer
       that holds three steps offers three boxes here too */
    var boxes = stepBoxes(L);
    host.innerHTML = savesHtml + boxes.map(function (b) {
      /* Typed for the same reason as the router's candidate: the only write is inside the forEach,
         and read afterwards the variable had been narrowed to never, so layer.name and layer.nodes
         were errors about a layer the loop had found. */
      /** @type {RoadmapLayer|null} */
      var layer = null;
      L.layers.forEach(function (l) { if (Number(l.n) === b.layer) layer = l; });
      var hits = b.node ? nodeCourses(L.id, layer, b.node) : layerMatches(L.id, layer);
      var label = b.node ? String(b.node.name || '') : String((layer && layer.name) || ('Step ' + b.layer));
      var on = state.ids.indexOf(b.id) >= 0;
      var open = openRail === b.id;
      /* The courses this step holds belong under this step, not at the foot of the panel: the panel
         lists fifteen steps, so a list rendered after all of them left the button and its result
         separated by fifteen cards, and the person who pressed "Show courses" saw nothing happen. */
      var courses = '';
      if (open) {
        courses = '<div class="hyt-rail-courses">' + hits.slice(0, 60).map(function (k) {
          /* the row says it can be pressed, in words on the row: a title never shows on a phone,
             and the press is the only way to add a course there */
          return '<button type="button" class="hyt-rail-course" draggable="true" data-course="' + esc(k.id) + '" title="Press to add this box, or drag it onto the canvas">' +
            '<span class="hyt-rail-course-name">' + esc(k.title) +
            (k.provider ? '<span>\u00b7 ' + esc(k.provider) + '</span>' : '') + '</span>' +
            '<span class="hyt-rail-add">+ Add</span></button>';
        }).join('') + (hits.length > 60 ? '<p class="hyt-rail-more">' + (hits.length - 60) + ' more in this step</p>' : '') + '</div>';
      }
      return '<div class="hyt-rail-card-wrap">' +
        '<div class="hyt-rail-card' + (on ? ' is-on' : '') + '">' +
          '<button type="button" class="hyt-rail-pick" draggable="true" data-step="' + esc(b.id) + '" aria-label="Add step ' + b.layer + ', ' + esc(label) + ', ' + hits.length + ' matches">' +
            '<span class="hyt-rail-step">Step ' + b.layer + (b.node && b.index ? ' \u00b7 ' + b.index + ' of ' + (layer && layer.nodes ? layer.nodes.length : b.index) : '') + '</span><b>' + esc(label) + '</b>' +
            '<span class="hyt-rail-meta">' + hits.length + (hits.length === 1 ? ' match' : ' matches') + (on ? ' \u00b7 on canvas' : '') + '</span>' +
          '</button>' +
          '<button type="button" class="hyt-rail-expand" data-rail-layer="' + esc(b.id) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' + (open ? 'Hide courses' : 'Show courses') + '</button>' +
        '</div>' + courses +
      '</div>';
    }).join('');

    /* the courses host in the page markup is no longer filled: each open step draws its own list
       inside its own card, so the button and what it opens stay together */
    if (panel) { panel.hidden = true; panel.innerHTML = ''; }

    Array.prototype.forEach.call(host.querySelectorAll('[data-step]'), function (b) {
      b.addEventListener('click', function () { addStep(b.getAttribute('data-step')); });
      b.addEventListener('dragstart', function (e) {
        try { e.dataTransfer.setData('text/hyt-node', b.getAttribute('data-step')); } catch (err) { /* drag still starts */ }
        e.dataTransfer.effectAllowed = 'copy';
      });
    });
    Array.prototype.forEach.call(host.querySelectorAll('[data-rail-layer]'), function (b) {
      b.addEventListener('click', function () {
        var key = String(b.getAttribute('data-rail-layer') || '');
        openRail = openRail === key ? null : key;
        renderRail();
      });
    });
    wireSavedRail(host);
    Array.prototype.forEach.call(host.querySelectorAll('[data-course]'), function (b) {
      b.addEventListener('click', function () { add(b.getAttribute('data-course')); });
      b.addEventListener('dragstart', function (e) {
        try { e.dataTransfer.setData('text/hyt-course', b.getAttribute('data-course')); } catch (err) { /* drag still starts */ }
        e.dataTransfer.effectAllowed = 'copy';
      });
    });
  }

  function syncTrackSelect() {
    var sel = document.getElementById('hyt-rm-track');
    if (!sel) return;
    /* A record that names no track must not become a track. Building the set from Object.keys() of
       every record turned a missing track into the key "undefined", which printed as an option
       labeled "Undefined" (and a blank one from ""), and choosing either drew an empty roadmap.
       The set is built from the records that actually name one. */
    var tracks = Object.keys(CATALOG.reduce(function (m, c) {
      var t = (c && typeof c.track === 'string') ? c.track.trim() : '';
      if (!t || t === 'undefined' || t === 'null') return m;
      m[t] = 1;
      return m;
    }, {})).sort();
    /* The menu's tracks are what the catalogue holds and what the account's own API answers, in one
       list. A stack that serves its courses from the API and not as the catalogue file left the menu
       with nothing in it, so no track could be chosen and a roadmap could not be created at all -
       /tracks answers with the same track values the courses are filed under, so the menu does not
       depend on one particular way of shipping the catalogue. */
    if (API_TRACKS && API_TRACKS.length) {
      API_TRACKS.forEach(function (t) { if (tracks.indexOf(t) < 0) tracks.push(t); });
      tracks.sort();
    }
    /* the current selection is kept only when it is a real track. What the control already shows
       counts too: the menu is rebuilt whenever the catalogue or the API's list arrives, and a track
       chosen a moment before that rebuild was put back to the placeholder, so the next press (Create,
       for one) read no track at all and made a draft instead of a roadmap. */
    var chosenNow = '';
    try { chosenNow = String(sel.value || ''); } catch (e) { chosenNow = ''; }
    var wanted = state.track && state.track !== 'undefined' && state.track !== 'null' ? state.track : '';
    if (!wanted && chosenNow && chosenNow !== 'undefined' && chosenNow !== 'null') wanted = chosenNow;
    if (wanted && tracks.indexOf(wanted) < 0) tracks.unshift(wanted);
    if (!tracks.length) {
      /* Reading, failed and empty are three different sentences: a menu that says "no track in the
         catalog" while the track list is still on its way is a claim the page cannot make yet. */
      var why = apiTracksAsked
        ? (API_TRACKS && API_TRACKS.length ? 'Choose a track' : 'No track in the catalog')
        : 'Reading the tracks\u2026';
      sel.innerHTML = '<option value="" selected>' + esc(why) + '</option>';
      sel.disabled = true;
      return;
    }
    sel.disabled = false;
    /* Nothing chosen is its own option, and it is the selected one until a track is: a control
       that showed the catalogue's first track was saying the person had picked it. */
    var placeholder = '<option value=""' + (wanted ? '' : ' selected') + '>Choose a track</option>';
    sel.innerHTML = placeholder + tracks.map(function (t) {
      /* the option's value stays the stored track so the filter still matches it; only the words change */
      return '<option value="' + esc(t) + '"' + (t === wanted ? ' selected' : '') + '>' + esc(labelForTrack(t)) + '</option>';
    }).join('');
    /* what the control showed before the rebuild is kept, not thrown back to the placeholder */
    sel.value = wanted;
  }

  /* One name per track, wherever it is shown: the option's value stays the stored track so the
     filter still matches it, and only the words change. Idempotent, so it is safe to call on every
     load and after a catalogue refresh. */
  function relabelTrackOptions() {
    var sel = document.getElementById('hyt-rm-track');
    if (!sel) return;
    Array.prototype.forEach.call(sel.options, function (option) {
      if (!option.value) return;                 /* the "Choose a track" placeholder */
      var name = labelForTrack(option.value);
      if (name && option.textContent !== name) option.textContent = name;
    });
  }

  function changeTrack(next, opts) {
    if (!next || next === state.track) return;
    /* A project belongs to the track it was made on. Switching the track with a project open used
       to open that track's own plan and leave the project behind, so the account grew a row for a
       track nobody chose a project on. A project that exists keeps its track, and the page says so
       in words rather than silently refusing: a different track is a new project. */
    /* Only a plan that already HAS a track is refused a different one. A plan on the account with
       an empty track is the ordinary case now that the writer gives a plan its default name on the
       first box: choosing a track there is setting it, not switching projects, and this guard used
       to refuse it and write nothing - measured on main: name a project, press Create, choose a
       track, and the account keeps the plan with track "" and no write goes out. */
    if (state.projectId && state.track) {
      announce('This project belongs to ' + (window.HYT_LABELS ? window.HYT_LABELS.trackLabel(state.track) : state.track)
        + '. A different track starts a new project - press + New project to begin one.');
      syncTrackSelect();
      return;
    }
    setDrawNote(false);
    /* A project he has named but not yet saved is a draft of THIS plan, and switching the track
       loads the stored plan for that track: without these two lines the name he typed was thrown
       away by the load, which is why the checklist kept saying a track was missing after he chose
       one and why the project never reached the account. */
    var wasDraft = !!state.draft;
    var draftName = wasDraft ? state.folderName : '';
    /* A draft that already holds boxes is the student's work: switching the track names the plan, it
       does not replace what is on it. Loading the stored plan for the new track threw away a course
       added a moment earlier, which is how a box could vanish between the search box and the track. */
    var keepsPlan = wasDraft && (state.ids.length > 0 || (state.cards || []).length > 0);
    /* the same rule for a plan already on the account: setting its track must not load another
       plan over it */
    if (state.projectId && !state.track) keepsPlan = true;
    /* A switch with nothing to preserve does not write over a plan that has something. At boot the
       catalogue arrives before the plan is loaded, so changeTrack runs with an empty state and its
       save() wrote that emptiness over the track's own record: measured, the record held 15 boxes,
       the switch wrote 0, the boot then read 0, decided the plan held nothing, re-seeded the ladder
       and wrote it to the account - one write on every visit to a plan nobody had touched.
       The fact that matters is "this plan was never read", not "this plan holds nothing": a person
       who deletes every box and then switches track has a loaded plan that is empty, and their
       deletion must be saved. planLoaded is set by load().
       THE THREE CASES STAY DISTINGUISHABLE, and the order is the point: a plan that must be kept is
       kept whatever the record says (keepsPlan, patch 31); a page that has read the plan is entitled
       to save what it holds (planLoaded, patch 32); and only when neither is true does the blank
       state get held back from a record that has content. */
    var storedAhead = readJson(storeKey(next));
    var storedHasSomething = !!(storedAhead && (((storedAhead.ids || []).length) || ((storedAhead.cards || []).length)));
    if (keepsPlan || planLoaded || !storedHasSomething) save();
    var had = keepsPlan ? true : !!readJson(storeKey(next));
    if (!keepsPlan) load(next);
    /* The draft flag is asked again rather than put back as it was: the switch can outlast the
       write that makes the plan a project, and restoring a flag captured before that write put a
       project back into draft - measured, a create with no track on the phone: projectId p1 at
       700ms with draft false, draft true again at 800ms, so the page went on offering to finish a
       create that had already happened. The name is still the one he typed, and a plan the account
       has answered for is not a draft whatever it was when the switch began. */
    if (wasDraft) { state.draft = !state.projectId; state.folderName = draftName; }
    state.track = next;
    rememberTrack(next);
    /* A plan whose track the person has just chosen opens on the layers, because that is where the
       ladder is offered - "Put all N steps on my plan". Measured 23 December: with the canvas
       instead, the project form and the ladder offer do not come up at all. The default is not a
       passenger here; it is carrying the offer. A plan with NO track chosen is the other case, and
       that one opens on the canvas (see the page-init path below). */
    if (!had) state.layout = 'layers';
    /* A track no longer seeds its ladder onto the board: the board is the person's, and a plan that
       arrives with fifteen boxes they did not place is a number they never chose. The band offers the
       ladder with one button, and the rail lists every step, so nothing is hidden - it is an offer
       now, not a default. */
    render(); syncTrackSelect(); syncControls();
    /* The own-box form's layer menu names the layers of the track it was built for, so it has to
       be rebuilt when the track changes: without this line it kept the ladder of whatever track
       the page opened on. A student who opened on Data Science and switched to Cybersecurity was
       offered "1. Python foundation ... 5. Applied and production AI" for a box they were adding
       to a five-layer security path, and on a family with no ladder the menu should have hidden
       itself and said "Your plan" instead of still offering five layers that track does not have. */
    ownLayerOptions();
    /* Choosing a track is a press, so the ladder it lays out is the person's: it is saved for
       real, and it is not marked as the page's own seed. It used to push and then mark itself
       a seed, which said two things at once. */
    if (!had && ladderForTrack(next)) { state.mine = true; stackChain(); freshView(); }
    else if (!had) fitView();
    announce('Track: ' + (window.HYT_LABELS ? window.HYT_LABELS.trackLabel(next) : next) + '.');
    /* A project he named and gave a track to now has everything the account needs. The save is the
       consequence of the state changing, not a second press: choosing the track used to leave the
       checklist saying "A track" was still missing and the project never reached the account, so
       the page told him two things and forgot the project on the next reload. The checklist is
       redrawn from the same list the save reads, so the two cannot disagree - nothing here marks
       an item done. */
    /* A track is what makes the plan a project, so choosing one is what puts the row on the
       account: the writer names it (saveProject -> ensurePlanName) and writes it. This used to
       require a draft that already carried a typed name, so a student who chose a track on a fresh
       board got the form, no row and no write - measured on 25 December at one worker, both
       projects, every /api/v1 request recorded: GET /roadmaps, GET /roadmap, GET /roadmaps, and the
       account read back empty. A plan already on the account is the branch below, which writes the
       track it was just given rather than a second row. */
    /* Only a person's choice writes. A change the page made to its own menu - the catalogue filling
       it, a sync after a read - opens the track and stops there. */
    var person = !opts || opts.person !== false;
    if (!person) { render(); return; }
    if (!state.projectId) {
      try { document.dispatchEvent(new CustomEvent('hyt:roadmap-change')); } catch (e) { /* old browser */ }
      if (typeof saveProject === 'function') { try { saveProject(); } catch (e2) { /* the status line says why */ } }
    } else if (state.projectId) {
      /* A plan already on the account writes the track it was just given. The branch above only
         covers a draft with no project id, which was every plan before the writer started naming
         one on its first box: measured on main, name a project, press Create, choose a track, and
         the state said "Other" while nothing went out and the account kept track "". */
      try { document.dispatchEvent(new CustomEvent('hyt:roadmap-change')); } catch (e) { /* old browser */ }
      save();
    }
  }

  /* The layer menu lists the layers the authored ladder names, and nothing else: a student
     cannot author a layer, and a menu that offered "Layer 6" for a five-layer path would be
     offering a band the tree cannot draw. A family with no ladder gets no menu at all. */
  /* The layer the reader was last in. The band's own "Add a box" button does not exist on a phone
     (there is no room for it on a 343px canvas), so on a phone the way to add to a layer is the
     own-box form - and a form that opens on layer 1 every time makes adding to layer 3 a hunt. The
     select opens on the layer the reader was last in. */
  var lastLayer = 1;

  function noteLayerOf(id) {
    var n = Number(layerOf(id)) || 0;
    if (n > 0) lastLayer = n;
  }

  function focusOwnLayer() {
    var sel = document.getElementById('hyt-own-layer');
    if (!sel) return;
    ownLayerOptions();
    var n = Number(lastLayer) || 1;
    var has = false;
    Array.prototype.forEach.call(sel.options, function (o) { if (Number(o.value) === n) has = true; });
    if (has) sel.value = String(n);
  }

  function ownLayerOptions() {
    var sel = document.getElementById('hyt-own-layer');
    if (!sel) return;
    var model = layerModel();
    var wrap = sel.closest ? sel.closest('.hyt-own-layer') : null;
    if (!model.layers.length) {
      sel.innerHTML = '<option value="1">Your plan</option>';
      if (wrap) wrap.hidden = true;
      return;
    }
    if (wrap) wrap.hidden = false;
    var cur = Number(sel.value) || 1;
    sel.innerHTML = model.layers.map(function (l) {
      return '<option value="' + l.n + '"' + (l.n === cur ? ' selected' : '') + '>' + l.n + '. ' + esc(l.name) + '</option>';
    }).join('');
    if (!model.layers.some(function (l) { return l.n === cur; })) sel.value = String(model.layers[0].n);
  }

  function wireOwn() {
    var host = document.getElementById('hyt-own-add');
    if (host && host.getAttribute('data-hyt-wired')) { ownLayerOptions(); return; }
    if (host) host.setAttribute('data-hyt-wired', '1');
    var label = document.getElementById('hyt-own-label');
    var text = document.getElementById('hyt-own-text');
    var url = document.getElementById('hyt-own-url');
    var layer = document.getElementById('hyt-own-layer');
    var addBtn = document.getElementById('hyt-own-add');
    if (!addBtn) return;
    ownLayerOptions();
    function submit() {
      var id = addOwn(label.value, url.value, Number(layer.value) || 1, text.value);
      if (id) {
        label.value = ''; text.value = ''; url.value = '';
        announce('Box added. Drag it anywhere on the free canvas, or drag its dot onto another box to join them.');
      } else {
        announce('Give the box a title first.');
      }
    }
    addBtn.addEventListener('click', submit);
    [label, url].forEach(function (input) {
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    });
  }

  /* The box's answer, drawn the same way whether the rows came from the site's own search or from
     the catalogue this browser holds. */
  /* ── the search list is drawn twice for one question, and a press can land between the two ────
     The box answers from what this browser holds the moment a person types, and the site's own
     search replaces that list a moment later - so #hyt-rm-results is rebuilt, wholesale, under
     whatever the pointer is doing. A press delivered in that window was LOST: measured on
     2026-12-26, a pointerdown on the first hit followed by the page's own rebuild before the
     release added nothing at all - ids 0 on the plan, no word, no box. The same shape as the
     picker's rows, in a second list, and the same two rules answer it: the list is not rebuilt
     while a press is down (the draw waits for the release), and the row the person pressed answers
     for itself, out of the id captured at the press, not out of the element that sits at those
     coordinates afterwards. */
  var hitsPressDown = false;
  var hitsPressed = '';
  var hitsPressAt = null;
  var hitsPending = null;

  /* One way to take a hit, for the pointer's press and for the keyboard alike. */
  function addHit(id) {
    if (!id) return;
    add(id);
    var box = document.getElementById('hyt-rm-results');
    var q = document.getElementById('hyt-rm-q');
    if (q) q.value = '';
    if (box) box.hidden = true;
  }

  function drawHits(box, hits, emptyWords) {
    if (hitsPressDown) { hitsPending = { box: box, hits: hits, emptyWords: emptyWords }; return; }
    hitsPending = null;
    box.innerHTML = hits.length ? hits.map(function (c) {
      return '<button type="button" class="hyt-rm-hit" data-add="' + esc(c.id) + '"><b>' + esc(c.title) +
        '</b><span>' + esc(c.provider) + ' &middot; ' + esc(window.HYT_LABELS ? window.HYT_LABELS.trackLabel(c.track) : '') + '</span><em>Add</em></button>';
    }).join('') : '<p class="hyt-rm-none">' + esc(emptyWords) + '</p>';
    box.hidden = false;
    Array.prototype.forEach.call(box.querySelectorAll('[data-add]'), function (b) {
      /* THE KEYBOARD'S WAY IN. A pointer press is answered by the press itself (wireSearch), because
         a click is not guaranteed to arrive at all: measured, a rebuild between the press and the
         release leaves the mousedown target detached and the browser dispatches no click event -
         the press was silently lost. A keyboard activation has no press, so it answers here. */
      b.addEventListener('click', function (e) {
        if (e && e.detail > 0) return;
        addHit(String(b.getAttribute('data-add') || ''));
      });
    });
  }

  /* A course the site's own search answered with that this browser's catalogue does not hold - the
     catalogue is 34,000 rows and a stack can page it in, or not serve it at all. It joins the
     catalogue for the life of the page, so the box it makes is a box like any other: byId, items()
     and the renderer all read the catalogue, and the add used to find nothing and do nothing at all
     - no box, no word. */
  function rememberCourses(rows) {
    (rows || []).forEach(function (c) {
      if (!c || !c.id || byId(c.id)) return;
      var row = {
        id: String(c.id), title: c.title || '', provider: c.provider || '',
        track: c.track || '', faculty: c.faculty || '', platform: c.platform || ''
      };
      CATALOG.push(row);
      if (CATALOG_INDEX) { CATALOG_INDEX[String(row.id)] = row; CATALOG_INDEX['c:' + row.id] = row; }
    });
  }

  function localHits(term) {
    /* A course title typed without its hamza is the same title: the fold is the one the catalogue
       search uses (window.HYT_ARABIC_FOLD, published by catalog-store.js), so this list and the
       answer the API sends back agree instead of disagreeing for a second. Latin is untouched. */
    var fold = window.HYT_ARABIC_FOLD;
    var arabic = !!(fold && typeof fold.hasArabic === 'function' && fold.hasArabic(term));
    var needle = arabic ? fold.fold(term) : '';
    return CATALOG.filter(function (c) {
      var title = c.title || '';
      var provider = c.provider || '';
      if (arabic) {
        return fold.fold(title).indexOf(needle) >= 0 || fold.fold(provider).indexOf(needle) >= 0;
      }
      return title.toLowerCase().indexOf(term) >= 0 || provider.toLowerCase().indexOf(term) >= 0;
    }).slice(0, 8);
  }

  /* Once, whichever call gets here first: the menu is filled early and wired early. */
  function wireTrackMenu() {
    var sel = document.getElementById('hyt-rm-track');
    if (!sel || sel.getAttribute('data-hyt-wired')) return;
    sel.setAttribute('data-hyt-wired', '1');
    sel.addEventListener('change', function (e) {
      /* A CHANGE THE PAGE MADE IS NOT A PERSON CHOOSING A TRACK. The catalogue fills this menu when
         it arrives and dispatches a change of its own; since choosing a track is what writes a
         project, that synthetic change created a second, empty "My first roadmap" on the track and
         the list then opened it over the plan the read had just adopted - measured on the orphan
         case: GET /roadmap?track=... returned the person's box, POST /roadmap/projects created p2,
         GET /roadmap/projects/p2 adopted it, and the box whose course left the catalogue was never
         on the board to be reported. A trusted event is a person's; the page's own is a sync. */
      /* A change the page made is not a person choosing a track. The catalogue fills this menu when
         it arrives and dispatches a change of its own; the menu still has to open that track (the
         dashboard mounts on it), but it must not be taken for a choice, because choosing a track is
         what writes a project. Measured on the orphan case before this: GET /roadmap?track=...
         returned the person's box, POST /roadmap/projects created a second, empty "My first
         roadmap", and the list opened that over the plan - so a box whose course left the catalogue
         was never on the board to be reported. */
      changeTrack(sel.value, { person: !e || e.isTrusted !== false });
    });
  }

  function wireSearch() {
    var q = document.getElementById('hyt-rm-q');
    var box = document.getElementById('hyt-rm-results');
    if (!q || !box || q.getAttribute('data-hyt-wired')) return;
    q.setAttribute('data-hyt-wired', '1');
    /** @type {ReturnType<typeof setTimeout>|number} */
    var searchTimer = 0;
    var searchSeq = 0;
    /* THE PRESS IS THE PRESS, AND IT DOES NOT NEED THE ROW TO SURVIVE. A press on a hit is taken
       here - the row under the pointer at pointerdown, and the release that ends it - and it is
       answered from the id captured at the press, not from the element that is at those coordinates
       afterwards. A release that moved more than a finger's width is a scroll or a drag and is not
       a press. See drawHits for why the click cannot be relied on. */
    box.addEventListener('pointerdown', function (e) {
      var row = e.target && e.target.closest ? e.target.closest('[data-add]') : null;
      hitsPressDown = true;
      hitsPressed = row ? String(row.getAttribute('data-add') || '') : '';
      hitsPressAt = { x: e.clientX, y: e.clientY };
    }, true);
    var releaseHits = function (e) {
      if (!hitsPressDown) return;
      hitsPressDown = false;
      var id = hitsPressed;
      var from = hitsPressAt;
      hitsPressed = '';
      hitsPressAt = null;
      if (hitsPending) { var held = hitsPending; hitsPending = null; drawHits(held.box, held.hits, held.emptyWords); }
      if (!id) return;
      var moved = from && e && typeof e.clientX === 'number'
        ? Math.abs(e.clientX - from.x) + Math.abs(e.clientY - from.y) : 0;
      if (moved > 12) return;
      addHit(id);
    };
    window.addEventListener('pointerup', releaseHits, true);
    window.addEventListener('pointercancel', function () {
      if (!hitsPressDown) return;
      hitsPressDown = false;
      hitsPressed = '';
      hitsPressAt = null;
    }, true);
    /* The site's own search, which is the one that knows all 34,454 courses. The box used to filter
       the catalogue file this browser happened to hold: on a stack that pages the catalogue in, a
       course the site draws in its grid answered "No course matches that" - a claim about the
       catalogue made from a partial copy of it. The file is the fallback for a page with no API
       behind it (the static build), not the answer. */
    function apiSearch(term, seq) {
      var base = apiBase();
      window.fetch(base + '/courses?q=' + encodeURIComponent(term) + '&limit=8', { headers: apiHeaders(), credentials: 'omit' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (body) {
          if (seq !== searchSeq) return;
          if (!body || !Array.isArray(body.courses)) {
            drawHits(box, localHits(term), 'No course matches that. Try a shorter word.');
            return;
          }
          rememberCourses(body.courses);
          drawHits(box, body.courses.map(function (c) {
            return { id: c.id, title: c.title || '', provider: c.provider || '', track: c.track || '' };
          }), 'No course matches that. Try a shorter word.');
        })
        .catch(function () {
          if (seq !== searchSeq) return;
          drawHits(box, localHits(term), 'No course matches that. Try a shorter word.');
        });
    }
    q.addEventListener('input', function () {
      var term = q.value.trim().toLowerCase();
      if (term.length < 2) { box.hidden = true; return; }
      searchSeq += 1;
      var seq = searchSeq;
      clearTimeout(searchTimer);
      if (apiBase()) {
        /* What this browser holds answers at once, so the box never makes a reader wait for a
           round trip it does not need; the site's own search is asked in the same breath and its
           answer replaces that list, because the catalogue here may be a partial copy. With no
           local answer to show, the box says it is searching rather than claiming nothing matches. */
        var local = localHits(term);
        if (local.length) drawHits(box, local, 'No course matches that. Try a shorter word.');
        else { box.innerHTML = '<p class="hyt-rm-none">Searching\u2026</p>'; box.hidden = false; }
        /* a pause is only worth it when there is something on screen to keep still: with no local
           answer the box is already saying it is searching, so the question goes out at once */
        searchTimer = setTimeout(function () { apiSearch(term, seq); }, local.length ? 220 : 0);
        return;
      }
      /* no API behind this page: the file is what there is, and while it is still arriving the box
         says so rather than claiming nothing matches */
      if (!CATALOG.length) {
        box.innerHTML = '<p class="hyt-rm-none">Reading the courses\u2026</p>';
        box.hidden = false;
        return;
      }
      drawHits(box, localHits(term), 'No course matches that. Try a shorter word.');
    });
    document.addEventListener('click', function (e) {
      if (!box.hidden && !box.contains(e.target) && e.target !== q) box.hidden = true;
    });
  }

  /* A saved course behaves like a ladder course on the way out - the same text/hyt-course payload,
     so the canvas's one drop handler takes it - and it carries the same click as its keyboard road. */
  function wireSavedRail(host) {
    Array.prototype.forEach.call(host.querySelectorAll('[data-saved-course]'), function (b) {
      if (b.getAttribute('data-hyt-wired')) return;
      b.setAttribute('data-hyt-wired', '1');
      b.addEventListener('click', function () { add(b.getAttribute('data-saved-course')); });
      b.addEventListener('dragstart', function (e) {
        dragCourseId = b.getAttribute('data-saved-course') || '';
        try { e.dataTransfer.setData('text/hyt-course', b.getAttribute('data-saved-course')); } catch (err) { /* drag still starts */ }
        e.dataTransfer.effectAllowed = 'copy';
      });
      b.addEventListener('dragend', function () { dragCourseId = ''; });
    });
  }

  /* The rail is a drawer on a phone: it is fixed over the page and the board sits under it, so a
     drag that could only be dropped on the board could not be finished there at all - the pointer
     never reaches the board. While a saved course is in flight the page itself accepts the drop,
     the point is mapped into the board's own coordinates, and the drawer closes so the person sees
     what landed. */
  function closeRailIfOverlay() {
    var panel = document.getElementById('hyt-rail');
    if (!panel || panel.hidden) return;
    var overlay = window.matchMedia ? window.matchMedia('(max-width: 860px)').matches : window.innerWidth <= 860;
    if (!overlay) return;
    var close = document.getElementById('hyt-rail-close');
    if (close) close.click(); else panel.hidden = true;
  }

  function wireDrop() {
    var host = document.getElementById('hyt-graph');
    if (!host) return;
    /* A saved course in flight is accepted by the page, not only by the board: on a phone the board
       is behind the drawer, and a drop only the board could take was a drag nobody could finish.
       The board's own handler still owns a drop that lands on the board. */
    document.addEventListener('dragover', function (e) {
      if (!dragCourseId) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    });
    document.addEventListener('drop', function (e) {
      if (!dragCourseId) return;
      if (e.target && e.target.closest && e.target.closest('#hyt-graph')) return;
      e.preventDefault();
      var id = dragCourseId;
      dragCourseId = '';
      /* No point is invented here. The person let go over the page, not over a place on the board,
         so the box goes where the arrangement puts it - a free spot below what is already there -
         rather than at a coordinate the clamp made up from a board that was behind the drawer. */
      add(id, null);
      settleDrop(id);
      closeRailIfOverlay();
      if (keepNodeInView(id)) save();
    });
    host.addEventListener('dragover', function (e) {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      host.classList.add('dropping');
    });
    host.addEventListener('dragleave', function () { host.classList.remove('dropping'); });
    host.addEventListener('drop', function (e) {
      e.preventDefault();
      host.classList.remove('dropping');
      var id = e.dataTransfer.getData('text/hyt-node') || e.dataTransfer.getData('text/hyt-course') || e.dataTransfer.getData('text/plain');
      if (!id) return;
      var at = null;
      if (state.layout === 'canvas' && el.cv) {
        var p = worldPoint(e.clientX, e.clientY);
        at = { x: Math.max(0, p.x - NODE_W / 2), y: Math.max(0, p.y - 60) };
      }
      var wasOn = state.ids.indexOf(id) >= 0;
      if (id.indexOf('step:') === 0) addStep(id, at); else add(id, at);
      if (at && keepNodeInView(id)) save();
      if (!wasOn && state.ids.indexOf(id) >= 0) settleDrop(id);
    });
  }

  /* ── full screen: the crowded plan gets the viewport, and comes back as it was ─────
     Nothing about the plan changes on the way in or out: the boxes, their positions, the
     arrows and the view are the same objects, and only the box the canvas is drawn in gets
     bigger. On the way out the page returns to the scroll position it left, because a plan
     opened from halfway down a page and returned to the top is a plan that lost the reader. */

  var full = null;

  function fullPanel() { return document.getElementById('hyt-plan-panel'); }

  function fullButton() { return document.getElementById('hyt-full'); }

  var fullIcon = null;

  function syncFullButton() {
    var b = fullButton();
    if (!b) return;
    var on = !!full;
    /* The mark stays and the words sit beside it. Writing textContent here used to wipe the icon
       for good and leave a long label that wrapped inside a button too short to hold it - on a
       phone the one control that gets you out of full screen read "Exit full" with the rest cut
       off. The label is short and never wraps; below 420px it is the mark alone, and the name is
       on the element for a screen reader. */
    if (fullIcon === null) {
      var svg = b.querySelector('svg');
      fullIcon = svg ? svg.outerHTML : '';
    }
    /* "Exit" beside the mark, not "Exit full screen": the long label did not fit the button even at
       1280 - it ran past the button's own right edge - and a label that does not fit is the fault
       this whole control was fixed for. The name on the element still says the whole sentence. */
    b.innerHTML = fullIcon + '<span class="hyt-full-label">' + (on ? 'Exit' : 'Full screen') + '</span>';
    /* The button opens a region to the size of the screen; it does not switch a mode on. So the
       state is aria-expanded, and the name says what pressing it does. aria-pressed is not
       carried beside it: a control that reports both "pressed" and "expanded" tells a screen
       reader two things that can disagree, and the one that matters here is whether the plan is
       filling the screen. */
    b.setAttribute('aria-expanded', on ? 'true' : 'false');
    b.setAttribute('aria-controls', 'hyt-plan-panel');
    b.setAttribute('aria-label', on ? 'Leave full screen and return to the page' : 'Open the plan full screen');
    b.setAttribute('title', on ? 'Leave full screen and return to the page' : 'Open the plan full screen');
    b.classList.toggle('is-on', on);
  }

  /* The free canvas gets the room the panel has left, at the scale it was already at: the view
     is not re-fitted, so the crowded corner the reader was looking at is the corner they see,
     with more space around it. */
  function sizeFullCanvas() {
    if (!el.cv) return;
    var top = el.cv.getBoundingClientRect().top;
    /* the status line under the canvas is the panel's own voice ("Full screen. Escape ..."),
       and it was being pushed past the bottom edge and cut in half there. It keeps its room. */
    var status = document.getElementById('hyt-rm-status');
    var statusH = status ? Math.ceil(status.getBoundingClientRect().height) + 6 : 0;
    var room = Math.max(320, Math.round(window.innerHeight - top - 14 - statusH));
    el.cv.style.height = room + 'px';
    applyView();
  }

  /* The board takes the room the toolbar leaves. A CSS flex chain cannot do it: the graph sits
     inside wrappers that carry no height, so `flex: 1` on it never reaches the panel. Measured from
     the graph's own top edge to the bottom of the screen instead, in every layout - an empty plan
     keeps its 220px strip and a ladder keeps its tree height, which is why full screen used to be a
     toolbar and a band of board with black under it. */
  function fillFullScreen() {
    if (!full) return;
    var host = document.getElementById('hyt-graph');
    if (!host) return;
    var top = host.getBoundingClientRect().top;
    var room = Math.max(320, Math.round(window.innerHeight - top - 6));
    host.style.height = room + 'px';
    host.style.minHeight = room + 'px';
    if (el.cv) el.cv.style.height = room + 'px';
  }

  /* Full screen exists to give the plan room, so when the whole plan fits in the room it is
     given, it is centred in it. When it does not fit, the pan is left exactly as it was: a plan
     someone is working on a corner of must not move under them. */
  function centerIfFits() {
    if (!el.cv || state.layout !== 'canvas') return;
    var b = bounds();
    var rect = el.cv.getBoundingClientRect();
    var k = state.view.k;
    var w = b.w * k, h = b.h * k;
    if (w > rect.width - 16 || h > rect.height - 16) return;
    state.view.x = Math.round((rect.width - w) / 2 - b.x * k);
    state.view.y = Math.round((rect.height - h) / 2 - b.y * k);
    /* centred is not the same as inside. The centring used the content's own width and then ignored
       where the content starts, so on a phone a single box was panned 28px right and its title ran
       off the board mid-word: measured at 375, board 343 wide, the box's right edge 387. A view that
       has just been centred on content that fits is then pulled back until it fits. */
    var left = state.view.x + b.x * k;
    var right = left + b.w * k;
    if (right > rect.width - 8) state.view.x -= Math.round(right - (rect.width - 8));
    if (left < 8) state.view.x += Math.round(8 - left);
    applyView();
  }

  function setFull(on) {
    if (drawNoteArmed) setDrawNote(false);
    var panel = fullPanel();
    var cv = el.cv;
    if (on && !full) {
      if (!panel) return;
      full = {
        scrollY: window.scrollY,
        height: cv ? cv.style.height : '',
        innerHeight: window.innerHeight,
        focus: document.activeElement,
        view: { x: state.view.x, y: state.view.y, k: state.view.k },
        parent: panel.parentNode,
        next: panel.nextSibling
      };
      panel.classList.add('is-full');
      /* The panel is lifted to the body while it is the screen. Inside its section it sits in a
         stacking context the site bar owns, so a fixed panel with any z-index still had the
         navigation over its toolbar - measured, not assumed: the point over the Full screen
         button hit the nav, not the button. Lifting it out is the one move that makes "full
         screen" mean the whole screen, and it is put back exactly where it was on the way out. */
      try { document.body.appendChild(panel); } catch (e) { /* nothing to lift */ }
      document.documentElement.classList.add('hyt-full-lock');
      if (cv) {
        cv.classList.add('is-full');
        /* Layers keeps its content height and the panel scrolls: a tree squeezed into a
           phone's height is not legible, which is the one thing this button must not do. */
        if (state.layout === 'canvas') { sizeFullCanvas(); centerIfFits(); }
        else render();
      }
      syncFullButton();
      fillFullScreen();
      if (!window.__hytFullResize) {
        window.__hytFullResize = true;
        window.addEventListener('resize', function () { if (full) { fillFullScreen(); applyView(); } });
      }
      var b = fullButton();
      if (b) b.focus();
      return;
    }
    if (!on && full) {
      var back = full;
      full = null;
      if (panel) {
        panel.classList.remove('is-full');
        if (back.parent) {
          try {
            if (back.next && back.next.parentNode === back.parent) back.parent.insertBefore(panel, back.next);
            else back.parent.appendChild(panel);
          } catch (e) { /* the page moved under it */ }
        }
      }
      document.documentElement.classList.remove('hyt-full-lock');
      var host = document.getElementById('hyt-graph');
      if (host) { host.style.height = ''; host.style.minHeight = ''; }
      /* the board's height in full screen was written here, so it is given back here: the layout
         sets its own height again on the next draw, and the page returns to the size it had */
      if (cv) cv.style.height = (back && back.height) || '';
      if (state.layout !== 'canvas') render();
      if (cv) {
        cv.classList.remove('is-full');
        if (state.layout === 'canvas') {
          cv.style.height = back.height || '';
          /* the window may have been resized while the plan was full screen */
          if (back.innerHeight !== window.innerHeight) sizeCanvas();
          /* the pan and the scale come back exactly as they were, whether the plan was centred
             in full screen or left where it was */
          state.view = { x: back.view.x, y: back.view.y, k: back.view.k };
          applyView();
        } else {
          render();
          /* The layers view writes an inline height of its own while the panel is the screen, so
             the height captured on the way in is put back after that render. Without this the
             canvas came back 16px taller at 1440 and 237px at 375, and the status line promises
             the reader comes back to exactly here. */
          cv.style.height = back.height || '';
        }
      }
      syncFullButton();
      try { window.scrollTo(0, back.scrollY || 0); } catch (e) { /* nothing to scroll */ }
      /* Back to the control that opened the view. The button is preferred over the remembered
         element because it is the one thing on the page that both opened the view and leaves
         it: a press that never moved focus (a programmatic click, or a browser that does not
         focus a button on click) would otherwise drop the reader on the body, and a keyboard
         reader who presses Escape would have to tab in from the top of the page to get back. */
      var backTo = fullButton() || back.focus;
      if (backTo && typeof backTo.focus === 'function') {
        try { backTo.focus(); } catch (e) { /* the control is gone */ }
      }
      /* The focus returns to the control that opened the view, which is the whole of "back where
         you were": saying it as well is the page explaining itself. */
    }
  }

  /* One delegated listener, however many times boot runs. */
  function wireClear() {
    if (document.body.getAttribute('data-hyt-clear-wired')) return;
    document.body.setAttribute('data-hyt-clear-wired', '1');
    /* capture, so no control between the button and the document can swallow the press */
    document.addEventListener('click', function (e) {
      var t = e.target;
      var btn = t && t.closest ? t.closest('#hyt-rm-clear') : null;
      if (!btn) return;
      e.preventDefault();
      if (Object.keys(state.proofMedia).length && !window.confirm('Clear this roadmap and permanently delete its proof pictures?')) return;
      pushUndo();
      clearBoardFields();
      save(); render(); ownLayerOptions();
      announce('Roadmap cleared for this track.', 'Undo', undo);
    }, true);
  }

    /**
   * Wire the full-screen button once, and the Escape key that leaves it.
   * @type {(() => void) & {done: boolean}} the function, and the flag that says it has run
   */
  var wireFull = Object.assign(function() {
    var b = fullButton();
    if (b && b.getAttribute('data-hyt-wired')) return;
    if (b && !b.getAttribute('data-hyt-wired')) {
      b.setAttribute('data-hyt-wired', '1');
      b.addEventListener('click', function () { setFull(!full); });
    }
    if (!wireFull.done) {
      wireFull.done = true;
      document.addEventListener('keydown', function (e) {
        if (!full) return;
        if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); setFull(false); }
      });
      /* a plan that is left for another surface is not still full screen behind it */
      document.addEventListener('hyt:roadmap-tab', function () { if (full) setFull(false); });
    }
  }, { done: false })

  /* ── toolbar, boot ──────────────────────────────────────────────────────── */

  /* ── the Join row: pick two boxes and what the line means ──────────────────
     This is the visible way to join two things. It lists the kinds of line the two chosen boxes
     can carry and nothing else, and it says the sentence the line will make before the line is
     drawn, so a person is never guessing what an arrow is going to mean. */
  function joinSelects() {
    return {
      from: document.getElementById('hyt-join-from'),
      to: document.getElementById('hyt-join-to'),
      kind: document.getElementById('hyt-join-kind'),
      add: document.getElementById('hyt-join-add'),
      why: document.getElementById('hyt-join-why')
    };
  }

  function joinOption(sel, value, text) {
    var o = document.createElement('option');
    o.value = value;
    o.textContent = text;
    sel.appendChild(o);
  }

  function boxOptionLabel(c) {
    var n = c.step ? numOf(c.id) : 0;
    return (n ? n + '. ' : '') + c.title;
  }

  function syncJoin() {
    var el2 = joinSelects();
    if (!el2.from || !el2.to) return;
    /* An achievement is a record read beside the plan, not a plan box: an arrow from one would
       store an achievement id in the plan's edges, and the plan would then reference a record it
       does not own. So the join row offers plan boxes only. */
    var list = items().filter(function (c) { return !c.ach; });
    /* Two boxes are the least a join can be made from. The row used to be taken off the page until
       there were two, and that was half of why the page jumped when the first step landed: the row
       below the tools moved up and down with the plan's contents. The row now keeps its place and
       says what it is waiting for - the selects are disabled and carry the reason - so a person
       sees where arrows will be drawn before there is anything to draw one between. */
    var bar = el2.from.closest ? el2.from.closest('.hyt-join-bar') : null;
    if (bar) bar.hidden = false;
    var key = JSON.stringify(list.map(function (c) { return [c.id, boxOptionLabel(c)]; }));
    if (el2.from.getAttribute('data-boxes') !== key) {
      var keepFrom = el2.from.value, keepTo = el2.to.value;
      el2.from.innerHTML = '';
      el2.to.innerHTML = '';
      list.forEach(function (c) {
        joinOption(el2.from, c.id, boxOptionLabel(c));
        joinOption(el2.to, c.id, boxOptionLabel(c));
      });
      if (keepFrom && list.some(function (c) { return c.id === keepFrom; })) el2.from.value = keepFrom;
      if (keepTo && list.some(function (c) { return c.id === keepTo; })) el2.to.value = keepTo;
      if (list.length > 1 && el2.to.value === el2.from.value) {
        el2.to.selectedIndex = el2.from.selectedIndex === 0 ? 1 : 0;
      }
      el2.from.setAttribute('data-boxes', key);
    }
    /* Fewer than two boxes: the selects say what is missing instead of standing empty */
    if (list.length < 2) {
      var waiting = list.length ? 'Add a second box to join' : 'No boxes yet';
      [el2.from, el2.to].forEach(function (sel) {
        if (sel.options.length === 1 && sel.options[0].value === '') {
          sel.options[0].textContent = waiting;
        } else {
          sel.innerHTML = '';
          joinOption(sel, '', waiting);
        }
        sel.disabled = true;
      });
      if (el2.add) el2.add.disabled = true;
    }
    syncJoinKinds();
  }

  function syncJoinKinds() {
    var el2 = joinSelects();
    if (!el2.kind) return;
    var from = el2.from ? el2.from.value : '';
    var to = el2.to ? el2.to.value : '';
    var kinds = (from && to && from !== to) ? relationsFor(from, to) : [];
    var key = kinds.map(function (k) { return k.rel; }).join('|');
    if (el2.kind.getAttribute('data-kinds') !== key) {
      var keep = el2.kind.value;
      el2.kind.innerHTML = '';
      if (!kinds.length) joinOption(el2.kind, '', 'Pick two boxes');
      kinds.forEach(function (k) { joinOption(el2.kind, k.rel, k.label); });
      if (keep && kinds.some(function (k) { return k.rel === keep; })) el2.kind.value = keep;
      el2.kind.setAttribute('data-kinds', key);
    }
    var chosen = kinds.filter(function (k) { return k.rel === el2.kind.value; })[0] || kinds[0];
    /* The row used to print the sentence the arrow would make before it was drawn, which is prose
       sitting under a control the fields already explain: From, To and Means name what they want,
       and the button says Add arrow. It speaks only when something happens now - added, removed,
       undone - and that is the confirmation a person needs. */
    if (el2.why) el2.why.textContent = '';
    if (el2.add) el2.add.disabled = !chosen;
  }

  function wireJoin() {
    var el2 = joinSelects();
    if (!el2.from || !el2.to || !el2.kind || !el2.add) return;
    if (el2.from.getAttribute('data-hyt-wired')) return;
    el2.from.setAttribute('data-hyt-wired', '1');
    el2.from.addEventListener('change', syncJoinKinds);
    el2.to.addEventListener('change', syncJoinKinds);
    el2.kind.addEventListener('change', syncJoinKinds);
    el2.add.addEventListener('click', function () {
      var from = el2.from.value, to = el2.to.value;
      if (!from || !to || from === to) { announce('Pick two different boxes to join them.'); return; }
      var rel = el2.kind.value;
      var made = addEdge(from, to, { rel: rel });
      if (made) { syncJoin(); }
    });
  }

  function wireSettings() {
    var box = document.getElementById('hyt-setting-numbers');
    if (!box) return;
    box.addEventListener('change', function () {
      pushUndo();
      state.showNums = !!box.checked;
      nodeHtmlCache = {};
      save();
      render();
      announce(state.showNums ? 'Numbers shown on cards.' : 'Numbers hidden on cards.');
    });
  }

  function syncSettings() {
    var box = document.getElementById('hyt-setting-numbers');
    if (box) box.checked = state.showNums !== false;
  }

  /* ── the plan as a file: export, and import as untrusted input ──────────────
     The plan already follows the student to another device through the account. This is the
     other copy: one file they can keep, hand to somebody else, and load back onto a canvas.

     What a file carries is built field by field from the plan the canvas holds, so the file is
     the arrangement and nothing else - no account, no session, no id that means something only
     inside this site. The shape is the one roadmap-graph.js already stores under and the one
     /roadmap accepts, so there is no second format to keep in step: frontend/js/roadmap-file.js
     owns the envelope and the reading, and this file owns the canvas end of both.

     Import is the only place a person can hand this page JSON it did not write, so it is read
     through the same normaliser a stored plan goes through (adopt), after roadmap-file.js has
     refused anything malformed in words a person can act on. A box naming a course this
     catalogue does not have is kept and said out loud, never guessed at or mapped to the
     nearest course: the canvas already treats an undrawable box that way for the student's own
     plan, and an imported file gets the same rule. */

  function planForFile() {
    /* Written through adopt(), the same normaliser a stored plan and an imported file go through,
       so the file holds the plan in the one shape this page reads back. Without it a field the
       canvas leaves off - an arrow's `rel`, for instance - came back as an empty string, and a
       plan exported and imported was equivalent rather than identical. The promise is identical. */
    return adopt(JSON.parse(JSON.stringify({
      track: String(state.track || ''),
      layout: state.layout,
      ids: state.ids,
      pos: state.pos,
      notes: state.notes,
      custom: state.custom,
      cardText: state.cardText,
      cards: state.cards,
      done: state.done,
      placed: state.placed,
      nums: state.nums,
      seq: state.seq,
      showNums: state.showNums,
      layers: state.layers,
      edges: state.edges,
      view: state.view,
      /* the name he gave this roadmap. It is the plan's own field (adopt() carries it, and the
         chips over the canvas show it), so a plan that leaves as a file has to take its name with
         it: without this line a named plan came back unnamed, which is a round trip losing
         something a person had typed. */
      folderName: state.folderName,
      updatedAt: state.updatedAt
    })), blank());
  }

  /* The name the next export will carry, on screen before the press: the file's extension is part
     of what a student is being handed, and a download that appears in a folder is the first place
     most people see it. Empty while the plan has no boxes, because there is nothing to name yet. */
  function paintFileName() {
    var slot = document.getElementById('hyt-rm-file-name');
    var copyBtn = document.getElementById('hyt-rm-copy');
    var ids = state && state.ids ? state.ids.length : 0;
    if (copyBtn) {
      copyBtn.disabled = !ids;
      copyBtn.title = ids
        ? 'Start a new project holding a copy of this plan; this one stays as it is'
        : 'Nothing to copy yet: this plan has no boxes.';
    }
    var dateSlot = document.getElementById('hyt-rm-plan-date');
    var F = window.HYT_ROADMAP_FILE;
    if (!F || !ids) {
      if (slot) { slot.hidden = true; slot.textContent = ''; }
      if (dateSlot) { dateSlot.hidden = true; dateSlot.textContent = ''; }
      return;
    }
    if (!slot) return;
    slot.hidden = false;
    /* The extension is the part of the name that says what the file is, so it is the one part the
       slot may never cut off. Measured at 1440: the name is 321px and the slot 224px, and the
       ellipsis landed on ".json" - the student read "hyt-roadmap-ai-deeplearning-..." and the
       extension existed only in a tooltip. The name is now two pieces, the stem that shortens and
       the extension that does not, so the file is named as a file at every width. */
    /* The name and the date were one line, and he asked for them apart. The name is the file, so it
       keeps the whole name it will be saved under - extension and all - and only the day leaves it,
       to be written under the plus. Both halves come from one date: the plan's own stamp, which is
       the day it was written, and today only for a plan that has never been saved. A date under the
       plus that disagreed with the date in the name would be two answers to one question. */
    var when = new Date(Number(state.updatedAt) || Date.now());
    var name = F.fileName(state.track, when);
    var ext = '.json';
    var shown = name;
    var dated = /^(.*)-(\d{4})-(\d{2})-(\d{2})(\.json)$/.exec(name);
    if (dated) shown = dated[1] + dated[5];
    if (dateSlot) {
      if (dated) {
        dateSlot.textContent = readableDate(dated[2] + '-' + dated[3] + '-' + dated[4]);
        dateSlot.title = 'This plan was written on ' + dateSlot.textContent;
        dateSlot.hidden = false;
      } else {
        dateSlot.textContent = '';
        dateSlot.hidden = true;
      }
    }
    if (shown.slice(-ext.length) !== ext) {
      slot.textContent = shown;
    } else {
      slot.textContent = '';
      var stem = document.createElement('span');
      stem.className = 'hyt-rm-file-stem';
      stem.textContent = shown.slice(0, shown.length - ext.length);
      var tail = document.createElement('span');
      tail.className = 'hyt-rm-file-ext';
      tail.textContent = ext;
      slot.appendChild(stem);
      slot.appendChild(tail);
    }
    slot.title = name;
  }

  function exportPlanFile() {
    var F = window.HYT_ROADMAP_FILE;
    if (!F) { announce('The plan file reader did not load, so nothing was exported.'); return; }
    var plan = planForFile();
    var name = F.fileName(plan.track, new Date());
    var blob = new Blob([F.build(plan)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
    var boxes = plan.ids.length;
    announce('Exported ' + boxes + (boxes === 1 ? ' box' : ' boxes') + ' to ' + name + '. The file holds the plan itself and nothing about the account.');
    paintFileName();
  }

  /* Can this page draw this box? A course in the catalogue, a step of a ladder this page has, or
     one of the plan's own boxes - the file's own boxes, not the ones on the canvas now. */
  function planIdKnown(id, custom) {
    if (id.indexOf('own-') === 0) return !!(custom && custom[id]);
    /* an achievement is read from its own store and is never part of a plan, so an id that names
       one is not a box this file can restore */
    if (id.indexOf('ach:') === 0) return false;
    return !!itemFor(id);
  }

  /* adopt() is lenient on purpose - a stored plan from an older cut keeps what it can - and
     leniency is half-loading when the input is a file somebody else wrote. So the counts are
     compared: if the normaliser kept fewer boxes, own boxes, arrows, notes or done records than
     the file held, the file is not loaded at all. */
  function droppedBy(incoming, plan) {
    var pairs = [
      ['boxes', incoming.ids.length, (plan.ids || []).length],
      ['own boxes', Object.keys(incoming.custom || {}).length, Object.keys(plan.custom || {}).length],
      ['arrows', incoming.edges.length, (plan.edges || []).length],
      ['drawn notes', incoming.cards.length, (plan.cards || []).length],
      ['done records', Object.keys(incoming.done || {}).length, Object.keys(plan.done || {}).length]
    ];
    for (var i = 0; i < pairs.length; i++) {
      if (pairs[i][1] !== pairs[i][2]) {
        return 'the file\u2019s ' + pairs[i][0] + ' could not all be read (' + pairs[i][1] + ' of ' + pairs[i][2] + ' loaded)';
      }
    }
    return '';
  }

  function importPlanFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onerror = function () { announce('That file could not be read, so nothing was imported.'); };
    /* the file's own name is not passed: importPlanText takes the text and reads the plan's name
       out of the file itself, and the second argument here was dropped by the callee every time.
       If a plan should fall back to the name of the file it came from, this is the line that
       would carry it and importPlanText would need to take it. */
    reader.onload = function () { importPlanText(String(reader.result || '')); };
    reader.readAsText(file);
  }

  function importPlanText(text) {
    var F = window.HYT_ROADMAP_FILE;
    if (!F) { announce('The plan file reader did not load, so nothing was imported.'); return; }
    var read = F.read(text);
    if (!read.ok) {
      announce('That file was not imported. ' + read.errors.slice(0, 2).join(' '));
      return;
    }
    var plan = read.plan;
    var custom = plan.custom || {};
    var unknown = plan.ids.filter(function (id) { return !planIdKnown(id, custom); });

    var before = JSON.stringify(planForFile());
    var incoming = adopt(plan, blank());
    var lost = droppedBy(incoming, plan);
    if (lost) { announce('That file was not imported: ' + lost + '. Nothing on the canvas changed.'); return; }

    /* the plan's own track travels with it: its boxes are steps of that track's ladder, so it is
       opened where it belongs rather than filed under whatever track this browser was on. The
       plan already on that track stays where it was until this one is saved over it. */
    var track = String(plan.track || '').trim() || state.track || '';
    incoming.track = track;
    if (!incoming.layout) incoming.layout = state.layout;
    /* An imported plan is the person's, even when it holds nothing but the track's own steps: the
       page must not read it as the ladder it drew itself and skip the save. That guard exists so a
       ladder the page seeded is not written over an account's plan; a plan that arrived in a file
       is not that ladder, and this says so for the one push that follows. It is not part of the
       plan shape, so it never travels in a file. */
    incoming.imported = true;
    adoptAnswer(incoming, revisionNow(), 'importPlanText');
    rememberTrack(track);
    save();
    renderRail();
    syncTrackSelect();
    ownLayerOptions();
    syncControls();
    render();
    if (plan.view && isFinite(plan.view.k)) applyView(); else fitView();

    var boxes = state.ids.length;
    /* The sentence names where the boxes went: a plan's own name, or the track's, or - when the file
       carries neither - that a new plan is what holds them. It used to end "into ." with nothing
       after it, which is not a sentence and told the reader nothing about where their boxes went. */
    var where = String(state.folderName || '').trim() || labelForTrack(track) || '';
    var said = 'Imported ' + boxes + (boxes === 1 ? ' box' : ' boxes') + (where ? ' into ' + where : ' into a new plan') + '.';
    /* It saves without a name now. The writer gives a plan the product's default name on its first
       write, so "name it and it saves" described a rule the page no longer has: the boxes are on
       the account already, and the name is a thing the reader can change rather than a condition
       on saving. */
    if (!String(state.folderName || '').trim()) said += ' It saves under the name "' + DEFAULT_PLAN_NAME + '"; rename it whenever you like.';
    if (unknown.length) {
      said += ' ' + unknown.length + (unknown.length === 1 ? ' box names' : ' boxes name')
        + ' a course this catalogue does not have, so ' + (unknown.length === 1 ? 'it is' : 'they are')
        + ' not drawn; the ' + (unknown.length === 1 ? 'box is' : 'boxes are') + ' kept.';
    }
    announce(said, 'Undo', function () { restorePlan(before); });
  }

  /* The whole plan as it was before an import, put back exactly - the import is one change, so
     one Undo has to undo all of it, not the last field of it. */
  function restorePlan(raw) {
    var incoming;
    try { incoming = adopt(JSON.parse(raw), blank()); } catch (e) { return; }
    adoptAnswer(incoming, revisionNow(), 'restorePlan');
    rememberTrack(state.track);
    save();
    renderRail();
    syncTrackSelect();
    ownLayerOptions();
    syncControls();
    render();
    if (state.view && isFinite(state.view.k)) applyView(); else fitView();
    announce('Import undone. The canvas holds the plan that was here before.');
  }

  function hasPlanFile(e) {
    return !!(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length);
  }

  /* Beside the switcher, not in a second place: the tab strip is where this page changes which
     plan you are looking at, so the control that carries a plan in and out belongs in that row.

     The per-track chips live in #hyt-rm-plans, which repaints itself from innerHTML whenever the
     account's plans are re-read - and that happens on every save - so nothing of ours may live
     inside it. This group is its sibling, at the row's right end, and stays there: it is placed
     once and never rewritten, which is why a save cannot take the Export button away. The markup
     lives in pages/roadmap.html, so the shared surface the dashboard also mounts is untouched.
     role=presentation keeps a group of buttons out of the tab list's own keyboard order; the
     buttons themselves stay reachable and labelled. */
  function placePlanFileBar() {
    var bar = document.getElementById('hyt-rm-file');
    var strip = document.querySelector('.hyt-rm-tabs');
    if (!bar || !strip) return true;
    /* On a phone the strip is one bar that scrolls sideways, and these two controls sat at its far
       end: a thumb reached them only by discovering the swipe, and the file's own name was never on
       screen at all. Below the strip's own breakpoint the bar keeps a line of its own under it, so
       Export, Import and the name they act on are all in view without a gesture. */
    /* 1400 is where the strip still has room for the tabs, the picker, + New Roadmap and these
       four controls plus the name; narrower than that the row squeezed the tabs into two lines and
       pushed the name off the edge, which is the same fault as hiding them behind a swipe. Below
       it the bar keeps a line of its own, at every size down to a phone. */
    var narrow = false;
    try { narrow = !!(window.matchMedia && window.matchMedia('(max-width: 1400px)').matches); } catch (e) { narrow = false; }
    if (narrow) {
      bar.classList.remove('in-tabs');
      bar.classList.remove('after-plans');
      bar.removeAttribute('role');
      if (bar.parentNode !== strip.parentNode || bar.previousSibling !== strip) {
        strip.parentNode.insertBefore(bar, strip.nextSibling);
      }
      return true;
    }
    bar.classList.add('in-tabs');
    bar.setAttribute('role', 'presentation');
    var plans = document.getElementById('hyt-rm-plans');
    if (plans && plans.parentNode === strip) {
      /* the chips keep the free space to their left, so this sits immediately to their right
         rather than splitting the row's slack with them */
      bar.classList.add('after-plans');
      if (bar.parentNode !== strip || bar.previousSibling !== plans) strip.insertBefore(bar, plans.nextSibling);
      return true;
    }
    bar.classList.remove('after-plans');
    if (bar.parentNode !== strip) strip.appendChild(bar);
    return false;
  }

  function wirePlanFile() {
    var bar = document.getElementById('hyt-rm-file');
    paintFileName();
    document.addEventListener('hyt:roadmap-change', paintFileName);
    window.addEventListener('resize', function () { placePlanFileBar(); });
    /* The chips module may build its container after this one boots, so the placement is retried
       until the container is there and this group is sitting after it. The observer disconnects
       the moment it is, so nothing watches the strip for the life of the page. */
    if (!placePlanFileBar() && window.MutationObserver) {
      var strip = document.querySelector('.hyt-rm-tabs');
      if (strip) {
        var watcher = new window.MutationObserver(function () {
          if (placePlanFileBar()) watcher.disconnect();
        });
        watcher.observe(strip, { childList: true });
      }
    }
    var exportBtn = document.getElementById('hyt-rm-export');
    if (exportBtn) exportBtn.addEventListener('click', exportPlanFile);
    /* New project from this plan: the arrangement is handed to the naming form, and the form's
       Create puts it into the new project. One place begins a project, and this only fills it. */
    var copyBtn = document.getElementById('hyt-rm-copy');
    if (copyBtn) copyBtn.addEventListener('click', function () {
      if (!state.ids.length) { announce('This plan has no boxes yet, so there is nothing to copy.'); return; }
      window.HYT_COPY_PLAN = planForFile();
      var S = window.HYT_ROADMAP_SURFACE;
      if (S && typeof S.openProjectForm === 'function') S.openProjectForm();
      announce('Name the new project: this plan is copied into it, and this one stays as it is.');
    });
    var importBtn = document.getElementById('hyt-rm-import');
    var input = document.getElementById('hyt-rm-import-file');
    if (importBtn && input) {
      importBtn.addEventListener('click', function () { input.value = ''; input.click(); });
      input.addEventListener('change', function () {
        var file = input.files && input.files[0];
        if (file) importPlanFile(file);
      });
    }
    if (!bar) return;
    bar.addEventListener('dragover', function (e) {
      if (!hasPlanFile(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      bar.classList.add('dropping');
    });
    bar.addEventListener('dragleave', function () { bar.classList.remove('dropping'); });
    bar.addEventListener('drop', function (e) {
      if (!hasPlanFile(e)) return;
      e.preventDefault();
      bar.classList.remove('dropping');
      var file = e.dataTransfer.files[0];
      if (file) importPlanFile(file);
    });
    /* a plan file dropped on the canvas lands here too: the canvas is where the plan is, and a
       person who drags a plan file onto it means this */
    var host = document.getElementById('hyt-graph');
    if (host) host.addEventListener('drop', function (e) {
      if (!hasPlanFile(e)) return;
      e.preventDefault();
      var file = e.dataTransfer.files[0];
      if (file) importPlanFile(file);
    });
  }

  function wireToolbar() {
    wireTools();
    wireJoin();
    wirePlanFile();
    wireSettings();
    Array.prototype.forEach.call(document.querySelectorAll('[data-layout]'), function (b) {
      b.addEventListener('click', function () {
        var next = b.getAttribute('data-layout');
        if (next === state.layout) return;
        /* Every armed drawing mode is put down when the board changes shape. A tool left lit
           across the switch reads as a mode that is on when it no longer acts on what the new
           layout draws - the toolbar looked stuck, and the next press on a box did nothing
           because the armed tool took it. One place, so no mode can be forgotten here. */
        setDrawNote(false);
        setShapeTool('');
        setTextTool(false);
        setErase(false);
        setCut(false);
        var carried = 0, lines = 0;
        if (next === 'canvas' && orderedBoard()) {
          /* the arrangement and its connections come across, as one undoable change */
          pushUndo();
          carried = adoptOrderedPositions();
          lines = connectInReadingOrder();
        }
        state.layout = next;
        withMove(function () { save(); render(); });
        if (next === 'canvas') {
          fitView();
          if (carried) {
            announce('Free canvas: ' + carried + (carried === 1 ? ' card kept its place' : ' cards kept their places')
              + (lines ? ', and ' + lines + (lines === 1 ? ' connection was drawn' : ' connections were drawn') + ' between them.' : '.')
              + ' Drag a box to move it.');
          } else {
            announce('Free canvas. Drag a box to move it, drag its dot onto another box to draw an arrow.');
          }
        }
        else announce(next === 'layers' ? 'Layers: the plan drawn as its path.'
          : (next === 'chain' ? 'Horizontal chain: the same tree, read left to right.' : 'Free canvas.'));
      });
    });
    var zin = document.getElementById('hyt-zoom-in');
    if (zin) zin.addEventListener('click', function () { zoomAt(1.2); });
    var zout = document.getElementById('hyt-zoom-out');
    if (zout) zout.addEventListener('click', function () { zoomAt(1 / 1.2); });
    var zfit = document.getElementById('hyt-zoom-fit');
    if (zfit) zfit.addEventListener('click', function () { fitView(); announce('Zoomed to fit every box.'); });
    var tidy = document.getElementById('hyt-tidy');
    if (tidy) tidy.addEventListener('click', tidyLayout);
    var addNoteBtn = document.getElementById('hyt-add-note');
    if (addNoteBtn) addNoteBtn.addEventListener('click', function () {
      setDrawNote(false);
      if (!el.cv) { ensureCanvas(document.getElementById('hyt-graph')); if (full) sizeFullCanvas(); else sizeCanvas(); }
      addNote();
    });
    var drawNoteBtn = document.getElementById('hyt-draw-note');
    if (drawNoteBtn) drawNoteBtn.addEventListener('click', function () {
      setDrawNote(!drawNoteArmed);
      render();
      announce(drawNoteArmed ? 'Drag on empty canvas to draw a note, or click to drop a standard note.' : 'Draw note canceled.');
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !drawNoteArmed) return;
      setDrawNote(false);
      render();
      announce('Draw note canceled.');
      e.preventDefault(); e.stopPropagation();
    }, true);
    var reset = document.getElementById('hyt-reset-layout');
    if (reset) reset.addEventListener('click', resetLayout);

    syncHistory();
    installTooltips();

    document.addEventListener('keydown', function (e) {
      var tag = (e.target && e.target.tagName) || '';
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return;
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); redo(); return; }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y')) { e.preventDefault(); redo(); return; }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); undo(); }
      if (e.key === 'Escape' && connectFrom) cancelConnect();
    });

    /* a close is not an edit: anything the person changed saved when they changed it, and this
       handler only has to keep the derived positions of the last draw. It pushed a plan on every
       page leave, which is the same "a load is a change" mistake in the other direction. */
    window.addEventListener('beforeunload', function () { save({ localOnly: true, derived: true }); });

    /* A resize re-measures the canvas and keeps the scale and offset the person is looking at.
       It used to re-fit here, which is the same defect as the one on load: the number changed
       under a plan somebody had already arranged, and a box they had just placed came back
       somewhere else. Fit is offered by the Fit button, where it is asked for. */
    var resizeTimer = null;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        /* The ordered views are laid out for the width they are drawn at, and that width is the
           window's: a page resized - a phone turned, a window dragged narrow - kept the height it
           was drawn at, and the cards that moved down in the new layout fell outside the board's
           box where no scroll could reach them. Measured on a fifteen-box plan: 1484px tall at
           1280, and after a resize to 375 the board still reported 917 while its last card ended
           at 4603. The ordered view is re-laid out here rather than merely re-measured, and the
           canvas-view sizing below is what used to run last and put the old height back. */
        if (ordered()) {
          var w = Math.round(window.innerWidth);
          if (w && Math.abs(w - orderedWidth) > 1) { render(); return; }
        }
        sizeCanvas(); applyView();
      }, 220);
    });
  }

  function fetchCatalog() {
    /* The catalogue the store already holds, when it holds one: the fast path this branch was
       written for. It asked for `getCatalogue`, a method the store has never had - the accessor is
       `getAllCourses`, and `catalogueLoaded` says whether it is filled yet - so the branch was
       never once taken and every load fetched the file again over a copy the page already had.
       `catalogueLoaded` is checked first because an empty array is not a catalogue: before the
       store has read one, `getAllCourses` answers [] and the file is the right answer. */
    if (window.HYT_CATALOG &&
        typeof window.HYT_CATALOG.getAllCourses === 'function' &&
        typeof window.HYT_CATALOG.catalogueLoaded === 'function' &&
        window.HYT_CATALOG.catalogueLoaded()) {
      try {
        var direct = window.HYT_CATALOG.getAllCourses();
        if (Array.isArray(direct) && direct.length) return Promise.resolve(direct);
      } catch (e) { /* fall through to the file */ }
    }
    const catalogueFetch = window.HYT_FETCH_JSON
      ? window.HYT_FETCH_JSON(HYT_DATA_BASE + 'courses-catalog.json')
      : window.fetch(HYT_DATA_BASE + 'courses-catalog.json').then(function (r) { return r.json(); });
    return catalogueFetch.then(function (data) {
      return Array.isArray(data) ? data : (data.courses || []);
    });
  }

  /* The API's own track list: the names the account's courses are filed under. Read only when the
     catalogue file gave the menu nothing, so a stack that serves the catalogue keeps one source. */
  function fetchApiTracks() {
    if (apiTracksAsked) return Promise.resolve(API_TRACKS);
    apiTracksAsked = true;
    var base = apiBase();
    if (!base || !window.fetch) return Promise.resolve(null);
    return window.fetch(base + '/tracks', { headers: apiHeaders(), credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (body) {
        var rows = (body && Array.isArray(body.tracks)) ? body.tracks : [];
        var names = [];
        rows.forEach(function (row) {
          var t = String((row && row.track) || '').trim();
          if (t && t !== 'undefined' && t !== 'null' && names.indexOf(t) < 0) names.push(t);
        });
        API_TRACKS = names.sort();
        return API_TRACKS;
      })
      .catch(function () { API_TRACKS = API_TRACKS || []; return API_TRACKS; });
  }

  function fetchLadders() {
    return window.fetch(HYT_DATA_BASE + 'track-ladders.json')
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  /* the fresh graph is a vertical chain: each box sits under the one before it,
     spaced by its real height so the arrow between them stays in the gap */
  function isStepId(id) { return String(id).indexOf('step:') === 0; }

  /* The numeral a box carries is its own. It is handed out once, when the box joins the plan,
     and kept in state.nums from then on, so dragging a box, moving it with the arrow keys, or
     changing which box it hangs under changes where it sits and nothing else. A number read off
     a box's place in the arrangement rewrites itself the moment anything moves, which is the
     same defect as a save whose id was rebuilt from something that moves: a value that should be
     stable, recomputed from something that is not. Place is still readable - the ladder is drawn
     in order - it is just not what the number means. */
  function numOf(id) {
    var n = Number(state.nums[id]);
    return n > 0 && isFinite(n) ? n : 0;
  }

  /* a plan saved before numbers were kept gets them once, in the order it is arranged now, and
     keeps them from then on; a box that comes back keeps the number it left with */
  function ensureNums() {
    var changed = false;
    state.ids.forEach(function (id) {
      var c = itemFor(id);
      if (!c || !c.step || numOf(id)) return;
      state.seq = Math.max(state.seq, 0) + 1;
      state.nums[id] = state.seq;
      changed = true;
    });
    return changed;
  }

  function nodeLabel(c) {
    if (c.ach) {
      return c.title + ', achievement, ' + (c.proof === 'checked'
        ? 'checked at the issuer' : 'certificate on file, not checked');
    }
    if (!c.step) return c.title + ', ' + (c.provider || 'no provider') + (c.own ? ', your own box' : '');
    var n = numOf(c.id);
    return c.title + (n ? ', step ' + n : '') + (c.provider ? ', ' + c.provider : '') +
      ', ' + c.count + ' matching courses';
  }

  function stepIds() {
    return state.ids.filter(function (x) { var c = itemFor(x); return c && c.step; });
  }

  /* Where a card is let go is where it stays.
     This used to snap a dropped step back into the ladder - it took the slot nearest where it was
     released and every box it passed moved up or down one - so a person who dragged a card to
     open space around it watched it slide back to the column. The plan is the person's
     arrangement, not ours: the drop is the position, it is saved as the position, and the space
     around it survives a reload. The ladder order is untouched, so the numbers and the chain are
     what they were; only where the card sits changed. Nothing is nudged off a card it was put on
     top of either - if two cards overlap, that is a placement the person made and can undo by
     dragging one of them. */
  function settleDrop(id) {
    var c = itemFor(id);
    if (!c) return;
    var p = state.pos[id];
    if (!p) return;
    p.x = Math.round(p.x);
    p.y = Math.round(p.y);
    placeNode(nodeEls[id], id);
    var node = nodeEls[id];
    if (node) node.setAttribute('aria-label', nodeLabel(c));
    syncEdges();
    save();
  }

  /* A box keeps the scale it was placed at. When the canvas is narrower than the plan, a box
     dropped near an edge is only partly on screen, and the old answer was to shrink the whole
     canvas afterwards - which moved the box away from the pointer that had just placed it. This
     moves the view the smallest amount that brings the box fully inside instead, so the scale a
     person chose survives the drop and the box they placed is the box they see. */
  function keepNodeInView(id) {
    if (!el.cv) return false;
    var node = nodeEls[id];
    var p = posFor(id);
    if (!node || !p) return false;
    var rect = el.cv.getBoundingClientRect();
    var w = node.offsetWidth || NODE_W;
    var h = node.offsetHeight || 0;
    var pad = 12;
    var left = state.view.x + p.x * state.view.k;
    var top = state.view.y + p.y * state.view.k;
    var dx = 0;
    var dy = 0;
    if (left < pad) dx = pad - left;
    else if (left + w > rect.width - pad) dx = rect.width - pad - (left + w);
    if (top < pad) dy = pad - top;
    else if (top + h > rect.height - pad) dy = rect.height - pad - (top + h);
    if (!dx && !dy) return false;
    state.view.x = Math.round(state.view.x + dx);
    state.view.y = Math.round(state.view.y + dy);
    applyView();
    return true;
  }

  /* Positions are derived: the page placed the boxes, the person did not. Boot and a track
     switch call this to draw a ladder nobody arranged, so they ask for a local-only save - the
     version that pushed on every fresh load is the write that made a reload of the dashboard
     look like an edit. */
  function stackChain(opts) {
    var y = 36, x = 36;
    items().filter(function (c) { return !c.ach; }).forEach(function (c) {
      state.pos[c.id] = { x: x, y: y };
      y += measure(c.id).h + 36;
    });
    items().filter(function (c) { return !c.ach; }).forEach(function (c) { placeNode(nodeEls[c.id], c.id); });
    syncEdges();
    save({ localOnly: opts && opts.localOnly ? true : false, derived: true });
  }

  /* the canvas takes the height that is left in the window, so a seeded graph
     can be fitted whole without the page scrolling to see it */
  function sizeCanvas() {
    if (!el.cv) return;
    syncNodeW();
    var top = el.cv.getBoundingClientRect().top + window.scrollY;
    var avail = window.innerHeight - top - 16;
    // desktop: a seeded ladder must render at 1:1, not fitted down to fit a short box
    var minH = window.innerWidth <= 720 ? 380 : 780;
    el.cv.style.height = Math.round(Math.max(minH, Math.min(840, avail))) + 'px';
  }

  function freshView() {
    if (window.innerWidth <= 720) { phoneView(); return; }
    fitView({ minK: 0.55 });
  }

  /* a phone scrolls down its plan at full size rather than shrinking it into an unreadable
     thumbnail, so the canvas grows to hold the boxes. This is not a change of scale: it is used
     both when a phone opens a plan with no view of its own and when it opens one whose scale the
     person already chose, which must not be re-fitted. */
  function growCanvasForContent() {
    if (!el.cv) return;
    var b = bounds();
    var rect = el.cv.getBoundingClientRect();
    var need = Math.round(b.h + 56);
    if (need > rect.height) el.cv.style.height = Math.min(1200, need) + 'px';
  }

  /* Whatever the view arithmetic decided, the cards are where they are: this reads their own
     rectangles against the board's and pulls the view back until nothing hangs over an edge. It is
     measured rather than derived because the derived numbers were right about the width and wrong
     about where the content starts - on a phone that panned a single box 28px right, and its title
     ran off the board mid-word (board 343 wide, box's right edge 387). */
  function keepCardsOnBoard() {
    if (!el.cv || state.layout !== 'canvas') return;
    var rect = el.cv.getBoundingClientRect();
    var cards = Array.prototype.slice.call(document.querySelectorAll('.hyt-cnode'));
    if (!cards.length) return;
    var maxRight = -Infinity, minLeft = Infinity;
    cards.forEach(function (c) {
      var r = c.getBoundingClientRect();
      maxRight = Math.max(maxRight, r.right);
      minLeft = Math.min(minLeft, r.left);
    });
    var span = maxRight - minLeft;
    if (!isFinite(span) || span > rect.width - 16) return;
    var shift = 0;
    if (maxRight > rect.right - 8) shift = (rect.right - 8) - maxRight;
    else if (minLeft < rect.left + 8) shift = (rect.left + 8) - minLeft;
    if (!shift) return;
    state.view.x += Math.round(shift);
    applyView();
  }

  // a phone shows the ladder at full size and scrolls down it rather than shrinking
  // five boxes into an unreadable thumbnail
  function phoneView() {
    if (!el.cv) return;
    var b = bounds();
    growCanvasForContent();
    var rect = el.cv.getBoundingClientRect();
    state.view.k = 1;
    state.view.x = Math.round((rect.width - b.w) / 2 - b.x);
    state.view.y = Math.round(28 - b.y);
    applyView();
    keepCardsOnBoard();
    /* a phone's opening view is derived the same way a fit is: the page positioned the canvas,
       the person did not, so it is kept on this device and not pushed. It was the one derived
       write that still pushed, and a plain dashboard visit wrote the plan back for it. */
    save({ localOnly: true, derived: true });
  }

  /* a box that just opened its course list covers whatever sat under it: move
     those boxes down by the growth so nothing is hidden */
  function pushDownAfter(grownId, oldH) {
    var grown = rectOfId(grownId);
    var delta = grown.h - oldH;
    if (delta <= 0) return false;
    var oldBottom = grown.y + oldH;
    var moved = false;
    items().forEach(function (c) {
      if (c.id === grownId) return;
      var r = rectOfId(c.id);
      if (r.y >= oldBottom - 6 && r.x < grown.x + grown.w && r.x + r.w > grown.x) {
        state.pos[c.id] = { x: r.x, y: r.y + delta + 24 };
        moved = true;
      }
    });
    return moved;
  }

  function boot() {
    readAchievements();
    /* the achievements card is a section of the same page, so a record added there must reach
       this canvas without a reload */
    window.addEventListener('hyt:achievements-changed', function () {
      var before = ACH.length;
      readAchievements();
      if (ACH.length !== before) { nodeHtmlCache = {}; render(); }
    });
    wireToolbar();
    /* The track menu's own source is asked first and on its own: the catalogue is tens of megabytes
       and arrives over many pages, and a menu that waits for it is empty for half a minute on a
       stack that serves the courses from its API. /tracks answers in one call, so the menu fills
       from it as soon as it lands and the catalogue's tracks merge in when they do. */
    /* The menu and the search box are wired here, before the catalogue, because they no longer need
       it: /tracks fills the menu and /courses answers the search. They used to be wired inside the
       promise that waits for the catalogue preload, so on a stack that pages it in the menu was
       drawn and did nothing when a track was chosen, and the search box was dead, for half a minute. */
    wireTrackMenu();
    wireSearch();
    wireClear();
    /* The own-box form, the full-screen control and its layer list are the page's own, not the
       catalogue's: they were wired inside the promise that waits for the catalogue preload, so on a
       stack that pages it in, "Add your first box" opened a form whose LAYER select had no options
       at all and whose Add box did nothing. Wired here, they work from the first paint. */
    wireOwn();
    wireFull();
    /* the join row's three selects too: From and To change what Means can say, and their listeners
       were also behind the catalogue, so the Means list stayed on "Pick two boxes" while an arrow
       went out with no relation at all. */
    wireJoin();
    ownLayerOptions();
    fetchApiTracks().then(function () {
      relabelTrackOptions();
      syncTrackSelect();
      render();
    });
    Promise.all([fetchCatalog(), fetchLadders()]).then(function (res) {
      CATALOG = res[0] || [];
      CATALOG_INDEX = indexCatalogue(CATALOG);
      LADDERS = res[1] || null;
      layerCountCache = {};
      /* The chooser's options were built before the ladders arrived, so each one fell back to the
         catalogue's own label and the same track read "Cloud DevOps" in the menu and "DevOps and
         Cloud" in the figure above it - two names for one track on one screen. The options are now
         relabelled in place, from the same function the figure uses, once the ladders are here.
         Done on the elements themselves rather than by rebuilding the list: the list is rebuilt by
         the render below, and a relabel that ran first would be overwritten by it. */
      relabelTrackOptions();
      /* the catalogue gave the menu no tracks: ask the API for the account's own list, then draw
         the menu again with it */
      /* the catalogue's own tracks join whatever /tracks already gave the menu */
      relabelTrackOptions();
      syncTrackSelect();
      var remembered = rememberedTrack();
      /* A link may name the track it wants: the first-run flow hands its plan over as
         roadmap.html?track=<a value the catalogue stores>, so the plan the student just chose is
         the one the canvas opens instead of whatever this browser looked at last. A value the
         catalogue does not hold is ignored rather than trusted - the same rule the track menu
         applies - and the page falls back to the track it remembered. */
      var asked = '';
      try { asked = String(new URLSearchParams(window.location.search).get('track') || '').trim(); } catch (e) { asked = ''; }
      /* A link may name a course track the catalogue carries, or the family id a stored plan can
         be under - the first-run flow hands over whichever the plan it just made was written
         under, and a family id used to be ignored as unknown, so ?track=data-ai opened the empty
         canvas instead of the plan. */
      var askedIsATrack = !!asked && (CATALOG.some(function (c) { return String((c && c.track) || '').trim() === asked; })
        || !!ladderForTrack(asked));
      /* What the page opens on: the track the address names, the one this browser remembers for
         this account, or nothing at all. The catalogue's first track used to be the fallback, so a
         plain load opened with a track selected that nobody had chosen and drew that family's
         ladder under it. Nothing chosen is a state the page can hold: the control says so and the
         canvas says so, and a track appears when the person picks one. */
      /* The account's own answer is the last thing that may name a track, and it comes after the
         remembered value on purpose: a student who deliberately switched to another track and
         reloaded gets the one they were looking at, and a fresh browser has nothing remembered, so
         the account's answer is what it opens on. A track the catalogue does not carry falls
         through to the empty state rather than being trusted. */
      var accountTrack = accountOnboardingTrack();
      var accountIsATrack = !!accountTrack && CATALOG.some(function (c) { return String((c && c.track) || '').trim() === accountTrack; });
      var track = (askedIsATrack ? asked : '') || state.track || remembered || (accountIsATrack ? accountTrack : '') || '';
      /* named in the address, or the account's own onboarding answer: both are the person's
         choice, and both may seed the ladder the way a pick from the menu does */
      var trackWasChosen = askedIsATrack || (accountIsATrack && track === accountTrack);
      var record = track ? readJson(storeKey(track)) : null;
      var hadRecord = !!record;
      var hadView = !!(record && record.view && isFinite(record.view.k));
      /* the gate: closed from the moment the page starts drawing, so the write that leaves during
         the load cannot go without what the load is about to put on the board */
      opening = true;
      load(track);
      state.track = track;
      if (track) rememberTrack(track);
      /* Same rule as the track change above: a plan with no record opens on the canvas, because the
         owner asked that creating one show no track, no list and no layers by itself. */
      /* The authored ladder is written into a plan only for a track the person chose, and only
         while the plan holds nothing of theirs. This is where a brand-new account used to be
         handed somebody else's work: the page picked a track for it and seeded that track's
         ladder, so a student who had chosen nothing opened on five boxes he never placed, on a
         track he never picked, and the record said the plan was his.

         A track the person did choose still seeds, because the first-run flow promises it: the
         onboarding result says "your roadmap opens on <track> with these N steps" and hands the
         page roadmap.html?track=<track>, and a track picked from the menu seeds through
         switchTrack below. Named in the address, or picked from the menu, is a choice; the
         catalogue's first track on a plain load is not. The ladder itself is still offered - the
         rail lists its steps and "Add step" puts one on the canvas. */
      var holdsNothing = !state.ids.length
        && !Object.keys(state.custom || {}).length
        && !Object.keys(state.notes || {}).length
        && !state.cards.length
        && !Object.keys(state.done || {}).length;
      /* the ladder is offered on the band, not seeded: see changeTrack */
      renderRail();
      syncTrackSelect();
      render();
      /* A link that names a track is about to put that ladder on the board, and the write must
         carry it: the gate closes here and opens again just before the one write this path makes. */
      opening = !!(askedIsATrack && holdsNothing && ladderForTrack(track));
      if (trackWasChosen && holdsNothing && ladderForTrack(track)) {
        /* A link that names a track is the first-run flow handing over the plan it just built: the
           offer on that page says "your roadmap opens on <track> with these N steps", so the steps
           are put on and saved. A new account used to land here on an empty canvas with a button
           offering what the page had already promised, and a person who did not press it had no
           roadmap at all. A track picked in the menu is a different thing - it offers, because the
           person may want a clean canvas - and keeps the arrange-only path. */
        if (askedIsATrack) {
          /* the ladder goes on when the account has been asked: see the plan read below */
          linkSeedTrack = track;
          freshView();
        } else {
          stackChain({ localOnly: true });
          freshView();
        }
      }
      else if (!hadRecord) fitView();
      /* A stored view is the person's own: the scale and the offset they left the canvas at, or
         the ones a drop panned to. This line used to read `else ensureVisibleView();`, which
         re-fitted on every load and looked harmless because it only differs when something was
         stored - a plan left at 100% came back at the 62% floor as soon as its content was wider
         than the canvas, so the box a person had just placed was drawn up and to the left of the
         point they dropped it on. Fit belongs to a canvas with no view of its own yet, and to the
         Fit button. If you are tempted to fit here, that is this bug again. */
      /* WHAT FIT MEANS HERE, so the next lane does not have to guess: fitView scales the plan's
         content box to the canvas (never above 1, so a two-box plan is not blown up to fill a
         laptop) and centres it. It is not "recentre at whatever scale you had". A view recorded on
         another screen is re-fitted once by that definition and the new width is written back. */
      else if (hadView && viewWidthMoved()) {
        /* A scale and offset recorded on a phone are not a desktop view: applying them unchanged
           left a 1440 page showing a stamp in the corner with controls a few pixels wide. The
           person's view is kept when the canvas is the width it was recorded at, and fitted when
           the surface has changed underneath it. */
        fitView();
      }
      else if (hadView) {
        /* the scale is the person's; a phone still gets a canvas tall enough to hold the boxes at
           that scale, which is how a phone plan is meant to be read */
        if (window.innerWidth <= 720) growCanvasForContent();
        applyView();
      }
      else ensureVisibleView();
      /* The marker says this is the ladder the page drew, and it is taken at the end of the
         opening. A box the person added while the page was opening is on the board by then, so the
         marker adopted their work as the page's own: measured, a box added with no pause between the
         press and the typing was marked as the seed, the gate flush saw an untouched seed and wrote
         nothing, and the plan stayed in the browser while the page said local. A plan the person
         touched while it was opening is theirs and is never marked. */
      if (!hadRecord && !changedWhileOpening) markSeed();
      /* the page has finished opening. The one path that had something to write opened the gate
         just before its own save; anything a person changed while it was closed is written now. */
      /* THE FLUSH WAITS FOR THE PLAN READ WHEN THE BOARD HOLDS NOTHING. Measured on the orphan
         test: with the ladder deferred, the board was empty at this point and this flush wrote the
         empty plan over the reader's row - ids 0 at t=1965, before the read had answered, and the
         reader's box was gone. A page that has not been told what the account holds cannot write
         over it. settleGate opens the gate when the answer says the account holds nothing. */
      deferredGate = !!(hasToken() && !state.ids.length && !Object.keys(state.custom || {}).length
        && !(state.cards && state.cards.length) && !Object.keys(state.notes || {}).length);
      if (!deferredGate) openGate();
      /* A link may name the project it wants: the Projects tab opens a plan with
         roadmap.html?project=<id>. Read here, after the canvas has drawn what this browser had,
         so the project replaces that instead of being overwritten by it. A project the account
         does not hold leaves the page on its own plan and says so. */
      var askedProject = '';
      try { askedProject = String(new URLSearchParams(window.location.search).get('project') || '').trim(); } catch (e) { askedProject = ''; }
      /* A PAGE THAT KNOWS WHICH PLAN IT IS ON OPENS THAT PLAN, NOT "WHATEVER THIS TRACK HOLDS".
         The page reads a plan back by the track it is on, so a row written with an empty track
         while the page shows another one cannot be found again - measured: the account held the
         named plan with its box, the reload asked about the track, the answer was null, and the
         reader saw an empty canvas over a plan that exists. The id is the plan's identity and the
         track is a property of the plan; when this browser holds the id, it asks by id through the
         same path a ?project= link uses, and the track stops deciding what can be read. */
      if (!askedProject && state.projectId) askedProject = String(state.projectId);
      if (askedProject) {
        setTimeout(function () {
          openProject(askedProject, { from: 'boot-asked' }).then(function (opened) {
            if (!opened) announce('That project could not be opened just now.');
          });
        }, 0);
      }
      /* Boot's own fit and opening view are derived writes by the same definition as the layout's:
         the page positioned the canvas, the person did not. Marking them saved here is what keeps a
         load from writing while a pan, which happens after this line, still does. */
      lastSavedSnap = planSnapshot();
      if (!(window.HYT_LOGO_FILES && window.HYT_LOGO_FILES.ready)) {
        setTimeout(function () { nodeHtmlCache = {}; render(); }, 700);
      }
      wireSearch();
      /* A query typed before the catalogue landed drew nothing: the search ran against the empty
         list it had at that moment, and nothing ran again when the courses arrived. The field is
         asked for its answer once more, now that there is something to answer with. */
      var askedQ = document.getElementById('hyt-rm-q');
      if (askedQ && String(askedQ.value || '').trim()) {
        try { askedQ.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) { /* old browser */ }
      }
      wireDrop();
      wireOwn();
      wireFull();
      paintSaveState();
      wireTrackMenu();
      /* Clear is wired on the document, not on the element. This boot runs before the surface has
         mounted, so getElementById here answered null and the button sat on the page doing nothing
         at all - visibly there, no word when pressed, which is US986. A delegated listener cannot
         miss the element however late the surface brings it. */
      wireClear();
      /* A browser that has never opened this account has no track to ask about, and apiGet()
         answers about a named track only - it skips when there is none, because asking the API
         about "" is a 400. The block below could not tell that skip from a read that failed, so a
         signed-in student on a device with no remembered track got "unread": no request on the
         wire, no error, and an empty canvas over a plan the account was holding. A skipped read
         for a track nobody chose is not a failure - there is no plan here to read - so it answers
         ok with nothing, and the step further down, written for exactly this case, asks the
         account which track holds its newest plan and opens it. */
      var planAskedAt = revisionNow();
      var planRead = state.track ? apiGet() : Promise.resolve({ ok: true, doc: null, skipped: true });
      planRead.then(function (read) {
        lastReadDoc = read && read.doc;
        /* A document the person opened while this read was in flight is the one they are in: the
           read is older news than their press, so it does not adopt over it. */
        if (personPickedProject) { planSource = 'account'; setSaveState('server'); return; }
        var remoteDoc = read && read.doc ? read.doc : null;
        if (!remoteDoc) {
          if (read && read.ok) {
            /* the account holds nothing for this track: the ladder on the canvas is the honest
               empty state for it, and a plan built before signing in can be adopted into it */
            planSource = 'empty';
            if (hasToken() && adoptGuestRoadmap(state.track)) { planSource = 'account'; return; }
            if (linkSeedTrack) {
              var wanted = linkSeedTrack;
              linkSeedTrack = '';
              /* THE LADDER GOES ON ONLY WHEN THE PLAN IS NOT ALREADY THERE. The questions write the
                 plan as a project and the link names the track; seeding here put the same ladder on
                 a second project, which is the duplicate this page was reported for. See
                 soleTrackProject above: exactly one project on this track is this plan, and the page
                 opens it instead of writing another. Anything else - none, or two - seeds as it
                 always did, because a person with two plans decides which one is open. */
              if (hasToken() && state.track) {
                var askedLeave = leaveRevision;
                soleTrackProject(state.track, /** @param {string} already */ function (already) {
                  /* THE PERSON MAY HAVE LEFT WHILE THE ACCOUNT WAS ANSWERING. A leave is newer news
                     than this read, and opening a project over it puts the reader back in the plan
                     they just closed: measured on tests/roadmap-project-files.spec.ts:119, where the
                     leave was pressed, this answer landed ten milliseconds later and the id came
                     back. The same rule the boot read and openProject already apply. */
                  if (askedLeave !== leaveRevision || personPickedProject) return;
                  if (already) { openProject(already, { from: 'boot-track' }); return; }
                  /** @type {any} */
                  var st = state;
                  seedTrack(wanted);
                  st.seeded = null;
                  st.mine = true;
                  if (!String(st.folderName || '').trim()) st.folderName = labelForTrack(wanted);
                  renderRail();
                  render();
                  lastSavedSnap = null;
                  opening = false;
                  save();
                  freshView();
                  planSource = 'account';
                });
                return;
              }
              seedTrack(wanted);
              state.seeded = null;
              state.mine = true;
              if (!String(state.folderName || '').trim()) state.folderName = labelForTrack(wanted);
              renderRail();
              render();
              lastSavedSnap = null;
              opening = false;
              save();
              freshView();
              planSource = 'account';
              return;
            }
          } else {
            /* the read did not answer. The page still draws, but it does not pretend the ladder is
               the account's plan, and it writes nothing: the strip says the plan could not be read
               rather than counting a plan nobody has. */
            planSource = 'unread';
          }
          setSaveState('local'); return;
        }
        /* THE PLAN CAME BACK WITHOUT ITS PROJECT ID, AND THE ACCOUNT HOLDS IT AS A PROJECT. A plan
           read by track is the track's plan, not the row the questions wrote, so the id can arrive
           empty while the project sits on the account; the next save would then write a second copy
           of it. Exactly one project on this track is this plan - see soleTrackProject - and the id
           is taken here, before anything is written, so the write lands on that project. Nothing is
           saved from here: an id is not a change. */
        if (!state.projectId && hasToken() && state.track) {
          var readLeave = leaveRevision;
          soleTrackProject(state.track, /** @param {string} already */ function (already) {
            if (!already || state.projectId || personPickedProject || readLeave !== leaveRevision) return;
            state.projectId = already;
            var nm = String((/** @type {any} */ (state)).folderName || '');
            document.dispatchEvent(new CustomEvent('hyt:roadmap-project', { detail: { projectId: state.projectId, name: nm } }));
            document.dispatchEvent(new CustomEvent('hyt:roadmap-change'));
          });
        }
        var accountEmpty = !(Array.isArray(remoteDoc.ids) && remoteDoc.ids.length) && !(Array.isArray(remoteDoc.cards) && remoteDoc.cards.length);
        if (accountEmpty && hasToken() && adoptGuestRoadmap(state.track)) { planSource = 'account'; return; }
        /* Work this browser made while the account could not be reached: it is on this device and
           nowhere else, and without this it would live and die there. A load still writes nothing
           when the two plans hold the same content - that is what keeps 0 PUTs on a load - and a
           plan this browser saved more recently than the account's copy pushes instead of being
           overwritten by it. If another device has written since, its copy is newer and wins. */
        /* Positions are derived - the layout writes them on every draw - so the comparison is the
           content a person authored: which boxes, what they say, what is done, what is joined. */
        var contentOf = function (v) { return JSON.stringify([v.ids, v.notes, v.custom, v.done, v.edges, v.cardText, v.cards]); };
        var incomingDoc = adopt(remoteDoc, blank());
        /* A ladder this page drew is not a plan, and it never wins over one. It used to: the row's
           updated_at is a DATETIME string, Number() read it as NaN, so the account's copy always
           looked older than the browser's and this branch pushed the ladder instead of adopting
           the plan. On a fresh browser that left the ladder on the canvas (and in the strip); on a
           second visit, where the seed marker had been dropped by adopt(), it wrote the ladder
           over the student's own boxes. */
        var localIsSeed = isUntouchedSeed();
        /* A load is not a change, and a page that reads a plan must never write one: it can only
           ever write something it did not read. This branch used to push "the browser's copy is
           newer" - and on a reload the browser's copy was the ladder boot had just saved, stamped
           with Date.now() a moment earlier, so one refresh of the dashboard sent
           PUT /roadmap {"custom":{}} over the student's own boxes. The copy this device holds is
           kept on the canvas and in this browser; the next real edit is what pushes it, and
           nothing here writes.
           The rule, in one sentence: a plan with fewer boxes than the row must never win on a newer
           timestamp, because time is not evidence of intent - the stamp can move on a save that
           pushed nothing, while a smaller custom can only mean this plan knows less than the
           account does. A load therefore keeps the account's copy, and only an edit pushes. */
        if (!localIsSeed && contentOf(incomingDoc) !== contentOf(state)
            && (Number(state.updatedAt) || 0) > rowStampMs(remoteDoc)) {
          state.proofMedia = pictureMap(remoteDoc, state.ids);
          render();
          planSource = 'browser'; setSaveState('local'); return;
        }
        /* A load is not a change. This branch used to push the local plan back whenever it looked
           newer than the server's, and because boot's own save() stamps a fresh updatedAt the local
           copy always looked newer: one write per view, on every load, and the shape that makes two
           devices look like they are fighting over one document. `<=` to `<` was not enough - the
           timestamp moves during boot - so the load now never writes. A real change pushes when it
           happens; the cost of removing this is that an edit made with the server unreachable stays
           local until the next change, which is stated in the patch body. */
        var readBeforeId = String(state.projectId || '');
        var incoming = adopt(remoteDoc, blank());
        rememberRecordedWidth(incoming);
        incoming.track = state.track || incoming.track;
        /* the row this plan is: a save from this page lands on it, not on whatever is newest */
        incoming.projectId = read.projectId ? String(read.projectId) : '';
        noteAdopt('boot-track', incoming.projectId, readBeforeId);
        if (!incoming.folderName && read.name) incoming.folderName = String(read.name).slice(0, 80);
        /* THE PERSON WROTE WHILE THIS WAS OUT. The answer is older news than their work: it is
           dropped and the board keeps what they wrote, and the next change they make pushes it. */
        if (!adoptAnswer(incoming, planAskedAt, 'boot-track')) {
          planSource = 'browser'; setSaveState('local'); return;
        }
        lastSavedSnap = planSnapshot();
        planSource = 'account';
        /* THE GATE OPENS HERE, WHERE THE ACCOUNT'S PLAN IS ACTUALLY ON THE BOARD.
         * The boot flush was held because the board was empty and the read had not answered yet -
         * measured on the orphan test: with the flush let through, the empty board was written over
         * the reader's row (ids 0 at t=1965) and their box was gone. The answer has now been
         * adopted, so there is nothing left to wait for and nothing owed to write: the seed the
         * ?track= link asked for is not this plan and is dropped with the held push. Every later
         * save - including "Remove it" on the undrawn notice - goes out from here. */
        opening = false;
        heldPush = false;
        deferredGate = false;
        render();
        /* a plan adopted from the account carries a view recorded on some other screen: the same
           width check the local path uses applies here, or a 375-recorded scale lands at 1440 */
        if (viewWidthMoved()) fitView();
        setSaveState('server');
      }).then(function () {
        /* Nothing stored in this browser: the account may still hold a plan, on a track this
           browser has never been on. Ask which track was saved last and open it, so a fresh device
           shows the plan instead of an empty canvas on the catalogue's first track. The switch
           adopts the account's payload directly rather than going through changeTrack(), whose
           save() would write this browser's empty default track back over the account. */
        /* Ask which track was saved last only when the read above found nothing for this track.
           It used to ask whenever the browser had no record, so a fresh dashboard fetched the plan
           twice and discarded the second answer: the seed already had boxes, so the switch it was
           fetched for never happened. */
        if (hadRecord || !hasToken() || planSource !== 'empty') return null;
        /* The second read of a load - "which track was saved last" - adopts a plan of its own and
           sets its projectId with it. A document the person opened while it was on the wire is the
           one they are in: this read is older news than their press, so it stops here. This is the
           writer that could put the page back on another roadmap a moment after the press. */
        if (personPickedProject) return null;
        var latestAskedAt = revisionNow();
        return apiGet(true).then(function (read) {
          var latest = read && read.doc ? read.doc : null;
          /* empty is an answer, not a plan: draw nothing extra and leave the page as it opened */
          /* UNDECIDED, AND DELIBERATELY SO: whether leaving a plan survives a reload. This read
             adopts the account's newest plan for the track whenever the page opens, so pressing
             "Leave this plan" clears the canvas and the next visit draws the plan again - the row
             is still on the account, because the leave never deletes it. That is not a bug to fix
             in passing: it is a product question about what a plan is, and three answers are
             plausible - leaving is per-visit and the plan comes back by design; leaving persists as
             a preference and the page opens empty until a roadmap is picked; or leaving is only
             ever local and the account row is untouched. The owner has not chosen between them, so
             nothing here guesses. The in-flight case is fixed in saveProject's answer, which no
             longer re-opens a plan the person left while the write was out. */
          if (!latest || latest.empty === true || !latest.roadmap) return;
          /* A plan with no track is still a plan. The create form writes one that way when a
             person builds before picking a track, and this gate used to require a track: the
             newest plan on the account was fetched, dropped, and the page opened empty over it -
             the boxes were saved and the person could not see them on their next device. A
             trackless row with nothing in it has nothing to show, so it is left alone. */
          if (!latest.track && !(Array.isArray(latest.roadmap.ids) && latest.roadmap.ids.length) && !(Array.isArray(latest.roadmap.cards) && latest.roadmap.cards.length)) return;
          if (latest.track && latest.track === state.track && (state.ids.length || state.cards.length)) return;
          /* A stored plan always draws. This gate used to require the stored track to be a course
             track the catalogue carries, and on anything else it announced "which the catalog no
             longer lists" and drew nothing - which told a student that the plan their account
             holds, and the profile card still counts, was not theirs to see. A family id is a
             track this page can open now (ladderForTrack resolves it), and a key that resolves to
             nothing at all is still the student's own plan: it is adopted and drawn as it was
             saved, and the sentence names what is missing - the step ladder - and points at the
             track menu, instead of saying the plan is not in the catalogue. */
          var known = !latest.track || CATALOG.some(function (c) { return c && c.track === latest.track; }) || !!ladderForTrack(latest.track);
          if (!known) {
            announce('Your saved plan is open here, as it was saved. Its track is "' + labelForTrack(latest.track) + '", which this page has no step ladder for, so no steps are listed. Pick a track from the menu to see one.');
          }
          var latestBeforeId = String(state.projectId || '');
          var incoming = adopt(latest.roadmap, blank());
          rememberRecordedWidth(incoming);
          incoming.track = latest.track;
          incoming.projectId = latest.projectId ? String(latest.projectId) : '';
          noteAdopt('boot-latest', incoming.projectId, latestBeforeId);
          if (!incoming.folderName && latest.name) incoming.folderName = String(latest.name).slice(0, 80);
          if (!adoptAnswer(incoming, latestAskedAt, 'boot-latest')) return;
          rememberTrack(latest.track);
          if (viewWidthMoved()) fitView();
          renderRail();
          syncTrackSelect();
          render();
          if (latest.roadmap.view && isFinite(latest.roadmap.view.k)) applyView();
          /* opening a plan is a read, not a press: the ladder the page lays out here is derived,
             so it is kept on this device and not written back to the account on a plain visit */
          else if (ladderForTrack(latest.track)) { stackChain({ localOnly: true }); freshView(); }
          else fitView();
          /* the boot laid out the plan it just adopted: derived, so it cannot outrank a press */
          save({ localOnly: true, derived: true });
          planSource = 'account';
          setSaveState('server');
      }).then(function () { settleGate(lastReadDoc); });
      });
    }).catch(function () {
      /* Reading the account's projects failed. That is not the same as the catalogue failing, and
         the board must not be replaced for it: a brand new account has no projects to read, and it
         was landing on a page that said the catalogue could not be loaded. When the catalogue is
         here the board draws its own empty state and the failure is said in the status line. */
      var catalogOk = (typeof CATALOG !== 'undefined') && CATALOG && CATALOG.length;
      if (catalogOk) {
        announce('Your saved projects could not be read just now, so this is a fresh board.');
        render();
        return;
      }
      var host = document.getElementById('hyt-graph');
      /* its own class, and a block inside the board rather than a floating one: the sentence about
         an empty board is positioned above the one control, and this message borrowed its class and
         landed across the join row - a message that covers the controls is worse than none */
      if (host) host.innerHTML = '<div class="hyt-graph-fail"><p>The catalog could not be loaded, so the roadmap cannot draw. Open the page from the site root, not the file system.</p></div>';
    });
  }

  window.HYT_ROADMAP = {
    get state() { return state; },
    /* read-only: what adopted or opened a project id, when window.__HYT_ADOPT_LOG asked for it */
    adoptLog: function () { return (window.__HYT_ADOPT_LOG && window.__HYT_ADOPT_LOG_ENTRIES) || []; },
    openLog: function () { var w = /** @type {any} */ (window); return (w.__HYT_ADOPT_LOG && w.__HYT_OPEN_LOG_ENTRIES) || []; },
    /* read-only: whether the board holds nothing at all - the one answer the page, the tools row
       and the figures all ask */
    boardEmpty: boardEmpty,
    /* read-only: the fingerprint save() compares, so a spec can hold it to the plan's own fields
       instead of to a list beside them */
    planFingerprint: planSnapshot,
    items: items,
    toggleDone: toggleDone,
    progress: progress,
    doneList: doneList,
    layers: function () { return layerModel(); },
    layerOf: layerOf,
    focusOwnLayer: focusOwnLayer,
    /* clicking a box is a view of the board, and a test has to be able to ask for it without
       hunting for the pixel a card's link does not cover */
    focus: setFocus,
    texts: function () { return state.texts || []; },
    /* the folder name is the plan's own field, set through save() like any other change */
    setFolderName: setFolderName,
    folderName: function () { return state.folderName || ''; },
    /* projects: which one this plan is, what a new one still needs, and the three calls the
       Projects bar makes - start a draft, save it, open a saved one */
    projectId: projectId,
    projectName: projectName,
    missing: missingChecks,
    /* the blocks rail draws from the plan's own list, so the surface asks it to draw when the
       panel opens rather than keeping a second copy of that list */
    renderRail: renderRail,
    startProject: startProject,
    namePlan: namePlan,
    saveProject: saveProject,
    /* the track's authored ladder onto the board, by the rule the questions page writes a new
       account's plan with: the way in on the roadmap page uses it to give a student with no plan
       the roadmap the product would have given them, instead of a blank board */
    seedTrack: seedTrack,
    openProject: openProject,
    clearProject: clearProject,
    /* the plan chips switch plans with the same path the track menu uses */
    openTrack: changeTrack,
    focused: function () { return focusId; },
    layerComplete: layerComplete,
    family: familyLabel,
    /* the words a stored track value is shown under, so a figure beside the canvas cannot print a
       slug where the canvas prints the name: a plan stored under the family id "data-ai" reads
       "Data Science and AI" here and "Data AI" from the label registry alone */
    trackLabel: function (v) { return labelForTrack(v); },
    coverage: ladderCoverage,
    /* read-only: the kinds of line a pair of boxes can carry, so a test can hold the Join row
       to the data instead of to a hard-coded list */
    relationsFor: relationsFor,
    render: render,
    /* where the plan on the canvas came from, so a page that prints figures about it can say
       when it is printing figures about a ladder nobody saved */
    source: function () { return planSource; },
    /* Where the plan really is, as the write path last decided it: 'server' once the account has
       answered, 'local' when a write did not land, 'pending' while one is on its way. The figures
       above the canvas read this rather than counting boxes, because a name or a track that never
       reached the account is a difference a box-shaped test cannot see. */
    saveState: function () { return remote; },
    save: save,
    undo: undo,
    resetLayout: resetLayout,
    fitView: fitView,
    /* the view a roadmap opens at. Exported because a surface mounted inside a section that is
       hidden at boot has nothing to measure, and has to take its opening view once it does. */
    freshView: freshView,
    addEdge: addEdge,
    removeEdge: removeEdge,
    /* the router, for a surface that has its own rectangles: the map draws the plan at its own
       positions and must not run an arrow through a box either */
    routeBetween: routeBetween,
    add: add,
    /* The map edits the same plan this canvas draws. Moving a box on the map writes the position
       he dragged it to, which is the field My plan reads, so the two views cannot drift apart. */
    moveBox: moveBox,
    removeBox: removeBox,
    /* the two canvas tools that act once, in the words the bar uses, so a page or a test can hold
       the bar's buttons to the same functions they press */
    connectNumbered: connectInNumberOrder,
    renumber: renumberInOrder,
    /* the plan as a file, and a file back onto the plan: the two ends the page's Plan file bar
       calls, exported so a test can drive the same functions the buttons do */
    exportFile: exportPlanFile,
    copyIntoNewProject: copyIntoNewProject,
    importText: importPlanText,
    planForFile: planForFile
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
