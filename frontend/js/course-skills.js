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
 * WHERE THE SKILLS COME FROM. Two fields on a course row mean two different things, and this file
 * reads only the one it can source. `skills` is this project's own keyword match over the title and
 * description (scripts/ingestion/lib/skill-match.js, a fixed 26-word candidate list) and is never
 * drawn here. `providerSkills` is the list the provider published on the course's own page, read
 * there by the page reader and written onto the row with the page it came from and the day it was
 * read (scripts/enrichment/apply-provider-skills.js). A row that carries no provider list draws no
 * skills group at all, because a course page that shows our guess as the course's skills is the one
 * thing this section must not do. A posting's skills are the board's own and are drawn whatever the
 * course row holds.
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

  /* The provider's own list, and nothing else: what the page may draw as the course's skills.
   *
   * A row carries it only when a page read found a list on the provider's page for that course. The
   * list is stored as published - no folding, no trimming to a vocabulary - because the provider's
   * words are the fact, and a row with none stays empty rather than borrowing the inferred `skills`
   * field next to it. */
  function providerSkills(row) {
    var list = row && Array.isArray(row.providerSkills) ? row.providerSkills : [];
    var out = [];
    var seen = {};
    for (var i = 0; i < list.length; i += 1) {
      var name = typeof list[i] === 'string' ? list[i].replace(/\s+/g, ' ').trim() : '';
      if (!name) continue;
      var k = key(name);
      if (seen[k]) continue;
      seen[k] = true;
      out.push(name);
    }
    return out;
  }

  /* The row's keyword list: the words this site matched out of the course's own description
   * (scripts/ingestion/lib/skill-match.js). Not the provider's, and never drawn as if it were - it
   * is drawn with the sentence that says where it came from. */
  function matchedSkills(row) {
    var list = row && Array.isArray(row.skills) ? row.skills : [];
    var out = [];
    var seen = {};
    for (var i = 0; i < list.length; i += 1) {
      var name = typeof list[i] === 'string' ? list[i].replace(/\s+/g, ' ').trim() : '';
      if (!name) continue;
      var k = key(name);
      if (seen[k]) continue;
      seen[k] = true;
      out.push(name);
    }
    return out;
  }

  /* WHAT THE PAGE DRAWS, AND WHAT IT SAYS ABOUT IT - one answer, so the card and the course page
   * cannot describe the same words two ways.
   *
   *   source 'provider' - the list the provider published on its own course page, read there and
   *                       dated on the row (`providerSkillsFrom`);
   *   source 'matched'  - the list this site matched out of the course's description, drawn with a
   *                       sentence that says so and says the provider published none;
   *   source 'none'     - nothing to draw, and no sentence either.
   *
   * The provider's list wins where both exist: a published list is the fact, and our match beside it
   * would be a second, weaker answer to the same question. */
  function listedSkills(row) {
    var provider = providerSkills(row);
    if (provider.length) return { skills: provider, source: 'provider' };
    var matched = matchedSkills(row);
    if (matched.length) return { skills: matched, source: 'matched' };
    return { skills: [], source: 'none' };
  }

  /* Whether the skills pills are drawn at all, and the answer is per course: open where the row
   * carries a provider list or the words this site matched from its description. A call with no row
   * (a caller that has nothing to show yet) is closed, which is the safe answer rather than the
   * generous one. */
  function skillsGroupOpen(row) {
    return listedSkills(row).skills.length > 0;
  }

  /* Where the skill words came from, in one sentence, drawn with the pills and never without them.
   *
   * It names the provider and the day the page was read, because both are on the row
   * (`providerSkillsFrom`) and a reader who wants to check the list should be able to tell that it
   * was read rather than invented. The page itself is drawn beside this sentence by
   * provenanceSource(), below: the day says when, the link says where, and one without the other
   * cannot be checked. It names no provider brand: the name is already on the page, and a sentence
   * that varied per row would be a second thing to get wrong. It lives here rather than in the page
   * because the card back draws the same pills from this file, and two surfaces that describe the
   * same words two ways are two products. */
  /* The day a page was read, in the words this product prints dates in: "13 Dec 2026", the same
   * shape as an internships card's "Apply by: 1 Mar 2027". js/labels.js owns that shape and loads
   * before this file on the page; the require is for the tests, which load this module on its own,
   * and a surface with neither prints the stored day rather than nothing.
   *
   * The date-only part of the stamp is what is passed, not the stamp: the reader recorded the day it
   * read the page, and formatting a full timestamp in the browser's own zone would print one day in
   * Cairo and another in London for the same row. */
  function dayWords(readAt) {
    var day = String(readAt || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return '';
    var labels = root.HYT_LABELS;
    if (!labels && typeof module !== 'undefined' && module.exports) {
      try { labels = require('./labels.js'); } catch (e) { labels = null; }
    }
    if (labels && typeof labels.date === 'function') return labels.date(day) || day;
    return day;
  }

  function provenance(row) {
    var listed = listedSkills(row);
    if (listed.source === 'provider') {
      var from = row && row.providerSkillsFrom;
      var day = from ? dayWords(from.readAt) : '';
      return day
        ? 'The skills the provider lists on its own course page, read ' + day + '.'
        : 'The skills the provider lists on its own course page.';
    }
    if (listed.source === 'matched') {
      return 'Matched from this course\'s own description; the provider published no skills list.';
    }
    return '';
  }

  /* The page the list was read from, as a link, drawn beside that sentence and never without it.
   *
   * The row carries where (`providerSkillsFrom.url`) as well as when, and a citation that prints the
   * day but not the page asks the reader to trust a source they cannot open. It is an anchor rather
   * than part of the sentence because a URL is not a sentence: the sentence is asserted under 160
   * characters by tests/course-skills-provenance.test.js, and the page is a second fact, so each is
   * drawn as what it is. Only a provider list gets one - our own match came from this course's
   * description and has no other page to point at. */
  function provenanceSource(row) {
    var listed = listedSkills(row);
    if (listed.source !== 'provider') return '';
    var from = row && row.providerSkillsFrom;
    var url = from && typeof from.url === 'string' ? from.url.trim() : '';
    if (!/^https?:\/\//i.test(url)) return '';
    return ' <a class="hyt-skill-source-link" href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">'
      + escapeHtml(url) + '</a>';
  }

  root.HYT_COURSE_SKILLS = {
    key: key,
    earnedSet: earnedSet,
    fetchEarned: fetchEarned,
    pill: pill,
    providerSkills: providerSkills,
    matchedSkills: matchedSkills,
    listedSkills: listedSkills,
    trackPill: trackPill,
    mark: mark,
    annotate: annotate,
    skillsGroupOpen: skillsGroupOpen,
    provenance: provenance,
    provenanceSource: provenanceSource
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.HYT_COURSE_SKILLS;
})(typeof window !== 'undefined' ? window : globalThis);
