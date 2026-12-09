/* HuntYourTrack · jobs listing
   The list is the verified posting dataset: every row has a real apply_url that opens the
   employer's own posting in a new tab. A row with no working URL never renders. The demo
   roles are gone from this page; the numbers on each card come only from the source row. */
(function () {
/* data lives beside the page tree: pages/*.html sit one level down, root pages do not */
var HYT_DATA_BASE = (function () { return /\/pages\//.test(location.pathname) ? '../data/' : 'data/'; })();
  'use strict';
  var ALL = [], VIEW = [], els = {}, page = 1, PAGE_SIZE = 12;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]; }); }
  function titleCase(s) {
    s = String(s || '').trim();
    if (!s) return 'Not stated';
    if (/^fulltime$/i.test(s.replace(/[-_\s]/g, ''))) return 'Full-time';
    if (/^parttime$/i.test(s.replace(/[-_\s]/g, ''))) return 'Part-time';
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  // One posting in the source carries an unfilled template ("Full-time · [City / Remote] ·
  // Reports to the [CTO / VP Engineering]"). Bracketed segments are dropped; if nothing
  // readable is left, the card shows no description rather than the template.
  // Feed rows carry the ATS's own field metadata in the description text: "Work Week: Sunday -
  // Thursday Work Timings: 9 AM - 6 PM", or a colon-less run like "TYPE Full time - permanent
  // WORKPLACE On site POSTED Nov 24, 2026". Those are labels, not prose, so the card drops a
  // label with a short value and keeps the sentences a person wrote. A label whose value runs
  // long is left alone, because cutting it would eat the prose that follows.
  var META_KEYS = ['employment type', 'work timings', 'working hours', 'work week', 'start date',
    'apply by', 'type', 'workplace', 'posted', 'salary', 'location', 'industry', 'contract',
    'hours', 'deadline', 'duration'];
  var META_HEAD_KEYS = ['role name', 'role'];
  var META_ANY = new RegExp('(^|[\\s.!?·)])(' + META_KEYS.join('|') + ')\\s*[:\\-–]\\s+', 'gi');
  var META_HEAD = new RegExp('^\\s*(' + META_HEAD_KEYS.join('|') + ')\\s*[:\\-–]\\s+', 'i');
  var META_BARE = new RegExp('(^|[\\s·])(TYPE|WORKPLACE|POSTED|SALARY|LOCATION)\\s+(?![A-Z])', 'g');
  var SECTION_WORD = /\s(?=(about(?: us| the)?|overview|description|responsibilities|requirements|who we are|the role|role overview|we |our |the company)\b)/i;
  var SENTENCE_END = /[.!?]\s/;

  function metaMatches(s) {
    var out = [], m;
    META_ANY.lastIndex = 0;
    while ((m = META_ANY.exec(s)) !== null) {
      var at = m.index + m[1].length;
      var prev = s.slice(Math.max(0, at - 15), at);
      if (/(?:\bthe|\ba|\ban)\s+$/i.test(prev)) continue;
      out.push({ start: at, end: at + m[2].length });
    }
    var h = META_HEAD.exec(s);
    if (h) {
      var hs = h[0].indexOf(h[1]);
      out.push({ start: hs, end: hs + h[1].length });
    }
    out.sort(function (a, b) { return a.start - b.start; });
    return out;
  }

  function stripFeedMeta(v) {
    var s = String(v || '').replace(/\s+/g, ' ').trim();
    var ms = metaMatches(s);
    if (!ms.length) return s;
    var cuts = [], i, m, rest, ends, x, cut, val;
    for (i = 0; i < ms.length; i++) {
      m = ms[i];
      rest = s.slice(m.end, i + 1 < ms.length ? ms[i + 1].start : s.length);
      ends = [rest.length];
      x = SECTION_WORD.exec(rest); if (x) ends.push(x.index);
      x = SENTENCE_END.exec(rest); if (x) ends.push(x.index + 1);
      cut = Math.min.apply(null, ends);
      val = rest.slice(0, cut).trim();
      if (val.length < 60) cuts.push([m.start, m.end + cut]);
    }
    // colon-less run, e.g. "POSTED Nov 24, 2026" at the tail of a feed description
    META_BARE.lastIndex = 0;
    var b;
    while ((b = META_BARE.exec(s)) !== null) {
      var bStart = b.index + b[1].length;
      var tail = s.slice(bStart);
      var nextMark = tail.slice(b[2].length).search(META_BARE);
      var seg = nextMark < 0 ? tail : tail.slice(0, b[2].length + nextMark);
      if (seg.length < 40) cuts.push([bStart, bStart + seg.length]);
    }
    if (!cuts.length) return s;
    cuts.sort(function (a, b2) { return a[0] - b2[0]; });
    var out = '', pos = 0;
    for (i = 0; i < cuts.length; i++) {
      var a = Math.max(cuts[i][0], pos), z = cuts[i][1];
      if (z <= a) continue;
      out += s.slice(pos, a);
      pos = z;
    }
    out += s.slice(pos);
    return out.replace(/\s+/g, ' ').replace(/^[·\-–\s]+/, '').trim();
  }

  function cleanDesc(v) {
    var out = stripFeedMeta(String(v || '').replace(/\[[^\]]*\]/g, ' '));
    out = out.replace(/^[·\-–—\s]+/, '').trim();
    return out.length > 12 ? out : '';
  }

  // The source's 21 raw employment types are database values. A person reads seven groups;
  // the raw value stays on the option so the filter can still match it exactly.
  var TYPE_GROUPS = [
    ['Full-time', /full[\s_-]*time|permanent|salaried/i],
    ['Part-time', /part[\s_-]*time/i],
    ['Contract', /contract|fixed[\s_-]*term|temporary|temp\b/i],
    ['Internship', /intern/i],
    ['Freelance', /freelance|consult/i],
    ['Remote', /remote/i]
  ];
  function typeGroup(raw) {
    var v = String(raw || '').trim();
    if (!v) return 'Not stated';
    for (var i = 0; i < TYPE_GROUPS.length; i++) if (TYPE_GROUPS[i][1].test(v)) return TYPE_GROUPS[i][0];
    return 'Not stated';
  }

  function countryOf(j) { return j.country || 'Remote / global'; }
  // The board a posting was read from, printed in its own name. A record that names no board
  // prints nothing rather than a generic word for one.
  var SOURCE_LABEL = {
    greenhouse: 'Greenhouse', lever: 'Lever', workable: 'Workable', ashby: 'Ashby',
    smartrecruiters: 'SmartRecruiters', recruitee: 'Recruitee', jooble: 'Jooble'
  };
  function sourceLabel(v) {
    var k = String(v || '').toLowerCase();
    return SOURCE_LABEL[k] || (k ? k.charAt(0).toUpperCase() + k.slice(1) : '');
  }
  function workplaceOf(j) { return j.remote ? 'Remote' : 'On site'; }
  /* A hand-added posting says so, and says who added it and when its link was opened. */
  function handNote(j) {
    if (!window.HYT_MANUAL) return 'Added by an administrator';
    return window.HYT_MANUAL.note(j) || 'Added by an administrator';
  }
  function postedOf(j) {
    if (!j.posted_date) return '';
    var d = new Date(j.posted_date);
    if (isNaN(d.getTime())) return j.posted_date;
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }
  /* A posting the collector marked stale answered 404 or 410 on its own page: it is closed, so the
     list leaves it out. The row is still in the data, so a details link or an application already
     made against it keeps working. */
  /* one rule for every consumer: the store owns it, so the jobs page, the details page,
     for-you and search cannot drift apart again */
  function usable(j) {
    if (window.HYT_CATALOG && typeof window.HYT_CATALOG.usableJob === 'function') return window.HYT_CATALOG.usableJob(j);
    return typeof j.apply_url === 'string' && /^https?:\/\//i.test(j.apply_url) && !j.stale;
  }

  var COMPANY_LOGOS = {};
  var logosReady = (window.HYT_FETCH_RESP ? window.HYT_FETCH_RESP : fetch)(HYT_DATA_BASE + 'company-logos.json').then(function (r) { return r.ok ? r.json() : {}; })
    .then(function (m) { COMPANY_LOGOS = m || {}; })
    .catch(function () { COMPANY_LOGOS = {}; })
    .then(function () { try { render(); } catch (e) {} });

  function normCompany(v) {
    return String(v || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function markOf(j, mono) {
    var local = COMPANY_LOGOS[normCompany(j.company)];
    var src = local || '';
    /* no third-party favicon lookup: it 404s for some hosts, and one request per card
       on a phone costs more than the mark is worth. A company without a local logo
       shows its monogram instead. */
    var img = src
      ? '<img class="hyt-job-logo" src="' + esc(src) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove();">'
      : '';
    return '<span class="hyt-job-mark">' + img + '<span class="hyt-job-mono" aria-hidden="true">' + esc(mono) + '</span></span>';
  }

  function monogramOf(j) {
    var src = String(j.company || j.title || '?').trim();
    var parts = src.replace(/[^\p{L}\p{N} ]+/gu, ' ').split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  function savedJobs() {
    // Saved jobs are account state: with no API there is no account, so no card is saved.
    if (window.HYT_API_REQUIRED && window.HYT_API_REQUIRED.off()) return new Set();
    try { return new Set(JSON.parse(localStorage.getItem('hyt_job_saved_v1') || '[]')); } catch (e) { return new Set(); }
  }

  function toggleSave(btn, id) {
    if (window.HYT_API_REQUIRED && window.HYT_API_REQUIRED.off()) {
      window.HYT_API_REQUIRED.say('Saving a job');
      return;
    }
    var s = savedJobs();
    if (s.has(id)) { s.delete(id); btn.classList.remove('is-active'); btn.title = 'Save this job'; }
    else { s.add(id); btn.classList.add('is-active'); btn.title = 'Saved'; }
    localStorage.setItem('hyt_job_saved_v1', JSON.stringify(Array.from(s)));
  }
  window.HYT_JOBS_TOGGLE_SAVE = toggleSave;

  /* A job card answers the same questions as a course card, so it flips the same way:
     the front says what it is, the back carries the facts, the work and the skills. */
  function jobBack(j) {
    var facts = [
      ['Type', titleCase(j.employment_type)],
      ['Workplace', workplaceOf(j)],
      /* no posting in the live feed states a salary (0 of 512, and 0 of the hand-added rows),
         so the row is left out rather than printed as "Not stated" on every card in the feed */
      ['Posted', j.posted_date ? postedOf(j) : 'Not stated'],
      ['Location', j.location || 'Not stated'],
      ['Country', countryOf(j)]
    ].filter(function (f) { return f[1]; });
    var factHtml = facts.map(function (f) {
      return '<span class="hyt-back-fact"><em>' + esc(f[0]) + '</em><b>' + esc(f[1]) + '</b></span>';
    }).join('');
    var lines = String(cleanDesc(j.description) || '').split(/(?<=[.!?])\s+/).filter(function (x) { return x.trim().length > 12; }).slice(0, 3);
    var skills = (j.skills || []).slice(0, 6).map(function (x) { return '<span class="hyt-job-chip">' + esc(x) + '</span>'; }).join('');
    return '<div class="hyt-job-face hyt-job-face--back">'
      + '<div class="hyt-job-back-head"><span class="hyt-job-co"><strong>' + esc(j.company) + '</strong></span>'
      + '<button type="button" class="hyt-flip-trigger" title="Flip back" aria-label="Flip back" onclick="window.HYT_JOB_FLIP(this)">'
      + '<span class="hyt-flip-label">Back</span>'
      + '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 15.5-6.2"/><path d="M21 12a9 9 0 0 1-15.5 6.2"/><path d="M18 3v4h-4"/><path d="M6 21v-4h4"/></svg></button></div>'
      + '<h3 class="hyt-job-title">' + esc(j.title) + '</h3>'
      + '<div class="hyt-back-facts">' + factHtml + '</div>'
      + (j.source === 'manual'
          ? '<p class="hyt-job-credit">' + esc(handNote(j)) + '</p>'
          : (j.source ? '<p class="hyt-job-credit">Posted on ' + esc(sourceLabel(j.source)) + ' \u00b7 confirmed live</p>' : ''))
      + (lines.length ? '<div class="hyt-back-block"><strong>What you would do</strong><ul class="hyt-back-bullets">'
          + lines.map(function (l) { return '<li>' + esc(l.trim()) + '</li>'; }).join('') + '</ul></div>' : '')
      + (skills ? '<div class="hyt-back-block"><strong>Skills on this posting</strong><span class="hyt-back-chips">' + skills + '</span></div>' : '')
      + '<div class="hyt-job-actions">'
      + '<a class="btn btn-primary btn-sm hyt-job-apply" href="' + esc(j.apply_url) + '" target="_blank" rel="noopener noreferrer">Apply on ' + esc(j.company) + ' ↗</a>'
      + '<a class="hyt-icon-sq-btn hyt-job-details" title="View details" aria-label="View details" href="details.html?type=job&id=' + esc(j.__jid || '') + '">'
      + '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/></svg></a>'
      + '</div></div>';
  }

  // the source's own sentences, cut at a word boundary rather than mid-word: the median posting
  // describes itself in 133 characters, so 240 shows the whole of most of them and the opening of
  // the rest, and a card with a longer description still ends on a word
  function summaryOf(j) {
    var text = cleanDesc(j.description);
    if (!text) return '';
    if (text.length <= 240) return text;
    var clip = (window.HYT_CATALOG && typeof window.HYT_CATALOG.clipText === 'function')
      ? window.HYT_CATALOG.clipText(text, 240)
      : text.slice(0, 240);
    return clip + '\u2026';
  }

  // the same shape a course card opens with: the employer's own mark on a cover, then the role,
  // then the two things a person checks first, where it is and what kind of work it is
  function coverOf(j) {
    var mark = (window.HYT_CARDS && typeof window.HYT_CARDS.renderLogoBox === 'function')
      ? window.HYT_CARDS.renderLogoBox(j.company, '', 40)
      : '<span class="hyt-job-cover-mark">' + esc(monogramOf(j)) + '</span>';
    return '<div class="hyt-job-cover hyt-job-cover--post">'
      + '<span class="hyt-job-kind">Job</span>'
      + '<div class="hyt-job-cover-brand">' + mark + '<span class="hyt-job-cover-co">' + esc(j.company) + '</span></div>'
      + '</div>';
  }

  function card(j) {
    var skills = (j.skills || []).slice(0, 6).map(function (s) { return '<span class="hyt-job-chip">' + esc(s) + '</span>'; }).join('');
    var jid = String(j.__jid || '');
    var isSaved = savedJobs().has(jid);
    // location only: the type and the workplace are in the facts panel below, and printing them
    // twice on one card made the card look fuller without saying anything more
    var meta = j.location ? esc(j.location) : '';
    var front = '<div class="hyt-job-face hyt-job-face--front">'
      + coverOf(j)
      + '<div class="hyt-job-card-body">'
      + '<div class="hyt-job-head">' + markOf(j, monogramOf(j))
      + '<div class="hyt-job-head-text"><span class="hyt-job-field">' + esc(countryOf(j)) + '</span>'
      + (j.source === 'manual'
          ? '<span class="hyt-job-live-tag is-manual" title="' + esc(handNote(j)) + '">Hand-added</span>'
          : '<span class="hyt-job-live-tag">Live posting</span>') + '</div></div>'
      + '<h3 class="hyt-job-title"><a href="details.html?type=job&id=' + esc(j.__jid || '') + '">' + esc(j.title) + '</a></h3>'
      + (meta ? '<p class="hyt-job-meta">' + meta + '</p>' : '')
      + (summaryOf(j) ? '<p class="hyt-job-sum">' + esc(summaryOf(j)) + '</p>' : '')

      + (skills ? '<div class="hyt-job-chips">' + skills + '</div>' : '')
      + '<dl class="hyt-job-facts">'
      + '<div><dt>Type</dt><dd>' + esc(titleCase(j.employment_type)) + '</dd></div>'
      + '<div><dt>Workplace</dt><dd>' + esc(workplaceOf(j)) + '</dd></div>'
      + (j.salary_range ? '<div><dt>Salary</dt><dd>' + esc(j.salary_range) + '</dd></div>' : '')
      + (j.posted_date ? '<div><dt>Posted</dt><dd>' + esc(postedOf(j)) + '</dd></div>' : '')
      + '</dl>'
      + '<div class="hyt-job-actions">'
      + '<a class="btn btn-primary btn-sm hyt-job-apply" href="' + esc(j.apply_url) + '" target="_blank" rel="noopener noreferrer">Apply on ' + esc(j.company) + ' ↗</a>'
      + '<a class="hyt-icon-sq-btn hyt-job-details" title="View details" aria-label="View details" href="details.html?type=job&id=' + esc(j.__jid || '') + '">'
      + '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/></svg></a>'
      + '<button type="button" class="hyt-icon-sq-btn hyt-job-save' + (isSaved ? ' is-active' : '') + '" title="' + (isSaved ? 'Saved' : 'Save this job') + '" aria-label="Save this job" onclick="window.HYT_JOBS_TOGGLE_SAVE(this, \'' + esc(jid) + '\')">'
      + '<svg width="15" height="15" viewBox="0 0 24 24" fill="' + (isSaved ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg></button>'
      + '</div>'
      + '<div class="hyt-job-flip-row"><button type="button" class="hyt-flip-trigger" title="Flip the card for the details" aria-label="Flip the card for the details" onclick="window.HYT_JOB_FLIP(this)">'
      + '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 15.5-6.2"/><path d="M21 12a9 9 0 0 1-15.5 6.2"/><path d="M18 3v4h-4"/><path d="M6 21v-4h4"/></svg>'
      + '<span class="hyt-flip-label">Details</span></button></div>'
      + '</div></div>';
    return '<article class="hyt-job-card is-live hyt-job-flip" data-jid="' + esc(jid) + '">'
      + '<div class="hyt-job-flip-inner">' + front + jobBack(j) + '</div></article>';
  }

  window.HYT_JOB_FLIP = function (btn) {
    var card = btn && btn.closest ? btn.closest('.hyt-job-card') : null;
    if (!card) return;
    card.classList.toggle('is-flipped');
    var back = card.querySelector('.hyt-job-face--back');
    var front = card.querySelector('.hyt-job-face--front');
    if (back && front) { back.inert = !card.classList.contains('is-flipped'); front.inert = card.classList.contains('is-flipped'); }
  };

  function filters() {
    var q = (els.q.value || '').trim().toLowerCase();
    return ALL.filter(function (j) {
      if (!usable(j)) return false;
      if (q) {
        var hay = [j.title, j.company, j.location, countryOf(j), (j.skills || []).join(' ')].join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      if (els.country.value && countryOf(j) !== els.country.value) return false;
      if (els.remote.value && workplaceOf(j) !== els.remote.value) return false;
      if (els.type.value && typeGroup(j.employment_type) !== els.type.value) return false;
      if (els.company.value && j.company !== els.company.value) return false;
      if (els.skill.value && (j.skills || []).indexOf(els.skill.value) < 0) return false;
      return true;
    });
  }

  function render() {
    VIEW = filters();
    var total = VIEW.length;
    var pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (page > pages) page = pages;
    var from = total ? (page - 1) * PAGE_SIZE + 1 : 0;
    var to = Math.min(page * PAGE_SIZE, total);
    els.list.innerHTML = total
      ? VIEW.slice(from - 1, to).map(card).join('')
      : '<p class="hyt-rm-none">No posting matches those filters. Clear one and try again.</p>';
    els.count.textContent = total
      ? 'Showing ' + from + '–' + to + ' of ' + total + ' live ' + (total === 1 ? 'posting' : 'postings')
      : 'No postings match';
    els.pager.hidden = pages <= 1;
    els.pageno.textContent = 'Page ' + page + ' of ' + pages;
    els.prev.disabled = page <= 1;
    els.next.disabled = page >= pages;
  }

  /* Approved partner posts live in the posting store that the employer workspace writes
     and the admin approves. Only posts whose latest disposition is an approval appear here;
     a revoked post disappears the moment admin revokes it. */
  function renderApprovedPosts() {
    var host = document.getElementById('hyt-job-approved');
    var A = window.HYT_APPROVALS;
    if (!host || !A) return;
    var posts = A.readPosts().filter(function (p) {
      var st = A.stateOf(p).status;
      return p.status === 'Active' && (st === 'approved_permanent' || st === 'approved_once');
    });
    if (!posts.length) { host.hidden = true; host.innerHTML = ''; return; }
    host.hidden = false;
    host.innerHTML = posts.map(function (p) {
      var A2 = window.HYT_APPROVALS;
      var pill = A2.label(A2.stateOf(p).status);
      return '<article class="hyt-job-card is-approved">'
        + (p.image ? '<div class="hyt-job-poster"><img src="' + esc(p.image) + '" alt="Poster for ' + esc(p.title) + '" loading="lazy" decoding="async"></div>' : '')
        + '<div class="hyt-job-card-body">'
        + '<div class="hyt-job-top"><span class="hyt-job-field">' + esc(p.faculty || 'Partner post') + '</span><span class="hyt-job-approved-tag">' + esc(pill) + '</span></div>'
        + '<h3 class="hyt-job-title">' + esc(p.title || 'Untitled post') + '</h3>'
        + '<span class="hyt-job-co">' + esc(p.org || 'Partner organization') + ' · ' + esc(p.location || 'Location not set') + '</span>'
        + (cleanDesc(p.description) ? '<p class="hyt-job-sum">' + (window.HYT_CATALOG && typeof window.HYT_CATALOG.clipText === 'function' ? window.HYT_CATALOG.clipText(cleanDesc(p.description), 180) : cleanDesc(p.description).slice(0, 180)) + '</p>' : '')
        + '<dl class="hyt-job-facts">'
        + '<div><dt>Type</dt><dd>' + esc(p.kind || 'internship') + '</dd></div>'
        + '<div><dt>Deadline</dt><dd>' + esc(p.deadline || 'not set') + '</dd></div>'
        + '<div><dt>Approved</dt><dd>' + esc(A2.when(A2.stateOf(p).at)) + '</dd></div>'
        + '</dl>'
        + (p.url ? '<a class="btn btn-secondary btn-sm" href="' + esc(p.url) + '" target="_blank" rel="noopener">Apply on the partner site</a>' : '')
        + '</div></article>';
    }).join('');
  }

  function fillSelect(sel, values) {
    values.forEach(function (v) {
      if (!v) return;
      var o = document.createElement('option');
      o.value = v; o.textContent = v; sel.appendChild(o);
    });
  }
  function distinct(key) {
    var out = [];
    ALL.forEach(function (j) {
      var v = key(j);
      if (v && out.indexOf(v) < 0) out.push(v);
    });
    return out.sort();
  }

  document.addEventListener('DOMContentLoaded', function () {
    els = {
      q: document.getElementById('hyt-job-q'), country: document.getElementById('hyt-job-country'),
      remote: document.getElementById('hyt-job-remote'), type: document.getElementById('hyt-job-type'),
      company: document.getElementById('hyt-job-company'), skill: document.getElementById('hyt-job-skill'),
      list: document.getElementById('hyt-job-list'), count: document.getElementById('hyt-job-count'),
      pager: document.getElementById('hyt-job-pager'), pageno: document.getElementById('hyt-job-pageno'),
      prev: document.getElementById('hyt-job-prev'), next: document.getElementById('hyt-job-next'),
      reset: document.getElementById('hyt-job-reset')
    };
    if (!els.list) return;
    renderApprovedPosts();
    /* The collected file and the hand-added rows are read together. A posting an administrator
       typed in is listed with the rest, marked on its card, and never counted as collected. */
    var collectedFile = (window.HYT_FETCH_RESP ? window.HYT_FETCH_RESP : fetch)(HYT_DATA_BASE + 'jobs-live.json').then(function (r) { return r.json(); });
    var handAddedRows = (window.HYT_MANUAL ? window.HYT_MANUAL.forKind('job') : Promise.resolve([]));
    Promise.all([collectedFile, handAddedRows]).then(function (both) {
      var data = both[0] || {};
      var manualRows = (both[1] || []).filter(usable);
      ALL = (data.jobs || data || []).filter(usable);
      ALL = window.HYT_MANUAL ? window.HYT_MANUAL.merge(ALL, manualRows) : ALL.concat(manualRows);
      /* stable id per posting: the details page reads the same file in the same order */
      /* the id comes from the posting's landing URL, not from where it sits in this list:
         a second consumer with a different filter used to name a different posting "job-199" */
      (function () {
        var taken = new Set();
        ALL.forEach(function (j) {
          j.__jid = (window.HYT_CATALOG && window.HYT_CATALOG.jobIdentity)
            ? window.HYT_CATALOG.jobIdentity(j, taken)
            : ('job-' + (j.landed_url || j.apply_url || '').replace(/[^a-z0-9]+/gi, '-').toLowerCase());
        });
      })();
      fillSelect(els.country, distinct(countryOf));
      fillSelect(els.remote, distinct(workplaceOf));
      (function fillTypes() {
        var tally = {};
        ALL.forEach(function (j) { var g = typeGroup(j.employment_type); tally[g] = (tally[g] || 0) + 1; });
        var order = ['Full-time', 'Part-time', 'Contract', 'Internship', 'Freelance', 'Remote', 'Not stated'];
        els.type.innerHTML = '<option value="">Any type</option>' + order.filter(function (g) { return tally[g]; })
          .map(function (g) { return '<option value="' + g + '">' + g + ' (' + tally[g].toLocaleString() + ')</option>'; }).join('');
      })();
      fillSelect(els.company, distinct(function (j) { return j.company; }));
      var skills = {};
      ALL.forEach(function (j) { (j.skills || []).forEach(function (s) { skills[s] = (skills[s] || 0) + 1; }); });
      fillSelect(els.skill, Object.keys(skills).sort(function (a, b) { return skills[b] - skills[a] || a.localeCompare(b); }));
      var v = document.getElementById('hyt-job-verified');
      if (v && data.meta) {
        var handCount = ALL.filter(function (j) { return j.source === 'manual'; }).length;
        v.textContent = (ALL.length - handCount).toLocaleString() + ' postings verified ' + new Date(data.meta.generated + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
          + '. Each link opens the employer\'s own posting in a new tab. Postings go stale: this list is a snapshot, not a live feed.'
          + (handCount ? ' ' + handCount + (handCount === 1 ? ' posting was' : ' postings were') + ' added by an administrator and is marked as such.' : '');
      }
      [els.q, els.country, els.remote, els.type, els.company, els.skill].forEach(function (el) {
        el.addEventListener('input', function () { page = 1; render(); });
        el.addEventListener('change', function () { page = 1; render(); });
      });
      els.prev.addEventListener('click', function () { if (page > 1) { page--; render(); window.scrollTo({ top: els.list.offsetTop - 120, behavior: 'smooth' }); } });
      els.next.addEventListener('click', function () { page++; render(); window.scrollTo({ top: els.list.offsetTop - 120, behavior: 'smooth' }); });
      // arriving from the home globe: ?country=Egypt preselects the country filter
      try {
        var want = new URLSearchParams(location.search).get('country');
        if (want) {
          var opts = Array.prototype.map.call(els.country.options, function (o) { return o.value; });
          var match = opts.filter(function (v) { return v.toLowerCase() === want.toLowerCase(); })[0];
          if (match) { els.country.value = match; page = 1; }
        }
      } catch (e) {}
      if (els.reset) els.reset.addEventListener('click', function () {
        [els.q, els.country, els.remote, els.type, els.company, els.skill].forEach(function (el) { el.value = ''; });
        page = 1; render();
      });
      render();
    }).catch(function () {
      els.list.innerHTML = '<p class="hyt-rm-none">The posting data could not be loaded. Open the page from the site root.</p>';
    });
  });
})();
