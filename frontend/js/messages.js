/* HuntYourTrack · messages
   One thread model for the three workspaces:
     student  → messages the platform admin
     employer → messages the platform admin
     provider → messages route to the platform admin as well
   Threads live in localStorage next to the roadmap and the approvals queue, so a thread
   written in one workspace is the same thread the admin reads in another.
   Nothing is seeded: the lists start empty and fill the moment someone writes. */
(function () {
  'use strict';
  var KEY = 'hyt_threads_v1';
  var ROLES = { student: 'Student', employer: 'Employer', provider: 'Provider', admin: 'Admin' };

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
  function mine(viewer, who) {
    return all().filter(function (t) {
      if (viewer === 'admin') return true;
      var email = String(who.email || '').toLowerCase();
      if (email && String(t.email || '').toLowerCase() === email) return true;
      var org = String(who.org || '').toLowerCase();
      return !!(org && String(t.org || '').toLowerCase() === org);
    });
  }
  function create(p) {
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
  function unreadForAdmin() { return all().filter(function (t) { return !t.readByAdmin; }).length; }
  function unreadFor(viewer, who) {
    return mine(viewer, who).filter(function (t) { return viewer === 'admin' ? !t.readByAdmin : !t.readByUser; }).length;
  }
  function markRead(threadId, viewer) {
    var list = all();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id !== threadId) continue;
      if (viewer === 'admin') list[i].readByAdmin = true; else list[i].readByUser = true;
      save(list); return;
    }
  }

  /* One renderer for all three workspaces. */
  function mount(host, opts) {
    if (!host) return;
    var viewer = opts.viewer || 'student';
    var who = { name: opts.name || '', email: opts.email || '', org: opts.org || '' };
    var threads = mine(viewer, who);
    var compose = viewer === 'admin' ? '' : `
      <form class="hyt-msg-compose" data-compose>
        <div class="hyt-msg-compose-head">
          <strong>${viewer === 'student' ? 'Message the HuntYourTrack team' : 'Message the platform admin'}</strong>
          <span class="text-muted">Replies come back to this thread in your workspace.</span>
        </div>
        <input type="text" data-subject placeholder="Subject" aria-label="Subject" />
        <textarea data-body rows="3" placeholder="Write your message..." aria-label="Message" required></textarea>
        <div class="hyt-msg-compose-actions">
          <button type="submit" class="btn btn-primary btn-sm">Send message</button>
          <span class="text-muted" data-status style="font-size:.82rem;"></span>
        </div>
      </form>`;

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
              <button type="button" class="btn btn-secondary btn-sm" onclick="window.HYT_WORKSPACE.select('users')">Accounts</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="window.HYT_WORKSPACE.select('approvals')">Post approvals</button>
            </div>` : ''}
        </div>`;
      wire(host, viewer, who);
      return;
    }

    host.innerHTML = compose + threads.map(function (t) {
      var last = t.messages[t.messages.length - 1] || {};
      var unread = viewer === 'admin' ? !t.readByAdmin : !t.readByUser;
      return `
        <article class="hyt-msg-thread${unread ? ' is-unread' : ''}" data-thread="${t.id}">
          <header class="hyt-msg-thread-head">
            <div>
              <strong>${esc(t.subject)}</strong>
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
          </form>
        </article>`;
    }).join('');
    wire(host, viewer, who);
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
        create({
          role: viewer, name: who.name, email: who.email, org: who.org,
          subject: subject.value, body: body.value
        });
        if (status) status.textContent = 'Sent to the platform admin.';
        if (host.__hytRerender) host.__hytRerender(); else location.reload();
      });
    }
    Array.prototype.forEach.call(host.querySelectorAll('[data-reply]'), function (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var input = form.querySelector('input');
        var text = (input.value || '').trim();
        if (!text) return;
        reply(form.getAttribute('data-reply'), {
          from: viewer === 'admin' ? 'admin' : 'user',
          name: viewer === 'admin' ? 'HuntYourTrack Admin' : (who.name || 'Account'),
          text: text
        });
        if (host.__hytRerender) host.__hytRerender(); else location.reload();
      });
    });
  }

  window.HYT_MESSAGES = {
    KEY: KEY, all: all, mine: mine, create: create, reply: reply, startWith: startWith, mount: mount,
    unreadFor: unreadFor, unreadForAdmin: unreadForAdmin, markRead: markRead, when: when, roles: ROLES
  };
})();
