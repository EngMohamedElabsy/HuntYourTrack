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

module.exports = { canonicalProviderName };
