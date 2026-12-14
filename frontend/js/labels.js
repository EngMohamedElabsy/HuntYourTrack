/* HuntYourTrack · the one place a stored value becomes words a person reads.
 *
 * The data files keep values the way a database keeps them: `fulltime_permanent`,
 * `individual_publisher`, `ar`, `Other / not recorded`, `approved_permanent`, a timestamp with a
 * `T` and a `Z` in it. Those are the right values for filtering and for the data path, and the
 * wrong words to put on a card. Each surface used to decide for itself what to print, so one card
 * said "Full-time", the next said "FullTime" and the third said "fulltime_permanent" — same field,
 * three answers, because the formatter covered some values and not the rest.
 *
 * So every surface asks this file instead. Nothing here filters, drops or rewrites data: the raw
 * value is still on the row and still on the <option> value, and only the words change.
 *
 * The rules, in the order they are applied:
 *   1. A field with a known vocabulary gets a map (employment type, provider type, region,
 *      language code, approval state). A map is exhaustive over the values the data actually
 *      holds; a value nobody anticipated falls through to the rules below rather than printing raw.
 *   2. A stored token (`fulltime_permanent`, `ai-deeplearning`, `computers-ai`) is split into
 *      words and title-cased, with the acronyms and joined-up words the catalog really uses.
 *   3. Text a person already wrote ("Mid-Senior Level", "North America") is left alone.
 *   4. A value that means "there is nothing here" (`null`, `undefined`, `N/A`, `not recorded`,
 *      `Other / not recorded`, an empty string) becomes an empty string, so the caller omits the
 *      row instead of printing a dash. A caller that must keep the line prints its own sentence
 *      ("Type not stated") — that sentence is never a raw value.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HYT_LABELS = api;
}(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  /* Values that carry no information. Compared lower-cased and trimmed, so `NULL`, `null` and
     ` Not recorded ` are the same answer. `other` is here because a bare "other" is a bucket in
     the data, not a thing to print; a surface that needs it says what it is counting. */
  var EMPTY = ['', 'null', 'undefined', 'nan', 'n/a', 'n.a.', 'na', 'none', 'nil', '-', '--', '\u2014',
    '\u2013', '?', 'unknown', 'not known', 'not recorded', 'not stated', 'not specified',
    'not applicable', 'other / not recorded', 'tbd', 'to be confirmed'];
  /* `other` is NOT in that list: the provider registry stores it as a real type, and "Other type" is
     what a reader gets for it. Where a bare "other" is a bucket in a chart, the chart names the
     bucket itself ("Other types"). */

  function isBlank(v) {
    if (v === null || v === undefined) return true;
    var s = String(v).trim().toLowerCase();
    return EMPTY.indexOf(s) >= 0;
  }

  /* The stored value as text, or '' when there is nothing to print. Numbers and booleans are not
     labels: a boolean reaching a label is a defect in the caller, so it prints nothing here. */
  function raw(v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'boolean' || typeof v === 'number') return '';
    var s = String(v).trim();
    return isBlank(s) ? '' : s;
  }

  /* Acronyms and joined-up words the catalog really uses. Everything else is title-cased word by
     word, so `fulltime_permanent` reads "Fulltime permanent" rather than "Fulltime_permanent". */
  var LABEL_WORDS = {
    ai: 'AI', ml: 'ML', nlp: 'NLP', sql: 'SQL', api: 'API', apis: 'APIs', ui: 'UI', ux: 'UX',
    iot: 'IoT', aws: 'AWS', gcp: 'GCP', css: 'CSS', html: 'HTML', seo: 'SEO', cad: 'CAD',
    qa: 'QA', ar: 'AR', vr: 'VR', devops: 'DevOps', ios: 'iOS', php: 'PHP', it: 'IT',
    deeplearning: 'Deep Learning', machinelearning: 'Machine Learning', datascience: 'Data Science',
    bigdata: 'Big Data', cloudcomputing: 'Cloud Computing', cybersecurity: 'Cybersecurity',
    fullstack: 'Full Stack', frontend: 'Frontend', backend: 'Backend',
    projectmanagement: 'Project Management', '3d': '3D', fintech: 'FinTech'
  };

  /* `fulltime_permanent` -> "Fulltime permanent", `ai-deeplearning` -> "AI Deep Learning",
     `computers-ai` -> "Computers AI". Text that is already words keeps its own capitals. */
  function labelCase(value) {
    var s = raw(value);
    if (!s) return '';
    return s.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
      .split(' ')
      .map(function (word) {
        if (!word) return '';
        var hit = LABEL_WORDS[word.toLowerCase()];
        if (hit) return hit;
        if (word.length <= 4 && word === word.toUpperCase() && /[A-Z]/.test(word)) return word;
        return word.charAt(0).toUpperCase() + word.slice(1);
      })
      .join(' ');
  }

  /* ── tracks and faculties ─────────────────────────────────────────────────
     A track is a slug. These are the names the track and discipline filters print, so a card, a
     chart and the filter that produced it cannot disagree about what a track is called. */
  var TRACK_LABEL = {
    general: 'General',
    business: 'Business',
    fintech: 'FinTech & Finance',
    'ai-deeplearning': 'AI & Deep Learning',
    design: 'Design',
    'cloud-devops': 'Cloud & DevOps',
    'mechanical-engineering': 'Mechanical Engineering',
    cybersecurity: 'Cybersecurity',
    'software-engineering': 'Software Engineering',
    engineering: 'Engineering',
    health: 'Health',
    'data-science': 'Data Science',
    science: 'Science',
    'medicine-healthcare': 'Medicine & Clinical',
    'corporate-law': 'Corporate Law',
    'digital-marketing': 'Digital Marketing',
    'civil-engineering': 'Civil Engineering',
    'fullstack-web': 'Full-Stack Web',
    'embedded-systems': 'Embedded Systems & IoT',
    'mobile-development': 'Mobile Development',
    'web-development': 'Web Development',
    'graphic-design': 'Graphic Design',
    networking: 'Networking',
    cyberlaw: 'Digital & Corporate Law',
    'video-editing': 'Video Editing & Motion',
    'global-languages': 'Global Languages',
    bioinformatics: 'Bioinformatics',
    'ui-ux-design': 'UI/UX Design',
    'english-communication': 'English & Communication',
    'photoshop-illustration': 'Photoshop & Illustration',
    'public-health': 'Public Health',
    'electrical-engineering': 'Electrical Engineering',
    'renewable-energy': 'Renewable Energy',
    agritech: 'Agritech',
    'sustainable-agriculture': 'Sustainable Agriculture',
    entrepreneurship: 'Entrepreneurship',
    humanities: 'Humanities',
    education: 'Education',
    agriculture: 'Agriculture'
  };

  var FACULTY_LABEL = {
    'computers-ai': 'Programming, AI & Cybersecurity',
    design: 'Graphic Design, Photoshop & Video',
    engineering: 'Engineering (Civil, Mechanical, Electrical)',
    medicine: 'Medicine & Healthcare',
    business: 'Business, Finance & Marketing',
    law: 'Law & Governance',
    agriculture: 'Agriculture & Agritech',
    languages: 'Languages & Communication',
    science: 'Science & Bioinformatics',
    general: 'General',
    health: 'Health',
    data: 'Data',
    commerce: 'Commerce'
  };

  function trackLabel(v) {
    var s = raw(v);
    if (!s) return '';
    var k = s.toLowerCase();
    if (TRACK_LABEL[k]) return TRACK_LABEL[k];
    return labelCase(k);
  }

  function facultyLabel(v) {
    var s = raw(v);
    if (!s) return '';
    var k = s.toLowerCase();
    if (FACULTY_LABEL[k]) return FACULTY_LABEL[k];
    return labelCase(k);
  }

  /* ── who a track is for ───────────────────────────────────────────────────
     One sentence per track, authored once for the track and never per record: the catalog is thin
     (of 10,243 courses 2,584 state an academic level and 1,717 sit on an authored roadmap), so a
     card that had to answer "who is this for" from the row itself answered nothing on most rows.
     Each sentence repeats only what that track's own course descriptions say. A track with no
     line here prints nothing: a guess is worse than a blank, and agriculture holds three rows that
     are not agriculture at all. */
  var TRACK_AUDIENCE = {
    'computers-ai': 'For people building a technical career: programming from first principles, web and app development, artificial intelligence, data and security.',
    business: 'For people running or joining a business: finance, marketing, operations, brand and project work.',
    design: 'For people who shape how things look and work: graphics, 3D modelling, interior and product design.',
    engineering: 'For engineers working on machines, materials and systems, from mechanics and robotics to manufacturing.',
    data: 'For people who work with numbers and evidence: statistics, analysis and handling data that is incomplete or messy.',
    science: 'For people studying the physical and natural world: astronomy, biology, chemistry and the environment.',
    health: 'For people working in health and care: public health, mental health, clinical skills and how care is paid for.',
    medicine: 'For clinicians and researchers: the body, disease, clinical practice and medical research methods.',
    law: 'For people working with rules and agreements: copyright, contract drafting, regulation and public policy.',
    languages: 'For people learning a language, from first characters in Chinese or Korean to English for study and work.',
    commerce: 'For people starting to sell online: digital marketing, e-commerce and the workplace skills around them.',
    general: 'For learners picking up study skills, teaching practice or personal development rather than a job skill.'
  };

  /* The line for the track a row sits in, or '' when the track has none. Only a value this file
     already knows as a track can match, so hand-typed words never pull a sentence off the map. */
  function trackAudience(v) {
    var k = discipline(v);
    return (k && TRACK_AUDIENCE[k]) ? TRACK_AUDIENCE[k] : '';
  }

  /* Is this value a discipline the catalogue keeps, or words a person typed?
     A track or faculty is a slug from a list this file already names, so it can be checked.
     A row an administrator added by hand carries whatever was on the page it was read from -
     "Module One", "Cisco", "Juniors", "Artificial Intelligence" - and a card that printed one
     of those where a track goes would read as a filter value the filters do not offer. So a
     badge is drawn from this test, and a value that fails it is not printed as a discipline. */
  function discipline(v) {
    var k = raw(v).toLowerCase();
    if (!k) return '';
    if (TRACK_LABEL[k]) return k;
    if (FACULTY_LABEL[k]) return k;
    return '';
  }

  /* ── employment type ──────────────────────────────────────────────────────
     The postings carry 32 stored spellings of six kinds of work ("FullTime", "full-time",
     "Contract Full time", "Salaried, full-time", "fulltime_permanent", "Freelance-Remote"...).
     A reader gets seven answers, and they are the same seven the Type filter offers, so a card
     can never say something the filter that produced it does not. The raw value stays on the row
     and on the filter's option value. */
  var JOB_TYPE_GROUPS = [
    ['Full-time', /full[\s_-]*time|permanent|salaried/i],
    ['Part-time', /part[\s_-]*time/i],
    ['Contract', /contract|fixed[\s_-]*term|temporary|temp\b/i],
    ['Internship', /intern/i],
    ['Freelance', /freelance|consult/i],
    ['Remote', /remote/i]
  ];

  /* The group a stored value belongs to, or '' when it matches none of them. This is the filter's
     vocabulary: the Type filter counts with it, so the buckets on the board and the words on a
     card come from one list. */
  function jobTypeGroup(v) {
    var s = raw(v);
    if (!s) return '';
    for (var i = 0; i < JOB_TYPE_GROUPS.length; i++) {
      if (JOB_TYPE_GROUPS[i][1].test(s)) return JOB_TYPE_GROUPS[i][0];
    }
    return '';
  }

  /* What a card prints. The group when the posting falls in one; otherwise the posting's own word,
     title-cased ("Scholarship"), rather than "not stated", which would be a claim the posting never
     made. A value that is nothing at all prints nothing, and the caller omits the row. */
  function jobType(v) {
    var s = raw(v);
    if (!s) return '';
    return jobTypeGroup(s) || labelCase(s);
  }

  /* The same label, with the sentence a caller prints when the posting states no type at all. */
  function jobTypeLabel(v) {
    return jobType(v) || 'Type not stated';
  }

  /* Where the work happens. A row that does not carry the boolean has not said, and saying "On
     site" for it would be a claim the posting never made. */
  function workplace(v) {
    if (v === true) return 'Remote';
    if (v === false) return 'On site';
    return '';
  }

  /* The board's own experience level, in one spelling: "Entry level" and "Entry Level" are the
     same rung. "Not Applicable" is the source saying it has no level for this posting, so the row
     is left out instead of printed. */
  function experience(v) {
    var s = raw(v);
    if (!s) return '';
    if (/^not applicable$/i.test(s)) return '';
    return labelCase(s);
  }

  var LANGUAGE_CODE = {
    ar: 'Arabic', en: 'English', fr: 'French', de: 'German', es: 'Spanish', it: 'Italian',
    pt: 'Portuguese', ru: 'Russian', zh: 'Chinese', ja: 'Japanese', ko: 'Korean', tr: 'Turkish',
    hi: 'Hindi', id: 'Indonesian', nl: 'Dutch', pl: 'Polish', sv: 'Swedish', fa: 'Persian',
    he: 'Hebrew', uk: 'Ukrainian', el: 'Greek', cs: 'Czech', ro: 'Romanian', hu: 'Hungarian'
  };

  function language(v) {
    var s = raw(v);
    if (!s) return '';
    var k = s.toLowerCase();
    if (LANGUAGE_CODE[k]) return LANGUAGE_CODE[k];
    if (/^[a-z]{2}(-[a-z]{2})?$/.test(k)) return k.split('-')[0].toUpperCase();
    return labelCase(s);
  }

  /* The provider registry's own types. `individual_publisher` and `other` are stored values; the
     reader gets "Individual publisher" and "Other type". */
  var PROVIDER_TYPE = {
    university: 'University',
    company: 'Company',
    individual_publisher: 'Individual publisher',
    individual: 'Individual',
    other: 'Other type'
  };

  function providerType(v) {
    var s = raw(v);
    if (!s) return '';
    var hit = PROVIDER_TYPE[s.toLowerCase()];
    if (hit) return hit;
    return labelCase(s);
  }

  /* A place name that names an area rather than a country.
   *
   * The catalogue stores both in one field: "United States" and "North America" arrive in the same
   * `region` column, and the job feed stores the same mix in `country`. A surface that prints a
   * country column or draws a country chart has to be able to tell the two apart, or a continent
   * sits in a list of countries and a reader has to guess which it is. Exact matches only: "South
   * Sudan", "North Korea" and "South Africa" are countries and must not match by prefix.
   *
   * A stored value the module does not know is treated as a country, because guessing that an
   * unrecognised name is an area is the worse error. */
  var AREAS = ['africa', 'asia', 'europe', 'north america', 'south america', 'central america',
    'latin america', 'latin america & caribbean', 'caribbean', 'oceania', 'antarctica', 'eurasia',
    'middle east', 'middle east & north africa', 'north africa', 'sub-saharan africa', 'east asia',
    'south asia', 'southeast asia', 'south-east asia', 'central asia', 'west asia', 'mena', 'apac',
    'emea', 'nordics', 'gcc', 'remote', 'remote / global', 'global', 'worldwide', 'online'];

  function isRegionName(v) {
    var s = raw(v);
    return !!s && AREAS.indexOf(s.toLowerCase()) >= 0;
  }

  /* A region the registry could not place is stored as "Other / not recorded". That is not a
     place, so it prints nothing and the caller omits the row. A real region keeps its name. */
  function region(v) {
    var s = raw(v);
    if (!s) return '';
    if (/other\s*\/\s*not recorded|not recorded|unrecorded/i.test(s)) return '';
    return labelCase(s);
  }

  /* Approval and moderation states, stored as `approved_permanent`, `approved_once`, `revoked`. */
  var STATUS = {
    approved_permanent: 'Approved permanently',
    approved_once: 'Approved once',
    revoked: 'Revoked',
    pending: 'Pending',
    submitted: 'Submitted',
    shortlisted: 'Shortlisted',
    accepted: 'Accepted',
    rejected: 'Rejected',
    suspended: 'Suspended',
    active: 'Active',
    closed: 'Closed',
    live: 'Live',
    draft: 'Draft'
  };

  function statusLabel(v) {
    var s = raw(v);
    if (!s) return '';
    var hit = STATUS[s.toLowerCase().replace(/\s+/g, '_')];
    if (hit) return hit;
    return labelCase(s);
  }

  /* ── dates ────────────────────────────────────────────────────────────────
     The data stores `2026-12-08`, and the collectors store `2026-12-08T18:09:58.157Z`. Both are
     printed the way a person writes a date. An unreadable value prints nothing, so the caller
     omits the line rather than showing the raw string. */
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function toDate(v) {
    var s = raw(v);
    if (!s) return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (!/^\d{4}-\d{2}-\d{2}T/.test(s)) return null;
    var d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }

  /* "8 Dec 2026" */
  function date(v) {
    var d = toDate(v);
    if (!d) return '';
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }

  /* "8 Dec 2026, 18:09" — for a stamp that answers "when did this run". */
  function dateTime(v) {
    var d = toDate(v);
    if (!d) return '';
    var hh = String(d.getHours()).padStart(2, '0');
    var mm = String(d.getMinutes()).padStart(2, '0');
    return date(v) + ', ' + hh + ':' + mm;
  }

  /* "2026-01" -> "Jan 2026", for a month on a chart's axis. */
  function month(v) {
    var s = raw(v);
    if (!s) return '';
    var m = /^(\d{4})-(\d{2})/.exec(s);
    if (!m) return '';
    var idx = Number(m[2]) - 1;
    if (idx < 0 || idx > 11) return '';
    return MONTHS[idx] + ' ' + m[1];
  }

  /* The general case, for a value nobody has classified: a stored token is split into words, text a
     person wrote is left alone, and a value that says nothing prints nothing. A caller that needs a
     field-specific map uses the map above instead; this is the net under the maps. */
  function text(v) {
    var s = raw(v);
    if (!s) return '';
    /* a stored token, or a bare lower-case word ("revoked", "internship") that is a value rather
       than a sentence, is printed as words; text that already reads as a person wrote it is left
       exactly as it is */
    if (isRawLabel(s) || /^[a-z][a-z ]*$/.test(s)) return labelCase(s);
    return s;
  }

  /* ── the guard's own question ─────────────────────────────────────────────
     A label a person reads never contains a stored token: no `snake_case`, no `all_lower_underscore`
     run. The test suite and the page-level spec both ask this, so a surface that starts printing a
     raw field again fails before it ships. Hyphens are not included: "Full-Stack Web" and
     "e-learning" are written words. */
  function isRawLabel(text) {
    var s = String(text == null ? '' : text);
    if (/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/.test(s)) return true;
    return false;
  }

  /* ── what a course costs ────────────────────────────────────────────────
     A course is priced by its row and by nothing else. The row carries isFree: true, false or
     null, and true has two meanings that a reader needs told apart:

       - the platform's own pages state that its courses are free, so the course is free and there
         is nothing to buy. It prints "Free".
       - the row is marked free but its platform is not one of those, which is the audit case: the
         teaching is free and the certificate is not. It prints "Free to audit".

     The list below is the second half of database/registry/free-platforms.json, which names the page
     each platform's claim rests on and is what tests/free-claims.test.js holds the catalogue to. The
     two lists are compared there, so a platform added to one and not the other fails a test instead
     of changing a page's words silently. */
  var FREE_PLATFORMS = ['MIT OpenCourseWare', 'OpenLearn', 'Microsoft Learn', 'edX / Harvard CS50',
    'Cisco NetAcad', 'Edraak', 'University of Helsinki'];

  /* Which kind of free this row is: 'course', 'audit', or '' when the row claims nothing. */
  function freeBasis(item) {
    if (!item || item.isFree !== true) return '';
    return FREE_PLATFORMS.indexOf(String(item.platform == null ? '' : item.platform).trim()) >= 0
      ? 'course' : 'audit';
  }

  /* The cost in the words the row supports. A row with no verdict prints nothing rather than a
     guess: an empty field is not "Paid", and it is not "Free" either. */
  function cost(item) {
    if (!item || typeof item !== 'object') return '';
    if (item.isFree === false) return 'Paid';
    var basis = freeBasis(item);
    if (basis === 'course') return 'Free';
    if (basis === 'audit') return 'Free to audit';
    return '';
  }

  return {
    isBlank: isBlank,
    raw: raw,
    labelCase: labelCase,
    trackLabel: trackLabel,
    facultyLabel: facultyLabel,
    discipline: discipline,
    trackAudience: trackAudience,
    jobType: jobType,
    jobTypeGroup: jobTypeGroup,
    jobTypeLabel: jobTypeLabel,
    workplace: workplace,
    experience: experience,
    language: language,
    providerType: providerType,
    region: region,
    isRegionName: isRegionName,
    AREAS: AREAS,
    statusLabel: statusLabel,
    text: text,
    date: date,
    dateTime: dateTime,
    month: month,
    isRawLabel: isRawLabel,
    cost: cost,
    freeBasis: freeBasis,
    /* exported for the test that keeps the maps honest against the shipped data */
    EMPTY: EMPTY,
    FREE_PLATFORMS: FREE_PLATFORMS,
    TRACK_LABEL: TRACK_LABEL,
    FACULTY_LABEL: FACULTY_LABEL,
    JOB_TYPE_GROUPS: JOB_TYPE_GROUPS,
    STATUS: STATUS
  };
}));
