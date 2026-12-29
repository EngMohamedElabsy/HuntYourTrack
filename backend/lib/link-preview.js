'use strict';
/*
 * A link in a message, turned into a preview card - safely.
 *
 * WHY THE SERVER FETCHES. A chat message holding an address should show the page's own title,
 * description and picture, the way a chat app does. That has to happen on our server and not in the
 * reader's browser: if the browser fetched it, the linked site would learn who is reading the
 * conversation and when, for every link in every thread. So the fetch lives here, once per address,
 * and the answer is cached for everyone who sees that link.
 *
 * WHAT MAKES IT DANGEROUS, AND HOW EACH PART IS ANSWERED.
 * A URL in a message is untrusted input, and a server that fetches untrusted URLs on demand is how a
 * product gets used to probe its own network. Four rules follow, and each is code rather than a good
 * intention:
 *
 *   1. The address is checked before it is used: private, loopback, link-local, carrier-grade NAT,
 *      multicast, IPv6 unique-local, and names that mean this machine are all refused.
 *   2. The address that was CHECKED is the address that is CONNECTED TO. Resolving twice - once for
 *      the guard, once for the request - leaves a window in which a name answers a public address for
 *      the check and 127.0.0.1 for the connection. That is DNS rebinding. The fix is that the socket
 *      is given the approved address through a `lookup` that never asks DNS again, while the URL keeps
 *      its hostname so TLS still validates the certificate against the name.
 *   3. Redirects are followed by hand, so every hop passes both rules again.
 *   4. One time budget for the whole preview (not one per hop), one byte cap, one redirect cap, and a
 *      body that will not be used is destroyed rather than left to time out.
 *
 * The parser is a reader, not a browser: no script runs, no subresource is fetched, and only the
 * head's own metadata is read.
 */
const dns = require('node:dns').promises;
const net = require('node:net');
const http = require('node:http');
const https = require('node:https');

const MAX_BYTES = 512 * 1024;
const MAX_HOPS = 3;
const BUDGET_MS = 6000;
const MAX_TITLE = 200;
const MAX_DESCRIPTION = 300;
const MAX_URL = 2048;

/* ---------------------------------------------------------------- the guard */

/** A hostname is refused when it is an IP literal in a range no public page lives in. */
function isBlockedAddress(address) {
  const family = net.isIP(address);
  if (family === 4) {
    const [a, b] = address.split('.').map(Number);
    if (a === 0) return true;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (family === 6) {
    const lower = address.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (lower.startsWith('fe80')) return true;
    if (lower.startsWith('::ffff:')) return isBlockedAddress(lower.slice(7));
    return false;
  }
  return true;
}

/**
 * The address a URL asks for, or the reason it may not be fetched.
 * Answers { ok: true, url, address, family } or { ok: false, reason }. The address it answers with is
 * the one the caller must connect to: that is the whole point of returning it rather than a boolean.
 */
async function checkUrl(input, opts = {}) {
  const lookup = opts.lookup
    || (async (host) => (await dns.lookup(host, { all: true })).map((r) => ({ address: r.address, family: r.family })));
  let url;
  try {
    url = new URL(String(input || '').trim());
  } catch (e) {
    return { ok: false, reason: 'NOT_A_URL' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { ok: false, reason: 'NOT_HTTP' };
  if (url.username || url.password) return { ok: false, reason: 'HAS_CREDENTIALS' };
  if (String(input).length > MAX_URL) return { ok: false, reason: 'TOO_LONG' };

  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) {
    if (isBlockedAddress(host)) return { ok: false, reason: 'PRIVATE_ADDRESS' };
    return { ok: true, url, address: host, family: net.isIP(host) };
  }
  const lower = host.toLowerCase();
  if (lower === 'localhost' || lower.endsWith('.localhost') || lower.endsWith('.local') || lower.endsWith('.internal')) {
    return { ok: false, reason: 'PRIVATE_ADDRESS' };
  }

  let answers;
  try {
    answers = await lookup(host);
  } catch (e) {
    return { ok: false, reason: 'UNRESOLVED' };
  }
  const list = (answers || [])
    .map((a) => (typeof a === 'string' ? { address: a, family: net.isIP(a) } : a))
    .filter((a) => a && a.address);
  if (!list.length) return { ok: false, reason: 'UNRESOLVED' };
  if (list.some((a) => isBlockedAddress(a.address))) return { ok: false, reason: 'PRIVATE_ADDRESS' };
  return { ok: true, url, address: list[0].address, family: list[0].family || net.isIP(list[0].address) };
}

/* ---------------------------------------------------------------- the reader */

function decodeEntities(text) {
  return String(text || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');
}

function clean(value, max) {
  const text = decodeEntities(value).replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '\u2026' : text;
}

/** The content of the first <meta> whose name or property is one of these. */
function metaContent(html, names) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const name of names) {
    for (const tag of tags) {
      const key = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i);
      if (!key || key[1].toLowerCase() !== name.toLowerCase()) continue;
      const content = tag.match(/\bcontent\s*=\s*["']([\s\S]*?)["']/i);
      if (content && content[1].trim()) return content[1];
    }
  }
  return '';
}

function firstMatch(html, re) {
  const m = html.match(re);
  return m ? m[1] : '';
}

/** What a page says about itself, from its own head. No script runs and no subresource is fetched. */
function readPreview(html, pageUrl) {
  const head = String(html || '');
  const title = clean(
    metaContent(head, ['og:title', 'twitter:title']) || firstMatch(head, /<title[^>]*>([\s\S]*?)<\/title>/i),
    MAX_TITLE
  );
  const description = clean(
    metaContent(head, ['og:description', 'twitter:description', 'description']),
    MAX_DESCRIPTION
  );
  const imageRaw = clean(metaContent(head, ['og:image', 'og:image:url', 'twitter:image', 'twitter:image:src']), 600);
  let image = '';
  if (imageRaw) {
    try { image = new URL(imageRaw, pageUrl).href; } catch (e) { image = ''; }
    if (image && !/^https?:\/\//i.test(image)) image = '';
  }
  let site = '';
  try { site = new URL(pageUrl).hostname.replace(/^www\./, ''); } catch (e) { site = ''; }
  if (!title && !description && !image) return null;
  return { title, description, image, site };
}

/* ---------------------------------------------------------------- fetching */

function looksLikeHtml(contentType) {
  return /^text\/html|^application\/xhtml\+xml/i.test(String(contentType || ''));
}

/**
 * One request, to the address that was approved, with the hostname still in the URL so TLS validates
 * the certificate against the name. The `lookup` handed to the socket answers from the approved
 * address and never asks DNS: a second answer is the rebinding window, and there is no second answer.
 */
function requestApproved(url, approved, opts) {
  return new Promise((resolve, reject) => {
    const mod = url.protocol === 'https:' ? https : http;
    const req = mod.request({
      protocol: url.protocol,
      hostname: url.hostname,
      port: url.port || (url.protocol === 'https:' ? 443 : 80),
      path: url.pathname + url.search,
      method: 'GET',
      headers: {
        'user-agent': 'HuntYourTrack link preview (+https://engmohamedelabsy.github.io/HuntYourTrack/)',
        accept: 'text/html,application/xhtml+xml'
      },
      lookup: (host, o, cb) => cb(null, approved.address, approved.family)
    }, (res) => resolve(res));
    req.setTimeout(opts.timeoutMs, () => {
      req.destroy(Object.assign(new Error('TIMEOUT'), { code: 'TIMEOUT' }));
    });
    req.on('error', reject);
    req.end();
  });
}

/** Read at most the cap, and let go of the rest. */
function readCapped(res) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve(Buffer.concat(chunks).toString('utf8'));
    };
    res.on('data', (chunk) => {
      const room = MAX_BYTES - size;
      if (room <= 0) { res.destroy(); return; }
      chunks.push(chunk.subarray(0, room));
      size += Math.min(chunk.length, room);
      if (size >= MAX_BYTES) { res.destroy(); }
    });
    res.on('end', finish);
    res.on('close', finish);
    res.on('error', reject);
  });
}

/**
 * Fetch one address, following redirects by hand so each hop is checked like the first.
 * Answers { card } or { failure }, where failure is a code and never an exception the caller reads.
 */
async function fetchPreview(startUrl, opts = {}) {
  const lookup = opts.lookup;
  const request = opts.request || requestApproved;
  const startedAt = Date.now();
  let url = startUrl;

  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    const left = BUDGET_MS - (Date.now() - startedAt);
    if (left <= 0) return { failure: 'TIMEOUT' };

    const guard = await checkUrl(url, lookup ? { lookup } : {});
    if (!guard.ok) return { failure: guard.reason };

    let res;
    try {
      res = await request(guard.url, guard, { timeoutMs: left });
    } catch (err) {
      return { failure: err && (err.code === 'TIMEOUT' || err.name === 'AbortError') ? 'TIMEOUT' : 'UNREACHABLE' };
    }

    const status = Number(res.statusCode || res.status || 0);
    const location = res.headers && res.headers.location;

    if (status >= 300 && status < 400) {
      if (!location) { if (res.destroy) res.destroy(); return { failure: 'NO_LOCATION' }; }
      if (res.destroy) res.destroy();
      try {
        url = new URL(location, guard.url.href).href;
      } catch (e) {
        return { failure: 'BAD_REDIRECT' };
      }
      continue;
    }

    if (status < 200 || status >= 300) {
      if (res.destroy) res.destroy();
      return { failure: 'HTTP_' + status };
    }

    const type = res.headers && (res.headers['content-type']
      || (typeof res.headers.get === 'function' ? res.headers.get('content-type') : ''));
    if (!looksLikeHtml(type)) {
      /* The body is not going to be read: let it go now rather than leave the socket to the budget. */
      if (res.destroy) res.destroy();
      return { failure: 'NOT_HTML' };
    }

    let html;
    try {
      html = await readCapped(res);
    } catch (err) {
      return { failure: 'UNREADABLE' };
    }
    const card = readPreview(html, guard.url.href);
    if (!card) return { failure: 'NOTHING_TO_SHOW' };
    return { card };
  }
  return { failure: 'TOO_MANY_REDIRECTS' };
}

/* ---------------------------------------------------------------- the cache */

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX = 500;
const cache = new Map();

function cached(url) {
  const hit = cache.get(url);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(url);
    return null;
  }
  return hit.card;
}

function remember(url, card) {
  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next();
    if (!oldest.done) cache.delete(oldest.value);
  }
  cache.set(url, { at: Date.now(), card });
}

module.exports = {
  checkUrl,
  isBlockedAddress,
  readPreview,
  decodeEntities,
  fetchPreview,
  cached,
  remember,
  cache,
  MAX_BYTES,
  MAX_HOPS,
  BUDGET_MS,
  MAX_URL
};
