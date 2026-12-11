'use strict';
/**
 * The harvest's alias map: a provider name that was absorbed into another provider resolves to the
 * name that survived it, so a catalogue row that still names the absorbed provider keeps its provider,
 * its listing and its card label. Only real absorbed names live in this map, never a spelling fix.
 *
 * The seed and the data guard both resolve through this one function. A second copy of the rule is how
 * the catalogue and the pages start disagreeing about which provider a course belongs to.
 */
const inputs = require('./data-inputs');
const { slugify } = require('./shapes');

let aliases = null;

function providerAliases() {
  if (!aliases) {
    const doc = inputs.readData('provider-identity.json');
    aliases = new Map(
      Object.entries((doc && doc.variants) || {}).map(([alias, canonical]) => [String(alias).toLowerCase(), String(canonical)])
    );
  }
  return aliases;
}

/** the name a provider string resolves to: the alias target when it has one, otherwise itself */
function canonicalProviderName(name) {
  const raw = String(name || '');
  const canonical = providerAliases().get(raw.toLowerCase());
  return canonical === undefined ? raw : canonical;
}

/**
 * The slug a provider string resolves to, or null when it resolves to no provider at all.
 *
 * The order is the seed's: the alias map first, then the provider's own name, then the slug of the
 * canonical name. It lives here because two callers need the same answer - the seed, which groups
 * the catalogue into provider listings, and scripts/ci/verify-data-counts.js, which counts those
 * listings and has to be able to disagree with the seed on the same rule rather than on a copy of it.
 *
 * @param {string} name                the provider string on a catalogue row
 * @param {Map<string,string>} byName  lower-cased provider name -> slug, from providers.json
 * @param {Set<string>} slugs          every slug providers.json holds
 */
function providerSlugForName(name, byName, slugs) {
  const canonical = canonicalProviderName(name);
  const byNameHit = byName.get(String(canonical).trim().toLowerCase());
  if (byNameHit) return byNameHit;
  const slugified = slugify(canonical);
  return slugs.has(slugified) ? slugified : null;
}

module.exports = { canonicalProviderName, providerSlugForName };
