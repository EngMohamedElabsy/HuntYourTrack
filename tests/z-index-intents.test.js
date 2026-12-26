/* The stacking order has one named place per intent, and this is what keeps it
 * that way.
 *
 * It fails on two things:
 *   1. a raw z-index in any stylesheet - a number typed into a file instead of a
 *      token, which is how the dock sank under the top bar once already;
 *   2. two tokens resolving to the same value, which is two surfaces claiming one
 *      layer and the file deciding by order.
 *
 * DEBT is the part of the stack that has no intent yet: ad-hoc "make it top"
 * numbers, 160 to 2147483000. Each entry is a value and how many declarations
 * carry it. A new declaration at one of these values fails the test, because the
 * count no longer matches; giving one of them a name means deciding what it sits
 * above, which is a design decision and not a rename. The list only shrinks.
 *
 * Run: node tests/z-index-intents.test.js
 */
const fs = require('fs');
const path = require('path');

const CSS_DIR = path.join(__dirname, '..', 'frontend', 'css');
const DEBT = {
  999: 4, 1000: 7, 1001: 1, 1100: 3, 1200: 5, 1250: 2,
  1300: 1, 1301: 1, 9300: 1, 2147483000: 2
};

const files = fs.readdirSync(CSS_DIR).filter((f) => f.endsWith('.css')).sort();
const problems = [];
const raw = {};

for (const f of files) {
  const lines = fs.readFileSync(path.join(CSS_DIR, f), 'utf8').split('\n');
  lines.forEach((line, i) => {
    const m = /z-index:\s*(-?\d+)/.exec(line);
    if (m) {
      const v = Number(m[1]);
      raw[v] = (raw[v] || 0) + 1;
      /* a number the debt already accounts for is tolerated here and counted below; a number
         nobody documented is the failure */
      if (!DEBT[v]) problems.push(`${f}:${i + 1} raw z-index ${v} - use a --z- token`);
    }
  });
}

for (const [v, n] of Object.entries(raw)) {
  const owed = DEBT[v] || 0;
  if (n > owed) problems.push(`${n} declarations at raw z-index ${v}, ${owed} documented as debt`);
  if (n < owed) problems.push(`DEBT lists ${owed} at z-index ${v} but only ${n} remain - lower the entry`);
}
for (const [v, n] of Object.entries(DEBT)) {
  if (!raw[v]) problems.push(`DEBT still lists z-index ${v} (${n}) but none remain - remove the entry`);
}

const tokens = {};
for (const f of files) {
  const re = /(--z-[a-z0-9-]+)\s*:\s*(-?\d+)\s*;/g;
  const text = fs.readFileSync(path.join(CSS_DIR, f), 'utf8');
  let m;
  while ((m = re.exec(text))) {
    const [, name, val] = m;
    if (tokens[val] && tokens[val] !== name) {
      problems.push(`z-index ${val} is claimed by both ${tokens[val]} and ${name}`);
    }
    tokens[val] = name;
  }
}
if (!Object.keys(tokens).length) problems.push('no --z- tokens found in frontend/css/');

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
/* The count is in the message on purpose: eleven intents is where this landed, not where it has
   to stop. Nine was his starting point, and a surface that needs a name should get one - a name
   beats a number every time. What must not happen is a number with no name behind it. */
console.log(`ok: ${Object.keys(tokens).length} z-index tokens across 11 intents, ${Object.keys(raw).length} debt values (debt can only shrink; a new raw number fails)`);
