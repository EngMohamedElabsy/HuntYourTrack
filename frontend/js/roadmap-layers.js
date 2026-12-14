/* HuntYourTrack · the roadmap's layers, and the one rule that keeps them honest.
 *
 * A ladder is authored data (frontend/data/track-ladders.json): for a track family
 * HuntYourTrack has written a path for, an ordered list of layers, each with a name, a
 * blurb, and a title pattern the canvas uses to find the catalogue's courses that belong
 * there. The file says what it is in its own meta: our recommendation, not a requirement
 * and not a provider syllabus. This module reads it and nothing else.
 *
 * What the catalogue does NOT carry is a layer per course. A course row has a track
 * family, skills, a level and a provider; nothing on it says "this is layer 3". So this
 * file never assigns a layer to a course. A layer on a box is either the authored step
 * the box is (a layer the ladder itself names) or a layer the student chose for their own
 * box. A course the student searched for starts with no layer, and the canvas says so.
 *
 * The layout is here rather than in the canvas because it is arithmetic, not drawing:
 * given bands and box heights it returns the same coordinates every time, and a test can
 * hold it to that without a browser.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HYT_ROADMAP_LAYERS = api;
}(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var GUTTER = 48;       /* the trunk: every band starts to the right of it */
  var PAD = 20;          /* inside a band, before the first box */
  var BAND_GAP = 20;     /* between two bands */
  var NODE_GAP = 20;     /* between two boxes in one band */
  var HEAD = 88;         /* the layer's own header inside its band */
  var BOTTOM = 16;       /* breathing room under the last row of a band */

  function list(data) {
    return (data && Array.isArray(data.tracks)) ? data.tracks : [];
  }

  /* The authored ladder a catalogue track value answers to, or null. One value is claimed
     by one ladder: a value named twice is a data defect, and the first one wins here the
     same way it wins in the canvas. */
  function ladderFor(data, track) {
    var all = list(data);
    var want = String(track || '').trim();
    if (!want) return null;
    for (var i = 0; i < all.length; i++) {
      if ((all[i].courseTracks || []).indexOf(want) >= 0) return all[i];
    }
    /* A plan can be stored under the family's own id ("data-ai") instead of one of the course
       tracks it covers, and then the canvas drew that family's authored ladder while this lookup
       answered "no ladder": the band above the boxes read "Data Ai" and "This track family has no
       authored path on file, so this roadmap is what you put in it", directly over fourteen boxes
       the ladder had just placed. The family id is a name for this ladder too. */
    for (var j = 0; j < all.length; j++) {
      if (String(all[j].id || '').trim() === want) return all[j];
    }
    return null;
  }

  /* What the tree draws at its root, and the layers under it. `authored: false` is not an
     error state and not a reason to invent five steps: a family nobody has written a path
     for gets one band that says so. */
  function layersFor(data, track) {
    var L = ladderFor(data, track);
    if (!L) {
      return {
        authored: false,
        family: { id: '', name: '', tagline: '' },
        layers: [],
        authoredFamilies: list(data).length
      };
    }
    var seen = {};
    var layers = (L.layers || []).filter(function (l) {
      var n = Number(l && l.n);
      if (!isFinite(n) || n <= 0 || seen[n]) return false;
      seen[n] = 1;
      return true;
    }).map(function (l) {
      /* The step's courses, in the order the ladder puts them. A ladder authored before the
         steps existed names none, and the layer's pattern is all it has: the caller asks
         layerCourses for that case rather than this function inventing a list. */
      var steps = (Array.isArray(l.steps) ? l.steps : []).filter(function (s) {
        return s && String(s.course || '').trim();
      }).map(function (s) {
        return { course: String(s.course).trim(), title: String(s.title || ''), provider: String(s.provider || '') };
      });
      return {
        n: Number(l.n),
        name: String(l.name || ('Layer ' + l.n)),
        blurb: String(l.blurb || ''),
        steps: steps,
        fork: !!l.fork && steps.length > 1
      };
    }).sort(function (a, b) { return a.n - b.n; });
    return {
      authored: true,
      family: { id: String(L.id || ''), name: String(L.name || ''), tagline: String(L.tagline || '') },
      layers: layers,
      authoredFamilies: list(data).length
    };
  }

  /* ── the courses a step holds ─────────────────────────────────────────────
     One rule, read by the roadmap's canvas and by the onboarding plan, so a count on one
     surface is the count on the other.

     An authored ladder names its steps: the catalogue ids, in the order the path takes them,
     which is what makes a step a step rather than a word a title happens to contain. A ladder
     written before the steps existed names none and its layer's title pattern decides, which is
     how the seven original paths still draw.

     A named course that no longer resolves is dropped here rather than drawn: the catalogue is
     the only thing that decides whether a course exists, and scripts/ci/verify-track-ladders.js
     is what keeps a ladder from naming one that does not. */
  function layerCourses(layer, rows, byId) {
    var list = (layer && Array.isArray(layer.steps)) ? layer.steps : [];
    var catalogue = Array.isArray(rows) ? rows : [];
    if (list.length) {
      var out = [];
      for (var i = 0; i < list.length; i++) {
        var id = String((list[i] && list[i].course) || '');
        var row = byId ? byId(id) : null;
        if (!row) {
          for (var j = 0; j < catalogue.length; j++) {
            if (String(catalogue[j] && catalogue[j].id) === id) { row = catalogue[j]; break; }
          }
        }
        if (row) out.push(row);
      }
      return out;
    }
    var pats = (((layer && layer.match) || {}).any || []).map(function (p) {
      try { return new RegExp(p, 'i'); } catch (e) { return null; }
    }).filter(Boolean);
    if (!pats.length) return [];
    return catalogue.filter(function (c) {
      var t = String((c && c.title) || '');
      for (var k = 0; k < pats.length; k++) if (pats[k].test(t)) return true;
      return false;
    });
  }

  /* The layer a box belongs to, or null when nothing in the data says. A step box is its
     layer; an own box carries the layer its student picked; a catalogue course carries
     none, because the catalogue has none. */
  function layerOfBox(box) {
    if (!box) return null;
    if (box.step && isFinite(Number(box.layer)) && Number(box.layer) > 0) return Number(box.layer);
    if (box.own && isFinite(Number(box.layer)) && Number(box.layer) > 0) return Number(box.layer);
    return null;
  }

  /* ── what a plan may recommend ─────────────────────────────────────────────
     The surface is English, so a course the catalogue records in another language is not a course
     either surface may put on a plan. One definition, read by the onboarding plan and by this
     canvas: a step that counted a Hebrew or Portuguese row while the plan refused to print it
     would show two numbers for one step. Nineteen rows also carry language "English" and a title
     that names another language ("... em Português Brasileiro"), which is a defect in the
     catalogue; a row whose own title says otherwise is not recommended here whatever its language
     field says. */
  var OTHER_LANGUAGE_IN_TITLE = /portugu[eê]s|espa[nñ]ol|fran[cç]ais|deutsch|italiano|t[uü]rk[cç]e|\u0440\u0443\u0441\u0441\u043a|\u0627\u0644\u0639\u0631\u0628\u064a\u0629|\u05e2\u05d1\u05e8\u05d9\u05ea|\u65e5\u672c\u8a9e|\u4e2d\u6587|\ud55c\uad6d\uc5b4|\u0939\u093f\u0928\u094d\u0926\u0940/i;

  function planEligible(row) {
    if (!row) return false;
    if (String(row.language || '').trim().toLowerCase() !== 'english') return false;
    return !OTHER_LANGUAGE_IN_TITLE.test(String(row.title || ''));
  }

  /* A course row that carried a layer would make the tree a claim about the catalogue. It
     does not, and this is the check that says so out loud rather than by habit. */
  function catalogueCarriesLayers(courses) {
    var rows = Array.isArray(courses) ? courses : [];
    for (var i = 0; i < rows.length; i++) {
      if (rows[i] && rows[i].layer !== undefined && rows[i].layer !== null) return true;
    }
    return false;
  }

  /* ── the layout ──────────────────────────────────────────────────────────────
     Bands are full-width rows, a box belongs to exactly one band, and a band is as tall as
     its tallest row. Input is data, output is coordinates: no measuring, no DOM. */
  /* One wrap for both measuring and painting: a line is never measured by one rule and painted by
     another, which is how the layer name and its count ended up on the same baseline. */
  function wrapLines(text, width) {
    var chars = Math.max(12, Math.floor((Number(width) || 0) / 6.2));
    var words = String(text || '').split(/\s+/).filter(Boolean);
    var lines = [];
    var line = '';
    words.forEach(function (w) {
      if (line && (line + ' ' + w).length > chars) { lines.push(line); line = w; }
      else line = line ? line + ' ' + w : w;
    });
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  }

  var EMPTY_HINT = 'Put a box in this layer with the Layer menu on any course card, or add one of your own.';

  /* The sentence a roadmap says when it has nothing on it. One definition, because the plan band
     reserves room for the wrapped lines and the draw paints them: two copies of this string is how
     the first cut of this change sized a band for one line and painted three. */
  var EMPTY_PLAN = 'Nothing here yet. Add a box of your own, or search a course above.';

  function layout(opts) {
    var o = opts || {};
    /* The floor is the narrowest canvas this layout will draw into. At 320 a 375px phone (298px
       canvas) got bands 22px wider than the surface, so the track family's right-hand line and
       every layer count were drawn past the edge with nothing to scroll to. The layout gets the
       width it is given; 220 is where a card stops being a card. */
    var width = Math.max(220, Math.round(Number(o.width) || 900));
    var nodeW = Math.max(180, Math.round(Number(o.nodeW) || 360));
    /* a phone has no room for the desktop gutter: the trunk moves in and the band keeps
       enough width for one card, which is what a phone shows anyway */
    var gutter = Math.max(16, Math.round(Number(o.gutter) || GUTTER));
    var pad = Math.max(8, Math.round(Number(o.pad) || PAD));
    var layers = Array.isArray(o.layers) ? o.layers : [];
    var boxes = Array.isArray(o.boxes) ? o.boxes : [];
    var authored = o.authored !== false && layers.length > 0;

    var byLayer = {};
    var loose = [];
    boxes.forEach(function (b) {
      var n = Number(b.layer);
      if (isFinite(n) && n > 0) {
        if (!byLayer[n]) byLayer[n] = [];
        byLayer[n].push(b);
      } else {
        loose.push(b);
      }
    });

    var cols = Math.max(1, Math.floor((width - gutter - pad * 2 + NODE_GAP) / (nodeW + NODE_GAP)));
    var y = 0;
    var bands = [];
    var pos = {};

    /* A plan band's header is as tall as the sentence it will paint, measured by the same wrap the
       draw uses. It used to be the constant HEAD + 26 = 114, which assumed one line; at 44 characters
       the sentence is always four lines on a narrow band, so its last ink landed 15px inside the
       first card. A constant taller header would just be wrong somewhere else. */
    /* The Add button a band can carry is HTML drawn over the canvas, not part of the SVG, so the
       layout has to leave it room by hand. Measured on the real surface, .btn.btn-sm is 44px tall
       and the draw puts its top 44px below the last line of the band's own text. */
    var ADD_BTN = 44, ADD_GAP = 8;

    /* Room under a plan band's sentence for its empty state: the draw puts EMPTY_PLAN 22px below
       the last line of the sentence, wraps it to the band, and the Add button 22px below that.
       planHead already carries the sentence, so this is only what comes after it. */
    function planEmptyRoom(textW) {
      var n = wrapLines(EMPTY_PLAN, textW).length;
      return 15 + (n - 1) * 17 + 22 + ADD_BTN + ADD_GAP;
    }

    /* A band's header is as tall as the text it will paint, measured by the same wrap the draw uses.
       A layer band carries its name at 48 and its blurb from 66 in 17px lines, then the count and,
       when the band is empty, the hint below that. A band whose boxes are steps draws none of it -
       only the kicker and the count - so it keeps the constant HEAD. This used to answer HEAD for
       every authored band, which made the measurement below unreachable in the one case it was
       written for: an authored layer band kept 88px while the wrapped blurb and hint needed 170. */
    function bandHead(band, hasStep) {
      var kind = band && band.kind;
      if ((kind === 'layer' || kind === 'loose') && !hasStep) {
        var textW = band.w - pad * 2;
        var lines = band.blurb ? wrapLines(band.blurb, textW).length : 0;
        var tail = band.empty ? 24 + wrapLines(EMPTY_HINT, textW).length * 17 : 22;
        return Math.max(HEAD, 66 + Math.max(1, lines) * 17 + tail);
      }
      if (authored) return HEAD;
      return Math.max(HEAD + 26, Number(o.planHead) || 0) || HEAD + 26;
    }

    function place(band, items) {
      band.x = gutter;
      band.y = y;
      band.w = width - gutter;
      band.boxes = [];
      band.empty = !items.length;
      var hasStep = items.some(function (b) { return !!b.step; });
      if (!items.length) {
        /* the header carries everything the band paints; the plan band is the one band with a
           button under its text, so it is the one band that asks for more than its header */
        band.h = bandHead(band, false) + (band.kind === 'plan' ? planEmptyRoom(band.w - pad * 2) : 0);
        y += band.h + BAND_GAP;
        return;
      }
      var rows = [];
      for (var i = 0; i < items.length; i += cols) rows.push(items.slice(i, i + cols));
      var rowY = y + bandHead(band, hasStep);
      rows.forEach(function (row) {
        var rowH = 0;
        row.forEach(function (b) { rowH = Math.max(rowH, Number(b.h) || 140); });
        row.forEach(function (b, c) {
          pos[b.id] = { x: gutter + pad + c * (nodeW + NODE_GAP), y: rowY };
          band.boxes.push({ id: b.id, step: !!b.step, x: pos[b.id].x, y: rowY, w: nodeW, h: Number(b.h) || 140 });
        });
        rowY += rowH + NODE_GAP;
      });
      band.h = (rowY - NODE_GAP + BOTTOM) - y;
      y += band.h + BAND_GAP;
    }

    if (authored) {
      /* A plan with an authored ladder but nothing on it still has to say it is empty: the per-layer
         counts are not a statement about the plan, and on a cleared roadmap they were the only thing
         speaking. The notice band goes above the family band so it is the first thing read. */
      if (o.notice) {
        var notice = { kind: 'notice', boxes: [], x: gutter, y: 0, w: width - gutter };
        /* 30 to the first line, 14 from the last line to the button, then the button itself */
        notice.h = 30 + wrapLines(o.notice, notice.w - pad * 2).length * 17 + 14 + ADD_BTN + ADD_GAP;
        bands.push(notice);
        y = notice.h + BAND_GAP;
      }
      /* the family's tagline wraps under its name, so the root band grows with it. When the plan
         is empty and the ladder is only an offer, it also has to hold the sentence that says so
         and the button under it: the draw puts that sentence 12px below the tagline and the button
         14px below the sentence, and this is the room it needs. */
      var taglineLines = o.familyTagline ? wrapLines(o.familyTagline, width - gutter - pad * 2).length : 1;
      var offerRoom = 0;
      if (o.rootEmpty) {
        var offerLines = wrapLines(o.rootEmpty, width - gutter - pad * 2).length;
        offerRoom = 12 + offerLines * 17 + 14 + ADD_BTN + ADD_GAP;
      }
      var root = { kind: 'root', boxes: [], x: gutter, y: y, w: width - gutter, h: 96 + Math.max(0, taglineLines - 1) * 17 + offerRoom };
      bands.push(root);
      /* from the root's own top, not from 0: a notice above it already moved the root down, and
         resetting y to root.h dropped the notice's height from every band below it */
      y = root.y + root.h + BAND_GAP;
      layers.forEach(function (l) {
        var band = { kind: 'layer', n: l.n, name: l.name, blurb: l.blurb };
        place(band, byLayer[l.n] || []);
        bands.push(band);
      });
    } else {
      var only = { kind: 'plan', name: o.familyName || 'Your plan', blurb: o.familyTagline || '' };
      place(only, boxes);
      bands.push(only);
    }

    if (loose.length && authored) {
      var spare = { kind: 'loose', name: 'No layer yet', blurb: 'Courses you added by search, and records you finished: the catalog does not put either in a layer, so you pick where a course belongs.' };
      place(spare, loose);
      bands.push(spare);
    }

    return {
      width: width,
      height: Math.max(120, y - BAND_GAP),
      bands: bands,
      pos: pos,
      cols: cols,
      gutter: gutter,
      pad: pad,
      authored: authored
    };
  }

  return {
    GUTTER: GUTTER, PAD: PAD, BAND_GAP: BAND_GAP, NODE_GAP: NODE_GAP, HEAD: HEAD,
    planEligible: planEligible,
    ladderFor: ladderFor,
    layersFor: layersFor,
    layerCourses: layerCourses,
    layerOfBox: layerOfBox,
    catalogueCarriesLayers: catalogueCarriesLayers,
    layout: layout,
    wrapLines: wrapLines,
    EMPTY_HINT: EMPTY_HINT,
    EMPTY_PLAN: EMPTY_PLAN
  };
}));
