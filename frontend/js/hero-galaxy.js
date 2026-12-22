/* HuntYourTrack · hero planet
 *
 * A real sphere, not a field of blocks. Coastlines and country borders are Natural Earth
 * 1:110m admin-0 (public domain), vendored as data/world-countries-110m.json and simplified
 * to about 0.35° so the file is 76 KB, projected orthographically and drawn as filled vector
 * paths on one canvas. No library, no API, no key, no generated imagery.
 *
 * Drag to spin, drag up and down to tilt, let go for inertia. Wheel or two fingers to zoom.
 * Hover a country, or tap one on a phone, to light it and read what is inside it, with the
 * unit named: courses, providers or jobs. Reduced motion stops the drift and the inertia.
 *
 * The counts are the shipped data: data/country-courses.json for courses,
 * data/earth-pins.json for providers, data/counts.json (jobsByCountry) for jobs. Every country
 * with a row in any of the three carries a dot on the disc, sized by how many rows it has.
 */
(function () {
  'use strict';
  /* data lives beside the page tree: pages/*.html sit one level down, root pages do not.
     The deployed document is /HuntYourTrack/index.html, so a bare '../data/' resolves to the
     domain root and 404s; this keeps every fetch inside the app folder on both depths. */
  var HYT_DATA_BASE = (function () { return /\/pages\//.test(location.pathname) ? '../data/' : 'data/'; })();
  var canvas = document.getElementById('hyt-hero-galaxy-canvas');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');
  var reduce = window.HYT_MOTION ? window.HYT_MOTION.reduced() : !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var RAD = Math.PI / 180;

  var W = 0, H = 0, dpr = Math.min(window.devicePixelRatio || 1, 2);
  var stripH = 108;          // how much of the bottom of the card the stat strip covers
  var cx = 0, cy = 0, R = 0;

  var HOME = { lon: 30, lat: 14, zoom: 1 };
  var lon0 = HOME.lon, lat0 = HOME.lat, zoom = 1;
  var velLon = 0, velLat = 0;
  var MIN_ZOOM = 1, MAX_ZOOM = 3.6;
  var LAT_LIMIT = 78;

  var world = null;          // { countries: [{ n, a2, b, r, cx, cy, size }] }
  var countryByKey = {};
  var providerCount = {};    // country -> providers
  var jobCount = {};         // country -> job postings
  var courseCount = {};      // country -> courses a collector fetched (country-courses.json)
  var railCount = {};        // country -> courses a visitor can open: the above plus hand-added rows
  var addedCount = {};       // country -> how many of those a person typed (marked, never hidden)
  var countryDots = [];      // { country, lat, lon, count } one per country with catalog rows
  var maxDot = 1;
  var unplacedRows = [];     // countries with rows but no shape on the map, reported not drawn

  var active = null;         // the country under the pointer or tapped
  var pointer = null;        // { x, y } in css pixels
  var center = null;         // the country at the center of the disc, found as the globe turns
  var centreAt = 0;          // last time the center was tested
  var flight = null;         // a rotation that carries a clicked country round to the center
  var dragging = false, dragMoved = 0, lastX = 0, lastY = 0, lastT = 0;
  var pinch = 0;
  var idleAt = 0;
  var painted = false;
  var lastChip = null, lastRail = null;   // the two canvas-drawn boxes, for the probe

  // Natural Earth names against the names the catalog uses
  var ALIAS = {
    'united states of america': 'united states', 'russian federation': 'russia',
    'korea': 'south korea', 'republic of korea': 'south korea', 'dem. rep. korea': 'north korea',
    'viet nam': 'vietnam', 'czechia': 'czech republic', 'turkiye': 'turkey',
    'iran': 'iran (islamic republic of)', 'syria': 'syrian arab republic',
    'laos': 'lao people\'s democratic republic', 'tanzania': 'united republic of tanzania',
    'bolivia': 'plurinational state of bolivia', 'venezuela': 'bolivarian republic of venezuela',
    'moldova': 'republic of moldova', 'taiwan': 'province of china taiwan',
    'united kingdom': 'united kingdom', 'uae': 'united arab emirates',
    // the same country under two catalog labels, and the pin list's Türkiye
    't rkiye': 'turkey', 'democratic republic of the congo': 'dr congo',
    'republic of the congo': 'congo', 'the gambia': 'gambia'
  };
  var SHORT = { 'United Arab Emirates': 'UAE', 'United States': 'United States', 'Russian Federation': 'Russia' };

  function norm(s) {
    var k = String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    return ALIAS[k] || k;
  }
  function shortName(n) { return SHORT[n] || n; }
  function num(n) { return Number(n || 0).toLocaleString('en-US'); }

  /* The rail and the card labels are text, so they read the ink the page is actually painting with
     rather than a colour chosen for a light card. The card behind them is a palette surface now,
     and a dark palette under the old fixed #0f172a put dark navy labels on a saturated blue card.
     The artwork itself (ocean, land, dots) stays the light illustration it is: a globe is a
     picture, and the palette has no ocean in it. */
  function inkVar(name, fallback) {
    try {
      var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return v || fallback;
    } catch (e) { return fallback; }
  }

  /* The globe's own values, from PR #1581 (feat/palette-v6, "the globe is neutral with orange pins"),
     which the owner edited by hand and which was never merged. #1621 kept the structure - the sphere
     and the land follow the theme, the whole drawing is repainted when the palette changes - and
     dropped the second half of his instruction: "leave the orange pins alone because they are what
     makes the map read". So the artwork below is his, per theme, and the ink, the chip, the rim and
     the graticule stay on the page's tokens as #1621 left them.

     His comment, verbatim: "The sphere is neutral and the pins are orange, in every palette." The
     sphere stops, the land and its edge, the pins and the selected country are his values; nothing
     else here is a colour this change touches. */
  var GLOBE_ART = {
    dark: { oceanIn: '#1e293b', oceanOut: '#090d16', land: '#334155', landEdge: '#64748b',
            dot: '251,146,60', dotOff: 'rgba(251,146,60,0.55)', hi: 'rgba(251,146,60,0.58)',
            hiEdge: '#fdba74' },
    light: { oceanIn: '#f1f5f9', oceanOut: '#e2e8f0', land: '#cbd5e1', landEdge: '#94a3b8',
             dot: '194,65,12', dotOff: 'rgba(194,65,12,0.5)', hi: 'rgba(194,65,12,0.42)',
             hiEdge: '#c2410c' }
  };

  /* The rest of the drawing is the page's, not the globe's: the ink, the chip and the two faint
     accent lines read the palette the page is painting with. The literals below are only the fallback
     for the first frame, before the tokens are painted, and for a page with no palette at all. */
  var GLOBE_FALLBACK = {
    dark: { oceanIn: '#10233c', oceanOut: '#081120', land: '#24374f', dot: '251,146,60',
            label: '#eef4ff', muted: 'rgba(206,226,255,0.62)', hiEdge: '#7dd3fc' },
    light: { oceanIn: '#eef5fe', oceanOut: '#d5e4f8', land: '#c2d1e3', dot: '194,65,12',
             label: '#0f172a', muted: 'rgba(15,23,42,0.62)', hiEdge: '#0284c7' }
  };

  function token(cs, name, fallback) {
    var v = cs.getPropertyValue(name).trim();
    return v || fallback;
  }
  // '#rrggbb', or an rgb()/rgba() token, to 'r,g,b', which is how the canvas strings want it
  function rgbTriple(colour, fallback) {
    var c = String(colour || '').trim();
    var m = c.match(/^#([0-9a-f]{6})$/i);
    if (m) {
      var n = parseInt(m[1], 16);
      return ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255);
    }
    m = c.match(/rgba?\(([^)]+)\)/i);
    if (m) { var p = m[1].split(','); return p[0].trim() + ',' + p[1].trim() + ',' + p[2].trim(); }
    return fallback;
  }
  function alpha(colour, a) {
    var t = rgbTriple(colour, null);
    return t ? 'rgba(' + t + ',' + a + ')' : colour;
  }
  function palette() {
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    var f = GLOBE_FALLBACK[dark ? 'dark' : 'light'];
    var cs = getComputedStyle(document.documentElement);
    var card = token(cs, '--color-card', f.oceanIn);
    var accent = token(cs, '--color-primary', f.hiEdge);
    var ink = token(cs, '--color-foreground', f.label);
    var quiet = token(cs, '--color-muted-foreground', f.muted);
    var art = GLOBE_ART[dark ? 'dark' : 'light'];
    return {
      oceanIn: art.oceanIn, oceanOut: art.oceanOut, land: art.land, landEdge: art.landEdge,
      border: alpha(quiet, 0.34), grat: alpha(accent, 0.10), rim: alpha(accent, 0.30),
      dot: art.dot, dotOff: art.dotOff, label: ink,
      chip: alpha(card, 0.95), chipEdge: alpha(quiet, 0.28), muted: alpha(quiet, 0.62),
      hi: art.hi, hiEdge: art.hiEdge
    };
  }
  var T = palette();

  function size() {
    var box = (canvas.parentNode || canvas).getBoundingClientRect();
    W = Math.max(280, Math.round(box.width));
    // the canvas is stretched by the card: its own height is the space it really has
    var ownH = Math.min(canvas.clientHeight || 0, Math.round(box.height) || 0) || (canvas.clientHeight || box.height || 460);
    H = Math.max(220, Math.round(Math.min(560, ownH)));
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    // the card's CSS owns the canvas box; only the backing store is set here, so a phone
    // height from the stylesheet is not fought with
    if (!canvas.clientHeight) { canvas.style.width = W + 'px'; canvas.style.height = H + 'px'; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var narrow = W < 420;
    // the card's stat strip and footnote sit over the bottom of the canvas box, so the
    // sphere is fitted to the space above them instead of behind them
    // on a wide card the stat strip is laid over the bottom of the canvas; on a phone the
    // canvas is its own 220px box with the strip below it, so the sphere takes all of it
    // the strip is measured, not assumed: its two lines of footnote wrap differently at each
    // card width, and the chip below is placed against its real top edge
    var dock = narrow ? null : document.getElementById('hyt-hero-holds');
    var dockH = dock && !dock.classList.contains('is-floating') ? Math.round(dock.getBoundingClientRect().height) : 0;
    stripH = narrow ? 6 : (dockH || 108);
    var avail = Math.max(140, H - stripH);
    // a slim right gutter holds the country rail on a wide card; on a phone the sphere
    // takes the whole card and the rail is dropped rather than crowding the globe
    var gutter = narrow ? 0 : 96;
    R = Math.min((W - gutter) * 0.48, avail * 0.47) * zoom;
    cx = narrow ? W * 0.5 : (W - gutter) * 0.5 + 4;
    cy = avail * 0.5 + 2;
  }

  function project(lon, lat) {
    var la = lat * RAD, lo = (lon - lon0) * RAD;
    var cosLa = Math.cos(la), sinLa = Math.sin(la);
    var s0 = Math.sin(lat0 * RAD), c0 = Math.cos(lat0 * RAD);
    return {
      x: cosLa * Math.sin(lo),
      y: c0 * sinLa - s0 * cosLa * Math.cos(lo),
      z: s0 * sinLa + c0 * cosLa * Math.cos(lo)
    };
  }

  function unproject(px, py) {
    var x = (px - cx) / R, y = (cy - py) / R;
    var rho = Math.hypot(x, y);
    if (rho > 1) return null;
    if (rho < 1e-7) return { lon: lon0, lat: lat0 };
    var c = Math.asin(Math.min(1, rho)), sinC = Math.sin(c), cosC = Math.cos(c);
    var s0 = Math.sin(lat0 * RAD), c0 = Math.cos(lat0 * RAD);
    var lat = Math.asin(cosC * s0 + (y * sinC * c0) / rho) / RAD;
    var lon = lon0 + Math.atan2(x * sinC, rho * c0 * cosC - y * s0 * sinC) / RAD;
    return { lon: ((lon + 540) % 360) - 180, lat: lat };
  }

  function inRing(lon, lat, ring) {
    var hit = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-12) + xi)) hit = !hit;
    }
    return hit;
  }

  function countryAt(px, py) {
    if (!world) return null;
    var p = unproject(px, py);
    if (!p) return null;
    for (var i = 0; i < world.countries.length; i++) {
      var c = world.countries[i], b = c.b;
      if (p.lon < b[0] - 0.5 || p.lon > b[2] + 0.5 || p.lat < b[1] - 0.5 || p.lat > b[3] + 0.5) continue;
      for (var r = 0; r < c.r.length; r++) {
        if (inRing(p.lon, p.lat, c.r[r])) return c;
      }
    }
    return null;
  }

  /* One ring, projected and clipped at the horizon. Points behind the camera are dropped and
     the path is closed along the limb, so a country at the edge ends on the arc, not on a
     straight chord across the disc. */
  function ringPath(ring) {
    var pts = [], i, p;
    var closedArc = false;
    var startAngle = 0, endAngle = 0, open = false;
    var moved = false;
    for (i = 0; i < ring.length; i++) {
      p = project(ring[i][0], ring[i][1]);
      if (p.z >= 0) {
        var px = cx + p.x * R, py = cy - p.y * R;
        if (!moved) { ctx.moveTo(px, py); moved = true; }
        else ctx.lineTo(px, py);
        if (!open) { open = true; startAngle = Math.atan2(p.y, p.x); }
        endAngle = Math.atan2(p.y, p.x);
      } else if (open) {
        // walk the limb from where it left to where it comes back
        var a0 = endAngle, a1 = startAngle;
        var sweep = a1 - a0;
        while (sweep > Math.PI) sweep -= 2 * Math.PI;
        while (sweep < -Math.PI) sweep += 2 * Math.PI;
        var steps = Math.max(2, Math.round(Math.abs(sweep) / 0.12));
        for (var k = 1; k <= steps; k++) {
          var a = a0 + sweep * (k / steps);
          ctx.lineTo(cx + Math.cos(a) * R, cy - Math.sin(a) * R);
        }
        ctx.closePath();
        closedArc = true;
        open = false;
        moved = false;
      }
    }
    if (moved) {
      if (open && closedArc) {
        var b0 = endAngle, b1 = startAngle, sw = b1 - b0;
        while (sw > Math.PI) sw -= 2 * Math.PI;
        while (sw < -Math.PI) sw += 2 * Math.PI;
        var n = Math.max(2, Math.round(Math.abs(sw) / 0.12));
        for (var k2 = 1; k2 <= n; k2++) {
          var a2 = b0 + sw * (k2 / n);
          ctx.lineTo(cx + Math.cos(a2) * R, cy - Math.sin(a2) * R);
        }
      }
      ctx.closePath();
    }
  }

  function drawSphere() {
    var g = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.15, cx, cy, R * 1.06);
    g.addColorStop(0, T.oceanIn);
    g.addColorStop(1, T.oceanOut);
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
  }

  function drawGraticule() {
    ctx.strokeStyle = T.grat;
    ctx.lineWidth = 1;
    var stepLon = 30, stepLat = 30;
    for (var lon = -180; lon < 180; lon += stepLon) {
      ctx.beginPath();
      var started = false;
      for (var lat = -90; lat <= 90; lat += 3) {
        var p = project(lon, lat);
        if (p.z < 0) { started = false; continue; }
        var px = cx + p.x * R, py = cy - p.y * R;
        if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    for (var la = -60; la <= 60; la += stepLat) {
      ctx.beginPath();
      var st = false;
      for (var lo = -180; lo <= 180; lo += 3) {
        var q = project(lo, la);
        if (q.z < 0) { st = false; continue; }
        var qx = cx + q.x * R, qy = cy - q.y * R;
        if (!st) { ctx.moveTo(qx, qy); st = true; } else ctx.lineTo(qx, qy);
      }
      ctx.stroke();
    }
  }

  function drawCountries() {
    if (!world) return;
    ctx.fillStyle = T.land;
    ctx.strokeStyle = T.border;
    ctx.lineWidth = Math.max(0.4, 0.55 * (R / 190));
    ctx.beginPath();
    for (var i = 0; i < world.countries.length; i++) {
      var c = world.countries[i];
      // skip countries entirely behind the camera: every ring's center is enough here
      var cp = project(c.cx, c.cy);
      if (cp.z < -0.35) continue;
      for (var r = 0; r < c.r.length; r++) ringPath(c.r[r]);
    }
    ctx.fill();
    ctx.stroke();

    // one country is lit at a time: the one under the pointer if there is one, otherwise the one
    // the drift has carried to the middle of the disc
    var litCountry = active || center;
    if (litCountry) {
      ctx.beginPath();
      for (var r2 = 0; r2 < litCountry.r.length; r2++) ringPath(litCountry.r[r2]);
      ctx.fillStyle = T.hi;
      ctx.fill();
      ctx.strokeStyle = T.hiEdge;
      ctx.lineWidth = Math.max(0.8, 1.1 * (R / 190));
      ctx.stroke();
    }
  }

  function drawDots() {
    var focusDot = active || center;
    var lit = focusDot ? norm(focusDot.n) : '';
    for (var i = 0; i < countryDots.length; i++) {
      var d = countryDots[i];
      var p = project(d.lon, d.lat);
      if (p.z < 0.02) continue;
      var px = cx + p.x * R, py = cy - p.y * R;
      // the dots keep their weight against the sphere, so a phone card does not carry dots
      // sized for a desktop globe
      var dotScale = Math.max(0.6, Math.min(1, R / 170));
      var base = (1.6 + 4.4 * Math.sqrt(d.count / maxDot)) * dotScale;
      var on = lit && norm(d.country) === lit;
      var rr = on ? base * 1.4 : base;
      var depth = 0.55 + p.z * 0.45;
      if (on) {
        ctx.beginPath();
        ctx.arc(px, py, rr * 2.2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(' + T.dot + ',0.13)';
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(px, py, rr, 0, Math.PI * 2);
      ctx.fillStyle = on ? 'rgba(' + T.dot + ',1)' : 'rgba(' + T.dot + ',' + (0.42 + depth * 0.4).toFixed(2) + ')';
      ctx.fill();
    }
  }

  /* The lit country's outline again, over the dots: on a phone card the sphere is small and the
     biggest job dot sits on the country's own center, so the fill alone can be hidden. */
  function drawSelectionEdge() {
    var litCountry = active || center;
    if (!litCountry) return;
    ctx.beginPath();
    for (var r = 0; r < litCountry.r.length; r++) ringPath(litCountry.r[r]);
    ctx.strokeStyle = T.hiEdge;
    ctx.lineWidth = Math.max(1, 1.3 * (R / 190));
    ctx.stroke();
  }

  function countsFor(name) {
    var key = norm(name);
    var out = { courses: 0, providers: 0, jobs: 0, added: 0 };
    Object.keys(addedCount).forEach(function (k) { if (norm(k) === key) out.added += addedCount[k]; });
    Object.keys(courseCount).forEach(function (k) { if (norm(k) === key) out.courses += courseCount[k]; });
    Object.keys(providerCount).forEach(function (k) { if (norm(k) === key) out.providers += providerCount[k]; });
    Object.keys(jobCount).forEach(function (k) { if (norm(k) === key) out.jobs += jobCount[k]; });
    return out;
  }

  function countLine(c) {
    var parts = [];
    /* The chip counts what a visitor can open, the same number the rail prints, and it names the
       part a person typed. Before this the chip counted collected rows only while the rail on the
       same card counted the rows a visitor can open: one country, two answers, and only one of them
       explained. */
    /* Every count is read as a number: a total that arrived as text - one country's collected
       rows plus one typed row - made this line print a figure whose own plural disagreed with it,
       a count of one printed beside the word for more than one. */
    var courses = Number(c.courses || 0) + Number(c.added || 0);
    var providers = Number(c.providers || 0);
    var jobs = Number(c.jobs || 0);
    if (courses) {
      parts.push(num(courses) + (courses === 1 ? ' course' : ' courses')
        + (c.added ? ' (' + num(c.added) + ' added by admin)' : ''));
    }
    // a provider's count is providers whose recorded country this is, not providers offering the
    // courses above, so the label says where they are based
    if (providers) parts.push(num(providers) + (providers === 1 ? ' provider based there' : ' providers based there'));
    if (jobs) parts.push(num(jobs) + (jobs === 1 ? ' job' : ' jobs'));
    return parts.join(' · ');
  }

  /* The chip's second line is the count sentence, and on a phone that sentence is longer than the
     card. It used to be drawn as one line whatever its width, so the card clipped it mid-phrase:
     the reader got the course count, then a separator, and then nothing, which reads as a number
     that was cut off rather than a short one. The line is wrapped at its own word
     boundaries, with the " · " separator kept at the end of the line it closes rather than left at
     the start of the next, and the chip grows by one line's height for each extra line. */
  function wrapChipLines(text, maxW) {
    /* Break at the chip's own separators first - each " · " closes one count - so a line never ends
       on half a count and the next never starts with the rest of it. Only a single count wider than
       the card is broken on its spaces, and then inside the line already open. */
    var parts = String(text).split(' \u00b7 ');
    var lines = [], line = '';
    var fits = function (v) { return ctx.measureText(v).width <= maxW; };
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      if (!fits(part)) {
        var words = part.split(' ');
        for (var j = 0; j < words.length; j++) {
          var nextWord = line ? line + ' ' + words[j] : words[j];
          if (line && !fits(nextWord)) { lines.push(line); line = words[j]; }
          else line = nextWord;
        }
        continue;
      }
      var nextPart = line ? line + ' \u00b7 ' + part : part;
      if (line && !fits(nextPart)) { lines.push(line); line = part; }
      else line = nextPart;
    }
    if (line) lines.push(line);
    return lines.length ? lines : [String(text)];
  }

  function drawChip() {
    lastChip = null;
    var focus = active || center;
    if (!focus) return;
    // with a pointer the chip follows the cursor; with nothing under the pointer the country is
    // the one at the center of the disc, so the chip sits in a fixed place instead
    var atCentre = !(active && pointer);
    var c = countsFor(focus.n);
    var name = shortName(focus.n);
    var sub = countLine(c) || 'nothing in the catalog yet';
    ctx.font = '700 12px system-ui, -apple-system, "Segoe UI", sans-serif';
    var wName = ctx.measureText(name).width;
    ctx.font = '600 11px system-ui, -apple-system, "Segoe UI", sans-serif';
    /* the chip may be as wide as the card less its margin, and the text has 10px of padding a side */
    var subLines = wrapChipLines(sub, Math.max(60, W - 12 - 20));
    var wSub = 0;
    for (var li = 0; li < subLines.length; li++) wSub = Math.max(wSub, ctx.measureText(subLines[li]).width);
    var w = Math.min(W - 12, Math.max(wName, wSub) + 20);
    var h = 40 + (subLines.length - 1) * 14;
    var x, y;
    if (atCentre) {
      // along the bottom of the disc: the Reset view chip owns the top left, the country rail the
      // top right, and on a wide card the stat strip starts at H - stripH
      x = (W - w) / 2;
      y = W < 420 ? H - h - 8 : H - stripH - h - 8;
    } else {
      x = Math.min(Math.max(6, pointer.x - w / 2), W - w - 6);
      y = pointer.y - h - 14;
      // a phone card is small: the chip sits top right, and drops under the Reset view chip on
      // the frames where that chip is on, which is every frame after the view has been moved
      if (W < 420) { var resetEl = document.getElementById('hyt-hero-reset');
        x = W - w - 8; y = (resetEl && resetEl.classList.contains('is-on')) ? 44 : 6; }
      // the top band of a wide card carries the Reset view chip on the left and the country rail
      // on the right, so a chip that would land in it goes under the pointer, or below the band
      else if (y < 100) { var below = pointer.y + 18; y = Math.min(H - h - 6, below < 100 ? 102 : below); }
      // and never over the stat strip either: a short wide card has little room above it
      y = Math.min(y, H - stripH - h - 6);
    }
    lastChip = { name: name, sub: sub, lines: subLines, x: x, y: y, w: w, h: h };
    ctx.save();
    ctx.shadowColor = 'rgba(8,16,30,0.22)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 3;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, 8); else ctx.rect(x, y, w, h);
    ctx.fillStyle = T.chip;
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, 8); else ctx.rect(x, y, w, h);
    ctx.strokeStyle = T.chipEdge;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = T.label;
    ctx.font = '700 12px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.fillText(name, x + 10, y + 17);
    ctx.fillStyle = T.muted;
    ctx.font = '600 11px system-ui, -apple-system, "Segoe UI", sans-serif';
    for (var k = 0; k < subLines.length; k++) ctx.fillText(subLines[k], x + 10, y + 32 + k * 14);
  }

  /* The paragraph under the card states the Egyptian numbers, and its words are not in the markup:
     js/egypt-note.js builds them from the counts it reads - country-courses.json, earth-pins.json
     and the hand-added rows in manual-postings.json, the three files the chip above it counts. One
     computation, two surfaces: this paragraph and the chip cannot print different numbers, and
     neither of them carries a number typed into copy. If a file does not arrive the note stays
     empty, which is the honest answer to "how many" when nothing was read. */
  function fillEgyptNote() {
    if (!egyptNoteEl || !window.HYT_EGYPT_NOTE || typeof window.HYT_EGYPT_NOTE.load !== 'function') return;
    window.HYT_EGYPT_NOTE.load(HYT_DATA_BASE).then(function (c) {
      if (!c || !egyptNoteEl) return;
      var b = document.createElement('b');
      b.textContent = window.HYT_EGYPT_NOTE.lead(c);
      egyptNoteEl.textContent = '';
      egyptNoteEl.appendChild(b);
      egyptNoteEl.appendChild(document.createTextNode(' ' + window.HYT_EGYPT_NOTE.body(c)));
    }).catch(function () { /* no sentence rather than a sentence of numbers nobody read */ });
  }

  /* The Egyptian paragraph under the card is about one country, so it is on the page only while
     that country is the one the chip is naming: the country under the pointer, or the one at the
     centre of the disc. A paragraph about Egypt under a globe pointed at Sudan is the page
     contradicting its own chip, and on a landing page it explains one country to a visitor who is
     looking at another. The words and the numbers live in the markup; this only decides whether
     they are on screen, and only writes when the answer changes. */
  var egyptNoteEl = document.getElementById('hyt-egypt-note');
  var egyptNoteOn = null;
  function syncEgyptNote() {
    if (!egyptNoteEl) return;
    var focus = active || center;
    var on = !!(focus && norm(focus.n) === 'egypt');
    if (on === egyptNoteOn) return;
    egyptNoteOn = on;
    if (on) egyptNoteEl.removeAttribute('hidden');
    else egyptNoteEl.setAttribute('hidden', '');
  }

  function drawRail() {
    lastRail = null;
    if (W < 420) return;
    /* railCount, not courseCount: the rail answers "what can I open here", so it counts the rows an
       administrator added by hand too, and marks them. The disc and HYT_COUNTRY_COURSES stay on the
       collected file, which is what country-courses.json means. */
    var rows = Object.keys(railCount).map(function (k) { return { country: k, count: railCount[k] }; })
      .filter(function (r) { return r.count > 0; })
      .sort(function (a, b) { return b.count - a.count || a.country.localeCompare(b.country); });
    if (!rows.length) return;
    var egypt = rows.filter(function (r) { return /^egypt$/i.test(r.country); })[0] || null;
    var top = rows.slice(0, 4);
    if (egypt && top.indexOf(egypt) < 0) top.push(egypt);
    // 18, not 10: in the widest hero the rail read as pressed into the card's edge
    var x = W - 18;
    var y = 24;
    ctx.textAlign = 'right';
    // the rail counts one thing only, and it says which
    ctx.font = '700 9px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.fillStyle = T.muted;
    ctx.fillText('COURSES BY COUNTRY', x, y - 12);
    var railW = ctx.measureText('COURSES BY COUNTRY').width;
    ctx.font = '700 10px system-ui, -apple-system, "Segoe UI", sans-serif';
    var typedTotal = 0;
    var rowsOut = [];
    for (var i = 0; i < top.length; i++) {
      var r = top[i];
      var focusRail = active || center;
      var on = focusRail && norm(focusRail.n) === norm(r.country);
      ctx.fillStyle = on ? T.label : T.muted;
      /* the mark says part of this number was typed in rather than collected; the line under the
         rail says how much, so a reader is never told a count that hides its own provenance */
      var typed = addedCount[r.country] || 0;
      typedTotal += typed;
      var rowText = shortName(r.country) + ' · ' + num(r.count) + (typed ? '*' : '');
      ctx.fillText(rowText, x, y + i * 16);
      railW = Math.max(railW, ctx.measureText(rowText).width);
      rowsOut.push({ country: r.country, count: r.count, added: typed });
    }
    var railBottom = y + (top.length - 1) * 16 + 6;
    var footText = typedTotal ? '*' + num(typedTotal) + ' added by admin' : '';
    if (footText) {
      ctx.font = '600 9px system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.fillStyle = T.muted;
      ctx.fillText(footText, x, railBottom + 10);
      railW = Math.max(railW, ctx.measureText(footText).width);
      railBottom += 12;
    }
    lastRail = { left: x - railW, right: x, top: y - 20, bottom: railBottom, rows: rowsOut, footnote: footText };
    ctx.textAlign = 'left';
  }

  function render() {
    if (!W) size();
    T = palette();
    ctx.clearRect(0, 0, W, H);
    drawSphere();
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();
    drawGraticule();
    drawCountries();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.strokeStyle = T.rim;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    drawDots();
    drawSelectionEdge();
    drawRail();
    drawChip();
    syncEgyptNote();
    if (window.__hytGlobeProbe) window.__hytGlobeProbe({ center: center ? center.n : null, active: active ? active.n : null, flying: !!flight, chip: lastChip, rail: lastRail, W: W, H: H, cx: cx, cy: cy, R: R });
    if (!painted) { painted = true; window.__hytGlobeFirstPaint = Math.round(performance.now()); }
  }

  function clampLat() { lat0 = Math.max(-LAT_LIMIT, Math.min(LAT_LIMIT, lat0)); }

  function frame(now) {
    if (document.hidden || offscreen) { if (running) rafId = requestAnimationFrame(frame); return; }
    var dt = Math.min(64, now - (lastT || now));
    lastT = now;
    if (flight) {
      // a click carries its country round to the center of the disc, then stops there
      var fp = Math.min(1, (now - flight.t0) / flight.dur);
      var fe = 1 - Math.pow(1 - fp, 3);
      lon0 = flight.fromLon + flight.dLon * fe;
      lat0 = flight.fromLat + (flight.toLat - flight.fromLat) * fe;
      clampLat();
      if (fp >= 1) { lon0 = flight.fromLon + flight.dLon; lat0 = flight.toLat; flight = null; }
    } else if (!reduce && !dragging) {
      if (Math.abs(velLon) > 0.004 || Math.abs(velLat) > 0.004) {
        lon0 += velLon * dt;
        lat0 += velLat * dt;
        clampLat();
        var decay = Math.pow(0.93, dt / 16);
        velLon *= decay; velLat *= decay;
      } else if (!active && now - idleAt > 2200) {
        lon0 -= 0.0022 * dt;
      }
    }
    lon0 = ((lon0 + 540) % 360) - 180;
    trackCentre(now);
    render();
    /* A frame nobody can see is a frame nobody should pay for: while the tab is hidden or the
       canvas has scrolled out of view the loop keeps its place and draws nothing. */
    if (running) rafId = requestAnimationFrame(frame);
  }

  /* The country under the middle of the disc. The drift keeps turning the globe, so this changes
     on its own and the highlight follows it. Tested about ten times a second, which is far more
     often than the drift can move a country across the center. */
  function trackCentre(now) {
    if (!world) return;
    if (now - centreAt < 90) return;
    centreAt = now;
    var c = countryAt(cx, cy);
    if (c !== center) center = c;
  }

  /* Bring a clicked country to the center of the disc by the shortest way round. */
  function flyTo(c) {
    if (!c) return;
    var toLat = Math.max(-LAT_LIMIT, Math.min(LAT_LIMIT, c.cy));
    var dLon = ((c.cx - lon0 + 540) % 360) - 180;
    flight = { fromLon: lon0, dLon: dLon, fromLat: lat0, toLat: toLat,
               t0: performance.now(), dur: reduce ? 1 : 640 };
    velLon = velLat = 0;
    active = c;
    pointer = null;
    canvas.style.cursor = 'pointer';
    syncResetChip();
  }

  function setActive(c, px, py) {
    active = c;
    pointer = c ? { x: px, y: py } : null;
    canvas.style.cursor = c ? 'pointer' : 'grab';
    syncResetChip();
  }

  function syncResetChip() {
    var chip = document.getElementById('hyt-hero-reset');
    if (!chip) return;
    var moved = Math.abs(zoom - 1) > 0.001
      || Math.abs(((lon0 - HOME.lon + 540) % 360) - 180) > 1.5
      || Math.abs(lat0 - HOME.lat) > 1.5;
    chip.classList.toggle('is-on', moved);
  }

  function localPoint(e) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (W / (rect.width || W)),
      y: (e.clientY - rect.top) * (H / (rect.height || H))
    };
  }

  function wire() {
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'grab';

    canvas.addEventListener('pointerdown', function (e) {
      dragging = true;
      dragMoved = 0;
      lastX = e.clientX; lastY = e.clientY;
      velLon = velLat = 0;
      flight = null;
      idleAt = 0;
      canvas.style.cursor = 'grabbing';
      if (canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (err) {} }
    });

    canvas.addEventListener('pointermove', function (e) {
      var p = localPoint(e);
      if (dragging) {
        var dx = e.clientX - lastX, dy = e.clientY - lastY;
        lastX = e.clientX; lastY = e.clientY;
        dragMoved += Math.abs(dx) + Math.abs(dy);
        var k = 0.32 / zoom;
        lon0 -= dx * k;
        lat0 += dy * k;
        clampLat();
        velLon = -dx * k * 0.9;
        velLat = dy * k * 0.9;
        idleAt = performance.now();
        if (dragMoved > 6) setActive(null, 0, 0);
        return;
      }
      if (e.pointerType === 'touch') return;
      var c = countryAt(p.x, p.y);
      if (c !== active) setActive(c, p.x, p.y);
      else if (c) pointer = p;
      idleAt = performance.now();
    });

    function endDrag(e) {
      if (!dragging) return;
      dragging = false;
      canvas.style.cursor = active ? 'pointer' : 'grab';
      idleAt = performance.now();
      if (dragMoved > 8) return;
      var p = localPoint(e);
      var c = countryAt(p.x, p.y);
      // a tap or click on a country brings it round to the front of the disc, then shows it
      if (c) flyTo(c); else setActive(null, 0, 0);
    }
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', function () { dragging = false; });

    canvas.addEventListener('pointerleave', function (e) {
      // a finger lifting off is not the pointer leaving: the tapped country stays lit
      if (dragging || (e && e.pointerType === 'touch')) return;
      setActive(null, 0, 0);
    });

    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      var before = zoom;
      zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom * (e.deltaY > 0 ? 0.92 : 1.08)));
      if (zoom !== before) { size(); syncResetChip(); }
      idleAt = performance.now();
    }, { passive: false });

    canvas.addEventListener('touchmove', function (e) {
      if (e.touches.length !== 2) return;
      e.preventDefault();
      var d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      if (pinch) {
        zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom * (d / pinch)));
        size();
        syncResetChip();
      }
      pinch = d;
      idleAt = performance.now();
    }, { passive: false });
    canvas.addEventListener('touchend', function () { pinch = 0; });

    canvas.addEventListener('dblclick', function (e) { e.preventDefault(); window.hytHeroReset(); });

    window.addEventListener('resize', function () { size(); });
    // the stat strip grows as the counts and the source date land in it, after the first fit
    var dockEl = document.getElementById('hyt-hero-holds');
    if (window.ResizeObserver && dockEl) { try { new ResizeObserver(function () { size(); }).observe(dockEl); } catch (err) {} }

    document.addEventListener('hyt:theme', function () { T = palette(); });
    var mo = window.MutationObserver && new MutationObserver(function () { T = palette(); });
    if (mo) mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-palette'] });
  }

  function centroid(c) {
    var best = c.r[0], bestLen = 0;
    for (var i = 0; i < c.r.length; i++) if (c.r[i].length > bestLen) { bestLen = c.r[i].length; best = c.r[i]; }
    var x = 0, y = 0;
    for (var j = 0; j < best.length; j++) { x += best[j][0]; y += best[j][1]; }
    return { lon: x / best.length, lat: y / best.length };
  }

  function boot() {
    size();
    wire();
    var jobs = [
      fetch(HYT_DATA_BASE + 'world-countries-110m.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      fetch(HYT_DATA_BASE + 'earth-pins.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      fetch(HYT_DATA_BASE + 'country-courses.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      (window.HYT_FETCH_RESP ? window.HYT_FETCH_RESP : fetch)(HYT_DATA_BASE + 'counts.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      (window.HYT_FETCH_RESP ? window.HYT_FETCH_RESP : fetch)(HYT_DATA_BASE + 'manual-postings.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
    ];
    Promise.all(jobs).then(function (res) {
      world = res[0];
      if (world && world.countries) {
        world.countries.forEach(function (c) {
          // the shipped label point is placed by Natural Earth; the ring average puts Russia,
          // Fiji and the United States in the wrong place because their rings straddle 180
          if (c.cx == null || c.cy == null) { var ctr = centroid(c); c.cx = ctr.lon; c.cy = ctr.lat; }
          countryByKey[norm(c.n)] = c;
        });
      }
      var pinData = (res[1] && res[1].pins) || [];
      pinData.forEach(function (p) { providerCount[p.country] = (providerCount[p.country] || 0) + (p.count || 0); });
      if (res[2]) courseCount = res[2];
      /* A course an administrator added by hand is on the courses page but not in
         country-courses.json, which counts what a collector fetched. The rail counts what a visitor
         can open, so those rows are added here and marked: without them the rail read Egypt 21 while
         the page listed 457 Egyptian rows under Global. */
      railCount = {};
      Object.keys(courseCount).forEach(function (k) { railCount[k] = courseCount[k]; });
      var handAdded = (res[4] && Array.isArray(res[4].rows)) ? res[4].rows : [];
      handAdded.forEach(function (row) {
        if (!row || row.kind !== 'course') return;
        var country = String(row.country || '').trim();
        if (!country) return;
        railCount[country] = (railCount[country] || 0) + 1;
        addedCount[country] = (addedCount[country] || 0) + 1;
      });
      window.HYT_COUNTRY_COURSES = courseCount || window.HYT_COUNTRY_COURSES || null;
      var byCountry = (res[3] && res[3].jobsByCountry) || {};
      setDots(byCountry);
      size();   // the stat strip has its real height once the counts are in
      fillEgyptNote();
      render();
    }).catch(function () { render(); });
  }

  /* One dot per country that has catalog rows: providers based there, courses, and job
     postings. The rows are joined on norm(), the same key the chip uses, so "DR Congo" and
     "Democratic Republic of the Congo" land on one dot instead of two. A country with no
     rows gets no dot at all, which is how the disc says "nothing here yet"; a country with
     rows and no shape on the map is counted in unplacedRows rather than dropped in silence. */
  function setDots(byCountry) {
    jobCount = {};
    Object.keys(byCountry || {}).forEach(function (k) { if (byCountry[k]) jobCount[k] = byCountry[k]; });
    var acc = {};
    function tally(label, field, n) {
      if (!n) return;
      var k = norm(label);
      var r = acc[k];
      if (!r) r = acc[k] = { country: label, providers: 0, courses: 0, jobs: 0 };
      r[field] += n;
    }
    Object.keys(providerCount).forEach(function (k) { tally(k, 'providers', providerCount[k]); });
    Object.keys(courseCount).forEach(function (k) { tally(k, 'courses', courseCount[k]); });
    Object.keys(jobCount).forEach(function (k) { tally(k, 'jobs', jobCount[k]); });

    countryDots = [];
    unplacedRows = [];
    Object.keys(acc).forEach(function (k) {
      var r = acc[k];
      var count = r.providers + r.courses + r.jobs;
      if (!count) return;
      var c = countryByKey[k];
      if (!c) { unplacedRows.push(r); return; }
      countryDots.push({ country: r.country, lat: c.cy, lon: c.cx, count: count,
        providers: r.providers, courses: r.courses, jobs: r.jobs });
    });
    maxDot = countryDots.reduce(function (m, d) { return Math.max(m, d.count); }, 1);
  }

  window.hytHeroDebug = function () {
    return { W: W, H: H, R: Math.round(R), cx: Math.round(cx), cy: Math.round(cy), zoom: zoom,
      countries: world && world.countries ? world.countries.length : 0,
      courses: Object.keys(courseCount).length, providers: Object.keys(providerCount).length,
      dots: countryDots.length, unplaced: unplacedRows.map(function (r) { return r.country; }),
      center: center ? center.n : null, active: active ? active.n : null, flying: !!flight,
      lon0: Math.round(lon0 * 10) / 10, lat0: Math.round(lat0 * 10) / 10, reduce: reduce };
  };

  // kept for the rest of the page
  window.hytHeroJobs = function () { return countryDots.slice(); };  // the dots on the disc
  window.hytHeroJobPoint = function (name) {
    var c = countryByKey[norm(name)];
    if (!c) return null;
    var p = project(c.cx, c.cy);
    var rect = canvas.getBoundingClientRect();
    return { x: rect.left + (cx + p.x * R) * (rect.width / W), y: rect.top + (cy - p.y * R) * (rect.height / H), front: p.z > 0 };
  };
  window.hytHeroReset = function () {
    lon0 = HOME.lon; lat0 = HOME.lat; zoom = 1;
    velLon = velLat = 0;
    flight = null; center = null; centreAt = 0;
    setActive(null, 0, 0);
    size();
    syncResetChip();
  };

  /* The loop runs only while the disc is on screen and the tab is visible.
   *
   * The canvas is the hero card at full width and up to 2x pixel density, and this loop used to
   * repaint it forever: measured on the local build at 1440x900, hiding the canvas took the page
   * from 17.6 to 28.4 fps of scroll, so the disc was the single largest paint cost on the page and
   * it kept paying it while scrolled out of view and while the tab was in the background. Nothing
   * about the picture changes here: the same frame is drawn by the same render(), one frame is
   * drawn immediately on return so the disc is never blank, and the loop resumes from there. */
  var rafId = 0, running = false;
  /* Whether the canvas is on screen. The loop keeps its place and draws nothing while it is not,
     and while the tab is hidden: the frames nobody sees are the cheapest ones to skip. */
  var offscreen = false;
  if (canvas && typeof IntersectionObserver === 'function') {
    new IntersectionObserver(function (entries) { offscreen = !entries[0].isIntersecting; }, { threshold: 0 }).observe(canvas);
  }

  function pause() {
    if (!running) return;
    running = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }

  function resume() {
    if (running) return;
    running = true;
    lastT = 0;          /* so the first dt after a pause is one frame, not the whole pause */
    render();           /* exactly one frame, drawn now, before the loop takes over */
    rafId = requestAnimationFrame(frame);
  }

  function watchVisibility() {
    if (typeof IntersectionObserver === 'function') {
      new IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          if (entries[i].isIntersecting) { if (!document.hidden) resume(); } else { pause(); }
        }
      }, { threshold: 0 }).observe(canvas);
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { pause(); return; }
      var r = canvas.getBoundingClientRect();
      if (r.bottom > 0 && r.top < (window.innerHeight || 0) && r.right > 0 && r.left < (window.innerWidth || 0)) resume();
    });
  }

  function start() {
    var begin = function () { boot(); watchVisibility(); resume(); };
    if (canvas.clientWidth > 20) { begin(); return; }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', begin);
    } else { begin(); }
  }
  start();
})();
