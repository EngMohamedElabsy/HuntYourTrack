'use strict';
/* The employer's group message: one posting, the students who applied to it, one press.
 *
 * He asked for a way to reach the students on one of his courses from Messages, and for the
 * recipients to be named before anything goes out. A group is a COURSE and nothing else: he ruled
 * out a message to everyone, and a posting's applicants only count as a group when the posting is a
 * course - an internship's applicants are a list of candidates, not a cohort. So the picker offers
 * the employer's course postings only, and the confirm step names the course and the number it
 * reaches. What a send actually is here is the
 * conversation the employer already has with each student: message_threads carries two accounts
 * and a unique pair_key (033_thread_pair.sql), and frontend/js/messages.js:startWith is the one
 * route that opens (or reuses) that pair. So a group send is that same call once per recipient,
 * sequentially, and the result is reported per recipient. There is no group thread, no
 * participants table and no student who can see another student - that was the line he drew.
 *
 * The recipients are the applicants the account already has: GET /employer/applicants is the same
 * read the Hiring Hub counts from, so the list here cannot disagree with the table above it, and
 * GET /opportunities/mine is what says which of those postings is a course (the applicant rows
 * carry no kind). A course with no applicants is not offered, and a student who withdrew is not in
 * the list.
 *
 * Two states are refused rather than faked:
 *   - no server (the static demo): the page says conversations need a server, and there is no
 *     button, because a button that cannot send is worse than the sentence.
 *   - a posting with more recipients than one send carries: the list names how many are left out.
 */
(function () {
  /* One send carries this many. Beyond it the list says so instead of quietly sending to some. */
  var MAX = 50;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* A stored value printed as words, through js/labels.js: the one humaniser the site has, so a
     status here and the same status in the Hiring Hub table above read the same way. */
  function labelOf(value) {
    if (window.HYT_LABELS && typeof window.HYT_LABELS.statusLabel === 'function') {
      return window.HYT_LABELS.statusLabel(value);
    }
    return String(value == null ? '' : value);
  }

  /* Why one recipient was not sent to, in words the employer can act on. A status code alone
     ("HTTP 500") is a shrug; the panel's own readFailure says the same things in the same voice. */
  function whyNot(err) {
    var status = Number(err && (err.status || (err.response && err.response.status))) || 0;
    var text = String((err && err.message) || err || '').trim();
    if (!status && /failed to fetch|networkerror|load failed|err_connection/i.test(text)) {
      return 'the server could not be reached';
    }
    if (status === 401 || status === 403) return 'this session is no longer signed in';
    if (status === 404) return 'the server has no account with that address';
    if (status >= 500) return 'the server answered ' + status + (text && text !== String(status) ? ' (' + text + ')' : '');
    return text || ('the server answered ' + (status || 'nothing'));
  }

  /* A read that says whether this page can send at all. The panel asks the same question in
     messages.js:serverOn: live() is "a server is there", on() is "a call will be answered". */
  function serverOn() {
    var S = window.HYT_SERVER;
    if (!S) return false;
    if (typeof S.live === 'function') return !!S.live();
    if (typeof S.on === 'function') return !!S.on();
    return false;
  }

  /* The applicants, grouped by the posting they applied to. Withdrawn rows are out: a student who
     took the application back is not on the course. A row with no address on file cannot receive a
     conversation, so it is counted separately and named in one line rather than silently dropped. */
  function groupsFrom(rows, courseIds) {
    var byId = {};
    var noAddress = 0;
    var courses = courseIds ? courseIds.map(String) : null;
    (rows || []).forEach(function (r) {
      if (!r || !r.postingId) return;
      /* A course is the only thing a group can be: an internship's applicants are candidates, not
         a cohort, and messaging them as a group is the broadcast he ruled out. */
      if (courses && courses.indexOf(String(r.postingId)) === -1) return;
      if (String(r.status || '').toLowerCase() === 'withdrawn') return;
      if (!r.email) { noAddress += 1; return; }
      var key = String(r.postingId);
      if (!byId[key]) byId[key] = { id: key, title: r.postingTitle || 'Untitled course', rows: [] };
      byId[key].rows.push(r);
    });
    var groups = Object.keys(byId).map(function (k) { return byId[k]; });
    groups.sort(function (a, b) {
      if (b.rows.length !== a.rows.length) return b.rows.length - a.rows.length;
      return String(a.title).localeCompare(String(b.title));
    });
    return { groups: groups, noAddress: noAddress };
  }

  function state(host, opts) {
    if (!host.__hytGm) {
      host.__hytGm = {
        opts: opts || {},
        step: 'idle',
        loaded: false,
        loading: false,
        error: '',
        groups: [],
        noAddress: 0,
        postingId: '',
        selected: {},
        text: '',
        busy: false,
        results: []
      };
    }
    return host.__hytGm;
  }

  function groupOf(st, id) {
    for (var i = 0; i < st.groups.length; i += 1) if (st.groups[i].id === String(id)) return st.groups[i];
    return null;
  }

  function recipientsOf(st, id) {
    var g = groupOf(st, id);
    if (!g) return [];
    return g.rows.filter(function (r) { return !!st.selected[String(r.id)]; });
  }

  function countOf(st) {
    return recipientsOf(st, st.postingId).length;
  }

  /* ---------------------------------------------------------------- the markup */

  function headHtml(st) {
    return '<div class="hyt-gm-head">'
      + '<span class="hyt-gm-kicker">Group message</span>'
      + '<h2 class="hyt-gm-title">Message the students on one course</h2>'
      + '<p class="hyt-gm-line">One of your courses, to everyone on it, each in their own '
      + 'conversation with you. Nobody sees anyone else, and you see the course and every name '
      + 'before it sends. A message to one student stays in the Applicants table.</p>'
      + '</div>';
  }

  function idleHtml(st) {
    var total = st.groups.reduce(function (n, g) { return n + g.rows.length; }, 0);
    var line = st.groups.length
      ? '<p class="hyt-gm-line">' + st.groups.length + (st.groups.length === 1 ? ' course has' : ' courses have')
        + ' ' + total + (total === 1 ? ' applicant' : ' applicants') + ' between them.</p>'
      : '';
    return '<div class="hyt-gm">' + headHtml(st) + line
      + '<div class="hyt-gm-actions">'
      + '<button type="button" class="btn btn-primary btn-sm" data-gm-start>Choose a posting</button>'
      + '</div>'
      + '</div>';
  }

  function noteHtml(st) {
    return '<div class="hyt-gm">' + headHtml(st)
      + '<p class="hyt-gm-note">' + esc(st.error) + '</p>'
      + '</div>';
  }

  function noServerHtml(st) {
    return '<div class="hyt-gm">' + headHtml(st)
      + '<p class="hyt-gm-note">A message between two accounts needs a server. On this build each '
      + 'account\'s messages stay in the browser that wrote them, so there is nothing here to send to.</p>'
      + '</div>';
  }

  function rowsHtml(st, g) {
    var shown = g.rows.slice(0, MAX);
    var rows = shown.map(function (r) {
      var on = !!st.selected[String(r.id)];
      return '<li class="hyt-gm-row' + (on ? ' is-on' : '') + '">'
        + '<label class="hyt-gm-pick">'
        + '<input type="checkbox" data-gm-pick="' + esc(r.id) + '"' + (on ? ' checked' : '') + ' />'
        + '<span class="hyt-gm-row-text">'
        + '<span class="hyt-gm-row-name">' + esc(r.name || 'Candidate') + '</span>'
        + '<span class="hyt-gm-row-mail">' + esc(r.email) + '</span>'
        + '</span>'
        + '</label>'
        + (labelOf(r.status) ? '<span class="hyt-gm-chip">' + esc(labelOf(r.status)) + '</span>' : '')
        + '</li>';
    }).join('');
    return '<ul class="hyt-gm-list">' + rows + '</ul>';
  }

  function composeHtml(st) {
    var g = groupOf(st, st.postingId);
    var options = st.groups.map(function (grp) {
      return '<option value="' + esc(grp.id) + '"' + (String(grp.id) === String(st.postingId) ? ' selected' : '') + '>'
        + esc(grp.title) + ' - ' + grp.rows.length + (grp.rows.length === 1 ? ' student' : ' students')
        + '</option>';
    }).join('');
    var n = countOf(st);
    var total = g ? Math.min(g.rows.length, MAX) : 0;
    var left = g && g.rows.length > MAX
      ? '<p class="hyt-gm-note">This course has ' + g.rows.length + ' students. One send carries ' + MAX
        + ', so the list shows the ' + MAX + ' most recent and the rest are not in it.</p>'
      : '';
    var unaddressed = st.noAddress
      ? '<p class="hyt-gm-note">' + st.noAddress + (st.noAddress === 1 ? ' applicant has' : ' applicants have')
        + ' no email address on file, so they cannot be messaged and are not listed.</p>'
      : '';
    return '<div class="hyt-gm">' + headHtml(st)
      + '<div class="hyt-gm-field">'
      + '<label class="hyt-gm-label" for="gm-posting">Course</label>'
      + '<select class="hyt-gm-select" id="gm-posting" data-gm-posting>' + options + '</select>'
      + '</div>'
      + unaddressed
      + '<div class="hyt-gm-recipients">'
      + '<div class="hyt-gm-recipients-head">'
      + '<strong>Recipients</strong>'
      + '<span class="hyt-gm-count" data-gm-count aria-live="polite">' + n + ' of ' + total + ' selected</span>'
      + '</div>'
      + '<p class="hyt-gm-line">Everyone below is selected. Untick anyone you want to leave out.</p>'
      + (g ? rowsHtml(st, g) : '')
      + left
      + '</div>'
      + '<div class="hyt-gm-field">'
      + '<label class="hyt-gm-label" for="gm-text">Message</label>'
      + '<textarea class="hyt-gm-text" id="gm-text" data-gm-text rows="4" placeholder="Write to these students...">'
      + esc(st.text) + '</textarea>'
      + '</div>'
      + '<div class="hyt-gm-actions">'
      + '<button type="button" class="btn btn-primary btn-sm" data-gm-review'
      + (n && String(st.text).trim() ? '' : ' disabled') + '>Review and send</button>'
      + '<button type="button" class="btn btn-outline btn-sm" data-gm-cancel>Cancel</button>'
      + '</div>'
      + '</div>';
  }

  function confirmHtml(st) {
    var g = groupOf(st, st.postingId);
    var list = recipientsOf(st, st.postingId);
    var names = list.map(function (r) {
      return '<li><strong>' + esc(r.name || 'Candidate') + '</strong> <span class="hyt-gm-row-mail">' + esc(r.email) + '</span></li>';
    }).join('');
    return '<div class="hyt-gm">' + headHtml(st)
      + '<div class="hyt-gm-confirm">'
      + '<h3 class="hyt-gm-confirm-title">Send to ' + list.length + (list.length === 1 ? ' student' : ' students')
      + ' on ' + esc(g ? g.title : 'this course') + '?</h3>'
      + '<p class="hyt-gm-line">That is everyone on the course. Each of them gets their own '
      + 'conversation with ' + esc(st.opts.org || 'you') + '. None of them sees the others, and this '
      + 'cannot be undone.</p>'
      + '<ul class="hyt-gm-names">' + names + '</ul>'
      + '<blockquote class="hyt-gm-preview">' + esc(st.text) + '</blockquote>'
      + '<div class="hyt-gm-actions">'
      + '<button type="button" class="btn btn-primary btn-sm" data-gm-send' + (st.busy ? ' disabled' : '') + '>'
      + (st.busy ? 'Sending...' : 'Send to ' + list.length + (list.length === 1 ? ' student' : ' students'))
      + '</button>'
      + '<button type="button" class="btn btn-outline btn-sm" data-gm-back' + (st.busy ? ' disabled' : '') + '>Back to editing</button>'
      + '</div>'
      + '</div>'
      + '</div>';
  }

  /* The result line, per recipient. A count with no names would let a send that reached four of
     five read as a success; every name is here with its own outcome and, when it failed, why. */
  function resultHtml(st) {
    var sent = st.results.filter(function (r) { return r.ok; }).length;
    var total = st.results.length;
    var summary = total === 0 ? 'Nothing was sent.'
      : (sent === total ? 'Sent to all ' + total + (total === 1 ? ' student.' : ' students.')
        : (sent === 0 ? 'Nothing was sent.' : 'Sent to ' + sent + ' of ' + total + '.'));
    var rows = st.results.map(function (r) {
      return '<li class="hyt-gm-result-row' + (r.ok ? ' is-ok' : ' is-fail') + '">'
        + '<span class="hyt-gm-result-name">' + esc(r.name) + '</span>'
        + '<span class="hyt-gm-result-state">' + (r.ok ? 'Sent' : 'Not sent: ' + esc(r.why)) + '</span>'
        + '</li>';
    }).join('');
    return '<div class="hyt-gm">' + headHtml(st)
      + '<div class="hyt-gm-result">'
      + '<p class="hyt-gm-result-summary" data-gm-summary aria-live="polite">' + esc(summary) + '</p>'
      + '<ul class="hyt-gm-results">' + rows + '</ul>'
      + '<p class="hyt-gm-line">' + (sent
        ? 'The conversations are in your list below, one per student.'
        : 'Nothing reached anyone, so there is nothing in your list.') + '</p>'
      + '<div class="hyt-gm-actions">'
      + '<button type="button" class="btn btn-primary btn-sm" data-gm-again>Message another course</button>'
      + '<button type="button" class="btn btn-outline btn-sm" data-gm-done>Done</button>'
      + '</div>'
      + '</div>'
      + '</div>';
  }

  function draw(host) {
    var st = state(host, {});
    if (!host.__hytGm.canSend) {
      host.innerHTML = noServerHtml(st);
      return;
    }
    if (st.loading && !st.loaded) {
      host.innerHTML = '<div class="hyt-gm">' + headHtml(st) + '<p class="hyt-gm-note">Reading who applied to your postings...</p></div>';
      return;
    }
    if (st.error) { host.innerHTML = noteHtml(st); return; }
    if (st.loaded && !st.groups.length) {
      host.innerHTML = '<div class="hyt-gm">' + headHtml(st)
        + '<p class="hyt-gm-note">No course of yours has students on it yet, so there is nobody to '
        + 'message as a group. A course appears here the moment someone applies to it, by name; '
        + 'until then a message to one student goes from the Applicants table.</p></div>';
      return;
    }
    if (st.step === 'compose') { host.innerHTML = composeHtml(st); return; }
    if (st.step === 'confirm') { host.innerHTML = confirmHtml(st); return; }
    if (st.step === 'result') { host.innerHTML = resultHtml(st); return; }
    host.innerHTML = idleHtml(st);
  }

  /* ------------------------------------------------------------------ the reads */

  /* `quiet` is the read the card makes when it is first drawn: the card opens on its own sentence
     and a button, and the postings are already known by the time the button is pressed. The read
     after the button is not quiet: it moves the card to the picker. */
  function load(host, quiet) {
    var st = state(host, {});
    st.loading = true;
    st.error = '';
    draw(host);
    return Promise.all([
      window.HYT_SERVER.employerApplicants.list(),
      window.HYT_SERVER.opportunities.mine()
    ]).then(function (both) {
      var data = both[0];
      var postings = both[1] || [];
      /* Only a course is a group. `kind` is normalised to course / internship / job by
         backend/lib/postings.js, so this is the same word the rest of the product uses. */
      var courseIds = postings
        .filter(function (p) { return String((p && p.kind) || '').toLowerCase() === 'course'; })
        .map(function (p) { return String(p.id); });
      /* The organisation each course belongs to, by posting id. The subject line names it: it used
         to name the signed-in person, because the page passes the account's own name as `org`, and
         a subject reading "Nadia Fahmy - Data Engineering Foundations" attributes a course to a
         person instead of the organisation running it. */
      var orgById = {};
      postings.forEach(function (p) {
        if (p && p.id) orgById[String(p.id)] = String(p.org || '').trim();
      });
      var grouped = groupsFrom((data && data.applicants) || [], courseIds);
      grouped.groups.forEach(function (g) { g.org = orgById[String(g.id)] || ''; });
      st.groups = grouped.groups;
      st.noAddress = grouped.noAddress;
      st.loaded = true;
      st.loading = false;
      if (!quiet) {
        st.selected = {};
        if (st.groups.length) {
          st.postingId = st.groups[0].id;
          st.groups[0].rows.slice(0, MAX).forEach(function (r) { st.selected[String(r.id)] = true; });
        }
        st.step = st.groups.length ? 'compose' : 'idle';
      }
      draw(host);
    }).catch(function (err) {
      st.loading = false;
      st.loaded = true;
      st.error = 'The courses and their students could not be read from the server: ' + whyNot(err) + '. Nothing was sent.';
      draw(host);
    });
  }

  function selectPosting(host, id) {
    var st = state(host, {});
    st.postingId = String(id);
    st.selected = {};
    var g = groupOf(st, id);
    if (g) g.rows.slice(0, MAX).forEach(function (r) { st.selected[String(r.id)] = true; });
    draw(host);
  }

  /* One recipient at a time, in order, each through the same startWith the per-applicant Message
     button uses. Sequential rather than parallel: the per-recipient result has to name the
     recipient it belongs to, and a burst of N writes against one pair table is how a duplicate
     conversation gets made. */
  function sendAll(host) {
    var st = state(host, {});
    var list = recipientsOf(st, st.postingId);
    var g = groupOf(st, st.postingId);
    /* The subject names the organisation the course belongs to. A posting with no organisation on
       it says so rather than borrowing the sender's name: a subject is the course's, not a person's. */
    var org = String((g && g.org) || '').trim();
    var subject = (org || 'Organisation not named') + ' - ' + (g ? g.title : 'your posting');
    var body = String(st.text).trim();
    st.busy = true;
    st.results = [];
    draw(host);
    var chain = Promise.resolve();
    list.forEach(function (r) {
      chain = chain.then(function () {
        return window.HYT_MESSAGES.startWith({
          name: r.name,
          email: r.email,
          org: st.opts.org || '',
          fromName: st.opts.name || st.opts.org || 'Employer',
          subject: subject,
          body: body
        }).then(function () {
          st.results.push({ name: r.name || 'Candidate', ok: true, why: '' });
        }).catch(function (err) {
          st.results.push({ name: r.name || 'Candidate', ok: false, why: whyNot(err) });
        });
      });
    });
    return chain.then(function () {
      st.busy = false;
      st.step = 'result';
      draw(host);
      if (typeof st.opts.onSent === 'function') {
        try { st.opts.onSent(st.results); } catch (e) { /* the list is the panel's business */ }
      }
    });
  }

  /* ------------------------------------------------------------------- the wiring */

  function wire(host) {
    var st = state(host, {});
    host.addEventListener('click', function (e) {
      var t = e.target;
      if (t.closest('[data-gm-start]') || t.closest('[data-gm-again]')) { load(host, false); return; }
      if (t.closest('[data-gm-cancel]')) { st.step = 'idle'; st.text = ''; draw(host); return; }
      if (t.closest('[data-gm-done]')) { st.step = 'idle'; st.results = []; st.text = ''; draw(host); return; }
      if (t.closest('[data-gm-review]')) {
        if (!countOf(st) || !String(st.text).trim()) return;
        st.step = 'confirm';
        draw(host);
        return;
      }
      if (t.closest('[data-gm-back]')) { st.step = 'compose'; draw(host); return; }
      if (t.closest('[data-gm-send]')) { if (!st.busy) sendAll(host); return; }
    });
    host.addEventListener('change', function (e) {
      var t = e.target;
      if (t.matches('[data-gm-posting]')) { selectPosting(host, t.value); return; }
      if (t.matches('[data-gm-pick]')) {
        var id = t.getAttribute('data-gm-pick');
        if (t.checked) st.selected[id] = true; else delete st.selected[id];
        /* The list is redrawn only as far as the count and the button go: replacing the whole
           panel would take the checkbox the reader just pressed out from under the pointer. */
        var n = countOf(st);
        var g = groupOf(st, st.postingId);
        var total = g ? Math.min(g.rows.length, MAX) : 0;
        var count = host.querySelector('[data-gm-count]');
        if (count) count.textContent = n + ' of ' + total + ' selected';
        var row = t.closest('.hyt-gm-row');
        if (row) row.classList.toggle('is-on', t.checked);
        var review = host.querySelector('[data-gm-review]');
        if (review) review.disabled = !(n && String(st.text).trim());
        return;
      }
    });
    host.addEventListener('input', function (e) {
      var t = e.target;
      if (!t.matches('[data-gm-text]')) return;
      st.text = t.value;
      var review = host.querySelector('[data-gm-review]');
      if (review) review.disabled = !(countOf(st) && String(st.text).trim());
    });
  }

  function mount(host, opts) {
    if (!host) return;
    var st = state(host, opts);
    st.opts = opts || st.opts || {};
    st.canSend = serverOn();
    st.step = 'idle';
    st.text = '';
    st.results = [];
    if (!host.__hytGmWired) { wire(host); host.__hytGmWired = true; }
    draw(host);
    /* The card knows its postings before the button is pressed, so the press opens the picker
       rather than a spinner. A page that is re-mounted after a send re-reads, which is what puts
       the students who arrived since last time in the list. */
    if (st.canSend) load(host, true);
  }

  window.HYT_EMPLOYER_GROUP = { mount: mount, _groupsFrom: groupsFrom, MAX: MAX };
})();
