'use strict';
/**
 * Is this database host the machine this script runs on?
 *
 * MySQL 8 defaults to caching_sha2_password, and the driver can only authenticate such an account
 * over a plain connection by fetching the server's public key. Anyone on the network path can
 * substitute their own key and recover the password, so the driver disables it. A local tooling
 * script may accept that for a server on this machine, which is the laptop case these scripts exist
 * for; it may not accept it for a host somewhere else, where TLS or a pinned server key is the answer.
 *
 * The list lives in one place: backend/db/local-ports.js already answers this question for the
 * port diagnosis, and a second copy here is how two answers to one question drift apart.
 */
const { isLocalHost } = require('../../backend/db/local-ports');

function isLoopback(host) {
  return isLocalHost(host);
}

module.exports = { isLoopback };
