/* HuntYourTrack · a roadmap plan as one file.

   The plan a student builds is one JSON object: the boxes in order (`ids`), where each one sits
   (`pos`), what each one says (`notes`, `cardText`), the boxes they wrote themselves (`custom`),
   the notes they drew (`cards`), the arrows between boxes (`edges`), the numbers the boxes carry
   (`nums`, `seq`), which boxes are done (`done`), which layer a searched-for course was put in
   (`placed`), the bands (`layers`), the layout, and the view the canvas was left at. That is the
   shape frontend/js/roadmap-graph.js writes to this browser and PUTs to /roadmap, and a file
   carries that shape and nothing else: one plan shape for the file, the account and the canvas,
   so the three cannot drift apart.

   What a file adds around the plan is one envelope:

     { "format": "hyt_roadmap", "version": 2, "plan": { ...the plan... } }

   `format` says what the file is. `version` is the version of the plan shape this page stores
   under - roadmap-graph.js keeps its records under `hyt_roadmap_v2` - so there is one version
   for the format rather than a second scheme invented beside it. A reader that meets a version
   above the one it knows says so and imports nothing, rather than guessing at fields it has
   never seen.

   Nothing about the account travels in a file. The envelope names a format and a plan, and the
   plan is built field by field from the canvas state, so a field added to the state later is
   never exported by accident: the file is handed to another person, and what it carries has to
   be the arrangement, not the account.

   The other direction is untrusted input. read() checks the envelope, the size, the depth and
   every collection a plan can hold, and answers with plain sentences instead of a half-loaded
   plan. It knows nothing about the catalogue - the page that calls it decides which ids it can
   draw - so a file from another catalogue is read here and explained there. */
(function () {
  'use strict';

  var FORMAT = 'hyt_roadmap';
  var VERSION = 2;

  /* The API's own limits, borrowed rather than re-chosen: a plan over 64 KB or nested deeper than
     8 levels is refused when it is saved to the account (backend/routes/roadmap.api.routes.js and
     backend/lib/json-depth.js), so a file that holds one is refused on the way in instead of
     loading onto a canvas that could never save it. */
  var MAX_PLAN_BYTES = 64 * 1024;
  var MAX_DEPTH = 8;
  var MAX_FILE_BYTES = 2 * 1024 * 1024;
  var MAX_TRACK = 120;
  var MAX_ERRORS = 5;

  /* The field sizes the canvas keeps, copied from adopt() in roadmap-graph.js for the same reason
     the depth limit is copied from the API: a value past these is not stored as written, so a file
     carrying one would come back changed, and the import says so instead of loading it shorter. */
  var LIMITS = {
    label: 90, text: 600, url: 500, blurb: 600, proof: 500, note: 2000, rel: 80,
    cards: 60, layers: 24, cardW: [180, 900], cardH: [100, 700], k: [0.35, 2.2]
  };

  var LAYOUTS = ['canvas', 'layers', 'chain', 'tree'];

  function isObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function isString(v) { return typeof v === 'string'; }
  function isFiniteNumber(v) { return typeof v === 'number' && isFinite(v); }
  function isWhole(v) { return isFiniteNumber(v) && Math.round(v) === v; }
  function within(v, range) { return isFiniteNumber(v) && v >= range[0] && v <= range[1]; }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function keys(v) { return isObject(v) ? Object.keys(v) : []; }

  function bytesOf(text) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(String(text)).length;
    return Buffer.byteLength(String(text), 'utf8');
  }

  /* Iterative, like the API's own check: a depth test that recursed would run out of stack on
     exactly the files it exists to refuse. */
  function depthOf(value) {
    if (value === null || typeof value !== 'object') return 0;
    var deepest = 0;
    var stack = [[value, 1]];
    while (stack.length) {
      var entry = stack.pop();
      var node = entry[0];
      var depth = entry[1];
      if (node === null || typeof node !== 'object') continue;
      if (depth > deepest) deepest = depth;
      var children = Array.isArray(node) ? node : Object.values(node);
      for (var i = 0; i < children.length; i += 1) stack.push([children[i], depth + 1]);
    }
    return deepest;
  }

  /* The file one plan is written to. Two-space JSON, because a person may open it: the arrangement
     is the content, and a file somebody can read is a file they can check before handing it over. */
  function build(plan) {
    return JSON.stringify({ format: FORMAT, version: VERSION, plan: plan }, null, 2) + '\n';
  }

  /* What the download is called: the track it belongs to and the day it was written, so two plans
     exported a week apart are two files and neither is called "roadmap (3).json". */
  function fileName(track, when) {
    var d = (when instanceof Date) ? when : new Date();
    var pad = function (n) { return String(n).padStart(2, '0'); };
    var slug = String(track || '').trim().toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    return 'hyt-roadmap' + (slug ? '-' + slug : '') + '-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.json';
  }

  function bad(errors) { return { ok: false, errors: errors, plan: null, unknown: [] }; }

  /* ── the plan's own collections ─────────────────────────────────────────────
     Every check below is a value that adopt() would otherwise change or drop in silence. The
     sentence names the field the way the page names it, so a person reading it knows which part
     of their file to look at. */
  function checkPlan(plan, errors) {
    /* every problem is counted; the first few are printed, and the rest are summed up in one line
       rather than listing two hundred versions of the same mistake */
    var total = 0;
    var add = function (msg) { total += 1; if (errors.length < MAX_ERRORS) errors.push(msg); };

    if (!isString(plan.track) || plan.track.length > MAX_TRACK) {
      add('The plan\'s track must be a name of at most ' + MAX_TRACK + ' characters.');
    }
    if (plan.layout !== undefined && LAYOUTS.indexOf(plan.layout) < 0) {
      add('The plan\'s layout is "' + String(plan.layout) + '"; a plan is laid out as ' + LAYOUTS.join(', ') + '.');
    }

    /* the boxes, in the order the plan draws them */
    if (!Array.isArray(plan.ids)) {
      add('The plan has no list of boxes ("ids").');
      plan.ids = [];
    } else {
      var seen = {};
      plan.ids.forEach(function (id, at) {
        if (!isString(id) || !id) { add('Box ' + (at + 1) + ' in the plan is not a name.'); return; }
        if (seen[id]) { add('The plan lists the box "' + id + '" twice.'); return; }
        seen[id] = true;
      });
    }

    var ids = plan.ids;

    if (plan.pos !== undefined) {
      if (!isObject(plan.pos)) add('The plan\'s positions ("pos") must be one object, a place per box.');
      else keys(plan.pos).forEach(function (id) {
        var p = plan.pos[id];
        if (!isObject(p) || !isFiniteNumber(p.x) || !isFiniteNumber(p.y)) add('The place given for "' + id + '" is not a point on the canvas.');
      });
    }

    if (plan.notes !== undefined) {
      if (!isObject(plan.notes)) add('The plan\'s written notes ("notes") must be one object.');
      else keys(plan.notes).forEach(function (id) {
        if (!isString(plan.notes[id])) add('The note on "' + id + '" is not text.');
      });
    }

    if (plan.cardText !== undefined) {
      if (!isObject(plan.cardText)) add('The plan\'s card text ("cardText") must be one object.');
      else keys(plan.cardText).forEach(function (id) {
        var t = plan.cardText[id];
        if (!isObject(t) || !isString(t.title) || !t.title.trim()) { add('The card text for "' + id + '" has no title.'); return; }
        if (t.title.length > LIMITS.label) add('The card title for "' + id + '" is longer than ' + LIMITS.label + ' characters.');
        if (t.blurb !== undefined && (!isString(t.blurb) || t.blurb.length > LIMITS.blurb)) {
          add('The card text for "' + id + '" is longer than ' + LIMITS.blurb + ' characters.');
        }
      });
    }

    if (plan.custom !== undefined) {
      if (!isObject(plan.custom)) add('The plan\'s own boxes ("custom") must be one object.');
      else keys(plan.custom).forEach(function (id) {
        var c = plan.custom[id];
        if (!isObject(c) || !isString(c.label) || !c.label.trim()) { add('The own box "' + id + '" has no title.'); return; }
        if (c.label.length > LIMITS.label) add('The title of own box "' + id + '" is longer than ' + LIMITS.label + ' characters.');
        if (c.text !== undefined && (!isString(c.text) || c.text.length > LIMITS.text)) {
          add('The text of own box "' + id + '" is longer than ' + LIMITS.text + ' characters.');
        }
        if (c.url !== undefined && (!isString(c.url) || c.url.length > LIMITS.url)) {
          add('The link on own box "' + id + '" is longer than ' + LIMITS.url + ' characters.');
        }
        if (!within(c.layer === undefined ? 1 : c.layer, [1, LIMITS.layers])) {
          add('Own box "' + id + '" is in layer ' + String(c.layer) + '; a plan has layers 1 to ' + LIMITS.layers + '.');
        }
      });
    }

    if (plan.done !== undefined) {
      if (!isObject(plan.done)) add('The plan\'s done records ("done") must be one object.');
      else keys(plan.done).forEach(function (id) {
        var d = plan.done[id];
        if (!isObject(d)) { add('The done record for "' + id + '" is not a record.'); return; }
        if (!isString(d.at) || !/^\d{4}-\d{2}-\d{2}$/.test(d.at)) add('The done record for "' + id + '" has no day (YYYY-MM-DD).');
        if (d.proof !== undefined && (!isString(d.proof) || d.proof.length > LIMITS.proof)) {
          add('The proof on "' + id + '" is longer than ' + LIMITS.proof + ' characters.');
        }
      });
    }

    if (plan.placed !== undefined) {
      if (!isObject(plan.placed)) add('The plan\'s placed layers ("placed") must be one object.');
      else keys(plan.placed).forEach(function (id) {
        if (!within(plan.placed[id], [1, LIMITS.layers])) add('"' + id + '" is placed in layer ' + String(plan.placed[id]) + '; a plan has layers 1 to ' + LIMITS.layers + '.');
      });
    }

    if (plan.nums !== undefined) {
      if (!isObject(plan.nums)) add('The plan\'s numbers ("nums") must be one object.');
      else keys(plan.nums).forEach(function (id) {
        if (!isWhole(plan.nums[id]) || plan.nums[id] <= 0) add('The number on "' + id + '" is not a whole number above zero.');
      });
    }
    if (plan.seq !== undefined && (!isWhole(plan.seq) || plan.seq < 0)) add('The plan\'s last number ("seq") is not a whole number.');
    if (plan.showNums !== undefined && typeof plan.showNums !== 'boolean') add('"showNums" is not true or false.');
    if (plan.layers !== undefined && !within(plan.layers, [1, LIMITS.layers])) {
      add('The plan has ' + String(plan.layers) + ' layers; a plan has 1 to ' + LIMITS.layers + '.');
    }
    if (plan.updatedAt !== undefined && (!isFiniteNumber(plan.updatedAt) || plan.updatedAt < 0)) add('The plan\'s saved stamp ("updatedAt") is not a time.');

    if (plan.cards !== undefined) {
      if (!Array.isArray(plan.cards)) add('The plan\'s drawn notes ("cards") must be one list.');
      else if (plan.cards.length > LIMITS.cards) add('The plan holds ' + plan.cards.length + ' drawn notes; a plan holds at most ' + LIMITS.cards + '.');
      else plan.cards.forEach(function (n, at) {
        if (!isObject(n) || !isString(n.id) || !n.id) { add('Drawn note ' + (at + 1) + ' has no name.'); return; }
        if (!isFiniteNumber(n.x) || !isFiniteNumber(n.y)) add('Drawn note "' + n.id + '" is not placed on the canvas.');
        if (!within(n.w, LIMITS.cardW) || !within(n.h, LIMITS.cardH)) {
          add('Drawn note "' + n.id + '" is ' + String(n.w) + ' by ' + String(n.h) + '; the canvas draws notes from '
            + LIMITS.cardW[0] + ' to ' + LIMITS.cardW[1] + ' wide and ' + LIMITS.cardH[0] + ' to ' + LIMITS.cardH[1] + ' tall.');
        }
        if (n.text !== undefined && (!isString(n.text) || n.text.length > LIMITS.card)) {
          add('Drawn note "' + n.id + '" is longer than ' + LIMITS.card + ' characters.');
        }
      });
    }

    if (plan.edges !== undefined) {
      if (!Array.isArray(plan.edges)) add('The plan\'s arrows ("edges") must be one list.');
      else {
        var joined = {};
        plan.edges.forEach(function (e, at) {
          if (!isObject(e) || !isString(e.from) || !isString(e.to)) { add('Arrow ' + (at + 1) + ' does not name two boxes.'); return; }
          if (ids.indexOf(e.from) < 0) add('An arrow starts at "' + e.from + '", which is not a box on this plan.');
          if (ids.indexOf(e.to) < 0) add('An arrow points at "' + e.to + '", which is not a box on this plan.');
          if (e.from === e.to) add('An arrow joins "' + e.from + '" to itself.');
          var key = e.from + '>' + e.to;
          if (joined[key]) add('The plan draws the arrow "' + e.from + '" to "' + e.to + '" twice.');
          joined[key] = true;
          if (e.rel !== undefined && (!isString(e.rel) || e.rel.length > LIMITS.rel)) {
            add('What the arrow "' + e.from + '" to "' + e.to + '" means is longer than ' + LIMITS.rel + ' characters.');
          }
        });
      }
    }

    if (plan.view !== undefined) {
      if (!isObject(plan.view) || !isFiniteNumber(plan.view.x) || !isFiniteNumber(plan.view.y) || !within(plan.view.k, LIMITS.k)) {
        add('The view the plan was left at ("view") is not a point and a scale the canvas can draw (scale '
          + LIMITS.k[0] + ' to ' + LIMITS.k[1] + ').');
      }
    }

    if (total > MAX_ERRORS) {
      errors.push('And ' + (total - MAX_ERRORS) + ' more problem' + (total - MAX_ERRORS === 1 ? '' : 's') + ' in the same file.');
    }
    return errors;
  }

  /* Read one file into a plan, or say why not. `opts.known` is the caller's answer to "can this
     page draw this box id?" - the catalogue and the ladders live in the page, not here - and ids
     it does not know come back in `unknown` rather than being dropped or guessed at. */
  function read(text, opts) {
    var options = opts || {};
    var raw = text === null || text === undefined ? '' : String(text);

    if (!raw.trim()) return bad(['That file is empty.']);
    if (bytesOf(raw) > MAX_FILE_BYTES) {
      return bad(['That file is ' + Math.round(bytesOf(raw) / (1024 * 1024)) + ' MB. A roadmap file is far smaller than that.']);
    }

    var doc;
    try { doc = JSON.parse(raw); } catch (err) { return bad(['That file is not JSON, so there is no plan in it to read.']); }

    if (!isObject(doc)) {
      return bad(['A roadmap file holds one JSON object. This file holds ' + (Array.isArray(doc) ? 'a list' : 'a ' + typeof doc) + '.']);
    }
    if (doc.format !== FORMAT) {
      return bad(['That is not a HuntYourTrack roadmap file: it does not say "format": "' + FORMAT + '".']);
    }
    if (!isWhole(doc.version)) return bad(['That roadmap file carries no format version, so this page cannot tell what is in it.']);
    if (doc.version > VERSION) {
      return bad(['That file was made by a newer version of the site (format ' + doc.version + '; this page reads format ' + VERSION + '). Nothing was imported.']);
    }
    if (doc.version !== VERSION) {
      return bad(['That file is roadmap format ' + doc.version + '; this page reads format ' + VERSION + '. Nothing was imported.']);
    }
    if (!isObject(doc.plan)) return bad(['That file has no plan in it: "plan" must be one object.']);

    var depth = depthOf(doc.plan);
    if (depth > MAX_DEPTH) {
      return bad(['That plan is nested ' + depth + ' levels deep, and a plan is at most ' + MAX_DEPTH
        + ': the plan, one of its collections, an entry in it, and that entry\'s fields. Nothing below an entry\'s fields is drawn, so a deeper file is not a plan.']);
    }
    var planBytes = bytesOf(JSON.stringify(doc.plan));
    if (planBytes > MAX_PLAN_BYTES) {
      return bad(['That plan is ' + Math.round(planBytes / 1024) + ' KB, and an account saves a plan of at most '
        + (MAX_PLAN_BYTES / 1024) + ' KB. It would load here and could never be saved, so nothing was imported.']);
    }

    var errors = checkPlan(clone(doc.plan), []);
    if (errors.length) return bad(errors);

    var plan = clone(doc.plan);
    var unknown = [];
    if (typeof options.known === 'function') {
      unknown = plan.ids.filter(function (id) { return !options.known(id); });
    }
    return { ok: true, errors: [], plan: plan, unknown: unknown };
  }

  var api = {
    FORMAT: FORMAT,
    VERSION: VERSION,
    MAX_PLAN_BYTES: MAX_PLAN_BYTES,
    MAX_DEPTH: MAX_DEPTH,
    build: build,
    read: read,
    fileName: fileName,
    depthOf: depthOf
  };

  if (typeof window !== 'undefined') window.HYT_ROADMAP_FILE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
