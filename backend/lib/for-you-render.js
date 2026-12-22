'use strict';
/**
 * A rendered For you list and the profile that produced it.
 *
 * WHY THIS EXISTS. The profile moved onto the account in 062, which made it readable; it did not
 * make a recommendation reproducible. The list is ranked in the browser (scoreList in
 * frontend/js/for-you.js) and nothing recorded which profile produced which list, so the same
 * question could not be asked twice and a list rendered under a changed profile could not be told
 * apart from one re-ranked by a changed catalogue.
 *
 * WHAT IS STORED. The tab, the profile as it was, a fingerprint of that profile, and the items in
 * the order they were drawn. The fingerprint is over the normalised profile only - not the items,
 * not the time - so two renders made under the same profile carry the same fingerprint whatever
 * the catalogue did in between, and a render made under a different profile cannot.
 *
 * The profile goes through the same normaliser the GET/PUT route uses, so a stored render and the
 * account's own row cannot disagree about what a profile is.
 */
const crypto = require('crypto');

const { ApiError } = require('./http');
const { normaliseForYou } = require('./for-you-profile');

const MAX_ITEMS = 200;
const MAX_ID = 160;
const TABS = ['jobs', 'internships', 'courses'];

/** The profile in one stable order, so the same answers always hash the same way. */
function canonicalProfile(profile) {
  return {
    targetRole: String(profile.targetRole || ''),
    skills: (Array.isArray(profile.skills) ? profile.skills : []).map(String),
    country: String(profile.country || ''),
    city: String(profile.city || ''),
    remoteOk: profile.remoteOk !== false,
  };
}

/** A hash of the profile alone: the identity a render is replayed under. */
function fingerprint(profile) {
  return crypto.createHash('sha256')
    .update(JSON.stringify(canonicalProfile(profile)))
    .digest('hex');
}

/**
 * What a page may record. The profile is normalised exactly as the account route normalises it, so
 * a render cannot hold a profile the account itself would have refused; the items are ids in the
 * order they were drawn, with the score that put them there when the page has one.
 */
function normaliseRender(body = {}) {
  const profile = normaliseForYou(body.profile || {});
  const tab = TABS.indexOf(String(body.tab || '')) >= 0 ? String(body.tab) : 'jobs';
  const items = (Array.isArray(body.items) ? body.items : [])
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const id = String(item.id == null ? '' : item.id).trim().slice(0, MAX_ID);
      if (!id) return null;
      const score = Number(item.score);
      return { id, score: Number.isFinite(score) ? Math.round(score * 1000) / 1000 : null };
    })
    .filter(Boolean)
    .slice(0, MAX_ITEMS);
  if (!items.length) throw new ApiError(400, 'A rendered list needs at least one item.');
  return { profile, tab, items, fingerprint: fingerprint(profile) };
}

/** A stored row as a page replays it. */
function renderOut(row) {
  if (!row) return null;
  const parse = (value, fallback) => {
    if (value == null) return fallback;
    if (typeof value === 'object') return value;
    try { return JSON.parse(value); } catch (err) { return fallback; }
  };
  const profile = parse(row.profile_json, null);
  const items = parse(row.items_json, []);
  return {
    id: String(row.id),
    tab: String(row.tab || 'jobs'),
    profile: profile ? canonicalProfile(profile) : null,
    fingerprint: String(row.profile_fingerprint || ''),
    items: Array.isArray(items) ? items : [],
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at || ''),
  };
}

module.exports = { canonicalProfile, fingerprint, normaliseRender, renderOut, MAX_ITEMS, TABS };
