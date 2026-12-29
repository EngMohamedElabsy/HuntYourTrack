'use strict';
/*
 * A URL in a message is untrusted input, and the server is the one that fetches it.
 *
 * These are the refusals that keep a chat message from being used to probe the network the product
 * runs on, plus the one that matters most: the address that was checked is the address that is
 * connected to. A guard that resolves the name and then hands the URL to something that resolves it
 * again has a window in which the answer changes - that is DNS rebinding - and these tests hold both
 * halves of the fix: the guard returns the approved address, and the request is given that address
 * through a lookup that never asks DNS again.
 *
 * Run: node --test tests/link-preview-refuses-private-addresses.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const { checkUrl, isBlockedAddress, readPreview, fetchPreview, MAX_HOPS, MAX_BYTES, BUDGET_MS } = require('../../backend/lib/link-preview');

const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];

function fakeResponse({ status = 200, headers = {}, body = '' } = {}) {
  const listeners = {};
  const res = {
    statusCode: status,
    headers,
    on(event, fn) { (listeners[event] = listeners[event] || []).push(fn); return res; },
    destroy() {},
    _emit() {
      setTimeout(() => {
        if (body) (listeners.data || []).forEach((fn) => fn(Buffer.from(body)));
        (listeners.end || []).forEach((fn) => fn());
        (listeners.close || []).forEach((fn) => fn());
      }, 0);
    }
  };
  res._emit();
  return res;
}

const html = (title) => fakeResponse({ headers: { 'content-type': 'text/html' }, body: '<html><head><title>' + title + '</title></head></html>' });

test('a private address is refused before anything is fetched', async () => {
  for (const url of [
    'http://127.0.0.1:3306/',
    'http://localhost/',
    'http://169.254.169.254/latest/meta-data/',
    'http://10.0.0.5/',
    'http://192.168.1.1/',
    'http://172.16.4.4/',
    'http://[::1]/',
    'http://0.0.0.0/'
  ]) {
    const out = await checkUrl(url, { lookup: publicLookup });
    assert.strictEqual(out.ok, false, url + ' must be refused');
  }
});

test('a public name that resolves to a private address is refused', async () => {
  const out = await checkUrl('https://looks-public.example/page', { lookup: async () => [{ address: '127.0.0.1', family: 4 }] });
  assert.strictEqual(out.ok, false);
  assert.strictEqual(out.reason, 'PRIVATE_ADDRESS');
});

test('one private answer among several is enough to refuse', async () => {
  const out = await checkUrl('https://mixed.example/', {
    lookup: async () => [{ address: '93.184.216.34', family: 4 }, { address: '10.1.2.3', family: 4 }]
  });
  assert.strictEqual(out.ok, false);
});

test('the guard answers with the address the request must use', async () => {
  const out = await checkUrl('https://www.coursera.org/learn/machine-learning', { lookup: publicLookup });
  assert.strictEqual(out.ok, true);
  assert.strictEqual(out.address, '93.184.216.34', 'the approved address comes back with the answer');
  assert.strictEqual(out.family, 4);
  assert.strictEqual(out.url.hostname, 'www.coursera.org', 'and the hostname stays in the URL for TLS');
});

test('DNS rebinding: a name that answers public and then loopback never reaches loopback', async () => {
  let lookups = 0;
  const lookup = async () => {
    lookups++;
    return lookups === 1
      ? [{ address: '93.184.216.34', family: 4 }]
      : [{ address: '127.0.0.1', family: 4 }];
  };
  let connectedTo = null;
  const request = async (url, approved) => {
    connectedTo = approved.address;
    return html('ok');
  };
  const out = await fetchPreview('https://rebind.example/page', { lookup, request });
  assert.strictEqual(out.card.title, 'ok');
  assert.strictEqual(lookups, 1, 'the name was resolved exactly once');
  assert.strictEqual(connectedTo, '93.184.216.34', 'and the connection used the address that was checked');
});

test('a redirect into a private address is refused at the hop, before it is fetched', async () => {
  const seen = [];
  const request = async (url) => {
    seen.push(url.href);
    if (seen.length === 1) return fakeResponse({ status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data/' } });
    return html('should never be read');
  };
  const out = await fetchPreview('https://example.com/start', { lookup: publicLookup, request });
  assert.strictEqual(out.card, undefined);
  assert.strictEqual(out.failure, 'PRIVATE_ADDRESS');
  assert.strictEqual(seen.length, 1, 'the second address was never requested');
});

test('the redirect cap is the number of hops', async () => {
  let calls = 0;
  const request = async () => {
    calls++;
    return fakeResponse({ status: 302, headers: { location: 'https://example.com/again' } });
  };
  const out = await fetchPreview('https://example.com/start', { lookup: publicLookup, request });
  assert.strictEqual(out.failure, 'TOO_MANY_REDIRECTS');
  assert.ok(calls <= MAX_HOPS + 1);
});

test('a page that is not HTML is refused and its body is not read', async () => {
  let destroyed = false;
  const request = async () => {
    const res = fakeResponse({ status: 200, headers: { 'content-type': 'application/pdf' } });
    res.destroy = () => { destroyed = true; };
    return res;
  };
  const out = await fetchPreview('https://example.com/file.pdf', { lookup: publicLookup, request });
  assert.strictEqual(out.failure, 'NOT_HTML');
  assert.strictEqual(destroyed, true, 'the socket was let go rather than left to time out');
});

test('a dead host is a failure, not an exception', async () => {
  const request = async () => { throw Object.assign(new Error('ECONNREFUSED'), { code: 'ECONNREFUSED' }); };
  const out = await fetchPreview('https://example.com/x', { lookup: publicLookup, request });
  assert.strictEqual(out.failure, 'UNREACHABLE');
});

test('a timeout is a timeout', async () => {
  const request = async () => { throw Object.assign(new Error('TIMEOUT'), { code: 'TIMEOUT' }); };
  const out = await fetchPreview('https://example.com/slow', { lookup: publicLookup, request });
  assert.strictEqual(out.failure, 'TIMEOUT');
});

test('a non-200 is a failure with the code in it', async () => {
  const request = async () => fakeResponse({ status: 404 });
  const out = await fetchPreview('https://example.com/missing', { lookup: publicLookup, request });
  assert.strictEqual(out.failure, 'HTTP_404');
});

test('the caps are the ones the route enforces', () => {
  assert.strictEqual(MAX_HOPS, 3);
  assert.strictEqual(MAX_BYTES, 512 * 1024);
  assert.ok(BUDGET_MS <= 10000, 'one budget for the whole preview, not one per hop');
});

test('the ranges are the documented ones', () => {
  for (const addr of ['10.0.0.1', '172.31.255.255', '192.168.0.1', '127.0.0.1', '169.254.1.1', '100.64.0.1', '224.0.0.1', '::1', 'fd00::1', 'fe80::1']) {
    assert.strictEqual(isBlockedAddress(addr), true, addr + ' is blocked');
  }
  for (const addr of ['93.184.216.34', '8.8.8.8', '172.32.0.1', '2606:4700::1111']) {
    assert.strictEqual(isBlockedAddress(addr), false, addr + ' is allowed');
  }
});

test('the reader takes the page head and nothing else', () => {
  const page = '<html><head><title>Fallback title</title>'
    + '<meta property="og:title" content="A course &amp; its track">'
    + '<meta property="og:description" content="What it teaches.">'
    + '<meta property="og:image" content="/cover.png">'
    + '</head><body><script>steal()</script></body></html>';
  const card = readPreview(page, 'https://www.coursera.org/learn/x');
  assert.strictEqual(card.title, 'A course & its track');
  assert.strictEqual(card.description, 'What it teaches.');
  assert.strictEqual(card.image, 'https://www.coursera.org/cover.png');
  assert.strictEqual(card.site, 'coursera.org');
});

test('a page with nothing to say is not a card', () => {
  assert.strictEqual(readPreview('<html><head></head><body>hello</body></html>', 'https://example.com/'), null);
});
