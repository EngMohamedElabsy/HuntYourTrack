/**
 * HuntYourTrack — rail state before first paint.
 *
 * A pinned rail takes space, so its padding has to be on the document before the page
 * paints or the content jumps on every navigation. This file runs in <head>, reads the
 * one key, and sets the attribute the stylesheet keys off. Everything else about the rail
 * lives in workspace-dock.js.
 */
(function (document, window) {
    'use strict';
    try {
        var pinned = window.localStorage.getItem('hyt_rail_pinned');
        if (pinned === null) {
            /* the old preference: a saved "expanded" sidebar is a pinned rail */
            var raw = window.localStorage.getItem('hyt_ui_prefs_v1');
            if (raw && JSON.parse(raw).sidebarMode === 'expanded') pinned = '1';
        }
        if (pinned === '1') document.documentElement.setAttribute('data-rail', 'pinned');

        /* The dock's labels key already exists on the merged tree: hyt_dock_labels, read by
           shared-shell.js and written by the Appearance toggle on all three workspaces, with
           an unset value meaning on (student.html: `v === null ? true : v === '1'`). That key
           stays the source of truth, so a choice someone already made is not orphaned.
           rail_show_label is accepted as an alias for anything written against the newer name,
           but only when the older key is unset. Read here, in <head>, so a label never paints
           once and then disappears. */
        /* the dock's second mode: 'rail' (the column and its menu) or 'list' (the column folded
           into the account circle, with the mode arrow beside it). Read here so the collapsed dock
           never paints once at full width and then jumps.
           'circle' was the name of this state before the dock had a list, and it is still in older
           stored values; it maps to 'list' rather than to 'rail', because a reader who folded the
           column meant it folded. The switch in workspace-dock.js and the stylesheet use these two
           names and no others: three places reading one state with two vocabularies is how the
           arrow came to change its label and nothing else. */
        var mode = window.localStorage.getItem('hyt_dock_mode');
        if (mode === 'circle') mode = 'list';
        if (mode !== 'rail' && mode !== 'list') mode = 'rail';
        document.documentElement.setAttribute('data-dock-mode', mode);

        var labels = window.localStorage.getItem('hyt_dock_labels');
        if (labels === null) labels = window.localStorage.getItem('rail_show_label');
        document.documentElement.setAttribute('data-rail-labels',
            labels === '0' || labels === 'false' ? 'off' : 'on');
    } catch (e) { /* storage blocked: the rail simply starts closed */ }
})(document, window);
