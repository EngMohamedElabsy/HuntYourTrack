'use strict';
/**
 * The roadmap's layers: what the authored ladder actually says, and what the catalogue
 * does not say at all.
 *
 *   node --test tests/roadmap-layers.test.js
 *
 * The page draws a tree: a track family, the layers HuntYourTrack authored for it, and the
 * boxes inside those layers. Two claims are easy to make by accident and both are checked
 * here:
 *
 *   1. That the catalogue knows which layer a course belongs to. It does not. A course row
 *      carries a track family, skills, a level and a provider, and no layer; the canvas
 *      derives "which layer" only from an authored title pattern, and a course a student
 *      searches for starts with no layer until they choose one.
 *   2. That a family nobody wrote a ladder for still has layers. It does not, and the page
 *      says so instead of filling five steps in.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const layers = require('../../frontend/js/roadmap-layers.js');

const ROOT = require('../paths').ROOT;
const LADDERS = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/data/track-ladders.json'), 'utf8'));
const CATALOG = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/data/courses-catalog.json'), 'utf8'));

test('every authored ladder numbers its layers 1..n once, and names each one', () => {
    assert.ok(LADDERS.tracks.length > 0, 'the ladder file has no ladders, so this gate sees nothing');
    for (const ladder of LADDERS.tracks) {
        const numbers = ladder.layers.map((l) => Number(l.n));
        assert.deepStrictEqual(numbers, numbers.slice().sort((a, b) => a - b), `${ladder.id}: layers are out of order`);
        assert.deepStrictEqual(numbers, numbers.map((_, i) => i + 1), `${ladder.id}: layers are not numbered 1..n`);
        for (const layer of ladder.layers) {
            assert.ok(String(layer.name || '').trim(), `${ladder.id} layer ${layer.n} has no name`);
        }
    }
});

test('no track value is claimed by two ladders', () => {
    const seen = new Map();
    for (const ladder of LADDERS.tracks) {
        for (const value of ladder.courseTracks || []) {
            assert.ok(!seen.has(value), `"${value}" is claimed by both ${seen.get(value)} and ${ladder.id}`);
            seen.set(value, ladder.id);
        }
    }
});

test('the layers a family gets are the authored ones, and a family with no ladder gets none', () => {
    const authored = layers.layersFor(LADDERS, 'fullstack-web');
    assert.equal(authored.authored, true);
    assert.equal(authored.layers.length, 5);
    assert.equal(authored.layers[0].n, 1);

    const none = layers.layersFor(LADDERS, 'no-such-track');
    assert.equal(none.authored, false);
    assert.deepStrictEqual(none.layers, [], 'a family with no ladder must not be given layers the data does not hold');
    assert.equal(none.family.name, '');
});

test('the catalogue carries no layer per course, which is why a course box starts unplaced', () => {
    assert.equal(layers.catalogueCarriesLayers(CATALOG), false,
        'a course row now carries a layer: the tree may read it instead of asking the student');
    const sample = CATALOG.find((c) => c && c.track === 'web-development');
    assert.ok(sample, 'no web-development course in the catalogue');
    assert.strictEqual(layers.layerOfBox({ id: sample.id, track: sample.track }), null);
    assert.equal(layers.layerOfBox({ id: 'step:web:2', step: true, layer: 2 }), 2);
    assert.equal(layers.layerOfBox({ id: 'own-1', own: true, layer: 4 }), 4);
});

test('the coverage the empty state quotes is counted, not typed', () => {
    const families = new Set(CATALOG.map((c) => String((c && c.track) || '').trim()).filter(Boolean));
    const reached = [...families].filter((t) => layers.ladderFor(LADDERS, t)).length;
    assert.ok(reached > 0 && reached <= families.size);
    /* the page's sentence and this count are the same number: a ladder that starts answering
       for a new family changes both, and neither is written down twice */
    assert.equal(typeof reached, 'number');
    assert.strictEqual(reached, families.size,
      'every family has a ladder now, so the empty state needs a new sentence');
});

test('the layout puts every box inside its own band, and the same input lands in the same place', () => {
    const model = layers.layersFor(LADDERS, 'fullstack-web');
    const boxes = [
        { id: 'a', layer: 1, h: 150 },
        { id: 'b', layer: 1, h: 190 },
        { id: 'c', layer: 3, h: 150 },
        { id: 'd', layer: null, h: 140 }
    ];
    const opts = { width: 1100, nodeW: 360, layers: model.layers, boxes, authored: true };
    const first = layers.layout(opts);
    const second = layers.layout(opts);
    assert.deepStrictEqual(first.pos, second.pos, 'the layout is not deterministic');

    for (const band of first.bands) {
        for (const box of band.boxes) {
            assert.ok(box.y >= band.y && box.y + box.h <= band.y + band.h + 1,
                `box ${box.id} is not inside band ${band.kind} ${band.n || ''}`);
            assert.ok(box.x >= band.x && box.x + box.w <= band.x + band.w + 1,
                `box ${box.id} runs off the side of its band`);
        }
    }
    /* the boxes nobody placed go last, in their own band, and never into a layer */
    const kinds = first.bands.map((b) => b.kind);
    assert.equal(kinds[0], 'root');
    assert.equal(kinds[kinds.length - 1], 'loose');
    assert.deepStrictEqual(Object.keys(first.pos).sort(), ['a', 'b', 'c', 'd']);
});

test('a family with no ladder is one band, not five empty ones', () => {
    const res = layers.layout({
        width: 900, nodeW: 360, layers: [], authored: false,
        familyName: 'Digital Marketing', boxes: [{ id: 'x', layer: null, h: 150 }]
    });
    assert.equal(res.bands.length, 1);
    assert.equal(res.bands[0].kind, 'plan');
    assert.equal(res.bands[0].boxes.length, 1);
    assert.equal(res.bands[0].name, 'Digital Marketing');
});

/* The own-box form's layer menu names one ladder's layers, so it belongs to a track and not to
 * the page. `changeTrack` rebuilds the canvas for the new family; if it does not rebuild this
 * menu too, the menu keeps the family the page opened on. That is not a cosmetic mismatch: the
 * numbers are the same 1..5 on every authored ladder, so the box is filed under the right number
 * with the wrong layer's name, and a family with no ladder is offered five layers it does not
 * have instead of the one band it draws.
 *
 * The canvas is a browser file with no export, so this holds the one line that keeps the menu and
 * the track together rather than pretending to drive a DOM this suite does not have. */
test('switching track rebuilds the own-box layer menu', () => {
    const src = fs.readFileSync(path.join(ROOT, 'frontend/js/roadmap-graph.js'), 'utf8');
    const at = src.indexOf('function changeTrack(');
    assert.ok(at > 0, 'changeTrack is gone: the own-box menu has no owner to follow the track');
    /* the function body, by brace depth, so a call elsewhere in the file cannot stand in for one
       inside the handler that actually changes the track */
    let depth = 0;
    let end = at;
    for (let i = src.indexOf('{', at); i < src.length; i += 1) {
        if (src[i] === '{') depth += 1;
        else if (src[i] === '}') {
            depth -= 1;
            if (depth === 0) { end = i; break; }
        }
    }
    const body = src.slice(at, end);
    assert.match(body, /ownLayerOptions\(\)/,
        'changeTrack no longer rebuilds the own-box layer menu, so it keeps the previous track\'s layers');
});
