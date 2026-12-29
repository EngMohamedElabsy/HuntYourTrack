'use strict';
/*
 * A link in a message arrives as a card, and the card never makes the message wait.
 *
 * The panel's rule, in the owner's words: the message is drawn first, and the card fills in when the
 * server has read the page. So the card a message is drawn with has to be a finished card on its own -
 * the site and the path - and the answer from the server has to be able to change it without changing
 * its shape.
 *
 * What this file holds:
 *   1. a message with a link draws a card in the same turn, and a message without one draws nothing;
 *   2. the drawn card shows the address without the parameters a share button adds, and nothing else
 *      about the link is dropped;
 *   3. the answer from the server fills the same element in: no new element, no new class, so the two
 *      states are one box;
 *   4. the image carries no size the page gave it - the band's shape is the stylesheet's - and an
 *      image that fails takes itself out, leaving the site's letter in a band that is still there;
 *   5. a read that fails, or a page that had nothing to say, leaves the card exactly as it was drawn.
 *
 *   node --test tests/a-link-arrives-as-a-card.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');
const SRC = fs.readFileSync(path.join(ROOT, 'frontend/js/messages.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'frontend/css/style.css'), 'utf8');

/* A page, in as much detail as the card needs: elements that record what is put in them. */
function el(tag, attrs) {
  const node = {
    tagName: tag,
    className: '',
    textContent: '',
    children: [],
    attrs: Object.assign({}, attrs || {}),
    parentNode: null,
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(node.attrs, name) ? node.attrs[name] : null; },
    setAttribute(name, value) { node.attrs[name] = String(value); },
    appendChild(child) { child.parentNode = node; node.children.push(child); return child; },
    removeChild(child) {
      const at = node.children.indexOf(child);
      if (at >= 0) node.children.splice(at, 1);
      child.parentNode = null;
    },
    querySelector(sel) {
      for (const child of node.children) {
        if (matches(child, sel)) return child;
        const deeper = child.querySelector(sel);
        if (deeper) return deeper;
      }
      return null;
    }
  };
  return node;
}
function matches(node, sel) {
  if (sel.startsWith('.')) return String(node.className).split(/\s+/).includes(sel.slice(1));
  if (sel.startsWith('[')) {
    const name = sel.slice(1, -1).split('=')[0];
    return Object.prototype.hasOwnProperty.call(node.attrs, name);
  }
  return node.tagName === sel;
}

/* The card a drawn message carries: the same four parts cardHtml() writes. */
function cardStub(raw) {
  const card = el('a', { 'data-card': raw, 'data-card-state': 'plain' });
  const media = el('span'); media.className = 'hyt-msg-card-media';
  const mark = el('span'); mark.className = 'hyt-msg-card-mark'; mark.textContent = 'E';
  media.appendChild(mark);
  const body = el('span'); body.className = 'hyt-msg-card-body';
  const site = el('span', { 'data-card-site': '' }); site.className = 'hyt-msg-card-site';
  const title = el('span', { 'data-card-title': '' }); title.className = 'hyt-msg-card-title';
  body.appendChild(site); body.appendChild(title);
  card.appendChild(media); card.appendChild(body);
  return card;
}

/* The module, run with a window and a document of its own; the server is a stub whose answer this
   file decides, which is the only way to prove the two states on one machine. */
function load(answer, opts) {
  const live = !opts || opts.live !== false;
  const asked = [];
  const sandbox = {
    console,
    URL,
    Date,
    Math,
    JSON,
    setTimeout,
    clearTimeout,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    navigator: { language: 'en' },
    document: { createElement: (tag) => el(tag), addEventListener: () => {}, querySelector: () => null },
    HYT_SERVER: {
      live: () => live,
      on: () => live,
      request(method, url) { asked.push(method + ' ' + url); return Promise.resolve(answer); }
    }
  };
  sandbox.window = sandbox;
  sandbox.HYT_SERVER = sandbox.HYT_SERVER;
  vm.createContext(sandbox);
  vm.runInContext(SRC, sandbox, { filename: 'messages.js' });
  return { api: sandbox.HYT_MESSAGES, asked };
}

test('a message with a link is drawn with a card, and one without a link is drawn with none', () => {
  const { api } = load({ card: null });
  const html = api.cardHtml('here is the roadmap https://huntyourtrack.com/roadmap?utm_source=share');
  assert.match(html, /class="hyt-msg-card"/);
  assert.match(html, /huntyourtrack\.com/);
  assert.match(html, /\/roadmap/, 'the path is what the reader sees while the page is unread');
  assert.equal(api.cardHtml('no link here at all'), '');
});

test('the drawn card drops the parameters a share button adds and keeps everything else', () => {
  const { api } = load({ card: null });
  const u = api.readableUrl('https://huntyourtrack.com/roadmap?id=42&utm_source=x&utm_medium=y&gclid=abc&fbclid=z&si=q');
  assert.equal(u.searchParams.get('id'), '42');
  for (const gone of ['utm_source', 'utm_medium', 'gclid', 'fbclid', 'si']) {
    assert.equal(u.searchParams.has(gone), false, gone + ' is not part of where the link goes');
  }
  const plain = api.readableUrl('https://huntyourtrack.com/roadmap?id=42');
  assert.equal(plain.search, '?id=42', 'an address with nothing to drop is left alone');
  assert.equal(api.readableUrl('not a url'), null);
});

test('the answer fills the same element in, so both states are one box', async () => {
  const { api, asked } = load({
    card: { site: 'huntyourtrack.com', title: 'Your track, in order', description: 'The roadmap, step by step.', image: 'https://huntyourtrack.com/og.png' }
  });
  const card = cardStub('https://huntyourtrack.com/roadmap');
  const host = { querySelectorAll: () => [card] };

  api.upgradePreviews(host);
  assert.deepEqual(asked, ['GET /link-preview?url=' + encodeURIComponent('https://huntyourtrack.com/roadmap')]);
  assert.equal(card.getAttribute('data-card-state'), 'asked', 'the card says it is waiting without changing shape');

  await new Promise((r) => setImmediate(r));

  assert.equal(card.getAttribute('data-card-state'), 'preview');
  assert.equal(card.getAttribute('data-card'), 'https://huntyourtrack.com/roadmap', 'the link the reader follows is unchanged');
  assert.equal(card.querySelector('[data-card-site]').textContent, 'huntyourtrack.com');
  assert.equal(card.querySelector('[data-card-title]').textContent, 'Your track, in order');
  const desc = card.querySelector('.hyt-msg-card-desc');
  assert.ok(desc, 'the page description is in the same card');
  assert.equal(desc.textContent, 'The roadmap, step by step.');
  assert.equal(host.querySelectorAll()[0], card, 'no new card is created for the second state');
});

test('the image takes no size from the page, and a broken one leaves a finished card', async () => {
  const { api } = load({
    card: { site: 'huntyourtrack.com', title: 'Your track', description: '', image: 'https://huntyourtrack.com/og.png' }
  });
  const card = cardStub('https://huntyourtrack.com/roadmap');
  api.upgradePreviews({ querySelectorAll: () => [card] });
  await new Promise((r) => setImmediate(r));

  const media = card.querySelector('.hyt-msg-card-media');
  const img = media.querySelector('img');
  assert.ok(img, 'the page image is in the band');
  assert.equal(img.getAttribute('width'), null, 'the page cannot set the box width');
  assert.equal(img.getAttribute('height'), null, 'the page cannot set the box height');
  assert.equal(img.width, undefined);
  assert.equal(img.referrerPolicy, 'no-referrer', 'the linked site is not told who is reading the thread');

  img.onerror();
  assert.equal(media.querySelector('img'), null, 'an image that fails takes itself out');
  assert.ok(media.querySelector('.hyt-msg-card-mark'), 'the site letter is still in a band that is still there');
  assert.equal(card.getAttribute('data-card-state'), 'preview', 'and the card is still a card');
});

test('a page with nothing to say, or a read that fails, leaves the card as it was drawn', async () => {
  const nothing = load({ card: null });
  const drawn = cardStub('https://huntyourtrack.com/roadmap');
  nothing.api.upgradePreviews({ querySelectorAll: () => [drawn] });
  await new Promise((r) => setImmediate(r));
  assert.equal(drawn.getAttribute('data-card-state'), 'plain');
  assert.equal(drawn.querySelector('.hyt-msg-card-desc'), null);
  assert.equal(drawn.querySelector('.hyt-msg-card-media').querySelector('img'), null);

  const { api } = load(Promise.reject(new Error('offline')));
  const failed = cardStub('https://huntyourtrack.com/roadmap');
  api.upgradePreviews({ querySelectorAll: () => [failed] });
  await new Promise((r) => setImmediate(r));
  assert.equal(failed.getAttribute('data-card-state'), 'plain', 'a read that fails says nothing');
  assert.equal(failed.querySelector('.hyt-msg-card-desc'), null);
});

test('a page with no server is not asked, and the drawn card stands', () => {
  const { api, asked } = load({ card: null }, { live: false });
  const card = cardStub('https://huntyourtrack.com/roadmap');
  api.upgradePreviews({ querySelectorAll: () => [card] });
  assert.deepEqual(asked, [], 'a page with no server behind it is not asked');
  assert.equal(card.getAttribute('data-card-state'), 'plain');
});

test('the message carries its card in the same turn, before any read', () => {
  /* The wiring, in the source: the bubble draws the card with the words, and the panel asks the
     server after the thread is on screen - not before it. */
  assert.match(SRC, /\+ '<div class="hyt-msg-bubble-text">' \+ linkify\(m\.text\) \+ '<\/div>'\s*\+\s*cardHtml\(m\.text\)/);
  const draw = SRC.indexOf('host.innerHTML = \'<div class="hyt-chat');
  const ask = SRC.indexOf('upgradePreviews(host)', draw);
  assert.ok(draw > 0 && ask > draw, 'the card is asked for after the panel is drawn');
  /* One box: the states differ by an attribute, never by a class. */
  assert.equal(/hyt-msg-card--/.test(CSS), false);
  assert.match(CSS, /\.hyt-msg-card-media \{[^}]*aspect-ratio: 16 \/ 9/);
});
