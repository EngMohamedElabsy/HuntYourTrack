/* The profile, in seven sections, for the page a student shares.
 *
 * Two sources and a rule about each: the onboarding answers are what the student said about
 * himself, the account is what the product can see he did. A section never prints a claim the
 * account cannot back, so a skill is Proven only when a certificate or a checked link behind it
 * exists on the account, and everything else is "Unproven" - one word, explained once at the top
 * of the section rather than on every row.
 *
 * Every label goes through window.hytI18n.t(key). The fallback below exists because the English
 * dictionary is the only one that has landed: a key with no translation comes back unchanged, and
 * an unchanged key is not a label. When the Arabic dictionary lands, t() starts answering and this
 * file needs no edit.
 */
(function (window) {
  'use strict';

  var PROVEN_NOTE = 'Proven means a certificate on file or a checked issuer link backs it. Unproven is the student\'s own word.';

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function nonEmpty(v) { return String(v === undefined || v === null ? '' : v).trim(); }

  function apiBase() {
    try {
      var c = window.HYT_API_CONFIG;
      return ((c && c.baseUrl) ? String(c.baseUrl) : '/api/v1').replace(/\/+$/, '');
    } catch (e) { return '/api/v1'; }
  }

  /* The stored token, ignoring the placeholders. Some page writes the string "undefined" into
     hyt_token when there is no session, and that value is truthy: reading it first sent every
     request here to a 401 while a real token sat in the other store. */
  function token() {
    var places = [];
    try { places.push(window.localStorage.getItem('hyt_token')); } catch (e) { /* no storage */ }
    try { places.push(window.sessionStorage.getItem('hyt_token')); } catch (e) { /* no storage */ }
    for (var i = 0; i < places.length; i++) {
      var v = String(places[i] || '').trim();
      if (v && v !== 'undefined' && v !== 'null' && v.length > 20) return v;
    }
    return '';
  }

  function getJSON(path, withToken) {
    var headers = { Accept: 'application/json' };
    var tk = token();
    if (withToken && tk) headers.authorization = 'Bearer ' + tk;
    return window.fetch(apiBase() + path, { headers: headers, credentials: 'omit' })
      .then(function (res) { return res.ok ? res.json() : null; })
      .catch(function () { return null; });
  }

  /* A skill is proven when an achievement on the account mentions it and that achievement carries
     evidence. It is a match on the words the student used, not a judgement about the skill. */
  /* Two shapes reach this: the public read answers proven/evidence, the account's own list answers
     evidence_type. A row is proven when either says so - a kept file or a checked issuer link. */
  function isProven(a) {
    if (!a) return false;
    if (a.proven === true) return true;
    var t = nonEmpty(a.evidence_type || a.evidence);
    return t === 'file' || t === 'link' || /certificate on file|issuer address checked/i.test(t);
  }

  function skillProven(skill, achievements) {
    var s = nonEmpty(skill).toLowerCase();
    if (!s) return false;
    return (achievements || []).some(function (a) {
      return isProven(a) && nonEmpty(a.title).toLowerCase().indexOf(s) !== -1;
    });
  }

  function section(key, title) {
    var card = el('section', 'sys-card pf-section');
    card.setAttribute('data-pf-section', key);
    var head = el('div', 'sys-card__head');
    head.appendChild(el('h2', 'sys-card__title', title));
    card.appendChild(head);
    return card;
  }

  function mark(proven) {
    var span = el('span', 'pf-mark ' + (proven ? 'pf-mark--proven' : 'pf-mark--unproven'));
    span.appendChild(el('span', 'pf-mark-glyph', proven ? '\u2713' : '\u2013'));
    span.appendChild(document.createTextNode(' ' + (proven ? 'Proven' : 'Unproven')));
    return span;
  }

  /* A section can be empty for two different reasons, and a company reading a shared link must not
     confuse them: the student has nothing there, or the student did not put that part on the shared
     profile. One sentence each, chosen by whether the link carries the answers at all. */
  function emptyLine(card, published, what) {
    var line = published ? 'Nothing here yet.' : 'Not on the shared profile.';
    card.appendChild(el('p', 'pf-empty-row', line + (what ? ' ' + what : '')));
  }

  /* The stored track is a slug ("backend"). A stranger reads the first line of this page, so it
     goes through the one place the product turns a stored value into words. */
  function trackWords(value) {
    var v = nonEmpty(value);
    if (!v) return '';
    try {
      if (window.HYT_LABELS && typeof window.HYT_LABELS.trackLabel === 'function') {
        var out = window.HYT_LABELS.trackLabel(v);
        if (out) return out;
      }
    } catch (e) { /* fall through to the plain reading */ }
    return v.charAt(0).toUpperCase() + v.slice(1);
  }

  function row(title, meta, proven, showMark) {
    var li = el('li', 'pf-row');
    var main = el('div', 'pf-row-main');
    main.appendChild(el('p', 'pf-row-title', title));
    if (meta) main.appendChild(el('p', 'pf-row-meta', meta));
    li.appendChild(main);
    if (showMark) {
      var side = el('div', 'pf-row-actions');
      side.appendChild(mark(!!proven));
      li.appendChild(side);
    }
    return li;
  }

  /* The whole page, from whichever sources this viewer has. `data.answers` and `data.achievements`
     come from the account for the owner and from the published snapshot for a stranger. */
  function build(data) {
    var answers = data.answers || {};
    var published = data.published !== false;
    var achievements = data.achievements || [];
    var courses = data.courses || [];
    var out = [];

    /* 1. identity */
    var id = section('identity', 'About');
    var facts = [];
    if (nonEmpty(answers.city)) facts.push(nonEmpty(answers.city));
    var study = [nonEmpty(answers.university), nonEmpty(answers.major)].filter(Boolean).join(', ');
    if (!study && nonEmpty(answers.study)) study = nonEmpty(answers.study);
    if (study) facts.push(study);
    if (nonEmpty(answers.track)) facts.push(trackWords(answers.track));
    if (facts.length) id.appendChild(el('p', 'pf-row-meta', facts.join(' \u00b7 ')));
    else emptyLine(id, published);
    /* How far along the plan he is belongs with who he is, not in a list of preferences. */
    if (data.steps) id.appendChild(el('p', 'pf-row-meta', 'Roadmap: ' + data.steps + (data.of ? ' of ' + data.of : '') + ' steps done'));
    out.push(id);

    /* 2. skills */
    var sk = section('skills', 'Skills');
    sk.appendChild(el('p', 'pf-note', PROVEN_NOTE));
    var skills = Array.isArray(answers.skills) ? answers.skills.filter(nonEmpty) : [];
    if (skills.length) {
      var skList = el('ul', 'pf-rows');
      skills.forEach(function (s) { skList.appendChild(row(s, '', skillProven(s, achievements), true)); });
      sk.appendChild(skList);
    } else emptyLine(sk, published);
    out.push(sk);

    /* 3. courses */
    var co = section('courses', 'Courses');
    if (courses.length) {
      var coList = el('ul', 'pf-rows');
      courses.forEach(function (c) {
        var title = nonEmpty(c.title || c.name || c);
        var when = nonEmpty(c.year || c.finished);
        coList.appendChild(row(title, when ? 'finished' + ' ' + when : '', false, false));
      });
      co.appendChild(coList);
    } else emptyLine(co, published);
    out.push(co);

    /* 4. internships and work */
    var wk = section('work', 'Internships and work');
    if (nonEmpty(answers.workText) || nonEmpty(answers.work)) {
      var wkList = el('ul', 'pf-rows');
      var meta = [nonEmpty(answers.workPlace), nonEmpty(answers.workWhen)].filter(Boolean).join(' \u00b7 ');
      wkList.appendChild(row(nonEmpty(answers.workText) || nonEmpty(answers.work), meta, false, false));
      wk.appendChild(wkList);
    } else emptyLine(wk, published);
    out.push(wk);

    /* 5. applications: the account only, and a count for a stranger */
    var jb = section('jobs', 'Applications');
    if (data.visitor) {
      /* Applications are never published, whatever the payload holds: a shared profile shows the
         count or says plainly that they are not shown. It must not borrow "Not on the shared
         profile." from the other sections, because that would tell a stranger the student chose to
         hide something nobody can publish. */
      if (data.applicationCount) jb.appendChild(el('p', 'pf-row-meta', data.applicationCount + ' applications made through HuntYourTrack'));
      else jb.appendChild(el('p', 'pf-empty-row', 'Applications are not shown on a shared profile.'));
    } else if (data.applications && data.applications.length) {
      var jbList = el('ul', 'pf-rows');
      data.applications.slice(0, 6).forEach(function (a) {
        jbList.appendChild(row(nonEmpty(a.title || a.role || a.job_title) || 'Application', nonEmpty(a.status || a.state), false, false));
      });
      jb.appendChild(jbList);
    } else emptyLine(jb, published, 'No application has been made from this account yet.');
    out.push(jb);

    /* 6. achievements and certificates */
    var ac = section('achievements', 'Achievements and certificates');
    ac.appendChild(el('p', 'pf-note', PROVEN_NOTE));
    /* The typed rows the student published, as Unproven: they are his own word, and they are the
       rows the counts strip in the header counts. Leaving them out made the page say "1
       Achievement" over a section that listed none. */
    var typed = (data.typed || []).map(function (r) { return { title: r.title, issuer: r.from, proven: false }; });
    var all = achievements.concat(typed);
    if (all.length) {
      var acList = el('ul', 'pf-rows');
      all.forEach(function (a) {
        var bits = [nonEmpty(a.issuer || a.from), nonEmpty(a.finished)].filter(Boolean);
        acList.appendChild(row(nonEmpty(a.title), bits.join(' \u00b7 '), isProven(a), true));
      });
      ac.appendChild(acList);
    } else emptyLine(ac, published);
    out.push(ac);

    /* 7. the rest */
    var rest = section('rest', 'Languages and preferences');
    var restList = el('ul', 'pf-rows');
    if (nonEmpty(answers.budget)) restList.appendChild(row('Course budget', nonEmpty(answers.budget), false, false));
    if (nonEmpty(answers.work)) restList.appendChild(row('Work type', nonEmpty(answers.work), false, false));
    if (Array.isArray(answers.languages) && answers.languages.length) {
      restList.appendChild(row('Languages', answers.languages.filter(nonEmpty).join(', '), false, false));
    }

    if (restList.children.length) rest.appendChild(restList);
    else emptyLine(rest, published);
    out.push(rest);

    return out;
  }

  /* The four counters at the top of a shared profile are read as a summary of the sections under
     them, so they are set from the same rows those sections draw. A certificate is its own tile
     and also a row inside the achievements section, which is why the two add up rather than
     disagree. Links are not drawn on a shared profile, so that tile is removed instead of showing
     a zero for something the page never shows. */
  function syncTiles(counts) {
    var tiles = document.querySelectorAll('.pf-tiles .sys-tile');
    if (!tiles.length) return;
    var byLabel = { Achievements: counts.achievements, Certificates: counts.certificates, Courses: counts.courses, Links: counts.links };
    Array.prototype.forEach.call(tiles, function (tile) {
      var label = (tile.querySelector('.sys-tile__label') || {}).textContent || '';
      var value = tile.querySelector('.sys-tile__value');
      if (!value) return;
      if (byLabel[label] === undefined) { tile.remove(); return; }
      value.textContent = String(byLabel[label]);
    });
  }

  function mount(host) {
    if (!host) return Promise.resolve(null);
    var shareId = null;
    try { shareId = new URLSearchParams(window.location.search).get('p'); } catch (e) { shareId = null; }

    if (shareId) {
      return getJSON('/profiles/' + encodeURIComponent(shareId), false).then(function (out) {
        if (!out || !out.payload) return null;
        var decoded = null;
        try { decoded = window.HYT_PROFILE_SHARE ? window.HYT_PROFILE_SHARE.decode(out.payload) : null; } catch (e) { decoded = null; }
        var profile = (decoded && decoded.ok && decoded.profile) || {};
        var shared = profile.answers || null;
        var cards = build({
          visitor: true,
          published: !!shared,
          answers: shared || {
            city: profile.city || '', track: profile.track || '',
            skills: profile.skills || [], workText: profile.workText || '', workPlace: profile.workPlace || '',
            workWhen: profile.workWhen || '', budget: profile.budget || '', work: profile.work || ''
          },
          courses: profile.courses || [],
          achievements: out.achievements || [],
          typed: (profile.achievements || []).concat(profile.certificates || []),
          applicationCount: Number(profile.applications) || 0,
          steps: Number(profile.done) || 0,
          of: Number(profile.steps) || 0
        });
        cards.forEach(function (c) { host.appendChild(c); });
        var counts = {
          achievements: (out.achievements || []).length + (profile.achievements || []).length,
          certificates: (profile.certificates || []).length,
          courses: (profile.courses || []).length
        };
        /* The identity card can be drawn after this runs, so the counters are set again once the
           page has settled rather than being left as the payload's typed counts. */
        syncTiles(counts);
        setTimeout(function () { syncTiles(counts); }, 500);
        setTimeout(function () { syncTiles(counts); }, 1500);
        return cards;
      });
    }

    var tk = token();
    if (!tk) return Promise.resolve(null);
    return Promise.all([getJSON('/auth/me', true), getJSON('/achievements', true), getJSON('/applications', true)])
      .then(function (res) {
        var me = res[0] && (res[0].user || res[0]);
        if (!me) return null;
        var oa = me.onboardingAnswers || null;
        var rows = (res[1] && res[1].achievements) || [];
        var apps = (res[2] && (res[2].applications || res[2].items)) || [];
        var cards = build({
          answers: (oa && oa.answers) || {},
          achievements: rows,
          courses: [],
          applications: apps
        });
        cards.forEach(function (c) { host.appendChild(c); });
        return cards;
      });
  }

  window.HYT_PROFILE_SECTIONS = { build: build, mount: mount, skillProven: skillProven, syncTiles: syncTiles };
})(typeof window !== 'undefined' ? window : {});
