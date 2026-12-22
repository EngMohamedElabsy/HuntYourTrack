'use strict';
/**
 * The bytes for a stored image, at the URL the owning row carries.
 *
 * PUBLIC ON PURPOSE. This is what an <img src> points at, and an <img> cannot send an
 * Authorization header. The id is 22 random characters and is never listed anywhere, so the URL is
 * the capability: knowing it is what lets you see the picture, exactly like a profile share link.
 * Nothing else about the account is served here - no name, no email, no owner id.
 */
const express = require('express');
const { asyncHandler, ApiError } = require('../lib/http');
const { one } = require('../db/mysql');
const { readMedia } = require('../lib/media');
const { KIND: ROADMAP_PROOF } = require('../lib/roadmap-proof');

const router = express.Router();

router.get('/media/:id', asyncHandler(async (req, res) => {
  const media = await readMedia(req.params.id);
  if (!media || media.kind === ROADMAP_PROOF) throw new ApiError(404, 'No such image.');
  /* A certificate's picture is public only while the row that carries it is on the student's
     public profile. A shared profile link keeps its own copy of the address, so taking the row off
     the profile - or deleting it, or the account - has to end what that address answers; otherwise
     a link somebody sent last week still shows the certificate after the student withdrew it.
     The owner's own page reads its files through GET /achievements/:id/file instead, with the
     session it already has, so an unpublished picture is still theirs to see. */
  let owner = null;
  if (media.kind === 'achievement') {
    owner = await one(
      'SELECT profile_kind, file_name FROM student_achievements WHERE evidence_media_id = ? LIMIT 1',
      [req.params.id]
    );
    if (!owner || owner.profile_kind === null || owner.profile_kind === undefined) {
      throw new ApiError(404, 'No such image.');
    }
  }
  res.set('Content-Type', media.mime);
  /* The bytes for an id never change: a new photo is a new id. */
  res.set('Cache-Control', 'public, max-age=31536000, immutable');
  res.set('X-Content-Type-Options', 'nosniff');
  /* A certificate that is a document opens in the tab it was clicked from, rather than arriving as
     a download the reader has to find - and it is sandboxed, so a PDF carrying a script cannot run
     as a page of this origin. Only the two types the store keeps reach this branch. */
  if (media.mime === 'application/pdf' || media.mime === 'text/plain') {
    const name = String((owner && owner.file_name) || '').replace(/[^A-Za-z0-9._ -]/g, '').slice(0, 100) || 'certificate';
    res.set('Content-Disposition', 'inline; filename="' + name + '"');
    res.set('Content-Security-Policy', "sandbox; default-src 'none'");
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
  }
  res.send(media.bytes);
}));

module.exports = router;
