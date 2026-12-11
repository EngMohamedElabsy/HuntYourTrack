'use strict';
/**
 * Which provider a request names, and in what order the name is trusted.
 *
 * A provider is addressed three ways and every caller picked a different one: the saved-items
 * route was written for providerId / providerSlug / providerName, the frontend provider page
 * holds a slug, and every other item type on /saves is addressed by plain `id`. A caller that
 * posted {itemType: 'provider', id: 'coursera'} therefore got a 404 for a provider that exists,
 * because the route never read `id` at all.
 *
 * So `id` is accepted here too, the way courses, internships and jobs accept it: a numeric value
 * is a providers.id, anything else is a providers.slug. The named parameters keep their order of
 * trust, and `id` is asked last, so no existing caller changes meaning.
 *
 * This module is deliberately pure: it decides, and the caller does the querying. That is what
 * makes the decision testable without a database (tests/provider-lookup.test.js).
 */
const { slugify } = require('./shapes');

function text(value) {
  return value == null ? '' : String(value).trim();
}

/* The places to look, in the order they are trusted, for the provider this body names. */
function providerLookup(body) {
  const b = body || {};
  const keys = [];
  const byIdOrSlug = (value) => (/^\d+$/.test(value)
    ? { column: 'id', value: Number(value) }
    : { column: 'slug', value });
  const push = (value, asSlug) => {
    const v = text(value);
    if (!v) return;
    if (asSlug) keys.push({ column: 'slug', value: slugify(v) });
    else keys.push(byIdOrSlug(v));
  };
  push(b.providerId, false);
  push(b.providerSlug, true);
  push(b.providerName, true);
  push(b.id, false);
  return keys;
}

/**
 * The provider row id this body names, or null.
 *
 * `find` is the caller's lookup: given {column, value} it returns a row ({id}) or nothing. It is
 * required, so this cannot quietly do something else when it is called without one.
 */
async function providerIdFrom(body, find) {
  if (typeof find !== 'function') throw new Error('providerIdFrom needs a lookup function.');
  const keys = providerLookup(body);
  for (let i = 0; i < keys.length; i++) {
    const row = await find(keys[i]);
    if (row && row.id != null) return row.id;
  }
  return null;
}

module.exports = { providerLookup, providerIdFrom };
