/**
 * HuntYourTrack — CV check.
 *
 * Reads the text out of a CV in the browser (js/cv-text.js), sends that text to the
 * matching service (POST /api/v1/cv/analyze, JSON {"text": ...}), then shows the
 * skills it found, the postings it scores best,
 * and a course for each missing skill.
 *
 * Rules this file keeps:
 *  - nothing is invented: every number shown comes from the service or from the
 *    shipped counts file, and a posting without a working URL is not shown;
 *  - a failure is printed as the service phrased it, never smoothed over;
 *  - the page never scores anything locally, so "no API" means "not scored".
 */
(function () {
/* data lives beside the page tree: pages/*.html sit one level down, root pages do not */
var HYT_DATA_BASE = (function () { return /\/pages\//.test(location.pathname) ? '../data/' : 'data/'; })();
    'use strict';

    var API = (function () {
        var base = window.HYT_API_BASE;
        if (base === undefined || base === null || base === '') base = '/api/v1';
        return String(base).replace(/\/+$/, '');
    })();

    var LIMIT_BYTES = 5 * 1024 * 1024;
    var OK_EXT = ['pdf', 'docx', 'txt'];

    var el = {};
    ['drop', 'pick', 'sample', 'file', 'progress', 'progressLine', 'steps', 'cancel',
     'error', 'errorTitle', 'errorBody', 'retry', 'errorSample', 'results',
     'fileLine', 'skills', 'skillNote', 'matches', 'matchNote', 'learn', 'learnNote',
     'learnBlock'].forEach(function (id) {
        el[id] = document.getElementById('hyt-cv-' + id.replace(/[A-Z]/g, function (m) { return '-' + m.toLowerCase(); }));
    });

    var counts = null;
    var skillCourses = null;
    var current = null;      // {file, name}
    var controller = null;
    var timers = [];

    function esc(s) {
        return String(s === null || s === undefined ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function bytes(n) {
        if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB';
        return Math.max(1, Math.round(n / 1024)) + ' KB';
    }

    function num(n) {
        return Number(n).toLocaleString('en-US');
    }

    function loadCounts() {
        if (counts) return Promise.resolve(counts);
        return (window.HYT_FETCH_RESP ? window.HYT_FETCH_RESP : fetch)(HYT_DATA_BASE + 'counts.json')
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (j) { counts = j || {}; return counts; })
            .catch(function () { counts = {}; return counts; });
    }

    function loadSkillCourses() {
        if (skillCourses) return Promise.resolve(skillCourses);
        return fetch(HYT_DATA_BASE + 'skill-courses.json')
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (j) { skillCourses = (j && j.skills) || {}; return skillCourses; })
            .catch(function () { skillCourses = {}; return skillCourses; });
    }

    function clearTimers() { timers.forEach(clearTimeout); timers = []; }

    function show(which) {
        ['progress', 'error', 'results'].forEach(function (k) { if (el[k]) el[k].hidden = k !== which; });
        if (which === 'progress') { if (el.error) el.error.hidden = true; if (el.results) el.results.hidden = true; }
    }

    function hideAll() {
        if (el.progress) el.progress.hidden = true;
        if (el.error) el.error.hidden = true;
        if (el.results) el.results.hidden = true;
    }

    // ---- progress copy: words, and only the numbers we actually have --------
    function startProgress() {
        el.steps.innerHTML = '';
        el.progressLine.textContent = 'Reading your CV…';
        show('progress');
        clearTimers();
        loadCounts().then(function (c) {
            var jobs = Number(c.jobs) || 0;
            var interns = Number(c.internships) || 0;
            var line = (jobs && interns)
                ? 'Matching against ' + num(jobs) + ' jobs and ' + num(interns) + ' internships…'
                : 'Matching against the postings in the catalogue…';
            timers.push(setTimeout(function () {
                if (el.progress.hidden) return;
                el.progressLine.textContent = line;
                addStep('Your CV was read. Comparing it with every posting the catalogue holds.');
            }, 900));
        });
        timers.push(setTimeout(function () {
            if (el.progress.hidden) return;
            addStep('Ranking the postings by how much of each one your CV already covers.');
        }, 4200));
        timers.push(setTimeout(function () {
            if (el.progress.hidden) return;
            addStep('Still working. A long CV or a slow service takes a few seconds more.');
        }, 11000));
    }

    function addStep(text) {
        var li = document.createElement('li');
        li.textContent = text;
        el.steps.appendChild(li);
    }

    // ---- failures -----------------------------------------------------------
    function fail(title, body, opts) {
        clearTimers();
        el.errorTitle.textContent = title;
        el.errorBody.textContent = body;
        el.errorSample.hidden = !!(opts && opts.noSample);
        el.error.hidden = false;
        el.progress.hidden = true;
        el.results.hidden = true;
        if (el.error && el.error.scrollIntoView) el.error.scrollIntoView({ block: 'nearest' });
    }

    // A document may only be called a scan when the service says it found no text in it.
    function textSeen(payload) {
        if (!payload || typeof payload !== 'object') return null;
        var keys = ['textChars', 'characters', 'chars', 'textLength', 'extractedChars', 'textSize'];
        for (var i = 0; i < keys.length; i++) {
            if (typeof payload[keys[i]] === 'number') return payload[keys[i]];
        }
        if (typeof payload.text === 'string') return payload.text.trim().length;
        if (typeof payload.extractedText === 'string') return payload.extractedText.trim().length;
        if (payload.extraction && typeof payload.extraction === 'object') {
            var e = payload.extraction;
            if (typeof e.chars === 'number') return e.chars;
            if (typeof e.text === 'string') return e.text.trim().length;
        }
        return null;
    }

    function noSkillsBody(payload) {
        var chars = textSeen(payload);
        if (chars === 0) return 'The service found no text in this document, so there was nothing to score. A scan or a photo needs a text layer: export a text-based PDF (or a DOCX) and try again.';
        if (typeof chars === 'number' && chars > 0) return 'The service read ' + num(chars) + ' characters of this document and recognised none of the skills it looks for. Nothing is shown rather than a made-up score.';
        return 'The service read this document but recognised none of the skills it looks for. Nothing is shown rather than a made-up score.';
    }

    function serviceWhere() {
        return API.indexOf('http') === 0 ? API : location.origin + API;
    }

    function serverMessage(payload, fallback) {
        if (!payload) return fallback;
        var m = payload.message || payload.error || payload.detail || payload.reason;
        if (Array.isArray(m)) m = m.join(' ');
        return (typeof m === 'string' && m.trim()) ? m.trim() : fallback;
    }

    // ---- normalising whatever the service sends ----------------------------
    function asList(v) {
        if (!v) return [];
        if (Array.isArray(v)) return v;
        if (typeof v === 'object') return Object.keys(v).map(function (k) { return v[k]; });
        return [];
    }

    function skillName(s) {
        if (!s) return '';
        if (typeof s === 'string') return s.trim();
        return String(s.name || s.skill || s.label || s.keyword || s.title || '').trim();
    }

    function skillList(v) {
        return asList(v).map(skillName).filter(Boolean);
    }

    function scorePct(v) {
        var n = Number(v);
        if (!isFinite(n)) return null;
        if (n > 0 && n <= 1) n = n * 100;
        return Math.max(0, Math.min(100, Math.round(n)));
    }

    function urlOf(o) {
        var u = o.applyUrl || o.apply_url || o.applyLink || o.url || o.link || o.externalUrl || o.applicationUrl;
        if (!u || typeof u !== 'string') return '';
        u = u.trim();
        return /^https?:\/\//i.test(u) ? u : '';
    }

    function normMatch(o, kind) {
        if (!o || typeof o !== 'object') return null;
        var url = urlOf(o);
        if (!url) return null;                       // a posting with no working URL is not shown
        return {
            title: String(o.title || o.role || o.jobTitle || o.position || o.name || 'Untitled posting').trim(),
            company: String(o.company || o.employer || o.organization || o.organisation || o.provider || o.hiringOrganization || '').trim(),
            location: String(o.location || o.city || o.country || o.place || '').trim(),
            kind: kind || (String(o.type || o.kind || '').toLowerCase().indexOf('intern') === 0 ? 'Internship' : 'Job'),
            score: scorePct(o.score !== undefined ? o.score : (o.matchScore !== undefined ? o.matchScore : (o.match !== undefined ? o.match : o.percentage))),
            matched: skillList(o.matchedSkills || o.matched || o.skillsMatched || o.have),
            missing: skillList(o.missingSkills || o.missing || o.skillsMissing || o.gaps),
            url: url
        };
    }

    function normalize(payload) {
        payload = payload || {};
        var skills = skillList(payload.skills || payload.foundSkills || payload.matchedSkills || payload.keywords || payload.detectedSkills);

        var rawMatches = [];
        ['matches', 'topMatches', 'jobs', 'results', 'opportunities', 'postings'].forEach(function (k) {
            if (Array.isArray(payload[k])) rawMatches = rawMatches.concat(payload[k].map(function (o) { return normMatch(o); }));
        });
        if (Array.isArray(payload.internships)) rawMatches = rawMatches.concat(payload.internships.map(function (o) { return normMatch(o, 'Internship'); }));
        var seen = {};
        var matches = rawMatches.filter(function (m) {
            if (!m) return false;
            var key = (m.title + '|' + m.company).toLowerCase();
            if (seen[key]) return false;
            seen[key] = 1;
            return true;
        }).sort(function (a, b) { return (b.score === null ? -1 : b.score) - (a.score === null ? -1 : a.score); }).slice(0, 10);

        var learn = [];
        asList(payload.learnNext || payload.learning || payload.recommendations || payload.courses).forEach(function (o) {
            if (!o) return;
            if (typeof o === 'string') { learn.push({ skill: o, course: null }); return; }
            var course = o.course || o.courseSuggestion || o;
            var curl = course.url || course.enrollmentUrl || course.link || o.courseUrl || o.url || '';
            learn.push({
                skill: String(o.skill || o.missingSkill || o.name || course.skill || '').trim(),
                course: (course.title || o.courseTitle) ? {
                    title: String(course.title || o.courseTitle || '').trim(),
                    provider: String(course.provider || o.courseProvider || course.platform || '').trim(),
                    url: /^https?:\/\//i.test(String(curl)) ? String(curl).trim() : ''
                } : null
            });
        });

        var missingTop = skillList(payload.missingSkills || payload.missing || payload.gaps);
        return {
            skills: skills,
            matches: matches,
            learn: learn.filter(function (l) { return l.skill || (l.course && l.course.title); }),
            missing: missingTop,
            counts: {
                postings: Number(payload.scanned || payload.postings || payload.candidates || payload.catalogSize) || null,
                matches: Number(payload.totalMatches || payload.matchCount) || null
            }
        };
    }

    // ---- rendering ---------------------------------------------------------
    function courseFor(skill) {
        if (!skillCourses) return null;
        var want = skill.toLowerCase().replace(/[^a-z0-9+#. ]/g, '').trim();
        var keys = Object.keys(skillCourses);
        for (var i = 0; i < keys.length; i++) {
            var k = keys[i].toLowerCase().replace(/[^a-z0-9+#. ]/g, '').trim();
            if (k === want) return skillCourses[keys[i]];
        }
        // A prefix match is only safe on whole words and on names long enough to mean something:
        // "Go" must not be handed a Google Cloud course.
        for (var j = 0; j < keys.length; j++) {
            var k2 = keys[j].toLowerCase().replace(/[^a-z0-9+#. ]/g, '').trim();
            if (!want || want.length < 4 || k2.length < 4) continue;
            if (k2.indexOf(want + ' ') === 0 || want.indexOf(k2 + ' ') === 0) return skillCourses[keys[j]];
        }
        return null;
    }

    function render(result, label) {
        clearTimers();
        el.progress.hidden = true;
        el.error.hidden = true;
        el.results.hidden = false;

        var bits = [label];
        if (result.skills.length) bits.push(num(result.skills.length) + (result.skills.length === 1 ? ' skill found' : ' skills found'));
        if (result.counts.postings) bits.push('scored against ' + num(result.counts.postings) + ' postings');
        el.fileLine.textContent = bits.filter(Boolean).join(' · ');

        // skills
        el.skills.innerHTML = '';
        if (result.skills.length) {
            el.skillNote.textContent = 'These are the skills the service recognised in the document.';
            result.skills.forEach(function (s) {
                var chip = document.createElement('span');
                chip.className = 'hyt-cv-chip';
                chip.textContent = s;
                el.skills.appendChild(chip);
            });
        } else {
            el.skillNote.textContent = 'The service did not name any skills it recognised in this document.';
        }

        // matches
        el.matches.innerHTML = '';
        if (!result.matches.length) {
            el.matchNote.textContent = 'No posting in the catalogue came back with a working apply link for this CV, so nothing is listed rather than shown as a placeholder.';
        } else {
            el.matchNote.textContent = 'Scored by the matching service against the postings in the catalogue. Every row opens the application in a new tab.';
            result.matches.forEach(function (m, i) {
                var li = document.createElement('li');
                li.className = 'hyt-cv-match';
                var pct = m.score === null ? null : m.score;
                var chips = '';
                m.matched.slice(0, 6).forEach(function (s) { chips += '<span class="hyt-cv-mini is-have">' + esc(s) + '</span>'; });
                m.missing.slice(0, 6).forEach(function (s) { chips += '<span class="hyt-cv-mini is-miss">' + esc(s) + '</span>'; });
                li.innerHTML =
                    '<div class="hyt-cv-match-head">' +
                        '<span class="hyt-cv-rank">' + (i + 1) + '</span>' +
                        '<div class="hyt-cv-match-id">' +
                            '<a class="hyt-cv-match-title" href="' + esc(m.url) + '" target="_blank" rel="noopener noreferrer">' + esc(m.title) + '</a>' +
                            '<p class="hyt-cv-match-meta">' + [esc(m.company), esc(m.location), esc(window.HYT_LABELS ? window.HYT_LABELS.text(m.kind) : m.kind)].filter(Boolean).join(' · ') + '</p>' +
                        '</div>' +
                        '<div class="hyt-cv-score' + (pct === null ? ' is-unknown' : '') + '">' +
                            '<span class="hyt-cv-score-num">' + (pct === null ? '—' : pct + '%') + '</span>' +
                            '<span class="hyt-cv-score-bar"><i style="width:' + (pct === null ? 0 : pct) + '%"></i></span>' +
                        '</div>' +
                    '</div>' +
                    (chips ? '<div class="hyt-cv-match-chips">' + chips + '</div>' : '') +
                    '<div class="hyt-cv-match-foot">' +
                        '<a class="hyt-cv-apply" href="' + esc(m.url) + '" target="_blank" rel="noopener noreferrer">Apply' +
                            '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg>' +
                        '</a>' +
                    '</div>';
                el.matches.appendChild(li);
            });
        }

        // learn next
        el.learn.innerHTML = '';
        var plan = result.learn.slice();
        var needLookup = plan.filter(function (l) { return !l.course; }).map(function (l) { return l.skill; });
        if (!plan.length && result.missing.length) {
            plan = result.missing.map(function (s) { return { skill: s, course: null }; });
            needLookup = plan.map(function (l) { return l.skill; });
        }
        if (!plan.length) {
            el.learnBlock.hidden = true;
        } else {
            el.learnBlock.hidden = false;
            el.learnNote.textContent = 'One course from the catalogue for each skill the postings asked for and your CV did not show.';
            var paint = function () {
                el.learn.innerHTML = '';
                plan.forEach(function (l) {
                    var c = l.course || courseFor(l.skill);
                    var row = document.createElement('div');
                    row.className = 'hyt-cv-learn-row';
                    var right;
                    if (c && c.url) {
                        right = '<a class="hyt-cv-learn-course" href="' + esc(c.url) + '" target="_blank" rel="noopener noreferrer">' + esc(c.title) + '</a>' +
                                '<span class="hyt-cv-learn-prov">' + esc(c.provider || '') + '</span>';
                    } else if (c && c.title) {
                        right = '<span class="hyt-cv-learn-course">' + esc(c.title) + '</span><span class="hyt-cv-learn-prov">' + esc(c.provider || '') + '</span>';
                    } else {
                        right = '<span class="hyt-cv-learn-none">No course in the catalogue lists this skill yet.</span>';
                    }
                    row.innerHTML = '<span class="hyt-cv-learn-skill">' + esc(l.skill || 'Skill') + '</span><span class="hyt-cv-learn-right">' + right + '</span>';
                    el.learn.appendChild(row);
                });
            };
            if (needLookup.length) loadSkillCourses().then(paint); else paint();
        }
    }

    // ---- the request -------------------------------------------------------
    // The matching service takes text (POST /cv/analyze, JSON {"text": "..."}), so the
    // text is read out of the file here first and only the text is sent. A file that carries
    // no text is the only case that may be called a scan.
    function analyze(file, label, isSample) {
        if (controller) controller.abort();
        controller = new AbortController();
        var run = (current = { file: file, label: label });
        startProgress();
        el.progressLine.textContent = 'Reading the text out of ' + label + '\u2026';

        var reader = window.hytCvText;
        if (!reader) {
            fail('This page did not load its reader',
                'Nothing has been scored: the page could not load the code that reads a CV, so ' + label + ' was not read.');
            return;
        }

        reader.fromFile(file).then(function (read) {
            if (current !== run) return;
            if (!read.text) {
                if (read.reason === 'type') {
                    fail('That file type is not read', 'This is a .' + (read.kind || '') + ' file. The check reads PDF, DOCX and TXT, so export the CV to one of those and try again.');
                    return;
                }
                fail('No text in this document',
                    'Nothing has been scored. The file was read but carried no text in it, which is what a scan or a photo of a CV looks like. Export a text-based PDF (or a DOCX) and try again.');
                return;
            }
            el.progressLine.textContent = 'Scoring ' + num(read.text.length) + ' characters against the postings\u2026';
            return reader.score(read.text).then(function (payload) {
                if (current !== run) return;
                var result = normalize(payload);
                if (!result.skills.length) {
                    var msg = serverMessage(payload, '');
                    fail('No skills we recognise',
                        (msg ? msg + ' ' : '') + 'The CV was read (' + num(read.text.length) + ' characters) and the service recognised none of the skills it looks for. Nothing is shown rather than a made-up score.',
                        { noSample: false });
                    return;
                }
                render(result, label);
            }, function (err) {
                if (current !== run) return;
                if (err && err.kind === 'service') {
                    fail('The matching service is not running here',
                        'Nothing has been scored. The CV text was read on this page, but the request to ' + serviceWhere() + '/cv/analyze came back as a web page instead of a result, so no matching service is behind it. Every other page of the site works without it.');
                    return;
                }
                if (err && err.kind === 'status') {
                    fail('The service answered ' + err.status,
                        serverMessage(err.payload, 'Nothing has been scored for this CV. The service returned status ' + err.status + ' and no message.'));
                    return;
                }
                fail('The matching service did not answer',
                    'Nothing has been scored. The CV text was read on this page, but the request to ' + serviceWhere() + '/cv/analyze did not come back.');
            });
        });
    }

    function handleFile(file) {
        if (!file) return;
        var name = file.name || 'cv';
        var ext = (name.split('.').pop() || '').toLowerCase();
        if (OK_EXT.indexOf(ext) === -1) {
            fail('That file type is not read', 'This is a .' + ext + ' file. The check reads PDF, DOCX and TXT, so export the CV to one of those and try again.');
            return;
        }
        if (file.size > LIMIT_BYTES) {
            fail('That file is too big', 'The file is ' + bytes(file.size) + ' and the limit is 5 MB. Compress it or upload a shorter version.');
            return;
        }
        if (!file.size) {
            fail('That file is empty', 'The file has no bytes in it, so there is nothing to read. Choose the exported CV again.');
            return;
        }
        analyze(file, name, false);
    }

    // ---- sample ------------------------------------------------------------
    function loadSample() {
        if (controller) controller.abort();
        controller = new AbortController();
        startProgress();
        el.progressLine.textContent = 'Fetching the sample CV…';
        fetch(API + '/cv/sample', { signal: controller.signal })
            .then(function (res) {
                if (!res.ok) throw new Error('sample:' + res.status);
                var ct = res.headers.get('content-type') || '';
                if (ct.indexOf('json') >= 0) {
                    return res.json().then(function (j) {
                        if (j && (j.skills || j.matches || j.topMatches)) return { result: j, label: (j.fileName || 'Sample CV') };
                        var inner = j && j.sample && typeof j.sample === 'object' ? j.sample : null;
                        var text = j && (j.text || j.cv || j.content) || (inner && (inner.text || inner.content)) || '';
                        if (!text) throw new Error('sample:shape');
                        var sampleName = (j && j.fileName) || (inner && inner.filename) || 'Sample CV.txt';
                        return { file: new File([text], sampleName, { type: 'text/plain' }), label: sampleName };
                    });
                }
                return res.blob().then(function (b) {
                    var name = 'Sample CV';
                    var cd = res.headers.get('content-disposition') || '';
                    var m = /filename="?([^";]+)"?/i.exec(cd);
                    if (m) name = m[1];
                    if (!/\.[a-z0-9]+$/i.test(name)) name += ct.indexOf('pdf') >= 0 ? '.pdf' : '.txt';
                    // a web page where a CV belongs means the service is not behind this URL:
                    // running it as a CV would blame the document for our own gap
                    if (ct.indexOf('html') >= 0) throw new Error('sample:html');
                    return b.slice(0, 8).arrayBuffer().then(function (buf) {
                        var head = new Uint8Array(buf);
                        if (String.fromCharCode(head[0] || 0) === '<') throw new Error('sample:html');
                        return { file: new File([b], name, { type: ct || 'application/octet-stream' }), label: name };
                    });
                });
            })
            .then(function (r) {
                if (r.result) { render(normalize(r.result), r.label); return; }
                analyze(r.file, r.label, true);
            })
            .catch(function (err) {
                if (err && err.name === 'AbortError') return;
                var m = String(err && err.message || '');
                if (m.indexOf('sample:html') === 0) {
                    fail('The sample needs the matching service',
                        'Nothing has been scored. This build answered the sample request with a web page instead of a CV, so the sample cannot run here. Your own CV still works when the service is running.');
                } else if (m.indexOf('sample:404') === 0 || m.indexOf('sample:501') === 0) {
                    fail('The sample is not available from this service',
                        'The service does not offer a sample CV yet, so there is nothing to run. Your own CV still works.');
                } else if (m.indexOf('sample:shape') === 0) {
                    fail('The sample came back in a shape this page does not read',
                        'The service answered, but without CV text or a result. Nothing is shown rather than a made-up example.');
                } else {
                    fail('The matching service did not answer', 'Nothing has been scored. The sample CV could not be fetched from ' + (API.indexOf('http') === 0 ? API : location.origin + API) + '.');
                }
            });
    }

    // ---- wiring ------------------------------------------------------------
    function wire() {
        if (!el.drop) return;

        el.pick.addEventListener('click', function (e) { e.stopPropagation(); el.file.click(); });
        el.sample.addEventListener('click', function (e) { e.stopPropagation(); loadSample(); });
        el.file.addEventListener('change', function () { handleFile(el.file.files && el.file.files[0]); el.file.value = ''; });
        el.cancel.addEventListener('click', function () {
            if (controller) controller.abort();
            clearTimers();
            hideAll();
        });
        el.retry.addEventListener('click', function () {
            if (current && current.file) analyze(current.file, current.label, false);
            else el.file.click();
        });
        el.errorSample.addEventListener('click', function () { loadSample(); });

        el.drop.addEventListener('click', function (e) {
            if (e.target.closest('button')) return;
            el.file.click();
        });
        el.drop.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.file.click(); }
        });
        el.drop.setAttribute('tabindex', '0');
        el.drop.setAttribute('role', 'button');

        ['dragenter', 'dragover'].forEach(function (ev) {
            el.drop.addEventListener(ev, function (e) { e.preventDefault(); el.drop.classList.add('is-over'); });
        });
        ['dragleave', 'dragend', 'drop'].forEach(function (ev) {
            el.drop.addEventListener(ev, function (e) { e.preventDefault(); el.drop.classList.remove('is-over'); });
        });
        el.drop.addEventListener('drop', function (e) {
            var dt = e.dataTransfer;
            handleFile(dt && dt.files && dt.files[0]);
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
    else wire();

    window.hytCvCheck = { analyze: analyze, loadSample: loadSample, api: API };
})();
