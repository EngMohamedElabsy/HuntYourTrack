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

/* The origin a reset link points at is configuration, never the request.
 *
 * It used to fall back to the Host header, which is a value the caller writes: a request with
 * Host: attacker.example produced a real reset mail whose link pointed at the attacker's domain,
 * with a live single-use token in it. Anyone who knew an address could take the account over by
 * asking for a reset and waiting for the person to click.
 *
 * So this reads PUBLIC_ORIGIN and nothing else. When it is unset the answer is the empty string
 * and the caller sends no mail at all: a reset that cannot be delivered to the right origin is
 * not a reset, and guessing from the request is how the hole existed. */
function configuredOrigin() {
  const raw = String(process.env.PUBLIC_ORIGIN || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.origin;
  } catch (err) {
    return '';
  }
}

function link(token) {
  const base = configuredOrigin();
  if (!base) return '';
  return `${base}/pages/reset.html?token=${encodeURIComponent(token)}`;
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

module.exports = { TTL_MINUTES, mintToken, hashToken, allow, configuredOrigin, link, text };
