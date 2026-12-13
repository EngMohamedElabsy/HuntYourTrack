'use strict';

const remote = (value) => /^(?:https?:)?\/\//i.test(String(value || ''));

// File paths are relative to frontend/assets, never to the document displaying the row.
function assetFile(value) {
  const candidate = String(value || '').trim().replace(/^(?:\.\.\/|\.\/)?assets\//, '');
  if (!/^(?:logos|opportunities)\/[\w .()\-/]+$/i.test(candidate)) return '';
  if (candidate.split('/').some((part) => !part || part === '.' || part === '..')) return '';
  return candidate;
}

function opportunityImages(row) {
  const file = assetFile(row.file) || assetFile(row.localFallbackThumbnail) ||
    assetFile(row.imageUrl) || assetFile(row.thumbnail);
  return {
    imageUrl: remote(row.imageUrl) ? row.imageUrl : (row.imageUrl ? '' : row.imageUrl),
    thumbnail: remote(row.thumbnail) ? row.thumbnail : (row.thumbnail ? '' : row.thumbnail),
    ...(file ? { file } : {}),
  };
}

function normalizeOpportunityImages(row) {
  const { localFallbackThumbnail, ...rest } = row;
  const images = opportunityImages(row);
  return Object.assign(rest, Object.fromEntries(Object.entries(images).filter(([, value]) => value !== undefined)));
}

module.exports = { assetFile, opportunityImages, normalizeOpportunityImages };
