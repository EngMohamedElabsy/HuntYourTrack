/* HuntYourTrack · the roadmap's Done surface
 *
 * The third way the roadmap is split. Plan draws the path, Connections draws what joins
 * what, and this is the part that is not a plan any more: the boxes the student marked
 * done, with the day they said so and whatever they attached to it.
 *
 * Two rules:
 *   1. Nothing here is a claim the site makes. A row says "you marked this done" and shows
 *      the date the student's own record carries. The site has not checked it, and the note
 *      at the foot of the list says so. The certificate check on the dashboard is the place
 *      that records evidence; this surface links to what the student attached and no more.
 *   2. It reads the plan through window.HYT_ROADMAP and draws nothing of its own. There is
 *      one rule for what "done" means, in roadmap-graph.js, and this file asks it.
 */
(function () {
  'use strict';

  var HOST_ID = 'hyt-done-body';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
    });
  }

  /* A student can paste anything into a link field, and an href is not a place to trust it:
     only http(s) is drawn as a link. Anything else is shown as text with no href. */
  function safeUrl(value) {
    var url = String(value || '').trim();
    if (!url) return '';
    if (!/^https?:\/\//i.test(url)) return '';
    return url.slice(0, 500);
  }

  var TICK = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

  /**
   * One row of the Done panel.
   * @param {DoneRow} r the row, from window.HYT_ROADMAP.doneList
   * @returns {string} the row's markup
   */
  function rowHtml(r) {
    var meta = [];
    if (r.record) {
      meta.push('from your achievements');
      if (r.provider) meta.push(r.provider);
      if (r.at) meta.push('finished ' + r.at);
    } else {
      if (r.layerName) meta.push('Layer ' + r.layer + ' \u00b7 ' + r.layerName);
      else if (r.own) meta.push('Your own box');
      else if (r.step) meta.push('A step in the authored path');
      if (r.provider) meta.push(r.provider);
      meta.push('marked ' + r.at);
    }
    var proof = safeUrl(r.proof);
    /* An achievement says what put it here, in the same words the box on the canvas uses:
       checked at the issuer, or a certificate only on file. A plan box the student marked done
       has no such claim and says nothing extra. */
    var evidence = '';
    if (r.record) {
      evidence = r.proofKind === 'checked'
        ? 'Done \u00b7 checked at the issuer'
        : 'Done \u00b7 certificate on file, not checked';
    }
    return '<li class="hyt-done-row' + (r.record ? ' is-record' : '') + '">' +
      '<span class="hyt-done-mark" aria-hidden="true">' + TICK + '</span>' +
      '<div class="hyt-done-row-body">' +
        '<h3 class="hyt-done-row-title">' + esc(r.title) +
          (r.record ? '<span class="hyt-done-badge">Achievement</span>' : '') + '</h3>' +
        '<p class="hyt-done-meta">' + esc(meta.join(' \u00b7 ')) + '</p>' +
        (r.text ? '<p class="hyt-done-text">' + esc(r.text) + '</p>' : '') +
        (evidence ? '<p class="hyt-done-evidence" data-proof="' + esc(r.proofKind || 'attached') + '">' + esc(evidence) + '</p>' : '') +
        (proof ? '<a class="hyt-done-proof" href="' + esc(proof) + '" target="_blank" rel="noopener noreferrer">What proves it <span aria-hidden="true">&#8599;</span></a>' : '') +
      '</div>' +
      (r.record ? '' : '<button type="button" class="hyt-done-reopen" data-reopen="' + esc(r.id) + '">Reopen</button>') +
      '</li>';
  }

  function render() {
    var host = document.getElementById(HOST_ID);
    if (!host) return;
    var api = window.HYT_ROADMAP;
    if (!api || typeof api.doneList !== 'function') return;
    var list = api.doneList() || [];
    var family = typeof api.family === 'function' ? api.family() : '';
    var marked = list.filter(function (r) { return !r.record; }).length;
    var records = list.filter(function (r) { return !!r.record; }).length;
    var withProof = list.filter(function (r) { return !r.record && !!safeUrl(r.proof); }).length;

    var parts = [];
    if (marked) parts.push(marked + (marked === 1 ? ' box you marked done' : ' boxes you marked done') +
      (withProof ? ', ' + withProof + ' with a link you added' : ''));
    if (records) parts.push(records + (records === 1 ? ' record from your achievements' : ' records from your achievements'));
    var lede = parts.length ? parts.join(', and ') + '.' : 'Nothing marked done yet.';

    var html = '<header class="hyt-done-head">' +
      '<div>' +
        '<h2 class="hyt-done-title">Done</h2>' +
        '<p class="hyt-done-lede">' + esc(lede) + '</p>' +
        (family ? '<p class="hyt-done-family">' + esc(family) + '</p>' : '') +
      '</div>' +
      '</header>';

    if (!list.length) {
      html += '<div class="hyt-done-empty">' +
        '<p class="hyt-done-empty-title">Done is where the plan stops being a plan.</p>' +
        '<p>Mark a box done on the plan, with the tick on any card, and it moves here with the day you finished it. A box with a link on it, a certificate or a repository, is shown as an achievement.</p>' +
        '<button type="button" class="btn btn-outline btn-sm" data-done-goto-plan>Back to the plan</button>' +
        '</div>';
    } else {
      html += '<ol class="hyt-done-list">' + list.map(rowHtml).join('') + '</ol>' +
        '<p class="hyt-done-note">A box you marked done is your own record: HuntYourTrack has not checked it, and the certificate check on your dashboard is where the site records evidence you submit. ' +
        'An achievement is a record from your achievements section, and each one says whether the issuer address was checked or the certificate is only on file.</p>';
    }

    host.innerHTML = html;

    Array.prototype.forEach.call(host.querySelectorAll('[data-reopen]'), function (b) {
      b.addEventListener('click', function () {
        if (window.HYT_ROADMAP && typeof window.HYT_ROADMAP.toggleDone === 'function') {
          window.HYT_ROADMAP.toggleDone(b.getAttribute('data-reopen'));
        }
      });
    });
    var back = host.querySelector('[data-done-goto-plan]');
    if (back) back.addEventListener('click', function () {
      if (window.HYT_ROADMAP_SURFACE) window.HYT_ROADMAP_SURFACE.showTab('plan');
      var graph = document.getElementById('hyt-graph');
      if (graph) { try { graph.scrollIntoView({ block: 'center' }); } catch (e) { /* no smooth scroll */ } }
    });
  }

  window.HYT_ROADMAP_DONE = { render: render };

  document.addEventListener('hyt:roadmap-tab', function (ev) {
    if (ev && ev.detail && ev.detail.tab === 'done') render();
  });
  document.addEventListener('hyt:roadmap-change', function () {
    /* the panel is rendered when it is on screen, and re-read whenever the plan changes */
    var panel = document.getElementById('hyt-done-panel');
    if (!panel || panel.hidden) return;
    render();
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
  else render();
})();
