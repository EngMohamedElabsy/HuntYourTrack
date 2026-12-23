#!/usr/bin/env node
/* Compiles the styles 404.html needs into layouts/inline/404.css, which the page build puts in the
 * page itself, so the not-found page can never arrive unstyled.
 *
 * Why this exists: the 404 page is served at whatever address was mistyped, so a relative
 * link on it resolves against the wrong folder, and an external stylesheet request from a
 * deep address is a request that can 404. The page is therefore self-contained: the base
 * is worked out by an inline script (see the page), and the rules it uses are inlined.
 *
 * Inlining the five stylesheets whole would put ~390KB in the page. This keeps only the
 * rules whose selector matches an element the page actually renders, at both the desktop
 * and the phone width, plus every @font-face, @keyframes and @supports block (small, and
 * the animations and fonts are named from inside the kept rules).
 *
 *   node scripts/ci/inline-404-styles.js            rewrite layouts/inline/404.css
 *   node scripts/ci/inline-404-styles.js --check    exit 1 if that file is out of date
 *
 * The check is what keeps this honest: it regenerates from the current markup and the
 * current stylesheets and fails when the compiled file differs, so the page cannot quietly
 * drift from the design system it was cut from. page-verify.yml runs it, and the page build
 * fails when the file is missing.
 */
'use strict';

/* Two Chrome builds serialise the same declaration differently: one writes `background: none`
 * where another writes `background: transparent`, and a shorthand's components can come back in a
 * different order. That made the generated block depend on which browser ran the generator, so each
 * lane that regenerated rewrote a few lines and the next lane's browser disagreed again. The
 * canonical form below is applied before writing and to the copy already in the page before
 * comparing, so the output is one spelling whichever Chrome produced it. */
const SHORTHAND = /^(outline|border|border-(top|right|bottom|left))$/;
const WIDTH = /^(0|[0-9.]+(px|em|rem|pt|%)|thin|medium|thick)$/i;
const STYLE = /^(none|hidden|dotted|dashed|solid|double|groove|ridge|inset|outset)$/i;

function canonicalValue(prop, value) {
  let v = String(value).trim().replace(/\s+/g, ' ');
  /* `background: none !important` and `background: transparent !important` are the same
     declaration to every browser and were still two different lines here, because the spelling
     test compared the whole value including the flag. Take the flag off, canonicalise what is
     left, put it back. */
  const important = /\s*!important$/i.test(v);
  if (important) v = v.replace(/\s*!important$/i, '').trim();
  const out = canonicalBody(prop, v);
  return important ? out + ' !important' : out;
}

function canonicalBody(prop, v) {
  if (prop === 'background' && v === 'none') return 'transparent';
  if (SHORTHAND.test(prop)) {
    const parts = [];
    let depth = 0;
    let current = '';
    for (const ch of v) {
      if (ch === '(') depth += 1;
      if (ch === ')') depth -= 1;
      if (ch === ' ' && depth === 0) { if (current) parts.push(current); current = ''; continue; }
      current += ch;
    }
    if (current) parts.push(current);
    if (parts.length === 3) {
      const width = parts.find((part) => WIDTH.test(part));
      const style = parts.find((part) => STYLE.test(part));
      const rest = parts.filter((part) => part !== width && part !== style);
      if (width && style && rest.length === 1) return [width, style, rest[0]].join(' ');
    }
  }
  return v;
}

function canonicaliseCss(text) {
  return String(text)
    .split('\n')
    .map((line) => {
      /* One declaration on its own line: the shape an authored stylesheet has. */
      const m = line.match(/^(\s*)([a-z-]+)(\s*:\s*)(.+?)(;?)$/i);
      if (m) return m[1] + m[2] + m[3] + canonicalValue(m[2].toLowerCase(), m[4]) + m[5];
      /* A whole rule on one line, which is the shape this block is written in: every rule the
         page keeps is minified onto a single line, so the per-line branch above never matched
         one and the canonical form was never applied to the declarations that matter. That is
         why the copy kept going stale between lanes: each Chrome's spelling was written down
         verbatim, and the next lane's Chrome spelled it differently. */
      const rule = line.match(/^(.*\{)([^{}]*)(\}.*)$/);
      if (!rule) return line;
      return rule[1] + canonicalDeclarations(rule[2]) + rule[3];
    })
    .join('\n');
}

/* The declarations in a block, split where a declaration really ends: not inside a url(), a
   quoted string or a data: URI, all of which can contain a semicolon. */
function splitDeclarations(block) {
  const out = [];
  let depth = 0;
  let quote = '';
  let current = '';
  for (let i = 0; i < block.length; i += 1) {
    const ch = block[i];
    if (quote) {
      current += ch;
      if (ch === quote && block[i - 1] !== '\\') quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; current += ch; continue; }
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === ';' && depth === 0) { out.push(current); current = ''; continue; }
    current += ch;
  }
  if (current) out.push(current);
  return out;
}

function canonicalDeclarations(block) {
  return splitDeclarations(block)
    .map((decl) => {
      const dm = decl.match(/^(\s*)([a-z-]+)(\s*:\s*)(.+?)(\s*)$/i);
      if (!dm) return decl;
      return dm[1] + dm[2] + dm[3] + canonicalValue(dm[2].toLowerCase(), dm[4]) + dm[5];
    })
    .join(';');
}

module.exports = { canonicaliseCss, canonicalValue };

const fs = require('fs');
const net = require('net');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
/* The compiled block lives in its own file now, not inside the page. The page is expanded from
 * layouts/page-standalone.html by scripts/build/pages.js, which reads this file and puts it in the
 * page's one style slot; this script stays the only thing that compiles it. Two owners, one file:
 * the rules come from the stylesheets below, the compilation happens here, the page is generated. */
const CONFIG = path.join(ROOT, 'layouts', 'config', '404.json');
const OUTPUT = path.join(ROOT, 'layouts', 'inline', '404.css');

/* Which sheets the block is cut from, and in what order: named in the page's config, so the list
 * lives with the page rather than here. system.css first, because it owns the tokens every rule
 * below reads and this page has no stylesheet link to fetch them. */
const SHEETS = JSON.parse(fs.readFileSync(CONFIG, 'utf8')).inlineStyles.sheets;

/* The authored text of those sheets, keyed by the href the page will load them as. The CSSOM
   cannot serialize a shorthand whose value contains var() - it emits the longhands with empty
   values - so a rule that arrives that way is replaced by the block a person actually wrote. */
const AUTHORED = {};
for (const name of SHEETS) {
  AUTHORED['/css/' + name] = fs.readFileSync(path.join(ROOT, 'frontend', 'css', name), 'utf8');
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function startServer() {
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(ROOT, 'scripts', 'local', 'serve-frontend.js')], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error('scripts/local/serve-frontend.js exited before it answered');
    try {
      if ((await fetch(base + '/index.html')).ok) return { base, stop: () => child.kill() };
    } catch (e) { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  child.kill();
  throw new Error('scripts/local/serve-frontend.js did not answer within 15s');
}

async function launchBrowser() {
  const { chromium } = require('playwright');
  const args = typeof process.getuid === 'function' && process.getuid() === 0 ? ['--no-sandbox'] : [];
  try {
    return await chromium.launch({ args });
  } catch (e) {
    for (const executablePath of [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable']) {
      if (executablePath && fs.existsSync(executablePath)) {
        try { return await chromium.launch({ executablePath, args }); } catch (err) { /* next */ }
      }
    }
    throw new Error('no usable browser; install one with: npx playwright install chromium');
  }
}

/* Elements this page only draws at run time, so no pass over the served page can ever see them.
   The account area is a Sign In link until someone is signed in: the chip, its menu and the pins
   beside it are built after that, from a stored session. A rule for an element that is not in the
   page is dropped by the match below, so every one of the account area's rules was cut - which is
   why this page, the one page that may not link a stylesheet, drew its chip as bare text as soon
   as the chip rendered at all. These are kept by selector instead of by match. */
const RUNTIME = [
  '.hyt-account-mount', '.hyt-account-chip', '.hyt-account-menu', '.hyt-menu-pin',
  '.hyt-bar-pin-slot', '.hyt-notif-', '.nav-user-pill', '.user-avatar-circle',
  '.user-name-text', '.hyt-demo-mark'
];

/* The rules the page uses, read out of the stylesheets the page no longer links. */
async function collectStyles(page) {
  const sources = await page.evaluate(async (sheets) => {
    // Start from the markup alone: drop whatever block the page already carries, so a
    // regeneration reads the same page the first run read.
    document.querySelectorAll('style[data-404-inline]').forEach((el) => el.remove());
    document.querySelectorAll('link[rel="stylesheet"]').forEach((el) => el.remove());
    for (const href of sheets) {
      await new Promise((resolve) => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = '/css/' + href;
        link.onload = resolve;
        link.onerror = resolve;
        document.head.appendChild(link);
      });
    }
    return sheets.map((href) => '/css/' + href);
  }, SHEETS);

  const css = await page.evaluate((payload) => {
    const hrefs = payload.hrefs;
    const authored = payload.authored;
    const PSEUDO_ELEMENT = /::?(before|after|placeholder|selection|marker|first-line|first-letter|backdrop|file-selector-button)\b/g;
    const PSEUDO_CLASS = /:(hover|focus-visible|focus-within|focus|active|visited|link|target|disabled|enabled|checked|indeterminate|invalid|valid|required|optional|read-only|read-write|empty|first-child|last-child|only-child|first-of-type|last-of-type|only-of-type|nth-child|nth-last-child|nth-of-type|nth-last-of-type|not|is|where)\b(\([^()]*\))?/g;

    function used(selectorText) {
      /* kept by name: the element is drawn at run time, so nothing here can match it */
      for (const mark of payload.runtime) {
        if (String(selectorText).indexOf(mark) >= 0) return true;
      }
      const variants = [selectorText, selectorText.replace(PSEUDO_ELEMENT, '').replace(PSEUDO_CLASS, '')];
      for (const variant of variants) {
        for (const part of String(variant).split(',')) {
          const sel = part.trim();
          if (!sel) continue;
          try {
            if (document.querySelector(sel)) return true;
            /* A theme block only matches while its own theme is on the document, so testing the
               page in the one theme it happened to load in dropped every rule under
               html[data-theme="dark"]: the token table inlined without a dark half, and a reader
               who had saved dark got a white 404 with white ink on it. Ask each theme in turn. */
            const root = document.documentElement;
            const was = root.getAttribute('data-theme');
            for (const theme of ['dark', 'light']) {
              root.setAttribute('data-theme', theme);
              if (document.querySelector(sel)) { root.setAttribute('data-theme', was); return true; }
            }
            root.setAttribute('data-theme', was);
          } catch (e) { /* not a selector once the pseudo bits are gone */ }
        }
      }
      return false;
    }

    /* A serialized rule with an empty value has lost something. `background: linear-gradient(...,
       var(--brand-300), ...)` cannot be serialized while the var() is unresolved, so the CSSOM
       hands back `background-image: ; background-position-x: ; ...` and keeps only the longhands it
       could read - `background-clip: text` and a transparent fill - which paints the word over
       nothing. The authored text still has the shorthand, so that is what goes in instead. */
    const EMPTY_VALUE = /:[ \t]*;/;

    function authoredBlock(href, selectorText) {
      const text = authored[href];
      if (!text) return '';
      const want = selectorText.replace(/\s+/g, ' ').trim();
      const re = /([^{}]+)\{([^{}]*)\}/g;
      let m;
      while ((m = re.exec(text))) {
        if (m[1].replace(/\s+/g, ' ').trim() === want) return m[0].trim();
      }
      return '';
    }

    // Everything that is not a style rule is kept whole: @font-face, @keyframes, @supports,
    // @property. They are small, and the kept rules name them.
    function walk(rules, out, href) {
      for (const rule of rules) {
        if (rule.type === CSSRule.STYLE_RULE) {
          if (!used(rule.selectorText)) continue;
          let text = rule.cssText;
          if (EMPTY_VALUE.test(text)) {
            const block = authoredBlock(href, rule.selectorText);
            if (block) text = block;
          }
          out.push(text);
          continue;
        }
        if (rule.type === CSSRule.MEDIA_RULE || rule.type === CSSRule.SUPPORTS_RULE) {
          const inner = [];
          walk(rule.cssRules, inner, href);
          if (!inner.length) continue;
          const head = rule.type === CSSRule.MEDIA_RULE ? '@media ' + rule.conditionText : '@supports ' + rule.conditionText;
          out.push(head + '{\n' + inner.join('\n') + '\n}');
          continue;
        }
        if (rule.cssText) out.push(rule.cssText);
      }
      return out;
    }

    const out = [];
    for (const href of hrefs) {
      const sheet = Array.from(document.styleSheets).find((s) => s.href && s.href.endsWith(href));
      if (!sheet) continue;
      out.push('/* ' + href + ' */');
      walk(sheet.cssRules, out, href);
    }
    /* The rules come from files in css/, so their url() paths climb out of that folder
       (../assets/fonts/...). They now live in a page whose base is the site root, where
       that climb would leave the site, so the leading ../ is dropped. Trailing spaces are
       trimmed too, so a diff of this block only ever shows rules that actually changed. */
    return out.join('\n').replace(/url\((['"]?)\.\.\//g, 'url($1').replace(/[ \t]+$/gm, '');
  }, { hrefs: sources, authored: AUTHORED, runtime: RUNTIME });

  return css;
}

async function main() {
  const check = process.argv.includes('--check');
  const server = await startServer();
  const browser = await launchBrowser();
  let css;
  try {
    const page = await browser.newPage();
    // Both widths: a rule inside @media (max-width: 850px) only matches when the viewport
    // is that narrow, and the page has to be right on a phone too.
    const widths = [1440, 390];
    const parts = [];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(server.base + '/404.html', { waitUntil: 'load' });
      parts.push(await collectStyles(page));
    }
    // Later width wins for a rule both widths kept; the order of the sheets is preserved
    // because both passes walk them in the same order.
    css = parts[0];
    for (const extra of parts.slice(1)) {
      const seen = new Set(css.split('\n'));
      const add = extra.split('\n').filter((line) => !seen.has(line));
      if (add.length) css += '\n' + add.join('\n');
    }
  } finally {
    await browser.close().catch(() => {});
    server.stop();
  }

  const block = [
    '/* Only the rules this page renders, cut from ' + SHEETS.map((f) => 'css/' + f).join(', ') + '.',
    '   Regenerate with: node scripts/ci/inline-404-styles.js */',
    canonicaliseCss(css).trim(),
  ].join('\n') + '\n';

  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  const current = fs.existsSync(OUTPUT) ? fs.readFileSync(OUTPUT, 'utf8') : null;

  if (check) {
    /* the file may have been written by a different Chrome: compare canonical to canonical */
    if (current !== null && canonicaliseCss(current) === canonicaliseCss(block)) {
      console.log(`layouts/inline/404.css is current (${Math.round(block.length / 1024)}KB inline)`);
      return 0;
    }
    console.error('layouts/inline/404.css is out of date: run node scripts/ci/inline-404-styles.js');
    /* Say WHAT is stale. "Out of date" with no line is what made this fail three times tonight
       without anyone able to see the difference from the log: the author regenerates, the check
       disagrees again, and the log holds one sentence. Print the first few lines that differ, the
       copy first and the fresh render second, so the next lane can tell a browser spelling apart
       from a real stylesheet change. */
    const pageLines = String(current || '').split('\n');
    const nextLines = block.split('\n');
    const shown = [];
    for (let i = 0; i < Math.max(pageLines.length, nextLines.length) && shown.length < 4; i += 1) {
      const a = String(pageLines[i] ?? '(no line)');
      const b = String(nextLines[i] ?? '(no line)');
      if (a === b) continue;
      let at = 0;
      while (at < a.length && at < b.length && a[at] === b[at]) at += 1;
      const from = Math.max(0, at - 60);
      shown.push(
        `  line ${i + 1}, first difference at column ${at + 1}\n    in the page: ...${a.slice(from, from + 200)}\n    fresh      : ...${b.slice(from, from + 200)}`
      );
    }
    console.error(`the copy and a fresh render differ on ${shown.length >= 4 ? 'at least four' : shown.length} line(s):\n${shown.join('\n')}`);
    process.exit(1);
  }

  if (current !== block) fs.writeFileSync(OUTPUT, block);
  console.log(`layouts/inline/404.css written (${Math.round(block.length / 1024)}KB)`);
  return 0;
}

if (require.main === module) main()
  .then((code) => process.exit(code))
  .catch((e) => {
    console.error('could not inline the 404 styles: ' + ((e && e.stack) || e));
    process.exit(2);
  });
