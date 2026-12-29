'use strict';
/**
 * The horizontal chain's shape: the Layers tree, read left to right.
 *
 *   node --test tests/roadmap-chain-layout.test.js
 *
 * The owner said the horizontal view did not read well and asked for it to read the way the
 * Layers view does. That is a claim about shape, so it is held here rather than in a screenshot:
 * the same tree, on the other axis - the track family first, one column per authored layer in
 * the ladder's own order, the boxes of a layer stacked in the plan's order, the boxes without a
 * layer last, and every box given a place. A layout that quietly dropped a box, reordered a
 * layer, or put a column where the canvas cannot reach it fails here without a browser.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const layers = require('../../frontend/js/roadmap-layers.js');

const ROOT = require('../paths').ROOT;
const LADDERS = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/data/track-ladders.json'), 'utf8'));
const TRACK = 'fullstack-web';
const MODEL = layers.layersFor(LADDERS, TRACK);
const WIDTH = 1149;

function boxesFor() {
    /* the plan's own order, which the chain must keep inside a column: layer 1 holds two boxes,
       layer 2 one, layer 3 one, and one box nobody has given a layer */
    return [
        { id: 'a', layer: 1, h: 150, step: true },
        { id: 'b', layer: 1, h: 150, step: true },
        { id: 'c', layer: 2, h: 170, step: true },
        { id: 'd', layer: 3, h: 150, step: true },
        { id: 'e', layer: null, h: 140, step: false }
    ];
}

function build(extra) {
    const o = Object.assign({
        width: WIDTH, nodeW: layers.CHAIN_NODE, layers: MODEL.layers, boxes: boxesFor(),
        authored: MODEL.authored, familyName: 'Web Development', familyTagline: MODEL.family.tagline
    }, extra || {});
    return layers.chainColumns(o);
}

test('the family comes first and names the ladder it is reading', () => {
    const res = build();
    const root = res.columns[0];
    assert.equal(root.kind, 'root', 'the first column is the track family');
    assert.equal(root.lines[0].text, 'TRACK FAMILY');
    assert.ok(root.lines.some((l) => l.text === 'Web Development'), 'the family is named');
    assert.ok(root.lines.some((l) => l.text === MODEL.layers.length + ' layers, authored by HuntYourTrack'),
        'the root says how many layers the ladder authored, as the Layers root band does');
});

test('one column per authored layer, in the ladder order, each labelled the way Layers labels it', () => {
    const res = build();
    const layerCols = res.columns.filter((c) => c.kind === 'layer');
    assert.deepStrictEqual(layerCols.map((c) => c.n), MODEL.layers.map((l) => Number(l.n)));
    layerCols.forEach((c, i) => {
        assert.equal(c.lines[0].text, 'LAYER ' + MODEL.layers[i].n);
    });
    assert.equal(layerCols.length, MODEL.layers.length, 'an empty layer still gets its column, as it gets its band');
    const empty = layerCols.filter((c) => c.count === 0);
    assert.ok(empty.length > 0, 'this plan leaves layers empty, so the empty case is exercised');
    empty.forEach((c) => {
        assert.ok(c.lines.some((l) => l.text === 'Nothing here yet'), 'an empty column says so');
    });
});

test('the boxes keep the plan order inside a column, and the box without a layer is last', () => {
    const res = build();
    const col = (n) => res.columns.find((c) => c.kind === 'layer' && c.n === n);
    assert.deepStrictEqual(col(1).boxes.map((b) => b.id), ['a', 'b']);
    assert.deepStrictEqual(col(2).boxes.map((b) => b.id), ['c']);
    assert.deepStrictEqual(col(3).boxes.map((b) => b.id), ['d']);
    assert.equal(res.columns[res.columns.length - 1].kind, 'loose', 'the boxes no layer holds come last');
    assert.deepStrictEqual(res.columns[res.columns.length - 1].boxes.map((b) => b.id), ['e']);
});

test('every box gets a place, inside its own column, and no two boxes overlap', () => {
    const res = build();
    const boxes = boxesFor();
    assert.equal(Object.keys(res.pos).length, boxes.length, 'a box the layout forgot would be invisible');
    res.columns.forEach((c) => {
        c.boxes.forEach((b) => {
            assert.ok(b.x >= c.x && b.x + b.w <= c.x + c.w, b.id + ' runs outside its column');
            assert.ok(b.y >= c.y && b.y + b.h <= c.y + c.h, b.id + ' runs outside its column');
        });
        for (let i = 1; i < c.boxes.length; i++) {
            assert.ok(c.boxes[i].y >= c.boxes[i - 1].y + c.boxes[i - 1].h,
                c.boxes[i].id + ' overlaps the box above it in its column');
        }
    });
    /* the same input lays out the same way twice: a shape that moved between renders is not a shape */
    assert.deepStrictEqual(build().pos, res.pos);
});

test('the columns fit the canvas they are given, wrapping onto a second shelf instead of shrinking', () => {
    const res = build();
    assert.ok(res.width <= WIDTH, 'the chain is never wider than the canvas it draws into');
    assert.ok(res.columns.every((c) => c.w >= layers.CHAIN_NODE), 'a card keeps its reading width');
    const perShelf = new Set(res.shelves.map((s) => s.arms.length));
    assert.ok(Math.max(...perShelf) <= res.perShelf, 'no shelf holds more columns than the width allows');
    assert.ok(res.shelves.length > 1, 'six columns do not fit one 1149px shelf, so they wrap');
    res.shelves.forEach((s) => {
        assert.ok(s.to > s.from, 'a shelf has a bus to hang its columns from');
    });
});

test('a family with no authored ladder gets the family and one column for the plan', () => {
    const none = layers.layersFor(LADDERS, 'no-such-track');
    const res = layers.chainColumns({
        width: WIDTH, nodeW: layers.CHAIN_NODE, layers: none.layers, boxes: boxesFor(),
        authored: none.authored, familyName: 'Your plan', familyTagline: ''
    });
    assert.deepStrictEqual(res.columns.map((c) => c.kind), ['root', 'plan']);
    assert.equal(res.columns[1].count, 5, 'every box is in the one column, none invented a layer');
    assert.ok(res.columns[0].lines.some((l) => l.text === 'No authored ladder for this family'));
});

test('a box in a layer the ladder does not author is drawn, not dropped', () => {
    const boxes = boxesFor().concat([{ id: 'f', layer: 9, h: 150, step: false }]);
    const res = build({ boxes });
    assert.ok(res.pos.f, 'a box on an unknown layer still has a place');
    const loose = res.columns[res.columns.length - 1];
    assert.equal(loose.kind, 'loose');
    assert.ok(loose.boxes.some((b) => b.id === 'f'), 'it is drawn in the column for boxes without a layer');
});
