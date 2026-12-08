/* The home strip reads one small ordered file, built from the catalogue: providers that
   actually have courses, ranked so the recognisable names lead and the biggest real
   catalogues fill the row. Nothing is joined at runtime and no mark is invented. */
(function () {
  'use strict';
  var host = document.querySelector('.hyt-provider-strip');
  if (!host) return;
  var SHOW = 18;

  function mark(p) {
    var name = String(p.name || p.slug || '').replace(/"/g, '&quot;');
    return '<a class="hyt-provider-mark" href="pages/provider.html?slug=' + encodeURIComponent(p.slug) + '" title="' + name + '">' +
      '<img src="assets/logos/' + p.file + '" alt="' + name + '" decoding="async" loading="lazy"></a>';
  }

  function fill(marquee, entries) {
    var track = entries.map(mark).join('');
    marquee.innerHTML = '<div class="hyt-provider-strip-track">' + track + '</div>' +
                        '<div class="hyt-provider-strip-track" aria-hidden="true">' + track + '</div>';
    // a mark that cannot load is a broken box beside real wordmarks, so it leaves the row
    Array.prototype.forEach.call(marquee.querySelectorAll('.hyt-provider-mark img'), function (img) {
      var drop = function () {
        var a = img.closest ? img.closest('.hyt-provider-mark') : null;
        if (a) a.remove();
      };
      img.addEventListener('error', drop);
      if (img.complete && img.naturalWidth === 0) drop();   // failed before the listener existed
    });
  }

  fetch('data/provider-logo-order.json').then(function (r) { return r.json(); }).then(function (data) {
    var list = (data && data.providers) || [];
    if (list.length < 4) return;
    var entries = list.slice(0, SHOW);
    host.innerHTML = '<p class="hyt-provider-strip-label">Providers in the catalogue</p>' +
      '<div class="hyt-provider-marquee hyt-provider-marquee--a"></div>' +
      '<div class="hyt-provider-marquee hyt-provider-marquee--b"></div>';
    var half = Math.ceil(entries.length / 2);
    fill(host.querySelector('.hyt-provider-marquee--a'), entries.slice(0, half));
    fill(host.querySelector('.hyt-provider-marquee--b'), entries.slice(half));
  }).catch(function () {});

  /* the strip costs nothing while the tab is hidden: the marquee pauses with the page */
  document.addEventListener('visibilitychange', function () {
    document.documentElement.classList.toggle('hyt-strip-paused', document.hidden);
  });
})();
