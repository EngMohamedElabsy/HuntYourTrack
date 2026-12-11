/**
 * Regenerate the palette share figures the appearance panel prints on its cards.
 *
 *   node scripts/measure-palette-share.mjs --base http://127.0.0.1:4321 --out /tmp/pal
 *   python3 scripts/palette-share.py --dir /tmp/pal
 *
 * Takes about three minutes for all thirteen palettes. It is not a CI gate and must not become one:
 * it drives a real browser at 1440x900, screenshots every palette on three pages in its own mode,
 * and writes the frames to disk for the second step to count.
 *
 * What it does, and why in this order:
 *   - every palette is loaded with its own mode written into the store, because a palette opened in
 *     the wrong mode is not the palette at all (PALETTE_MODE in shared-shell.js);
 *   - home, courses.html and student.html#overview, because those are the three surfaces a reader
 *     meets first and they do not carry the same amount of colour;
 *   - viewport frame and full page frame, so a claim about "the page" can be checked against the
 *     first screen as well;
 *   - the demo banner (#hyt-readonly-bar) is the only element recorded for masking: it is a notice
 *     about the build, not a colour of the product.
 *
 * Requires Playwright (already a dev dependency for the specs) and a static server for
 * frontend/. Start one with: python3 -m http.server 4321 --directory frontend
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const PALETTE_MODE = {
  volt: 'dark', pearl: 'dark', bloom: 'dark', drift: 'dark', blue: 'light',
  pink: 'dark', sage: 'light', brown: 'light', lime: 'dark', lavender: 'light',
  'night-violet': 'dark', oat: 'light', charcoal: 'dark',
};
/* Home and the dashboard, and NOT courses.html. The catalogue's first page is a per-tab random
   slice: catalogSeed() in pages/courses.html stores a random seed in sessionStorage, picks one of
   sixteen shard files with it and shuffles the rows, so two tabs of the same build paint different
   courses, different card heights and a document height that swings up to 165px. Measured twice,
   courses moved VOLT's pooled ground share by 4.5 points; home and the dashboard are identical to
   the pixel across runs. A figure a reader is told is exact has to come from pages that render the
   same way twice. */
const PAGES = [
  ['home', '/index.html'],
  ['student', '/pages/student.html#overview'],
];

const arg = (name, dflt) => {
  const i = process.argv.indexOf('--' + name);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
};
const base = arg('base', 'http://127.0.0.1:4321').replace(/\/$/, '');
const out = arg('out', '/tmp/pal');
const only = arg('only', '') ? arg('only', '').split(',') : Object.keys(PALETTE_MODE);

fs.mkdirSync(path.join(out, 'shots'), { recursive: true });
const meta = [];
const browser = await chromium.launch();
for (const pal of only) {
  const mode = PALETTE_MODE[pal];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(([pal, mode]) => {
    localStorage.setItem('hyt_ui_prefs_v1', JSON.stringify({
      theme: mode, palette: pal, accentColor: 'blue', themePinned: false, motion: 'full',
    }));
    localStorage.setItem('hyt_theme', mode);
  }, [pal, mode]);
  for (const [name, url] of PAGES) {
    const page = await ctx.newPage();
    await page.goto(base + url, { waitUntil: 'networkidle', timeout: 30000 });
    // Animations paused, transitions off: the frame is a state, not a moment.
    await page.addStyleTag({ content: '*,*::before,*::after{animation-play-state:paused !important;transition:none !important;caret-color:transparent !important}' }).catch(() => {});
    await page.waitForTimeout(1400);
    const info = await page.evaluate(() => {
      const de = document.documentElement, cs = getComputedStyle(de), g = (n) => cs.getPropertyValue(n).trim();
      const rects = [];
      ['#hyt-readonly-bar', '#hyt-api-notice'].forEach((s) => {
        document.querySelectorAll(s).forEach((el) => {
          const r = el.getBoundingClientRect();
          if (r.width > 2 && r.height > 2) {
            rects.push({ s, x: Math.round(r.x), y: Math.round(r.y + window.scrollY), w: Math.round(r.width), h: Math.round(r.height) });
          }
        });
      });
      return {
        url: location.pathname + location.hash,
        theme: de.getAttribute('data-theme'),
        palette: de.getAttribute('data-palette'),
        surface: g('--surface'), raised: g('--surface-raised'), brand: g('--brand'), text: g('--text'),
        docH: de.scrollHeight, docW: de.scrollWidth, rects,
      };
    });
    const stem = path.join(out, 'shots', `${pal}-${name}`);
    await page.screenshot({ path: stem + '-vp.png' });
    await page.screenshot({ path: stem + '-full.png', fullPage: true });
    meta.push({ pal, mode, page: name, ...info });
    console.log(`${pal}/${name}: ${info.palette}/${info.theme} ground ${info.surface} accent ${info.brand}`);
    await page.close();
  }
  await ctx.close();
}
/* Merged rather than overwritten: a run with --only is how a single palette is re-measured, and
   clobbering the rest of the set would silently turn a one-palette run into a thirteen-palette
   rewrite with twelve of them missing. */
const metaFile = path.join(out, 'meta.json');
let merged = meta;
try {
  const prev = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
  const fresh = new Set(meta.map((m) => m.pal + '/' + m.page));
  merged = meta.concat(prev.filter((m) => !fresh.has(m.pal + '/' + m.page)));
} catch (e) {}
fs.writeFileSync(metaFile, JSON.stringify(merged, null, 1));
await browser.close();
