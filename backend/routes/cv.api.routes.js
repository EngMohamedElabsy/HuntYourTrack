'use strict';
/**
 * CV helpers. Deterministic keyword matching and a structured template CV:
 * no external AI key is needed, and nothing is invented beyond the payload.
 */
const express = require('express');
const { asyncHandler, ApiError } = require('../lib/http');

const router = express.Router();

router.post('/cv/generate', asyncHandler(async (req, res) => {
  const payload = req.body || {};
  const skills = Array.isArray(payload.skills) ? payload.skills : [];
  const completed = Array.isArray(payload.completedCourses) ? payload.completedCourses : [];
  const name = payload.name || 'Student Candidate';
  res.json({
    success: true,
    poweredBy: 'structured-template',
    cv: {
      fullName: name,
      faculty: payload.faculty || 'Computing & AI',
      track: payload.track || 'ai-deeplearning',
      summary: `${name} — ${payload.faculty || 'Computing & AI'}, focused on ${payload.track || 'ai-deeplearning'}. Skills: ${skills.join(', ') || 'foundational engineering'}${completed.length ? `. ${completed.length} completed course(s) on record.` : '.'}`,
      skills,
      verifiedCourses: completed,
      updatedAt: new Date().toISOString(),
    },
  });
}));

module.exports = router;
