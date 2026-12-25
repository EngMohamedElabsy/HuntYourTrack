'use strict';
/*
 * One bar, one host, one mount, and a bar that marks the destination the page belongs to.
 *
 * courses, internships, jobs and providers each mounted the public bar twice: once from
 * layouts/bar.html, which every converted page inherits, and once from the page's own body, where
 * the second mount carried the option the first one could not - drivesSearch, so the page's own
 * script kept driving the search field instead of the bar's fallback. The second mount was a
 * workaround from before layouts/config/<page>.json could carry an option (barOptions). It is
 * deleted now and the option is declared in the config, so the page mounts once.
 *
 * The pixel proof cannot guard this. Render-proof.js on those pages takes over 100 seconds per
 * width, and the failure it would catch is not a pixel: a page with two mounts renders the bar
 * twice over, and a page that loses drivesSearch renders the same pixels with a search field that
 * answers to a different handler. So this is the cheap assertion.
 *
 * THE DESTINATION RULE. It is not "active equals the page's own file name". provider.html is a
 * provider's detail page, and the destination it belongs to is providers: a bar that marked nothing
 * on it would be a bar telling the reader they are nowhere. So the rule is the one the bar actually
 * needs:
 *
 *   1. the page mounts the bar once, into its one host;
 *   2. the mount asks for the destination its config declares - and the config declares the same
 *      thing, so the page and its declaration cannot drift;
 *   3. that destination is either one the bar carries (so the module marks it) or the page's own
 *      file name (a page that is no destination marks nothing, which is what details.html does: a
 *      course or internship detail belongs to neither catalogue and must not claim one);
 *   4. a destination the bar does not carry, and that is not the page itself, is a fault - that is
 *      a page naming a place the reader can never arrive at. The case at the end of this file holds
 *      that, on a synthetic config, so the rule cannot quietly widen.
 *
 * Run: node --test tests/site-bar-one-mount.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const FRONTEND = path.join(ROOT, 'frontend');
const BAR = require(path.join(FRONTEND, 'js', 'site-bar.js'));

/* The options site-bar.js reads. A page that passes anything else is passing something that does
   nothing. Kept here rather than imported, because the point is to notice when the module grows an
   option and a page starts using it: the list is then wrong in one place a person reads. */
const OPTIONS = ['prefix', 'active', 'placeholder', 'placeholderNarrow', 'placeholderNarrowAt', 'drivesSearch', 'search'];

/* The options each folded page used to pass on its second mount, as that mount read on main before
   this change. They are what the page's field behaviour is: drivesSearch keeps the page's own
   script in charge of the search box, and internships words the placeholder for itself. A fold
   that dropped one of these would still render a bar. */
const MOUNTED_ON_MAIN = {
  'pages/courses.html': { drivesSearch: true },
  /* The placeholder here is the one the page and its own config both carry. It was
     "Search internships, companies, or tracks..." when this record was taken, and the page and the
     config were changed together afterwards - which is what a deliberate change looks like, not a
     drift between two files - so the record follows the pair. The case still fails when the page and
     its config disagree, and when a page drops an option its config declares. */
  'pages/internships.html': { drivesSearch: true, placeholder: 'Search internships', placeholderNarrow: 'Search', placeholderNarrowAt: 1100 },
  'pages/jobs.html': { drivesSearch: true },
  'pages/providers.html': { drivesSearch: true },
};

function manifest() {
  const file = path.join(ROOT, 'layouts', 'pages.json');
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  return json.pages.map((entry) => ({
    page: entry.page,
    config: JSON.parse(fs.readFileSync(path.join(ROOT, entry.config), 'utf8')),
    source: fs.readFileSync(path.join(FRONTEND, entry.page), 'utf8'),
  }));
}

const HOST = /<div[^>]*\bid="hyt-sitebar"/g;
const MOUNT = /HYT_SITE_BAR\.mount\(/g;

/** The options literal of the one mount call, read as an object. */
function mountOptions(source) {
  const at = source.indexOf('HYT_SITE_BAR.mount(');
  assert.notEqual(at, -1, 'no mount call');
  const open = source.indexOf('{', source.indexOf("getElementById('hyt-sitebar')", at));
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return new Function('return ' + source.slice(open, i + 1))();
    }
  }
  throw new Error('the mount call has no closed options object');
}

/** A config's barOptions, which is the fragment the layout pastes into the mount call. */
function declaredOptions(config) {
  if (!config.barOptions) return {};
  return new Function('return {' + config.barOptions + '}')();
}

/** Every destination the module's bar offers, as a path from the site root. */
function destinations(markup) {
  const out = [];
  const re = /<a href="([^"]+)" class="nav-link"/g;
  let m;
  while ((m = re.exec(markup))) out.push(path.posix.normalize(m[1]));
  return out;
}

/**
 * The destination rule on its own, so it can be held to a case that must fail: the page's declared
 * destination has to be one the bar carries, or the page's own file name. Returns nothing when it
 * holds and a sentence when it does not.
 */
function destinationFault(active, stem, offered) {
  if (offered.includes(`pages/${active}.html`)) return null;
  if (active === stem) return null;
  return `${active} is neither a destination the bar carries nor this page (${stem}.html)`;
}

const pages = manifest().filter((entry) => entry.config.bar !== false);

test('every generated page carries one bar host and mounts the bar into it once', () => {
  for (const page of Object.keys(MOUNTED_ON_MAIN)) {
    assert.ok(pages.some((entry) => entry.page === page), `${page} is still a page the layout generates`);
  }
  for (const { page, source } of pages) {
    const hosts = (source.match(HOST) || []).length;
    const mounts = (source.match(MOUNT) || []).length;
    assert.equal(hosts, 1, `${page} carries ${hosts} #hyt-sitebar hosts; there is one bar and one host`);
    assert.equal(mounts, 1, `${page} mounts the bar ${mounts} times; a page mounts it once`);
  }
});

test('a page mounts the bar for the destination it declares, with exactly its config\'s options', () => {
  for (const { page, config, source } of pages) {
    const options = mountOptions(source);
    const stem = path.basename(page, '.html');
    assert.equal(options.prefix, '', `${page}: a page inside pages/ has no prefix to add`);
    assert.equal(options.active, config.active || stem, `${page}: the mount marks a different destination than its config declares`);
    const extra = Object.assign({}, options);
    delete extra.prefix;
    delete extra.active;
    assert.deepEqual(extra, declaredOptions(config),
      `${page}: the page mounts with options its config does not declare, or the config has drifted from the page`);
  }
});

test('the destination a page marks is one the bar carries, or the page itself', () => {
  const offered = destinations(BAR.markup('pages/', 'Search'));
  for (const { page, config, source } of pages) {
    const stem = path.basename(page, '.html');
    const active = mountOptions(source).active;
    const fault = destinationFault(active, stem, offered);
    assert.equal(fault, null, `${page}: ${fault}`);
    assert.equal(active, config.active || stem, `${page}: the mount and the config name different destinations`);
  }
});

test('the destination rule refuses a place the bar does not carry and the page is not', () => {
  const offered = destinations(BAR.markup('pages/', 'Search'));
  assert.ok(offered.length, 'the bar offers destinations');
  /* The shape of a fault: courses.html naming a destination that is neither in the bar nor the page.
     This is the case that must never pass, so it is asserted here rather than hoped for. */
  assert.match(destinationFault('splash', 'courses', offered), /neither a destination/);
  /* And the two shapes that must pass: a destination the bar carries, and a page that is none. */
  assert.equal(destinationFault('providers', 'provider', offered), null);
  assert.equal(destinationFault('details', 'details', offered), null);
});

test('every option a page passes is one the bar reads', () => {
  for (const { page, source } of pages) {
    for (const key of Object.keys(mountOptions(source))) {
      assert.ok(OPTIONS.includes(key),
        `${page} passes ${key}, which frontend/js/site-bar.js does not read; it would do nothing`);
    }
  }
});

test('the bar a page mounts is the bar, and a destination page carries its own link', () => {
  const offered = destinations(BAR.markup('pages/', 'Search'));
  for (const { page, config, source } of pages) {
    const options = mountOptions(source);
    const markup = BAR.markup(options.prefix, options.placeholder || 'Search');
    assert.equal((markup.match(/<nav\b/g) || []).length, 1, `${page}: the bar renders one nav`);
    assert.ok(markup.includes('id="main-nav"'), `${page}: the bar is the module's nav`);
    assert.equal(config.bar, true, `${page}: the config says this page carries the bar`);
    if (offered.includes(`pages/${options.active}.html`)) {
      assert.ok(markup.includes(`href="${options.prefix}${options.active}.html"`),
        `${page}: the bar offers ${options.active}.html but the mount cannot reach it`);
    }
  }
});

test('the content pages carry the landing page\'s destinations, in the same order', () => {
  const index = fs.readFileSync(path.join(FRONTEND, 'index.html'), 'utf8');
  const nav = (index.match(/<nav[^>]*class="[^"]*\blanding-nav\b[^"]*"[\s\S]*?<\/nav>/) || [''])[0];
  const landing = [];
  const re = /<a\s+href="([^"]+)"\s+class="nav-link[^"]*"/g;
  let m;
  while ((m = re.exec(nav))) landing.push(m[1]);
  assert.ok(landing.length, 'the landing page still carries its own bar');

  assert.deepEqual(destinations(BAR.markup('pages/', 'Search')), landing,
    'the bar the content pages mount and the landing page\'s own bar offer different destinations, in a different order');
});

test('the folded pages keep the field behaviour they mounted for', () => {
  for (const [page, want] of Object.entries(MOUNTED_ON_MAIN)) {
    const entry = pages.find((p) => p.page === page);
    assert.ok(entry, `${page} is still a page the layout generates`);
    const got = Object.assign({}, mountOptions(entry.source));
    delete got.prefix;
    delete got.active;
    assert.deepEqual(got, want,
      `${page} no longer mounts with the options main mounted it with; the search field on that page stops being driven by the page's own script`);
  }
});
