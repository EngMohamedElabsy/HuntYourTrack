/* HuntYourTrack · the first-run flow: the questions a brand-new account is asked, and the plan
   they end on.
 *
 * WHAT THIS IS NOT. It is not the CV builder. The CV builder asks six questions about the
 * document it is about to write; this asks what a student already has and what he wants to be
 * able to do, and it branches on the answer. A student who says he has finished courses is asked
 * which ones, by their real titles, and the plan skips the steps those courses fill. A student
 * who says he has nothing is asked two questions and gets the path from its first step. The
 * number of questions follows the answers: three in the shortest branch, nine in the longest.
 *
 * WHAT IT PRINTS, AND FROM WHERE. Every course, provider, link and count on the plan is a row of
 * frontend/data/courses-catalog.json. The order of the steps is frontend/data/track-ladders.json,
 * the same authored ladder the roadmap draws, read here through the same rule (a layer's title
 * patterns against a course's title), so a step on this page and the same step in the roadmap
 * count the same courses. The skills a question offers are the skills the live postings behind
 * this path ask for, counted from frontend/data/cv-index.json. Nothing here carries a duration, a
 * start date or a level: the catalogue does not have one for a course, so the page prints none.
 *
 * The pure half (everything above `mount`) runs in node with no DOM, which is what
 * tests/onboarding-flow.test.js holds to the data files.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HYT_ONBOARDING_FLOW = api;
}(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  /* Three areas is where the choice stops being a choice and becomes a wish list. */
  var MAX_AREAS = 3;
  /* Three courses a step is what a person can look at without scrolling past the step. The step
     says how many the catalogue actually holds, and the roadmap draws all of them. */
  var PLAN_ROWS_PER_LAYER = 3;
  /* A track with fewer rows than this is not an area to aim at yet: it is a handful of records. */
  var MIN_TRACK_COURSES = 10;
  /* How many rows a "which of these have you finished" list shows before the filter box earns
     its place. */
  var COURSE_CHOICES = 12;
  var SKILL_CHOICES = 12;

  /* `general` is the catalogue's unsorted bucket, not a thing anybody wants to be able to do:
     3,850 rows that no other track claimed. It stays in the catalogue, in the filters and in the
     roadmap's track menu; it is not offered as an answer to "what do you want to be able to do". */
  var NOT_AN_AREA = { general: 1 };

  /* The one module that says what a plan may recommend (frontend/js/roadmap-layers.js). The page
     loads it before this file; node requires it, so the rule under test is the rule the roadmap
     draws with. */
  var LAYERS_API = (typeof module === 'object' && module.exports && typeof require === 'function')
    ? require('./roadmap-layers.js')
    : (typeof window !== 'undefined' ? window.HYT_ROADMAP_LAYERS : null);

  /* ── small helpers ──────────────────────────────────────────────────────── */
  function text(v) { return v === undefined || v === null ? '' : String(v); }
  function lower(v) { return text(v).trim().toLowerCase(); }
  function trim(v) { return text(v).trim(); }
  function esc(v) {
    return text(v).replace(/[&<>"']/g, function (m) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
    });
  }
  function uniq(list) {
    var out = [], seen = {};
    (list || []).forEach(function (v) {
      var s = trim(v);
      if (!s || seen[lower(s)]) return;
      seen[lower(s)] = 1;
      out.push(s);
    });
    return out;
  }
  function fmtN(n) { return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  /* The page passes HYT_LABELS in, so a track is called what every filter on the site calls it,
     and there is one humaniser in the product rather than a second one here (tests/labels.test.js
     holds that). Without the module - node, or a page that did not load labels.js - the value is
     printed as the catalogue stores it, which is honest and never invents a name. */
  function labelOf(value, ctx) {
    var fn = ctx && ctx.label;
    if (typeof fn === 'function') {
      try { var out = fn(value); if (trim(out)) return trim(out); } catch (e) { /* fall through */ }
    }
    return trim(value);
  }
  function facultyLabelOf(value, ctx) {
    var fn = ctx && ctx.facultyLabel;
    if (typeof fn === 'function') {
      try { var out = fn(value); if (trim(out)) return trim(out); } catch (e) { /* fall through */ }
    }
    return labelOf(value, ctx);
  }

  /* The cost of a course is not "is it free": the product already has one rule for it, in
     labels.js, because a Coursera row marked free is free to audit and the certificate is not.
     The plan prints the product's answer where the module is loaded, and only the catalogue's own
     flag where it is not - never the word Free for a row the site itself would call an audit. */
  function costOf(row) {
    var fn = (typeof window !== 'undefined' && window.HYT_LABELS && window.HYT_LABELS.cost) ? window.HYT_LABELS.cost : null;
    if (typeof fn === 'function') {
      try {
        var label = trim(fn({ isFree: row.isFree === true, platform: trim(row.platform) }));
        if (label) return label;
      } catch (e) { /* fall through */ }
    }
    if (row.isFree === true) return 'Free';
    if (row.isFree === false) return 'Paid';
    return '';
  }

  /* ── the catalogue's own tracks ──────────────────────────────────────────
     A track is a value the catalogue stores on a course. The list here is counted from the rows,
     never typed: a track the catalogue stops carrying disappears from the question, and a track
     it starts carrying appears in it. */
  function trackCounts(catalogue) {
    var counts = {};
    (catalogue || []).forEach(function (row) {
      var t = trim(row && row.track);
      if (!t || t === 'undefined' || t === 'null') return;
      counts[t] = (counts[t] || 0) + 1;
    });
    return counts;
  }

  function trackOptions(catalogue, ctx) {
    var counts = trackCounts(catalogue);
    var facultyOf = {};
    (catalogue || []).forEach(function (row) {
      var t = trim(row && row.track);
      if (!t || facultyOf[t]) return;
      facultyOf[t] = trim(row && row.faculty);
    });
    return Object.keys(counts).map(function (t) {
      var L = ladderFor(ctx && ctx.ladders, t);
      return {
        value: t,
        label: labelOf(t, ctx),
        count: counts[t],
        faculty: facultyOf[t] || '',
        facultyLabel: facultyLabelOf(facultyOf[t] || '', ctx),
        hasPath: !!L,
        pathName: L ? text(L.name) : ''
      };
    }).sort(function (a, b) { return b.count - a.count || a.label.localeCompare(b.label); });
  }

  /* The areas question, grouped by the faculty the catalogue already files each track under, so
     the list reads as a set of subjects rather than one alphabetical wall. */
  function areaGroups(catalogue, ctx) {
    var options = trackOptions(catalogue, ctx).filter(function (o) {
      return o.count >= MIN_TRACK_COURSES && !NOT_AN_AREA[lower(o.value)];
    });
    var groups = [], byKey = {};
    options.forEach(function (o) {
      var key = o.faculty || 'other';
      if (!byKey[key]) {
        /* "general" is the faculty value the catalogue files an unclaimed course under, so a
           heading that repeated it would file Engineering and Global Languages under a subject
           called General. They are real tracks with no faculty of their own, and the heading says
           exactly that. */
        var named = o.faculty && lower(o.faculty) !== 'general';
        byKey[key] = { faculty: key, label: named ? o.facultyLabel : 'Other tracks', options: [] };
        groups.push(byKey[key]);
      }
      /* the row carries the catalogue's own count for the track: the question is "what do you
         want to be able to do", and how much there is to learn in each answer is part of it */
      byKey[key].options.push({
        value: o.value,
        label: o.label,
        meta: fmtN(o.count) + (o.count === 1 ? ' course' : ' courses')
      });
    });
    /* the groups that hold the most courses come first, and a group with no name comes last */
    groups.sort(function (a, b) {
      var ac = a.options.reduce(function (n, o) { return n + o.count; }, 0);
      var bc = b.options.reduce(function (n, o) { return n + o.count; }, 0);
      if (a.faculty === 'other') return 1;
      if (b.faculty === 'other') return -1;
      return bc - ac;
    });
    return groups;
  }

  /* ── the authored path ───────────────────────────────────────────────────
     One rule, copied from roadmap-layers.js rather than re-derived: a ladder claims a catalogue
     track value, and one value is claimed by one ladder. */
  function ladderFor(ladders, track) {
    var all = (ladders && Array.isArray(ladders.tracks)) ? ladders.tracks : [];
    var want = trim(track);
    if (!want) return null;
    for (var i = 0; i < all.length; i++) {
      if ((all[i].courseTracks || []).indexOf(want) >= 0) return all[i];
    }
    return null;
  }

  function layersOf(ladders, track) {
    var L = ladderFor(ladders, track);
    if (!L) return [];
    var seen = {};
    return (L.layers || []).filter(function (l) {
      var n = Number(l && l.n);
      if (!isFinite(n) || n <= 0 || seen[n]) return false;
      seen[n] = 1;
      return true;
    }).map(function (l) {
      return {
        n: Number(l.n),
        name: trim(l.name) || ('Step ' + l.n),
        blurb: trim(l.blurb),
        match: l.match || {},
        /* the courses the step puts at its step, in the ladder's own order; a ladder written
           before the steps existed carries none and its pattern decides */
        steps: Array.isArray(l.steps) ? l.steps : [],
        /* the steps side by side in this layer: a node is one thing the layer asks a student to
           do, with the courses that satisfy it */
        nodes: Array.isArray(l.nodes) ? l.nodes : [],
        fork: !!l.fork
      };
    }).sort(function (a, b) { return a.n - b.n; });
  }

  function patternsOf(layer) {
    return (((layer && layer.match) || {}).any || []).map(function (p) {
      try { return new RegExp(p, 'i'); } catch (e) { return null; }
    }).filter(Boolean);
  }

  /* The courses a step holds. The rule lives in roadmap-layers.js and is read here and by the
     roadmap's canvas, so a count on this page is the count on that canvas: an authored ladder
     names its steps by catalogue id, and a ladder written before the steps existed is decided by
     its layer's title pattern. */
  function layerCourses(layer, catalogue) {
    var api = LAYERS_API;
    if (api && typeof api.layerCourses === 'function') return api.layerCourses(layer, catalogue);
    var pats = patternsOf(layer);
    if (!pats.length) return [];
    return (catalogue || []).filter(function (c) {
      var title = text(c && c.title);
      for (var i = 0; i < pats.length; i++) if (pats[i].test(title)) return true;
      return false;
    });
  }

  /* The courses a step shows, in the order the step takes them. An authored ladder put its
     courses in an order for a reason - that order is the path - so it is kept, and the only thing
     that may move is the budget answer: a student who said "free only" sees the free ones first.
     A step with no authored courses falls back to the ranked picks the catalogue can back. */
  function picksFor(layer, shown, ladder, freeOnly) {
    var authored = (layer && Array.isArray(layer.steps) && layer.steps.length) ? shown.slice() : null;
    if (!authored) {
      return rankPicks(shown, PLAN_ROWS_PER_LAYER, (ladder && ladder.courseTracks) || [], { freeFirst: freeOnly }).map(pickOf);
    }
    if (freeOnly) {
      authored.sort(function (a, b) {
        if ((!!b.isFree) !== (!!a.isFree)) return a.isFree ? -1 : 1;
        return 0;
      });
    }
    /* A layer now holds steps (nodes) side by side, and each step holds its own courses. The plan
       shows the steps: one course per step first, so the three rows a student reads are the three
       things the layer asks them to do, and a second course only fills a row when a step has no
       course of its own. Two rows for one step and nothing for the next would show a layer that
       the roadmap does not draw. */
    var nodes = (layer && Array.isArray(layer.nodes)) ? layer.nodes : [];
    if (nodes.length) {
      var byCourseId = {};
      authored.forEach(function (c) { byCourseId[String(c.id)] = c; });
      var rows = [];
      var used = {};
      var seenProvider = {};
      nodes.forEach(function (node) {
        var own = (node && Array.isArray(node.courses) ? node.courses : [])
          .map(function (id) { return byCourseId[String(id)]; })
          .filter(Boolean);
        if (freeOnly) {
          own.sort(function (a, b) { return (a.isFree === b.isFree) ? 0 : (a.isFree ? -1 : 1); });
        }
        var pick = null;
        for (var i = 0; i < own.length; i++) {
          var prov = String(own[i].provider || '').trim().toLowerCase();
          if (!seenProvider[prov]) { pick = own[i]; break; }
        }
        if (!pick) pick = own[0] || null;
        if (!pick) return;
        seenProvider[String(pick.provider || '').trim().toLowerCase()] = 1;
        used[String(pick.id)] = 1;
        rows.push(pick);
      });
      /* no filler rows: a layer of two steps shows two courses, because two is what the layer
         asks for. Padding the third row from another step would print a step twice and hide the
         one that has nothing */
      return rows.slice(0, PLAN_ROWS_PER_LAYER).map(pickOf);
    }
    return authored.slice(0, PLAN_ROWS_PER_LAYER).map(pickOf);
  }

  /* A course the plan may print. The surface is English, so a row the catalogue records in another
     language is not a recommendation this page can make: "Digital Transformation with Google
     Cloud - Hebrew" is a real row and it is not a course to put on an English plan. A row with no
     language recorded is not English either, and it stays out for the same reason - the catalogue
     does not say what it is. */
  function englishOnly(rows) {
    var api = LAYERS_API;
    if (!api || typeof api.planEligible !== 'function') {
      /* the page loads roadmap-layers.js before this file and node requires it, so this line is a
         guard rather than a second rule: with no module the catalogue's own language field is all
         that is left */
      return (rows || []).filter(function (c) { return lower(c && c.language) === 'english'; });
    }
    return (rows || []).filter(api.planEligible);
  }

  /* Which of a step's courses the plan shows. A course has to be one a person can open: a
     provider name and a link, both of which every row in the catalogue carries.

     The order is the catalogue's own evidence and nothing else. 695 rows carry a rating and the
     number of reviews behind it, so a rated row comes before an unrated one and the rated rows are
     ordered by the rating and then by how many reviews stand behind it - the same figure the
     courses board prints. After that: free before paid, then the title. An unrated row is not a
     judgement, it is a row the catalogue has no figure for, and it still fills a step that has too
     few rated courses. Nothing here says a provider is better than another; it orders rows by what
     the file records about them. */
  function rankPicks(rows, limit, preferTracks, opts) {
    var freeFirst = !!(opts && opts.freeFirst);
    /* The site is read in one language, so a course taught in another is not a row a student can
       answer "have you finished this" about without translating the title first. Those rows are
       ranked below the ones in the language of the page rather than dropped: a student who did
       finish a Spanish or Turkish course can still find it through the search field, and the
       catalogue keeps its row. A row with no language is kept with the page's own, because the
       catalogue does not say. */
    var pageLanguageFirst = !!(opts && opts.pageLanguageFirst);
    var usable = (rows || []).filter(function (c) {
      return trim(c && c.provider) && (trim(c.enrollmentUrl) || trim(c.source_url));
    });
    var prefer = {};
    (preferTracks || []).forEach(function (t) { prefer[lower(t)] = 1; });
    function inFamily(c) { return prefer[lower(c && c.track)] ? 1 : 0; }
    /* The page's language is English; a row that states none is kept with it rather than assumed
       foreign. */
    function inPageLanguage(c) { var l = lower(c && c.language); return !l || l === 'english'; }
    function ratingOf(c) { var r = Number(c && c.rating); return isFinite(r) && r > 0 ? r : 0; }
    function reviewsOf(c) { var r = Number(c && c.reviewsCount); return isFinite(r) && r > 0 ? r : 0; }
    usable.sort(function (a, b) {
      /* the catalogue's own track field is the one relevance signal it carries: a course filed
         under this path's family comes before a course that only shares a word with the step's
         pattern ("Corporate responsibility for industrial incidents" is a real row, and it is not
         a reliability course). Nothing is dropped for it - the step still counts every match, and
         a family with too few of its own rows fills the step from the rest. */
      /* "free courses only" is a budget answer, not a filter on what he may see: the step still
         shows the courses it holds, and the free ones come first - before relevance, because a
         paid course is one he has just said he cannot take. */
      if (freeFirst && (!!b.isFree !== !!a.isFree)) return a.isFree ? -1 : 1;
      if (inFamily(b) !== inFamily(a)) return inFamily(b) - inFamily(a);
      if (pageLanguageFirst && inPageLanguage(a) !== inPageLanguage(b)) return inPageLanguage(a) ? -1 : 1;
      var ar = ratingOf(a), br = ratingOf(b);
      if (!!br !== !!ar) return br ? 1 : -1;
      if (br !== ar) return br - ar;
      var av = reviewsOf(a), bv = reviewsOf(b);
      if (bv !== av) return bv - av;
      if (!!b.isFree !== !!a.isFree) return a.isFree ? -1 : 1;
      return text(a.title).localeCompare(text(b.title));
    });
    /* One course per provider first, then the rest in the same order. A step whose three rows
       were all the same provider read as one recommendation repeated three times, and a person
       choosing where to learn needs three places to choose between. The rule is about the shape
       of the list, not about which provider is better: nothing in the catalogue ranks them. */
    var want = limit || PLAN_ROWS_PER_LAYER;
    var out = [], used = {};
    for (var i = 0; i < usable.length && out.length < want; i++) {
      var key = lower(usable[i].provider);
      if (used[key]) continue;
      used[key] = 1;
      out.push(usable[i]);
    }
    for (var j = 0; j < usable.length && out.length < want; j++) {
      if (out.indexOf(usable[j]) >= 0) continue;
      out.push(usable[j]);
    }
    return out;
  }

  /* What a plan row is allowed to carry: the fields the page prints. The catalogue row it came
     from carries more - a description, a level, a duration for some rows - and a row that carried
     all of it would let a later change print an "estimated time" nobody checked. The plan prints
     the title, where it is taught, the link to the provider's own page, whether the catalogue
     records it as free, and the rating the catalogue holds for it when it holds one. */
  function pickOf(row) {
    var rating = Number(row && row.rating);
    var reviews = Number(row && row.reviewsCount);
    return {
      id: trim(row.id),
      title: trim(row.title),
      provider: trim(row.provider),
      platform: trim(row.platform),
      enrollmentUrl: trim(row.enrollmentUrl) || trim(row.source_url),
      isFree: row.isFree === true,
      rating: isFinite(rating) && rating > 0 ? rating : 0,
      reviews: isFinite(reviews) && reviews > 0 ? reviews : 0
    };
  }

  /* ── what the postings behind a path ask for ─────────────────────────────
     The catalogue's skill vocabulary is the one its live postings carry. A posting belongs to a
     path when at least two of its skills are named by the path's own layer patterns, which is the
     same test the steps use on a title; the skills offered in the question are the ones those
     postings ask for most often. A path with too few postings behind it offers the skills the
     catalogue's own skill list carries for it, and says how thin the ground is. */
  function postingsForPath(ladders, track, postings) {
    var layers = layersOf(ladders, track);
    var pats = [];
    layers.forEach(function (l) { pats = pats.concat(patternsOf(l)); });
    if (!pats.length) return { postings: [], skills: [] };
    var matched = [];
    var counts = {};
    (postings || []).forEach(function (p) {
      var hits = (p.skills || []).filter(function (s) {
        for (var i = 0; i < pats.length; i++) if (pats[i].test(text(s))) return true;
        return false;
      });
      if (hits.length < 2) return;
      matched.push(p);
      uniq(hits).forEach(function (s) { counts[s] = (counts[s] || 0) + 1; });
    });
    var skills = Object.keys(counts).map(function (s) { return { skill: s, count: counts[s] }; })
      .sort(function (a, b) { return b.count - a.count || a.skill.localeCompare(b.skill); });
    return { postings: matched, skills: skills };
  }

  /* The skills a finished course carries, from the index the CV reader scores against. The two
     files name a course differently - the catalogue's id is its own, and the index keys a course
     by the title it read - so the join is the title, which is the field both carry and the field
     the index was built from. A course the index does not cover carries no skills, and none are
     guessed for it. */
  function skillsOfCourses(courseIds, ctx) {
    var want = {};
    (courseIds || []).forEach(function (id) { if (trim(id)) want[trim(id)] = 1; });
    var titles = {};
    ((ctx && ctx.catalogue) || []).forEach(function (row) {
      if (want[trim(row && row.id)]) titles[lower(row.title)] = 1;
    });
    var out = [];
    var rows = (ctx && ctx.index && Array.isArray(ctx.index.courses)) ? ctx.index.courses : [];
    rows.forEach(function (c) {
      if (!c || !titles[lower(c.title)]) return;
      (c.skills || []).forEach(function (s) { out.push(s); });
    });
    return uniq(out);
  }

  /* Words the student typed against the catalogue's own skill list: a skill is matched only when
     the whole word is there, so "R" does not match "React" and "C" does not match everything. */
  function skillsFromWords(words, ctx) {
    var hay = ' ' + lower(words).replace(/[^a-z0-9+#.\s-]+/g, ' ').replace(/\s+/g, ' ') + ' ';
    if (hay.trim() === '') return [];
    var vocab = (ctx && Array.isArray(ctx.vocabulary)) ? ctx.vocabulary : [];
    var out = [];
    vocab.forEach(function (skill) {
      var s = lower(skill);
      if (!s || s.length < 2) return;
      var needle = ' ' + s + ' ';
      if (hay.indexOf(needle) >= 0) out.push(skill);
    });
    return uniq(out);
  }

  /* ── the answers ─────────────────────────────────────────────────────────
     What the flow collects. `start` is the one answer every branch reads; the rest are read only
     by the questions that exist because of it. */
  function blankAnswers() {
    return {
      level: '',            /* beginner | intermediate | working, when sign-up asked and he answered */
      name: '',             /* the name at the top of the CV */
      city: '',             /* the place printed beside it */
      phone: '',            /* the number printed beside them, when he gives one */
      birthYear: '',        /* printed as the year he typed, never turned into an age */
      study: '',            /* 1 | 2 | 3 | 4 | pg | none */
      studyWhat: '',        /* what he is studying and where, in his words */
      studyEnd: '',         /* the year he expects to finish, typed */
      start: '',            /* nothing | courses | work | both */
      areas: [],            /* catalogue track values, at most MAX_AREAS */
      areasText: [],         /* fields he typed that the catalogue does not hold, in his words */
      track: '',            /* the one to start with */
      job: '',              /* the posting behind the path he would want to apply for */
      jobText: '',          /* the job he typed when the five postings were none of them his */
      courses: [],          /* catalogue course ids the student says he finished */
      coursesWhen: {},      /* course id -> the year he finished it, typed */
      work: '',             /* internship | part-time | freelance | projects */
      workText: '',         /* what he did, in his words */
      workWhen: '',         /* the year of the work, typed */
      workPlace: '',        /* where the work was, typed */
      skills: [],           /* skill names he says he can use */
      budget: ''            /* free | any */
    };
  }

  function hasCourses(a) { return a.start === 'courses' || a.start === 'both'; }
  function hasWork(a) { return a.start === 'work' || a.start === 'both'; }
  function chosenTrack(a) {
    var areas = Array.isArray(a.areas) ? a.areas : [];
    if (trim(a.track) && areas.indexOf(a.track) >= 0) return trim(a.track);
    return areas.length === 1 ? areas[0] : '';
  }

  /* Every question that applies to these answers, in order. The length of this list is the "of N"
     in the progress line, and it changes when an answer opens a branch.

     Ten at the heaviest, five for a student who has nothing yet. The test every one of them passes
     is the one the owner set: take the question away and the plan, the verdict or the CV changes.
     The first two pages exist because the CV is a document and a document has a header and a
     timeline, and both are made of facts only he can give - a name, a place, a year. Nothing on
     them is worked out on his behalf. */
  function questionsFor(answers, ctx) {
    var a = answers || blankAnswers();
    var qs = [];

    /* The document's own header, asked first and drawn live under the fields. The year of birth is
       printed as the year he typed; it is not turned into an age, because an age needs the day and
       the month to be right and this flow does not ask for them. */
    qs.push({
      id: 'you',
      step: 'fields',
      title: 'The top of your CV',
      fields: [
        { key: 'name', label: 'Your name', placeholder: 'Nour Hany', required: true, complete: 'name' },
        { key: 'city', label: 'The city you are in', placeholder: 'Cairo, Egypt' },
        { key: 'phone', label: 'A number an employer can call', placeholder: '+20 100 000 0000', kind: 'tel' },
        { key: 'birthYear', label: 'The year you were born', placeholder: '2006', kind: 'year' }
      ]
    });

    /* The education line and the one future date on the timeline. Both years are typed: the flow
       never works out a start year or a length of degree from anything else. */
    qs.push({
      id: 'study',
      step: 'study',
      title: 'Where are you in your studies?',
      help: 'This is the education line on the CV. The year you expect to finish is the only date on the timeline that is about the future.',
      options: [
        { value: '1', label: 'First year' },
        { value: '2', label: 'Second year' },
        { value: '3', label: 'Third year' },
        { value: '4', label: 'Fourth year' },
        { value: 'pg', label: 'Postgraduate' },
        { value: 'none', label: 'Not studying right now' }
      ],
      fields: [
        { key: 'studyWhat', label: 'What you are studying, and where', placeholder: 'Computers and Information, Cairo University' },
        { key: 'studyEnd', label: 'Finish year', placeholder: '2028', kind: 'year' }
      ],
      fieldsUnless: 'none'
    });

    qs.push({
      id: 'start',
      step: 'single',
      title: 'What do you already have?',
      options: [
        { value: 'nothing', label: 'Nothing yet', meta: 'Start me at the beginning' },
        { value: 'courses', label: 'Courses I finished', meta: 'I have taken courses and finished them' },
        { value: 'work', label: 'Work or projects', meta: 'A job, an internship, freelance work, my own projects' },
        { value: 'both', label: 'Both', meta: 'Courses and work' }
      ]
    });

    qs.push({
      id: 'areas',
      step: 'multi',
      title: 'What do you want to be able to do?',
      help: 'Pick up to ' + MAX_AREAS + '. Each row is a track the catalogue holds courses in, with the number it holds.',
      max: MAX_AREAS,
      groups: areaGroups(ctx && ctx.catalogue, ctx),
      options: (ctx && ctx.catalogue ? trackOptions(ctx.catalogue, ctx) : []).filter(function (o) {
        return o.count >= MIN_TRACK_COURSES && !NOT_AN_AREA[lower(o.value)];
      }).map(function (o) { return { value: o.value, label: o.label, meta: fmtN(o.count) + ' courses' }; })
    });

    if ((a.areas || []).length > 1) {
      qs.push({
        id: 'track',
        step: 'single',
        title: 'Which one do you want to start with?',
        options: (a.areas || []).map(function (t) {
          var L = ladderFor(ctx && ctx.ladders, t);
          var counts = trackCounts(ctx && ctx.catalogue);
          return {
            value: t,
            label: labelOf(t, ctx),
            meta: L ? (fmtN(counts[t] || 0) + ' courses, with a written path')
                    : (fmtN(counts[t] || 0) + ' courses, no written path yet')
          };
        })
      });
    }

    var track = chosenTrack(a);

    /* The postings behind this path are real rows of the index the CV reader scores against, so
       the question offers the jobs this track actually leads to and nothing else. What it changes:
       the skills question offers that posting's skills first, and the verdict names what that job
       asks for that he has not claimed. */
    if (track) {
      var behind = postingsBehind(ctx, track);
      if (behind.length) {
        qs.push({
          id: 'job',
          step: 'single',
          title: 'Which of these would you want to apply for?',
          help: 'Real postings the catalogue holds behind this path, with the company that posted them. Pick one and the plan leans towards what it asks for.',
          optional: true,
          skipCost: 'the plan leans towards nothing in particular',
          options: behind
        });
      }
    }

    if (hasCourses(a) && track) {
      var rows = (ctx && ctx.catalogue ? ctx.catalogue : []).filter(function (c) { return lower(c.track) === lower(track); });
      var shownRows = rankPicks(rows, rows.length, null, { pageLanguageFirst: true }).slice(0, COURSE_CHOICES);
      var rated = shownRows.filter(function (r) { return Number(r.rating) > 0; }).length;
      qs.push({
        id: 'courses',
        step: 'multi',
        title: 'Which of these have you finished?',
        /* the sentence says how the twelve were chosen: the catalogue's own rating where it holds
           one, and plainly "the first twelve" where it holds none. It never calls them the best. */
        help: rows.length > COURSE_CHOICES
          ? (rated > 1
            ? 'The ' + COURSE_CHOICES + ' the catalogue rates highest of the ' + fmtN(rows.length) + ' courses it holds in ' + labelOf(track, ctx) + ', the ones in the language of this page first. Search for one that is not here.'
            : 'Twelve of the ' + fmtN(rows.length) + ' courses the catalogue holds in ' + labelOf(track, ctx) + '. Search for one that is not here.')
          : 'The catalogue holds ' + fmtN(rows.length) + ' courses in ' + labelOf(track, ctx) + '.',
        optional: true,
        skipCost: 'Your plan starts at the first step.',
        filter: true,
        options: rankPicks(rows, rows.length, null, { pageLanguageFirst: true }).slice(0, COURSE_CHOICES).map(function (c) {
          return { value: trim(c.id), label: trim(c.title), meta: trim(c.provider) };
        }),
        pool: rows.map(function (c) { return { value: trim(c.id), label: trim(c.title), meta: trim(c.provider) }; })
      });
    }

    /* The years he finished them. A course with no year prints with no date, which is the honest
       row; the alternative was a year worked out from the catalogue's own duration, and a
       provider's stated length is not a date this page can promise. */
    if (hasCourses(a) && (a.courses || []).length) {
      qs.push({
        id: 'courses-when',
        step: 'years',
        title: 'When did you finish them?',
        help: 'One year each. Leave a year empty and that course prints with no date rather than a guessed one.',
        optional: true,
        skipCost: 'those courses print with no date'
      });
    }

    /* One page, because the kind of work, what he did and when are one thought: two pages of it
       read as a form. The sentence is the only part the skills are read from, so the cost of
       leaving it empty is stated on the page rather than behind a Skip button. */
    if (hasWork(a)) {
      qs.push({
        id: 'work',
        step: 'work',
        title: 'The work you did',
        help: 'What it was, what you did, and when. The sentence is matched against the catalogue\'s own skill list; nothing is added that you did not write, and leaving it empty means no skills are read from your work.',
        options: [
          { value: 'internship', label: 'An internship' },
          { value: 'part-time', label: 'A part-time job' },
          { value: 'freelance', label: 'Freelance or client work' },
          { value: 'projects', label: 'My own projects' }
        ],
        fields: [
          { key: 'workText', label: 'What you did', placeholder: 'I built the checkout page for a small shop and kept its orders in a spreadsheet', multiline: true },
          { key: 'workWhen', label: 'The year', placeholder: '2026', kind: 'year' },
          { key: 'workPlace', label: 'Where it was', placeholder: 'Cairo' }
        ]
      });
    }

    if (hasCourses(a) || hasWork(a)) {
      qs.push({
        id: 'skills',
        step: 'multi',
        title: 'Which of these can you already use?',
        help: 'The skills the live postings behind this path ask for, counted from the catalogue.',
        optional: true,
        skipCost: 'Your plan starts at the first step.',
        options: [],
        allowAdd: true
      });
    }

    /* No typed door on this one, deliberately: the two answers are exhaustive - every course the
       catalogue holds is either free or it is not - so a field here could not change the plan, and
       a question that cannot change anything is the padding the owner ruled out. */
    qs.push({
      id: 'budget',
      step: 'single',
      title: 'Can you pay for a course?',
      options: [
        { value: 'free', label: 'Free courses only', meta: 'The plan shows only courses the catalogue records as free' },
        { value: 'any', label: 'Paid is fine', meta: 'The plan shows the best-known course in each step, free or paid' }
      ]
    });

    return qs;
  }

  /* The question the page is on: the first one in the list that is not answered yet. An optional
     question counts as answered once the person has passed it, which the page records in
     `answers.seen` so that going Back does not re-ask what was skipped. */
  function nextQuestion(answers, ctx) {
    var a = answers || blankAnswers();
    var seen = a.seen || {};
    var qs = questionsFor(a, ctx);
    for (var i = 0; i < qs.length; i++) {
      var q = qs[i];
      /* A student who came back to change an answer walks the flow with their answers already in
         hand, so "already answered" is not a reason to pass the question over: it is the reason to
         show it with that answer chosen. `revisit` is set by mount when the page is opened to
         edit; the sign-up hand-off leaves it off, where a question answered at sign-up is passed
         rather than shown and then stepped through. */
      if (seen[q.id] || (!a.revisit && isAnswered(q, a))) continue;
      return { question: q, index: i, total: qs.length };
    }
    return { question: null, index: qs.length, total: qs.length };
  }

  function isAnswered(q, a) {
    switch (q.id) {
      case 'you': return !!trim(a.name);
      case 'study': return !!trim(a.study);
      case 'start': return !!trim(a.start);
      case 'areas': return (a.areas || []).length > 0 || (a.areasText || []).length > 0;
      case 'track': return !!chosenTrack(a) && (a.areas || []).length > 1;
      case 'job': return !!trim(a.job) || !!trim(a.jobText);
      case 'courses': return (a.courses || []).length > 0;
      case 'courses-when': return Object.keys(a.coursesWhen || {}).length > 0;
      case 'work': return !!trim(a.work);
      case 'skills': return (a.skills || []).length > 0;
      case 'budget': return !!trim(a.budget);
      default: return false;
    }
  }

  /* ── the plan ────────────────────────────────────────────────────────────
     One path, from the step the student has not covered yet to the last one the ladder names. A
     step is covered by a course he finished that the step's own pattern matches, or by a skill he
     said he can use that the step's pattern names. Both are the same test the steps use on a
     title, so "covered" is checkable against the catalogue rather than a judgement about him. */
  function planFor(answers, ctx) {
    var a = answers || blankAnswers();
    var catalogue = (ctx && ctx.catalogue) || [];
    var ladders = ctx && ctx.ladders;
    var track = chosenTrack(a) || (a.areas || [])[0] || '';
    var freeOnly = a.budget === 'free';
    var doneIds = {};
    (a.courses || []).forEach(function (id) { doneIds[trim(id)] = 1; });
    var skills = uniq(a.skills || []);
    var layerList = layersOf(ladders, track);
    var L = ladderFor(ladders, track);

    var plan = {
      track: track,
      trackLabel: labelOf(track, ctx),
      authored: !!L,
      family: L ? { id: trim(L.id), name: trim(L.name), tagline: trim(L.tagline) } : null,
      note: (ladders && ladders.meta && trim(ladders.meta.note)) || '',
      layers: [],
      startLayer: 0,
      coveredLayers: [],
      skills: skills,
      budget: a.budget,
      postings: [],
      trackCourses: 0
    };

    plan.trackCourses = catalogue.filter(function (c) { return lower(c.track) === lower(track); }).length;

    if (!L) {
      /* No authored path for this track. The honest answer is the courses the catalogue holds in
         it, in the catalogue's own order, and a sentence saying nobody has written the path yet. */
      var own = rankPicks(englishOnly(catalogue.filter(function (c) { return lower(c.track) === lower(track); })), 8, [track], { freeFirst: freeOnly }).map(pickOf);
      plan.layers = own.length ? [{
        n: 1,
        name: plan.trackLabel,
        blurb: '',
        total: plan.trackCourses,
        picks: own,
        covered: false,
        coveredBy: []
      }] : [];
      plan.startLayer = own.length ? 1 : 0;
      return plan;
    }

    var pats = [];
    layerList.forEach(function (l) { pats = pats.concat(patternsOf(l)); });
    plan.postings = postingsForPath(ladders, track, ctx && ctx.postings).postings.slice(0, 5).map(function (p) {
      return { title: trim(p.title), company: trim(p.company), url: trim(p.applyUrl) };
    });

    layerList.forEach(function (l) {
      /* all: every course the step's pattern matches, which is the count the roadmap's canvas
         draws. shown: the ones this English surface may recommend. He can still have finished any
         of them, so "behind you" is decided against all. */
      var all = layerCourses(l, catalogue);
      var shown = englishOnly(all);
      var byCourse = all.filter(function (c) { return doneIds[trim(c.id)]; }).map(function (c) { return trim(c.title); });
      var lp = patternsOf(l);
      var bySkill = skills.filter(function (s) {
        for (var i = 0; i < lp.length; i++) if (lp[i].test(s)) return true;
        return false;
      });
      var covered = byCourse.length > 0 || bySkill.length > 0;
      plan.layers.push({
        n: l.n,
        name: l.name,
        blurb: l.blurb,
        total: shown.length,
        totalAll: all.length,
        freeCount: shown.filter(function (c) { return c.isFree === true; }).length,
        freeOnly: freeOnly,
        picks: picksFor(l, shown, L, freeOnly),
        covered: covered,
        coveredBy: byCourse.concat(bySkill)
      });
      if (covered) plan.coveredLayers.push(l.n);
    });

    var first = 0;
    for (var i = 0; i < plan.layers.length; i++) {
      if (!plan.layers[i].covered) { first = plan.layers[i].n; break; }
    }
    plan.startLayer = first;
    return plan;
  }

  /* The checkpoints: one per step that is still ahead, named by the ladder's own layer, in the
     ladder's own order. A checkpoint is marked done in the roadmap's Done panel, which is where
     the record of it lives; this page does not keep a second one. */
  function checkpointsFor(plan) {
    if (!plan || !plan.authored) return [];
    return (plan.layers || []).filter(function (l) { return !l.covered; }).map(function (l) {
      return { n: l.n, name: l.name };
    });
  }

  /* How many of the catalogue's track families an authored ladder answers for, counted from the
     data rather than typed, the same figure the roadmap's own empty band prints. */
  function pathCoverage(catalogue, ladders) {
    var values = {};
    (catalogue || []).forEach(function (c) {
      var t = trim(c && c.track);
      if (t) values[t] = 1;
    });
    var keys = Object.keys(values);
    var reached = keys.filter(function (t) { return !!ladderFor(ladders, t); }).length;
    return { reached: reached, total: keys.length };
  }

  /* ── a CV he already has ─────────────────────────────────────────────────
     The file is read in this tab by js/cv-text.js and matched by js/cv-engine.js, the same two
     modules the CV page uses: no model, no key, nothing uploaded. The track is the one whose
     authored ladder names the most of the skills the reader found, which is a count over the
     catalogue's own vocabulary and can be printed, so the verdict can say why. */
  function analyseCvText(text, ctx) {
    var found = [];
    var engine = (ctx && ctx.engine) || null;
    if (engine && typeof engine.analyse === 'function') {
      try {
        var out = engine.analyse(text) || {};
        var list = Array.isArray(out.skills) ? out.skills
          : (out.profile && Array.isArray(out.profile.skills) ? out.profile.skills : []);
        list.forEach(function (s) { found.push(typeof s === 'string' ? s : (s && s.skill) || ''); });
      } catch (e) { /* the catalogue's own vocabulary below still answers */ }
    }
    skillsFromWords(text, ctx).forEach(function (s) { found.push(s); });

    var skills = uniq(found);
    var ladders = (ctx && ctx.ladders && Array.isArray(ctx.ladders.tracks)) ? ctx.ladders.tracks : [];
    var best = null;
    ladders.forEach(function (L) {
      var pats = [];
      (L.layers || []).forEach(function (l) {
        (((l.match || {}).any) || []).forEach(function (p) {
          try { pats.push(new RegExp(p, 'i')); } catch (e) { /* a pattern the data cannot compile */ }
        });
      });
      var named = skills.filter(function (sk) {
        for (var i = 0; i < pats.length; i++) if (pats[i].test(sk)) return true;
        return false;
      });
      if (!best || named.length > best.named.length) {
        best = { ladder: L, named: named, track: (L.courseTracks || [])[0] || '' };
      }
    });
    if (!best) return { skills: skills, track: '', trackName: '', named: [] };
    return { skills: skills, track: best.track, trackName: trim(best.ladder.name), named: best.named };
  }

  /* ── the CV ──────────────────────────────────────────────────────────────
     A CV built from the answers and the catalogue, in this browser, with no model, no key and no
     network call. Every line is one of three things: something he typed, a course row from the
     catalogue, or a step of the authored ladder. There is no summary paragraph, no adjective about
     him, no employer, no date and no skill he did not claim - a line that cannot be traced to one
     of those three is not written at all, and a section with nothing in it is left out rather than
     filled. The same answers always produce the same text. */
  var WORK_LABEL = {
    internship: 'Internship',
    'part-time': 'Part-time work',
    freelance: 'Freelance and client work',
    projects: 'Own projects'
  };

  var STUDY_LABEL = {
    '1': 'First year',
    '2': 'Second year',
    '3': 'Third year',
    '4': 'Fourth year',
    pg: 'Postgraduate'
  };

  /* One line of the document: what it says, the line under it, the date in its own column, and the
     answer it came from. `text` is the plain line the text file prints; the document on screen and
     the printed page use the three parts to lay the same fact out. */
  function cvItem(head, sub, date, basis) {
    var parts = [trim(head)];
    if (trim(sub)) parts.push(trim(sub));
    var text = parts.filter(Boolean).join(' — ');
    if (trim(date)) text += ' · ' + trim(date);
    return { head: trim(head), sub: trim(sub), date: trim(date), text: text, basis: basis || '' };
  }

  function buildCv(answers, ctx, plan, account) {
    var a = answers || blankAnswers();
    var who = account || {};
    var sections = [];

    /* The header carries the name, the place, the account's email and the year he typed. It is the
       one part of the document that is not a section, so nothing below repeats it. */
    var head = { name: trim(a.name) || trim(who.name), line: [] };
    if (trim(a.city)) head.line.push(trim(a.city));
    if (trim(a.phone)) head.line.push(trim(a.phone));
    if (trim(who.email)) head.line.push(trim(who.email));
    if (trim(a.birthYear)) head.line.push('Born ' + trim(a.birthYear));

    if (trim(a.study) && a.study !== 'none') {
      var what = trim(a.studyWhat);
      var yearWords = STUDY_LABEL[a.study] || '';
      sections.push({
        title: 'Education',
        items: [cvItem(what || yearWords, what ? yearWords : '', trim(a.studyEnd) ? 'expected ' + trim(a.studyEnd) : '',
          'the year of study you picked and the year you typed, nothing worked out')]
      });
    }

    if (plan && plan.trackLabel) {
      sections.push({
        title: 'Target',
        items: [cvItem(plan.trackLabel, '', '', 'the track you chose, in the catalogue own words')]
      });
    }

    var skills = uniq(a.skills || []).map(function (k) {
      return cvItem(k, '', '', a.cvBasis ? 'named in the CV you gave us' : 'you said you can use it');
    });
    if (skills.length) sections.push({ title: 'Skills', items: skills });

    var done = [];
    ((ctx && ctx.catalogue) || []).forEach(function (row) {
      var hit = (a.courses || []).some(function (id) { return trim(id) === trim(row.id); });
      if (!hit) return;
      var when = trim((a.coursesWhen || {})[row.id]) || trim((a.coursesWhen || {})[trim(row.id)]);
      done.push(cvItem(trim(row.title), trim(row.provider), when,
        'a course you said you finished, from the catalogue, with the year you typed'));
    });
    if (done.length) sections.push({ title: 'Courses completed', items: done });

    if (trim(a.workText) || trim(a.work)) {
      var kind = WORK_LABEL[a.work] || 'Experience';
      sections.push({
        title: kind,
        items: [cvItem(trim(a.workText) || kind, trim(a.workPlace), trim(a.workWhen),
          'your own words, printed as you wrote them')]
      });
    }

    var next = [];
    if (plan && plan.authored) {
      (plan.layers || []).filter(function (l) { return !l.covered; }).forEach(function (l) {
        next.push(cvItem(l.name, '', '', 'a step of the authored path, still ahead'));
      });
    }
    if (next.length) sections.push({ title: 'Next', items: next });

    var lines = [];
    if (trim(head.name)) {
      lines.push(trim(head.name));
      if (head.line.length) lines.push(head.line.join(' · '));
      lines.push('');
    }
    sections.forEach(function (sec) {
      lines.push(sec.title.toUpperCase());
      sec.items.forEach(function (it) { lines.push('  ' + it.text); });
      lines.push('');
    });
    lines.push('Built from your own answers and the HuntYourTrack catalogue, in this browser. Nothing here was written for you.');

    return { head: head, sections: sections, text: lines.join('\n') };
  }

  /* ══ the page ════════════════════════════════════════════════════════════
     Everything below needs a document. It draws one card, one question at a time, and the plan
     the answers produce. */
  var state = { answers: blankAnswers(), ctx: null, host: null, cursor: 0, error: '' };

  function dataBase() {
    if (typeof window === 'undefined') return 'data/';
    if (window.HYT_DATA_BASE) return window.HYT_DATA_BASE;
    return /\/pages\//.test(window.location.pathname) ? '../data/' : 'data/';
  }

  function fetchJson(url) {
    var get = (typeof window !== 'undefined' && window.HYT_FETCH_JSON)
      ? window.HYT_FETCH_JSON
      : function (u) {
        return fetch(u).then(function (r) {
          if (!r.ok) throw new Error(u + ' -> HTTP ' + r.status);
          return r.json();
        });
      };
    return get(url);
  }

  function loadContext() {
    var base = dataBase();
    return Promise.all([
      fetchJson(base + 'courses-catalog.json'),
      fetchJson(base + 'track-ladders.json'),
      fetchJson(base + 'cv-index.json'),
      fetchJson(base + 'skill-courses.json')
    ]).then(function (res) {
      var catalogue = Array.isArray(res[0]) ? res[0] : ((res[0] && res[0].courses) || []);
      var skillsFile = res[3] || {};
      var vocabulary = Object.keys(skillsFile.skills || {});
      return {
        catalogue: catalogue,
        ladders: res[1] || null,
        index: res[2] || null,
        postings: (res[2] && Array.isArray(res[2].postings)) ? res[2].postings : [],
        vocabulary: vocabulary,
        label: (typeof window !== 'undefined' && window.HYT_LABELS && window.HYT_LABELS.trackLabel) || null,
        facultyLabel: (typeof window !== 'undefined' && window.HYT_LABELS && window.HYT_LABELS.facultyLabel) || null
      };
    });
  }

  function draftKey() {
    var who = 'guest';
    try {
      var u = window.HYT_CATALOG && window.HYT_CATALOG.getCurrentUser ? window.HYT_CATALOG.getCurrentUser() : null;
      if (u && u.email) who = String(u.email).toLowerCase();
    } catch (e) { /* no session */ }
    return 'hyt.onboarding.answers.' + who;
  }

  function readDraft() {
    try {
      var raw = window.localStorage.getItem(draftKey());
      var doc = raw ? JSON.parse(raw) : null;
      if (!doc || typeof doc !== 'object') return null;
      var base = blankAnswers();
      Object.keys(base).forEach(function (k) { if (doc[k] !== undefined) base[k] = doc[k]; });
      base.seen = (doc && doc.seen && typeof doc.seen === 'object') ? doc.seen : {};
      base.current = trim(doc && doc.current);
      return base;
    } catch (e) { return null; }
  }

  function writeDraft() {
    try {
      var doc = JSON.parse(JSON.stringify(state.answers));
      doc.current = state.current || '';
      window.localStorage.setItem(draftKey(), JSON.stringify(doc));
    } catch (e) { /* private mode */ }
  }

  function el(tag, cls, html) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (html !== undefined && html !== null) node.innerHTML = html;
    return node;
  }

  /* The postings behind a track, as the choices the job question offers. One row per title and
     company, the strongest five, each carrying the skills it asks for so the rest of the flow can
     read them without looking anything up again. */
  function postingsBehind(ctx, track) {
    var seen = {};
    var out = [];
    postingsForPath(ctx && ctx.ladders, track, ctx && ctx.postings).postings.forEach(function (p) {
      var title = trim(p.title);
      var company = trim(p.company);
      if (!title) return;
      var key = lower(title + '|' + company);
      if (seen[key]) return;
      seen[key] = 1;
      out.push({
        value: title + '|' + company,
        label: title,
        meta: company ? company : 'the posting does not name a company',
        skills: (p.skills || []).slice(0, 8)
      });
    });
    return out.slice(0, 5);
  }

  /* What the posting he picked asks for, taken from the row the question offered. */
  function jobSkills(answers, ctx) {
    var a = answers || blankAnswers();
    var want = trim(a.job);
    if (!want) return [];
    var hit = postingsBehind(ctx, chosenTrack(a) || (a.areas || [])[0] || '').filter(function (o) {
      return o.value === want;
    })[0];
    return hit ? hit.skills : [];
  }

  /* The skills the skills question offers, in the order they are offered: what the path's postings
     ask for first, then what the courses he finished carry, then what his own words matched. */
  function skillOptions(a) {
    var ctx = state.ctx || {};
    var track = chosenTrack(a);
    /* The job he picked comes before the rest of the path: the skills that posting asks for are
       the ones he would need first to apply for it. */
    var picked = jobSkills(a, ctx).map(function (k) { return { skill: k, count: 0, source: 'job' }; });
    var fromPostings = postingsForPath(ctx.ladders, track, ctx.postings).skills;
    var fromCourses = skillsOfCourses(a.courses || [], ctx);
    var fromWork = skillsFromWords(a.workText || '', ctx);
    var out = [], seen = {};
    function push(name, source, count) {
      var s = trim(name);
      if (!s || seen[lower(s)]) return;
      seen[lower(s)] = 1;
      out.push({ value: s, label: s, source: source, count: count || 0 });
    }
    /* the ones this person's own answers produced come first, because they are the ones already
       ticked and the ones the question is really about */
    fromCourses.forEach(function (s) { push(s, 'course'); });
    fromWork.forEach(function (s) { push(s, 'words'); });
    picked.forEach(function (p) { push(p.skill, 'job'); });
    fromPostings.forEach(function (s) { push(s.skill, 'posting', s.count); });
    return out;
  }

  function indexOfId(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return i;
    return -1;
  }

  /* The card stays on the question the person is looking at until they press Next. The first cut
     re-derived the position on every render, so answering the first of three areas threw the card
     forward to the next question under the hand that was still choosing - the question moved
     because it had been answered, which is the one thing a wizard must not do. */
  function render() {
    var host = state.host;
    if (!host) return;
    var ctx = state.ctx;
    if (!ctx) {
      host.innerHTML = '<div class="ob-card"><p class="ob-loading">Reading the catalogue…</p></div>';
      return;
    }
    /* Sign-up already asked for a name, so the first page starts with it filled in rather than
       asking for a fact the account holds. He can type over it. */
    var qs = questionsFor(state.answers, ctx);
    var at = state.current ? indexOfId(qs, state.current) : -1;
    if (at < 0) {
      var nx = nextQuestion(state.answers, ctx);
      state.current = nx.question ? nx.question.id : '';
      at = state.current ? indexOfId(qs, state.current) : -1;
    }
    if (at < 0) { renderPlan(); return; }
    renderQuestion({ question: qs[at], index: at, total: qs.length });
  }

  function progressLine(index, total) {
    return 'Question ' + (index + 1) + ' of ' + total;
  }

  /* A fact the account already holds is filled in before the page is drawn, not after: seeded late,
     the field drew empty and the button drew disabled over an answer we already had. */
  var LEVEL_WORDS = {
    beginner: 'just starting out',
    intermediate: 'part of the way in',
    working: 'already working in the field'
  };

  /* What sign-up asked is not asked again: "I already work in the field" answers the question
     about what he has, and "just starting out" answers it the other way. */
  function seedLevel() {
    var a = state.answers;
    if (trim(a.start) || !trim(a.level)) return;
    if (a.level === 'working') a.start = 'work';
    else if (a.level === 'beginner') a.start = 'nothing';
  }

  function seedFromAccount() {
    var a = state.answers;
    seedLevel();
    if (!trim(a.name)) {
      var known = currentAccount();
      if (trim(known.name)) a.name = trim(known.name);
    }
    if (!trim(a.studyWhat) && trim(a.study) && a.study !== 'none') {
      var seed = studySeed();
      if (seed) a.studyWhat = seed;
    }
  }

  /* ── the answers the account already holds ────────────────────────────────
     The draft above is this browser's copy, keyed by the signed-in address, so it answers on the
     machine the wizard was filled in on and nowhere else. The account keeps three of the answers
     (starting path, career track, skills) and answers them on /auth/me, and those three are the
     ones every other page reads: the roadmap opens on career_track, the For you scorer reads the
     track and the skills. Reading them back is what makes the second visit an edit rather than a
     blank sheet - before this, a student who re-answered on another device started from nothing
     and the plan it saved replaced the account's answers with the new ones instead of changing
     them. */
  function storedAnswersOf(u) {
    var onb = u && u.onboarding && typeof u.onboarding === 'object' ? u.onboarding : null;
    if (!onb) return null;
    var path = trim(onb.path);
    var track = trim(onb.careerTrack);
    var skills = Array.isArray(onb.skills) ? uniq(onb.skills.map(trim)) : [];
    if (!path && !track && !skills.length) return null;
    return { path: path, track: track, skills: skills };
  }

  /* Whichever surface already holds the account answers: the guarded session a workspace page
     publishes, the account object this browser cached at sign-in, or one read of /auth/me - the
     last being the only one that answers on a device that has never seen this student. A failed
     read is "no stored answers", never an error on the page: the wizard still asks its questions
     and still saves. */
  function readStoredAnswers() {
    if (!signedInNow()) return Promise.resolve(null);
    var known = storedAnswersOf(typeof window !== 'undefined' ? window.HYT_SESSION : null);
    if (known) return Promise.resolve(known);
    try {
      var cached = window.HYT_CATALOG && typeof window.HYT_CATALOG.getCurrentUser === 'function'
        ? window.HYT_CATALOG.getCurrentUser()
        : null;
      known = storedAnswersOf(cached);
      if (known) return Promise.resolve(known);
    } catch (e) { /* no cached account */ }
    if (!(window.HYT_API && typeof window.HYT_API.me === 'function')) return Promise.resolve(null);
    return window.HYT_API.me().then(storedAnswersOf).catch(function () { return null; });
  }

  /* Filled in where this browser's own copy has nothing, and never over an answer it already has:
     the draft carries answers the account does not keep (the CV header, the courses, the work),
     so replacing it with the account's three would lose them. `start` is the one mapping rather
     than a copy - the account stores a path, and "beginner" is the same answer as "nothing yet".
     "Experienced" does not say whether that was courses, work or both, so that question is asked
     instead of guessed. */
  function seedStoredAnswers(stored) {
    if (!stored) return;
    var a = state.answers;
    var ctx = state.ctx || {};
    if (!trim(a.start) && stored.path === 'beginner') a.start = 'nothing';
    var counts = trackCounts(ctx.catalogue);
    if (stored.track && Object.prototype.hasOwnProperty.call(counts, stored.track)) {
      if (!trim(a.track)) a.track = stored.track;
      var areas = Array.isArray(a.areas) ? a.areas.slice() : [];
      if (areas.indexOf(stored.track) < 0) areas.push(stored.track);
      a.areas = areas.slice(0, MAX_AREAS);
    }
    if ((!Array.isArray(a.skills) || !a.skills.length) && stored.skills.length) a.skills = stored.skills.slice();
  }

  function renderQuestion(next) {
    seedFromAccount();
    var host = state.host;
    var q = next.question;
    var a = state.answers;
    var card = el('div', 'ob-card');
    var head = el('div', 'ob-head');
    head.appendChild(el('p', 'ob-count', esc(progressLine(next.index, next.total))));
    var bar = el('div', 'ob-bar');
    var fill = el('span', 'ob-bar-fill');
    /* the bar counts the question you are on, not the ones behind you: an empty bar on question
       one of three read as a broken bar rather than as a start */
    fill.style.width = Math.round(((next.index + 1) / Math.max(1, next.total)) * 100) + '%';
    bar.appendChild(fill);
    head.appendChild(bar);
    card.appendChild(head);

    card.appendChild(el('h1', 'ob-q', esc(q.title)));
    if (q.help) card.appendChild(el('p', 'ob-help', esc(q.help)));

    var body = el('div', 'ob-body');
    if (q.step === 'single' || q.step === 'multi' || q.step === 'study' || q.step === 'work') {
      body.appendChild(renderChoices(q, a));
    }
    if (q.step === 'years') body.appendChild(renderYears(q, a));
    /* The photo is the first thing on the page, above the name, because it belongs to the identity
       the four fields below it are filling in - not to the CV preview at the foot, where it read as
       part of the document rather than as something being asked for. */
    if (q.id === 'you') body.appendChild(renderPhotoControl());
    if (q.fields) body.appendChild(renderFields(q, a));
    if (q.id === 'start') body.appendChild(renderCvUpload());
    if (q.id === 'you') body.appendChild(renderLiveCv());
    card.appendChild(body);

    var foot = el('div', 'ob-foot');
    if (q.optional) {
      var skip = el('button', 'ob-skip');
      skip.type = 'button';
      skip.innerHTML = 'Skip, and ' + esc(lower(q.skipCost || 'leave it out')) ;
      skip.addEventListener('click', function () { markSeen(q.id); advance(); });
      foot.appendChild(skip);
    } else {
      foot.appendChild(el('span', 'ob-foot-pad'));
    }
    var nav = el('div', 'ob-nav');
    var back = el('button', 'btn btn-secondary');
    back.type = 'button';
    back.textContent = 'Back';
    back.disabled = next.index === 0;
    back.addEventListener('click', function () { goBack(); });
    nav.appendChild(back);
    var fwd = el('button', 'btn btn-primary');
    fwd.type = 'button';
    fwd.textContent = next.index === next.total - 1 ? 'Build my plan' : 'Next';
    fwd.disabled = !isAnswered(q, a) && !q.optional;
    fwd.addEventListener('click', function () { commit(q); });
    nav.appendChild(fwd);
    foot.appendChild(nav);
    card.appendChild(foot);

    host.innerHTML = '';
    host.appendChild(card);
    /* The heading takes focus, not the first answer. Focusing the first row drew it with the
       keyboard ring, which on a card of radios reads as "this one is chosen" - and nothing is
       chosen until the person chooses it. A screen reader still hears the question first. */
    var heading = card.querySelector('.ob-q');
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      try { heading.focus({ preventScroll: true }); } catch (e) { /* older browser */ }
    }
  }

  function renderChoices(q, a) {
    var wrap = el('div', q.step === 'multi' ? 'ob-choices ob-choices-multi' : 'ob-choices');
    /* six short answers on a page that also carries two fields: in one column the page grew past a
       phone screen and the only way forward went with it */
    if (q.id === 'study') wrap.className += ' ob-choices-pair';
    var chosen = q.step === 'multi'
      ? (q.id === 'areas' ? (a.areas || []) : (q.id === 'skills' ? (a.skills || []) : (a.courses || [])))
      : trim(a[q.id]);

    if (q.id === 'skills') {
      var opts = skillOptions(a);
      if (!opts.length) {
        wrap.appendChild(el('p', 'ob-empty', 'The catalogue holds no skill list for this path yet. Type one below if you have one.'));
      }
      var skillWindow = el('div', 'ob-picker-scroll');
      var skillList = el('div', 'ob-picker-list');
      opts.slice(0, SKILL_CHOICES).forEach(function (o) {
        var meta = o.source === 'course' ? 'from a course you finished'
          : (o.source === 'words' ? 'from your own words'
            : (o.source === 'job' ? 'asked for in the job you picked'
              : (o.count ? 'asked for in ' + o.count + ' of the postings behind this path' : '')));
        skillList.appendChild(choiceRow(q, o.value, o.label, meta, chosen));
      });
      skillWindow.appendChild(skillList);
      wrap.appendChild(skillWindow);
      var add = el('div', 'ob-add');
      var input = el('input', 'ob-input');
      input.type = 'text';
      input.placeholder = 'One the list misses';
      input.setAttribute('aria-label', 'Add a skill the list does not have');
      var addBtn = el('button', 'btn btn-secondary');
      addBtn.type = 'button';
      addBtn.textContent = 'Add';
      addBtn.addEventListener('click', function () {
        var v = trim(input.value);
        if (!v) return;
        a.skills = uniq((a.skills || []).concat([v]));
        input.value = '';
        writeDraft();
        render();
      });
      add.appendChild(input);
      add.appendChild(addBtn);
      wrap.appendChild(add);
      return wrap;
    }

    var options = q.options || [];
    if (q.groups && q.groups.length) {
      /* Twenty-seven tracks laid out as cards is a long page with a question on it, which is the
         one shape this flow must not be: every step has to be the height of every other step. So
         the areas are a small menu - one search box, one list capped at its own scroll, a line
         that counts what is picked, and the picks themselves as chips under it. The catalogue
         still files each track under a faculty, so the menu is grouped by those subjects, and each
         row keeps its real course count. */
      var picked = Array.isArray(chosen) ? chosen : [];
      var box = el('div', 'ob-picker');

      var bar = el('div', 'ob-picker-bar');
      var search = el('input', 'ob-input ob-picker-search');
      search.type = 'search';
      search.placeholder = 'Search the areas';
      search.setAttribute('aria-label', 'Search the areas');
      var count = el('span', 'ob-picker-count', esc(picked.length + ' of ' + (q.max || MAX_AREAS) + ' picked'));
      bar.appendChild(search);
      bar.appendChild(count);
      box.appendChild(bar);

      var list = el('div', 'ob-picker-list');
      function drawList(needle) {
        list.innerHTML = '';
        var shown = 0;
        q.groups.forEach(function (g) {
          var rows = g.options.filter(function (o) {
            return !needle || lower(o.label).indexOf(needle) >= 0;
          });
          if (!rows.length) return;
          list.appendChild(el('p', 'ob-group-label', esc(g.label)));
          rows.forEach(function (o) {
            list.appendChild(choiceRow(q, o.value, o.label, o.meta || '', picked));
            shown += 1;
          });
        });
        if (!shown) list.appendChild(el('p', 'ob-empty', 'No area matches those words.'));
      }
      drawList('');
      search.addEventListener('input', function () { drawList(lower(search.value)); });
      /* the list is taller than the window it sits in, so it says so: a fade at the bottom edge
         (styles) and a row that snaps whole rather than being sliced at rest */
      var scroll = el('div', 'ob-picker-scroll');
      scroll.appendChild(list);
      box.appendChild(scroll);

      var chips = el('div', 'ob-picker-chips');
      if (picked.length) {
        picked.forEach(function (v) {
          var option = null;
          q.groups.forEach(function (g) { g.options.forEach(function (o) { if (o.value === v) option = o; }); });
          var chip = el('span', 'ob-chip', esc(option ? option.label : v));
          var x = el('button', 'ob-chip-x', '×');
          x.type = 'button';
          x.setAttribute('aria-label', 'Remove ' + (option ? option.label : v));
          x.addEventListener('click', function () {
            state.answers.areas = (state.answers.areas || []).filter(function (k) { return k !== v; });
            writeDraft();
            render();
          });
          chip.appendChild(x);
          chips.appendChild(chip);
        });
      }
      /* the second door: a field the list misses is typed, kept in his words, and never mapped to
         the nearest track - a silent remap would put him on a path he did not choose */
      (a.areasText || []).forEach(function (v) {
        var typedChip = el('span', 'ob-chip', esc(v));
        var typedX = el('button', 'ob-chip-x', '\u00d7');
        typedX.type = 'button';
        typedX.setAttribute('aria-label', 'Remove ' + v);
        typedX.addEventListener('click', function () {
          state.answers.areasText = (state.answers.areasText || []).filter(function (k) { return k !== v; });
          writeDraft();
          render();
        });
        typedChip.appendChild(typedX);
        chips.appendChild(typedChip);
      });
      box.appendChild(chips);
      var addField = el('div', 'ob-add');
      var fieldInput = el('input', 'ob-input');
      fieldInput.type = 'text';
      fieldInput.placeholder = 'A field the list misses';
      fieldInput.setAttribute('aria-label', 'Add a field the list does not have');
      var fieldBtn = el('button', 'btn btn-secondary');
      fieldBtn.type = 'button';
      fieldBtn.textContent = 'Add';
      fieldBtn.addEventListener('click', function () {
        var v = trim(fieldInput.value);
        if (!v) return;
        state.answers.areasText = uniq((state.answers.areasText || []).concat([v]));
        fieldInput.value = '';
        writeDraft();
        render();
      });
      addField.appendChild(fieldInput);
      addField.appendChild(fieldBtn);
      box.appendChild(addField);
      return box;
    }
    /* The job page is five real postings on one card, and on a phone that ran past the pinned
       footer, which sliced the last card through its own company line. The list is a window with a
       fade at its edge instead: every card can be read in full, the fade says there are more, and
       the footer sits outside it. */
    if (q.id === 'job') {
      var jobWindow = el('div', 'ob-picker-scroll');
      var jobList = el('div', 'ob-picker-list ob-picker-list-tall');
      options.forEach(function (o) {
        jobList.appendChild(choiceRow(q, o.value, o.label, o.meta || '', chosen));
      });
      jobWindow.appendChild(jobList);
      wrap.appendChild(jobWindow);
      /* the second door: five postings are the ones the catalogue holds behind this path, not
         every job a person could name. A typed title is kept in his words and it adds no skills,
         because nothing in the index backs it. */
      if (trim(a.jobText)) {
        var jobChip = el('span', 'ob-chip', esc(trim(a.jobText)));
        var jobX = el('button', 'ob-chip-x', '\u00d7');
        jobX.type = 'button';
        jobX.setAttribute('aria-label', 'Remove ' + trim(a.jobText));
        jobX.addEventListener('click', function () {
          state.answers.jobText = '';
          state.answers.job = '';
          writeDraft();
          render();
        });
        jobChip.appendChild(jobX);
        var jobChips = el('div', 'ob-picker-chips');
        jobChips.appendChild(jobChip);
        wrap.appendChild(jobChips);
      }
      var jobAdd = el('div', 'ob-add');
      var jobInput = el('input', 'ob-input');
      jobInput.type = 'text';
      jobInput.placeholder = 'A job the list misses';
      jobInput.setAttribute('aria-label', 'Add a job the list does not have');
      var jobBtn = el('button', 'btn btn-secondary');
      jobBtn.type = 'button';
      jobBtn.textContent = 'Add';
      jobBtn.addEventListener('click', function () {
        var v = trim(jobInput.value);
        if (!v) return;
        state.answers.jobText = v;
        state.answers.job = '';
        jobInput.value = '';
        writeDraft();
        render();
      });
      jobAdd.appendChild(jobInput);
      jobAdd.appendChild(jobBtn);
      wrap.appendChild(jobAdd);
      return wrap;
    }

    options.forEach(function (o) {
      wrap.appendChild(choiceRow(q, o.value, o.label, o.meta || '', chosen));
    });

    if (q.filter && q.pool && q.pool.length > options.length) {
      var box = el('div', 'ob-filter');
      var search = el('input', 'ob-input');
      search.type = 'search';
      search.placeholder = 'Search the ' + fmtN(q.pool.length) + ' courses in this track';
      search.setAttribute('aria-label', search.placeholder);
      search.addEventListener('input', function () {
        var needle = lower(search.value);
        var hits = needle
          ? q.pool.filter(function (o) { return lower(o.label).indexOf(needle) >= 0; }).slice(0, COURSE_CHOICES)
          : q.options;
        var host = wrap.querySelector('.ob-choices-list');
        host.innerHTML = '';
        hits.forEach(function (o) { host.appendChild(choiceRow(q, o.value, o.label, o.meta || '', a.courses || [])); });
      });
      box.appendChild(search);
      var list = el('div', 'ob-choices-list ob-picker-list');
      var rows = Array.prototype.slice.call(wrap.querySelectorAll('.ob-choice'));
      list.innerHTML = '';
      rows.forEach(function (r) { list.appendChild(r); });
      var window = el('div', 'ob-picker-scroll');
      window.appendChild(list);
      box.appendChild(window);
      return box;
    }
    return wrap;
  }

  function choiceRow(q, value, label, meta, chosen) {
    var isOn = q.step === 'multi'
      ? (Array.isArray(chosen) ? chosen.indexOf(value) >= 0 : false)
      : chosen === value;
    var row = el('button', 'ob-choice' + (isOn ? ' is-on' : ''));
    row.type = 'button';
    row.setAttribute('role', q.step === 'multi' ? 'checkbox' : 'radio');
    row.setAttribute('aria-checked', isOn ? 'true' : 'false');
    row.setAttribute('data-value', value);
    var tick = el('span', 'ob-choice-tick');
    var words = el('span', 'ob-choice-words');
    words.appendChild(el('span', 'ob-choice-label', esc(label)));
    if (meta) words.appendChild(el('span', 'ob-choice-meta', esc(meta)));
    row.appendChild(tick);
    row.appendChild(words);
    row.addEventListener('click', function () {
      var a = state.answers;
      if (q.step !== 'multi') {
        a[q.id] = value;
        if (q.id === 'areas' || q.id === 'start') { /* a branch change re-derives the question list */ }
      } else {
        var key = q.id === 'areas' ? 'areas' : (q.id === 'skills' ? 'skills' : 'courses');
        var list = Array.isArray(a[key]) ? a[key].slice() : [];
        var at = list.indexOf(value);
        if (at >= 0) list.splice(at, 1);
        else {
          if (q.max && list.length >= q.max) list.shift();
          list.push(value);
        }
        a[key] = list;
      }
      writeDraft();
      if (q.id === 'areas') {
        /* the count and the chips update in place: re-drawing the card would close the menu the
           person is still using */
        var host = state.host;
        var countEl = host && host.querySelector('.ob-picker-count');
        var nowPicked = state.answers.areas || [];
        if (countEl) countEl.textContent = nowPicked.length + ' of ' + (q.max || MAX_AREAS) + ' picked';
        /* the Next button was drawn before anything was picked, so it has to learn that the
           question is now answered - the card is not re-rendered here on purpose */
        var nextBtn = host && host.querySelector('.ob-nav .btn-primary');
        if (nextBtn) nextBtn.disabled = !isAnswered(q, state.answers);
        var chipBox = host && host.querySelector('.ob-picker-chips');
        if (chipBox) {
          chipBox.innerHTML = '';
          nowPicked.forEach(function (v) {
            var label = v;
            (q.groups || []).forEach(function (g) { (g.options || []).forEach(function (o) { if (o.value === v) label = o.label; }); });
            var chip = el('span', 'ob-chip', esc(label));
            var x = el('button', 'ob-chip-x', '×');
            x.type = 'button';
            x.setAttribute('aria-label', 'Remove ' + label);
            x.addEventListener('click', function () {
              state.answers.areas = (state.answers.areas || []).filter(function (k) { return k !== v; });
              writeDraft();
              render();
            });
            chip.appendChild(x);
            chipBox.appendChild(chip);
          });
        }
        return;
      }
      render();
    });
    return row;
  }

  /* "I already have a CV" - the second door into the same verdict. One link, one file, no form. */
  function renderCvUpload() {
    var box = el('div', 'ob-upload');
    var input = el('input', 'ob-upload-input');
    input.type = 'file';
    input.accept = '.txt,.md,.csv,.docx,.pdf';
    input.setAttribute('aria-label', 'Upload a CV you already have');
    var link = el('button', 'ob-upload-link', 'I already have a CV · upload it');
    link.type = 'button';
    var status = el('p', 'ob-upload-status');
    link.addEventListener('click', function () { input.click(); });
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      if (!file) return;
      status.textContent = 'Reading ' + file.name + '…';
      readCvInTab(file).then(function (text) {
        if (!trim(text)) {
          status.textContent = 'That file carries no text this browser can read (a scan?). Answer the questions instead and the plan is the same.';
          return;
        }
        /* THE SAME PATH AS THE CV CHECK. A signed-in account already has somewhere to keep a CV, so
           the file goes to PUT /auth/cv and the track and the skills come back from the record the
           CV page, the dashboard and the profile read. Computing them here as well is what left two
           skill lists on one account: the wizard's list in detected_skills_json and the CV's own on
           the CV page, disagreeing from the next reload onwards. The local reader is the answer only
           when there is no account yet - the wizard runs before sign-up - and then it is a preview:
           nothing is written from it, and the file is offered again once there is an account. */
        var signedIn = signedInNow() && !!(window.HYT_API_CONFIG && window.HYT_API_CONFIG.useServer);
        var read = analyseCvText(text, state.ctx);
        if (!signedIn) {
          if (!read.track) {
            status.textContent = 'The reader found no skill the catalogue knows in that file. Answer the questions instead and the plan is the same.';
            return;
          }
          /* No account yet, so the file waits in this browser (js/pending-files.js) and the account
             takes it at sign-up. The plan preview below is this tab's own read; the file, the skills
             and the track the account ends up with come from the check that runs then. */
          if (window.HYT_PENDING_FILES && typeof window.HYT_PENDING_FILES.save === 'function') {
            window.HYT_PENDING_FILES.save('cv', file);
          }
          var local = state.answers;
          local.cvBasis = { file: file.name, track: read.track, trackName: read.trackName, skills: read.skills, named: read.named, local: true };
          local.start = 'courses';
          local.areas = [read.track];
          local.track = read.track;
          local.skills = read.skills.slice(0, 20);
          local.seen = { start: 1, areas: 1, track: 1, courses: 1, work: 1, skills: 1 };
          writeDraft();
          state.current = 'you';
          render();
          return;
        }
        status.textContent = 'Checking ' + file.name + ' against the catalogue…';
        storeCvOnAccount(file, text).then(function (record) {
          var track = record && record.track && record.track.id ? record.track : null;
          if (!track) {
            status.textContent = 'The check found no track in that file. Answer the questions instead and the plan is the same.';
            return;
          }
          var a = state.answers;
          /* from the record, not from this tab: the same track and the same skills the CV page and
             the profile will read after a reload */
          a.cvBasis = {
            file: (record.file && record.file.name) || file.name,
            track: track.id,
            trackName: track.name || track.id,
            skills: Array.isArray(record.skills) ? record.skills : [],
            named: Array.isArray(track.named) ? track.named : [],
            stored: !!(record.file && record.file.url)
          };
          a.start = 'courses';
          a.areas = [track.id];
          a.track = track.id;
          a.skills = (Array.isArray(record.skills) ? record.skills : []).slice(0, 20);
          a.seen = { start: 1, areas: 1, track: 1, courses: 1, work: 1, skills: 1 };
          writeDraft();
          state.current = 'you';
          render();
        }, function () {
          status.textContent = 'That CV could not be checked just now. Answer the questions instead and the plan is the same.';
        });
        return;
        /* the file answered what he has, which track it points at and which skills it named, so
           those questions stand down; the header and the education line are his alone, so the
           door opens on the first page rather than dropping him at the last one */
        a.seen = { start: 1, areas: 1, track: 1, courses: 1, work: 1, skills: 1 };
        writeDraft();
        state.current = 'you';
        render();
      }, function () {
        status.textContent = 'That file could not be read here. Answer the questions instead and the plan is the same.';
      });
    });
    box.appendChild(link);
    box.appendChild(input);
    box.appendChild(status);
    return box;
  }

  /* The file to the account, and the record back: the one write both the CV page and this door use
     (PUT /auth/cv, backend/routes/auth.api.routes.js). The server reads its own text out of the bytes
     it keeps, so the track and the skills it answers with are the ones every surface will read. */
  function storeCvOnAccount(file, text) {
    var token = '';
    try { token = window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || ''; } catch (e) { token = ''; }
    if (!token) return Promise.reject(new Error('no session'));
    var base = String(window.HYT_API_BASE || '/api/v1').replace(/\/+$/, '');
    var form = new FormData();
    form.append('file', file, file.name || 'cv');
    if (text) form.append('text', text);
    return window.fetch(base + '/auth/cv', {
      method: 'PUT',
      headers: { Authorization: 'Bearer ' + token },
      body: form
    }).then(function (res) {
      if (!res.ok) throw new Error('the check answered ' + res.status);
      return res.json();
    }).then(function (body) { return body && body.cv ? body.cv : null; });
  }

  /* One write, once: the plan the questions just settled, on the account.
     A failure is not a dead end - the offer below still opens the roadmap, and the roadmap page
     writes the plan on arrival - so nothing here blocks the end of the questions. */
  var wrotePlan = false;
  function writePlanToAccount(plan) {
    if (wrotePlan || !plan || !plan.track) return;
    var seed = window.HYT_ROADMAP_SEED;
    var L = ladderFor(state.ctx && state.ctx.ladders, plan.track);
    if (!seed || !L || typeof seed.planFor !== 'function') return;
    var built = seed.planFor(L, plan.track);
    if (!built || !built.ids.length) return;
    var token = '';
    try { token = window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || ''; } catch (e) { token = ''; }
    if (!token) return;
    wrotePlan = true;
    var base = String(window.HYT_API_BASE || '/api/v1').replace(/\/+$/, '');
    var roadmap = {
      ids: built.ids, layers: built.layers, edges: built.edges, pos: {}, notes: {}, custom: {},
      done: {}, placed: {}, cardText: {}, cards: [], nums: {}, seq: 0,
      view: { x: 0, y: 0, k: 1 }, track: plan.track
    };
    window.fetch(base + '/roadmaps', { headers: { Authorization: 'Bearer ' + token }, credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (body) {
        var rows = (body && body.roadmaps) || [];
        /* one roadmap per track: an account that already holds one keeps it */
        if (rows.some(function (row) { return String(row.track || '') === String(plan.track); })) return null;
        return window.fetch(base + '/roadmap/projects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
          credentials: 'omit',
          body: JSON.stringify({ name: plan.trackLabel || plan.track, track: plan.track, folder: '', roadmap: roadmap })
        });
      })
      .catch(function () { /* the offer still opens the roadmap, which writes the plan on arrival */ });
  }

  /* js/cv-text.js owns reading a CV in the browser (.txt/.md/.csv/.docx/.pdf). Without it, a plain
     text file still reads through the FileReader, and anything else says it cannot. */
  function readCvInTab(file) {
    var reader = (typeof window !== 'undefined' && window.hytCvText && typeof window.hytCvText.fromFile === 'function')
      ? window.hytCvText : null;
    if (reader) {
      return reader.fromFile(file).then(function (out) { return (out && out.text) || ''; });
    }
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result || '')); };
      r.onerror = function () { reject(new Error('unreadable')); };
      r.readAsText(file);
    });
  }

  /* ── the pages that collect a fact rather than a choice ───────────────────
     One page, one thought: the CV's header, the CV's education line, the years he finished the
     courses he picked, and the work he did. Each input writes its answer as it is typed, so the
     document under the first page is drawn from the same answers the plan reads. */
  function refreshNext(q) {
    var btn = state.host && state.host.querySelector('.ob-nav .btn-primary');
    if (btn) btn.disabled = !isAnswered(q, state.answers) && !q.optional;
  }

  function fieldRow(q, f, a) {
    var row = el('label', 'ob-field');
    var label = el('span', 'ob-field-label', esc(f.label));
    if (!f.required) label.appendChild(el('span', 'ob-field-optional', ' (optional)'));
    row.appendChild(label);
    var input = el(f.multiline ? 'textarea' : 'input', 'ob-input ob-field-input');
    if (f.multiline) input.rows = 3;
    else {
      input.type = f.kind === 'year' ? 'number' : (f.kind === 'tel' ? 'tel' : 'text');
      if (f.kind === 'year') { input.min = '1950'; input.max = '2100'; }
    }
    if (f.kind === 'year') input.inputMode = 'numeric';
    if (f.kind === 'tel') input.autocomplete = 'tel';
    input.value = trim(a[f.key]);
    if (f.placeholder) input.placeholder = f.placeholder;
    input.setAttribute('aria-label', f.label);
    input.addEventListener('input', function () {
      var v = trim(input.value);
      if (f.kind === 'year') v = v.replace(/[^0-9]/g, '').slice(0, 4);
      a[f.key] = v;
      writeDraft();
      refreshNext(q);
      drawLive();
    });
    row.appendChild(input);
    return row;
  }

  function renderFields(q, a) {
    var wrap = el('div', q.id === 'study' ? 'ob-fields ob-fields-split' : 'ob-fields');
    (q.fields || []).forEach(function (f) {
      if (q.fieldsUnless && trim(a[q.id]) === q.fieldsUnless) return;
      wrap.appendChild(fieldRow(q, f, a));
    });
    return wrap;
  }

  /* The year he finished each course he picked. One row per course, and an empty year is an empty
     row rather than a guessed one. */
  function renderYears(q, a) {
    var wrap = el('div', 'ob-years');
    var rows = ((state.ctx && state.ctx.catalogue) || []).filter(function (c) {
      return (a.courses || []).some(function (id) { return trim(id) === trim(c.id); });
    });
    a.coursesWhen = a.coursesWhen || {};
    rows.forEach(function (c) {
      var row = el('label', 'ob-year-row');
      var words = el('span', 'ob-year-words');
      words.appendChild(el('span', 'ob-year-title', esc(trim(c.title))));
      words.appendChild(el('span', 'ob-year-provider', esc(trim(c.provider))));
      var input = el('input', 'ob-input ob-year-input');
      input.type = 'number';
      input.min = '1990';
      input.max = '2100';
      input.inputMode = 'numeric';
      input.placeholder = 'year';
      input.value = trim(a.coursesWhen[trim(c.id)]);
      input.setAttribute('aria-label', 'The year you finished ' + trim(c.title));
      input.addEventListener('input', function () {
        var v = trim(input.value).replace(/[^0-9]/g, '').slice(0, 4);
        a.coursesWhen = a.coursesWhen || {};
        if (v) a.coursesWhen[trim(c.id)] = v;
        else delete a.coursesWhen[trim(c.id)];
        writeDraft();
      });
      row.appendChild(words);
      row.appendChild(input);
      wrap.appendChild(row);
    });
    if (!rows.length) wrap.appendChild(el('p', 'ob-empty', 'No course was picked above, so there is no year to ask for.'));
    return wrap;
  }

  /* ── the CV as a document ────────────────────────────────────────────────
     The same element is drawn twice: small under the first page while he types, and in full on the
     result. It is a document and not a terminal dump - a proportional face, the name at the size a
     name is, section headings, and the dates in their own column on the right. */
  function cvDocEl(cv) {
    var doc = el('div', 'ob-cv-doc');
    var head = el('header', 'ob-cv-doc-head');
    head.appendChild(el('p', 'ob-cv-doc-name', esc(trim(cv.head.name) || 'Your name')));
    if (cv.head.line.length) head.appendChild(el('p', 'ob-cv-doc-line', esc(cv.head.line.join(' · '))));
    doc.appendChild(head);
    (cv.sections || []).forEach(function (sec) {
      var block = el('section', 'ob-cv-doc-sec');
      block.appendChild(el('h3', 'ob-cv-doc-h', esc(sec.title)));
      var list = el('ul', 'ob-cv-doc-list');
      sec.items.forEach(function (it) {
        var row = el('li', 'ob-cv-doc-row');
        var main = el('span', 'ob-cv-doc-main');
        main.appendChild(el('span', 'ob-cv-doc-strong', esc(it.head || it.text)));
        if (it.sub) main.appendChild(el('span', 'ob-cv-doc-sub', esc(it.sub)));
        row.appendChild(main);
        if (it.date) row.appendChild(el('span', 'ob-cv-doc-date', esc(it.date)));
        list.appendChild(row);
      });
      block.appendChild(list);
      doc.appendChild(block);
    });
    return doc;
  }

  /* The photo, beside the name on the first page.
   *
   * Three words and a circle, because this page already carries four fields and a live CV and the
   * owner has said twice that a screen of explanation is the thing he objects to. What it does not
   * say is why: a sentence about what a photo is for belongs in the profile, not on the page that
   * is asking for one.
   *
   * The wizard runs before sign-up, so the file waits in this browser exactly as the CV does
   * (js/pending-files.js, entry 'photo') and the account takes it at sign-up. The circle shows the
   * chosen photo straight away, from an object URL of the file the person picked - not from the
   * account, which does not exist yet.
   */
  function renderPhotoControl() {
    var wrap = el('div', 'ob-photo');
    var circle = el('span', 'ob-photo-circle');
    circle.setAttribute('aria-hidden', 'true');
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.className = 'ob-photo-input';
    var btn = el('button', 'ob-photo-btn', 'Add a photo');
    var note = el('p', 'ob-photo-note', '');
    btn.type = 'button';
    btn.addEventListener('click', function () { input.click(); });
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      if (!file) return;
      try {
        var url = window.URL.createObjectURL(file);
        circle.style.backgroundImage = 'url("' + url + '")';
        circle.classList.add('has-photo');
      } catch (e) { /* no object URL: the control still keeps the file */ }
      btn.textContent = 'Change photo';
      /* The store keeps a prepared photo, not the one the camera produced. Six megabytes of raw
         JPEG waiting in IndexedDB for a sign-up that may never finish is somebody's storage gone,
         and the shrink belongs here, where the file is picked, not on a page the person may never
         reach. One compressor: js/photo-prepare.js, the same module the dock and the profile use. */
      var PHOTO_PICK_MAX = 25 * 1024 * 1024;
      if (file.size > PHOTO_PICK_MAX) {
        btn.textContent = 'Add a photo';
        circle.classList.remove('has-photo');
        circle.style.backgroundImage = '';
        if (note) note.textContent = 'That photo is ' + (file.size / 1048576).toFixed(1) + ' MB. The limit is 25 MB.';
        return;
      }
      if (note) note.textContent = '';
      if (!window.HYT_PENDING_FILES || typeof window.HYT_PENDING_FILES.save !== 'function') return;
      if (window.HYT_PHOTO && typeof window.HYT_PHOTO.prepare === 'function') {
        window.HYT_PHOTO.prepare(file).then(function (sizes) {
          return window.HYT_PENDING_FILES.save('photo', null, { prepared: sizes, name: file.name, type: file.type, size: file.size });
        }).catch(function () {
          /* A photo that cannot be prepared is not stored at all: storing the raw one would put the
             megabytes back, and the account would refuse it at the other end anyway. */
          btn.textContent = 'Add a photo';
          circle.classList.remove('has-photo');
          circle.style.backgroundImage = '';
          if (note) note.textContent = 'That photo could not be made small enough to keep. Try a simpler picture.';
        });
      } else {
        window.HYT_PENDING_FILES.save('photo', file);
      }
    });
    wrap.appendChild(circle);
    wrap.appendChild(btn);
    wrap.appendChild(input);
    wrap.appendChild(note);
    return wrap;
  }

  function renderLiveCv() {
    var box = el('div', 'ob-live');
    box.appendChild(el('p', 'ob-live-label', 'Your CV, so far'));
    box.appendChild(cvDocEl(buildCv(state.answers, state.ctx, null, currentAccount())));
    return box;
  }

  function drawLive() {
    var box = state.host && state.host.querySelector('.ob-live');
    if (!box) return;
    var old = box.querySelector('.ob-cv-doc');
    if (!old) return;
    box.replaceChild(cvDocEl(buildCv(state.answers, state.ctx, null, currentAccount())), old);
  }

  function commit(q) {
    var a = state.answers;
    if (!isAnswered(q, a) && !q.optional) return;
    markSeen(q.id);
    advance();
  }

  function markSeen(id) {
    state.answers.seen = state.answers.seen || {};
    state.answers.seen[id] = 1;
    writeDraft();
  }

  /* A branch change can leave an answer that no longer applies (a track that is not among the
     areas, courses from a track he left). Clearing those here is what keeps the plan from
     carrying an answer the person can no longer see the question for. */
  function tidyAnswers() {
    var a = state.answers;
    if ((a.areas || []).length === 1) a.track = a.areas[0];
    if (trim(a.track) && (a.areas || []).indexOf(a.track) < 0) a.track = '';
    if (!hasCourses(a) && !hasWork(a)) {
      a.skills = [];
      a.courses = [];
      a.work = '';
      a.workText = '';
      a.workWhen = '';
      a.workPlace = '';
    }
    if (!hasCourses(a)) a.courses = [];
    if (!hasWork(a)) { a.work = ''; a.workText = ''; a.workWhen = ''; a.workPlace = ''; }
    if (a.study === 'none') { a.studyWhat = ''; a.studyEnd = ''; }
    /* a year belongs to a course he still says he finished: dropping the course drops the year */
    var kept = {};
    (a.courses || []).forEach(function (id) { kept[trim(id)] = 1; });
    a.coursesWhen = a.coursesWhen || {};
    Object.keys(a.coursesWhen).forEach(function (id) { if (!kept[trim(id)]) delete a.coursesWhen[id]; });
  }

  /* On a phone the flow's column is the scroll container (it ends above the fixed dock), so the
     top of the next question is the shell's top, not the window's. */
  function scrollToTop() {
    var host = state.host;
    if (host && host.scrollTop) {
      try { host.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { host.scrollTop = 0; }
    }
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { /* no smooth scroll */ }
  }

  function advance() {
    tidyAnswers();
    var qs = questionsFor(state.answers, state.ctx);
    var at = state.current ? indexOfId(qs, state.current) : -1;
    var seen = state.answers.seen || {};
    var nextId = '';
    /* The next question that still has something to ask: a page already answered - by him, or by
       the level he gave at sign-up - is passed over rather than shown and then stepped through. */
    for (var i = at + 1; i < qs.length; i++) {
      if (seen[qs[i].id] || (!state.answers.revisit && isAnswered(qs[i], state.answers))) continue;
      nextId = qs[i].id;
      break;
    }
    state.current = nextId;
    writeDraft();
    render();
    scrollToTop();
  }

  function goBack() {
    var qs = questionsFor(state.answers, state.ctx);
    var at = state.current ? indexOfId(qs, state.current) : -1;
    if (at <= 0) return;
    state.current = qs[at - 1].id;
    writeDraft();
    render();
  }

  /* ── the plan screen ─────────────────────────────────────────────────────*/
  /* What he typed that the catalogue does not hold. A gap is recorded, not dropped and not
     rounded to the nearest row: the field he typed stays in his own words on his answers, it never
     becomes a track, a step, a course or a plan row, and the verdict names it once. */
  function gapsFor(answers, ctx) {
    var a = answers || blankAnswers();
    var known = {};
    ((ctx && ctx.catalogue) || []).forEach(function (c) {
      var t = trim(c && c.track);
      if (!t) return;
      known[lower(t)] = 1;
      known[lower(labelOf(t, ctx))] = 1;
    });
    var gaps = [];
    (a.areasText || []).forEach(function (v) {
      var w = trim(v);
      if (w && !known[lower(w)]) gaps.push(w);
    });
    /* a typed job title is a posting the index does not hold: kept, never scored */
    if (trim(a.jobText)) gaps.push(trim(a.jobText));
    return uniq(gaps);
  }

  function renderPlan() {
    var a = state.answers;
    var plan = planFor(a, state.ctx);
    /* The plan exists the moment the questions end, not when the offer below is pressed. The offer
       says "your roadmap opens on <track> with these N steps", and a promise the account does not
       hold is exactly what this page was reported for. The rule that builds it is the canvas's own
       (frontend/js/roadmap-seed.js), so what is written here is the plan the canvas would draw for
       the same track. */
    writePlanToAccount(plan);
    var checks = checkpointsFor(plan);
    var host = state.host;
    var card = el('div', 'ob-card ob-card-plan');

    var head = el('div', 'ob-head');
    head.appendChild(el('p', 'ob-count', 'Your result'));
    card.appendChild(head);
    card.appendChild(el('h1', 'ob-q', esc(plan.trackLabel)));

    /* THE VERDICT. He asked for the result to say who this person is, not only to hand over a
       table: the track, where he starts, what he already covers and what is still missing, all of
       it read off the plan and the catalogue. Every line here is a fact about the same data the
       steps below print. */
    var verdict = el('div', 'ob-verdict');
    var ahead = plan.layers.filter(function (l) { return !l.covered; });
    var behind = plan.layers.filter(function (l) { return l.covered; });
    if (!plan.authored) {
      verdict.appendChild(el('p', 'ob-verdict-lead', 'This track has no written path yet, so there is no verdict to give you about where you start. What the catalogue holds in it is below.'));
    } else if (!plan.startLayer) {
      verdict.appendChild(el('p', 'ob-verdict-lead', 'You already cover every step of this path. Here it is in full, so you can see what it holds.'));
    } else {
      /* "you start at step 2" while step 3 is also behind you read as a contradiction. The true
         statement is which step is the next one ahead, named, plus how many of the whole path are
         already covered - and the steps below mark each one the same way. */
      var firstAhead = ahead[0];
      var basis = a.cvBasis
        ? 'From the CV you gave us: ' + esc(a.cvBasis.file) + ' named ' +
          (a.cvBasis.named.length ? a.cvBasis.named.join(', ') : a.cvBasis.skills.join(', ')) +
          ', and that puts you in ' + esc(plan.trackLabel) + '. '
        : '';
      /* the count and the noun agree: one step IS behind you, two steps ARE */
      var behindWords = behind.length
        ? ' ' + behind.length + ' of the ' + plan.layers.length + ' steps ' + (behind.length === 1 ? 'is' : 'are') + ' already behind you.'
        : '';
      var levelWords = LEVEL_WORDS[lower(a.level)];
      verdict.appendChild(el('p', 'ob-verdict-lead',
        basis + 'The next step ahead of you is step ' + firstAhead.n + ', ' + firstAhead.name + '.' + behindWords
        + (levelWords ? ' You told us at sign-up that you are ' + levelWords + '.' : '')));
    }
    var gaps = gapsFor(a, state.ctx);
    if (gaps.length) {
      verdict.appendChild(el('p', 'ob-verdict-gaps', 'Not in the catalogue yet, kept in your own words: ' + esc(gaps.join(', ')) + '.'));
    }

    if (plan.authored) {
      var cols = el('div', 'ob-verdict-cols');
      var have = el('div', 'ob-verdict-col');
      have.appendChild(el('p', 'ob-verdict-label', 'Behind you'));
      var haveList = el('ul', 'ob-verdict-list');
      if (behind.length) {
        behind.forEach(function (l) {
          haveList.appendChild(el('li', '', esc(l.name) + (l.coveredBy.length ? ' <span class="ob-verdict-because">· ' + esc(l.coveredBy.join(', ')) + '</span>' : '')));
        });
      } else {
        haveList.appendChild(el('li', 'ob-verdict-none', 'Nothing yet. You start at the first step.'));
      }
      have.appendChild(haveList);
      cols.appendChild(have);

      var missing = el('div', 'ob-verdict-col');
      missing.appendChild(el('p', 'ob-verdict-label', 'Still ahead'));
      var missList = el('ul', 'ob-verdict-list');
      ahead.forEach(function (l) { missList.appendChild(el('li', '', esc(l.name))); });
      if (!ahead.length) missList.appendChild(el('li', 'ob-verdict-none', 'Nothing. The path is covered.'));
      missing.appendChild(missList);
      cols.appendChild(missing);
      verdict.appendChild(cols);

      /* what the jobs behind this path ask for that he has not claimed: the catalogue's own
         postings, counted the same way the skills question counts them */
      var claimed = {};
      (a.skills || []).forEach(function (k) { claimed[lower(k)] = 1; });
      var jobPicked = trim(a.job) ? trim(a.job).split('|') : [];
      var jobWanted = jobSkills(a, state.ctx).filter(function (k) { return !claimed[lower(k)]; }).slice(0, 6);
      if (jobPicked.length && jobWanted.length) {
        verdict.appendChild(el('p', 'ob-verdict-gaps',
          'The job you picked, ' + esc(jobPicked[0]) + (jobPicked[1] ? ' at ' + esc(jobPicked[1]) : '') +
          ', asks for ' + esc(jobWanted.join(', ')) + ', which you have not claimed yet.'));
      } else {
        var pathSkills = postingsForPath(state.ctx.ladders, plan.track, state.ctx.postings).skills.map(function (x) { return x.skill; });
        var gaps = pathSkills.filter(function (k) { return !claimed[lower(k)]; }).slice(0, 6);
        if (gaps.length) {
          verdict.appendChild(el('p', 'ob-verdict-gaps', 'The postings behind this path also ask for ' + esc(gaps.join(', ')) + '.'));
        }
      }
    }
    card.appendChild(verdict);

    var lede;
    if (!plan.authored) {
      var cov = pathCoverage(state.ctx.catalogue, state.ctx.ladders);
      lede = 'HuntYourTrack has written a path for ' + cov.reached + ' of the ' + cov.total +
        ' track families in this catalogue. Below are ' + fmtN(plan.trackCourses) +
        ' courses the catalogue holds in this track; no order is claimed for them.';
    } else {
      lede = 'The path is ' + plan.layers.length + ' steps, from ' + plan.layers[0].name + ' to ' +
        plan.layers[plan.layers.length - 1].name + '. ' + fmtN(plan.trackCourses) +
        ' courses in the catalogue are in this track.';
    }
    card.appendChild(el('p', 'ob-lede', esc(lede)));

    var ol = el('ol', 'ob-plan');
    plan.layers.forEach(function (l) {
      var li = el('li', 'ob-step' + (l.covered ? ' is-covered' : ''));
      var head2 = el('div', 'ob-step-head');
      head2.appendChild(el('span', 'ob-step-n', esc(String(l.n))));
      var words = el('div', 'ob-step-words');
      words.appendChild(el('h2', 'ob-step-name', esc(l.name)));
      if (l.blurb) words.appendChild(el('p', 'ob-step-blurb', esc(l.blurb)));
      head2.appendChild(words);
      var countWords = l.freeOnly
        ? fmtN(l.total) + (l.total === 1 ? ' course' : ' courses') + ' · ' + fmtN(l.freeCount) + ' free'
        : fmtN(l.total) + (l.total === 1 ? ' course' : ' courses');
      head2.appendChild(el('span', 'ob-step-count', esc(countWords)));
      li.appendChild(head2);
      if (plan.authored && plan.startLayer && l.n === plan.startLayer) {
        li.appendChild(el('p', 'ob-start-here', 'You start here'));
      }

      if (l.covered) {
        li.appendChild(el('p', 'ob-covered', 'Behind you: ' + esc(l.coveredBy.join(', '))));
      } else if (!l.picks.length) {
        li.appendChild(el('p', 'ob-covered', 'No course in the catalogue matches this step in English.'));
      } else {
        if (l.freeOnly && !l.freeCount) {
          /* said above the courses, not instead of them: the answer was what he can afford, and a
             step with nothing free still has to show him what it holds */
          li.appendChild(el('p', 'ob-step-note', 'No free course matches this step. The courses below are paid.'));
        }
        var ul = el('ul', 'ob-courses');
        l.picks.forEach(function (c) {
          var row = el('li', 'ob-course');
          var link = el('a', 'ob-course-title');
          link.href = trim(c.enrollmentUrl) || trim(c.source_url);
          link.target = '_blank';
          link.rel = 'noopener';
          link.textContent = trim(c.title);
          row.appendChild(link);
          var under = el('span', 'ob-course-under');
          /* One shape for every row: the provider, then the cost. The platform used to ride along
             when it differed, which made one row "Coursera · PAID" and the next "Microsoft ·
             Coursera · PAID"; the link goes to the provider's own page, so the provider is the
             fact the line carries. */
          under.appendChild(el('span', 'ob-course-provider', esc(trim(c.provider))));
          /* the catalogue's own figure, printed only where it holds one, with the number of
             reviews behind it - never a rating of our own */
          if (c.rating) {
            under.appendChild(el('span', 'ob-course-rating', esc(String(c.rating) + (c.reviews ? ' · ' + fmtN(c.reviews) + ' reviews' : ''))));
          }
          var cost = costOf(c);
          if (cost) under.appendChild(el('span', cost === 'Paid' ? 'ob-course-paid' : 'ob-course-free', esc(cost)));
          row.appendChild(under);
          ul.appendChild(row);
        });
        li.appendChild(ul);
      }
      ol.appendChild(li);
    });
    card.appendChild(ol);

    if (plan.authored) {
      var cp = el('section', 'ob-checkpoints');
      cp.appendChild(el('h2', 'ob-checkpoints-title', 'Your checkpoints'));
      var cl = el('ol', 'ob-checkpoint-list');
      (checks.length ? checks : []).forEach(function (c) {
        cl.appendChild(el('li', 'ob-checkpoint', esc(c.name)));
      });
      if (!checks.length) cl.appendChild(el('li', 'ob-checkpoint', 'None left on this path.'));
      cp.appendChild(cl);
      cp.appendChild(el('p', 'ob-checkpoints-line', 'One checkpoint per step. Each is marked done in your roadmap\'s Done panel when you finish one of its courses.'));
      card.appendChild(cp);
    }

    if (plan.note) card.appendChild(el('p', 'ob-note', esc(plan.note)));

    /* THE OFFER, at the very end and after the result, not before it: the roadmap is the thing you
       build once the track is settled. */
    var offer = el('section', 'ob-offer');
    if (plan.authored && plan.startLayer) {
      offer.appendChild(el('h2', 'ob-offer-title', 'Build the roadmap that matches this'));
      offer.appendChild(el('p', 'ob-offer-line', 'Your roadmap opens on ' + esc(plan.trackLabel) + ' with these ' +
        plan.layers.length + ' steps, and each checkpoint is marked there as you finish it.'));
      var go = el('a', 'btn btn-primary');
      go.href = 'roadmap.html?track=' + encodeURIComponent(plan.track);
      go.textContent = 'Open my roadmap';
      offer.appendChild(go);
      var browse = el('a', 'ob-offer-link');
      browse.href = 'courses.html?track=' + encodeURIComponent(plan.track);
      browse.textContent = 'or browse the ' + fmtN(plan.trackCourses) + ' courses in this track first';
      offer.appendChild(browse);
    } else if (plan.authored) {
      /* The path exists and every step of it is behind him. Saying "no path has been written for
         this track" here - which is what the last branch said - contradicts the verdict three
         lines above it. */
      offer.appendChild(el('h2', 'ob-offer-title', 'Build the roadmap that matches this'));
      offer.appendChild(el('p', 'ob-offer-line', 'Every step of this path is already behind you, so the roadmap opens with all ' +
        plan.layers.length + ' marked done. It is where the record of finishing them lives.'));
      var doneGo = el('a', 'btn btn-primary');
      doneGo.href = 'roadmap.html?track=' + encodeURIComponent(plan.track);
      doneGo.textContent = 'Open my roadmap';
      offer.appendChild(doneGo);
      var doneBrowse = el('a', 'ob-offer-link');
      doneBrowse.href = 'courses.html?track=' + encodeURIComponent(plan.track);
      doneBrowse.textContent = 'or browse the ' + fmtN(plan.trackCourses) + ' courses in this track';
      offer.appendChild(doneBrowse);
    } else {
      offer.appendChild(el('h2', 'ob-offer-title', 'Start with the courses'));
      offer.appendChild(el('p', 'ob-offer-line', 'No path has been written for this track yet, so the roadmap would open empty. The catalogue holds ' + fmtN(plan.trackCourses) + ' courses in it.'));
      var see = el('a', 'btn btn-primary');
      see.href = 'courses.html?track=' + encodeURIComponent(plan.track);
      see.textContent = 'See the courses in this track';
      offer.appendChild(see);
    }
    card.appendChild(offer);

    /* THE CV, last: built from the answers above it, in the page, with no model behind it. */
    var cv = buildCv(a, state.ctx, plan, currentAccount());
    var cvBox = el('section', 'ob-cv');
    /* the title follows the same basis the verdict above it names: a CV he uploaded was not
       something he told us, it was something he gave us */
    cvBox.appendChild(el('h2', 'ob-cv-title', a.cvBasis ? 'Your CV, from the one you gave us' : 'Your CV, from what you told us'));
    if (!cv.sections.length) {
      cvBox.appendChild(el('p', 'ob-cv-line', 'There is not enough here yet to build one. Answer a few questions and it appears.'));
    } else {
      cvBox.appendChild(el('p', 'ob-cv-line', 'Every line comes from an answer you gave or a course in the catalogue. Nothing is written for you, and nothing you did not say is added.'));
      cvBox.appendChild(cvDocEl(cv));
      /* The document itself, printed from this page: the browser's own print to PDF needs no key,
         no network and no dependency, and a CV that arrives as a laid-out page is the thing a
         person can actually send. The .txt stays as the second door for anyone who wants it. */
      var printBtn = el('button', 'btn btn-primary');
      printBtn.type = 'button';
      printBtn.textContent = 'Open the CV as a page';
      printBtn.addEventListener('click', function () { printCv(plan); });
      cvBox.appendChild(printBtn);
      var dl = el('button', 'ob-cv-txt');
      dl.type = 'button';
      dl.textContent = 'or download the text (.txt)';
      dl.addEventListener('click', function () { downloadCv(cv.text); });
      cvBox.appendChild(dl);
      if (!trim((currentAccount() || {}).name)) {
        cvBox.appendChild(el('p', 'ob-cv-note', 'Your name is not on the account yet. Add it in Settings and it appears on the first line.'));
      }
    }
    card.appendChild(cvBox);

    var foot = el('div', 'ob-foot ob-foot-end');
    var again = el('button', 'ob-skip');
    again.type = 'button';
    again.textContent = 'Change an answer';
    again.addEventListener('click', function () {
      state.current = 'start';
      writeDraft();
      render();
    });
    foot.appendChild(again);
    foot.appendChild(el('span', 'ob-foot-pad'));
    card.appendChild(foot);

    var saved = el('p', 'ob-saved');
    card.appendChild(saved);

    host.innerHTML = '';
    host.appendChild(card);
    saveAnswers(plan).then(function (how) {
      /* The account has a column for three of these answers (starting path, career track, skills);
         the plan and the CV are this browser's copy of them. Saying "saved to your account" over
         all four would be a claim the account cannot back on the next page, so the line names what
         went where. */
      if (how === 'account') saved.textContent = 'Your path, your track and your skills are saved to your account. The plan and the CV stay in this browser.';
      else if (how === 'browser-signed-in') saved.textContent = 'Kept in this browser: the account did not take your path, track and skills just now, so they are on this page and not on it.';
      else if (how === 'browser') saved.textContent = 'Kept in this browser. Sign in to keep your path, track and skills with your account.';
      else saved.textContent = 'Could not save this. Nothing was written.';
    });
    scrollToTop();
  }

  function currentAccount() {
    try {
      if (window.HYT_CATALOG && typeof window.HYT_CATALOG.getCurrentUser === 'function') {
        var u = window.HYT_CATALOG.getCurrentUser();
        if (u) {
          return {
            name: trim(u.name || u.fullName),
            email: trim(u.email),
            faculty: trim(u.faculty),
            department: trim(u.department)
          };
        }
      }
    } catch (e) { /* no session */ }
    return { name: '', email: '', faculty: '', department: '' };
  }

  /* Sign-up asked for a faculty, so the education line starts with it filled in and he types over
     it. The university is not filled in: the account has never been told one, and a guessed one
     would be a fact nobody gave us. */
  function studySeed() {
    var who = currentAccount();
    if (!trim(who.faculty)) return '';
    var label = (state.ctx && state.ctx.facultyLabel) ? state.ctx.facultyLabel(who.faculty) : who.faculty;
    return trim(label);
  }

  /* The CV as a page. It is rendered into a node that only exists for print, then the browser's
     own print dialog opens: save as PDF from there. Nothing is uploaded and no library is loaded.
     The document repeats the same traced lines as the text file, laid out as a CV: a name, a line
     of contact, then one section per thing he actually has. */
  function printCv(plan) {
    try {
      var who = currentAccount();
      var cv = buildCv(state.answers, state.ctx, plan, who);
      var doc = document.getElementById('ob-cv-print');
      if (!doc) {
        doc = el('div', 'ob-cv-print');
        doc.id = 'ob-cv-print';
        document.body.appendChild(doc);
      }
      doc.innerHTML = '';
      var head = el('header', 'ob-print-head');
      head.appendChild(el('h1', 'ob-print-name', esc(trim(cv.head.name) || 'Your name')));
      if (cv.head.line.length) head.appendChild(el('p', 'ob-print-line', esc(cv.head.line.join(' · '))));
      doc.appendChild(head);
      cv.sections.forEach(function (sec) {
        var block = el('section', 'ob-print-section');
        block.appendChild(el('h2', 'ob-print-h', esc(sec.title)));
        var ul = el('ul', 'ob-print-list');
        sec.items.forEach(function (it) { ul.appendChild(el('li', '', esc(it.text))); });
        block.appendChild(ul);
        doc.appendChild(block);
      });
      doc.appendChild(el('p', 'ob-print-foot', 'Built from your own answers and the HuntYourTrack catalogue, in this browser. Nothing here was written for you.'));
      window.print();
    } catch (e) { /* a browser that will not print still shows the text above */ }
  }

  /* a text file made in the page: no server, no upload, nothing leaves this tab */
  function downloadCv(text) {
    try {
      var blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      var who = currentAccount();
      var slug = trim(who.name) ? trim(who.name).replace(/[^\w\s-]+/g, '').replace(/\s+/g, '-') : 'my';
      a.href = url;
      a.download = slug + '-cv.txt';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    } catch (e) { /* a browser that will not download still shows the text */ }
  }

  /* Whether this page was opened to change answers already on the account. Read from the address
     rather than from a flag in storage, so a reload of the edit link edits and a reload of the
     plain one resumes. */
  function editRequested() {
    try {
      return /(^|[?&])edit=1(&|$)/.test(String(window.location.search || ''));
    } catch (e) { return false; }
  }

  function signedInNow() {
    try {
      return !!(window.HYT_CATALOG && window.HYT_CATALOG.isAuthenticated && window.HYT_CATALOG.isAuthenticated());
    } catch (e) { return false; }
  }

  /* The answers, written where the product already keeps them: the three fields the account has a
     column for (path, career track, skills) go through catalog-store's one writer, which pushes
     them to the account when there is a session and keeps them pending when there is not. */
  /* The track this browser last looked at on the roadmap, forgotten because the student has just
     answered the questions again. roadmap-graph.js keeps that preference on purpose - a student
     who switched track to browse should find it where they left it - and the rule there is that a
     remembered track outranks the account's answer. An edit here is the later deliberate act, so
     on the browser where it happened the local choice is the one that stops being true; another
     browser never had this preference and already follows the account. The key is built the way
     roadmap-graph.js builds it (trackMemoryKey = 'hyt_roadmap_track::' + userKey, the account's
     id or address, reduced to the characters a storage key keeps) because that module is not
     loaded on this page and this is the one thing needed from it. */
  function forgetRoadmapTrack() {
    try {
      var raw = window.sessionStorage.getItem('hyt_session_user')
        || window.localStorage.getItem('hyt_session_user')
        || window.localStorage.getItem('hyt_mock_user')
        || window.localStorage.getItem('hyt_user');
      if (!raw) return;
      var id = raw;
      try {
        var u = JSON.parse(raw);
        if (u && typeof u === 'object') id = u.id || u.userId || u.email || u.username || 'guest';
        else if (typeof u === 'string') id = u;
      } catch (e) { /* a plain string id */ }
      id = String(id || 'guest').replace(/[^A-Za-z0-9._@-]/g, '_').slice(0, 80) || 'guest';
      window.localStorage.removeItem('hyt_roadmap_track::' + id);
    } catch (e) { /* no store, no preference */ }
  }

  function saveAnswers(plan) {
    var a = state.answers;
    var payload = {
      faculty: '',
      path: a.start === 'nothing' ? 'beginner' : 'experienced',
      recommendedTrack: plan.track || '',
      skills: a.skills || []
    };
    try {
      if (!(window.HYT_CATALOG && window.HYT_CATALOG.saveOnboardingPrefs)) return Promise.resolve('browser');
      window.HYT_CATALOG.saveOnboardingPrefs(payload);
    } catch (e) {
      return Promise.resolve('failed');
    }
    if (!signedInNow()) return Promise.resolve('browser');
    forgetRoadmapTrack();
    /* The line under the plan says the account holds these answers, so it is printed after the
       account has answered rather than when the send is queued: pushOnboarding is best-effort and
       resolves null when the write did not land, and "saved to your account" over a send that
       failed is the claim this page must not make. */
    var push = (window.HYT_CATALOG && typeof window.HYT_CATALOG.pushOnboarding === 'function')
      ? window.HYT_CATALOG.pushOnboarding(payload)
      : null;
    return Promise.resolve(push)
      .then(function (stored) { return stored ? 'account' : 'browser-signed-in'; })
      .catch(function () { return 'browser-signed-in'; });
  }

  /* How much of the screen the bar above the flow takes, as a number the stylesheet can subtract.
     The dock at the bottom is reserved the same way in the stylesheet; this is the other end. */
  function measureTop() {
    try {
      var host = state.host;
      /* The bar is the site's own, drawn into a host element rather than written into this page,
         so it is found by what it is - the top bar - and not by being the element just above the
         flow. The walk up the previous siblings stays as the fallback for a page that still
         writes its header inline. */
      var bar = document.querySelector('.hyt-ws-topbar, header');
      if (!bar) {
        bar = host && host.previousElementSibling;
        while (bar && bar.tagName !== 'HEADER') bar = bar.previousElementSibling;
      }
      var top = bar ? Math.round(bar.getBoundingClientRect().bottom) : 0;
      if (top > 0) document.documentElement.style.setProperty('--ob-shell-top', top + 'px');
    } catch (e) { /* no bar, no offset */ }
  }

  function mount(opts) {
    state.host = (opts && opts.host) || document.getElementById('onboarding-host');
    if (!state.host) return Promise.resolve(null);
    measureTop();
    try { window.addEventListener('resize', measureTop); } catch (e) { /* no window */ }
    var draft = readDraft();
    if (draft) {
      state.current = trim(draft.current);
      state.answers = draft;
    }
    /* ?edit=1 is how the Settings card opens this page once there are answers to change: the flow
       is walked from the first question, nothing is passed over for being answered, and the
       progress this browser kept from the last sitting is not resumed. The plain address keeps
       the behaviour the sign-up hand-off relies on - resume, and skip what sign-up already asked. */
    if (editRequested()) {
      state.answers.seen = {};
      state.current = '';
      state.answers.revisit = true;
    }
    /* The level sign-up asked is applied before the first question is drawn, so the question it
       answers is never shown and then withdrawn. */
    seedLevel();
    render();
    /* The catalogue and the account are read side by side: the questions need the catalogue, and
       the account's own three answers are seeded once both are in hand, so a student re-answering
       on a second device opens on what the account already says rather than on a blank sheet. */
    return Promise.all([loadContext(), readStoredAnswers()]).then(function (res) {
      var ctx = res[0];
      state.ctx = ctx;
      seedStoredAnswers(res[1]);
      /* The draft is keyed by the signed-in address, and the session is not known until the
         catalogue has loaded, so the level sign-up wrote is picked up here rather than being
         missed by a read that happened before the page knew who was reading it. */
      if (!trim(state.answers.level)) {
        var late = readDraft();
        if (late && trim(late.level)) {
          state.answers.level = late.level;
          seedLevel();
        }
      }
      render();
      return ctx;
    }).catch(function (err) {
      state.host.innerHTML = '<div class="ob-card"><p class="ob-loading">The catalogue could not be read, so the questions cannot be asked. ' +
        'Open this page from the site root rather than from the file system.</p></div>';
      throw err;
    });
  }

  return {
    /* the pure half, held by tests/onboarding-flow.test.js */
    MAX_AREAS: MAX_AREAS,
    blankAnswers: blankAnswers,
    trackCounts: trackCounts,
    trackOptions: trackOptions,
    areaGroups: areaGroups,
    ladderFor: ladderFor,
    layersOf: layersOf,
    layerCourses: layerCourses,
    rankPicks: rankPicks,
    postingsForPath: postingsForPath,
    skillsOfCourses: skillsOfCourses,
    skillsFromWords: skillsFromWords,
    questionsFor: questionsFor,
    nextQuestion: nextQuestion,
    chosenTrack: chosenTrack,
    planFor: planFor,
    gapsFor: gapsFor,
    checkpointsFor: checkpointsFor,
    buildCv: buildCv,
    analyseCvText: analyseCvText,
    pathCoverage: pathCoverage,
    storedAnswersOf: storedAnswersOf,
    /* the page */
    mount: mount,
    get state() { return state; }
  };
}));
