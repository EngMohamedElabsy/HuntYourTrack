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
  var NODE_GAP = 14;     /* between two boxes in one band */
  var HEAD = 76;         /* the layer's own header inside its band: the kicker, the layer's
                          name and its count, then the first row of boxes close under them */
  var BOTTOM = 12;       /* breathing room under the last row of a band */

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

  /* Which boxes a ladder claims and which it does not. One rule for both views: a box that names a
     layer belongs to that layer, and everything else - a course he added by search, a record he
     finished, a box he typed - is unclaimed. Unclaimed boxes keep the order the plan holds them in,
     and neither view is allowed to ask where a box came from: the id and its place in the plan are
     all this reads. The views decide the geometry (rows in a band, a column each on the shelf);
     this decides the grouping, so a box that is third on the shelf is third in the band. */
  function groupByLayer(boxes) {
    var byLayer = {};
    var loose = [];
    (Array.isArray(boxes) ? boxes : []).forEach(function (b) {
      var n = Number(b && b.layer);
      if (isFinite(n) && n > 0) {
        if (!byLayer[n]) byLayer[n] = [];
        byLayer[n].push(b);
      } else {
        loose.push(b);
      }
    });
    return { byLayer: byLayer, loose: loose };
  }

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
    /* `offerOnly` is a board that has a ladder to offer and nothing on it yet: the family card is
       laid out and its layers are not. A band per layer on a plan holding none of them drew the
       whole ladder before the person had put anything on the board, so the layers wait for the
       first box. */
    var authored = o.authored !== false && (layers.length > 0 || !!o.offerOnly);

    var grouped = groupByLayer(boxes);
    var byLayer = grouped.byLayer;
    var loose = grouped.loose;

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
      /* The sentence that says what the board is not drawing is measured here, by the same wrap the
         draw uses, so the band is never sized for one line and painted with two. */
      /* A narrow canvas cannot hold the count beside the family name, and the draw puts it on its
         own line under the tagline instead of dropping it - so the room is reserved here, by the
         same wrap, and the note and the offer below it move down by it. */
      var countLines = (width - gutter < 620 && o.rootCount)
        ? wrapLines(String(o.rootCount), width - gutter - pad * 2) : [];
      var countRoom = countLines.length * 17;
      var noteLines = o.rootNote ? wrapLines(String(o.rootNote), width - gutter - pad * 2) : [];
      var noteRoom = noteLines.length ? 12 + noteLines.length * 17 : 0;
      var root = {
        kind: 'root', boxes: [], x: gutter, y: y, w: width - gutter,
        h: 96 + Math.max(0, taglineLines - 1) * 17 + countRoom + noteRoom + offerRoom,
        note: String(o.rootNote || '')
      };
      bands.push(root);
      /* from the root's own top, not from 0: a notice above it already moved the root down, and
         resetting y to root.h dropped the notice's height from every band below it */
      y = root.y + root.h + BAND_GAP;
      /* the layers are drawn once the plan holds a box: an empty board with a track shows the
         family card and the one control that puts the ladder on it, not the ladder's own bands */
      if (!o.offerOnly) {
        layers.forEach(function (l) {
          var band = { kind: 'layer', n: l.n, name: l.name, blurb: l.blurb };
          place(band, byLayer[l.n] || []);
          bands.push(band);
        });
      }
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

  /* ── the chain: the same tree, read left to right ────────────────────────────
     Layers draws the plan as bands stacked down the canvas: a trunk on the left, an arm into
     each layer, the layer's name and count in the band's header, and the boxes of that layer
     inside it. The horizontal view draws that same tree on the other axis - the trunk runs
     along the top, an arm drops into each layer, and each layer is a column instead of a band -
     so the two views are one picture turned ninety degrees rather than two arrangements that
     happen to hold the same boxes. Same root, same labels, same counts, same order inside a
     layer. A person who has read one has read the other.

     The columns wrap: a shelf holds as many as the canvas has room for and the next shelf
     starts below it, because the alternative is either a card squeezed to a width its own
     title does not fit (the failure this view already shipped once) or a row that scrolls
     sideways out of reach. Wrapping keeps every card at reading width and every column visible.

     Arithmetic only, like layout above: given the layers, the boxes and their heights it
     returns coordinates and the words each column prints, so a test can hold the shape to the
     ladder without a browser. */
  var CHAIN_NODE = 232;   /* the width a column's card is drawn at on a desktop canvas */
  var CHAIN_INSET = 12;   /* the column's face is this much wider than its card on each side */

  function chainColumns(opts) {
    var o = opts || {};
    var width = Math.max(220, Math.round(Number(o.width) || 900));
    var nodeW = Math.max(160, Math.round(Number(o.nodeW) || CHAIN_NODE));
    var gapX = Math.max(12, Math.round(Number(o.gapX) || 36));
    var gapY = Math.max(8, Math.round(Number(o.gapY) || 20));
    var gutter = Math.max(12, Math.round(Number(o.gutter) || 40));
    var inset = CHAIN_INSET;
    var pad = inset + 6;
    var bus = Math.max(14, Math.round(Number(o.bus) || 26));
    var shelfGap = Math.max(20, Math.round(Number(o.shelfGap) || 48));
    var topPad = 18;
    var layers = Array.isArray(o.layers) ? o.layers : [];
    var boxes = Array.isArray(o.boxes) ? o.boxes : [];
    var authored = o.authored !== false && layers.length > 0;
    var faceW = nodeW + inset * 2;
    var textW = faceW - pad * 2;
    var L = { wrapLines: wrapLines };

    var grouped = groupByLayer(boxes);
    var byLayer = grouped.byLayer;
    var loose = grouped.loose;

    /* the columns in reading order: the family first, then one per layer the ladder authors,
       then the boxes no layer holds */
    var cols = [];
    cols.push({ kind: 'root', name: String(o.familyName || 'Your plan'), blurb: String(o.familyTagline || ''), note: String(o.rootNote || ''), boxes: [] });
    if (authored) {
      layers.forEach(function (l) {
        cols.push({ kind: 'layer', n: Number(l.n), name: String(l.name || ('Layer ' + l.n)), blurb: String(l.blurb || ''), boxes: byLayer[l.n] || [] });
      });
    } else {
      cols.push({ kind: 'plan', name: String(o.familyName || 'Your plan'), blurb: String(o.familyTagline || ''), boxes: boxes.slice() });
    }
    /* A box a plan holds but no column has claimed is not dropped in silence: a layer the ladder
       does not author still gets its box drawn, in the column for boxes without a layer, which is
       what Layers does with them too. */
    var claimed = {};
    cols.forEach(function (c) { (c.boxes || []).forEach(function (b) { claimed[b.id] = 1; }); });
    loose.forEach(function (b) { claimed[b.id] = 1; });
    boxes.forEach(function (b) { if (!claimed[b.id]) loose.push(b); });
    /* A plan should read as a flow, not as a strip bolted onto the side. Every box he added himself
       has no layer, so they all landed in the one "no layer" column and stacked down it: on the
       side arrangement that read as a layer pushed to one side, which is exactly what he said was
       wrong. They are spread along the shelf in the order he added them instead - one column each,
       which in this arrangement is one step to the right of the last. The ladder's own columns are
       untouched: this only decides where the boxes nobody's layer claims go. */
    if (authored && loose.length) {
      loose.forEach(function (b, i) {
        cols.push({
          kind: 'loose',
          /* the first of them carries the explanation; the rest are the same flow continuing, and a
             header repeated down the shelf would read as five separate places */
          name: i === 0 ? 'No layer yet' : '',
          blurb: i === 0 ? 'Courses you added by search, and records you finished: the catalog does not put either in a layer, so you pick where a course belongs.' : '',
          boxes: [b],
          looseHead: i === 0
        });
      });
    }

    /* The words a column prints, and how tall that makes its header. One builder for both, so a
       header is never sized for one line and painted with three. */
    function columnLines(col) {
      var lines = [];
      var hasStep = (col.boxes || []).some(function (b) { return !!b.step; });
      var n = (col.boxes || []).length;
      var count = n ? n + (n === 1 ? ' box' : ' boxes') : 'Nothing here yet';
      var kicker = col.kind === 'root' ? 'TRACK FAMILY'
        : col.kind === 'loose' ? 'NOT IN A LAYER'
          : col.kind === 'plan' ? 'YOUR PLAN'
            : 'LAYER ' + col.n;
      /* the loose columns after the first are the same flow continuing: a repeated kicker and a
         title down the shelf would read as five separate places rather than one run of boxes */
      var bare = col.kind === 'loose' && col.looseHead === false;
      if (!bare) lines.push({ cls: 'hyt-band-kicker', y: 22, text: kicker });
      var y = 22;
      /* a layer whose boxes are steps is already named by the cards below it, the way a Layers
         band with a step in it draws no name of its own */
      var showTitle = !bare && (col.kind !== 'layer' || !hasStep);
      if (showTitle) {
        y = 46;
        L.wrapLines(col.name, textW).forEach(function (text, i) {
          lines.push({ cls: 'hyt-band-title', y: y + i * 20, text: text });
        });
        y += (L.wrapLines(col.name, textW).length - 1) * 20;
      }
      if (!bare && col.blurb && (col.kind !== 'layer' || !hasStep)) {
        y += 18;
        var blurb = L.wrapLines(col.blurb, textW);
        blurb.forEach(function (text, i) {
          lines.push({ cls: 'hyt-band-sub', y: y + i * 17, text: text });
        });
        y += (blurb.length - 1) * 17;
      }
      /* The band that carries a sentence about what it is not drawing is measured for it here, in
         the same builder the count uses, so the draw and the height cannot disagree. */
      if (col.note) {
        y += 18;
        var noteLines = L.wrapLines(col.note, textW);
        noteLines.forEach(function (text, i) {
          lines.push({ cls: 'hyt-band-note', y: y + i * 17, text: text });
        });
        y += (noteLines.length - 1) * 17;
      }
      y += 20;
      lines.push({ cls: 'hyt-band-count', y: y, text: col.kind === 'root' ? rootNote() : count });
      if (!n && col.kind !== 'root') {
        y += 20;
        var hint = col.kind === 'loose'
          ? 'Every course box you add by search starts here until you give it a layer.'
          : EMPTY_HINT;
        L.wrapLines(hint, textW).forEach(function (text, i) {
          lines.push({ cls: 'hyt-band-empty', y: y + i * 17, text: text });
        });
        y += (L.wrapLines(hint, textW).length - 1) * 17;
      }
      return { lines: lines, headH: y + 14 };
    }

    function rootNote() {
      if (o.rootCount) return String(o.rootCount);
      return layers.length ? layers.length + ' layers, authored by HuntYourTrack' : 'No authored ladder for this family';
    }

    /* how many columns the canvas has room for before a shelf has to end */
    var perShelf = Math.max(1, Math.floor((width - gutter + gapX) / (faceW + gapX)));
    var shelves = [];
    for (var i = 0; i < cols.length; i += perShelf) shelves.push(cols.slice(i, i + perShelf));
    var widest = 0;
    shelves.forEach(function (s) { widest = Math.max(widest, s.length); });

    var pos = {};
    var outCols = [];
    var outShelves = [];
    var busY = topPad;
    shelves.forEach(function (shelf) {
      var colTop = busY + bus;
      var shelfH = 0;
      var tops = [];
      shelf.forEach(function (col, ci) {
        var x = gutter + ci * (faceW + gapX);
        var built = columnLines(col);
        var y = colTop + built.headH;
        var placed = [];
        (col.boxes || []).forEach(function (b) {
          var h = Math.max(60, Math.round(Number(b.h) || 150));
          pos[b.id] = { x: x + inset, y: y };
          placed.push({ id: b.id, step: !!b.step, x: x + inset, y: y, w: nodeW, h: h });
          y += h + gapY;
        });
        var h2 = Math.max(built.headH + 24, y - gapY - colTop + 14);
        if (!(col.boxes || []).length) h2 = built.headH + 14;
        shelfH = Math.max(shelfH, h2);
        tops.push(x + 28);
        outCols.push({
          kind: col.kind, n: col.n || 0, name: col.name, blurb: col.blurb || '', note: col.note || '',
          x: x, y: colTop, w: faceW, h: h2, headH: built.headH,
          lines: built.lines, count: (col.boxes || []).length, boxes: placed
        });
      });
      outShelves.push({ busY: busY, from: gutter / 2, to: Math.max.apply(null, tops.concat([gutter / 2])), arms: tops });
      busY = colTop + shelfH + shelfGap;
    });

    var totalW = gutter + widest * (faceW + gapX) - gapX + inset;
    var totalH = busY - shelfGap + 14;
    return {
      width: Math.min(width, Math.round(totalW)),
      contentWidth: Math.round(totalW),
      height: Math.round(Math.max(140, totalH)),
      pos: pos,
      columns: outCols,
      shelves: outShelves,
      nodeW: nodeW,
      faceW: faceW,
      inset: inset,
      pad: pad,
      gutter: gutter,
      bus: bus,
      perShelf: perShelf,
      authored: authored
    };
  }

  return {
    GUTTER: GUTTER, PAD: PAD, BAND_GAP: BAND_GAP, NODE_GAP: NODE_GAP, HEAD: HEAD,
    CHAIN_NODE: CHAIN_NODE, CHAIN_INSET: CHAIN_INSET,
    planEligible: planEligible,
    ladderFor: ladderFor,
    layersFor: layersFor,
    layerCourses: layerCourses,
    layerOfBox: layerOfBox,
    catalogueCarriesLayers: catalogueCarriesLayers,
    layout: layout,
    chainColumns: chainColumns,
    wrapLines: wrapLines,
    EMPTY_HINT: EMPTY_HINT,
    EMPTY_PLAN: EMPTY_PLAN
  };
}));
