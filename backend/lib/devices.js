'use strict';
/* What a session row can honestly say about the machine it was opened on: the browser and
 * the platform, read from the user agent, and nothing guessed. There is no geo-IP lookup in
 * this repository, so a session reports the address it came from rather than a city. */

function describe(userAgent) {
  const ua = String(userAgent || '');
  const browser = /Edg\//.test(ua) ? 'Edge'
    : /OPR\//.test(ua) ? 'Opera'
    : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome'
    : /Safari\//.test(ua) ? 'Safari'
    : /curl\//i.test(ua) ? 'curl'
    /* A script signing in is a fact about the caller, not a failure to parse a browser string.
       "Unknown device" stays for an agent that looks like a browser and cannot be read. */
    : /^(node|undici|python-requests|axios|okhttp|go-http-client)/i.test(ua.trim()) ? 'API client'
    : '';
  const platform = /Windows NT/.test(ua) ? 'Windows'
    : /Android/.test(ua) ? 'Android'
    : /iPhone|iPad|iPod/.test(ua) ? 'iOS'
    : /Mac OS X/.test(ua) ? 'macOS'
    : /Linux/.test(ua) ? 'Linux'
    : '';
  const label = browser && platform ? `${browser} on ${platform}` : (browser || platform || 'Unknown device');
  return { browser: browser || null, platform: platform || null, label };
}

module.exports = { describe };
