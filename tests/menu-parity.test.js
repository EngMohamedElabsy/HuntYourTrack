#!/usr/bin/env node
/* The account menu is drawn by two components, and they have to say the same thing.

   Content pages draw js/topbar-account.js; the workspace pages and the landing page draw
   js/shared-shell.js. Two implementations of one menu is the fault behind a bell that pinned on one
   surface and moved nothing on the other: the row existed in both, and the bar it wrote to was drawn
   by the other component. This test holds their row lists together, so the next row added to one of
   them cannot quietly skip the other.

   What it compares is the list of row keys each component declares, in order - the data-menu-key a
   row carries, not its markup. Renaming a class, re-wording a label or changing a destination does
   not fail it; a row that exists on one side and not the other, or the same rows in a different
   order, does.

   Two differences are declared rather than forbidden, and each says why:

   - A provider seat gets a shorter content menu - Notifications, My page, Sign out. provider.html is
     that account's whole surface, so a Saved items row would open a dashboard a provider is refused
     at and a Settings row would open a section the page does not carry.

   - shared-shell.js draws one menu for every role it serves, and it serves no provider seat: no page
     mounts it for a provider. If a provider surface ever uses the shell, the declaration below has to
     change in the same commit as the code, which is exactly the conversation this file exists to
     force.
*/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const ROW_CALL = /(?:buttonRow|linkRow)\('([a-z-]+)'/g;
const SHELL_KEY = /data-menu-key="([a-z-]+)"/g;

function keysFrom(text, re) {
  return [...String(text).matchAll(re)].map((m) => m[1]);
}

/* The rows js/topbar-account.js draws for a role: the function that builds the menu, split at its
   provider branch, because that branch is a different list rather than a different label. */
function contentMenu() {
  const src = read('frontend/js/topbar-account.js');
  const start = src.indexOf('function menuHtml(');
  const end = src.indexOf('function isDemoAccount(');
  assert.ok(start > 0 && end > start, 'topbar-account.js no longer declares menuHtml where this test reads it');
  const body = src.slice(start, end);
  const providerAt = body.indexOf("if (role === 'provider')");
  assert.ok(providerAt > 0, 'topbar-account.js no longer declares a provider branch in menuHtml');
  const branchEnd = body.indexOf('\n        }', providerAt);
  assert.ok(branchEnd > providerAt, 'the provider branch in menuHtml has no end this test can read');
  return {
    provider: keysFrom(body.slice(providerAt, branchEnd), ROW_CALL),
    standard: keysFrom(body.slice(branchEnd), ROW_CALL),
  };
}

/* The rows js/shared-shell.js draws. It declares one menu for every role it serves. */
function shellMenu() {
  const src = read('frontend/js/shared-shell.js');
  const start = src.indexOf('<div class="hyt-account-menu"');
  assert.ok(start > 0, 'shared-shell.js no longer declares an account menu');
  const end = src.indexOf('<div class="hyt-account-menu"', start + 1);
  const body = end > start ? src.slice(start, end) : src.slice(start);
  return keysFrom(body, SHELL_KEY);
}

const STANDARD = ['bell', 'dashboard', 'saved', 'settings', 'logout'];
const PROVIDER = ['bell', 'dashboard', 'logout'];

/* A difference that is meant, with the reason it is meant. Anything not listed here must match. */
const DECLARED = {
  provider: {
    content: PROVIDER,
    shell: null,
    reason: 'provider.html is the whole surface for that seat: Saved items would open a dashboard a '
      + 'provider is refused at, and Settings a section the page does not carry. shared-shell.js '
      + 'mounts no provider seat, so it draws no provider menu to compare against.',
  },
};

test('the content bar declares the menu this test holds it to', () => {
  const content = contentMenu();
  assert.deepStrictEqual(content.standard, STANDARD,
    'js/topbar-account.js draws [' + content.standard.join(', ') + '] for a standard seat');
  assert.deepStrictEqual(content.provider, PROVIDER,
    'js/topbar-account.js draws [' + content.provider.join(', ') + '] for a provider seat');
});

test('the workspace shell declares the same rows, in the same order', () => {
  const content = contentMenu();
  const shell = shellMenu();
  assert.ok(shell.length >= 2 && shell[0] === 'bell' && shell[shell.length - 1] === 'logout',
    'the row list read out of js/shared-shell.js does not look like a menu: [' + shell.join(', ') + ']');
  assert.deepStrictEqual(shell, content.standard,
    'the two account menus have drifted apart.\n'
    + '  js/topbar-account.js draws: [' + content.standard.join(', ') + ']\n'
    + '  js/shared-shell.js draws:   [' + shell.join(', ') + ']\n'
    + '  A row added to one and not the other is a control that exists on one surface only. Add it '
    + 'to both, or declare the difference in DECLARED with its reason.');
});

test('every declared difference is the difference the code draws', () => {
  const content = contentMenu();
  const shell = shellMenu();
  const roles = { standard: content.standard, provider: content.provider };
  for (const [role, declared] of Object.entries(DECLARED)) {
    const drawn = roles[role];
    assert.ok(drawn, 'DECLARED names a role this test does not read: ' + role);
    assert.deepStrictEqual(drawn, declared.content,
      'the declared content menu for ' + role + ' is [' + declared.content.join(', ')
      + '] and the component draws [' + drawn.join(', ') + ']');
    if (declared.shell === null) {
      // the shell draws one menu for every role it serves; a provider variant would make this false
      assert.deepStrictEqual(shell, content.standard,
        'a provider variant appeared in js/shared-shell.js: the declaration says it has none');
    } else {
      assert.deepStrictEqual(shell, declared.shell, 'the shell menu for ' + role + ' no longer matches');
    }
    assert.ok(declared.reason && declared.reason.length > 40, 'the declared difference for ' + role + ' has no reason');
  }
  // and the declaration must be exhaustive: every row the shell draws is a row the content bar draws
  for (const key of shell) {
    assert.ok(content.standard.includes(key),
      'js/shared-shell.js draws a row the content bar does not: ' + key);
  }
});
