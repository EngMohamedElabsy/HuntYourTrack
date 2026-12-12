'use strict';
/**
 * Employer reads that are not about one posting. MySQL, full mode only.
 *
 *   GET /employers/me/followers   how many people follow the signed-in employer's organisation
 *
 * The answer carries the rule it was counted by, so a page can print where the number came from
 * rather than a bare figure.
 */
const express = require('express');
const { asyncHandler } = require('../lib/http');
const { requireAuth, requireRole } = require('../middleware/auth');
const followers = require('../lib/employer-followers');

const router = express.Router();

router.get('/employers/me/followers', requireAuth, requireRole('employer', 'admin'), asyncHandler(async (req, res) => {
  const { count, matchedOn, rule } = await followers.followerCount(req.user);
  res.json({ success: true, count, matchedOn, rule });
}));

module.exports = router;
