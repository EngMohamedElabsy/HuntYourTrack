/* What a course's skills are, and which of them the student has already earned.
 *
 * The skills are the catalogue's own: `skills` on the row, from the course_skills table, the same
 * vocabulary the skill map (frontend/data/skill-courses.json, skill -> best course) and the CV
 * index (frontend/data/cv-index.json, backend/cv/match.js) are built from. This module invents no
 * second list and no second spelling: it prints the row's skills, and asks the account one
 * question - which of them it has earned.
 *
 * "Earned" is a verified completion of a course that teaches that skill: the rows
 * completion_verifications holds, which GET /completions and the `course-verified` badge already
 * read, joined to the skills of the courses those rows name (GET /completions/skills). An
 * achievement row carries no skill, so it cannot answer this, and matching a free-text title to a
 * course to borrow its skills would be a third notion of what a student has. There is one notion
 * of a course's skills and one of a student's completions, and this joins them.
 *
 * Three states, and the block says which one it is drawing:
 *
 *   plain    no session, no API, or a read that has not answered. The chip the page always drew.
 *   earned   a verified completion on this account teaches this skill. Green, with a tick.
 *   pending  it does not. The same plain chip, marked, so the block reads as "not yet" rather
 *            than as a list with no opinion.
 *
 * A failed read is not an empty record. When the API does not answer, nothing is marked earned and
 * nothing is marked pending: the block stays the signed-out block instead of telling a student
 * they have earned nothing, which is a claim this page cannot support.
 */
(function (root) {
  'use strict';

  /* One spelling for a comparison, and only for a comparison: the page prints the catalogue's own
   * spelling. Case and runs of whitespace are the two ways the same skill arrives written twice. */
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
   * that is the answer rather than a failure: see frontend/js/api-config.js. */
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

  /* The payload -> the set of keys the page compares against. Exported so a test can hold the
   * reading of the answer without a browser, and so the one place that reads it is here. */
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

  /* One read. Answers { asked, set }: `asked` is false when the page has nobody to ask (no
   * session, no API) or when the read failed, and the block then draws no verdict at all. */
  function fetchEarned() {
    var base = apiBase();
    var token = sessionToken();
    if (!base || !token || typeof root.fetch !== 'function') {
      return Promise.resolve({ asked: false, set: {} });
    }
    return root.fetch(base + '/completions/skills', {
      headers: { Authorization: 'Bearer ' + token }
    }).then(function (res) {
      if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 'none'));
      return res.json();
    }).then(function (body) {
      return { asked: true, set: earnedSet(body) };
    }).catch(function () {
      return { asked: false, set: {} };
    });
  }

  /* The signed-out chip. It is the markup the page drew before this module existed, so a page with
   * no session renders the same block it always did, byte for byte, and the state is added on top
   * only when there is something to add. */
  function pill(name) {
    return '<span class="skill-pill" data-skill="' + escapeHtml(key(name)) + '">' + escapeHtml(name) + '</span>';
  }

  function tick() {
    return '<span class="hyt-skill-tick" aria-hidden="true">\u2713</span>';
  }

  function mark(el, earned) {
    if (!el) return;
    el.classList.remove('is-earned', 'is-pending');
    el.classList.add(earned ? 'is-earned' : 'is-pending');
    el.setAttribute('data-earned', earned ? 'true' : 'false');
    /* The tick is not the only carrier: a reader who cannot see a colour or a glyph is told the
       same thing in words, once, in the place the word belongs. */
    var said = el.querySelector('.hyt-skill-state');
    if (earned) {
      if (!el.querySelector('.hyt-skill-tick')) el.insertAdjacentHTML('afterbegin', tick());
      if (said) said.textContent = ' earned';
    } else {
      var existing = el.querySelector('.hyt-skill-tick');
      if (existing) existing.parentNode.removeChild(existing);
      if (said) said.textContent = ' not earned yet';
    }
  }

  /* Upgrade the pills a rendered block already holds. The markup is complete without this: the
   * block is drawn plain, and this marks the two states once the account has answered. */
  function annotate(scope, skills) {
    if (!scope || !skills || !skills.length) return Promise.resolve({ asked: false });
    var pills = scope.querySelectorAll('[data-skill]');
    if (!pills.length) return Promise.resolve({ asked: false });
    var group = scope.querySelector('[data-skills-group="skills"]');
    return fetchEarned().then(function (answer) {
      if (!answer.asked) {
        if (group) group.setAttribute('data-earned-state', 'signed-out');
        return { asked: false };
      }
      for (var i = 0; i < pills.length; i += 1) {
        var el = pills[i];
        var k = el.getAttribute('data-skill') || '';
        var earned = Object.prototype.hasOwnProperty.call(answer.set, k);
        el.insertAdjacentHTML('beforeend', '<span class="hyt-sr-only hyt-skill-state"></span>');
        mark(el, earned);
      }
      if (group) group.setAttribute('data-earned-state', 'signed-in');
      return { asked: true, set: answer.set };
    });
  }

  /* Whether the block draws the skills group.
   *
   * It is closed, and that is a finding rather than a default. Every skill word on a course row
   * today is this project's own keyword match: scripts/ingestion/reverse-api-ingestion.js
   * inferSkills() tests a fixed 26-word candidate list as substrings against the course's title and
   * description, and the 26 distinct skills in the catalogue are exactly those 26 words. The
   * provider connectors set no skills, and the Coursera endpoint this build reads returns no skills
   * key. So a pill under "Skills You Will Gain" is our inference, not the course's own statement,
   * and a green tick beside it would dress that inference as a fact about the provider and about the
   * student at the same time. A substring match is also wrong on its own terms: "excellent" reads
   * as Excel, "reaction" as React, "MySQL" as SQL.
   *
   * The path behind this switch is written and exercised: pill(), annotate() and the two states.
   * Opening the group is this one word, once the skills are something a source published -
   * scripts/enrichment/lib/extract.js already carries an extractor for a provider page's "Skills
   * you'll gain" list and has never been pointed at a page.
   */
  function skillsGroupOpen() {
    return false;
  }

  root.HYT_COURSE_SKILLS = {
    key: key,
    earnedSet: earnedSet,
    fetchEarned: fetchEarned,
    pill: pill,
    mark: mark,
    annotate: annotate,
    skillsGroupOpen: skillsGroupOpen
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.HYT_COURSE_SKILLS;
})(typeof window !== 'undefined' ? window : globalThis);
