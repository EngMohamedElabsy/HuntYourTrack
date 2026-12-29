/* Every token a color-mix mixes must be defined, or carry a fallback.
 *
 * WHY THIS IS A TEST AND NOT A CLEANUP. On 26 December the card's level chip lost its fill on the
 * Saved grid: the rule mixed `var(--hyt-level-hard)` and the whole declaration was dropped where
 * that token did not resolve, so the chip painted white text on the card surface - invisible, and
 * nothing in the product said so. The same shape turned up twice more in the same sweep:
 * `--lane-color` mixed with no fallback on the roadmap's achievement node (no surface at all where
 * the lane is unset), `--sw` on the dashboard chip, `--neutral-1` on a legend hairline. A cleanup
 * fixes four; the rule fixes the fifth.
 *
 * THE RULE. For every `color-mix(...)` in the shipped stylesheets, every `var(--token)` inside it
 * must be either
 *   - defined somewhere in frontend/css (a `--token:` declaration), or
 *   - given a fallback in that same var(), `var(--token, <something>)`.
 * A fallback is the documented way to say "this may be unset", so a fallback passes even when the
 * token is defined nowhere.
 *
 * SCOPE. A token defined only inside a rule that is not :root/html/body is scoped: it exists on
 * that element and its descendants, nowhere else. A use of a scoped token from another stylesheet
 * with no fallback is the same failure as an undefined one, because the file that reads it cannot
 * know the scope that defines it is on the page. That check is deliberately coarse (a file, not an
 * element), because a coarse rule that never lies about "nothing there" is worth more here than a
 * precise one that sometimes does.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const CSS_DIR = path.resolve(__dirname, '../../frontend/css');

function stylesheets() {
  return fs.readdirSync(CSS_DIR).filter(f => f.endsWith('.css')).map(f => ({
    file: f,
    text: fs.readFileSync(path.join(CSS_DIR, f), 'utf8'),
  }));
}

/* Comments carry examples and prose that mention tokens; they are not declarations. */
function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/* Split on commas that are not inside parentheses: `var(--x, var(--y))` is one argument. */
function splitTopLevel(text) {
  const out = [];
  let depth = 0;
  let current = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(current); current = ''; continue; }
    current += ch;
  }
  out.push(current);
  return out;
}

/* Every colour `var(--token)` inside a color-mix, with whether it carries a fallback.
 *
 * A color-mix argument list is `in <space>, <colour> [<percentage>], <colour> [<percentage>]`. Only
 * the colour in each argument is a token that has to resolve to a colour; the percentage may also be
 * a var (`color-mix(in srgb, var(--viz-quiet-5) var(--t), var(--color-muted))`), and that one is a
 * number, not a colour - reporting it would be the check crying wolf, which is how a check gets
 * switched off. So: the first var of each argument after the interpolation is a colour, later ones
 * in the same argument are its percentage and are skipped. */
function colorMixUses(css) {
  const out = [];
  const clean = stripComments(css);
  /* color-mix() contains var() and nested colour functions, so its arguments are found by walking
     the parentheses to the matching close. A regex that stops at the first ')' reads
     `color-mix(in srgb, var(--a) 26%, transparent)` as ending inside var(--a) and then treats the
     rest of the declaration as another argument - which is how it reported a percentage token as a
     colour. */
  const mix = /color-mix\(/g;
  let m;
  while ((m = mix.exec(clean))) {
    let depth = 0, end = -1;
    for (let i = m.index + 'color-mix'.length; i < clean.length; i++) {
      if (clean[i] === '(') depth++;
      else if (clean[i] === ')') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) continue;
    const body = clean.slice(m.index + 'color-mix('.length, end);
    mix.lastIndex = end;
    const args = splitTopLevel(body);
    for (let i = 1; i < args.length; i++) {
      const v = /var\(\s*(--[a-z0-9-]+)\s*(,)?/i.exec(args[i]);
      if (v) out.push({ token: v[1], hasFallback: !!v[2], at: m.index });
    }
  }
  return out;
}

/* Which pages load which stylesheet. A token defined only inside a rule still works on a page that
   loads the file that defines it, so "used outside the scope that defines it" means: there is a page
   that loads the reader without the definer. */
function pageLoads() {
  const root = path.resolve(__dirname, '../../frontend');
  const pages = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { if (entry.name !== 'assets' && entry.name !== 'data') walk(full); }
      else if (entry.name.endsWith('.html')) pages.push(full);
    }
  };
  walk(root);
  const bySheet = new Map();
  for (const page of pages) {
    const html = fs.readFileSync(page, 'utf8');
    const links = [...html.matchAll(/href="[^"]*?css\/([a-z0-9-]+\.css)/gi)].map(m => m[1]);
    for (const l of new Set(links)) {
      if (!bySheet.has(l)) bySheet.set(l, new Set());
      bySheet.get(l).add(path.relative(root, page));
    }
  }
  return bySheet;
}

/* Every `--token:` declaration, and whether it sits in a global rule or a scoped one. */
function definitions(css) {
  const out = new Map();
  const clean = stripComments(css);
  const rule = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = rule.exec(clean))) {
    const selector = m[1].trim();
    const global = /(^|,)\s*(:root|html|body)\b/.test(selector) || /^:root$/.test(selector);
    const decl = /(--[a-z0-9-]+)\s*:/g;
    let d;
    while ((d = decl.exec(m[2]))) {
      const prev = out.get(d[1]);
      out.set(d[1], { global: global || (prev ? prev.global : false) });
    }
  }
  return out;
}

test('every token inside a color-mix is defined or carries a fallback', () => {
  const sheets = stylesheets();
  const pages = pageLoads();
  const defined = new Map();
  const definedIn = new Map();
  for (const s of sheets) {
    for (const [token, meta] of definitions(s.text)) {
      const prev = defined.get(token);
      defined.set(token, { global: (prev && prev.global) || meta.global });
      if (!definedIn.has(token)) definedIn.set(token, new Set());
      definedIn.get(token).add(s.file);
    }
  }

  const failures = [];
  for (const s of sheets) {
    for (const use of colorMixUses(s.text)) {
      if (use.hasFallback) continue;
      const def = defined.get(use.token);
      if (!def) {
        failures.push(`${s.file}: color-mix uses ${use.token}, which no stylesheet defines and no fallback covers`);
        continue;
      }
      if (!def.global) {
        const owners = [...(definedIn.get(use.token) || [])];
        if (!owners.includes(s.file)) {
          /* Safe only when every page that loads this stylesheet also loads one that defines the
             token; otherwise there is a page where the declaration is dropped. */
          const readers = pages.get(s.file) || new Set();
          const definers = new Set();
          for (const o of owners) for (const p of (pages.get(o) || [])) definers.add(p);
          const uncovered = [...readers].filter(p => !definers.has(p));
          if (uncovered.length) {
            failures.push(`${s.file}: color-mix uses ${use.token} with no fallback; it is defined only in a rule in ${owners.join(', ')} and ${uncovered.slice(0, 3).join(', ')}${uncovered.length > 3 ? ` and ${uncovered.length - 3} more` : ''} load this file without it`);
          }
        }
      }
    }
  }

  assert.deepStrictEqual(failures, [], failures.join('\n'));
});

test('the check itself finds a missing token', () => {
  /* A test that cannot fail is not a check. This fixture is the exact shape that shipped: a
     color-mix against a token that exists nowhere and has no fallback. */
  const css = '.chip { background: color-mix(in srgb, var(--no-such-token) 20%, transparent); }';
  const uses = colorMixUses(css);
  assert.strictEqual(uses.length, 1);
  assert.strictEqual(uses[0].token, '--no-such-token');
  assert.strictEqual(uses[0].hasFallback, false);

  const withFallback = '.chip { background: color-mix(in srgb, var(--no-such-token, var(--brand-500)) 20%, transparent); }';
  const uses2 = colorMixUses(withFallback);
  assert.strictEqual(uses2[0].hasFallback, true);

  const scoped = '.lane { --lane-color: red; } .node { background: color-mix(in srgb, var(--lane-color) 6%, white); }';
  const defs = definitions(scoped);
  assert.strictEqual(defs.get('--lane-color').global, false);

  /* a percentage written as a var is a number, not a colour, and is not this check's business */
  const pct = '.bar { background: color-mix(in srgb, var(--viz-quiet-5) var(--t), var(--color-muted)); }';
  const uses3 = colorMixUses(pct);
  assert.deepStrictEqual(uses3.map(u => u.token), ['--viz-quiet-5', '--color-muted']);
});
