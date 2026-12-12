#!/usr/bin/env node
'use strict';
/*
 * The admin screen for hand-added postings.
 *
 * Why this is a local tool and not a page on the deployed site: the site is static files on GitHub
 * Pages and the API origin it points at does not resolve, so a form on the site has nowhere to
 * write. A form that "saves" into MySQL would change nothing a visitor sees. What actually reaches
 * a visitor is a file in this repository, because Pages serves the repository. So the screen runs
 * here, on the machine that holds the checkout, and the write it performs is the real one: a row in
 * frontend/data/manual-postings.json, checked by the same rules the build guard applies, and then a
 * commit and a push that the Pages deploy picks up.
 *
 *   npm run admin:manual                 open the screen at http://127.0.0.1:4400
 *   npm run admin:manual -- --list       print the hand-added rows
 *   npm run admin:manual -- --check      run the guard over them and exit
 *   npm run admin:manual -- --add row.json    add or replace one row from a JSON file
 *   npm run admin:manual -- --remove <id>
 *   npm run admin:manual -- --publish    commit and push the manual file
 *
 * Nothing in this file writes a collected file. The only file it ever touches is
 * frontend/data/manual-postings.json.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const manual = require('../../backend/lib/manual-postings');
const providerCsv = require('./provider-csv.js');
const manualImport = require('../../backend/lib/manual-import.js');
const connectors = require('./build-provider-connectors.js');

const ROOT = path.join(__dirname, '..', '..');
const PORT = Number(process.env.HYT_ADMIN_PORT || 4400);
const HOST = '127.0.0.1';
const MANUAL_REL = 'frontend/data/manual-postings.json';

function gitValue(args, fallback) {
    try {
        const out = execFileSync('git', args, { cwd: ROOT, encoding: 'utf-8' }).trim();
        return out || fallback;
    } catch (err) {
        return fallback;
    }
}

function defaultActor() {
    return gitValue(['config', 'user.email'], '') || gitValue(['config', 'user.name'], '') || '';
}

function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, (m) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[m]);
}

function guardReport() {
    const result = manual.guard(ROOT);
    return result;
}

function readBody(req) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        req.on('data', (chunk) => {
            size += chunk.length;
            if (size > 256 * 1024) {
                reject(new Error('body too large'));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => {
            const raw = Buffer.concat(chunks).toString('utf8');
            if (!raw) return resolve({});
            try {
                resolve(JSON.parse(raw));
            } catch (err) {
                reject(new Error('body is not JSON'));
            }
        });
        req.on('error', reject);
    });
}

/** "A=B;C=D" or a JSON file of {from: to}, for provider labels that name a record under another name. */
function parseMap(inline, file) {
    const out = {};
    if (file) {
        const map = JSON.parse(require('fs').readFileSync(file, 'utf-8'));
        for (const [from, to] of Object.entries(map)) out[from] = to;
    }
    for (const pair of String(inline || '').split(';')) {
        const index = pair.indexOf('=');
        if (index > 0) out[pair.slice(0, index).trim()] = pair.slice(index + 1).trim();
    }
    return out;
}

function sendJson(res, status, body) {
    const payload = JSON.stringify(body);
    res.writeHead(status, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'content-length': Buffer.byteLength(payload),
    });
    res.end(payload);
}

/* ── publishing ──────────────────────────────────────────────────────────────────────────── */

function run(cmd, args, options = {}) {
    const result = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf-8', timeout: options.timeout || 120000 });
    return {
        command: [cmd].concat(args).join(' '),
        status: result.status === null ? -1 : result.status,
        output: `${result.stdout || ''}${result.stderr || ''}`.trim(),
    };
}

function publish(message) {
    const steps = [];
    const guard = run(process.execPath, ['scripts/ci/verify-data-counts.js']);
    steps.push(guard);
    if (guard.status !== 0) {
        return { ok: false, steps, reason: 'the build guard refused this data, so nothing was committed' };
    }

    const status = run('git', ['status', '--porcelain', '--', MANUAL_REL]);
    steps.push(status);
    if (!status.output) {
        return { ok: true, steps, reason: 'nothing to publish: the manual file matches the last commit' };
    }

    const commitMessage = String(message || '').trim() || 'Add hand-entered postings the collectors cannot reach';
    const add = run('git', ['add', '--', MANUAL_REL]);
    steps.push(add);
    if (add.status !== 0) return { ok: false, steps, reason: 'git add failed' };

    const commit = run('git', ['commit', '-m', commitMessage, '--', MANUAL_REL]);
    steps.push(commit);
    if (commit.status !== 0) return { ok: false, steps, reason: 'git commit failed' };

    const branch = gitValue(['rev-parse', '--abbrev-ref', 'HEAD'], 'main');
    const push = run('git', ['push', 'origin', branch]);
    steps.push(push);
    if (push.status !== 0) {
        return { ok: false, steps, reason: `the commit is made but the push to origin/${branch} failed. Run "git push origin ${branch}" once the remote credential is in place.` };
    }
    return { ok: true, steps, reason: `pushed to origin/${branch}. GitHub Pages redeploys from there in about a minute.` };
}

/* ── the page ───────────────────────────────────────────────────────────────────────────── */

function page() {
    const rows = manual.list(ROOT);
    const guard = guardReport();
    const tally = guard.tally;
    const actor = defaultActor();
    const rowJson = JSON.stringify(rows, null, 2);
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Hand-added postings · HuntYourTrack</title>
<style>
  :root { color-scheme: light dark; --line:#d8dce5; --muted:#5b6472; --accent:#1f4fd8; --bad:#b3261e; --ok:#1a7f37; }
  * { box-sizing: border-box; }
  body { margin:0; font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:#f6f7fb; color:#12151c; }
  header { padding:20px 24px; background:#fff; border-bottom:1px solid var(--line); }
  h1 { margin:0 0 4px; font-size:19px; }
  header p { margin:0; color:var(--muted); font-size:13px; }
  main { display:grid; grid-template-columns:minmax(340px,420px) 1fr; gap:20px; padding:20px 24px 60px; align-items:start; }
  @media (max-width: 900px) { main { grid-template-columns:1fr; } }
  section { background:#fff; border:1px solid var(--line); border-radius:12px; padding:18px; }
  h2 { margin:0 0 12px; font-size:15px; }
  label { display:block; font-size:12px; font-weight:600; color:var(--muted); margin:10px 0 4px; text-transform:uppercase; letter-spacing:.03em; }
  input, select, textarea { width:100%; padding:8px 10px; border:1px solid var(--line); border-radius:8px; font:inherit; background:#fff; color:inherit; }
  textarea { min-height:70px; resize:vertical; }
  .grid2 { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
  button { font:inherit; border-radius:8px; border:1px solid var(--line); background:#fff; padding:8px 14px; cursor:pointer; }
  button.primary { background:var(--accent); border-color:var(--accent); color:#fff; font-weight:600; }
  button.danger { color:var(--bad); border-color:#e6b8b4; }
  .row-actions { display:flex; gap:6px; justify-content:flex-end; }
  .bar { display:flex; gap:10px; align-items:center; margin-top:14px; flex-wrap:wrap; }
  table { width:100%; border-collapse:collapse; font-size:13px; }
  th, td { text-align:left; padding:8px 6px; border-bottom:1px solid var(--line); vertical-align:top; }
  th { font-size:11px; text-transform:uppercase; letter-spacing:.04em; color:var(--muted); }
  .chip { display:inline-block; padding:1px 8px; border-radius:999px; background:#eef1f8; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:.04em; }
  .chip.course { background:#e7f0ff; } .chip.internship { background:#eaf7ec; } .chip.job { background:#fff4e5; }
  .muted { color:var(--muted); }
  pre { background:#0f1420; color:#d7e2ff; padding:12px; border-radius:8px; overflow:auto; font-size:12px; max-height:260px; white-space:pre-wrap; }
  .errors { border:1px solid #e6b8b4; background:#fdf1f0; color:#7a1d17; border-radius:8px; padding:10px 12px; font-size:13px; margin-top:12px; }
  .errors ul { margin:6px 0 0 18px; padding:0; }
  .ok { color:var(--ok); font-weight:600; }
  .hint { font-size:12px; color:var(--muted); margin:6px 0 0; }
  details summary { cursor:pointer; font-size:13px; color:var(--muted); margin-top:14px; }
</style>
</head>
<body>
<header>
  <h1>Hand-added postings</h1>
  <p>For the providers no collector reaches. Every row is checked by the same rules the build guard applies, then committed to <code>${escapeHtml(MANUAL_REL)}</code> and pushed, which is what puts it on the site.</p>
</header>
<main>
  <section>
    <h2 id="form-title">Add a posting</h2>
    <form id="entry-form" autocomplete="off">
      <input type="hidden" id="f-id" />
      <label for="f-kind">What is it</label>
      <select id="f-kind" name="kind">
        <option value="course">Course</option>
        <option value="internship">Internship</option>
        <option value="job">Job</option>
        <option value="provider">Provider</option>
      </select>

      <label for="f-title">Title</label>
      <input id="f-title" required placeholder="The name the provider prints" />

      <label for="f-provider">Provider</label>
      <input id="f-provider" required placeholder="Who runs it" />

      <label for="f-url">Link out</label>
      <input id="f-url" required placeholder="https://" />

      <label for="f-facts">Where the facts were read from</label>
      <input id="f-facts" placeholder="Leave empty to use the link above" />
      <p class="hint">The page you read the title, level and language on. A hand-entered row is our assertion, so it says where it came from.</p>

      <div class="grid2">
        <div><label for="f-language">Language</label><input id="f-language" placeholder="English, Arabic…" /></div>
        <div><label for="f-level">Level</label>
          <select id="f-level"><option value="">Not stated</option><option>Beginner</option><option>Intermediate</option><option>Advanced</option><option>All levels</option></select>
        </div>
      </div>

      <div class="grid2">
        <div><label for="f-track">Subject</label><input id="f-track" placeholder="track slug, e.g. web-development" /></div>
        <div><label for="f-region">Region</label><input id="f-region" placeholder="Middle East &amp; North Africa" /></div>
      </div>

      <div class="grid2">
        <div><label for="f-providertype">Provider type <span class="muted">(provider)</span></label>
          <select id="f-providertype">
            <option value="">Not a provider row</option>
            <option value="university">University</option>
            <option value="company">Company</option>
            <option value="individual_publisher">Individual publisher</option>
            <option value="platform">Platform</option>
            <option value="other">Other</option>
          </select>
        </div>
        <div><label for="f-country">Country</label><input id="f-country" placeholder="Egypt" /></div>
      </div>

      <div class="grid2">
        <div><label for="f-free">Price</label>
          <select id="f-free"><option value="">Not stated</option><option value="free">Free</option><option value="paid">Paid</option></select>
        </div>
        <div><label for="f-location">Location <span class="muted">(internship, job)</span></label><input id="f-location" /></div>
      </div>

      <div class="grid2">
        <div><label for="f-employment">Employment type <span class="muted">(job)</span></label><input id="f-employment" placeholder="full time - permanent" /></div>
        <div><label for="f-deadline">Deadline <span class="muted">(internship)</span></label><input id="f-deadline" placeholder="YYYY-MM-DD" /></div>
      </div>

      <div class="grid2">
        <div><label for="f-salary">Pay, only if stated</label><input id="f-salary" /></div>
        <div><label for="f-posted">Posted date <span class="muted">(job)</span></label><input id="f-posted" placeholder="YYYY-MM-DD" /></div>
      </div>

      <label for="f-description">Your own words <span class="muted">(optional, 600 characters)</span></label>
      <textarea id="f-description" placeholder="Do not paste the provider's description: for a course the card carries none."></textarea>

      <label for="f-actor">Added by</label>
      <input id="f-actor" value="${escapeHtml(actor)}" placeholder="your email" />

      <div class="bar">
        <button type="submit" class="primary">Check the link and save</button>
        <button type="button" id="reset">Clear</button>
      </div>
      <div id="form-errors"></div>
    </form>
  </section>

  <section>
    <h2>What ships today</h2>
    <p class="muted" style="margin:0 0 10px;font-size:13px;">${rows.length} row(s): ${tally.course} course(s), ${tally.internship} internship(s), ${tally.job} job(s). None of them is in counts.json.</p>
    <table>
      <thead><tr><th>Kind</th><th>Title</th><th>Provider</th><th>Added</th><th>Facts read from</th><th></th></tr></thead>
      <tbody id="rows-body"></tbody>
    </table>
    <div id="rows-empty" class="muted" style="font-size:13px;padding:10px 0;${rows.length ? 'display:none' : ''}">Nothing added by hand yet.</div>

    <details>
      <summary>The file as it ships</summary>
      <pre id="rows-json">${escapeHtml(rowJson)}</pre>
    </details>

    <h2 style="margin-top:22px;">Import a CSV of cards</h2>
    <p class="muted" style="margin:0 0 10px;font-size:13px;">
      A file of factual cards: a title, a provider and a link, one row each, with optional subject, language,
      level, region and source columns. Every row goes through the same rules as the form above, and nothing is
      written unless every row passes. The whole file is reported row by row, so a bad line is visible rather
      than silently skipped. Re-importing the same file updates those rows instead of duplicating them.
    </p>
    <div class="bar">
      <input type="file" id="import-file" accept=".csv,text/csv" style="font-size:13px;">
      <select id="import-kind">
        <option value="course">course</option>
        <option value="internship">internship</option>
        <option value="job">job</option>
        <option value="provider">provider</option>
      </select>
      <button type="button" id="import-go">Import</button>
    </div>
    <pre id="import-log" style="display:none"></pre>

    <h2 style="margin-top:22px;">Provider and connector picture</h2>
    <p class="muted" style="margin:0 0 10px;font-size:13px;">
      One row per connector: what the provider is, how it is reached, which board or endpoint that is, whether a credential is
      registered (by name only), and what the last check said. Built from the same registry the backend seed reads;
      the CSV is written beside the JSON, so the file he downloads and the site show one picture.
    </p>
    <div class="bar">
      <a class="btn" href="/api/providers.csv" download="hyt-provider-connectors.csv" style="text-decoration:none;padding:8px 14px;border:1px solid var(--line);border-radius:8px;">Download the CSV</a>
      <button type="button" id="rebuild-connectors">Rebuild the file</button>
    </div>
    <pre id="connector-log" style="display:none"></pre>

    <h2 style="margin-top:22px;">Publish</h2>
    <p class="muted" style="margin:0 0 8px;font-size:13px;">Runs the build guard, then commits and pushes <code>${escapeHtml(MANUAL_REL)}</code>. GitHub Pages redeploys from the push.</p>
    <label for="f-message">Commit message</label>
    <input id="f-message" placeholder="Add hand-entered postings the collectors cannot reach" />
    <div class="bar">
      <button type="button" id="publish" class="primary">Run the guard and publish</button>
    </div>
    <pre id="publish-log" style="display:none"></pre>
  </section>
</main>
<script>
const ROWS = ${JSON.stringify(rows)};
const FIELDS = ['id','kind','title','provider','url','factsReadFrom','language','level','track','region','free','location','employmentType','deadline','salary','postedDate','description','providerType','country','actor'];
const el = (id) => document.getElementById(id);
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (m) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[m]);

function urlOf(row) { return row.kind === 'job' ? row.apply_url : (row.kind === 'internship' ? row.applyUrl : row.enrollmentUrl); }
function providerOf(row) { return row.kind === 'job' ? row.company : (row.kind === 'internship' ? row.orgName : row.provider); }

function renderRows(rows) {
  const body = el('rows-body');
  body.innerHTML = rows.map((row) => '<tr>'
    + '<td><span class="chip ' + esc(row.kind) + '">' + esc(row.kind) + '</span></td>'
    + '<td><strong>' + esc(row.title) + '</strong><br><a class="muted" href="' + esc(urlOf(row)) + '" target="_blank" rel="noopener">' + esc(urlOf(row)).slice(0, 52) + '</a></td>'
    + '<td>' + esc(providerOf(row)) + '</td>'
    + '<td>' + esc((row.manual && row.manual.addedBy) || '') + '<br><span class="muted">' + esc((row.manual && row.manual.addedAt) || '') + '</span></td>'
    + '<td class="muted">' + esc((row.manual && row.manual.factsReadFrom) || '') + '<br>HTTP ' + esc((row.verification && row.verification.status) || '') + (row.verification && row.verification.verdict ? ' · ' + esc(row.verification.verdict) : '') + '</td>'
    + '<td><div class="row-actions"><button type="button" data-edit="' + esc(row.id) + '">Edit</button>'
    + '<button type="button" class="danger" data-remove="' + esc(row.id) + '">Remove</button></div></td></tr>').join('');
  el('rows-empty').style.display = rows.length ? 'none' : 'block';
}

function fill(row) {
  el('f-id').value = row.id || '';
  el('f-kind').value = row.kind || 'course';
  el('f-title').value = row.title || '';
  el('f-provider').value = providerOf(row) || '';
  el('f-url').value = urlOf(row) || '';
  el('f-facts').value = (row.manual && row.manual.factsReadFrom) || '';
  el('f-language').value = row.language || '';
  el('f-level').value = row.level || '';
  el('f-track').value = row.track || row.facultyTrack || '';
  el('f-region').value = row.region || '';
  el('f-free').value = row.isFree === true ? 'free' : (row.isFree === false ? 'paid' : '');
  el('f-location').value = row.location || '';
  el('f-employment').value = row.employment_type || row.type || '';
  el('f-deadline').value = row.deadline || '';
  el('f-salary').value = row.salary_range || row.stipend || '';
  el('f-posted').value = row.posted_date || '';
  el('f-description').value = row.description || row.desc || '';
  el('f-providertype').value = row.type || '';
  el('f-country').value = row.country || '';
  el('f-actor').value = (row.manual && row.manual.addedBy) || el('f-actor').value;
  el('form-title').textContent = 'Edit a posting';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function payload() {
  const out = {};
  FIELDS.forEach((f) => { const node = el('f-' + f.toLowerCase()); if (node) out[f] = node.value; });
  out.actor = el('f-actor').value;
  out.id = el('f-id').value;
  return out;
}

function showErrors(errors, note) {
  const host = el('form-errors');
  if (!errors || !errors.length) { host.innerHTML = note ? '<div class="errors" style="border-color:#bfe0c4;background:#f0f9f1;color:#14532d">' + esc(note) + '</div>' : ''; return; }
  host.innerHTML = '<div class="errors"><strong>' + errors.length + ' problem(s), nothing was written:</strong><ul>'
    + errors.map((e) => '<li>' + esc(e) + '</li>').join('') + '</ul></div>';
}

async function refresh() {
  const res = await fetch('/api/rows');
  const data = await res.json();
  renderRows(data.rows || []);
  el('rows-json').textContent = JSON.stringify(data.doc, null, 2);
  document.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
    const row = (data.rows || []).find((r) => r.id === b.getAttribute('data-edit'));
    if (row) fill(row);
  }));
  document.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', async () => {
    const id = b.getAttribute('data-remove');
    if (!confirm('Remove ' + id + ' from the shipped file?')) return;
    const r = await fetch('/api/remove', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) });
    const out = await r.json();
    if (!out.ok) { showErrors(out.errors || ['remove failed']); return; }
    showErrors([], 'Removed. Publish to take it off the site.');
    refresh();
  }));
}

el('entry-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  showErrors([]);
  const res = await fetch('/api/save', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload()) });
  const out = await res.json();
  if (!out.ok) { showErrors(out.errors || ['save failed']); return; }
  showErrors([], 'Saved to ' + '${MANUAL_REL}' + '. Publish to put it on the site.');
  el('f-id').value = out.row.id;
  refresh();
});
el('reset').addEventListener('click', () => { el('entry-form').reset(); el('f-id').value = ''; el('form-title').textContent = 'Add a posting'; showErrors([]); });
el('import-go').addEventListener('click', async () => {
  const log = el('import-log');
  log.style.display = 'block';
  const file = el('import-file').files && el('import-file').files[0];
  if (!file) { log.textContent = 'Choose a CSV file first.'; return; }
  log.textContent = 'Reading ' + file.name + ' and checking every link...';
  const csv = await file.text();
  const res = await fetch('/api/import', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ csv: csv, filename: file.name, kind: el('import-kind').value }),
  });
  const out = await res.json();
  const lines = [];
  if (out.ok) {
    lines.push(out.dryRun
      ? 'Checked ' + out.results.length + ' row(s), all valid; nothing written (dry run).'
      : 'Imported ' + out.written + ' row(s): ' + out.added + ' new, ' + out.updated + ' updated.');
  } else {
    lines.push('Nothing was written. ' + (out.errors || []).join(' '));
  }
  for (const row of out.results || []) {
    const warn = row.ok && row.warnings && row.warnings.length ? '  ! ' + row.warnings.join('; ') : '';
    lines.push((row.ok ? 'ok   ' : 'FAIL ') + 'line ' + row.line + '  ' + (row.title || row.url || '') + (row.ok ? '' : '  - ' + row.errors.join('; ')) + warn);
  }
  log.textContent = lines.join('\n');
  if (out.ok && !out.dryRun) refresh();
});
el('rebuild-connectors').addEventListener('click', async () => {
  const log = el('connector-log');
  log.style.display = 'block';
  log.textContent = 'Reading the registry…';
  const res = await fetch('/api/connectors/build', { method: 'POST' });
  const out = await res.json();
  log.textContent = out.ok
    ? 'Wrote ' + out.rows + ' provider row(s) on ' + out.generated + '. ' + Object.entries(out.tally).map(([k, v]) => k + ': ' + v).join(', ')
    : 'Failed: ' + (out.errors || []).join(', ');
});
el('publish').addEventListener('click', async () => {
  const log = el('publish-log');
  log.style.display = 'block';
  log.textContent = 'Running the guard…';
  const res = await fetch('/api/publish', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message: el('f-message').value }) });
  const out = await res.json();
  log.textContent = out.steps.map((s) => '$ ' + s.command + '\\n' + s.output).join('\\n\\n') + '\\n\\n' + (out.ok ? 'OK: ' : 'FAILED: ') + out.reason;
});
renderRows(ROWS);
refresh();
</script>
</body>
</html>`;
}

/* ── server ────────────────────────────────────────────────────────────────────────────── */

function startServer() {
    const server = http.createServer(async (req, res) => {
        const host = String(req.headers.host || '');
        if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) {
            res.writeHead(403, { 'content-type': 'text/plain' });
            res.end('This screen only answers on 127.0.0.1');
            return;
        }
        const url = new URL(req.url, `http://${host}`);
        try {
            if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
                const html = page();
                res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
                res.end(html);
                return;
            }
            if (req.method === 'GET' && url.pathname === '/api/providers.csv') {
                const rows = providerCsv.loadRows();
                const body = providerCsv.toCsv(rows);
                res.writeHead(200, {
                    'content-type': 'text/csv; charset=utf-8',
                    'content-disposition': 'attachment; filename="hyt-provider-connectors.csv"',
                    'cache-control': 'no-store',
                    'content-length': Buffer.byteLength(body),
                });
                res.end(body);
                return;
            }
            if (req.method === 'POST' && url.pathname === '/api/import') {
                const body = await readBody(req);
                const out = await manualImport.importCsv(ROOT, {
                    csv: body.csv,
                    filename: body.filename,
                    kind: body.kind,
                    actor: body.actor || defaultActor(),
                    dryRun: Boolean(body.dryRun),
                    accept: Array.isArray(body.accept) ? body.accept : [],
                    providerMap: body.providerMap && typeof body.providerMap === 'object' ? body.providerMap : {},
                    handChecked: body.handChecked && typeof body.handChecked === 'object' ? body.handChecked : {},
                });
                sendJson(res, 200, out);
                return;
            }
            if (req.method === 'POST' && url.pathname === '/api/connectors/build') {
                const doc = connectors.build();
                connectors.write(doc);
                sendJson(res, 200, { ok: true, rows: doc.rows.length, tally: doc.tally, generated: doc.generated });
                return;
            }
            if (req.method === 'GET' && url.pathname === '/api/rows') {
                sendJson(res, 200, { rows: manual.list(ROOT), doc: manual.readDoc(ROOT), guard: guardReport() });
                return;
            }
            if (req.method === 'POST' && url.pathname === '/api/save') {
                const body = await readBody(req);
                const result = await manual.save(ROOT, body, { actor: body.actor || defaultActor() });
                sendJson(res, result.ok ? 200 : 422, result);
                return;
            }
            if (req.method === 'POST' && url.pathname === '/api/remove') {
                const body = await readBody(req);
                const result = manual.remove(ROOT, String(body.id || ''));
                sendJson(res, result.ok ? 200 : 422, result);
                return;
            }
            if (req.method === 'POST' && url.pathname === '/api/publish') {
                const body = await readBody(req);
                const result = publish(body.message);
                sendJson(res, result.ok ? 200 : 422, result);
                return;
            }
            res.writeHead(404, { 'content-type': 'text/plain' });
            res.end('not found');
        } catch (err) {
            sendJson(res, 500, { ok: false, errors: [err.message] });
        }
    });
    server.listen(PORT, HOST, () => {
        console.log(`Hand-added postings: http://${HOST}:${PORT}/`);
        console.log(`Writes only ${MANUAL_REL}. Publishing runs the guard, then commits and pushes.`);
        const rows = manual.list(ROOT);
        console.log(`${rows.length} hand-added row(s) in the file now.`);
    });
    return server;
}

/* ── command line ──────────────────────────────────────────────────────────────────────── */

async function cli(argv) {
    const args = argv.slice(2);
    const has = (flag) => args.includes(flag);
    const valueOf = (flag) => {
        const i = args.indexOf(flag);
        return i >= 0 ? args[i + 1] : '';
    };

    if (has('--help') || has('-h')) {
        console.log('npm run admin:manual [-- --list | --check | --add <file|-> | --remove <id> | --publish [-m <message>]]');
        return 0;
    }
    if (has('--list')) {
        const rows = manual.list(ROOT);
        if (!rows.length) console.log('no hand-added rows');
        for (const row of rows) {
            console.log(`${row.kind.padEnd(10)} ${row.id}  ${row.title}  <${manual.urlOf(row)}>  added by ${row.manual.addedBy} on ${row.manual.addedAt}`);
        }
        return 0;
    }
    if (has('--check')) {
        const report = guardReport();
        for (const failure of report.failures) console.error(failure);
        console.log(report.failures.length
            ? `${report.failures.length} problem(s) in the hand-added rows`
            : `ok: ${report.rows.length} hand-added row(s) pass the guard's rules (${report.tally.course} course, ${report.tally.internship} internship, ${report.tally.job} job)`);
        return report.failures.length ? 1 : 0;
    }
    if (has('--add')) {
        const file = valueOf('--add');
        if (!file) { console.error('--add needs a JSON file, or - for stdin'); return 2; }
        const raw = file === '-' ? fs.readFileSync(0, 'utf-8') : fs.readFileSync(path.resolve(file), 'utf-8');
        let input;
        try {
            input = JSON.parse(raw);
        } catch (err) {
            console.error(`that file is not JSON: ${err.message}`);
            return 2;
        }
        const result = await manual.save(ROOT, input, { actor: valueOf('--as') || input.actor || defaultActor() });
        if (!result.ok) {
            for (const error of result.errors) console.error(error);
            return 1;
        }
        console.log(`${result.replaced ? 'updated' : 'added'} ${result.row.id}: ${result.row.title}`);
        console.log(`written to ${result.file}. Run --publish to commit and push it.`);
        return 0;
    }
    if (has('--remove')) {
        const id = valueOf('--remove');
        const result = manual.remove(ROOT, id);
        if (!result.ok) { console.error(result.errors.join('\n')); return 1; }
        console.log(`removed ${id}. Run --publish to commit and push it.`);
        return 0;
    }
    if (has('--import')) {
        const file = valueOf('--import');
        if (!file) { console.error('--import needs a CSV path'); return 1; }
        const fs = require('fs');
        const out = await manualImport.importCsv(ROOT, {
            csv: fs.readFileSync(file, 'utf-8'),
            filename: require('path').basename(file),
            kind: valueOf('--kind') || 'course',
            actor: valueOf('--as') || defaultActor(),
            dryRun: has('--dry-run'),
            accept: String(valueOf('--accept') || '').split(',').map((n) => n.trim()).filter(Boolean),
            providerMap: parseMap(valueOf('--map'), valueOf('--map-file')),
            concurrency: Number(valueOf('--concurrency') || 0) || undefined,
            handChecked: parseMap(valueOf('--hand-checked'), ''),
        });
        for (const row of out.results) {
            const flag = row.ok && row.unverifiable ? `  ? ${row.unverifiable.why}: ${row.unverifiable.finalUrl}` : '';
            console.log(`${row.ok ? 'ok  ' : 'FAIL'} line ${row.line}  ${row.title || row.url || ''}${row.ok ? '' : `  - ${row.errors.join('; ')}`}${flag}`);
        }
        for (const dup of out.collapsed || []) {
            console.log(`DUP  line ${dup.line}  ${dup.provider} | ${dup.title}  kept ${dup.keptUrl}  dropped ${dup.droppedUrl}`);
        }
        const unverifiable = out.results.filter((row) => row.ok && row.unverifiable).length;
        const blocked = out.results.filter((row) => !row.ok).length;
        if (blocked || unverifiable) console.log(`${blocked} row(s) blocked, ${unverifiable} row(s) unverifiable`);
        if (out.ok) {
            console.log(out.dryRun
                ? `${out.results.length} row(s) valid; nothing written (dry run)`
                : `${out.written} row(s) written: ${out.added} new, ${out.updated} updated`);
            return 0;
        }
        console.error((out.errors || []).join(' '));
        return 1;
    }
    if (has('--export')) {
        const out = providerCsv.write(valueOf('--export') || '');
        console.log(`${out.rows} provider row(s) written to ${out.file}`);
        return 0;
    }
    if (has('--rebuild-connectors')) {
        const doc = connectors.build();
        const file = connectors.write(doc);
        console.log(`${doc.rows.length} provider row(s) written to ${file}`);
        return 0;
    }
    if (has('--publish')) {
        const result = publish(valueOf('-m') || valueOf('--message'));
        for (const step of result.steps) console.log(`$ ${step.command}\n${step.output}\n`);
        console.log(`${result.ok ? 'OK' : 'FAILED'}: ${result.reason}`);
        return result.ok ? 0 : 1;
    }
    startServer();
    return null;
}

if (require.main === module) {
    cli(process.argv).then((code) => {
        if (code !== null) process.exit(code);
    }).catch((err) => {
        console.error(`fatal: ${err.message}`);
        if (process.env.HYT_STACK) console.error(err.stack);
        process.exit(1);
    });
}

module.exports = { publish, startServer };
