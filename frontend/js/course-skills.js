/* The pill vocabulary: what a track is, what a skill is, and what a skill the student has earned.
 *
 * ONE RULE, TWO SURFACES. The course detail page's block and the card back both draw these three
 * pills from here, and the colour for each lives in one stylesheet rule reading one token
 * (frontend/css/screens.css .hyt-pill--track / --skill / --earned, over --role-track, --role-chip
 * and --role-earned in system.css). Two surfaces that decide for themselves what green means are
 * two products; this file exists so they cannot.
 *
 * WHERE THE COLOURS COME FROM. Those three tokens are the fixed role colours: declared four ways
 * in system.css so they win over a palette block, and measured per palette in both themes. The
 * matrix is in the patch note; the short version is that --role-track (violet) is the third colour
 * because it is the only one left that is not the skills' blue, not the completed green, and not a
 * status red or amber. The completed green takes the dark step on a light surface and the light
 * step on a dark one, because 2.96:1 for a green on the base light theme is the one cell that
 * matters most: "you earned this" is the thing on the page that must not be hard to read.
 *
 * WHERE THE SKILLS COME FROM. Every skill word on a course row today is this project's own keyword
 * match over the title and description (scripts/ingestion/reverse-api-ingestion.js inferSkills, a
 * fixed 26-word list matched as substrings), not something a provider published. So the skills
 * pills stay closed behind skillsGroupOpen() until a source publishes them; the path behind it is
 * built and tested, and opening it is one word. A posting's skills are the board's own and are
 * drawn whatever that switch says.
 *
 * WHERE "EARNED" COMES FROM. A verified completion of a course that teaches the skill: the rows
 * completion_verifications holds, which GET /completions and the `course-verified` badge already
 * read, joined to the catalogue's skills by GET /completions/skills. An achievement row carries no
 * skill, so it cannot answer this, and matching a free-text title to a course to borrow its skills
 * would be a third notion of what a student has.
 */
(function (root) {
  'use strict';

  /* One spelling for a comparison, and only for a comparison: the page prints the catalogue's own
   * spelling. Case and runs of whitespace are the two ways one skill arrives written twice. */
  function key(name) {
    return String(name === undefined || name === null ? '' : name)
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function escapeHtml(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* Where the API is, when this page has one. A page served from the shipped files has none, and
   * that is an answer rather than a failure: see frontend/js/api-config.js. */
  function apiBase() {
    var cfg = root.HYT_API_CONFIG;
    if (!cfg || !cfg.useServer) return '';
    return String(cfg.baseUrl || '').replace(/\/+$/, '');
  }

  function sessionToken() {
    try {
      return root.sessionStorage.getItem('hyt_token') || root.localStorage.getItem('hyt_token') || '';
    } catch (e) {
      return '';
    }
  }

  /* The payload -> the set of keys a pill is compared against. */
  function earnedSet(body) {
    var list = body && Array.isArray(body.skills) ? body.skills : [];
    var set = {};
    for (var i = 0; i < list.length; i += 1) {
      var name = typeof list[i] === 'string' ? list[i] : (list[i] && list[i].skill);
      var k = key(name);
      if (k) set[k] = true;
    }
    return set;
  }

  /* One read per page per account, however many cards are on it: a grid of twenty cards asks once,
   * and a card redrawn by a filter asks nothing. Keyed by the account so a page that signs a
   * different person in does not keep the first person's answer. A failed read is not an empty
   * record - `asked` is false and the pills then carry no verdict at all - and it is not cached
   * either, so the next card can try again. */
  var cache = { key: '', promise: null };
  function fetchEarned() {
    var base = apiBase();
    var token = sessionToken();
    if (!base || !token || typeof root.fetch !== 'function') {
      return Promise.resolve({ asked: false, set: {} });
    }
    var cacheKey = base + '|' + token;
    if (cache.key === cacheKey && cache.promise) return cache.promise;
    cache.key = cacheKey;
    cache.promise = root.fetch(base + '/completions/skills', {
      headers: { Authorization: 'Bearer ' + token }
    }).then(function (res) {
      if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 'none'));
      return res.json();
    }).then(function (body) {
      return { asked: true, set: earnedSet(body) };
    }).catch(function () {
      cache.key = '';
      cache.promise = null;
      return { asked: false, set: {} };
    });
    return cache.promise;
  }

  function tick() {
    return '<span class="hyt-skill-tick" aria-hidden="true">\u2713</span>';
  }

  /* A skill pill. `state` is 'skill' (blue, the plain pill), 'earned' (green with the tick) or
   * 'pending' (blue, marked so the block reads as "not yet"). Without a state it is the plain pill
   * a signed-out reader sees, which is what the page drew before any of this existed. */
  function pill(name, state) {
    var classes = 'skill-pill hyt-pill--skill';
    var inside = escapeHtml(name);
    var attrs = 'data-skill="' + escapeHtml(key(name)) + '"';
    if (state === 'earned') {
      classes = 'skill-pill hyt-pill--earned';
      inside = tick() + escapeHtml(name);
      attrs += ' data-earned="true"';
    } else if (state === 'pending') {
      attrs += ' data-earned="false"';
    }
    return '<span class="' + classes + '" ' + attrs + '>' + inside + '</span>';
  }

  /* The track pill: the course's own track, in the role colour that means "category". It is an
   * anchor on the detail page, where a track opens the catalogue filtered to it, and a plain pill
   * on a card, where the whole card is the link. */
  function trackPill(track) {
    if (!track || !track.label) return '';
    var body = escapeHtml(track.label);
    if (track.href) {
      return '<a href="' + escapeHtml(track.href) + '" class="opp-filter-chip hyt-pill--track"'
        + ' style="text-decoration:none;" aria-label="See every course on the ' + escapeHtml(track.label) + ' track">'
        + body + '</a>';
    }
    return '<span class="hyt-pill--track">' + body + '</span>';
  }

  function mark(el, earned) {
    if (!el) return;
    el.classList.remove('hyt-pill--skill', 'hyt-pill--earned');
    el.classList.add(earned ? 'hyt-pill--earned' : 'hyt-pill--skill');
    el.setAttribute('data-earned', earned ? 'true' : 'false');
    /* The tick is not the only carrier: a reader who cannot see a colour or a glyph is told the
       same thing in words, once, where the word belongs. */
    var said = el.querySelector('.hyt-skill-state');
    if (earned) {
      if (!el.querySelector('.hyt-skill-tick')) el.insertAdjacentHTML('afterbegin', tick());
      if (said) said.textContent = ' earned';
    } else {
      var existing = el.querySelector('.hyt-skill-tick');
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      if (said) said.textContent = ' not earned yet';
    }
  }

  /* Upgrade the pills a rendered block already holds. The markup is complete without this: every
   * pill is drawn plain, and this marks the two states once the account has answered. */
  function annotate(scope) {
    if (!scope || typeof scope.querySelectorAll !== 'function') return Promise.resolve({ asked: false });
    var pills = scope.querySelectorAll('[data-skill]');
    if (!pills.length) return Promise.resolve({ asked: false });
    /* the scope may BE the group (a card hands its own pill row), so it is checked first:
       querySelector searches descendants and would miss the element it was given */
    var group = (scope.matches && scope.matches('.hyt-back-fact--pills')) ? scope
      : (scope.querySelector('[data-skills-group="skills"]') || scope.querySelector('.hyt-back-fact--pills'));
    return fetchEarned().then(function (answer) {
      if (!answer.asked) {
        if (group) group.setAttribute('data-earned-state', 'signed-out');
        return { asked: false };
      }
      for (var i = 0; i < pills.length; i += 1) {
        var el = pills[i];
        var k = el.getAttribute('data-skill') || '';
        if (!el.querySelector('.hyt-skill-state')) {
          el.insertAdjacentHTML('beforeend', '<span class="hyt-sr-only hyt-skill-state"></span>');
        }
        mark(el, Object.prototype.hasOwnProperty.call(answer.set, k));
      }
      if (group) group.setAttribute('data-earned-state', 'signed-in');
      return { asked: true, set: answer.set };
    });
  }

  /* Whether the skills pills are drawn at all. Closed, and that is a finding: see the header. */
  function skillsGroupOpen() {
    return false;
  }

  /* Where the skill words came from, in one sentence, for the day the group above opens.
   *
   * No shipped row records a source for its skills: the field is this project's own keyword match
   * over the title and description (scripts/enrichment/recompute-course-skills.js), and not one of
   * the 1,633 rows that carry it carries the provider's own list, because the connectors set none.
   * So a page cannot tell an inferred tag from a published one - there is nothing on the row to
   * tell it by - and the sentence around the list is what carries the fact.
   *
   * It says what this site did and what the provider did not do, and it names no provider: the
   * name is already on the page, and a sentence that varied per row would be a second thing to get
   * wrong. It lives here rather than in the page because the card back draws the same pills from
   * this file, and two surfaces that describe the same words two ways are two products. */
  function provenance() {
    return 'This site matched these from the course\'s own title and description; the provider published no skills list.';
  }

  root.HYT_COURSE_SKILLS = {
    key: key,
    earnedSet: earnedSet,
    fetchEarned: fetchEarned,
    pill: pill,
    trackPill: trackPill,
    mark: mark,
    annotate: annotate,
    skillsGroupOpen: skillsGroupOpen,
    provenance: provenance
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.HYT_COURSE_SKILLS;
})(typeof window !== 'undefined' ? window : globalThis);
