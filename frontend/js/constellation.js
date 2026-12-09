/* HuntYourTrack · constellation
   The Track Hunter section's drawing: a galaxy, not a globe. No rim, no rings, no
   meridians. Each discipline is its own nebula of green course points around a blue hub,
   the nebulae sit at different depths with real empty space between them, the whole field
   drifts slowly, and faint wandering lines link the hubs. Blue hub = field, green = course,
   amber = internship, sized and faded by depth. Hover a hub for its counts; the discipline
   dock and search above still filter it. Stops for reduced motion. */
(function () {
/* data lives beside the page tree: pages/*.html sit one level down, root pages do not */
var HYT_DATA_BASE = (function () { return /\/pages\//.test(location.pathname) ? '../data/' : 'data/'; })();
  'use strict';
  var canvas = document.getElementById('hyt-constellation-canvas');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');
  /* the app's Motion switch counts too, not just the OS preference (js/motion-pref.js) */
  var reduce = window.HYT_MOTION ? window.HYT_MOTION.reduced() : !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var W = 0, H = 0, dpr = Math.min(window.devicePixelRatio || 1, 2);
  var hubs = [], courses = [], internships = [], links = [], data = null, hover = null;
  var panX = 0, panY = 0, zoom = 1, dragging = false, lastX = 0, lastY = 0, pinchDist = 0;
  var selectedId = null, tapStart = null;
  /* four levels: 0 all faculties, 1 a faculty's sub-fields, 2 a sub-field's tracks, 3 the track card.
     Each level owns its own node set and label set; the back gesture rebuilds the parent level. */
  var HIER = null, level = 0, pathNodes = [], nodes = [], selNode = null;
  var fadeT0 = 0, fadeMs = 300;
  var PAL_DARK = { field: '96,165,250', fieldCore: '#dbeafe', course: '52,211,153', intern: '251,191,36',
    link: 'rgba(148,197,255,0.16)', label: '#eef4ff', chip: 'rgba(10,18,34,0.78)', edge: 'rgba(120,170,255,0.14)' };
  var PAL_LIGHT = { field: '37,99,235', fieldCore: '#1e3a8a', course: '5,150,105', intern: '180,83,9',
    link: 'rgba(37,99,235,0.14)', label: '#0f172a', chip: 'rgba(255,255,255,0.94)', edge: 'rgba(37,99,235,0.12)' };
  function isDark() { return document.documentElement.getAttribute('data-theme') === 'dark'; }
  var T = isDark() ? PAL_DARK : PAL_LIGHT;

  function size() {
    var box = canvas.parentNode.getBoundingClientRect();
    W = Math.max(280, box.width);
    H = Math.max(360, Math.min(680, box.height || 520));
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function rng(seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
  function cluster(dir, n, seed) {
    var r = rng(seed), pts = [], spread = 0.175;
    for (var i = 0; i < n; i++) {
      var u = r() * 2 - 1, th = r() * Math.PI * 2;
      var rad = spread * Math.pow(r(), 0.7);
      var x = dir[0] + Math.cos(th) * rad, y = dir[1] + u * rad * 0.9, z = dir[2] + Math.sin(th) * rad;
      var len = Math.hypot(x, y, z) || 1;
      pts.push([x / len * 0.985, y / len * 0.985, z / len * 0.985]);
    }
    return pts;
  }
  function build() {
    hubs = []; courses = []; internships = []; links = [];
    var r = rng(7919);
    var n = data.disciplines.length || 1;
    // spread the nebulae over a shell with a golden-angle spiral so no two sit on top of
    // each other, then pull each one in or out so the field has real depth
    var ga = Math.PI * (3 - Math.sqrt(5));
    data.disciplines.forEach(function (d, i) {
      var y = 1 - (i + 0.5) * 2 / n;
      var rad = Math.sqrt(Math.max(0, 1 - y * y));
      var th = ga * i + 0.7;
      var dist = 0.66 + r() * 0.42;
      var pos = [Math.cos(th) * rad * dist, y * dist * 0.92, Math.sin(th) * rad * dist];
      var spread = 0.15 + (0.12 * Math.sqrt(d.courses)) / 26;
      var pts = Math.min(900, Math.max(40, Math.round(Math.sqrt(d.courses) * 17)));
      var cr = rng(101 + i * 17);
      var cloud = [];
      for (var k = 0; k < pts; k++) {
        var u = cr() * 2 - 1, t2 = cr() * Math.PI * 2;
        var rr = spread * Math.pow(cr(), 0.55);
        var sx = Math.sqrt(1 - u * u);
        cloud.push([pos[0] + Math.cos(t2) * sx * rr,
                    pos[1] + u * rr * 0.85,
                    pos[2] + Math.sin(t2) * sx * rr]);
      }
      hubs.push({ d: d, pos: pos, i: i, spread: spread });
      cloud.forEach(function (p) { courses.push({ p: p, hub: i }); });
    });
    // a few links that wander between neighbouring nebulae
    for (var j = 0; j < hubs.length; j++) {
      var a = hubs[j].pos, b = hubs[(j + 1 + (j % 3)) % hubs.length].pos;
      var mid = [(a[0] + b[0]) / 2 + (r() - 0.5) * 0.55,
                 (a[1] + b[1]) / 2 + (r() - 0.5) * 0.55,
                 (a[2] + b[2]) / 2 + (r() - 0.5) * 0.55];
      links.push([a, mid, b]);
    }
    for (var q = 0; q < data.internships; q++) {
      internships.push([(r() * 2 - 1) * 1.25, (r() * 2 - 1) * 0.95, (r() * 2 - 1) * 1.25]);
    }
  }
  var TILT = 0.34;
  function rot(p, c, s) {
    var x = p[0] * c + p[2] * s, z = -p[0] * s + p[2] * c, y = p[1];
    var ct = Math.cos(TILT), st = Math.sin(TILT);
    return [x, y * ct - z * st, y * st + z * ct];
  }
  // perspective: nearer points land bigger and brighter, so the field has depth
  function project(p, c, s) {
    var q = rot(p, c, s);
    var f = 2.6, k = f / (f + q[2]);
    var S = Math.min(W * 0.40, H * 0.44) * zoom;
    return { x: W / 2 + panX + q[0] * S * k, y: H * 0.46 + panY - q[1] * S * k, z: q[2], k: k };
  }

  function depthOf(k) { return Math.max(0, Math.min(1, (k - 0.66) / 1.18)); }

  function draw(t) {
    T = isDark() ? PAL_DARK : PAL_LIGHT;
    var spin = reduce ? 0.7 : t * 0.00006;
    var c = Math.cos(spin), s = Math.sin(spin);
    ctx.clearRect(0, 0, W, H);
    var proj = function (p) { return project(p, c, s); };
    if (level > 0) { drawLevels(proj, t); return; }

    // wandering links between nebulae, no surface to follow
    ctx.lineWidth = 1;
    links.forEach(function (L) {
      var a = proj(L[0]), m = proj(L[1]), b = proj(L[2]);
      var d = (depthOf(a.k) + depthOf(b.k)) / 2;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(m.x, m.y, b.x, b.y);
      ctx.strokeStyle = 'rgba(120,170,255,' + (0.04 + d * 0.10).toFixed(3) + ')';
      ctx.stroke();
    });

    // course points, sized and faded by depth
    for (var k2 = 0; k2 < courses.length; k2++) {
      var p = proj(courses[k2].p), d2 = depthOf(p.k);
      if (p.x < -20 || p.x > W + 20 || p.y < -20 || p.y > H + 20) continue;
      ctx.beginPath(); ctx.arc(p.x, p.y, 0.55 + d2 * 1.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(' + T.course + ',' + (0.07 + d2 * 0.7).toFixed(2) + ')'; ctx.fill();
    }
    // internships drift free between the nebulae
    for (var m2 = 0; m2 < internships.length; m2++) {
      var q = proj(internships[m2]), dq = depthOf(q.k);
      ctx.beginPath(); ctx.arc(q.x, q.y, 0.8 + dq * 1.3, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(' + T.intern + ',' + (0.2 + dq * 0.6).toFixed(2) + ')'; ctx.fill();
    }

    // hubs

  // Field names that fit a label without being cut. These are deliberate short names for the
  // 16 disciplines, not truncations: the full name still appears in the hover readout.
  var FIELD_SHORT = {
    'Computer Science & IT': 'Computing & IT',
    'Commerce, Business & Finance': 'Business & Finance',
    'Industry & Manufacturing': 'Manufacturing',
    'Agriculture & Environment': 'Agriculture',
    'Medicine & Health Sciences': 'Medicine & Health',
    'Natural Sciences & Mathematics': 'Natural Sciences',
    'Law, Politics & Social Sciences': 'Law & Politics',
    'Arts, Design & Media': 'Arts & Design',
    'Education, Languages & Skills': 'Education',
    'Tourism, Hospitality & Services': 'Tourism',
    'Sports, Wellness & Recreation': 'Sports & Wellness',
    'Public Service, Defense & Safety': 'Public Service',
    'Transport, Maritime & Aviation': 'Transport',
    'Certifications & Tools (Cross-Field)': 'Certifications',
    'Emerging & Interdisciplinary': 'Emerging Fields'
  };
    var labelQueue = [];
    hubs.forEach(function (h) {
      var p2 = proj(h.pos), d3 = depthOf(p2.k);
      var isHover = hover && hover.d.id === h.d.id;
      var gr = 12 + d3 * 16;
      var glow = ctx.createRadialGradient(p2.x, p2.y, 1, p2.x, p2.y, gr * (isHover ? 1.5 : 1));
      glow.addColorStop(0, 'rgba(' + T.field + ',' + (0.14 + d3 * 0.42).toFixed(2) + ')');
      glow.addColorStop(1, 'rgba(' + T.field + ',0)');
      ctx.beginPath(); ctx.arc(p2.x, p2.y, gr * (isHover ? 1.5 : 1), 0, Math.PI * 2); ctx.fillStyle = glow; ctx.fill();
      ctx.beginPath(); ctx.arc(p2.x, p2.y, (isHover ? 4.4 : 3.2) * (0.75 + d3 * 0.6), 0, Math.PI * 2);
      ctx.fillStyle = d3 > 0.5 ? T.fieldCore : 'rgba(' + T.field + ',' + (0.35 + d3 * 0.6).toFixed(2) + ')'; ctx.fill();
      if (selectedId === h.d.id) {
        var rr = 15 + d3 * 12;
        var sg = ctx.createRadialGradient(p2.x, p2.y, 2, p2.x, p2.y, rr * 2);
        sg.addColorStop(0, 'rgba(245,158,11,0.55)');
        sg.addColorStop(1, 'rgba(245,158,11,0)');
        ctx.beginPath(); ctx.arc(p2.x, p2.y, rr * 2, 0, Math.PI * 2); ctx.fillStyle = sg; ctx.fill();
        ctx.beginPath(); ctx.arc(p2.x, p2.y, 7, 0, Math.PI * 2); ctx.fillStyle = '#F59E0B'; ctx.fill();
        ctx.lineWidth = 2.5; ctx.strokeStyle = '#FFFFFF'; ctx.stroke();
      }
      labelQueue.push({ name: h.d.name, x: p2.x, y: p2.y, depth: d3, courses: h.d.courses || 0, hover: isHover || selectedId === h.d.id });
    });

    var placed = [];
    var MAXLBL = Math.max(72, Math.min(132, W * 0.42));
    function fit(name) {
      var t = String(name || '');
      if (ctx.measureText(t).width <= MAXLBL - 10) return t;
      while (t.length > 2 && ctx.measureText(t + '…').width > MAXLBL - 10) t = t.slice(0, -1);
      return t + '…';
    }
    // only the biggest fields carry a standing name; the rest name themselves on hover.
    // 16 labels at once collided at 1440, and a name on top of a neighbour reads as a bug.
    var maxCourses = labelQueue.reduce(function (m, L) { return Math.max(m, L.courses); }, 0);
    var nameFloor = maxCourses * 0.16;
    labelQueue.sort(function (a, b) { return b.depth - a.depth; }).forEach(function (L) {
      if (zoom < 0.72 && !L.hover) return; // out too far: the field is a shape, not a list of names
      if (L.courses < nameFloor && !L.hover) return; // small field: its name waits for the cursor
      ctx.font = (L.hover ? '700 12px' : '600 11px') + ' system-ui, -apple-system, sans-serif';
      L.name = fit(FIELD_SHORT[L.name] || L.name);
      var w = Math.min(MAXLBL, ctx.measureText(L.name).width + 8), hgt = 16;
      var offsets = [-9, 12, -22, 26, -36, 40, -50, -64], box = null;
      for (var ci = 0; ci < offsets.length; ci++) {
        var bx = Math.min(L.x + 9, W - w - 4); if (bx < 4) bx = Math.max(4, L.x - 9 - w);
        if (bx + w > W - 4) bx = W - w - 4; if (bx < 4) bx = 4;
        var by = L.y + offsets[ci] - 9; if (by < 2) continue;
        var cand = { x: bx, y: by, w: w, h: hgt };
        var clash = placed.some(function (b) { return !(cand.x + cand.w < b.x || b.x + b.w < cand.x || cand.y + cand.h < b.y || b.y + b.h < cand.y); });
        if (!clash) { box = cand; break; }
      }
      if (!box) return; // no free slot: the label is skipped this frame, not stacked on a neighbour
      placed.push(box);
      ctx.globalAlpha = 0.45 + L.depth * 0.55;
      ctx.fillStyle = T.chip; ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(box.x, box.y, box.w, box.h, 4); else ctx.rect(box.x, box.y, box.w, box.h);
      ctx.fill(); ctx.fillStyle = T.label; ctx.fillText(L.name, box.x + 4, box.y + 11);
      ctx.globalAlpha = 1;
    });

    if (hover) {
      var hp = proj(hover.pos);
      var txt = hover.d.name + ' · ' + hover.d.courses + ' courses · ' + hover.d.tracks.toLocaleString() + ' tracks';
      ctx.font = '600 11px system-ui, sans-serif';
      var tw = ctx.measureText(txt).width;
      var bx2 = Math.min(Math.max(hp.x - tw / 2 - 8, 4), W - tw - 20), by2 = hp.y + 14;
      ctx.fillStyle = T.chip; ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx2, by2, tw + 16, 22, 6); else ctx.rect(bx2, by2, tw + 16, 22);
      ctx.fill(); ctx.fillStyle = T.label; ctx.fillText(txt, bx2 + 8, by2 + 15);
    }

    var legend = [['Field', T.field], ['Course', T.course], ['Internship', T.intern]];
    ctx.font = '600 10px system-ui, sans-serif';
    // the legend gets its own row at the top: the zoom controls own the bottom corner
    legend.forEach(function (item, i) {
      var x = 12 + i * 82, y = 18;
      ctx.beginPath(); ctx.arc(x + 4, y - 3, 3.4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(' + item[1] + ',0.95)'; ctx.fill();
      ctx.fillStyle = T.label; ctx.fillText(item[0], x + 12, y);
    });

    if (!reduce) requestAnimationFrame(draw);
  }

  /* ---------- levels 1 and 2: a parent at the centre, its children in a phyllotaxis cluster ---------- */
  // Even ring placement rather than a phyllotaxis spiral: a spiral is lopsided at nine nodes,
  // which read as a cluster drifting off centre. One ring up to fourteen children, two beyond.
  function phyll(i, n, radius) {
    if (n > 14) {
      var per = Math.ceil(n / 2), ring = i < per ? 0 : 1, k = ring ? i - per : i, cnt = ring ? n - per : per;
      var th2 = (k / cnt) * Math.PI * 2 - Math.PI / 2 + (ring ? Math.PI / cnt : 0);
      var rr = radius * (ring ? 1 : 0.56);
      return [Math.cos(th2) * rr, Math.sin(th2) * rr * 0.92, 0];
    }
    var th = (i / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2;
    var r = radius * (i % 2 ? 0.80 : 1);
    return [Math.cos(th) * r, Math.sin(th) * r * 0.92, 0];
  }
  function nodeColor(i, n) {
    // one blue-to-teal ramp, so each node keeps its own colour and the field stays one family
    var f = n > 1 ? i / (n - 1) : 0;
    var hue = 206 - f * 22, sat = 78 - f * 8, lig = 52 + f * 6;
    return 'hsl(' + hue.toFixed(0) + ',' + sat.toFixed(0) + '%,' + lig.toFixed(0) + '%)';
  }
  function buildLevel() {
    nodes = []; selNode = null; selectedId = null;
    if (!HIER) return;
    if (level === 1 && pathNodes[0]) {
      var f = pathNodes[0];
      (f.subTracks || []).forEach(function (st, i, arr) {
        nodes.push({ id: st.id, name: st.name, kind: 'sub', meta: st,
          pos: phyll(i, arr.length, 0.92), color: nodeColor(i, arr.length) });
      });
    } else if (level === 2 && pathNodes[1]) {
      var st2 = pathNodes[1];
      (st2.sampleTracks || []).forEach(function (tr, i, arr) {
        nodes.push({ id: tr.id, name: tr.title, kind: 'track', meta: tr,
          pos: phyll(i, arr.length, 0.95), color: nodeColor(i, arr.length) });
      });
    }
    updateBackBtn();
  }
  function drawLevels(proj, t) {
    var parent = pathNodes[pathNodes.length - 1];
    var fade = Math.max(0, Math.min(1, (t - fadeT0) / fadeMs));
    var grow = 0.72 + 0.28 * (fade * fade * (3 - 2 * fade));
    var centre = proj([0, 0, 0]);
    // fit the cluster to the card: measure the projected radius of the outermost node, then
    // scale every node so the cluster fills the space instead of floating as a small disc
    var targetR = Math.min(W * 0.40, H * 0.42);
    var maxR = 1;
    nodes.forEach(function (n) {
      var p0 = project([n.pos[0] * grow, n.pos[1] * grow, 0], 1, 0);
      var r0 = Math.hypot(p0.x - centre.x, p0.y - centre.y);
      if (r0 > maxR) maxR = r0;
    });
    var fill = Math.max(1, Math.min(4, targetR / maxR));

    // the parent sits at the centre, drawn into the graph with its own name above it
    var ringR = 10 + 6 * fade;
    ctx.beginPath(); ctx.arc(centre.x, centre.y, ringR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(' + T.field + ',0.9)'; ctx.fill();
    ctx.beginPath(); ctx.arc(centre.x, centre.y, ringR + 6, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(' + T.field + ',0.35)'; ctx.lineWidth = 1; ctx.stroke();

    // spokes out to each child, so the cluster reads as one parent with children
    nodes.forEach(function (n) {
      var p = project([n.pos[0] * grow * fill, n.pos[1] * grow * fill, 0], Math.cos(0), Math.sin(0));
      ctx.beginPath(); ctx.moveTo(centre.x, centre.y); ctx.lineTo(p.x, p.y);
      ctx.strokeStyle = 'rgba(120,170,255,' + (0.07 + 0.10 * fade).toFixed(3) + ')';
      ctx.lineWidth = 1; ctx.stroke();
    });

    var labelQ = [];
    nodes.forEach(function (n) {
      var p = project([n.pos[0] * grow * fill, n.pos[1] * grow * fill, 0], Math.cos(0), Math.sin(0));
      n._sx = p.x; n._sy = p.y;
      var isSel = selNode && selNode.id === n.id;
      var r = (n.kind === 'track' ? 3.2 : 5.2) * (0.9 + 0.3 * fade);
      var glow = ctx.createRadialGradient(p.x, p.y, 0.5, p.x, p.y, r * 3.4);
      glow.addColorStop(0, n.color.replace('hsl', 'hsla').replace(')', ',0.55)'));
      glow.addColorStop(1, n.color.replace('hsl', 'hsla').replace(')', ',0)'));
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 3.4, 0, Math.PI * 2); ctx.fillStyle = glow; ctx.fill();
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fillStyle = n.color; ctx.fill();
      if (isSel) {
        // the selected node keeps its own colour and takes a white ring, drawn into the graph
        ctx.beginPath(); ctx.arc(p.x, p.y, r + 4, 0, Math.PI * 2);
        ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 2.4; ctx.stroke();
        ctx.beginPath(); ctx.arc(p.x, p.y, r + 8.5, 0, Math.PI * 2);
        ctx.strokeStyle = n.color.replace('hsl', 'hsla').replace(')', ',0.55)'); ctx.lineWidth = 1.4; ctx.stroke();
      }
      labelQ.push({ n: n, x: p.x, y: p.y, sel: isSel });
    });

    var placed = [], MAXLBL = Math.max(90, Math.min(190, W * 0.46));
    if (parent) {
      ctx.font = '700 11px system-ui, sans-serif';
      var pw0 = ctx.measureText(String(parent.name || '')).width + 16;
      placed.push({ x: Math.min(Math.max(centre.x - pw0 / 2, 4), W - pw0 - 4), y: centre.y - 34, w: pw0, h: 19, isParent: true });
    }
    nodes.forEach(function (n) {
      if (n._sx == null) return;
      var rr = (n.kind === 'track' ? 4 : 6) + 3;
      placed.push({ x: n._sx - rr, y: n._sy - rr, w: rr * 2, h: rr * 2, isDot: true });
    });
    function fit(name) {
      var t2 = String(name || '');
      if (ctx.measureText(t2).width <= MAXLBL - 10) return t2;
      while (t2.length > 2 && ctx.measureText(t2 + '…').width > MAXLBL - 10) t2 = t2.slice(0, -1);
      return t2 + '…';
    }
    labelQ.sort(function (a, b) { return (b.sel ? 1 : 0) - (a.sel ? 1 : 0); }).forEach(function (L) {
      ctx.font = (L.sel ? '700 11px' : '600 11px') + ' system-ui, -apple-system, sans-serif';
      var txt = fit(L.n.name);
      var w = Math.min(MAXLBL, ctx.measureText(txt).width + 10), hgt = 17;
      var offs = [-10, 13, -23, 26, -36, 39, -49, 52, -62, 65, -76, 79], box = null;
      for (var i = 0; i < offs.length; i++) {
        var bx = Math.min(L.x + 9, W - w - 4); if (bx < 4) bx = Math.max(4, L.x - 9 - w);
        if (bx + w > W - 4) bx = W - w - 4; if (bx < 4) bx = 4;
        var by = L.y + offs[i] - 9; if (by < 24) continue;
        var cand = { x: bx, y: by, w: w, h: hgt };
        var clash = placed.some(function (b) { return !(cand.x + cand.w < b.x || b.x + b.w < cand.x || cand.y + cand.h < b.y || b.y + b.h < cand.y); });
        if (!clash) { box = cand; break; }
      }
      if (!box) {
        // the selected node's own name is never the label that gets dropped
        if (!L.sel) return;
        var fw = Math.min(MAXLBL, ctx.measureText(txt).width + 10);
        box = { x: Math.min(Math.max(L.x - fw / 2, 4), W - fw - 4), y: Math.max(24, L.y + 13 - 9), w: fw, h: hgt };
      }
      placed.push(box);
      ctx.globalAlpha = 0.55 + 0.45 * fade;
      ctx.fillStyle = T.chip; ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(box.x, box.y, box.w, box.h, 4); else ctx.rect(box.x, box.y, box.w, box.h);
      ctx.fill();
      ctx.fillStyle = L.sel ? '#FFFFFF' : T.label; ctx.fillText(txt, box.x + 5, box.y + 12);
      ctx.globalAlpha = 1;
    });

    // parent name above the centre node, so the level always says what it is inside
    if (parent) {
      ctx.font = '700 11px system-ui, sans-serif';
      var pn = String(parent.name || '');
      var pw = ctx.measureText(pn).width + 16;
      var px = Math.min(Math.max(centre.x - pw / 2, 4), W - pw - 4);
      ctx.fillStyle = T.chip; ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(px, centre.y - 34, pw, 19, 5); else ctx.rect(px, centre.y - 34, pw, 19);
      ctx.fill(); ctx.fillStyle = T.label; ctx.fillText(pn, px + 8, centre.y - 21);
    }
    var legend = level === 1 ? 'Sub-fields' : 'Tracks';
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.fillStyle = T.label; ctx.globalAlpha = 0.75;
    ctx.fillText(legend + ' · ' + nodes.length, 12, 18); ctx.globalAlpha = 1;
  }

  function updateBackBtn() {
    // the back control lives in the canvas header row, not floating over the drawing, so it
    // never sits on top of the level chip
    var host = document.querySelector('.hunter-canvas-header') || canvas.parentNode;
    var btn = document.getElementById('hyt-galaxy-back');
    if (level === 0) { if (btn) btn.remove(); return; }
    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'hyt-galaxy-back';
      btn.type = 'button';
      btn.className = 'hyt-galaxy-back';
      btn.addEventListener('click', function (e) { e.stopPropagation(); ascend(); });
      if (host) host.insertBefore(btn, host.firstChild); else canvas.parentNode.appendChild(btn);
    }
    var parent = pathNodes[pathNodes.length - 1];
    btn.textContent = '\u2190 ' + (level === 1 ? 'All faculties' : String(parent && parent.name || 'Back'));
  }

  function descend(node) {
    if (!node || node.kind === 'track') return;
    pathNodes.push(node.meta);
    level = Math.min(3, level + 1);
    // a level that always has exactly one child is not a level: go straight to the tracks
    if (node.kind === 'faculty') {
      var subs = (node.meta && node.meta.subTracks) || [];
      if (subs.length === 1) { pathNodes.push(subs[0]); level = 2; }
    }
    zoom = 1; panX = 0; panY = 0;
    fadeT0 = performance.now();
    closeSheet();
    buildLevel();
    if (reduce) draw(performance.now());
  }
  function ascend() {
    if (level === 0) return;
    // a faculty that was entered straight from its tracks (one bucket) goes back to the faculty
    // layout, not to a one-node level that never existed on the way in
    var fac = pathNodes[0];
    if (level === 2 && fac && (fac.subTracks || []).length === 1) {
      level = 0; pathNodes = [];
    } else {
      level -= 1; pathNodes.pop();
    }
    zoom = 1; panX = 0; panY = 0;
    fadeT0 = performance.now();
    closeSheet();
    if (level === 0) { nodes = []; if (reduce) draw(performance.now()); }
    else { buildLevel(); if (reduce) draw(performance.now()); }
  }

  function hitTest(ev) {
    if (!data) return null;
    var rect = canvas.getBoundingClientRect();
    var mx = ev.clientX - rect.left, my = ev.clientY - rect.top;
    var spin = reduce ? 0.7 : performance.now() * 0.00006;
    var c = Math.cos(spin), s = Math.sin(spin);
    var best = null, bestD = 34;
    if (level > 0) {
      nodes.forEach(function (n) {
        if (n._sx == null) return;
        var d = Math.hypot(n._sx - mx, n._sy - my);
        if (d < bestD) { bestD = d; best = n; }
      });
      return best;
    }
    hubs.forEach(function (h) {
      var p = project(h.pos, c, s);
      var d = Math.hypot(p.x - mx, p.y - my);
      if (d < bestD) { bestD = d; best = h; }
    });
    // a nebula is a cloud, not a dot: a press anywhere in the cloud picks that faculty, so
    // pressing a visible star never does nothing
    if (!best) {
      var near = null, nearD = 16;
      courses.forEach(function (pt) {
        var q = project(pt.p, c, s);
        var d2 = Math.hypot(q.x - mx, q.y - my);
        if (d2 < nearD) { nearD = d2; near = pt.hub; }
      });
      if (near !== null && hubs[near]) best = hubs[near];
    }
    return best;
  }

  function sheetEl() {
    var el = document.getElementById('galaxy-node-sheet');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'galaxy-node-sheet';
    el.className = 'hyt-galaxy-sheet';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Selected field');
    document.body.appendChild(el);
    return el;
  }

  function facultyMeta(id) {
    if (!HIER || !HIER.disciplines) return null;
    for (var i = 0; i < HIER.disciplines.length; i++) if (HIER.disciplines[i].id === id) return HIER.disciplines[i];
    return null;
  }

  function crumbsHtml(items) {
    return '<div class="hyt-crumbs">' + items.map(function (it, i) {
      return (i ? '<span class="hyt-crumb-sep" aria-hidden="true">\u203a</span>' : '') +
        (it.go ? '<button type="button" class="hyt-crumb is-link" data-back="' + it.go + '">' + it.name + '</button>'
               : '<span class="hyt-crumb is-current">' + it.name + '</span>');
    }).join('') + '</div>';
  }

  function openSheet(html) {
    var el = sheetEl();
    el.innerHTML = '<div class="hyt-galaxy-sheet-grip" aria-hidden="true"></div>' +
      '<div class="hyt-galaxy-sheet-body">' + html + '</div>' +
      '<button type="button" class="hyt-galaxy-sheet-close" id="galaxy-sheet-close">Close</button>';
    el.querySelector('#galaxy-sheet-close').addEventListener('click', closeSheet);
    Array.prototype.forEach.call(el.querySelectorAll('[data-back]'), function (b) {
      b.addEventListener('click', function () { ascend(); });
    });
    Array.prototype.forEach.call(el.querySelectorAll('[data-deeper]'), function (b) {
      b.addEventListener('click', function () { if (selNode) descend(selNode); });
    });
    el.classList.add('is-open');
    el.setAttribute('aria-hidden', 'false');
  }

  // Pressing a node moves the view to it: the zoom eases up and the pan keeps correcting
  // until the node sits in the middle of the canvas, then the card names it.
  var fly = null;
  function flyTo(getter, targetZoom) {
    if (!getter) return;
    if (reduce) {
      zoom = targetZoom;
      var p0 = getter();
      if (p0) { panX += W / 2 - p0.x; panY += H * 0.46 - p0.y; }
      draw(0); fly = null; return;
    }
    fly = { get: getter, tz: targetZoom, until: performance.now() + 1400 };
    requestAnimationFrame(flyTick);
  }
  function flyTick() {
    if (!fly) return;
    zoom += (fly.tz - zoom) * 0.16;
    draw(performance.now());
    var p = fly.get();
    if (p) { panX += (W / 2 - p.x) * 0.32; panY += (H * 0.46 - p.y) * 0.32; }
    var arrived = p && Math.abs(W / 2 - p.x) < 2.5 && Math.abs(H * 0.46 - p.y) < 2.5 && Math.abs(fly.tz - zoom) < 0.02;
    if (arrived || performance.now() > fly.until) { fly = null; draw(performance.now()); return; }
    requestAnimationFrame(flyTick);
  }

  function setGalaxyLabel(text) {
    var host = document.querySelector('.hunter-canvas-header') || canvas.parentNode;
    if (!host) return;
    var el = document.getElementById('hyt-galaxy-label');
    if (!el) {
      el = document.createElement('p');
      el.id = 'hyt-galaxy-label';
      el.className = 'hyt-galaxy-label';
      host.insertBefore(el, host.firstChild);
    }
    el.textContent = text || 'Whole map';
  }

  function selectNode(n) {
    if (!n) return;
    selNode = n; selectedId = n.id;
    var fac = pathNodes[0] || null, sub = pathNodes[1] || null;
    var trail = [{ name: 'All faculties', go: 1 }];
    if (fac) trail.push({ name: fac.name });
    if (sub && fac && (fac.subTracks || []).length > 1) trail.push({ name: sub.name });
    // the trail is the ancestry; the node itself is the card title below it
    var rows = [], line = '', action = '';
    if (n.kind === 'sub') {
      var listed = (n.meta.sampleTracks || []).length;
      line = 'A sub-field of ' + (fac ? fac.name : 'this faculty') + '.';
      rows.push(listed.toLocaleString() + ' tracks listed in this cluster');
      if (fac && fac.trackCount) rows.push('The faculty holds ' + Number(fac.trackCount).toLocaleString() + ' tracks in total');
      action = '<button type="button" class="btn btn-primary btn-sm hyt-galaxy-sheet-link" data-deeper="1">Open these tracks \u2192</button>';
    } else {
      line = 'A track: one line of study you can follow from its first step to its last.';
      var layer = n.meta && n.meta.layer ? n.meta.layer : null;
      if (layer) rows.push('Step ' + layer + ' of the ladder');
      if (sub) rows.push('Sits under ' + sub.name);
      if (fac) rows.push('In ' + fac.name);
      action = '<a class="btn btn-primary btn-sm hyt-galaxy-sheet-link" href="pages/courses.html?q=' +
        encodeURIComponent(String(n.name).split('&')[0].trim()) + '">Find courses for this track \u2192</a>';
    }
    setGalaxyLabel(n.name);
    openSheet(crumbsHtml(trail) +
      '<h3 class="hyt-galaxy-sheet-title">' + n.name + '</h3>' +
      '<p class="hyt-galaxy-sheet-line">' + line + '</p>' +
      (rows.length ? '<ul class="hyt-galaxy-sheet-list">' + rows.map(function (r) { return '<li>' + r + '</li>'; }).join('') + '</ul>' : '') +
      action);
    flyTo(function () { return selNode && selNode._sx != null ? { x: selNode._sx, y: selNode._sy } : null; }, Math.max(2.05, zoom * 1.5));
    if (!reduce) draw(0);
  }

  function select(h) {
    if (level > 0) return selectNode(h);
    selectedId = h.d.id;
    var el = sheetEl();
    var d = h.d;
    var fac = facultyMeta(d.id);
    var subs = fac && fac.subTracks ? fac.subTracks.length : 0;
    var rows = ['Courses in this faculty: ' + Number(d.courses || 0).toLocaleString(),
                'Tracks under it: ' + Number(d.tracks || 0).toLocaleString()];
    if (subs) rows.push('Grouped into ' + subs + ' sub-fields');
    var deeper = subs ? '<button type="button" class="btn btn-primary btn-sm hyt-galaxy-sheet-link" data-deeper="1">Open the ' + subs + ' sub-fields \u2192</button>' : '';
    selNode = { id: d.id, name: d.name, kind: 'faculty', meta: fac || d };
    setGalaxyLabel(d.name);
    openSheet(crumbsHtml([{ name: 'All faculties' }, { name: d.name }]) +
      '<h3 class="hyt-galaxy-sheet-title">' + d.name + '</h3>' +
      '<p class="hyt-galaxy-sheet-line">A faculty in the catalogue, and one of the sixteen this site is organised by.</p>' +
      '<ul class="hyt-galaxy-sheet-list">' + rows.map(function (r) { return '<li>' + r + '</li>'; }).join('') + '</ul>' +
      deeper);
    flyTo(function () {
      var spin = reduce ? 0.7 : performance.now() * 0.00006;
      return project(h.pos, Math.cos(spin), Math.sin(spin));
    }, Math.max(2.05, zoom * 1.5));
    if (!reduce) draw(0);
  }

  function closeSheet() {
    selectedId = null; selNode = null; setGalaxyLabel('Whole map');
    var el = document.getElementById('galaxy-node-sheet');
    if (el) { el.classList.remove('is-open'); el.setAttribute('aria-hidden', 'true'); }
    if (!reduce) draw(0);
  }

  function boot() {
    size();
    requestAnimationFrame(size);
    setTimeout(size, 400);
    setTimeout(function () { if (data) { size(); draw(0); } }, 1200);
    if (window.ResizeObserver) { try { new ResizeObserver(function () { size(); if (reduce && data) draw(0); }).observe(canvas.parentNode); } catch (e) {} }
    // an empty panel is not a panel: nothing is selected on load, so the graph owns the space
    var hp = document.getElementById('hooked-track-panel');
    if (hp && !hp.children.length) { hp.classList.remove('active'); hp.style.display = 'none'; }
    fetch(HYT_DATA_BASE + 'constellation.json').then(function (r) { return r.json(); }).then(function (d) { data = d; build(); draw(0); }).catch(function () {});
    (window.HYT_FETCH_RESP ? window.HYT_FETCH_RESP : fetch)(HYT_DATA_BASE + 'tracks-hierarchy.json').then(function (r) { return r.ok ? r.json() : null; }).then(function (d) { HIER = d; }).catch(function () {});
    canvas.addEventListener('mousemove', function (e) { hover = hitTest(e) || null; canvas.style.cursor = hover ? 'pointer' : 'default'; if (reduce) draw(0); });
    canvas.addEventListener('mouseleave', function () { hover = null; if (reduce) draw(0); });

    canvas.addEventListener('pointerdown', function (e) { tapStart = { x: e.clientX, y: e.clientY, t: Date.now() }; });
    canvas.addEventListener('pointerup', function (e) {
      if (!tapStart) return;
      var moved = Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y);
      var held = Date.now() - tapStart.t;
      tapStart = null;
      if (moved > 9 || held > 700) return;
      var hit = hitTest(e);
      if (hit) { select(hit); } else { closeSheet(); }
      if (reduce) draw(0);
    });
    canvas.style.touchAction = 'manipulation';

    // drag to pan, wheel or pinch to zoom around the pointer, reset to the master view
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', function (e) {
      dragging = true; lastX = e.clientX; lastY = e.clientY;
      if (canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (err) {} }
    });
    canvas.addEventListener('pointermove', function (e) {
      hover = hitTest(e) || null;
      if (!dragging) return;
      panX += e.clientX - lastX; panY += e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      if (selNode && selNode._sx != null) {
        var sx = selNode._sx + panX, sy = selNode._sy + panY;
        if (sx < -30 || sx > W + 30 || sy < -30 || sy > H + 30) closeSheet();
      }
      if (reduce) draw(0);
    });
    window.addEventListener('pointerup', function () { dragging = false; pinchDist = 0; });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      var rect = canvas.getBoundingClientRect();
      var mx = e.clientX - rect.left - W / 2 - panX, my = e.clientY - rect.top - H / 2 - panY;
      var f = e.deltaY > 0 ? 0.92 : 1.08;
      var nz = Math.max(0.6, Math.min(2.6, zoom * f));
      var r = nz / zoom;
      panX -= mx * (r - 1); panY -= my * (r - 1);
      zoom = nz;
      // zoom drives the hierarchy: cross the inner threshold on a node and it opens,
      // pull back out and the parent layout returns
      if (zoom > 1.85 && selNode && selNode.kind !== 'track') { descend(selNode); return; }
      if (zoom < 0.72 && level > 0) { ascend(); return; }
      if (reduce) draw(0);
    }, { passive: false });
    canvas.addEventListener('touchmove', function (e) {
      if (e.touches.length !== 2) return;
      e.preventDefault();
      var d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      if (pinchDist) zoom = Math.max(0.6, Math.min(2.6, zoom * (d / pinchDist)));
      pinchDist = d;
      if (reduce) draw(0);
    }, { passive: false });
    canvas.addEventListener('touchend', function () {
      pinchDist = 0;
      if (zoom > 1.85 && selNode && selNode.kind !== 'track') { descend(selNode); return; }
      if (zoom < 0.72 && level > 0) ascend();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      var el = document.getElementById('galaxy-node-sheet');
      if (el && el.classList.contains('is-open')) { closeSheet(); return; }
      if (level > 0) ascend();
    });
    // small public surface: the dock can focus a faculty, and the state is readable for checks
    window.hytGalaxyFocus = function (id) {
      var hub = null;
      hubs.forEach(function (h) { if (h.d.id === id) hub = h; });
      if (!hub) return false;
      select(hub); return true;
    };
    window.hytGalaxyState = function () {
      return { level: level, path: pathNodes.map(function (p) { return p.name; }),
        nodes: nodes.map(function (n) { return { id: n.id, name: n.name, kind: n.kind, x: n._sx, y: n._sy }; }) };
    };
    window.hytGalaxyZoom = function (dir) {
      var nz = Math.max(0.6, Math.min(2.6, zoom * (dir > 0 ? 1.14 : 0.88)));
      var r = nz / zoom; zoom = nz;
      panX *= r; panY *= r;
      if (zoom > 1.85 && selNode && selNode.kind !== 'track') { descend(selNode); return; }
      if (zoom < 0.72 && level > 0) { ascend(); return; }
      if (reduce) draw(0);
    };
    window.hytGalaxyReset = function () { zoom = 0.82; panX = 0; panY = 0; if (level > 0) { level = 0; pathNodes = []; nodes = []; updateBackBtn(); } closeSheet(); if (reduce) draw(0); };
    window.addEventListener('resize', function () { size(); if (reduce) draw(0); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
