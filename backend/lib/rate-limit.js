'use strict';
/**
 * A token bucket per key, in process.
 *
 * A counter with a window is not enough: ten requests at 11:59:59 and ten at 12:00:00 are twenty
 * in a moment, and the window never noticed. A bucket has no boundary to sit on - it holds
 * `capacity` tokens, spends one per request, and refills at `refillPerMinute` continuously - so the
 * burst is capped at the capacity and the sustained rate is capped at the refill, at every instant.
 *
 * The numbers the product asked for: capacity 3 (a burst of three), refilled at ten per minute
 * (one token every six seconds).
 *
 * In process, so the buckets are per instance and reset with the process. More than one instance
 * needs a shared store; see docs/api/contract.md §9.
 */

const buckets = new Map();
const STALE_MS = 10 * 60 * 1000;

/**
 * Look at `key` without spending anything.
 *
 * The sign-in limiter needs this: a bucket is checked before the password is verified and spent
 * only when the attempt fails, so a correct password is never refused because someone else was
 * guessing at the same address. peek() answers the question the check asks - is there a token
 * there - and leaves the bucket exactly as it was.
 *
 * @returns {{allowed: boolean, retryAfter: number, remaining: number}} same shape as take()
 */
function peek(key, { capacity = 3, refillPerMinute = 10, at = Date.now() } = {}) {
  const perMs = refillPerMinute / 60000;
  const bucket = buckets.get(key);
  const tokens = bucket ? Math.min(capacity, bucket.tokens + (at - bucket.at) * perMs) : capacity;
  if (tokens >= 1) return { allowed: true, retryAfter: 0, remaining: Math.floor(tokens) };
  const waitMs = (1 - tokens) / perMs;
  return { allowed: false, retryAfter: Math.max(1, Math.ceil(waitMs / 1000)), remaining: 0 };
}

/**
 * Spend one token at `key`.
 * @returns {{allowed: boolean, retryAfter: number, remaining: number}}
 *   retryAfter is whole seconds until the next token, or 0 when the request was allowed.
 */
function take(key, { capacity = 3, refillPerMinute = 10, at = Date.now() } = {}) {
  const perMs = refillPerMinute / 60000;
  let bucket = buckets.get(key);
  if (!bucket) {
    bucket = { tokens: capacity, at };
    buckets.set(key, bucket);
  }
  bucket.tokens = Math.min(capacity, bucket.tokens + (at - bucket.at) * perMs);
  bucket.at = at;
  if (bucket.tokens >= 1) {
    bucket.tokens -= 1;
    return { allowed: true, retryAfter: 0, remaining: Math.floor(bucket.tokens) };
  }
  const waitMs = (1 - bucket.tokens) / perMs;
  return { allowed: false, retryAfter: Math.max(1, Math.ceil(waitMs / 1000)), remaining: 0 };
}

/** Drop buckets that have been idle long enough to be full again. */
function sweep(at = Date.now()) {
  for (const [key, bucket] of buckets) {
    if (at - bucket.at > STALE_MS) buckets.delete(key);
  }
  return buckets.size;
}

/**
 * How long a refusal has to wait, in the words a person reads at the moment they are refused.
 *
 * This is one sentence on the sign-in card - "Too many attempts. Try again in ..." - and it used
 * to be built by pasting the number and the word "seconds" together, so the tightest refusal the
 * bucket can produce read "Try again in 1 seconds" at exactly the moment somebody was being told
 * to wait. A refusal that reads as a bug is a refusal people do not believe.
 *
 * Minutes are here because the counter is a number and the buckets are configuration: the tight
 * bucket waits ten seconds at the shipped numbers, and nothing in this function should be the
 * thing that breaks when a deployment slows its refill to one a minute.
 *
 * @param {number} seconds whole seconds, as retryAfter reports them
 * @returns {string} "1 second", "10 seconds", "1 minute", "2 minutes 30 seconds"
 */
function waitPhrase(seconds) {
  const total = Math.max(1, Math.round(Number(seconds) || 0));
  const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
  if (total < 60) return plural(total, 'second');
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return rest ? `${plural(minutes, 'minute')} ${plural(rest, 'second')}` : plural(minutes, 'minute');
}

const timer = setInterval(() => sweep(), STALE_MS);
if (typeof timer.unref === 'function') timer.unref();

module.exports = { peek, take, sweep, waitPhrase, LIMITS: { capacity: 3, refillPerMinute: 10 } };
