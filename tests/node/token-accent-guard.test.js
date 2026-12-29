// The accent tokens must resolve from the brand, never from a status colour.
//
// 13682733 (11 Dec 2026) is titled "a primary button that ends on the accent" and set
// --btn-grad-end to --success-700, so every primary button in the product ran blue -> green
// inside its own width. a44ea61d did the same for --edge-grad-end with --success-600. Nothing
// caught it, because the token still resolved to a colour - it was only wrong relative to the
// accent, and nothing asserted that relationship. This is that assertion.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'css', 'system.css'), 'utf8');

function declared(token) {
  const m = css.match(new RegExp('^\\s*' + token + ':\\s*([^;]+);', 'm'));
  return m ? m[1].trim() : null;
}

for (const token of ['--btn-grad-end', '--edge-grad-end']) {
  test(`${token} derives from the brand, not from a status colour`, () => {
    const value = declared(token);
    assert.ok(value, `${token} is not declared in frontend/css/system.css`);
    assert.ok(
      !/--success-|--danger-|--warn-/.test(value),
      `${token} resolves to ${value}. A status colour on the accent is the fault introduced by ` +
      `13682733 / a44ea61d (11 Dec 2026): the commit said "ends on the accent" and pointed it at ` +
      `emerald. It must be a --brand-* step.`
    );
    assert.ok(/--brand-/.test(value), `${token} should be a --brand-* step, found ${value}`);
  });
}

test('--grad-brand-soft has no stop light enough to fail white text', () => {
  const value = declared('--grad-brand-soft');
  assert.ok(value, '--grad-brand-soft is not declared');
  assert.ok(
    !/--brand-600/.test(value),
    `--grad-brand-soft contains --brand-600 (#0284c7), 4.09:1 with white ink, under the 4.5 a ` +
    `14px label needs. Found: ${value}`
  );
});

// A dark surface must not take its text colour from --color-foreground.
//
// catalog-store.js's follow toast, api-required.js's "needs the full version" toast and its
// read-only bar all painted `background: var(--neutral-900)` and then `color: var(--color-foreground)`.
// In the light theme --color-foreground resolves to #0f172a, the same value as --neutral-900, so all
// three rendered their sentence at 1:1 contrast: a person pressed Follow, the site answered, and the
// answer was invisible - including "Could not follow X", the one that matters. Measured on the
// running app at bcb150ce: #hyt-follow-say computed color rgb(15,23,42) on rgb(15,23,42).
//
// auth.css already has the right pattern for the same surface (background --neutral-900, color
// --neutral-50, 15.9:1). This asserts that no surface styles a --neutral-900 background with a
// --color-* foreground, and names the file and the rule when one does.
const JS_DIR = path.join(__dirname, '..', '..', 'frontend', 'js');
const CSS_DIR = path.join(__dirname, '..', '..', 'frontend', 'css');

function darkSurfaceOffenders() {
  const found = [];
  for (const file of fs.readdirSync(JS_DIR).filter((f) => f.endsWith('.js'))) {
    const text = fs.readFileSync(path.join(JS_DIR, file), 'utf8');
    const at = /background:\s*var\(--neutral-900\)/g;
    let m;
    while ((m = at.exec(text)) !== null) {
      // the same style string, which is a run of adjacent '...' literals joined by +
      const window = text.slice(m.index, m.index + 260);
      const colour = window.match(/color:\s*var\((--color-[a-z-]+)\)/);
      if (colour) found.push(`${file}: ${colour[1]} on a --neutral-900 background`);
    }
  }
  for (const file of fs.readdirSync(CSS_DIR).filter((f) => f.endsWith('.css'))) {
    const text = fs.readFileSync(path.join(CSS_DIR, file), 'utf8');
    for (const rule of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const body = rule[2];
      if (!/background(-color)?\s*:\s*var\(--neutral-900\)/.test(body)) continue;
      const colour = body.match(/(?<!-)color\s*:\s*var\((--color-[a-z-]+)\)/);
      if (colour) found.push(`${file}: ${colour[1]} on a --neutral-900 background (${rule[1].trim().slice(0, 60)})`);
    }
  }
  return found;
}

test('no surface puts a --color-* text token on a --neutral-900 background', () => {
  assert.deepStrictEqual(darkSurfaceOffenders(), [],
    'a --color-* token can resolve to the same value as --neutral-900 (in the light theme '
    + '--color-foreground is #0f172a), which renders the text invisible. Use a fixed light token '
    + 'such as --neutral-50, the way frontend/css/auth.css does for the same surface.');
});
