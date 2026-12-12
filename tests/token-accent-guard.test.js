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

const css = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'css', 'system.css'), 'utf8');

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
