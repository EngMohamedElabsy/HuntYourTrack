#!/usr/bin/env node
'use strict';
/*
 * What colour a mark is drawn in, measured from its own pixels.
 *
 * WHY THIS EXISTS. A card draws an employer's mark on a plate. The plate cannot be one constant
 * colour: a white band across a dark card reads as a hole cut in the card, and a white-on-
 * transparent mark disappears into a white ground. So the ground has to follow the mark, and the
 * only place the mark can be read is its own bytes.
 *
 * WHAT IS MEASURED, AND WHERE. The card's map is frontend/data/card-images-og.json. For every
 * record that has a url, this downloads that url once, reads it through sharp, and writes two
 * fields beside the url:
 *
 *   dominant  the average colour of the pixels the file actually draws (alpha >= 32), as #rrggbb
 *   ink       'light' or 'dark' - the mean luminance of those same pixels
 *
 * The card then tints its plate from `dominant` and, when the ink is light, takes the dark end of
 * that same colour so the mark still reads. A record that cannot be measured is left exactly as it
 * was and the plate falls back to the card's own surface; nothing is guessed at render time.
 *
 *   npm i --no-save sharp
 *   node scripts/covers/measure-mark-ink.js --plan      what is unmeasured, write nothing
 *   node scripts/covers/measure-mark-ink.js --run       measure everything unmeasured
 *   node scripts/covers/measure-mark-ink.js --remake    re-measure every record with a url
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const FILE = path.join(ROOT, 'frontend', 'data', 'card-images-og.json');
const MARKS = path.join(ROOT, 'frontend', 'assets', 'card-images', 'marks');
const args = new Set(process.argv.slice(2));
const HEX = (r, g, b) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

function readJson(file, dflt) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { return dflt; } }

/* A mark is often published as an opaque square - a white box with the letter inside it - so the
 * plate ends up carrying a sticker. When the file is fully opaque AND its border is one uniform
 * colour, that colour is the box rather than the mark: it is keyed out to transparent and the
 * keyed copy is written beside the original. The original is never touched, and nothing is keyed
 * when the border is not genuinely uniform, so a photograph or a gradient mark is left alone. */
async function keyOut(sharp, url, buf) {
    const full = await sharp(buf, { limitInputPixels: 40e6 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const { data, info } = full;
    const W = info.width, H = info.height;
    if (W < 8 || H < 8) return null;
    const at = (x, y) => { const i = (y * W + x) * 4; return [data[i], data[i + 1], data[i + 2], data[i + 3]]; };
    let opaque = true, br = 0, bg = 0, bb = 0, n = 0;
    const border = [];
    for (let x = 0; x < W; x++) { border.push(at(x, 0), at(x, H - 1)); }
    for (let y = 0; y < H; y++) { border.push(at(0, y), at(W - 1, y)); }
    for (const [r, g, b, a] of border) { if (a < 250) { opaque = false; break; } br += r; bg += g; bb += b; n++; }
    if (!opaque) return null;
    br /= n; bg /= n; bb /= n;
    for (const [r, g, b] of border) { if (Math.abs(r - br) + Math.abs(g - bg) + Math.abs(b - bb) > 24) return null; }
    const out = Buffer.from(data);
    for (let i = 0; i < out.length; i += 4) {
        if (Math.abs(out[i] - br) + Math.abs(out[i + 1] - bg) + Math.abs(out[i + 2] - bb) <= 40) out[i + 3] = 0;
    }
    fs.mkdirSync(MARKS, { recursive: true });
    const name = require('crypto').createHash('sha1').update(url).digest('hex').slice(0, 16) + '.png';
    await sharp(out, { raw: { width: W, height: H, channels: 4 } }).resize(512, 512, { fit: 'inside', withoutEnlargement: true }).png().toFile(path.join(MARKS, name));
    /* What the card will draw is the keyed copy, so the colour and the ink are measured on it, not
     * on the box that was keyed away. Measuring the box made a black glyph read as light ink and
     * gave it a dark ground, which is a mark you cannot see. */
    let kr = 0, kg = 0, kb = 0, kl = 0, kn = 0;
    for (let i = 0; i < out.length; i += 4) {
        if (out[i + 3] < 32) continue;
        kr += out[i]; kg += out[i + 1]; kb += out[i + 2]; kn++;
        kl += (0.2126 * out[i] + 0.7152 * out[i + 1] + 0.0722 * out[i + 2]) / 255;
    }
    if (!kn) return null;
    return { file: 'card-images/marks/' + name, dominant: HEX(kr / kn, kg / kn, kb / kn), ink: kl / kn >= 0.6 ? 'light' : 'dark' };
}

async function measure(sharp, url) {
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; HuntYourTrack card build)' } });
    if (!res.ok) throw new Error('http ' + res.status);
    const buf = Buffer.from(await res.arrayBuffer());
    const { data, info } = await sharp(buf, { limitInputPixels: 40e6 }).resize(64, 64, { fit: 'inside', withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let n = 0, r = 0, g = 0, b = 0, lum = 0;
    for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 32) continue;
        const R = data[i], G = data[i + 1], B = data[i + 2];
        r += R; g += G; b += B; n++;
        lum += (0.2126 * R + 0.7152 * G + 0.0722 * B) / 255;
    }
    if (!n) throw new Error('nothing drawn');
    let keyed = null;
    try { keyed = await keyOut(sharp, url, buf); } catch (err) { keyed = null; }
    return { dominant: HEX(r / n, g / n, b / n), ink: lum / n >= 0.6 ? 'light' : 'dark', coverage: +(n / (info.width * info.height)).toFixed(2), keyed };
}

(async () => {
    const map = readJson(FILE, {});
    const sharp = require('sharp');
    const keys = Object.keys(map).filter((k) => map[k] && map[k].url && (args.has('--remake') || !map[k].dominant));
    if (args.has('--plan')) {
        console.log(`${keys.length} records with a url are unmeasured; ${Object.keys(map).filter((k) => map[k] && map[k].dominant).length} measured`);
        return;
    }
    let done = 0, failed = 0;
    const queue = keys.slice();
    const worker = async () => {
        while (queue.length) {
            const key = queue.shift();
            try {
                const m = await measure(sharp, map[key].url);
                map[key] = Object.assign({}, map[key], { dominant: m.dominant, ink: m.ink, coverage: m.coverage });
                if (m.keyed) {
                    map[key].file = m.keyed.file;
                    map[key].dominant = m.keyed.dominant;
                    map[key].ink = m.keyed.ink;
                }
                done++;
            } catch (err) {
                map[key] = Object.assign({}, map[key], { ink: '', dominant: '', measureError: String(err.message || err).slice(0, 80) });
                failed++;
            }
        }
    };
    await Promise.all(Array.from({ length: 8 }, worker));
    fs.writeFileSync(FILE, JSON.stringify(map, null, 1) + '\n');
    console.log(`measured ${done}; unmeasurable ${failed}; ${Object.keys(map).filter((k) => map[k] && map[k].dominant).length} records now carry a colour`);
})();
