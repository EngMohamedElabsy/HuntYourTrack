/**
 * People & access: the confirmation in front of a delete, and the admin team's shape.
 *
 * Two things this file exists for, and it deliberately changes none of the page's own code - it
 * wraps the two functions the console already defines, so the same page keeps working when there
 * is no server at all (the static build lists its demo seats in this browser).
 *
 *   1. DELETING AN ACCOUNT ASKS FIRST. The delete control used to fire on the first click of the
 *      kebab menu, on the surface a person demonstrates from. Deleting is now permanent - the row
 *      and its data leave the database - so the last thing before it happens is a dialog that
 *      names the account, says it cannot be recovered, says what goes with it, and has to be
 *      answered. Cancel is the button the keyboard starts on.
 *
 *   2. THE TEAM IS DRAWN AS A TEAM. An administrator answers to the administrator that
 *      provisioned it, and the server refuses to delete or suspend one that still heads
 *      sub-admins (backend/lib/admin-hierarchy.js). This file puts that relationship on the row
 *      ("Reports to Mariam Adel" / "Head of 4 sub-admins") and offers the second way out the
 *      refusal names: make one of them the head over the rest.
 *
 * The team comes from GET /admin/team, one small read of its own, rather than from the account
 * list: the list is the console's read and this must not depend on how it is built or when it
 * arrives.
 */
(function () {
    'use strict';

    var tbody = document.getElementById('admin-users-tbody');
    if (!tbody) return;

    var teamByEmail = Object.create(null);
    var team = [];
    /* the one account the server names as the head, if any: the only row allowed to say it heads
       the team */
    var teamHeadId = null;

    function apiBase() {
        return String(window.HYT_API_BASE || '/api/v1').replace(/\/+$/, '');
    }

    function authToken() {
        try { return sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token') || ''; } catch (e) { return ''; }
    }

    function serverOn() {
        return !!(window.HYT_SERVER && typeof window.HYT_SERVER.on === 'function' && window.HYT_SERVER.on());
    }

    /* The team, as the server holds it. A failure is silent: the account list is the page's own
       business and this only adds to it, so a console that cannot read the team still works. */
    function loadTeam() {
        var token = authToken();
        if (!token || !serverOn()) return Promise.resolve(false);
        return fetch(apiBase() + '/admin/team', { headers: { Accept: 'application/json', Authorization: 'Bearer ' + token } })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (out) {
                if (!out || !Array.isArray(out.team)) return false;
                team = out.team;
                teamHeadId = out.headId ? String(out.headId) : null;
                teamByEmail = Object.create(null);
                team.forEach(function (member) {
                    teamByEmail[String(member.email || '').toLowerCase()] = member;
                });
                /* Who is reading decides what the row menu may offer. The server promotes an
                   account to administrator only for the head administrator, and a sub-admin who
                   presses it collects a 403 - a control that always refuses is worse than no
                   control, so the page asks the same question of the same answer: the signed-in
                   account's own place in this team. A member with no head above them is the head. */
                var me = null;
                try {
                    me = JSON.parse(localStorage.getItem('hyt_session_user') || localStorage.getItem('hyt_user') || 'null');
                } catch (e) { me = null; }
                var mine = me && me.email ? teamByEmail[String(me.email).toLowerCase()] : null;
                window.HYT_ADMIN_IS_HEAD = !!(mine && !mine.headId);
                var headMember = team.filter(function (m) { return String(m.id) === String(teamHeadId); })[0];
                window.HYT_ADMIN_HEAD_NAME = headMember ? (headMember.name || headMember.email || '') : '';
                return true;
            })
            .catch(function () { return false; });
    }

    function memberFor(row) {
        return row ? teamByEmail[String(row.email || '').toLowerCase()] || null : null;
    }

    /* ---------------------------------------------------------------- the dialog */

    var open = null;

    function closeDialog(answer) {
        if (!open) return;
        var done = open.resolve;
        var overlay = open.overlay;
        open = null;
        document.removeEventListener('keydown', onKeydown, true);
        if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
        if (document.activeElement && document.activeElement.blur) {
            try { document.activeElement.blur(); } catch (e) { /* nothing focused */ }
        }
        done(answer);
    }

    function onKeydown(event) {
        if (!open) return;
        if (event.key === 'Escape') { event.preventDefault(); closeDialog(false); }
        if (event.key === 'Tab') {
            /* two buttons, and focus stays between them */
            var focusable = open.overlay.querySelectorAll('button');
            if (!focusable.length) return;
            var first = focusable[0];
            var last = focusable[focusable.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
    }

    /**
     * One question, two buttons, and the answer as a promise. Cancel starts focused and Escape is
     * the same answer: the safe one is the one a hand lands on.
     */
    function ask(options) {
        return new Promise(function (resolve) {
            var overlay = document.createElement('div');
            overlay.setAttribute('role', 'dialog');
            overlay.setAttribute('aria-modal', 'true');
            overlay.setAttribute('aria-labelledby', 'hyt-account-dialog-title');
            overlay.style.cssText = [
                'position:fixed', 'inset:0', 'z-index:2147483000',
                'display:flex', 'align-items:center', 'justify-content:center',
                'padding:1rem', 'background:var(--scrim)'
            ].join(';');

            var card = document.createElement('div');
            card.style.cssText = [
                'width:100%', 'max-width:32rem', 'max-height:calc(100vh - 2rem)', 'overflow:auto',
                'background:var(--color-card-solid)',
                'color:var(--color-foreground)',
                'border:1px solid var(--color-border)',
                'border-radius:var(--radius-2xl)', 'padding:1.15rem 1.15rem 1rem',
                'box-shadow:var(--shadow-lift)',
                'font-size:0.95rem', 'line-height:1.5'
            ].join(';');

            var title = document.createElement('h2');
            title.id = 'hyt-account-dialog-title';
            title.textContent = options.title;
            title.style.cssText = 'margin:0 0 .6rem;font-size:1.05rem;font-weight:700;line-height:1.3;';

            var body = document.createElement('div');
            body.style.cssText = 'margin:0 0 1rem;color:var(--color-muted-foreground);';
            (options.lines || []).forEach(function (line) {
                var p = document.createElement('p');
                p.style.cssText = 'margin:0 0 .55rem;';
                p.innerHTML = line;
                body.appendChild(p);
            });

            var actions = document.createElement('div');
            actions.style.cssText = 'display:flex;gap:.6rem;justify-content:flex-end;flex-wrap:wrap;';

            var cancel = document.createElement('button');
            cancel.type = 'button';
            cancel.className = 'btn btn-secondary btn-sm';
            cancel.textContent = options.cancelLabel || 'Cancel';
            cancel.style.cssText = 'min-width:7rem;';
            cancel.addEventListener('click', function () { closeDialog(false); });

            var confirm = document.createElement('button');
            confirm.type = 'button';
            confirm.className = 'btn ' + (options.danger ? 'btn-danger' : 'btn-primary') + ' btn-sm';
            confirm.textContent = options.confirmLabel;
            confirm.style.cssText = 'min-width:9rem;';
            confirm.addEventListener('click', function () { closeDialog(true); });

            actions.appendChild(cancel);
            actions.appendChild(confirm);
            card.appendChild(title);
            card.appendChild(body);
            card.appendChild(actions);
            overlay.appendChild(card);

            /* a click on the dimmed area is the same as cancel; a click inside the card is not */
            overlay.addEventListener('click', function (event) {
                if (event.target === overlay) closeDialog(false);
            });

            document.body.appendChild(overlay);
            document.addEventListener('keydown', onKeydown, true);
            open = { overlay: overlay, resolve: resolve };
            cancel.focus();
        });
    }

    /* One component for every question this console asks, exposed so a handler elsewhere on the page
       asks the same way. A native window.confirm is a different-looking box for the same question,
       and headless automation cannot answer it at all - measured on 22 Dec 2026 while proving the
       employer delete: the call raised no dialog Playwright could see, so the consent step could not
       be exercised in a browser. */
    window.HYT_ADMIN_ASK = ask;

    /* ---------------------------------------------------------------- delete */

    function deleteQuestion(row) {
        var name = row.name || row.email;
        var member = memberFor(row);
        var lines = [
            '<strong>' + escapeHtml(name) + '</strong> (' + escapeHtml(row.email) + ') cannot be recovered once it is deleted. '
            + 'Its data is removed from the database completely: saved courses and follows, applications, notifications and '
            + 'saved roadmaps, and for an employer its postings.'
        ];
        if (row.role === 'admin') {
            lines.push(member && member.headName
                ? 'This account reports to ' + escapeHtml(member.headName) + '.'
                : 'This account heads the admin team.');
        }
        lines.push('This cannot be undone.');
        return { title: 'Delete this account for good?', lines: lines, confirmLabel: 'Delete for good', danger: true };
    }

    var originalUpdate = window.updateAdminUserState;

    /* The delete control is taken over here, at the click, rather than through the page's own
       handler. Two reasons: the dialog has to come before anything is sent, and the page's handler
       resolves a row by its key - which for a server account used to be the string "undefined",
       so a delete from this table wrote a note into this browser and left the account on the
       server exactly where it was. This path names the account from the row it was clicked on,
       sends the delete, and reports what the server answered. */
    function deleteAccount(email) {
        var address = String(email || '').trim().toLowerCase();
        var list = (typeof window.getAdminUsersList === 'function') ? window.getAdminUsersList() : [];
        var row = list.find(function (u) { return String(u.email || '').toLowerCase() === address; }) || { email: address, name: address };
        return ask(deleteQuestion(row)).then(function (yes) {
            if (!yes) return null;
            if (row.serverId && serverOn()) {
                return window.HYT_SERVER.request('DELETE', '/admin/users/' + encodeURIComponent(row.serverId))
                    .then(function (out) {
                        var how = out && out.mode === 'soft'
                            ? 'the account is kept but can no longer sign in'
                            : 'the account was deleted for good';
                        if (typeof window.adminUsersSay === 'function') {
                            window.adminUsersSay(address + ' was removed on the server - ' + how + '.', 'var(--success-600)');
                        }
                        return loadTeam()
                            .then(function () { return typeof window.loadServerAccounts === 'function' ? window.loadServerAccounts() : null; })
                            .then(function () {
                                if (typeof window.renderAdminUsersTable === 'function') window.renderAdminUsersTable();
                                if (typeof window.refreshAdminKpis === 'function') window.refreshAdminKpis();
                            });
                    })
                    .catch(function (err) {
                        /* The server refuses a delete that would take work with it: an employer's
                           postings and the applications waiting on them. That refusal is a
                           question, not an error, so it is asked here - with the server's own
                           counts and in this console's own dialog - and the consent goes back
                           with the delete in the same request, which is the only thing the server
                           accepts as consent. */
                        var refusal = err && err.body;
                        if (refusal && refusal.choice === 'revokePostings') {
                            return revokeAndDelete(address, row, refusal);
                        }
                        if (typeof window.adminUsersSay === 'function') {
                            window.adminUsersSay('The server refused that change, so nothing was changed: ' + String((err && err.message) || err), 'var(--danger-600)');
                        }
                        return null;
                    });
            }
            /* No server, or a seat that only exists in this browser: the page's own handler is the
               one that knows how to write it there. */
            if (typeof originalUpdate === 'function') return originalUpdate(address, { deleted: true });
            return null;
        });
    }

    /* The second question: what the delete would take with it, asked with the same component as the
       first. Cancel leaves everything as it was; the confirm repeats the delete with
       revokePostings: true, and the answer says what went. */
    function revokeAndDelete(address, row, refusal) {
        var counts = refusal.impact || {};
        var postings = Number(counts.postings) || 0;
        var waiting = Number(counts.waiting) || 0;
        var seats = Number(counts.seats) || 0;
        /* The dialog says it in the administrator's words. The server's own message carries the API
           contract - "send the delete again with revokePostings: true" - which is a sentence for a
           client, not for a person deciding whether to take somebody's postings down. */
        var held = [
            postings + ' live posting' + (postings === 1 ? '' : 's'),
            waiting + ' application' + (waiting === 1 ? '' : 's') + ' waiting',
            seats + ' other seat' + (seats === 1 ? '' : 's')
        ].filter(function (part) { return !/^0 /.test(part); }).join(', ');
        var lines = [
            '<strong>' + escapeHtml(row && row.name ? row.name : address) + '</strong> (' + escapeHtml(address) + ') still holds ' + escapeHtml(held || 'work that would go with it') + '.',
            'Deleting the account deletes its postings and closes the applications still waiting on them: '
            + 'nobody would be left able to answer those students. This cannot be undone.'
        ];
        return ask({
            title: 'This account still holds work',
            lines: lines,
            confirmLabel: 'Delete and take them with it',
            cancelLabel: 'Keep the account',
            danger: true
        }).then(function (yes) {
            if (!yes) {
                if (typeof window.adminUsersSay === 'function') {
                    window.adminUsersSay(address + ' was not deleted: it still holds what the server counted.', 'var(--warn-700)');
                }
                return null;
            }
            return window.HYT_SERVER.request('DELETE', '/admin/users/' + encodeURIComponent(row.serverId), { revokePostings: true })
                .then(function (out) {
                    var took = out && out.note ? ' ' + out.note : '';
                    if (typeof window.adminUsersSay === 'function') {
                        window.adminUsersSay(address + ' was removed on the server - the account was deleted for good.' + took, 'var(--success-600)');
                    }
                    return loadTeam()
                        .then(function () { return typeof window.loadServerAccounts === 'function' ? window.loadServerAccounts() : null; })
                        .then(function () {
                            if (typeof window.renderAdminUsersTable === 'function') window.renderAdminUsersTable();
                            if (typeof window.refreshAdminKpis === 'function') window.refreshAdminKpis();
                        });
                })
                .catch(function (err) {
                    if (typeof window.adminUsersSay === 'function') {
                        window.adminUsersSay('The server refused that change, so nothing was changed: ' + String((err && err.message) || err), 'var(--danger-600)');
                    }
                });
        });
    }

    /* Which account a row menu belongs to. The page lifts the open menu out of the table and puts
       it on the body (a cell's stacking context kept it under the next row), so the button is no
       longer inside its row when it is pressed. The page leaves the wrap it came from on the menu
       as __home, and the row is found from that; the row's key in the onclick attribute is the
       fallback, because that attribute is what the button was built with. */
    function emailForMenuButton(button) {
        var menu = button.closest ? button.closest('.hyt-kebab-menu') : null;
        if (menu && menu.__home && menu.__home.closest) {
            var tr = menu.__home.closest('tr');
            var cell = tr ? tr.querySelector('.user-email') : null;
            if (cell) return String(cell.textContent || '').trim().toLowerCase();
        }
        var inline = button.getAttribute ? String(button.getAttribute('onclick') || '') : '';
        var asked = /updateAdminUserState\('([^']*)'/.exec(inline);
        return asked ? asked[1].toLowerCase() : '';
    }

    /* Capture phase on the document: the inline onclick on the button fires in the bubble phase, so
       stopping the event here is what keeps the old single-click path from also running. */
    document.addEventListener('click', function (event) {
        var button = event.target && event.target.closest ? event.target.closest('.hyt-kebab-menu button.danger') : null;
        if (!button) return;
        var email = emailForMenuButton(button);
        if (!email) return;
        event.preventDefault();
        event.stopPropagation();
        deleteAccount(email);
    }, true);

    /* The page's own handler is still wrapped, so a delete that reaches it another way also asks
       first instead of firing on the click. A selection is the exception: it asks once, above the
       table, for every row it names, and then deletes them - a box per row would be four boxes for
       one decision, and the second one would arrive under a hand already moving away. The batch
       says it has asked with bulkConfirmed, and that flag is dropped here rather than stored on
       the row, because it is about this run and not about the account. */
    if (typeof originalUpdate === 'function') {
        window.updateAdminUserState = function (rowKey, patch) {
            if (!patch || !patch.deleted) return originalUpdate.apply(this, arguments);
            if (patch.bulkConfirmed === true) return originalUpdate.call(window, rowKey, { deleted: true });
            var key = String(rowKey || '').toLowerCase();
            return ask(deleteQuestion({ email: key, name: key, role: '' })).then(function (yes) {
                if (!yes) return null;
                return originalUpdate.call(window, rowKey, patch);
            });
        };
    }

    /* ---------------------------------------------------------------- promote */

    function promote(row) {
        var member = memberFor(row);
        var head = member && member.headName ? member.headName : 'the administrator above it';
        var others = (member && Array.isArray(member.siblingNames) ? member.siblingNames : []);
        var lines = [
            escapeHtml(row.name || row.email) + ' stops answering to ' + escapeHtml(head)
            + ' and takes over the sub-admins ' + escapeHtml(head) + ' heads today'
            + (others.length ? ' (' + others.map(escapeHtml).join(', ') + ')' : '') + '.'
        ];
        lines.push('The new head receives all seven administrator permissions and can hand the role back.');
        lines.push(escapeHtml(head) + ' then answers to ' + escapeHtml(row.name || row.email)
            + ' and heads nobody, so its account can be deleted.');
        return ask({
            title: 'Make this account the head over the other admins?',
            lines: lines,
            confirmLabel: 'Make head',
            danger: false
        }).then(function (yes) {
            if (!yes || !row.serverId) return null;
            return window.HYT_SERVER.request('POST', '/admin/users/' + encodeURIComponent(row.serverId) + '/head', {})
                .then(function (out) {
                    var moved = out && typeof out.movedSubAdmins === 'number' ? out.movedSubAdmins : 0;
                    if (typeof window.adminUsersSay === 'function') {
                        window.adminUsersSay((row.email) + ' now heads the admin team, and took over '
                            + moved + ' sub-admin' + (moved === 1 ? '' : 's') + '.', 'var(--success-600)');
                    }
                    return loadTeam()
                        .then(function () { return typeof window.loadServerAccounts === 'function' ? window.loadServerAccounts() : null; })
                        .then(function () {
                            if (typeof window.renderAdminUsersTable === 'function') window.renderAdminUsersTable();
                            if (typeof window.refreshAdminKpis === 'function') window.refreshAdminKpis();
                        });
                })
                .catch(function (err) {
                    if (typeof window.adminUsersSay === 'function') {
                        window.adminUsersSay('The server refused that change, so nothing was changed: ' + String((err && err.message) || err), 'var(--danger-600)');
                    }
                });
        });
    }

    window.HYT_ACCOUNTS_PROMOTE = function (email) {
        var list = (typeof window.getAdminUsersList === 'function') ? window.getAdminUsersList() : [];
        var row = list.find(function (u) { return u.email === String(email || '').toLowerCase(); });
        if (row) promote(row);
    };

    /* ---------------------------------------------------------------- the team on the row */

    function escapeHtml(value) {
        return String(value === undefined || value === null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function decorate() {
        if (!window.HYT_ADMIN_SERVER_USERS || !team.length) return;
        var rows = tbody.querySelectorAll('tr');
        for (var i = 0; i < rows.length; i += 1) {
            var tr = rows[i];
            var emailEl = tr.querySelector('.user-email');
            if (!emailEl) continue;
            var email = String(emailEl.textContent || '').trim().toLowerCase();
            var member = teamByEmail[email];
            if (!member) continue;
            var cell = emailEl.parentNode;
            if (!cell) continue;

            /* the relationship, in the place the eye is already at: under the address */
            var existing = cell.querySelector('.hyt-admin-head-note');
            var note = document.createElement('small');
            note.className = 'hyt-admin-head-note';
            note.style.cssText = 'display:block;margin-top:.15rem;font-size:.78rem;color:var(--color-muted-foreground);';
            var subs = Array.isArray(member.subAdmins) ? member.subAdmins : [];
            /* A head that points at itself is not a head. The seed wrote one once, and the row then
               read "Reports to Youssef Kamal" under Youssef Kamal - a sentence that contradicts
               itself, on the first row of the table a person demonstrates from. Whatever the data
               says, a row never names itself as the account it answers to: it heads the team. */
            var selfHeaded = member.headId && String(member.headId) === String(member.id);
            /* "Heads the admin team" belongs to the one account the server names as the head,
               and to nobody else. It used to be the fallback for every administrator with no
               sub-admins, so after a promotion the old head and the new one both read it and the
               table claimed two bosses the data did not have. */
            var isHead = teamHeadId && String(teamHeadId) === String(member.id);
            if (member.headName && !selfHeaded) {
                note.textContent = 'Reports to ' + member.headName;
            } else if (subs.length) {
                note.textContent = 'Head of ' + subs.length + ' sub-admin' + (subs.length === 1 ? '' : 's');
            } else if (isHead) {
                note.textContent = 'Heads the admin team';
            } else {
                /* No head to name and no sub-admins: the team is empty, and that is the fact the
                   line carries - a size, not a verdict. "Heads nobody" read as a fault in the one
                   screen the owner demonstrates from, and it was the default for every
                   administrator the data had nothing to say about. */
                note.textContent = 'No direct reports';
            }
            /* Only when it would say something different. Rewriting an identical line on every
               redraw would mutate the table the observer is watching, and the observer would then
               redraw it again - a loop that hammers the page for as long as it is open. */
            if (existing) {
                if (existing.textContent === note.textContent) continue;
                existing.remove();
            }
            cell.appendChild(note);

            /* the second way out of the delete rule, on the row it applies to */
            var menu = tr.querySelector('.hyt-kebab-menu');
            if (!menu || window.HYT_READ_ONLY) continue;
            var old = menu.querySelector('[data-promote-head]');
            if (old) old.remove();
            if (!member.headId) continue;
            var button = document.createElement('button');
            button.type = 'button';
            button.setAttribute('data-promote-head', '1');
            button.textContent = 'Make head over the other admins';
            button.addEventListener('click', function (address) {
                return function (event) {
                    if (event) event.preventDefault();
                    window.HYT_ACCOUNTS_PROMOTE(address);
                };
            }(email));
            var dangerButton = menu.querySelector('button.danger');
            if (dangerButton && dangerButton.parentNode === menu) menu.insertBefore(button, dangerButton);
            else menu.appendChild(button);
        }
    }

    /* Every redraw of the table is decorated: the page redraws after a change, on a timer while
       the account list arrives, and when a filter moves. */
    var originalRender = window.renderAdminUsersTable;
    if (typeof originalRender === 'function') {
        window.renderAdminUsersTable = function () {
            var out = originalRender.apply(this, arguments);
            try { decorate(); } catch (e) { /* the table is not built yet */ }
            return out;
        };
    }

    function boot() {
        /* The row menu draws the promote control only for the head administrator, and whether this
           account is the head is answered by the team read. So the table is drawn again once that
           answer is in, rather than leaving the first render's answer - which was "not known" -
           on screen for the rest of the visit. */
        loadTeam().then(function (ok) {
            if (!ok) return;
            decorate();
            if (typeof window.renderAdminUsersTable === 'function') {
                /* UNLESS A ROW MENU IS OPEN. Rebuilding the tbody closes the menu the person has open
                   on a row - the smoke run's employer delete case caught exactly this as "the row menu
                   closed under the press, so the table redrew between opening it and pressing the
                   item", after the page had loaded and the team read answered a moment later. The
                   redraw waits for the menu to close instead of taking it away; the promote control
                   is drawn by the next render either way, and nothing is lost because the table it
                   would draw is the table it will draw. Bounded: this only re-checks while a menu is
                   actually open, and a menu closes on its own or on the next press. */
                redrawWhenNoMenuIsOpen();
            }
        });
    }

    function redrawWhenNoMenuIsOpen() {
        if (document.querySelector('body > .hyt-kebab-menu.open')) {
            setTimeout(redrawWhenNoMenuIsOpen, 250);
            return;
        }
        try { window.renderAdminUsersTable(); } catch (e) { /* the table is not built yet */ }
    }

    /* The table is redrawn by the page whenever the account list arrives, a filter moves, or a
       decision comes back. Watching the table is what keeps the relationship on the row through
       every one of those, instead of only on the render that happened to follow a read. */
    if (typeof MutationObserver === 'function') {
        var pending = null;
        new MutationObserver(function () {
            if (pending) return;
            pending = setTimeout(function () { pending = null; try { decorate(); } catch (e) { /* not built yet */ } }, 60);
        }).observe(tbody, { childList: true, subtree: true });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
    /* One read, not four. The team used to be asked for again at 600ms, 1600ms and 3200ms on top
       of this call, because the account list arrives after this file runs and the row wanted the
       answer then - four reads of the same small endpoint before the reader had pressed anything,
       on a console whose problem is how much it reads at boot. The answer is what the redraw
       waits for, not the clock: boot() already redraws the table when the team lands, and the
       MutationObserver above decorates on every later change to it. */
})();
