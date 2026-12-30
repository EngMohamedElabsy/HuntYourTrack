/* table-select.js - select rows in a table, then act on the selection.

   The console's tables could be read and could be changed one row at a time, and there was no way
   to say "these four" and do one thing to them: an admin approving five pending accounts pressed
   Approve five times, and a wrong row in the middle of that run could not be taken back out. This
   adds the missing half of a table - the selection - and one bar that appears only once something
   is selected, so a reader who is not selecting anything pays nothing for it.

   How it holds together:
   - The table owns its rows. Every render of a table here replaces tbody.innerHTML, so this
     watches each tbody and re-dresses the rows that arrive rather than wrapping the render
     functions of the page - a page that redraws its own table keeps working unchanged.
   - A row is selectable when it carries data-row-key. A row without one is not a record: the
     "no rows" sentence is a row too, and it gets no checkbox.
   - The selection is kept by key, not by row, so it survives paging: three accounts ticked on page
     one are still ticked when the reader comes back to page one, and the bar counts all of them.
   - What an action does belongs to the page (it knows what a row is); how a selection is made and
     asked about belongs here. The one question a destructive action asks is the console's own
     dialog (window.HYT_ADMIN_ASK), never a native confirm - headless automation cannot answer one,
     so a flow that used it could not be proven at all. */
(function () {
    'use strict';

    var BOX = 'input[data-hyt-sel-box]';

    function textOf(el) {
        return el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : '';
    }

    function Controller(table, config) {
        this.table = table;
        this.config = config || {};
        this.selected = new Set();
        this.lastIndex = -1;
        this.running = false;
        this.observer = null;
        this.buildHead();
        this.buildBar();
        this.observe();
        this.decorate();
    }

    /* ---------------------------------------------------------------- structure */

    Controller.prototype.tbodies = function () {
        return Array.prototype.slice.call(this.table.tBodies || []);
    };

    Controller.prototype.rows = function () {
        var out = [];
        this.tbodies().forEach(function (tb) {
            Array.prototype.forEach.call(tb.rows, function (tr) {
                if (tr.getAttribute('data-row-key')) out.push(tr);
            });
        });
        return out;
    };

    Controller.prototype.buildHead = function () {
        var thead = this.table.tHead;
        if (!thead || !thead.rows.length) return;
        var tr = thead.rows[0];
        if (tr.querySelector('[data-hyt-sel-head]')) return;

        var th = document.createElement('th');
        th.className = 'hyt-sel-cell';
        th.setAttribute('data-hyt-sel-head', '');
        th.scope = 'col';

        var box = document.createElement('input');
        box.type = 'checkbox';
        box.className = 'hyt-sel-box';
        box.setAttribute('data-hyt-sel-box', '');
        box.setAttribute('data-hyt-sel-all', '');
        box.setAttribute('aria-label', this.config.selectAllLabel || 'Select every row on this page');
        th.appendChild(box);
        tr.insertBefore(th, tr.firstChild);

        /* The tables here are measured by their colgroup (table-columns.js drags these widths), so
           the new column needs its own col or every width after it moves one column to the left. */
        var group = this.table.querySelector('colgroup');
        if (group && !group.querySelector('[data-hyt-sel-col]')) {
            var col = document.createElement('col');
            col.className = 'hyt-sel-col';
            col.setAttribute('data-hyt-sel-col', '');
            group.insertBefore(col, group.firstChild);
        }
        this.allBox = box;
    };

    Controller.prototype.buildBar = function () {
        var self = this;
        var bar = document.createElement('div');
        bar.className = 'hyt-selbar';
        bar.hidden = true;
        bar.setAttribute('data-hyt-sel-bar', '');

        var count = document.createElement('span');
        count.className = 'hyt-selbar-count';
        count.setAttribute('role', 'status');
        count.setAttribute('aria-live', 'polite');
        bar.appendChild(count);

        var actions = document.createElement('div');
        actions.className = 'hyt-selbar-actions';
        (this.config.actions || []).forEach(function (action) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn btn-sm ' + (action.tone === 'danger' ? 'btn-danger' : (action.tone === 'primary' ? 'btn-primary' : 'btn-secondary'));
            btn.textContent = action.label;
            btn.setAttribute('data-hyt-sel-action', action.id);
            btn.addEventListener('click', function () { self.run(action); });
            actions.appendChild(btn);
        });
        bar.appendChild(actions);

        var clear = document.createElement('button');
        clear.type = 'button';
        clear.className = 'hyt-selbar-clear';
        clear.textContent = 'Clear';
        clear.addEventListener('click', function () { self.clear(); });
        bar.appendChild(clear);

        /* The bar sits directly above the rows it acts on, inside the same panel, so the count and
           the ticks are never on different scroll positions. */
        var host = this.config.barHost || this.table.closest('.table-responsive') || this.table;
        host.parentNode.insertBefore(bar, host);
        this.bar = bar;
        this.countEl = count;
        this.actionEls = actions.querySelectorAll('button');
    };

    Controller.prototype.observe = function () {
        var self = this;
        if (typeof MutationObserver === 'function') {
            this.observer = new MutationObserver(function () { self.decorate(); });
            this.tbodies().forEach(function (tb) { self.observer.observe(tb, { childList: true }); });
        }
        this.table.addEventListener('click', function (e) { self.onClick(e); });
        this.table.addEventListener('change', function (e) { self.onChange(e); });
    };

    /* ---------------------------------------------------------------- dressing */

    Controller.prototype.decorate = function () {
        var self = this;
        var label = this.config.rowLabel;
        this.rows().forEach(function (tr) {
            var cell = tr.querySelector('td[data-hyt-sel-cell]');
            if (!cell) {
                cell = document.createElement('td');
                cell.className = 'hyt-sel-cell';
                cell.setAttribute('data-hyt-sel-cell', '');
                var box = document.createElement('input');
                box.type = 'checkbox';
                box.className = 'hyt-sel-box';
                box.setAttribute('data-hyt-sel-box', '');
                cell.appendChild(box);
                tr.insertBefore(cell, tr.firstChild);
            }
            /* named apart from the box made above: the same function already holds a checkbox it
               built, and two vars of one name in one scope is the one shape the type checker refuses
               outright, whichever of the two it sees first */
            var rowBox = cell.querySelector(BOX);
            var key = tr.getAttribute('data-row-key');
            rowBox.checked = self.selected.has(key);
            var name = typeof label === 'function' ? label(tr) : textOf(tr.cells[1] || tr);
            rowBox.setAttribute('aria-label', (self.config.selectLabel || 'Select') + ' ' + (name || 'this row'));
            tr.classList.toggle('is-selected', rowBox.checked);
        });

        /* The one row that is a sentence rather than a record spans every column, and it was
           written for a table without this column. Left alone it stops one column short. */
        var headRow = this.table.tHead && this.table.tHead.rows[0];
        var width = headRow ? headRow.cells.length : 0;
        this.tbodies().forEach(function (tb) {
            Array.prototype.forEach.call(tb.rows, function (tr) {
                if (tr.getAttribute('data-row-key')) return;
                if (tr.cells.length === 1 && width) tr.cells[0].colSpan = width;
            });
        });

        this.syncAll();
        this.paint();
    };

    Controller.prototype.syncAll = function () {
        if (!this.allBox) return;
        var rows = this.rows();
        var on = rows.filter(function (tr) { return tr.classList.contains('is-selected'); }).length;
        this.allBox.checked = rows.length > 0 && on === rows.length;
        this.allBox.indeterminate = on > 0 && on < rows.length;
    };

    Controller.prototype.paint = function () {
        if (!this.bar) return;
        var n = this.selected.size;
        this.bar.hidden = n === 0;
        this.countEl.textContent = n === 0 ? '' : (n + (n === 1 ? ' row selected' : ' rows selected'));
        if (this.actionEls) {
            Array.prototype.forEach.call(this.actionEls, function (btn) {
                btn.disabled = this.running;
            }, this);
        }
    };

    /* ---------------------------------------------------------------- selection */

    Controller.prototype.onClick = function (e) {
        var box = e.target && e.target.closest ? e.target.closest(BOX) : null;
        if (!box || !this.table.contains(box) || box.hasAttribute('data-hyt-sel-all')) return;
        var rows = this.rows();
        var idx = rows.indexOf(box.closest('tr'));
        if (idx < 0) return;
        if (e.shiftKey && this.lastIndex >= 0 && this.lastIndex !== idx) {
            var from = Math.min(this.lastIndex, idx);
            var to = Math.max(this.lastIndex, idx);
            var on = box.checked;
            var self = this;
            for (var i = from; i <= to; i++) {
                var key = rows[i].getAttribute('data-row-key');
                if (on) this.selected.add(key); else this.selected.delete(key);
                var b = rows[i].querySelector(BOX);
                if (b) b.checked = on;
                rows[i].classList.toggle('is-selected', on);
            }
            this.syncAll();
            this.paint();
        }
        this.lastIndex = idx;
    };

    Controller.prototype.onChange = function (e) {
        var box = e.target;
        if (!box || !box.matches || !box.matches(BOX)) return;
        if (box.hasAttribute('data-hyt-sel-all')) {
            var on = box.checked;
            this.rows().forEach(function (tr) {
                var key = tr.getAttribute('data-row-key');
                if (on) this.selected.add(key); else this.selected.delete(key);
                var b = tr.querySelector(BOX);
                if (b) b.checked = on;
                tr.classList.toggle('is-selected', on);
            }, this);
            this.paint();
            return;
        }
        var tr = box.closest('tr');
        if (!tr) return;
        var key = tr.getAttribute('data-row-key');
        if (!key) return;
        if (box.checked) this.selected.add(key); else this.selected.delete(key);
        tr.classList.toggle('is-selected', box.checked);
        this.syncAll();
        this.paint();
    };

    Controller.prototype.clear = function () {
        this.selected.clear();
        this.lastIndex = -1;
        this.rows().forEach(function (tr) {
            tr.classList.remove('is-selected');
            var b = tr.querySelector(BOX);
            if (b) b.checked = false;
        });
        this.syncAll();
        this.paint();
    };

    /* ---------------------------------------------------------------- acting */

    Controller.prototype.ask = function (action, keys) {
        if (!action.confirm) return Promise.resolve(true);
        var ask = this.config.ask || window.HYT_ADMIN_ASK;
        if (typeof ask !== 'function') return Promise.resolve(true);
        var question = typeof action.confirm === 'function' ? action.confirm(keys) : action.confirm;
        return Promise.resolve(ask(question)).then(function (yes) { return yes === true; });
    };

    Controller.prototype.run = function (action) {
        var self = this;
        if (this.running) return Promise.resolve(null);
        var keys = Array.from(this.selected);
        if (!keys.length) return Promise.resolve(null);
        this.running = true;
        this.paint();
        return Promise.resolve()
            .then(function () { return self.ask(action, keys); })
            .then(function (yes) {
                if (!yes) return null;
                return action.run(keys, self);
            })
            .then(function (result) {
                self.running = false;
                if (action.keepSelection) self.paint(); else self.clear();
                return result;
            })
            .catch(function (err) {
                self.running = false;
                self.paint();
                if (window.console && console.error) console.error('[table-select] ' + (action && action.id) + ' failed', err);
                return null;
            });
    };

    /* ---------------------------------------------------------------- public */

    var attached = new WeakMap();

    function attach(table, config) {
        if (!table) return null;
        var existing = attached.get(table);
        if (existing) return existing;
        var controller = new Controller(table, config);
        attached.set(table, controller);
        return controller;
    }

    window.HYT_TABLE_SELECT = {
        attach: attach,
        get: function (table) { return attached.get(table) || null; }
    };
})();
