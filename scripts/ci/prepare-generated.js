#!/usr/bin/env node
/* One command for every generated artefact, so a patch that touches a source
 * cannot land without the thing that source is drawn into.
 *
 *   node scripts/ci/prepare-generated.js          regenerate everything, then assert
 *   node scripts/ci/prepare-generated.js --check   assert only, write nothing
 *
 * Why one command: tonight three patches passed the style guard and failed CI on
 * an artefact the guard does not look at - the 404 page's inlined styles, and the
 * ERD images. They are one step, not four, and running three of them is how a red
 * gets shipped. If you are about to push and you are wondering which checks to
 * run, the answer is this file.
 *
 * What it covers, and what each one is for:
 *   style-guard          no raw colour, font, radius or shadow outside system.css
 *   inline-404-styles    the 404 page inlines its own copy of the stylesheets
 *   make-erd             erd.puml is generated from the schema, so it can go stale
 *   render-diagrams      the images are drawn from the puml, so they can lag it
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const check = process.argv.includes('--check');

function run(label, cmd, args) {
  const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8' });
  const out = `${r.stdout || ''}${r.stderr || ''}`.trim();
  if (r.status !== 0) {
    console.error(`\nFAILED: ${label}`);
    if (out) console.error(out.split('\n').slice(-12).join('\n'));
    process.exit(r.status || 1);
  }
  console.log(`ok  ${label}${out ? ` - ${out.split('\n').pop()}` : ''}`);
}

const py = process.platform === 'win32' ? 'python' : 'python3';

run('style-guard', 'node', ['scripts/ci/style-guard.js']);

/* The 404 inliner renders the page in a browser to read back the computed styles, so it needs
 * playwright and a chromium to launch. The asset-standards job has neither, and asking it to
 * install a browser for a stylesheet inline is the wrong trade: the check failed there for weeks
 * with "Cannot find module 'playwright'", which reads as a stale artefact and is not one. The check
 * runs where a browser already exists - page-verify.yml's "The 404 page's inlined styles are
 * current" step - so this one names that home and steps aside instead of failing on a missing
 * dependency. */
function hasBrowser() {
  try { require.resolve('playwright'); return true; } catch (err) { return false; }
}

if (check) {
  if (hasBrowser()) {
    run('404 inlined styles current', 'node', ['scripts/ci/inline-404-styles.js', '--check']);
  } else {
    console.log('ok  404 inlined styles current - no browser in this job; page-verify.yml checks it with one');
  }
  run('erd.puml current', py, ['docs/architecture/tools/make-erd.py', '--check']);
  /* render-diagrams.sh --check compares the committed images against the hashes
   * it recorded when it last drew them, which is exactly "were these drawn from
   * this puml". */
  run('diagram images drawn from their sources', 'bash', ['docs/architecture/tools/render-diagrams.sh', '--check']);
  console.log('\nall generated artefacts are current');
  process.exit(0);
}

run('404 inlined styles', 'node', ['scripts/ci/inline-404-styles.js']);
run('erd.puml', py, ['docs/architecture/tools/make-erd.py']);
run('diagram images', 'bash', ['docs/architecture/tools/render-diagrams.sh', '--write']);

const dirty = spawnSync('git', ['status', '--porcelain', '--', 'frontend/404.html', 'docs/architecture'], { cwd: root, encoding: 'utf8' }).stdout.trim();
if (dirty) {
  console.log('\nregenerated files changed - commit them in the same commit as the source:');
  console.log(dirty);
} else {
  console.log('\nnothing changed: every generated artefact already matches its source');
}
