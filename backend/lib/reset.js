'use strict';
/* Single-use password-reset tokens, and the link that carries one. */
const crypto = require('crypto');

const TTL_MINUTES = Number(process.env.RESET_TTL_MINUTES || 30);
const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const hits = new Map();

function mintToken() {
  return crypto.randomBytes(32).toString('hex');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

/* A small limiter of its own: five requests per address and mailbox in fifteen minutes.
 * It answers the same way whether or not the address exists, so the limit itself cannot be
 * used to tell a real account from an invented one. */
function allow(key) {
  const now = Date.now();
  const record = hits.get(key) || { count: 0, resetAt: now + WINDOW_MS };
  if (now > record.resetAt) {
    record.count = 1;
    record.resetAt = now + WINDOW_MS;
  } else {
    record.count += 1;
  }
  hits.set(key, record);
  return record.count <= MAX_PER_WINDOW;
}

function origin(req) {
  const configured = process.env.PUBLIC_ORIGIN || '';
  if (configured) return String(configured).replace(/\/+$/, '');
  const host = (req && req.headers && req.headers.host) || 'localhost:3000';
  const proto = (req && req.protocol) || 'http';
  return `${proto}://${host}`;
}

function link(req, token) {
  return `${origin(req)}/pages/reset.html?token=${encodeURIComponent(token)}`;
}

function text(linkUrl) {
  return [
    'Someone asked to reset the password for this HuntYourTrack account.',
    '',
    'Open this link to choose a new password:',
    linkUrl,
    '',
    `The link works once and expires in ${TTL_MINUTES} minutes. If you did not ask for it, ignore this message: nothing has changed.`,
  ].join('\n');
}

module.exports = { TTL_MINUTES, mintToken, hashToken, allow, link, text };
