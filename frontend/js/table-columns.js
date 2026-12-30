/* Column widths a reader sets by dragging a column edge.
 *
 * The console's tables carry widths measured once at 1440 - <col class="hyt-col-user"> and its
 * neighbours, sized to what each column holds. A width measured once is wrong for the row in front
 * of you: a provider name longer than the sample, a filter that leaves two rows, a screen that is
 * not the one it was measured on. He asked to widen or narrow a column by dragging its edge
 * (voice note, 13 Dec 2026).
 *
 * The colgroup is the thing driven, not the cells. It is already where the widths live - the
 * classes on <col> set them - and it is the one part of a table a redraw does not touch: the
 * console rewrites tbody.innerHTML on every filter, sort and page, and the catalogue view replaces
 * the whole <table> string. A width written on a td would be gone on the next keystroke in the
 * search box; a width on a <col> survives the row redraw, and when the table itself is replaced the
 * stored widths are written back onto the new colgroup by the observer at the bottom of this file.
 *
 * A drag freezes every column at the width it has at that moment and then moves the one under the
 * pointer. The table grows or shrinks and its box scrolls sideways; the columns beside it do not
 * give up room to make space, because that would undo the widths they were measured for.
 *
 * Fixed layout is set at the first drag and not before: under auto layout a browser widens a
 * column to its longest word and an edge the reader moved springs back to where it was. A table
 * nobody has resized lays out exactly as it did, percentages and all.
 */
(function () {
    'use strict';

    var STORE = 'hyt_col_widths_v1';   /* { "<page><table key>": [px, px, ...] } */
    var MIN = 56;                      /* the narrowest a column can be dragged to */
    var MOVE = 3;                      /* px the pointer must travel before a press is a drag */
    var SELECTOR = 'table.data-table, table.hyt-table, table.hyt-cat-view-table';

    var store = readStore();
    var drag = null;
    var pending = [];
    var queued = false;

    function readStore() {
        try {
            var parsed = JSON.parse(localStorage.getItem(STORE) || '{}');
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch (e) {
            return {};
        }
    }

    function saveStore() {
        try {
            localStorage.setItem(STORE, JSON.stringify(store));
        } catch (e) {
            /* A browser that refuses storage still resizes for this visit; it just forgets. */
        }
    }

    /* A key that survives a reload and a redraw. The id is the table's own name where it has one;
       otherwise the position in the document, which is what a table without an id is - the users
       table, the only one, sits in the same wrapper on every visit. The column count is part of the
       key so widths stored for a seven-column table are not handed to a five-column one. */
    function keyFor(table) {
        var columns = table.tHead && table.tHead.rows.length ? table.tHead.rows[0].cells.length : 0;
        if (table.id) return location.pathname + '#' + table.id + '/' + columns;
        var parts = [];
        var node = table;
        while (node && node !== document.body && node.parentElement) {
            var index = 0;
            var child = node.parentElement.firstElementChild;
            while (child && child !== node) {
                index++;
                child = child.nextElementSibling;
            }
            parts.unshift(index);
            if (node.id) {
                parts[0] = '#' + node.id;
                break;
            }
            node = node.parentElement;
        }
        return location.pathname + '/' + parts.join('/') + '/' + columns;
    }

    function colsOf(table) {
        var group = table.querySelector('colgroup');
        var columns = table.tHead && table.tHead.rows.length ? table.tHead.rows[0].cells.length : 0;
        if (!group) {
            group = document.createElement('colgroup');
            for (var i = 0; i < columns; i++) group.appendChild(document.createElement('col'));
            table.insertBefore(group, table.firstChild);
        }
        return Array.prototype.slice.call(group.children);
    }

    function widthsOf(table) {
        var cells = table.tHead.rows[0].cells;
        return Array.prototype.map.call(cells, function (cell) {
            return Math.round(cell.getBoundingClientRect().width);
        });
    }

    function applyWidths(table, widths) {
        var cols = colsOf(table);
        if (cols.length !== widths.length) return false;
        var total = 0;
        cols.forEach(function (col, i) {
            var width = Math.max(MIN, Math.round(widths[i]));
            col.style.width = width + 'px';
            total += width;
        });
        table.style.tableLayout = 'fixed';
        table.style.width = total + 'px';
        table.style.minWidth = total + 'px';
        return true;
    }

    function mount(table) {
        if (!table.tHead || !table.tHead.rows.length) return;
        var cells = table.tHead.rows[0].cells;
        if (cells.length < 2) return;
        table.classList.add('hyt-col-resizable');
        var saved = store[keyFor(table)];
        if (saved && saved.length === cells.length) applyWidths(table, saved);
        /* Every column but the last carries a grip: the last column's right edge is the table's
           own edge, and dragging it would only make the table wider with nothing after it. */
        for (var i = 0; i < cells.length - 1; i++) {
            if (cells[i].querySelector('.hyt-col-grip')) continue;
            var grip = document.createElement('span');
            grip.className = 'hyt-col-grip';
            grip.setAttribute('aria-hidden', 'true');
            cells[i].appendChild(grip);
        }
    }

    /* The edge under the pointer, marked on every row while it is held: a line down the whole
       table says where the column now ends, which a mark on the header alone does not. The rows
       are the only place a column boundary is visible, and a drag lasts as long as the press. */
    function markEdge(table, index, on) {
        var rows = table.rows;
        for (var i = 0; i < rows.length; i++) {
            var cell = rows[i].cells[index];
            if (cell) cell.classList[on ? 'add' : 'remove']('is-col-edge');
        }
    }

    function onDown(event) {
        var grip = event.target && event.target.closest ? event.target.closest('.hyt-col-grip') : null;
        if (!grip || event.button !== 0 || !event.isPrimary) return;
        var table = grip.closest('table');
        if (!table || !table.tHead) return;
        drag = {
            table: table,
            grip: grip,
            index: Array.prototype.indexOf.call(table.tHead.rows[0].cells, grip.parentElement),
            startX: event.clientX,
            base: widthsOf(table),
            moved: false
        };
        window.addEventListener('pointermove', onMove, true);
        window.addEventListener('pointerup', onUp, true);
        window.addEventListener('pointercancel', onUp, true);
        /* The press is the edge's, not the header label's: no text selection, no label drag. */
        event.preventDefault();
    }

    function onMove(event) {
        if (!drag) return;
        var dx = event.clientX - drag.startX;
        if (!drag.moved) {
            if (Math.abs(dx) < MOVE) return;
            drag.moved = true;
            applyWidths(drag.table, drag.base);
            drag.table.classList.add('hyt-col-resizing');
            document.body.classList.add('hyt-col-resizing');
            drag.grip.classList.add('is-active');
            markEdge(drag.table, drag.index, true);
        }
        var next = drag.base.slice();
        next[drag.index] = Math.max(MIN, drag.base[drag.index] + dx);
        applyWidths(drag.table, next);
        event.preventDefault();
    }

    function onUp() {
        if (!drag) return;
        var finished = drag;
        drag = null;
        window.removeEventListener('pointermove', onMove, true);
        window.removeEventListener('pointerup', onUp, true);
        window.removeEventListener('pointercancel', onUp, true);
        finished.table.classList.remove('hyt-col-resizing');
        document.body.classList.remove('hyt-col-resizing');
        finished.grip.classList.remove('is-active');
        markEdge(finished.table, finished.index, false);
        if (!finished.moved) return;   /* a press that did not move is not a resize */
        store[keyFor(finished.table)] = widthsOf(finished.table);
        saveStore();
    }

    /* A redraw can add a table, replace one, or swap the colgroup under one. Everything that
       arrives is checked once per frame, and a table that already carries stored widths gets them
       back. Writing only when the rendered widths are not the stored ones keeps a filter keystroke
       from costing a style recalculation on a table that was already right. */
    function note(node) {
        if (!node || node.nodeType !== 1) return;
        if (node.matches && node.matches(SELECTOR)) {
            pending.push(node);
            return;
        }
        if (node.querySelectorAll) {
            Array.prototype.forEach.call(node.querySelectorAll(SELECTOR), function (table) {
                pending.push(table);
            });
        }
        var host = node.closest ? node.closest(SELECTOR) : null;
        if (host) pending.push(host);
    }

    function refresh(table) {
        if (!table.isConnected) return;
        if (!table.classList.contains('hyt-col-resizable')) {
            mount(table);
            return;
        }
        if (drag && drag.table === table) return;
        var saved = store[keyFor(table)];
        var group = table.querySelector('colgroup');
        if (!saved || !group || group.children.length !== saved.length) return;
        var current = widthsOf(table);
        var differs = current.some(function (width, i) {
            return Math.abs(width - saved[i]) > 1;
        });
        if (differs) applyWidths(table, saved);
    }

    function boot() {
        Array.prototype.forEach.call(document.querySelectorAll(SELECTOR), function (table) {
            if (table.classList.contains('hyt-col-resizable')) refresh(table);
            else mount(table);
        });
        document.addEventListener('pointerdown', onDown, true);
        new MutationObserver(function (records) {
            for (var i = 0; i < records.length; i++) {
                var added = records[i].addedNodes;
                for (var j = 0; j < added.length; j++) note(added[j]);
            }
            if (!pending.length || queued) return;
            queued = true;
            requestAnimationFrame(function () {
                queued = false;
                var list = pending;
                pending = [];
                for (var k = 0; k < list.length; k++) refresh(list[k]);
            });
        }).observe(document.body, { childList: true, subtree: true });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
