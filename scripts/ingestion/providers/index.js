'use strict';
/**
 * The provider registry. One file per provider; adding a provider is adding a file and a line here,
 * never a change to the orchestrator.
 *
 * Each module answers the same contract:
 *   spec()                    what it can produce, what it requires, what its terms allow
 *   discover(options)         the keys it is going to read (course URLs, today)
 *   read({urls, state, ...})  one result per key: fetched | not-modified | error
 *   transform(raw, context)   one catalogue row from one recorded response
 * and carries `requiredFields`, the list a row must fill before it may be published.
 *
 * `disabled` holds connectors that are built and tested but not run. OpenLearn is there: its course
 * records state no licence, a large part of the set carries plain copyright, and the catalogue does
 * not publish a licence claim the item does not make. Enabling it is a line moved from `disabled`
 * into `providers`, once the OU's position is confirmed.
 */

const providers = [
    require('./mit-learn'),
    require('./openlearn-dataset'),
];

const disabled = [
    require('./openlearn'),
];

function byName(name) {
    return providers.concat(disabled).find((provider) => provider.name === name) || null;
}

module.exports = providers;
module.exports.byName = byName;
module.exports.disabled = disabled;
