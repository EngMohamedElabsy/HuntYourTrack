/* HuntYourTrack · the profile a link can carry
   ---------------------------------------------------------------------------
   The deployed site is the static `frontend/` folder on GitHub Pages: there is no database behind
   it, and an account lives in the browser that created it (`frontend/js/local-api.js`). So a link
   like `profile.html?u=<id>` finds nothing on the laptop a student sends it to. What does work is a
   link that carries the profile with it: the snapshot goes into the URL fragment, which the browser
   never sends to the server, and any browser that opens the link can draw the page with no server,
   no account and no network.

   This file is the codec and nothing else: no DOM, no storage, no network. The page module
   (js/student-profile.js) decides what goes in and what it looks like; this decides what is
   allowed in, how it is packed, and what a link someone else wrote is allowed to contain.

   Two rules it enforces, because a shared link is untrusted input:
     - every value is bounded (length, count, type), so a crafted link cannot hand the page a
       10 MB string or a 10,000-row list;
     - every URL is checked against a scheme allowlist. `javascript:` in a profile link is the
       whole attack: the page would put it in an href and the next click would run it.

   Budget: a link is a link, not a file. 6,000 characters is the cap, which every chat app and
   mail client in use carries intact. A photo stored as a data URL is far larger than that, so
   the page shrinks it to a 96px thumbnail before calling in here, and `build()` drops it rather
   than refusing the whole link when it still does not fit. It never silently drops rows: a link
   that shows three of five achievements is a link that lies about the profile.
   =========================================================================== */
(function (root) {
    'use strict';

    var VERSION = 1;
    var MAX_PAYLOAD = 6000;

    var LIMITS = {
        name: 120, department: 80, faculty: 40, country: 60, bio: 400,
        track: 80, id: 64, steps: 9999, skill: 60, skills: 12,
        rows: 12, title: 120, from: 80, year: 9, url: 400, file: 64, fileType: 40,
        links: 6, linkTitle: 60,
        photo: 6000
    };

    var DATA_IMAGE = /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/i;

    /* The address a photo the server keeps is served from: bytes in account_media, a 22-character
       id, and a path that is relative on purpose so the picture follows whatever origin answers the
       API (backend/lib/media.js). It is a picture this page may draw - refusing it here was why a
       photo saved in Settings never reached a profile, a shared link or a search result: the row
       stopped holding the image itself the day the bytes moved to their own table, and every gate
       that still only knew `https://` and `data:image/` threw the face away. */
    var MEDIA_PATH = /^\/api\/v1\/media\/[A-Za-z0-9_-]{22}$/;

    function str(value, max) {
        if (value === null || value === undefined) return '';
        var s = String(value).replace(/\s+/g, ' ').trim();
        return s.length > max ? s.slice(0, max) : s;
    }

    /* A link a page may put in an href. http(s) only: a profile is read by people who do not know
       the sender, and `javascript:` is a click away from running their code in this page. */
    function safeUrl(value) {
        var s = str(value, LIMITS.url);
        if (!s) return '';
        if (!/^https?:\/\//i.test(s)) return '';
        return s;
    }

    /* An image the page may put in an <img src>. A link, the thumbnail the page encoded, or the
       server's own media path. */
    function safeImage(value) {
        var s = value === null || value === undefined ? '' : String(value).trim();
        if (!s || s.length > LIMITS.photo) return '';
        if (/^https:\/\//i.test(s)) return s;
        if (DATA_IMAGE.test(s)) return s;
        if (MEDIA_PATH.test(s)) return s;
        return '';
    }

    /* The address to draw that image from. A data image and an https link are already absolute. The
       server's media path is not, and it is only right on a page the API serves: a page pointed at
       an API somewhere else (?api=, HYT_API.use) would ask its own origin for it and get nothing. So
       the path is resolved against the API base when the page knows one, and left alone otherwise. */
    function mediaSrc(value) {
        var s = safeImage(value);
        if (!s || s.charAt(0) !== '/') return s;
        var base = '';
        try {
            base = String((root.HYT_API_CONFIG && root.HYT_API_CONFIG.baseUrl) || root.HYT_API_BASE || '');
        } catch (err) { base = ''; }
        if (!base) return s;
        try { return new URL(s, new URL(base, root.location.href).origin).href; } catch (err) { return s; }
    }

    function row(item, titleKey, fromKey) {
        if (!item || typeof item !== 'object') return null;
        var title = str(item[titleKey], LIMITS.title);
        if (!title) return null;
        var out = {};
        out[titleKey] = title;
        var from = str(item[fromKey], LIMITS.from);
        if (from) out[fromKey] = from;
        var year = str(item.year, LIMITS.year);
        if (year) out.year = year;
        var url = safeUrl(item.url);
        if (url) out.url = url;
        /* What stands behind the row, when the row says: a file kept with the account, the issuer's
           own page, or nothing. It travels because it is the one thing a reader of a shared profile
           needs in order to tell a checked-looking row from an unchecked one, and the page that
           draws the row is not the page that holds the account. An older link carries none, and
           "none" is exactly what it has. */
        var evidence = str(item.evidence, 8);
        if (evidence === 'file' || evidence === 'link' || evidence === 'none') out.evidence = evidence;
        /* The picture of the evidence travels as an address, never as bytes: the whole link has a
           6,000-character budget and a photograph does not fit in it. Only this repository's own
           media path is accepted - a protocol-relative "//somewhere.example/x" is a same-length
           string that would send the visitor's browser to a page of the sender's choosing. */
        var file = str(item.file, LIMITS.file);
        if (/^\/api\/v1\/media\/[A-Za-z0-9_-]{22}$/.test(file)) {
            out.file = file;
            /* What it is, so the page that opens the link knows whether it can draw it (a picture)
               or only offer it (a document). A type outside this list is not carried: the address
               is what a browser fetches, and the list is what the store serves. */
            var type = str(item.fileType, LIMITS.fileType).toLowerCase();
            if (/^(image\/(png|jpeg|webp)|application\/pdf|text\/plain)$/.test(type)) out.fileType = type;
        }
        return out;
    }

    /* A list of short words: what a person can do. Not a row - there is nothing to open - so it is
       its own shape, with the same cap and the same trimming as every other string here. */
    function skills(list) {
        if (!Array.isArray(list)) return [];
        var out = [];
        for (var i = 0; i < list.length && out.length < LIMITS.skills; i++) {
            var word = str(list[i], LIMITS.skill);
            if (word && out.indexOf(word) < 0) out.push(word);
        }
        return out;
    }

    function rows(list, titleKey, fromKey, max) {
        if (!Array.isArray(list)) return [];
        var out = [];
        for (var i = 0; i < list.length && out.length < max; i++) {
            var r = row(list[i], titleKey, fromKey);
            if (r) out.push(r);
        }
        return out;
    }

    /* The one shape a profile travels in. Everything the page draws is read from here, so the
       page that packs a link and the page that opens it cannot disagree about what a field is. */
    function snapshot(input) {
        var src = input && typeof input === 'object' ? input : {};
        var out = {
            v: VERSION,
            at: Math.round(Number(src.at) || Date.now()),
            id: str(src.id, LIMITS.id),
            name: str(src.name, LIMITS.name),
            department: str(src.department, LIMITS.department),
            faculty: str(src.faculty, LIMITS.faculty),
            country: str(src.country, LIMITS.country),
            bio: str(src.bio, LIMITS.bio),
            track: str(src.track, LIMITS.track),
            steps: Math.max(0, Math.min(LIMITS.steps, Math.round(Number(src.steps) || 0))),
            /* The skills the student can show, which is the first thing a reader asks after the
               name. Short words, capped like every other list here. */
            skills: skills(src.skills),
            achievements: rows(src.achievements, 'title', 'from', LIMITS.rows),
            certificates: rows(src.certificates, 'title', 'from', LIMITS.rows),
            courses: rows(src.courses, 'title', 'from', LIMITS.rows),
            links: [],
            photo: safeImage(src.photo)
        };
        /* done is the student's own count of finished boxes, and it is optional on purpose: a link
           made before the profile read the roadmap's done store carries none, and the page then
           says the plan's size instead of printing a zero it cannot back. */
        if (src.done !== undefined && src.done !== null && src.done !== '') {
            out.done = Math.max(0, Math.min(out.steps, Math.round(Number(src.done) || 0)));
        }
        if (Array.isArray(src.links)) {
            for (var i = 0; i < src.links.length && out.links.length < LIMITS.links; i++) {
                var l = src.links[i];
                if (!l || typeof l !== 'object') continue;
                var url = safeUrl(l.url);
                if (!url) continue;
                out.links.push({ title: str(l.title, LIMITS.linkTitle) || url, url: url });
            }
        }
        return out;
    }

    /* ── base64url over UTF-8 ───────────────────────────────────────────────── */

    function encode64(text) {
        var bytes = new TextEncoder().encode(text);
        var bin = '';
        for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function decode64(payload) {
        var b64 = String(payload || '').replace(/-/g, '+').replace(/_/g, '/');
        while (b64.length % 4) b64 += '=';
        var bin = atob(b64);
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new TextDecoder().decode(bytes);
    }

    function encode(profile) {
        return encode64(JSON.stringify(snapshot(profile)));
    }

    /* What a link written by somebody else may become. A version this page does not know is
       refused by name, because the honest sentence ("this link was made by a newer version") is
       more useful than "this link is broken". */
    function decode(payload) {
        if (!payload || typeof payload !== 'string') return { ok: false, reason: 'empty' };
        var json;
        try {
            json = JSON.parse(decode64(payload));
        } catch (err) {
            return { ok: false, reason: 'format' };
        }
        if (!json || typeof json !== 'object' || Array.isArray(json)) return { ok: false, reason: 'format' };
        var version = Math.round(Number(json.v) || 0);
        if (!version) return { ok: false, reason: 'format' };
        if (version > VERSION) return { ok: false, reason: 'version' };
        return { ok: true, profile: snapshot(json) };
    }

    /* The row a directory draws, from the payload a student published.
       The two server routes that answer GET /profiles (backend/routes/profiles.api.routes.js and
       its lite twin) build this same shape from this same payload, so a card cannot show one name
       while the profile it opens shows another. It lives here, beside the codec, because it is a
       reading of the payload and nothing else: the static build's data/students.json is generated
       from it, and a test re-derives every row in that file to prove the two agree.
       `photo` goes through safeImage for the reason the page's <img src> needs it to: the store
       accepts any string, and an <img> is not the place to find out what one of them is. */
    function summary(id, payload, publishedAt) {
        var decoded = decode(String(payload || ''));
        if (!decoded || !decoded.ok || !decoded.profile) return null;
        var profile = decoded.profile;
        var count = function (key) { return Array.isArray(profile[key]) ? profile[key].length : 0; };
        return {
            id: String(id || ''),
            name: profile.name || '',
            department: profile.department || '',
            faculty: profile.faculty || '',
            country: profile.country || '',
            track: profile.track || '',
            steps: Number(profile.steps) || 0,
            done: Number(profile.done) || 0,
            achievements: count('achievements'),
            certificates: count('certificates'),
            courses: count('courses'),
            links: count('links'),
            photo: safeImage(profile.photo),
            publishedAt: publishedAt || null
        };
    }

    /* The packed profile, fitted to the budget: the photo goes first, because a profile without a
       face is still a profile. A profile that does not fit after that is refused, not shortened. */
    function build(input, opts) {
        var budget = (opts && opts.max) || MAX_PAYLOAD;
        var snap = snapshot(input);
        var dropped = [];
        var payload = encode(snap);
        if (payload.length <= budget) return { payload: payload, profile: snap, dropped: dropped, length: payload.length };
        if (snap.photo) {
            snap.photo = '';
            dropped.push('photo');
            payload = encode(snap);
            if (payload.length <= budget) return { payload: payload, profile: snap, dropped: dropped, length: payload.length };
        }
        return { payload: '', profile: snap, dropped: dropped, length: payload.length, error: 'too-long' };
    }

    /* `#p=<payload>` out of a URL, or ''. Other fragment parameters are ignored, so a link can
       grow a `#p=...&from=chat` later without this function needing to change. */
    function read(href) {
        var hash = String(href || '');
        var at = hash.indexOf('#');
        if (at < 0) return '';
        hash = hash.slice(at + 1);
        if (!hash) return '';
        var parts = hash.split('&');
        for (var i = 0; i < parts.length; i++) {
            var pair = parts[i];
            if (pair.indexOf('p=') !== 0) continue;
            try {
                return decodeURIComponent(pair.slice(2));
            } catch (err) {
                return pair.slice(2);
            }
        }
        return '';
    }

    /* The whole link for a payload, built from the page's own address so it works on
       github.io, on 127.0.0.1 and from a file:// path alike. */
    function link(href, payload) {
        var base = String(href || '').split('#')[0].split('?')[0];
        return base + '#p=' + payload;
    }

    var API = {
        VERSION: VERSION,
        MAX_PAYLOAD: MAX_PAYLOAD,
        LIMITS: LIMITS,
        snapshot: snapshot,
        encode: encode,
        decode: decode,
        summary: summary,
        build: build,
        read: read,
        link: link,
        safeUrl: safeUrl,
        safeImage: safeImage,
        mediaSrc: mediaSrc
    };

    root.HYT_PROFILE_SHARE = API;
    if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
