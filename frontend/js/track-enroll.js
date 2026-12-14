/* Enrolling in a track from its card.
 *
 * WHAT WAS WRONG. The track cards on the home page carried a plain link to pages/auth.html
 * ("Enroll Track →"), and frontend/js/auth-overlay.js turns every click on a link to that page into
 * the sign-in card. So a student who was signed in pressed Enroll Track, was asked to sign in, and
 * nothing was recorded: there was no handler, nothing read the session, and no request left the
 * browser. The API layer was fixed first (#2362: take the token back from the session cookie, retry
 * once after a 401), and that fix could not touch this, because the button never called the API.
 *
 * WHAT THIS DOES. It takes the click before the sign-in card can, asks the server who is signed in,
 * and then:
 *
 *   - signed in as a student: POST /api/v1/tracks/enroll, then open that track's roadmap. The
 *     account keeps the track (student_profiles.career_track) and a plan row exists for it, so the
 *     dashboard and pages/roadmap.html both show what the press did.
 *   - signed in as another kind of account: the server's own sentence, in the card. Never the
 *     sign-in card, because they are signed in.
 *   - no session at all: the sign-in card, which is the honest answer for a visitor who has none,
 *     and it comes back to this page afterwards.
 *   - a server that cannot be reached: that sentence. Not "sign in".
 *
 * The link itself is left alone, so a middle click, "open in new tab", or a browser without this
 * script still goes where its href says.
 */
(function (window, document) {
  'use strict';

  var CARD = '.track-card';
  /* The four tracks the home page draws, by the i18n key of the card's own title. A card that
     carries data-track is read from that instead, so the markup can name its own track when the
     card lane gives it one; the map is the fallback that makes the four cards work today without
     touching their markup. */
  var TRACK_BY_TITLE_KEY = {
    track1Title: 'fullstack-web',
    track2Title: 'ai-deeplearning',
    track3Title: 'electrical-engineering',
    track4Title: 'fintech'
  };

  function inPages() {
    return /\/pages\/[^/]*$/.test(window.location.pathname);
  }

  function isSignInHref(href) {
    return /(^|\/)auth\.html(\?|$|#)/.test(String(href || ''));
  }

  function trackOf(card) {
    if (!card) return '';
    var named = String(card.getAttribute('data-track') || '').trim();
    if (named) return named;
    var title = card.querySelector('.track-title');
    if (title) {
      var key = title.getAttribute('data-i18n');
      if (key && TRACK_BY_TITLE_KEY[key]) return TRACK_BY_TITLE_KEY[key];
    }
    return '';
  }

  /* One line, in the card, under the row of actions: what happened, or why nothing did. It is a
     status region so a screen reader reads the answer to the press. */
  function note(card, text) {
    if (!card) return;
    /* Under the row of actions, not inside it: .track-footer is a space-between flex row, and a
       third child in it pushed the track's own label into a wrap. The line goes in the card face
       below the footer, full width, so the footer row keeps its two ends. */
    var footer = card.querySelector('.track-footer');
    var host = (footer && footer.parentNode) || card;
    var line = host.querySelector('.track-enroll-note');
    if (!line) {
      line = document.createElement('p');
      line.className = 'track-enroll-note';
      line.setAttribute('role', 'status');
      line.style.margin = '0.5rem 0 0';
      line.style.fontSize = '0.78rem';
      line.style.lineHeight = '1.3';
      line.style.color = 'var(--color-muted-foreground)';
      line.style.maxWidth = '34ch';
      host.appendChild(line);
    }
    line.textContent = text || '';
    if (!text) line.remove();
  }

  function busy(link, on) {
    if (!link) return;
    if (on) {
      link.setAttribute('aria-busy', 'true');
      link.style.pointerEvents = 'none';
      link.style.opacity = '0.65';
    } else {
      link.removeAttribute('aria-busy');
      link.style.pointerEvents = '';
      link.style.opacity = '';
    }
  }

  /* Every navigation on this site goes through window.HYT_NAV (js/api-config.js), which carries the
     API base the destination needs; tests/navigation-api-base.test.js fails the build for a bare
     location change. A page without the helper says so rather than dropping the base silently. */
  function go(target, card) {
    if (window.HYT_NAV && typeof window.HYT_NAV.go === 'function') {
      window.HYT_NAV.go(target);
      return;
    }
    note(card, 'This page could not be opened here. Reload the page and try again.');
  }

  function openSignIn(link, card) {
    var href = (inPages() ? '' : 'pages/') + 'auth.html?error=login_required';
    if (window.HYT_AUTH_OVERLAY && typeof window.HYT_AUTH_OVERLAY.open === 'function') {
      window.HYT_AUTH_OVERLAY.open(href, link);
      return;
    }
    go(href, card);
  }

  function goRoadmap(track, card) {
    go((inPages() ? '' : 'pages/') + 'roadmap.html?track=' + encodeURIComponent(track), card);
  }

  /* Who this browser is, asked of the server. reconcileSession first, because the page gate serves
     documents on the session cookie and the copy of the token in storage can be missing or stale -
     the state that made a signed-in student read "sign in" everywhere before #2362. */
  function currentUser(api) {
    var ask = function () { return api.me(); };
    var first = (typeof api.reconcileSession === 'function')
      ? api.reconcileSession().catch(function () { return false; }).then(ask)
      : ask();
    return first.catch(function (err) {
      if (err && err.status === 401) return null;      /* no session: the sign-in card is right */
      throw err;                                       /* unreachable server, timeout: a real error */
    });
  }

  function enroll(link, card, track) {
    var api = window.HYT_API;
    if (!api || typeof api.me !== 'function' || typeof api.request !== 'function') {
      note(card, 'Enrolling needs the full version of the site. Nothing was saved.');
      return;
    }
    busy(link, true);
    note(card, 'Enrolling…');
    currentUser(api).then(function (user) {
      if (!user) {
        busy(link, false);
        note(card, '');
        openSignIn(link, card);
        return null;
      }
      return api.request('/tracks/enroll', { method: 'POST', body: { track: track } }).then(function (answer) {
        var saved = (answer && answer.track) || track;
        note(card, answer && answer.changed === false
          ? 'You are on this track. Opening its roadmap\u2026'
          : 'Enrolled. Opening your roadmap for this track\u2026');
        goRoadmap(saved, card);
        return null;
      });
    }).catch(function (err) {
      busy(link, false);
      var message = err && err.message ? String(err.message) : '';
      if (err && err.status === 0) {
        note(card, message || 'The server could not be reached. Nothing was saved.');
        return;
      }
      note(card, message || 'The track could not be saved. Nothing was recorded.');
    });
  }

  /* Capture phase: this runs before the sign-in card's own click listener on document, which
     checks event.defaultPrevented and leaves a handled click alone. */
  document.addEventListener('click', function (event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey
      || event.shiftKey || event.altKey) return;
    var link = event.target && event.target.closest ? event.target.closest('a[href]') : null;
    if (!link || (link.target && link.target !== '_self')) return;
    var card = link.closest(CARD);
    if (!card || !isSignInHref(link.getAttribute('href'))) return;
    var track = trackOf(card);
    /* A card whose track this file cannot name is left exactly as it was: the link still opens
       the sign-in card, which is wrong for a signed-in student but is not made worse here. */
    if (!track) return;
    event.preventDefault();
    event.stopPropagation();
    enroll(link, card, track);
  }, true);

  window.HYT_TRACK_ENROLL = { trackOf: trackOf, enroll: enroll };
})(window, document);
