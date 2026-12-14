/* Admin permission scopes — browser-local RBAC for the demo.
   Sections, rail items and message routing all read from here. */
(function () {
  'use strict';

  const PERMS = [
    { key: 'approve_posts',     label: 'Approve posts' },
    { key: 'moderate_reports',  label: 'Moderate reports' },
    { key: 'answer_support',    label: 'Answer support' },
    { key: 'manage_users',      label: 'Manage users' },
    { key: 'manage_catalogue',  label: 'Manage catalog' },
    { key: 'view_numbers',      label: 'View numbers' },
    { key: 'manage_settings',   label: 'Manage settings' }
  ];
  const ALL = PERMS.map(p => p.key);
  const LABEL = PERMS.reduce((m, p) => (m[p.key] = p.label, m), {});

  const SECTION_PERM = {
    overview: 'view_numbers',
    numbers: 'view_numbers',
    /* The chart board draws the same figures the overview does, from the same read, so it needs
       the same permission. It was absent from this map, and an absent section is allowed by
       canSection(), so a sub-admin without view_numbers was offered a Charts destination in the
       dock that could only refuse them - a destination that exists to say no. */
    charts: 'view_numbers',
    users: 'manage_users',
    provision: 'manage_users',
    employees: 'manage_users',
    catalog: 'manage_catalogue',
    pipeline: 'manage_catalogue',
    courses: 'manage_catalogue',
    providers: 'manage_catalogue',
    posts: 'approve_posts',
    approvals: 'approve_posts',
    reports: 'moderate_reports',
    messages: 'answer_support',
    settings: 'manage_settings'
  };

  const ACCOUNTS_KEY = 'hyt_admin_accounts_v1';
  const SESSION_KEY = 'hyt_admin_session_v1';

  function seed() {
    const stored = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || 'null');
    /* One address is one person. This list used to hold admin@huntyourtrack.local twice - as
       "Omar Haddad" and as "Platform admin" - so the People table drew one login as two humans and
       the attention rail named both as the recipients of a queue. "Platform admin" was a role name
       in a person's slot, and the table already shows two admins who differ (Omar holds four
       permissions, Nour one), which was the only thing the extra row demonstrated. A browser that
       already stored the three keeps them until they are pruned here. */
    const base = [
      { id: 'adm-demo',    name: 'Omar Haddad', email: 'youssef.kamal@example.com', perms: ALL.slice(), demo: true },
      { id: 'adm-support', name: 'Nour Hassan', email: 'nour.hassan@example.com',  perms: ['answer_support'], demo: true }
    ];
    if (Array.isArray(stored) && stored.length) {
      const kept = stored.filter(function (a) { return !(a && a.id === 'adm-dean'); });
      if (kept.length !== stored.length) {
        const out = kept.length ? kept : base;
        localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(out));
        return out;
      }
      return stored;
    }
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(base));
    return base;
  }

  function accounts() { return seed(); }
  function save(list) { localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list)); }

  function currentId() { return localStorage.getItem(SESSION_KEY) || ''; }
  function setCurrent(id) {
    localStorage.setItem(SESSION_KEY, id);
    window.location.reload();
  }

  /* The account the server signed in, when this page has a session. The sign-in page writes
     it, and it is what the console has to obey. */
  function sessionUser() {
    const keys = ['hyt_session_user', 'hyt_mock_user'];
    for (const store of [window.sessionStorage, window.localStorage]) {
      for (const key of keys) {
        try {
          const raw = store.getItem(key);
          if (!raw) continue;
          const u = JSON.parse(raw);
          if (u && u.email) return u;
        } catch (e) { /* a broken entry is not a session */ }
      }
    }
    return null;
  }

  function signedIn() { return !!sessionUser(); }

  /* Scopes belong to the account that is signed in. A seat picked in this browser counts only
     when there is no session at all (the static preview). With a session, an account nobody
     granted a scope to holds none: falling back to the first demo seat is what made a
     provisioned admin with two scopes read "Full access — all 7 scopes". */
  function current() {
    const list = accounts();
    /* The session decides who is signed in. A seat picked in this browser is a preview for a build
       with no session, and it used to win even when a server session existed: the Settings card
       then printed "Omar Haddad" beside youssef.kamal@example.com while the top bar of the same
       screen printed Youssef Kamal. Two places on one screen naming two people as signed in is the
       worst thing a permissions screen can do, so the session is read first and the preview seat
       only answers when there is no session at all. */
    const me = sessionUser();
    if (me && me.email) {
      const email = String(me.email).toLowerCase();
      /* A demo seat can carry the same address as a real account - the shipped preview list has
         one with youssef.kamal@example.com on it - and matching by address alone returned that
         seat, with its own name and its own full scope list. The session's record wins; a
         stored seat is only consulted when it is not a preview seat. */
      const byEmail = list.find(a => String(a.email).toLowerCase() === email && !a.demo);
      if (byEmail) return byEmail;
      return {
        id: 'srv-' + email,
        name: me.name || me.email,
        email: email,
        perms: Array.isArray(me.scopes) ? me.scopes.slice() : [],
        server: true
      };
    }
    const picked = currentId();
    if (picked) {
      const byId = list.find(a => a.id === picked);
      if (byId) return byId;
    }
    if (false) {
      const email = String(me.email).toLowerCase();
      const byEmail = list.find(a => String(a.email).toLowerCase() === email);
      if (byEmail) return byEmail;
      return {
        id: 'srv-' + email,
        name: me.name || me.email,
        email: email,
        perms: Array.isArray(me.scopes) ? me.scopes.slice() : [],
        server: true
      };
    }
    return list[0];
  }
  function permsOf(acct) { return (acct && Array.isArray(acct.perms)) ? acct.perms : []; }
  function can(perm) { return permsOf(current()).indexOf(perm) !== -1; }
  function canSection(section) {
    if (section === '__denied') return true;
    const need = SECTION_PERM[section];
    if (!need) return true;
    return can(need);
  }
  function adminsWith(perm) { return accounts().filter(a => permsOf(a).indexOf(perm) !== -1); }
  /* Who a queue is routed to, and on what evidence. On a page served by the API the recipients are
     accounts on the server, and this list knows nothing about them: naming a demo seat there would
     be a claim with no source, so the card says the true thing instead of a name. On the browser
     build the recipients are this browser's demo seats, and it names them and says so. */
  function servedByApi() {
    return !!(window.HYT_API_CONFIG && window.HYT_API_CONFIG.useServer);
  }
  function recipientsLabel(perm) {
    if (servedByApi()) return 'the admins who hold this permission on the server';
    const holders = adminsWith(perm);
    const seen = {};
    const names = [];
    holders.forEach(function (a) {
      const key = String((a && a.email) || (a && a.id) || '').toLowerCase();
      if (key && seen[key]) return;
      if (key) seen[key] = 1;
      if (a && a.name) names.push(a.name);
    });
    if (!names.length) return 'no admin holds this permission';
    return names.join(', ');
  }
  function recipientsSource() {
    return servedByApi() ? 'the server' : 'this browser\u2019s demo seats';
  }

  function chips(perms, opts) {
    const o = opts || {};
    const list = perms && perms.length ? perms : [];
    if (!list.length) return '<span class="hyt-perm-chip is-empty">No permissions</span>';
    const shown = o.max ? list.slice(0, o.max) : list;
    const rest = o.max && list.length > o.max ? `<span class="hyt-perm-chip is-more">+${list.length - o.max}</span>` : '';
    return shown.map(k => `<span class="hyt-perm-chip">${LABEL[k] || k}</span>`).join('') + rest;
  }

  function accountForEmail(email) {
    return accounts().find(a => String(a.email).toLowerCase() === String(email).toLowerCase()) || null;
  }

  function setPerms(id, perms) {
    const list = accounts();
    const acct = list.find(a => a.id === id);
    if (!acct) return;
    acct.perms = perms.filter(k => ALL.indexOf(k) !== -1);
    save(list);
  }

  function accountForNew(email, name) {
    const list = accounts();
    const id = 'adm-' + String(email).toLowerCase().replace(/[^a-z0-9]+/g, '-');
    if (!list.some(a => a.id === id)) {
      list.push({ id: id, name: name, email: email, perms: [] });
      save(list);
    }
    return id;
  }

  /* ---------- denied state ---------- */
  function ensureDeniedSection() {
    let sec = document.querySelector('.hyt-ws-section[data-ws-section="__denied"]');
    if (sec) return sec;
    const main = document.querySelector('.hyt-ws-main') || document.body;
    sec = document.createElement('section');
    sec.className = 'hyt-ws-section';
    sec.setAttribute('data-ws-section', '__denied');
    sec.innerHTML = `
      <div class="hyt-perm-denied">
        <div class="hyt-perm-denied-icon">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
        </div>
        <h2>You do not have access to this section</h2>
        <p id="hyt-perm-denied-copy">This section needs a permission your admin account does not hold.</p>
        <p class="hyt-perm-denied-who" id="hyt-perm-denied-who"></p>
        <div class="hyt-perm-denied-switch" id="hyt-perm-denied-switch-wrap" hidden>
          <label for="hyt-perm-denied-switch">Demo: continue as</label>
          <select id="hyt-perm-denied-switch" class="form-control" onchange="HYT_PERMS.setCurrent(this.value)"></select>
        </div>
      </div>`;
    main.appendChild(sec);
    return sec;
  }

  function showDenied(section) {
    ensureDeniedSection();
    const need = SECTION_PERM[section];
    const copy = document.getElementById('hyt-perm-denied-copy');
    const who = document.getElementById('hyt-perm-denied-who');
    const me = current();
    if (copy) {
      copy.textContent = need
        ? `“${SECTION_PERM[section] ? LABEL[need] : 'This section'}” is required and your account does not hold it.`
        : 'This section needs a permission your admin account does not hold.';
    }
    if (who) {
      /* A scope the console has no label for used to join as an empty string, so an account
         holding three unknown scopes read "permissions: , ," - punctuation standing where words
         should be. Each entry now names itself even without a label, and no entry reads "none". */
      const held = permsOf(me).map((k) => LABEL[k] || (window.HYT_LABELS ? window.HYT_LABELS.text(k) : '')).filter(Boolean);
      who.textContent = `Signed in as ${me.name} · ${me.email} — permissions: ${held.length ? held.join(', ') : 'none'}`;
    }
    /* The seat switcher is a preview affordance. With a session, changing seat in the browser
       would hand out scopes the server never granted, so it is not offered at all. */
    const wrap = document.getElementById('hyt-perm-denied-switch-wrap');
    const sw = document.getElementById('hyt-perm-denied-switch');
    if (wrap) wrap.hidden = signedIn();
    if (sw) {
      sw.innerHTML = accounts().map(a => `<option value="${a.id}" ${a.id === me.id ? 'selected' : ''}>${a.name} — ${permsOf(a).length} permission${permsOf(a).length === 1 ? '' : 's'}</option>`).join('');
    }
    if (typeof window.__hytSelectRaw === 'function') {
      window.__hytSelectRaw('__denied', { updateHash: false });
    }
  }

  /* ---------- editor dialog ---------- */
  /* The editor is a dialog on the body with two buttons in it and no other way out: Escape did
     nothing, a press on the backdrop did nothing, and focus stayed on the table behind it. This
     holds the listener for the dialog that is open, so closing it always takes the listener too. */
  var _editorEsc = null;
  /* Back to the control the editor was opened from. It came from a row menu that closes on the
     press, so when that button is no longer on screen the row's own kebab is the way back. */
  function returnFocusTo(opener, email) {
    if (opener && document.contains(opener) && opener.getBoundingClientRect().height > 0) {
      try { opener.focus(); return; } catch (e) { /* fall through to the row */ }
    }
    const rows = document.querySelectorAll('#admin-users-tbody tr');
    for (let i = 0; i < rows.length; i++) {
      const shown = rows[i].querySelector('.user-email');
      if (!shown || shown.textContent.trim() !== email) continue;
      const btn = rows[i].querySelector('.hyt-kebab-btn');
      if (btn) { try { btn.focus(); } catch (e) { /* the row is not focusable: nothing to return to */ } }
      return;
    }
  }
  function openEditor(id) {
    const acct = accounts().find(a => a.id === id);
    if (!acct) return;
    closeEditor();
    const opener = document.activeElement;
    const wrap = document.createElement('div');
    wrap.className = 'hyt-perm-modal';
    wrap.id = 'hyt-perm-modal';
    wrap.innerHTML = `
      <div class="hyt-perm-modal-card" role="dialog" aria-modal="true" aria-label="Edit admin permissions">
        <h3>Permissions — ${acct.name}</h3>
        <p class="hyt-perm-modal-sub">${acct.email}</p>
        <div class="hyt-perm-modal-list">
          ${PERMS.map(p => `
            <label class="hyt-perm-option">
              <input type="checkbox" value="${p.key}" ${permsOf(acct).indexOf(p.key) !== -1 ? 'checked' : ''}>
              <span>${p.label}</span>
            </label>`).join('')}
        </div>
        <div class="hyt-perm-modal-actions">
          <button type="button" class="btn btn-secondary btn-sm" onclick="HYT_PERMS.closeEditor()">Cancel</button>
          <button type="button" class="btn btn-primary btn-sm" onclick="HYT_PERMS.saveEditor('${acct.id}')">Save permissions</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    /* Focus moves into the dialog, so Tab reaches the checkboxes instead of continuing down the
       table behind it. The card takes focus itself because nothing in it is a text field. */
    const card = wrap.querySelector('.hyt-perm-modal-card');
    if (card) {
      card.setAttribute('tabindex', '-1');
      try { card.focus(); } catch (e) { /* no focus: the buttons are still reachable by Tab */ }
    }
    _editorEsc = function (event) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      closeEditor();
    };
    document.addEventListener('keydown', _editorEsc);
    /* A press on the backdrop, not on the card, is a dismissal - the same rule the apply dialog
       uses. `mousedown` so a drag that ends outside the card does not close it. */
    wrap.addEventListener('mousedown', function (event) {
      if (event.target === wrap) closeEditor();
    });
    wrap._opener = opener;
    wrap._email = acct.email;
  }
  function closeEditor() {
    const el = document.getElementById('hyt-perm-modal');
    if (_editorEsc) {
      document.removeEventListener('keydown', _editorEsc);
      _editorEsc = null;
    }
    if (!el) return;
    const opener = el._opener;
    const email = el._email;
    el.remove();
    returnFocusTo(opener, email);
  }
  function saveEditor(id) {
    const root = document.getElementById('hyt-perm-modal');
    if (!root) return;
    const picked = Array.from(root.querySelectorAll('input[type="checkbox"]:checked')).map(i => i.value);
    setPerms(id, picked);
    closeEditor();
    if (typeof window.renderAdminUsersTable === 'function') window.renderAdminUsersTable();
    if (typeof window.refreshAdminKpis === 'function') window.refreshAdminKpis();
    /* The account's record here is a cache. When the page can reach a server, the scopes go
       there too and the answer decides what the account actually holds. */
    const acct = accounts().find(a => a.id === id);
    if (acct && typeof window.HYT_ADMIN_SAVE_SCOPES === 'function') {
      window.HYT_ADMIN_SAVE_SCOPES(acct.email, picked);
    }
  }

  /* ---------- signed-in card in Settings ---------- */
  function renderSessionCard() {
    const root = document.getElementById('admin-session-card');
    if (!root) return;
    /* The heading follows the same rule the card does. With a session it is the signed-in admin;
       with none it is the preview seats, because "Signed-in admin" over a switcher of seats that are
       not signed in is a heading contradicting its own panel. */
    const heading = document.getElementById('admin-session-heading');
    if (heading) heading.textContent = signedIn() ? 'Signed-in admin' : 'Preview seats';
    const me = current();
    const list = accounts();
    root.innerHTML = `
      <div class="hyt-perm-session">
        <div class="hyt-perm-session-who">
          <strong>${me.name}</strong>
          <span class="hyt-perm-session-email">${me.email}</span>
        </div>
        ${permsOf(me).length === ALL.length
            ? `<div class="hyt-perm-full" title="Sections, rail items and message routing follow the signed-in account's permission scopes.">Full access — all ${ALL.length} scopes</div>`
            : `<div class="hyt-perm-chips">${chips(permsOf(me))}</div>`}
      </div>
      ${signedIn()
        ? `<p class="text-muted" style="margin:.55rem 0 0;font-size:.82rem;">These are the scopes the server holds for <strong>${me.email}</strong>. Another administrator's are theirs; sign in as that account to see or change them.</p>`
        : `<label class="hyt-perm-session-label" for="hyt-admin-switch">Signed in as</label>
      <select id="hyt-admin-switch" class="form-control" onchange="HYT_PERMS.setCurrent(this.value)">
        ${list.map(a => `<option value="${a.id}" ${a.id === me.id ? 'selected' : ''}>${a.name} — ${permsOf(a).length} permission${permsOf(a).length === 1 ? '' : 's'}</option>`).join('')}
      </select>
      <p class="text-muted" style="margin:.55rem 0 0;font-size:.82rem;">No account is signed in, so these are the preview seats kept in this browser. Switching reloads the dashboard as that seat: the rail hides what it cannot open and direct links to those sections show the no-access state.</p>`}`;
  }
  /* ---------- the rail only shows what this account can open ---------- */
  function pruneRail() {
    const dock = document.getElementById('hyt-side-dock');
    if (!dock) return;
    dock.querySelectorAll('.hyt-dock-btn').forEach((b) => {
      const id = b.getAttribute('data-section');
      if (id && !canSection(id)) b.remove();
    });
  }
  function watchRail() {
    pruneRail();
    const dock = document.getElementById('hyt-side-dock');
    if (!dock || dock.__hytPermWatch) return;
    dock.__hytPermWatch = true;
    const obs = new MutationObserver(() => pruneRail());
    obs.observe(dock, { childList: true });
  }

  function syncTopbarName() {
    const el = document.getElementById('hyt-ws-user-name');
    if (!el) return;
    const me = current();
    if (me && me.name) el.textContent = me.name;
    const av = document.getElementById('hyt-ws-avatar-box');
    if (av && me && me.name) av.textContent = me.name.charAt(0).toUpperCase();
    /* The console's chip follows the same rule as the workspace and public ones: a seeded seat
       says so, a real administrator does not. */
    if (window.HYT_DEMO_MARK) {
      window.HYT_DEMO_MARK.mark(window.HYT_DEMO_MARK.isDemo(me) || (!me && window.HYT_DEMO_MARK.preview()));
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => { renderSessionCard(); watchRail(); syncTopbarName(); }, 60);
    window.addEventListener('hashchange', () => setTimeout(watchRail, 30));
  });

  window.HYT_PERMS = {
    renderSessionCard, pruneRail, watchRail,
    PERMS, ALL, LABEL, SECTION_PERM,
    accounts, current, currentId, setCurrent, permsOf,
    can, canSection, adminsWith, recipientsLabel, recipientsSource,
    chips, accountForEmail, accountForNew, setPerms,
    showDenied, openEditor, closeEditor, saveEditor, ensureDeniedSection
  };
})();
