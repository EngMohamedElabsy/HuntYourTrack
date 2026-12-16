/* The appearance disclosures.
 *
 * Appearance is one card with every control in it, which on the employer and admin pages is
 * 2,484px of scrolling and on the student page is a little more than that. The controls are
 * grouped - Fonts, Interface, Design - and each group is a disclosure with its title on the bar,
 * so a reader opens the one they came for instead of scrolling past the rest.
 *
 * The state is this browser's, kept in one key with one boolean per group: the same kind of store
 * the appearance choices themselves use, and no server. A group the reader has never touched is
 * open or shut by the page's own default - the first one is open, so a settings page never arrives
 * as a column of closed bars.
 */
(function () {
  var KEY = 'hyt_settings_folds_v1';

  function saved() {
    try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function store(name, open) {
    try {
      var cur = saved();
      cur[name] = !!open;
      localStorage.setItem(KEY, JSON.stringify(cur));
    } catch (e) { /* a browser that refuses storage keeps the fold for this visit */ }
  }

  /* The card draws its folds from the shared component, so the component asks here what a fold
     was last time before it writes the markup: a re-render after a choice must not shut the group
     the reader has open. */
  function open(name, fallback) {
    var s = saved();
    return Object.prototype.hasOwnProperty.call(s, name) ? !!s[name] : !!fallback;
  }

  function init() {
    var folds = document.querySelectorAll('.hyt-fold[data-fold]');
    var s = saved();
    Array.prototype.forEach.call(folds, function (d) {
      var name = d.getAttribute('data-fold');
      if (d.getAttribute('data-fold-bound') === '1') return;
      d.setAttribute('data-fold-bound', '1');
      if (Object.prototype.hasOwnProperty.call(s, name)) d.open = !!s[name];
      d.addEventListener('toggle', function () { store(name, d.open); });
    });
  }

  window.HYT_FOLDS = { init: init, open: open, key: KEY };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
