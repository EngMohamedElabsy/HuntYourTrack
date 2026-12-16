/* The roadmap surface: one implementation of the plan canvas and the connection map, mounted
   by whoever needs it. The public page mounts it into its own <main>; the student dashboard
   mounts it inside its Roadmap section. Both get the same markup, the same two modules and the
   same saved data, because a second implementation of this is what the dashboard used to have
   and it drifted the moment it was written.

   Markup lives here rather than in either page for the same reason: a page that carries its own
   copy of these ids is a page that can quietly stop matching this one. The styles are in
   frontend/css/roadmap-surface.css, and every value there is a token, so the same surface reads
   the same under the dashboard's ancestors as under the public page's. */
(function () {
  'use strict';

  var MARKUP = `
        <div class="hyt-rm-tabs" role="tablist" aria-label="Roadmap surfaces">
            <button type="button" class="hyt-rm-tab is-active" role="tab" id="hyt-tab-plan" data-rm-tab="plan" aria-selected="true" aria-controls="hyt-plan-panel">My plan</button>
            <button type="button" class="hyt-rm-tab" role="tab" id="hyt-tab-map" data-rm-tab="map" aria-selected="false" aria-controls="hyt-map-panel" tabindex="-1">Join boxes</button>
            <button type="button" class="hyt-rm-tab" role="tab" id="hyt-tab-done" data-rm-tab="done" aria-selected="false" aria-controls="hyt-done-panel" tabindex="-1">Finished</button>
            <!-- His roadmaps, one chip each, in the half of this strip that held nothing: the
                 account already keeps one plan per track, so switching between them is a switch,
                 not a second copy of the same ladder in another file that can disagree. -->
            <div class="hyt-rm-plans" id="hyt-rm-plans" role="group" aria-label="Your roadmaps"></div>
        </div>

        <div id="hyt-plan-panel" role="tabpanel" aria-labelledby="hyt-tab-plan">

        <!-- The canvas tools: one press each for the four mistakes a person makes while
             arranging a plan by hand. One row, an icon each with its name on hover, and the bar
             stays at the top of the plan in full screen. Every one of them edits this plan and
             this browser's own record of it; the ladder a track ships is data under frontend/data,
             and nothing here writes to it. Erase and Scissors are modes, so they carry
             aria-pressed; Auto-connect and Auto-number act once and report what they did. -->
        <section class="hyt-tools-bar" aria-label="Canvas tools">
            <button type="button" id="hyt-tool-connect" class="hyt-tool-btn hyt-tool-icon" title="Auto-connect: join the boxes in number order" aria-label="Auto-connect: join the boxes in number order">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="5" cy="6" r="2.4"/><circle cx="19" cy="18" r="2.4"/><path d="M7.1 7.3 16.9 16.7"/><path d="m12.6 17.1 4.6.2-.2-4.6"/></svg>
            </button>
            <button type="button" id="hyt-tool-number" class="hyt-tool-btn hyt-tool-icon" title="Auto-number: renumber the boxes in the order they sit" aria-label="Auto-number: renumber the boxes in the order they sit">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 4 7.5 20"/><path d="M16.5 4l-2 16"/><path d="M4.5 9h16"/><path d="M3.5 15h16"/></svg>
            </button>
            <button type="button" id="hyt-tool-erase" class="hyt-tool-btn hyt-tool-icon" aria-pressed="false" title="Erase: remove a box you placed" aria-label="Erase: remove a box you placed">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 21-4.3-4.3a2.4 2.4 0 0 1 0-3.4l9.6-9.6a2.4 2.4 0 0 1 3.4 0l5.6 5.6a2.4 2.4 0 0 1 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/></svg>
            </button>
            <button type="button" id="hyt-tool-cut" class="hyt-tool-btn hyt-tool-icon" aria-pressed="false" title="Scissors: cut a connection you drew wrong" aria-label="Scissors: cut a connection you drew wrong">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="6" r="2.6"/><circle cx="6" cy="18" r="2.6"/><path d="M20 4 8.3 15.7"/><path d="M14.4 14.6 20 20"/><path d="M8.3 8.3 12 12"/></svg>
            </button>
        </section>

        <section class="hyt-rm-bar" aria-label="Roadmap tools">
            <div class="hyt-rm-search">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
                <input id="hyt-rm-q" type="search" placeholder="Search a course to add to your roadmap" autocomplete="off" aria-label="Search a course to add to your roadmap">
                <div id="hyt-rm-results" class="hyt-rm-results" hidden></div>
            </div>
            <label class="hyt-rm-track"><span>Track</span>
                <select id="hyt-rm-track"></select>
            </label>
            <button type="button" id="hyt-rm-clear" class="btn btn-outline hyt-rm-clear">Clear roadmap</button>
        </section>


        <section class="hyt-layout-bar" aria-label="Graph layout and canvas controls">
            <span class="hyt-rm-templates-label">Layout</span>
            <div class="hyt-layout-switch" role="group" aria-label="Choose the graph layout">
                <button type="button" class="hyt-layout-btn" data-layout="layers" aria-pressed="false">Layers</button>
                <button type="button" class="hyt-layout-btn" data-layout="chain" aria-pressed="false">Horizontal chain</button>
                <button type="button" class="hyt-layout-btn" data-layout="canvas" aria-pressed="true">Free canvas</button>
            </div>
            <div class="hyt-zoom-group" data-canvas-only role="group" aria-label="Zoom the canvas">
                <button type="button" id="hyt-zoom-out" class="hyt-tool-btn" aria-label="Zoom out">&minus;</button>
                <output id="hyt-zoom-level" class="hyt-zoom-level" aria-label="Plan scale">Plan 100%</output>
                <button type="button" id="hyt-zoom-in" class="hyt-tool-btn" aria-label="Zoom in">+</button>
                <button type="button" id="hyt-zoom-fit" class="hyt-tool-btn hyt-tool-wide" aria-label="Fit every box in the view">Fit</button>
            </div>
            <!-- Tidy is the dice he asked for: one press that organises the arrangement he
                 made, and leaves every arrow where it points. It sits beside Fit because it is
                 about the view of the plan, not about its content. -->
            <button type="button" id="hyt-tidy" class="hyt-tool-btn hyt-tool-wide hyt-tidy-btn" data-canvas-only aria-label="Tidy the boxes into a neat arrangement, keeping every arrow" title="Tidy the boxes into a neat arrangement, keeping every arrow"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.4" cy="8.4" r="1.3" fill="currentColor" stroke="none"/><circle cx="15.6" cy="8.4" r="1.3" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="8.4" cy="15.6" r="1.3" fill="currentColor" stroke="none"/><circle cx="15.6" cy="15.6" r="1.3" fill="currentColor" stroke="none"/></svg><span>Tidy</span></button>
            <!-- A note is the box he asked for: drag it where he wants it, type in it, paste a
                 link and the link is clickable. Free canvas only: the ordered views are the
                 plan's own shape. -->
            <button type="button" id="hyt-add-note" class="hyt-tool-btn hyt-tool-wide" data-canvas-only aria-label="Add a note to the canvas" title="Add a note to the canvas">Note</button>
            <button type="button" id="hyt-draw-note" class="hyt-tool-btn hyt-tool-wide" data-canvas-only aria-pressed="false">Draw note</button>
            <button type="button" id="hyt-reset-layout" class="hyt-tool-btn hyt-tool-wide" data-canvas-only aria-label="Reset the layout to the default positions">Reset layout</button>
            <!-- Full screen is for the crowded plan: the graph takes the viewport, the tools stay
                 reachable, and the way back is this same button or Escape. It sits at the right end
                 of the strip with the other controls a reader reaches for last, not in among the
                 layout switch: when the canvas-only controls are hidden (the Layers layout hides
                 every one of them) this button used to be the only thing left in that part of the
                 row, a control floating on its own. The stylesheet pins it to the end. -->
            <button type="button" id="hyt-full" class="hyt-tool-btn hyt-tool-wide hyt-full-btn" aria-expanded="false" aria-controls="hyt-plan-panel" aria-label="Open the plan full screen" title="Open the plan full screen">Full screen</button>
            <button type="button" id="hyt-rm-help" class="hyt-tool-btn hyt-help-btn" aria-expanded="false" aria-controls="hyt-rm-help-pop" aria-label="Keyboard shortcuts" title="Keyboard shortcuts"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.2 9.2a2.9 2.9 0 0 1 5.6 1c0 1.9-2.8 2.3-2.8 4"/><path d="M12 17.3h.01"/></svg></button>
            <p id="hyt-rm-help-pop" class="hyt-help-pop" hidden>Tab to a box, then use the arrow keys to move it. To join two boxes: use the Join row above the canvas, drag a box's dot onto another box, or press C on one box and C again on the other. Delete removes the selected arrow. Drag empty space to pan, and use + or - to zoom.</p>
            <span id="hyt-save-state" class="hyt-save-state" data-state="local">Saved in this browser</span>
        </section>

        <!-- Joining two boxes is a control, not a gesture. The dot on a box and the C key still
             draw an arrow, but a person who has never found either can read this row and use it:
             pick the box it starts at, the box it points at, and what the line means. -->
        <section class="hyt-join-bar" aria-label="Join two boxes">
            <span class="hyt-rm-templates-label">Join</span>
            <label class="hyt-join-field"><span>From</span>
                <select id="hyt-join-from" aria-label="The box the arrow starts at"></select>
            </label>
            <label class="hyt-join-field"><span>To</span>
                <select id="hyt-join-to" aria-label="The box the arrow points at"></select>
            </label>
            <label class="hyt-join-field"><span>Means</span>
                <select id="hyt-join-kind" aria-label="What the arrow says about the two boxes"></select>
            </label>
            <button type="button" id="hyt-join-add" class="btn btn-primary btn-sm">Add arrow</button>
            <p id="hyt-join-why" class="hyt-join-why" role="status"></p>
        </section>

        <!-- Both of these open by default. Closed, they were two titles with nothing under them,
             and the owner read them twice as empty bars with nothing to offer. A panel that holds
             one switch or one form shows the switch or the form; collapsing it is the reader's
             choice, not the page's. -->
        <!-- The plan's settings live in one panel so the next setting has somewhere to go. It
             holds one real setting today - whether the cards carry their numbers - rather than a
             row of switches nobody asked for. -->
        <details class="hyt-settings-bar" aria-label="Plan settings" open>
            <summary class="hyt-settings-summary">Plan settings</summary>
            <div class="hyt-settings-body">
                <label class="hyt-settings-switch">
                    <input type="checkbox" id="hyt-setting-numbers">
                    <span>Show a number on each card</span>
                </label>
                <p class="hyt-settings-note">Each card keeps its own number wherever you move it. Turn this off to draw the plan without numbers.</p>
            </div>
        </details>

        <details class="hyt-own-bar" aria-label="Your own boxes" open>
            <summary class="hyt-own-summary">Your own box</summary>
            <p class="hyt-own-hint">Something you did that is not in the catalogue: a workshop, a competition, a project, a job. It is your record, and the site does not check it.</p>
            <div class="hyt-own-row">
                <input id="hyt-own-label" type="text" maxlength="90" placeholder="Title, e.g. Built a booking page for a local shop" aria-label="Title for your own box">
                <textarea id="hyt-own-text" rows="2" maxlength="600" placeholder="What you did, in your own words (optional)" aria-label="What you did, in your own words"></textarea>
                <input id="hyt-own-url" type="url" maxlength="500" placeholder="Link (optional)" aria-label="Link for your own box, optional">
                <label class="hyt-own-layer"><span>Layer</span>
                    <select id="hyt-own-layer" aria-label="Layer for the new box"></select>
                </label>
                <button type="button" id="hyt-own-add" class="btn btn-primary btn-sm">Add box</button>
            </div>
        </details>

        <!-- the status line sits ABOVE the canvas: an announcement rendered under a tall canvas is
             an announcement nobody sees, which is how "Roadmap cleared" with its Undo went unread -->
        <p id="hyt-rm-status" class="hyt-rm-status" role="status" aria-live="polite"></p>
        <!-- A step box is not a course: one box can hold several, and the plan is drawn as boxes.
             This line says both numbers so the grouping reads as grouping rather than as a plan
             that lost the courses inside it. -->
        <p id="hyt-plan-course-count" class="hyt-plan-count" hidden></p>
        <section id="hyt-graph" class="hyt-graph" aria-label="Roadmap graph"></section>
        <!-- A box whose course left the catalogue is not drawn, and the plan keeps it: this line
             says how many and offers to remove them, instead of the plan losing them in silence. -->
        <p id="hyt-rm-orphans" class="hyt-rm-orphans" role="status" hidden></p>

        </div>

        <div id="hyt-map-panel" role="tabpanel" aria-labelledby="hyt-tab-map" hidden>
            <div class="hyt-map-bar">
                <div class="hyt-zoom-group" role="group" aria-label="Zoom the map">
                    <button type="button" id="hyt-map-zoom-out" class="hyt-tool-btn" aria-label="Zoom out">&minus;</button>
                    <output id="hyt-map-zoom-level" class="hyt-zoom-level" aria-label="Map scale">Map 100%</output>
                    <button type="button" id="hyt-map-zoom-in" class="hyt-tool-btn" aria-label="Zoom in">+</button>
                    <button type="button" id="hyt-map-zoom-fit" class="hyt-tool-btn hyt-tool-wide" aria-label="Fit the whole map in the view">Fit</button>
                </div>
                <button type="button" id="hyt-map-add-saved" class="btn btn-outline hyt-rm-clear">Refresh from my saves</button>
            </div>
            <div class="hyt-map-layout">
                <section id="hyt-map" class="hyt-map-canvas" aria-label="Connection map"></section>
                <aside id="hyt-map-rail" class="hyt-map-rail" aria-label="What this map shows"></aside>
            </div>
            <p id="hyt-map-status" class="hyt-rm-status" role="status" aria-live="polite"></p>
            <!-- On a phone the rail sits below a 58vh canvas, which is further than a thumb
                 reaches. Pressing a card opens this instead: the same reasons, pinned to the
                 bottom of the screen, one tap to close. It is the rail's block, not a copy. -->
            <div id="hyt-map-sheet" class="hyt-map-sheet" role="dialog" aria-label="What this card is joined to">
                <div class="hyt-map-sheet-head">
                    <h2 class="hyt-map-rail-title">What this is joined to</h2>
                    <button type="button" id="hyt-map-sheet-close" class="hyt-map-clear" style="margin: 0;">Close</button>
                </div>
                <div id="hyt-map-sheet-body" class="hyt-map-sheet-body"></div>
            </div>
        </div>

        <div id="hyt-done-panel" role="tabpanel" aria-labelledby="hyt-tab-done" hidden>
            <div id="hyt-done-body" class="hyt-done"></div>
        </div>
`;

  var state = { tab: 'plan' };

  /* The page's one sentence about the roadmap. It follows the tab: the plan's copy over a map
     that does something else was the first wrong thing anyone read on this page. */
  var TABS = {
    plan: { panel: 'hyt-plan-panel', lede: 'data-lede-plan', hash: '' },
    map: { panel: 'hyt-map-panel', lede: 'data-lede-map', hash: '#map' },
    done: { panel: 'hyt-done-panel', lede: 'data-lede-done', hash: '#done' }
  };

  function showTab(which, opts) {
    var key = TABS[which] ? which : 'plan';
    var found = false;
    Object.keys(TABS).forEach(function (k) {
      var panel = document.getElementById(TABS[k].panel);
      if (!panel) return;
      found = true;
      panel.hidden = k !== key;
    });
    if (!found) return;
    Array.prototype.forEach.call(document.querySelectorAll('[data-rm-tab]'), function (b) {
      var on = b.getAttribute('data-rm-tab') === key;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    var lede = document.getElementById('hyt-rm-lede');
    if (lede) {
      var copy = lede.getAttribute(TABS[key].lede);
      if (copy) lede.textContent = copy;
    }
    state.tab = key;
    /* The URL belongs to the roadmap only while the map tab is the thing on screen. Painting the
       plan tab must not clear a section hash that the dock put there: a link to #saved opened the
       roadmap, this line wiped the hash, and the dock then had nothing left to open. */
    if (!opts || opts.writeUrl !== false) {
      try {
        if (key === 'plan') {
          if (String(location.hash || '') === '#map' || String(location.hash || '') === '#done') {
            history.replaceState(null, '', location.pathname + location.search);
          }
        } else {
          history.replaceState(null, '', TABS[key].hash);
        }
      } catch (e) { /* file:// */ }
    }
    /* The Connections tab is a map, and a map is read by looking at it: on that tab the page gives
       the viewport to the canvas and puts the caption above it away (see
       body.hyt-rm-on-map in roadmap-surface.css). The room is measured here rather than written in
       a stylesheet, because the two things it depends on - the bar's height and the phone's dock -
       are measured by the shell that draws them, and a literal would be wrong on the first screen
       whose bar wrapped. */
    /* The page that IS the roadmap gives the map the viewport. The dashboard mounts this same
       surface inside its Roadmap section, where the map is one block among others and the section
       head belongs to the dashboard, not to this page: there the tab changes what is drawn and
       nothing else. The public page says which it is with data-rm-page on its body. */
    var ownPage = !!(document.body && document.body.hasAttribute('data-rm-page'));
    if (document.body && ownPage) document.body.classList.toggle('hyt-rm-on-map', key === 'map');
    if (key === 'map' && ownPage) sizeMap(); else releaseMap();
    /* the map module builds on this and on nothing else, so a surface mounted somewhere with no
       map module (or one that has not loaded yet) is still a working set of tabs */
    document.dispatchEvent(new CustomEvent('hyt:roadmap-tab', { detail: { tab: state.tab } }));
  }

  /* How much room the map has, measured from the page it is on.
     The panel starts under the tab row and has to end above the phone's dock, so the number is
     viewport - tabs.bottom - dock - inset - a small gap. A map that stopped 380px short of the
     bottom of a 1337-wide screen (the old clamp) is the wasted band this replaces; a map taller
     than the viewport is the same waste at the other end. */
  function sizeMap() {
    var panel = document.getElementById('hyt-map-panel');
    if (!panel || panel.hidden) return;
    var tabs = document.querySelector('.hyt-rm-tabs');
    var vv = window.visualViewport;
    var viewH = vv ? vv.height + (vv.offsetTop || 0) : window.innerHeight;
    var top = tabs ? Math.round(tabs.getBoundingClientRect().bottom) : 0;
    var css = window.getComputedStyle(document.documentElement);
    var dockH = parseFloat(css.getPropertyValue('--hyt-dock-h')) || 0;
    var dockInset = parseFloat(css.getPropertyValue('--hyt-dock-inset')) || 0;
    /* the dock is a phone's; on a wide screen it is a rail on the left and reserves nothing at
       the bottom, so the room is the whole remaining height */
    var reserve = window.matchMedia && window.matchMedia('(max-width: 860px)').matches
      ? dockH + dockInset + 24
      : 8;
    var room = Math.round(viewH - top - reserve);
    panel.style.setProperty('--hyt-map-h', Math.max(280, room) + 'px');
    /* the canvas just changed size, so the view that was fitted to the old box is re-fitted */
    /* The canvas just changed size, so a view fitted to the old box is re-fitted. On a phone it is
       not: fitting every card into 375px drew the whole map at 30% with the words inside the cards
       cut off, which is a map you cannot read rather than one that fills the screen. There the
       canvas keeps the view the map module chose, and the zoom controls are how a thumb moves. */
    var map = window.HYT_ROADMAP_MAP;
    if (map && typeof map.fit === 'function' && window.innerWidth >= 720) map.fit();
  }

  function releaseMap() {
    var panel = document.getElementById('hyt-map-panel');
    if (panel) panel.style.removeProperty('--hyt-map-h');
  }

  /* Measured again whenever the room can change: a resize, a rotation, the phone's keyboard, and
     the dock being drawn a moment after the page. */
  var mapWatch = false;
  function watchMapRoom() {
    if (mapWatch) return;
    mapWatch = true;
    var run = function () {
      if (!document.body || !document.body.classList.contains('hyt-rm-on-map')) return;
      if (window.requestAnimationFrame) window.requestAnimationFrame(sizeMap); else sizeMap();
    };
    window.addEventListener('resize', run);
    window.addEventListener('scroll', run, { passive: true });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', run);
      window.visualViewport.addEventListener('scroll', run);
    }
    /* the dock and the bar are measured by the shell a moment after the page, so the room is taken
       again once they have a height rather than trusting the first read */
    [80, 400, 1200].forEach(function (ms) { window.setTimeout(run, ms); });
  }

  function wireTabs() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-rm-tab]'), function (b) {
      if (b.getAttribute('data-hyt-wired')) return;
      b.setAttribute('data-hyt-wired', '1');
      b.addEventListener('click', function () { showTab(b.getAttribute('data-rm-tab')); });
      b.addEventListener('keydown', function (ev) {
        if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft' && ev.key !== 'Home' && ev.key !== 'End') return;
        ev.preventDefault();
        var order = Object.keys(TABS);
        var at = order.indexOf(b.getAttribute('data-rm-tab'));
        if (at < 0) at = 0;
        var nextKey = ev.key === 'Home' ? order[0]
          : (ev.key === 'End' ? order[order.length - 1]
            : order[(at + (ev.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length]);
        showTab(nextKey);
        var next = document.querySelector('[data-rm-tab].is-active');
        if (next) next.focus();
      });
    });
  }

  /* Mount into a root element. Runs synchronously, at parse time on both pages, because the two
     modules behind it boot on DOMContentLoaded and look their ids up by name: the ids have to
     exist before they run. */
  function mount(root) {
    watchMapRoom();
    var host = root || document.getElementById('hyt-roadmap-surface');
    if (!host) return null;
    if (!host.firstChild) host.innerHTML = MARKUP;
    wireTabs();
    showTab(/^#done/.test(String(location.hash || '')) ? 'done'
      : (/^#map/.test(String(location.hash || '')) ? 'map' : 'plan'), { writeUrl: false });
    /* A surface mounted inside a section that is hidden at boot measures zero, and both modules
       behind it lay themselves out from that measurement. Watch the root instead of guessing when
       it becomes visible: the first time it has width, tell the page to re-measure. */
    if (window.ResizeObserver && !host.getAttribute('data-hyt-sized')) {
      host.setAttribute('data-hyt-sized', '1');
      var lastW = 0, wasHidden = false, fitted = false;
      try {
        new ResizeObserver(function (entries) {
          var w = Math.round((entries[0] && entries[0].contentRect ? entries[0].contentRect.width : 0));
          if (w === 0) wasHidden = true;
          if (w > 0 && lastW === 0) {
            window.dispatchEvent(new Event('resize'));
            /* Mounted hidden, the plan had nothing to measure and opened at its fallback zoom.
               Once it has a real width, fit it the way the public page's opening view fits -
               but only the first time, so a person who has arranged their own view keeps it. */
            if (wasHidden && !fitted) {
              fitted = true;
              setTimeout(function () {
                /* the same opening view the page itself uses, not a fit of my own choosing */
                if (window.HYT_ROADMAP && typeof window.HYT_ROADMAP.freshView === 'function') window.HYT_ROADMAP.freshView();
              }, 320);
            }
          }
          lastW = w;
        }).observe(host);
      } catch (e) { /* no observer, no re-measure; the surface still renders */ }
    }
    return host;
  }

  /* ── the summary contract ────────────────────────────────────────────────────
     A dashboard needs three or four figures above the surface, and this module is the only thing
     that knows what is on the plan. summary() answers with at most four { label, value, basis }
     and returns [] when there is no plan at all - absence, never a row of zeros, and never a
     figure it had to guess.

     What it deliberately does NOT report: progress. A plan's steps carry no completion record
     (nothing marks a box done), so "3 of 8 done" would be a number this product cannot produce.
     Track, how many steps, and which step the plan starts at are what the records hold. */
  function summary() {
    var R = window.HYT_ROADMAP;
    var st = R && R.state;
    if (!st || !st.ids || !st.ids.length) return [];
    var host = document.getElementById('hyt-roadmap-surface');
    /* The first box on the canvas, read off the box itself. This asked for `.hyt-cv-node`, a class
       no box has carried since the canvas was rewritten: the figure was therefore never printed,
       on this page or on the dashboard's roadmap section, and the "next step" card sat at a dash
       for every plan that has a first step. The box's own title is the label. */
    var first = host ? host.querySelector('#hyt-graph .hyt-node-title') : null;
    var firstLabel = first ? String(first.textContent || '').replace(/\s+/g, ' ').trim() : '';
    var out = [];
    /* The best figure on this dashboard, and the one that was refused last night: a box marked
       done is a stored record (state.done[id] with the day and whatever the student attached),
       so the count comes from roadmap-graph's own rule for what done means, not from a guess
       here. Null when the plan holds no box that can be marked, and then it is not printed. */
    var prog = (typeof R.progress === 'function') ? R.progress() : null;
    if (prog) {
      out.push({ label: 'boxes done', value: prog.done + ' of ' + prog.total, basis: '' });
    }
    /* The track's own name, not its slug: "ai-deeplearning" is a storage key and a student
       reads words. The name comes from the label registry the rest of the page names tracks
       with - the same function behind the track selector - so this card cannot disagree with
       the selector beside it, and it never title-cases a slug of its own.
       Not family(): the ladder's family name is a wider thing than the track ("Data Science
       and AI" answers for more than one track), and this card says "track". */
    if (st.track) {
      /* The canvas owns the words for a track, and it knows one thing the label registry cannot:
         a plan can be stored under the ladder's own family id ("data-ai"), whose name is "Data
         Science and AI". The registry only title-cases the slug, so this card read "Data AI"
         beside a canvas band that read "Data Science and AI". The canvas's own label wins where
         it has one; the registry is still the answer for a plain course track. */
      var trackName = (window.HYT_ROADMAP && typeof window.HYT_ROADMAP.trackLabel === 'function')
        ? window.HYT_ROADMAP.trackLabel(st.track) : '';
      if (!trackName && window.HYT_LABELS && typeof window.HYT_LABELS.trackLabel === 'function') {
        trackName = window.HYT_LABELS.trackLabel(st.track);
      }
      out.push({ label: 'track', value: trackName || st.track, basis: '' });
    }
    /* the first box is where the plan starts, which is the next thing to do; a box whose label
       cannot be read is left out rather than printed as an empty figure */
    if (firstLabel) out.push({ label: 'next step', value: firstLabel.slice(0, 48), basis: '' });
    return out.slice(0, 4);
  }

  /* ── the plan chips ──────────────────────────────────────────────────────────
     One chip per roadmap the account holds: the track's own name and how far it has got,
     the current one marked, and one "New" that sends the reader to the track menu. The list
     is the account's own (GET /roadmaps), so a plan abandoned in the menu stops appearing
     here without a second store to keep in step, and a chip opens the plan the graph module
     already knows how to switch to. */
  var plansState = { timer: 0, busy: false };

  function plansToken() {
    try { return window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || ''; } catch (e) { return ''; }
  }
  function plansBase() {
    var b = window.HYT_API_BASE;
    if (b === undefined || b === null || b === '') b = '/api/v1';
    return String(b).replace(/\/+$/, '');
  }
  function plansEsc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function plansName(track) {
    var R = window.HYT_ROADMAP;
    if (R && typeof R.trackLabel === 'function') {
      var label = R.trackLabel(track);
      if (label) return label;
    }
    return window.HYT_LABELS && typeof window.HYT_LABELS.trackLabel === 'function'
      ? window.HYT_LABELS.trackLabel(track) : String(track || '');
  }

  function paintPlans(rows, current) {
    var host = document.getElementById('hyt-rm-plans');
    if (!host) return;
    var html = '';
    (rows || []).forEach(function (r) {
      if (!r || r.empty || !r.track) return;
      var active = r.track === current;
      /* the folder's name is the plan's own, and a plan he has not named yet shows the track's
         name rather than nothing, so the list never has a blank row in it */
      var label = (active && window.HYT_ROADMAP && window.HYT_ROADMAP.folderName && window.HYT_ROADMAP.folderName())
        || r.folderName || plansName(r.track);
      html += '<button type="button" class="hyt-rm-plan' + (active ? ' is-active' : '') + '" data-plan="' + plansEsc(r.track) + '"'
        + ' aria-pressed="' + (active ? 'true' : 'false') + '" title="Open ' + plansEsc(label) + '">'
        + '<span class="hyt-rm-plan-name">' + plansEsc(label) + '</span>'
        + '<span class="hyt-rm-plan-count">' + plansEsc(Number(r.done) || 0) + '/' + plansEsc(Number(r.boxes) || 0) + '</span>'
        + '</button>';
    });
    html += '<button type="button" class="hyt-rm-plan hyt-rm-plan-new" id="hyt-rm-plan-new" title="Start another roadmap">New folder</button>';
    host.innerHTML = html;

    Array.prototype.forEach.call(host.querySelectorAll('[data-plan]'), function (b) {
      b.addEventListener('click', function () {
        var track = b.getAttribute('data-plan');
        var R = window.HYT_ROADMAP;
        if (!R || typeof R.openTrack !== 'function') return;
        if (R.state && R.state.track === track) { announceOnce('You are on ' + plansName(track) + ' already.'); return; }
        R.openTrack(track);
        announceOnce('Opened ' + plansName(track) + '.');
        refreshPlans();
      });
    });
    var fresh = document.getElementById('hyt-rm-plan-new');
    if (fresh) {
      fresh.addEventListener('click', function () {
        /* A folder is a roadmap he names, and a roadmap is a track's ladder: the name comes first,
           then the track, and the two together are the plan. */
        var name = '';
        try { name = window.prompt('Name this roadmap', '') || ''; } catch (e) { name = ''; }
        name = String(name).trim().slice(0, 80);
        if (!name) return;
        pendingFolder = name;
        var sel = document.getElementById('hyt-rm-track');
        if (sel) { try { sel.focus(); } catch (e) {} }
        announceOnce('Now pick the track "' + name + '" follows.');
      });
    }
  }

  /* The name is applied to the plan the track menu opens, a beat after it opens it: changeTrack
     loads the track's own plan, so naming it before the switch would name the plan being left. */
  var pendingFolder = '';
  document.addEventListener('change', function (e) {
    if (!e.target || e.target.id !== 'hyt-rm-track' || !pendingFolder) return;
    var name = pendingFolder;
    pendingFolder = '';
    setTimeout(function () {
      if (window.HYT_ROADMAP && typeof window.HYT_ROADMAP.setFolderName === 'function') {
        window.HYT_ROADMAP.setFolderName(name);
      }
      refreshPlans();
    }, 400);
  });

  function announceOnce(text) {
    var el = document.getElementById('hyt-rm-status');
    if (el) el.textContent = text;
  }

  function refreshPlans() {
    var host = document.getElementById('hyt-rm-plans');
    if (!host) return;
    var token = plansToken();
    if (!token) { host.innerHTML = ''; return; }
    if (plansState.busy) return;
    plansState.busy = true;
    fetch(plansBase() + '/roadmaps', { headers: { Authorization: 'Bearer ' + token }, credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (body) {
        var current = window.HYT_ROADMAP && window.HYT_ROADMAP.state ? window.HYT_ROADMAP.state.track : '';
        var rows = (body && body.roadmaps ? body.roadmaps : []).filter(function (r) { return r && !r.empty && r.track; });
        /* The list row carries the plan's numbers, not its name: the name is inside the plan, so
           it is read from there. One read per roadmap, and the list is short by nature - a person
           has as many roadmaps as tracks they are working towards. */
        return Promise.all(rows.slice(0, 8).map(function (r) {
          if (r.track === current && window.HYT_ROADMAP && window.HYT_ROADMAP.folderName && window.HYT_ROADMAP.folderName()) {
            r.folderName = window.HYT_ROADMAP.folderName();
            return r;
          }
          return fetch(plansBase() + '/roadmap?track=' + encodeURIComponent(r.track), { headers: { Authorization: 'Bearer ' + token }, credentials: 'omit' })
            .then(function (res) { return res.ok ? res.json() : null; })
            .then(function (one) {
              r.folderName = one && one.roadmap && one.roadmap.folderName ? one.roadmap.folderName : '';
              return r;
            })
            .catch(function () { return r; });
        })).then(function (withNames) {
          paintPlans(withNames, current);
        });
      })
      .catch(function () { /* no read, no chips: an empty strip claims nothing */ })
      .then(function () { plansState.busy = false; });
  }

  function schedulePlans() {
    clearTimeout(plansState.timer);
    plansState.timer = setTimeout(refreshPlans, 700);
  }

  /* the count on a chip follows the plan: the save badge changes on every write, so it is the one
     signal that means "something was saved" without the graph having to publish an event */
  function watchPlans() {
    var host = document.getElementById('hyt-rm-plans');
    if (!host) return;
    refreshPlans();
    var badge = document.getElementById('hyt-save-state');
    if (badge && window.MutationObserver) {
      new MutationObserver(schedulePlans).observe(badge, { childList: true, characterData: true, subtree: true });
    }
    document.addEventListener('hyt:roadmap-saved', schedulePlans);
    document.addEventListener('hyt:roadmap-tab', schedulePlans);
  }

  window.HYT_ROADMAP_SURFACE = {
    mount: mount,
    showTab: showTab,
    tab: function () { return state.tab; },
    markup: function () { return MARKUP; },
    /* the contract, in the shape the page calls it with */
    summary: summary,
    update: function () {
      if (window.HYT_ROADMAP && typeof window.HYT_ROADMAP.render === 'function') window.HYT_ROADMAP.render();
      return summary();
    },
    destroy: function () {
      var host = document.getElementById('hyt-roadmap-surface');
      if (host) host.innerHTML = '';
    }
  };

  if (document.getElementById('hyt-roadmap-surface')) {
    mount();
    watchPlans();
  }
})();
