/* The messaging routes read a body key by key and used to drop anything else in silence. That is
 * how a caller who wrote `participant_email` got a conversation with the platform and a 201, while
 * the person they meant to message was never in it. These cases pin the three things that keep that
 * from happening again: the keys the messaging panel actually posts are accepted, an unknown key is
 * refused by name, and the refusal says what the route does read.
 *
 * The page's keys are read out of frontend/js/messages.js rather than copied here, so a field added
 * to the panel without a name in backend/lib/message-body.js fails this file instead of a walk.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { threadBody, replyBody } = require('../backend/lib/message-body');

const PANEL = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'js', 'messages.js'), 'utf8');

/** the keys of the body a `send('POST', route, ...)` call posts: a literal, or a variable the
 *  panel builds and then adds a key to (`payload.participantEmail = ...`) */
function literalKeys(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1;
    else if (text[i] === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(open + 1, i);
    }
  }
  throw new Error('a body object in frontend/js/messages.js has no closing brace');
}

function postedKeys(route) {
  const keys = [];
  const needle = `send('POST', '${route}', `;
  let at = PANEL.indexOf(needle);
  while (at > -1) {
    let i = at + needle.length;
    while (PANEL[i] === ' ') i += 1;
    if (PANEL[i] === '{') {
      for (const m of literalKeys(PANEL, i).matchAll(/([A-Za-z_$][\w$]*)\s*:/g)) keys.push(m[1]);
    } else {
      const name = (PANEL.slice(i).match(/^([A-Za-z_$][\w$]*)/) || [])[1];
      assert.ok(name, `the ${route} call passes something this test cannot read`);
      const decl = new RegExp(`(?:var|let|const) ${name} = \\{`);
      const found = PANEL.slice(0, at).match(decl);
      if (found) {
        const open = PANEL.indexOf('{', found.index + found[0].length - 1);
        for (const m of literalKeys(PANEL, open).matchAll(/([A-Za-z_$][\w$]*)\s*:/g)) keys.push(m[1]);
      }
      const assigned = new RegExp(`${name}\\.([A-Za-z_$][\\w$]*) =`, 'g');
      for (const m of PANEL.matchAll(assigned)) keys.push(m[1]);
    }
    at = PANEL.indexOf(needle, i + 1);
  }
  return keys;
}

test('the messaging panel posts a thread with these keys, and the route accepts every one', () => {
  const keys = postedKeys('/threads');
  assert.deepStrictEqual([...new Set(keys)].sort(), ['category', 'message', 'participantEmail', 'subject']);
  for (const key of keys) {
    assert.doesNotThrow(() => threadBody({ subject: 'S', [key]: 'x' }), `the route would refuse ${key}, which the panel sends`);
  }
});

test('the messaging panel posts a reply with threadId and text, and the route accepts both', () => {
  const keys = postedKeys('/messages');
  assert.deepStrictEqual([...new Set(keys)].sort(), ['text', 'threadId']);
  const body = replyBody({ threadId: 't-1', text: ' hello ' });
  assert.strictEqual(body.threadId, 't-1');
  assert.strictEqual(body.text, 'hello');
});

test('a key the route does not read is refused by name, and the refusal lists what it does read', () => {
  assert.throws(
    () => threadBody({ subject: 'S', participant_email: 'sam@example.com' }),
    (err) => err.status === 400
      && /"participant_email" is not a field this route reads/.test(err.message)
      && /participantEmail/.test(err.message)
  );
  assert.throws(
    () => replyBody({ threadId: 't-1', body_text: 'hi' }),
    (err) => err.status === 400 && /"body_text" is not a field this route reads/.test(err.message)
  );
});

test('several unknown keys are all named', () => {
  assert.throws(
    () => threadBody({ subject: 'S', foo: 1, bar: 2 }),
    (err) => err.status === 400 && /fields "foo", "bar" are not a field this route reads/.test(err.message)
  );
});

test('the names the routes already accepted keep working', () => {
  assert.strictEqual(threadBody({ text: 'from text' }).text, 'from text');
  assert.strictEqual(threadBody({ message: 'from message' }).text, 'from message');
  assert.strictEqual(replyBody({ thread_id: 't-2', body: 'from body' }).threadId, 't-2');
  assert.strictEqual(replyBody({ threadId: 't-3', message: 'from message' }).text, 'from message');
  assert.strictEqual(threadBody({ participantId: 'uuid-1' }).participantId, 'uuid-1');
});

test('a body that is not an object is refused rather than read as empty', () => {
  for (const body of [[], 'text=hi', 7]) {
    assert.throws(() => threadBody(body), (err) => err.status === 400);
    assert.throws(() => replyBody(body), (err) => err.status === 400);
  }
});
