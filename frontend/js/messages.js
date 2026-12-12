/* HuntYourTrack · messages
   One thread model for the three workspaces:
     student  → messages the platform admin
     employer → messages the platform admin
     provider → messages route to the platform admin as well

   Two stores, one panel.

   On a page served by our own API (window.HYT_SERVER.on() is true) the threads are the
   server's: GET /threads, GET /threads/:id, POST /threads, POST /messages, POST
   /threads/:id/read. A message a student writes is the row the admin reads, on another
   machine, and a reply comes back to the student after a reload. Nothing is kept in the
   browser, so two people are looking at the same conversation.

   On the static preview (github.io, file://) there is no API on that origin, so the panel
   keeps the local store it has always had, under hyt_threads_v1: threads next to the
   roadmap and the approvals queue, written in one workspace and read in another.

   The markup, the thread shape and the unread rules are the same in both stores, so the
   three pages that mount this file are unchanged. */
(function () {
  'use strict';
  var KEY = 'hyt_threads_v1';
  var ROLES = { student: 'Student', employer: 'Employer', provider: 'Provider', admin: 'Admin' };

  /* ---------------------------------------------------------------- local store */
  function all() {
    var list;
    try {
      var t = JSON.parse(localStorage.getItem(KEY) || '[]');
      list = Array.isArray(t) ? t : [];
    } catch (e) { list = []; }
    return migrateLegacy(list);
  }

  /* Course pages write "Report Issue" threads under the older key. Fold them into the
     thread model once so a report raised from a course page is the same thread the
     admin answers here. */
  function migrateLegacy(list) {
    /* Runs on every load: a report raised from a course page after this feature shipped
       still lands in the admin inbox, and already-imported ones are skipped by legacyId. */
    var legacy;
    try { legacy = JSON.parse(localStorage.getItem('hyt_support_chats_v1') || '[]'); } catch (e) { legacy = []; }
    if (Array.isArray(legacy) && legacy.length) {
      legacy.forEach(function (c) {
        if (list.some(function (t) { return t.legacyId === c.id; })) return;
        var messages = (c.messages || []).map(function (m) {
          return {
            id: 'msg-' + Math.random().toString(36).slice(2, 9),
            from: m.sender === 'admin' ? 'admin' : 'user',
            name: m.sender === 'admin' ? 'HuntYourTrack Admin' : (m.senderName || c.userName || 'Account'),
            role: m.sender === 'admin' ? 'admin' : 'student',
            text: m.text || '', at: m.at || c.createdAt || new Date().toISOString()
          };
        });
        list.push({
          id: 'thr-legacy-' + String(c.id || Math.random().toString(36).slice(2, 8)),
          legacyId: c.id, subject: (c.courseTitle ? c.courseTitle + ' — ' : '') + (c.reason || 'Course report'),
          role: 'student', name: c.userName || 'Student', email: c.userEmail || '', org: '',
          courseTitle: c.courseTitle || '', createdAt: c.createdAt || new Date().toISOString(),
          updatedAt: c.createdAt || new Date().toISOString(),
          readByAdmin: false, readByUser: true, messages: messages
        });
      });
      save(list);
    }
    return list;
  }
  function save(list) { localStorage.setItem(KEY, JSON.stringify(list)); }
  function id(prefix) { return prefix + '-' + Date.now().toString(36) + Math.floor(Math.random() * 900 + 100); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
    });
  }
  function when(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var diff = Math.round((Date.now() - d.getTime()) / 60000);
    if (diff < 1) return 'just now';
    if (diff < 60) return diff + ' min ago';
    if (diff < 1440) return Math.round(diff / 60) + ' h ago';
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  }
  function reason(err) {
    return String((err && err.message) || err || 'unknown error');
  }
  function mine(viewer, who) {
    if (serverOn()) return cachedThreads();
    return all().filter(function (t) {
      if (viewer === 'admin') return true;
      var email = String(who.email || '').toLowerCase();
      if (email && String(t.email || '').toLowerCase() === email) return true;
      var org = String(who.org || '').toLowerCase();
      return !!(org && String(t.org || '').toLowerCase() === org);
    });
  }
  function create(p) {
    if (serverOn()) return serverCreate(p);
    var list = all();
    var now = new Date().toISOString();
    var thread = {
      id: id('thr'),
      subject: String(p.subject || '').trim().slice(0, 120) || 'Message to the HuntYourTrack team',
      role: p.role || 'student',
      name: p.name || 'Account',
      email: p.email || '',
      org: p.org || '',
      courseTitle: p.courseTitle || '',
      createdAt: now,
      updatedAt: now,
      readByAdmin: false,
      readByUser: true,
      messages: [{ id: id('msg'), from: 'user', name: p.name || 'Account', role: p.role || 'student', text: String(p.body || '').trim(), at: now }]
    };
    list.unshift(thread);
    save(list);
    return thread;
  }
  /* An employer opening a thread with a candidate. The thread belongs to the candidate, so
     it shows in their workspace, and it stays in the employer's panel through the org. */
  function startWith(p) {
    if (serverOn()) return serverStartWith(p);
    var list = all();
    var now = new Date().toISOString();
    var email = String(p.email || '').toLowerCase();
    var existing = null;
    for (var i = 0; i < list.length; i++) {
      var t = list[i];
      if (email && String(t.email || '').toLowerCase() === email) { existing = t; break; }
      if (!email && t.name === p.name && String(t.org || '') === String(p.org || '')) { existing = t; break; }
    }
    if (existing) {
      return reply(existing.id, { from: 'user', name: p.fromName || p.org || 'Employer', text: p.body });
    }
    var thread = {
      id: id('thr'),
      subject: String(p.subject || '').trim().slice(0, 120) || ('Message to ' + (p.name || 'a candidate')),
      role: 'student',
      name: p.name || 'Candidate',
      email: p.email || '',
      org: p.org || '',
      courseTitle: '',
      createdAt: now,
      updatedAt: now,
      readByAdmin: false,
      readByUser: false,
      messages: [{
        id: id('msg'), from: 'user', name: p.fromName || p.org || 'Employer', role: 'employer',
        text: String(p.body || '').trim(), at: now
      }]
    };
    list.unshift(thread);
    save(list);
    return thread;
  }

  function reply(threadId, p) {
    if (serverOn()) return serverReply(threadId, p);
    var list = all();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id !== threadId) continue;
      var now = new Date().toISOString();
      list[i].messages.push({
        id: id('msg'), from: p.from === 'admin' ? 'admin' : 'user',
        name: p.name || (p.from === 'admin' ? 'HuntYourTrack Admin' : 'Account'),
        role: p.from === 'admin' ? 'admin' : (list[i].role || 'student'),
        text: String(p.text || '').trim(), at: now
      });
      list[i].updatedAt = now;
      if (p.from === 'admin') { list[i].readByAdmin = true; list[i].readByUser = false; }
      else { list[i].readByUser = true; list[i].readByAdmin = false; }
      save(list);
      return list[i];
    }
    return null;
  }
  function unreadForAdmin() {
    if (serverOn()) return unreadIn(cachedThreads(), 'admin');
    return all().filter(function (t) { return !t.readByAdmin; }).length;
  }
  function unreadFor(viewer, who) {
    return unreadIn(mine(viewer, who), viewer);
  }
  function unreadIn(threads, viewer) {
    return threads.filter(function (t) { return viewer === 'admin' ? !t.readByAdmin : !t.readByUser; }).length;
  }
  /* One number for the dock, in the same unit as the pill on a row: messages waiting, when the
     server keeps a receipt per message. The local store has no receipts, so there it counts
     threads with something waiting. */
  function unreadMessages(viewer, who) {
    var threads = mine(viewer, who || {});
    var counted = threads.some(function (t) {
      return t.messages.some(function (m) { return typeof m.read === 'boolean'; });
    });
    if (!counted) return unreadIn(threads, viewer);
    var total = 0;
    threads.forEach(function (t) {
      t.messages.forEach(function (m) {
        if (m.read) return;
        if (viewer === 'admin' ? m.from !== 'admin' : m.from === 'admin') total += 1;
      });
    });
    return total;
  }
  function markRead(threadId, viewer) {
    if (serverOn()) return serverMarkRead(threadId);
    var list = all();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id !== threadId) continue;
      if (viewer === 'admin') list[i].readByAdmin = true; else list[i].readByUser = true;
      save(list); return;
    }
  }

  /* --------------------------------------------------------------- server store
     The same panel over the API. Every call is the one the panel would have made to
     localStorage, so a thread created here is the row the admin reads, and a reply is
     the row the student reads back. */
  var CATEGORY_FOR = { student: 'student_admin', employer: 'employer_admin', provider: 'provider_admin', admin: 'support' };
  var ROLE_FOR_CATEGORY = {
    student_admin: 'student', employer_admin: 'employer', provider_admin: 'provider',
    support: 'student', student_employer: 'student'
  };
  var cache = { viewer: null, email: '', threads: [] };

  function serverOn() {
    return !!(window.HYT_SERVER && typeof window.HYT_SERVER.on === 'function' && window.HYT_SERVER.on());
  }
  function send(method, path, body) { return window.HYT_SERVER.request(method, path, body); }
  function cachedThreads() { return cache.threads || []; }

  /* A message row (messages table) as the renderer expects it: from is the side that
     wrote, name is the account, at is the server's timestamp. read is kept so the unread
     rules below can be the same ones the local store uses. */
  function toMessage(row) {
    return {
      id: String(row.id),
      from: row.sender_role === 'admin' ? 'admin' : 'user',
      name: row.sender_name || (row.sender_role === 'admin' ? 'HuntYourTrack Admin' : 'Account'),
      role: row.sender_role || 'student',
      text: row.body || '',
      at: row.created_at,
      read: !!row.read_at
    };
  }

  /* A report thread says where the report stands, in the list the student reads: OPEN until an
     admin acts, then RESOLVED or DISMISSED. Ordinary conversations carry no such mark. */
  function reportStatusMark(t) {
    if (!t.reportId) return '';
    var s = String(t.status || 'open').toLowerCase();
    /* Every value reports.status can hold has its own word. 'triaged' used to fall through to OPEN,
       so a report an admin had picked up read as untouched - the same lie as a resolved report
       reading OPEN, one state earlier. There is no fallback to OPEN any more: an unknown value says
       so instead of claiming the report is open. */
    var label = (s === 'actioned' || s === 'resolved') ? 'RESOLVED'
      : (s === 'dismissed' ? 'DISMISSED'
        : (s === 'triaged' ? 'TRIAGED'
          : (s === 'open' ? 'OPEN' : 'STATUS UNKNOWN')));
    /* The pill's shape and its three tones live in style.css beside the rest of .hyt-msg-*, so a
       page holds no colours of its own. */
    /* The class is a slug, not the label lowercased: "STATUS UNKNOWN" lowercased carries a space
       into the class name and matches no rule at all. */
    var tone = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return ' <span class="hyt-msg-status is-' + tone + '">' + label + '</span>';
  }

  /* A thread row plus its messages as the renderer expects it. readByAdmin is "no incoming
     message is waiting for the admin", which is what the local store means by it too. */
  function toThread(row, messages) {
    var list = (messages || []).map(toMessage);
    var waitingForAdmin = list.some(function (m) { return m.from !== 'admin' && !m.read; });
    var waitingForUser = list.some(function (m) { return m.from === 'admin' && !m.read; });
    return {
      id: String(row.id),
      subject: row.subject || 'Message to the HuntYourTrack team',
      role: ROLE_FOR_CATEGORY[row.category] || 'student',
      name: row.participant_a_name || row.participant_b_name || 'Account',
      email: row.participant_a_email || row.participant_b_email || '',
      org: '',
      courseTitle: '',
      createdAt: row.created_at,
      updatedAt: row.last_message_at || row.created_at,
      /* what the list row says about the transcript, so a poll can tell whether it has to
         read the messages again: a quiet tick is one request, not one per thread */
      /* A report thread carries the report it was opened for, and the status the admin has
         given it, so the student's own list says where their report stands. */
      reportId: row.report_id || null,
      /* message_threads.status is NOT NULL DEFAULT 'open' on the server, so a row that arrives
         without one is a fault, not an open thread. The pill says STATUS UNKNOWN for it. */
      status: row.status,
      messageCount: row.message_count,
      lastMessageAt: row.last_message_at || row.created_at,
      readByAdmin: !waitingForAdmin,
      readByUser: !waitingForUser,
      messages: list
    };
  }

  /* One list read, then the transcript of each thread. The count is small (the API caps the
     list at 100), and a thread rendered without its messages would show an empty
     conversation, so a detail that fails fails the read rather than drawing a blank. */
  function loadThreads(previous) {
    var known = {};
    (previous || []).forEach(function (t) { known[String(t.id)] = t; });
    return send('GET', '/threads').then(function (data) {
      var rows = (data && data.threads) || [];
      return Promise.all(rows.map(function (row) {
        var id = String(row.id);
        var was = known[id];
        /* The list row already carries the count and the last message time, so a thread that
           has not moved keeps the transcript it was drawn with. */
        if (was && was.messageCount === row.message_count && was.lastMessageAt === row.last_message_at) return was;
        return send('GET', '/threads/' + encodeURIComponent(id)).then(function (detail) {
          return toThread(row, (detail && detail.messages) || []);
        });
      }));
    });
  }

  function serverCreate(p) {
    var subject = String(p.subject || '').trim().slice(0, 120) || 'Message to the HuntYourTrack team';
    return send('POST', '/threads', {
      subject: subject,
      category: CATEGORY_FOR[p.role] || 'support',
      message: String(p.body || '').trim()
    });
  }

  function serverStartWith(p) {
    var payload = {
      subject: String(p.subject || '').trim().slice(0, 120) || ('Message to ' + (p.name || 'a candidate')),
      category: 'student_employer',
      message: String(p.body || '').trim()
    };
    if (p.email) payload.participantEmail = String(p.email).toLowerCase();
    return send('POST', '/threads', payload);
  }

  function serverReply(threadId, p) {
    return send('POST', '/messages', { threadId: threadId, text: String(p.text || '').trim() }).then(function (out) {
      /* The reply is in. Marking the other side's messages read is what the local store does
         on a reply, and a failure there must not turn a sent reply into an error the writer
         sees: the message is already stored. */
      return serverMarkRead(threadId).catch(function () { return out; }).then(function () { return out; });
    });
  }

  function serverMarkRead(threadId) {
    return send('POST', '/threads/' + encodeURIComponent(threadId) + '/read');
  }

  /* ---------------------------------------------------------------------- panel */

  /* A page with no API behind it keeps the local store, and a message written there reaches
     nobody: no admin reads this browser. The rest of the site says that in one sentence
     (js/api-required.js), so the panel says the same one instead of accepting the message
     and implying it was delivered. */
  function previewNote() {
    if (window.HYT_API_REQUIRED && typeof window.HYT_API_REQUIRED.message === 'function') {
      return window.HYT_API_REQUIRED.message('Sending a support message');
    }
    return 'Sending a support message' + ' needs an account on the full version of the site. Nothing was sent or saved.'
  }

  function composeHtml(viewer) {
    return `
      <form class="hyt-msg-compose" data-compose>
        <div class="hyt-msg-compose-head">
          <strong>${viewer === 'student' ? 'Message the HuntYourTrack team' : 'Message the platform admin'}</strong>
          <span class="text-muted">Replies come back to this thread in your workspace.</span>
        </div>
        ${serverOn() ? '' : `<p class="text-muted" data-preview-note style="font-size:.82rem;margin:.4rem 0 0;">${esc(previewNote())}</p>`}
        <input type="text" data-subject placeholder="Subject" aria-label="Subject" />
        <textarea data-body rows="3" placeholder="Write your message..." aria-label="Message" required></textarea>
        <div class="hyt-msg-compose-actions">
          <button type="submit" class="btn btn-primary btn-sm">Send message</button>
          <span class="text-muted" data-status style="font-size:.82rem;"></span>
        </div>
      </form>`;
  }

  /* One renderer for all three workspaces. */
  function render(host, viewer, who, threads) {
    /* Every draw keeps what the reader had typed: this is the only place the thread area is
       replaced, so a draft survives a poll, a re-read and a re-mount alike. */
    var snapshot = draftsOf(host);
    var compose = viewer === 'admin' ? '' : composeHtml(viewer);

    if (!threads.length) {
      host.innerHTML = compose + `
        <div class="hyt-empty" style="margin-top:1rem;">
          <div class="hyt-empty-icon"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg></div>
          <div>
            <h3>No threads yet</h3>
            <p>${viewer === 'admin'
              ? 'Student, employer and provider messages all arrive here. A thread appears the moment one of them writes, with the account it came from attached, and your reply goes back into the same thread.'
              : 'Write the first one above. It opens a thread with the platform admin and stays here, with every reply in order, so nothing gets lost between sessions.'}</p>
          </div>
          ${viewer === 'admin' ? `<div class="hyt-empty-actions">
              <button type="button" class="btn btn-secondary btn-sm" onclick="window.HYT_WORKSPACE.select('people')">Accounts</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="window.HYT_WORKSPACE.select('approvals')">Post approvals</button>
            </div>` : ''}
        </div>`;
      wire(host, viewer, who);
      restoreDrafts(host, snapshot);
      return;
    }

    host.innerHTML = compose + threads.map(function (t) {
      var unread = viewer === 'admin' ? !t.readByAdmin : !t.readByUser;
      /* How many messages are waiting, where the server keeps a read flag per message. The
         local store has no per-message receipts, so there it stays the "new reply" word alone. */
      var counted = t.messages.some(function (m) { return typeof m.read === 'boolean'; });
      var waiting = counted ? t.messages.filter(function (m) {
        return !m.read && (viewer === 'admin' ? m.from !== 'admin' : m.from === 'admin');
      }).length : 0;
      return `
        <article class="hyt-msg-thread${unread ? ' is-unread' : ''}" data-thread="${t.id}">
          <header class="hyt-msg-thread-head">
            <div>
              <strong>${esc(t.subject)}</strong><span class="hyt-msg-status-group">${reportStatusMark(t)}${waiting ? `<span class="hyt-msg-unread" aria-label="${waiting} unread">${waiting}</span>` : ''}</span>
              <div class="hyt-msg-thread-meta">
                ${viewer === 'admin' ? `<span class="hyt-appr-pill is-once">${ROLES[t.role] || 'Student'}</span> ${esc(t.name || 'Account')}${t.email ? ' · ' + esc(t.email) : ''}${t.org && t.org !== t.name ? ' · ' + esc(t.org) : ''}` : 'With the HuntYourTrack team'}
                ${t.courseTitle ? ' · ' + esc(t.courseTitle) : ''}
              </div>
            </div>
            <span class="hyt-msg-thread-when">${when(t.updatedAt)}${unread ? ' · new reply' : ''}</span>
          </header>
          <div class="hyt-msg-body">
            ${t.messages.map(function (m) {
              var isAdmin = m.from === 'admin';
              var own = viewer === 'admin' ? isAdmin : !isAdmin;
              return `<div class="hyt-msg-bubble${own ? ' is-own' : ''}">
                  <div class="hyt-msg-bubble-head">${esc(m.name || (isAdmin ? 'HuntYourTrack Admin' : 'Account'))} · ${when(m.at)}</div>
                  <div>${esc(m.text)}</div>
                </div>`;
            }).join('')}
          </div>
          <form class="hyt-msg-reply" data-reply="${t.id}">
            <input type="text" placeholder="${viewer === 'admin' ? 'Reply to ' + esc(t.name || 'this account') + '...' : 'Write a reply...'}" aria-label="Reply" required />
            <button type="submit" class="btn btn-primary btn-sm">Send</button>
            <span class="text-muted" data-status style="font-size:.82rem;"></span>
          </form>
        </article>`;
    }).join('');
    wire(host, viewer, who);
    restoreDrafts(host, snapshot);
  }

  /* The panel while the server answers, and the panel when it does not. Both keep the
     thread area the page already has, so nothing on the page moves. */
  function renderNote(host, html) {
    host.innerHTML = `<div class="hyt-empty" style="margin-top:1rem;"><div><p>${html}</p></div></div>`;
    var retry = host.querySelector('[data-retry]');
    if (retry) retry.addEventListener('click', function () { if (host.__hytRerender) host.__hytRerender(); });
  }

  /* ------------------------------------------------------------------- polling
     A panel that is open reads the thread again on a short interval, so a message the other
     side writes appears without a reload. It reads nothing while the page is hidden or the
     panel is off screen, it does nothing when the read came back the same, and a re-render
     puts a draft back where it was: text, focus and caret. */
  var POLL_MS = 10000;

  function panelVisible(host) {
    if (document.hidden) return false;
    if (!host || !host.isConnected) return false;
    return host.offsetParent !== null;
  }

  function draftsOf(host) {
    var snap = { compose: null, replies: {}, focus: null, caret: null };
    var compose = host.querySelector('[data-compose]');
    if (compose) {
      var subject = compose.querySelector('[data-subject]');
      var body = compose.querySelector('[data-body]');
      if ((subject && subject.value) || (body && body.value)) {
        snap.compose = { subject: subject ? subject.value : '', body: body ? body.value : '' };
      }
    }
    Array.prototype.forEach.call(host.querySelectorAll('[data-reply]'), function (form) {
      var input = form.querySelector('input');
      if (input && input.value) snap.replies[form.getAttribute('data-reply')] = input.value;
    });
    var active = document.activeElement;
    if (active && host.contains(active)) {
      if (active.matches('[data-compose] [data-subject]')) snap.focus = 'compose-subject';
      else if (active.matches('[data-compose] [data-body]')) snap.focus = 'compose-body';
      else if (active.matches('[data-reply] input')) snap.focus = 'reply:' + active.closest('[data-reply]').getAttribute('data-reply');
      if (snap.focus && typeof active.selectionStart === 'number') snap.caret = active.selectionStart;
    }
    return snap;
  }

  function restoreDrafts(host, snap) {
    if (!snap) return;
    if (snap.compose) {
      var compose = host.querySelector('[data-compose]');
      if (compose) {
        var subject = compose.querySelector('[data-subject]');
        var body = compose.querySelector('[data-body]');
        if (subject) subject.value = snap.compose.subject;
        if (body) body.value = snap.compose.body;
      }
    }
    Object.keys(snap.replies).forEach(function (threadId) {
      var input = host.querySelector('[data-reply="' + threadId + '"] input');
      if (input) input.value = snap.replies[threadId];
    });
    if (!snap.focus) return;
    var el = snap.focus === 'compose-subject' ? host.querySelector('[data-compose] [data-subject]')
      : snap.focus === 'compose-body' ? host.querySelector('[data-compose] [data-body]')
        : host.querySelector('[data-reply="' + snap.focus.slice(6) + '"] input');
    if (!el) return;
    el.focus();
    if (snap.caret != null && typeof el.setSelectionRange === 'function') {
      try { el.setSelectionRange(snap.caret, snap.caret); } catch (e) { /* not a text field */ }
    }
  }

  function stopPolling(host) {
    if (!host) return;
    if (host.__hytPoll) { clearInterval(host.__hytPoll); host.__hytPoll = null; }
    if (host.__hytWake) { document.removeEventListener('visibilitychange', host.__hytWake); host.__hytWake = null; }
  }

  function startPolling(host, opts, viewer, who) {
    stopPolling(host);
    var tick = function () {
      if (!panelVisible(host) || host.__hytBusy) return;
      host.__hytBusy = true;
      loadThreads(cachedThreads()).then(function (threads) {
        host.__hytBusy = false;
        if (!panelVisible(host)) return;
        if (JSON.stringify(threads) === JSON.stringify(cachedThreads())) return;
        cache = { viewer: viewer, email: who.email || '', threads: threads };
        render(host, viewer, who, threads);
        if (typeof opts.onUpdate === 'function') opts.onUpdate(threads);
      }).catch(function () { host.__hytBusy = false; });
    };
    host.__hytPoll = setInterval(tick, POLL_MS);
    host.__hytWake = tick;
    document.addEventListener('visibilitychange', host.__hytWake);
  }

  function mount(host, opts) {
    if (!host) return Promise.resolve();
    var viewer = opts.viewer || 'student';
    var who = { name: opts.name || '', email: opts.email || '', org: opts.org || '' };
    if (!host.__hytRerender) host.__hytRerender = function () { return mount(host, opts); };
    if (!serverOn()) {
      stopPolling(host);
      render(host, viewer, who, mine(viewer, who));
      return Promise.resolve();
    }
    /* The note drawn while the read is in flight has no fields in it, so the draft is held
       here and put back once the threads are drawn. */
    var entry = draftsOf(host);
    /* A panel that has drawn once keeps its threads on screen while the next read is in
       flight: a reply must not blank the conversation it belongs to. */
    var warm = cache.viewer === viewer && cache.threads.length > 0;
    if (warm) render(host, viewer, who, cache.threads);
    else renderNote(host, 'Loading the conversation…');
    return loadThreads(cache.viewer === viewer ? cache.threads : null).then(function (threads) {
      cache = { viewer: viewer, email: who.email || '', threads: threads };
      render(host, viewer, who, threads);
    }).catch(function (err) {
      /* A refusal that says the job needs the full version of the site cannot come out
         differently on the next press, so it is printed as the limit it is, with no button under
         it. "Try again" stays for the failures a second read can fix: a control that looks live
         and can never work is worse than the honest sentence. */
      var why = reason(err);
      var permanent = (err && err.status === 501) || /full version of the site/i.test(why);
      renderNote(host, permanent
        ? esc(why)
        : 'The conversation could not be read from the server: ' + esc(why) +
          ' <button type="button" class="btn btn-secondary btn-sm" data-retry>Try again</button>');
    }).then(function () {
      restoreDrafts(host, entry);
      startPolling(host, opts, viewer, who);
    });
  }

  function wire(host, viewer, who) {
    var compose = host.querySelector('[data-compose]');
    if (compose) {
      compose.addEventListener('submit', function (e) {
        e.preventDefault();
        var subject = compose.querySelector('[data-subject]');
        var body = compose.querySelector('[data-body]');
        var status = compose.querySelector('[data-status]');
        if (!body.value.trim()) return;
        var payload = {
          role: viewer, name: who.name, email: who.email, org: who.org,
          subject: subject.value, body: body.value
        };
        var done = function () {
          if (status) {
            status.textContent = serverOn()
              ? 'Sent to the platform admin.'
              : 'Kept in this browser only: this page has no server behind it, so the platform admin will not receive it.';
          }
          /* the message is sent, so its text is not a draft any more: clear it before the
             redraw, which otherwise puts every field back exactly as it found it */
          if (subject) subject.value = '';
          if (body) body.value = '';
          if (host.__hytRerender) host.__hytRerender(); else location.reload();
        };
        if (!serverOn()) { create(payload); done(); return; }
        if (status) status.textContent = 'Sending…';
        Promise.resolve(create(payload)).then(done).catch(function (err) {
          if (status) status.textContent = 'Not sent: ' + reason(err);
        });
      });
    }
    Array.prototype.forEach.call(host.querySelectorAll('[data-reply]'), function (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var input = form.querySelector('input');
        var status = form.querySelector('[data-status]');
        var text = (input.value || '').trim();
        if (!text) return;
        var payload = {
          from: viewer === 'admin' ? 'admin' : 'user',
          name: viewer === 'admin' ? 'HuntYourTrack Admin' : (who.name || 'Account'),
          text: text
        };
        var threadId = form.getAttribute('data-reply');
        var done = function () {
          if (input) input.value = '';
          if (host.__hytRerender) host.__hytRerender(); else location.reload();
        };
        if (!serverOn()) { reply(threadId, payload); done(); return; }
        if (status) status.textContent = 'Sending…';
        Promise.resolve(reply(threadId, payload)).then(done).catch(function (err) {
          if (status) status.textContent = 'Not sent: ' + reason(err);
        });
      });
    });
  }

  window.HYT_MESSAGES = {
    KEY: KEY, all: all, mine: mine, create: create, reply: reply, startWith: startWith, mount: mount,
    unreadFor: unreadFor, unreadForAdmin: unreadForAdmin, unreadMessages: unreadMessages,
    markRead: markRead, when: when, roles: ROLES,
    serverMode: serverOn
  };
})();
