/* A placeholder that has to fit a phone.
 *
 * The internships filter said "Filter these internships by name, company or track". At 375 the
 * field is 264px wide and the sentence needs 332, so a phone showed "Filter these internships by
 * name, comp" - a word cut in half, in the first thing a reader sees in a search box. The desktop
 * bar has room for the longer sentence, so shortening the copy everywhere would take it away from
 * the reader who can read it; a field cannot grow past the screen it is on. So the field carries
 * its own phone wording and this file is the one rule that swaps it:
 *
 *   <input placeholder="Filter these internships by name, company or track"
 *          data-ph-narrow="Filter by name, company or track">
 *
 * Below 560px (the width the rest of the site already treats as narrow) the short wording is the
 * placeholder; above it, the full one. The wording lives on the field, not in a table here, so the
 * copy stays beside the field it describes and the next field costs one attribute rather than a
 * block of JavaScript. `aria-label` is deliberately untouched: a screen reader still hears the
 * whole sentence at every width, because it is not read out of a 264px box.
 *
 * The swap runs in the head, before the first paint, so a phone never sees the long wording for a
 * frame and then the short one. A field added after load is picked up by the same pass, and a
 * reader who rotates the phone gets the wording that fits the width it now has.
 */
(function () {
  'use strict';

  var NARROW = '(max-width: 560px)';

  function isNarrow() {
    return !!(window.matchMedia && window.matchMedia(NARROW).matches);
  }

  function fit(field) {
    var full = field.getAttribute('data-ph-full');
    if (full === null) {
      full = field.getAttribute('placeholder') || '';
      field.setAttribute('data-ph-full', full);
    }
    var short = field.getAttribute('data-ph-narrow');
    var wanted = isNarrow() && short ? short : full;
    if (field.getAttribute('placeholder') !== wanted) field.setAttribute('placeholder', wanted);
  }

  function pass(root) {
    var fields = (root || document).querySelectorAll('[data-ph-narrow]');
    for (var i = 0; i < fields.length; i++) fit(fields[i]);
  }

  function start() {
    pass(document);
    var mq = window.matchMedia && window.matchMedia(NARROW);
    if (mq && mq.addEventListener) mq.addEventListener('change', function () { pass(document); });
    else if (mq && mq.addListener) mq.addListener(function () { pass(document); });
    /* A field that arrives later - a panel drawn on demand - gets the same treatment, because the
       rule belongs to the attribute, not to the moment the page loaded. */
    if (window.MutationObserver) {
      new MutationObserver(function (records) {
        for (var i = 0; i < records.length; i++) {
          var added = records[i].addedNodes;
          for (var j = 0; j < added.length; j++) {
            var node = added[j];
            if (node.nodeType !== 1) continue;
            if (node.hasAttribute && node.hasAttribute('data-ph-narrow')) fit(node);
            else if (node.querySelectorAll) pass(node);
          }
        }
      }).observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
