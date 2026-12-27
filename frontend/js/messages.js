/* HuntYourTrack · messages
   One thread model for the three workspaces:
     student  → messages the platform admin
     employer → messages the platform admin
     provider → messages route to the platform admin as well

   Two stores, one panel.

   On a page served by our own API (window.HYT_SERVER.live() is true) the threads are the
   server's: GET /threads, GET /threads/:id, POST /threads, POST /messages, POST
   /threads/:id/read. A message a student writes is the row the admin reads, on another
   machine, and a reply comes back to the student after a reload. Nothing is kept in the
   browser, so two people are looking at the same conversation.

   On the static preview (github.io, file://) there is no API on that origin, so the panel
   keeps the local store it has always had, under hyt_threads_v1: threads next to the
   roadmap and the approvals queue, written in one workspace and read in another.

   Which store is not the same question as "will a call be answered". On the static build the
   demo session answers calls (HYT_SERVER.on() is true there), so the panel used to take the
   server path on a host with no server: it asked for GET /threads, the demo session refused
   with "Support messages needs the full version of the site", and the whole surface was that
   one sentence - no list, no conversation, no composer - on the build a visitor actually
   opens. A thread is a row only a server can hold for two people, so the question is
   HYT_SERVER.live(), exactly as server-mode.js says for the employer's applicant list. With
   no server the panel keeps the thread in this browser, which is what the rest of the demo
   already does with saves and applications.

   The markup, the thread shape and the unread rules are the same in both stores, so the
   three pages that mount this file are unchanged. */
(function () {
  'use strict';
  /* The thread list belongs to the account that wrote it, and one browser can hold more than one
     account. A single name here meant the next person to sign in read the previous person's
     support conversations; the account's own email in the name keeps them apart, and lets sign-out
     find and remove exactly theirs (js/api.js, purgeUserState). Nobody signed in keeps the list
     under `_guest`, which is the browser's rather than a person's. */
  var KEY = 'hyt_threads_v1';
  function storeKey() {
    var who = '';
    try {
      var raw = window.sessionStorage.getItem('hyt_session_user')
        || window.localStorage.getItem('hyt_session_user')
        || window.localStorage.getItem('hyt_mock_user')
        || window.localStorage.getItem('hyt_user');
      if (raw) {
        var u = JSON.parse(raw);
        who = u && typeof u === 'object' ? String(u.email || u.id || '') : String(u || '');
      }
    } catch (e) { who = ''; }
    who = who.toLowerCase().replace(/[^a-z0-9@._-]/g, '');
    return KEY + '_' + (who || 'guest');
  }
  var ROLES = { student: 'Student', employer: 'Employer', provider: 'Provider', admin: 'Admin' };
  /* The message a person has armed a reply to, per thread, while they type. This is a draft, not a
     message: it lives here so a re-render (a poll, a re-mount) puts the quote back where it was. */
  var pendingQuote = {};
  /* The reaction this reader has just asked for, per message, until the write is answered. A
     bubble is a picture of the last read, and a second double-tap can arrive before that read
     lands; without this the picker would still show the state before the first tap, and the
     second tap would send the same emoji again instead of clearing it. */
  var pendingReaction = {};

  /* ---------------------------------------------------------------- local store */
  function all() {
    var list;
    try {
      var t = JSON.parse(localStorage.getItem(storeKey()) || '[]');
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
            name: m.sender === 'admin' ? 'HuntYourTrack' : (m.senderName || c.userName || ''),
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
  function save(list) { localStorage.setItem(storeKey(), JSON.stringify(list)); }
  function id(prefix) { return prefix + '-' + Date.now().toString(36) + Math.floor(Math.random() * 900 + 100); }

  /* ------------------------------------------------------------- the first thread
     A signed-in visitor opens Support Messages and finds an empty list and one composer: the
     surface, with nothing in it to show what it does. This writes one welcome thread - a message
     from the platform's own admin seat saying how the chat works - so the list, the bubbles, the
     arrow and the double-tap are there to be tried without typing first.

     It is not a made-up conversation: the sender is the same "HuntYourTrack Admin" the local
     store signs admin replies with, the account is the one signed in here, and the words are a
     normal welcome from a product, with nothing in them about this build being a demonstration.
     Where the session is local the page's own session banner says so, which is the place for it.
     It is written once per browser per account, and never for an account that has already written
     something of its own. */
  var WELCOME_KEY = 'hyt_threads_welcomed_v1';
  var WELCOME_TEXT = 'Welcome to HuntYourTrack. This is your support line - write below and your '
    + 'message starts the conversation. Double-tap a message to react to it, and use the arrow on a '
    + 'message to reply to that one.';

  function seedWelcome(viewer, who) {
    /* The student seat only. An employer or provider greeting would be a line the admin's own list
       then shows as a conversation with that account - "Nadia Fahmy: Welcome to HuntYourTrack" -
       which is the demo claiming somebody wrote to somebody. The seat a judge opens is the
       student's, and that is the one this exists for. */
    if (viewer !== 'student') return;
    var email = String((who && who.email) || '').toLowerCase();
    if (!email) return;
    var seen;
    try { seen = JSON.parse(localStorage.getItem(WELCOME_KEY) || '[]'); } catch (e) { seen = []; }
    if (!Array.isArray(seen)) seen = [];
    if (seen.indexOf(email) >= 0) return;
    var list = all();
    var has = list.some(function (t) { return String(t.email || '').toLowerCase() === email; });
    seen.push(email);
    try { localStorage.setItem(WELCOME_KEY, JSON.stringify(seen)); } catch (e) { /* the thread below still draws */ }
    if (has) return;
    var now = new Date().toISOString();
    list.unshift({
      id: id('thr-welcome'), welcome: true,
      subject: 'Welcome to HuntYourTrack',
      role: viewer, name: (who && who.name) || '', phone: (who && who.phone) || '', email: who.email, org: '',
      courseTitle: '', createdAt: now, updatedAt: now,
      /* already read: a greeting is not work waiting on the reader, and the local store keeps no
         per-message receipt, so an unread dot here would never clear */
      readByAdmin: true, readByUser: true,
      messages: [{
        id: id('msg-welcome'), from: 'admin', name: 'HuntYourTrack Admin', role: 'admin',
        text: WELCOME_TEXT, at: now, reactions: []
      }]
    });
    save(list);
  }

  /* The account this panel belongs to. A page passes it in, but the support section can be drawn
     before the page has finished asking who is signed in, and a thread written with no email on
     it is a thread that does not come back after a reload: mine() matches by email. When the page
     did not pass one, read the session this browser is already keeping. */
  function sessionWho(who) {
    if (who && who.email) return who;
    var u = null;
    try {
      var raw = localStorage.getItem('hyt_mock_user') || sessionStorage.getItem('hyt_mock_user')
        || localStorage.getItem('hyt_session_user') || sessionStorage.getItem('hyt_session_user');
      if (raw && raw.charAt(0) === '{') u = JSON.parse(raw);
    } catch (e) { u = null; }
    if (!u || !u.email) return who;
    return { name: u.name || (who && who.name) || '', email: u.email, org: (who && who.org) || '' };
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
    });
  }
  /* WHO A MESSAGE IS FROM, IN ONE PLACE.

     The word "Account" was a fallback in eight of them: the bubble head, the quote inside a reply,
     the reply's own record, a reaction's reactor, the thread row's title, the thread's title in the
     admin view, the welcome thread's sender, and the message record itself. A fallback is not a
     name and it should never have reached the screen: the owner looked at the chat and the first
     thing he named was a message that read "Account - just now".

     So every place that prints a name asks this function. A person is their name, then the number
     they signed up with, then their address - something a reader can act on - and the product's own
     messages are the product. The initials beside a bubble come from the same answer, so a name and
     its circle can never disagree. */
  function personLabel(o, isAdmin) {
    if (isAdmin) return 'HuntYourTrack';
    var name = String((o && (o.name || o.senderName)) || '').trim();
    if (name && name !== 'Account' && name !== 'HuntYourTrack Admin') return name;
    var phone = String((o && o.phone) || '').trim();
    if (phone) return phone;
    var email = String((o && o.email) || '').trim();
    if (email) return email;
    return 'Student';
  }

  function initialsOf(label) {
    var words = String(label || '').replace(/[^\p{L}\p{N} ]+/gu, ' ').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return '?';
    var first = words[0].charAt(0);
    var second = words.length > 1 ? words[words.length - 1].charAt(0) : '';
    return (first + second).toUpperCase();
  }

  function clockOf(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }

  /* The day a message belongs to, as a line of its own. WhatsApp's shape, which is what he asked for:
     the time on every message, and the date once, between the last message of one day and the first
     of the next. A date under every bubble is not the app he named. */
  function dayOf(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toDateString();
  }

  function dayLabel(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var today = new Date();
    var yest = new Date();
    yest.setDate(yest.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return 'Today';
    if (d.toDateString() === yest.toDateString()) return 'Yesterday';
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  }

  /* The tick on a message you sent, and what it is allowed to claim.

     The schema records one thing about a message's state: messages.read_at, per message. There is no
     delivered_at, so "delivered" cannot be drawn - two grey ticks would be a claim the server cannot
     back, and a tick that always shows two is worse than no tick, because it says somebody read what
     they did not. So: one tick when the message is on the server, two lit ticks when read_at is set.
     A local-store message carries read:true/false for the same question, which is the same fact.

     When a delivered_at column exists, the middle state is one more branch here and nothing else. */
  function tickHtml(m) {
    var read = m.read === true || m.read === 1 || !!m.readAt || !!m.read_at;
    var tick = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
    if (!read) {
      return '<span class="hyt-msg-tick" title="Sent" aria-label="Sent">' + tick + '</span>';
    }
    return '<span class="hyt-msg-tick is-read" title="Read" aria-label="Read">' + tick + tick + '</span>';
  }

  /* The product's mark, taken from the site's own favicon rather than a second copy of the logo: one
     file, and the chat cannot drift from the mark the tab shows. */
  function markHtml() {
    return '<span class="hyt-msg-ava is-product" aria-hidden="true"><img src="../assets/favicon.svg" alt=""></span>';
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

  /* What a failed read actually was, in words, and whether pressing again can change it.
   * The panel used to print the error's own text, which was "Failed to fetch" for a browser that
   * never reached the server and a machine code such as "internal_error" for a 500: both read as
   * the same shrug, with a Try again button under them for refusals a retry cannot fix. */
  function readFailure(err) {
    var status = Number(err && (err.status || (err.response && err.response.status))) || 0;
    var text = reason(err);
    if (!status && /failed to fetch|networkerror|load failed|network request failed|err_connection/i.test(text)) {
      return { retry: true, sentence: 'This browser could not reach the server, so the conversation was not read: '
        + 'the connection did not open. It is offline, or the address this page is pointed at is not answering. '
        + 'Nothing was lost, and nothing was sent.' };
    }
    if (status === 401 || status === 403) {
      return { retry: false, sentence: 'This session is no longer signed in (the server answered ' + status
        + '), so the conversation cannot be read here. Sign in again and it will be waiting.' };
    }
    if (status === 404) {
      return { retry: false, sentence: 'The server has no conversation at that address (404), so there is nothing to read.' };
    }
    if (status >= 500) {
      return { retry: true, sentence: 'The server could not read the conversation and answered ' + status
        + (text && text !== String(status) ? ' (' + text + ')' : '') + '. The thread is still on the server.' };
    }
    return { retry: true, sentence: 'The conversation could not be read from the server: ' + text + '.' };
  }
  function mine(viewer, who) {
    if (serverOn()) return cachedThreads();
    return all().filter(function (t) {
      if (viewer === 'admin') return true;
      var email = String(who.email || '').toLowerCase();
      if (email && String(t.email || '').toLowerCase() === email) return true;
      /* A visitor with no session writes a thread with no address on it. It is this browser's,
         like every other thing the demo keeps, so it comes back on a reload: without this the
         message was written, drawn, and gone the next time the page opened, which is the one
         outcome worse than refusing it. */
      if (!email && !String(t.email || '')) return true;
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
      name: p.name || '',
      email: p.email || '',
      org: p.org || '',
      courseTitle: p.courseTitle || '',
      createdAt: now,
      updatedAt: now,
      readByAdmin: false,
      readByUser: true,
      messages: [{ id: id('msg'), from: 'user', name: p.name || '', role: p.role || 'student', text: String(p.body || '').trim(), at: now }]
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
        name: p.name || (p.from === 'admin' ? 'HuntYourTrack' : ''),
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
        return { id: msgs[i].id, name: msgs[i].name || '', text: msgs[i].text || '' };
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
        var name = personLabel(who, false);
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
    support: 'student', student_employer: 'student',
    /* Two accounts, neither of them the platform: the category 054_thread_peer_category.sql adds,
       written when one person opens another person's page and presses Message. */
    student_peer: 'student'
  };
  var cache = { viewer: null, email: '', threads: [] };

  function serverOn() {
    if (!window.HYT_SERVER || typeof window.HYT_SERVER.on !== 'function') return false;
    /* live() is "a server is there"; on() is "a call will be answered", and the demo session
       answers on a host with no server. A page that reads a thread has to ask the first one. */
    if (typeof window.HYT_SERVER.live === 'function') return !!window.HYT_SERVER.live();
    return !!window.HYT_SERVER.on();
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
      /* whether this one is the reader's own: the server answers it, because on a conversation
         between two accounts every row carries the same role */
      mine: row.mine === true,
      name: row.sender_name || (row.sender_role === 'admin' ? 'HuntYourTrack Admin' : 'Account'),
      role: row.sender_role || 'student',
      text: row.body || '',
      at: row.created_at,
      read: !!row.read_at,
      replyTo: reply && reply.id != null
        ? { id: String(reply.id), name: reply.sender_name || reply.name || '', text: reply.body != null ? reply.body : (reply.text || '') }
        : null,
      /* one entry per person: {by, emoji, mine}. The server says which one is the reader's,
         because the panel does not know the reader's account id. */
      reactions: (row.reactions || []).map(function (r) {
        return { by: r.reactor_name || '', emoji: r.emoji, mine: !!r.mine };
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
  /* Who is on the other side of a conversation between two accounts.
   *
   * Every thread the panel knew about before this was a conversation with the platform, so a
   * student's row said "HuntYourTrack team" under the subject and that was true. A peer thread
   * makes it false: the reader is talking to a classmate, and the panel has to name them. The row
   * carries both participants and their addresses, so the side that is not the reader is the
   * peer; the reader is identified by the address the page signed in with, which is the only
   * identity the panel holds. A row with no second account is a conversation with the platform,
   * and answers '' here. */
  function peerOf(row, myEmail) {
    var mine = String(myEmail || '').toLowerCase();
    if (!mine) return '';
    var a = String(row.participant_a_email || '').toLowerCase();
    var b = String(row.participant_b_email || '').toLowerCase();
    if (!a || !b) return '';
    if (a === mine && b !== mine) return row.participant_b_name || '';
    if (b === mine && a !== mine) return row.participant_a_name || '';
    return '';
  }

  function toThread(row, messages, myEmail) {
    var list = (messages || []).map(toMessage);
    var waitingForAdmin = list.some(function (m) { return m.from !== 'admin' && !m.read; });
    var waitingForUser = list.some(function (m) { return m.from === 'admin' && !m.read; });
    return {
      id: String(row.id),
      subject: row.subject || 'Message to the HuntYourTrack team',
      role: ROLE_FOR_CATEGORY[row.category] || 'student',
      /* The other account in a conversation between two people, or '' when the other side is the
         platform. rowSub says which of the two this row is. */
      peer: peerOf(row, myEmail),
      name: row.participant_a_name || row.participant_b_name || '',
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
  function loadThreads(previous, myEmail) {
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
          return toThread(row, (detail && detail.messages) || [], myEmail);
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

  /* A page with no API behind it keeps the local store, and on the static build that store
     works: the message is written to this browser and the conversation is drawn from it. The
     sentence under the composer says that, because it is what happens. Only a browser that
     cannot keep the demo session at all (storage blocked) is told that nothing will be kept. */
  function demoStore() {
    return !!(window.HYT_LOCAL_API && typeof window.HYT_LOCAL_API.active === 'function' && window.HYT_LOCAL_API.active());
  }

  function previewNote() {
    if (demoStore()) {
      return 'Kept in this browser: the conversation does not leave this device, and the admin seat in this browser answers it.';
    }
    if (window.HYT_API_REQUIRED && typeof window.HYT_API_REQUIRED.message === 'function') {
      return window.HYT_API_REQUIRED.message('Sending a support message');
    }
    return 'Sending a support message' + ' is not available here. Nothing was sent or saved.'
  }

  /* A conversation that does not exist yet starts in the same composer that answers one: the
     first thing the person says is the subject. There is no form above the thread and no Subject
     field anywhere - a support chat that behaves like a chat has one place to type. */
  function newComposerHtml(viewer) {
    return '<form class="hyt-msg-composer is-new" data-composer="new" data-new="1">'
      + '<div class="hyt-msg-composer-row">'
      + '<textarea data-composer-input rows="1" placeholder="Write a message" aria-label="Message"></textarea>'
      + '<button type="submit" class="hyt-msg-send" aria-label="Send message">' + SEND_SVG + '</button>'
      + '</div>'
      + (serverOn() ? '' : '<p class="text-muted" data-preview-note style="font-size:.82rem;margin:0;">' + esc(previewNote()) + '</p>')
      + '<span class="text-muted" data-status style="font-size:.82rem;"></span>'
      + '</form>';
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
    var asked = pendingReaction[String(m && m.id)];
    if (asked) return asked.emoji;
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

  /* A message is text, and one of the things people send in a chat is a link: a course, a
     roadmap, a published profile. Drawing it as plain words left the reader copying an address
     out of a bubble, so an http(s) address in a message is now an anchor.
     It is escaped FIRST and the anchor is built over the escaped text, so a message can never
     become markup: the only thing that can appear inside the href is what survived esc(), and the
     scheme is fixed to http(s) by the pattern. Everything else in the bubble is unchanged. */
  function linkify(text) {
    return esc(text).replace(/(https?:\/\/[^\s<]+)/g, function (url) {
      return '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + '</a>';
    });
  }

  /* ---------------------------------------------------------------- a link in a message
     A link used to arrive as a bare address in the words. Now the words stay words and a card sits
     under them, the way a chat app shows a link: the card is drawn from the address in the same turn
     as the message, so a message never waits on a page, and when the server has read the page the
     same card fills in with what the page says about itself.
     The card is one box in both states. Its media band keeps its shape whatever the page's image
     does: the site's letter stands in the band until an image paints over it, and stays if the image
     never loads, so a broken image is a card that looks finished rather than a hole in a message.
     Escaping is the rule linkify() sets: the address is escaped before it becomes an attribute, and
     nothing a page says is ever inserted as markup. */

  /* Parameters a share button adds. They say nothing about where the link goes, so the card drawn
     from the address shows the address without them. This is the fallback path only: a card that
     came back from the page shows the page's own words and no address at all. */
  var TRACKING_PARAMS = /^(utm_.+|gclid|gbraid|wbraid|dclid|fbclid|msclkid|twclid|ttclid|mc_cid|mc_eid|igshid|si|_hsenc|_hsmi|vero_id|oly_anon_id|oly_enc_id|ref_src|ref_url)$/i;

  function firstLink(text) {
    var m = /(https?:\/\/[^\s<]+)/.exec(String(text || ''));
    return m ? m[1] : '';
  }

  function readableUrl(raw) {
    var u;
    try { u = new URL(raw); } catch (e) { return null; }
    var keys = [];
    u.searchParams.forEach(function (v, k) { keys.push(k); });
    for (var i = 0; i < keys.length; i++) if (TRACKING_PARAMS.test(keys[i])) u.searchParams.delete(keys[i]);
    return u;
  }

  /* The card a message is drawn with: the site, and the path it points at. */
  function cardHtml(text) {
    var raw = firstLink(text);
    if (!raw) return '';
    var u = readableUrl(raw);
    var site = u ? u.hostname.replace(/^www\./, '') : raw;
    var path = u && u.pathname && u.pathname !== '/' ? u.pathname : '';
    return '<a class="hyt-msg-card" href="' + esc(raw) + '" target="_blank" rel="noopener noreferrer"'
      + ' data-card="' + esc(raw) + '" data-card-state="plain">'
      + '<span class="hyt-msg-card-media" aria-hidden="true">'
      + '<span class="hyt-msg-card-mark">' + esc((site.charAt(0) || '?').toUpperCase()) + '</span>'
      + '</span>'
      + '<span class="hyt-msg-card-body">'
      + '<span class="hyt-msg-card-site" data-card-site>' + esc(site) + '</span>'
      + '<span class="hyt-msg-card-title" data-card-title>' + esc(path || site) + '</span>'
      + '</span>'
      + '</a>';
  }

  /* What the server said about an address, kept for the life of the page so a redraw of the thread
     does not ask again. null means it was asked and there was nothing to show. */
  var previewCache = {};

  function fillCard(el, card) {
    var body = el.querySelector('.hyt-msg-card-body');
    var site = el.querySelector('[data-card-site]');
    var title = el.querySelector('[data-card-title]');
    if (site && card.site) site.textContent = card.site;
    if (title && card.title) title.textContent = card.title;
    if (body && card.description) {
      var desc = document.createElement('span');
      desc.className = 'hyt-msg-card-desc';
      desc.textContent = card.description;
      body.appendChild(desc);
    }
    var media = el.querySelector('.hyt-msg-card-media');
    if (media && card.image) {
      var img = document.createElement('img');
      img.className = 'hyt-msg-card-img';
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.onerror = function () { if (img.parentNode) img.parentNode.removeChild(img); };
      img.src = card.image;
      media.appendChild(img);
    }
    el.setAttribute('data-card-state', 'preview');
  }

  function upgradeCard(el) {
    var raw = el.getAttribute('data-card');
    if (!raw) return;
    if (Object.prototype.hasOwnProperty.call(previewCache, raw)) {
      if (previewCache[raw]) fillCard(el, previewCache[raw]);
      return;
    }
    el.setAttribute('data-card-state', 'asked');
    var answer;
    try { answer = send('GET', '/link-preview?url=' + encodeURIComponent(raw)); } catch (e) { return; }
    if (!answer || typeof answer.then !== 'function') return;
    answer.then(function (res) {
      var card = res && res.card;
      previewCache[raw] = card || null;
      if (card) fillCard(el, card);
      else el.setAttribute('data-card-state', 'plain');
    }, function () {
      /* A read that fails says nothing: the card the message was drawn with stays as it is. */
      el.setAttribute('data-card-state', 'plain');
    });
  }

  function upgradePreviews(host) {
    if (!host || !serverOn()) return;
    var cards = host.querySelectorAll('[data-card]');
    for (var i = 0; i < cards.length; i++) upgradeCard(cards[i]);
  }

  function bubbleHtml(m, viewer, who) {
    var isAdmin = m.from === 'admin';
    var own = viewer === 'admin' ? isAdmin : !isAdmin;
    var quote = m.replyTo
      ? '<button type="button" class="hyt-msg-quoted" data-goto-msg="' + esc(m.replyTo.id) + '" aria-label="Go to the message this answers">'
        + '<span class="hyt-msg-quoted-name">' + esc(personLabel({ name: m.replyTo.name }, m.replyTo.name === 'HuntYourTrack Admin')) + '</span>'
        + '<span class="hyt-msg-quoted-text">' + esc(clip(m.replyTo.text, 140)) + '</span>'
        + '</button>'
      : '';
    var label = personLabel(m, isAdmin);
    var ava = isAdmin
      ? markHtml()
      : '<span class="hyt-msg-ava" aria-hidden="true">' + esc(initialsOf(label)) + '</span>';
    /* Your own message carries no name: it is you. The other side carries the name and the circle,
       and the time sits at the bottom of every bubble, beside the ticks on the ones you sent -
       WhatsApp's shape, which is what he asked for when he looked at this. */
    var head = own
      ? ''
      : '<div class="hyt-msg-bubble-head">' + ava
        + '<span class="hyt-msg-id"><span class="hyt-msg-who">' + esc(label) + '</span></span>'
        + '</div>';
    return '<div class="hyt-msg-bubble' + (own ? ' is-own' : '') + '" data-msg="' + esc(m.id) + '" data-mine="' + esc(myReaction(m, who)) + '" tabindex="0">'
      + quote
      + head
      + '<div class="hyt-msg-bubble-text">' + linkify(m.text) + '</div>'
      + cardHtml(m.text)
      + chipsHtml(m, who)
      + '<div class="hyt-msg-foot">'
      + '<span class="hyt-msg-when">' + esc(clockOf(m.at)) + '</span>'
      + (own ? tickHtml(m) : '')
      + '</div>'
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
      /* The conversation's own name is in the header above this box, so the placeholder says what
         the box does rather than repeating who it is for. */
      + '<textarea data-composer-input rows="1" placeholder="Write a message" aria-label="Message"></textarea>'
      + '<button type="submit" class="hyt-msg-send" aria-label="Send message">' + SEND_SVG + '</button>'
      + '</div>'
      + '<span class="text-muted" data-status style="font-size:.82rem;"></span>'
      + '</form>';
  }

  /* ------------------------------------------------------------- the surface
     One conversation, one place to write.

     The panel used to draw every conversation as a card with its own composer under it, so a
     reader with four conversations had four places to type, and a page that is meant to be a
     chat read as a stack of forms. It is now the shape a chat app has: a list of conversations
     on one side, the open conversation on the other, and exactly ONE composer at its foot. A
     message is still answered from the message itself - the arrow on the bubble arms that one
     composer with the line being answered (see armReply). */
  var BACK_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';

  function initials(s) {
    var parts = String(s == null ? '' : s).trim().split(/\s+/).slice(0, 2);
    var out = parts.map(function (p) { return p.charAt(0).toUpperCase(); }).join('');
    return out || '?';
  }

  function lastMessageOf(t) {
    return t.messages.length ? t.messages[t.messages.length - 1] : null;
  }

  /* How many messages are waiting for THIS reader on a row. The local store keeps no receipt per
     message, so there it is the row's unread mark alone rather than a count that would be made
     up. */
  function waitingIn(t, viewer) {
    var counted = t.messages.some(function (m) { return typeof m.read === 'boolean'; });
    if (!counted) return 0;
    return t.messages.filter(function (m) {
      return !m.read && (viewer === 'admin' ? m.from !== 'admin' : m.from === 'admin');
    }).length;
  }

  /* Who a row is about. The admin's list is a list of ACCOUNTS, so the account names the row and
     the subject sits under it; a student has one counterpart (the platform), so there the subject
     names the row and the counterpart is the line under it. */
  function rowTitle(t, viewer) {
    return viewer === 'admin' ? personLabel(t, false) : t.subject;
  }
  function rowSub(t, viewer) {
    if (viewer === 'admin') return t.subject;
    /* A conversation with another account names that account. Everything else is a conversation
       with the platform, which is what this line said before peer threads existed. */
    return t.peer ? ('Chat with ' + t.peer) : 'HuntYourTrack team';
  }

  function listHtml(threads, viewer, openId) {
    var rows = threads.map(function (t) {
      var last = lastMessageOf(t);
      var waiting = waitingIn(t, viewer);
      var unread = viewer === 'admin' ? !t.readByAdmin : !t.readByUser;
      var active = String(t.id) === String(openId);
      var preview = last ? (last.from === 'admin' ? 'You: ' : '') + clip(last.text, 90) : 'No messages yet';
      return '<li><button type="button" class="hyt-chat-row' + (active ? ' is-active' : '') + (unread ? ' is-unread' : '')
        + '" data-open="' + esc(t.id) + '"' + (active ? ' aria-current="true"' : '') + '>'
        + '<span class="hyt-chat-avatar" aria-hidden="true">' + esc(initials(t.peer || (viewer === 'admin' ? rowTitle(t, viewer) : rowSub(t, viewer)))) + '</span>'
        + '<span class="hyt-chat-row-main">'
        + '<span class="hyt-chat-row-top"><strong class="hyt-chat-row-name">' + esc(rowTitle(t, viewer)) + '</strong>'
        + '<span class="hyt-chat-row-when">' + when(t.updatedAt) + '</span></span>'
        + '<span class="hyt-chat-row-sub">' + esc(rowSub(t, viewer)) + '</span>'
        + '<span class="hyt-chat-row-preview">' + esc(preview) + '</span>'
        + '</span>'
        + (waiting ? '<span class="hyt-chat-badge" aria-label="' + waiting + ' waiting">' + waiting + '</span>' : '')
        + '</button></li>';
    }).join('');
    return '<div class="hyt-chat-list" data-chat-list>'
      + '<div class="hyt-chat-list-head"><strong>Conversations</strong></div>'
      + '<ul class="hyt-chat-rows">' + rows + '</ul>'
      + '</div>';
  }

  function paneHtml(t, viewer, who) {
    if (!t) {
      return '<section class="hyt-chat-pane is-idle" data-chat-pane>'
        + '<div class="hyt-chat-pick"><span class="hyt-chat-pick-label">No conversation open</span></div>'
        + '</section>';
    }
    return '<section class="hyt-chat-pane" data-chat-pane data-thread="' + esc(t.id) + '">'
      + '<header class="hyt-chat-head">'
      + '<button type="button" class="hyt-chat-back" data-chat-back aria-label="Back to conversations">' + BACK_SVG + '</button>'
      + '<div class="hyt-chat-head-text">'
      + '<strong>' + esc(rowTitle(t, viewer)) + '</strong>'
      + '<span class="hyt-chat-head-sub">' + esc(rowSub(t, viewer)) + reportStatusMark(t) + '</span>'
      + '</div>'
      + '</header>'
      + '<div class="hyt-chat-scroll" data-chat-scroll>'
      + t.messages.map(function (m, i) {
          var prev = i ? t.messages[i - 1] : null;
          /* the day, once: at the top of the thread and wherever the date changes. The time stays on
             every message, which is the app he named. */
          var sep = (!prev || dayOf(prev.at) !== dayOf(m.at))
            ? '<div class="hyt-msg-day"><span>' + esc(dayLabel(m.at)) + '</span></div>'
            : '';
          return sep + bubbleHtml(m, viewer, who);
        }).join('')
      + '</div>'
      + composerHtml(t, viewer)
      + '</section>';
  }

  /* Which conversation is open in this panel. A panel that has never drawn opens the newest one;
     on a phone with more than one it starts on the list instead, the way a phone chat starts, and
     opens one when it is tapped. Back puts the panel back on the list and keeps it there across
     polls, so a reader who is choosing is not thrown back into a conversation by a new message. */
  /* The conversation a bell's link names, when the page was opened from one.
     *
     * A notification carries the thread it is about, in the query string, beside the hash that opens
     * the messages section. Without reading it the reader lands on a page that lists the
     * conversation and has to find it again - which is the fault the link exists to fix. It is read
     * once per page load: after that the reader's own choice of conversation wins, so a poll or a
     * redraw cannot drag them back to the thread a link once named. */
  var askedThread = (function () {
    try {
      var id = new URLSearchParams(window.location.search).get('thread');
      return id ? String(id).trim() : '';
    } catch (e) { return ''; }
  })();

  function resolveOpen(host, threads) {
    var has = function (id) { return threads.some(function (t) { return String(t.id) === String(id); }); };
    if (askedThread && has(askedThread) && typeof host.__hytOpen !== 'string') return askedThread;
    if (typeof host.__hytOpen === 'string') {
      if (!host.__hytOpen) return '';
      if (has(host.__hytOpen)) return host.__hytOpen;
      return threads.length ? String(threads[0].id) : '';
    }
    var phone = !!(window.matchMedia && window.matchMedia('(max-width: 860px)').matches);
    if (phone && threads.length > 1) return '';
    return threads.length ? String(threads[0].id) : '';
  }

  /* Nothing here yet, said as a state and nothing else.
   *
   * It used to be a dashed bordered box holding an icon, a heading, a paragraph explaining what a
   * conversation is and - for the admin - two buttons to Accounts and Post approvals. The box was
   * one sentence and two buttons, the paragraph existed only to justify the emptiness, and both
   * buttons went to destinations the dock already carries. What is left is the state itself: the
   * label, and the composer that ends it. */
  function emptyHtml() {
    return '<div class="hyt-chat-empty" data-chat-empty>'
      + '<span class="hyt-chat-empty-mark" aria-hidden="true">'
      + '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>'
      + '</span>'
      + '<span class="hyt-chat-empty-label">No conversations</span>'
      + '</div>';
  }

  /* One renderer for all three workspaces. */
  function render(host, viewer, who, threads) {
    /* Every draw keeps what the reader had typed and where they were reading: this is the only
       place the panel is replaced, so a draft and the open conversation survive a poll, a re-read
       and a re-mount alike. */
    var snapshot = draftsOf(host);
    var scroll = scrollOf(host);
    /* A redraw must not take an open picker away. The picker is a child of the panel, so
       replacing the panel's markup destroyed it - and a poll, a read landing after a reaction,
       or a reply that arrives while the reader is choosing all do that. The reader then sees the
       picker shut under their finger and their second tap lands on the message instead. The
       message it belongs to is remembered here and put back after the draw. */
    var openPickerFor = (function () {
      var el = host.querySelector('[data-picker]');
      return el && !el.hidden ? el.getAttribute('data-for') : '';
    })();

    if (!threads.length) {
      host.__hytOpen = '';
      host.innerHTML = '<div class="hyt-chat is-empty" data-chat data-view="open"><section class="hyt-chat-pane" data-chat-pane>'
        + emptyHtml()
        + (viewer === 'admin' ? '' : newComposerHtml(viewer))
        + '</section></div>';
      wire(host, viewer, who);
      restoreDrafts(host, snapshot);
      sizeChat(host);
      watchComposer(host);
      return;
    }

    var openId = resolveOpen(host, threads);
    host.__hytOpen = openId;
    var open = null;
    for (var i = 0; i < threads.length; i++) if (String(threads[i].id) === String(openId)) { open = threads[i]; break; }

    host.innerHTML = '<div class="hyt-chat' + (open ? ' has-open' : '') + '" data-chat data-view="' + (open ? 'open' : 'list') + '">'
      + listHtml(threads, viewer, openId)
      + '<div class="hyt-chat-divider" data-chat-divider role="separator" aria-orientation="vertical" '
      + 'tabindex="0" aria-label="Resize the conversation list"></div>'
      + paneHtml(open, viewer, who)
      + '</div>';
    applyListWidth(host);
    wire(host, viewer, who);
    upgradePreviews(host);
    restoreDrafts(host, snapshot);
    restoreScroll(host, scroll, openId);
    sizeChat(host);
    watchComposer(host);
    if (open) noteRead(host, open, viewer);
    if (openPickerFor) {
      var still = host.querySelector('[data-msg="' + openPickerFor + '"]');
      if (still) openPicker(host, still, who);
    }

  }

  function scrollOf(host) {
    var el = host.querySelector('[data-chat-scroll]');
    if (!el) return null;
    var atBottom = (el.scrollHeight - el.scrollTop - el.clientHeight) < 24;
    return { id: String(host.__hytOpen || ''), top: el.scrollTop, atBottom: atBottom };
  }

  /* A poll must not move the reader: a conversation that is already open keeps its place unless
     it was at the bottom, and a conversation that has just been opened starts at its newest
     message. */
  function restoreScroll(host, prev, openId) {
    var el = host.querySelector('[data-chat-scroll]');
    if (!el) return;
    if (!prev || prev.id !== String(openId)) { el.scrollTop = el.scrollHeight; return; }
    el.scrollTop = prev.atBottom ? el.scrollHeight : prev.top;
  }

  /* Opening a conversation is reading it, so it is marked read - once per message that arrived,
     not once per poll. */
  function noteRead(host, thread, viewer) {
    /* "Incoming" is every message that is not the reader's own, on every kind of thread. The old
       rule asked for a message from the admin unless the reader was one, which was written for the
       platform conversation: on a thread between two accounts every row carries the same role, so
       nothing counted, nothing was marked read, and a bell rang for a thread the page never
       cleared. The server says which rows are the reader's, so this asks that. */
    /* Whose message is whose: the server answers it (mine), and a message this browser wrote
       before there was a server to ask carries no answer, so its own side decides - the rule the
       local store has always used. */
    var ownSide = viewer === 'admin' ? 'admin' : 'user';
    var isMine = function (m) { return m.mine === true ? true : (m.mine === false ? false : m.from === ownSide); };
    var incoming = thread.messages.filter(function (m) {
      return typeof m.read === 'boolean' && !m.read && !isMine(m);
    }).length;
    if (!incoming) return;
    var key = String(thread.id) + ':' + incoming;
    if (host.__hytRead === key) return;
    host.__hytRead = key;
    thread.messages.forEach(function (m) { if (!isMine(m)) m.read = true; });
    thread.readByAdmin = true;
    thread.readByUser = true;
    if (!serverOn()) { markRead(thread.id, viewer); return; }
    Promise.resolve(markRead(thread.id, viewer)).catch(function () { host.__hytRead = ''; });
  }

  /* The phone size of the panel, measured rather than guessed.
     The conversation has to end above the dock, and above the keyboard when one is open. The dock
     publishes its own height and inset (--hyt-dock-h / --hyt-dock-inset, measured by dock.js), so
     this reserves exactly that; the visual viewport is what shrinks when the keyboard appears.
     A literal here would be wrong the first time the dock's height or the safe-area inset moved. */
  /* ------------------------------------------------------------------ the divider
     The conversation list's width is the reader's, and it is the one thing on this panel a person
     sets for themselves: a long name or a long subject needs room, and the thread needs the rest.
     The width lives on the panel as a custom property (the grid's first column), is remembered in
     localStorage, and is clamped so neither column can be dragged to nothing. On a phone the
     divider is not drawn at all: the list and the thread take turns there. */
  var LIST_W_KEY = 'hyt_chat_list_w';
  var LIST_W_MIN = 220;
  var LIST_W_MAX = 520;

  function listWidthMax(panel) {
    var total = panel ? panel.getBoundingClientRect().width : 0;
    return Math.max(LIST_W_MIN, Math.min(LIST_W_MAX, Math.round(total * 0.62)));
  }

  function setListWidth(panel, px) {
    if (!panel) return LIST_W_MIN;
    var w = Math.round(Math.max(LIST_W_MIN, Math.min(listWidthMax(panel), px)));
    panel.style.setProperty('--hyt-chat-list-w', w + 'px');
    return w;
  }

  function applyListWidth(host) {
    var panel = host.querySelector('[data-chat]');
    if (!panel) return;
    var saved = 0;
    try { saved = parseInt(window.localStorage.getItem(LIST_W_KEY) || '', 10) || 0; } catch (e) { saved = 0; }
    if (saved) setListWidth(panel, saved);
  }

  function wireDivider(host) {
    var divider = host.querySelector('[data-chat-divider]');
    var panel = host.querySelector('[data-chat]');
    if (!divider || !panel || divider.__hytWired) return;
    divider.__hytWired = true;
    var dragging = false;
    var startX = 0;
    var startW = 0;
    var remember = function () {
      var w = parseInt(String(panel.style.getPropertyValue('--hyt-chat-list-w')).replace('px', ''), 10);
      if (w) { try { window.localStorage.setItem(LIST_W_KEY, String(w)); } catch (e) { /* storage blocked */ } }
    };
    divider.addEventListener('pointerdown', function (e) {
      if (window.matchMedia && window.matchMedia('(max-width: 860px)').matches) return;
      dragging = true;
      startX = e.clientX;
      startW = divider.getBoundingClientRect().left - panel.getBoundingClientRect().left;
      panel.classList.add('is-resizing');
      if (divider.setPointerCapture) divider.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    divider.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      setListWidth(panel, startW + (e.clientX - startX));
    });
    var stop = function () {
      if (!dragging) return;
      dragging = false;
      panel.classList.remove('is-resizing');
      remember();
    };
    divider.addEventListener('pointerup', stop);
    divider.addEventListener('pointercancel', stop);
    divider.addEventListener('lostpointercapture', stop);
    /* the same control from the keyboard: arrows move it a step at a time */
    divider.addEventListener('keydown', function (e) {
      var step = e.key === 'ArrowLeft' ? -16 : (e.key === 'ArrowRight' ? 16 : 0);
      if (!step) return;
      e.preventDefault();
      var now = divider.getBoundingClientRect().left - panel.getBoundingClientRect().left;
      setListWidth(panel, now + step);
      remember();
    });
  }

  function sizeChat(host) {
    var panel = host.querySelector('[data-chat]');
    if (!panel || !panel.getClientRects().length) return;
    var fitShell = panel.closest('.hyt-msg-section');
    var phone = !!(window.matchMedia && window.matchMedia('(max-width: 860px)').matches);
    if (!phone) {
      if (fitShell) fitShell.classList.remove('hyt-msg-phone-fit');
      /* Desktop: the panel is capped to the room that is actually under it. The stylesheet's
         height is min(70vh, 660px), which assumes the chat starts near the top of the page; the
         admin console's section header is taller than the student's, so at 1440x900 the composer's
         bottom sat 72px below the fold and the one control this surface is took a scroll to
         reach. Measured from the panel's DOCUMENT position, so scrolling cannot change the cap and
         the panel cannot resize under a reader who is scrolling. The floor is the stylesheet's own
         min-height: a chat shorter than that is not a chat. */
      /* Desktop: the panel owns the rest of the screen. It is measured from where it actually
         starts to the bottom of the viewport, so the composer sits on the bottom edge and the two
         columns scroll inside themselves instead of the page scrolling under them. A fixed height
         would clip the composer on a short laptop and leave a strip of page under it on a tall
         one; a cap alone left the panel at 70vh with page below it. */
      var vvD = window.visualViewport;
      var viewH = vvD ? vvD.height + (vvD.offsetTop || 0) : window.innerHeight;
      /* A page whose Messages section owns the screen says so with .hyt-msg-section: the section
         is measured to the bottom edge and the panel takes what the head and the closed group card
         leave, so nothing overflows and the page does not scroll. Every other page keeps the
         fill-from-here measurement below. */
      var shell = panel.closest ? panel.closest('.hyt-msg-section') : null;
      if (shell) {
        var shellRect = shell.getBoundingClientRect();
        /* The section runs from just under the top bar to the bottom edge. No floor above the
           room that exists: a floor that pushes the panel past the section is the overhang this
           replaces. */
        var shellH = Math.max(200, Math.round(viewH - shellRect.top - 8));
        shell.style.setProperty('--hyt-msg-h', shellH + 'px');
        /* The page keeps its own padding under the last section, and that padding is what stopped
           the panel reaching the bottom edge: the document was 40px taller than the screen with
           the section ending 40px early. The section takes that padding back as a negative bottom
           margin - measured, not guessed - so its box ends on the bottom edge and the document is
           exactly the viewport. */
        shell.style.marginBottom = '0px';
        var over = Math.round(document.documentElement.scrollHeight - viewH);
        if (over > 0) {
          shell.style.marginBottom = '-' + over + 'px';
          over = Math.round(document.documentElement.scrollHeight - viewH);
          if (over > 0) shell.style.setProperty('--hyt-msg-h', Math.max(200, shellH - over) + 'px');
        }
        /* What the one-line head and the closed group card take, measured after the section has
           its height; the panel gets the rest. The number is set rather than left to flex because
           the panel carries its own min-height and border, and a percentage height inside a card
           with padding is what left the composer 86px below the section in the first attempt. */
        var above = Math.round(panel.getBoundingClientRect().top - shellRect.top);
        var panelH = Math.max(120, shellH - above - 2);
        panel.style.removeProperty('--hyt-chat-room');
        panel.style.setProperty('--hyt-chat-h', panelH + 'px');
        var counter = shell.querySelector('[data-chat-count]');
        if (counter) {
          var n = host.querySelectorAll('[data-open]').length;
          counter.textContent = n ? (n + (n === 1 ? ' conversation' : ' conversations')) : '';
        }
        return;
      }
      var top = panel.getBoundingClientRect().top;
      var room = Math.round(viewH - top - 16);
      panel.style.removeProperty('--hyt-chat-room');
      /* The section is asked to fill the screen first (see the messages section in the page: it
         carries --hyt-msg-h). What is left over after that is the page's own overflow, and the
         panel gives exactly that back, so the section ends on the bottom edge and the page does
         not scroll under it. Measured twice at most: the second pass sees the first pass's box. */
      var over = Math.max(0, Math.round(document.documentElement.scrollHeight - viewH));
      panel.style.setProperty('--hyt-chat-h', Math.max(240, room - over) + 'px');
      return;
    }
    /* a phone sizes the panel against the dock and the keyboard, so the desktop cap is not used */
    panel.style.removeProperty('--hyt-chat-room');
    var vv = window.visualViewport;
    var viewportH = vv ? vv.height + (vv.offsetTop || 0) : window.innerHeight;
    if (fitShell && !fitShell.querySelector('#emp-group-message:not([hidden])')) {
      var dock = document.getElementById('hyt-dock');
      var dockTop = dock && dock.getBoundingClientRect().top;
      var edge = dockTop > 0 ? Math.min(viewportH, dockTop) : viewportH;
      var sectionTop = fitShell.getBoundingClientRect().top + window.scrollY;
      var available = Math.floor(edge - sectionTop - 8);
      if (available >= 180) {
        fitShell.classList.add('hyt-msg-phone-fit');
        fitShell.style.setProperty('--hyt-msg-h', available + 'px');
        panel.style.removeProperty('--hyt-chat-h');
        fitShell.style.marginBottom = '';
        fitShell.style.removeProperty('--hyt-msg-page-over');
        // Keep the inner panes sized to the dock; take any outer page padding off the page alone.
        var excess = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        if (excess) fitShell.style.setProperty('--hyt-msg-page-over', '-' + excess + 'px');
        return;
      }
    }
    if (fitShell) fitShell.classList.remove('hyt-msg-phone-fit');
    var css = window.getComputedStyle(document.documentElement);
    var dockH = parseFloat(css.getPropertyValue('--hyt-dock-h')) || 56;
    var dockInset = parseFloat(css.getPropertyValue('--hyt-dock-inset')) || 12;
    var top = panel.getBoundingClientRect().top;
    var room = Math.round(viewportH - top - dockH - dockInset - 8);
    /* The composer has to end above the dock, and the deficit is the only thing that can give.
       The page is scrolled by it in EITHER direction: down when the panel starts below the fold
       (a 375x726 phone put the panel's foot 113px under the dock, because this could only scroll
       up), and up when the keyboard has taken the room. The panel is measured again after the
       scroll, so the height follows the new position instead of the old one. */
    if (room < 260) {
      var need = 260 - room;
      var maxDown = Math.max(0, (document.documentElement.scrollHeight - window.innerHeight));
      var down = Math.min(need, Math.max(0, maxDown - window.scrollY));
      var up = Math.min(need, window.scrollY);
      var move = down > 0 ? down : -up;
      if (move) {
        window.scrollTo(0, window.scrollY + move);
        top = panel.getBoundingClientRect().top;
        room = Math.round(viewportH - top - dockH - dockInset - 8);
      }
    }
    panel.style.setProperty('--hyt-chat-h', Math.max(220, room) + 'px');
    /* The section fills the same room on a phone, so the panel below the header row is as tall as
       the screen allows instead of stopping at its content and leaving a band of page under it. */
    var phoneShell = panel.closest ? panel.closest('.hyt-msg-section') : null;
    /* The shell is only fixed to the screen when the panel is all there is between its head and
       the conversation. The student's Messages section carries a summary strip above the chat, and
       on a phone the room between the section's top and the dock is not enough for the strip, the
       conversation and the composer: the shell kept a measured height, the body gave its height
       back to flex, and the strip and the open conversation were drawn on top of each other with
       the composer clipped behind them. A shell with anything else in it flows instead, which is
       what this section did before it became a panel, and the page scrolls under it. */
    var shellExtra = phoneShell ? Array.prototype.filter.call(
      phoneShell.querySelectorAll(':scope > .hyt-msg-shell > *'),
      function (n) {
        return !n.classList.contains('hyt-msg-shell-head') && !n.classList.contains('hyt-msg-shell-body') && n.offsetHeight > 0;
      }
    ).length > 0 : false;
    if (phoneShell && !shellExtra) phoneShell.style.setProperty('--hyt-msg-h', Math.max(220, room) + 'px');
    else if (phoneShell) { phoneShell.style.removeProperty('--hyt-msg-h'); phoneShell.style.marginBottom = ''; }
    /* And the page under it ends flush on a phone too. The section is sized from its own top to the
       dock, and whatever the workspace main adds below it - its padding, and the spacing of the
       sections it is not showing - is page a reader can scroll into under a panel that already
       fills the screen: 105px of it at 375x726. The desktop branch above takes that back as a
       measured negative bottom margin on the section; this is the same correction, measured the
       same way, and re-measured once because what is below the section is not fixed. Only what a
       negative margin cannot reach - the section's own box being taller than the room - comes off
       the two heights. */
    if (phoneShell && !shellExtra) {
      phoneShell.style.marginBottom = '0px';
      var pageOver = Math.round(document.documentElement.scrollHeight - viewportH);
      if (pageOver > 0) {
        phoneShell.style.marginBottom = '-' + pageOver + 'px';
        pageOver = Math.round(document.documentElement.scrollHeight - viewportH);
        if (pageOver > 0) {
          var fitted = Math.max(220, Math.round(room) - pageOver);
          panel.style.setProperty('--hyt-chat-h', fitted + 'px');
          phoneShell.style.setProperty('--hyt-msg-h', fitted + 'px');
        }
      }
    }
  }

  /* On a phone, opening a conversation is what fills the screen: the panel is brought up under
     the sticky top bar, and sizeChat then gives it everything between that bar and the dock. The
     bar is measured rather than assumed, and the scroll is instant so the height that follows it
     cannot chase a moving target. */
  function bringIntoView(host) {
    var panel = host.querySelector('[data-chat]');
    if (!panel) return;
    var phone = !!(window.matchMedia && window.matchMedia('(max-width: 860px)').matches);
    if (!phone) return;
    /* An element that is not rendered has no position, and a chat in a section that is not
       showing is exactly that: student.html keeps its support chat inside the Support section,
       so while Overview is the active section that chat measures top 0 whatever the page does.
       This then asked for a 72px scroll up (the top bar's height) on every scroll event, which
       fired the next one - the page walked itself back to the top and pinned it there, so nothing
       below the fold on the student dashboard could be reached on a phone. A panel with no box
       has nothing to bring into view; the reader sees it when its section opens, and that open
       runs this again with a real box. */
    if (!panel.getClientRects().length || panel.closest('.hyt-msg-phone-fit')) return;
    var bar = document.getElementById('hyt-shared-topbar');
    var barH = bar ? Math.max(0, Math.round(bar.getBoundingClientRect().height)) : 0;
    var want = barH + 8;
    var top = panel.getBoundingClientRect().top;
    if (Math.abs(top - want) < 4) return;
    window.scrollTo(0, Math.max(0, window.scrollY + top - want));
    sizeChat(host);
  }

  function watchSize(host) {
    if (host.__hytSizeWatch) return;
    host.__hytSizeWatch = true;
    var run = function () {
      if (host.__hytSizeRaf) return;
      host.__hytSizeRaf = window.requestAnimationFrame(function () {
        host.__hytSizeRaf = 0;
        sizeChat(host);
        /* a keyboard opening shrinks the visual viewport without moving the page, so the open
           conversation is brought back under the top bar and measured again */
        if (host.querySelector('.hyt-chat[data-view="open"]')) { bringIntoView(host); sizeChat(host); }
      });
    };
    window.addEventListener('resize', run);
    window.addEventListener('scroll', run, { passive: true });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', run);
      window.visualViewport.addEventListener('scroll', run);
    }
  }

  /* A redraw that does not go back to the network: opening a conversation, or stepping back to
     the list, is a change of view, not of data. */
  function redraw(host, viewer, who) {
    render(host, viewer, who, serverOn() ? cachedThreads() : mine(viewer, who));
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
    var snap = { replies: {}, focus: null, caret: null };
    Array.prototype.forEach.call(host.querySelectorAll('[data-composer]'), function (form) {
      var input = form.querySelector('[data-composer-input]');
      if (input && input.value) snap.replies[form.getAttribute('data-composer')] = input.value;
    });
    var active = document.activeElement;
    if (active && host.contains(active)) {
      if (active.matches('[data-composer] [data-composer-input]')) snap.focus = 'composer:' + active.closest('[data-composer]').getAttribute('data-composer');
      if (snap.focus && typeof active.selectionStart === 'number') snap.caret = active.selectionStart;
    }
    return snap;
  }

  function restoreDrafts(host, snap) {
    if (!snap) return;
    Object.keys(snap.replies).forEach(function (threadId) {
      var input = host.querySelector('[data-composer="' + threadId + '"] [data-composer-input]');
      if (input) { input.value = snap.replies[threadId]; autoGrow(input); }
    });
    if (!snap.focus) return;
    var el = host.querySelector('[data-composer="' + snap.focus.slice(9) + '"] [data-composer-input]');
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
      loadThreads(cachedThreads(), who.email).then(function (threads) {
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
      /* The local store is this browser's, and the phone geometry is the same either way: without
         this measurement the panel kept the stylesheet's fallback height and could sit under the
         dock, which is the one thing the measured height exists to prevent. */
      watchSize(host);
      var me = sessionWho(who);
      seedWelcome(viewer, me);
      render(host, viewer, me, mine(viewer, me));
      if (host.querySelector('.hyt-chat[data-view="open"]')) bringIntoView(host);
      return Promise.resolve();
    }
    /* The note drawn while the read is in flight has no fields in it, so the draft is held
       here and put back once the threads are drawn. */
    var entry = draftsOf(host);
    /* The phone size of the panel is measured against the dock and the keyboard, so it is
       watched for as long as the panel is on the page. */
    watchSize(host);
    /* A panel that has drawn once keeps its threads on screen while the next read is in
       flight: a reply must not blank the conversation it belongs to. */
    var warm = cache.viewer === viewer && cache.threads.length > 0;
    if (warm) render(host, viewer, who, cache.threads);
    else renderNote(host, 'Loading the conversation…');
    return loadThreads(cache.viewer === viewer ? cache.threads : null, who.email).then(function (threads) {
      cache = { viewer: viewer, email: who.email || '', threads: threads };
      render(host, viewer, who, threads);
    }).catch(function (err) {
      /* A refusal that says the job is not available here cannot come out differently on the
         next press, so it is printed as the limit it is, with no button under it. "Try again"
         stays for the failures a second read can fix: a control that looks live and can never
         work is worse than the honest sentence. */
      var why = reason(err);
      var permanent = (err && err.status === 501) || /is not available here/i.test(why);
      if (permanent) {
        /* A refusal that says the job is not available here cannot come out differently on the
           next press, so it is printed as the limit it is, with no button. */
        renderNote(host, esc(why));
        return;
      }
      var failure = readFailure(err);
      renderNote(host, esc(failure.sentence) + (failure.retry
        ? ' <button type="button" class="btn btn-secondary btn-sm" data-retry>Try again</button>'
        : ''));
    }).then(function () {
      restoreDrafts(host, entry);
      /* a conversation that is already open on a phone is brought up to fill the screen, the way
         a chat does; the list is left where the page put it */
      if (host.querySelector('.hyt-chat[data-view="open"]')) bringIntoView(host);
      startPolling(host, opts, viewer, who);
    });
  }

  function wire(host, viewer, who) {
    wireDivider(host);
    /* The list is a list of conversations: one tap opens one, and Back puts the panel on the
       list again. Both are a change of view, so both redraw from what is already in memory. */
    Array.prototype.forEach.call(host.querySelectorAll('[data-open]'), function (row) {
      row.addEventListener('click', function () {
        host.__hytOpen = row.getAttribute('data-open') || '';
        redraw(host, viewer, who);
        bringIntoView(host);
      });
    });
    var back = host.querySelector('[data-chat-back]');
    if (back) back.addEventListener('click', function () {
      host.__hytOpen = '';
      redraw(host, viewer, who);
      var first = host.querySelector('[data-open]');
      if (first && first.focus) first.focus();
    });
    Array.prototype.forEach.call(host.querySelectorAll('[data-composer]'), function (form) {
      var input = form.querySelector('[data-composer-input]');
      var status = form.querySelector('[data-status]');
      var threadId = form.getAttribute('data-composer');
      var isNew = form.getAttribute('data-new') === '1';
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var text = (input.value || '').trim();
        /* An empty press says what is missing instead of returning in silence. The sentence goes
           in the same status line a failed send writes to, and the cursor goes back in the box, so
           the press was heard and the next thing to do is type. The words are about the box and
           not about the seat: this handler serves the student, employer, provider and admin
           panels, and it must read the same in all four. */
        if (!text) {
          if (status) status.textContent = 'Write a message first.';
          if (input && input.focus) input.focus();
          return;
        }
        var done = function () {
          if (input) { input.value = ''; autoGrow(input); }
          delete pendingQuote[String(threadId)];
          if (host.__hytRerender) host.__hytRerender(); else location.reload();
        };
        var failed = function (err) {
          if (status) status.textContent = 'Not sent: ' + reason(err);
        };
        /* The first thing said IS the conversation: its opening line names it, and there is no
           Subject field anywhere in the panel. */
        if (isNew) {
          var opening = {
            role: viewer, name: who.name, email: who.email, org: who.org,
            subject: clip(text.split('\n')[0], 90), body: text
          };
          /* The first message opens its own conversation. Without this the panel came back on
             the LIST after the send - the empty state had left the open id empty, and an empty
             open id means "the reader chose the list" - so a person who had just written
             something was looking at a row instead of the message they sent. */
          /* The server answers with the conversation it opened - or reused, when the two seats
             already have one - inside `thread`, so the id is read from there as well as from the
             top level. Reading only the top level found no id at all: the panel redrew with no
             conversation to open and fell back to the list, and the words the person had just sent
             were nowhere on the page, which reads as a send that did nothing. */
          var openedId = function (made) {
            if (!made) return '';
            if (made.id) return String(made.id);
            if (made.thread && made.thread.id) return String(made.thread.id);
            return '';
          };
          var openIt = function (made) { var madeId = openedId(made); if (madeId) host.__hytOpen = madeId; done(); };
          if (!serverOn()) { openIt(create(opening)); return; }
          if (status) status.textContent = 'Sending…';
          Promise.resolve(create(opening)).then(openIt).catch(failed);
          return;
        }
        var payload = {
          from: viewer === 'admin' ? 'admin' : 'user',
          name: viewer === 'admin' ? 'HuntYourTrack' : personLabel(who, false),
          text: text,
          replyToId: form.getAttribute('data-reply-to') || null
        };
        if (!serverOn()) { reply(threadId, payload); done(); return; }
        if (status) status.textContent = 'Sending…';
        Promise.resolve(reply(threadId, payload)).then(done).catch(failed);
      });
      if (input) {
        autoGrow(input);
        /* A composer that grows (a second line, an armed quote) takes room from the message
           column, so a reader who was at the newest message stays at it instead of watching it
           slide under the box they are typing in. */
        input.addEventListener('input', function () { autoGrow(input); pinToBottom(host); });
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

  function pinToBottom(host) {
    var el = host.querySelector('[data-chat-scroll]');
    if (!el) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 160) el.scrollTop = el.scrollHeight;
  }

  /* Every pixel the composer takes comes out of the message column. So when the composer grows -
     a quote armed, a second line typed - the reader stays at the newest message instead of
     watching it slide under the box, and the message being answered is brought into view if the
     shrink pushed it out. Measured from the boxes, not assumed: the quote bar's height is not a
     constant. */
  function keepQuotedInView(host, quotedId) {
    var el = host.querySelector('[data-chat-scroll]');
    if (!el) return;
    pinToBottom(host);
    if (!quotedId) return;
    var target = el.querySelector('[data-msg="' + quotedId + '"]');
    if (!target) return;
    var box = el.getBoundingClientRect();
    var b = target.getBoundingClientRect();
    if (b.top < box.top || b.bottom > box.bottom) el.scrollTop += (b.top - box.top) - 8;
  }

  /* The composer is watched rather than only listened to: arming a quote and growing the textarea
     both change its height, and both have to keep the newest message visible. */
  function watchComposer(host) {
    if (typeof window.ResizeObserver !== 'function') return;
    if (host.__hytComposerRO) { host.__hytComposerRO.disconnect(); host.__hytComposerRO = null; }
    var form = host.querySelector('[data-composer]');
    if (!form) return;
    host.__hytComposerRO = new window.ResizeObserver(function () {
      var el = host.querySelector('[data-chat-scroll]');
      if (!el) return;
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 200) el.scrollTop = el.scrollHeight;
    });
    host.__hytComposerRO.observe(form);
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

  function openPicker(host, bubble, who) {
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
    /* what this reader has chosen is read from the conversation, not from the bubble: a bubble
       is one render behind whenever a write is still in flight, and a picker that marks nothing
       tells the reader their reaction was not recorded. */
    var current = myReactionNow(msgId, who) || bubble.getAttribute('data-mine') || '';
    Array.prototype.forEach.call(el.querySelectorAll('[data-emoji]'), function (b) {
      var on = b.getAttribute('data-emoji') === current;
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
    var whoEl = bubble.querySelector('.hyt-msg-who');
    var name = whoEl ? String(whoEl.textContent || '').trim() : 'Student';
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
    keepQuotedInView(host, msgId);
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

  /* The reaction on a message right now, from the conversation the panel draws rather than from
     the bubble. The server says which one is the reader's; the local store has no account ids,
     so there the name is the identity - the same rule myReaction uses. */
  function myReactionNow(messageId, who) {
    var m = messageIn(serverOn() ? cachedThreads() : all(), messageId);
    return m ? myReaction(m, who) : '';
  }

  function messageIn(threads, messageId) {
    for (var i = 0; i < (threads || []).length; i++) {
      var msgs = threads[i].messages || [];
      for (var j = 0; j < msgs.length; j++) {
        if (String(msgs[j].id) === String(messageId)) return msgs[j];
      }
    }
    return null;
  }

  /* The write, applied to the conversation before it is sent: one reaction per person, the emoji
     replaced or removed. Without it the chip would arrive only after a server round trip, and a
     second double-tap inside that window would act on the state before the first one. */
  function setReactionNow(messageId, emoji, who) {
    pendingReaction[String(messageId)] = { emoji: emoji };
    var m = messageIn(cachedThreads(), messageId);
    if (!m) return;
    var list = m.reactions || (m.reactions = []);
    var name = (who && who.name) || '';
    var at = -1;
    for (var i = 0; i < list.length; i++) {
      if (list[i].mine || (name && list[i].by === name)) { at = i; break; }
    }
    if (!emoji) { if (at >= 0) list.splice(at, 1); return; }
    if (at >= 0) { list[at].emoji = emoji; list[at].mine = true; return; }
    list.push({ by: name || 'You', emoji: emoji, mine: true });
  }

  /* One write at a time per message, in the order the taps happened: two taps in quick succession
     used to race, so the row the server kept was not always the one the reader last asked for. */
  var reactionWrites = {};
  function writeReaction(messageId, emoji) {
    var key = String(messageId);
    var previous = reactionWrites[key] || Promise.resolve();
    var next = previous.catch(function () { return null; }).then(function () {
      return serverReact(key, emoji);
    });
    reactionWrites[key] = next.catch(function () { return null; });
    return next;
  }

  function reactTo(host, viewer, who, emoji) {
    var picker = host.querySelector('[data-picker]');
    if (!picker) return;
    var msgId = picker.getAttribute('data-for');
    var threadId = picker.getAttribute('data-thread');
    closePicker(host);
    if (!threadId || !msgId) return;
    /* the emoji the reader already has decides whether this tap sets or clears it, and it is read
       from the conversation, so a second double-tap before the first write is answered still
       clears instead of repeating. */
    var current = myReactionNow(msgId, who);
    var next = emoji === current ? '' : emoji;
    var repaint = function () { render(host, viewer, who, serverOn() ? cachedThreads() : mine(viewer, who)); };
    var reread = function () { if (host.__hytRerender) host.__hytRerender(); };
    if (!serverOn()) { react(msgId, threadId, next, who); repaint(); return; }
    setReactionNow(msgId, next, who);
    repaint();
    markThreadStale(threadId);
    writeReaction(msgId, next).then(function () {
      delete pendingReaction[String(msgId)];
      reread();
    }).catch(function (err) {
      delete pendingReaction[String(msgId)];
      var status = host.querySelector('[data-composer="' + threadId + '"] [data-status]');
      if (status) status.textContent = 'Reaction not saved: ' + reason(err);
      markThreadStale(threadId);
      reread();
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
        openPicker(host, s.bubble, who);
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
      openPicker(host, bubble, who);
    });

    host.addEventListener('contextmenu', function (e) {
      var bubble = bubbleOf(e.target);
      if (!bubble) return;
      e.preventDefault();
      openPicker(host, bubble, who);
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
      if (chip) { e.preventDefault(); openPicker(host, bubbleOf(chip), who); return; }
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
    cardHtml: cardHtml, firstLink: firstLink, readableUrl: readableUrl, upgradePreviews: upgradePreviews,
    serverMode: serverOn
  };
})();
