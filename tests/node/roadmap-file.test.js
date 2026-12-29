'use strict';
/**
 * The roadmap plan as one file: what it carries, and what it refuses.
 *
 *   frontend/js/roadmap-file.js   the envelope, the plan shape, the reader
 *   frontend/pages/roadmap.html   the Plan file bar that calls it
 *   frontend/js/roadmap-graph.js  builds the plan from the canvas, applies a read one
 *
 * The round trip this file tests is the format's own: a plan built from a canvas state comes back
 * out of read() as the same object. The browser end - a real download, a cleared canvas, a real
 * file picked back up - is proved by the lane that built it against a running stack, because a
 * file input and a Blob are not things this process has.
 */
const test = require('node:test');
const assert = require('node:assert');

const file = require('../../frontend/js/roadmap-file.js');

/* One plan in the shape the canvas writes: two boxes in order, one of them placed and numbered,
   a done record with its day, an own box with a link, a drawn note, an arrow, a view. */
function plan() {
  return {
    track: 'data-ai',
    layout: 'canvas',
    ids: ['step:data-ai:1:1', 'step:data-ai:1:2', 'own-m1abc'],
    pos: { 'step:data-ai:1:1': { x: 40, y: 24 }, 'own-m1abc': { x: 420, y: 180 } },
    notes: { 'step:data-ai:1:1': 'Start with the Python one.' },
    custom: { 'own-m1abc': { label: 'Built a booking page', text: 'For a local shop, in PHP.', url: 'https://example.com/work', layer: 2 } },
    cardText: { 'step:data-ai:1:2': { title: 'My own title for this step', blurb: 'The one I actually started with.' } },
    cards: [{ id: 'note-1', x: 300, y: 60, w: 260, h: 150, text: 'Ask about the internship' }],
    done: { 'step:data-ai:1:1': { at: '2026-11-28', proof: '' } },
    placed: { 'course-abc': 2 },
    nums: { 'step:data-ai:1:1': 1, 'step:data-ai:1:2': 2, 'own-m1abc': 3 },
    seq: 3,
    showNums: true,
    layers: 2,
    edges: [{ id: 'e1', from: 'step:data-ai:1:1', to: 'step:data-ai:1:2', rel: 'then', chain: true }],
    view: { x: 28, y: 18, k: 1 },
    updatedAt: 1765400000000
  };
}

test('a plan survives the file: build then read is the same plan', () => {
  const text = file.build(plan());
  const read = file.read(text);
  assert.equal(read.ok, true, read.errors.join(' '));
  assert.deepEqual(read.plan, plan());
});

test('the envelope names the format and the version and nothing else', () => {
  const doc = JSON.parse(file.build(plan()));
  assert.deepEqual(Object.keys(doc), ['format', 'version', 'plan']);
  assert.equal(doc.format, 'hyt_roadmap');
  /* the same version the browser store writes its records under (hyt_roadmap_v2): one version
     for the plan shape, not a second scheme invented for files */
  assert.equal(doc.version, 2);
});

test('a file built from a plan carries no account detail of its own', () => {
  const text = file.build(plan());
  /* the plan here holds no address and no account id, and the file adds none: the envelope is
     three keys, and the plan is copied as it is */
  assert.equal(/@/.test(text), false);
  assert.equal(/"user|userId|account|session|token"/.test(text), false);
});

test('a file that is not a roadmap file says so and is not read', () => {
  const cases = [
    ['', /empty/i],
    ['{oops', /not JSON/i],
    ['[]', /one JSON object/i],
    ['{"hello":"world"}', /not a HuntYourTrack roadmap file/i],
    ['{"format":"hyt_roadmap","plan":{}}', /no format version/i],
    ['{"format":"hyt_roadmap","version":3,"plan":{}}', /newer version of the site/i],
    ['{"format":"hyt_roadmap","version":1,"plan":{}}', /roadmap format 1/i],
    ['{"format":"hyt_roadmap","version":2}', /has no plan/i]
  ];
  for (const [text, pattern] of cases) {
    const read = file.read(text);
    assert.equal(read.ok, false, text);
    assert.match(read.errors[0], pattern, text);
    assert.strictEqual(read.plan, null);
  }
});

test('a plan that is not a plan is refused field by field, in plain words', () => {
  const cases = [
    [{ ids: 'step:a:1' }, /no list of boxes/i],
    [{ ids: ['a', 'a'] }, /lists the box "a" twice/i],
    [{ ids: ['a'], edges: [{ from: 'a', to: 'b' }] }, /points at "b", which is not a box/i],
    [{ ids: ['a'], edges: [{ from: 'a', to: 'a' }] }, /to itself/i],
    [{ ids: ['a'], done: { a: { at: '28-11-2026' } } }, /no day/i],
    [{ ids: ['a'], custom: { 'own-1': { label: '' } } }, /has no title/i],
    [{ ids: ['a'], custom: { 'own-1': { label: 'x', text: 'y'.repeat(601) } } }, /longer than 600/i],
    [{ ids: ['a'], pos: { a: { x: 'left', y: 0 } } }, /not a point on the canvas/i],
    [{ ids: ['a'], cards: [{ id: 'n1', x: 0, y: 0, w: 40, h: 40 }] }, /the canvas draws notes from/i],
    [{ ids: ['a'], layers: 40 }, /a plan has 1 to 24/i],
    [{ ids: ['a'], view: { x: 0, y: 0, k: 9 } }, /not a point and a scale/i]
  ];
  for (const [broken, pattern] of cases) {
    const read = file.read(file.build(broken));
    assert.equal(read.ok, false, JSON.stringify(broken));
    assert.match(read.errors.join(' '), pattern, JSON.stringify(broken));
  }
});

test('a plan nested deeper than the API accepts is refused rather than half-loaded', () => {
  const deep = { ids: [], too: { deep: { deeper: { deepest: { and: { on: { more: { yet: { more: 1 } } } } } } } } };
  const read = file.read(file.build(deep));
  assert.equal(read.ok, false);
  assert.match(read.errors[0], /nested/i);
});

test('a plan larger than an account can save is refused before it reaches a canvas', () => {
  const huge = { ids: ['a'], notes: { a: 'x'.repeat(70 * 1024) } };
  const read = file.read(file.build(huge));
  assert.equal(read.ok, false);
  assert.match(read.errors[0], /at most 64 KB/i);
});

test('ids the page cannot draw are reported, never invented or dropped', () => {
  const catalogue = new Set(['step:data-ai:1:1', 'step:data-ai:1:2', 'own-m1abc']);
  const read = file.read(file.build(plan()), { known: (id) => catalogue.has(id) });
  assert.equal(read.ok, true, read.errors.join(' '));
  assert.deepEqual(read.unknown, []);
  /* the same file with a course id the catalogue does not have: the plan still reads, the box is
     named as unknown, and nothing is mapped onto another course */
  const stale = plan();
  stale.ids = stale.ids.concat(['course-that-left-the-catalogue']);
  const staleRead = file.read(file.build(stale), { known: (id) => catalogue.has(id) });
  assert.equal(staleRead.ok, true);
  assert.deepEqual(staleRead.unknown, ['course-that-left-the-catalogue']);
  assert.equal(staleRead.plan.ids.includes('course-that-left-the-catalogue'), true);
});

test('the file is named for its track and the day it was written', () => {
  assert.equal(file.fileName('data-ai', new Date(2026, 11, 14)), 'hyt-roadmap-data-ai-2026-12-14.json');
  assert.equal(file.fileName('', new Date(2026, 0, 2)), 'hyt-roadmap-2026-01-02.json');
  assert.equal(file.fileName('Computers & AI', new Date(2026, 5, 1)), 'hyt-roadmap-computers-ai-2026-06-01.json');
});
