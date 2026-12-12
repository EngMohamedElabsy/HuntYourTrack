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

const CSS_DIR = path.join(__dirname, '..', 'frontend', 'css');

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

/* The mark is drawn twice: as inline SVG on the pages that do not load the shell (courses,
   internships, roadmap, auth) and as an <img> the shell emits. The inline copy carried three
   hardcoded gradients - #22F5EA to #06B6D4, #0EA5E9 to #1E3A8A, #0EA5E9 to #FFFFFF - so on sage,
   whose accent is #E8412C, the tile had a red border and a cyan glyph inside it. A stylesheet
   guard cannot see markup, so this is the same assertion one layer down: no colour typed into the
   brand mark's own artwork.
 */
const HTML_ROOTS = [path.join(__dirname, '..', 'frontend'), path.join(__dirname, '..', 'frontend', 'pages')];

test('the brand mark\'s inline artwork takes its colours from the ramp', () => {
  const found = [];
  for (const dir of HTML_ROOTS) {
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.html')).sort()) {
      const text = fs.readFileSync(path.join(dir, file), 'utf8');
      const at = text.indexOf('brand-h-svg');
      if (at < 0) continue;
      const svg = text.slice(at, text.indexOf('</svg>', at));
      for (const m of svg.matchAll(/(stop-color|fill|stroke)="([^"]*)"/g)) {
        const value = m[2];
        if (!LITERAL.test(value)) continue;
        found.push(`${file}: ${m[1]}="${value}" in the .brand-h-svg artwork`);
      }
    }
  }
  assert.deepStrictEqual(found, [],
    'the mark is the thing the tile is for: a colour typed into its artwork is the one part of the '
    + 'lockup that ignores the palette, and it is invisible to every stylesheet check because it '
    + 'lives in markup. Use the ramp - stop-color="var(--brand)" for the H, '
    + 'var(--brand-300) to var(--brand-200) for the arrow. Inline SVG inherits custom properties; '
    + 'an <img> of the same file cannot, which is why the shell paints it through a mask in '
    + 'workspace-dock.css and topbar.css instead.');
});
