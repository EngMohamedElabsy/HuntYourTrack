'use strict';
/**
 * What a start says when the port it was given cannot be bound at all.
 *
 * Every other port failure on this laptop already names itself: a port something else holds is
 * reported with the process that holds it and the next number is taken, and a database that is not
 * running gets a block that ends with the command to type. One case did not, and it is the one a
 * person reaches by reading "port 3000" in a document and deciding to try a shorter number:
 *
 *   PORT=300 npm start
 *   [fatal] Error: listen EACCES: permission denied 0.0.0.0:300
 *       at Server.setupListenHandle [as _listen2] (node:net:1919:21)
 *
 * A port below 1024 is privileged. On Linux binding one needs root or CAP_NET_BIND_SERVICE, and on
 * Windows nothing in the 1-1023 range is reserved this way, so the same command that works there
 * fails here with a stack trace that never mentions the number. The decision lives in this module
 * so the sentence can be held by a test without opening a socket or running as root.
 *
 *   EACCES and the port is below 1024   -> one sentence: it is privileged, use PORT=3000
 *   anything else                       -> null, and the caller behaves as it did before
 */

/** Below this a port is privileged on Linux and macOS. */
const PRIVILEGED_PORT_LIMIT = 1024;

/**
 * The sentence for a bind that failed because the port is privileged, or null for every other case.
 *
 * @param {number|string} port the port the start was asked for
 * @param {string} errorCode the code on the listen error, e.g. 'EACCES'
 * @returns {string|null}
 */
function privilegedPortRefusal(port, errorCode) {
  if (errorCode !== 'EACCES') return null;
  const number = Number(port);
  if (!Number.isInteger(number) || number < 1 || number >= PRIVILEGED_PORT_LIMIT) return null;
  return `port ${number} is below ${PRIVILEGED_PORT_LIMIT}, and binding a port below ${PRIVILEGED_PORT_LIMIT} needs root. `
    + `Use PORT=3000 in .env and open http://localhost:3000, or start this as root if you really want ${number}.`;
}

module.exports = { privilegedPortRefusal, PRIVILEGED_PORT_LIMIT };
