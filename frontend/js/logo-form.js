/* One logo form per context. Inside content: the mark alone, derived from whatever single file
   the provider has (mark, lockup, or nothing -> monogram in our own type). Never a grey box. */
(function () {
  'use strict';
  var SEEN = 'data-logo-form';
  var CROPS = null;
  function loadCrops() {
    if (CROPS) return Promise.resolve(CROPS);
    // resolve from the page's own depth so the first request is the right one
    var base = /\/pages\//.test(location.pathname) ? '../' : '';
    var urls = [base + 'assets/logos/crop-map.json'];
    return urls.reduce(function (chain, u) {
      return chain.then(function (done) {
        if (done) return done;
        return fetch(u).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
      });
    }, Promise.resolve(null)).then(function (m) { CROPS = m || {}; return CROPS; });
  }
  function fileOf(src) { try { return decodeURIComponent(src.split('/assets/logos/')[1] || ''); } catch (e) { return ''; } }

  function monogram(img) {
    var host = img.parentElement;
    if (!host || host.querySelector('.hyt-monogram')) return;
    img.style.display = 'none';
    var words = String(img.alt || '?').trim().split(/\s+/);
    var initials = (words[0] || '?').charAt(0) + (words.length > 1 ? words[1].charAt(0) : '');
    var tile = document.createElement('span');
    tile.className = 'hyt-monogram';
    tile.textContent = initials.toUpperCase();
    host.appendChild(tile);
    host.setAttribute(SEEN, 'monogram');
  }

  function classify(img) {
    if (!img || img.tagName !== 'IMG') return;
    if (!img.closest('.hyt-logo-box, .opp-brand-logo, .hyt-card-mark, .hyt-prov-mark, .hyt-prov-hero-mark') && !img.classList.contains('hyt-prov-logo')) return;
    if (img.getAttribute(SEEN)) return;
    if (!img.complete) return;
    if (!img.naturalWidth || !img.naturalHeight) { img.setAttribute(SEEN, 'monogram'); monogram(img); return; }
    var ratio = img.naturalWidth / img.naturalHeight;
    if (ratio >= 1.7) {
      img.setAttribute(SEEN, 'wide'); img.classList.add('is-as-is');
      var host = img.parentElement;
      // A mark that belongs to another organization than the name printed beside it (a course
      // card drawing the platform's wordmark for an institution that has none) keeps that
      // name: it is widened so the wordmark is legible, but it never claims to spell the line.
      var foreign = !!(host && host.getAttribute('data-mark-owner') === 'other');
      if (!foreign) img.classList.add('is-wide-img');
      if (host && !img.classList.contains('hyt-prov-logo')) {
        var h = parseFloat(getComputedStyle(host).height) || 24;
        if (!foreign) host.classList.add('is-wide');
        host.style.width = Math.min(112, Math.round(h * ratio)) + 'px';
      }
    }
    else { img.classList.add('is-mark'); img.classList.add('is-as-is'); img.setAttribute(SEEN, 'mark'); }
  }

  function sweep(scope) {
    (scope || document).querySelectorAll('img').forEach(classify);
  }

  document.addEventListener('load', function (e) { classify(e.target); }, true);
  document.addEventListener('error', function (e) { classify(e.target); }, true);
  document.addEventListener('DOMContentLoaded', function () { loadCrops().then(function () { sweep(document); }); setTimeout(function () { sweep(document); }, 800); setTimeout(function () { sweep(document); }, 2500); });
  window.HYT_LOGO_FORM = { sweep: sweep, classify: classify };
})();
