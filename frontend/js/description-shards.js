/* Full course descriptions live outside the catalogue.
 *
 * frontend/data/courses-catalog.json carries a 300 character excerpt of each description, because
 * the card shows 130 characters on the front and 220 on the back and nothing else on that page
 * needs more. The full text sits in frontend/data/descriptions/<shard>.json, one file per shard,
 * keyed by a hash of the course id, so the detail page fetches one small file rather than a
 * catalogue three megabytes heavier.
 *
 * If the shard does not load, the excerpt already on the page stays. A short description is better
 * than an empty one, and the guard in scripts/ci/verify-data-counts.js proves every excerpt has its
 * full text in the shard this file will ask for.
 */
(function () {
  'use strict';

  var PENDING = {};
  var DONE = {};

  function shardOf(id) {
    var h = 0x811c9dc5;
    for (var i = 0; i < id.length; i += 1) {
      h ^= id.charCodeAt(i) & 0xffff;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return ('0' + (h % 256).toString(16)).slice(-2);
  }

  function assetBase() {
    return window.location.pathname.indexOf('/pages/') !== -1 ? '../' : '';
  }

  function fill(id, text) {
    var nodes = document.querySelectorAll('[data-desc-id="' + id.replace(/"/g, '\\"') + '"]');
    for (var i = 0; i < nodes.length; i += 1) {
      nodes[i].textContent = text;
    }
  }

  function load(id) {
    if (!id || DONE[id] || PENDING[id]) return;
    var node = document.querySelector('[data-desc-id="' + id.replace(/"/g, '\\"') + '"]');
    if (!node) return;
    var current = (node.textContent || '').trim();
    // Only a cut excerpt needs the shard; a description that fits is already the whole thing.
    if (current.slice(-1) !== '\u2026') { DONE[id] = true; return; }
    PENDING[id] = true;
    var url = assetBase() + 'data/descriptions/' + shardOf(id) + '.json';
    fetch(url)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (doc) {
        var text = doc && doc[id];
        if (typeof text === 'string' && text) fill(id, text);
      })
      .catch(function () { /* the excerpt stays */ })
      .then(function () { delete PENDING[id]; DONE[id] = true; });
  }

  function scan() {
    var nodes = document.querySelectorAll('[data-desc-id]');
    for (var i = 0; i < nodes.length; i += 1) load(nodes[i].getAttribute('data-desc-id'));
  }

  function start() {
    scan();
    // The detail page renders after its data arrives, so keep watching for the paragraph to appear.
    if (typeof MutationObserver === 'function') {
      new MutationObserver(function () { scan(); }).observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  window.HYT_DESCRIPTIONS = { load: load, shardOf: shardOf };
})();
