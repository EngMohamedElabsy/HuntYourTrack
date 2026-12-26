'use strict';
/**
 * A deployment answers the browser that reached it, and no other.
 *
 * WHY. The deploy path pinned `ALLOWED_ORIGINS=http://localhost:3000` in compose and in the k8s
 * ConfigMap. That is right for exactly one machine and wrong for every real one: a stack behind a
 * reverse proxy on :80, a cluster ingress at another name, or a site hosted somewhere else all got
 * their API calls refused by CORS while every health check stayed green. The fix is not a better
 * constant - it is to compare the calling origin with the host the request actually arrived on, so
 * the ordinary same-host deployment needs no list at all, and `ALLOWED_ORIGINS` is left for a caller
 * that really is somewhere else.
 *
 * The comparison is what these tests pin: same host allowed, a different host refused, the proxy's
 * own header honoured, a named origin allowed from anywhere, and the wildcard still advertising no
 * credentials.
 */
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');

process.env.TOKEN_SECRET = 'test-token-secret-for-cors-policy-suite-32bytes!!';
process.env.ALLOWED_ORIGINS = '';
const env = require('../../backend/config/env');
const { createApp } = require('../../backend/app');

const listen = (app) => new Promise((resolve) => {
  const server = app.listen(0, '127.0.0.1', () => resolve(server));
});

/** One GET /api/v1/ping with an Origin and a Host, returning the response headers. */
const request = (server, { origin, host = 'app.example.test', forwardedHost } = {}) => new Promise((resolve, reject) => {
  const headers = { Host: host };
  if (origin) headers.Origin = origin;
  if (forwardedHost) headers['X-Forwarded-Host'] = forwardedHost;
  const req = http.request({
    hostname: '127.0.0.1',
    port: server.address().port,
    path: '/api/v1/ping',
    method: 'GET',
    headers,
  }, (res) => {
    res.resume();
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers }));
  });
  req.on('error', reject);
  req.end();
});

test("the deploy path's empty value means no extra origins, not the wildcard", () => {
  /* compose and the ConfigMap set ALLOWED_ORIGINS to the empty string. Read as `|| '*'` that fell
     straight back to the wildcard and the stack stayed open to every site - found by running the
     server with the variable empty and watching it reflect an unrelated origin. Unset still means
     the permissive default a laptop run has always had. */
  const { spawnSync } = require('node:child_process');
  const path = require('node:path');
  const read = (value) => {
    const environment = { ...process.env };
    if (value === undefined) delete environment.ALLOWED_ORIGINS;
    else environment.ALLOWED_ORIGINS = value;
    const out = spawnSync(process.execPath, ['-e', "process.stdout.write(JSON.stringify(require('./backend/config/env').allowedOrigins))"], {
      cwd: path.join(__dirname, '..', '..'),
      encoding: 'utf-8',
      env: environment,
    });
    assert.equal(out.status, 0, out.stderr);
    return JSON.parse(out.stdout);
  };
  assert.deepEqual(read(''), [], 'empty is an empty list');
  assert.deepEqual(read(undefined), ['*'], 'unset is still the permissive default');
  assert.deepEqual(read(' http://a.example , http://b.example '), ['http://a.example', 'http://b.example']);
});

const withOrigins = async (origins, run) => {
  const saved = env.allowedOrigins;
  env.allowedOrigins = origins;
  const server = await listen(createApp({ mode: 'lite' }));
  try {
    await run(server);
  } finally {
    env.allowedOrigins = saved;
    await new Promise((resolve) => server.close(resolve));
  }
};

test('the host serving the site may call it, with no list configured', async () => {
  await withOrigins([], async (server) => {
    const { status, headers } = await request(server, { origin: 'http://app.example.test', host: 'app.example.test' });
    assert.equal(status, 200);
    assert.equal(headers['access-control-allow-origin'], 'http://app.example.test', 'the site the stack serves is same-origin');
    assert.equal(headers['access-control-allow-credentials'], 'true', 'a named origin gets the credentialed answer');
  });
});

test('another site may not, and gets no allow-origin header at all', async () => {
  await withOrigins([], async (server) => {
    const { headers } = await request(server, { origin: 'http://somewhere-else.example.test', host: 'app.example.test' });
    assert.strictEqual(headers['access-control-allow-origin'], undefined);
  });
});

test('behind a proxy the public host is the one compared, not the upstream name', async () => {
  /* The proxy header is believed only because the deployment declares the proxy. Without
     TRUST_PROXY the same request is a stranger writing a header, which is what the next test
     pins. */
  process.env.TRUST_PROXY = 'true';
  try {
    await withOrigins([], async (server) => {
      const { headers } = await request(server, {
        origin: 'https://huntyourtrack.example.test',
        host: 'backend:3000',
        forwardedHost: 'huntyourtrack.example.test',
      });
      assert.equal(headers['access-control-allow-origin'], 'https://huntyourtrack.example.test', 'the ingress name is the site the browser reached');
    });
  } finally {
    delete process.env.TRUST_PROXY;
  }
});

test('without a declared proxy the forwarded host is just a header the caller wrote', async () => {
  delete process.env.TRUST_PROXY;
  await withOrigins([], async (server) => {
    const { headers } = await request(server, {
      origin: 'https://attacker.example.test',
      host: 'backend:3000',
      forwardedHost: 'attacker.example.test',
    });
    assert.strictEqual(headers['access-control-allow-origin'], undefined, 'and it buys nothing');
  });
});

test('a named origin is allowed from a host that is not its own', async () => {
  await withOrigins(['http://site.example.test'], async (server) => {
    const named = await request(server, { origin: 'http://site.example.test', host: 'api.example.test' });
    assert.equal(named.headers['access-control-allow-origin'], 'http://site.example.test', 'the list still works for a site hosted elsewhere');
    const other = await request(server, { origin: 'http://not-on-the-list.example.test', host: 'api.example.test' });
    assert.strictEqual(other.headers['access-control-allow-origin'], undefined, 'naming one origin does not open the rest');
  });
});

test('a request with no Origin is answered with a bare wildcard and no credentials', async () => {
  await withOrigins([], async (server) => {
    const { headers } = await request(server, { host: 'app.example.test' });
    assert.equal(headers['access-control-allow-origin'], '*', 'curl and server-to-server calls carry no Origin');
    assert.strictEqual(headers['access-control-allow-credentials'], undefined);
  });
});

test('the wildcard in the list still refuses to advertise credentials', async () => {
  await withOrigins(['*'], async (server) => {
    const { headers } = await request(server, { origin: 'http://anywhere.example.test', host: 'app.example.test' });
    assert.equal(headers['access-control-allow-origin'], 'http://anywhere.example.test');
    assert.strictEqual(headers['access-control-allow-credentials'], undefined, 'a wildcard next to credentials would tell every site it may send this browser cookies');
  });
});
