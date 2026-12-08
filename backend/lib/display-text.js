'use strict';
/*
 * Display text: the words a visitor reads, and nothing else.
 *
 * A shipped JSON file holds two kinds of string. A url, an id, a date or a slug is data: its
 * characters are literal, and changing them changes what the page fetches. A title, a company, a
 * location, a description or a skill is display text: it is written into the page as text, so an
 * entity-encoded sequence in it prints as the entity. A description holding
 * "Research &amp;amp; Development" reaches the student as "Research &amp; Development", and a feed
 * description holding "&lt;p&gt;About us&lt;/p&gt;" reaches them as those brackets and letters.
 * That is a fault in the data, not something the page can undo, because the page escapes the value
 * it prints.
 *
 * The feeds that fill these files send HTML, and some of them send it already escaped, so a field
 * holds HTML that has one more layer of encoding on top of the text nodes inside it. Converting
 * that to the plain text the site prints therefore removes exactly two layers, and no more:
 *
 *   1. decodeEntitiesOnce() restores the HTML the feed sent.
 *   2. toPlainText() drops the tags, then decodes once more, which is what reading that HTML does
 *      to its text nodes ("&amp;nbsp;" in the file is "&nbsp;" in the feed's HTML, which is a
 *      space on the page).
 *
 * It never decodes until stable. A value encoded three times, "&amp;amp;amp;", leaves
 * toPlainText() as "&amp;": still visible, and the entity guard in
 * scripts/ci/verify-data-counts.js fails the build on it so a person looks at it. Collapsing it to
 * "&" would silently eat a layer of text that may have been meant to be shown.
 */

// Named entities, in the HTML4 set that turns up in real feed text. An unknown name is left
// exactly as it came, so a source that writes "&nosuch;" is not mangled by us.
const NAMED = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0',
  iexcl: '\u00a1', cent: '\u00a2', pound: '\u00a3', curren: '\u00a4', yen: '\u00a5',
  brvbar: '\u00a6', sect: '\u00a7', uml: '\u00a8', copy: '\u00a9', ordf: '\u00aa',
  laquo: '\u00ab', not: '\u00ac', shy: '\u00ad', reg: '\u00ae', macr: '\u00af',
  deg: '\u00b0', plusmn: '\u00b1', sup2: '\u00b2', sup3: '\u00b3', acute: '\u00b4',
  micro: '\u00b5', para: '\u00b6', middot: '\u00b7', cedil: '\u00b8', sup1: '\u00b9',
  ordm: '\u00ba', raquo: '\u00bb', frac14: '\u00bc', frac12: '\u00bd', frac34: '\u00be',
  iquest: '\u00bf', times: '\u00d7', divide: '\u00f7',
  Agrave: '\u00c0', Aacute: '\u00c1', Auml: '\u00c4', Aring: '\u00c5', AElig: '\u00c6',
  Ccedil: '\u00c7', Egrave: '\u00c8', Eacute: '\u00c9', Euml: '\u00cb', Iacute: '\u00cd',
  Ntilde: '\u00d1', Oacute: '\u00d3', Ouml: '\u00d6', Oslash: '\u00d8', Uacute: '\u00da',
  Uuml: '\u00dc', szlig: '\u00df', agrave: '\u00e0', aacute: '\u00e1', acirc: '\u00e2',
  atilde: '\u00e3', auml: '\u00e4', aring: '\u00e5', aelig: '\u00e6', ccedil: '\u00e7',
  egrave: '\u00e8', eacute: '\u00e9', ecirc: '\u00ea', euml: '\u00eb', iacute: '\u00ed',
  ntilde: '\u00f1', oacute: '\u00f3', ocirc: '\u00f4', otilde: '\u00f5', ouml: '\u00f6',
  oslash: '\u00f8', uacute: '\u00fa', ucirc: '\u00fb', uuml: '\u00fc', yacute: '\u00fd',
  yuml: '\u00ff',
  ensp: '\u2002', emsp: '\u2003', thinsp: '\u2009', zwnj: '\u200c', zwj: '\u200d',
  ndash: '\u2013', mdash: '\u2014', lsquo: '\u2018', rsquo: '\u2019', sbquo: '\u201a',
  ldquo: '\u201c', rdquo: '\u201d', bdquo: '\u201e', dagger: '\u2020', Dagger: '\u2021',
  bull: '\u2022', hellip: '\u2026', permil: '\u2030', prime: '\u2032', Prime: '\u2033',
  lsaquo: '\u2039', rsaquo: '\u203a', oline: '\u203e', frasl: '\u2044', euro: '\u20ac',
  trade: '\u2122', larr: '\u2190', uarr: '\u2191', rarr: '\u2192', darr: '\u2193',
  harr: '\u2194', crarr: '\u21b5', lArr: '\u21d0', rArr: '\u21d2', hArr: '\u21d4',
  forall: '\u2200', part: '\u2202', exist: '\u2203', empty: '\u2205', nabla: '\u2207',
  isin: '\u2208', notin: '\u2209', ni: '\u220b', prod: '\u220f', sum: '\u2211',
  minus: '\u2212', lowast: '\u2217', radic: '\u221a', prop: '\u221d', infin: '\u221e',
  ang: '\u2220', and: '\u2227', or: '\u2228', cap: '\u2229', cup: '\u222a', int: '\u222b',
  there4: '\u2234', sim: '\u223c', cong: '\u2245', asymp: '\u2248', ne: '\u2260',
  equiv: '\u2261', le: '\u2264', ge: '\u2265', sub: '\u2282', sup: '\u2283', nsub: '\u2284',
  sube: '\u2286', supe: '\u2287', oplus: '\u2295', otimes: '\u2297', perp: '\u22a5',
  sdot: '\u22c5', lceil: '\u2308', rceil: '\u2309', lfloor: '\u230a', rfloor: '\u230b',
  lang: '\u2329', rang: '\u232a', loz: '\u25ca', spades: '\u2660', clubs: '\u2663',
  hearts: '\u2665', diams: '\u2666',
};

// One pattern for "an entity-encoded sequence", used by the decoder and by the guard, so the two
// cannot drift apart.
const ENTITY_SOURCE = '&(?:([a-zA-Z][a-zA-Z0-9]{1,31})|#(\\d{1,7})|#[xX]([0-9a-fA-F]{1,6}));';

function entityRegExp() {
  return new RegExp(ENTITY_SOURCE, 'g');
}

/*
 * One pass over the value: every entity it holds is replaced by the character it names, and the
 * characters that replacement produces are never examined again. "&amp;amp;amp;" comes back as
 * "&amp;amp;", which is what "decode once" means.
 */
function decodeEntitiesOnce(value) {
  return String(value == null ? '' : value).replace(entityRegExp(), (match, name, decimal, hex) => {
    if (decimal) {
      const code = parseInt(decimal, 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    if (hex) {
      const code = parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    return Object.prototype.hasOwnProperty.call(NAMED, name) ? NAMED[name] : match;
  });
}

// Every entity-encoded sequence in the value, in the order it appears. Empty when there is none.
function findEntities(value) {
  const text = String(value == null ? '' : value);
  const found = text.match(entityRegExp());
  return found || [];
}

function hasEntity(value) {
  return findEntities(value).length > 0;
}

/*
 * The tags the feeds send. Only something that opens like a tag is dropped, so a description that
 * says "a < b" keeps its angle bracket instead of losing the rest of the sentence.
 */
const MARKUP = /<!--[\s\S]*?-->|<![^>]*>|<\/?[a-zA-Z][^>]*>/g;

function stripMarkup(value) {
  return String(value == null ? '' : value).replace(MARKUP, ' ');
}

// The tag-shaped sequences in the value, in the order they appear. A bare "<" is not one of them:
// "revenue < 5m" is text, and a check that fails on it would be a check people switch off.
function findMarkup(value) {
  const text = String(value == null ? '' : value);
  const found = text.match(MARKUP);
  return found || [];
}

function hasMarkup(value) {
  return findMarkup(value).length > 0;
}

function collapseWhitespace(value) {
  return String(value == null ? '' : value)
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200b\u200c\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/*
 * A tag the source cut in half. The collectors store the feed's text as it came, and a feed that
 * truncates a posting leaves "<span style=\"font-size: 10pt; font-" or "<strong&gt" at the end.
 * Reading the HTML cannot close it, and printing it shows the student the inside of a tag, so the
 * fragment goes. Only something that opens like a tag is dropped, so "a < b" keeps its bracket.
 */
const TRAILING_TAG_FRAGMENT = /<[a-zA-Z/!][^<>]*$/;

/*
 * The plain text a page prints: the feed's HTML, read as HTML. Two layers come off, as the header
 * explains, and each layer's tags are dropped as soon as that layer is decoded, because a tag only
 * exists once the layer that escaped it is gone. The result is normalised so a description does not
 * print a run of spaces where the feed's markup had a paragraph break.
 */
function toPlainText(value) {
  let text = String(value == null ? '' : value);
  for (let layer = 0; layer < 2; layer += 1) {
    text = stripMarkup(decodeEntitiesOnce(text));
  }
  return collapseWhitespace(text.replace(TRAILING_TAG_FRAGMENT, ''));
}

/*
 * Fields whose characters are data, not words: a url is fetched, an id is matched, a date is
 * parsed. An entity in one of these is left alone by the repair and skipped by the guard, and the
 * report names them so the choice is visible rather than silent.
 */
const DATA_FIELDS = new Set([
  'apply_url', 'landed_url', 'enrollmentUrl', 'source_url', 'url', 'website', 'href',
  'thumbnail', 'imageUrl', 'logo', 'logoUrl', 'src', 'cover', 'coverImage',
  'id', '_id', 'slug', 'hash', 'shard', 'external_id', 'externalId', 'source',
]);

function isDataField(field) {
  if (!field) return false;
  return DATA_FIELDS.has(String(field).split('.').pop());
}

module.exports = {
  ENTITY_SOURCE,
  entityRegExp,
  decodeEntitiesOnce,
  findEntities,
  hasEntity,
  findMarkup,
  hasMarkup,
  stripMarkup,
  collapseWhitespace,
  toPlainText,
  DATA_FIELDS,
  isDataField,
};
