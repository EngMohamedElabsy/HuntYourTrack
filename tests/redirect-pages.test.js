/* A redirect page has no body worth comparing, so scripts/ci/render-proof.js cannot prove it: the
 * comparison of stylesheets, scripts, metas and boxes is a comparison of a document that is gone
 * before it paints. That is not a reason to leave the page unchecked, and it is not a reason to
 * check it by eye either - a page checked by eye is a page someone later folds into the batch and
 * breaks.
 *
 * The rule for a page whose job is to send you elsewhere, written down here so it applies to the
 * next one instead of being reinvented:
 *   1. It has the title its layout config gives it.
 *   2. It sends you to one place and says so twice - a meta refresh and a script - and the two
 *      targets agree, because a browser with scripting off takes the first and one with it on
 *      takes the second.
 *   3. That target is a page that exists.
 *   4. It loads nothing it does not declare: the stylesheets and scripts it references are exactly
 *      the ones listed below, no more and no fewer.
 *   5. It draws no bar. A page that leaves immediately has nothing to navigate, and a bar on it
 *      would be a second copy of a control nobody can press.
 *
 * Everything else about the page - the order of the head, the theme script, the icon - belongs to
 * the layout and is held by `node scripts/build/pages.js --check`.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const FRONTEND = path.join(ROOT, 'frontend');

const PAGES = [
  {
    file: 'pages/explore.html',
    config: 'layouts/config/explore.json',
    title: 'HuntYourTrack · Redirecting to Courses',
    target: 'courses.html',
    loads: [
      'css/system.css',
      'css/dock.css',
      'css/boot-loader.css',
      'css/fonts.css',
      'css/style.css',
      'css/motion.css',
      'js/boot-loader.js',
      'js/appearance-boot.js',
      'js/api-config.js',
      'js/local-api.js',
      'js/api-data.js',
      'js/labels.js',
      'js/mobile-nav.js',
      'js/dock-model.js',
      'js/dock.js',
      'js/count-up.js',
    ],
  },
];

const read = (rel) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');
const relative = (url) => url.replace(/^\.\.\//, '');

for (const page of PAGES) {
  test(`${page.file} redirects to ${page.target} and loads only what it declares`, () => {
    const html = read(page.file);

    const titles = html.match(/<title>([^<]*)<\/title>/g) || [];
    assert.strictEqual(titles.length, 1, 'a page has one title');
    assert.strictEqual(titles[0], `<title>${page.title}</title>`);

    const refreshes = [...html.matchAll(/<meta http-equiv="refresh" content="([^"]*)">/g)].map((m) => m[1]);
    assert.deepStrictEqual(refreshes, [`0;url=${page.target}`], 'exactly one meta refresh, straight to the target');

    const scripted = html.match(/var target = '([^']+)'/);
    assert.ok(scripted, 'the page sends you on from a script as well as from the refresh');
    assert.strictEqual(scripted[1], page.target, 'the script and the meta refresh agree');

    assert.ok(fs.existsSync(path.join(FRONTEND, 'pages', page.target)), `${page.target} exists`);

    const sheets = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => relative(m[1]));
    const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => relative(m[1]));
    assert.deepStrictEqual(sheets.slice().sort(), page.loads.filter((f) => f.endsWith('.css')).sort(), 'stylesheets');
    assert.deepStrictEqual(scripts.slice().sort(), page.loads.filter((f) => f.endsWith('.js')).sort(), 'scripts');

    const config = JSON.parse(fs.readFileSync(path.join(ROOT, page.config), 'utf8'));
    assert.strictEqual(config.bar, false, 'a redirect page draws no bar');
  });
}
