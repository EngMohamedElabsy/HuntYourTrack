#!/usr/bin/env node
/**
 * Frame proof for a converted page: capture the same page from two trees, refuse to compare unless
 * both captures are real, then report AE.
 *
 *   node hyt-frame-proof.js <beforeBase> <afterBase> <path> [width] [theme]
 *
 * A blank capture is the failure mode that produced a 55,497 "difference" on auth: one side never
 * rendered, and the comparison reported a page restyling itself. So the blank check runs first and
 * the comparison refuses rather than printing a number nobody should read.
 *
 * It REFUSES to compare when either capture is a blank frame. That is the whole point: a blank
 * side once produced a 55,497 "difference" on pages/auth.html and read as the layout restyling the
 * sign-in card, when in truth one capture had never rendered. A comparison is only worth the
 * number it prints if both sides are real pages.
 *
 * Playwright comes from the repo's node_modules; the two trees are static servers you start
 * yourself (python3 -m http.server in each frontend/ directory).
 */
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');

const FREEZE = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}';
const MIN_BYTES = 3000;        // a solid-colour 1440x900 PNG is a few hundred bytes
const MIN_COLOURS = 12;        // distinct colours in the frame

function distinctColours(file) {
  try {
    const out = execFileSync('identify', ['-format', '%k', file], { encoding: 'utf8' });
    return parseInt(out, 10) || 0;
  } catch (e) {
    return -1;                  // identify missing: fall back to the byte floor only
  }
}

function assertReal(file, label) {
  const bytes = fs.statSync(file).size;
  const colours = distinctColours(file);
  if (bytes < MIN_BYTES) throw new Error(`${label} capture is ${bytes} bytes - a blank frame, not a page`);
  if (colours >= 0 && colours < MIN_COLOURS) throw new Error(`${label} capture has ${colours} distinct colours - a blank frame, not a page`);
  return { bytes, colours };
}

async function shot(browser, base, path, width, theme) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 80)));
  const res = await page.goto(base + path, { waitUntil: 'networkidle', timeout: 60000 });
  if (!res || res.status() >= 400) throw new Error(`${base + path} answered ${res ? res.status() : 'nothing'}`);
  await page.evaluate(() => document.fonts.ready);            // the font swap that faked a 41k diff on search
  await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
  await page.addStyleTag({ content: FREEZE });
  await page.waitForTimeout(900);
  const file = `/tmp/proof-${path.replace(/\W+/g, '-')}-${width}-${theme}-${base.replace(/\W+/g, '')}.png`;
  await page.screenshot({ path: file, fullPage: true });
  await ctx.close();
  return { file, errors };
}

async function compare(beforeBase, afterBase, path, width = 1440, theme = 'light') {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  try {
    const a = await shot(browser, beforeBase, path, width, theme);
    const b = await shot(browser, afterBase, path, width, theme);
    const ca = assertReal(a.file, 'before');
    const cb = assertReal(b.file, 'after');
    let ae = '0';
    try {
      execFileSync('compare', ['-metric', 'AE', a.file, b.file, '/tmp/proof-diff.png'], { stdio: ['ignore', 'ignore', 'pipe'] });
    } catch (e) {
      ae = String(e.stderr || '').trim().split(' ')[0];        // compare exits non-zero when images differ
    }
    return { path, width, theme, ae, before: ca, after: cb, errors: [...a.errors, ...b.errors] };
  } finally {
    await browser.close();
  }
}

if (require.main === module) {
  const [beforeBase, afterBase, path, width, theme] = process.argv.slice(2);
  if (!beforeBase || !afterBase || !path) {
    console.error('usage: node hyt-frame-proof.js <beforeBase> <afterBase> <path> [width] [theme]');
    process.exit(2);
  }
  compare(beforeBase, afterBase, path, Number(width) || 1440, theme || 'light')
    .then((r) => { console.log(JSON.stringify(r, null, 1)); process.exit(r.ae === '0' ? 0 : 1); })
    .catch((e) => { console.error('PROOF REFUSED:', e.message); process.exit(3); });
}

module.exports = { compare };
