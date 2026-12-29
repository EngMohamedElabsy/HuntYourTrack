#!/usr/bin/env node
/* One picture for every card, and where that picture is served from.
 *
 * Tiers, in the owner's order:
 *   1  the record's own image, from the page it comes from (`thumbnail`, `imageUrl`, or the
 *      `og:image` that scripts/build/crawl-og-images.js read off the source page)
 *   2  a designed placeholder for the record's track or discipline, one SVG per track
 *   3  the provider's own logo, only when a record has neither of the above
 *   4  the neutral placeholder, when nothing else applies
 *
 * The output is frontend/data/card-images.json, keyed "<kind>:<id>", so the card asks one map
 * instead of guessing. Run with --report to print the tier counts.
 *
 * WHERE THE PICTURE IS SERVED FROM. The tree keeps no copy of a picture. A card draws the URL its
 * record's own page published, and scripts/covers/store-card-images.js keeps only what that URL
 * served: its hash, its size, and whether the masking pass changed the poster. `masked` is recorded
 * as provenance and does not change what is drawn - the owner's call of 23 December is that every
 * Coursera course shows the image from its Coursera link, printed rating and all. The client map
 * frontend/js/card-images.js is rendered from the same data, so the card and the record cannot
 * disagree about which picture a record has.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { imageBelongsToPage, loadCdnRegistry } = require('../ingestion/lib/image-source');
const { isBoardFurniture } = require('../ingestion/lib/posting-image');

const ROOT = path.resolve(__dirname, '..', '..');
const DATA = path.join(ROOT, 'frontend', 'data');
/* The track vocabulary, with the hue and the motif each one paints. The plates themselves are
   generated in the browser from the record id, so there is no SVG file per track: twenty files
   drawn once each made every card in a track look identical, which the owner called a problem.
   The palette and the motif stay here, the composition is per record. */
const TRACK_PAINT = {
  agriculture: [96, 'grid'], 'ai-deeplearning': [268, 'net'], business: [212, 'grid'],
  data: [186, 'bars'], design: [330, 'dots'], education: [142, 'bars'],
  engineering: [26, 'grid'], environment: [120, 'dots'], finance: [204, 'bars'],
  general: [222, 'grid'], health: [158, 'grid'], humanities: [46, 'dots'],
  languages: [8, 'dots'], law: [238, 'bars'], marketing: [312, 'bars'],
  media: [348, 'bars'], neutral: [216, 'dots'], science: [172, 'net'],
  'social-science': [286, 'grid'], 'software-engineering': [196, 'bars'],
};
const OUT = path.join(DATA, 'card-images.json');

/* The card refuses to paint a brand mark in a photograph slot, so the build must make the same
   call: a logo, a favicon or a system icon is not the picture of a course, it is the provider's
   mark, and a record whose only "image" is one of those belongs in the placeholder tier. */
const NOT_A_PICTURE = /assets\/logos\/|fav-?icons?|system-icons|logo|og-image|wordmark|sprite|mlhcomsocialog/i;
const isPicture = (url) => /^https?:\/\//i.test(String(url || '')) && !NOT_A_PICTURE.test(String(url));
/* A posting is the other way round: its picture IS a mark, so the course rule that refuses one
 * (NOT_A_PICTURE) would refuse every posting picture there is. What is refused here is the page
 * furniture - a favicon, a pixel, a sprite - and nothing else; whether the picture belongs to the
 * page and whether it is unique to this posting are decided beside the call. */
const POSTING_FURNITURE = /favicon|sprite|\/pixel|1x1|spacer|placeholder|facebook-preview/i;
const isPostingPicture = (url) => /^https?:\/\//i.test(String(url || '')) && !POSTING_FURNITURE.test(String(url));

/* The posting's id is a stored value, not a display format: the same rule as
   frontend/js/job-identity.js, because the card asks the map by that id. */
function jobId(job) {
  const url = String(job && job.apply_url || '').trim().split('#')[0];
  if (url) return url.slice(0, 140);
  const title = String((job && job.title) || '').trim().toLowerCase();
  const company = String((job && job.company) || '').trim().toLowerCase();
  return (title + '|' + company).slice(0, 140);
}

const read = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch (e) { return d; } };
const TRACK_ORDER = Object.keys(TRACK_PAINT);
const tracks = new Set(TRACK_ORDER);

/* A track or faculty value, mapped to the placeholder that exists for it. The catalogue's own
   vocabulary first, then a keyword pass over the text a job posting carries. */
const KEYWORDS = [
  [/ai|machine.?learning|deep.?learning|data.?science|neural/i, 'ai-deeplearning'],
  [/software|developer|engineer|program|comput|it\b|web|cloud|devops/i, 'software-engineering'],
  [/data|analytic|statistic|sql|warehouse/i, 'data'],
  [/business|management|mba|strategy|operations|project/i, 'business'],
  [/market|brand|seo|content|social.?media|advert/i, 'marketing'],
  [/financ|account|bank|invest|audit|tax/i, 'finance'],
  [/health|medical|nurs|clinic|patient|pharma/i, 'health'],
  [/design|ux|ui\b|graphic|art\b|creative/i, 'design'],
  [/law|legal|governance|policy|compliance/i, 'law'],
  [/teach|educat|school|learn|training|curricul/i, 'education'],
  [/environment|sustain|climate|energy|green|ecolog/i, 'environment'],
  [/agricult|farm|food|soil|crop/i, 'agriculture'],
  [/media|journal|film|video|photo|broadcast/i, 'media'],
  [/language|english|arabic|french|translat|linguist/i, 'languages'],
  [/humanit|histor|philosoph|literat|culture/i, 'humanities'],
  [/social|sociolog|psycholog|community|anthropolog/i, 'social-science'],
  [/science|physics|chemistry|biology|math|research/i, 'science'],
  [/construct|civil|mechanic|electric|industrial|manufactur/i, 'engineering'],
];
function trackFor(...values) {
  const text = values.filter(Boolean).join(' ').trim();
  if (!text) return 'neutral';
  for (const word of text.toLowerCase().split(/[^a-z0-9-]+/)) {
    if (tracks.has(word)) return word;
  }
  for (const [re, name] of KEYWORDS) if (re.test(text)) return name;
  return 'general';
}

const out = {};
const counts = { course: [0, 0, 0, 0], internship: [0, 0, 0, 0], job: [0, 0, 0, 0] };
/* No two cards may show the same picture: a URL is used once, by the first record that carries
   it, and every later record holding that same URL falls to its own generated plate. */
const used = new Map();
const duplicated = new Set();
let displaced = 0;
const claim = (url, id) => {
  if (used.has(url)) { duplicated.add(url); displaced += 1; return false; }
  used.set(url, id); return true;
};
const og = read('card-images-og.json', {});
/* THE RECORD OF THE PAGE READ, beside the mirror of it. `card-images-og.json` has three writers, and
   the posting half of it was last written by a script that never reads a posting page: 2,226
   postings answered by scripts/ingestion/harvest-posting-images.js, 44 of them in the map, and 81
   banners a page did publish fell to a plate. The registry is the record of that read, so a posting
   with no picture on its row is drawn from it - and an entry with no url is a page that was read and
   publishes none, which is an answer, not a gap. */
const postingReads = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'registry', 'posting-images.json'), 'utf8')).entries || {}; }
  catch (err) { return {}; }
})();
/* The verdicts from scripts/build/check-card-images.js. A URL that did not answer 200 with an
   image content type is demoted to the record's track placeholder rather than left on the card. */
const checked = read('card-images-check.json', {});
/* The image has to belong to the page the record points at: its own site, or a CDN recorded for
   that site in database/registry/image-cdns.json. A row whose picture came from somewhere else - the
   Universidad Mayor row carried a gambling poster from an unrelated ImageKit account - falls to its
   track plate here, whatever route the address took into the file. */
const cdns = loadCdnRegistry();
const belongsToPage = (url, pageUrl) => imageBelongsToPage(url, pageUrl, { registry: cdns }).ok;
let foreign = 0;
const verified = (url) => {
  const v = checked[url];
  if (!v) return true;                       // not checked yet: the run that checks it decides
  return !!(v.ok && v.image);
};
let demoted = 0;

for (const c of read('courses-catalog.json', [])) {
  const id = `course:${c.id}`;
  const own = String(c.thumbnail || '').trim() || String((og[id] || {}).url || '').trim();
  const page = String(c.enrollmentUrl || c.source_url || '').trim();
  const ownPicture = isPicture(own) && belongsToPage(own, page);
  if (isPicture(own) && !ownPicture) foreign += 1;
  if (ownPicture && verified(own) && claim(own, id)) { out[id] = { tier: 1, kind: 'source', url: own, track: trackFor(c.track, c.faculty) }; counts.course[0] += 1; continue; }
  if (ownPicture && !verified(own)) demoted += 1;
  out[id] = { tier: 2, kind: 'track', track: trackFor(c.track, c.faculty) };
  counts.course[1] += 1;
}

/* The reviewed home photos are synchronous card data. Every course id and local file is checked
   here; an absent or renamed asset stops the build instead of becoming a quiet runtime hole. */
const homeCoversPath = path.join(DATA, 'home-covers.json');
if (!fs.existsSync(homeCoversPath)) throw new Error('Curated home-cover registry is missing; refusing to build.');
const homeCoversData = JSON.parse(fs.readFileSync(homeCoversPath, 'utf8'));
const curatedCovers = homeCoversData && homeCoversData.course;
if (!Array.isArray(curatedCovers) || !curatedCovers.length) throw new Error('Curated home-cover registry has no course entries; refusing to build.');
const curatedCoverFiles = {};
const curatedIds = new Set();
const courseIds = new Set(read('courses-catalog.json', []).map((course) => String(course && course.id || '')));
const frontendRoot = path.join(ROOT, 'frontend');
const coversRoot = path.join(frontendRoot, 'assets', 'home-covers');
for (const cover of curatedCovers) {
  const id = String(cover && cover.id || '').trim();
  const file = String(cover && cover.src || '').trim().replace(/^\/+/, '');
  const absolute = path.resolve(frontendRoot, file);
  if (!id || curatedIds.has(id) || !courseIds.has(id) || !file.startsWith('assets/home-covers/')
      || !absolute.startsWith(coversRoot + path.sep) || !fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) {
    throw new Error('Curated home cover is missing a unique course row or local file; refusing to build.');
  }
  curatedIds.add(id);
  curatedCoverFiles[id] = file;
}
const curatedFiles = Object.keys(curatedCoverFiles).length;

/* An internship is a posting, so its picture is judged by the posting rule and not by the course
 * rule: what a posting page publishes is the employer's mark, and the course rule (NOT_A_PICTURE)
 * refuses a mark by definition. The mark/banner kind is carried on the entry, as it is for jobs. */
const internshipPictures = new Map();
for (const o of read('opportunities.json', [])) {
  const id = `internship:${o.id}`;
  const own = String((o.image && o.image.url) || o.thumbnail || o.imageUrl || (og[id] || {}).url || '').trim();
  if (!own) continue;
  if (!internshipPictures.has(own)) internshipPictures.set(own, new Set());
  internshipPictures.get(own).add(String(o.orgName || '').toLowerCase());
}
for (const o of read('opportunities.json', [])) {
  const id = `internship:${o.id}`;
  const entry = og[id] || {};
  const own = String((o.image && o.image.url) || o.thumbnail || o.imageUrl || entry.url || '').trim();
  const kind = String((o.image && o.image.kind) || entry.kind || '');
  const page = String(o.applyUrl || o.url || '').trim();
  const shared = own ? (internshipPictures.get(own) || new Set()).size : 0;
  const ownPicture = isPostingPicture(own) && !isBoardFurniture(own) && shared <= 1 && belongsToPage(own, page) && verified(own);
  if (ownPicture) {
    out[id] = { tier: 1, kind: 'source', image: kind || 'logo', url: own, company: String(o.orgName || ''), track: trackFor(o.faculty, o.orgName, o.title, o.desc) };
    counts.internship[0] += 1;
    continue;
  }
  out[id] = { tier: 2, kind: 'track', track: trackFor(o.faculty, o.orgName, o.title, o.desc) };
  counts.internship[1] += 1;
}

/* A posting's picture is the employer's own mark or banner, read off the posting's page by
 * scripts/ingestion/harvest-posting-images.js: no posting page in the sample publishes a poster, so
 * what a card gets here is a mark, and the entry says which of the two it is (`image`) so the card
 * can draw it as a mark instead of cropping it like a photograph. A picture the board serves for
 * every employer is not this posting's and is refused: the same url under two companies is the
 * board's furniture, which is how amazon's og image and workable's facebook-preview are caught.
 * Painting is the card's decision, not this build's: an entry with `image` set is recorded and not
 * put in SRC, so nothing starts drawing a mark in a photograph slot until the card asks for it. */
const jobRows = read('jobs-live.json', { jobs: [] }).jobs || [];
const jobPictures = new Map();
for (const j of jobRows) {
  const id = `job:${jobId(j)}`;
  const entry = og[id] || postingReads[id] || {};
  const own = String((j.image && j.image.url) || j.thumbnail || entry.url || '').trim();
  if (!own) continue;
  if (!jobPictures.has(own)) jobPictures.set(own, new Set());
  jobPictures.get(own).add(String(j.company || '').toLowerCase());
}
let jobGeneric = 0;
for (const j of jobRows) {
  const id = `job:${jobId(j)}`;
  const entry = og[id] || postingReads[id] || {};
  const own = String((j.image && j.image.url) || j.thumbnail || entry.url || '').trim();
  const kind = String((j.image && j.image.kind) || entry.kind || '');
  const page = String(j.apply_url || '').trim();
  const shared = own ? (jobPictures.get(own) || new Set()).size : 0;
  /* `shared <= 1` is the duplicate rule for postings, and it is stricter where it matters and
   * looser where it should be: a picture published by two employers is the board's and is refused,
   * while the same picture across one employer's postings is that employer's own mark and is allowed
   * to repeat, which the course rule (one picture, one card, ever) would have broken. */
  const ownPicture = isPostingPicture(own) && !isBoardFurniture(own) && shared <= 1 && belongsToPage(own, page) && verified(own);
  if (ownPicture) {
    out[id] = { tier: 1, kind: 'source', image: kind || 'logo', url: own, company: String(j.company || ''), track: trackFor(j.industry, j.department, j.title, j.company) };
    counts.job[0] += 1;
    continue;
  }
  if (own && shared > 1) jobGeneric += 1;
  out[id] = { tier: 2, kind: 'track', track: trackFor(j.industry, j.department, j.title, j.company) };
  counts.job[1] += 1;
}
if (jobGeneric) console.log(`refused ${jobGeneric} job picture(s) because the board publishes the same one for more than one employer`);

/* The copies we keep, and the hashes that make a changed picture detectable. A record with an
   entry here serves our file; `url` stays the source, because every check in scripts/ci that asks
   "does this image belong to this row" needs the page it came from, not our path to it. */
const storedManifest = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'registry', 'card-images-stored.json'), 'utf8')); } catch (e) { return { entries: {} }; } })();
let servedLocally = 0;
let maskedToPlate = 0;
for (const [key, entry] of Object.entries(storedManifest.entries || {})) {
  const record = out[key];
  if (!record || record.tier !== 1 || !entry) continue;
  /* The tree keeps no copy of a picture any more: a card draws the provider's URL, and the stored
     copy's remaining job is to say whether the masking pass changed the poster. A poster the pass
     changed falls to its plate - the rating printed inside it would be a second number on the card,
     frozen at the day it was printed, beside the one the data carries - and every other picture
     keeps its source URL. The masking pass itself still runs; it is what tells us which changed. */
  /* `masked` is recorded, not acted on. The owner's call of 23 December: every Coursera course
     shows the image from its Coursera link, so a record with a picture URL draws that URL whether
     the masking pass changed the poster or not. The flag stays in the map and in the client as
     provenance - it says which posters the pass touched - and the plate is for a record with no
     URL, or for one whose URL fails to load. */
  if (typeof entry.masked === 'boolean') {
    record.masked = entry.masked;
    if (entry.masked === true) maskedToPlate += 1;
  }
  servedLocally += 1;
}

/* A card asks for its photograph at the size a card draws it. The catalogue's own copies are sized
   on the way out (scripts/build/size-card-photos.js, calling the same rule), but a picture that
   reaches this map through the og registry, or through a stored copy's source, has never been
   through that rewrite - and Coursera's proxy with no query answers with the original file:
   measured on 22 December 2026, 659 KB and 1.9 MB for pictures drawn at 340x190, against about
   58 KB for the same photograph asked for at 900 px. The width and the append live in
   scripts/build/photo-size.js, so this cannot ask for a different size than the export does; a URL
   that already carries a query is left alone, which is what makes a second build a no-op. */
const { sizeUrl } = require('./photo-size');
const PROXY_ORIGIN = 'https://d3njjcbhbojbot.cloudfront.net/api/utilities/v1/imageproxy/';
const askedAtCardSize = (url) => (String(url).startsWith(PROXY_ORIGIN) && !String(url).includes('?') ? sizeUrl(url) : url);
let sizedUrls = 0;
for (const entry of Object.values(out)) {
  if (!entry.url) continue;
  const sized = askedAtCardSize(entry.url);
  if (sized !== entry.url) { entry.url = sized; sizedUrls += 1; }
}

fs.writeFileSync(OUT, JSON.stringify(out) + '\n');
writeClientMap(out);
writeCuratedCoverMap(curatedCoverFiles);
const total = (a) => a.reduce((n, v) => n + v, 0);
console.log(`wrote ${Object.keys(out).length} entries to frontend/data/card-images.json`);
console.log(`${servedLocally} record(s) have a stored copy on file; ${maskedToPlate} of them were masked and go to their plate, the rest draw the provider's url`);
console.log(`demoted ${demoted} records to their track placeholder because their image url failed the check`);
console.log(`demoted ${foreign} records because their image was not on the page's own site or a CDN recorded for it`);
console.log(`validated ${curatedFiles} curated home-cover paths before building the client module`);
console.log(`${sizedUrls} source url(s) asked for at card size through the provider's own proxy`);
console.log(`distinct source urls ${used.size}; ${duplicated.size} urls appear on more than one record and ${displaced} records moved to their own plate so no picture repeats`);
for (const kind of ['course', 'internship', 'job']) {
  console.log(`  ${kind}: tier1 source ${counts[kind][0]}, tier2 track ${counts[kind][1]}, total ${total(counts[kind])}`);
}
const trackUse = {};
for (const v of Object.values(out)) if (v.track) trackUse[v.track] = (trackUse[v.track] || 0) + 1;
console.log('placeholders by track: ' + Object.entries(trackUse).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', '));

/* The client map is the same data in the shape the card reads: SRC is the picture to paint (our
   file when we keep one, the provider's URL otherwise) and ART is the track index whose plate the
   card falls back to. It is rewritten in place, so the plate painter above it in that file is not
   touched - one picture source, two files that cannot drift. */
function writeCuratedCoverMap(map) {
  const file = path.join(ROOT, 'frontend', 'js', 'home-covers.js');
  fs.writeFileSync(file, '/* Generated from data/home-covers.json; paths validated by scripts/build/card-images.js. */\n'
    + 'window.HYT_CURATED_COVER_FILES = ' + JSON.stringify(map) + ';\n');
  console.log(`wrote ${Object.keys(map).length} checked curated cover paths to frontend/js/home-covers.js`);
}

function writeClientMap(map) {
  const file = path.join(ROOT, 'frontend', 'js', 'card-images.js');
  const src = {};
  const art = {};
  const kinds = {};
  for (const [key, entry] of Object.entries(map)) {
    /* An entry with `image` is a posting picture: recorded here and handed to the card as KIND, but
       not painted by SRC, because SRC is the photograph slot and a mark drawn in it would be cropped
       to a cover. The card decides how a mark is drawn. */
    /* No file is served any more: a card draws the provider's URL. A poster the masking pass
       changed is left out of SRC so the card draws its plate instead. */
    if (entry.tier === 1 && entry.url && !entry.image) src[key] = entry.url;
    if (entry.image) kinds[key] = entry.image;
    if (entry.track) art[key] = Math.max(0, TRACK_ORDER.indexOf(entry.track));
  }
  /* A posting's picture is a mark - the employer's logo or banner - and the builder keeps it out of
     SRC on purpose, because SRC is the photograph slot and a mark drawn there is cropped to a cover.
     The card still has to be able to DRAW it, and it cannot draw a url it is never given, so the
     mark's url travels here beside its kind and the card puts it on a plate the way it already draws
     the og marks. */
  const marks = {};
  for (const [key, entry] of Object.entries(map)) {
    if (entry.image && entry.url) marks[key] = entry.url;
  }
  const masked = {};
  for (const [key, entry] of Object.entries(map)) if (entry.masked === true) masked[key] = 1;
  /* The client module is rendered from a template, not edited in place. Step 21 of the nightly
     (scripts/build/pack-card-images.js) rewrites this same file into a packed payload, so the copy on
     disk at the start of a run may be either shape. Editing lines in place only works on the unpacked
     one, and a night where the file arrived packed failed at the first line it looked for - the
     packing had removed the very line it rewrites. The template holds the static body (TRACK_PAINT,
     TRACKS, plate(), for(), mark() and the rest) and the five maps are filled in here, so the builder
     always writes the unpacked shape whatever was on disk, and the packer can always pack it. */
  const templatePath = path.join(ROOT, 'scripts', 'build', 'card-images-client.template.js');
  const template = fs.readFileSync(templatePath, 'utf8');
  const fill = (text, token, value) => {
    if (text.indexOf(token) < 0) throw new Error(`card-images-client.template.js has no ${token} line to fill`);
    return text.replace(token, () => value);
  };
  const srcKeys = Object.keys(src);
  const srcBlock = ['  var SRC = {',
    ...srcKeys.map((key, n) => `    ${JSON.stringify(key)}: ${JSON.stringify(src[key])}${n < srcKeys.length - 1 ? ',' : ''}`),
    '  };'].join('\n');
  let client = fill(template, '__CARD_IMAGES_SRC__', srcBlock);
  client = fill(client, '__CARD_IMAGES_ART__', '  var ART = ' + JSON.stringify(art) + ';');
  client = fill(client, '__CARD_IMAGES_KIND__', '  var KIND = ' + JSON.stringify(kinds) + ';');
  client = fill(client, '__CARD_IMAGES_MARK__', '  var MARK = ' + JSON.stringify(marks) + ';');
  client = fill(client, '__CARD_IMAGES_MASKED__', '  var MASKED = ' + JSON.stringify(masked) + ';');
  fs.writeFileSync(file, client);
  console.log(`rewrote ${Object.keys(src).length} src, ${Object.keys(marks).length} marks, ${Object.keys(art).length} art and ${Object.keys(masked).length} masked entries in frontend/js/card-images.js`);
}
