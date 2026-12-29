/* HuntYourTrack · jobs listing
   The list is the verified posting dataset: every row has a real apply_url that opens the
   employer's own posting in a new tab. A row with no working URL never renders. The demo
   roles are gone from this page; the numbers on each card come only from the source row. */
(function () {
/* data lives beside the page tree: pages/*.html sit one level down, root pages do not */
var HYT_DATA_BASE = (function () { return /\/pages\//.test(location.pathname) ? '../data/' : 'data/'; })();
  'use strict';
  var ALL = [], VIEW = [], SECTIONS = [], els = {};
  /* False until the posting file and the hand-added rows have been read. Nothing about the list
     can be said before then - not a count, not an empty state - because there is no list yet. */
  var BOARD_READ = false;
  /* How the list arrives: a batch at a time, appended under the last card as the reader scrolls,
     instead of six rows per section behind a "Show 18 more" press. js/catalog-feed.js owns the
     drawing and the end of the list; js/catalog-subbar.js owns the strip of chips over it. Both are
     the modules the courses and internships pages use, so the three pages load one way, not three.
     2,500 cards in the document at once is a slow page on a phone, which is why a batch is small:
     the reader gets the next one as they reach it, and never a page's worth followed by a control. */
  var BATCH = 18, feed = null, subbar = null;
  /* the section the bar has selected, or null for the whole board: the bar chooses which section
     the reader is looking at rather than scrolling to it */
  var selectedSection = null;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]; }); }
  /* The words a stored value prints as. The stored spellings of a type are the database's business
     ("fulltime_permanent", "FullTime", "Contract Full time" are one kind of work), and the rule that
     turns them into words lives in js/labels.js, where the course cards, the search results and the
     details page read it too. This page used to capitalise the first letter and print the rest
     as it arrived, which is how a card came to say "Fulltime_permanent" beside "Full-time". */
  function L() { return window.HYT_LABELS; }
  function typeText(raw) {
    return L() ? L().jobTypeLabel(raw) : '';
  }
  // The stored text is already the words a visitor reads: the ingestion unwraps a bracketed
  // segment into its content ("[Dammam]" is the city the role is open to) and drops only the ones
  // an employer wrote to a recruiter. Nothing here removes brackets: deleting the segment on the
  // way to the page is what printed "Full-time · · Reports to the" and "(e.g., )" on a card.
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

  /* The card is one line and the stored text is blocks, so the blocks are joined here. Prose ends
     in a full stop and keeps the plain space it has always had. A header that runs into the
     sentence under it ("... Reports to the CTO / VP Engineering" then "You lead a team") has no
     terminator on its left, and a space there reads as one sentence, so that join is a separator.
     A single line break is the same case: the card is one line either way, so a header on its own
     line runs into the sentence under it exactly as a header on its own block does.
     It is a separator, not punctuation: nothing is added to the words and nothing is removed. */
  var TERMINAL = /[.!?:;)\]"'\u2019\u201d]$/;
  function joinBlocks(text) {
    var blocks = String(text || '').split(/\n+/).map(function (b) { return b.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
    if (blocks.length < 2) return blocks[0] || '';
    var out = blocks[0];
    for (var i = 1; i < blocks.length; i += 1) {
      var endsClean = TERMINAL.test(out);
      var startsSentence = /^[A-Z\u00c0-\u00de]/.test(blocks[i]);
      out += (endsClean || !startsSentence ? ' ' : ' \u00b7 ') + blocks[i];
    }
    return out;
  }

  function cleanDesc(v) {
    var out = stripFeedMeta(joinBlocks(String(v || '')));
    out = out.replace(/^[·\-–—\s]+/, '').trim();
    return out.length > 12 ? out : '';
  }

  // The source's 32 raw employment types are database values. A person reads seven groups, and the
  // groups themselves live in js/labels.js so this filter, the "for you" cards and the search
  // results count and print the same seven. The raw value stays on the option, so the filter still
  // matches it exactly.
  function typeGroup(raw) {
    if (L()) return L().jobTypeGroup(raw) || 'Not stated';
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
  /* Where the work happens, when the posting says. A hand-added row that carries no workplace
     prints nothing rather than claiming "On site". */
  function workplaceOf(j) {
    if (L()) return L().workplace(j && j.remote);
    return j && j.remote ? 'Remote' : 'On site';
  }
  /* The filter's own vocabulary: every row is either remote or not, so both answers are offered
     and neither drops a row out of reach. The words a card prints are the same two. */
  function workplaceKey(j) {
    return j && j.remote ? 'Remote' : 'On site';
  }
  /* A hand-added posting says so, and says who added it and when its link was opened. */
  function handNote(j) {
    if (!window.HYT_MANUAL) return 'Added by an administrator';
    return window.HYT_MANUAL.note(j) || 'Added by an administrator';
  }
  /* This page prints no date about a posting at all. A job card used to say "Posted 24 Nov 2026"
     on its back and in its details panel, and the details panel flagged anything over a year old.
     His rule, 2026-12-16: when the source does not publish the open and close time, the card puts no
     time signal at all, and a posting date invites exactly the reading - "recently posted, so still
     open" - that the data cannot support. Ordering by it stays, because a list sorted newest-first
     makes no claim about any one row. postedOf and oldPosting existed only to print it. */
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

  /* The mark beside the title, and whether the name under it is still needed. Both read the one
     classification the catalogue already keeps per logo file. */
  function jobLogoSrc(j) {
    var src = COMPANY_LOGOS[normCompany(j.company)] || '';
    if (src && (typeof window.hytLogoShowMark !== 'function' || window.hytLogoShowMark(src))) return src;
    /* No stored company logo: the mark the plate already draws is the employer's own, and it is the
       same file, so the title borrows it rather than leaving the card without one. */
    var m = window.HYT_OG_IMAGES && window.HYT_OG_IMAGES.map ? window.HYT_OG_IMAGES.map['job:' + String(j.__jid || '')] : null;
    if (m && m.kind === 'logo' && (m.file || m.url)) {
      /* The logo registry classifies our stored company logos, not the marks the harvest keyed, so
         these are drawn without asking it. The name under the title stays for the same reason: we
         cannot say this mark carries the word. */
      return m.file
        ? (window.location.pathname.indexOf('/pages/') >= 0 ? '../' : '') + 'assets/' + m.file.split('/').map(encodeURIComponent).join('/')
        : (m.url || '');
    }
    /* The mark the harvest keyed for this posting is the employer's own, and it is the one the card
       draws beside the title when the band carries a picture or a ground. */
    if (window.HYT_CARD_IMAGES && typeof window.HYT_CARD_IMAGES.mark === 'function') {
      var own = window.HYT_CARD_IMAGES.mark('job', String(j.apply_url || j.landed_url || j.__jid || ''));
      if (own && own.src && own.kind !== 'banner') {
        return /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(own.src) || own.src.charAt(0) === '/'
          ? own.src
          : (window.location.pathname.indexOf('/pages/') >= 0 ? '../' : '') + own.src;
      }
    }
    return '';
  }

  function jobTitleMark(j, ident) {
    /* The mark sits beside the title when the cover is a picture. On a card whose cover is the
       designed band, the band is where the identity draws - one card, one mark, decided in
       card-identity.js and nowhere else. Before that, this tile drew on every card and the band
       drew a second set of the same initials. */
    ident = ident || identityOf(j, true);
    var src = ident.mark && ident.mark.kind === 'file' ? ident.mark.src : '';
    /* Same rule as the plate, one layer in: the tile's ground follows the mark's own measured ink,
       so a black glyph is not a black glyph on a near-black card. */
    var m = window.HYT_OG_IMAGES && window.HYT_OG_IMAGES.map ? window.HYT_OG_IMAGES.map['job:' + String(j.__jid || '')] : null;
    var ground = '';
    if (m && m.dominant) {
      ground = ' style="--mark-ground: color-mix(in srgb, ' + m.dominant + ' 18%, var(--neutral-100))"';
    }
    var initials = ident.initials;
    /* His note of 21 December, again: some posting cards carry no mark at all, which is the same
       empty slot he saw on the NVIDIA internship plate. A posting whose employer has no mark file
       gets its initials in the mark's place, and a mark file that fails to load swaps to the same
       initials instead of leaving the slot empty - a removed tile was a card with no identity on it. */
    /* The tile takes the employer's own hue, hashed from the name by the one rule the band uses too,
       so an initials tile reads as a mark rather than as an image that failed to load. A mark file's
       measured ink still wins where there is one. */
    var monoGround = ground;
    if (!m || !m.dominant) monoGround = ' style="--mark-hue: ' + ident.hue + '"';
    if (!src) {
      return '<span class="hyt-job-title-mark hyt-job-title-mark--mono"' + monoGround + ' aria-hidden="true">' + esc(initials) + '</span>';
    }
    return '<span class="hyt-job-title-mark"' + ground + ' data-initials="' + esc(initials) + '"><img src="' + esc(src) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="window.HYT_JOB_MARK_FAIL(this);"></span>';
  }

  /* A mark file that answers with nothing becomes the employer's initials, in the same slot and at
     the same size: the card still says who is hiring instead of showing a gap. */
  window.HYT_JOB_MARK_FAIL = function (img) {
    var box = img && img.parentElement;
    if (!box) return;
    img.remove();
    box.classList.add('hyt-job-title-mark--mono');
    if (!box.textContent.trim()) box.textContent = box.getAttribute('data-initials') || '';
  };

  function jobFollowBtn(j) {
    var name = String(j.company || '').trim();
    if (!name || !window.HYT_FOLLOWS || typeof window.HYT_FOLLOWS.toggle !== 'function') return '';
    var following = typeof window.HYT_FOLLOWS.isFollowing === 'function' && window.HYT_FOLLOWS.isFollowing(name);
    return '<button type="button" class="hyt-follow-btn hyt-follow-btn--head' + (following ? ' is-following' : '') + '"'
      + ' data-follow-target="' + esc(name) + '"'
      + ' onclick="window.HYT_FOLLOWS && window.HYT_FOLLOWS.toggle(\'' + esc(name).replace(/'/g, '&#39;') + '\', \'employer\', this)">'
      + (following ? 'Following ✓' : '+ Follow') + '</button>';
  }

  function jobShowName(j) {
    /* His words of 21 December, on the frame: the card printed "Sutherland" twice - in the mark
       and again in the pill under it. Where a mark file carries the employer, the words are not
       written a second time; where the mark is the initials, the pill is the only thing that spells
       the name and it stays. The rule itself is card-identity.js's, so the pill and the mark cannot
       disagree about which of them is the card's identity. */
    return identityOf(j, false).showName;
  }

  /* The two letters a posting with no mark file draws. The rule is card-identity.js's, so a posting
     and a course with the same employer cannot draw different initials - the posting card drew UO
     for a name the course card drew UC, because the two had their own function. */
  function monogramOf(j) {
    if (window.HYT_CARD_IDENTITY && typeof window.HYT_CARD_IDENTITY.initials === 'function') {
      return window.HYT_CARD_IDENTITY.initials(String(j.company || j.title || ''));
    }
    var src = String(j.company || j.title || '?').trim();
    var parts = src.replace(/[^\p{L}\p{N} ]+/gu, ' ').split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  /* What this posting's one identity is, and where it draws. Every place on the card that used to
     decide for itself - the band, the tile beside the title, the pill - asks this instead, so the
     card cannot draw the employer twice. `picture` is whether the cover is the posting's own image,
     which is the only thing that moves the mark. */
  function identityOf(j, picture) {
    var name = String(j.company || j.title || '').trim();
    var markSrc = jobLogoSrc(j);
    if (window.HYT_CARD_IDENTITY && typeof window.HYT_CARD_IDENTITY.identity === 'function') {
      return window.HYT_CARD_IDENTITY.identity({
        name: name,
        markSrc: markSrc,
        hasPicture: !!picture,
        kind: 'job'
      });
    }
    var text = monogramOf(j);
    return {
      name: name,
      kind: 'job',
      hasPicture: !!picture,
      place: picture ? 'title' : 'cover',
      initials: text,
      hue: 7,
      markSrc: markSrc,
      mark: markSrc ? { kind: 'file', src: markSrc } : { kind: 'initials', text: text },
      showName: !markSrc,
      screenReaderName: name
    };
  }

  /* Saved jobs are account state, so the list is named after the account that saved them. One
     name for everybody meant the next person to sign in on this browser was shown the previous
     person's saved postings, and sign-out could not tell whose list to remove. `_guest` is the
     browser's own list, which is what a signed-out reader's saves go to. */
  var SAVED_JOBS_KEY = 'hyt_job_saved_v1';
  function savedJobsKey() {
    if (window.HYT_USER_STATE && typeof window.HYT_USER_STATE.scopedKey === 'function') {
      return window.HYT_USER_STATE.scopedKey(SAVED_JOBS_KEY);
    }
    return SAVED_JOBS_KEY + '_guest';
  }

  function savedJobs() {
    // Saved jobs are account state: with no API there is no account, so no card is saved.
    if (window.HYT_API_REQUIRED && window.HYT_API_REQUIRED.off()) return new Set();
    try { return new Set(JSON.parse(localStorage.getItem(savedJobsKey()) || '[]')); } catch (e) { return new Set(); }
  }

  /* A saved job is account state, exactly like a saved course: the bookmark writes the list this
     page reads AND the account's own saved list, so the job turns up on the student's dashboard
     and follows them to another device. This used to write only the local list, so a saved job
     never reached the account at all and the dashboard had nothing to count. */
  function signedIn() {
    return !!(window.HYT_SERVER && window.HYT_SERVER.on() && window.HYT_SERVER.token && window.HYT_SERVER.token());
  }

  function paintSave(btn, saved) {
    if (!btn) return;
    btn.classList.toggle('is-active', !!saved);
    btn.title = saved ? 'Saved' : 'Save this job';
    /* Same rule as the card's toggle: the accessible name follows the state, or a screen reader
       offers the wrong action on a job that is already saved. */
    btn.setAttribute('aria-label', saved ? 'Saved job' : 'Save this job');
    btn.setAttribute('aria-pressed', saved ? 'true' : 'false');
    var path = btn.querySelector('svg path');
    if (path) path.setAttribute('fill', saved ? 'currentColor' : 'none');
  }

  function syncSaveButtons() {
    var s = savedJobs();
    document.querySelectorAll('.hyt-job-save[data-job-id]').forEach(function (b) {
      paintSave(b, s.has(b.getAttribute('data-job-id')));
    });
  }

  /* The account's saves come back in a browser that never wrote them: fold them into the local
     set once, so a job saved on another device is not drawn here as unsaved. */
  function hydrateSaves() {
    if (!signedIn()) return;
    window.HYT_SERVER.saves.list('job').then(function (rows) {
      var s = savedJobs();
      var changed = false;
      (rows || []).forEach(function (r) {
        var id = String(r.job_external || r.externalId || '');
        if (id && !s.has(id)) { s.add(id); changed = true; }
      });
      /* The list a signed-out reader built belongs to this browser, not to a person: the account
         adopts it once, the way the roadmap adopts a plan built before signing in, and the guest
         list is cleared so a second sign-in cannot adopt stale saves. */
      try {
        var guestKey = SAVED_JOBS_KEY + '_guest';
        var mine = savedJobsKey();
        if (guestKey !== mine) {
          var guest = JSON.parse(localStorage.getItem(guestKey) || '[]');
          if (Array.isArray(guest) && guest.length) {
            guest.forEach(function (id) { if (id && !s.has(String(id))) { s.add(String(id)); changed = true; } });
            localStorage.removeItem(guestKey);
          }
        }
      } catch (e) { /* nothing to adopt */ }
      if (changed) {
        localStorage.setItem(savedJobsKey(), JSON.stringify(Array.from(s)));
        syncSaveButtons();
      }
    }).catch(function () {});
  }

  function toggleSave(btn, id) {
    /* the id is read from the button: it is a url now, and a url typed into an inline handler is
       a quoting accident waiting to happen. The second argument is kept for any caller that
       already holds the id. */
    if (!id && btn && btn.getAttribute) id = btn.getAttribute('data-job-id') || '';
    if (!id) return;
    if (window.HYT_API_REQUIRED && window.HYT_API_REQUIRED.off()) {
      window.HYT_API_REQUIRED.say('Saving a job');
      return;
    }
    /* Signed out, the posting is saved in this browser, which is what the banner on the page
       promises. This used to open the sign-in card and write nothing, so the button answered a
       press with an overlay and no save. The account is written only when there is a session. */
    var authed = signedIn();
    var s = savedJobs();
    var added;
    if (s.has(id)) { s.delete(id); added = false; }
    else { s.add(id); added = true; }
    paintSave(btn, added);
    localStorage.setItem(savedJobsKey(), JSON.stringify(Array.from(s)));
    /* The title travels with the save so the dashboard can name the posting. A server that holds
       the job row joins the title itself; the demo store keeps what the page knew. */
    /* Signed out there is no account to record it against, so the save stops here in this
       browser. That is still an outcome the person pressed for, and it used to be the one
       outcome with no words at all: the bookmark filled and nothing said the save was local.
       js/save-notice.js says it beside the control. */
    if (!authed) {
      window.dispatchEvent(new CustomEvent('hyt:saveLocal', {
        detail: { type: 'job', id: id, added: added }
      }));
      return;
    }
    var call = added
      ? window.HYT_SERVER.saves.add('job', id, { label: (btn && btn.getAttribute('data-job-title')) || null })
      : window.HYT_SERVER.saves.list('job').then(function (rows) {
          var row = (rows || []).filter(function (r) { return String(r.job_external || '') === String(id); })[0];
          return row ? window.HYT_SERVER.saves.remove(row.id) : null;
        });
    /* Both outcomes are announced: a save the server took is confirmed beside the bookmark,
       and a save it refused says so there too, instead of the bookmark silently flicking back. */
    Promise.resolve(call).then(function () {
      window.dispatchEvent(new CustomEvent('hyt:serverSaveOk', {
        detail: { type: 'job', id: id, added: added }
      }));
    }).catch(function (err) {
      /* The account refused the save, so it must not stay saved here either: undo the local
         write, repaint the control, and then say why. */
      var now = savedJobs();
      if (added) now.delete(id); else now.add(id);
      localStorage.setItem(savedJobsKey(), JSON.stringify(Array.from(now)));
      paintSave(btn, !added);


      window.dispatchEvent(new CustomEvent('hyt:serverSaveFailed', {
        detail: { type: 'job', id: id, added: added, status: (err && err.status) || 0, message: String((err && err.message) || err) }
      }));
    });
  }
  window.HYT_JOBS_TOGGLE_SAVE = toggleSave;

  /* A job card answers the same questions as a course card, so it flips the same way:
     the front says what it is, the back carries the facts, the work and the skills. */
  /* The card's track is the record's own department, and its industry when there is no
     department. A posting row carries no track field at all - the harvest records title, company,
     location, employment_type, salary_range, posted_date, description, skills, apply_url, source,
     country, department, industry, experience_level, remote, landed_url, verification and the
     picture - so the card prints the one the record states and prints nothing when it states
     neither. His voice note of 21 December read a line as "Call Center Customize" and asked
     whether it was the real track: the word appears nowhere in the 2,480 rows, so the card now
     says only what the record carries. */
  function jobTrack(j) {
    var d = String(j.department || '').trim();
    if (d) return d;
    return String(j.industry || '').trim();
  }

  /* An ISO day printed the way the rest of the page prints a date. */
  function dayText(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    if (!m) return String(iso || '');
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var mo = months[Number(m[2]) - 1];
    return mo ? (Number(m[3]) + ' ' + mo + ' ' + m[1]) : String(iso);
  }

  function jobBack(j) {
    /* His spec of 21 December, applied to the posting the way it already applies to the course
       card: the back is a detail sheet under the title, not a second face. One row per line, a
       small icon and its value - when it went up, where the work is, who it is for - and then the
       part of the description the face did not print. The employer's name is not written here:
       the card already draws its mark, and the name twice was his complaint on this very card.
       Track and skills stay on the face, so they are not here either, and nothing here is a link
       or a bare field label. */
    var jid = String(j.__jid || '');
    var isSaved = savedJobs().has(jid);
    var icon = function (path) {
      return '<svg class="hyt-back-spec-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg>';
    };
    var ICON_TIME = icon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>');
    var ICON_PLACE = icon('<path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11z"/><circle cx="12" cy="10" r="2.6"/>');
    var ICON_FOR = icon('<circle cx="12" cy="8" r="3.4"/><path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6"/>');
    /* A place that lists several offices is said the way a person says it, not printed as a
       semicolon run; the country is not repeated when the place already names it. */
    var placeOf = function () {
      var parts = String(j.location || '').split(';').map(function (v) { return v.trim(); }).filter(Boolean);
      var country = String(countryOf(j) || '').trim();
      if (country === 'Remote / global') country = '';
      if (!parts.length) return country;
      var first = parts.length === 1 ? parts[0] : parts[0] + ' and ' + (parts.length - 1) + ' more';
      var hasCountry = country && first.toLowerCase().indexOf(country.toLowerCase()) >= 0;
      return country && !hasCountry ? first + ', ' + country : first;
    };
    var forWhom = String(j.experience_level || '').trim() || typeText(j.employment_type) || '';
    var specRows = [
      [ICON_TIME, j.posted_date ? 'Posted ' + dayText(j.posted_date) : ''],
      [ICON_PLACE, placeOf()],
      [ICON_FOR, forWhom]
    ].filter(function (r) { return r[1]; });
    var specHtml = specRows.length
      ? '<dl class="hyt-back-spec">' + specRows.map(function (r) {
          return '<div class="hyt-back-spec-row">' + r[0] + '<dd>' + esc(r[1]) + '</dd></div>';
        }).join('') + '</dl>'
      : '';
    /* The face prints whole sentences and stops; the back prints the rest of them, and is not
       drawn at all when the face already said everything the record has - a back that flips to a
       title and a button is worse than no back, because it costs a press to learn there is
       nothing there. */
    var full = String(cleanDesc(j.description) || '').replace(/\s+/g, ' ').trim();
    var shown = summaryOf(j);
    var cut = (shown && full.indexOf(shown) === 0) ? shown.length : 0;
    var rest = full.slice(cut).replace(/^[\s.,;:!?\u2014-]+/, '').trim();
    if (!specHtml && !rest) return '';
    var aboutHtml = rest
      ? '<div class="hyt-back-block hyt-back-block--desc"><strong>About</strong><p class="hyt-back-about">' + esc(rest) + '</p></div>'
      : '';
    return '<div class="hyt-job-face hyt-job-face--back">'
      + '<div class="hyt-job-back-head"><h3 class="hyt-job-title">' + esc(j.title) + '</h3>'
      + '<button type="button" class="hyt-flip-trigger" title="Turn the card back to the front" aria-label="Turn the card back to the front" onclick="window.HYT_JOB_FLIP(this)">'
      + '<span class="hyt-flip-label">Back</span>'
      + '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 15.5-6.2"/><path d="M21 12a9 9 0 0 1-15.5 6.2"/><path d="M18 3v4h-4"/><path d="M6 21v-4h4"/></svg></button></div>'
      + '<div class="hyt-job-back-body">' + specHtml + aboutHtml + '</div>'
      /* The control this card's rule has named since 21 December and never drew: the handler
         HYT_JOB_SHOW_ALL and the .hyt-back-more style have both been here, and no card carried the
         button, so a posting whose back ran past the card had no way to reach the rest. It is drawn
         only when the body really overflows. */
      + '<button type="button" class="hyt-back-more" hidden aria-expanded="false" onclick="window.HYT_JOB_SHOW_ALL(this)">Show all</button>'
      + '<div class="hyt-job-actions">'
      + (usable(j) ? '<a class="btn btn-primary btn-sm hyt-job-apply" href="' + esc(j.apply_url) + '" target="_blank" rel="noopener noreferrer" title="Visit the job. Nothing applies on your behalf." aria-label="Visit the job">Visit the job</a>' : '')
      + '<button type="button" class="hyt-card-info hyt-card-info--icon" title="Turn the card back" aria-label="Turn the card back" onclick="window.HYT_JOB_FLIP(this)">'
      + '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/></svg></button>'
      + '<button type="button" class="hyt-card-icon-btn hyt-icon-sq-btn hyt-job-save sys-press' + (isSaved ? ' is-active' : '') + '" data-job-id="' + esc(jid) + '" data-job-title="' + esc(j.title || '') + '" aria-pressed="' + (isSaved ? 'true' : 'false') + '" title="' + (isSaved ? 'Saved' : 'Save this job') + '" aria-label="Save this job" onclick="window.HYT_JOBS_TOGGLE_SAVE(this)">'
      + '<svg width="15" height="15" viewBox="0 0 24 24" fill="' + (isSaved ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg></button>'
      + '</div></div>';
  }

  // the source's own sentences, cut at a word boundary rather than mid-word: the median posting
  // describes itself in 133 characters, so 240 shows the whole of most of them and the opening of
  // the rest, and a card with a longer description still ends on a word
  function summaryOf(j) {
    var text = cleanDesc(j.description);
    if (!text) return '';
    /* The face shows whole sentences and stops. It used to run to 520 characters and end on an
       ellipsis, which put "…building our…" on the face of the same card whose back says "building
       our sales team." A sentence that does not finish - the stored description is an excerpt and
       can stop mid-clause - is not printed at all, and the budget is what three lines hold at this
       width, so the face ends on a full stop rather than in the middle of a word. */
    var parts = text.split(/(?<=[.!?])\s+/).map(function (x) { return x.trim(); });
    var out = '';
    for (var i = 0; i < parts.length; i += 1) {
      var sentence = parts[i];
      if (!/[.!?][")'\u201d\u2019]?$/.test(sentence)) break;
      var next = out ? out + ' ' + sentence : sentence;
      /* His answer of 21 December: the card comes down to 540, and the summary is what gives -
         the title keeps its three whole lines and every skill stays on the face. Measured, this
         budget holds two lines at the narrowest rendered card and clips nothing at 540. */
      if (next.length > 110) break;
      out = next;
    }
    if (out) return out;
    /* Nothing finished inside the budget: show the first whole sentence rather than cut one. */
    var first = parts[0] || '';
    return /[.!?][")'\u201d\u2019]?$/.test(first) ? first : '';
  }


  // the same shape a course card opens with: the employer's own mark on a cover, then the role,
  // then the two things a person checks first, where it is and what kind of work it is
  /* A picture is the posting's own only when the boards do not reuse it. Measured on 21 December:
     2,037 of 2,480 postings carry a thumbnail URL, and those 2,037 resolve to 68 images - one image
     sits on 201 postings, another on 150, and 2,027 of the 2,037 share one of 58. A URL that appears
     more than once is the company mark or a board default dressed as a posting picture, so it is
     drawn on the plate with the mark instead of in the cover. The rule is computed here, once, from
     the rows already in memory; the file keeps recording what the board published. */
  /* How many employers each picture belongs to. The 21 December rule was written against a count of
     uses - a URL on more than one posting is the board's, not this posting's - and measured on the
     shipped file that rejected 998 of the 999 banner pictures, because an employer reuses its own
     banner across its own postings: 32 roles at one company is one picture, used 32 times, and it is
     still that company's picture. The count that tells a board default from a company banner is
     employers, not postings: measured on 22 December, none of the 999 banner URLs is used by more
     than one employer, and a board's own template is used by hundreds of them. */
  var THUMB_OWNERS = null;
  function countThumbOwners(rows) {
    var m = Object.create(null);
    (rows || []).forEach(function (j) {
      var u = String((j && j.thumbnail) || '').trim();
      if (!u) return;
      var co = String((j && j.company) || '').trim().toLowerCase();
      if (!m[u]) m[u] = Object.create(null);
      m[u][co] = 1;
    });
    return m;
  }
  /* Usable needs all three: the row says the picture is a banner, its URL is used once in the file,
     and the row's own image record does not say the page could not be read or that the picture is
     the board's rather than this posting's. */
  function postingPictureOf(j, src) {
    var s = String(src || '').trim();
    if (!s) return '';
    var img = (j && j.image && typeof j.image === 'object') ? j.image : null;
    if (!img || String(img.kind || '') !== 'banner') return '';
    var rule = String(img.rule || '');
    if (/could not be read|answered 404|publishes no picture|board's and not this posting's|the board publishes this picture/i.test(rule)) return '';
    var owners = THUMB_OWNERS || (THUMB_OWNERS = countThumbOwners([]));
    var companies = owners[s];
    if (companies && Object.keys(companies).length > 1) return '';
    return s;
  }

  function coverOf(j) {
    /* a posting that carries its own picture keeps the full band and shows it; the band is only
       a mark plate when there is nothing to show, and that is what is-nocover says */
    /* The harvest stamps `image` as an object - kind, pixels, the page it was read from and the url -
       not as a bare string, so reading only strings sent every harvested picture to the track art.
       The object's own url is the picture; a string still works for older rows. */
    var picture = '';
    if (typeof j.image === 'string') picture = j.image;
    else if (j.image && typeof j.image === 'object') picture = String(j.image.stored || j.image.url || j.image.src || '');
    /* The harvest records what kind of picture it read: a share card measured at least 1.6 wide is
       a banner, anything else is the employer's logo. It writes the picture to `thumbnail`, and the
       image object itself carries no address - only its kind, its pixels and the rule that decided
       them. Reading the object alone therefore found nothing on any posting, and 1,081 harvested
       banners were never drawn: every job card fell to a mark or a track plate. A banner is the
       posting's own picture and is shown; a logo stays a mark, because a square logo cropped into a
       16:9 band is not the picture the employer published. */
    var imgKind = (j.image && typeof j.image === 'object') ? String(j.image.kind || '') : '';
    if (!picture && imgKind === 'banner') {
      var bannerSrc = String(j.thumbnail || j.image.thumbnail || j.image.url || '');
      if (/^(?:https?:)?\/\//i.test(bannerSrc) || bannerSrc.charAt(0) === '/') picture = bannerSrc;
    }
    if (!picture && typeof j.poster === 'string') picture = j.poster;
    /* A posting carries no picture of its own in this catalogue, so the designed placeholder for
       its track is what the card shows - never a bare logo tile. The map is built by
       scripts/build/card-images.js and keyed by the posting id. */
    /* HYT_CARD_ART is the one resolver: the record's own source image when there is one, and
       otherwise the plate for its track, drawn in the browser from the posting's own id. Nothing
       is fetched for a plate, so there is no path to get wrong. The employer's mark is already
       12px below the cover at the top of the body. */
    /* The employer's own mark, drawn by kind from the generated map - the same map the courses
       and internships read. A share card fills the band; a logo takes a plate whose ground
       follows the mark's own measured colour, so a white-on-transparent mark still reads and no
       card carries a white block. Nothing measured falls back to the card's own surface. */
    var ogMark = (!picture && window.HYT_OG_IMAGES && window.HYT_OG_IMAGES.map)
      ? window.HYT_OG_IMAGES.map['job:' + String(j.__jid || '')] : null;
    if (!picture && ogMark && ogMark.kind === 'banner' && ogMark.url) picture = ogMark.url;
    /* The employer's mark is remembered here rather than drawn here. His order of 21 December puts
       the mark beside the title, the way the course card carries its provider's mark; the band is
       the posting's own picture, and where there is no picture it is the designed ground for the
       posting's track. A mark is what the band falls back to only when there is no ground either. */
    var markPlateSrc = '';
    var markPlateGround = '';
    if (ogMark && ogMark.kind === 'logo' && (ogMark.file || ogMark.url)) {
      markPlateSrc = ogMark.file
        ? (window.location.pathname.indexOf('/pages/') >= 0 ? '../' : '') + 'assets/' + ogMark.file.split('/').map(encodeURIComponent).join('/')
        : ogMark.url;
      if (ogMark.dominant) {
        markPlateGround = ' style="--plate-ground: color-mix(in srgb, ' + ogMark.dominant + ' 26%, '
          + (ogMark.ink === 'light' ? 'var(--hyt-ink-on-fill)' : 'var(--neutral-100)')
          + '); --plate-ring: color-mix(in srgb, ' + ogMark.dominant + ' 45%, var(--color-border))"';
      }
    }
    /* The harvest's own map: the picture it read for this posting, with what kind it is. A banner is
       a picture and fills the band; a logo is a mark and belongs beside the title. */
    if (!picture && window.HYT_CARD_IMAGES && typeof window.HYT_CARD_IMAGES.mark === 'function') {
      var own = window.HYT_CARD_IMAGES.mark('job', String(j.apply_url || j.landed_url || j.__jid || ''));
      if (own && own.src) {
        var ownSrc = /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(own.src) || own.src.charAt(0) === '/'
          ? own.src
          : (window.location.pathname.indexOf('/pages/') >= 0 ? '../' : '') + own.src;
        if (own.kind === 'banner') picture = ownSrc;
        else if (!markPlateSrc) markPlateSrc = ownSrc;
      }
    }
    /* The cover shows a posting's own picture or the plate; a reused one is not a picture. */
    picture = postingPictureOf(j, picture);
    /* No picture is dressed one way on every card type: the strip the internship card already uses,
       the employer's mark on a tile inside it, and a hairline under it. A full band of nothing was
       what he objected to on 20 December, and the job card was still doing it with its plate. The
       strip is the answer on both card types; the designed plate is not a band on a posting.
       The strip keeps the track's colour as its ground - his rule of 00:25, the colour carries the
       track and the word does not - so the row keeps its colour without a caption on it. */
    if (!picture) {
      /* The cover is a designed plate, never a logo: the mark belongs beside the title, and his
         reference of 21 December is the course card, whose cover is a shape drawn from the record's
         own seed and track. */
      var stripArt = (typeof window.HYT_CARD_ART === 'function')
        ? window.HYT_CARD_ART('job', String(j.url || j.apply_url || j.__jid || '')) : null;
      var stripPlate = (stripArt && stripArt.track && window.HYT_CARD_IMAGES && typeof window.HYT_CARD_IMAGES.plate === 'function')
        ? window.HYT_CARD_IMAGES.plate(stripArt.track, stripArt.key || ('job:' + String(j.__jid || ''))) : '';
      /* The band is a designed plate, so it carries the course plate's subject: the employer's
         own initials, set large and quiet, with a hue hashed from the employer's name so two cards
         side by side are not the same block of colour. Typography and code-art, not a picture, and
         stable per company because the seed is the name. */
      var glyphHue = 7;
      for (var gi = 0; gi < String(j.company || j.title || '').length; gi++) {
        glyphHue = (glyphHue * 31 + String(j.company || j.title || '').charCodeAt(gi)) % 360;
      }
      /* No picture is not no band. e66577ad was right that an empty box claims a picture exists and
         wrong in what it did about it: it deleted the band, so every posting without a usable picture
         - which is all but about ten of 2,480 - lost the top of its card while the course and
         internship cards kept theirs. The band stays and carries only what is provable: the track's
         ground, and the employer's own mark or initials on the tile card-identity.js already places
         on the cover for a picture-less posting. The board's reused banners stay out of it: a banner
         that sits on 201 postings is the board's branding, and dressing it as this posting's picture
         is how the poisoned poster of 15 December reached a card. */
      /* The band's subject is the employer's initials, drawn the way the course and internship
         cards draw them: across the whole band at the largest type it takes, not a chip in the
         middle of it. A chip in an empty band is a third treatment on a page whose other two card
         types agree, and the fault he named was that the job card does not look like the course
         card. The initials come from the one rule in card-identity.js, so the same employer cannot
         draw two different pairs on two cards, and every posting has a name to derive them from -
         so no card is left with nothing in its band. */
      return '<div class="hyt-job-cover hyt-job-cover--post hyt-job-cover--strip"'
        + ' style="--hyt-cover-hue:' + glyphHue + ';'
        + (stripPlate ? 'background-image:url(\'' + stripPlate + '\');background-size:cover;background-position:center;' : '')
        + '">'
        + '<span class="hyt-clean-cover-glyph" aria-hidden="true">' + esc(monogramOf(j)) + '</span>'
        + '</div>';
    }
    if (picture) {
      /* A picture is only usable if the whole picture is in it. A banner that is wider than the
         band's 16:9 was cropped at the card's edge, and a wordmark lost its last letters - "decima
         internation". The source's own measured pixels decide: wider than the band by more than a
         tenth, and it is contained on the track's ground rather than cropped. */
      /* Every posting picture is contained on the track's ground. The measured ratio was the first
         rule and it was not enough: Soum's wordmark is within a tenth of the band's shape and a cover
         fit still cut its feet, Cloudflare's ran off the right edge. A photograph contained in the
         band with the track's colour behind it reads as a picture in a frame; half a wordmark reads
         as a broken image, and the band cannot tell one from the other before it loads. */
      var contain = true;
      var groundPlate = '';
      if (contain) {
        var gArt = (typeof window.HYT_CARD_ART === 'function')
          ? window.HYT_CARD_ART('job', String(j.url || j.apply_url || j.__jid || '')) : null;
        if (gArt && gArt.track && window.HYT_CARD_IMAGES && typeof window.HYT_CARD_IMAGES.plate === 'function') {
          groundPlate = window.HYT_CARD_IMAGES.plate(gArt.track, gArt.key || ('job:' + String(j.__jid || '')));
        }
      }
      /* The band takes the picture's own proportion. A fixed 1.44 hole cropped a 1.91 post and cut
         the ends off a wordmark; the picture is drawn at its own ratio now, full width and uncropped,
         and the card's height comes from the picture rather than the picture from the card. */
      return '<div class="hyt-job-cover hyt-job-cover--post has-cover is-natural' + (contain ? ' is-contain' : '') + '"'
        + (groundPlate ? ' style="background-image:url(\'' + groundPlate + '\');background-size:cover;background-position:center"' : '')
        + '>'
        + '<img class="hyt-job-cover-img" src="' + esc(picture) + '" alt="" loading="lazy" decoding="async"'
        + ' onerror="var p=this.parentElement;this.remove();if(p){p.classList.remove(\'has-cover\');p.classList.add(\'is-nocover\');}">'
        + '</div>';
    }
    /* The band's one mark: the employer's file on a tile, or the same tile carrying the initials
       when the record has no file. Both are the identity card-identity.js chose for this card, so
       the band and the tile beside the title can never both draw it. */
    var ident = identityOf(j, true);
    return '<div class="hyt-job-cover hyt-job-cover--post is-nocover">'
      + '<div class="hyt-job-cover-brand">' + coverPlate(ident) + '<span class="hyt-job-cover-co">' + esc(j.company) + '</span></div>'
      + '</div>';
  }

  /* The one tile an identity draws on when it draws on a cover: the mark file, or the initials on
     the same tile. Nothing here decides whether the tile is used - the caller asks
     card-identity.js for the place first. */
  function coverPlate(ident) {
    if (!ident) return '';
    if (ident.mark && ident.mark.kind === 'file') {
      return '<span class="hyt-job-cover-plate hyt-job-cover-plate--strip" data-initials="' + esc(ident.initials) + '">'
        + '<img src="' + esc(ident.mark.src) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="window.HYT_JOB_MARK_FAIL(this);">'
        + '</span>';
    }
    return '<span class="hyt-job-cover-plate hyt-job-cover-plate--strip hyt-job-cover-plate--mono" aria-hidden="true">'
      + esc(ident.initials) + '</span>';
  }

  function hasMarkPlate(j) {
    var m = window.HYT_OG_IMAGES && window.HYT_OG_IMAGES.map ? window.HYT_OG_IMAGES.map['job:' + String(j.__jid || '')] : null;
    return !!(m && m.url && m.kind === 'logo');
  }

  function card(j) {
    /* His answer of 21 December: no overflow count at the end of the row. Every skill the record
       states is written on the face and the row wraps - a "+1" hides the one thing a reader is
       scanning for, and the face has the room. Nothing about skills is printed on the back. */
    var skills = (j.skills || [])
      .filter(function (v) { return typeof v === 'string' && v.trim(); })
      .map(function (s) { return '<span class="hyt-job-chip">' + esc(s) + '</span>'; }).join('');
    var jid = String(j.__jid || '');
    var isSaved = savedJobs().has(jid);
    /* One card, one mark, and where it draws is card-identity.js's answer: on the band when the
       band is the designed ground, beside the title when the band is a picture. Two marks on one
       card is the fault he named on Sutherland; a band with nothing on it is the fault he named on
       the empty strip. This is the one place the card asks which of the two it gets. */
    var coverHtml = coverOf(j);
    /* The band is a ground now - a plate and the employer's initials - so the mark itself draws in
       the one place a course card draws it: on the tile beside the title. Asking for the mark's
       place as though the band held a picture gives that answer on every card, picture or not, and
       a card can no longer carry the employer twice or leave a band with nothing in it. */
    var ident = identityOf(j, true);
    var markOnCover = ident.place === 'cover';
    /* No back when the back would carry nothing: the card stays its face and the info control opens
       the posting's own page, so nobody is ever flipped to a room with a title in it. */
    var backHtml = jobBack(j);
    var detailsHref = 'details.html?type=job&id=' + esc(encodeURIComponent(j.__jid || ''));
    /* 23 December: the Job badge went. Every card on the Jobs page is a job, so the badge printed
       the page's own title on every card in the list - a word that told a reader nothing they were
       not already standing in. */
    var front = '<div class="hyt-job-face hyt-job-face--front">'
      + coverHtml
      + '<div class="hyt-job-card-body">'
      /* His order of 21 December: the face says who is hiring and what the job is, and the facts
         are on the back. The country left this head with the rest of them - it is on the back as a
         fact, and printing it twice on one card was the same fault as the two copies of the
         employer's name. What stays is the one tag the back cannot carry: a row that was added by
         hand rather than read from an employer's feed. */
      + (j.source === 'manual'
          ? '<div class="hyt-job-head"><div class="hyt-job-head-text">'
            + '<span class="hyt-job-live-tag is-manual" title="' + esc(handNote(j)) + '">Hand-added</span>'
            + '</div></div>'
          : '')
      /* His voice of 20 December: the employer's mark sits beside the title, the same relationship
         the course card gives its provider's mark, and the name under the title drops when the mark
         already carries the word. The classification is the logo registry's, never a list of
         employers - a wordmark repeats its own name, a symbol does not. */
      /* The group the card centres between its band and its action row: who is hiring, what the job
         is, what it says, what it asks for. The slack above and below this group is equal, which
         reads as padding; slack piled under it read as a hole. */
      + '<div class="hyt-job-face-content">'
      + '<div class="hyt-job-title-row">'
      + (markOnCover ? '' : (jobTitleMark(j, ident) || ''))
      + '<h3 class="hyt-job-title"><a class="hyt-details-btn" href="details.html?type=job&id=' + esc(encodeURIComponent(j.__jid || '')) + '">' + esc(j.title) + '</a></h3>'
      /* His question of 21 December: why does a posting card have no Follow when a course card
         does. It is the same control, in the same place, through the same store - so it persists
         to the account rather than only looking right. */
      + jobFollowBtn(j)
      + '</div>'
      /* His call of 20 December: the cover now carries the employer's mark, so the employer's name goes
         on the card as a line under the title, in the same place the course card puts its institution.
         The flag square beside the country stays: the country and the employer are different facts and
         a student filters on both. */
      /* 23 December: the employer's name is on every posting card. It used to print only when the
         record had no mark file, on the theory that the mark's picture carried the word - but a
         mark is a logo, and the logo on these cards reads "SU", not "Sutherland". The card offered
         "+ Follow" for an employer it never named to the eye, which is a control acting on
         something the reader cannot see. The mark is still the picture; the name is beside it. */
      + (j.company ? '<div class="hyt-job-employer-row"><span class="hyt-platform-chip">' + esc(j.company) + '</span></div>' : '')
      /* His order of 21 December: the employer's name is the last fact on the face. The kind of
         work, the place, the workplace and the pay are on the back, in the course card's facts
         row - the same four things, in the same shape, on both card types. */
      + (summaryOf(j) ? '<p class="hyt-job-sum">' + esc(summaryOf(j)) + '</p>' : '')

      /* His voice note of 21 December, on the card in his hand: the face is thin on detail and
         there is space on it, so the skills and the track are written on the face rather than
         hidden behind it. This reverses the move to the back of the same day - the face gained
         the room when the facts went to the back, and the reader should not have to turn a card
         over to see what it asks for. */
      + (jobTrack(j)
          ? '<div class="hyt-job-track-row"><span class="hyt-job-track-chip">' + esc(jobTrack(j)) + '</span></div>'
          : '')
      + (skills
          ? '<div class="hyt-job-front-skills"><div class="hyt-job-chips">' + skills + '</div></div>'
          : '')
      + '</div>'
      + '<div class="hyt-job-actions">'
      /* Details first, the employer's page second: the card's first press must not take a reader
         off the site before they have seen the posting (US975). A stale posting - one whose own
         page answered 404 or 410 - offers no second press at all. */
      + (usable(j) ? '<a class="btn btn-primary btn-sm hyt-job-apply" href="' + esc(j.apply_url) + '" target="_blank" rel="noopener noreferrer" title="Visit the job" aria-label="Visit the job">Visit the job</a>' : '')
      /* The reader asked for no button that says "View details": the posting's own page is the
         labelled icon beside Save, and the title above is the same address for the keyboard. */
      /* The details control beside Save, which the comment above this row says exists and which the
         markup did not carry: an anchor to the posting's own page, out of the tab order so the title
         stays the card's one labelled stop. */
      /* 26 December, his instruction: the info circle comes back, here as on every card, between the
         button that leaves the site and Save. It opens our record - the same address the title above
         it opens - which is the duplication the 23 December note below objected to; he has asked for
         it twice since, so the note is history and not a rule. It carries the shared box the course
         and internship cards use, not a copy of it, and it is an anchor rather than the back's flip
         control: same glyph, different job, and two of those on one card would be worse than the gap
         this closes. */
      + '<a class="hyt-card-icon-btn hyt-card-info hyt-card-info--icon" href="' + detailsHref + '" title="Open the details page" aria-label="Open the details page for ' + esc(j.title || 'this job') + '">'
      + '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg></a>'
      + '<button type="button" class="hyt-card-icon-btn hyt-icon-sq-btn hyt-job-save sys-press' + (isSaved ? ' is-active' : '') + '" data-job-id="' + esc(jid) + '" data-job-title="' + esc(j.title || '') + '" aria-pressed="' + (isSaved ? 'true' : 'false') + '" title="' + (isSaved ? 'Saved' : 'Save this job') + '" aria-label="Save this job" onclick="window.HYT_JOBS_TOGGLE_SAVE(this)">'
      + '<svg width="15" height="15" viewBox="0 0 24 24" fill="' + (isSaved ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg></button>'
      + '</div>'
      /* The front's turn control is the off-screen one the catalogue card uses: a job card's visible
         flip pill is gone (20 December), and until 26 December nothing replaced it for a keyboard, so
         the back face could only be reached with a pointer. It is a real button in a .hyt-flip-only
         box - clipped to a pixel, revealed by :focus-within - not a display:none one, because a
         hidden button is not a keyboard route at all. */
      + (backHtml ? '<div class="hyt-job-flip-row hyt-flip-only"><button type="button" class="hyt-flip-trigger hyt-flip-trigger--sr" title="Turn the card over for the rest of its facts" aria-label="Turn the card over for the rest of its facts" onclick="window.HYT_JOB_FLIP(this)">'
      + '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 15.5-6.2"/><path d="M21 12a9 9 0 0 1-15.5 6.2"/><path d="M18 3v4h-4"/><path d="M6 21v-4h4"/></svg>'
      + '<span class="hyt-flip-label">Flip</span>'
      + '</button></div>' : '')
      + '</div></div>';
    return '<article class="hyt-job-card is-live hyt-job-flip" data-jid="' + esc(jid) + '">'
      + '<div class="hyt-job-flip-inner">' + front + backHtml + '</div></article>';
  }

  /* The search page draws a posting with the same card the board draws. One renderer, one set of
     facts: a posting that shows a picture, a company mark, the place, the type, the summary, the
     skills and the dates on the board shows them in the results too, instead of a one-line row
     that only repeats the title and the employer. */
  window.HYT_JOB_CARD = card;

  /* His rule of 21 December: no scrolling inside a card. A back whose details run past the card's
     height shows the first part and offers Show all; pressing it lets that one card grow to hold
     the rest, and pressing it again puts it back. The control is drawn only when the block really
     overflows - a button over text that already fits is noise. */
  window.HYT_JOB_SHOW_ALL = function (btn) {
    var card = btn && btn.closest ? btn.closest('.hyt-job-card') : null;
    if (!card) return;
    var open = card.classList.toggle('is-showing-all');
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.textContent = open ? 'Show less' : 'Show all';
    /* The back is absolutely placed inside the card, so the card is what has to grow: the height
       the overflow needs is added to the height it already has, and put back when it closes. */
    var body = card.querySelector('.hyt-job-back-body');
    if (!body) return;
    if (open) {
      card.dataset.baseH = card.style.height || '';
      var extra = Math.max(0, body.scrollHeight - body.clientHeight);
      card.style.height = (Math.round(card.getBoundingClientRect().height) + extra + 10) + 'px';
    } else {
      card.style.height = card.dataset.baseH || '';
    }
  };

  /* Navigation goes through window.HYT_NAV, the one place that keeps the API base on the way to
     another page; a bare window.location.href drops it, and the guard that reads every page for
     that fault is right to stop a build for it. */
  window.HYT_JOB_OPEN_DETAILS = function (btn, href) {
    if (!href) return;
    /* Every page that loads this file loads js/api-config.js first, so the helper is there; a bare
       fallback would be the defect the navigation guard exists for. */
    if (window.HYT_NAV && typeof window.HYT_NAV.go === 'function') window.HYT_NAV.go(href);
  };

  /* His order of 22 December: the slack on a card goes to the cover before it goes anywhere else.
     A taller picture reads as a design choice where 70px of nothing under the skills reads as a
     mistake - and the cover is the part of the card that carries its identity. The growth is capped
     so a short card in a tall row does not become all picture, and it is put back the moment it
     would push the action row past the card's own bottom edge. Measured after the cover has grown,
     never assumed. */
  /* Two caps, because the band is two different things. A posting with its own picture can grow a
     long way - a taller photograph reads as a taller photograph. A posting with no picture wears the
     designed ground for its track, and a flat ground made taller does not read as a bigger image, it
     reads as a bigger hole: on the deployed board a picture-less band at 226px was 45% of a 500px
     card. So those cards grow by at most 40px and keep the residual slack, which is the smaller sin
     of the two. Measured on the deployed board: 18 of 18 cards in the first batch are picture-less. */
  /* His words of 22 December, comparing the three card types side by side: the job card's picture
     is bigger than the course card's and the internship card's. It was - 234px against their 190,
     because this pass grew the band into the row's slack. The band is a 16:9 box on all three card
     types now, so it does not grow: a job card opens on the same picture box as the other two and
     the slack under the card is left to the card, not spent on the picture. */
  var JOB_COVER_GROWTH_CAP_PICTURE = 0;
  var JOB_COVER_GROWTH_CAP_GROUND = 0;
  function fitJobCover(card) {
    var front = card && card.querySelector ? card.querySelector('.hyt-job-face--front') : null;
    if (!front) return;
    var cover = front.querySelector('.hyt-job-cover');
    var content = front.querySelector('.hyt-job-face-content');
    var actions = front.querySelector('.hyt-job-actions');
    var skills = front.querySelector('.hyt-job-front-skills');
    if (!cover || !actions || !content) return;
    var base = cover.getAttribute('data-base-h');
    if (base === null) {
      base = String(Math.round(cover.getBoundingClientRect().height));
      cover.setAttribute('data-base-h', base);
    }
    cover.style.height = base + 'px';
    /* One card, one mark - and on a picture-less card the mark is the ground's. The designed band
       for a track carries the employer's initials (catalog-store injects them into any cover with no
       picture), so the small tile beside the title steps aside there rather than standing next to
       the same initials drawn twice. The employer is still named in the card's text, by the pill or
       by the hidden span, so nothing loses its identity to a screen reader. */
    var groundMark = cover.querySelector('.hyt-clean-cover-glyph');
    var titleMark = front.querySelector('.hyt-job-title-mark');
    if (titleMark) titleMark.style.display = groundMark ? 'none' : '';
    var cardBottom = card.getBoundingClientRect().bottom;
    var gap = skills
      ? Math.round(actions.getBoundingClientRect().top - skills.getBoundingClientRect().bottom)
      : Math.round(actions.getBoundingClientRect().top - content.getBoundingClientRect().bottom);
    if (gap <= 24) return;
    var cap = cover.classList.contains('has-cover') ? JOB_COVER_GROWTH_CAP_PICTURE : JOB_COVER_GROWTH_CAP_GROUND;
    var grow = Math.min(gap - 16, cap);
    if (grow < 8) return;
    cover.style.height = (Number(base) + grow) + 'px';
    if (actions.getBoundingClientRect().bottom > cardBottom - 1) cover.style.height = base + 'px';
  }
  /* The summary is the card's flexible row: it takes the spare room when the card has some and it
     gives way when the card has none. What it must not do is keep two lines of clamp while its box
     is 18px short of two lines - the second line was cut through the letters on four postings.
     The clamp follows the box, measured, the way the back's About already does. */
  function fitJobSummary(card) {
    var sum = card && card.querySelector ? card.querySelector('.hyt-job-face--front .hyt-job-sum') : null;
    if (!sum) return;
    /* Never unclamp while measuring: the summary is a flex item, so letting all its text lay out
       inflates its own box and pushes the actions row down the card. The stylesheet's clamp is the
       starting point and the count only goes down. */
    var lines = 2;
    var guard = 0;
    while (guard < 4 && lines > 1 && sum.scrollHeight > sum.clientHeight + 1) {
      lines -= 1;
      sum.style.setProperty('-webkit-line-clamp', String(lines), 'important');
      guard += 1;
    }
  }
  window.HYT_JOB_FIT_SUMMARY = function (scope) {
    var root = scope && scope.querySelectorAll ? scope : document;
    root.querySelectorAll('.hyt-job-card').forEach(fitJobSummary);
  };
  window.HYT_JOB_FIT_COVER = function (scope) {
    var root = scope && scope.querySelectorAll ? scope : document;
    root.querySelectorAll('.hyt-job-card').forEach(fitJobCover);
    root.querySelectorAll('.hyt-job-card').forEach(fitJobSummary);
  };

  /* The back is a fixed card, so what it carries has to fit it: the About gives lines until the
     body does, and the body clips rather than scrolls. Two things can put more in the body than the
     card holds - a long description, and the fit reason the student surfaces append after the
     render - so the fit is measured, not assumed, and it runs again when a card is turned. */
  function fitJobBack(card) {
    var back = card && card.querySelector ? card.querySelector('.hyt-job-face--back') : null;
    if (!back) return;
    var body = back.querySelector('.hyt-job-back-body');
    var about = back.querySelector('.hyt-back-about');
    if (!body || !about) return;
    about.style.removeProperty('-webkit-line-clamp');
    about.style.removeProperty('display');
    about.style.removeProperty('-webkit-box-orient');
    about.style.removeProperty('overflow');
    if (body.scrollHeight <= body.clientHeight + 1) return;
    for (var lines = 5; lines >= 2; lines -= 1) {
      about.style.setProperty('-webkit-line-clamp', String(lines), 'important');
      about.style.setProperty('display', '-webkit-box', 'important');
      about.style.setProperty('-webkit-box-orient', 'vertical', 'important');
      about.style.setProperty('overflow', 'hidden', 'important');
      if (body.scrollHeight <= body.clientHeight + 1) return;
    }
  }
  window.HYT_JOB_FIT_BACK = function (scope) {
    var root = scope && scope.querySelectorAll ? scope : document;
    root.querySelectorAll('.hyt-job-card').forEach(fitJobBack);
  };

  window.HYT_JOB_FLIP = function (btn) {
    var card = btn && btn.closest ? btn.closest('.hyt-job-card') : null;
    if (!card) return;
    card.classList.toggle('is-flipped');
    fitJobBack(card);
    var back = card.querySelector('.hyt-job-face--back');
    var front = card.querySelector('.hyt-job-face--front');
    if (back && front) { back.inert = !card.classList.contains('is-flipped'); front.inert = card.classList.contains('is-flipped'); }
    /* The Show-all control appears only when the back's details really run past the card: a button
       over text that already fits is noise, and this is the moment the back has a layout to measure. */
    if (card.classList.contains('is-flipped') && !card.classList.contains('is-showing-all')) {
      var bodyEl = card.querySelector('.hyt-job-back-body');
      var more = card.querySelector('.hyt-back-more');
      /* Measured, not read off scrollHeight: the back's body is `overflow: visible !important` by the
         rule above, and a box that does not clip reports scrollHeight equal to its own height - so the
         old test could never see an overflow and this control could never appear. What overflows is
         the last child running past the box's bottom edge, and that is what is measured now. */
      if (bodyEl && more) {
        var lastChild = bodyEl.lastElementChild;
        var overflows = lastChild
          ? lastChild.getBoundingClientRect().bottom > bodyEl.getBoundingClientRect().bottom + 1
          : bodyEl.scrollHeight > bodyEl.clientHeight + 1;
        more.hidden = !overflows;
      }
    }
    /* His call of 21 December, reversing the growth: every card is one fixed height, front and back.
       The back's body scrolls inside that height, so the posting is all there and nothing is sliced. */
  };

  /* ── the board is divided into sections, not one long scroll ────────────────
     Every posting lands in exactly one section on the axis the reader picks, and both axes
     are read straight off the posting. A section with nothing in it is not drawn at all. */
  var PLACES = [
    { key: 'egypt', label: 'Egypt', note: 'Located in Egypt.' },
    { key: 'remote', label: 'Remote and worldwide', note: 'The posting says remote, distributed or worldwide instead of naming one country.' },
    { key: 'mena', label: 'Middle East and North Africa', note: 'Located in the Gulf, the Levant or North Africa.' },
    { key: 'europe', label: 'Europe', note: 'Located in Europe.' },
    { key: 'north-america', label: 'North America', note: 'Located in the United States or Canada.' },
    { key: 'asia', label: 'Asia', note: 'Located in Asia.' },
    { key: 'africa', label: 'Africa outside Egypt', note: 'Located in Africa, outside Egypt.' },
    { key: 'latam', label: 'Latin America', note: 'Located in Latin America.' },
    { key: 'oceania', label: 'Oceania', note: 'Located in Australia or New Zealand.' },
    { key: 'unstated', label: 'Country not stated', note: 'The posting names a place but the source carries no country for it, so it is not filed under one.' },
    { key: 'other', label: 'Other countries', note: 'A country this board has not filed under a region.' }
  ];
  var COUNTRY_PLACE = {
    'United Arab Emirates': 'mena', 'Saudi Arabia': 'mena', 'Oman': 'mena', 'Kuwait': 'mena',
    'Qatar': 'mena', 'Bahrain': 'mena', 'Jordan': 'mena', 'Lebanon': 'mena', 'Israel': 'mena',
    'Tunisia': 'mena', 'Morocco': 'mena', 'Turkey': 'mena',
    'United Kingdom': 'europe', 'France': 'europe', 'Belgium': 'europe', 'Germany': 'europe',
    'Netherlands': 'europe', 'Ukraine': 'europe', 'Poland': 'europe', 'Italy': 'europe',
    'Bulgaria': 'europe', 'Spain': 'europe', 'Sweden': 'europe', 'Ireland': 'europe',
    'Slovakia': 'europe', 'Czechia': 'europe', 'Romania': 'europe', 'Switzerland': 'europe',
    'Greece': 'europe', 'Denmark': 'europe', 'Finland': 'europe', 'Norway': 'europe',
    'Portugal': 'europe', 'Hungary': 'europe', 'Estonia': 'europe', 'Croatia': 'europe',
    'Lithuania': 'europe', 'Serbia': 'europe', 'Austria': 'europe', 'Latvia': 'europe',
    'United States': 'north-america', 'Canada': 'north-america',
    'Singapore': 'asia', 'India': 'asia', 'Philippines': 'asia', 'Japan': 'asia',
    'South Korea': 'asia', 'Malaysia': 'asia', 'Thailand': 'asia', 'Indonesia': 'asia',
    'Pakistan': 'asia', 'Vietnam': 'asia', 'China': 'asia',
    'South Africa': 'africa',
    'Mexico': 'latam', 'Colombia': 'latam', 'Brazil': 'latam', 'Argentina': 'latam', 'Chile': 'latam',
    'Australia': 'oceania', 'New Zealand': 'oceania'
  };
  /* A posting with no country is two different things, and the board keeps them apart: a posting
     that says it is remote belongs under Remote, and one that names a real place the collector
     could not attach a country to belongs under "Country not stated". Filing the second as
     remote would be a claim the posting never made. */
  var REMOTE_WORDS = /remote|distributed|worldwide|anywhere|global|emea|apac|latam|hybrid/i;
  function placeKey(j) {
    var c = String(j.country || '').trim();
    if (!c) return REMOTE_WORDS.test(String(j.location || '')) ? 'remote' : 'unstated';
    if (c === 'Egypt') return 'egypt';
    return COUNTRY_PLACE[c] || 'other';
  }
  /* the seven groups a reader already meets in the Type filter, in the same order */
  var TYPES = [
    { key: 'full-time', label: 'Full-time', match: 'Full-time' },
    { key: 'part-time', label: 'Part-time', match: 'Part-time' },
    { key: 'contract', label: 'Contract', match: 'Contract' },
    { key: 'internship', label: 'Internship', match: 'Internship' },
    { key: 'freelance', label: 'Freelance', match: 'Freelance' },
    { key: 'remote', label: 'Remote', match: 'Remote' },
    { key: 'not-stated', label: 'Type not stated', match: 'Not stated' }
  ];
  function typeKey(j) {
    var g = typeGroup(j.employment_type);
    for (var i = 0; i < TYPES.length; i++) if (TYPES[i].match === g) return TYPES[i].key;
    return 'not-stated';
  }
  function stamp(j) {
    var t = j.posted_date ? new Date(j.posted_date + 'T00:00:00').getTime() : NaN;
    return isNaN(t) ? -Infinity : t;
  }
  function byName(a, b) {
    return String(a.company || '').localeCompare(String(b.company || ''))
      || String(a.title || '').localeCompare(String(b.title || ''));
  }
  /* The board's own statement of the level, and the only thing a student-first order reads.
     A row whose board says Entry, Associate or Internship is a role a student can apply for, and
     it is the employer who said so: nothing here decides what a good job is. A row whose board
     states no level keeps the date order it had, and that is most of the file. */
  var STUDENT_LEVEL = /^(entry|associate|intern)/i;
  function levelTier(j) {
    return STUDENT_LEVEL.test(String(j.experience_level || '').trim()) ? 0 : 1;
  }
  /* One employer may not own the first screen of a section. The reader meets at most two rows of
     the same company among the first twelve, and everything the cap holds back follows in the
     order it already had. Nothing is dropped: the count on the section head is the whole section. */
  var HEAD_CARDS = 12, HEAD_PER_EMPLOYER = 2;
  function interleave(rows) {
    if (rows.length < 3) return rows;
    var head = [], held = [], seen = {};
    for (var i = 0; i < rows.length; i += 1) {
      var co = String(rows[i].company || '');
      if (head.length < HEAD_CARDS && (seen[co] || 0) < HEAD_PER_EMPLOYER) {
        head.push(rows[i]);
        seen[co] = (seen[co] || 0) + 1;
      } else {
        held.push(rows[i]);
      }
    }
    return head.concat(held);
  }
  /* the order inside a section: a role the board calls entry level first, then newest posting
     first, because a board's value is freshness; or by employer, for a reader who came looking
     for one, and that reader gets the employers together rather than interleaved */
  function orderWithin(rows) {
    var mode = (els.order && els.order.value) === 'company' ? 'company' : 'newest';
    if (mode === 'company') {
      return rows.slice().sort(function (a, b) { return byName(a, b) || (stamp(b) - stamp(a)); });
    }
    return interleave(rows.slice().sort(function (a, b) {
      return (levelTier(a) - levelTier(b)) || (stamp(b) - stamp(a)) || byName(a, b);
    }));
  }
  function sectionsFor(rows) {
    var axis = (els.divide && els.divide.value) === 'type' ? 'type' : 'place';
    var order = axis === 'type' ? TYPES : PLACES;
    var buckets = {};
    rows.forEach(function (j) {
      var k = axis === 'type' ? typeKey(j) : placeKey(j);
      (buckets[k] = buckets[k] || []).push(j);
    });
    return order.filter(function (g) { return buckets[g.key] && buckets[g.key].length; })
      .map(function (g) {
        return {
          key: g.key,
          label: g.label,
          note: g.note || (g.key === 'not-stated'
            ? 'The posting does not state an employment type.'
            : 'Postings whose employment type reads ' + g.label + '.'),
          rows: orderWithin(buckets[g.key])
        };
      });
  }

  function filters() {
    var q = (els.q.value || '').trim().toLowerCase();
    /* The query matches at the start of a word, which is the rule the search page matches on, so a
       posting titled "AI4Engineering" is not an answer to "engineer" here while the search page
       refuses it too. Two surfaces counting the same postings have to agree on what a match is;
       the one difference left between them is that the search page reads the description. */
    var qAt = q ? new RegExp('(^|[^a-z0-9])' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;
    return ALL.filter(function (j) {
      if (!usable(j)) return false;
      if (q) {
        var hay = [j.title, j.company, j.location, countryOf(j), (j.skills || []).join(' ')].join(' ');
        if (!qAt.test(hay)) return false;
      }
      if (els.country.value && countryOf(j) !== els.country.value) return false;
      if (els.remote.value && workplaceKey(j) !== els.remote.value) return false;
      if (els.type.value && typeGroup(j.employment_type) !== els.type.value) return false;
      if (els.company.value && j.company !== els.company.value) return false;
      if (els.skill.value && (j.skills || []).indexOf(els.skill.value) < 0) return false;
      return true;
    });
  }

  /* One section's head, which is what the stream opens a group with. The "Show N more" control
     that used to live here is gone with the paging: the rest of the section arrives as the reader
     scrolls, and the section's own count is on the head and on the chip that names it. */
  function sectionHead(s) {
    /* a selected section needs no head: the chip and the count line already name it */
    if (selectedSection) return '';
    return '<div class="hyt-job-section-head">'
      + '<div><h2 id="hyt-job-h-' + esc(s.key) + '">' + esc(s.label) + ' <em>' + s.rows.length.toLocaleString() + '</em></h2>'
      + '<p>' + esc(s.note) + '</p></div>'
      + '</div>';
  }

  /* What the list actually holds: the rows the stream has drawn. The count line and the document
     are the same number, which is the whole point of dropping the pager. */
  function drawnCount() {
    return feed ? feed.drawn() : 0;
  }

  /* The day the postings were read, from the file's own meta block, set once when the file
     arrives. The count line is redrawn on every filter and the day does not move with a filter, so
     it is read here rather than per render. Empty until then, and 'the file records no date' when
     it carries none: a count with no date is a claim about right now that nobody can check, and
     the sentence that explains the date sits under the last posting, two thousand cards below the
     count it dates. */
  var postingsDated = '';

  function countLine() {
    var total = VIEW.length;
    if (!total) return 'No postings match';
    /* His words of 22 December: the "Showing 16 of 2,467 postings in 11 sections" line is gone.
       It counted the page's own drawing rather than the board, and "in 11 sections" named a split
       he never asked for. So the sentence goes. The row it sat in stays while it holds something
       else - at a wide width the order and grouping controls are lifted into it from the rail,
       because this page has no grid/list toggle to sit beside - and goes when it holds nothing,
       rather than leaving a gap where a count used to be. paintCount() is what tells the two
       apart; hiding the row on the empty line alone took those controls off the desktop board. */
    return '';
    /* With a query in the box this number is a match count, and a match count has to say what it
       matched on: the search page prints its own number for the same word, and the two agree on
       everything except the description, which only the search page reads. Both say it the same
       way - "matched on ..." - so a reader who has seen one recognises the other. */
    var asked = (els.q && els.q.value || '').trim();
    var shown = selectedSection
      ? SECTIONS.filter(function (s) { return s.key === selectedSection; })
      : SECTIONS;
    var shownTotal = shown.reduce(function (n, s) { return n + s.rows.length; }, 0);
    if (selectedSection && shown.length) {
      return 'Showing ' + drawnCount().toLocaleString() + ' of ' + shownTotal.toLocaleString()
        + (shownTotal === 1 ? ' posting' : ' postings') + ' in ' + shown[0].label
        + ' \u00b7 the whole board is ' + total.toLocaleString()
        + (asked ? ', matched on title, company, location and skills' : '');
    }
    return 'Showing ' + drawnCount().toLocaleString() + ' of ' + total.toLocaleString()
      + (total === 1 ? ' posting' : ' postings')
      + ' in ' + SECTIONS.length + (SECTIONS.length === 1 ? ' section' : ' sections')
      + (asked ? ', matched on title, company, location and skills' : '')
      + (postingsDated ? ' \u00b7 dated ' + postingsDated : ' \u00b7 the file records no date');
  }

  function render() {
    /* Before the file has been read there is no list to filter, and the empty state belongs to the
       read rather than to the filters: "No posting matches those filters" over a board that was
       never read is a false claim about the data. This page printed exactly that whenever the
       company-logo map landed before the posting file, and a reader could not tell it from a
       board with no matches. */
    if (!BOARD_READ || !els.list) return;
    VIEW = filters();
    SECTIONS = sectionsFor(VIEW);
    /* a filter can take the selected section out of the board entirely; the selection goes with it
       rather than leaving the reader on a section that no longer exists */
    if (selectedSection && !SECTIONS.some(function (s) { return s.key === selectedSection; })) {
      selectedSection = null;
    }
    paintSubbar();
    if (!VIEW.length) {
      if (feed) feed.start();
      els.list.innerHTML = '<p class="hyt-rm-none">No posting matches those filters. Clear one and try again.</p>';
      paintCount();
      keepAnswerVisible();
      return;
    }
    /* The list is one stream of sections: the first batch is drawn now, the rest as the reader
       reaches the end of what is there. */
    var stream = streamFor();
    if (stream) stream.start(); else els.list.innerHTML = SECTIONS.map(sectionHead).join('');
    paintCount();
    keepAnswerVisible();
  }

  /* The stream over the postings: sections in the order sectionsFor put them, cards appended as the
     reader scrolls. One instance for the life of the page - the list it draws changes with the
     filters, the reader's place in the document does not. */
  function streamFor() {
    if (feed) return feed;
    if (!els.list || !window.HYT_FEED) return null;
    feed = window.HYT_FEED.create({
      host: els.list,
      sentinel: document.getElementById('hyt-job-feed-sentinel'),
      end: document.getElementById('hyt-job-end'),
      batch: BATCH,
      groups: function () {
        if (!selectedSection) return SECTIONS;
        return SECTIONS.filter(function (s) { return s.key === selectedSection; });
      },
      groupClass: 'hyt-job-section',
      bodyClass: 'hyt-job-grid',
      headHtml: function () { return ''; },
      rowHtml: function (j) { return card(j); },
      endText: function (n) {
        return 'That is every one of the ' + n.toLocaleString() + ' postings in this list.';
      },
      onProgress: function () {
        paintCount();
        keepAnswerVisible();
      }
    });
    return feed;
  }

  /* The bar names the sections the stream is about to draw, with each one's own count. A chip can
     name a section the reader has not reached yet, so a press asks the stream to draw forward until
     that section exists and then scrolls to it: the bar never points at a section that is not
     there. One section is not a division, and the module hides the bar for it. */
  function paintSubbar() {
    if (!els.index || !window.HYT_SUBBAR) return;
    if (!subbar) {
      subbar = window.HYT_SUBBAR.mount(els.index, {
        label: 'Job sections',
        onSelect: function (key) {
          selectedSection = key || null;
          render();
        }
      });
    }
    subbar.render(SECTIONS.map(function (s) {
      return { key: s.key, label: s.label, count: s.rows.length };
    }), selectedSection);
  }

  /* The count line is the answer to whatever just changed the list - the first paint, a filter, a
     query - and on a phone the dock is fixed over the bottom of the viewport. One call here covers
     every path, and the frame is because the line has just been given its text and its height is
     what decides whether the dock covers it. */
  /* The count line, written from the rows the list actually holds. An empty line is not printed as
     an empty row: the bar that holds it is hidden until there is something to say, which is also
     what keeps a failure message visible when one is written there. */
  function paintCount() {
    if (!els || !els.count) return;
    var line = countLine();
    els.count.textContent = line;
    if (els.count.parentElement) {
      var row = els.count.parentElement;
      var controls = row.querySelector('[data-hyt-controls-row]');
      var holdsControls = !!(controls && controls.children.length);
      row.style.display = (line || holdsControls) ? '' : 'none';
    }
  }

  function keepAnswerVisible() {
    if (!els || !els.count) return;
    if (!window.HYT_DOCK || typeof window.HYT_DOCK.keepClear !== 'function') return;
    var line = els.count;
    requestAnimationFrame(function () { window.HYT_DOCK.keepClear(line); });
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

  /* One coalesced re-filter for the search box. 120ms is long enough to collapse a burst of
     typing and short enough that one word then a pause moves the list immediately. */
  var REFILTER_MS = 120;
  var refilterTimer = null;
  /* The value the list on screen was drawn from. The invariant this file keeps is: whenever the
     box holds a value that is not this one, a re-filter is pending or running. Everything below is
     written so that stays true whichever event arrives first - a keystroke, Enter, a blur or a
     change - because the one thing a search box must not do is hold a query the list never saw. */
  var lastRenderedValue = '';

  function boxValue() { return els && els.q ? String(els.q.value || '') : ''; }

  function drawFiltered() {
    lastRenderedValue = boxValue();
    render();
  }

  function scheduleRefilter() {
    if (refilterTimer) clearTimeout(refilterTimer);
    refilterTimer = setTimeout(function () {
      refilterTimer = null;
      /* a flush may already have drawn this value; drawing it again is wasted work, not a change */
      if (boxValue() === lastRenderedValue) return;
      drawFiltered();
    }, REFILTER_MS);
  }

  function flushRefilter() {
    if (refilterTimer) { clearTimeout(refilterTimer); refilterTimer = null; }
    /* what the box holds now, not what was pending when the flush was scheduled */
    if (boxValue() !== lastRenderedValue) drawFiltered();
    /* and if the box moved again before the next input event could land, a re-filter is still
       owed - so the invariant is checked here rather than assumed */
    if (boxValue() !== lastRenderedValue) scheduleRefilter();
  }

  document.addEventListener('DOMContentLoaded', function () {
    els = {
      q: document.getElementById('hyt-job-q'), country: document.getElementById('hyt-job-country'),
      remote: document.getElementById('hyt-job-remote'), type: document.getElementById('hyt-job-type'),
      company: document.getElementById('hyt-job-company'), skill: document.getElementById('hyt-job-skill'),
      list: document.getElementById('hyt-job-list'), count: document.getElementById('hyt-job-count'),
      index: document.getElementById('hyt-job-index'), divide: document.getElementById('hyt-job-divide'),
      order: document.getElementById('hyt-job-order'), reset: document.getElementById('hyt-job-reset')
    };
    if (!els.list) return;
    renderApprovedPosts();
    /* A read that never answers is not a slow read. With data/jobs-live.json held open this page
       left #hyt-job-list empty and said nothing at all: a reader could not tell a board with no
       postings from one whose file never arrived. So the box carries one sentence while it waits,
       and the read gets a deadline, the way provider.js's directory read does. On expiry the page
       says what happened; if the file arrives after that, the board is drawn over the sentence, so
       a slow link ends late instead of broken. */
    var READ_DEADLINE_MS = 10000;
    function withDeadline(promise, ms, label) {
      return new Promise(function (resolve, reject) {
        var timer = setTimeout(function () { reject(new Error(label + ' did not answer within ' + ms + 'ms')); }, ms);
        promise.then(function (v) { clearTimeout(timer); resolve(v); },
                     function (e) { clearTimeout(timer); reject(e); });
      });
    }
    function unreadable() {
      els.list.innerHTML = '<p class="hyt-rm-none">The posting data could not be loaded. Open the page from the site root.</p>';
    }
    els.list.innerHTML = '<p class="hyt-rm-none hyt-job-waiting">Reading the postings list from data/jobs-live.json.</p>';
    /* The collected file and the hand-added rows are read together. A posting an administrator
       typed in is listed with the rest, marked on its card, and never counted as collected. */
    var collectedRead = (window.HYT_FETCH_RESP ? window.HYT_FETCH_RESP : fetch)(HYT_DATA_BASE + 'jobs-live.json').then(function (r) { return r.json(); });
    var handAddedRows = (window.HYT_MANUAL ? window.HYT_MANUAL.forKind('job') : Promise.resolve([]));
    /* the read itself is kept, not the raced promise: the deadline may give up while this is still
       in flight, and the page still wants to draw the file when it lands */
    var board = Promise.all([collectedRead, handAddedRows]);
    withDeadline(board, READ_DEADLINE_MS, 'data/jobs-live.json').then(drawBoard).catch(function (err) {
      var late = /did not answer/.test(String(err && err.message));
      if (!late) { unreadable(); return; }
      els.list.innerHTML = '<p class="hyt-rm-none">data/jobs-live.json did not answer within '
        + (READ_DEADLINE_MS / 1000) + ' seconds, so there is nothing to show here yet. Reload the page to try again.</p>'
        + '<p class="hyt-rm-none">Nothing here says the board is empty: the list is drawn by itself when the file arrives.</p>';
      if (els.count) {
        els.count.textContent = 'The postings list did not arrive.';
        if (els.count.parentElement) els.count.parentElement.style.display = '';
      }
      board.then(drawBoard).catch(unreadable);
    });

    function drawBoard(both) {
      BOARD_READ = true;
      var data = both[0] || {};
      var manualRows = (both[1] || []).filter(usable);
      ALL = (data.jobs || data || []).filter(usable);
      ALL = window.HYT_MANUAL ? window.HYT_MANUAL.merge(ALL, manualRows) : ALL.concat(manualRows);
      THUMB_OWNERS = countThumbOwners(ALL);
      /* stable id per posting: the details page reads the same file in the same order */
      /* the id comes from the posting's landing URL, not from where it sits in this list:
         a second consumer with a different filter used to name a different posting "job-199" */
      ALL.forEach(function (j) { j.__jid = window.HYT_CATALOG.jobIdentity(j); });
      /* a save made before the browser and the server shared one id rule reads `job-<slug>` and
         matches nothing here: translate it to the id the account holds rather than showing the
         person a save that no longer points at anything */
      if (typeof window.HYT_CATALOG.migrateLegacyJobSaves === 'function') {
        window.HYT_CATALOG.migrateLegacyJobSaves(ALL);
      }
      fillSelect(els.country, distinct(countryOf));
      fillSelect(els.remote, distinct(workplaceKey));
      (function fillTypes() {
        var tally = {};
        ALL.forEach(function (j) { var g = typeGroup(j.employment_type); tally[g] = (tally[g] || 0) + 1; });
        var order = ['Full-time', 'Part-time', 'Contract', 'Internship', 'Freelance', 'Remote', 'Not stated'];
        /* a group the board states that this list has not met yet still gets its own option, so a
           count can never be in the tally with no way to filter by it */
        Object.keys(tally).sort().forEach(function (g) { if (order.indexOf(g) < 0) order.push(g); });
        els.type.innerHTML = '<option value="">Any type</option>' + order.filter(function (g) { return tally[g]; })
          .map(function (g) { return '<option value="' + g + '">' + g + ' (' + tally[g].toLocaleString() + ')</option>'; }).join('');
      })();
      fillSelect(els.company, distinct(function (j) { return j.company; }));
      var skills = {};
      ALL.forEach(function (j) { (j.skills || []).forEach(function (s) { skills[s] = (skills[s] || 0) + 1; }); });
      fillSelect(els.skill, Object.keys(skills).sort(function (a, b) { return skills[b] - skills[a] || a.localeCompare(b); }));
      var v = document.getElementById('hyt-job-verified');
      if (data.meta) {
        var handCount = ALL.filter(function (j) { return j.source === 'manual'; }).length;
        /* the status line above the list dates itself from the same field: the count a reader sees
           first is the one furthest from the sentence that explains the date */
        AS_OF = data.meta.generated ? Date.parse(data.meta.generated + 'T12:00:00') : NaN;
        postingsDated = data.meta.generated
          ? new Date(data.meta.generated + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
          : '';
        /* "verified" was one word over two different checks. The file records how each posting was
           seen: one whose own page was opened and read, and the rest read from the employer's
           applicant-tracking feed. The line says which of the two each posting had, because a
           feed read and a page load are not the same claim.

           It also has to say when, and it has to add up. The old line dated the feed half and left
           the page half undated, so from the day after a sweep "243 opened and checked on their own
           pages" sat beside a date those pages were not opened on: the method stated correctly and
           the moment only by implication. And the three numbers came from two places - the file's
           own row count and two counters over the whole file - so a reader who subtracted could
           land on a remainder the sentence never named.

           So every number here is counted over the same rows the list is built from, and the two
           kinds close: X opened and checked, the rest read from the feed, X plus the rest is N.
           Y is X's part inside seven days, said as a part rather than as a third term. Seven days
           is a claim this line can make because the age filter re-asks a row whose page verdict is
           older than that - and the count is windowed here rather than read from the meta, because
           the sentence is about the list the reader is looking at while the meta is about the file. */
        var counted = ALL.filter(function (j) { return j.source !== 'manual'; });
        var pageRows = counted.filter(function (j) { return String(j.verification || '').indexOf('page loaded') === 0; });
        var generatedDay = data.meta.generated ? Date.parse(data.meta.generated + 'T00:00:00Z') : NaN;
        var withinAWeek = pageRows.filter(function (j) {
          var dated = /on (\d{4}-\d{2}-\d{2})/.exec(String(j.verification || ''));
          if (!dated || !Number.isFinite(generatedDay)) return false;
          var at = Date.parse(dated[1] + 'T00:00:00Z');
          if (!Number.isFinite(at)) return false;
          var days = (generatedDay - at) / 86400000;
          return days >= 0 && days <= 7;
        }).length;
        var byPage = pageRows.length;
        var byFeed = counted.length - byPage;
        var theWhen = withinAWeek > 0
          ? ' (' + withinAWeek.toLocaleString() + ' of them in the last seven days)'
          : (byPage === 1 ? ' (not in the last seven days)' : ' (none of them in the last seven days)');
        var theSplit = byPage > 0
          ? ', ' + byPage.toLocaleString() + (byPage === 1 ? ' opened and checked on its own page' : ' opened and checked on their own pages')
            + theWhen + ', and the rest read from the employers\' own applicant-tracking feeds on '
          : ', none opened and checked on their own pages, and the rest read from the employers\' own applicant-tracking feeds on ';
        if (v) v.textContent = (ALL.length - handCount).toLocaleString() + ' postings'
          + theSplit + new Date(data.meta.generated + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
          + '. Each link opens the employer\'s own posting in a new tab. Postings go stale: this list is a snapshot, not a live feed.'
          + (handCount ? ' ' + handCount + (handCount === 1 ? ' posting was' : ' postings were') + ' added by an administrator and is marked as such.' : '');
      }
      /* Typing is a burst, not one event. The header box writes into #hyt-job-q and this page's own
         search box is the same element, so both land here, and both used to re-filter the whole
         list on every single keystroke: eight keys were eight synchronous filter-and-redraws, and
         on a loaded machine that stalled the renderer long enough that the next key event did not
         land. The box's value is untouched - the browser sets that on every keystroke and nothing
         here delays it - and only the re-filter behind it waits for the typing to stop. The
         selects stay immediate: a choice is one event, and a delay there would read as lag. */
      [els.country, els.remote, els.type, els.company, els.skill].forEach(function (el) {
        if (!el) return;
        el.addEventListener('input', function () { render(); });
        el.addEventListener('change', function () { render(); });
      });
      if (els.q) {
        els.q.addEventListener('input', scheduleRefilter);
        /* Enter, a blur or a paste-then-leave does not wait: the pending pass runs now, and the
           scheduled one finds nothing left to do. */
        els.q.addEventListener('change', function () { flushRefilter(); });
        els.q.addEventListener('blur', function () { flushRefilter(); });
      }
      /* the axis and the order are a different view of the same postings, so they redraw the
         sections from the top instead of leaving a half-expanded section behind */
      [els.divide, els.order].forEach(function (el) {
        if (!el) return;
        el.addEventListener('change', function () { render(); });
      });
      // arriving from the home globe: ?country=Egypt preselects the country filter
      try {
        var want = new URLSearchParams(location.search).get('country');
        if (want) {
          var opts = Array.prototype.map.call(els.country.options, function (o) { return o.value; });
          var match = opts.filter(function (v) { return v.toLowerCase() === want.toLowerCase(); })[0];
          if (match) els.country.value = match;
        }
      } catch (e) {}
      if (els.reset) els.reset.addEventListener('click', function () {
        window.hytFilterRail.reset('hyt-job-q', ['country']);
        drawFiltered();
      });
      /* The board's first draw honours whatever is already in the search box. A reader who types
         while the postings file is still arriving used to lose the query: the input event fired
         before this file's listener existed, and the board then drew the whole list under a box
         that said "Dopay" - a search box holding a query the list never saw, which is the one
         thing this page's filter contract forbids. Drawing through the box closes it. */
      drawFiltered();
      hydrateSaves();
      /* after the cards are in the page, once the other scripts have had their turn with them */
      setTimeout(function () {
        window.HYT_JOB_FIT_COVER(document);
        window.HYT_JOB_FIT_BACK(document);
      }, 0);
    }
  });
})();
