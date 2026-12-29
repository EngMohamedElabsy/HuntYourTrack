/* PUT /roadmap read `track` and `roadmap` out of the body and dropped everything else without a
 * word. The expensive version of that on this route is a plan that saves with part of itself
 * missing: a caller that posted { track, roadmap, steps } had `steps` discarded and a 200 back, and
 * a caller that posted { track, plan } got "roadmap must be a JSON object" with no hint which key
 * was wrong.
 *
 * These cases pin the keys the roadmap page actually sends (read out of frontend/js/server-mode.js,
 * the layer that builds the request) and the refusal that names anything else.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { ROADMAP_KEYS } = require('../../backend/routes/roadmap.api.routes');
const { refuseUnknown } = require('../../backend/lib/body-keys');

const SERVER_MODE = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'js', 'server-mode.js'), 'utf8');

/** the keys of the object literal the roadmap save passes to request('PUT', '/roadmap', ...) */
function savedKeys() {
  const at = SERVER_MODE.indexOf("request('PUT', '/roadmap', {");
  assert.ok(at > -1, 'server-mode.js still saves a roadmap');
  const open = SERVER_MODE.indexOf('{', at);
  let depth = 0;
  for (let i = open; i < SERVER_MODE.length; i += 1) {
    if (SERVER_MODE[i] === '{') depth += 1;
    else if (SERVER_MODE[i] === '}') {
      depth -= 1;
      if (depth === 0) return [...SERVER_MODE.slice(open + 1, i).matchAll(/([A-Za-z_$][\w$]*)\s*:/g)].map((m) => m[1]);
    }
  }
  throw new Error('the roadmap save body in server-mode.js has no closing brace');
}

test('the roadmap page saves track and roadmap, and the route reads both', () => {
  assert.deepStrictEqual(savedKeys().sort(), ['roadmap', 'track']);
  for (const key of savedKeys()) assert.ok(ROADMAP_KEYS.includes(key), `the route would refuse ${key}, which the page sends`);
});

test('a roadmap body refuses a key it does not read, by name', () => {
  assert.throws(
    () => refuseUnknown('A roadmap', { track: 'cloud-devops', plan: {} }, ROADMAP_KEYS),
    (err) => err.status === 400
      && /"plan" is not a field this route reads/.test(err.message)
      && /roadmap/.test(err.message)
  );
  assert.throws(
    () => refuseUnknown('A roadmap', { track: 'cloud-devops', roadmap: {}, steps: [] }, ROADMAP_KEYS),
    (err) => err.status === 400 && /"steps" is not a field this route reads/.test(err.message)
  );
});

test('the body the page sends still passes, including the track default', () => {
  assert.doesNotThrow(() => refuseUnknown('A roadmap', { track: 'cloud-devops', roadmap: { steps: [] } }, ROADMAP_KEYS));
  assert.doesNotThrow(() => refuseUnknown('A roadmap', { roadmap: { steps: [] } }, ROADMAP_KEYS), 'track is optional and defaults on the route');
});

test('a body that is not an object is refused rather than read as empty', () => {
  for (const body of [[], 'track=x', 7]) {
    assert.throws(() => refuseUnknown('A roadmap', body, ROADMAP_KEYS), (err) => err.status === 400);
  }
});
