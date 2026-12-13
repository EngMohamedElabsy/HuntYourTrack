'use strict';
/**
 * robots.txt for one host, read the way a polite client reads it.
 *
 * The catalogue points at 839 different hosts, most of them a university site with four courses on
 * it. A reader that ignores robots.txt spends its allowance on pages the site owner excluded, and
 * the repository has already paid for that lesson twice: edX's /learn/ is disallowed and their
 * descriptions were left null on purpose, and FutureLearn was dropped for its terms. So a page is
 * read only when the host's own robots.txt allows the path for a plain `*` agent.
 *
 * Rules, in the order the specification settles them: the group for `*` (or for our own token when
 * the host names one), the longest matching rule wins, `Allow` beats `Disallow` on a tie, `*` and
 * `$` in a path are honoured, and a missing or unreadable robots.txt allows nothing beyond the
 * obvious: a 404 is a host that publishes no rules, which is permission, while a 401/403 is not.
 */

const ALLOW_ALL = { rules: [], allowAll: true };

/** the rule set for our user agent, parsed out of a robots.txt body */
function parse(body, token = 'huntyourtrack') {
    const lines = String(body || '').split(/\r?\n/);
    const groups = [];
    let current = null;
    let lastWasAgent = false;
    for (const raw of lines) {
        const line = raw.replace(/#.*$/, '').trim();
        if (!line) continue;
        const at = line.indexOf(':');
        if (at < 0) continue;
        const key = line.slice(0, at).trim().toLowerCase();
        const value = line.slice(at + 1).trim();
        if (key === 'user-agent') {
            if (!current || !lastWasAgent) {
                current = { agents: [], rules: [] };
                groups.push(current);
            }
            current.agents.push(value.toLowerCase());
            lastWasAgent = true;
            continue;
        }
        lastWasAgent = false;
        if (!current) continue;
        if (key === 'allow' || key === 'disallow') {
            if (!value) continue; // an empty Disallow is no rule at all
            current.rules.push({ allow: key === 'allow', path: value });
        }
    }
    const mine = groups.filter((g) => g.agents.some((a) => a === '*' || a === token));
    return { rules: mine.flatMap((g) => g.rules), allowAll: false };
}

function patternToRegExp(pattern) {
    const anchored = pattern.endsWith('$');
    const body = anchored ? pattern.slice(0, -1) : pattern;
    const escaped = body.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    return new RegExp(`^${escaped}${anchored ? '$' : ''}`);
}

/** is this path allowed by a parsed rule set? */
function allows(rules, pathAndQuery) {
    let best = null;
    for (const rule of rules.rules || []) {
        const re = patternToRegExp(rule.path);
        if (!re.test(pathAndQuery)) continue;
        const length = rule.path.replace(/\$$/, '').length;
        if (!best || length > best.length || (length === best.length && rule.allow && !best.allow)) {
            best = { allow: rule.allow, length };
        }
    }
    if (!best) return true;
    return best.allow;
}

/**
 * @param {object} options
 * @param {(url: string) => Promise<{status: number, body: string}>} options.fetch
 * @param {string} [options.token] our own product token, honoured when a host names it
 */
function createRobotsCache(options) {
    const fetchText = options.fetch;
    const token = (options.token || 'huntyourtrack').toLowerCase();
    const cache = new Map();
    return {
        /** drop a host's cached rules so the next check re-reads them */
        forget(url) {
            const host = String(url).includes('//') ? new URL(url).host : String(url);
            for (const origin of [...cache.keys()]) {
                if (new URL(origin).host === host) cache.delete(origin);
            }
        },
        /** @returns {Promise<{allowed: boolean, reason: string}>} */
        async check(url) {
            const target = new URL(url);
            const origin = target.origin;
            if (!cache.has(origin)) {
                cache.set(origin, (async () => {
                    try {
                        const res = await fetchText(`${origin}/robots.txt`);
                        if (res.status === 404 || res.status === 410) return ALLOW_ALL;
                        if (res.status >= 400) return { rules: [], allowAll: false, refused: `robots.txt answered ${res.status}` };
                        return parse(res.body, token);
                    } catch (err) {
                        return { rules: [], allowAll: false, refused: `robots.txt unreadable: ${err.message}` };
                    }
                })());
            }
            const rules = await cache.get(origin);
            if (rules.refused) return { allowed: false, reason: rules.refused };
            const pathAndQuery = `${target.pathname}${target.search}`;
            const ok = allows(rules, pathAndQuery);
            return { allowed: ok, reason: ok ? 'allowed' : `robots.txt disallows ${pathAndQuery}` };
        },
    };
}

module.exports = { parse, allows, patternToRegExp, createRobotsCache };
