/* What this page owes a student who has already applied: the truth, after a reload.
 *
 * The record lives on the account and the dashboard reads it from GET /applications. This page
 * did not read it at all, so a student who applied, reloaded and came back to the same details
 * page found "Apply through HuntYourTrack" exactly as it was before - the application looked
 * lost even though it was recorded. The button below reads the same list the dashboard reads,
 * once per page load, and turns the control into the state it is actually in.
 *
 * Nothing here is stored in this browser: if the list cannot be read, the button is left exactly
 * as the page drew it. A page that cannot check must not claim an application exists, and it must
 * not claim one does not.
 */
(function (window) {
  'use strict';

  var CHECKED = false;

  function signedIn() {
    try { return !!window.localStorage.getItem('hyt_token'); } catch (e) { return false; }
  }

  function targetId() {
    try { return new URLSearchParams(window.location.search).get('id'); } catch (e) { return null; }
  }

  /* An application row names the thing it is for in more than one column depending on where it was
     written: target_id is the server's own, internship_external is the catalogue id the page's URL
     carries, and older rows use the camel case pair. Reading only the first one that happens to be
     set missed the row on shapes it did not expect, which is a page that looks like it forgot the
     application. Every candidate is compared instead. */
  var ID_KEYS = ['target_id', 'targetId', 'internship_external', 'internshipId', 'target_external', 'externalId'];

  function isFor(row, id) {
    if (!row) return false;
    for (var i = 0; i < ID_KEYS.length; i++) {
      var value = row[ID_KEYS[i]];
      if (value !== undefined && value !== null && String(value) === String(id)) return true;
    }
    return false;
  }

  function mark(button, row) {
    /* The control is replaced rather than disabled. A greyed button still reads as a button and
       invites a press that will do nothing; the state a student is in here is "done", so the
       panel says so in a line and leaves the actions that still work (the partner link above,
       favorites, report) where they are. Removing the node also removes its click handler, so
       the dialog cannot be opened from it at all - the server would answer a duplicate with the
       row it has, but a control that is already applied has nothing left to offer. */
    var when = row && (row.submitted_at || row.submittedAt);
    var day = '';
    if (when) {
      var d = new Date(when);
      if (!isNaN(d.getTime())) day = ' on ' + d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    }
    var done = document.createElement('div');
    done.id = 'details-apply-applied';
    done.setAttribute('role', 'status');
    done.style.cssText = 'border:1px solid var(--color-border);border-radius:10px;padding:.65rem .85rem;'
      + 'background:var(--color-muted);text-align:center;line-height:1.45;';
    var head = document.createElement('span');
    head.style.cssText = 'display:block;font-size:.9rem;font-weight:700;color:var(--color-foreground);';
    head.textContent = 'Applied \u2713 recorded on your account';
    var tail = document.createElement('span');
    tail.style.cssText = 'display:block;font-size:.78rem;color:var(--color-muted-foreground);margin-top:.2rem;';
    tail.textContent = 'In your workspace' + day + '. Pressing again does not file a second one.';
    /* The line says the application is in the workspace; this is the way there. The partner link
       above it stays where it is, because on a catalogue listing that is still the only control
       that reaches the employer. */
    var link = document.createElement('a');
    link.href = 'student.html#student-applications-list';
    link.textContent = 'View your application';
    link.style.cssText = 'display:inline-block;margin-top:.45rem;font-size:.8rem;font-weight:600;'
      + 'color:var(--color-accent);text-decoration:none;';
    done.appendChild(head);
    done.appendChild(tail);
    done.appendChild(link);
    button.replaceWith(done);
  }

  function check() {
    if (CHECKED) return;
    var button = document.getElementById('details-apply-in-app');
    var id = targetId();
    if (!button || !id) return;
    if (!signedIn()) return;
    if (!window.HYT_SERVER || !window.HYT_SERVER.applications || typeof window.HYT_SERVER.applications.list !== 'function') return;
    CHECKED = true;
    window.HYT_SERVER.applications.list().then(function (rows) {
      var hit = (rows || []).find(function (r) { return isFor(r, id); });
      /* The page may have redrawn while the list was in flight, so the button is read again
         rather than used from the closure. */
      var live = document.getElementById('details-apply-in-app');
      if (hit && live) mark(live, hit);
    }).catch(function () {
      /* Unreadable list: the button stays as drawn. CHECKED stays true so a failing endpoint is
         asked once per load, not on every mutation. */
    });
  }

  function watch() {
    check();
    if (CHECKED) return;
    /* The details render swaps the panel's innerHTML after the record arrives, so the button does
       not exist yet at DOMContentLoaded. Watching the body costs nothing on a page this small and
       stops the moment the check has run. */
    var observer = new MutationObserver(function () {
      check();
      if (CHECKED) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    setTimeout(function () { observer.disconnect(); }, 15000);
  }

  /* Called by the apply dialog the moment the server says the record exists. Without this the
     panel kept offering "Mark as applied" until the next reload, so the student who had just
     applied was looking at a control that invited them to do it again. */
  function refresh() {
    CHECKED = false;
    check();
  }

  window.HYT_DETAILS_APPLIED = { refresh: refresh, check: check };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch);
  else watch();
})(window);
