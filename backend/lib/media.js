'use strict';
/**
 * The bytes behind an image, stored once and referenced by URL.
 *
 * An account photo used to be a base64 data URL in the row, which meant every response carrying a
 * user row carried the picture: /auth/me, every /people result, every admin list row. Measured, one
 * 140 KB photo took /auth/me from 591 bytes to 191,759 bytes. The row keeps a URL now and the bytes
 * live in account_media (database/mysql/core/058_account_media.sql).
 *
 * The URL has to work in an <img src>, and an <img> cannot send an Authorization header, so the
 * route that serves these bytes is public and the id is 22 random characters - the same trade the
 * profile share links make, and the same one every avatar on the open web makes.
 */
const crypto = require('crypto');
const { one, query } = require('../db/mysql');

/* One image, not a file share: the avatar path caps at 200,000 characters of base64 before this
   ever runs, so this is a backstop for a caller that reaches the store another way. */
const MAX_MEDIA_BYTES = 2 * 1024 * 1024;

const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);

/* A certificate is a document more often than it is a photograph, and a PDF is evidence in exactly
   the same sense a JPEG is. The store holds these beside the images and serves them inline with a
   sandbox policy (backend/routes/media.api.routes.js), so a document can be read in the tab it
   opens in without becoming a page of this origin: the two types here are the two a browser
   renders without running anything. A document is only ever a student's evidence, never an account
   photo - an avatar is drawn by an <img> and a PDF is not a picture. */
const DOCUMENT_MIME = new Set(['application/pdf', 'text/plain']);

/** Whether this store keeps that type for that kind of row. */
function allowedFor(kind, mime) {
  if (ALLOWED_MIME.has(mime)) return true;
  return kind === 'achievement' && DOCUMENT_MIME.has(mime);
}

/** A data URL this store keeps for that kind of row, as {mime, bytes}; null for anything else. */
function parseEvidenceDataUrl(value, kind = 'achievement') {
  const text = String(value || '').trim();
  const match = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(text);
  if (!match) return null;
  const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  if (!allowedFor(kind, mime)) return null;
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > MAX_MEDIA_BYTES) return null;
  return { mime, bytes };
}

/** A data URL the avatar rule accepts, as {mime, bytes}; null for anything else. */
function parseDataUrl(value) {
  const text = String(value || '').trim();
  const match = /^data:(image\/(?:png|jpe?g|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(text);
  if (!match) return null;
  const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  if (!ALLOWED_MIME.has(mime)) return null;
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > MAX_MEDIA_BYTES) return null;
  return { mime, bytes };
}

const isDataUrl = (value) => /^data:/i.test(String(value || '').trim());

function newMediaId() {
  return crypto.randomBytes(16).toString('base64url').slice(0, 22);
}

/** Where a stored image is served from. Relative, so it works on any host the app answers on. */
function mediaUrl(id) {
  return `/api/v1/media/${id}`;
}

/** Store bytes and answer the id. */
async function storeMedia({ accountId = null, kind = 'avatar', mime, bytes }) {
  if (!allowedFor(kind, mime)) throw new Error(`media: refusing to store ${mime}`);
  if (!bytes || bytes.length > MAX_MEDIA_BYTES) throw new Error('media: refusing to store that size');
  const id = newMediaId();
  await query(
    'INSERT INTO account_media (id, account_id, kind, mime, byte_size, bytes) VALUES (?, ?, ?, ?, ?, ?)',
    [id, accountId, kind, mime, bytes.length, bytes]
  );
  return id;
}

/** Remove one stored image, so deleting the row that pointed at it does not leave it behind. */
async function deleteMedia(id) {
  const clean = String(id || '').trim();
  if (!/^[A-Za-z0-9_-]{22}$/.test(clean)) return false;
  const out = await query('DELETE FROM account_media WHERE id = ?', [clean]);
  return Boolean(out && out.affectedRows);
}

/** The bytes for one id, or null. The owner and the kind travel with them: a certificate's
    picture is only public while the row that carries it is on the student's public profile. */
async function readMedia(id) {
  const clean = String(id || '').trim();
  if (!/^[A-Za-z0-9_-]{22}$/.test(clean)) return null;
  const row = await one('SELECT account_id, kind, mime, byte_size, bytes FROM account_media WHERE id = ?', [clean]);
  if (!row) return null;
  return {
    accountId: row.account_id === null ? null : String(row.account_id),
    kind: row.kind || '',
    mime: row.mime,
    byteSize: Number(row.byte_size),
    bytes: row.bytes,
  };
}

module.exports = {
  parseDataUrl, parseEvidenceDataUrl, allowedFor, isDataUrl, newMediaId, mediaUrl,
  storeMedia, readMedia, deleteMedia, MAX_MEDIA_BYTES, ALLOWED_MIME, DOCUMENT_MIME,
};
