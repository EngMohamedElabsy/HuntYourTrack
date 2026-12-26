// The brand lockup must paint from the palette's own ramp, in every palette.
//
// The mark and the word are one lockup: the tile behind the glyph and the gradient the word
// "Track" is filled with are read together, at 46px, at the top of every page. A colour typed
// into either of them is the one thing on the page that ignores the palette, and it is invisible
// to every check that measures contrast, because a fixed colour always has a contrast ratio - it
// is only wrong relative to the accent.
//
// It happened five times over, in four files, because the same tile is drawn by four stylesheets
// for four shells: style.css for the auth pages, landing.css for the public header, topbar.css for
// index, and workspace-dock.css for student/admin/employer. Each one carried its own copy of
// rgba(25, 240, 232, .14) and rgba(29, 78, 216, .14), and workspace-dock.css carried the same
// gradient again as three hex stops under `background-clip: text`. Fixing one copy left the other
// three on screen; a computed-style sweep on a single page only ever sees the rule that won there.
//
// So this guard does not ask "is there a hardcoded colour anywhere" - the product is full of fixed
// colours on purpose. It asks the inverse: on the surfaces that are the brand, every declaration
// that puts colour on the screen must be built from the ramp. It names the file, the selector and
// the declaration, because the fix is per declaration and there are four files to fix it in.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const CSS_DIR = path.join(__dirname, '..', '..', 'frontend', 'css');

// The surfaces that are the brand itself: the tile behind the glyph, and the fill of the word.
const BRAND_SURFACE = /brand-mark|brand-word-track/;

// The properties that put colour on the screen. Anything else in these rules (width, radius,
// transition) is geometry and has no business following the palette.
const PAINTS = new Set([
  'background', 'background-color', 'background-image',
  'border', 'border-color', 'border-top', 'border-right', 'border-bottom', 'border-left',
  'border-block', 'border-inline', 'border-block-start', 'border-block-end',
  'border-inline-start', 'border-inline-end',
  'box-shadow', 'color', 'fill', 'stroke', 'outline', 'outline-color', 'text-shadow',
  '-webkit-text-fill-color',
]);

// A colour a person typed: a hex, a functional notation, or a bare named colour. `transparent`
// and `currentColor` are not colours on this list - neither can drift from the palette.
const LITERAL = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(|\b(?:white|black|silver|gray|grey|red|maroon|orange|gold|yellow|olive|lime|green|teal|aqua|cyan|blue|navy|fuchsia|magenta|purple|pink|brown|indigo|violet|skyblue|lightblue|darkblue|lightgray|lightgrey|darkgray|darkgrey|whitesmoke|aliceblue)\b/i;

function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '');
}

/* Every declaration, in every stylesheet, that paints one of the brand surfaces with a colour
   somebody typed. Returns the offender as "file: selector { declaration }" so the failure reads
   as the line to open, not as a count. */
function brandSurfaceLiterals() {
  const found = [];
  for (const file of fs.readdirSync(CSS_DIR).filter((f) => f.endsWith('.css')).sort()) {
    const text = stripComments(fs.readFileSync(path.join(CSS_DIR, file), 'utf8'));
    for (const rule of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = rule[1].replace(/\s+/g, ' ').trim();
      if (!BRAND_SURFACE.test(selector)) continue;
      for (const decl of rule[2].split(';')) {
        const at = decl.indexOf(':');
        if (at < 0) continue;
        const prop = decl.slice(0, at).trim().toLowerCase();
        const value = decl.slice(at + 1).trim();
        if (!PAINTS.has(prop) || !value) continue;
        const hit = value.match(LITERAL);
        if (!hit) continue;
        found.push(`frontend/css/${file}: ${selector} { ${prop}: ${value} }`);
      }
    }
  }
  return found;
}

test('every colour on the brand tile and the word fill comes from the palette ramp', () => {
  assert.deepStrictEqual(brandSurfaceLiterals(), [],
    'a colour typed into a brand surface ignores the palette, and a contrast check cannot see it: '
    + 'a fixed colour always has a ratio, it is only wrong relative to the accent. Build it from '
    + 'the ramp instead - background-color: var(--brand-50), '
    + 'border: 1px solid color-mix(in srgb, var(--brand-500) 32%, transparent), '
    + 'box-shadow: 0 2px 12px color-mix(in srgb, var(--brand) 16%, transparent). '
    + 'The same tile is drawn in style.css, landing.css, topbar.css and workspace-dock.css, so a '
    + 'fix in one file is not a fix: the list above names each copy that still has one.');
});

/* A token only follows the palette if a palette block redefines it.
 *
 * The first version of this guard passed the tile with `background-color: var(--brand-50)` on it,
 * which looks tokenised and is not: system.css declares --brand-50 once, at line 48, as #f0f9ff,
 * and not one of the sixteen palette blocks touches it. The same is true of --neutral-900, which
 * is why `[data-theme="dark"] .hyt-ws-topbar .brand-mark { background-color: rgba(15,23,42,.72) }`
 * could be "fixed" to `color-mix(in srgb, var(--neutral-900) 72%, transparent)` and still paint one
 * slate in all sixteen palettes - and only in dark, where no light-mode check we have ever run
 * would see it. A token that is declared exactly once in system.css is a constant, and a constant
 * cannot be the fill of a brand surface, however tokenised the declaration reads.
 */
const SYSTEM_CSS = path.join(CSS_DIR, 'system.css');

function tokenDeclarationCounts() {
  const text = stripComments(fs.readFileSync(SYSTEM_CSS, 'utf8'));
  const counts = new Map();
  for (const m of text.matchAll(/(--[a-z][a-z0-9-]*)\s*:/g)) {
    counts.set(m[1], (counts.get(m[1]) || 0) + 1);
  }
  return counts;
}

// Tokens that are geometry or motion, not colour: a shadow's blur and a transition's easing are
// the same in every palette on purpose, so being declared once says nothing about them.
const NOT_COLOUR = /^--(?:radius|shadow-(?:sm|md|lg|xl|xs)|blur|ease|dur|space|z|font|tracking|leading|transition|animate|hyt-)/;

test('no brand surface takes its fill from a token that no palette redefines', () => {
  const counts = tokenDeclarationCounts();
  const found = [];
  for (const file of fs.readdirSync(CSS_DIR).filter((f) => f.endsWith('.css')).sort()) {
    const text = stripComments(fs.readFileSync(path.join(CSS_DIR, file), 'utf8'));
    for (const rule of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = rule[1].replace(/\s+/g, ' ').trim();
      if (!BRAND_SURFACE.test(selector)) continue;
      for (const decl of rule[2].split(';')) {
        const at = decl.indexOf(':');
        if (at < 0) continue;
        const prop = decl.slice(0, at).trim().toLowerCase();
        if (!PAINTS.has(prop)) continue;
        for (const step of decl.slice(at + 1).matchAll(/var\((--[a-z][a-z0-9-]*)/g)) {
          const name = step[1];
          if (NOT_COLOUR.test(name)) continue;
          if ((counts.get(name) || 0) > 1) continue;
          found.push(`frontend/css/${file}: ${selector} { ${prop}: ... ${name} ... } - system.css declares ${name} once and no palette block redefines it`);
        }
      }
    }
  }
  assert.deepStrictEqual(found, [],
    'a token that appears exactly once in system.css is the same value in all sixteen palettes, so '
    + 'putting it on a brand surface leaves that surface palette-blind while the declaration still '
    + 'reads as tokenised. Build the plate from something the palette redefines: '
    + 'color-mix(in srgb, var(--brand) 6%, var(--color-card)).');
});

// Pin the header artwork to its pre-mask geometry (frontend/index.html at 928d2d8a).
// Test the inline copies and the workspace renderer; palette colours can change independently.
const FRONTEND = path.join(__dirname, '..', '..', 'frontend');
const HTML_ROOTS = [FRONTEND, path.join(FRONTEND, 'pages')];
const ORIGINAL_PATHS = [
  'M12 16C12 11.6 15.6 8 20 8H24V48C24 52.4 20.4 56 16 56H12V16Z',
  'M22 28C27 23 34 22 39 24V33C34 31 27 32 22 36V28Z',
  'M37 8H45C47.2 8 49 9.8 49 12V48C49 52.4 45.4 56 41 56H37V8Z',
  'M5.5 39.5C13.5 31.5 29.5 27.5 43.5 26.8L41.8 20.6L59.2 27.2L44.2 38.4L44.8 32.1C31.2 32.8 17.5 36.2 8.2 42.6C5.8 44.1 3.7 41.3 5.5 39.5Z',
];

function inlineMarks() {
  const files = HTML_ROOTS.flatMap((dir) => fs.readdirSync(dir)
    .filter((file) => file.endsWith('.html')).map((file) => path.join(dir, file)));
  files.push(path.join(FRONTEND, 'js', 'shared-shell.js'));
  return files.flatMap((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const marks = [...text.matchAll(/<svg class="brand-h-svg"[\s\S]*?<\/svg>/g)];
    if (text.includes('aria-label="HuntYourTrack Home"')) {
      assert.ok(marks.length, `${file}: missing the inline mark`);
    }
    return marks.map(([svg]) => ({ file: path.relative(FRONTEND, file), svg }));
  });
}

test('the inline mark keeps its original view box, paths and group transform', () => {
  for (const { file, svg } of inlineMarks()) {
    assert.match(svg, /viewBox="0 0 64 64"/, file);
    assert.deepStrictEqual([...svg.matchAll(/<path\b[^>]*\sd="([^"]+)"/g)].map((m) => m[1]), ORIGINAL_PATHS, file);
    assert.deepStrictEqual([...svg.matchAll(/\stransform="([^"]+)"/g)].map((m) => m[1]), ['skewX(-9) translate(8, 0)'], file);
    const group = svg.match(/<g transform="skewX\(-9\) translate\(8, 0\)">([\s\S]*?)<\/g>/);
    assert.equal((group[1].match(/<path\b/g) || []).length, 3, file);
    assert.ok(!group[1].includes(ORIGINAL_PATHS[3]), `${file}: the arrow must not be skewed with the H`);
  }
});

test('the inline mark takes its colours from the palette in every shell', () => {
  const counts = tokenDeclarationCounts();
  for (const { file, svg } of inlineMarks()) {
    const stops = [...svg.matchAll(/stop-color="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(stops.length, `${file}: missing palette gradients`);
    for (const value of stops) {
      const token = /^var\((--brand(?:-[0-9]+)?)\)$/.exec(value);
      assert.ok(token && counts.get(token[1]) > 1, `${file}: ${value} is not a palette ramp token`);
    }
    for (const [, value] of svg.matchAll(/(?:fill|stroke)="([^"]*)"/g)) {
      assert.ok(!LITERAL.test(value), `${file}: ${value} is a hardcoded paint`);
    }
  }
});
