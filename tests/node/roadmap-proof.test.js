'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const proof = require('../../backend/lib/roadmap-proof');

const a = 'a'.repeat(22), b = 'b'.repeat(22), c = 'c'.repeat(22);

test('whole-plan saves preserve server-owned proof on surviving steps without replacing proof links', () => {
  const previous = { ids: ['keep', 'remove'], proofMedia: { keep: a, remove: b } };
  const incoming = { ids: ['keep', 'new'], proofMedia: { keep: b, new: c }, proof: { keep: 'https://example.com/work' } };
  assert.deepEqual(proof.reconcileProofs(incoming, previous), [b]);
  assert.deepEqual({ ...incoming.proofMedia }, { keep: a });
  assert.equal(incoming.proof.keep, 'https://example.com/work');
  assert.deepEqual(proof.reconcileProofs({ ids: [] }, previous), [a, b]);
});

test('new or imported plans cannot install media references', () => {
  const plan = { ids: ['step'], proofMedia: { step: a } };
  assert.deepEqual(proof.reconcileProofs(plan, null), []);
  assert.equal(Object.hasOwn(plan, 'proofMedia'), false);
});

test('replace and remove return the exact old image and keep other fields', () => {
  const plan = { ids: ['step'], notes: { step: 'my notes' }, proofMedia: { step: a } };
  assert.equal(proof.changeProof(plan, 'step', b), a);
  assert.equal(proof.mediaForStep(plan, 'step'), b);
  assert.equal(proof.changeProof(plan, 'step', null), b);
  assert.equal(proof.mediaForStep(plan, 'step'), null);
  assert.equal(plan.notes.step, 'my notes');
  assert.throws(() => proof.changeProof(plan, 'other', c), /not in this project/);
});

test('the proof input accepts only the supported picture formats', () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf2kAAAAASUVORK5CYII=', 'base64');
  assert.equal(proof.imageFrom({ body: png, get: () => 'image/png' }).bytes, png);
  assert.throws(() => proof.imageFrom({ body: png, get: () => 'image/svg+xml' }), /PNG, JPEG, or WebP/);
  assert.throws(() => proof.imageFrom({ body: png, get: () => 'image/jpeg' }), /does not match/);
});
