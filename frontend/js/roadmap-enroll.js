/* Enrolling in a track from the roadmap page.
 *
 * The home cards are about to trade their Enroll anchor for Show Courses, so the roadmap page
 * becomes the place a student enrols. It already knows which track it is showing (the picker,
 * ?track=, or the account's own plan), and the route that records an enrolment exists
 * (POST /api/v1/tracks/enroll, backend/routes/tracks.api.routes.js). This puts the one control
 * that uses it on the page, beside the picker, and says what happened in the reader's words.
 *
 * The states are the same four the card's handler keeps, because they are the four real answers:
 * a student enrols; another kind of account reads the server's sentence; a visitor with no session
 * is offered sign-in; an unreachable server says so instead of pretending it was a sign-in problem.
 */
(function (window, document) {
  'use strict';

  var BTN_ID = 'hyt-rm-enrol';
  var NOTE_ID = 'hyt-rm-enrol-note';

  function picker() { return document.getElementById('hyt-rm-track'); }

  function trackName(value) {
    if (window.HYT_LABELS && typeof window.HYT_LABELS.trackLabel === 'function') {
      return window.HYT_LABELS.trackLabel(value) || value;
    }
    return value;
  }

  function note(text) {
    var el = document.getElementById(NOTE_ID);
    if (!el) {
      var host = picker();
      if (!host) return;
      el = document.createElement('p');
      el.id = NOTE_ID;
      el.setAttribute('role', 'status');
      el.style.margin = '0.4rem 0 0';
      el.style.fontSize = '0.8rem';
      el.style.color = 'var(--color-muted-foreground)';
      (host.parentNode || host).appendChild(el);
    }
    state.note = text || '';
    el.textContent = text || '';
    if (!text && el.parentNode) el.parentNode.removeChild(el);
  }

  function busy(on) {
    var btn = document.getElementById(BTN_ID);
    if (!btn) return;
    if (on) { btn.setAttribute('aria-busy', 'true'); btn.style.pointerEvents = 'none'; btn.style.opacity = '0.65'; }
    else { btn.removeAttribute('aria-busy'); btn.style.pointerEvents = ''; btn.style.opacity = ''; }
  }

  function signIn() {
    var href = 'auth.html?error=login_required';
    if (window.HYT_AUTH_OVERLAY && typeof window.HYT_AUTH_OVERLAY.open === 'function') {
      window.HYT_AUTH_OVERLAY.open(href, document.getElementById(BTN_ID));
      return;
    }
    /* Every navigation on this site goes through window.HYT_NAV (js/api-config.js), which carries
       the API base the destination needs; tests/navigation-api-base.test.js fails the build for a
       bare location change. A page without the helper says so rather than dropping the base. */
    if (window.HYT_NAV && typeof window.HYT_NAV.go === 'function') { window.HYT_NAV.go(href); return; }
    note('This page could not be opened here. Reload the page and try again.');
  }

  function enroll() {
    var sel = picker();
    var api = window.HYT_API;
    var track = sel ? String(sel.value || '').trim() : '';
    if (!track) { note('Choose a track first.'); return; }
    if (!api || typeof api.me !== 'function' || typeof api.request !== 'function') {
      note('Enrolling needs the full version of the site. Nothing was saved.');
      return;
    }
    busy(true);
    note('Enrolling…');
    var ask = function () { return api.me(); };
    var first = (typeof api.reconcileSession === 'function')
      ? api.reconcileSession().catch(function () { return false; }).then(ask)
      : ask();
    first.catch(function (err) {
      if (err && err.status === 401) return null;
      throw err;
    }).then(function (user) {
      if (!user) { busy(false); note(''); signIn(); return null; }
      return api.request('/tracks/enroll', { method: 'POST', body: { track: track } }).then(function (answer) {
        busy(false);
        var saved = (answer && answer.track) || track;
        state.done = true;
        note(answer && answer.changed === false
          ? 'You are already on ' + trackName(saved) + '.'
          : 'Enrolled in ' + trackName(saved) + '. Your plan for this track is on this page.');
        var btn = document.getElementById(BTN_ID);
        if (btn) { btn.textContent = 'Enrolled \u2713'; btn.classList.remove('btn-primary'); btn.classList.add('btn-secondary'); }
        return null;
      });
    }).catch(function (err) {
      busy(false);
      var message = err && err.message ? String(err.message) : '';
      note(err && err.status === 0
        ? (message || 'The server could not be reached. Nothing was saved.')
        : (message || 'The track could not be saved. Nothing was recorded.'));
    });
  }

  function build() {
    var sel = picker();
    if (!sel || document.getElementById(BTN_ID)) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = BTN_ID;
    btn.className = 'btn ' + (state.done ? 'btn-secondary' : 'btn-primary') + ' btn-sm';
    btn.textContent = state.done ? 'Enrolled \u2713' : 'Enrol in this track';
    btn.style.marginLeft = '0.5rem';
    btn.addEventListener('click', enroll);
    (sel.parentNode || sel).appendChild(btn);
    if (state.note) note(state.note);
  }

  /* The canvas repaints its own surface when the picker changes, which takes an injected control
     with it. So the control is rebuilt whenever the page's markup changes, and the state it already
     reached is remembered here rather than in the DOM: a repaint must not make an enrolment look
     like it never happened. */
  var state = { note: '', done: false };

  function boot() {
    build();
    var tries = 0;
    var timer = setInterval(function () {
      tries += 1;
      build();
      if (tries > 40) clearInterval(timer);
    }, 250);
    if (window.MutationObserver) {
      var pending = false;
      new MutationObserver(function () {
        if (pending) return;
        pending = true;
        window.setTimeout(function () { pending = false; build(); }, 60);
      }).observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.HYT_ROADMAP_ENROLL = { enroll: enroll };
})(window, document);
