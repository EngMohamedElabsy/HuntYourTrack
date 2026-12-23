'use strict';
/**
 * Deterministic CV analysis: skill matching against the catalogue's own skill
 * vocabulary, then posting ranking weighted by how rare each skill is.
 *
 * No model calls, no randomness. The same CV text always produces the same
 * profile and the same order, which is what makes the result explainable.
 */

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'you', 'your', 'our', 'are', 'will', 'have', 'has', 'had', 'that', 'this',
  'from', 'not', 'but', 'all', 'can', 'who', 'its', 'their', 'they', 'a', 'an', 'of', 'to', 'in', 'on',
  'at', 'as', 'be', 'or', 'by', 'we', 'is', 'it', 'if', 'about', 'into', 'over', 'more', 'than', 'then',
  'them', 'there', 'these', 'those', 'was', 'were', 'been', 'being', 'such', 'also', 'may', 'must',
]);

// Skills that are real but collide with ordinary English words. They only count
// when the CV writes them the way the skill is written, or when the line they
// sit on already contains two other recognised skills (a skills line).
const AMBIGUOUS = new Set(['r', 'c', 'go', 'ai', 'ml', 'bi', 'it', 'hr', 'qa', 'os', 'ui', 'ux', 'ar', 'vr', 'db']);

/* Words that sit in a skills field but are not skills: an internship record lists
 * "Internship", and a CV that says "summer internship" would otherwise be credited
 * with it. Kept deliberately short - a term only belongs here when it names no skill
 * at all. */
const NOT_A_SKILL = new Set([
  'internship', 'internships', 'intern', 'interns', 'job', 'jobs', 'hiring', 'career', 'careers',
  'remote', 'onsite', 'hybrid', 'full time', 'part time', 'entry level',
  /* Who a course is for, not what it teaches. The catalogue lists "Students" and
   * "Associate" as skills on some course rows, and without this a CV line reading
   * "Probe Student" came back with Students as a recognised skill - a missed skill
   * is an omission, but an invented one turns up as evidence in the matches. */
  'student', 'students', 'student & early professional', 'student & early professionals',
  'associate', 'associates', 'early career',
]);

/* Job families and org functions, which the catalogue lists as course skills and which a
 * CV therefore came back credited with: a CV that said "software engineering" in a
 * sentence was shown Engineering as a skill it had. The test is not "does a course tag
 * itself with it" - a Backend Development course tags itself Backend - it is "would a
 * person write it under Skills on a CV": React yes, Backend no.
 *
 * Each entry carries its reason, so the next person sees why it is out rather than adding
 * it back. Named capabilities that merely contain one of these words stay: "portfolio
 * management", "risk management", "ui design", "circuit design", "business operations"
 * and "equity research" are all still skills, because they name what the person can do.
 *
 * This is one list, not a display filter: the vocabulary it removes a word from is the
 * same one findSkills reads, so a word here cannot be found in a CV or credited against a
 * posting that lists it. That is deliberate - the alternative is a word that counts for
 * the score but is hidden from the reader, which is the invisible arithmetic this page is
 * built not to do. What it changes on a real CV is measured in the patch that added it. */
const ROLE_NOUNS = new Map([
  ['engineering', 'a discipline; the CV says it in a sentence, not under Skills'],
  ['backend', 'a tier of a system and a job family; the capabilities behind it are the skills'],
  ['frontend', 'the same, on the other side of the request'],
  ['development', 'a function; the languages and frameworks are the skills'],
  ['design', 'a function; "ui design" and "circuit design" stay, because they name what is designed'],
  ['management', 'a function; "portfolio management" and "risk management" stay'],
  ['research', 'a function; "equity research" stays'],
  ['strategy', 'a function of the business, not a capability of the person'],
  ['corporate', 'an adjective describing who the work is for'],
  ['tech', 'the industry, shortened; not a skill'],
  ['operations', 'a function; "business operations" stays as the named capability'],
  ['operation', 'the catalogue writes the singular too'],
]);
/* Capabilities, not subjects. A course can be about Kubernetes, because there is only one
 * thing that word means; a course cannot be about "Scripting", because there are as many
 * scriptings as there are things to script, and the catalogue's only course naming it
 * teaches Unreal Engine Blueprints. A gap that says "no course teaches this specifically"
 * is a finding a student can act on; a gap filled with one vendor's version of a general
 * capability sends them to spend two hours on the wrong thing.
 *
 * So a course is offered only when the skill names a product or a named practice AND the
 * course's own title names it. These are the words that are never offered a course, with
 * the reason each is here rather than in the catalogue. */
const GENERIC_CAPABILITIES = new Map([
  ['scripting', 'bash, PowerShell, Lua and Blueprint are all scripting; a course in one is not a course in the other'],
  ['automation', 'automation of what, with which tool; the tools are the skill'],
  ['analytics', 'a practice, not a subject: business analytics, web analytics and log analytics share a word'],
  ['commissioning', 'a construction stage, taught inside a discipline rather than on its own'],
  ['evaluations', 'every discipline evaluates something; the something is the skill'],
  ['incident response', 'a process; the tools it uses (SIEM, Splunk) are the skills'],
  ['networking', 'a field with a dozen specialisms inside it'],
  ['debugging', 'a habit every developer has, not a subject with a course'],
  ['dashboards', 'a format; the tool that draws them (Tableau, Power BI) is the skill'],
  ['data pipelines', 'a pattern; the tools that run them (Airflow, dbt, Kafka) are the skills'],
]);

/* The languages this product can send a student to read. The reader is an Egyptian student
 * reading English and Arabic: pages/student.html already carries that preference list for the
 * recommended courses (PREFERRED_LANGS), and the gap finder had none, so a TensorFlow gap on a
 * real CV was answered with "Intro to TensorFlow em Português Brasileiro". A course taught in
 * one of these two languages is an offer; a course taught in another is not an offer at all,
 * and the gap says so in words rather than sending the student to a video they cannot follow.
 *
 * A row that states no language keeps its place. 1,352 of the catalogue's 10,063 rows state
 * none, and refusing them would be a guess in the other direction: the field is missing, not
 * foreign. */
const COURSE_LANGUAGES = new Set(['', 'en', 'eng', 'english', 'ar', 'ara', 'arabic']);

function languageOffered(course) {
  return COURSE_LANGUAGES.has(String((course && course.language) || '').trim().toLowerCase());
}

/* The languages the reader declares on their own CV.
 *
 * The check refused courses in other languages for its own gap finder but never asked what the
 * reader can read: COURSE_LANGUAGES above is the product's assumption (English and Arabic), which
 * is a default, not a fact about anybody. So a reader who states English and Arabic on their CV was
 * still shown a Spanish course by the recommendations, because nothing had ever read the line that
 * said what they can use.
 *
 * This reads a Languages section - the heading, then the line or lines under it - and the inline
 * "Languages: English (native), Arabic (fluent)" form. Only names that appear inside such a section
 * count, so the word "English" in a sentence about a project does not declare anything. A CV with
 * no languages section returns nothing, and the caller says the default is being assumed rather
 * than pretending the CV answered. */
const LANGUAGE_NAMES = ['English', 'Arabic', 'French', 'Spanish', 'German', 'Italian', 'Portuguese',
  'Chinese', 'Japanese', 'Korean', 'Russian', 'Turkish', 'Hindi', 'Hebrew', 'Greek', 'Polish',
  'Ukrainian', 'Indonesian', 'Catalan', 'Dutch'];

function extractLanguages(text) {
  const src = String(text || '');
  const HEADING = /(?:^|\n)[ \t]*(?:language(?:s)?(?:\s+skills)?|langues|idiomas|sprachen|اللغات)[ \t]*:?[ \t]*\n?/gi;
  const NEXT_SECTION = /^(?:experience|education|skills|projects|certifications?|work history|employment|summary|profile|awards|interests|references|الخبرات|التعليم|المهارات)\b/i;
  const scopes = [];
  let m;
  while ((m = HEADING.exec(src)) !== null) {
    const after = src.slice(m.index + m[0].length);
    const inline = /^[^\n]{0,200}$/.exec(after);
    if (inline && inline[0].trim()) scopes.push(inline[0]);
    const rest = after.split(/\n[ \t]*\n/)[0].split('\n').slice(0, 12);
    const block = [];
    rest.forEach(function (line) {
      if (NEXT_SECTION.test(line.trim())) return;
      block.push(line);
    });
    if (block.length) scopes.push(block.join(' '));
  }
  const found = [];
  scopes.forEach(function (scope) {
    LANGUAGE_NAMES.forEach(function (name) {
      if (found.indexOf(name) >= 0) return;
      if (new RegExp('\\b' + name + '\\b', 'i').test(scope)) found.push(name);
    });
  });
  return found;
}

/** The language a refused course is taught in, for the sentence that refuses it. */
function languageName(course) {
  const raw = String((course && course.language) || '').trim();
  return raw ? raw.toLowerCase() : 'another language';
}

/* Abbreviations the catalogue writes both ways. A posting that asks for "ML" and a CV
 * that says "machine learning" are talking about the same thing, and saying otherwise
 * makes the report look wrong to the person reading it. */
const ALIASES = new Map([
  ['ml', 'machine learning'],
  // the same platform under the name a posting uses and the name a course uses
  ['gcp', 'google cloud'],
  ['google cloud platform', 'google cloud'],
  ['amazon web services', 'aws'],
  ['nodejs', 'node.js'],
  ['node js', 'node.js'],
  ['reactjs', 'react'],
  ['react.js', 'react'],
  ['k8s', 'kubernetes'],
  ['postgres', 'postgresql'],
]);

/* Terms a posting asks for that a course description states in words rather than in a
 * skill list. The finder will not search a short or ambiguous term in prose ("go" and "r"
 * sit in every other sentence), so each term that needs one is given the phrases that
 * actually mean it here. Every phrase below was checked against the catalogue: it appears
 * in a course description that is about that thing, and nothing else is mapped.
 *
 * Deliberately absent, because no course description means them: EPC, MEP, PLC, EVM, ISO,
 * TLS, WAF, and SAP (the only "SAP" in the catalogue is an AWS exam code, SAP-C02). */
const PROSE_ALIASES = new Map([
  ['crm', ['crm', 'customer relationship management', 'salesforce']],
  ['qa', ['quality assurance', 'software testing']],
  ['cad', ['autocad', 'computer-aided design', 'computer aided design']],
  ['git', ['git', 'version control']],
  ['dns', ['dns', 'domain name system']],
  ['rag', ['retrieval-augmented generation', 'retrieval augmented generation', 'vector database']],
  ['hse', ['hse', 'health, safety and environment']],
  ['soc', ['security operations center', 'security operations centre', 'soc analysts']],
  ['qc', ['quality control']],
  ['r', ['r programming']],
  ['nlp', ['natural language processing', 'nlp']],
  ['go', ['go programming']],
  ['cdn', ['cdn']],
  ['vue', ['vue.js']],
  ['c++', ['c++']],
  ['iac', ['infrastructure as code', 'iac']],
  ['jwt', ['jwt']],
  ['cnn', ['convolutional neural network', 'cnn']],
  ['dbt', ['dbt']],
]);

function canonicalSkill(key) {
  return ALIASES.get(key) || key;
}

function normSkill(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.,;:]+$/, '');
}

function looseKey(value) {
  return normSkill(value).replace(/[^a-z0-9+#]/g, '');
}

function singular(key) {
  if (key.length > 3 && key.endsWith('s') && !key.endsWith('ss')) return key.slice(0, -1);
  return key;
}

/** A CV saying "REST API" covers a posting that asks for "REST APIs", and one that
 * says "machine learning" covers a posting that asks for "ML". */
function keyMatches(cvKeys, key) {
  if (cvKeys.has(key) || cvKeys.has(singular(key)) || cvKeys.has(`${key}s`)) return true;
  const canon = canonicalSkill(key);
  return canon !== key && (cvKeys.has(canon) || cvKeys.has(singular(canon)) || cvKeys.has(`${canon}s`));
}

function tokenizeLine(line) {
  return String(line).match(/[A-Za-z0-9][A-Za-z0-9+#./_-]*/g) || [];
}

function isAmbiguous(key) {
  return key.length <= 2 || AMBIGUOUS.has(key);
}

/** Build the lookup the matcher uses from every skill the catalogue knows. */
function buildVocabulary(skillLists) {
  const counts = new Map();
  for (const list of skillLists) {
    for (const skill of list || []) {
      const key = normSkill(skill);
      if (!key || key.length > 60 || NOT_A_SKILL.has(key) || ROLE_NOUNS.has(key)) continue;
      const entry = counts.get(key) || { display: String(skill).trim(), n: 0 };
      entry.n += 1;
      counts.set(key, entry);
    }
  }
  const byKey = new Map();
  const byLoose = new Map();
  let maxTokens = 1;
  for (const [key, entry] of counts) {
    byKey.set(key, entry.display);
    const words = key.split(' ').length;
    if (words > maxTokens) maxTokens = words;
    if (words === 1) {
      const loose = looseKey(key);
      if (loose.length > 1 && !byLoose.has(loose)) byLoose.set(loose, entry.display);
    }
  }
  // "css3" and "html5" are how the catalogue writes CSS and HTML; a CV writes
  // the plain name, so the plain name resolves to the catalogue's skill.
  for (const [key, display] of [...byKey.entries()]) {
    const base = key.replace(/[0-9]+$/, '').trim();
    if (base && base !== key && base.length >= 2 && !byKey.has(base)) byKey.set(base, display);
    // "REST APIs" in a posting and "REST API" in a CV are the same skill
    const single = singular(key);
    if (single !== key && !byKey.has(single)) byKey.set(single, display);
  }
  return { byKey, byLoose, maxTokens: Math.min(maxTokens, 5), size: byKey.size };
}

/**
 * Find the vocabulary skills that appear in the CV. Matching is token based, so
 * "Java" cannot match "JavaScript" and "R" cannot match every word with an r in
 * it.
 */
function findSkills(text, vocab, onFound) {
  const found = new Map();
  for (const line of String(text || '').split('\n')) {
    const rawTokens = tokenizeLine(line);
    if (!rawTokens.length) continue;
    const normTokens = rawTokens.map((t) => t.toLowerCase());
    const candidates = [];

    for (let i = 0; i < normTokens.length; i += 1) {
      const token = normTokens[i];
      const loose = looseKey(token);
      const display = vocab.byKey.get(token) || (loose.length > 1 ? vocab.byLoose.get(loose) : null);
      if (display) candidates.push({ key: normSkill(display), display, raw: rawTokens[i] });
    }
    for (let n = 2; n <= vocab.maxTokens; n += 1) {
      for (let i = 0; i + n <= normTokens.length; i += 1) {
        const phrase = normTokens.slice(i, i + n).join(' ');
        const display = vocab.byKey.get(phrase);
        if (display) candidates.push({ key: normSkill(display), display, raw: rawTokens.slice(i, i + n).join(' ') });
      }
    }
    if (!candidates.length) continue;

    const plain = candidates.filter((c) => !isAmbiguous(c.key));
    for (const candidate of candidates) {
      let accept = true;
      if (isAmbiguous(candidate.key)) {
        const written = candidate.raw;
        const sameCase = written === candidate.display || (written === written.toUpperCase() && written.length <= 3);
        accept = sameCase || plain.length >= 2;
      }
      if (accept && !found.has(candidate.key)) {
        found.set(candidate.key, candidate.display);
        // The caller may want each skill at the moment it is found, in the order the
        // document yields them; that is what the streaming route reports.
        if (onFound) onFound(candidate.display, found.size);
      }
    }
  }
  return found;
}

function extractYears(text) {
  const matches = [...String(text || '').matchAll(/(\d{1,2})(?:\s*\+)?\s*(?:years?|yrs?)\b/gi)]
    .map((m) => Number(m[1]))
    .filter((n) => Number.isFinite(n) && n >= 0 && n <= 60);
  if (!matches.length) return null;
  return Math.max(...matches);
}

function extractEducation(text) {
  const lines = String(text || '')
    .split('\n')
    .map((l) => l.replace(/^[\u2022\u00b7\-*\u2013\u2014\s]+/, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const re = /\b(bachelor|master|b\.?sc|m\.?sc|ph\.?d|doctorate|diploma|degree|university|college|institute|faculty of|school of)\b/i;
  const out = [];
  for (const line of lines) {
    if (line.length < 6 || line.length > 160) continue;
    if (!re.test(line)) continue;
    if (out.some((x) => x.toLowerCase() === line.toLowerCase())) continue;
    out.push(line);
    if (out.length === 5) break;
  }
  return out;
}

/** Posting skills normalised once, so ranking and gaps agree on the keys. */
function normalisePostings(postings) {
  return postings.map((p) => {
    const seen = new Set();
    const skills = [];
    for (const skill of p.skills || []) {
      const key = normSkill(skill);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      skills.push({ key, display: String(skill).trim() });
    }
    return { ...p, skills };
  });
}

function buildIdf(postings) {
  const df = new Map();
  for (const posting of postings) {
    for (const skill of posting.skills) df.set(skill.key, (df.get(skill.key) || 0) + 1);
  }
  const n = Math.max(postings.length, 1);
  return (key) => Math.log(1 + n / (1 + (df.get(key) || 0)));
}

/**
 * Score every posting against the CV skills. A posting that carries no skills
 * cannot be compared with the CV, so it is reported as unknown rather than
 * scored on a guess: the title of a role is not a list of what it asks for.
 */
function rankPostings(postings, cvSkills, idf) {
  const cvKeys = new Set();
  for (const key of cvSkills.keys()) {
    cvKeys.add(key);
    cvKeys.add(canonicalSkill(key));
  }
  // A posting that lists one skill should not outrank one that lists ten and
  // matches six of them, so the ordering uses a smoothed fit: coverage against
  // the posting's own weight plus the weight of a typical posting.
  let weightSum = 0;
  let weightCount = 0;
  for (const posting of postings) {
    if (!posting.skills.length) continue;
    let total = 0;
    for (const skill of posting.skills) total += idf(skill.key);
    weightSum += total;
    weightCount += 1;
  }
  const typicalWeight = weightCount ? weightSum / weightCount : 1;

  return postings.map((posting) => {
    if (!posting.skills.length) {
      // Nothing on the posting to compare against: no score, and the reason says
      // so. These rows are counted and reported, never ranked.
      return { posting, score: null, fit: null, weighted: null, basis: 'unknown', matched: [], missing: [] };
    }
    let total = 0;
    let matchedWeight = 0;
    const matched = [];
    const missing = [];
    for (const skill of posting.skills) {
      const weight = idf(skill.key);
      total += weight;
      if (keyMatches(cvKeys, skill.key)) {
        matchedWeight += weight;
        matched.push(skill.display);
      } else {
        missing.push(skill.display);
      }
    }
    // score is the plain share of the skills this posting lists that the CV
    // shows, so the percentage always equals the skills listed beside it;
    // fit is the same overlap weighted by how rare each skill is, smoothed by
    // the weight of a typical posting, and decides which postings are shown.
    const listed = matched.length + missing.length;
    const score = listed > 0 ? matched.length / listed : 0;
    const fit = total > 0 ? matchedWeight / (total + typicalWeight) : 0;
    return { posting, score, fit, weighted: total > 0 ? matchedWeight / total : 0, basis: 'skills', matched, missing };
  });
}

function reasonFor(row) {
  if (row.basis === 'unknown') {
    return 'This posting lists no skills, so there is nothing to compare with the CV: its fit is unknown, not guessed.';
  }
  const total = row.matched.length + row.missing.length;
  const matched = row.matched.length;
  const missing = row.missing;
  if (!total) return 'This posting lists no skills to compare against.';
  if (!missing.length) return `Matches all ${total} skill${total === 1 ? '' : 's'} this posting asks for.`;
  const shown = missing.slice(0, 3);
  const rest = missing.length - shown.length;
  const list = shown.length === 1 ? shown[0] : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
  return `Matches ${matched} of the ${total} skills this posting asks for; missing ${list}${rest > 0 ? ` and ${rest} more` : ''}.`;
}

/**
 * Skills the postings the CV nearly matches ask for and the CV does not show,
 * each with the catalogue course that teaches it and the evidence it rests on.
 * When nothing in the catalogue teaches the skill, the gap says so and carries no
 * course rather than the nearest one.
 */
function buildGaps(ranked, idf, courseFinder, limit = 8) {
  const near = ranked
    .filter((row) => row.basis === 'skills' && row.missing.length && row.score >= 0.35)
    .slice(0, 40);
  const wanted = new Map();
  for (const row of near) {
    for (const skill of row.posting.skills) {
      if (!row.missing.includes(skill.display)) continue;
      /* A word that is not a skill is not a gap to close either. Without this, dropping
       * Backend from the vocabulary made it the top gap on a real CV and had the page
       * offer a course for it - the same category error, one row lower down. The posting
       * still lists it, so the row above still says the CV is missing it; the gap table
       * only carries things a person could learn. */
      if (ROLE_NOUNS.has(skill.key) || NOT_A_SKILL.has(skill.key)) continue;
      const entry = wanted.get(skill.key) || { key: skill.key, display: skill.display, postings: 0, weight: 0 };
      entry.postings += 1;
      entry.weight += idf(skill.key);
      wanted.set(skill.key, entry);
    }
  }
  // Ordered by how many of the near postings ask for the skill, so the first gap
  // is the one that unblocks the most of them; rarity breaks a tie.
  const ordered = [...wanted.values()]
    .sort((a, b) => (b.postings - a.postings) || (b.weight - a.weight) || a.key.localeCompare(b.key))
    .slice(0, limit);

  return ordered.map((entry) => {
    const found = courseFinder.find(entry.key);
    const course = found.course || null;
    const canon = canonicalSkill(entry.key);
    // The course's own word for the skill, when it differs from the posting's.
    const courseSkill = course
      ? ((course.skills || []).find((tag) => canonicalSkill(normSkill(tag)) === canon) || null)
      : null;
    return {
      skill: entry.display,
      wantedByPostings: entry.postings,
      weight: Number(entry.weight.toFixed(3)),
      course: course
        ? {
          id: course.id,
          rowId: course.rowId,
          title: course.title,
          provider: course.provider,
          platform: course.platform,
          url: course.url,
          rating: course.rating,
        }
        : null,
      // what the offer rests on: the course's own skill list, or its own description
      courseMatch: found.basis,
      // the catalogue's own name for the skill, when the posting calls it something else
      courseSkill: courseSkill ? String(courseSkill).trim() : null,
      // the sentence of the course's own description that names the skill, when that is
      // the evidence the offer rests on
      courseEvidence: found.basis === 'description' ? (found.evidence || null) : null,
      // true when the course's own title names the skill as well as its skill list
      courseTitleNamesSkill: course ? titleNamesSkill(course.title, canon) : false,
      note: found.basis === 'description'
        ? 'No course lists this skill in its skill list; this one names it in its own description.'
        : (found.basis === 'skill' || found.basis === 'title'
          ? null
          : (found.refused === 'generic'
            ? 'No course in the catalog teaches this specifically: ' + found.why + '.'
            : (found.refused === 'title'
              ? 'No course in the catalog is about this: the closest mentions it, but ' + found.why + '.'
              : (found.refused === 'language'
                ? 'No course in the catalogue teaches this in English or Arabic: the ones that name it are taught in ' + found.why + '.'
                : (found.refused === 'unindexed'
                  /* The browser, asked about a skill the shipped answer map does not carry: it can
                   * only search the pool it shipped, so the sentence has to be about that pool. */
                  ? 'No course in the set this page can search covers this skill.'
                  : 'No course in the catalogue lists this skill or describes it.'))))),
    };
  });
}

/** A whole-phrase test: "ui design" must appear as those words, not as "design". */
function phraseIn(text, key) {
  const escaped = String(key).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const phrase = new RegExp(`(^|[^a-z0-9+#])${escaped}([^a-z0-9+#]|$)`, 'i');
  return phrase.test(String(text || ''));
}

/** Does the course's own title name this skill as whole words? */
function titleNamesSkill(title, key) {
  return phraseIn(title, key);
}

/** The sentence of a description that names the skill, for the page to quote. */
function sentenceWith(text, keys) {
  const sentences = String(text || '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?;])\s+/);
  for (const sentence of sentences) {
    if (keys.some((key) => phraseIn(sentence, key))) {
      const trimmed = sentence.trim();
      return trimmed.length > 220 ? `${trimmed.slice(0, 217)}...` : trimmed;
    }
  }
  return null;
}

/** How many times the text names this skill as whole words. */
function mentionsIn(text, key) {
  const escaped = String(key).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matches = String(text || '').match(new RegExp(`(^|[^a-z0-9+#])${escaped}([^a-z0-9+#]|$)`, 'gi'));
  return matches ? matches.length : 0;
}

/**
 * skill key -> the courses whose own skills list names it, best first.
 *
 * The catalogue's skill tags are extracted from course pages and are not always
 * right: a Scala course carries a JavaScript tag. So a course whose title also
 * names the skill comes first, then the better rated one. Both are the course's
 * own data; nothing is inferred here, only ordered.
 */
function buildCourseIndex(courses) {
  const index = new Map();
  for (const course of courses) {
    for (const skill of course.skills || []) {
      const key = normSkill(skill);
      if (!key) continue;
      for (const lookup of new Set([key, canonicalSkill(key)])) {
        if (!index.has(lookup)) index.set(lookup, []);
        index.get(lookup).push(course);
      }
    }
  }
  /* Language first, because the list is truncated to five below: a course a student can read
   * must never be pushed out of the shortlist by five better-rated ones they cannot. */
  const rank = (c, key) => [
    languageOffered(c) ? 0 : 1,
    titleNamesSkill(c.title, key) ? 0 : 1,
    -(Number(c.rating) || 0),
    -(Number(c.enrolled) || 0),
    String(c.id),
  ];
  for (const [key, list] of index.entries()) {
    list.sort((a, b) => {
      const ra = rank(a, key);
      const rb = rank(b, key);
      for (let i = 0; i < ra.length; i += 1) {
        if (ra[i] < rb[i]) return -1;
        if (ra[i] > rb[i]) return 1;
      }
      return 0;
    });
    if (list.length > 5) list.length = 5;
  }
  return index;
}

/**
 * The course offered for a gap, and the evidence it is offered on.
 *
 *   1. a course whose own skills list names the skill - the strongest evidence there is,
 *      because the catalogue records that course as teaching it;
 *   2. otherwise a course whose own description names the skill as whole words, which is
 *      the course page saying what it covers - offered with that basis printed beside it;
 *   3. otherwise nothing, and the gap says no course covers it.
 *
 * The lookup is memoised per skill, so a page that asks about the same gap twice pays once.
 */
/* Why a course that names a skill is still not the answer to the gap, or null when it is.
 * Two refusals, both returned as a result with no course so the gap says so in words:
 *   generic - the skill is a capability, and the course teaches one version of it
 *   title   - the course only mentions the skill; its own title is about something else
 * The title test is what turns "a course whose description contains the word" into "a
 * course that is about the thing", and it is the half that would have caught a .NET
 * deployment course being offered to close a GitHub Actions gap. */
function refusal(course, skillKey, canon) {
  const generic = GENERIC_CAPABILITIES.get(skillKey) || GENERIC_CAPABILITIES.get(canon);
  if (generic) {
    return { course: null, basis: null, refused: 'generic', why: generic };
  }
  const named = titleNamesSkill(course.title, canon) || titleNamesSkill(course.title, skillKey);
  if (!named) {
    return { course: null, basis: null, refused: 'title', why: `its title is "${String(course.title || '').trim()}"` };
  }
  return null;
}

function createCourseFinder(courses) {
  const bySkill = buildCourseIndex(courses);
  const withDescription = courses.filter((c) => String(c.description || '').length > 40);
  const cache = new Map();
  const order = (a, b, key) => {
    const la = languageOffered(a) ? 0 : 1;
    const lb = languageOffered(b) ? 0 : 1;
    if (la !== lb) return la - lb;
    const ta = titleNamesSkill(a.title, key) ? 0 : 1;
    const tb = titleNamesSkill(b.title, key) ? 0 : 1;
    if (ta !== tb) return ta - tb;
    const ra = -(Number(a.rating) || 0);
    const rb = -(Number(b.rating) || 0);
    if (ra !== rb) return ra - rb;
    const ea = -(Number(a.enrolled) || 0);
    const eb = -(Number(b.enrolled) || 0);
    if (ea !== eb) return ea - eb;
    return String(a.id).localeCompare(String(b.id));
  };

  function find(skillKey) {
    if (cache.has(skillKey)) return cache.get(skillKey);
    const canon = canonicalSkill(skillKey);
    const lookups = [
      skillKey, canon,
      singular(skillKey), singular(canon),
      `${skillKey}s`, `${canon}s`,
    ];
    for (const lookup of lookups) {
      const hit = bySkill.get(lookup);
      if (hit && hit.length) {
        const refused = refusal(hit[0], skillKey, canon);
        if (refused) { cache.set(skillKey, refused); return refused; }
        /* A course that is about the thing but taught in a language the student cannot read is
         * not an answer to the gap. It is the same broken promise in a smaller size. */
        if (!languageOffered(hit[0])) {
          const lang = { course: null, basis: null, refused: 'language', why: languageName(hit[0]) };
          cache.set(skillKey, lang);
          return lang;
        }
        const result = { course: hit[0], basis: 'skill' };
        cache.set(skillKey, result);
        return result;
      }
    }
    /* 2. a course whose own title names the skill.
     *
     * The catalogue's skill tags are extracted from course pages and are incomplete: SAP, ISO,
     * CATIA, penetration testing, RESTful APIs and vulnerability management are named in course
     * titles and tagged on nothing, so the tag lookup above found none of them and the gap said
     * the catalogue had nothing. A title that says the thing is the catalogue's own statement
     * about the course, and it is the same test the refusal uses, so offering on it cannot
     * contradict the rule.
     *
     * A short or ambiguous term is not searched in titles for the same reason it is not searched
     * in prose: a title containing "go" or "r" as words is not a course in Go or in R. */
    const aliases = PROSE_ALIASES.get(skillKey) || PROSE_ALIASES.get(canon) || null;
    const titleKeys = aliases || (canon === skillKey ? [skillKey] : [skillKey, canon]);
    /* Three characters rather than the four the prose pass needs: a title is a handful of words,
     * so an acronym in it ("ISO", "SAP") is a statement about the course, where the same acronym
     * in a paragraph is a coincidence. The ambiguous list still excludes ai, ml, bi, qa, it, os,
     * ui, ux, ar, vr, db, hr, c, go and r, which are ordinary words or too short to trust. */
    const titleSafe = skillKey.length >= 3 && !AMBIGUOUS.has(skillKey) && !NOT_A_SKILL.has(skillKey);
    if (titleSafe || aliases) {
      const named = [];
      for (const course of courses) {
        if (!languageOffered(course)) continue;
        if (!/^https?:\/\//i.test(String(course.url || ''))) continue;
        let hits = 0;
        for (const key of titleKeys) if (phraseIn(course.title, key)) hits += 1;
        if (hits) named.push({ course, hits });
      }
      if (named.length) {
        named.sort((a, b) => (b.hits - a.hits) || order(a.course, b.course, canon));
        const refused = refusal(named[0].course, skillKey, canon);
        if (refused) { cache.set(skillKey, refused); return refused; }
        const result = { course: named[0].course, basis: 'title' };
        cache.set(skillKey, result);
        return result;
      }
    }

    // A two-letter skill or an ordinary English word is not searched in prose: "go" and
    // "r" appear in every second description and would pair a gap with an unrelated course.
    // A term that has a curated alias is searched through those phrases instead, which is
    // how "CRM" reaches a course that says "customer relationship management".
    const proseSafe = skillKey.length >= 4 && !AMBIGUOUS.has(skillKey) && !NOT_A_SKILL.has(skillKey);
    if (proseSafe || aliases) {
      const keys = aliases || (canon === skillKey ? [skillKey] : [skillKey, canon]);
      const hits = [];
      for (const course of withDescription) {
        if (!languageOffered(course)) continue;
        let mentions = 0;
        for (const key of keys) mentions += mentionsIn(course.description, key);
        if (mentions) hits.push({ course, mentions });
      }
      if (hits.length) {
        // A course that names the skill in its title, and says it more than once in its
        // description, is a better answer than one that mentions it in passing.
        hits.sort((a, b) => {
          const byTitle = order(a.course, b.course, canon);
          if (byTitle !== 0) return byTitle;
          return b.mentions - a.mentions;
        });
        const refused = refusal(hits[0].course, skillKey, canon);
        if (refused) { cache.set(skillKey, refused); return refused; }
        if (!languageOffered(hits[0].course)) {
          const lang = { course: null, basis: null, refused: 'language', why: languageName(hits[0].course) };
          cache.set(skillKey, lang);
          return lang;
        }
        const result = {
          course: hits[0].course,
          basis: 'description',
          mentions: hits[0].mentions,
          evidence: sentenceWith(hits[0].course.description, keys),
        };
        cache.set(skillKey, result);
        return result;
      }
    }
    cache.set(skillKey, { course: null, basis: null });
    return { course: null, basis: null };
  }

  return { bySkill, find, size: withDescription.length };
}

module.exports = {
  normSkill,
  canonicalSkill,
  singular,
  keyMatches,
  buildVocabulary,
  findSkills,
  extractYears,
  extractEducation,
  normalisePostings,
  buildIdf,
  rankPostings,
  reasonFor,
  buildGaps,
  buildCourseIndex,
  createCourseFinder,
  titleNamesSkill,
  phraseIn,
  languageOffered,
  extractLanguages,
  COURSE_LANGUAGES,
  STOPWORDS,
  PROSE_ALIASES,
};
