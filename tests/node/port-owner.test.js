'use strict';
/**
 * Who holds a port, and what the start says about it.
 *
 *   node --test tests/port-owner.test.js
 *
 * The parsing cases are the exact shapes the tools print, including the one that matters most: a
 * port held by another user's process has no `users:` section at all, because only root may see
 * those, and that absence has to read as "not visible", not as "nothing is listening".
 *
 * The two behavioural cases open a real socket on this machine and close it again. They need `ss`,
 * which every Linux CI runner has, and they never touch a port the application uses.
 */
const test = require('node:test');
const assert = require('node:assert');
const net = require('net');

const {
  parseSs,
  parseDockerPs,
  listening,
  investigatePort,
  isOurServer,
} = require('../../backend/db/port-owner');

test('a listener this user owns is read with its pid', () => {
  const line = 'LISTEN 0 4096 127.0.0.1:3306 0.0.0.0:* users:(("node",pid=2593,fd=22))';
  assert.deepStrictEqual(parseSs(line), [{ name: 'node', pid: 2593 }]);
});

test('a listener this user cannot see is not read as nothing', () => {
  const line = 'LISTEN 0 4096 127.0.0.1:3306 0.0.0.0:*';
  assert.deepStrictEqual(parseSs(line), [{ name: '', pid: null }]);
});

test('two processes on one socket are both kept', () => {
  const line = 'LISTEN 0 4096 127.0.0.1:3000 0.0.0.0:* users:(("node",pid=11,fd=3),("node",pid=12,fd=4))';
  assert.deepStrictEqual(parseSs(line), [{ name: 'node', pid: 11 }, { name: 'node', pid: 12 }]);
});

test('no output is no listener', () => {
  assert.deepStrictEqual(parseSs(''), []);
});

test('a published port names its container, its state and its compose service', () => {
  const text = 'huntyourtrack-mysql-1|exited|mysql|huntyourtrack\nhuntyourtrack-mongodb-1|running|mongodb|huntyourtrack';
  assert.deepStrictEqual(parseDockerPs(text), [
    { container: 'huntyourtrack-mysql-1', state: 'exited', service: 'mysql', project: 'huntyourtrack' },
    { container: 'huntyourtrack-mongodb-1', state: 'running', service: 'mongodb', project: 'huntyourtrack' },
  ]);
});

test('a container with no compose labels still has a name and a state', () => {
  assert.deepStrictEqual(parseDockerPs('some-container|running||'), [
    { container: 'some-container', state: 'running', service: '', project: '' },
  ]);
});

test('this test process is not this checkout\'s server', () => {
  assert.equal(isOurServer(process.pid), false, 'a test file is not backend/server.js');
  assert.equal(isOurServer(0), false);
});

test('a socket this test opens is found, with this process named as the holder', async () => {
  const server = net.createServer(() => {});
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    const held = await listening(port);
    assert.equal(held.listening, true);
    const named = held.entries.find((entry) => entry.pid);
    assert.ok(named, 'ss names the process for a socket this user owns');
    assert.equal(named.pid, process.pid);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('a held port that is not this checkout\'s server is named and left alone', async () => {
  const server = net.createServer(() => {});
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    const found = await investigatePort(port, { allowStop: true });
    const text = found.lines.join('\n');
    assert.equal(found.stopped, false);
    assert.match(text, new RegExp(`${port} is held by`));
    assert.match(text, /left alone/);
    assert.equal(server.listening, true, 'the socket is still open: nothing was stopped');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('a port with nothing on it and a connection that was still accepted means a rule in between', async () => {
  const server = net.createServer(() => {});
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  const found = await investigatePort(port);
  const text = found.lines.join('\n');
  assert.equal(found.stopped, false);
  assert.match(text, /Nothing is listening on \d+/);
  assert.match(text, /redirect|REDIRECT|Proxy processes/i);
});
