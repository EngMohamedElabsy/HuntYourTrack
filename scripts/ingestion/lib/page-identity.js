'use strict';
/**
 * Is the page we just read the page this row is about?
 *
 * WHY THIS EXISTS. Every gate before this one asks whether the source answered; none asks whether
 * the answer is about the row. On 13 December the Universidad Mayor row's URL
 * (postgrados.umayor.cl/tipos-de-programas/diplomado/) answered 200 with a document titled
 * "SLOT QRIS | Link Slot Viral & RTP Live Gacor Hari Ini Aliansi QQPALACE", and the reader took its
 * og:description and its og:image onto a Chilean postgraduate course. The status was 200, the page
 * was not an error page, the JSON was valid. The only thing wrong with it was the subject.
 *
 * WHAT IT COMPARES. Two things the row says about itself and two things the page says about itself:
 *
 *   the row    its title, the provider that publishes it, and the canonical URL it was read from
 *   the page   its <title>, its h1/h2 headings, its <link rel="canonical">, and the URL that answered
 *
 * A page passes when its own words name the row, or when it answered at the row's own address and
 * its own title names the provider. It fails when it does neither. That is the whole rule; the rest
 * of this file is the tolerance the catalogue's 10,000 titles need to survive it.
 *
 * WHY THE WORDS DECIDE AND THE ADDRESS DOES NOT. The poisoned document was served from the row's
 * own host, at the row's own URL. A cloaked page can carry the row's canonical link too. So an
 * address that matches proves only that the document claims to be that page - it cannot tell a
 * hijacked page from the real one, and it is the one signal an attacker controls completely. Words
 * are the signal they have to get right to pass, and getting them right means publishing a page
 * about this course. The address is therefore supporting evidence, never sufficient on its own,
 * and the one pass it can carry needs the provider named in the page's own <title>, not in a
 * heading: a cloaked document keeps the site's header and replaces the title it was served under,
 * so a heading is the one place the provider's name survives an attack.
 *
 * WHAT IT TOLERATES, AND WHY THAT IS MEASURED RATHER THAN GUESSED. Providers write titles
 * differently: MIT puts "| Mechanical Engineering | MIT OpenCourseWare" after the course name,
 * ESSEC writes "BSc AI, Data & Management Sciences - ESSEC & CentraleSupélec", Galway writes the
 * Irish name on a page titled in English, and a few rows carry the page's own opening sentence
 * glued onto the title. A rule that demands the titles be equal rejects a third of the catalogue,
 * which is worse than no rule: the catalogue would keep the poisoned rows it already has and stop
 * filling the honest ones. So the comparison is on distinctive words, not on the string:
 *
 *   - both sides are folded (case, accents, punctuation), so "Dirección" and "direccion" agree;
 *   - function words and the words every programme title carries (course, master, diplomado,
 *     programa, formation...) are dropped, because they say nothing about which course this is;
 *   - the provider's own words are dropped from the row's title, because a title that ends
 *     "| Massachusetts Institute of Technology" is not naming the course twice;
 *   - a page passes on two of the row's distinctive words, or on half of them, without anything
 *     else; a single matched word passes only when the page corroborates it - it names the
 *     provider, by its name, by the longest word of that name or by its initials (MIT for
 *     Massachusetts Institute of Technology), or it names the kind of thing the row is (a diploma,
 *     a master's, a postgraduate programme). A lone word on its own is not enough: a document
 *     titled "... Postgrados ..." names a Chilean postgraduate row without being about it.
 *
 * MEASURED. Over the 2,513 stored page reads in database/registry/page-reads/courses.json that
 * state a title or a heading: 2,363 pass on the words, 27 pass on address + provider-in-title, 116
 * fail, 7 hold - 95.1% pass. Before the lone word and the heading were held to corroboration the
 * same corpus read 2,392 / 30 / 84 / 7 - 96.4% pass - and the 32 rows that changed verdict are the
 * price of it, every one of them a page that stated one word of its row's title and never named the
 * provider. Not one row changed the other way: no page that was refused before is filled now.
 * The other failures are three honest kinds: a page written in another language than the row title
 * (University of Siegen's German title on its English page, 15 or so), a programme-index page whose
 * row is a menu entry ("All courses", "Diplomas & Certificates", "Alle bacheloropleidingen"), and
 * an interstitial a bot was served ("Client Challenge", "Just a moment...", "Request Rejected").
 * The index rows are the ones the catalogue already knows are not courses; refusing to fill them
 * from a page that does not name them is the correct answer, and no row is removed by it. The 7
 * holds are rows titled with nothing but programme words ("Bachelor & Master", "Degrees and
 * Programs"), where there is nothing to compare and guessing either way is the defect.
 *
 * HOLD is the third verdict and it is not a pass. When the row's title has no distinctive word at
 * all ("All Courses", "Masters Degree") or the page states no title or heading, nothing can be
 * compared. The page is not used, the reason is recorded with the row id and the URL, and the row
 * keeps what it had. Guessing in either direction is the defect this module exists to remove.
 */

/** Function words in the languages the catalogue's titles are written in. A word here says
 *  nothing about which course a page is. */
const STOPWORDS = new Set(`
a an the and or of for in on at to with by from as it its this that these those is are was were be
into about more than other all any can will your you our we their they
le la les un une des du de et en y e del al el los las para por con sin sur dans pour avec au aux
der die das des dem den und oder von zu mit im am ein eine einer eines
il lo gli i di da su per con
o os um uma do da dos das em no na
`.trim().split(/\s+/));

/** The words a programme title carries whichever programme it is: they identify the kind of thing
 *  the row is, never which one. Both languages of each pair, singular and plural. */
const GENERIC = new Set(`
course courses program programs programme programmes programme's programa programas curso cursos
degree degrees diploma diplomas diplomado diplomados diplomatura master masters master's magister
maestria maestría mba bsc msc ba ma phd doctorate doctoral bachelor bachelors bachelor's
undergraduate postgraduate graduate certificate certificates certificado certificación
formation formations formacion formación training class classes module modules workshop workshops
seminar seminars specialization specialisation track pathway online
курс курсы программа программы обучение образование бакалавриат магистратура магистр специалитет
دورة دورات برنامج برامج ماجستير دبلوم بكالوريوس شهادة تدريب تعليم
研修 講座 科目 コース プログラム 学部 大学院 研究科 専攻 学位 授業
课程 課程 专业 專業 硕士 碩士 学士 學士 学位 學位 培训 培訓 研修班
หลักสูตร การอบรม ปริญญา
`.trim().split(/\s+/));

/** Fold a string to the words a comparison can use: no case, no accents, no punctuation.
 *
 * Every script the catalogue carries, not only Latin. The first version of this file folded to
 * [a-z0-9], which turned "研修事業" and "دورة الذكاء الاصطناعي" into nothing and held every Japanese
 * and Arabic row for having no distinctive word - 20 of the 34 holds it produced. A rule that only
 * understands the languages it was written in is the same defect in a quieter form. */
function fold(text) {
    return String(text === null || text === undefined ? '' : text)
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
}

const words = (text) => fold(text).split(' ').filter(Boolean);

/** Scripts written without spaces between words. A title in one of these is one long token, so a
 *  row's word is looked for inside the page's text rather than compared to a token. */
const UNSPACED = /[\u0e00-\u0e7f\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/;
const isUnspaced = (word) => UNSPACED.test(word);

/** The words of a row title that say which course it is: not function words, not the words every
 *  programme carries, not the provider's own name. */
function distinctiveWords(title, provider) {
    const named = new Set(words(provider));
    const usable = words(title).filter((word) => word.length >= 2 && !STOPWORDS.has(word) && !GENERIC.has(word));
    /* The provider's own words are dropped because a title that ends "| Massachusetts Institute of
     * Technology" is not naming the course twice. When that leaves nothing - the provider's name is
     * the row's title ("CFA® Program", "Nanoscience PhD" under the Nanoscience Center) - the words
     * are kept instead: a comparison against the provider's name is still a comparison. */
    const withoutProvider = usable.filter((word) => !named.has(word));
    const list = withoutProvider.length ? withoutProvider : usable;
    const seen = new Set();
    const out = [];
    for (const word of list) {
        if (seen.has(word)) continue;
        seen.add(word);
        out.push(word);
    }
    return out;
}

/** The words of the provider's name that could be looked for on a page. */
function providerWords(provider) {
    return words(provider).filter((word) => word.length >= 2 && !STOPWORDS.has(word));
}

/** The initials of a provider's own name, when there are enough of them to be a name.
 *  "Massachusetts Institute of Technology" publishes as "MIT", so a page that says "MIT
 *  OpenCourseWare" has named the provider. Two initials are not enough: "su" is a word in Spanish
 *  and Italian and a coincidental match on it is not a naming. */
function providerAcronym(provider) {
    const parts = providerWords(provider);
    if (parts.length < 2) return '';
    const initials = parts.map((word) => word[0]).join('');
    return initials.length >= 3 ? initials : '';
}

/** A URL as the thing it addresses: no scheme, no www, no query, no fragment, no trailing slash. */
function urlKey(url) {
    return String(url || '')
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/^www\./, '')
        .split('#')[0]
        .split('?')[0]
        .replace(/\/+$/, '');
}

/** The host a URL is served from, without www. */
function hostOf(url) {
    const hit = /^https?:\/\/([^/]+)/i.exec(String(url || '').trim());
    return hit ? hit[1].toLowerCase().replace(/^www\./, '') : '';
}

/** The registrable domain of a host: "postgrados.umayor.cl" -> "umayor.cl". Good enough for the
 *  comparison this file makes (the same site or not), and honest about what it does not do: it is
 *  not a public-suffix list, so a host under a two-part suffix such as "ac.uk" keeps three labels. */
const SECOND_LEVEL = new Set(['co', 'com', 'ac', 'edu', 'gov', 'org', 'net', 'go', 'or', 'ne']);
function registrableDomain(host) {
    const parts = String(host || '').toLowerCase().replace(/^www\./, '').split('.').filter(Boolean);
    if (parts.length <= 2) return parts.join('.');
    const [second, last] = parts.slice(-2);
    if (SECOND_LEVEL.has(second) && last.length === 2) return parts.slice(-3).join('.');
    return parts.slice(-2).join('.');
}

function sameSite(a, b) {
    const one = registrableDomain(hostOf(a) || a);
    const two = registrableDomain(hostOf(b) || b);
    return Boolean(one) && one === two;
}

/** Strip tags and decode the handful of entities a title or heading carries. */
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#8217': '\u2019', '#8216': '\u2018' };
function plainText(html) {
    return String(html || '')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&#x([0-9a-f]+);/gi, (whole, hex) => {
            const code = parseInt(hex, 16);
            return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : whole;
        })
        .replace(/&#(\d+);/g, (whole, digits) => {
            const code = Number(digits);
            return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : whole;
        })
        .replace(/&(#?\w+);/g, (whole, name) => (ENTITIES[name] !== undefined ? ENTITIES[name] : whole))
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * What a page says about itself, from the HTML as served.
 *
 * Only the places a page states its own identity are read: the <title>, the first headings, and the
 * canonical link. Not the body: a hijacked page keeps the site's footer, so a provider's name in the
 * body proves the template survived, not that the page is about the course.
 *
 * @param {string} html
 * @param {string} baseUrl
 * @returns {{pageTitle: string, headings: string[], canonical: string}}
 */
function pageIdentityEvidence(html, baseUrl = '') {
    const text = String(html || '');
    const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(text);
    const headings = [];
    const seen = new Set();
    for (const match of text.matchAll(/<(h1|h2)[^>]*>([\s\S]{1,400}?)<\/\1>/gi)) {
        const value = plainText(match[2]);
        if (!value || value.length > 200) continue;
        const key = value.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        headings.push(value);
        if (headings.length >= 8) break;
    }
    let canonical = '';
    const link = /<link[^>]+rel\s*=\s*["']?canonical["']?[^>]*>/i.exec(text)
        || /<link[^>]+href\s*=\s*["']([^"']+)["'][^>]+rel\s*=\s*["']?canonical["']?/i.exec(text);
    if (link) {
        const href = /href\s*=\s*["']([^"']+)["']/i.exec(link[0]);
        if (href) {
            try {
                canonical = baseUrl ? new URL(href[1].trim(), baseUrl).toString() : href[1].trim();
            } catch (err) {
                canonical = href[1].trim();
            }
        }
    }
    return {
        pageTitle: plainText(title ? title[1] : '').slice(0, 200),
        headings,
        canonical,
    };
}

/** The row's own identity, from whichever field names it holds. */
function rowIdentity(row) {
    const source = row || {};
    return {
        title: String(source.title || ''),
        provider: String(source.provider || source.orgName || source.company || ''),
        url: String(source.enrollmentUrl || source.applyUrl || source.apply_url || source.url || ''),
    };
}

/**
 * Judge one page against one row.
 *
 * @param {{pageTitle?: string, headings?: string[], canonical?: string, finalUrl?: string, url?: string}} page
 * @param {{title?: string, provider?: string, orgName?: string, company?: string, enrollmentUrl?: string, applyUrl?: string, url?: string}} row
 * @returns {{ok: boolean, verdict: 'pass'|'fail'|'hold', reason: string, matched: string[], rowWords: string[], evidence: {title: boolean, address: boolean, provider: boolean, providerInTitle: boolean}}}
 */
function judgePageIdentity(page, row) {
    const pageTitle = String((page && page.pageTitle) || '');
    const headings = Array.isArray(page && page.headings) ? page.headings : [];
    const pageText = words([pageTitle].concat(headings).join(' '));
    const pageWords = new Set(pageText);
    const pageJoined = pageText.join('');
    const identity = rowIdentity(row);
    const rowWords = distinctiveWords(identity.title, identity.provider);
    const provider = providerWords(identity.provider);

    /* A word of an unspaced script matches when the page's text contains it: "研修事業" is inside
     * "研修事業ニュース". Containment is only used for those scripts, because in a Latin title
     * "art" sits inside "cartography" and that match would be a coincidence, not a name. */
    const matched = rowWords.filter((word) => pageWords.has(word)
        || (isUnspaced(word) && word.length >= 2 && pageJoined.includes(word))
        /* An apostrophe or a hyphen is punctuation to one writer and nothing to another: the row
         * says "Formation dexcellence", the page says "Formation d'excellence". A word this long
         * found inside the page's text with its punctuation removed is the same word. Short words
         * are excluded: "art" sits inside "cartography" and "data" inside "metadata", and those
         * are coincidences rather than names. */
        || (word.length >= 6 && pageJoined.includes(word)));
    const rowUrl = urlKey(identity.url);
    const address = Boolean(rowUrl) && (urlKey((page && page.canonical) || '') === rowUrl
        || urlKey((page && page.finalUrl) || '') === rowUrl);
    const acronym = providerAcronym(identity.provider);
    /* A provider is named when every word of its name is on the page, or when the longest word of
     * it is: a catalogue row says "Universidade Agostinho Neto" and the page is titled in English,
     * so demanding every word would refuse a page that names the provider in its own language. The
     * longest word is the one that is a name; "university" is not. */
    const longestProviderWord = provider.reduce((longest, word) => (word.length > longest.length ? word : longest), '');
    const namesProvider = (provider.length > 0 && provider.every((word) => pageWords.has(word)))
        || (Boolean(acronym) && pageWords.has(acronym))
        || (longestProviderWord.length >= 5 && pageWords.has(longestProviderWord));
    /* The provider named in the page's own title, as opposed to anywhere in its headings. A
     * cloaked document keeps the site's header and drops the title it was served under, so a
     * heading is the one place the provider's name survives an attack; the title is the page's own
     * statement of what it is. */
    const titleWords = new Set(words(pageTitle));
    const providerInTitle = provider.length > 0 && provider.every((word) => titleWords.has(word));
    /* The row's own words for the kind of thing it is (a diploma, a master's, a postgraduate
     * programme). They never say which one, and they are what lets a lone match be corroborated by
     * the page agreeing about the kind of thing the row is. */
    const kindNamed = words(identity.title).some((word) => GENERIC.has(word) && pageWords.has(word));

    /* A lone matched word is not enough on its own: a page that happens to carry one word of the
     * row's title can be about something else entirely, which is how a document titled "...
     * Postgrados ..." would name a Chilean postgraduate row. One match passes when the page
     * corroborates it: it names the provider, by its name, by the longest word of that name or by its
     * initials, or it names the kind of thing the row is. Two matches, or half the row's words, still
     * pass alone. The price is measured and written in MEASURED above: 32 rows whose page stated one
     * word of their title and never named the provider now keep what they had instead of being
     * filled from it. */
    const title = matched.length >= 2
        || (matched.length === 1 && (namesProvider || kindNamed));

    const evidence = { title, address, provider: namesProvider, providerInTitle };

    if (title) {
        return { ok: true, verdict: 'pass', reason: `the page names ${matched.slice(0, 4).join(', ')}`, matched, rowWords, evidence };
    }
    if (address && providerInTitle) {
        return { ok: true, verdict: 'pass', reason: 'the page answered at the row\'s own address and names the provider in its title', matched, rowWords, evidence };
    }
    if (!rowWords.length) {
        return { ok: false, verdict: 'hold', reason: 'the row title has no distinctive word to compare with the page', matched, rowWords, evidence };
    }
    if (!pageWords.size) {
        return { ok: false, verdict: 'hold', reason: 'the page states no title or heading', matched, rowWords, evidence };
    }
    const saw = [pageTitle].concat(headings).filter(Boolean).join(' | ').slice(0, 160);
    return {
        ok: false,
        verdict: 'fail',
        reason: `the page names none of the row's words (${rowWords.slice(0, 4).join(', ')}); it says "${saw}"`,
        matched,
        rowWords,
        evidence,
    };
}

/** A stored page read (database/registry/page-reads/*.json) judged against its row. */
function judgePageRecord(record, row) {
    const source = record || {};
    return judgePageIdentity({
        pageTitle: source.pageTitle || source.title || '',
        headings: source.headings || [],
        canonical: source.canonical || '',
        finalUrl: source.finalUrl || source.url || '',
        url: source.url || '',
    }, row);
}

module.exports = {
    judgePageIdentity,
    judgePageRecord,
    pageIdentityEvidence,
    distinctiveWords,
    providerWords,
    providerAcronym,
    registrableDomain,
    sameSite,
    urlKey,
    hostOf,
    fold,
    words,
};
