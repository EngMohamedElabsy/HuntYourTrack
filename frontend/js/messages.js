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
  /* The message a person has armed a reply to, per thread, while they type. This is a draft, not a
     message: it lives here so a re-render (a poll, a re-mount) puts the quote back where it was. */
  var pendingQuote = {};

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
      var target = p.replyToId ? quotedIn(list[i], p.replyToId) : null;
      list[i].messages.push({
        id: id('msg'), from: p.from === 'admin' ? 'admin' : 'user',
        name: p.name || (p.from === 'admin' ? 'HuntYourTrack Admin' : 'Account'),
        role: p.from === 'admin' ? 'admin' : (list[i].role || 'student'),
        text: String(p.text || '').trim(), at: now,
        replyTo: target, reactions: []
      });
      list[i].updatedAt = now;
      if (p.from === 'admin') { list[i].readByAdmin = true; list[i].readByUser = false; }
      else { list[i].readByUser = true; list[i].readByAdmin = false; }
      save(list);
      return list[i];
    }
    return null;
  }
  /* What a reply quotes, as the thread stores it: the target's name and its words, copied at the
     moment of the reply, so the quote keeps reading even if the target is later removed. */
  function quotedIn(thread, messageId) {
    var msgs = (thread && thread.messages) || [];
    for (var i = 0; i < msgs.length; i++) {
      if (msgs[i].id === messageId) {
        return { id: msgs[i].id, name: msgs[i].name || 'Account', text: msgs[i].text || '' };
      }
    }
    return null;
  }

  /* One reaction per person per message: setting the emoji you already have clears it, which is
     what the panel asks for by sending an empty emoji. */
  function react(messageId, threadId, emoji, who) {
    if (serverOn()) return serverReact(messageId, emoji);
    var list = all();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id !== threadId) continue;
      var msgs = list[i].messages || [];
      for (var j = 0; j < msgs.length; j++) {
        if (msgs[j].id !== messageId) continue;
        var reactions = msgs[j].reactions || (msgs[j].reactions = []);
        var name = (who && who.name) || 'Account';
        var at = -1;
        for (var k = 0; k < reactions.length; k++) if (reactions[k].by === name) { at = k; break; }
        if (!emoji) { if (at >= 0) reactions.splice(at, 1); }
        else if (at >= 0) reactions[at].emoji = emoji;
        else reactions.push({ by: name, emoji: emoji });
        save(list);
        return list[i];
      }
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
    var reply = row.reply_to
      || (row.reply_to_id ? { id: row.reply_to_id, sender_name: row.reply_sender_name, body: row.reply_to_body } : null);
    return {
      id: String(row.id),
      from: row.sender_role === 'admin' ? 'admin' : 'user',
      name: row.sender_name || (row.sender_role === 'admin' ? 'HuntYourTrack Admin' : 'Account'),
      role: row.sender_role || 'student',
      text: row.body || '',
      at: row.created_at,
      read: !!row.read_at,
      replyTo: reply && reply.id != null
        ? { id: String(reply.id), name: reply.sender_name || reply.name || 'Account', text: reply.body != null ? reply.body : (reply.text || '') }
        : null,
      /* one entry per person: {by, emoji, mine}. The server says which one is the reader's,
         because the panel does not know the reader's account id. */
      reactions: (row.reactions || []).map(function (r) {
        return { by: r.reactor_name || 'Account', emoji: r.emoji, mine: !!r.mine };
      })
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
           has not moved keeps the transcript it was drawn with. A reaction moves neither, so the
           panel marks the thread stale when it writes one and this read comes back for it. */
        if (was && !was.stale && was.messageCount === row.message_count && was.lastMessageAt === row.last_message_at) return was;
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
    var payload = { threadId: threadId, text: String(p.text || '').trim() };
    if (p.replyToId) payload.replyToId = String(p.replyToId);
    return send('POST', '/messages', payload).then(function (out) {
      /* The reply is in. Marking the other side's messages read is what the local store does
         on a reply, and a failure there must not turn a sent reply into an error the writer
         sees: the message is already stored. */
      return serverMarkRead(threadId).catch(function () { return out; }).then(function () { return out; });
    });
  }

  function serverMarkRead(threadId) {
    return send('POST', '/threads/' + encodeURIComponent(threadId) + '/read');
  }

  function serverReact(messageId, emoji) {
    return send('POST', '/messages/' + encodeURIComponent(messageId) + '/reactions', { emoji: emoji || '' });
  }

  /* A reaction is not a message: it moves neither the count nor the last-message time the list
     read compares, so the thread that holds it has to be marked for a re-read by hand. Without
     this the chip would be written to the server and never drawn. */
  function markThreadStale(threadId) {
    (cache.threads || []).forEach(function (t) {
      if (String(t.id) === String(threadId)) t.stale = true;
    });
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

  /* ------------------------------------------------------------------- messages
     A message is the control. There is no button and no bar on it: the arrow at its corner
     appears under a pointer (and on keyboard focus), a double-tap or double-click opens the
     reaction picker, and a swipe to the right on a phone arms a reply - the gestures the person
     asked for, in the two shapes a phone and a mouse each understand. */
  /* The picker a chat app puts over a message. Five, not fifteen: a quick reaction is a reflex,
     and every one of these has a glyph on a plain phone, a Mac and a Linux desktop alike. */
  var EMOJIS = ['👍', '❤️', '😂', '😮', '😢'];
  var ARROW_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 6 6v3"/></svg>';
  var SEND_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/></svg>';

  function clip(s, n) {
    s = String(s == null ? '' : s);
    return s.length > n ? s.slice(0, n - 1).replace(/\s+$/, '') + '…' : s;
  }

  /* The reaction this reader has on this message, if any. The server answers `mine`; the local
     store has no account ids, so there the name is the identity. */
  function myReaction(m, who) {
    var list = m.reactions || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].mine || (who && who.name && list[i].by === who.name)) return list[i].emoji;
    }
    return '';
  }

  /* Chips are grouped by emoji the way a chat app groups them: one chip per emoji with a count.
     The row is always in the layout when there is a reaction, and the bubble reserves nothing for
     it when there is not - so adding a reaction never moves the message above it. The names ride
     on the chip itself (title and aria-label), because the person reading a chip is usually not the
     person who reacted: without them the admin would see an anonymous thumb. */
  function chipsHtml(m, who) {
    var list = m.reactions || [];
    if (!list.length) return '';
    var groups = [];
    var byEmoji = {};
    list.forEach(function (r) {
      if (!byEmoji[r.emoji]) { byEmoji[r.emoji] = { emoji: r.emoji, count: 0, mine: false, names: [] }; groups.push(byEmoji[r.emoji]); }
      byEmoji[r.emoji].count += 1;
      if (r.by) byEmoji[r.emoji].names.push(r.by);
      if (r.mine || (who && who.name && r.by === who.name)) byEmoji[r.emoji].mine = true;
    });
    return '<div class="hyt-msg-reactions">' + groups.map(function (g) {
      var who2 = g.names.length ? g.names.join(', ') : 'Somebody';
      var label = g.emoji + (g.count > 1 ? ' ' + g.count : '') + ', reacted by ' + who2;
      return '<button type="button" class="hyt-msg-chip' + (g.mine ? ' is-mine' : '') + '" data-chip="' + esc(g.emoji) + '"'
        + ' title="' + esc(label) + '" aria-label="' + esc(label) + '">' + esc(g.emoji)
        + (g.count > 1 ? '<span>' + g.count + '</span>' : '') + '</button>';
    }).join('') + '</div>';
  }

  function bubbleHtml(m, viewer, who) {
    var isAdmin = m.from === 'admin';
    var own = viewer === 'admin' ? isAdmin : !isAdmin;
    var quote = m.replyTo
      ? '<button type="button" class="hyt-msg-quoted" data-goto-msg="' + esc(m.replyTo.id) + '" aria-label="Go to the message this answers">'
        + '<span class="hyt-msg-quoted-name">' + esc(m.replyTo.name || 'Account') + '</span>'
        + '<span class="hyt-msg-quoted-text">' + esc(clip(m.replyTo.text, 140)) + '</span>'
        + '</button>'
      : '';
    return '<div class="hyt-msg-bubble' + (own ? ' is-own' : '') + '" data-msg="' + esc(m.id) + '" data-mine="' + esc(myReaction(m, who)) + '" tabindex="0">'
      + quote
      + '<div class="hyt-msg-bubble-head">' + esc(m.name || (isAdmin ? 'HuntYourTrack Admin' : 'Account')) + ' · ' + when(m.at) + '</div>'
      + '<div class="hyt-msg-bubble-text">' + esc(m.text) + '</div>'
      + chipsHtml(m, who)
      + '<button type="button" class="hyt-msg-arrow" data-reply-arrow aria-label="Reply to this message" title="Reply">' + ARROW_SVG + '</button>'
      + '</div>';
  }

  /* One composer per conversation, at its foot: a round send button, and the quoted message
     inside it while a reply is armed. This replaces the bar that sat under every thread with an
     input and a Send button - the thing that read as a control on every message. */
  function composerHtml(t, viewer) {
    var armed = pendingQuote[String(t.id)];
    return '<form class="hyt-msg-composer" data-composer="' + esc(t.id) + '"' + (armed ? ' data-reply-to="' + esc(armed.id) + '"' : '') + '>'
      + '<div class="hyt-msg-composer-quote" data-quote' + (armed ? '' : ' hidden') + '>'
      + '<span class="hyt-msg-composer-quote-bar" aria-hidden="true"></span>'
      + '<span class="hyt-msg-composer-quote-text" data-quote-text>' + (armed ? esc(armed.name + ': ' + clip(armed.text, 120)) : '') + '</span>'
      + '<button type="button" class="hyt-msg-composer-quote-x" data-quote-cancel aria-label="Cancel reply">×</button>'
      + '</div>'
      + '<div class="hyt-msg-composer-row">'
      + '<textarea data-composer-input rows="1" placeholder="' + (viewer === 'admin' ? 'Reply to ' + esc(t.name || 'this account') : 'Message') + '" aria-label="Message"></textarea>'
      + '<button type="submit" class="hyt-msg-send" aria-label="Send message">' + SEND_SVG + '</button>'
      + '</div>'
      + '<span class="text-muted" data-status style="font-size:.82rem;"></span>'
      + '</form>';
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
            ${t.messages.map(function (m) { return bubbleHtml(m, viewer, who); }).join('')}
          </div>
          ${composerHtml(t, viewer)}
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
    Array.prototype.forEach.call(host.querySelectorAll('[data-composer]'), function (form) {
      var input = form.querySelector('[data-composer-input]');
      if (input && input.value) snap.replies[form.getAttribute('data-composer')] = input.value;
    });
    var active = document.activeElement;
    if (active && host.contains(active)) {
      if (active.matches('[data-compose] [data-subject]')) snap.focus = 'compose-subject';
      else if (active.matches('[data-compose] [data-body]')) snap.focus = 'compose-body';
      else if (active.matches('[data-composer] [data-composer-input]')) snap.focus = 'composer:' + active.closest('[data-composer]').getAttribute('data-composer');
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
      var input = host.querySelector('[data-composer="' + threadId + '"] [data-composer-input]');
      if (input) { input.value = snap.replies[threadId]; autoGrow(input); }
    });
    if (!snap.focus) return;
    var el = snap.focus === 'compose-subject' ? host.querySelector('[data-compose] [data-subject]')
      : snap.focus === 'compose-body' ? host.querySelector('[data-compose] [data-body]')
        : host.querySelector('[data-composer="' + snap.focus.slice(9) + '"] [data-composer-input]');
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
    Array.prototype.forEach.call(host.querySelectorAll('[data-composer]'), function (form) {
      var input = form.querySelector('[data-composer-input]');
      var status = form.querySelector('[data-status]');
      var threadId = form.getAttribute('data-composer');
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var text = (input.value || '').trim();
        if (!text) return;
        var payload = {
          from: viewer === 'admin' ? 'admin' : 'user',
          name: viewer === 'admin' ? 'HuntYourTrack Admin' : (who.name || 'Account'),
          text: text,
          replyToId: form.getAttribute('data-reply-to') || null
        };
        var done = function () {
          if (input) { input.value = ''; autoGrow(input); }
          delete pendingQuote[String(threadId)];
          if (host.__hytRerender) host.__hytRerender(); else location.reload();
        };
        if (!serverOn()) { reply(threadId, payload); done(); return; }
        if (status) status.textContent = 'Sending…';
        Promise.resolve(reply(threadId, payload)).then(done).catch(function (err) {
          if (status) status.textContent = 'Not sent: ' + reason(err);
        });
      });
      if (input) {
        autoGrow(input);
        input.addEventListener('input', function () { autoGrow(input); });
        /* Enter sends and Shift+Enter starts a line, the way a chat app does it. */
        input.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
            e.preventDefault();
            if (form.requestSubmit) form.requestSubmit();
            else form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
          }
        });
      }
      var cancel = form.querySelector('[data-quote-cancel]');
      if (cancel) cancel.addEventListener('click', function () {
        delete pendingQuote[String(threadId)];
        form.removeAttribute('data-reply-to');
        var q = form.querySelector('[data-quote]');
        if (q) q.hidden = true;
        if (input) input.focus();
      });
    });

    bindGestures(host, viewer, who);
  }

  /* ---------------------------------------------------------------- gestures
     A phone gets a double-tap and a swipe; a mouse gets a double-click, a right-click and the
     arrow that appears when it is over a message. They are handled separately on purpose: a
     dblclick event also fires after a double-tap in some mobile browsers, and a handler that
     trusted both would open the picker twice. */
  function bubbleOf(node) {
    while (node && node.nodeType === 1) {
      if (node.classList.contains('hyt-msg-bubble')) return node;
      node = node.parentNode;
    }
    return null;
  }

  function threadIdOf(node) {
    var article = node && node.closest ? node.closest('[data-thread]') : null;
    return article ? article.getAttribute('data-thread') : '';
  }

  function autoGrow(el) {
    if (!el || el.tagName !== 'TEXTAREA') return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight || 0, 140) + 'px';
  }

  function pickerFor(host) {
    var el = host.querySelector('[data-picker]');
    if (el) return el;
    /* the picker is placed against the panel, so the panel has to be the containing block */
    if (window.getComputedStyle(host).position === 'static') host.style.position = 'relative';
    el = document.createElement('div');
    el.className = 'hyt-msg-picker';
    el.setAttribute('data-picker', '');
    el.setAttribute('role', 'menu');
    el.setAttribute('aria-label', 'React to this message');
    el.hidden = true;
    el.innerHTML = EMOJIS.map(function (e) {
      return '<button type="button" role="menuitem" data-emoji="' + e + '" aria-label="React ' + e + '">' + e + '</button>';
    }).join('') + '<button type="button" role="menuitem" class="hyt-msg-picker-reply" data-picker-reply aria-label="Reply to this message">' + ARROW_SVG + '</button>';
    host.appendChild(el);
    return el;
  }

  function closePicker(host) {
    var el = host.querySelector('[data-picker]');
    if (el) el.hidden = true;
  }

  function openPicker(host, bubble) {
    if (!bubble) return;
    var el = pickerFor(host);
    var msgId = bubble.getAttribute('data-msg');
    el.setAttribute('data-for', msgId);
    el.setAttribute('data-thread', threadIdOf(bubble));
    el.hidden = false;
    var hostRect = host.getBoundingClientRect();
    var bRect = bubble.getBoundingClientRect();
    /* The picker is placed against its own containing block, not against the panel by assumption:
       an ancestor with a position of its own would make every left/top here land in the wrong
       place. offsetParent is that containing block, and both rects are read in the same frame. */
    var block = el.offsetParent || host;
    var blockRect = block.getBoundingClientRect();
    var w = el.offsetWidth || 240;
    var h = el.offsetHeight || 42;
    var left = bRect.left - blockRect.left + (bRect.width / 2) - (w / 2);
    left = Math.max(4, Math.min(left, Math.max(4, hostRect.width - w - 4)));
    var top = bRect.top - blockRect.top - h - 8;
    if (top < 0) top = bRect.bottom - blockRect.top + 8;
    el.style.left = left + 'px';
    el.style.top = top + 'px';
    /* the click that follows the tap that opened this would otherwise be read as "a click
       outside the picker" and close it again, so the opening gesture is remembered here */
    host.__hytPickerAt = Date.now();
    var mine = bubble.getAttribute('data-mine') || '';
    Array.prototype.forEach.call(el.querySelectorAll('[data-emoji]'), function (b) {
      var on = b.getAttribute('data-emoji') === mine;
      b.classList.toggle('is-current', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var first = el.querySelector('[data-emoji]');
    if (first && first.focus) first.focus();
  }

  /* Arming a reply puts the quoted message inside that conversation's composer and leaves the
     caret where the words go. Nothing is sent and nothing is stored until Send. */
  function armReply(host, bubble) {
    if (!bubble) return;
    var msgId = bubble.getAttribute('data-msg');
    var threadId = threadIdOf(bubble);
    if (!threadId || !msgId) return;
    var textEl = bubble.querySelector('.hyt-msg-bubble-text');
    var headEl = bubble.querySelector('.hyt-msg-bubble-head');
    var name = headEl ? String(headEl.textContent || '').split('·')[0].replace(/\s+$/, '') : 'Account';
    var text = textEl ? textEl.textContent : '';
    pendingQuote[String(threadId)] = { id: msgId, name: name, text: text };
    var form = host.querySelector('[data-composer="' + threadId + '"]');
    if (!form) return;
    form.setAttribute('data-reply-to', msgId);
    var quote = form.querySelector('[data-quote]');
    var quoteText = form.querySelector('[data-quote-text]');
    if (quote) quote.hidden = false;
    if (quoteText) quoteText.textContent = name + ': ' + clip(text, 120);
    var input = form.querySelector('[data-composer-input]');
    if (input) {
      input.focus();
      try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) { /* not a text field */ }
    }
    bubble.classList.add('is-replying-to');
    window.setTimeout(function () { bubble.classList.remove('is-replying-to'); }, 900);
  }

  /* Clicking the quote in a reply goes back to the message it answers, so a long thread is
     navigable without scrolling and guessing. */
  function gotoMessage(host, msgId) {
    var target = host.querySelector('[data-msg="' + msgId + '"]');
    if (!target) return;
    if (target.scrollIntoView) target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    target.classList.add('is-flash');
    window.setTimeout(function () { target.classList.remove('is-flash'); }, 1200);
  }

  function reactTo(host, viewer, who, emoji) {
    var picker = host.querySelector('[data-picker]');
    if (!picker) return;
    var msgId = picker.getAttribute('data-for');
    var threadId = picker.getAttribute('data-thread');
    var bubble = host.querySelector('[data-msg="' + msgId + '"]');
    var mine = bubble ? bubble.getAttribute('data-mine') : '';
    var next = emoji === mine ? '' : emoji;
    closePicker(host);
    if (!threadId || !msgId) return;
    var redraw = function () { if (host.__hytRerender) host.__hytRerender(); };
    if (!serverOn()) { react(msgId, threadId, next, who); redraw(); return; }
    markThreadStale(threadId);
    Promise.resolve(react(msgId, threadId, next, who)).then(redraw).catch(function (err) {
      var status = host.querySelector('[data-composer="' + threadId + '"] [data-status]');
      if (status) status.textContent = 'Reaction not saved: ' + reason(err);
      markThreadStale(threadId);
      redraw();
    });
  }

  function bindGestures(host, viewer, who) {
    if (host.__hytGestures) return;
    host.__hytGestures = true;
    var DOUBLE_MS = 320;
    var SWIPE_PX = 56;
    var last = { id: '', at: 0 };
    var swipe = null;
    var lastTouch = 0;

    host.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'touch') return;
      var bubble = bubbleOf(e.target);
      if (!bubble) return;
      if (e.target.closest && e.target.closest('[data-reply-arrow],[data-chip]')) return;
      swipe = { bubble: bubble, x: e.clientX, y: e.clientY, moved: false, id: bubble.getAttribute('data-msg') };
    });

    host.addEventListener('pointermove', function (e) {
      if (!swipe || e.pointerType !== 'touch') return;
      var dx = e.clientX - swipe.x;
      var dy = e.clientY - swipe.y;
      if (!swipe.moved && Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dy) > Math.abs(dx)) return;   /* a scroll, not a swipe */
      swipe.moved = true;
      if (dx > 0) swipe.bubble.style.transform = 'translateX(' + Math.min(dx, SWIPE_PX + 8) + 'px)';
      /* The reply is armed the moment the finger crosses the threshold, not when it lifts:
         a touch's pointerup can arrive without the position it ended at, and a gesture that
         only completed on a coordinate it cannot read would never complete. */
      if (!swipe.armed && dx >= SWIPE_PX) {
        swipe.armed = true;
        armReply(host, swipe.bubble);
      }
    });

    host.addEventListener('pointerup', function (e) {
      if (e.pointerType !== 'touch' || !swipe) return;
      var s = swipe;
      swipe = null;
      s.bubble.style.transform = '';
      if (s.moved) {
        last = { id: '', at: 0 };
        return;
      }
      lastTouch = Date.now();
      var now = Date.now();
      if (last.id === s.id && now - last.at < DOUBLE_MS) {
        last = { id: '', at: 0 };
        openPicker(host, s.bubble);
      } else {
        last = { id: s.id, at: now };
      }
    });

    host.addEventListener('pointercancel', function () {
      if (!swipe) return;
      swipe.bubble.style.transform = '';
      swipe = null;
    });

    host.addEventListener('dblclick', function (e) {
      /* a double-tap already opened the picker on a phone; this is the mouse's own route */
      if (Date.now() - lastTouch < 700) return;
      var bubble = bubbleOf(e.target);
      if (!bubble) return;
      if (e.target.closest && e.target.closest('[data-reply-arrow],[data-chip]')) return;
      e.preventDefault();
      openPicker(host, bubble);
    });

    host.addEventListener('contextmenu', function (e) {
      var bubble = bubbleOf(e.target);
      if (!bubble) return;
      e.preventDefault();
      openPicker(host, bubble);
    });

    host.addEventListener('click', function (e) {
      var picker = host.querySelector('[data-picker]');
      var emoji = e.target.closest ? e.target.closest('[data-emoji]') : null;
      if (emoji) { e.preventDefault(); reactTo(host, viewer, who, emoji.getAttribute('data-emoji')); return; }
      var replyBtn = e.target.closest ? e.target.closest('[data-picker-reply]') : null;
      if (replyBtn) {
        e.preventDefault();
        var forId = picker ? picker.getAttribute('data-for') : '';
        closePicker(host);
        var target = forId ? host.querySelector('[data-msg="' + forId + '"]') : null;
        if (target) armReply(host, target);
        return;
      }
      var arrow = e.target.closest ? e.target.closest('[data-reply-arrow]') : null;
      if (arrow) { e.preventDefault(); armReply(host, bubbleOf(arrow)); return; }
      var chip = e.target.closest ? e.target.closest('[data-chip]') : null;
      if (chip) { e.preventDefault(); openPicker(host, bubbleOf(chip)); return; }
      var quoted = e.target.closest ? e.target.closest('[data-goto-msg]') : null;
      if (quoted) {
        e.preventDefault();
        /* a double-tap on a reply's quote is a reaction gesture, not a jump */
        if (Date.now() - (host.__hytPickerAt || 0) > 400) gotoMessage(host, quoted.getAttribute('data-goto-msg'));
        return;
      }
      if (picker && !picker.hidden && !(e.target.closest && e.target.closest('[data-picker]'))) {
        if (Date.now() - (host.__hytPickerAt || 0) > 400) closePicker(host);
      }
    });

    host.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closePicker(host);
    });
  }

  window.HYT_MESSAGES = {
    KEY: KEY, all: all, mine: mine, create: create, reply: reply, react: react, startWith: startWith, mount: mount,
    unreadFor: unreadFor, unreadForAdmin: unreadForAdmin, unreadMessages: unreadMessages,
    markRead: markRead, when: when, roles: ROLES,
    serverMode: serverOn
  };
})();
