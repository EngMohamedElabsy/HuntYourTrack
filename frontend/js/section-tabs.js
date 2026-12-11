/* HuntYourTrack — the section bar controller.
 *
 * One implementation of "this section has more than one view inside it". It draws the bar that
 * sits under a section's own title, keeps a single marker travelling between the sub-views,
 * swaps the panels without a flash or a height change, and makes the whole thing work from the
 * keyboard and from a screen reader. The styles are in frontend/css/section-tabs.css.
 *
 * Two ways to use it.
 *
 *   Declarative — the markup is already in the page (or built by whoever owns it):
 *
 *     <div class="hyt-stabs" data-stabs>
 *       <div class="hyt-stabs-track" role="tablist" aria-label="Roadmap surfaces">
 *         <button type="button" role="tab" data-stabs-tab="plan" aria-selected="true"
 *                 aria-controls="plan-panel" tabindex="0">Plan</button>
 *         <button type="button" role="tab" data-stabs-tab="map" aria-selected="false"
 *                 aria-controls="map-panel" tabindex="-1">Map</button>
 *       </div>
 *     </div>
 *     <div class="hyt-stabs-panel" role="tabpanel" id="plan-panel">…</div>
 *     <div class="hyt-stabs-panel" role="tabpanel" id="map-panel" hidden>…</div>
 *
 *     HYT_STABS.scan();                      // every [data-stabs] on the page
 *     HYT_STABS.init(element, { onSelect }); // or one, when it needs a callback
 *
 *   Rendered — the sub-views come from data:
 *
 *     var bar = HYT_STABS.create(host, {
 *       label: 'What fits you',
 *       selected: 'courses',
 *       tabs: [{ id: 'courses', label: 'My Courses', count: 12, panel: 'panel-courses' }],
 *       onSelect: function (id) { … }
 *     });
 *     bar.select('jobs');
 *     bar.setCount('jobs', 374);
 *
 * The panel named by a tab's aria-controls is shown and hidden here unless `panels: false` is
 * passed (a caller that paints its own panel into a host it owns). When `onSelect` is given it
 * is called after the change, with the id, and only for a change that actually happened, so a
 * caller may select in the same handler without recursing.
 *
 * Keyboard: Left/Right (reversed in a right-to-left page), Home and End move between sub-views
 * and take the selection with them, which is the pattern a tablist is expected to have. The
 * selected sub-view is announced by the marker's panel change as well as by a polite live
 * region, so it is not communicated by colour alone.
 */
(function (window, document) {
  'use strict';

  var SEQUENCE = 0;

  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function reducedMotion() {
    return Boolean(window.HYT_MOTION && typeof window.HYT_MOTION.reduced === 'function' && window.HYT_MOTION.reduced());
  }

  function tabsIn(track) {
    return Array.prototype.slice.call(track.querySelectorAll('[role="tab"]'));
  }

  function idOf(tab) {
    return tab ? (tab.getAttribute('data-stabs-tab') || tab.id || '') : '';
  }

  function nameOf(tab) {
    if (!tab) return '';
    var explicit = tab.getAttribute('aria-label');
    if (explicit) return explicit.trim();
    var label = tab.querySelector('.hyt-stabs-label');
    if (label) return label.textContent.trim();
    return tab.textContent.trim();
  }

  function isRtl(el) {
    var node = el;
    while (node && node.nodeType === 1) {
      var dir = node.getAttribute && node.getAttribute('dir');
      if (dir === 'rtl') return true;
      if (dir === 'ltr') return false;
      node = node.parentElement;
    }
    return Boolean(document.documentElement && document.documentElement.getAttribute('dir') === 'rtl');
  }

  /* One bar. Returns the controller the page keeps. */
  function init(root, opts) {
    if (!root) return null;
    opts = opts || {};
    if (root.__hytStabs) return root.__hytStabs;

    var track = root.querySelector('.hyt-stabs-track') || root.querySelector('[role="tablist"]');
    if (!track) return null;
    if (!track.classList.contains('hyt-stabs-track')) track.classList.add('hyt-stabs-track');
    if (opts.label && !track.getAttribute('aria-label')) track.setAttribute('aria-label', opts.label);

    /* The marker and the live region are the bar's own furniture: a page writes tabs and panels,
       and these two are added here so no page has to remember them. */
    var marker = track.querySelector('.hyt-stabs-ind');
    if (!marker) {
      marker = document.createElement('span');
      marker.className = 'hyt-stabs-ind';
      marker.setAttribute('aria-hidden', 'true');
      track.insertBefore(marker, track.firstChild);
    }
    var live = root.querySelector('.hyt-stabs-live');
    if (!live) {
      live = document.createElement('span');
      live.className = 'hyt-stabs-live';
      live.setAttribute('role', 'status');
      live.setAttribute('aria-live', 'polite');
      live.setAttribute('aria-atomic', 'true');
      root.appendChild(live);
    }

    var panels = opts.panels !== false && root.getAttribute('data-stabs-panels') !== '0';
    var ready = false;
    var listeners = [];

    function selectedTab() {
      var tabs = tabsIn(track);
      for (var i = 0; i < tabs.length; i++) {
        if (tabs[i].getAttribute('aria-selected') === 'true') return tabs[i];
      }
      return tabs[0] || null;
    }

    /* The marker's two custom properties are the whole of the motion: the transition in the
       stylesheet moves it, and nothing here animates a property the layout depends on. */
    function measure() {
      var tab = selectedTab();
      if (!tab) return;
      var width = tab.offsetWidth;
      /* a bar inside a section that is hidden at boot measures zero: the ResizeObserver below
         calls back the first time it has a width, and until then nothing is written */
      if (!width) return;
      root.style.setProperty('--hyt-stabs-x', tab.offsetLeft + 'px');
      root.style.setProperty('--hyt-stabs-w', width + 'px');
      syncEdges();
      if (!ready) {
        ready = true;
        root.classList.add('is-ready');
      }
    }

    /* Which edges have more behind them, so the fade appears only where there is something to
       scroll to. The mask in the stylesheet is alpha only; no surface colour is assumed. */
    function syncEdges() {
      var more = track.scrollWidth - track.clientWidth;
      if (more <= 1) {
        track.removeAttribute('data-edge');
        return;
      }
      var atStart = track.scrollLeft <= 1;
      var atEnd = track.scrollLeft >= more - 1;
      track.setAttribute('data-edge', atStart ? 'end' : atEnd ? 'start' : 'both');
    }

    /* A sub-view selected from the keyboard or by the page must not be off screen on a phone.
       Scrolling the track by hand rather than calling scrollIntoView keeps the page itself
       still: scrollIntoView would also move the document, and the page has not asked to move. */
    /* A smooth scroll can be cancelled by work the page is doing around it: a view transition
       cancels a running smooth scroll with an AbortError, and the tab then stays off screen
       while the marker says it is selected. So the scroll is checked, and if it did not move the
       track is landed directly. A sub-view nobody can see is a sub-view nobody knows is chosen. */
    function scrollTrackTo(target) {
      var start = track.scrollLeft;
      var transitioning = false;
      try {
        transitioning = Boolean(document.documentElement.matches && document.documentElement.matches(':active-view-transition'));
      } catch (e) { transitioning = false; }
      var smooth = !reducedMotion() && !transitioning;
      try {
        if (smooth && typeof track.scrollTo === 'function') track.scrollTo({ left: target, behavior: 'smooth' });
        else track.scrollLeft = target;
      } catch (e) {
        track.scrollLeft = target;
        return;
      }
      if (!smooth) return;
      window.setTimeout(function () {
        if (Math.abs(track.scrollLeft - start) < 1 && Math.abs(track.scrollLeft - target) > 1) {
          track.scrollLeft = target;
        }
      }, 260);
    }

    function ensureVisible(tab) {
      if (!tab || !tab.offsetWidth) return;
      var pad = 12;
      var left = tab.offsetLeft - pad;
      var right = tab.offsetLeft + tab.offsetWidth + pad;
      var viewLeft = track.scrollLeft;
      var viewRight = viewLeft + track.clientWidth;
      var target = null;
      if (left < viewLeft) target = Math.max(0, left);
      else if (right > viewRight) target = right - track.clientWidth;
      if (target === null || Math.abs(target - viewLeft) < 1) return;
      scrollTrackTo(target);
    }

    /* The panel fades in on opacity only. The outgoing panel is taken out of the flow first, so
       there is no moment where two panels share the space and no moment where the space is
       empty: the bar and everything above it never move. */
    function reveal(panel, animate) {
      if (!panel) return;
      panel.hidden = false;
      panel.classList.remove('is-entering');
      if (!animate || reducedMotion()) return;
      void panel.offsetWidth;
      panel.classList.add('is-entering');
      var done = function () {
        panel.classList.remove('is-entering');
        panel.removeEventListener('animationend', done);
      };
      panel.addEventListener('animationend', done);
    }

    function announce(tab) {
      var tabs = tabsIn(track);
      var index = tabs.indexOf(tab);
      if (index < 0) return;
      live.textContent = nameOf(tab) + ', ' + (index + 1) + ' of ' + tabs.length;
    }

    function select(id, options) {
      options = options || {};
      var tabs = tabsIn(track);
      var target = null;
      for (var i = 0; i < tabs.length; i++) {
        if (idOf(tabs[i]) === id || tabs[i].id === id) { target = tabs[i]; break; }
      }
      if (!target) return false;
      var changed = target.getAttribute('aria-selected') !== 'true';

      tabs.forEach(function (tab) {
        var on = tab === target;
        tab.setAttribute('aria-selected', on ? 'true' : 'false');
        tab.tabIndex = on ? 0 : -1;
        if (panels) {
          var panelId = tab.getAttribute('aria-controls');
          var panel = panelId ? document.getElementById(panelId) : null;
          if (panel) {
            if (on) reveal(panel, options.animate !== false && changed);
            else panel.hidden = true;
          }
        }
      });

      measure();
      if (options.focus) {
        try { target.focus(); } catch (e) { /* a detached tab */ }
      }
      ensureVisible(target);

      if (changed && !options.silent) {
        announce(target);
        if (typeof opts.onSelect === 'function') opts.onSelect(id, target);
      }
      return true;
    }

    function onKeydown(event) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      var key = event.key;
      if (key !== 'ArrowRight' && key !== 'ArrowLeft' && key !== 'Home' && key !== 'End') return;
      var tabs = tabsIn(track).filter(function (tab) {
        return !tab.disabled && tab.getAttribute('aria-disabled') !== 'true';
      });
      if (!tabs.length) return;
      var current = tabs.indexOf(document.activeElement);
      if (current < 0) current = tabs.indexOf(selectedTab());
      if (current < 0) current = 0;
      var rtl = isRtl(track);
      var next;
      if (key === 'Home') next = 0;
      else if (key === 'End') next = tabs.length - 1;
      else {
        var step = key === 'ArrowRight' ? (rtl ? -1 : 1) : (rtl ? 1 : -1);
        next = (current + step + tabs.length) % tabs.length;
      }
      event.preventDefault();
      select(idOf(tabs[next]), { focus: true });
    }

    function onClick(event) {
      var tab = event.target && event.target.closest ? event.target.closest('[role="tab"]') : null;
      if (!tab || !track.contains(tab)) return;
      if (tab.disabled || tab.getAttribute('aria-disabled') === 'true') return;
      event.preventDefault();
      select(idOf(tab));
    }

    function setCount(id, text) {
      var chip = root.querySelector('[data-stabs-count="' + String(id).replace(/"/g, '\\"') + '"]');
      if (!chip) return;
      chip.textContent = text === null || text === undefined ? '' : String(text);
      measure();
    }

    function destroy() {
      listeners.forEach(function (off) { try { off(); } catch (e) {} });
      listeners = [];
      root.removeAttribute('data-hyt-stabs');
      try { delete root.__hytStabs; } catch (e) { root.__hytStabs = null; }
    }

    track.addEventListener('click', onClick);
    track.addEventListener('keydown', onKeydown);
    track.addEventListener('scroll', syncEdges, { passive: true });
    listeners.push(function () {
      track.removeEventListener('click', onClick);
      track.removeEventListener('keydown', onKeydown);
      track.removeEventListener('scroll', syncEdges);
    });

    /* A bar is measured again whenever its own box changes (the font lands, the section is
       shown, a count badge widens), and never on a timer. */
    if (window.ResizeObserver) {
      var observer = new window.ResizeObserver(function () { measure(); });
      observer.observe(track);
      tabsIn(track).forEach(function (tab) { observer.observe(tab); });
      listeners.push(function () { observer.disconnect(); });
    }
    var onResize = function () { measure(); };
    window.addEventListener('resize', onResize);
    listeners.push(function () { window.removeEventListener('resize', onResize); });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { measure(); }).catch(function () {});
    }
    if (window.HYT_MOTION && typeof window.HYT_MOTION.onChange === 'function') {
      window.HYT_MOTION.onChange(function () { measure(); });
    }

    var api = {
      root: root,
      select: select,
      selected: function () { return idOf(selectedTab()); },
      setCount: setCount,
      refresh: measure,
      destroy: destroy
    };

    root.setAttribute('data-hyt-stabs', '1');
    root.__hytStabs = api;

    var initial = opts.selected || idOf(selectedTab());
    if (initial) select(initial, { silent: true, animate: false });
    measure();
    if (window.requestAnimationFrame) window.requestAnimationFrame(measure);
    return api;
  }

  /* Build the bar from data. `label` is text; a tab's `label` may carry markup (the admin
     pipeline puts its step number and its state dot inside the tab) and is inserted as given. */
  function create(host, opts) {
    if (!host) return null;
    opts = opts || {};
    var tabs = Array.isArray(opts.tabs) ? opts.tabs : [];
    if (!tabs.length) return null;
    if (host.__hytStabs) host.__hytStabs.destroy();
    SEQUENCE += 1;
    var prefix = 'hyt-stabs-' + SEQUENCE;
    var selected = opts.selected || tabs[0].id;

    host.classList.add('hyt-stabs');
    host.setAttribute('data-stabs', '1');
    host.innerHTML = '<div class="hyt-stabs-track" role="tablist"' +
        (opts.label ? ' aria-label="' + esc(opts.label) + '"' : '') + '>' +
      tabs.map(function (tab) {
        var on = tab.id === selected;
        var tabId = tab.tabId || (prefix + '-tab-' + String(tab.id).replace(/[^\w-]/g, '-'));
        var count = tab.count;
        var hasCount = count !== null && count !== undefined && count !== '';
        return '<button type="button" class="hyt-stabs-tab" role="tab" id="' + esc(tabId) + '"' +
          ' data-stabs-tab="' + esc(tab.id) + '"' +
          ' aria-selected="' + (on ? 'true' : 'false') + '"' +
          ' tabindex="' + (on ? '0' : '-1') + '"' +
          (tab.panel ? ' aria-controls="' + esc(tab.panel) + '"' : '') +
          (tab.ariaLabel ? ' aria-label="' + esc(tab.ariaLabel) + '"' : '') + '>' +
          '<span class="hyt-stabs-label">' + (tab.label || esc(tab.id)) + '</span>' +
          (hasCount ? '<span class="hyt-stabs-count" data-stabs-count="' + esc(tab.id) + '">' + esc(String(count)) + '</span>' : '') +
        '</button>';
      }).join('') + '</div>';

    return init(host, opts);
  }

  function scan(scope) {
    var host = scope || document;
    var bars = Array.prototype.slice.call(host.querySelectorAll('[data-stabs]'));
    if (host.matches && host.matches('[data-stabs]')) bars.unshift(host);
    return bars.map(function (bar) { return init(bar); }).filter(Boolean);
  }

  window.HYT_STABS = { init: init, create: create, scan: scan };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { scan(); });
  } else {
    scan();
  }
})(window, document);
