'use strict';
/**
 * A link in a message, previewed the way a chat app previews one.
 *
 * The fetch happens on the server, once per address, and the answer is cached for everyone who sees
 * that link - because a browser that fetched it would tell the linked site who is reading the
 * conversation and when, for every link in every thread. The guard that keeps this from becoming a
 * way to probe our own network is backend/lib/link-preview.js, and it is the same module lite mode
 * uses, so the two modes cannot disagree about which addresses are allowed.
 *
 * The route answers a card, or { card: null, reason } that the client turns into the site-and-path
 * card it already draws. It never blocks a message: a slow page is a card that arrives late or not at
 * all, not a message that waits.
 */
const express = require('express');
const { asyncHandler, ApiError } = require('../lib/http');
const { requireAuth } = require('../middleware/auth');
const { fetchPreview, cached, remember } = require('../lib/link-preview');

const router = express.Router();

/* GET /link-preview?url=...
 *
 * Signed in only: this route makes outbound requests, and an anonymous one would be a free proxy.
 * The failure answers carry a reason code and the client shows its own card for anything but a card.
 */
router.get('/link-preview', requireAuth, asyncHandler(async (req, res) => {
  const raw = String(req.query.url || '').trim();
  if (!raw) throw new ApiError(400, 'A link preview needs a URL.', { code: 'URL_REQUIRED' });

  const hit = cached(raw);
  if (hit) return res.json({ card: hit });

  const out = await fetchPreview(raw);
  if (out.card) {
    remember(raw, out.card);
    return res.json({ card: out.card });
  }
  /* Not an error the reader has to act on: the message shows the site and the path instead, which is
     what a chat app does with a link it could not read. */
  return res.status(200).json({ card: null, reason: out.failure || 'NOTHING_TO_SHOW' });
}));

module.exports = router;
