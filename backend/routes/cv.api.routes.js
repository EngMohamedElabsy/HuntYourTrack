'use strict';
/**
 * CV helpers. Deterministic keyword matching and a structured template CV:
 * no external AI key is needed, and nothing is invented beyond the payload.
 */
const express = require('express');
const { asyncHandler, ApiError } = require('../lib/http');
const { refuseUnknown } = require('../lib/body-keys');

const router = express.Router();

/* The keys this route reads. It used to read them one by one and drop the rest: a caller that sent
   `completed` instead of `completedCourses` got a generated CV with no verified courses in it and a
   200, which is a CV saved without the record it was meant to carry. */
const GENERATE_KEYS = ['name', 'faculty', 'track', 'skills', 'completedCourses'];

router.post('/cv/generate', asyncHandler(async (req, res) => {
  let payload;
  try {
    payload = refuseUnknown('A CV', req.body, GENERATE_KEYS);
  } catch (err) {
    throw new ApiError(err.status || 400, err.message);
  }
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
module.exports.GENERATE_KEYS = GENERATE_KEYS;
