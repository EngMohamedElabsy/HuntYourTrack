/* HuntYourTrack · the dock, on every page, from one list
   ---------------------------------------------------------------------------
   One dock, drawn from js/dock-model.js, on every page of the site:

     signed out   the five public destinations
     signed in    those five, then the destinations of that account's dashboard

   The dock is a row of icon tiles that fits what the screen holds and scrolls
   sideways by dragging for the rest, so nothing is truncated and no tile is
   shrunk to fit. The control at the right end opens the sheet: every destination
   in the model, grouped, each row with a pin. A pinned destination moves to the
   right end of the dock, in the order it was pinned, and keeps a red pin badge
   there that unpins it when pressed.

   What this replaces: js/mobile-nav.js used to paint .mobile-bottom-nav with six
   hardcoded entries on the public pages, and js/mobile-shell.js painted a paged
   dock from the workspace markup on the three dashboard pages. The two were
   mutually exclusive, so a signed-in reader on the catalog had a dock that knew
   nothing about their dashboard. Both now stand down when this file has drawn
   the dock (see the two early returns added there).

   State lives in hyt_ui_prefs_v1, the store the settings rows already read and
   write: this file adds one field, dockPins, and never rewrites the object. The
   two rows that must keep working read the same store - sidebarMode (Sidebar
   style) and dockLabels (Dock labels) - and this dock honours dockLabels by
   showing or hiding the tile names.
*/
(function (window, document) {
  'use strict';

  var PREFS_KEY = 'hyt_ui_prefs_v1';
  var PINS_FIELD = 'dockPins';
  var REMOVED_FIELD = 'dockRemoved';
  var ROLE_FALLBACK_MS = 1400;   /* a stored session can land after first paint */

  /* The one destination that carries the unread count. The count itself is painted by the
     notifications store (catalog-store.js, paintDock), which owns the number and paints every
     surface that asks for it; this only asks again after drawing a tile. */
  var UNREAD_ITEMS = ['messages', 'support'];
  function isUnreadItem(item) { return UNREAD_ITEMS.indexOf(item.id) !== -1; }

  function paintUnread() {
    var N = window.HYT_NOTIFICATIONS;
    if (N && typeof N.paintDock === 'function') N.paintDock();
  }

  var PIN_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 4h6l-1.2 5.4 2.7 2.6H13v6l-1 2-1-2v-6H7.5l2.7-2.6z"/></svg>';

  /* the pinned badge on a dock tile. Inline, so the dock's stylesheet stays with its own lane */
  /* A minus, not a bin. This control takes a destination off the reader's dock; the page it
   points at is untouched, and Restore in the same sheet puts it back where the model had it.
   A bin lid, a bin body and a bin handle is the one glyph that means the page itself is gone,
   so on a list of Home, Courses and Jobs it said something stronger than the press does.
   At 15px the ring keeps the dash reading as a control rather than a bullet, and both are
   stroke-only in currentColor, so the glyph holds its shape in every palette. */
  var REMOVE_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="M8 12h8"/></svg>';
  var RESTORE_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 10a8 8 0 1 1 2.3 6.4"/><path d="M4 4v6h6"/></svg>';

  /* The badge is a state mark, not an alert: red already means a notification or a count on this
     product, so the pinned badge wears the palette's accent and the same ink the sheet's pressed
     pin uses, and the two read as the same control. It sits in the tile's top-right corner and is
     smaller than the mark it annotates, because at 19px it landed on the glyph itself: on a 48px
     tile it covered 4x12px of the CV document, the support bubble and the gear. The badge keeps its
     place in the bar - it is the only sign a tile is pinned and the only way to unpin it without
     opening the sheet - so it moves off the ink rather than off the bar. */
  /* 24px is the smallest target a finger should have to hit, and a 24px disc on a 48px tile would
     sit on the glyph again. So the mark stays 16px and the target is 24: the box is 24 with 4px of
     padding on the inner edges, so the disc stays flush in the tile's corner and the extra 8px of
     target runs down and left inside the tile instead of outside the row where nothing can be
     pressed. The focus ring follows the 24px target, which is the thing being pressed. */
  var BADGE_STYLE = ' style="position:absolute;top:0;right:0;width:24px;height:24px;padding:0 0 8px 8px;' +
    'box-sizing:border-box;background-clip:content-box;' +
    'display:flex;align-items:center;justify-content:center;border:0;border-radius:999px;' +
    'background-color:var(--color-primary);color:var(--color-primary-ink,var(--neutral-0));box-shadow:var(--shadow-xs);cursor:pointer;z-index:3;line-height:0"';

  function model() { return window.HYT_DOCK_MODEL || null; }

  /* ── the store ──────────────────────────────────────────────────────────── */
  function readPrefs() {
    try {
      var raw = localStorage.getItem(PREFS_KEY);
      return raw ? (JSON.parse(raw) || {}) : {};
    } catch (e) { return {}; }
  }
  function readPrefsSafe() { var p = readPrefs(); return p && typeof p === 'object' ? p : {}; }

  function pins() {
    var list = readPrefsSafe()[PINS_FIELD];
    return Array.isArray(list) ? list.filter(function (k) { return typeof k === 'string'; }) : [];
  }

  /* A destination the reader removed. Kept beside dockPins in the same store: a removal that lived
     only in this page's memory would come back on the next render, and the defaults would put it
     back on the next load, which is the opposite of what the control says. */
  function removed() {
    var list = readPrefsSafe()[REMOVED_FIELD];
    return Array.isArray(list) ? list.filter(function (k) { return typeof k === 'string'; }) : [];
  }
  function writeRemoved(list) {
    var prefs = readPrefsSafe();
    prefs[REMOVED_FIELD] = list;
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) {}
  }

  /* read-modify-write, so a pin never drops a field the settings panel wrote */
  function writePins(list) {
    var prefs = readPrefsSafe();
    prefs[PINS_FIELD] = list;
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) {}
  }

  function labelsOn() {
    var v = readPrefsSafe().dockLabels;
    return v === undefined || v === null || v === 'on' || v === true;
  }

  /* ── the list ───────────────────────────────────────────────────────────── */
  function role() { var m = model(); return m ? m.role() : ''; }

  function publicItems() { var m = model(); if (!m) return []; return (typeof m.public === 'function' ? m.public() : m.public).slice(); }

  /* Every role reads the same five public destinations. The student list used to drop the public
     Jobs entry because the student role carried a Jobs tile of its own; that tile is gone (it was
     the one role-dock entry that opened a page the top bar already links), so the sheet's Site
     group lists Jobs once for every role instead of twice for the employer and the admin. */
  function publicItemsFor(r) {
    return publicItems();
  }
  function roleItems(r) { var m = model(); return m && r ? tagRole(m.items(r)) : []; }

  /* A role item is keyed by its role even when it carries an href: the student's Jobs
     entry is a section of their dashboard that happens to open jobs.html, and keying it
     as a site entry made the sheet list Jobs twice and let one pin hide the other. */
  function keyOf(r, item) { return (r && item.__role ? r : 'site') + ':' + item.id; }

  /* role items are tagged with their role when the list is read, so keyOf does not have
     to guess from the shape of the item */
  function tagRole(items) {
    return items.map(function (i) { var c = {}; for (var k in i) c[k] = i[k]; c.__role = true; return c; });
  }

  /* a role entry that opens the same page as a public entry is the same destination */
  function hrefKey(href) { return String(href || '').replace(/^(\.\.\/)+/, '').replace(/^pages\//, ''); }
  function dedupe(list) {
    var seenHref = {};
    return list.filter(function (i) {
      if (!i.href) return true;
      var k = hrefKey(i.href);
      if (seenHref[k]) return false;
      seenHref[k] = true;
      return true;
    });
  }

  /* On the role's own page, is this that page? The dock has to answer it, because the
     side dock on a workspace page carries only that workspace's marks and the phone
     bar has to say the same thing. */
  function onRolePage(r) {
    var m = model();
    if (!r || !m || typeof m.pageOf !== 'function') return false;
    var page = m.pageOf(r) || '';
    return !!page && here() === page.slice(page.lastIndexOf('/') + 1);
  }

  /* The defaults are what a reader gets before pinning anything. On the role's own page
     they are that workspace's own marks, which is what the side dock already carries
     there: a signed-in admin on admin.html used to be offered Home / Courses /
     Internships / Jobs / Roadmap and not one console section, and the nine tiles did
     not fit a phone either. Anywhere else they are the five public destinations plus
     the dashboard's first marks. Everything left over is in All, so nothing is lost. */
  function defaultsFor(r) {
    if (r && onRolePage(r)) {
      var m = model();
      var own = roleItems(r)
        .filter(function (i) { return i.id !== 'settings' && i.group !== 'Account'; });
      /* A role can name what leads its own row (see leadFor in the model). The named ones keep
         the order they are named in and the rest follow in the sheet's order, so a destination
         moves to the bar without the sheet's groups reordering underneath it. */
      var lead = m && m.leadFor ? m.leadFor(r) : [];
      if (lead.length) {
        var byId = {};
        own.forEach(function (i) { byId[i.id] = i; });
        own = lead.map(function (id) { return byId[id]; }).filter(Boolean)
          .concat(own.filter(function (i) { return lead.indexOf(i.id) < 0; }));
      }
      return own.slice(0, 5);
    }
    var list = publicItemsFor(r);
    if (!r) return list;
    var m = model();
    var shortOf = m && m.shortOf ? m.shortOf : function (l) { return l; };
    /* The site's destinations lead the row and the reader's own follow them: the dock is how a
     * phone moves around the site, so on a site page the site's links are what a reader sees at
     * rest, and their own pages are one swipe (or one tap on All) away.
     *
     * What the row may not do is drop a destination for want of room. It scrolls, so a tile that
     * does not fit is a swipe away and the sheet lists every destination besides; the only thing
     * that keeps a destination off the row is a name two of them share, and then the sheet still
     * carries both. This used to cap the reader's own at four, and the cap was what silently took
     * a student's CV & ATS off the row the moment a fifth destination existed - a destination
     * dropped rather than pushed out of sight. There is no cap now: if a row cannot hold what it
     * is given, it scrolls. */
    var taken = {};
    list.forEach(function (i) { taken[shortOf(i.label)] = true; });
    var mine = roleItems(r)
      .filter(function (i) { return i.id !== 'settings' && i.group !== 'Account'; })
      .filter(function (i) { return !taken[shortOf(i.label)]; });
    return list.concat(mine);
  }

  function allFor(r) { return dedupe(publicItemsFor(r).concat(roleItems(r))); }

  /* the dock's contents: the defaults in model order, then the pinned destinations
     at the right end, in the order they were pinned. A pin is the reader asking to
     keep a destination at the far end of the row, so it arrives there instead of
     pushing the row sideways from the left. */
  function dockItems(r) {
    var all = allFor(r), defaults = dedupe(defaultsFor(r));
    var byKey = {};
    all.forEach(function (i) { byKey[keyOf(r, i)] = i; });
    var pinList = pins(), gone = removed();
    var out = [], seen = {};
    /* A default destination keeps its place whether or not it carries a pin. It used to leave
       the defaults and be appended at the right end the moment it was pinned, and that move is
       what shrank the row: re-ordering changes where the tile boundaries fall, so the same eight
       destinations could fit five tiles before the pin and only four after it (measured at 360:
       track 281 of 440 before, 231 of 440 after, with the first tile 48px and the fourth 51px).
       Pinning a destination that is already on the dock is a mark on the tile, not a move. */
    defaults.forEach(function (i) {
      var k = keyOf(r, i);
      if (seen[k] || gone.indexOf(k) !== -1) return;
      seen[k] = true;
      out.push({ key: k, item: i, pinned: pinList.indexOf(k) !== -1 });
    });
    pinList.forEach(function (k) {
      var item = byKey[k];
      if (!item || seen[k] || gone.indexOf(k) !== -1) return;
      seen[k] = true;
      out.push({ key: k, item: item, pinned: true });
    });
    return out;
  }

  /* ── paths ──────────────────────────────────────────────────────────────── */
  function inPages() {
    if (window.HYT_SITE_ROOT) return false;
    return /\/pages\//.test(location.pathname);
  }
  function here() { return location.pathname.split('/').pop() || 'index.html'; }

  /* a destination's address from the page we are on, and the section it names */
  function targetOf(r, item) {
    var m = model();
    if (item.href) return inPages() ? (item.href.indexOf('pages/') === 0 ? item.href.slice(6) : '../' + item.href) : item.href;
    var page = m ? m.pageOf(r) : '';
    if (!page) return '#';
    var file = page.slice(6);
    if (here() === file) return '#' + item.id;
    return inPages() ? file + '#' + item.id : page + '#' + item.id;
  }
  function onOwnPage(r, item) {
    var m = model();
    if (!m || item.href) return false;
    return here() === m.pageOf(r).slice(6);
  }

  /* ── icons ──────────────────────────────────────────────────────────────── */
  /* The internship drawing is the wide, flat one, so at the dock's 18px box its ink stood 10.7px
     tall beside neighbours at 12.7: the mark the reader called light. It gets the same treatment the
     top bar gives it - a floor on the shorter side - which scales the drawing and its stroke
     together and leaves the path alone. The box does not grow, so the row's geometry is untouched. */
  function fitIcon(svg) {
    if (!svg || svg.getAttribute('data-hyt-fit') === '1') return;
    var bb;
    try { bb = svg.getBBox(); } catch (e) { return; }
    var longest = Math.max(bb.width, bb.height);
    if (!(longest > 1)) return;
    var perUnit = 19 / longest;
    var host = svg.closest ? svg.closest('.hyt-dock-tile') : null;
    var label = host ? (host.getAttribute('aria-label') || '') : '';
    if (/internship/i.test(label)) {
      var shorter = Math.min(bb.width, bb.height) * perUnit;
      if (shorter < 17 && Math.min(bb.width, bb.height) > 1) {
        perUnit = Math.min(17 / Math.min(bb.width, bb.height), 24 / longest);
      }
    }
    var side = 24 / perUnit;
    var cx = bb.x + bb.width / 2, cy = bb.y + bb.height / 2;
    var r = function (n) { return Math.round(n * 1000) / 1000; };
    svg.setAttribute('viewBox', [r(cx - side / 2), r(cy - side / 2), r(side), r(side)].join(' '));
    svg.setAttribute('stroke-width', r(2 / perUnit));
    svg.style.strokeWidth = r(2 / perUnit) + 'px';
    svg.setAttribute('width', 24);
    svg.setAttribute('height', 24);
    svg.setAttribute('data-hyt-fit', '1');
  }

  /* ── render ─────────────────────────────────────────────────────────────── */
  var state = { sheet: null, all: null, track: null, animating: false, drag: null, sheetPushed: false };

  function tileHtml(r, entry) {
    var m = model();
    var item = entry.item;
    var href = targetOf(r, item);
    var tag = onOwnPage(r, item) ? 'button' : 'a';
    var attrs = tag === 'a'
      ? 'href="' + href + '"'
      : 'type="button" data-section="' + item.id + '"';
    var active = onOwnPage(r, item) && ((location.hash || '').replace(/^#/, '') || '') === item.id;
    var label = item.label.replace(/"/g, '&quot;');
    /* a pinned destination says so on the tile itself: a red pin in its active state,
       pressable, so it can be unpinned from the dock without opening the sheet */
    /* a span, not a button: a button inside the tile's own button or anchor is invalid
       nesting, and the parser lifts it out of the tile. The press is handled by the dock's
       click listener, which cancels the tile's navigation first. */
    var badge = entry.pinned
      ? '<span class="hyt-dock-pin-badge" role="button" tabindex="0" data-pin-key="' + entry.key + '" aria-pressed="true"' +
        ' aria-label="Unpin ' + label + '" title="Pinned - press to unpin"' + BADGE_STYLE + '>' + PIN_ICON + '</span>'
      : '';
    /* Messages carries the same count the bell carries. The bell read two and this tile read
       nothing, so an unread message was invisible to anyone who did not happen to look up at the
       bar - two surfaces over one number, which is the fault that lets them disagree. The number
       comes from the notifications store, which is the only place that counts it; this tile prints
       it and paints no answer of its own. */
    var isMessages = isUnreadItem(item);
    var count = isMessages ? '<span class="hyt-dock-count" hidden></span>' : '';
    return '<' + tag + ' class="hyt-dock-tile sys-press' + (active ? ' is-active' : '') + (entry.pinned ? ' is-pinned' : '') + '"' + ' data-key="' + entry.key + '"' +
      ' ' + attrs +
      (isMessages ? ' data-dock-unread="1" data-label="' + label + '"' : '') +
      ' style="position:relative;"' +
      ' aria-label="' + label + '">' +
      '<span class="hyt-dock-ico" aria-hidden="true">' + (item.icon || '') + '</span>' +
      '<span class="hyt-dock-name">' + (m && m.shortOf ? m.shortOf(item.label) : item.label) + '</span>' +
      count +
      badge +
      '</' + tag + '>';
  }

  /* The tile for the section that is showing is the one marked active. selectSection
     pushes the hash with pushState, which fires no hashchange, so the dock would keep
     pointing at whichever section it drew on load: it paints the state itself. */
  function paintActive(sec) {
    document.querySelectorAll('.hyt-dock-tile[data-section]').forEach(function (t) {
      var on = t.getAttribute('data-section') === sec;
      t.classList.toggle('is-active', on);
      if (on) { t.setAttribute('aria-current', 'true'); } else { t.removeAttribute('aria-current'); }
    });
  }

  /* Every row on the sheet is in exactly one state, and the row shows only the controls that
     apply to it: on the dock because the model gives it to everyone (take it off), pinned to
     the right end by the reader (unpin, take it off), not on the dock yet (pin, take it off),
     removed (put it back). A default destination used to be drawn with an unpressed pin, which
     said "not pinned" about a destination that was plainly on the dock. */
  function sheetRow(r, item, mode) {
    var key = keyOf(r, item);
    var label = item.label.replace(/"/g, '&quot;');
    var href = targetOf(r, item);
    var tag = onOwnPage(r, item) ? 'button' : 'a';
    var controls;
    if (mode === 'removed') {
      controls = '<button type="button" class="hyt-dock-restore" data-restore-key="' + key + '"' +
        ' style="width:auto;padding:0 10px;display:inline-flex;align-items:center;gap:6px"' +
        ' aria-label="Restore ' + label + '" title="Put it back on the dock">' + RESTORE_ICON +
        '<span class="hyt-dock-restore-word">Restore</span></button>';
    } else if (mode === 'onDock') {
      controls = '<button type="button" class="hyt-dock-remove" data-remove-key="' + key + '"' +
        ' aria-label="Remove ' + label + ' from the dock" title="Take it off the dock">' + REMOVE_ICON + '</button>';
    } else {
      var pinned = mode === 'pinned';
      controls = '<button type="button" class="hyt-dock-pin" data-pin-key="' + key + '" aria-pressed="' + (pinned ? 'true' : 'false') + '"' +
        ' aria-label="' + (pinned ? 'Unpin ' : 'Pin ') + label + '"' +
        ' title="' + (pinned ? 'Pinned. Press to unpin.' : 'Pin to the dock') + '">' + PIN_ICON + '</button>' +
        '<button type="button" class="hyt-dock-remove" data-remove-key="' + key + '"' +
        ' aria-label="Remove ' + label + ' from the dock" title="Take it off the dock">' + REMOVE_ICON + '</button>';
    }
    return '<div class="hyt-dock-sheet-row" data-key="' + key + '">' +
      '<' + tag + ' class="hyt-dock-sheet-go"' + (tag === 'a' ? ' href="' + href + '"' : ' type="button" data-section="' + item.id + '"') + '>' +
        '<span class="hyt-dock-ico" aria-hidden="true">' + (item.icon || '') + '</span>' +
        '<span class="hyt-dock-sheet-label">' + item.label + '</span>' +
      '</' + tag + '>' +
      controls +
      '</div>';
  }

  function groupsFor(r) {
    var docked = dockItems(r), onDock = {};
    docked.forEach(function (e) { onDock[e.key] = true; });
    var pinList = pins(), defaultSet = {};
    dedupe(defaultsFor(r)).forEach(function (i) { defaultSet[keyOf(r, i)] = true; });

    var out = [];
    /* On the dock: what the model gives every reader of this role, whether or not the reader has
       ever pinned anything. A fresh profile has no dockPins at all, so these are present, not
       pinned, and the sheet says so. */
    var present = docked.filter(function (e) {
      return defaultSet[e.key] && pinList.indexOf(e.key) === -1;
    }).map(function (e) { return e.item; });
    if (present.length) out.push({ name: 'On the dock', items: present, mode: 'onDock' });

    /* Pinned: the destinations the reader pinned to the right end. */
    var pinnedItems = docked.filter(function (e) { return pinList.indexOf(e.key) !== -1; })
      .map(function (e) { return e.item; });
    if (pinnedItems.length) out.push({ name: 'Pinned', items: pinnedItems, mode: 'pinned' });

    var rest = [{ name: 'Site', items: publicItemsFor(r) }];
    if (r) {
      var seenHref = {};
      publicItemsFor(r).forEach(function (i) { if (i.href) seenHref[hrefKey(i.href)] = true; });
      var mine = roleItems(r).filter(function (i) { return !(i.href && seenHref[hrefKey(i.href)]); }), order = [], map = {};
      mine.forEach(function (i) {
        var g = i.group || 'Dashboard';
        if (!map[g]) { map[g] = { name: g, items: [] }; order.push(map[g]); }
        map[g].items.push(i);
      });
      rest = rest.concat(order);
    }
    out = out.concat(rest);

    /* Everything not on the dock is one pin away; anything on it is not listed twice. The Removed
       group is the way back: a destructive control with no undo is a demo that breaks when
       someone presses it. It sits at the bottom, and it is not drawn at all when empty. */
    var gone = removed();
    out = out.map(function (g) {
      if (g.mode) return g;
      g.items = g.items.filter(function (i) {
        var k = keyOf(r, i);
        if (gone.indexOf(k) !== -1) return false;
        if (onDock[k]) return false;
        return true;
      });
      return g;
    }).filter(function (g) { return g.items.length; });
    /* The Removed group is read from the store, not from what the other groups dropped: a removed
       default destination was never listed in a group the filter above walks. */
    if (gone.length) {
      var everyItem = {};
      allFor(r).forEach(function (i) { everyItem[keyOf(r, i)] = i; });
      var goneItems = gone.map(function (k) { return everyItem[k]; }).filter(Boolean);
      if (goneItems.length) out.push({ name: 'Removed', items: goneItems, mode: 'removed' });
    }
    return out;
  }

  function renderSheet(r) {
    var host = state.sheet;
    if (!host) return;
    var html = '<div class="hyt-dock-sheet-head"><h2>All destinations</h2>' +
      '<button type="button" class="hyt-dock-sheet-close" aria-label="Close">&times;</button></div>' +
      '<div class="hyt-dock-sheet-body">' +
      groupsFor(r).map(function (g) {
        return '<div class="hyt-dock-sheet-group' + (g.mode === 'removed' ? ' is-removed' : '') + '"><h3>' + g.name + '</h3>' +
          g.items.map(function (i) { return sheetRow(r, i, g.mode || 'off'); }).join('') + '</div>';
      }).join('') + '</div>';
    host.innerHTML = html;
    host.querySelectorAll('svg').forEach(fitIcon);
  }

  function buildDock() {
    var r = role();
    var items = dockItems(r);
    var nav = document.createElement('nav');
    nav.id = 'hyt-dock';
    nav.className = 'hyt-dock';
    nav.setAttribute('aria-label', 'Site dock');
    nav.innerHTML =
      '<div class="hyt-dock-row">' +
        '<div class="hyt-dock-track" role="list">' + items.map(function (e) { return tileHtml(r, e); }).join('') + '</div>' +
      '</div>' +
      '<button type="button" class="hyt-dock-all" aria-expanded="false" aria-label="All destinations">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/></svg>' +
        '<span class="hyt-dock-name">All</span>' +
      '</button>';
    return nav;
  }

  /* the tile set changed: re-render the row in place and let it arrive */
  /* the pinned destinations sit at the right end of the row, so the row rests showing that
     end: a destination the reader pinned is always on screen instead of scrolled past */
  function revealPinned(track) {
    if (!track || !pins().length) return;
    track.scrollLeft = track.scrollWidth;
  }

  function rerender(animate) {
    var nav = document.getElementById('hyt-dock');
    if (!nav) return;
    var r = role();
    var track = nav.querySelector('.hyt-dock-track');
    if (!track) return;
    var before = {};
    Array.prototype.forEach.call(track.children, function (el, i) {
      var b = el.getBoundingClientRect();
      before[el.getAttribute('data-key')] = { x: b.left, y: b.top, w: b.width };
    });
    var items = dockItems(r);
    track.innerHTML = items.map(function (e) { return tileHtml(r, e); }).join('');
    Array.prototype.forEach.call(track.querySelectorAll('svg'), fitIcon);
    renderSheet(r);
    fitRow();
    revealPinned(track);
    paintUnread();
    if (!animate) return;
    /* FLIP: each tile that survived slides from where it was, each new one arrives
       scaled down and settles. Staggered, so the row reads as a set rearranging
       rather than a cut. A drag cancels this (see cancelAnimation). */
    state.animating = true;
    Array.prototype.forEach.call(track.children, function (el, i) {
      var key = el.getAttribute('data-key');
      var now = el.getBoundingClientRect();
      var old = before[key];
      /* a tile that survived slides from where it was; a new pin arrives from the right
         end of the row, which is where it now lives */
      var dx = old ? old.x - now.left : 26;
      var from = old ? 0.94 : 0.86;
      el.style.transition = 'none';
      el.style.transform = 'translateX(' + dx + 'px) scale(' + from + ')';
      el.style.opacity = old ? '1' : '0';
      window.setTimeout(function () {
        el.style.transition = 'transform 260ms cubic-bezier(0.22,1,0.36,1) ' + (i * 14) + 'ms, opacity 200ms linear ' + (i * 14) + 'ms';
        el.style.transform = 'translateX(0) scale(1)';
        el.style.opacity = '1';
      }, 16);
    });
    window.clearTimeout(state.animTimer);
    state.animTimer = window.setTimeout(function () {
      state.animating = false;
      Array.prototype.forEach.call(track.children, function (el) {
        el.style.transition = '';
        el.style.transform = '';
        el.style.opacity = '';
      });
    }, 420 + items.length * 14);
  }

  function cancelAnimation() {
    var nav = document.getElementById('hyt-dock');
    if (!nav) return;
    var track = nav.querySelector('.hyt-dock-track');
    if (!track) return;
    window.clearTimeout(state.animTimer);
    state.animating = false;
    Array.prototype.forEach.call(track.children, function (el) {
      el.style.transition = '';
      el.style.transform = '';
      el.style.opacity = '';
    });
  }

  /* ── the row's edges ───────────────────────────────────────────────────── */
  /* Two jobs, both about the row not lying to the eye.

     fitRow sets the row's width so it ends on a tile boundary. A tile sliced in half
     at rest does not read as "there is more, drag"; it reads as the dock clipping a
     bug. So the row is as wide as the whole tiles that fit, and the rest are one drag
     away.

     syncEdges marks the end that is scrolled off, so the row still says there is
     more: a fade at that end, over the tile that continues under the All control. */
  function rowParts() {
    var nav = document.getElementById('hyt-dock');
    if (!nav) return null;
    return {
      nav: nav,
      row: nav.querySelector('.hyt-dock-row'),
      track: nav.querySelector('.hyt-dock-track'),
      all: nav.querySelector('.hyt-dock-all')
    };
  }

  function syncEdges() {
    var p = rowParts();
    if (!p || !p.row || !p.track) return;
    var t = p.track;
    var more = t.scrollWidth - t.clientWidth;
    var hasMore = more > 1;
    p.row.classList.toggle('has-more-left', hasMore && t.scrollLeft > 1);
    p.row.classList.toggle('has-more-right', hasMore && t.scrollLeft < more - 1);
  }

  /* how much of the next tile shows at the row's right edge when the row runs out of room */
  var PEEK_PX = 18;

  function fitRow() {
    var p = rowParts();
    if (!p || !p.row || !p.track || !p.all) return;
    var nav = p.nav, track = p.track;
    var cs = window.getComputedStyle(nav);
    var padL = parseFloat(cs.paddingLeft) || 0;
    var padR = parseFloat(cs.paddingRight) || 0;
    var gap = parseFloat(cs.columnGap || cs.gap) || 0;
    /* the width the dock is allowed, not the width it happens to have: it shrinks to
       its content, so measuring its own box would let it shed a tile at a time */
    var maxW = parseFloat(cs.maxWidth) || window.innerWidth;
    var avail = Math.floor(maxW - padL - padR - p.all.offsetWidth - gap);
    var kids = Array.prototype.slice.call(track.children);
    if (!kids.length) return;

    /* Two things make this a loop rather than one measurement. A tile is as wide as
       its label, labels land on fractions of a pixel, and the first layout of a page
       can settle a label a pixel wider than the pass before it - so a width computed
       from one read can be a whole tile out. Each pass measures every tile once and
       sets the row to the right edge of the last tile that fits; the loop stops as
       soon as a pass would set the width it already has, which means the layout has
       stopped moving. */
    for (var pass = 0; pass < 4; pass++) {
      var rects = kids.map(function (el) { return el.getBoundingClientRect(); });
      var base = rects[0].left;
      var total = rects[rects.length - 1].right - base;
      var target = null;
      if (total <= avail) {
        target = null;                       /* every tile fits: the row is its content */
      } else {
        for (var i = 0; i < rects.length; i++) {
          if (rects[i].right - base <= avail) target = Math.ceil(rects[i].right - base);
          else break;
        }
        if (!target) target = avail;         /* not even one tile fits: the row is the width it has */
        else {
          /* The row used to end on a tile boundary, which is tidy and hides the fact that
             there is more: a student who pins a destination saw five tiles and an All
             control, with the sixth scrolled out of sight and nothing on screen saying so.
             Ending 18px into the next tile leaves a sliver of it showing, which is the
             affordance - a tile that is visibly cut off reads as continuing, where a fade
             over a dark card reads as nothing. The sliver is bounded by the space the row
             actually has, so a row that only just fits does not gain a scrollbar for it. */
          target = Math.min(avail, target + PEEK_PX);
        }
      }
      var current = track.style.width;
      if (target === null) {
        if (!current) break;                 /* already its content */
        track.style.flex = '';
        track.style.width = '';
        track.scrollLeft = 0;
        continue;
      }
      if (current === target + 'px') break;
      track.style.flex = '0 0 auto';
      track.style.width = target + 'px';
    }
    /* The peek is an 18px sliver of the next tile, which is what tells a student the row
       carries more than it shows. On a labelled row that sliver also cuts the next tile's
       name in half and leaves a fragment ("Fo", "Ov") standing against the All control,
       where it reads as a broken label rather than as a row that continues. The sliced tile
       keeps its icon sliver and drops the name the slice would show. */
    var edge = track.getBoundingClientRect().right;
    kids.forEach(function (el) {
      var r = el.getBoundingClientRect();
      el.classList.toggle('is-peek', r.left < edge - 1 && r.right > edge + 1);
    });
    syncEdges();
  }

  /* ── the sheet ──────────────────────────────────────────────────────────── */
  /* A sheet you can pull down. There is no other swipe-dismissed sheet in the product to copy -
     the dock row, the paged phone bar and the roadmap canvas are the only other drags and all of
     them are horizontal - so this follows the dock row's own feel: the sheet tracks the finger one
     to one and the release decides. A short flick, or a drag past a third of the sheet's height,
     dismisses it; anything less springs back, so a nudge made while reaching for a row does not
     lose the list. */
  function wireSheetDrag() {
    if (!state.sheet || state.sheet.__hytDragWired) return;
    state.sheet.__hytDragWired = true;
    var drag = null;
    state.sheet.addEventListener('pointerdown', function (e) {
      if (state.sheet.hidden) return;
      if (!(e.target.closest && e.target.closest('.hyt-dock-sheet-head'))) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      drag = { id: e.pointerId, y0: e.clientY, y: 0, t0: Date.now() };
      state.sheet.classList.add('is-dragging');
    });
    state.sheet.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      drag.y = Math.max(0, e.clientY - drag.y0);
      if (drag.y > 0 && e.cancelable) e.preventDefault();
      state.sheet.style.transform = 'translate(-50%, ' + drag.y + 'px)';
    });
    function end(e) {
      if (!drag || (e && e.pointerId !== undefined && e.pointerId !== drag.id)) return;
      var d = drag;
      drag = null;
      state.sheet.classList.remove('is-dragging');
      var h = state.sheet.getBoundingClientRect().height || 320;
      var flick = (Date.now() - d.t0) < 320 && d.y > 40;
      if (flick || d.y > h / 3) { closeSheet(); return; }
      state.sheet.style.transform = '';
    }
    state.sheet.addEventListener('pointerup', end);
    state.sheet.addEventListener('pointercancel', end);
  }

  function openSheet() {
    var r = role();
    if (!state.sheet) {
      state.sheet = document.createElement('section');
      state.sheet.id = 'hyt-dock-sheet';
      state.sheet.className = 'hyt-dock-sheet';
      state.sheet.setAttribute('role', 'dialog');
      state.sheet.setAttribute('aria-modal', 'true');
      state.sheet.setAttribute('aria-label', 'All destinations');
      state.sheet.hidden = true;
      document.body.appendChild(state.sheet);
      wireSheetDrag();
    }
    renderSheet(r);
    clearTimeout(sheetExitTimer);
    state.sheet.hidden = false;
    state.sheet.classList.remove('is-closing');
    state.sheet.style.transform = '';
    /* The sheet is in the layout; the class that runs its entrance is added on the next frame, so
       the animation has a start state to move from. [hidden] is display:none, so without this the
       sheet appeared between one frame and the next. */
    state.sheet.classList.remove('is-open');
    requestAnimationFrame(function () {
      if (state.sheet && !state.sheet.hidden) state.sheet.classList.add('is-open');
    });
    liftAboveDock();
    /* The sheet gets a history entry of its own, so the phone's back gesture closes it instead of
       leaving the page. Without one, back on a catalogue page with the sheet open landed on the
       sign-in page: the person asked to undo the sheet and lost where they were. */
    if (!state.sheetPushed) {
      try {
        window.history.pushState({ hytDockSheet: 1 }, '');
        state.sheetPushed = true;
      } catch (e) {}
    }
    document.body.classList.add('hyt-dock-sheet-open');
    var all = document.getElementById('hyt-dock') && document.getElementById('hyt-dock').querySelector('.hyt-dock-all');
    if (all) all.setAttribute('aria-expanded', 'true');
    var first = state.sheet.querySelector('.hyt-dock-pin');
    if (first) first.focus({ preventScroll: true });
  }

  /* The dock is the shell. A sheet whose box runs to the bottom of the screen covers it: at 390
     the sheet's bottom sat 56px past the dock's top, so the navigation was invisible and the "All"
     control that opened the sheet could not be pressed again to close it - the one gesture a person
     who opened a sheet is most likely to try. The sheet is lifted clear of the dock by the dock's
     own measured height plus the same gap, which carries the safe-area inset the dock already
     accounts for, instead of a second copy of those numbers in the stylesheet. */
  function liftAboveDock() {
    if (!state.sheet) return;
    var nav = document.getElementById('hyt-dock');
    var gap = 8;
    if (nav) {
      var cs = getComputedStyle(nav);
      var r = nav.getBoundingClientRect();
      if (cs.display !== 'none' && cs.visibility !== 'hidden' && r.height > 10) {
        state.sheet.style.bottom = Math.round(window.innerHeight - r.top + gap) + 'px';
        return;
      }
    }
    state.sheet.style.bottom = '';
  }

  /* closing from the sheet's own controls takes its history entry back out, so a later back press
     is not spent on a sheet that is already gone. Closing because the person picked a destination
     keeps the entry: the destination's own history entry is written on top of it by the workspace
     navigation, and pulling ours out from under that would undo the hop they just made. */
  var sheetExitTimer = 0;
  var SHEET_EXIT_MS = 190;

  function closeSheet(opts) {
    if (!state.sheet) return;
    var keepEntry = !!(opts && opts.keepEntry);
    /* The exit runs before the sheet leaves the layout, for the same reason the entrance does:
       hiding first is what made it vanish instead of closing. The rest of the close (history,
       aria, the body class) happens now, because those are state, not paint. */
    state.sheet.classList.remove('is-open');
    var still = window.HYT_MOTION && typeof window.HYT_MOTION.reduced === 'function'
      ? window.HYT_MOTION.reduced()
      : Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (still) {
      state.sheet.hidden = true;
      state.sheet.style.transform = '';
    } else {
      state.sheet.classList.add('is-closing');
      clearTimeout(sheetExitTimer);
      sheetExitTimer = setTimeout(function () {
        if (!state.sheet) return;
        state.sheet.hidden = true;
        state.sheet.classList.remove('is-closing');
        state.sheet.style.transform = '';
      }, SHEET_EXIT_MS);
    }
    document.body.classList.remove('hyt-dock-sheet-open');
    var all = document.getElementById('hyt-dock') && document.getElementById('hyt-dock').querySelector('.hyt-dock-all');
    if (all) all.setAttribute('aria-expanded', 'false');
    if (state.sheetPushed && !keepEntry) {
      state.sheetPushed = false;
      try { window.history.back(); } catch (e) {}
    }
  }

  function toggleSheet() {
    if (state.sheet && !state.sheet.hidden) closeSheet();
    else openSheet();
  }

  /* A removal takes the destination off the dock and out of the sheet's own list, and it stops being
     pinned: a pin left behind would bring it back the moment it was restored from a different list. */
  function removeDestination(key) {
    var list = removed();
    if (list.indexOf(key) === -1) list.push(key);
    writeRemoved(list);
    var pinned = pins(), at = pinned.indexOf(key);
    if (at !== -1) { pinned.splice(at, 1); writePins(pinned); }
    rerender(true);
    renderSheet(role());
    var nav = document.getElementById('hyt-dock');
    var track = nav && nav.querySelector('.hyt-dock-track');
    if (track) window.setTimeout(function () { track.scrollLeft = 0; }, 60);
  }

  /* Restoring puts it back where it belongs, not at the end: the dock's order is the model's, and a
     destination that is no longer removed simply appears in its own place again. */
  function restoreDestination(key) {
    var list = removed(), at = list.indexOf(key);
    if (at !== -1) { list.splice(at, 1); writeRemoved(list); }
    rerender(true);
    renderSheet(role());
  }

  function togglePin(key) {
    var list = pins();
    var at = list.indexOf(key);
    if (at === -1) list.push(key);
    else list.splice(at, 1);
    writePins(list);
    rerender(true);
    /* A control that changes the row's contents decides where the row is looking. A pin lands at
       the right end, so that end is brought into view - the arrival is what the person asked to
       see. An unpin leaves a row that is shorter than it was, and it used to stay scrolled to
       where the pin had put it, with the first destinations off the left edge; it goes back to
       its start. */
    var nav = document.getElementById('hyt-dock');
    var track = nav && nav.querySelector('.hyt-dock-track');
    if (track) {
      var toEnd = list.indexOf(key) !== -1;
      window.setTimeout(function () { track.scrollLeft = toEnd ? track.scrollWidth : 0; }, 60);
    }
    var row = state.sheet && state.sheet.querySelector('.hyt-dock-sheet-row[data-key="' + key + '"] .hyt-dock-pin');
    if (row) {
      var on = list.indexOf(key) !== -1;
      row.setAttribute('aria-pressed', on ? 'true' : 'false');
      row.title = on ? 'Pinned. Press to unpin.' : 'Pin to the dock';
    }
  }

  /* ── drag scroll ────────────────────────────────────────────────────────── */
  function wireDrag(track) {
    var startX = 0, startLeft = 0, dragging = false, moved = 0;

    track.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      dragging = true; moved = 0;
      startX = e.clientX;
      startLeft = track.scrollLeft;
      cancelAnimation();
      track.classList.add('is-dragging');
    });

    track.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - startX;
      if (Math.abs(dx) > 4) moved = 1;
      track.scrollLeft = startLeft - dx;
      if (moved && e.cancelable) e.preventDefault();
    });

    function end(e) {
      if (!dragging) return;
      dragging = false;
      track.classList.remove('is-dragging');
      /* a drag that ends on a tile is not a tap on it */
      if (moved) {
        track.dataset.dragged = '1';
        window.setTimeout(function () { delete track.dataset.dragged; }, 260);
      }
    }
    track.addEventListener('pointerup', end);
    track.addEventListener('pointercancel', end);
    track.addEventListener('pointerleave', end);

    /* the wheel scrolls the row sideways when the row has somewhere to go, and the
       page otherwise: a horizontal track under a vertical wheel is otherwise dead */
    track.addEventListener('wheel', function (e) {
      if (!track.scrollWidth || track.scrollWidth <= track.clientWidth) return;
      var d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (!d) return;
      var atStart = track.scrollLeft <= 0 && d < 0;
      var atEnd = track.scrollLeft >= track.scrollWidth - track.clientWidth - 1 && d > 0;
      if (atStart || atEnd) return;
      e.preventDefault();
      cancelAnimation();
      track.scrollLeft += d;
    }, { passive: false });
  }

  /* ── mount ──────────────────────────────────────────────────────────────── */
  /* An older bar can already be in the DOM when this file runs: the home page carries
     its own .mobile-bottom-nav in its markup, and the workspace shell can build the
     paged dock before this script executes. Two docks on one page is the outcome the
     owner's request rules out, so this one takes the page and the older ones go. */
  function clearOlderBars() {
    ['hyt-mnav-bar', 'hyt-mnav-sheet', 'hyt-mnav-scrim', 'hyt-mnav-menu-btn', 'hyt-mnav-handle'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.remove();
    });
    Array.prototype.forEach.call(document.querySelectorAll('.mobile-bottom-nav'), function (el) { el.remove(); });
    if (window.HYT_MNAV && window.HYT_MNAV.unmount) { try { window.HYT_MNAV.unmount(); } catch (e) {} }
  }

  function mount() {
    if (document.getElementById('hyt-dock')) return;
    if (document.body.classList.contains('hyt-splash')) return;
    clearOlderBars();
    var nav = buildDock();
    document.body.appendChild(nav);
    state.track = nav.querySelector('.hyt-dock-track');
    nav.querySelectorAll('svg').forEach(fitIcon);
    revealPinned(state.track);
    paintUnread();
    wireDrag(state.track);
    state.track.addEventListener('scroll', syncEdges, { passive: true });

    nav.addEventListener('click', function (e) {
      var all = e.target.closest && e.target.closest('.hyt-dock-all');
      if (all) { toggleSheet(); return; }
      /* a drag that ended on a tile is not a tap: the tile is a real anchor now, so the
         default has to be stopped here or a drag would navigate to whatever it finished on */
      if (state.track && state.track.dataset.dragged) { e.preventDefault(); return; }
      var badge = e.target.closest && e.target.closest('.hyt-dock-pin-badge');
      if (badge) {
        e.preventDefault();
        e.stopPropagation();
        togglePin(badge.getAttribute('data-pin-key'));
        return;
      }
      var tile = e.target.closest && e.target.closest('.hyt-dock-tile');
      if (!tile) return;
      var sec = tile.getAttribute('data-section');
      if (sec && window.HYT_WORKSPACE && window.HYT_WORKSPACE.select) {
        e.preventDefault();
        window.HYT_WORKSPACE.select(sec);
        paintActive(sec);
      }
    });

    document.addEventListener('click', function (e) {
      if (!state.sheet || state.sheet.hidden) return;
      if (e.target.closest && e.target.closest('#hyt-dock-sheet')) {
        var close = e.target.closest('.hyt-dock-sheet-close');
        if (close) { closeSheet(); return; }
        var rm = e.target.closest('.hyt-dock-remove');
        if (rm) { removeDestination(rm.getAttribute('data-remove-key')); return; }
        var restore = e.target.closest('.hyt-dock-restore');
        if (restore) { restoreDestination(restore.getAttribute('data-restore-key')); return; }
        var pin = e.target.closest('.hyt-dock-pin');
        if (pin) { togglePin(pin.getAttribute('data-pin-key')); return; }
        var go = e.target.closest('.hyt-dock-sheet-go');
        if (go) {
          closeSheet({ keepEntry: true });
          var sec = go.getAttribute('data-section');
          if (sec && window.HYT_WORKSPACE && window.HYT_WORKSPACE.select) {
            e.preventDefault();
            window.HYT_WORKSPACE.select(sec);
            paintActive(sec);
          }
          return;
        }
        return;
      }
      /* the press that opened the sheet lands on the All control and then bubbles to here:
         without this the same gesture closed the sheet again and the sheet could not be opened */
      if (e.target.closest && e.target.closest('.hyt-dock-all')) return;
      closeSheet();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.sheet && !state.sheet.hidden) closeSheet();
    });

    /* Back closes the sheet and leaves the page where it was, which is what the press asked for. */
    window.addEventListener('popstate', function (e) {
      if (state.sheet && !state.sheet.hidden) {
        state.sheetPushed = false;
        closeSheet();
        return;
      }
      if (e.state && e.state.hytDockSheet) {
        /* the sheet is already gone and its entry is still here - a destination was chosen while
           the sheet was open. Take the entry out of the way rather than leave a back press that
           only rewrites the address. */
        state.sheetPushed = false;
        try { window.history.back(); } catch (err) {}
      }
    });

    /* the dock labels row in settings, and anything else that writes the store */
    window.addEventListener('storage', function (e) {
      if (e.key === PREFS_KEY) { rerender(false); applyLabels(); }
    });
    applyLabels();
    fitRow();
    measure();
    var refit = function () { fitRow(); measure(); if (state.sheet && !state.sheet.hidden) liftAboveDock(); };
    window.addEventListener('resize', refit);
    window.addEventListener('orientationchange', refit);
    /* the names are what set a tile's width, so a face that lands late is a refit;
       the timers cover the rest of a first paint settling (icons sized, labels
       measured), and fitRow is cheap and idempotent */
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
      document.fonts.ready.then(refit);
    }
    [0, 120, 400, 1200].forEach(function (ms) { window.setTimeout(refit, ms); });
    /* a section change is a dock change: the active tile moves */
    window.addEventListener('hashchange', function () { rerender(false); });
  }

  function applyLabels() {
    document.body.classList.toggle('hyt-dock-names-off', !labelsOn());
    fitRow();
  }

  /* the page reserves the dock's height, measured rather than assumed */
  function measure() {
    var nav = document.getElementById('hyt-dock');
    var root = document.documentElement;
    if (!nav) return;
    var rect = nav.getBoundingClientRect();
    var h = Math.round(rect.height);
    if (!h) return;
    root.style.setProperty('--hyt-dock-space', h + 'px');
    /* The dock is not one height: it is 56px with the five public tiles and grows with the
       destinations a signed-in account adds, and it is not drawn at all above 960px. A control
       that has to sit above it reads these two numbers instead of assuming a height: the dock's
       own, and its distance from the window edge, which already includes the safe area. */
    root.style.setProperty('--hyt-dock-h', h + 'px');
    root.style.setProperty('--hyt-dock-inset', Math.max(0, Math.round(window.innerHeight - rect.bottom)) + 'px');
  }

  /* the role can land after first paint (a stored session, or /auth/me resolving):
     re-draw when it does, and once more on a timer for the case where nothing
     announces it */
  function watchRole() {
    var drawn = role();
    function check() {
      if (role() === drawn) return;
      drawn = role();
      rerender(true);
    }
    document.addEventListener('hyt:session-ready', check);
    window.setTimeout(check, ROLE_FALLBACK_MS);
    window.setTimeout(check, 3000);
    window.addEventListener('focus', check);
  }

  /* A page that prints an answer to a query - the count line saying what its list is showing - can
     have that line land under the dock at phone width, because the dock is fixed over the bottom of
     the viewport and the content scrolls beneath it. Such a surface calls this right after it
     repaints: the page scrolls just enough for the line to sit clear of the dock, and no more. On a
     screen with no dock, or a page that carries none, it does nothing at all. */
  function keepClear(el, gap) {
    var dock = document.getElementById('hyt-dock');
    if (!dock || !el) return;
    var d = dock.getBoundingClientRect();
    if (d.height <= 0) return;                       /* no dock at this width */
    var r = el.getBoundingClientRect();
    if (r.height <= 0 || r.top >= window.innerHeight) return;  /* not on screen: not this call's job */
    var hidden = r.bottom - d.top + (gap == null ? 12 : gap);
    if (hidden > 0) window.scrollBy(0, Math.ceil(hidden));
  }

  function boot() {
    mount();
    watchRole();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.HYT_DOCK = {
    paintUnread: paintUnread,
    fit: fitRow,
    rerender: rerender,
    open: openSheet,
    close: closeSheet,
    pins: pins,
    keepClear: keepClear
  };
})(window, document);
