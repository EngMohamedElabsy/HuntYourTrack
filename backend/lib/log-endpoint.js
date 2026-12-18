'use strict';
/**
 * What a log line may say about a database endpoint.
 *
 * MONGO_URI can carry a user, a password and query options, and three startup lines printed the
 * string as given: the connected line, the unreachable line, and the reason a probe refuses to start.
 * A log is copied into an issue, a chat or a CI artifact, so the URI itself never goes into one. What
 * goes in is the host, the port and the database name: enough to see which server was meant, and
 * nothing that could authenticate anybody. A value this cannot parse is not echoed either; the line
 * says "the MongoDB endpoint in MONGO_URI" and stops there.
 *
 * Driver errors are handled here for the same reason. A driver message can quote the connection
 * string (a parse error quotes it in full, an auth failure can quote the server's description), so
 * every message goes through safeText first: userinfo becomes ***, and the configured password is
 * replaced wherever it appears, so a nested error cannot reintroduce what the line above it removed.
 */

/** The host, port and database inside a connection string, or empty strings when it cannot be read. */
function endpointOf(uri) {
  const text = String(uri === undefined || uri === null ? '' : uri).trim();
  if (!text) return { host: '', port: '', database: '' };
  /* The userinfo is dropped before parsing so the parse never depends on what a password contains. */
  const withoutUser = text.replace(/^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)[^/?#]*@/, '$1');
  try {
    const parsed = new URL(withoutUser);
    return {
      host: parsed.hostname || '',
      port: parsed.port || '',
      database: decodeURIComponent((parsed.pathname || '').replace(/^\//, '')),
    };
  } catch (err) {
    return { host: '', port: '', database: '' };
  }
}

/**
 * The line that names an endpoint without naming its credentials, query or original text.
 *
 * A database name can be passed in, because the process can be told to use a different one (MONGO_DB
 * or MONGO_DB_NAME) and the line should say which database it actually opened, not the one in the URI.
 */
function describeEndpoint(uri, database) {
  const endpoint = endpointOf(uri);
  const name = database || endpoint.database;
  if (!endpoint.host) return 'the MongoDB endpoint in MONGO_URI';
  const where = endpoint.port ? `${endpoint.host}:${endpoint.port}` : endpoint.host;
  return name ? `${where} (database ${name})` : where;
}

/** The password inside a connection string, so a message that echoes it can be scrubbed of it. */
function passwordOf(uri) {
  const match = String(uri === undefined || uri === null ? '' : uri).match(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/([^/?#]*)@/);
  if (!match) return '';
  const parts = match[1].split(':');
  return parts.length > 1 ? parts.slice(1).join(':') : '';
}

/** Text with any connection-string userinfo and any listed secret removed. */
function safeText(value, secrets = []) {
  let text = String(value === undefined || value === null ? '' : value);
  text = text.replace(/([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)[^\s/@]*@/g, '$1***@');
  for (const secret of secrets) {
    const hidden = String(secret === undefined || secret === null ? '' : secret);
    if (hidden.length >= 4) text = text.split(hidden).join('***');
  }
  return text;
}

module.exports = { endpointOf, describeEndpoint, passwordOf, safeText };
