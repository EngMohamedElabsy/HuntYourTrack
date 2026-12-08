/* HuntYourTrack · hero planet
   A dot-matrix Earth: a sphere of points, dense over land so the continents read, rotating
   slowly, with a pin for every country the catalogue is sourced from, sized by how many
   providers sit there. The landmask is Natural Earth 1:110m land (public domain), shipped as
   data/earth-landmask.json; the pins come from data/earth-pins.json. Stops for reduced motion. */
(function () {
/* data lives beside the page tree: pages/*.html sit one level down, root pages do not */
var HYT_DATA_BASE = (function () { return /\/pages\//.test(location.pathname) ? '../data/' : 'data/'; })();
  'use strict';
  var canvas = document.getElementById('hyt-hero-galaxy-canvas');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var W = 0, H = 0, dpr = Math.min(window.devicePixelRatio || 1, 2);
  var land = [], pins = [], pinPts = [], mask = null, meta = null, hover = null, hoverAt = null;
  var jobPins = [], jobMax = 1, moved = 0, downX = 0, downY = 0;
  var G = null;   // the geometry the last frame was drawn with, so hit-testing lands on the marks
  var pointerSpin = 0, pointerTarget = 0;   // pointer-follow rotation, eased
  var zoom = 1, dragging = false, lastX = 0, pinchDist = 0;
  var heroVisible = true;   // the globe stops drawing when it is off screen
  // where a job country sits on the globe; only countries the jobs file names are drawn
  var JOB_GEO = {
    'Egypt': [26.8, 30.8], 'United Arab Emirates': [24.0, 54.0], 'Saudi Arabia': [24.0, 45.0],
    'Qatar': [25.3, 51.2], 'Kuwait': [29.3, 47.5], 'Jordan': [31.0, 36.0], 'Bahrain': [26.0, 50.5],
    'Morocco': [31.8, -7.1], 'Oman': [21.0, 57.0], 'Lebanon': [33.9, 35.9]
  };
  var SHORT = { 'United States': 'United States', 'United Kingdom': 'United Kingdom', 'South Korea': 'South Korea', 'United Arab Emirates': 'UAE', 'Russian Federation': 'Russia' };
  function shortName(n) { return SHORT[n] || n; }

  var PAL_DARK = { dot: '125,211,252', bright: 'rgba(186,230,253,0.95)', dim: 'rgba(56,189,248,0.26)',
    rim: 'rgba(34,245,234,0.55)', halo: 'rgba(56,189,248,0.16)', pin: '251,191,36', label: '#eef4ff', chip: 'rgba(10,18,34,0.78)' };
  var PAL_LIGHT = { dot: '37,99,235', bright: 'rgba(29,78,216,0.95)', dim: 'rgba(37,99,235,0.22)',
    rim: 'rgba(13,148,136,0.45)', halo: 'rgba(37,99,235,0.09)', pin: '180,83,9', label: '#0f172a', chip: 'rgba(255,255,255,0.92)' };
  function isDark() { return document.documentElement.getAttribute('data-theme') === 'dark'; }
  var T = isDark() ? PAL_DARK : PAL_LIGHT;

  function size() {
    var box = canvas.parentNode.getBoundingClientRect();
    W = Math.max(280, box.width);
    H = Math.max(300, Math.min(520, box.height || 460));
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // The land is ~3,000 cells redrawn every frame. Setting a fill style per cell was the
  // single most expensive thing on the home page, so cells are bucketed by depth and each
  // bucket is filled with one style. Alphas stay within a hair of the continuous version.
  var BUCKETS = 8, bucketX = [], bucketY = [], bucketS = [], bucketN = [];
  function allocBuckets() {
    bucketX = []; bucketY = []; bucketS = []; bucketN = [];
    for (var b = 0; b < BUCKETS; b++) {
      bucketX.push(new Float32Array(land.length));
      bucketY.push(new Float32Array(land.length));
      bucketS.push(new Float32Array(land.length));
      bucketN.push(0);
    }
  }
  function buildLand() {
    land = [];
    if (!mask) return;
    var rows = mask.rows, w = mask.width, h = mask.height;
    for (var j = 0; j < h; j++) {
      for (var i = 0; i < w; i++) {
        if (rows[j].charAt(i) !== '1') continue;
        var lon = (-180 + (i + 0.5) * (360 / w)) * Math.PI / 180;
        var lat = (90 - (j + 0.5) * (180 / h)) * Math.PI / 180;
        land.push({ x: Math.cos(lat) * Math.cos(lon), y: Math.sin(lat), z: Math.cos(lat) * Math.sin(lon) });
      }
    }
    allocBuckets();
    // Pin coordinates snapped to land once, not once per frame.
    pinPts = (pins || []).map(function (q) {
      var snap = snapToLand(q.lat, q.lon);
      return snap ? { q: q, lat: snap[0], lon: snap[1], v: toVec(snap[0], snap[1]) } : null;
    }).filter(Boolean);
  }
  // A country coordinate that falls in open water is not a place we can point at. Snap it to
  // the nearest land cell of the same mask the continents are drawn from, or drop it.
  function landAt(lat, lon) {
    if (!mask) return true;
    var i = Math.floor((lon + 180) / (360 / mask.width));
    var j = Math.floor((90 - lat) / (180 / mask.height));
    if (i < 0 || j < 0 || i >= mask.width || j >= mask.height) return false;
    return mask.rows[j].charAt(i) === '1';
  }
  function snapToLand(lat, lon) {
    if (!mask) return [lat, lon];
    if (landAt(lat, lon)) return [lat, lon];
    var stepLon = 360 / mask.width, stepLat = 180 / mask.height;
    for (var r = 1; r <= 3; r++) {
      for (var dx = -r; dx <= r; dx++) {
        for (var dy = -r; dy <= r; dy++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          var la = lat + dy * stepLat, lo = lon + dx * stepLon;
          if (la > 88 || la < -88) continue;
          if (landAt(la, lo)) return [la, lo];
        }
      }
    }
    return null;
  }
  function toVec(lat, lon) {
    var la = lat * Math.PI / 180, lo = lon * Math.PI / 180;
    return { x: Math.cos(la) * Math.cos(lo), y: Math.sin(la), z: Math.cos(la) * Math.sin(lo) };
  }

  // The rail is the catalogue speaking, not a typed list: the countries with the most
  // courses, with Egypt always on it because that is where this is being shown. The
  // window slides through the next countries as the globe turns.
  function countryCourseCounts() {
    var map = window.HYT_COUNTRY_COURSES || null;
    if (!map) return null;
    return Object.keys(map).map(function (k) { return { country: k, count: map[k] }; })
      .filter(function (r) { return r.count > 0; })
      .sort(function (a, b) { return b.count - a.count || a.country.localeCompare(b.country); });
  }
  function railCountries(t) {
    var rows = countryCourseCounts();
    if (!rows || !rows.length) return pins.slice().sort(function (a, b) { return b.count - a.count; }).slice(0, 6);
    var egypt = rows.filter(function (r) { return /^egypt$/i.test(r.country); })[0] || null;
    var pool = rows.filter(function (r) { return r !== egypt; });
    // on a phone the rail has three lines of room, not five
    var windowSize = (typeof W === 'number' && W < 520) ? 3 : 5;
    var span = Math.max(1, Math.min(pool.length, 12) - windowSize);
    var step = Math.floor((t || 0) / 9000) % Math.max(1, span + 1);
    var shown = pool.slice(step, step + windowSize);
    if (egypt && !shown.some(function (r) { return r.country === egypt.country; })) shown.push(egypt);
    return shown;
  }

  function draw(t) {
    // reserve a right-hand gutter for the fixed label rail so the chips never sit on the
    // panel edge or over the globe's arc
    var top6 = railCountries(t);
    ctx.font = '700 10px system-ui, -apple-system, sans-serif';
    var railW = 0;
    top6.forEach(function (q) { railW = Math.max(railW, ctx.measureText(shortName(q.country) + ' · ' + q.count.toLocaleString()).width); });
    var railGutter = railW + 30;
    var stageW = Math.max(W - railGutter, W * 0.5);
    // on a phone the card is the globe: centre it in the frame instead of leaving it high and
    // small with white space under it
    var narrow = (typeof W === 'number' && W < 520);
    var cx = stageW * 0.5 + 6, cy = narrow ? H * 0.5 : (H - 96) * 0.47;
    var R = Math.min(stageW * 0.46, narrow ? H * 0.44 : (H - 96) * 0.40) * zoom;
    T = isDark() ? PAL_DARK : PAL_LIGHT;
    if (!reduce) pointerSpin += (pointerTarget - pointerSpin) * 0.07;
    // The globe opens on Africa. At this phase the point in the middle of the sphere is
    // 30E, so Egypt is in front of the camera on the first frame instead of behind it,
    // and the drift is slow enough that it stays there for the first half minute.
    var SPIN_AFRICA = -1.05;
    var spin = (reduce ? 0 : t * 0.00005) + pointerSpin + SPIN_AFRICA;
    var c = Math.cos(spin), s = Math.sin(spin);
    ctx.clearRect(0, 0, W, H);

    G = { cx: cx, cy: cy, R: R, spin: spin };
    hoverAt = null;
    var halo = ctx.createRadialGradient(cx, cy, R * 0.4, cx, cy, R * 1.5);
    halo.addColorStop(0, T.halo); halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.beginPath(); ctx.arc(cx, cy, R * 1.5, 0, Math.PI * 2); ctx.fillStyle = halo; ctx.fill();

    // land dots
    // one filled cell per land cell of the mask, sized to the grid so the cells meet:
    // a continent reads as a shape, not as a cloud of dots with water inside it
    var cellPx = (Math.PI * R) / (mask ? mask.height : 72);
    var side = Math.max(1.8, cellPx * 1.16);
    for (var k = 0; k < land.length; k++) {
      var p = land[k];
      if (p.y > 0.985 || p.y < -0.985) continue;   // polar rows smear at this radius: left out
      var x = p.x * c + p.z * s, z = -p.x * s + p.z * c, y = p.y;
      if (z < -0.06) continue;
      var px = cx + x * R, py = cy - y * R;
      var depth = (z + 1) / 2;
      var s2 = side * (0.72 + depth * 0.34);
      // muted slate land: the accent colour is spent on pins and rings, not on the landmass
      // taller than wide: latitude rows sit closer together than longitude columns at
      // this grid, and the extra height is what closes the stripes into one landmass
      var bk = depth >= 1 ? BUCKETS - 1 : (depth * BUCKETS) | 0;
      if (bk < 0) bk = 0;
      var bn = bucketN[bk];
      bucketX[bk][bn] = px - s2 / 2;
      bucketY[bk][bn] = py - s2 * 0.62;
      bucketS[bk][bn] = s2;
      bucketN[bk] = bn + 1;
    }
    for (var b = 0; b < BUCKETS; b++) {
      var n = bucketN[b];
      if (!n) continue;
      var d0 = (b + 0.5) / BUCKETS;
      ctx.fillStyle = d0 > 0.62
        ? 'rgba(150,170,196,' + (0.55 + d0 * 0.25).toFixed(2) + ')'
        : 'rgba(126,146,172,' + (0.22 + d0 * 0.34).toFixed(2) + ')';
      var BX = bucketX[b], BY = bucketY[b], BS = bucketS[b];
      // one path and one fill per depth bucket, instead of a fillRect for every cell
      ctx.beginPath();
      for (var bi2 = 0; bi2 < n; bi2++) {
        var sd = BS[bi2];
        ctx.rect(BX[bi2], BY[bi2], sd, sd * 1.24);
      }
      ctx.fill();
      bucketN[b] = 0;
    }

    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.strokeStyle = T.rim; ctx.lineWidth = 1.2; ctx.stroke();

    // pins: one per country, radius by provider count. The six biggest sources keep a
    // label at all times on a rail at the right edge, with a leader line to the pin when
    // that pin is on the front of the globe.
    var maxCount = pins.reduce(function (m, q) { return Math.max(m, q.count); }, 1);
    var rail = [];
    var shown = [];
    (pinPts.length ? pinPts : []).forEach(function (pp) {
      var q = pp.q;
      var v = pp.v || toVec(pp.lat, pp.lon);
      var x = v.x * c + v.z * s, z = -v.x * s + v.z * c, y = v.y;
      var px = cx + x * R, py = cy - y * R;
      var front = z > 0.02;
      var depth = (z + 1) / 2;
      var rr = 1.6 + 3.6 * Math.sqrt(q.count / maxCount);
      var isHover = hover && hover.kind !== 'jobs' && hover.country === q.country;
      if (front) {
        ctx.beginPath(); ctx.arc(px, py, rr * 2.1, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(' + T.pin + ',' + (0.10 + depth * 0.14).toFixed(2) + ')'; ctx.fill();
      }
      ctx.beginPath(); ctx.arc(px, py, isHover ? rr * 1.4 : rr, 0, Math.PI * 2);
      ctx.fillStyle = front ? 'rgba(' + T.pin + ',' + (0.6 + depth * 0.38).toFixed(2) + ')' : 'rgba(148,180,220,0.35)';
      ctx.fill();
      if (isHover && front) hoverAt = { x: px, y: py };
      shown.push({ q: q, x: px, y: py, front: front, depth: depth });
      if (top6.indexOf(q) >= 0) rail.push({ q: q, x: px, y: py, front: front });
    });

    // job countries: a ring on the same country, sized by how many postings sit there,
    // in the globe's own cyan so a provider pin (amber) and a job ring never read alike
    jobPins.forEach(function (j) {
      var snapJ = snapToLand(j.lat, j.lon);
      if (!snapJ) return;
      var v = toVec(snapJ[0], snapJ[1]);
      var x = v.x * c + v.z * s, z = -v.x * s + v.z * c, y = v.y;
      var px = cx + x * R, py = cy - y * R;
      var front = z > 0.02;
      var depth = (z + 1) / 2;
      var rr = 4 + 6.2 * Math.sqrt(j.count / jobMax);
      var isHover = hover && hover.kind === 'jobs' && hover.country === j.country;
      if (!front) return;
      ctx.beginPath(); ctx.arc(px, py, rr, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(' + T.dot + ',' + (isHover ? 0.22 : 0.10 + depth * 0.06).toFixed(2) + ')';
      ctx.fill();
      ctx.strokeStyle = 'rgba(' + T.dot + ',' + (isHover ? 1 : (0.7 + depth * 0.28)).toFixed(2) + ')';
      ctx.lineWidth = isHover ? 2.6 : 2; ctx.stroke();
      if (isHover) hoverAt = { x: px, y: py };
    });

    // Egypt is named on the globe itself: it is the country a reader looks for first,
    // and a ring with no name is a dot. Shown only while it faces the camera.
    jobPins.forEach(function (j) {
      if (!/^egypt$/i.test(String(j.country || ''))) return;
      var v = toVec(j.lat, j.lon);
      var x = v.x * c + v.z * s, z = -v.x * s + v.z * c, y = v.y;
      if (z <= 0.02) return;
      var px = cx + x * R, py = cy - y * R;
      var txt = 'Egypt · ' + j.count + (j.count === 1 ? ' job' : ' jobs');
      ctx.font = '700 11px system-ui, -apple-system, sans-serif';
      var w = ctx.measureText(txt).width;
      var edgeX = cx + Math.sqrt(Math.max(0, R * R - (py - cy) * (py - cy)));
      var bx = Math.min(edgeX + 16, W - w - 20);
      if (bx < edgeX + 6) bx = Math.max(4, cx - R - w - 16);
      var by = py - 10;
      ctx.beginPath(); ctx.moveTo(edgeX + 2, py); ctx.lineTo(bx - 2, by + 10);
      ctx.strokeStyle = 'rgba(' + T.dot + ',0.5)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = T.chip;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx, by, w + 14, 20, 5); else ctx.rect(bx, by, w + 14, 20);
      ctx.fill();
      ctx.fillStyle = T.label; ctx.fillText(txt, bx + 7, by + 14);
    });

    // the rail: the countries the catalogue actually holds, Egypt always among them
    var rx = W - railW - 18, ry0 = 26, gap = 18;
    ctx.font = '700 10px system-ui, -apple-system, sans-serif';
    top6.forEach(function (q, i) {
      var ry = ry0 + i * gap;
      var live = rail.filter(function (o) { return o.q.country === q.country; })[0] || null;
      if (live && live.front) {
        ctx.beginPath(); ctx.moveTo(rx - 4, ry - 3); ctx.lineTo(live.x + 5, live.y);
        ctx.strokeStyle = 'rgba(' + T.pin + ',0.35)'; ctx.lineWidth = 1; ctx.stroke();
      }
      var label = shortName(q.country) + ' · ' + q.count.toLocaleString();
      var w = ctx.measureText(label).width;
      ctx.fillStyle = T.chip;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(rx, ry - 11, w + 10, 15, 4); else ctx.rect(rx, ry - 11, w + 10, 15);
      ctx.fill();
      var front = live && live.front;
      ctx.fillStyle = front ? T.label : (isDark() ? 'rgba(206,226,255,0.55)' : 'rgba(15,23,42,0.55)');
      ctx.fillText(label, rx + 5, ry);
    });

    var hoverOnRail = hover && top6.some(function (q) { return q.country === hover.country; });
    if (hover && hoverAt && !hoverOnRail) {
      {
        var bx = hoverAt.x, by = hoverAt.y;
        var txt2 = narrow ? '' : (shortName(hover.country) + ' · ' + hover.count + (hover.kind === 'jobs' ? ' jobs · open the list' : ' providers'));
        if (!txt2) return;
        ctx.font = '700 11px system-ui, sans-serif';
        var w2 = ctx.measureText(txt2).width;
        var x2 = Math.min(Math.max(bx - w2 / 2 - 8, 4), W - w2 - 20);
        ctx.fillStyle = T.chip;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x2, by + 10, w2 + 16, 22, 6); else ctx.rect(x2, by + 10, w2 + 16, 22);
        ctx.fill();
        ctx.fillStyle = T.label; ctx.fillText(txt2, x2 + 8, by + 25);
      }
    }

    if (G && !window.__hytGlobeFirstPaint) window.__hytGlobeFirstPaint = Math.round(performance.now());
    if (!reduce && heroVisible && !document.hidden) requestAnimationFrame(draw);
  }

  function hit(ev) {
    if (!pins.length || !G) return null;
    var rect = canvas.getBoundingClientRect();
    var mx = (ev.clientX - rect.left) * (W / (rect.width || W));
    var my = (ev.clientY - rect.top) * (H / (rect.height || H));
    var cx = G.cx, cy = G.cy, R = G.R, spin = G.spin;
    var c = Math.cos(spin), s = Math.sin(spin);
    var best = null, bestD = 16;
    jobPins.forEach(function (j) {
      var v = toVec(j.lat, j.lon);
      var z = -v.x * s + v.z * c;
      if (z <= 0) return;
      var px = cx + (v.x * c + v.z * s) * R, py = cy - v.y * R;
      var d = Math.hypot(px - mx, py - my);
      if (d < bestD) { bestD = d; best = { country: j.country, count: j.count, kind: 'jobs' }; }
    });
    pins.forEach(function (q) {
      var v = toVec(q.lat, q.lon);
      var z = -v.x * s + v.z * c;
      if (z <= 0) return;
      var px = cx + (v.x * c + v.z * s) * R, py = cy - v.y * R;
      var d = Math.hypot(px - mx, py - my);
      if (d < bestD) { bestD = d; best = q; }
    });
    return best;
  }

  function boot() {
    size();
    Promise.all([
      fetch(HYT_DATA_BASE + 'earth-landmask.json').then(function (r) { return r.json(); }),
      fetch(HYT_DATA_BASE + 'earth-pins.json').then(function (r) { return r.json(); }),
      fetch(HYT_DATA_BASE + 'counts.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      fetch(HYT_DATA_BASE + 'country-courses.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
    ]).then(function (res) {
      mask = res[0]; meta = res[1]; pins = (res[1] && res[1].pins) || [];
      window.HYT_COUNTRY_COURSES = res[3] || window.HYT_COUNTRY_COURSES || null;
      var byCountry = (res[2] && res[2].jobsByCountry) || null;
      if (!byCountry) {
        // Draw the sphere and the country rail now; the job rings arrive when the jobs file
        // does, so the first paint never waits on it.
        paintJobs({});
        fetch(HYT_DATA_BASE + 'jobs-live.json').then(function (r) { return r.ok ? r.json() : null; })
          .then(function (j) { return (j && j.meta && j.meta.by_country) || {}; })
          .catch(function () { return {}; })
          .then(function (bc) { paintJobs(bc); });
        return;
      }
      paintJobs(byCountry);
    }).then(function () {})
    .catch(function () {});
    function paintJobs(byCountry) {
      jobPins = Object.keys(byCountry).filter(function (k) { return JOB_GEO[k] && byCountry[k] > 0; })
        .map(function (k) { return { country: k, count: byCountry[k], lat: JOB_GEO[k][0], lon: JOB_GEO[k][1] }; });
      jobMax = jobPins.reduce(function (m, j) { return Math.max(m, j.count); }, 1);
      buildLand(); draw(0);
    }
    canvas.addEventListener('mousemove', function (e) {
      var rect = canvas.getBoundingClientRect();
      pointerTarget = ((e.clientX - rect.left) / rect.width - 0.5) * 2.4;
      hover = hit(e); canvas.style.cursor = hover ? 'pointer' : 'default';
      if (reduce) draw(0);
    });
    canvas.addEventListener('mouseleave', function () { hover = null; pointerTarget = 0; if (reduce) draw(0); });

    // drag to turn, wheel to zoom, pinch to zoom, all clamped
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', function (e) {
      dragging = true; lastX = e.clientX; moved = 0; downX = e.clientX; downY = e.clientY;
      if (canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (err) {} }
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - lastX; lastX = e.clientX;
      moved = Math.max(moved, Math.hypot(e.clientX - downX, e.clientY - downY));
      pointerTarget += dx * 0.006;
      hover = hit(e);
      if (reduce) draw(0);
    });
    window.addEventListener('pointerup', function (e) {
      dragging = false; pinchDist = 0;
      if (moved > 6) return;                       // a drag is not a click
      var h = hit(e);
      if (!h) return;
      // tapping a country that has jobs opens that list, even when a provider pin sits nearer
      var country = h.kind === 'jobs' ? h.country
        : (jobPins.filter(function (j) { return j.country === h.country; }).length ? h.country : '');
      if (country) location.href = 'pages/jobs.html?country=' + encodeURIComponent(country);
    });
    // the reset chip exists for the moment the globe is not at rest
    function syncResetChip() {
      var chip = document.getElementById('hyt-hero-reset');
      if (chip) chip.classList.toggle('is-on', Math.abs(zoom - 1) > 0.001);
    }
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      zoom = Math.max(0.8, Math.min(1.12, zoom * (e.deltaY > 0 ? 0.94 : 1.06)));
      syncResetChip();
      if (reduce) draw(0);
    }, { passive: false });
    canvas.addEventListener('touchmove', function (e) {
      if (e.touches.length !== 2) return;
      e.preventDefault();
      var d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      if (pinchDist) zoom = Math.max(0.8, Math.min(1.12, zoom * (d / pinchDist)));
      pinchDist = d;
      syncResetChip();
      if (reduce) draw(0);
    }, { passive: false });
    canvas.addEventListener('touchend', function () { pinchDist = 0; });
    window.hytHeroJobs = function () {
      return jobPins.map(function (j) { return { country: j.country, count: j.count, lat: j.lat, lon: j.lon }; });
    };
    window.hytHeroJobPoint = function (name) {
      if (!G) return null;
      var j = jobPins.filter(function (x) { return x.country === name; })[0];
      if (!j) return null;
      var rect = canvas.getBoundingClientRect();
      var c = Math.cos(G.spin), s = Math.sin(G.spin);
      var v = toVec(j.lat, j.lon);
      var z = -v.x * s + v.z * c;
      var px = G.cx + (v.x * c + v.z * s) * G.R, py = G.cy - v.y * G.R;
      return { x: rect.left + px * (rect.width / W), y: rect.top + py * (rect.height / H), front: z > 0.02 };
    };
    window.hytHeroReset = function () { zoom = 1; pointerTarget = 0; pointerSpin = 0; syncResetChip(); if (reduce) draw(0); };
    window.addEventListener('resize', function () { size(); if (reduce) draw(0); });
    /* the globe stops costing anything while it is off screen or the tab is hidden */
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        heroVisible = entries[0].isIntersecting;
        if (heroVisible) draw(performance.now());
      }, { rootMargin: '120px' }).observe(canvas);
    }
    document.addEventListener('visibilitychange', function () { if (!document.hidden) draw(performance.now()); });
  }
  (function start() {
    var cv = document.getElementById('hyt-hero-galaxy-canvas');
    if (cv && cv.clientWidth > 20) { boot(); return; }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
  })();
})();
