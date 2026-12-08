'use strict';
/**
 * HTTP for the provider connectors: one request, redirects followed, gzip decoded, and a retry
 * budget that is counted rather than hidden.
 *
 * A connector never talks to `https` directly, so a provider that needs a different client later
 * (a TLS fingerprint, a proxy, a cache) is one change here instead of one change per provider.
 */

const http = require('http');
const https = require('https');
const zlib = require('zlib');

const DEFAULT_TIMEOUT_MS = 20000;
const DEFAULT_ATTEMPTS = 3;
const DEFAULT_BACKOFF_MS = 750;
const MAX_REDIRECTS = 4;

const USER_AGENT = 'HuntYourTrack-Ingestor/2.3 (+https://github.com/EngMohamedElabsy/HuntYourTrack)';

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function requestOnce(url, options) {
    return new Promise((resolve, reject) => {
        let target;
        try {
            target = new URL(url);
        } catch (err) {
            reject(new Error(`bad url: ${url}`));
            return;
        }
        const lib = target.protocol === 'http:' ? http : https;
        const headers = Object.assign({
            'user-agent': options.userAgent || USER_AGENT,
            accept: options.accept || 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'accept-encoding': 'gzip, deflate',
            'accept-language': 'en',
        }, options.headers || {});
        const req = lib.request(target, { method: options.method || 'GET', headers, timeout: options.timeoutMs }, (res) => {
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
        req.on('timeout', () => req.destroy(new Error(`timeout after ${options.timeoutMs}ms: ${url}`)));
        req.on('error', reject);
        req.end(options.body === undefined ? undefined : options.body);
    });
}

/** One logical request, following redirects. Never retries on its own. */
async function fetchOnce(url, options = {}) {
    const settings = {
        timeoutMs: options.timeoutMs || DEFAULT_TIMEOUT_MS,
        headers: options.headers || {},
        accept: options.accept,
        userAgent: options.userAgent,
        method: options.method,
        body: options.body,
    };
    let current = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
        const res = await requestOnce(current, settings);
        if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.location) {
            current = new URL(res.headers.location, current).toString();
            continue;
        }
        return Object.assign(res, { finalUrl: current });
    }
    throw new Error(`too many redirects: ${url}`);
}

/**
 * Fetch with a retry budget. 5xx and 429 are retried; a 4xx that is not 429 is returned as-is so
 * the caller can tell "this page is gone" from "this endpoint is having a bad night".
 */
async function fetchWithRetry(url, options = {}) {
    const attempts = Math.max(1, options.attempts || DEFAULT_ATTEMPTS);
    const backoffMs = options.backoffMs === undefined ? DEFAULT_BACKOFF_MS : options.backoffMs;
    let lastError = null;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
        try {
            const res = await fetchOnce(url, options);
            if (res.status >= 500 || res.status === 429) {
                lastError = new Error(`HTTP ${res.status} for ${url}`);
            } else {
                return Object.assign(res, { attempts: attempt });
            }
        } catch (err) {
            lastError = err;
        }
        if (attempt < attempts) {
            if (typeof options.onRetry === 'function') options.onRetry(attempt, lastError);
            await sleep(backoffMs * attempt);
        }
    }
    lastError = lastError || new Error(`request failed: ${url}`);
    lastError.attempts = attempts;
    throw lastError;
}

/** Run `worker` over `items`, at most `limit` at a time, preserving order. */
async function mapWithConcurrency(items, limit, worker) {
    const results = new Array(items.length);
    let cursor = 0;
    const width = Math.max(1, Math.min(limit || 1, items.length || 1));
    const runners = new Array(width).fill(0).map(async () => {
        for (;;) {
            const index = cursor;
            cursor += 1;
            if (index >= items.length) return;
            results[index] = await worker(items[index], index);
        }
    });
    await Promise.all(runners);
    return results;
}

module.exports = {
    USER_AGENT,
    fetchOnce,
    fetchWithRetry,
    mapWithConcurrency,
    sleep,
};
