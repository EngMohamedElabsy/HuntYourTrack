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
            <button type="button" class="hyt-rm-tab" role="tab" id="hyt-tab-explore" data-rm-tab="explore" aria-selected="false" aria-controls="hyt-map-panel" tabindex="-1">Explore</button>
            <button type="button" class="hyt-rm-tab" role="tab" id="hyt-tab-done" data-rm-tab="done" aria-selected="false" aria-controls="hyt-done-panel" tabindex="-1">Finished</button>
            <!-- His roadmaps are a list at the top of the page, not a strip in this one: see
                 roadmap.html's #hyt-roadmap-list and js/roadmap-list.js. -->
        </div>

        <!-- Naming a project, in the page rather than in a browser prompt: a name, and Create starts
             the draft on the track the page is already on. The track is not asked again here - the
             roadmap carries one list of tracks beside the search box, and a second copy in this box
             was the same choice offered twice, which is what he asked to have removed. Save is not
             here either: it is under the list of what the project still needs, where the plan is. -->
        <div class="hyt-project-form" id="hyt-project-form" role="group" aria-label="New roadmap" hidden>
            <label class="hyt-project-field"><span>Name</span>
                <input id="hyt-project-name" type="text" maxlength="80" autocomplete="off" placeholder="e.g. Backend in three months">
            </label>
            <div class="hyt-project-form-actions">
                <button type="button" class="btn btn-primary btn-sm" id="hyt-project-create">Create</button>
                <button type="button" class="btn btn-outline btn-sm" id="hyt-project-cancel">Cancel</button>
            </div>
        </div>

        <div id="hyt-plan-panel" role="tabpanel" aria-labelledby="hyt-tab-plan">

        <!-- What the project still needs. Shown only while the plan is a draft: a project that is
             already on the account has a row, and a list of what it needs would be this page asking
             again for something it has. There is no Save under it: the project writes itself the
             moment the last check is met, and keeps saving as the plan changes. -->
        <section class="hyt-project-missing" id="hyt-project-missing" aria-label="What this project still needs" hidden>
            <ul class="hyt-project-checks" id="hyt-project-checks"></ul>
        </section>

        <!-- The canvas tools: one press each for the four mistakes a person makes while
             arranging a plan by hand. One row, an icon each with its name on hover, and the bar
             stays at the top of the plan in full screen. Every one of them edits this plan and
             this browser's own record of it; the ladder a track ships is data under frontend/data,
             and nothing here writes to it. Erase and Scissors are modes, so they carry
             aria-pressed; Auto-connect and Auto-number act once and report what they did. -->
        <!-- One bar, one visual language, ordered the way a person works: the two presses that
             take something back, then the drawing tools, then the shape of the board, then the
             view. Every control is an icon with a real accessible name and the same name in its
             tooltip; the words live in the keyboard help panel, which lists every one of them.
             Erase and Scissors are modes, so they carry aria-pressed; the rest act once. -->
        <section class="hyt-tools-bar" aria-label="Canvas tools" role="toolbar">
            <div class="hyt-tool-group" role="group" aria-label="History">
            <button type="button" id="hyt-undo" class="hyt-tool-btn hyt-tool-icon" disabled aria-label="Undo the last change" data-tip="Undo — take back the last change (Ctrl+Z)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>
            </button>
            <button type="button" id="hyt-redo" class="hyt-tool-btn hyt-tool-icon" disabled aria-label="Redo the change you undid" data-tip="Redo — put back what you just undid (Ctrl+Shift+Z)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg>
            </button>
            </div>
            <span class="hyt-tool-sep" aria-hidden="true"></span>
            <div class="hyt-tool-group" role="group" aria-label="Draw">
            <button type="button" id="hyt-tool-join" class="hyt-tool-btn hyt-tool-icon" aria-expanded="true" aria-controls="hyt-join-bar" aria-label="Join two boxes with an arrow" data-tip="Join — draw an arrow between two boxes">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
            </button>
            <button type="button" id="hyt-tool-connect" class="hyt-tool-btn hyt-tool-icon" aria-label="Auto-connect: join the boxes in number order" data-tip="Auto-connect — join the boxes in number order">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/></svg>
            </button>
            <!-- One numbering control, not two. There used to be a "#" that renumbered and a second
                 hash that showed or hid the numbers, and read side by side they looked like the same
                 button twice. This is one toggle: press it and the boxes number themselves in the
                 order they sit on the board, press it again and the numbers come off. The glyph
                 is the same numbered list in both states and the state is carried by the chip:
                 off is a plain button, on is the same filled chip the chosen board shape wears.
                 A hash for "off" read as a different control rather than as the same one, off. -->
            <button type="button" id="hyt-numbers-toggle" class="hyt-tool-btn hyt-tool-icon hyt-num-toggle" aria-pressed="true" aria-label="Number the boxes in the order they sit on the board" data-tip="Numbers — number the boxes in board order; press again to take the numbers off (N)">
                <svg class="hyt-num-glyph" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 6h11"/><path d="M10 12h11"/><path d="M10 18h11"/><path d="M4 6h1v4"/><path d="M4 10h2"/><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"/></svg>
            </button>
            <button type="button" id="hyt-tool-erase" class="hyt-tool-btn hyt-tool-icon" aria-pressed="false" aria-label="Erase: remove a box you placed" data-tip="Erase — click a box to take it off the plan (E)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 21-4.3-4.3a1 1 0 0 1 0-1.4l11-11a1 1 0 0 1 1.4 0l4.3 4.3a1 1 0 0 1 0 1.4L12 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/></svg>
            </button>
            <button type="button" id="hyt-tool-cut" class="hyt-tool-btn hyt-tool-icon" aria-pressed="false" aria-label="Scissors: cut a connection you drew wrong" data-tip="Scissors — click a line to cut it (X)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/></svg>
            </button>
            <button type="button" id="hyt-tidy" class="hyt-tool-btn hyt-tool-icon" data-canvas-only aria-label="Tidy the boxes into a neat arrangement, keeping every arrow" data-tip="Tidy — arrange the boxes neatly, keeping every arrow (T)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/></svg>
            </button>
            <button type="button" id="hyt-add-note" class="hyt-tool-btn hyt-tool-icon" data-canvas-only aria-label="Add a note to the canvas" data-tip="Note — add a note to the canvas (N)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h9.5L21 14.5V5a2 2 0 0 0-2-2Z"/><path d="M15 21v-4a2 2 0 0 1 2-2h4"/></svg>
            </button>
            <button type="button" id="hyt-tool-text" class="hyt-tool-btn hyt-tool-icon" aria-pressed="false" aria-label="Text: put writing on the board where you click" data-tip="Text — press, then click the board and type where the words should sit">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 7 4 4 20 4 20 7"/><line x1="9" x2="15" y1="20" y2="20"/><line x1="12" x2="12" y1="4" y2="20"/></svg>
            </button>
            <button type="button" id="hyt-tool-rect" class="hyt-tool-btn hyt-tool-icon" aria-pressed="false" aria-label="Rectangle: a plain shape on the board" data-tip="Rectangle — press, then click the board where the shape should go (R)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/></svg>
            </button>
            <button type="button" id="hyt-tool-diamond" class="hyt-tool-btn hyt-tool-icon" aria-pressed="false" aria-label="Diamond: a plain shape on the board" data-tip="Diamond — press, then click the board where the shape should go (D)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 21 12 12 21 3 12Z"/></svg>
            </button>
            <button type="button" id="hyt-tool-ellipse" class="hyt-tool-btn hyt-tool-icon" aria-pressed="false" aria-label="Ellipse: a plain shape on the board" data-tip="Ellipse — press, then click the board where the shape should go (O)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="12" cy="12" rx="9" ry="7"/></svg>
            </button>
            <button type="button" id="hyt-tool-line" class="hyt-tool-btn hyt-tool-icon" aria-pressed="false" aria-label="Line: a plain line on the board" data-tip="Line — press, then click the board where the line should go (L)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="19" x2="20" y2="5"/></svg>
            </button>
            <button type="button" id="hyt-tool-arrow" class="hyt-tool-btn hyt-tool-icon" aria-pressed="false" aria-label="Arrow: a line with a head on it" data-tip="Arrow — press, then click the board where the arrow should point (A)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="19" x2="19" y2="6"/><polyline points="11 5.5 19.5 5.5 19.5 14"/></svg>
            </button>
            <button type="button" id="hyt-tool-pen" class="hyt-tool-btn hyt-tool-icon hyt-pen-btn" data-canvas-only aria-pressed="false" aria-expanded="false" aria-controls="hyt-pen-sheet" aria-label="Pen: choose a shape, its size and its colour, then draw it" data-tip="Pen — shape, size and colour in one sheet, then draw it or drag it">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/></svg>
                <span class="hyt-pen-caret" id="hyt-pen-caret" aria-hidden="true">
                    <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
                </span>
            </button>
            <button type="button" id="hyt-draw-note" class="hyt-tool-btn hyt-tool-icon" data-canvas-only aria-pressed="false" aria-label="Draw note" data-tip="Draw note — drag on empty canvas to write a note there">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/></svg>
            </button>
            <button type="button" id="hyt-reset-layout" class="hyt-tool-btn hyt-tool-icon" data-canvas-only aria-label="Reset the layout to the default positions" data-tip="Reset layout — put the boxes back in their default places">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
            </button>
            </div>
            <span class="hyt-tool-sep" aria-hidden="true"></span>
            <div class="hyt-tool-group" role="group" aria-label="Board shape">
            <button type="button" class="hyt-tool-btn hyt-tool-icon hyt-layout-btn" data-layout="layers" aria-pressed="false" aria-label="Layers: one band per layer of the ladder" title="Layers">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m6.08 9.5-3.5 1.6a1 1 0 0 0 0 1.81l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9a1 1 0 0 0 0-1.83l-3.5-1.59"/><path d="m6.08 14.5-3.5 1.6a1 1 0 0 0 0 1.81l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9a1 1 0 0 0 0-1.83l-3.5-1.59"/></svg>
            </button>
            <button type="button" class="hyt-tool-btn hyt-tool-icon hyt-layout-btn" data-layout="chain" aria-pressed="false" aria-label="Horizontal chain: the boxes in one line" title="Horizontal chain">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/></svg>
            </button>
            <button type="button" class="hyt-tool-btn hyt-tool-icon hyt-layout-btn" data-layout="canvas" aria-pressed="true" aria-label="Free canvas: put the boxes where you want them" title="Free canvas">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2v20"/><path d="M2 12h20"/><path d="m8 6 4-4 4 4"/><path d="m8 18 4 4 4-4"/><path d="m6 8-4 4 4 4"/><path d="m18 8 4 4-4 4"/></svg>
            </button>
            </div>
            <span class="hyt-tool-sep" aria-hidden="true"></span>
            <div class="hyt-tool-group" role="group" aria-label="View">
            <button type="button" id="hyt-full" class="hyt-tool-btn hyt-tool-icon" aria-expanded="false" aria-controls="hyt-plan-panel" aria-label="Open the plan full screen" data-tip="Full screen — the plan takes the whole screen (Esc returns)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>
            </button>
            <button type="button" id="hyt-rail-toggle" class="hyt-tool-btn hyt-tool-icon" aria-expanded="false" aria-controls="hyt-rail" aria-label="Open the blocks rail" data-tip="Blocks — this track's steps and their courses, drag one onto the plan">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16"/><path d="M4 12h10"/><path d="M4 18h13"/></svg>
            </button>
            </div>
            <!-- The row used to end in a visible "Saved" badge. It was a static word reading as a
                 live status, and it could disagree with the one real status on the page - the
                 Saved counter above - which said "Nothing saved" while this said "Saved". The
                 word is out of the row. The state itself is still carried, here, for two readers
                 that are not the eye: a screen reader announcing where the plan is kept, and the
                 round-trip spec asking whether the write reached the account. data-state is the
                 same value the counter reads, so the two cannot say different things. -->
            <span id="hyt-save-state" class="hyt-sr-only" data-state="local" role="status"
                  title="Saved in this browser: sign in to keep it in your account.">Saved</span>
        </section>
        <!-- What kind of box is being added. Three kinds exist and only one can be added at a time,
             so the row picks which: a course step from the catalogue, a box of your own, or a record
             you finished, which is placed from the Achievements page. Icons with the name in the
             tooltip, the same language as the bar above. -->
        <div class="hyt-add-types" role="group" aria-label="What to add">
            <span class="hyt-add-types-label">Add</span>
            <button type="button" id="hyt-add-type-course" class="hyt-tool-btn hyt-tool-icon" aria-pressed="true" aria-controls="hyt-add-panel-course" data-tip="Course step — search the catalogue and put it on the plan">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"/><path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/></svg>
            </button>
            <button type="button" id="hyt-add-type-own" class="hyt-tool-btn hyt-tool-icon" aria-pressed="false" aria-controls="hyt-add-panel-own" data-tip="Your own box — a workshop, a competition, a project or a job">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"/><path d="M15 5.764v15"/><path d="M9 3.236v15"/></svg>
            </button>
            <button type="button" id="hyt-add-type-ach" class="hyt-tool-btn hyt-tool-icon" aria-pressed="false" aria-controls="hyt-add-panel-ach" data-tip="Achievement — a record you finished, placed from your Achievements page">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>
            </button>
        </div>

        <div id="hyt-add-panel-course">
        <section class="hyt-rm-bar" aria-label="Roadmap tools">
            <div class="hyt-rm-search">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
                <input id="hyt-rm-q" type="search" placeholder="Search a course to add to your roadmap" autocomplete="off" aria-label="Search a course to add to your roadmap">
                <div id="hyt-rm-results" class="hyt-rm-results" hidden></div>
            </div>
            <label class="hyt-rm-track"><span>Track</span>
                <select id="hyt-rm-track"><option value="" selected>Choose a track</option></select>
            </label>
            <button type="button" id="hyt-rm-clear" class="btn btn-outline hyt-rm-clear">Clear roadmap</button>
        </section>
        </div>


        <!-- Joining two boxes is a control, not a gesture. The dot on a box and the C key still
             draw an arrow, but a person who has never found either can read this row and use it:
             pick the box it starts at, the box it points at, and what the line means. -->
        <section class="hyt-join-bar" id="hyt-join-bar" aria-label="Join two boxes">
            <span class="hyt-rm-templates-label">Join</span>
            
            <label class="hyt-join-field"><span>From</span>
                <select id="hyt-join-from" aria-label="The box the arrow starts at"><option value="" selected>No boxes yet</option></select>
            </label>
            <label class="hyt-join-field"><span>To</span>
                <select id="hyt-join-to" aria-label="The box the arrow points at"><option value="" selected>No boxes yet</option></select>
            </label>
            <label class="hyt-join-field"><span>Means</span>
                <select id="hyt-join-kind" aria-label="What the arrow says about the two boxes"><option value="" selected>Pick two boxes</option></select>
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
        <!-- The numbers switch is a tool now, on the strip with the others: it is one
             setting about the picture, and a panel with one switch in it was a bar with a
             title. The input stays for the code that reads it; the button is what a person
             presses. -->
        <div class="hyt-setting-hold" hidden><input type="checkbox" id="hyt-setting-numbers" tabindex="-1" aria-hidden="true"></div>

        <div id="hyt-add-panel-ach" hidden>
            <p class="hyt-add-ach">A finished record becomes a box from your <a href="student.html#achievements">Achievements page</a>: place it there and it appears on this plan.</p>
        </div>

        <div id="hyt-add-panel-own" hidden>
        <details class="hyt-own-bar" aria-label="Your own boxes" open>
            <summary class="hyt-own-summary" title="A workshop, a competition, a project or a job: your record, which the site does not check.">Your own box</summary>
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
        </div>

        <!-- the status line sits ABOVE the canvas: an announcement rendered under a tall canvas is
             an announcement nobody sees, which is how "Roadmap cleared" with its Undo went unread -->
        <p id="hyt-rm-status" class="hyt-rm-status" role="status" aria-live="polite"></p>
        <!-- A step box is not a course: one box can hold several, and the plan is drawn as boxes.
             This line says both numbers so the grouping reads as grouping rather than as a plan
             that lost the courses inside it. -->
        <p id="hyt-plan-course-count" class="hyt-plan-count" hidden></p>
        <div class="hyt-graph-wrap">
        <section id="hyt-graph" class="hyt-graph" aria-label="Roadmap graph"></section>
        <!-- The blocks rail: this track's steps, and the courses behind each one, each draggable
             onto the plan. renderRail() in roadmap-graph.js was written to fill exactly these two
             hosts and had no page to sit on - no page carried #hyt-rail-list and no stylesheet
             carried .hyt-rail-card - so the panel is added here rather than a second card design
             being invented beside it. It lies over the board's right edge instead of taking a
             column: a plan that loses width to a panel re-lays itself out every time it opens. -->
        <aside id="hyt-rail" class="hyt-rail" aria-label="Blocks you can put on the plan" hidden>
            <div class="hyt-blocks-head">
                <h2 class="hyt-blocks-title">Blocks</h2>
                <button type="button" id="hyt-rail-close" class="hyt-blocks-close">Close</button>
            </div>
            <div id="hyt-rail-list" class="hyt-rail-list"></div>
            <div id="hyt-rail-courses" class="hyt-rail-courses" hidden></div>
        </aside>
        <!-- Zoom lives in the graph's own corner rather than in the bar: it acts on the picture,
             not on the plan, and it should be where the picture is. A sibling of the canvas, not a
             child, because the canvas is repainted on every change and would take it along. -->
        <div class="hyt-zoom-float" data-canvas-only role="group" aria-label="Zoom the canvas">
            <button type="button" id="hyt-zoom-out" class="hyt-tool-btn hyt-tool-icon" aria-label="Zoom out" data-tip="Zoom out (Ctrl+-)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" x2="16.65" y1="21" y2="16.65"/><line x1="8" x2="14" y1="11" y2="11"/></svg>
            </button>
            <output id="hyt-zoom-level" class="hyt-zoom-level" aria-label="Plan scale">Plan 100%</output>
            <button type="button" id="hyt-zoom-in" class="hyt-tool-btn hyt-tool-icon" aria-label="Zoom in" data-tip="Zoom in (Ctrl++)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" x2="16.65" y1="21" y2="16.65"/><line x1="11" x2="11" y1="8" y2="14"/><line x1="8" x2="14" y1="11" y2="11"/></svg>
            </button>
            <button type="button" id="hyt-zoom-fit" class="hyt-tool-btn hyt-tool-icon" aria-label="Fit every box in the view" data-tip="Fit — show every box in the view (F)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>
            </button>
        </div>
        </div>
        <!-- A box whose course left the catalogue is not drawn, and the plan keeps it: this line
             says how many and offers to remove them, instead of the plan losing them in silence. -->
        <p id="hyt-rm-orphans" class="hyt-rm-orphans" role="status" hidden></p>

        </div>

        <div id="hyt-map-panel" role="tabpanel" aria-labelledby="hyt-tab-map" hidden>
            <div class="hyt-map-bar">
                <div class="hyt-zoom-group" role="group" aria-label="Zoom the map">
                    <button type="button" id="hyt-map-zoom-out" class="hyt-tool-btn" aria-label="Zoom out">&minus;</button>
                    <button type="button" id="hyt-map-zoom-level" class="hyt-tool-btn hyt-zoom-level" title="Set the map to 100%" aria-label="Set the map to 100%">Map 100%</button>
                    <button type="button" id="hyt-map-zoom-in" class="hyt-tool-btn" aria-label="Zoom in">+</button>
                    <button type="button" id="hyt-map-zoom-fit" class="hyt-tool-btn hyt-tool-wide" aria-label="Fit the whole map in the view">Fit</button>
                </div>
                <button type="button" id="hyt-map-add-saved" class="btn btn-outline hyt-rm-clear">Refresh from my saves</button>
                <!-- The same mark the plan carries, in the same corner of its own box: the map is a
                     box too, and he looked for the enlarge control above Join boxes and Explore and
                     found nothing. It opens this panel to the size of the screen. -->
                <button type="button" id="hyt-map-full" class="hyt-tool-btn hyt-tool-icon" aria-expanded="false" aria-controls="hyt-map-panel" aria-label="Open the map full screen" data-tip="Full screen — the map takes the whole screen (Esc returns)">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M16 3h3a2 2 0 0 1 2 2v3"/><path d="M8 21H5a2 2 0 0 1-2-2v-3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>
                </button>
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
  /* Two of these are the same canvas: Join boxes draws the student's own project on it, Explore
     draws what he has saved joined by skill. One panel, two graphs, and the mode tells them apart -
     a second canvas would be a second set of the same controls to keep in step. */
  var TABS = {
    plan: { panel: 'hyt-plan-panel', lede: 'data-lede-plan', hash: '', mode: '' },
    map: { panel: 'hyt-map-panel', lede: 'data-lede-map', hash: '#map', mode: 'plan' },
    explore: { panel: 'hyt-map-panel', lede: 'data-lede-map', hash: '#explore', mode: 'catalogue' },
    done: { panel: 'hyt-done-panel', lede: 'data-lede-done', hash: '#done', mode: '' }
  };

  /* The blocks rail: one control opens it, one closes it, and the panel is filled by the module
     that owns the plan (renderRail), so the list a person drags from is the plan's own list. */
  function wireRail() {
    var panel = document.getElementById('hyt-rail');
    var toggle = document.getElementById('hyt-rail-toggle');
    var close = document.getElementById('hyt-rail-close');
    if (!panel) return;
    /* Where the panel's top edge sits.
     *
     * At a desktop width the panel starts below the figures row instead of over it: the four
     * figures say what the plan is, and a panel that covers "Next step" and "Saved" hides the
     * answer while the plan is being built. On a phone the figures stack, so following them would
     * push the panel most of the way down the screen - there the panel stays a full-height overlay
     * from the top of the viewport, which is the only place its own header can be read without
     * scrolling past a stack of figures.
     *
     * Measured from the row itself rather than from a constant, because the row's height is not
     * one: it wraps when the track name is long, and a plan with no box on it draws no row at all,
     * in which case the panel falls back to the same edge the page has always used. */
    function placeRail() {
      var desktop = window.matchMedia ? window.matchMedia('(min-width: 861px)').matches : window.innerWidth > 860;
      if (desktop) {
        var top = 84;
        var figures = document.getElementById('sf-figures');
        if (figures && figures.offsetParent !== null) {
          var rect = figures.getBoundingClientRect();
          if (rect.height > 0) top = Math.round(rect.bottom + 8);
        }
        panel.style.top = Math.max(84, top) + 'px';
        panel.style.bottom = '';
        return;
      }
      /* On a phone the page's own bar is fixed over the content at the top and the dock's bar sits
         over it at the bottom. Measured rather than assumed: pinned to the viewport's own edges the
         panel starts and ends behind those two bars, which put its header and its first card under
         the bar - the first frame of this shape showed exactly that. So it spans the space between
         them, which is the whole screen a phone actually shows. */
      var gap = 0;
      var bar = document.querySelector('header.hyt-ws-topbar, header.navbar, #hyt-shared-topbar');
      var barPos = bar ? getComputedStyle(bar).position : '';
      if (bar && (barPos === 'fixed' || barPos === 'sticky')) {
        var br = bar.getBoundingClientRect();
        /* only while the bar is actually at the top: the page can be scrolled when the panel opens,
           and a bar measured off the screen reports a negative edge, which put the panel above the
           window with its list running off the bottom (measured: top -599px on a page scrolled 664) */
        /* its height, not its position: a page that is already scrolled when the panel opens still
           has the bar on screen, and reading the bar's rect put the panel at the viewport's top with
           its header under that bar */
        var barHeight = Math.round(br.height || bar.offsetHeight || 0);
        if (barHeight > 0) gap = barHeight;
      }
      /* the first selector that answers with a bar, not the first that matches: #hyt-dock-mobile-toggle
         is in the page and is not the bar, and taking it first read a height of zero */
      var foot = 0;
      ['nav.hyt-dock', 'nav.hyt-ws-bottomnav', '.hyt-bottom-nav'].some(function (sel) {
        var el = document.querySelector(sel);
        if (!el) return false;
        /* its height, for the same reason as the bar above: the dock is a bar at the foot of the
           screen, and where it reports itself depends on the scroll, how tall it is does not */
        var rect = el.getBoundingClientRect();
        var h = Math.round(rect.height || el.offsetHeight || 0);
        /* its top edge, not its height: the bar sits a little above the viewport's own bottom, so
           the space it takes is everything below where it starts */
        if (h > 0 && h < 140 && rect.top > 0) { foot = Math.max(0, Math.round(window.innerHeight - rect.top)); return true; }
        return false;
      });
      panel.style.top = gap + 'px';
      panel.style.bottom = foot + 'px';
    }
    function setRail(on) {
      panel.hidden = !on;
      if (toggle) {
        toggle.setAttribute('aria-expanded', on ? 'true' : 'false');
        toggle.classList.toggle('is-on', on);
      }
      if (on) {
        placeRail();
        setTimeout(function () { if (!panel.hidden) placeRail(); }, 300);
        setTimeout(function () { if (!panel.hidden) placeRail(); }, 900);
      }
      if (on && window.HYT_ROADMAP && typeof window.HYT_ROADMAP.renderRail === 'function') {
        try { window.HYT_ROADMAP.renderRail(); } catch (e) { /* the rail says nothing rather than breaking the page */ }
      }
    }
    if (toggle) toggle.addEventListener('click', function () { setRail(panel.hidden); });
    /* a resize re-decides which of the two shapes the panel has, and the figures row re-wraps */
    window.addEventListener('resize', function () { if (!panel.hidden) placeRail(); });
    /* the dock's bar comes and goes with the scroll on a phone: when it is hidden as the panel
       opens, its height reads 0 and the panel runs under the bar when it comes back */
    window.addEventListener('scroll', function () { if (!panel.hidden) placeRail(); }, { passive: true });
    /* and once more after it has settled: the dock's bar can be on its way out or back in at the
       moment the panel opens, and a height read mid-flight is a height that is about to change */
    var dockEl = document.querySelector('nav.hyt-dock, nav.hyt-ws-bottomnav, .hyt-bottom-nav');
    if (dockEl && window.ResizeObserver) {
      new ResizeObserver(function () { if (!panel.hidden) placeRail(); }).observe(dockEl);
    }
    document.addEventListener('hyt:roadmap-change', function () { if (!panel.hidden) placeRail(); });
    if (close) close.addEventListener('click', function () { setRail(false); });
    document.addEventListener('keydown', function (e) {
      if (panel.hidden) return;
      if (e.key === 'Escape' || e.key === 'Esc') setRail(false);
    });
  }

  function showTab(which, opts) {
    var key = TABS[which] ? which : 'plan';
    var found = false;
    /* compared by panel, not by key: two tabs share the map panel, and a key comparison hid it
       again on the way out of the loop */
    var target = TABS[key].panel;
    Object.keys(TABS).forEach(function (k) {
      var panel = document.getElementById(TABS[k].panel);
      if (!panel) return;
      found = true;
      panel.hidden = TABS[k].panel !== target;
    });
    /* the canvas draws the graph its tab names */
    if (window.HYT_ROADMAP_MAP && typeof window.HYT_ROADMAP_MAP.setMode === 'function' && TABS[key].mode) {
      window.HYT_ROADMAP_MAP.setMode(TABS[key].mode);
    }
    /* Plan file is about the plan: import and export belong to My plan, and on the other tabs they
       are two controls that do nothing for what is on screen - and at 375 they were what pushed
       the four tab pills onto a second row. */
    var fileBar = document.getElementById('hyt-rm-file');
    if (fileBar) fileBar.hidden = key !== 'plan';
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
    /* Where the map actually starts, not where the tab row ends: the zoom and Fit bar sits between
       them, and taking the tab row's bottom as the top made the panel 41px too tall at 375 - which
       is the 17px of canvas that ended up behind the dock once the reserve was taken off. */
    var top = Math.round(panel.getBoundingClientRect().top) ||
      (tabs ? Math.round(tabs.getBoundingClientRect().bottom) : 0);
    var css = window.getComputedStyle(document.documentElement);
    /* The dock's own height, measured, rather than the token that describes it: the token is set
       by the shell a moment after this runs, and where it lags the map ends up a few pixels under
       the dock. Measured on the page at 375 that was 17px of canvas behind the bar. */
    var dockEl = document.getElementById('hyt-dock');
    var dockH = dockEl ? dockEl.getBoundingClientRect().height : 0;
    if (!dockH) dockH = parseFloat(css.getPropertyValue('--hyt-dock-h')) || 0;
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
    wireRail();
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
    } else {
      /* A plan with no track yet says so in the same place the track would be named: a figure that
         vanishes reads as a page missing something, and a sentence reads as a state. */
      out.push({ label: 'track', value: 'No track yet', basis: '' });
    }
    /* the first box is where the plan starts, which is the next thing to do; a box whose label
       cannot be read is left out rather than printed as an empty figure */
    if (firstLabel) out.push({ label: 'next step', value: firstLabel.slice(0, 48), basis: '' });
    return out.slice(0, 4);
  }

  /* ── projects: the container, the draft, and Save ─────────────────────────────
     The container he asked for on 16 Dec. One chip per project on the account, the current one
     marked, and one control that starts another. A chip carries the project's own name and how
     many of its steps are done, and it opens that project by id: a track may hold more than one,
     so the id is what the chip knows and the track is not enough to name it.

     A project he has named and not saved yet is a draft. It has no chip, because it is not in
     Projects; what it has instead is the list of what it still needs, under the plan. */

  var projectsState = { timer: 0, busy: false };
  /* the naming form's opener, so a link or another page can ask for the form without a reload */
  var projectFormOpen = null;

  function projectsToken() {
    try { return window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || ''; } catch (e) { return ''; }
  }
  function projectsBase() {
    var b = window.HYT_API_BASE;
    if (b === undefined || b === null || b === '') b = '/api/v1';
    return String(b).replace(/\/+$/, '');
  }
  function projectsEsc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function projectsTrackName(track) {
    var R = window.HYT_ROADMAP;
    if (R && typeof R.trackLabel === 'function') {
      var label = R.trackLabel(track);
      if (label) return label;
    }
    return window.HYT_LABELS && typeof window.HYT_LABELS.trackLabel === 'function'
      ? window.HYT_LABELS.trackLabel(track) : String(track || '');
  }
  function projectsName(row) {
    return String((row && row.name) || projectsTrackName(row && row.track) || '');
  }

  /* The types row: one kind of box at a time. The chosen kind shows its own panel and the others
     step aside, because two ways to add a box side by side is the thing he asked to have sorted. */
  function wireAddTypes() {
    var kinds = [
      ['course', 'hyt-add-type-course', 'hyt-add-panel-course'],
      ['own', 'hyt-add-type-own', 'hyt-add-panel-own'],
      ['ach', 'hyt-add-type-ach', 'hyt-add-panel-ach'],
    ];
    function choose(wanted) {
      kinds.forEach(function (k) {
        var btn = document.getElementById(k[1]);
        var panel = document.getElementById(k[2]);
        var on = k[0] === wanted;
        if (btn) {
          btn.setAttribute('aria-pressed', on ? 'true' : 'false');
          btn.classList.toggle('is-on', on);
        }
        if (panel) panel.hidden = !on;
      });
      if (wanted === 'own') {
        /* the layer the reader was last in, not layer 1: on a phone this form is the only way to
           add a box to a layer, and a form that forgets which layer they are in makes it a hunt */
        var R = window.HYT_ROADMAP;
        if (R && typeof R.focusOwnLayer === 'function') R.focusOwnLayer();
        var label = document.getElementById('hyt-own-label');
        if (label) { try { label.focus({ preventScroll: false }); } catch (e) { /* still usable */ } }
      }
      if (wanted === 'course') {
        var q = document.getElementById('hyt-rm-q');
        /* The full sentence needs 264px and the box on a phone is 248px, so it was clipped by 16px
           at 375. The rule on this page is never to shrink the type - the words change instead, and
           the short one still names the job. */
        if (q) {
          var narrow = window.matchMedia ? window.matchMedia('(max-width: 560px)') : null;
          var setPlaceholder = function () {
            q.setAttribute('placeholder', narrow && narrow.matches ? 'Search a course' : 'Search a course to add to your roadmap');
          };
          setPlaceholder();
          if (narrow && narrow.addEventListener) narrow.addEventListener('change', setPlaceholder);
        }
        if (q) { try { q.focus({ preventScroll: false }); } catch (e) { /* still usable */ } }
      }
    }
    kinds.forEach(function (k) {
      var btn = document.getElementById(k[1]);
      if (btn && !btn.getAttribute('data-hyt-wired')) {
        btn.setAttribute('data-hyt-wired', '1');
        btn.addEventListener('click', function () { choose(k[0]); });
      }
    });
    choose('course');
    window.HYT_ADD_TYPES = { choose: choose };
  }

  /* What the draft still needs, and the Save under it. The checks come from the plan itself
     (roadmap-graph's missing()), so this panel cannot ask for something the record cannot hold. */
  function refreshDraft() {
    var box = document.getElementById('hyt-project-missing');
    var list = document.getElementById('hyt-project-checks');
    var R = window.HYT_ROADMAP;
    if (!box || !list || !R || typeof R.missing !== 'function') return;
    var draft = !R.projectId() && !!(typeof R.projectName === 'function' ? R.projectName() : '');
    box.hidden = !draft;
    if (!draft) return;
    var checks = R.missing() || [];
    list.innerHTML = checks.map(function (c) {
      return '<li class="hyt-project-check' + (c.done ? ' is-done' : '') + '">'
        + '<span class="hyt-project-check-mark" aria-hidden="true">' + (c.done ? '&#10003;' : '&#8226;') + '</span>'
        + '<span class="hyt-project-check-label">' + projectsEsc(c.label) + '</span>'
        + (c.value ? '<span class="hyt-project-check-value">' + projectsEsc(c.value) + '</span>' : '')
        + '</li>';
    }).join('');
    /* Auto-save: the project is written the moment the last thing it needs is there, and the plan
       keeps saving after that through the ordinary plan save, so there is no Save control to press
       and no way to leave a finished project sitting outside Projects believing it is inside. */
    if (checks.length && checks.every(function (c) { return c.done; })) autoSaveDraft();
  }

  function autoSaveDraft() {
    var R = window.HYT_ROADMAP;
    if (!R || typeof R.saveProject !== 'function') return;
    if (projectsState.savingDraft) return;
    if (typeof R.projectId === 'function' && R.projectId()) return;
    projectsState.savingDraft = true;
    announceOnce('Saving to Projects\u2026');
    R.saveProject().then(function (result) {
      projectsState.savingDraft = false;
      if (result && result.ok) {
        announceOnce('Saved to Projects.');
        refreshDraft();
        return;
      }
      if (result && result.why === 'account') announceOnce('Sign in to save a project to your account.');
      else announceOnce('This project saves itself as you work.');
    }, function () {
      projectsState.savingDraft = false;
      announceOnce('This project saves itself as you work.');
    });
  }

  /* The tools row is on the page from the first paint. A control that cannot act yet is disabled
     rather than absent, so the row keeps its height and its place and nothing below it shifts when
     the first step lands. Undo and redo keep their own state - they are disabled by history, not by
     an empty board. */
  var TOOLS_NEED_A_BOX = ['hyt-tool-join', 'hyt-tool-connect', 'hyt-tool-erase',
    'hyt-tool-cut', 'hyt-tidy', 'hyt-add-note', 'hyt-draw-note', 'hyt-reset-layout'];
  /* These four act on positions the person placed by hand, which only the free canvas keeps. On
     Layers and the chain every box sits where the layout computed it, so they dim rather than
     disappear and their tooltip says why. */
  var TOOLS_NEED_CANVAS = ['hyt-tidy', 'hyt-add-note', 'hyt-draw-note', 'hyt-reset-layout'];
  var JOIN_NEEDS_BOXES = ['hyt-join-from', 'hyt-join-to', 'hyt-join-kind', 'hyt-join-add'];
  function paintToolState() {
    var R = window.HYT_ROADMAP;
    var plan = R && R.state ? R.state : null;
    var empty = !plan || !plan.ids || !plan.ids.length;
    /* the page needs to know the board is empty, not only the tools: an empty board carries no
       tools row and no join row at all, so the one way to start sits directly under the tabs */
    var surface = document.getElementById('hyt-roadmap-surface');
    if (surface) surface.classList.toggle('hyt-board-empty', empty);
    var onCanvas = !plan || !plan.layout || plan.layout === 'canvas';
    TOOLS_NEED_A_BOX.forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.disabled = empty || (!onCanvas && TOOLS_NEED_CANVAS.indexOf(id) >= 0);
    });
    /* one box cannot be joined to another, so the join row waits for the second */
    var cannotJoin = !plan || !plan.ids || plan.ids.length < 2;
    JOIN_NEEDS_BOXES.forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.disabled = cannotJoin;
    });
    /* The join row keeps its place too. On an empty board it is open and disabled - the row is
       where the person will draw the first arrow, and hiding it was half of why the page jumped.
       Once there is a plan the row is left exactly as the person set it with the Join tool. */
    if (empty) {
      var bar = document.getElementById('hyt-join-bar');
      if (bar) bar.classList.remove('is-collapsed');
      /* open, but not lit: the tool is lit when the person has it on, and a lit control that cannot
         act yet reads as a promise the page does not keep */
      var joinBtn = document.getElementById('hyt-tool-join');
      if (joinBtn) joinBtn.setAttribute('aria-expanded', 'true');
    }
  }

  function announceOnce(text) {
    var el = document.getElementById('hyt-rm-status');
    if (el) el.textContent = text;
  }

  function wireProjects() {
    var fresh = document.getElementById('hyt-project-new');
    var form = document.getElementById('hyt-project-form');
    var nameInput = document.getElementById('hyt-project-name');
    var create = document.getElementById('hyt-project-create');
    var cancel = document.getElementById('hyt-project-cancel');

    function closeForm() { if (form) form.hidden = true; namingExisting = false; }

    function openForm() {
      if (!form) return;
      /* The draft keeps the track the page is on: the roadmap's own list beside the search box is
         the one place a track is chosen, so this box asks for the one thing it alone knows. */
      form.hidden = false;
      /* On a phone the box opens below the fold and the dock covers its last line, so Create was
         a control a thumb had to go looking for. The box is brought into the middle of the screen
         when it opens; the page has room to scroll either way. */
      try { form.scrollIntoView({ block: 'center' }); } catch (e) { /* no smooth scroll */ }
      /* The caret goes in on a pointer device only. On a phone, focusing the name field raises the
         keyboard over the box the person just asked for, before they have chosen to type - the same
         rule the dashboard's "Add your CV" follows. */
      var pointerFine = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
      if (nameInput && pointerFine) { try { nameInput.focus({ preventScroll: true }); } catch (e) { /* no focus, still usable */ } }
    }

    projectFormOpen = openForm;
    if (fresh) fresh.addEventListener('click', openForm);
    /* A link may ask for the form: the Projects tab's New project is roadmap.html?new=1, because a
       project is a plan and a plan is begun where it is built. */
    var wantsNew = '';
    try { wantsNew = String(new URLSearchParams(window.location.search).get('new') || '').trim(); } catch (e) { wantsNew = ''; }
    if (wantsNew === '1') setTimeout(openForm, 0);
    if (cancel) cancel.addEventListener('click', closeForm);

    if (create) create.addEventListener('click', function () {
      var name = nameInput ? String(nameInput.value || '').trim() : '';
      var R = window.HYT_ROADMAP;
      if (!R || typeof R.startProject !== 'function') return;
      /* A project is a draft until it has a first step, and a draft lives in the plan the page is
         showing. Starting a second one replaced the first without a word: the name changed, the
         steps went, and nothing said the draft had gone. One draft at a time is the rule, and this
         says it rather than losing the work. */
      var openDraft = R.state && R.state.draft && !(typeof R.projectId === 'function' && R.projectId());
      if (openDraft) {
        var draftName = typeof R.projectName === 'function' ? R.projectName() : '';
        announceOnce('Finish "' + (draftName || 'the project you started') + '" first: it becomes a project when it has a first step.');
        closeForm();
        return;
      }
      /* the track is the page's own, chosen once beside the search box */
      var source = document.getElementById('hyt-rm-track');
      var track = source ? String(source.value || '') : '';
      /* A plan that is already on the canvas is named, not begun: Create would blank the board and
         take the course that was just added with it.
       *
       * AND IT IS DECIDED FROM THE CANVAS, NOT FROM A FLAG. namingExisting is set by the event that
         asks for a name and cleared by anything that closes the form, so a press that arrives after
         a close - or in a page whose surface was wired twice - read it as false and went to
         startProject, which blanks the board and writes the default name. Measured on a loaded
         machine: the field held "Python path" and the plan held one box at the moment of the press,
         and the page came back with no boxes, the default name and one write carrying zero boxes.
         So the guard is the work on screen: a plan with boxes on it and no project yet is named
         here, whatever the flag says. A plan with nothing on it still starts fresh. */
      var boxesOnBoard = !!(R && R.state && Array.isArray(R.state.ids) && R.state.ids.length);
      if ((namingExisting || boxesOnBoard) && R && typeof R.namePlan === 'function') {
        /* An empty field is not a dead end. The plan on the board already carries a name - the one
           the writer gave it when the track was chosen - so pressing Create with nothing typed keeps
           that name and closes the form, instead of answering "give the project a name first" over a
           plan that has one. Measured 25 December on a fresh board after choosing a track: the
           account held "My first roadmap" and the page asked for a name. A plan with no name yet
           still gets the refusal below, because there is nothing to keep. */
        if (!name) {
          var kept = (typeof R.projectName === 'function' ? String(R.projectName() || '').trim() : '')
            || String((R.state && R.state.folderName) || '').trim();
          if (kept) {
            announceOnce('Kept the name "' + kept + '". It is on your account.');
            namingExisting = false;
            closeForm();
            if (nameInput) nameInput.value = '';
            if (window.HYT_ROADMAP_SURFACE) window.HYT_ROADMAP_SURFACE.showTab('plan');
            return;
          }
        }
        var named = R.namePlan(name);
        if (!named || !named.ok) { announceOnce('Give the project a name first.'); return; }
        namingExisting = false;
        closeForm();
        if (nameInput) nameInput.value = '';
        /* SAVED WHATEVER THE TRACK IS, AND THE SENTENCE SAYS WHAT HAPPENED.
         *
         * This branch used to return here when no track was chosen, announcing "Named X. Pick a
         * track whenever you like; it saves as you work." Nothing was written: the plan stayed in
         * the browser under a name, the account kept the empty row the page had created under the
         * default name, and the page said it saved. Measured on the create-flow spec: namePlan ran
         * with the box on the board, saveProject was never called, and the account answered
         * "My first roadmap:0". A plan with no track yet is a plan - the create path below writes
         * one under the empty track and says so - so a rename writes one too, and the announcement
         * is made after the answer instead of before it. */
        var saved = (typeof R.saveProject === 'function') ? R.saveProject() : null;
        var afterSave = function (made) {
          if (!(made && made.ok)) {
            /* a write that did not land is said, not papered over with the sentence that would have
               been true if it had */
            announceOnce('Named "' + name + '" here, but it did not reach your account just now.');
          } else if (!track) {
            announceOnce('Named "' + name + '". It is on your account; pick a track whenever you like.');
          } else {
            announceOnce('Created "' + name + '". It saves itself as you work.');
          }
          refreshDraft();
        };
        if (saved && typeof saved.then === 'function') saved.then(afterSave);
        else afterSave(saved);
        if (window.HYT_ROADMAP_SURFACE) window.HYT_ROADMAP_SURFACE.showTab('plan');
        return;
      }
      var started = R.startProject(name, track);
      if (!started || !started.ok) {
        announceOnce('Give the project a name first.');
        return;
      }
      /* A project begun from the plan on screen: the file bar handed the arrangement over before
         the form opened, and it is put into the new project here - before the track check, so a
         copy is not lost by a project that is still waiting for its track. */
      var carried = window.HYT_COPY_PLAN;
      if (carried) {
        window.HYT_COPY_PLAN = null;
        if (typeof R.copyIntoNewProject === 'function' && R.copyIntoNewProject(carried)) {
          announceOnce('Started "' + name + '" from the plan on screen.');
        }
      }
      closeForm();
      if (nameInput) nameInput.value = '';
      /* A project begun with no track stays a draft on this page: it is not written to the account
         until it has the one thing the account needs, and the page says so instead of refusing the
         press or drawing a track he did not choose. */
      if (!track) {
        /* A plan with no track yet is a plan. It is written to the account like any other, under the
           empty track, and the page says the one true thing about it rather than holding it in the
           browser until a track is chosen - which was a first-run wall in front of the thing the
           page is for. Choosing a track later is a decision, not a repair. */
        var pendingNoTrack = (typeof R.saveProject === 'function') ? R.saveProject() : null;
        if (pendingNoTrack && typeof pendingNoTrack.then === 'function') {
          pendingNoTrack.then(function (made) {
            announceOnce(made && made.ok
              ? 'Created "' + name + '". No track yet - pick one beside the search box whenever you like; it saves as you work.'
              : 'Created "' + name + '" on this page. No track yet, and it could not be saved to your account just now.');
            refreshDraft();
          });
        } else {
          /* No promise back means no write was sent: saveProject answers a promise on every path it
             has today, so this branch is reached only when it is missing or answers nothing. It
             used to announce a save ("it saves as you work") over a write that never left, which
             is the one sentence this page must not print. */
          announceOnce('Created "' + name + '" on this page. No track yet, and it is not on your account.');
          refreshDraft();
        }
        if (window.HYT_ROADMAP_SURFACE) window.HYT_ROADMAP_SURFACE.showTab('plan');
        return;
      }
      /* Create creates. The draft is written to the account here rather than waiting for a first
         step, so the project exists the moment the button is pressed and is in Projects on the way
         back in. If the account refuses, that is said in the status line instead of a button that
         looks like it did nothing. */
      var pending = (typeof R.saveProject === 'function') ? R.saveProject() : null;
      if (pending && typeof pending.then === 'function') {
        pending.then(function (made) {
          if (made && made.ok) announceOnce('Created "' + name + '". It saves itself as you work.');
          else announceOnce(made && made.why === 'account'
            ? 'That project could not be saved to your account just now.'
            : 'Created "' + name + '", but it is not on your account yet.');
          refreshDraft();
        });
      } else {
        /* The same rule as the no-track branch above: no promise, no write, and the sentence says
           where the project is instead of promising a save nobody sent. */
        announceOnce('Started "' + name + '" on this page. It is not on your account yet.');
        refreshDraft();
      }
      if (window.HYT_ROADMAP_SURFACE) window.HYT_ROADMAP_SURFACE.showTab('plan');
    });

    /* The plan has no name of its own, so it is not written yet: the form it already has is opened,
       with the track the page is on, and the line under it says why. */
    var namingExisting = false;
    document.addEventListener('hyt:roadmap-needs-name', function () {
      namingExisting = true;
      openForm();
      /* The write no longer waits for this box: the plan is already on the account under its
         default name, and this is a rename. The old line said "Name this roadmap and it saves",
         which would now be a page claiming the opposite of what it just did. */
      var nm = (window.HYT_ROADMAP && window.HYT_ROADMAP.state && window.HYT_ROADMAP.state.folderName) || 'My first roadmap';
      announceOnce('Saved to your account as "' + nm + '". Name it whatever you like.');
    });
    document.addEventListener('hyt:roadmap-change', function () { paintToolState(); refreshDraft(); });
    document.addEventListener('hyt:roadmap-project', function () { refreshDraft(); });
    /* the save badge changes on every write, which is the one signal that means "something was
       saved" without the graph having to publish an event */
    paintToolState();
    refreshDraft();
  }

  window.HYT_ROADMAP_SURFACE = {
    mount: mount,
    /* The naming form, opened from outside this module: the Projects tab's New project is a link
       to roadmap.html?new=1, and a spec opens it without reloading the plan it is testing. */
    openProjectForm: function () { if (projectFormOpen) projectFormOpen(); return !!projectFormOpen; },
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
    wireAddTypes();
    wireProjects();
  }
})();
