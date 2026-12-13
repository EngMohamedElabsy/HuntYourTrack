/* The account cluster's order is a rule about the product, and it is declared in a stylesheet.
 *
 * That makes it fragile in a specific way: a page that does not load the stylesheet keeps an older
 * order and nothing goes red. index.html was exactly that. The four order rules sat in
 * workspace-dock.css, which index.html does not link, so the home page drew theme-then-bookmark
 * while every other page drew bookmark-then-theme - and the suite over the changed files was green,
 * because it named the files that changed and index.html was not one of them.
 *
 * The rule being protected: every page that draws the bar (js/shared-shell.js draws it) loads a
 * stylesheet that declares the four slots, in this order -
 *
 *   the pinned marks (and the public bar's Saved link, the same destination)  order: 1
 *   the theme switch                                                          order: 2
 *   the bell                                                                  order: 3
 *   the account chip                                                          order: 4
 *
 * What this fails on: a page that draws the bar without all four rules in the stylesheets it
 * loads; a rule that moves into a page-scoped stylesheet (the index.html bug); the values drifting
 * apart between the files that declare them; and a run that finds no pages at all, so it cannot
 * pass by finding nothing to check.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const FRONTEND = path.join(ROOT, 'frontend');

function htmlFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'data' || entry.name === 'assets') continue;
      out.push(...htmlFiles(path.join(dir, entry.name)));
    } else if (entry.name.endsWith('.html')) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

function stylesheetsOf(file) {
  const html = fs.readFileSync(file, 'utf8');
  const hrefs = [...html.matchAll(/<link[^>]+rel=["']stylesheet["'][^>]*href=["']([^"']+)["']/gi)].map((m) => m[1]);
  const css = hrefs.map((href) => {
    const resolved = path.resolve(path.dirname(file), href.split('?')[0]);
    return fs.existsSync(resolved) ? fs.readFileSync(resolved, 'utf8') : '';
  }).join('\n');
  return css;
}

function declares(css, selector, order) {
  const re = new RegExp(selector + '\\s*(?:,[^{]*)?\\{[^}]*order:\\s*' + order + '\\b');
  return re.test(css);
}

const SLOTS = [
  ['#hyt-bar-pins', 1, 'the pinned marks sit first'],
  ['a\\[aria-label="Saved Favorites"\\]', 1, "the public bar's Saved link shares the pinned slot"],
  ['#hyt-theme-btn', 2, 'the theme switch comes second'],
  ['.hyt-notif-wrap', 3, 'the bell comes third'],
  ['.hyt-ws-avatar-chip', 4, 'the account chip comes last']
];

test('every page that draws the bar declares the same order, in a stylesheet it loads', () => {
  const pages = htmlFiles(FRONTEND).filter((file) => /js\/shared-shell\.js/.test(fs.readFileSync(file, 'utf8')));
  /* Four pages draw the shared shell bar: index, student, employer, admin. The public catalogue
     pages build their own bar markup and are covered by the third test through topbar.css, which
     they load. */
  assert.ok(pages.length >= 4, 'expected the bar on at least four pages, found ' + pages.length);
  const failures = [];
  for (const page of pages) {
    const css = stylesheetsOf(page);
    const html = fs.readFileSync(page, 'utf8');
    for (const [selector, order, why] of SLOTS) {
      /* The Saved-link slot only exists on a bar that draws that link. admin.html has no Saved
         destination, so the rule is not required there. */
      if (selector.indexOf('Saved Favorites') >= 0 && !/aria-label="Saved Favorites"/.test(html)) continue;
      if (!declares(css, selector, order)) {
        failures.push(path.relative(ROOT, page) + ': ' + selector + ' is not order ' + order + ' in any stylesheet it loads (' + why + ')');
      }
    }
  }
  assert.deepStrictEqual(failures, [], 'pages that draw the bar without the order rule:\n' + failures.join('\n'));
});

test('index.html is one of the pages checked, because it was the one that slipped', () => {
  const index = path.join(FRONTEND, 'index.html');
  assert.ok(/js\/shared-shell\.js/.test(fs.readFileSync(index, 'utf8')), 'index.html must still draw the shared bar');
  const css = stylesheetsOf(index);
  for (const [selector, order] of SLOTS) {
    assert.ok(declares(css, selector, order), 'index.html loads no stylesheet with ' + selector + ' at order ' + order);
  }
});

test('topbar.css declares the order, so the public pages inherit it too', () => {
  /* topbar.css is the one stylesheet every page that draws this bar loads: the four shared-shell
     pages and the catalogue pages, which build their own bar markup. The rule lives here rather
     than in workspace-dock.css because index.html does not load that file - which is the bug this
     test exists for. */
  const css = fs.readFileSync(path.join(FRONTEND, 'css', 'topbar.css'), 'utf8');
  for (const [selector, order, why] of SLOTS) {
    assert.ok(declares(css, selector, order), 'topbar.css must declare ' + selector + ' at order ' + order + ' (' + why + ')');
  }
});
