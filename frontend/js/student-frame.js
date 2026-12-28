/* HuntYourTrack · the student workspace's frame layer
   ---------------------------------------------------------------------------
   The design set approved for the student side draws four figures on the overview
   (Saved, Roadmaps, CV match, Milestones), a CV progress panel under them, then
   the roadmaps and milestones panels; and every section opens with a bar that
   carries the section's own tabs and their counts.

   This file builds those three things out of data the page already reads from the
   API - /saves, /roadmap, /achievements and the CV overlap the dashboard scored -
   and it draws nothing it could not read. A block whose source has not answered
   says so; a figure with no data behind it is not printed as a zero.

   It adds no destination and removes none: the dock's list is js/dock-model.js.
   =========================================================================== */
(function (window, document) {
  'use strict';

  var body = document.body;
  if (!body || !body.classList.contains('hyt-ws-body')) return;

  /* ------------------------------------------------------------------ helpers */
  function token() {
    try {
      return window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || '';
    } catch (e) { return ''; }
  }

  function api(path) {
    var t = token();
    if (!t) return Promise.resolve(null);
    return fetch('/api/v1' + path, { headers: { Authorization: 'Bearer ' + t } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  /* How long the saved figure waits before it calls the read failed: the same ladder the
     dashboard uses for its own lists, so there is one notion of how long we wait, in one place. */
  var READ_RETRY_MS = [0, 400, 1200, 3000, 6000, 12000];

  /* api() answers null for a read that failed, which is the right answer for a helper that has to
     return something and the wrong answer for a figure: null is not "you have saved nothing", it
     is "nobody answered". That is the swallow this row shipped with - a failed /saves arrived as
     null, readState turned it into [], and the card printed a confident 0 over a server that never
     replied. This read says which of the two it got, and it asks again before it gives up. */
  function readSaves() {
    var attempt = 0;
    function once() {
      var t = token();
      if (!t) return Promise.resolve({ answered: false, rows: [] });
      return fetch('/api/v1/saves', { headers: { Authorization: 'Bearer ' + t } })
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        })
        .then(function (data) {
          return { answered: true, rows: (data && Array.isArray(data.saved)) ? data.saved : [] };
        })
        .catch(function () {
          attempt += 1;
          if (attempt >= READ_RETRY_MS.length) return { answered: false, rows: [] };
          return new Promise(function (res) { setTimeout(res, READ_RETRY_MS[attempt]); }).then(once);
        });
    }
    return once();
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }

  function num(v) {
    var n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function plural(n, one, many) { return n === 1 ? one : (many || one + 's'); }

  var ICON = {
    saved: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg>',
    roadmaps: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>',
    cv: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg>',
    badge: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="9" r="6"/><path d="M8.6 14.6 7 22l5-3 5 3-1.6-7.4"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    tick: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    plus: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>'
  };

  /* ------------------------------------------------------------ the four figures
     The dashboard's own row is four figures it fills itself (saved, applications,
     certificates, CV overlap). The approved set leads with Saved, Roadmaps, CV match
     and Milestones, so this row is drawn beside it from the same sources and the
     dashboard's own row is left in the document, hidden, still the thing that
     computes the CV overlap these figures read. */
  function figureCard(icon, label, value, caption, id) {
    var destination = { saved: 'saved', roadmaps: 'roadmap', cv: 'cv', badge: 'sf-dashboard-badges' }[icon];
    var labelId = 'sf-figure-label-' + icon;
    var totalId = id || 'sf-figure-total-' + icon;
    /* THE ONE FIGURE WHOSE HREF NAMES A BLOCK RATHER THAN A SECTION. Saved, Roadmaps and CV overlap
       name a section, so the workspace router opens it on the hash alone. Badges names the badges
       block, which lives inside the achievements section, and the router does not know it: measured
       at 375 on 28 December, the press set #sf-dashboard-badges, the section stayed inactive, the
       block measured 0 by 0 and the page did not move - a figure painted like the other three that
       took the reader nowhere. The attribute below is what the handler at the bottom of this file
       reads to open the section first. */
    var opensSection = icon === 'badge' ? ' data-ws-open="achievements"' : '';
    return '<a class="hyt-kpi-card sf-figure-link" href="#' + destination + '"' + opensSection + ' aria-labelledby="' + labelId
      + '" aria-describedby="' + totalId + '">'
      + '<div class="hyt-kpi-icon-badge" aria-hidden="true">' + ICON[icon] + '</div>'
      + '<div class="hyt-kpi-label" id="' + labelId + '">' + esc(label) + '</div>'
      + '<div class="hyt-kpi-value" id="' + totalId + '">' + esc(value) + '</div>'
      + '<div class="hyt-kpi-caption">' + caption + '</div></a>';
  }

  /* The row is drawn before any read answers, with a dash in every figure. A figure shows a number
     only when the read that owns it has answered; until then it shows a dash, never a zero and
     never a partial count painted as final. */
  function figureRow() {
    var existing = document.getElementById('sf-figures');
    if (existing) return existing;
    /* The anchor is the slot student.html keeps where the retired KPI band stood. A page that has
       the frame but no slot falls back to the charts block, and a page with neither puts the row
       at the top of the overview; both are real positions in this document, and the slot is the
       one the page ships, so the fallbacks are for a copy of the markup that has drifted rather
       than for the path this page takes. */
    var slot = document.getElementById('hyt-student-figures-slot');
    var charts = document.getElementById('student-charts');
    var section = document.querySelector('.hyt-ws-section[data-ws-section="overview"]');
    var anchor = slot || charts;
    var row = el('div', 'hyt-kpi-grid');
    row.id = 'sf-figures';
    row.innerHTML = figureCard('saved', 'Saved', '\u2014', '')
      + figureCard('roadmaps', 'Roadmaps', '\u2014', '')
      + figureCard('cv', 'CV overlap', '\u2014', '')
      + figureCard('badge', 'Badges', '\u2014', '');
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(row, anchor);
    else if (section) section.insertBefore(row, section.firstChild);
    else return null;
    return row;
  }

  /* One figure, one read: whichever answer arrives first fills only its own card. */
  function fillFigure(index, value, caption) {
    var row = document.getElementById('sf-figures');
    if (!row) return;
    var card = row.children[index];
    if (!card) return;
    var v = card.querySelector('.hyt-kpi-value');
    var c = card.querySelector('.hyt-kpi-caption');
    if (v && value !== undefined) v.textContent = String(value);
    if (c && caption !== undefined) c.textContent = String(caption);
  }

  function buildFigures(state) {
    /* This used to bail out when #hyt-kpi-grid was missing, because that grid was the anchor the
       row was inserted against. The grid is gone and the anchor is #hyt-student-figures-slot, so
       the guard belongs on the row, not on the band that no longer exists. */
    var existing = document.getElementById('sf-figures');
    if (existing && existing.dataset.sfFilled === '1') return;
    if (existing) existing.parentNode.removeChild(existing);

    var saved = state.saved || [];
    var byType = { course: 0, internship: 0, job: 0, provider: 0 };
    saved.forEach(function (r) { var k = String(r.item_type || ''); if (byType[k] != null) byType[k] += 1; });
    var savedTotal = saved.length;
    var parts = [];
    if (byType.course) parts.push(byType.course + ' ' + plural(byType.course, 'course'));
    if (byType.internship) parts.push(byType.internship + ' ' + plural(byType.internship, 'internship'));
    if (byType.job) parts.push(byType.job + ' ' + plural(byType.job, 'job'));
    if (byType.provider) parts.push(byType.provider + ' ' + plural(byType.provider, 'provider'));
    /* Nothing saved is the figure itself, so the caption under it would repeat the zero. The other
       three captions each carry a fact the figure does not - a share, a reason for the dash, a
       denominator - and only this one had nothing of its own to say. */
    var savedCaption = parts.length ? parts.join(', ') : '';

    var roadmap = state.roadmap;
    var plans = state.roadmaps && state.roadmaps.roadmaps ? state.roadmaps.roadmaps : null;
    var roadmapCount = plans ? num(state.roadmaps.count) : (roadmap && !roadmap.empty ? 1 : 0);
    /* A seat with no plan prints 0 and no caption: "None yet" under a 0 is the figure said twice,
       and the panel below it says in one sentence that no roadmap is saved and offers the button. */
    var roadmapCaption = roadmapCount
      ? (plans && state.roadmaps.totals && num(state.roadmaps.totals.percent) !== null
        ? num(state.roadmaps.totals.percent) + '% of the boxes done'
        : 'Saved on your account')
      : '';

    /* the CV figure is the stored read, never a zero standing in for "not read": a dash and the
       reason, or the score and how many skills the read found */
    var cvMax = state.cv && state.cv.max !== null && state.cv.max !== undefined && Number(state.cv.max) > 0
      ? Number(state.cv.max) : 100;
    var cvValue = state.cvScore === null || state.cvScore === undefined
      ? '\u2014'
      : (cvMax === 100 ? Math.round(state.cvScore) + '%' : Math.round(state.cvScore) + ' / ' + Math.round(cvMax));
    var cvCaption = state.cvState === 'unavailable'
      ? 'CV read unavailable'
      : (state.cvState === 'read'
        ? (state.cvSkills
          ? state.cvSkills + ' ' + plural(state.cvSkills, 'skill') + ' \u00b7 average overlap'
          : 'Average overlap of the postings it ranked')
        : 'No CV read yet');

    /* the count is the list the API returned, so the label can never disagree with the badges
       drawn under it. The line under the figure carries the denominator and nothing else: it read
       "1 of 10 earned" under a figure that already says 1, which is the number twice on one card.
       A seat with no badge list is not a zero - nothing was tracked - and that is what the caption
       says instead of a denominator. */
    var badgeList = (state.badges && state.badges.badges) || null;
    var earned = badgeList ? num(state.badges.earned) : state.milestones.filter(function (m) { return m.earned; }).length;
    var total = badgeList ? num(state.badges.total) : state.milestones.length;
    var milestoneCaption = total ? 'of ' + total + ' badges' : 'Not tracked yet';

    var row = figureRow();
    if (!row) return;
    if (state.savesState === 'failed') {
      /* The card does not change for this. It keeps the dash it already shows before data
         arrives, and it keeps the caption it already had, which is none - the card is the icon,
         the word, the number and the line under it, exactly as it renders on any other load.
         What changed is invisible: the read now says it did not answer, so the figure stays a
         dash instead of becoming a zero nobody measured. The ladder above has already retried
         for twenty-two seconds, and the next visit asks again. */
      fillFigure(0, '\u2014', '');
    } else {
      fillFigure(0, String(savedTotal), esc(savedCaption));
    }
    fillFigure(1, String(roadmapCount), esc(roadmapCaption));
    fillFigure(2, cvValue, esc(cvCaption));
    fillFigure(3, String(earned), esc(milestoneCaption));
    row.dataset.sfFilled = '1';
  }

  /* ------------------------------------------------------------- the CV panel */
  function cvPanel(state) {
    /* the CV panel reads the same stored read as the figure above it, so the two cannot disagree */
    var ats = state && state.cvScore !== null && state.cvScore !== undefined ? state.cvScore : null;
    var hasCv = ats !== null;
    /* The five stages are the five steps a CV actually goes through on this account, and each one
       is done when the record carries what that step produced: the file that was kept, the text
       that was read out of it, the skills the check found, the gaps it named, and the gaps a
       finished course has closed since. The first used to be called "No CV" and was marked Done
       for every account that had one, which is the one thing a card about your CV must not say.
       A note only where it says something: the stage being worked on says "Start here" (nothing
       behind it yet) or "Next", the ones behind it say "Done", the ones ahead say nothing. */
    var hasFile = !!(state && (state.cvFile || (state.cv && state.cv.file && state.cv.file.name)));
    var hasText = !!(state && state.cvCharacters > 0);
    var hasSkills = !!(state && state.cvSkills > 0);
    var hasGaps = !!(state && state.cvGaps > 0);
    var closedSome = !!(state && state.gapsClosed);
    var steps = [hasFile, hasText, hasSkills, hasGaps, closedSome];
    var names = ['CV uploaded', 'Read', 'Skills found', 'Gaps found', 'Gaps closed'];
    var firstOpen = steps.indexOf(false);
    var stages = names.map(function (name, i) {
      var note = '';
      if (i < firstOpen) note = 'Done';
      else if (i === firstOpen) note = firstOpen === 0 ? 'Start here' : 'Next';
      return { name: name, note: note };
    });
    var done = firstOpen === -1 ? 5 : firstOpen;
    var reached = Math.min(firstOpen === -1 ? 5 : firstOpen + 1, 5);

    var panel = el('section', 'hyt-panel-card sf-cvpanel' + (hasCv ? '' : ' sf-cvpanel--empty'));
    panel.id = 'sf-cv-panel';
    panel.innerHTML =
      /* the score is the top row's figure and nothing else on this screen: the card keeps its
         progress strip and the pill only when it has no reading to repeat */
      /* One control, not two: a panel that offers "Open CV & ATS" in its head and again as a
         button under the strip is the same link twice in one card. With a CV read, the head link
         is the way in and the button goes; with no CV, the button is the only thing that names
         the action and the head link goes. */
      '<h2>' + (hasCv ? 'Your CV' : 'Your CV<span class="sf-pill sf-pill--muted">No CV yet</span>')
        + (hasCv ? '<a class="sf-panel-link" href="#cv">Open CV &amp; ATS <span aria-hidden="true">›</span></a>' : '') + '</h2>'
      + '<div class="sf-cv-stages">' + stages.map(function (s, i) {
          var cls = 'sf-cv-stage' + (i + 1 < reached ? ' is-done' : (i + 1 === reached ? ' is-current' : ''));
          return '<div class="' + cls + '"><div class="sf-cv-dot">' + (i + 1 < reached ? ICON.check : '') + '</div>'
            + '<div class="sf-cv-stage-name">' + esc(s.name) + '</div>'
            + '<div class="sf-cv-stage-note">' + esc(s.note) + '</div></div>';
        }).join('') + '</div>'
      /* The line under the strip counts the stages that are done; it does not explain how the panel
         works. The empty state's pill already says "No CV yet" and the button already says what to
         do, so on an account with no CV this row is the button alone. */
      + '<div class="sf-cv-reached' + (hasCv ? '' : ' is-action-only') + '"><div class="sf-cv-reached-text">'
        + (hasCv ? '<b>' + done + ' of 5 stages done.</b> ' + (5 - done) + ' left.' : '')
        + '</div>' + (hasCv ? '' : '<a class="btn btn-primary" href="#cv" data-open="cv-form">Add your CV</a>') + '</div>';
    return panel;
  }

  /* ------------------------------------------------- the roadmaps + milestones */
  function roadmapRows(state) {
    var rm = state.roadmap;
    if (!rm || rm.empty || !rm.track) {
      /* One sentence and the action beside it. What a roadmap is was a second sentence explaining
         the panel to a reader who is looking at the button that starts one. */
      return '<div class="sf-empty sf-roadmap-empty"><span>No roadmap saved yet.</span>'
        + '<a class="btn btn-primary" href="#roadmap" data-open="roadmap-form">New roadmap</a></div>';
    }
    var name = String(rm.track).replace(/-/g, ' ').replace(/^\w/, function (c) { return c.toUpperCase(); });
    /* The count is the endpoint's own progress, the same number the figure above this panel reads:
       GET /roadmap answers progress { boxes, done, percent } computed from the stored payload by the
       rule the canvas uses. This used to look for rm.roadmap.boxes, which the payload does not
       have - a plan is { ids, done, cards } - so every plan read "0 of 0 boxes done, 0%" while the
       figure above it read the real percentage. */
    var prog = (rm && rm.progress) || null;
    var boxes = prog && prog.boxes != null ? Number(prog.boxes) : 0;
    var done = prog && prog.done != null ? Number(prog.done) : 0;
    var pct = prog && prog.percent != null ? Number(prog.percent) : (boxes ? Math.round((done / boxes) * 100) : 0);
    return '<div class="sf-rm-row"><div class="sf-rm-top"><span class="sf-rm-name">' + esc(name) + '</span>'
      + '<span class="sf-pill ' + (pct === 100 ? 'sf-pill--good' : 'sf-pill--accent') + '">'
      + (pct === 100 ? 'Finished' : 'In planning') + '</span></div>'
      + '<div class="sf-bar"><span style="width:' + pct + '%"></span></div>'
      + '<div class="sf-rm-foot"><span>' + done + ' of ' + boxes + ' boxes done</span><span>' + pct + '%</span></div></div>';
  }

  /* The badges are the API's list: every badge it returns is drawn, and one it says is not earned
     is drawn as not earned rather than hidden. The count above them is the same list, so the two
     cannot disagree. */
  function badgeList(state) {
    return (state.badges && Array.isArray(state.badges.badges)) ? state.badges.badges : null;
  }

  function badgeEarned(state) {
    var list = badgeList(state);
    return list ? num(state.badges.earned) : state.milestones.filter(function (m) { return m.earned; }).length;
  }

  function badgeTotal(state) {
    var list = badgeList(state);
    return list ? num(state.badges.total) : state.milestones.length;
  }

  var BADGE_ICON = [
    [/save|bookmark/i, 'saved'],
    [/roadmap|plan/i, 'roadmaps'],
    [/cv|resume/i, 'cv'],
    [/course|complet|achiev/i, 'badge']
  ];

  function badgePlaques(state) {
    var list = badgeList(state);
    if (!list) return state.milestones.map(plaque).join('');
    return list.map(function (b) {
      var icon = 'badge';
      for (var i = 0; i < BADGE_ICON.length; i++) {
        if (BADGE_ICON[i][0].test(String(b.key || '') + ' ' + String(b.label || ''))) { icon = BADGE_ICON[i][1]; break; }
      }
      /* a badge's own progress, said the way a person would say it: the count while it is short,
         the unit alone once it is met */
      var note = String(b.description || '');
      var cur = num(b.current);
      var target = num(b.target);
      if (target !== null && cur !== null) {
        if (target > 1) note = cur + ' of ' + target + (b.unit ? ' ' + b.unit : '');
        else note = b.earned ? (b.unit ? '1 ' + b.unit : 'Earned') : (b.unit ? 'No ' + b.unit + ' yet' : 'Not yet');
      }
      return plaque({ name: String(b.label || b.key || 'Badge'), note: note, icon: icon, earned: !!b.earned });
    }).join('');
  }

  function roadmapHeading(state) {
    var plans = state.roadmaps && Array.isArray(state.roadmaps.roadmaps) ? state.roadmaps : null;
    if (plans) {
      var n = num(plans.count);
      return n + (n === 1 ? ' roadmap' : ' roadmaps');
    }
    return (state.roadmap && !state.roadmap.empty) ? '1 roadmap' : '0 roadmaps';
  }

  function plaque(m) {
    return '<div class="sf-plaque' + (m.earned ? '' : ' is-locked') + '">'
      + '<div class="sf-plaque-ico">' + (ICON[m.icon] || ICON.badge) + '</div>'
      + '<div class="sf-plaque-name">' + esc(m.name) + '</div>'
      + '<div class="sf-plaque-note">' + esc(m.note) + '</div>'
      + '<span class="sf-pill ' + (m.earned ? 'sf-pill--accent' : 'sf-pill--muted') + '">'
      + (m.earned ? 'Earned' : 'Locked') + '</span></div>';
  }

  function buildOverviewExtras(state) {
    var section = document.querySelector('[data-ws-section="overview"]');
    if (!section || document.getElementById('sf-cv-panel')) return;
    var cv = cvPanel(state);
    /* the chart board is the block these panels sit above; anchoring on a named block keeps
       the order the design set draws whatever else the dashboard re-renders */
    var anchor = document.getElementById('student-charts')
      || document.getElementById('hyt-kpi-grid')
      || document.getElementById('sf-figures');
    if (!anchor || !anchor.parentNode) return;
    /* The split: the five-step strip is the CV page's, not the overview's. It is built here because
       this is where its state is read, and it is placed under the CV page's own title. On the
       overview the same fact is the "CV overlap" tile, which opens that page. */
    var cvSection = document.querySelector('[data-ws-section="cv"]');
    if (cvSection) {
      var cvHead = cvSection.querySelector('.hyt-section-head');
      cvSection.insertBefore(cv, cvHead ? cvHead.nextSibling : cvSection.firstChild);
    }

    /* The split, as drawn at 14:28: the overview keeps the KPI band, the saved chart beside the
       Following list and the three link rows. The roadmaps block and its row go - the Roadmaps
       figure on the band opens the page that owns them - and the badge grid leaves for
       Achievements, where a person goes to see what they have earned. The count stays on the band
       as a tile, which is the summary this page is for. */
    var badges = el('div', 'sf-overview-right');
    badges.innerHTML =
        '<section class="hyt-panel-card" id="sf-dashboard-badges"><h2>Badges</h2>'
        + '<div class="sf-plaques">' + badgePlaques(state) + '</div></section>';
    var ach = document.querySelector('[data-ws-section="achievements"]');
    if (ach) {
      var tabs = ach.querySelector('.sf-secbar') || ach.querySelector('[role="tablist"]');
      if (tabs && tabs.parentNode) tabs.parentNode.insertBefore(badges, tabs);
      else ach.appendChild(badges);
    }
    try { overviewChartOnly(); } catch (e) {}
    /* The board is drawn after this pass runs, and it is redrawn whenever a save lands. Watching
       the board itself means the shape is the same after a repaint as it was at first paint. */
    var board = document.getElementById('student-charts');
    if (board && !board.dataset.sfShape) {
      board.dataset.sfShape = '1';
      var pending = null;
      new MutationObserver(function () {
        if (pending) return;
        pending = setTimeout(function () { pending = null; try { overviewChartOnly(); } catch (e) {} }, 60);
      }).observe(board, { childList: true });
      holdBoardHeight(board);
    }
  }

  /* THE BOARD DOES NOT LOSE HEIGHT WHILE IT REDRAWS. The chart grid is filled after the reads
     answer, emptied as part of a repaint, and filled again: measured at 375x480 on 28 December,
     #student-charts reads 487px at load, 108px about 1.6s in, and 487px again by 2.5s, and nothing
     else on the overview moves - so the page lost and regained 379px underneath a reader who had
     already started scrolling. This holds the height the board last had for a moment after it
     shrinks, so the page under the reader does not move, and releases the hold once the redraw is
     back. It is the same trade the short-painting card took: a reserved gap for a moment is better
     than a page that moves under the finger. */
  function holdBoardHeight(board) {
    if (!window.ResizeObserver) return;
    /* The tallest the board has ever been, held as its floor. Pinning the maximum rather than
       watching for a shrink is deliberate: a shrink is observed after the frame that lost the
       height, so a release-on-settle version still lets the page move for a frame or two, and the
       reader feels exactly that. A floor cannot be late. The cost is the same as the card that
       paints at its final height: if the board ever legitimately holds fewer cards, the page keeps
       the gap rather than moving under the reader. */
    var held = 0;
    new ResizeObserver(function (entries) {
      var h = entries[0].contentRect.height;
      if (h > held) {
        held = h;
        board.style.minHeight = Math.round(h) + 'px';
      }
    }).observe(board);
  }

  /* The two chart cards that belong under the plan: what was saved, and the applications by
     status. They are the page's own nodes, drawn by its own renderer, so this moves the cards
     rather than redrawing them - every chart, handler and id inside them stays as it was born.
   *
   * The page can redraw that grid after a save, which would leave a stale copy in this column and
   * a fresh one back in the grid. So the move is written to be repeatable: it is run again when the
   * grid's children change, and the fresh card replaces the copy that was here. */
  /* The overview draws one chart, and the two cards that used to sit beside it said the same thing
     as two tiles on the band above them: "What you saved" repeated the Saved figure and
     "Applications" repeated the Applications figure. The split's shape is the band, the saved chart
     beside who the reader follows, then the three link rows, so those two cards go with the row
     they were moved into, and their counts stay on the band where every count on this page lives. */
  function overviewChartOnly() {
    var charts = document.getElementById('student-charts');
    if (!charts) return;
    [].slice.call(charts.children).forEach(function (card) {
      var title = (card.querySelector('h2, h3, .hyt-chart-title') || {}).textContent || '';
      if (/^\s*(What you saved|Applications)\b/i.test(title)) card.remove();
    });
    /* The Following list is not moved into this board: the page rewrites the board's children on
       every save, which would take the list with it. It keeps its own place beside the board, and
       the overview's grid puts the two side by side. */
  }

  function overviewColumnCards() {
    var charts = document.getElementById('student-charts');
    var left = document.getElementById('sf-overview-left');
    if (!charts || !left) return;
    /* The applications card is titled "Applications" now that it is a table rather than a bar
       chart, and this mover is what lifts it out of the chart grid and into the left column. The
       list has to name the card it moves, or the card stays in a hidden host and never draws. */
    var TITLES = ['What you saved', 'Applications'];
    TITLES.forEach(function (title) {
      var fresh = [].slice.call(charts.querySelectorAll('.hyt-panel-card')).filter(function (card) {
        var head = card.querySelector('h2,h3');
        return head && String(head.textContent || '').trim().indexOf(title) === 0;
      })[0];
      if (!fresh) return;
      [].slice.call(left.querySelectorAll('.hyt-panel-card')).forEach(function (card) {
        var head = card.querySelector('h2,h3');
        if (card !== fresh && head && String(head.textContent || '').trim().indexOf(title) === 0) card.remove();
      });
      if (fresh.parentNode !== left) left.appendChild(fresh);
    });
    balanceOverviewColumns();
  }


  /* ------------------------------------------------------- saved, grouped by type
     The approved set draws Saved as three labelled groups - Courses, Internships, Jobs -
     each with its own count, not one mixed grid. The cards are the ones the page already
     drew; they are moved into a group panel, never re-rendered, so every control on a card
     keeps the handler it was born with. */
  /* The re-entrancy guard lives on regroup(), the only caller that moves nodes; groupSaved
     itself must not bail when that guard is up, or it returns before it has drawn anything. */
  var regrouping = false;

  function groupSaved() {
    var grid = document.getElementById('student-saved-grid');
    if (!grid) return;
    var section = document.querySelector('[data-ws-section="saved"]');
    if (!section) return;

    var items = [].slice.call(grid.querySelectorAll('[data-saved-type]'));
    var others = document.getElementById('student-saved-others');
    var rows = others ? [].slice.call(others.children) : [];
    if (!items.length && !rows.length) return;

    var host = document.getElementById('sf-saved-groups');
    if (!host) {
      host = el('div', 'sf-saved-groups');
      host.id = 'sf-saved-groups';
      var strip = document.getElementById('student-strip-saved');
      var bar = section.querySelector('.sf-secbar');
      if (bar && bar.nextSibling) section.insertBefore(host, bar.nextSibling);
      else if (strip) strip.parentNode.insertBefore(host, strip.nextSibling);
      else section.appendChild(host);
    }

    /* Rebuild only when the cards themselves changed. The page repaints its grid, and rebuilding
       on every mutation fed the observer its own writes until the page locked up; a signature of
       what is drawn ends that, because a pass with nothing new changes nothing. */
    var sig = items.map(function (n) { return n.dataset.savedType + ':' + (n.textContent || '').length; }).join('|')
      + '#' + rows.length;
    if (host.dataset.sfSig === sig) return;
    host.dataset.sfSig = sig;

    var types = [
      { key: 'course', label: 'Courses' },
      { key: 'internship', label: 'Internships' },
      { key: 'job', label: 'Jobs' }
    ];
    types.forEach(function (t) {
      var mine = items.filter(function (n) { return n.dataset.savedType === t.key; });
      var listRows = t.key === 'job' ? rows : [];
      var count = mine.length + listRows.length;
      var panel = host.querySelector('[data-group="' + t.key + '"]');
      if (!count) { if (panel) panel.parentNode.removeChild(panel); return; }
      if (!panel) {
        panel = el('section', 'hyt-panel-card sf-group');
        panel.dataset.group = t.key;
        host.appendChild(panel);
      }
      panel.innerHTML = '<h2>' + esc(t.label)
        + '<span class="sf-pill sf-pill--muted">' + count + '</span></h2>'
        + '<div class="hyt-cards-grid sf-group-grid"></div>';
      var box = panel.querySelector('.sf-group-grid');
      /* Copies, not moves: the page owns those nodes and repaints them, and moving them out of its
         grid is what made the two fight. A copy keeps the card the page drew, and arm() wires the
         controls on it the same way it wires the originals. */
      mine.forEach(function (n) { box.appendChild(cleanClone(n)); });
      listRows.forEach(function (n) {
        var wrap = el('div', 'sf-group-rows');
        wrap.appendChild(cleanClone(n));
        box.appendChild(wrap);
      });
      if (window.HYT_CARDS && typeof window.HYT_CARDS.arm === 'function') {
        try { window.HYT_CARDS.arm(box); } catch (e) {}
      }
    });

    var oldPanel = grid.closest('.hyt-panel-card');
    if (oldPanel) oldPanel.classList.add('sf-legacy-figures');
  }

  /* A copy carries the card's own ids with it, and two nodes with one id is a broken page. */
  function cleanClone(node) {
    var copy = node.cloneNode(true);
    copy.removeAttribute('id');
    [].slice.call(copy.querySelectorAll('[id]')).forEach(function (n) { n.removeAttribute('id'); });
    return copy;
  }

  /* The dashboard paints its saved cards after the session resolves, and it can replace the
     grid node itself when it repaints. Watching the grid alone missed both: the observer sat on
     a node that was gone, and the first groupSaved ran against an empty grid. So watch the whole
     Saved section, and re-run on a short schedule after load until the cards are there. */
  function watchSaved() {
    var section = document.querySelector('[data-ws-section="saved"]');
    if (!section || section.dataset.sfWatched) return;
    section.dataset.sfWatched = '1';
    var pending = null;
    new MutationObserver(function () {
      if (pending) return;
      pending = setTimeout(function () {
        pending = null;
        regroup();
      }, 250);
    }).observe(section, { childList: true, subtree: true });
    [600, 1500, 3000, 5000].forEach(function (ms) { setTimeout(regroup, ms); });
    window.addEventListener('hashchange', function () {
      if (String(window.location.hash || '').indexOf('saved') !== -1) regroup();
    });
  }

  function regroup() {
    if (regrouping) return;
    regrouping = true;
    try { groupSaved(); } finally { regrouping = false; }
  }

  /* ------------------------------------------------------------------- state */
  function readState() {
    return Promise.all([
      readSaves(), api('/roadmap'), api('/achievements'),
      /* The three the account answers itself: the badges it has earned, the plans it holds with
         their own progress, and the count of what it saved by type. Each is read separately and
         allowed to fail on its own - a page that cannot read its badges still draws its cards. */
      api('/badges').catch(function () { return null; }),
      api('/roadmaps').catch(function () { return null; }),
      api('/saves/summary').catch(function () { return null; }),
      /* the CV the account already had read, kept on the account by GET /cv: the score, the file
         it came from and the skills it found. The dashboard used to read the score off the legacy
         KPI element, which only ever held what this page load had checked, so a student whose CV
         had been read showed 0% and "no CV read yet" until they uploaded it again. */
      api('/auth/cv').catch(function () { return null; })
    ]).then(function (res) {
      var savesRead = res[0] || { answered: false, rows: [] };
      var saves = savesRead.rows;
      var roadmap = res[1] || null;
      var achievements = (res[2] && Array.isArray(res[2].achievements)) ? res[2].achievements : [];
      var cvRes = res[6] || null;
      var cvRead = cvRes && cvRes.cv ? cvRes.cv : null;
      var cvScore = cvRead && cvRead.score !== null && cvRead.score !== undefined && isFinite(Number(cvRead.score))
        ? Number(cvRead.score) : null;
      var cvSkills = cvRead && Array.isArray(cvRead.skills) ? cvRead.skills.length : 0;
      /* Every stage of the strip below is a fact the record carries, so the strip cannot mark a
         stage done that the account has nothing behind: the file that was kept, the text that was
         read out of it, the skills that were found, the gaps the check named. */
      var cvFile = !!(cvRead && cvRead.file && cvRead.file.name);
      var cvCharacters = cvRead && cvRead.characters ? Number(cvRead.characters) : 0;
      var cvGaps = cvRead && cvRead.gaps !== null && cvRead.gaps !== undefined ? Number(cvRead.gaps) : 0;
      /* three states, because they mean different things on screen: the read answered with a CV,
         it answered that there is none, or it did not answer at all */
      var cvState = !cvRes ? 'unavailable' : (cvScore === null ? 'none' : 'read');
      var hasRoadmap = !!(roadmap && !roadmap.empty && roadmap.track);
      var hasCourse = saves.some(function (s) { return String(s.item_type) === 'course'; });
      var milestones = [
        { name: 'CV uploaded', note: 'Add a readable CV', icon: 'cv', earned: cvScore !== null },
        { name: 'Roadmap started', note: 'Save a plan', icon: 'roadmaps', earned: hasRoadmap },
        { name: 'First save', note: 'Bookmark a course', icon: 'saved', earned: saves.length > 0 },
        { name: 'First course done', note: 'Record a completion', icon: 'badge', earned: achievements.length > 0 }
      ];
      var badges = res[3] && Array.isArray(res[3].badges) ? res[3] : null;
      var roadmaps = res[4] && Array.isArray(res[4].roadmaps) ? res[4] : null;
      var summary = res[5] && res[5].counts ? res[5] : null;
      return {
        saved: saves,
        /* Three states for the saved figure, because a dash has two reasons and they are not the
           same sentence: no session to read (the figure is not drawn at all), a read that answered
           (rows, possibly none), and a read that did not answer (a dash and the way back). */
        savesState: !token() ? 'unknown' : (savesRead.answered ? 'ready' : 'failed'),
        roadmap: roadmap,
        achievements: achievements,
        badges: badges,
        roadmaps: roadmaps,
        summary: summary,
        cv: cvRead,
        cvScore: cvScore,
        cvSkills: cvSkills,
        cvFile: cvFile,
        cvCharacters: cvCharacters,
        cvGaps: cvGaps,
        cvState: cvState,
        hasCv: cvScore !== null,
        gapsClosed: cvScore !== null && achievements.length > 0,
        hasCourse: hasCourse,
        milestones: milestones
      };
    });
  }

  /* ------------------------------------------------------------- section bars */
  function secbarFor(sectionId, tabs, onPick) {
    var section = document.querySelector('[data-ws-section="' + sectionId + '"]');
    if (!section || section.querySelector(':scope > .sf-secbar')) return null;
    var bar = el('div', 'sf-secbar');
    bar.setAttribute('role', 'tablist');
    var row = el('div', 'sf-secbar-tabs');
    tabs.forEach(function (t, i) {
      var b = el('button', 'sf-secbar-tab' + (i === 0 ? ' is-active' : ''));
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', i === 0 ? 'true' : 'false');
      b.dataset.value = t.value;
      b.innerHTML = esc(t.label) + (t.count != null ? ' <span class="sf-count">' + t.count + '</span>' : '');
      row.appendChild(b);
    });
    bar.appendChild(row);
    var head = section.querySelector('.hyt-section-head');
    if (head && head.nextSibling) section.insertBefore(bar, head.nextSibling);
    else section.insertBefore(bar, section.firstChild);
    if (onPick) {
      bar.addEventListener('click', function (e) {
        var b = e.target.closest('.sf-secbar-tab');
        if (!b) return;
        bar.querySelectorAll('.sf-secbar-tab').forEach(function (x) {
          x.classList.toggle('is-active', x === b);
          x.setAttribute('aria-selected', x === b ? 'true' : 'false');
        });
        onPick(b.dataset.value);
      });
    }
    return bar;
  }

  function buildSavedBar(state) {
    var grid = document.getElementById('student-saved-grid');
    if (!grid) return;
    var byType = { course: 0, internship: 0, job: 0 };
    state.saved.forEach(function (r) { var k = String(r.item_type || ''); if (byType[k] != null) byType[k] += 1; });
    var total = state.saved.length;
    var bar = secbarFor('saved', [
      { value: 'all', label: 'All', count: total },
      { value: 'course', label: 'Courses', count: byType.course },
      { value: 'internship', label: 'Internships', count: byType.internship },
      { value: 'job', label: 'Jobs', count: byType.job }
    ], function (value) {
      savedFilter.type = value;
      filterSaved();
    });
    /* The page now draws the three groups itself, each with its own heading and count, so the
       panel heading that used to say what the single grid held is dropped rather than left to
       disagree with them. */
    var panel = grid.closest('.hyt-panel-card');
    var head = panel && panel.querySelector('h2');
    if (head) head.style.display = 'none';

    if (bar && !bar.querySelector('.sf-secbar-search')) {
      var spacer = el('div', 'sf-secbar-spacer');
      var box = el('label', 'sf-secbar-search');
      box.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>'
        + '<input type="search" placeholder="Search saved" aria-label="Search your saved items">';
      bar.appendChild(spacer);
      bar.appendChild(box);
      box.querySelector('input').addEventListener('input', function (e) {
        savedFilter.q = String(e.target.value || '').trim().toLowerCase();
        filterSaved();
      });
    }
    /* The bar is a filter over rows. Its counts are read from the cards the page has drawn, not
       from the account's list: on a page whose saves are this browser's own, the account answered
       nothing and every tab read 0 over four cards. And at zero rows the bar goes, because a
       four-way filter over nothing is a control that cannot change anything. */
    syncSavedBar();
    if (window.MutationObserver && !grid.dataset.sfBarWatched) {
      grid.dataset.sfBarWatched = '1';
      var watcher = new MutationObserver(function () { syncSavedBar(); });
      watcher.observe(grid, { childList: true });
      var others = document.getElementById('student-saved-others');
      if (others) watcher.observe(others, { childList: true });
    }
  }

  /* The tab counts and the bar's presence, both from the rows on the page. */
  function syncSavedBar() {
    var section = document.querySelector('[data-ws-section="saved"]');
    if (!section) return;
    var bar = section.querySelector(':scope > .sf-secbar');
    if (!bar) return;
    var rows = [].slice.call(section.querySelectorAll('#student-saved-grid [data-saved-type]'));
    var others = section.querySelectorAll('#student-saved-others > *').length;
    var counts = { all: rows.length + others, course: 0, internship: 0, job: 0 };
    rows.forEach(function (n) {
      var k = String(n.dataset.savedType || '');
      if (counts[k] != null) counts[k] += 1;
    });
    bar.hidden = counts.all === 0;
    [].slice.call(bar.querySelectorAll('.sf-secbar-tab')).forEach(function (b) {
      var n = counts[b.dataset.value];
      if (n == null) return;
      var pill = b.querySelector('.sf-count');
      if (!pill) { pill = el('span', 'sf-count'); b.appendChild(pill); }
      if (pill.textContent !== String(n)) pill.textContent = String(n);
    });
  }

  var savedFilter = { type: 'all', q: '' };

  function filterSaved(value) {
    if (typeof value === 'string') savedFilter.type = value;
    var section = document.querySelector('[data-ws-section="saved"]');
    if (!section) return;
    section.querySelectorAll('[data-saved-type]').forEach(function (n) {
      var typeOk = savedFilter.type === 'all' || n.dataset.savedType === savedFilter.type;
      var textOk = !savedFilter.q || String(n.textContent || '').toLowerCase().indexOf(savedFilter.q) !== -1;
      n.style.display = typeOk && textOk ? '' : 'none';
    });
    /* a group whose every card is filtered out says so instead of showing an empty panel */
    section.querySelectorAll('[data-group]').forEach(function (panel) {
      var rows = panel.querySelectorAll('[data-saved-type]');
      var any = false;
      rows.forEach(function (n) { if (n.style.display !== 'none') any = true; });
      panel.style.display = rows.length && !any ? 'none' : '';
    });
    /* Hiding every group left the grid's own card standing as a bare frame with nothing in it, and
       said nothing about why - the sentence this comment has always promised was never written. A
       filter with nothing in it now says so in its own words, and the frame goes with the cards.
       The page's zero state stays the page's: with nothing saved at all, "Nothing saved yet" is the
       true sentence and this one must not stand over it. */
    var rows = section.querySelectorAll('[data-saved-type]');
    var shown = 0;
    [].slice.call(rows).forEach(function (n) { if (n.style.display !== 'none') shown += 1; });
    var filtered = savedFilter.q !== '' || savedFilter.type !== 'all';
    var card = null;
    [].slice.call(section.querySelectorAll('.hyt-panel-card')).forEach(function (c) {
      if (!card && c.querySelector('#student-saved-grid')) card = c;
    });
    var note = document.getElementById('sf-saved-filter-empty');
    if (rows.length && filtered && !shown) {
      if (!note) {
        note = el('p', 'sf-saved-empty text-muted');
        note.id = 'sf-saved-filter-empty';
        var host = document.getElementById('sf-saved-groups');
        if (host && host.parentNode) host.parentNode.insertBefore(note, host);
        else if (card && card.parentNode) card.parentNode.insertBefore(note, card);
        else section.appendChild(note);
      }
      note.textContent = savedFilter.q
        ? 'Nothing saved matches \u201c' + savedFilter.q + '\u201d.'
        : ({ course: 'Nothing saved in courses yet.',
             internship: 'Nothing saved in internships yet.',
             job: 'Nothing saved in jobs yet.' }[savedFilter.type] || 'Nothing saved in this list yet.');
      if (card) card.hidden = true;
    } else {
      if (note) note.remove();
      if (card) card.hidden = false;
    }
  }

  /* The chip the role used to sit in is drawn by js/shared-shell.js, which no longer adds the
     seat pill: he decided against it, and the chip says the account's name. */
  /* The design set carries the keyboard shortcut inside the search field. The shortcut
     itself already exists (js/workspace-dock.js binds Ctrl/Cmd+K), so the hint is a label
     for a real binding, not a decoration. */
  function searchHint() {
    var form = document.getElementById('hyt-ws-search-form');
    if (!form || form.querySelector('.sf-kbd')) return;
    var k = el('kbd', 'sf-kbd');
    k.textContent = 'Ctrl K';
    form.appendChild(k);
  }


  /* An empty chart reads as "this product has nothing", which is worse than no chart. The
     dashboard draws a chart card with a "Nothing to plot yet" line when it has no dated rows; the
     card is hidden while it says that, and it comes back by itself when the account has rows the
     API sends as instants. */
  function hideEmptyCharts() {
    [].slice.call(document.querySelectorAll('.hyt-chart-card')).forEach(function (card) {
      var empty = card.querySelector('.hyt-chart-empty');
      card.style.display = empty ? 'none' : '';
    });
  }

  /* ------------------------------------------------- settings: what you are editing
     The public-profile card is named for the page it opens, so it shows that page small, and it
     reads the same fields the form above edits: what is previewed is what will be saved. The
     appearance preview beside the controls does the same job for the theme, the palette and the
     text size, so a change is visible where it is made. */
  function settingsPreviews() {
    var section = document.querySelector('[data-ws-section="settings"]');
    if (!section) return;

    var host = document.getElementById('sf-profile-preview');
    if (host && !host.dataset.sfWired) {
      var paint = function () {
        var name = (document.getElementById('settings-name') || {}).value || '';
        var dept = (document.getElementById('settings-department') || {}).value || '';
        var bio = (document.getElementById('settings-bio') || {}).value || '';
        var facSel = document.getElementById('settings-faculty');
        var fac = facSel && facSel.selectedOptions && facSel.selectedOptions[0] ? facSel.selectedOptions[0].textContent : '';
        if (!name) {
          try {
            var u = JSON.parse(window.localStorage.getItem('hyt_session_user') || 'null');
            name = (u && u.name) || '';
          } catch (e) {}
        }
        var initial = String(name).trim().charAt(0).toUpperCase() || 'U';
        host.innerHTML = '<div class="sf-pv-top">'
          + '<span class="sf-pv-avatar">' + esc(initial) + '</span>'
          + '<div><div class="sf-pv-name">' + esc(name || 'Your name') + '</div>'
          + '<div class="sf-pv-sub">' + esc([dept, fac && fac !== 'Not set' ? fac : ''].filter(Boolean).join(' \u00b7 ') || 'Add your faculty and major') + '</div></div>'
          + '</div>'
          + '<p class="sf-pv-bio">' + esc(bio || 'One line about the track you are pursuing shows here.') + '</p>'
          + '<div class="sf-pv-foot"><span class="sf-pill sf-pill--muted">Preview of profile.html</span></div>';
      };
      paint();
      ['settings-name', 'settings-department', 'settings-bio', 'settings-faculty'].forEach(function (id) {
        var n = document.getElementById(id);
        if (n) { n.addEventListener('input', paint); n.addEventListener('change', paint); }
      });
      host.dataset.sfWired = '1';
    }

    var ap = document.getElementById('sf-appearance-preview');
    if (ap && !ap.dataset.sfWired) {
      var paintAppearance = function () {
        var theme = document.documentElement.getAttribute('data-theme') || 'system';
        var palette = document.documentElement.getAttribute('data-palette') || 'north';
        ap.innerHTML = '<div class="sf-ap-card">'
          + '<div class="sf-ap-title">A card in the current theme</div>'
          + '<p class="sf-ap-body">Sample paragraph at <span class="sf-ap-size"></span> on the ' + esc(theme) + ' theme. Change the theme, the palette or the text size and this follows.</p>'
          + '<div class="sf-ap-actions"><span class="sf-ap-btn">Primary</span><span class="sf-ap-ghost">Secondary</span></div>'
          + '<div class="sf-ap-field"><span class="sf-ap-field-label">A field</span>'
          + '<div class="sf-ap-input">Text you type looks like this</div></div>'
          + '<div class="sf-ap-readout">Theme ' + esc(theme) + ' \u00b7 Palette ' + esc(palette) + ' \u00b7 Sample text <span class="sf-ap-size"></span></div>'
          + '</div>';
        var sampleSize = getComputedStyle(ap.querySelector('.sf-ap-body')).fontSize;
        ap.querySelectorAll('.sf-ap-size').forEach(function (label) { label.textContent = sampleSize; });
      };
      paintAppearance();
      if (window.MutationObserver) {
        new MutationObserver(paintAppearance).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-palette', 'data-text-size', 'style', 'class'] });
      }
      ap.dataset.sfWired = '1';
    }
  }

  /* The phone bar's height, measured rather than assumed.
   *
   * style.css reserves room at the foot of the page for the bar using --hyt-dock-space, but nothing
   * ever set that variable, so every page kept the 60px fallback whatever the bar actually was.
   * On a phone with a safe-area inset, or with the text size turned up, the bar grows past the
   * fallback and the last card on the page ends up underneath it. This measures the bar on the
   * student pages and writes the real height into the variable the reserve already reads. */
  function measureDockSpace() {
    var dock = document.querySelector('.hyt-dock');
    var root = document.documentElement;
    if (!dock) return;
    if (window.innerWidth > 960) { root.style.removeProperty('--hyt-dock-space'); return; }
    var h = Math.round(dock.getBoundingClientRect().height);
    if (h > 0) root.style.setProperty('--hyt-dock-space', h + 'px');
  }

  /* The page redraws its chart grid after a save; the two cards this column carries are moved
     back into it when that happens, so the column is refilled rather than left short. */
  function watchOverviewColumns() {
    var charts = document.getElementById('student-charts');
    if (!charts || charts.dataset.sfWatched || !window.MutationObserver) return;
    charts.dataset.sfWatched = '1';
    new MutationObserver(function () { try { overviewColumnCards(); } catch (e) {} })
      .observe(charts, { childList: true });
  }

  /* Both columns end on the same line, at whatever width the window is.
   *
   * Which cards go on which side is a fixed rule, but the heights are not: the same cards are much
   * taller in a narrow column than in a wide one, so a split that balances at 1440 leaves the right
   * column half empty at 1337. Rather than tune two sets of columns for two widths, the taller
   * column hands its last card to the shorter one until the two ends are within a card's line of
   * each other. Nothing is invented and nothing is stretched - a card moves whole, with its own
   * content and handlers - and the plan stays where it is, because the plan is the column's anchor. */
  function balanceOverviewColumns() {
    var left = document.getElementById('sf-overview-left');
    var right = document.getElementById('sf-overview-right') || document.querySelector('.sf-overview-right');
    if (!left || !right || window.innerWidth < 1021) return;
    for (var i = 0; i < 4; i++) {
      var lh = left.getBoundingClientRect().height;
      var rh = right.getBoundingClientRect().height;
      if (Math.abs(lh - rh) <= 120) break;
      var from = lh > rh ? left : right;
      var to = lh > rh ? right : left;
      var kids = [].slice.call(from.children);
      var last = kids[kids.length - 1];
      if (!last || kids.length <= 1) break;
      var head = last.querySelector('h2,h3');
      if (head && /^Your roadmaps/.test(String(head.textContent || '').trim())) break;
      to.appendChild(last);
    }
  }

  /* ------------------------------------------------------------------- start */
  function run() {
    try { measureDockSpace(); } catch (e) {}
    try { watchOverviewColumns(); } catch (e) {}
    window.addEventListener('resize', function () { try { balanceOverviewColumns(); } catch (e) {} });
    /* the page draws its chart cards after its own reads answer, which is after this runs: balance
       again once they are there, and once more after a beat, rather than trusting one moment */
    [600, 1600, 3200].forEach(function (ms) { setTimeout(function () { try { balanceOverviewColumns(); } catch (e) {} }, ms); });
    window.addEventListener('resize', function () { try { measureDockSpace(); } catch (e) {} });
    window.addEventListener('orientationchange', function () { setTimeout(function () { try { measureDockSpace(); } catch (e) {} }, 250); });
    try { figureRow(); } catch (e) {}
    readState().then(function (state) {
      try { buildFigures(state); } catch (e) { /* a figure row is not worth a broken page */ }
      try { buildOverviewExtras(state); } catch (e) {}
      try { buildSavedBar(state); } catch (e) {}
      /* The three-group split is parked: moving the dashboard's own cards out of its grid makes
         the page fight its renderer (it repaints the grid, we move the new cards, it repaints
         again) and the page locks up. The bar and the filter are safe and stay; the groups come
         back rendered from state, with HYT_CARDS.arm wiring the cards, not by moving nodes. */
      /* Parked again, and this time on evidence: with the groups live the Saved page locks up
         intermittently, and the opportunity cards come out of the copy with no height at all.
         The card itself is fine - in the catalogue the same component measures 569px and paints -
         so the fault is in grouping cards the dashboard owns, not in the card. The groups come
         back when the page's own renderer draws them into their hosts, which is where the job
         rows also have to become cards. */
      try { if (window.HYT_STUDENT_FRAME_GROUPS === true) { watchSaved(); groupSaved(); } } catch (e) {}
      try { searchHint(); } catch (e) {}
      try { settingsPreviews(); } catch (e) {}
      /* the dashboard paints its chart cards after its own reads, so this is asked again as they
         land rather than once, before they exist */
      try { hideEmptyCharts(); } catch (e) {}
      [600, 1500, 3000, 5000].forEach(function (ms) {
        setTimeout(function () { try { hideEmptyCharts(); } catch (e) {} }, ms);
      });
    });
  }

  /* Two dashboard links are written as actions, so pressing one does the action rather than only
   * changing section. "Add your CV" lands in the CV section with the card in view and, on a pointer
   * device, the caret on its first control; "New roadmap" opens the same create box the roadmap's
   * own "+ New project" opens. A finger gets the card in view and no keyboard, because a keyboard
   * that arrives before a field has been chosen covers the thing the person was looking at.
   *
   * Measured before this: both links landed in exactly the state their figure card lands in -
   * section open, no dialog, focus on the body - so the two words promised an action that the press
   * did not perform. */
  function openAfterNavigation() {
    if (document.documentElement.dataset.hytOpenAfter === '1') return;
    document.documentElement.dataset.hytOpenAfter = '1';
    document.addEventListener('click', function (event) {
      var a = event.target && event.target.closest ? event.target.closest('a[data-open]') : null;
      if (!a) return;
      var what = a.getAttribute('data-open');
      /* the hash navigation runs first, so the section is on screen when this fires */
      setTimeout(function () {
        if (what === 'roadmap-form') {
          var surface = window.HYT_ROADMAP_SURFACE;
          if (surface && typeof surface.openProjectForm === 'function') surface.openProjectForm();
          return;
        }
        if (what === 'cv-form') {
          var card = document.getElementById('cv-upload-card');
          if (card) { try { card.scrollIntoView({ block: 'center' }); } catch (e) { /* no smooth scroll */ } }
          var hover = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
          var first = document.getElementById('cv-choose-btn');
          if (hover && first) { try { first.focus({ preventScroll: true }); } catch (e) { /* still usable */ } }
        }
      }, 80);
    });
  }
  openAfterNavigation();

  /* A figure whose href names a block inside a section: open the section through the router's own
     entry point, then bring the block into view. The hash is left as the press wrote it, because it
     names the block the reader asked for and rewriting it to the section would move the address out
     from under them. Two passes at the scroll, because the section's own content is laid out in the
     frame the class lands on. */
  (function figureOpensBlock() {
    document.addEventListener('click', function (event) {
      var a = event.target && event.target.closest ? event.target.closest('a[data-ws-open]') : null;
      if (!a) return;
      var id = a.getAttribute('data-ws-open');
      var block = document.getElementById(String(a.getAttribute('href') || '').replace(/^#/, ''));
      var bring = function () {
        if (!block) return;
        try { block.scrollIntoView({ block: 'start' }); } catch (e) { /* no smooth scroll here */ }
      };
      setTimeout(function () {
        if (window.HYT_WORKSPACE && typeof window.HYT_WORKSPACE.select === 'function') {
          window.HYT_WORKSPACE.select(id, { updateHash: false });
        }
        bring();
        setTimeout(bring, 220);
      }, 60);
    });
  })();

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once: true });
  else run();

  /* The dashboard paints its figures after the session resolves, so the CV overlap the
     panels read may arrive a moment later than this file. One re-run when the page says
     the session is ready, and one quiet retry for the case where it was already ready. */
  document.addEventListener('hyt:session-ready', function () { setTimeout(run, 400); });
  setTimeout(function () { if (!document.getElementById('sf-figures')) run(); }, 2500);

  /* Draw the figure row again from the reads as they stand now.
   *
   * The row is drawn once, at first paint, and buildFigures refuses a second draw of the same row -
   * so a course saved after the page loaded left the Saved figure reading the number it had before
   * the save, with the panel under it listing three. One screen, two answers, the wrong one on top.
   * The page's own sync (student.html) calls this when its reads settle, which is the moment the
   * panel is redrawn: one trigger, one order, and the figure cannot disagree with the panel it sits
   * above. */
  function refreshFigures() {
    var existing = document.getElementById('sf-figures');
    if (existing) existing.dataset.sfFilled = '0';
    return readState().then(function (state) {
      try { buildFigures(state); } catch (e) { /* the number keeps what it had */ }
    });
  }

  window.HYT_STUDENT_FRAME = { refresh: run, refreshFigures: refreshFigures, filterSaved: filterSaved, groupSaved: groupSaved };

  /* Rows arrive in the order they were read.

     A grid that has just been given rows for the first time plays a short stagger, 70ms a row, and
     then does not play again: a redraw from a filter, a page change or a catalogue reload is not a
     first look, and a stagger there would make every press feel slow. A grid that was emptied is
     armed again - the next draw after an empty one is a first look too - which is why the flag sits
     on the element and is cleared by an empty draw rather than being kept for the page's lifetime.

     The cap is ten rows. Past the tenth there is nothing left to see, because the rest are below the
     screen, and a hundred rows waiting their turn would put a second of blank grid where the page
     used to paint at once. */
  var ROWS_IN_STEP_MS = 70;
  var ROWS_IN_MAX = 10;

  function rowsIn(root, hasRows) {
    if (!root) return;
    var grids = [];
    if (root.matches && root.matches('.hyt-cards-grid, .hyt-unified-grid')) grids.push(root);
    if (root.querySelectorAll) grids = grids.concat([].slice.call(root.querySelectorAll('.hyt-cards-grid, .hyt-unified-grid')));
    grids.forEach(function (grid) {
      if (!grid) return;
      if (!hasRows || !grid.children.length) {
        /* an empty draw arms the grid again: it has nothing to stagger, and the next draw of rows
           into it is the first look at them */
        grid.removeAttribute('data-rows-in-done');
        return;
      }
      if (grid.getAttribute('data-rows-in-done') === '1') return;
      /* A grid nobody can see is not a first look. The draw almost always lands before the reader
         opens the section - the data arrives at load, the section opens on a press - and a stagger
         that runs inside a hidden panel is motion nobody ever sees, with the cards already settled
         by the time the panel appears. So the grid is watched instead, and plays on the frame it
         first becomes visible. */
      var box = grid.getBoundingClientRect();
      if (grid.offsetParent === null || !box.width || !box.height) {
        if (typeof IntersectionObserver !== 'function') return;
        if (grid.__rowsWatch) return;
        grid.__rowsWatch = new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            if (!entry.isIntersecting) return;
            grid.__rowsWatch.disconnect();
            grid.__rowsWatch = null;
            window.requestAnimationFrame(function () { rowsIn(grid, true); });
          });
        });
        grid.__rowsWatch.observe(grid);
        return;
      }
      if (grid.__rowsWatch) { grid.__rowsWatch.disconnect(); grid.__rowsWatch = null; }
      grid.setAttribute('data-rows-in-done', '1');
      [].slice.call(grid.children).forEach(function (row, i) {
        if (row.style) row.style.setProperty('--row-i', String(Math.min(i, ROWS_IN_MAX)));
      });
      grid.setAttribute('data-rows-in', '');
      window.setTimeout(function () {
        grid.removeAttribute('data-rows-in');
        [].slice.call(grid.children).forEach(function (row) {
          if (row.style) row.style.removeProperty('--row-i');
        });
      }, ROWS_IN_STEP_MS * ROWS_IN_MAX + 400);
    });
  }

  /* The section a grid lives in can open after the grid was drawn. This is the same first look
     arriving late rather than early, so it plays the same way: once, and only into a grid that has
     not been seen yet. The dock announces both moments. */
  function armVisible() {
    var grids = document.querySelectorAll('[data-ws-section].active .hyt-cards-grid, [data-ws-section].active .hyt-unified-grid');
    /* two frames: the section's own switch paints first, and a grid measured before that paint has
       no box, which reads as hidden and would never be armed */
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        [].slice.call(grids).forEach(function (grid) {
          if (grid && grid.children.length) rowsIn(grid, true);
        });
      });
    });
  }

  document.addEventListener('hyt:section-shown', function () { window.setTimeout(armVisible, 60); });
  document.addEventListener('hyt:section-open', function () { window.setTimeout(armVisible, 60); });
  window.addEventListener('hashchange', function () { window.setTimeout(armVisible, 60); });

  window.HYT_ROWS_IN = { play: rowsIn, arm: armVisible };
})(window, document);
