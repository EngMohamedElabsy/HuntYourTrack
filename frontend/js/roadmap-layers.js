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
    var want = String(track || '');
    if (!want) return null;
    for (var i = 0; i < all.length; i++) {
      if ((all[i].courseTracks || []).indexOf(want) >= 0) return all[i];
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
      return { n: Number(l.n), name: String(l.name || ('Layer ' + l.n)), blurb: String(l.blurb || '') };
    }).sort(function (a, b) { return a.n - b.n; });
    return {
      authored: true,
      family: { id: String(L.id || ''), name: String(L.name || ''), tagline: String(L.tagline || '') },
      layers: layers,
      authoredFamilies: list(data).length
    };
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
    function bandHead() { return authored ? HEAD : (Math.max(HEAD + 26, Number(o.planHead) || 0) || HEAD + 26); }

    function place(band, items) {
      band.x = gutter;
      band.y = y;
      band.w = width - gutter;
      band.boxes = [];
      if (!items.length) {
        band.h = bandHead() + (authored ? 54 : 84);
        y += band.h + BAND_GAP;
        return;
      }
      var rows = [];
      for (var i = 0; i < items.length; i += cols) rows.push(items.slice(i, i + cols));
      var rowY = y + bandHead();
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
      var root = { kind: 'root', boxes: [], x: gutter, y: 0, w: width - gutter, h: 96 };
      bands.push(root);
      y = root.h + BAND_GAP;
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
    ladderFor: ladderFor,
    layersFor: layersFor,
    layerOfBox: layerOfBox,
    catalogueCarriesLayers: catalogueCarriesLayers,
    layout: layout
  };
}));
