/* A placeholder that has to fit the box it is in.
 *
 * The internships filter said "Filter these internships by name, company or track". At 375 the
 * field is 264px wide and the sentence needs 332, so a phone showed "Filter these internships by
 * name, comp" - a word cut in half, in the first thing a reader sees in a search box. The desktop
 * bar has room for the longer sentence, so shortening the copy everywhere would take it away from
 * the reader who can read it; a field cannot grow past the screen it is on. So the field carries
 * its own short wording and this file is the one rule that swaps it:
 *
 *   <input placeholder="Filter these internships by name, company or track"
 *          data-ph-narrow="Filter by name, company or track">
 *
 * The width where the short wording takes over is the field's own, because fields are not all
 * narrow at the same moment: the page filter is narrow below 560px, while the bar's search box is
 * squeezed to 85px until the bar widens at 1100px. A field says which it is:
 *
 *   <input placeholder="Search internships" data-ph-narrow="Search" data-ph-narrow-at="1100">
 *
 * and 560px is the default for a field that says nothing. The wording lives on the field, not in a
 * table here, so the copy stays beside the field it describes and the next field costs one
 * attribute rather than a block of JavaScript. `aria-label` is deliberately untouched: a screen
 * reader still hears the whole sentence at every width, because it is not read out of a 264px box.
 *
 * The swap runs in the head, before the first paint, so a phone never sees the long wording for a
 * frame and then the short one. A field added after load - the bar is mounted by its own script -
 * is picked up by the same pass, and a reader who rotates the phone or drags the window gets the
 * wording that fits the width it now has.
 */
(function () {
  'use strict';

  var DEFAULT_NARROW_AT = 560;

  function narrowAt(field) {
    var declared = parseInt(field.getAttribute('data-ph-narrow-at'), 10);
    return isFinite(declared) && declared > 0 ? declared : DEFAULT_NARROW_AT;
  }

  /* Short below the field's width, the field's own wording from that width up. The comparison is
     strict because a stylesheet's min-width widens a field AT its breakpoint, so the wording has to
     be the full one there too. */
  function isNarrow(field) {
    var width = window.innerWidth || document.documentElement.clientWidth || 0;
    return width < narrowAt(field);
  }

  function fit(field) {
    var full = field.getAttribute('data-ph-full');
    if (full === null) {
      full = field.getAttribute('placeholder') || '';
      field.setAttribute('data-ph-full', full);
    }
    var short = field.getAttribute('data-ph-narrow');
    var wanted = isNarrow(field) && short ? short : full;
    if (field.getAttribute('placeholder') !== wanted) field.setAttribute('placeholder', wanted);
  }

  function pass(root) {
    var fields = (root || document).querySelectorAll('[data-ph-narrow]');
    for (var i = 0; i < fields.length; i++) fit(fields[i]);
  }

  var pending = null;
  function onResize() {
    if (pending) return;
    pending = window.setTimeout(function () {
      pending = null;
      pass(document);
    }, 80);
  }

  function start() {
    pass(document);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    /* A field that arrives later - a panel drawn on demand, or the bar this file mounts before it
       exists - gets the same treatment, because the rule belongs to the attribute, not to the
       moment the page loaded. */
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
