/* HuntYourTrack · one person, opened from a search result
   ---------------------------------------------------------------------------
   Searching for somebody used to be the end of the road: the result card carried a name and no
   way to go anywhere with it. There was no route that reads one account, no page that draws one,
   and no control that starts a conversation - so "find a classmate and send them a course" was
   three missing things, not a broken one.

   This module draws the page that closes that gap, and it does three jobs in this order:

     1. read the person from GET /people/:id - the fields the search answered with, from the same
        query, with the same two exclusions, plus the two the person wrote about themselves (their
        bio and their country). Nothing here asks the server for an email, and the page cannot draw
        one: the route never sends one.

     2. draw what they chose to publish, when they published anything. That is their own profile
        snapshot (js/profile-share.js is the codec), which is already public at profile.html?p=...
        - so this page connects the account to the profile they switched on, and adds nothing to
        it. An account with no published profile gets no second card at all: the card above is who
        they are, and one sentence in it says nothing is published yet.

     3. start the conversation. The Message button opens the thread that already exists between
        the two accounts (POST /threads answers the existing one rather than making a second), and
        the panel below is the site's one message surface - the same one the student dashboard
        mounts - so what is said here is what they find there.

   Sending a course or a roadmap into that conversation is a message with a link in it, because
   that is what the thread stores today: messages.body. A richer share (a card the receiver can
   open without leaving the chat, an item attached to the thread) needs a column of its own and a
   renderer for it, and that is a bigger change than this page is.

   The page is honest about its states: not signed in, no such person, a server that did not
   answer, and a person with nothing published are four different sentences, because they are
   four different facts.

   A reader with NO account is the state this page exists for: the address a student sends to a
   company is opened by somebody who is not signed in here. That reader gets the profile the person
   switched on, from GET /people/:id/public, which answers with the published snapshot and nothing
   else - the same body GET /profiles/:id answers - and only while a publication is live. The
   Message button becomes the control that signs them in and comes back to this page, because a
   conversation belongs to an account and a button that failed at the first send would be a worse
   answer than a door.
   =========================================================================== */
(function () {
  'use strict';

  var SHARE = window.HYT_PROFILE_SHARE;

  function esc(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function node(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function host(id) { return document.getElementById(id); }

  function setHead(title, lede) {
    var t = host('person-title');
    var l = host('person-lede');
    if (t) t.textContent = title;
    if (l) l.textContent = lede;
  }

  /* The id in the address. A person's page is addressed by the account uuid a search result
     carries, so a link can be sent to somebody and opens the same person for them. */
  function personId() {
    try { return String(new URLSearchParams(window.location.search).get('id') || '').trim(); }
    catch (err) { return ''; }
  }

  function session() {
    try { return (window.HYT_API && window.HYT_API.getSession && window.HYT_API.getSession()) || null; }
    catch (err) { return null; }
  }

  function signedIn() {
    try { return !!(window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token')); }
    catch (err) { return false; }
  }

  function send(method, path, body) {
    if (!window.HYT_SERVER || typeof window.HYT_SERVER.request !== 'function') {
      var off = new Error('This page is not available here.');
      off.status = 501;
      throw off;
    }
    return window.HYT_SERVER.request(method, path, body);
  }

  /* An address that survives being pasted into a chat: relative to this page, absolute in the
     message. */
  function absolute(href) {
    try { return new URL(href, window.location.href).href; }
    catch (err) { return href; }
  }

  function detailsHref(externalId) {
    return 'details.html?type=course&id=' + encodeURIComponent(String(externalId || ''));
  }

  function profileHref(linkId) {
    return 'profile.html?p=' + encodeURIComponent(String(linkId || ''));
  }

  /* The avatar and the one-line description come from the catalogue store, which owns the people
     card: the same initials, the same photo rules, the same words. A second copy here would drift
     the moment one of them changed. */
  function personAvatar(person) {
    if (window.HYT_PEOPLE && typeof window.HYT_PEOPLE.avatar === 'function') return window.HYT_PEOPLE.avatar(person);
    return '<span class="hyt-person-avatar">' + esc(String(person.name || '?').charAt(0)) + '</span>';
  }

  function personLine(person) {
    if (window.HYT_PEOPLE && typeof window.HYT_PEOPLE.line === 'function') return window.HYT_PEOPLE.line(person);
    return String(person.role || 'student');
  }

  /* The account's own words, under its name. The line above is the directory row a search result
     carries; these are the fields the account filled in for its profile, and they are what the
     reader came for. Nothing is invented for an account that filled in nothing. */
  function aboutLines(person) {
    var out = [];
    if (person.bio) out.push(node('p', 'person-bio', person.bio));
    var where = String(person.country || '').trim();
    if (where) out.push(node('p', 'person-facts', 'Based in ' + where));
    return out;
  }

  /* ── the person ─────────────────────────────────────────────────────────── */

  function identityCard(person, me, published, visitor) {
    var card = node('section', 'panel person-card');
    var row = node('div', 'person-id');
    row.innerHTML = personAvatar(person);
    var text = node('div', 'person-id-text');
    /* The card's name IS the page's heading. The section head above it used to print the same
       name in the same words, so the first screen of a new page said one fact twice; the head is
       hidden once a person has been read, and this is the h1 that replaces it. */
    var name = node('h1', 'person-name', person.name || 'Account');
    /* A visitor reads where they study, not which kind of account they hold: the role is a column
       of the account, and the only facts a stranger is given here are the ones the published
       profile prints. */
    var line = node('p', 'person-line', visitor ? metaWords(person) : personLine(person));
    var mine = !!(me && me.id && String(me.id) === String(person.id));
    text.appendChild(name);
    text.appendChild(line);
    aboutLines(person).forEach(function (el) { text.appendChild(el); });
    /* Why there is nothing under this card, said once, in the card, for the reader who came here
       from a search result: an account that has not switched its profile on has no list of courses
       or roadmap to show, and a page that is silent about that reads like a page that broke. It is
       not shown on your own page, which already offers the control that publishes one. */
    if (!mine && !published) {
      text.appendChild(node('p', 'person-note', 'This account has not published a profile yet.'));
    }
    row.appendChild(text);

    var actions = node('div', 'person-actions');
    /* How many accounts follow this person.
     *
     * The number comes from the account's own rows (GET /people/:id, both layers), because this page
     * cannot count follows it cannot see: the overview's count is the follows the reader MAKES, which
     * is a different fact and was the only number on the site before this line. Drawn only when it is
     * above zero - the employer page's follower line keeps the same silence rather than printing "0
     * followers" over a person nobody has followed yet, and a zero here would read as a verdict on
     * the person rather than as a fact about the page. */
    var followerCount = Number(person.followers);
    if (isFinite(followerCount) && followerCount > 0) {
      actions.appendChild(node('span', 'person-note person-followers',
        followerCount === 1 ? '1 follower' : followerCount + ' followers'));
    }
    if (visitor) {
      /* No account, so no conversation yet: the door to one, which comes back here afterwards. */
      var signIn = node('a', 'btn btn-primary person-message', 'Sign in to message');
      signIn.href = 'auth.html?next=' + encodeURIComponent('person.html?id=' + (person.id || ''));
      actions.appendChild(signIn);
    } else if (mine) {
      /* Your own page is not somebody to message. It says so, and points at the page that holds
         your own profile controls. */
      actions.appendChild(node('span', 'person-note', 'This is your page.'));
      var own = node('a', 'btn btn-secondary', 'Your profile');
      own.href = 'profile.html';
      actions.appendChild(own);
    } else {
      var follows = window.HYT_FOLLOWS;
      if (follows && person.id) {
        var following = follows.isFollowing(person.id, 'person');
        var follow = node('button', 'btn btn-secondary hyt-follow-btn', following ? 'Following ✓' : '+ Follow');
        follow.type = 'button';
        follow.setAttribute('data-follow-target', person.id);
        follow.setAttribute('data-follow-type', 'person');
        follow.classList.toggle('is-following', following);
        follow.addEventListener('click', function () { follows.toggle(person.id, 'person', follow, person.name); });
        actions.appendChild(follow);
      }
      /* What this conversation is, decided by the two roles rather than by the page.
       *
       * The button used to write category 'student_peer' whatever the reader's role, so an employer
       * or an admin messaging somebody was filed as a student-to-student conversation and drawn as
       * one in the panel - a row that said something the conversation was not. The category is the
       * pair: the four roles that have a legitimate conversation between them are listed here, and
       * a pair with none gets no button rather than a button that files a lie. */
      var category = chatCategory(viewerRole(), String(person.role || 'student').toLowerCase());
      if (category) {
        var message = node('button', 'btn btn-primary person-message', 'Message');
        message.type = 'button';
        message.setAttribute('data-person-message', person.id || '');
        message.addEventListener('click', function () { openChat(person, message, category); });
        actions.appendChild(message);
      } else {
        actions.appendChild(node('span', 'person-note', 'Messages are not available between these two account types.'));
      }
    }
    /* The action lives in the same row as the name, at its right edge: a button under the name
       reads as a second heading, and on a phone the row stacks and the button goes full width. */
    row.appendChild(actions);
    card.appendChild(row);
    return card;
  }

  function count(n, one, many) {
    return n + ' ' + (n === 1 ? one : many);
  }

  /* What stands behind a row, in the row's own words. The same three labels the profile page
     prints (js/student-profile.js, evidenceOf): a reader who opens the published profile and then
     this page must not meet two vocabularies for the same fact. */
  function evidenceOf(item) {
    var kind = String((item && item.evidence) || '');
    if (kind === 'file') return { tone: 'file', label: 'Certificate on file', says: 'A file is kept with the account. Only the owner and a reader of their published link can open it.' };
    if (kind === 'link') return { tone: 'link', label: 'Issuer link', says: 'The student added the issuer\u2019s own page. It is a link, not a check.' };
    if (kind === 'none') return { tone: 'none', label: 'Your word only', says: 'Nothing is attached, so this is what they say.' };
    return null;
  }

  function rows(list, emptyText) {
    var wrap = node('ul', 'person-list');
    if (!list || !list.length) {
      wrap.appendChild(node('li', 'person-empty', emptyText));
      return wrap;
    }
    list.forEach(function (item) {
      var li = node('li', 'person-row');
      var title = String(item.title || '');
      var url = String(item.url || '');
      if (url && SHARE && SHARE.safeUrl(url) === url) {
        var a = node('a', 'person-row-title', title || url);
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        li.appendChild(a);
      } else {
        li.appendChild(node('span', 'person-row-title', title));
      }
      var from = [item.from, item.year].filter(Boolean).join(' · ');
      if (from) li.appendChild(node('span', 'person-row-from', from));
      /* What stands behind the row, and the file itself when one is kept: the reason a company
         opens this page instead of believing a list. A row from a link made before the evidence
         state travelled carries none, and then this says nothing rather than guessing. */
      var proof = evidenceOf(item);
      var file = String(item.file || '');
      if (proof || file) {
        var foot = node('div', 'person-proof');
        if (proof) {
          var chip = node('span', 'person-proof-chip person-proof-chip--' + proof.tone, proof.label);
          chip.title = proof.says;
          foot.appendChild(chip);
        }
        if (file && SHARE && typeof SHARE.mediaSrc === 'function') {
          var open = node('a', 'person-proof-link', 'Open the file');
          open.href = SHARE.mediaSrc(file);
          open.target = '_blank';
          open.rel = 'noopener noreferrer';
          foot.appendChild(open);
        }
        li.appendChild(foot);
      }
      wrap.appendChild(li);
    });
    return wrap;
  }

  /* What the person published, or nothing at all.
   *
   * An account that has published nothing gets no card here: it used to get one that said
   * "Nothing published yet", which is a heading over an empty box on a page a reader opened to see a
   * person. The card above already says who they are and, in one sentence, that nothing is
   * published yet. A payload this build cannot read is the same case: nothing to draw, so nothing
   * drawn. */
  /* The skills block, or nothing when this build cannot draw one.
   *
   * `out` is the answer the page already has: the public snapshot's read carries `skills`, and so
   * does the signed-in one. The rows are the same in both, read through the visibility column, so
   * this page never assembles a picture of somebody's skills from a second source. */
  function skillsOf(out, me) {
    if (!window.HYT_ROADMAP_SKILLS_VIEW) return null;
    var rows = out && Array.isArray(out.skills) ? out.skills : [];
    if (!rows.length && me) return null;
    return window.HYT_ROADMAP_SKILLS_VIEW.block(rows, { owner: false });
  }

  function publishedCard(published, person) {
    var decoded = SHARE && published && published.payload ? SHARE.decode(published.payload) : null;
    if (!decoded || !decoded.ok || !decoded.profile) return null;
    var card = node('section', 'panel person-card');
    var profile = decoded.profile;
    card.appendChild(node('h2', 'person-section-title', 'What ' + (person.name || 'they') + ' chose to publish'));

    var facts = node('p', 'person-facts');
    var bits = [];
    if (profile.track) bits.push(profile.track);
    if (profile.steps) bits.push(profile.steps + ' steps in the roadmap' + (profile.done ? ' · ' + profile.done + ' done' : ''));
    if (profile.courses.length) bits.push(count(profile.courses.length, 'course', 'courses'));
    if (profile.achievements.length) bits.push(count(profile.achievements.length, 'achievement', 'achievements'));
    if (profile.certificates.length) bits.push(count(profile.certificates.length, 'certificate', 'certificates'));
    facts.textContent = bits.length ? bits.join(' · ') : 'A profile, with no list in it yet.';
    card.appendChild(facts);

    /* The bio is not repeated here: the card above already prints the one the account holds now,
       and a snapshot's copy of it beside the live one is the same sentence twice, one of them out
       of date. */

    if (profile.skills && profile.skills.length) {
      var chips = node('div', 'person-chips');
      profile.skills.forEach(function (skill) { chips.appendChild(node('span', 'person-chip', skill)); });
      card.appendChild(chips);
    }

    if (profile.courses.length) {
      card.appendChild(node('h3', 'person-subtitle', 'Courses'));
      card.appendChild(rows(profile.courses, 'No courses on the profile.'));
    }
    if (profile.achievements.length) {
      card.appendChild(node('h3', 'person-subtitle', 'Achievements'));
      card.appendChild(rows(profile.achievements, 'No achievements on the profile.'));
    }
    if (profile.certificates.length) {
      card.appendChild(node('h3', 'person-subtitle', 'Certificates'));
      card.appendChild(rows(profile.certificates, 'No certificates on the profile.'));
    }
    if (profile.links && profile.links.length) {
      card.appendChild(node('h3', 'person-subtitle', 'Links'));
      card.appendChild(rows(profile.links, 'No links on the profile.'));
    }

    /* The full profile, drawn by the page that already knows how to draw one. */
    if (published.id) {
      var full = node('a', 'person-more', 'Open the full profile');
      full.href = profileHref(published.id);
      card.appendChild(full);
    }
    return card;
  }

  /* Which role the reader is. The session object is the account the page signed in with; a page
     with no session has no Message button anyway. */
  function viewerRole() {
    var me = session() || {};
    return String(me.role || 'student').toLowerCase();
  }

  /* The conversation the pair can legitimately have, or '' when there is none.
   *
   *   student <-> student   student_peer     two classmates
   *   student <-> employer  student_employer an application or a question about a posting
   *   student <-> admin     student_admin    the support thread
   *   employer <-> admin    employer_admin
   *   provider <-> admin    provider_admin
   *   admin  -> anyone      support          the platform writing to an account
   *
   * employer <-> employer, employer <-> provider, student <-> provider, provider <-> provider and
   * admin <-> admin have no category in message_threads, and are refused here rather than filed
   * under the nearest one. */
  var CHAT_CATEGORY = {
    'student:student': 'student_peer',
    'student:employer': 'student_employer',
    'employer:student': 'student_employer',
    'student:admin': 'student_admin',
    'admin:student': 'support',
    'employer:admin': 'employer_admin',
    'admin:employer': 'support',
    'provider:admin': 'provider_admin',
    'admin:provider': 'support'
  };

  function chatCategory(viewer, other) {
    return CHAT_CATEGORY[String(viewer) + ':' + String(other)] || '';
  }

  /* ── the conversation ───────────────────────────────────────────────────── */

  /* One thread per pair of accounts, created by the same route the support chat uses. The button
     says what it is doing while it does it, and a failure is printed where the reader pressed. */
  function openChat(person, button, category) {
    var card = host('person-chat');
    if (!card) return;
    var me = session() || {};
    button.disabled = true;
    button.textContent = 'Opening…';
    send('POST', '/threads', {
      participantId: person.id,
      category: category || 'student_peer',
      subject: 'Direct message'
    }).then(function (out) {
      var thread = (out && out.thread) || null;
      if (!thread || !thread.id) throw new Error('The conversation did not open.');
      card.hidden = false;
      card.textContent = '';
      var title = node('h2', 'person-section-title', 'Your conversation');
      var note = node('p', 'person-note',
        'One conversation per pair of accounts. What you write here is the same thread you find under '
        + 'Support messages on your dashboard.');
      card.appendChild(title);
      card.appendChild(note);
      card.appendChild(shareRow(thread.id));
      var panel = node('div', 'person-chat-panel');
      card.appendChild(panel);
      /* The panel opens the conversation it was given rather than the newest one: this page is
         about one person, and landing the reader in a different chat would be a different page. */
      panel.__hytOpen = String(thread.id);
      if (!window.HYT_MESSAGES || typeof window.HYT_MESSAGES.mount !== 'function') {
        panel.appendChild(node('p', 'person-note', 'The message panel could not be loaded. Reload the page and try again.'));
        return;
      }
      return window.HYT_MESSAGES.mount(panel, {
        viewer: 'student',
        name: me.name || 'Student',
        email: me.email || '',
        org: ''
      }).then(function () {
        button.textContent = 'Message';
        button.disabled = false;
        card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }).catch(function (err) {
      button.disabled = false;
      button.textContent = 'Message';
      card.hidden = false;
      card.textContent = '';
      card.appendChild(node('h2', 'person-section-title', 'The conversation did not open'));
      card.appendChild(node('p', 'person-note', reason(err)));
    });
  }

  /* The reader's own account, which the message panel needs: it names the side of a conversation
     that is not the other person, and a panel that does not know the address it is signed in with
     cannot say who it is talking to. The stored session answers when it carries an address; the
     server answers otherwise, once. */
  function readMe() {
    var cached = session();
    if (cached && cached.email) return Promise.resolve(cached);
    if (!window.HYT_API || typeof window.HYT_API.me !== 'function') return Promise.resolve(cached || {});
    return window.HYT_API.me().catch(function () { return cached || {}; });
  }

  /* What the reader is told when the page could not be opened. None of these sentences describes
     how the site is built: "the full version of the site" means nothing to the person reading a
     profile link, and it tells them they are looking at a demo, which is the one impression a
     public profile page must not give. The page still says only what it knows - that it cannot
     show this - and the way back is the link under it. */
  function reason(err, subject) {
    var status = err && err.status;
    var what = subject || 'This';
    if (status === 401) return 'Sign in first: a conversation belongs to an account.';
    if (status === 501) return what + ' is not available here.';
    if (status === 404) return 'That account no longer exists.';
    if (status === 0 || status === undefined) return 'The server could not be reached. Check your connection and try again.';
    return (err && err.message) || 'The conversation could not be opened.';
  }

  /* What the person has that is worth sending: one of their saved courses, or their roadmap as it
     stands on their published profile. Both are read from the account's own rows, so the list is
     the reader's, not a demo's. */
  function shareRow(threadId) {
    var wrap = node('div', 'person-share');
    wrap.appendChild(node('h3', 'person-subtitle', 'Send a course or your roadmap'));
    var select = node('select', 'person-share-select');
    select.setAttribute('aria-label', 'What to send');
    var button = node('button', 'btn btn-secondary person-share-send', 'Send');
    button.type = 'button';
    button.disabled = true;
    var status = node('span', 'person-note person-share-status', 'Reading what you can send…');
    wrap.appendChild(select);
    wrap.appendChild(button);
    wrap.appendChild(status);

    Promise.all([
      send('GET', '/saves').catch(function () { return null; }),
      send('GET', '/profile/publish').catch(function () { return null; })
    ]).then(function (out) {
      var saves = (out[0] && out[0].saved) || [];
      var link = out[1] && out[1].id ? out[1].id : '';
      var options = [];
      saves.forEach(function (row) {
        if (String(row.item_type) !== 'course') return;
        var external = row.course_external || '';
        if (!external) return;
        options.push({
          value: 'course:' + external,
          label: row.course_title || external,
          text: (row.course_title || 'A course') + ' — ' + absolute(detailsHref(external))
        });
      });
      if (!link) return options;
      /* The reader's own published profile carries the roadmap - its track and how many steps it
         has - and the payload is what says so. One read, and the option is built from it. */
      return readPayloadFor(link).then(function (payload) {
        var decoded = SHARE && payload ? SHARE.decode(payload) : null;
        var track = decoded && decoded.ok ? decoded.profile.track : '';
        var steps = decoded && decoded.ok ? decoded.profile.steps : 0;
        options.push({
          value: 'roadmap',
          label: 'My roadmap' + (track ? ' · ' + track : '') + (steps ? ' · ' + steps + ' steps' : ''),
          text: 'My roadmap' + (track ? ': ' + track : '') + (steps ? ' (' + steps + ' steps)' : '')
            + ' — ' + absolute(profileHref(link))
        });
        return options;
      });
    }).then(function (options) {
      select.textContent = '';
      if (!options.length) {
        status.textContent = 'Nothing to send yet: save a course, or publish your profile so your '
          + 'roadmap has an address, and it appears here.';
        return;
      }
      options.forEach(function (option) {
        var o = node('option', '', option.label);
        o.value = option.value;
        select.appendChild(o);
      });
      select.__hytOptions = options;
      button.disabled = false;
      status.textContent = '';
      button.addEventListener('click', function () {
        var picked = (select.__hytOptions || []).filter(function (option) { return option.value === select.value; })[0];
        if (!picked) return;
        button.disabled = true;
        status.textContent = 'Sending…';
        send('POST', '/messages', { threadId: threadId, text: picked.text }).then(function () {
          status.textContent = 'Sent.';
          button.disabled = false;
          var panel = document.querySelector('.person-chat-panel');
          if (panel && typeof panel.__hytRerender === 'function') panel.__hytRerender();
        }).catch(function (err) {
          button.disabled = false;
          status.textContent = 'Not sent: ' + reason(err);
        });
      });
    });
    return wrap;
  }

  /* The payload behind a published link, so the roadmap line can name the track and the number of
     steps. GET /profiles/:id is the public read that needs no session; it answers the payload this
     page has no other way to see. Read once per link and kept, because the send row can be drawn
     again without the payload changing. */
  var payloadCache = {};
  function readPayloadFor(linkId) {
    if (!linkId) return Promise.resolve('');
    if (Object.prototype.hasOwnProperty.call(payloadCache, linkId)) return Promise.resolve(payloadCache[linkId]);
    return send('GET', '/profiles/' + encodeURIComponent(linkId))
      .then(function (json) {
        payloadCache[linkId] = (json && json.payload) || '';
        return payloadCache[linkId];
      })
      .catch(function () { return ''; });
  }

  /* ── boot ───────────────────────────────────────────────────────────────── */

  /* The one line a visitor is given about where somebody studies, from the published snapshot. */
  function metaWords(person) {
    var faculty = String(person.faculty || '');
    try {
      if (faculty && window.HYT_LABELS && typeof window.HYT_LABELS.facultyLabel === 'function') {
        faculty = window.HYT_LABELS.facultyLabel(faculty) || faculty;
      }
    } catch (err) { /* the slug is still a true answer */ }
    return [person.department, faculty, person.country].filter(Boolean).join(' · ');
  }

  /* The reader with no account.
   *
   * One read, and it is the only read this reader may make: /people/:id/public answers the
   * published snapshot and nothing else, and answers nothing at all for an account that never
   * published - the same 404 a uuid that is not an account gets, so the route cannot be used to
   * discover who exists. The three outcomes are three sentences, and none of them is a wall: a
   * company that opened a link sees the person, and is offered the account only for the part of
   * the page that needs one. */
  function openPublic(id) {
    setHead('Opening this person…', 'Reading the profile they published.');
    var identity = host('person-identity');
    var published = host('person-published');
    send('GET', '/people/' + encodeURIComponent(id) + '/public').then(function (out) {
      var link = (out && out.published) || null;
      var decoded = link && link.payload && SHARE ? SHARE.decode(link.payload) : null;
      if (!decoded || !decoded.ok || !decoded.profile) throw Object.assign(new Error('No such person.'), { status: 404 });
      var profile = decoded.profile;
      /* The card is built from the snapshot, so every fact on it is one the person published. */
      var person = {
        id: String(profile.id || id),
        name: profile.name || '',
        department: profile.department || '',
        faculty: profile.faculty || '',
        country: profile.country || '',
        bio: profile.bio || '',
        avatar: profile.photo || ''
      };
      var head = host('person-head');
      if (head) head.hidden = true;
      document.title = 'HuntYourTrack · ' + (person.name || 'A person');
      identity.textContent = '';
      identity.appendChild(identityCard(person, null, true, true));
      /* The skills their roadmap awarded, drawn by the same block the owner's profile uses and
         read from the same route, so the two pages cannot disagree about what they have. The rows
         are the route's answer, not the snapshot's copy of a list: a skill is a record on the
         account that its audience switch can narrow after the snapshot was sent. */
      var skillsBlock = skillsOf(out, null);
      if (skillsBlock) identity.appendChild(skillsBlock);
      published.textContent = '';
      var card = publishedCard(link, person);
      if (card) published.appendChild(card);
    }).catch(function (err) {
      identity.textContent = '';
      published.textContent = '';
      if (err && err.status === 404) {
        setHead('Sign in to open this person',
          'This link does not open a profile to a visitor. Sign in to see the account behind it, or ask them for the link they published.');
        var signIn = node('a', 'btn btn-primary', 'Sign in');
        signIn.href = 'auth.html?next=' + encodeURIComponent('person.html?id=' + id);
        identity.appendChild(signIn);
        return;
      }
      setHead('That person could not be opened', reason(err, 'This profile'));
      var back = node('a', 'btn btn-secondary', 'Back to search');
      back.href = 'search.html';
      identity.appendChild(back);
    });
  }

  function boot() {
    var id = personId();
    var identity = host('person-identity');
    var published = host('person-published');
    if (!identity) return;

    if (!id) {
      setHead('No person chosen', 'This page opens one account. Search for a name, then open the result.');
      identity.appendChild(node('p', 'person-note', 'Open a person from a search result to see this page.'));
      return;
    }

    if (!signedIn()) { openPublic(id); return; }

    readMe().then(function (me) {
      return send('GET', '/people/' + encodeURIComponent(id)).then(function (out) { return { me: me, out: out }; });
    }).then(function (read) {
      var me = read.me;
      var out = read.out;
      var person = (out && out.person) || null;
      if (!person) throw Object.assign(new Error('No such person.'), { status: 404 });
      /* One heading on the page: the card's. The head block stays in the markup for the states
         that have no person to draw (no id, no session, a person that could not be read), and is
         put away as soon as there is a card to read instead. */
      var head = host('person-head');
      if (head) head.hidden = true;
      document.title = 'HuntYourTrack · ' + (person.name || 'A person');
      identity.textContent = '';
      identity.appendChild(identityCard(person, me, !!(out && out.published)));
      var skillsBlock = skillsOf(out, me);
      if (skillsBlock) identity.appendChild(skillsBlock);
      published.textContent = '';
      var card = publishedCard(out.published, person);
      if (card) published.appendChild(card);
    }).catch(function (err) {
      setHead('That person could not be opened', reason(err, 'This profile'));
      identity.textContent = '';
      published.textContent = '';
      var back = node('a', 'btn btn-secondary', 'Back to search');
      back.href = 'search.html';
      identity.appendChild(back);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
