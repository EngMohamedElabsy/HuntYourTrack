/* The CV match report: one CV in, the postings it fits and the skills it is missing out.
 *
 * What runs, in this order, and each line below is created when its stage starts:
 *   1. the file is uploaded and the server reads the text out of it;
 *   2. the catalogue is loaded (cached after the first check);
 *   3. the skills are found in the text, and each one is printed as it is found;
 *   4. the postings are scored against those skills;
 *   5. each missing skill is paired with a course whose own data names it.
 *
 * The stages come from the server's /cv/analyze/stream route, one NDJSON line each, so
 * nothing here is written before it has happened. If that route is not there (an older
 * server), the page falls back to POST /cv/analyze and prints the same stages from the
 * response's own record of what it ran.
 *
 * On the static site there is no server, so the same check runs here instead: the file's
 * text is read in this tab by js/cv-text.js, and the shipped catalogue (data/cv-index.json)
 * and the bundled engine (js/cv-engine.js, built from backend/cv/match.js and
 * backend/cv/analyse.js) produce the same stages, with the times they actually took. Both
 * paths call one implementation, so they cannot disagree.
 *
 * Nothing is invented either way: every number on the page is one the check returned.
 */
(function (window, document) {
  'use strict';

  var MAX_BYTES = 5 * 1024 * 1024;
  // The static site's catalogue, fetched once. It holds the postings the check ranks and
  // the courses it can offer, pruned at build time to what the check can actually return.
  var LOCAL_INDEX_URL = '../data/cv-index.json';
  var localIndex = null;

  /* Is there an API behind this page? A demo session in the browser keeps a sign-in, not
   * a matcher, so the test is the site's own config rather than whether someone is signed in. */
  function hasServer() {
    var config = window.HYT_API_CONFIG;
    return !!(config && config.useServer);
  }

  function $(id) { return document.getElementById(id); }

  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function num(n) { return Number(n).toLocaleString('en-US'); }

  function bytes(n) {
    if (!n && n !== 0) return '';
    if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB';
    return Math.max(1, Math.round(n / 1024)) + ' KB';
  }

  function plural(n, one, many) { return n === 1 ? one : many; }

  /* ---- the run log ------------------------------------------------------ */

  var log = null;
  var steps = {};
  /* How many skills the run that is on screen found. The stages after the skill pass read
   * it, because a run that found none did not score anything and must not say it did. */
  var foundSkills = null;

  function resetLog() {
    log = $('cvm-log');
    steps = {};
    /* A second CV on the same page starts from nothing known: the skill count belongs to
     * the run that found it, not to the page. */
    foundSkills = null;
    if (log) log.innerHTML = '';
  }

  /* A stage row exists only once that stage has started. */
  function startStep(id, title) {
    if (!log) return null;
    /* The run panel is off the page until a run has something to say: the first stage row is what
       puts it there, so a visitor meets one empty state (the drop zone) rather than a log panel
       with a heading and nothing under it. */
    var card = $('cvm-log-card');
    if (card) card.hidden = false;
    var row = document.createElement('li');
    row.className = 'cvm-step';
    row.dataset.state = 'running';
    row.dataset.stage = id;
    row.innerHTML = '<span class="cvm-dot" aria-hidden="true"></span>'
      + '<div><div class="cvm-step-title"></div><p class="cvm-step-detail"></p>'
      + '<div class="cvm-found" hidden></div></div>';
    row.querySelector('.cvm-step-title').textContent = title;
    log.appendChild(row);
    steps[id] = row;
    return row;
  }

  /* Every finished stage prints how long it took. The number is the one the stage measured,
   * so a run that takes 150 ms says 150 ms instead of pretending to be slower. */
  function finishStep(id, detail, state, ms) {
    var row = steps[id];
    if (!row) row = startStep(id, id);
    if (!row) return;
    row.dataset.state = state || 'done';
    var text = detail || '';
    if (typeof ms === 'number' && isFinite(ms)) text += (text ? ' · ' : '') + Math.round(ms) + ' ms';
    if (text) row.querySelector('.cvm-step-detail').textContent = text;
  }

  function addFound(id, text) {
    var row = steps[id];
    if (!row) return;
    var box = row.querySelector('.cvm-found');
    box.hidden = false;
    var chip = document.createElement('span');
    chip.className = 'cvm-chip is-have';
    chip.textContent = text;
    box.appendChild(chip);
  }

  /* ---- the request ------------------------------------------------------ */

  var busy = false;

  function setBusy(on) {
    busy = on;
    ['cvm-sample-btn', 'cvm-text-btn'].forEach(function (id) {
      var b = $(id);
      if (b) b.disabled = on;
    });
    var results = $('cvm-results');
    if (on && results) results.hidden = true;
  }

  function describeFile(file) {
    var bits = [file.name];
    if (file.size) bits.push(bytes(file.size));
    if (file.type) bits.push(file.type);
    return bits.join(' · ');
  }

  function run(form, meta) {
    document.documentElement.setAttribute('data-cvm-run', 'called');
    if (busy) return;
    setBusy(true);
    resetLog();
    var err = $('cvm-error');
    if (err) { err.hidden = true; err.textContent = ''; }

    /* the text the run was given: kept so the result can be written to the account, which is
       where every surface that shows a CV number reads it from */
    var sentText = form && typeof form.get === 'function' ? String(form.get('text') || '') : '';
    var sentFile = form && typeof form.get === 'function' ? form.get('file') : null;

    startStep('read', 'Uploading the file and reading the text out of it');
    var readRow = steps.read;
    if (readRow && meta && meta.label) {
      readRow.querySelector('.cvm-step-detail').textContent = meta.label;
    }

    stream(form).catch(function (failure) {
      if (failure && failure.fallback) {
        // The streaming route is not on this server: ask for the whole answer at once
        // and print the stages the response says it ran.
        return analyzeOnce(form).then(function (result) {
          renderStages(result);
          return result;
        });
      }
      throw failure;
    }).then(function (result) {
      if (!result) return;
      render(result, meta);
      /* stored through the same route the dashboard writes, so the CV panel and this page's
         figures show the number the account holds rather than a number made in this tab */
      var name = (meta && meta.name) || (sentFile && sentFile.name) || 'cv.txt';
      /* The file goes up with the record; the server reads its own copy for the text, so a browser
         that cannot decompress this PDF still leaves a CV on the account. */
      storeOnAccount(sentText, result, name, sentFile || null);
    }).catch(function (failure) {
      var row = steps.read || startStep('read', 'The check');
      if (row) {
        row.dataset.state = 'failed';
        var detail = row.querySelector('.cvm-step-detail');
        if (detail) detail.textContent = (failure && failure.message) || 'The check did not finish.';
      }
      if (err) {
        err.hidden = false;
        err.textContent = (failure && failure.message)
          || 'The check did not finish, so nothing is shown.';
      }
    }).then(function () {
      setBusy(false);
    });
  }

  /* Read the NDJSON stream as it arrives. Resolves with the result payload. */
  function stream(form) {
    return fetch(HYT_CORE.apiBase() + '/cv/analyze/stream', { method: 'POST', body: form, credentials: 'omit' })
      .then(function (res) {
        if (res.status === 404 || res.status === 405) {
          var missing = new Error('no stream route');
          missing.fallback = true;
          throw missing;
        }
        if (!res.ok && res.headers.get('content-type') && res.headers.get('content-type').indexOf('json') >= 0) {
          // A refusal before the stream started arrives as ordinary JSON.
          return res.json().then(function (payload) {
            throw new Error((payload && (payload.error || payload.message)) || ('The service answered ' + res.status + '.'));
          });
        }
        if (!res.ok || !res.body || !res.body.getReader) {
          var fallback = new Error('no stream body');
          fallback.fallback = true;
          throw fallback;
        }
        return readLines(res.body.getReader());
      });
  }

  function readLines(reader) {
    var decoder = new TextDecoder();
    var buffer = '';
    var result = null;

    function handle(line) {
      if (!line.trim()) return;
      var event;
      try { event = JSON.parse(line); } catch (e) { return; }
      if (event.stage === 'result') { result = event.result; return; }
      if (event.stage === 'error') {
        throw new Error(event.message || 'The service could not analyze this CV.');
      }
      onStage(event);
    }

    function pump() {
      return reader.read().then(function (chunk) {
        if (chunk.done) {
          if (buffer.trim()) handle(buffer);
          if (!result) throw new Error('The stream ended before the result arrived.');
          return result;
        }
        buffer += decoder.decode(chunk.value, { stream: true });
        var lines = buffer.split('\n');
        buffer = lines.pop();
        lines.forEach(handle);
        return pump();
      });
    }
    return pump();
  }

  /* What the scoring stage did, in one line. A run that found no skill had nothing to
   * compare a posting with, so it says that instead of a count of postings "scored":
   * "2,254 postings carry a skill list and were scored" beside "0 skills found" is the
   * page claiming work it did not do. */
  function matchLine(event) {
    if (foundSkills === 0) {
      return 'No skill from the catalog appears in the CV, so no posting could be compared with it. '
        + num(event.scored) + ' postings carry a skill list and ' + num(event.unscored) + ' carry none.';
    }
    var detail = num(event.scored) + ' postings carry a skill list and were scored';
    if (event.eligible != null) {
      detail += '; ' + num(event.eligible) + ' of them asked for five or more skills and shared at least two with the CV, and the ' + num(event.shown) + ' shown are the best of those';
    } else {
      detail += '; the ' + num(event.shown) + ' closest are shown';
    }
    if (event.unscored) {
      detail += '. ' + num(event.unscored) + ' ' + plural(event.unscored, 'posting carries', 'postings carry')
        + ' no skills data, so ' + plural(event.unscored, 'it is', 'they are') + ' not scored.';
    }
    return detail;
  }

  /* One stage of the stream, printed as it arrives. */
  function onStage(event) {
    if (event.stage === 'read' && event.status === 'done') {
      var file = event.file || {};
      var bits = [
        num(event.characters) + ' characters',
        num(event.words) + ' words',
        (file.kind || 'text') + ' file',
      ];
      if (file.pages) bits.push(num(file.pages) + ' ' + plural(file.pages, 'page', 'pages'));
      finishStep('read', bits.join(' · '), 'done', event.ms);
      startStep('index', 'Loading the catalog the CV is matched against');
      return;
    }
    if (event.stage === 'index' && event.status === 'done') {
      finishStep('index', num(event.courses) + ' courses and ' + num(event.postings) + ' postings'
        + (event.ms ? '' : ' (already loaded)'), 'done', event.ms || null);
      startStep('skills', 'Finding the skills in the text');
      return;
    }
    if (event.stage === 'skill') {
      if (!steps.skills) startStep('skills', 'Finding the skills in the text');
      addFound('skills', event.skill);
      var row = steps.skills;
      if (row) {
        row.querySelector('.cvm-step-detail').textContent = num(event.count) + ' ' + plural(event.count, 'skill', 'skills') + ' found so far';
      }
      return;
    }
    if (event.stage === 'skills' && event.status === 'done') {
      foundSkills = Number(event.found) || 0;
      if (!steps.skills) startStep('skills', 'Finding the skills in the text');
      if (!event.found) {
        finishStep('skills', 'No skill from the catalog appears in this text, so there is nothing to match. That is the answer, not a failure.', 'done', event.ms);
      } else {
        finishStep('skills', num(event.found) + ' ' + plural(event.found, 'skill', 'skills') + ' found in the text', 'done', event.ms);
      }
      startStep('match', 'Scoring the postings against those skills');
      return;
    }
    if (event.stage === 'match' && event.status === 'done') {
      /* How many postings were actually in the running, not just how many were read:
       * "10 matches" over a catalogue of 2,832 reads as a thin site unless the page
       * says that 324 asked for a real skill list and these ten are the best of them. */
      finishStep('match', matchLine(event), 'done', event.ms);
      startStep('gaps', 'Pairing each missing skill with a course from the catalog');
      return;
    }
    if (event.stage === 'gaps' && event.status === 'done') {
      var line = num(event.gaps) + ' ' + plural(event.gaps, 'skill', 'skills') + ' the closest postings ask for and the CV does not show';
      if (foundSkills === 0) {
        /* With nothing compared there is no "closest posting" to have asked for anything. */
        line = 'No posting could be compared with this CV, so there is no gap to name and no course to offer.';
      } else if (event.gaps) {
        line += '; ' + num(event.withCourse) + ' ' + plural(event.withCourse, 'has', 'have') + ' a course in the catalog';
        if (event.withCourse < event.gaps) {
          line += ' and ' + num(event.gaps - event.withCourse) + ' ' + plural(event.gaps - event.withCourse, 'has', 'have') + ' none';
        }
      }
      finishStep('gaps', line, 'done', event.ms);
      return;
    }
  }

  /* The whole answer in one response, for a server without the stream route. */
  function analyzeOnce(form) {
    return fetch(HYT_CORE.apiBase() + '/cv/analyze', { method: 'POST', body: form, credentials: 'omit' })
      .then(function (res) {
        return res.json().then(function (payload) {
          if (!res.ok) throw new Error((payload && (payload.error || payload.message)) || ('The service answered ' + res.status + '.'));
          return payload;
        });
      });
  }

  function renderStages(result) {
    (result.stages || []).forEach(function (stage) {
      if (stage.id === 'read') {
        finishStep('read', num(stage.characters) + ' characters · ' + num(stage.words) + ' words', 'done', stage.ms);
      } else if (stage.id === 'index') {
        finishStep('index', num(stage.courses) + ' courses and ' + num(stage.postings) + ' postings', 'done', stage.ms);
      } else if (stage.id === 'skills') {
        foundSkills = Number(stage.found) || 0;
        finishStep('skills', num(stage.found) + ' ' + plural(stage.found, 'skill', 'skills') + ' found in the text', 'done', stage.ms);
      } else if (stage.id === 'match') {
        finishStep('match', matchLine(stage), 'done', stage.ms);
      } else if (stage.id === 'gaps') {
        finishStep('gaps', num(stage.gaps) + ' gaps, ' + num(stage.withCourse) + ' with a course', 'done', stage.ms);
      }
    });
  }

  /* ---- the report ------------------------------------------------------- */

  function render(result, meta) {
    var box = $('cvm-results');
    if (!box) return;
    box.hidden = false;

    var total = $('cvm-total');
    if (total) {
      total.hidden = false;
      total.textContent = 'Whole check: ' + num(result.tookMs || 0) + ' ms';
    }

    var skills = result.skills || [];
    var matches = result.matches || [];
    var gaps = result.gaps || [];
    var cat = result.catalogue || {};

    var summary = $('cvm-summary');
    if (summary) {
      var items = [
        ['Skills found', num(skills.length)],
        /* With no skill found, the number of postings that carry a skill list is still a
         * fact about the catalogue, and it is still worth printing. What it is not is a
         * count of postings scored, because nothing was scored. */
        skills.length
          ? ['Postings scored', num(result.postingsWithSkills || 0)]
          : ['Postings with a skill list', num(result.postingsWithSkills || 0)],
        ['Postings with no skills data', num(result.postingsWithoutSkills || 0)],
        ['Matches shown', num(matches.length)],
        ['Gaps', num(gaps.length)],
        ['Took', num(result.tookMs || 0) + ' ms'],
      ];
      summary.innerHTML = items.map(function (row) {
        /* The count is a figure and counts up when the summary is drawn (js/count-up.js); a row
           whose value carries a word, such as "12 ms", is left as it is. */
        return '<li><b class="hyt-count-figure">' + esc(row[1]) + '</b> <span>' + esc(row[0]) + '</span></li>';
      }).join('');
    }

    var fileLine = $('cvm-file-line');
    if (fileLine) {
      var f = result.file || {};
      var label = meta && meta.label ? String(meta.label) : '';
      var read = result.text ? num(result.text.characters) + ' characters read' : '';
      fileLine.textContent = [
        label,
        f.kind ? f.kind.toUpperCase() : 'text',
        f.pages ? num(f.pages) + ' ' + plural(f.pages, 'page', 'pages') : '',
        // the label already says the size for a pasted text or the sample, so it is not said twice
        label.indexOf('characters') >= 0 ? '' : read,
      ].filter(Boolean).join(' · ');
    }

    // skills
    var skillBox = $('cvm-skills');
    if (skillBox) {
      skillBox.innerHTML = '';
      if (!skills.length) {
        skillBox.innerHTML = '<p class="cvm-empty">The text was read and none of the skills the catalog knows appear in it, so nothing is scored against it. Nothing is shown rather than a made-up match.</p>';
      } else {
        skills.forEach(function (skill) {
          var chip = document.createElement('span');
          chip.className = 'cvm-chip is-have';
          chip.textContent = skill;
          skillBox.appendChild(chip);
        });
      }
    }

    // matches
    var list = $('cvm-matches');
    if (list) {
      list.innerHTML = '';
      if (!matches.length) {
        list.innerHTML = skills.length
          ? '<p class="cvm-empty">No posting came back for these skills. That happens when the CV names skills no posting in the catalog asks for.</p>'
          : '<p class="cvm-empty">No skill the catalog knows appears in this CV, so there was no posting to compare it with. A CV in another language, or one that describes its work in prose, reads this way.</p>';
      }
      matches.forEach(function (m) {
        var li = document.createElement('li');
        li.className = 'cvm-match';
        var chips = ''
          + (m.matchedSkills || []).slice(0, 8).map(function (s) { return '<span class="cvm-chip is-have">' + esc(s) + '</span>'; }).join('')
          + (m.missingSkills || []).slice(0, 8).map(function (s) { return '<span class="cvm-chip is-miss">' + esc(s) + '</span>'; }).join('');
        var kind = m.type === 'internship' ? 'Internship' : 'Job';
        // Where to check this row yourself: a job's id is its row in jobs-live.json (and the
        // jobs.id the seed writes), and an internship carries the catalogue's own id.
        var where = m.type === 'internship'
          ? (m.externalId ? 'opportunities id <code>' + esc(m.externalId) + '</code>' : 'internships row ' + esc(m.rowId))
          : 'jobs-live.json row <code>' + esc(m.rowId) + '</code>';
        var ids = 'posting <code>' + esc(m.id) + '</code> · ' + where;
        li.innerHTML = ''
          + '<div class="cvm-match-top">'
          + '  <span class="cvm-rank">' + esc(m.rank) + '</span>'
          + '  <div class="cvm-match-main">'
          + '    <a class="cvm-match-title" href="' + esc(m.applyUrl || '#') + '" target="_blank" rel="noopener noreferrer">' + esc(m.title) + '</a>'
          + '    <p class="cvm-match-meta">' + esc([m.company, m.location, kind].filter(Boolean).join(' · ')) + '</p>'
          + '    <p class="cvm-match-reason">' + esc(m.reason) + '</p>'
          + '  </div>'
          + '  <div class="cvm-score"><b>' + esc(m.matchScore) + '%</b>'
          + '    <span class="cvm-bar" aria-hidden="true"><i style="width:' + Math.max(0, Math.min(100, Number(m.matchScore) || 0)) + '%"></i></span>'
          + '  </div>'
          + '</div>'
          + (chips ? '<div class="cvm-chips">' + chips + '</div>' : '')
          + '<p class="cvm-ids">' + ids + '</p>';
        list.appendChild(li);
      });
    }

    // gaps
    var gapBody = $('cvm-gaps');
    if (gapBody) {
      gapBody.innerHTML = '';
      if (!gaps.length) {
        /* "The closest postings ask for nothing the CV is missing" is only true when there
         * are postings. With none, the table said something about rows that do not exist. */
        gapBody.innerHTML = matches.length
          ? '<tr><td colspan="3"><p class="cvm-empty">The closest postings ask for nothing the CV is missing, so there is no gap to close.</p></td></tr>'
          : '<tr><td colspan="3"><p class="cvm-empty">No posting could be compared with this CV, so there is no gap to name and no course to offer.</p></td></tr>';
      }
      gaps.forEach(function (gap) {
        var shownAskers = matches.filter(function (m) {
          return (m.missingSkills || []).indexOf(gap.skill) >= 0;
        }).length;
        var tr = document.createElement('tr');
        var course = gap.course;
        var basis = '';
        if (course && gap.courseMatch === 'skill') {
          basis = '<span class="cvm-gap-basis">Its own skill list names this skill'
            + (gap.courseSkill && gap.courseSkill.toLowerCase() !== String(gap.skill).toLowerCase()
              ? ' (as "' + esc(gap.courseSkill) + '")' : '')
            + '.</span>';
        } else if (course && gap.courseMatch === 'description') {
          basis = '<span class="cvm-gap-basis">Its description names it: '
            + (gap.courseEvidence ? '&ldquo;' + esc(gap.courseEvidence) + '&rdquo;' : 'it mentions the skill.')
            + '</span>';
        }
        /* The course name is the link, and it opens this site's own details page for that
         * course - the same details.html?type=course&id= every other course card on the site
         * uses - so "this gap, then this course" can be followed without leaving the
         * catalogue. A course with no catalogue id falls back to its own url rather than a
         * dead '#', and a course with neither is printed as text. */
        var courseHref = course && course.id
          ? 'details.html?type=course&id=' + encodeURIComponent(course.id)
          : (course && /^https?:\/\//i.test(String(course.url || '')) ? String(course.url) : '');
        var courseCell = course
          ? (courseHref
            ? '<a href="' + esc(courseHref) + '">' + esc(course.title) + '</a>'
            : '<span>' + esc(course.title) + '</span>')
            + '<span class="cvm-gap-provider">' + esc([course.provider, course.platform].filter(Boolean).join(' · ')) + '</span>'
            + basis
          : '<span class="cvm-gap-none">' + esc(gap.note || 'No course in the catalog teaches this specifically.') + '</span>';
        tr.innerHTML = ''
          + '<td>' + esc(gap.skill) + '</td>'
          /* The count is how many of the postings nearest the top ask for this skill. It is
           * not a share of the ten on this page - 29 postings asked for Frontend while ten
           * were shown - so the cell says the number and what it counts rather than printing
           * "29 of the 10", which was the page stating something false about its own run. */
          /* Which postings ask for it, exactly: how many in the near set, and how many of
           * those are among the ten on this page. "29 postings near the top" was true and
           * left a reader wondering where a gap came from when none of the ten named it. */
          + '<td class="cvm-count">' + esc(gap.wantedByPostings) + ' posting' + (Number(gap.wantedByPostings) === 1 ? '' : 's')
          + (shownAskers > 0
            ? ', ' + shownAskers + ' in the ten shown'
            : ', none in the ten shown')
          + '</td>'
          + '<td class="cvm-gap-course">' + courseCell + '</td>';
        gapBody.appendChild(tr);
      });
    }

    /* The catalogue ids the gap table used to print in its own column. Kept as the check's
     * record, folded into the card that already says what the check did, so a reader sees
     * the report and an engineer can still trace a row back to courses.id. */
    var runIds = $('cvm-run-ids');
    var runIdsList = $('cvm-run-ids-list');
    if (runIds && runIdsList) {
      var idRows = gaps.filter(function (g) { return g.course; }).map(function (g) {
        var c = g.course;
        return '<li>' + esc(g.skill) + ': <code>' + esc(c.id) + '</code>'
          + (c.rowId !== undefined && c.rowId !== null ? ' · courses.id <code>' + esc(c.rowId) + '</code>' : '')
          + '</li>';
      });
      runIdsList.innerHTML = idRows.join('');
      runIds.hidden = !idRows.length;
    }

    var gapNote = $('cvm-gap-note');
    if (gapNote) {
      /* With no gaps there is nothing to explain: "0 of 0 gaps have a course" above the
       * sentence that already says there is no gap was the page stating a fact about
       * nothing. */
      var withCourse = gaps.filter(function (g) { return g.course; }).length;
      gapNote.hidden = !gaps.length;
      gapNote.textContent = !gaps.length ? '' : withCourse + ' of ' + gaps.length + ' gaps have a course. '
        + 'A course is offered only when its own record names the skill and its title is about it - a product or a named practice, '
        + 'not a general capability - and the line under the course says what the offer rests on. ' + num(cat.coursesWithSkills || 0)
        + ' of the ' + num(cat.courses || 0) + ' course rows carry a skill list at all, so most offers rest on the description.';
    }
  }

  /* ---- the same check, run in this tab --------------------------------- */

  /* Where the catalogue came from and how old it is, from the data's own stamp - the
   * same counts.json the courses page reads - so the line cannot drift away from the
   * rows it describes. */
  function showProvenance() {
    var el = $('cvm-provenance');
    if (!el) return;
    fetch('../data/counts.json', { credentials: 'omit' })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (counts) {
        if (!counts) return;
        /* Two dates, and they are not the same date: counts.json is written from the
         * database and records the date of the data it counted, not when the export ran
         * (backend/lib/data-pipeline.js says so in its own words). The export labels
         * counts.generated "data dated" - the catalogue rows - and counts.jobsGenerated
         * "jobs dated" - the postings. Reading one field and calling it the snapshot is how
         * a page ends up printing the newest-looking date instead of the measured one, so
         * both are named and each is labelled with what it dates. */
        var coursesStamp = counts.generated || null;
        var jobsStamp = counts.jobsGenerated || null;
        var day = function (stamp) {
          if (!stamp) return null;
          try {
            return new Date(stamp + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
          } catch (err) { return null; }
        };
        var parts = [];
        if (day(coursesStamp)) parts.push('the courses are dated ' + day(coursesStamp));
        if (day(jobsStamp)) parts.push('the postings ' + day(jobsStamp));
        if (!parts.length) return;
        el.textContent = 'Catalogue: the rows that ship with this site - ' + parts.join(', and ')
          + '. The check compares your CV with those rows and nothing newer.';
        el.hidden = false;
      })
      .catch(function () { /* the note above already says the catalogue is shipped */ });
  }

  function loadLocalIndex() {
    if (localIndex) return localIndex;
    localIndex = fetch(LOCAL_INDEX_URL, { credentials: 'omit' })
      .then(function (res) {
        if (!res.ok) throw new Error('The catalog this page runs on (' + LOCAL_INDEX_URL + ') could not be loaded, so nothing can be scored.');
        return res.json();
      });
    return localIndex;
  }

  /* Runs the shipped engine over the shipped catalogue. Every event below is emitted
   * after the step it describes has finished, with the time that step took here. */
  function localAnalyse(text, meta) {
    var engine = window.CVEngine;
    if (!engine) return Promise.reject(new Error('The matching engine did not load, so nothing can be scored.'));
    var started = performance.now();
    var words = text.split(/\s+/).filter(Boolean).length;
    // The read time is the one the read actually took, counted from the moment the read
    // started rather than from here: pulling the text out of a PDF is the slowest thing a
    // browser run does, and a stage that said 0 ms would be the page under-reporting its
    // own work.
    var readMs = typeof (meta && meta.readMs) === 'number'
      ? meta.readMs
      : Math.round(performance.now() - started);
    var kind = (meta && meta.kind) || 'text';
    onStage({
      stage: 'read', status: 'done', ms: readMs,
      characters: text.length, words,
      file: { name: (meta && meta.name) || 'pasted text', kind: kind },
    });
    var tIndex = performance.now();
    return loadLocalIndex().then(function (doc) {
      var index = engine.analyse.buildIndex(doc);
      var indexMs = Math.round(performance.now() - tIndex);
      onStage({ stage: 'index', status: 'done', ms: indexMs, courses: doc.totals.courses, postings: index.postings.length });
      // The stages are timed with performance.now(), which counts from page load; the run
      // reports tookMs against the wall clock, so hand it a wall-clock start that keeps
      // the time already spent in this function.
      var elapsed = Math.round(performance.now() - started);
      return engine.analyse.run({
        text: text,
        file: { name: (meta && meta.name) || 'pasted text', kind: kind },
        index: index,
        mode: 'browser',
        readMs: readMs,
        indexMs: indexMs,
        startedAt: Date.now() - elapsed,
        emit: onStage,
      });
    });
  }

  /* runLocal takes the text however it arrives - already in hand, or read out of a file by
   * js/cv-text.js in this tab - so the read stage is the same stage on both paths, timed
   * from the moment its row appears. A read that fails rejects with the sentence the page
   * should print, and that sentence lands on the read row rather than vanishing. */
  function runLocal(getText, meta) {
    document.documentElement.setAttribute('data-cvm-run', 'called');
    if (busy) return;
    setBusy(true);
    resetLog();
    var err = $('cvm-error');
    if (err) { err.hidden = true; err.textContent = ''; }
    startStep('read', 'Reading the text of the CV');
    var readRow = steps.read;
    if (readRow && meta && meta.label) {
      readRow.querySelector('.cvm-step-detail').textContent = meta.label;
    }
    var readStarted = performance.now();
    Promise.resolve().then(getText).then(function (read) {
      var readMs = Math.round(performance.now() - readStarted);
      var text = typeof read === 'string' ? read : (read && read.text) || '';
      var kind = (read && read.kind) || (meta && meta.kind) || 'text';
      return localAnalyse(text, {
        label: meta && meta.label,
        name: meta && meta.name,
        kind: kind,
        readMs: readMs,
      }).then(function (result) {
        render(result, meta);
        /* the run is kept on the account, because the dashboard's CV panel and this page's
           figures read the stored record and nothing else: a check that lived only in this tab
           showed one number here and another there, and was gone on the next load */
        storeOnAccount(text, result, (meta && meta.name) || (read && read.name) || 'cv.txt');
      });
    }).catch(function (failure) {
      var row = steps.read || startStep('read', 'The check');
      if (row) {
        row.dataset.state = 'failed';
        var detail = row.querySelector('.cvm-step-detail');
        if (detail) detail.textContent = (failure && failure.message) || 'The check did not finish.';
      }
      if (err) {
        err.hidden = false;
        err.textContent = (failure && failure.message) || 'The check did not finish, so nothing is shown.';
      }
    }).then(function () {
      setBusy(false);
    });
  }

  /* ---- the run, kept on the account ------------------------------------ */

  /* Same route the dashboard writes, with the same fields: PUT /auth/cv keeps the text, the
   * score, the scale and the skills, and every surface that shows a CV number reads it back
   * from there. A run that is not stored is a number in one tab. */
  /* The record this page writes is the text, the score, the scale and the skills. The file is
     not sent from here: this page reads it (in this tab, or on the server for the analysis) and
     then writes the record alone, which is why the panel says "the name is kept; this check was
     run without the file itself" when the account holds no bytes for it. The dashboard's own card
     is the surface that keeps the document. */
  function storeOnAccount(text, result, fileName, file) {
    var token = '';
    try { token = window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || ''; } catch (e) { return; }
    if (!token || !result) return;
    if (!text && !file) return;
    var name = String(fileName || (file && file.name) || 'cv.txt').slice(0, 160);
    var fields = {
      fileName: name,
      score: typeof result.atsScore === 'number' ? result.atsScore : null,
      max: 100,
      skills: Array.isArray(result.skills) ? result.skills : [],
      postings: Number(result.postingsWithSkills) || 0,
      gaps: Array.isArray(result.gaps) ? result.gaps.length : null,
      /* the size of the vocabulary the check matched against: the card needs it to tell "we did not
         recognise your skills" from "you listed none" */
      vocabSize: result.catalogue && Number.isFinite(Number(result.catalogue.skills)) ? Number(result.catalogue.skills) : null,
    };
    var request;
    if (file && typeof FormData !== 'undefined') {
      var form = new FormData();
      form.append('file', file, file.name || name);
      Object.keys(fields).forEach(function (key) {
        var value = fields[key];
        if (value === null || value === undefined) return;
        form.append(key, key === 'skills' ? JSON.stringify(value) : String(value));
      });
      /* No Content-Type: the browser writes it with the boundary the body actually uses. */
      request = { method: 'PUT', headers: { Authorization: 'Bearer ' + token }, body: form };
    } else {
      var payload = Object.assign({ text: String(text || '') }, fields);
      request = {
        method: 'PUT',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      };
    }
    fetch(HYT_CORE.apiBase() + '/auth/cv', request).then(function (res) {
      if (!res.ok) { sayNotStored('the account answered ' + res.status); return; }
      document.dispatchEvent(new CustomEvent('hyt:cv-stored'));
    }).catch(function () { sayNotStored('the account could not be reached'); });
  }

  /* A run the account did not keep is said, in the dashboard's own words: "Not saved: ...". This
     used to return on a failed write and say nothing, so a signed-in reader was told the result
     was kept on their account and found it gone on the next load. */
  function sayNotStored(why) {
    var line = document.getElementById('cvm-stored');
    if (!line) return;
    line.textContent = 'Not saved: ' + why + '. The check is in this tab only, so it is not here when you come back.';
    line.hidden = false;
  }

  /* ---- the page's own states ------------------------------------------- */

  function showNeedsServer() {
    var box = $('cvm-needs-server');
    if (box) box.hidden = false;
    var form = $('cvm-form');
    if (form) form.hidden = true;
  }

  function pickFile(file) {
    if (!file) return;
    var err = $('cvm-error');
    if (file.size > MAX_BYTES) {
      if (err) {
        err.hidden = false;
        err.textContent = 'That file is ' + bytes(file.size) + '. The limit is 5 MB, so it was not sent. Export a smaller PDF and try again.';
      }
      return;
    }
    if (hasServer()) {
      var form = new FormData();
      form.append('file', file, file.name);
      run(form, { label: describeFile(file) });
      return;
    }
    // The static site has no server to read the file, so the file is read here, by
    // js/cv-text.js: the same reader the student page and the profile card already use.
    runLocal(function () { return textFromFile(file); }, {
      label: describeFile(file),
      name: file.name,
      kind: extOf(file.name),
    });
  }

  function extOf(name) {
    var parts = String(name || '').split('.');
    return parts.length > 1 ? parts.pop().toLowerCase() : '';
  }

  /* The text of a file, read in this tab. js/cv-text.js does the work: UTF-8 for a text
   * file, the document inside a DOCX, and for a PDF the text operators inside its own
   * streams, each font decoded with its own table. Nothing is uploaded.
   *
   * A read that cannot happen rejects with the sentence to print, because "it failed" is
   * not an answer: a scan, an unsupported format and a browser too old to decompress are
   * three different things and a reader can act on each one. */
  function textFromFile(file) {
    var reader = window.hytCvText;
    if (!reader || typeof reader.fromFile !== 'function') {
      return Promise.reject(new Error('This page did not load its CV reader, so ' + file.name
        + ' was not read. Paste the text of the CV below and the check still runs.'));
    }
    var kind = extOf(file.name);
    if (kind === 'doc') {
      // the same sentence the server's reader gives a legacy Word file, because the answer
      // to it is the same here: this format has no readable text for either path
      return Promise.reject(new Error('Legacy .doc files are not supported. Save the file as .docx or PDF and try again.'));
    }
    if (kind === 'pdf' && typeof DecompressionStream === 'undefined') {
      return Promise.reject(new Error('This browser cannot decompress the text inside a PDF, so '
        + file.name + ' was not read. A current Chrome, Edge, Firefox or Safari can read it here, '
        + 'and a TXT or a pasted CV works in this one.'));
    }
    return Promise.resolve(reader.fromFile(file)).then(function (read) {
      if (read && read.text) return read;
      if (read && read.reason === 'type') {
        throw new Error(file.name + ' is a .' + (read.kind || kind)
          + ' file. This page reads PDF, DOCX, TXT and MD, so export the CV to one of those and try again.');
      }
      throw new Error(file.name + ' was opened and carried no text, which is what a scan or a photo of a CV'
        + ' looks like. Export a text-based PDF or a DOCX, or paste the text of the CV below.');
    });
  }

  function useSample() {
    document.documentElement.setAttribute('data-cvm-sample', 'start');
    var button = $('cvm-sample-btn');
    if (button) button.disabled = true;
    if (!hasServer()) {
      loadLocalIndex().then(function (doc) {
        var text = doc && doc.sample && doc.sample.text;
        if (!text) throw new Error('This build did not ship the sample CV.');
        document.documentElement.setAttribute('data-cvm-sample', 'payload:ok');
        runLocal(function () { return text; }, { label: 'built-in sample CV (' + num(text.length) + ' characters)', name: doc.sample.name || 'sample.txt', kind: 'text' });
      }).catch(function (e) {
        var err = $('cvm-error');
        if (err) { err.hidden = false; err.textContent = (e && e.message) || 'The sample CV could not be loaded.'; }
      }).then(function () { if (button) button.disabled = false; });
      return;
    }
    fetch(HYT_CORE.apiBase() + '/cv/sample', { credentials: 'omit' })
      .then(function (res) { return res.json(); })
      .then(function (payload) {
        document.documentElement.setAttribute('data-cvm-sample', 'payload:' + (payload ? 'ok' : 'null'));
        var text = payload && payload.sample && payload.sample.text;
        if (!text) throw new Error('This server did not return a sample CV.');
        var form = new FormData();
        form.append('text', text);
        run(form, { label: 'built-in sample CV (' + num(text.length) + ' characters)' });
      })
      .catch(function (e) {
        var err = $('cvm-error');
        if (err) { err.hidden = false; err.textContent = (e && e.message) || 'The sample CV could not be loaded.'; }
      })
      .then(function () { if (button) button.disabled = false; });
  }

  function usePastedText() {
    var box = $('cvm-paste-text');
    var text = box ? String(box.value || '').trim() : '';
    var err = $('cvm-error');
    if (!text) {
      if (err) { err.hidden = false; err.textContent = 'Paste the CV text first, then press this.'; }
      return;
    }
    if (!hasServer()) {
      runLocal(function () { return text; }, { label: 'pasted text · ' + num(text.length) + ' characters', name: 'pasted text', kind: 'text' });
      return;
    }
    var form = new FormData();
    form.append('text', text);
    run(form, { label: 'pasted text · ' + num(text.length) + ' characters' });
  }

  function init() {
    /* Two ways to run the same check: the server when there is one behind the page, and
     * the shipped engine in this tab when there is not. With neither, the page says so. */
    var server = hasServer();
    var local = !server && !!window.CVEngine;
    document.documentElement.setAttribute('data-cvm-mode', server ? 'server' : (local ? 'browser' : 'none'));
    if (!server && !local) {
      showNeedsServer();
      return;
    }
    if (local) {
      var note = $('cvm-local-note');
      if (note) note.hidden = false;
      var hint = $('cvm-drop-hint');
      if (hint) hint.textContent = 'PDF, DOCX or TXT · up to 5 MB · read in this browser';
      showProvenance();
    } else {
      var serverHint = $('cvm-drop-hint');
      if (serverHint) serverHint.textContent = 'PDF, DOCX or TXT · up to 5 MB · read on the server';
    }

    var drop = $('cvm-drop');
    var input = $('cvm-file');
    if (drop && input) {
      ['dragenter', 'dragover'].forEach(function (type) {
        drop.addEventListener(type, function (e) { e.preventDefault(); drop.classList.add('is-over'); });
      });
      ['dragleave', 'drop'].forEach(function (type) {
        drop.addEventListener(type, function (e) { e.preventDefault(); drop.classList.remove('is-over'); });
      });
      drop.addEventListener('drop', function (e) {
        var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) pickFile(file);
      });
      input.addEventListener('change', function () {
        var file = input.files && input.files[0];
        if (file) pickFile(file);
      });
      /* The drop zone is a label, so a press anywhere in it opens the picker. The Browse button
       * inside it is the same control drawn as a button, which is what the rest of the site's
       * secondary actions look like: it opens the picker itself and stops there, so the label
       * does not open it a second time. */
      var browse = $('cvm-browse-btn');
      if (browse) {
        browse.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          input.click();
        });
      }
    }

    var sample = $('cvm-sample-btn');
    if (sample) sample.addEventListener('click', useSample);

    var textBtn = $('cvm-text-btn');
    if (textBtn) textBtn.addEventListener('click', usePastedText);

    /* ?sample=1 runs the built-in sample CV on load. It is the same request the button
     * makes, and it is what a demo or a screenshot opens, so nothing has to be clicked. */
    var params = new URLSearchParams(window.location.search);
    if (params.get('sample') === '1') useSample();
  }

  function start() {
    document.documentElement.setAttribute('data-cvm-init', '1');
    try {
      init();
    } catch (err) {
      // A page that breaks before it draws anything still has to say so.
      var box = document.getElementById('cvm-error');
      if (box) {
        box.hidden = false;
        box.textContent = 'This page could not set itself up: ' + String((err && err.message) || err);
      }
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})(window, document);
