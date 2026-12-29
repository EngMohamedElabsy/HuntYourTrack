/* The generator's output must not depend on which Chrome ran it.
 *
 * Two builds serialise the same declaration differently: `background: none` in one comes back as
 * `background: transparent`, and a shorthand's components can come back in another order. Before
 * the canonical form existed, each lane that regenerated 404.html rewrote a few lines and the next
 * lane's browser disagreed, so the guard punished everybody for running it correctly. These are the
 * shapes it normalises, asserted directly so the rule is not only implied by a green check. */
const test = require('node:test');
const assert = require('node:assert');
const { canonicaliseCss, canonicalValue } = require('../../scripts/ci/inline-404-styles.js');

test('background none and background transparent are one spelling', () => {
  assert.strictEqual(canonicalValue('background', 'none'), 'transparent');
  assert.strictEqual(canonicalValue('background', 'transparent'), 'transparent');
  assert.strictEqual(canonicaliseCss('  background: none;\n'), canonicaliseCss('  background: transparent;\n'));
});

test('a shorthand keeps one component order whichever way the browser writes it', () => {
  const a = canonicalValue('outline', '2px solid var(--brand-600)');
  assert.strictEqual(canonicalValue('outline', 'solid var(--brand-600) 2px'), a);
  assert.strictEqual(canonicalValue('outline', 'var(--brand-600) 2px solid'), a);
  assert.strictEqual(canonicaliseCss('  outline: solid var(--brand-600) 2px;\n'), canonicaliseCss('  outline: 2px solid var(--brand-600);\n'));
});

test('a declaration the rule does not know is left exactly as it was', () => {
  assert.strictEqual(canonicalValue('color', 'var(--ink)'), 'var(--ink)');
  assert.strictEqual(canonicaliseCss('  padding: 4px 8px;\n'), '  padding: 4px 8px;\n');
});
