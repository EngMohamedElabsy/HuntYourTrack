'use strict';

const { ApiError } = require('./http');
const { ALLOWED_MIME, MAX_MEDIA_BYTES } = require('./media');
const KIND = 'roadmap-proof';
const MEDIA_ID = /^[A-Za-z0-9_-]{22}$/;
const owns = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

// Only the upload route can set an image. Whole-plan saves keep the account's image for each
// surviving box, including when the browser's plan is older than the upload on another device.
function proofMap(plan) {
  const result = Object.create(null);
  const map = plan && plan.proofMedia;
  if (!map || typeof map !== 'object' || !Array.isArray(plan.ids)) return result;
  for (const id of plan.ids) {
    if (typeof id === 'string' && owns(map, id) && typeof map[id] === 'string' && MEDIA_ID.test(map[id])) result[id] = map[id];
  }
  return result;
}

function reconcileProofs(incoming, previous) {
  const before = proofMap(previous);
  const kept = proofMap({ ids: incoming.ids, proofMedia: before });
  delete incoming.proofMedia;
  if (Object.keys(kept).length) incoming.proofMedia = kept;
  const retained = new Set(Object.values(kept));
  return [...new Set(Object.values(before))].filter((id) => !retained.has(id));
}

function mediaForStep(plan, stepId) {
  return proofMap(plan)[stepId] || null;
}

function changeProof(plan, stepId, mediaId) {
  if (!plan || !Array.isArray(plan.ids) || !plan.ids.includes(stepId)) throw new ApiError(404, 'That step is not in this project.');
  const map = proofMap(plan);
  const previous = map[stepId] || null;
  if (mediaId) map[stepId] = mediaId;
  else delete map[stepId];
  if (Object.keys(map).length) plan.proofMedia = map;
  else delete plan.proofMedia;
  return previous;
}

function imageFrom(req) {
  const mime = String(req.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!ALLOWED_MIME.has(mime)) throw new ApiError(415, 'Choose a PNG, JPEG, or WebP picture.');
  const bytes = req.body;
  if (!Buffer.isBuffer(bytes) || bytes.length < 12) throw new ApiError(400, 'The picture is empty or incomplete.');
  if (bytes.length > MAX_MEDIA_BYTES) throw new ApiError(413, 'Choose a picture of 2 MB or less.');
  const png = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const webp = bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  if (!(mime === 'image/png' ? png : mime === 'image/jpeg' ? jpg : webp)) throw new ApiError(400, 'The file does not match its picture format.');
  return { mime, bytes };
}

function sendProof(res, mime, bytes) {
  res.set('Content-Type', mime);
  res.set('Cache-Control', 'private, no-store');
  res.set('X-Content-Type-Options', 'nosniff');
  res.send(bytes);
}

module.exports = { KIND, MEDIA_ID, proofMap, reconcileProofs, mediaForStep, changeProof, imageFrom, sendProof };
