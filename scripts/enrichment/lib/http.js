'use strict';
/**
 * One page, fetched once, with the retry budget counted instead of hidden.
 *
 * This is the enrichment reader's client, not a crawler: it asks for one document, follows at most
 * three redirects, decodes gzip/deflate/brotli, and gives up. The retry rules are the ones a server
 * asks for: a 429 or a 503 is retried after its own Retry-After when it sends one and after an
 * exponential wait when it does not, a 5xx is retried twice at most, and a 401/403/451 is a refusal
 * that no retry and no browser can undo, so it is returned as-is and the caller skips the host.
 */

const http = require('http');
const https = require('https');
const zlib = require('zlib');

const USER_AGENT = 'HuntYourTrack-Enrich/1.0 (+https://github.com/EngMohamedElabsy/HuntYourTrack)';
const TIMEOUT_MS = 20000;
const MAX_REDIRECTS = 3;
const REFUSAL = new Set([401, 403, 451]);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function requestOnce(url, options = {}) {
    return new Promise((resolve, reject) => {
        const target = new URL(url);
        const lib = target.protocol === 'http:' ? http : https;
        const req = lib.request(target, {
            method: 'GET',
            timeout: options.timeoutMs || TIMEOUT_MS,
            headers: {
                'user-agent': options.userAgent || USER_AGENT,
                accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
                'accept-encoding': 'gzip, deflate, br',
                'accept-language': 'en',
            },
        }, (res) => {
            const chunks = [];
            const encoding = String(res.headers['content-encoding'] || '').toLowerCase();
            let stream = res;
            if (encoding === 'gzip') stream = res.pipe(zlib.createGunzip());
            else if (encoding === 'deflate') stream = res.pipe(zlib.createInflate());
            else if (encoding === 'br') stream = res.pipe(zlib.createBrotliDecompress());
            stream.on('data', (chunk) => chunks.push(chunk));
            stream.on('end', () => resolve({
                status: res.statusCode,
                headers: res.headers,
                body: Buffer.concat(chunks).toString('utf8'),
                url,
            }));
            stream.on('error', reject);
        });
        req.on('timeout', () => req.destroy(new Error(`timeout after ${options.timeoutMs || TIMEOUT_MS}ms`)));
        req.on('error', reject);
        req.end();
    });
}

function retryAfterMs(headers) {
    const raw = headers && (headers['retry-after'] || headers['Retry-After']);
    if (!raw) return null;
    const seconds = Number(raw);
    if (Number.isFinite(seconds)) return Math.min(Math.max(seconds, 0), 120) * 1000;
    const when = Date.parse(raw);
    if (Number.isFinite(when)) return Math.min(Math.max(when - Date.now(), 0), 120000);
    return null;
}

/**
 * @returns {Promise<{status: number, body: string, url: string, headers: object, retries: number}>}
 */
async function fetchPage(url, options = {}) {
    const maxRetries = options.maxRetries === undefined ? 2 : options.maxRetries;
    let attempt = 0;
    let current = url;
    let retries = 0;
    for (;;) {
        let res;
        try {
            res = await requestOnce(current, options);
        } catch (err) {
            if (attempt >= maxRetries) throw err;
            attempt += 1;
            retries += 1;
            await sleep((options.backoffMs || 1000) * 2 ** (attempt - 1));
            continue;
        }
        const location = res.headers && res.headers.location;
        if (res.status >= 300 && res.status < 400 && location && attempt < MAX_REDIRECTS) {
            current = new URL(location, current).toString();
            continue;
        }
        if (REFUSAL.has(res.status)) return Object.assign(res, { retries });
        if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) {
            attempt += 1;
            retries += 1;
            await sleep(retryAfterMs(res.headers) ?? (options.backoffMs || 1000) * 2 ** (attempt - 1));
            continue;
        }
        return Object.assign(res, { retries });
    }
}

module.exports = { fetchPage, requestOnce, retryAfterMs, USER_AGENT, REFUSAL };
