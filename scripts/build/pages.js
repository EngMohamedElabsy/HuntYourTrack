#!/usr/bin/env node
'use strict';
/*
 * One parent for the pages.
 *
 * A page used to carry its own copy of everything the site shares: the doctype, the theme boot, the
 * meta and Open Graph block, the favicon line, the five stylesheets and the two scripts that have to
 * be first, the public bar, and the dock pair at the end. Deleting one nav row meant editing nine
 * files (commit c95ef73). This expands each page from a layout instead:
 *
 *   layouts/page.html        the page's shape: head, bar, tail, and the regions a page writes
 *   layouts/bar.html         the public bar, once
 *   layouts/assets.json      the stylesheet and script order, once
 *   layouts/pages.json       the pages this generator owns, and where each one's config lives
 *   layouts/config/<x>.json  what only that page knows: title, description, its own assets
 *
 * A converted page keeps two hand-written regions:
 *
 *   <!-- @@head --> ... <!-- /@@head -->   what only this page needs in the head (an inline style)
 *   <!-- @@top  --> ... <!-- /@@top  -->   what only this page needs before the bar
 *   <!-- @@body --> ... <!-- /@@body -->   the page's own markup, untouched
 *
 * Everything outside those regions is written by this script, so editing it by hand is lost on the
 * next run. That is the trade the owner asked for: one place to change a shared thing, and pages
 * that are output. The config lives outside the page because the page is what a visitor downloads,
 * and a block of JSON explaining the page to a build tool is not something to serve to a reader.
 *
 *   node scripts/build/pages.js            rewrite every page in the manifest
 *   node scripts/build/pages.js --check    exit 1 when a page and the layout disagree
 *   node scripts/build/pages.js --list     print what each page takes from the layout
 *
 * The --check is the guard. It is the same contract as scripts/ci/inline-404-styles.js --check and
 * npm run shards:check: the generated file cannot quietly drift from the thing that generates it.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const FRONTEND = path.join(ROOT, 'frontend');
const LAYOUTS = path.join(ROOT, 'layouts');

const read = (p) => fs.readFileSync(p, 'utf8');
const readJson = (p) => JSON.parse(read(p));

const REGIONS = ['head', 'top', 'body'];

function fail(message) {
  console.error(`[pages] ${message}`);
  process.exit(1);
}

function region(src, name, rel) {
  const open = `<!-- @@${name} -->`;
  const close = `<!-- /@@${name} -->`;
  const i = src.indexOf(open);
  const j = src.indexOf(close);
  if (i < 0 || j < 0 || j < i) fail(`${rel}: the ${name} region is missing`);
  // trailing spaces in a region are invisible in the page and noise in every diff
  return src.slice(i + open.length, j).replace(/^\n/, '')
    .split('\n').map((line) => line.replace(/[ \t]+$/, '')).join('\n');
}

const escapeAttr = (s) => String(s)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

function depthPrefix(rel) {
  return '../'.repeat(rel.split('/').length - 1);
}

/* The order two files in the same layer load in is decided here, by the order layouts/assets.json
 * lists them, and not by the order a page's config happens to name them.
 *
 * It used to be the config's order that broke the tie, which quietly defeated the whole point of
 * this file: courses named popover-menu before filter-rail and jobs named filter-rail before
 * popover-menu, so the same two sheets loaded in opposite orders on two pages and the same
 * control could be painted two ways. A page still says which files it needs; this decides what
 * order they arrive in, for every page at once. */
function layerOrder(files, layers, rel) {
  const canonical = new Map(Object.keys(layers).map((file, i) => [file, i]));
  const known = files.map((file, index) => {
    const layer = layers[file];
    if (layer === undefined) {
      fail(`${rel}: ${file} has no layer in layouts/assets.json, so its order would be a guess`);
    }
    if (!canonical.has(file)) {
      fail(`${rel}: ${file} has no place in layouts/assets.json's list, so its order would be a guess`);
    }
    return { file, layer, canonical: canonical.get(file), index };
  });
  return known
    .sort((a, b) => (a.layer - b.layer) || (a.canonical - b.canonical) || (a.index - b.index))
    .map((entry) => entry.file);
}

function resolveFiles(config, key, base, without, layers, rel) {
  const files = [];
  for (const file of base) if (!without.has(file)) files.push(file);
  for (const file of config[key] || []) files.push(file);
  const seen = new Set();
  for (const file of files) {
    if (seen.has(file)) fail(`${rel}: ${file} is listed twice`);
    seen.add(file);
    if (!fs.existsSync(path.join(FRONTEND, file))) fail(`${rel}: ${file} does not exist`);
  }
  return layerOrder(files, layers, rel);
}

function render(rel, src, config, ctx) {
  const { layout, bar, assets, configPath, layouts } = ctx;
  const LAYOUTS = { page: 'page.html', 'page-standalone': 'page-standalone.html' };
  if (!LAYOUTS[config.layout]) fail(`${configPath}: layout "${config.layout}" is not one of ${Object.keys(LAYOUTS).join(', ')}`);
  for (const key of ['title', 'description']) {
    if (!config[key]) fail(`${configPath}: needs a ${key}`);
  }

  const root = depthPrefix(rel);
  const without = new Set(config.without || []);
  const css = resolveFiles(config, 'css', assets.cssBase, without, assets.cssLayers, rel);
  const headJs = [];
  for (const file of assets.jsPrepaint) if (!without.has(file)) headJs.push(file);
  for (const file of config.headJs || []) headJs.push(file);

  /* The sheets the boot loader must not wait behind go out before the prepaint scripts; the rest
   * follow them. A page that used to run its loader before any of the page stylesheets keeps that
   * order, because the loader paints the first frame and a loader that arrives after four
   * stylesheets is a flash of the unstyled page. */
  /* A page may load a few of its own sheets AFTER its own <style> block, because that is the order
     its cascade was written in: student, employer and admin each put their page styles between the
     shared sheets and the last few, and emitting every sheet before the page's block re-ordered the
     cascade - same rules, different winner, 19px of layout on student at 1280. The config names the
     sheets that belong after the block, and the layout has one slot for them. Empty by default, so
     a page that does not need it emits nothing at all and no other page's output moves. */
  const afterOwn = config.sheetsAfterOwnStyle || [];
  for (const file of afterOwn) {
    if (!css.includes(file)) {
      fail(`${configPath}: sheetsAfterOwnStyle names ${file}, which is not in this page's css list`);
    }
  }
  const cssBefore = css.filter((file) => !afterOwn.includes(file));
  const cssAfter = css.filter((file) => afterOwn.includes(file));

  const prepaint = new Set(assets.cssPrepaint || []);
  const cssPrepaint = cssBefore.filter((file) => prepaint.has(file));
  const cssRest = cssBefore.filter((file) => !prepaint.has(file));
  const link = (file) => `    <link rel="stylesheet" href="${root}${file}">`;
  const cssPrepaintLinks = cssPrepaint.map(link).join('\n');
  const cssLinks = cssRest.map(link).join('\n');
  const cssAfterOwnStyle = cssAfter.map(link).join('\n');
  /* A head script can carry attributes, because for some of them the attributes are the whole
     point: js/guard.js is told which roles may see the page (data-allowed-roles) and what to call
     the surface if it sends someone away. Emitted as a plain <script src> it still loads and still
     runs - and checks nothing, because every value it needs is missing. A page names it as
     { file, attrs } instead of a string; a plain string is emitted exactly as before. */
  const headScripts = headJs.map((entry) => {
    const file = typeof entry === 'string' ? entry : entry.file;
    const attrs = typeof entry === 'string' ? '' : (entry.attrs ? ' ' + entry.attrs : '');
    return `    <script src="${root}${file}"${attrs}></script>`;
  }).join('\n');

  /* A standalone page links nothing and loads nothing statically, because it is served at an
     address nobody knows in advance: every relative request would resolve against a folder that may
     not exist. Its rules are compiled into it instead, by the generator that owns that compilation
     (scripts/ci/inline-404-styles.js), and this reads the compiled file and puts it where the page
     had it. The config names the file, so the block has one home and one owner, and the compiler's
     --check is what keeps it level with the stylesheets it is cut from. */
  let inlineStyles = '';
  if (config.layout === 'page-standalone') {
    if (!config.inlineStyles || !config.inlineStyles.file) {
      fail(`${configPath}: a standalone page needs inlineStyles.file (the compiled file to put in the page)`);
    }
    const file = path.join(ROOT, config.inlineStyles.file);
    if (!fs.existsSync(file)) {
      fail(`${configPath}: ${config.inlineStyles.file} does not exist; run node scripts/ci/inline-404-styles.js`);
    }
    inlineStyles = '    <style data-404-inline>\n' + fs.readFileSync(file, 'utf8').trim() + '\n    </style>';
  }

  /* The document's own language. Every page is English because the chrome is, and that is the
     default - but the default is now a default rather than a literal, so a page that is wholly one
     language can say so in one place instead of needing the layout edited. The dir follows from the
     same decision: an Arabic page is rtl, and a page that says nothing stays ltr. */
  const lang = config.lang || 'en';
  const dir = config.dir || 'ltr';

  const bodyAttrs = config.bodyAttrs ? ` ${config.bodyAttrs}` : '';
  /* The page's own attributes on <html>, the same way bodyAttrs works. It exists because the
     workspace pages carry data-role="student|employer|admin" there, and css/system.css reads it:
     html[data-role="student"] sets --role-accent, which dash-shapes.css paints with. A conversion
     that dropped it would keep every box where it was and change the page's accent colour - the
     one difference neither the structure comparison nor the boxes can see. A page that needs
     nothing declares nothing. */
  const htmlAttrs = config.htmlAttrs ? ` ${config.htmlAttrs}` : '';
  /* The bar is frontend/js/site-bar.js mounted from layouts/bar.html, so this file passes it the two
     things only the page knows: how deep it sits, and which destination is the open one. The
     destinations themselves are the module's - layouts/nav.json used to hold a second copy. */
  const barMarkup = config.bar === false ? '' : bar
    .replace(/\{\{root\}\}/g, root)
    .replace(/\{\{barPrefix\}\}/g, root === '' ? 'pages/' : '')
    .replace(/\{\{barActive\}\}/g, config.active || path.basename(rel, '.html'))
    /* A page may need one option the rest do not - provider.html and details.html drive the bar's
       search field from their own scripts. It is declared here as the literal fragment that goes
       into the mount call, and it is kept short and plain: this is a mount option, not a place to
       write code. */
    .replace(/\{\{barOptions\}\}/g, config.barOptions ? ', ' + String(config.barOptions) : '');

  /* `without` means the same thing in all three places a page can inherit from: a page that has no
   * bar has no use for the script that draws one, and saying so in the config is better than
   * inheriting it and hoping nobody notices the load. */
  const tailFiles = [];
  if (config.dock !== false) tailFiles.push(...assets.jsDockTail.filter((file) => !without.has(file)));
  if (config.tail !== false) tailFiles.push(...assets.jsTail.filter((file) => !without.has(file)));
  let tail = '';
  if (tailFiles.length) {
    if (config.dock !== false) {
      tail += '    <!-- One dock on every page: the list, then the renderer. Both stand down on a page\n' +
        '         that draws its own bar, and the renderer keeps the public five when the session is unknown. -->\n';
    }
    tail += tailFiles.map((file) => `    <script src="${root}${file}"></script>`).join('\n');
  }

  const fill = (text) => text
    .replace(/\{\{root\}\}/g, root)
    .replace(/\{\{title\}\}/g, escapeAttr(config.title))
    .replace(/\{\{description\}\}/g, escapeAttr(config.description))
    /* A page that never had a share card does not get one by being converted. The five tags are
     * fixed text about the site, and a page whose subject the layout cannot see - person.html
     * renders a person from an id in the query string - would end up with a card claiming to
     * describe someone and actually describing HuntYourTrack. `socialMetas: false` omits them;
     * everything else keeps the block it has always had. */
    .replace(/\{\{socialMetas\}\}/g, config.socialMetas === false ? '' : [
        '    <meta property="og:type" content="website">',
        '    <meta property="og:site_name" content="HuntYourTrack">',
        '    <meta property="og:title" content="' + escapeAttr(config.title) + '">',
        '    <meta property="og:description" content="' + escapeAttr(config.description) + '">',
        '    <meta property="og:image" content="https://engmohamedelabsy.github.io/HuntYourTrack/assets/img/og-preview.png">',
        '    <meta name="twitter:card" content="summary_large_image">',
        '    <meta name="twitter:title" content="' + escapeAttr(config.title) + '">',
        '    <meta name="twitter:description" content="' + escapeAttr(config.description) + '">',
        '    <meta name="twitter:image" content="https://engmohamedelabsy.github.io/HuntYourTrack/assets/img/og-preview.png">'
    ].join('\n'))
    .replace(/\{\{cssPrepaintLinks\}\}/g, cssPrepaintLinks)
    .replace(/\{\{cssLinks\}\}/g, cssLinks)
    /* The slot and its own newline go together: an empty slot leaves no blank line behind, so a
       page that does not use it is byte-identical to what it was before this existed. */
    .replace('{{cssAfterOwnStyle}}\n', cssAfterOwnStyle ? cssAfterOwnStyle + '\n' : '')
    .replace(/\{\{headScripts\}\}/g, headScripts)
    .replace(/\{\{htmlAttrs\}\}/g, htmlAttrs)
    .replace(/\{\{inlineStyles\}\}/g, inlineStyles)
    .replace(/\{\{lang\}\}/g, escapeAttr(lang))
    .replace(/\{\{dir\}\}/g, escapeAttr(dir))
    .replace(/\{\{bodyAttrs\}\}/g, bodyAttrs)
    .replace(/\{\{bar\}\}/g, barMarkup)
    .replace(/\{\{tail\}\}/g, tail);

  let out = fill(layout);
  for (const name of REGIONS) {
    const inner = region(src, name, rel);
    const body = inner.trim() === '' ? '' : inner;
    out = out.replace(`<!-- @@${name} -->\n<!-- /@@${name} -->`, `<!-- @@${name} -->\n${body}<!-- /@@${name} -->`);
  }
  out = out.replace(/\n\n\n+/g, '\n\n').replace(/\n+$/, '\n');

  const banner = `<!-- Generated by scripts/build/pages.js from layouts/ and ${configPath}.\n` +
    `     Edit those, or the marked regions below, then run npm run pages:build. -->\n`;
  return banner + out;
}

function main() {
  const check = process.argv.includes('--check');
  const list = process.argv.includes('--list');

  const layouts = {
    'page': read(path.join(LAYOUTS, 'page.html')),
    'page-standalone': read(path.join(LAYOUTS, 'page-standalone.html')),
  };
  const bar = read(path.join(LAYOUTS, 'bar.html'));
  const assets = readJson(path.join(LAYOUTS, 'assets.json'));
  const manifest = readJson(path.join(LAYOUTS, 'pages.json'));
  const entries = manifest.pages || [];
  if (!entries.length) fail('layouts/pages.json lists no pages');

  const owned = new Set(entries.map((entry) => entry.page));
  const walk = (dir) => {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(p));
      else if (entry.name.endsWith('.html')) out.push(p);
    }
    return out;
  };
  const stray = walk(FRONTEND)
    .map((p) => path.relative(FRONTEND, p).split(path.sep).join('/'))
    .filter((rel) => !rel.startsWith('layouts/'))
    .filter((rel) => !owned.has(rel) && read(path.join(FRONTEND, rel)).includes('<!-- @@body -->'));
  if (stray.length) fail(`${stray.join(', ')} carry page regions but are not listed in layouts/pages.json`);

  const stale = [];
  for (const entry of entries) {
    const rel = entry.page;
    const file = path.join(FRONTEND, rel);
    if (!fs.existsSync(file)) fail(`${rel} is in the manifest and does not exist`);
    const configPath = entry.config;
    const configFile = path.join(ROOT, configPath);
    if (!fs.existsSync(configFile)) fail(`${rel}: ${configPath} does not exist`);
    const config = readJson(configFile);
    const src = read(file);
    const next = render(rel, src, config, { layout: layouts[config.layout], layouts, bar, assets, configPath });
    if (list) {
      const css = resolveFiles(config, 'css', assets.cssBase, new Set(config.without || []), assets.cssLayers, rel);
      console.log(`${rel}: ${css.length} stylesheets, ${(config.headJs || []).length} page head scripts, ` +
        `bar ${config.bar === false ? 'no' : 'yes'}, dock ${config.dock === false ? 'no' : 'yes'}, ` +
        `config ${configPath}`);
    }
    if (next !== src) {
      stale.push(rel);
      if (!check) fs.writeFileSync(file, next);
    }
  }

  if (check) {
    if (stale.length) {
      console.error(`[pages] out of date with the layout: ${stale.join(', ')}`);
      console.error('[pages] run npm run pages:build');
      process.exit(1);
    }
    console.log(`[pages] ${entries.length} page(s) match the layout`);
    return;
  }
  console.log(stale.length
    ? `[pages] wrote ${stale.join(', ')}`
    : `[pages] ${entries.length} page(s) already match the layout`);
}

main();
