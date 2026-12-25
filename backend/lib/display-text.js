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
 *
 * AND ONLY SOMETHING THAT IS A TAG. The first version of this pattern took any "<letter ... >", which
 * called <stdint.h> markup in a C course's description, <https://www.coursera.org/learn/...> markup
 * when a feed wrapped a url in brackets, and <Can I include an external link here for downloading
 * materials> markup when a learner's question had been stored as a description. Those are text: a
 * strip that treats them as markup deletes a header name out of a sentence, and a guard that treats
 * them as markup stops a night's work for nothing. A sequence counts when it is a comment or a
 * doctype, when its element name is one the language defines, or when it carries a name="value"
 * attribute - which is what makes <A HREF="..."> markup and leaves <stdint.h> alone. A bare url in
 * angle brackets has no whitespace after its "name", so it never reaches the test at all.
 */
const MARKUP_SOURCE = '<!--[\\s\\S]*?-->|<![^>]*>|<\\/?([a-zA-Z][a-zA-Z0-9:-]*)((?:\\s[^>]*)?)\\/?>';

/* The elements a feed can send. Not exhaustive by accident: the names a course page, a job board or a
   blog feed actually uses, plus the obsolete ones older pages still carry. */
const HTML_ELEMENTS = new Set((
  'a abbr acronym address area article aside audio b base bdi bdo big blockquote body br button canvas ' +
  'caption center cite code col colgroup data dd del details dfn dialog div dl dt em embed fieldset ' +
  'figcaption figure font footer form h1 h2 h3 h4 h5 h6 head header hr html i iframe img input ins kbd ' +
  'label legend li link main map mark meta meter nav noscript object ol optgroup option output p param ' +
  'picture pre progress q rp rt ruby s samp script section select small source span strike strong style ' +
  'sub summary sup svg table tbody td template textarea tfoot th thead time title tr track tt u ul var ' +
  'video wbr'
).split(/\s+/).filter(Boolean));

function markupMatch(text, whole, name, rest) {
  if (whole.startsWith('<!--') || whole.startsWith('<!')) return true;
  if (HTML_ELEMENTS.has(String(name || '').toLowerCase())) return true;
  /* An element the list does not know, carrying an attribute: <my-widget data-x="1"> is markup, while
     <Can I include an external link here> carries no "=" and is a sentence in brackets. */
  return /[a-zA-Z-]+\s*=\s*("|'|[^\s>]+)/.test(String(rest || ''));
}

function stripMarkup(value) {
  const text = String(value == null ? '' : value);
  return text.replace(new RegExp(MARKUP_SOURCE, 'g'), (whole, name, rest) => (markupMatch(text, whole, name, rest) ? ' ' : whole));
}

// The tag-shaped sequences in the value, in the order they appear. A bare "<" is not one of them:
// "revenue < 5m" is text, and a check that fails on it would be a check people switch off.
function findMarkup(value) {
  const text = String(value == null ? '' : value);
  const found = [];
  const re = new RegExp(MARKUP_SOURCE, 'g');
  let match;
  while ((match = re.exec(text)) !== null) {
    if (markupMatch(text, match[0], match[1], match[2])) found.push(match[0]);
    if (match.index === re.lastIndex) re.lastIndex += 1;
  }
  return found;
}

function hasMarkup(value) {
  return findMarkup(value).length > 0;
}

/*
 * The characters a misread encoding leaves behind.
 *
 * A field whose bytes were decoded as ISO-8859-1 instead of UTF-8 turns every multi-byte character
 * into two to four Latin-1 characters, and the continuation bytes of a UTF-8 sequence are the range
 * Latin-1 calls C1 controls (U+0080 to U+009F). "教育" arrives as "æ\x95\x99è\x82²", and "world’s"
 * as "worldâ\x80\x99s". No title, description, company or location a visitor reads holds a C1
 * control, so one of these in a display field is proof that something upstream read the bytes as
 * the wrong encoding, and the page cannot undo it because the page escapes what it prints.
 *
 * This sees the misread whose continuation bytes land in 0x80-0x9F, which is every CJK title we
 * have met. It does not see one whose bytes all land in 0xA0-0xFF: "é" misread is "Ã©", and both
 * of those are ordinary characters. A check on "Ã" would fail a Portuguese name like "São", so the
 * guard stays on the range that cannot be legitimate display text.
 */
const CONTROLS = /[\u0080-\u009f]/g;

// The C1 control characters in the value, in the order they appear. Empty when there is none.
function findControls(value) {
  const text = String(value == null ? '' : value);
  const found = text.match(CONTROLS);
  return found || [];
}

function hasControls(value) {
  return findControls(value).length > 0;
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
 * Long-form text keeps its shape. A posting body is paragraphs, headings and lists, and the feeds
 * send it as HTML. toPlainText() collapses every break, which is right for a title, a company or a
 * location - values a page prints on one line - and wrong for a description, where it turns a
 * requirements list into one unreadable sentence. toPlainTextBlocks() reads the same two entity
 * layers and keeps the structure: a block element ends the line, a list item keeps a marker, a <br>
 * or a table row breaks the line, and runs of blank lines collapse to one so a stray wrapper does
 * not leave gaps. An inline tag adds nothing, which is what reading HTML does: "word<strong>s</strong>"
 * is one word.
 */
const SINGLE_BREAK_TAGS = new Set(['br', 'tr', 'ul', 'ol', 'dl', 'hr']);
const CELL_TAGS = new Set(['td', 'th']);
const BLOCK_TAGS = new Set([
    'p', 'div', 'section', 'article', 'header', 'footer', 'main', 'aside', 'nav', 'blockquote',
    'pre', 'table', 'thead', 'tbody', 'tfoot', 'caption', 'dt', 'dd', 'figure', 'figcaption',
    'form', 'fieldset', 'legend', 'address', 'center', 'details', 'summary', 'body', 'html',
    'head', 'title',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
]);

// An element whose content is not text at all: dropped with its body, not just its tags.
const NON_TEXT_ELEMENTS = /<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;

// A tag, with its name, so each one can be replaced by the break it means.
const NAMED_TAG = /<\/?([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>/g;

function markupToBlocks(value) {
    return String(value == null ? '' : value)
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<![^>]*>/g, '')
        .replace(NON_TEXT_ELEMENTS, '\n\n')
        .replace(NAMED_TAG, (match, name) => {
            const tag = name.toLowerCase();
            const closing = match.charAt(1) === '/';
            if (tag === 'br') return '\n';
            // The marker goes on the line the item starts, so a bullet list stays a list.
            if (tag === 'li') return closing ? '' : '\n- ';
            if (CELL_TAGS.has(tag)) return ' ';
            if (SINGLE_BREAK_TAGS.has(tag)) return '\n';
            if (BLOCK_TAGS.has(tag)) return '\n\n';
            return '';
        });
}

/*
 * One line per line, no trailing spaces, and no run of blank lines longer than one. A feed that
 * wraps every paragraph in two divs, or closes a paragraph it never opened, otherwise leaves gaps
 * the reader sees as holes in the posting.
 */
function collapseLines(value) {
    const lines = String(value == null ? '' : value)
        .replace(/\r\n?/g, '\n')
        .replace(/\u00a0/g, ' ')
        .replace(/[\u200b\u200c\u200d\ufeff]/g, '')
        .split('\n')
        .map((line) => line.replace(/[^\S\n]+/g, ' ').trim());
    const kept = [];
    for (const line of lines) {
        if (!line) {
            if (kept.length && kept[kept.length - 1] !== '') kept.push('');
            continue;
        }
        kept.push(line);
    }
    while (kept.length && kept[kept.length - 1] === '') kept.pop();
    let text = kept.join('\n');
    // A marker left alone on its line, because the item's own content starts with a block element
    // ("<li><p>..."), belongs on the first line of the item. Before another bullet it is a marker
    // with nothing to mark, and at the end of the text it marks nothing at all.
    text = text.replace(/^-[ \t]*\n+(?=- )/gm, '');
    text = text.replace(/^-[ \t]*\n+/gm, '- ');
    text = text.replace(/^-[ \t]*$/gm, '');
    // The items of one list stay together: a blank line between two bullets is the feed's own
    // newline after </li>, not a paragraph break.
    for (let pass = 0; pass < 3 && /^- .*\n\n- /m.test(text); pass += 1) {
        text = text.replace(/^(- .*)\n\n(?=- )/gm, '$1\n');
    }
    return text;
}

/*
 * The plain text a page prints for a posting body: the same two layers off, with the structure the
 * HTML carried left in it as line breaks.
 */
function toPlainTextBlocks(value) {
    let text = String(value == null ? '' : value);
    for (let layer = 0; layer < 2; layer += 1) {
        text = markupToBlocks(decodeEntitiesOnce(text));
    }
    return collapseLines(text.replace(TRAILING_TAG_FRAGMENT, ''));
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
  findControls,
  hasControls,
  stripMarkup,
  collapseWhitespace,
  toPlainText,
  toPlainTextBlocks,
  collapseLines,
  DATA_FIELDS,
  isDataField,
};
