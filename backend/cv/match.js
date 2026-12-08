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

/** A CV saying "REST API" covers a posting that asks for "REST APIs". */
function keyMatches(cvKeys, key) {
  return cvKeys.has(key) || cvKeys.has(singular(key)) || cvKeys.has(`${key}s`);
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
      if (!key || key.length > 60) continue;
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
function findSkills(text, vocab) {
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
      if (accept && !found.has(candidate.key)) found.set(candidate.key, candidate.display);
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

function titleTokens(title) {
  return new Set(
    tokenizeLine(String(title || '').toLowerCase())
      .map((t) => t.replace(/[./_-]+$/, ''))
      .filter((t) => t.length >= 3 && !STOPWORDS.has(t))
  );
}

/**
 * Score every posting against the CV skills. Postings that carry no parsed
 * skills are scored on their title words and say so.
 */
function rankPostings(postings, cvSkills, idf) {
  const cvKeys = new Set(cvSkills.keys());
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
  const cvTokens = new Set();
  for (const token of cvSkills.values()) {
    for (const t of tokenizeLine(token.toLowerCase())) if (!STOPWORDS.has(t)) cvTokens.add(t);
  }

  return postings.map((posting) => {
    if (posting.skills.length) {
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
    }
    const tokens = titleTokens(posting.title);
    if (!tokens.size) return { posting, score: 0, fit: 0, basis: 'title', matched: [], missing: [] };
    let hit = 0;
    for (const token of tokens) if (cvTokens.has(token)) hit += 1;
    return {
      posting,
      score: hit / tokens.size,
      fit: hit / tokens.size,
      basis: 'title',
      matched: [],
      missing: [],
      titleHits: hit,
      titleTokens: tokens.size,
    };
  });
}

function reasonFor(row) {
  if (row.basis === 'title') {
    const total = row.titleTokens || 0;
    if (!total) return 'This posting lists no skills and its title has nothing to compare, so it ranks last.';
    return `This posting lists no skills, so it is ranked on its title words: ${row.titleHits} of ${total} appear in your CV.`;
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
 * Skills that keep showing up in the postings the CV nearly matches, each with a
 * course that teaches it. When no course lists the exact skill, the closest
 * course by title is offered and labelled as such instead of inventing a match.
 */
function buildGaps(ranked, idf, courseIndex, courses = [], limit = 8) {
  const near = ranked
    .filter((row) => row.basis === 'skills' && row.missing.length && row.score >= 0.35)
    .slice(0, 40);
  const weight = new Map();
  const display = new Map();
  for (const row of near) {
    for (const skill of row.posting.skills) {
      if (!row.missing.includes(skill.display)) continue;
      weight.set(skill.key, (weight.get(skill.key) || 0) + idf(skill.key));
      if (!display.has(skill.key)) display.set(skill.key, skill.display);
    }
  }
  const ordered = [...weight.entries()]
    .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]))
    .slice(0, limit);

  return ordered.map(([key, w]) => {
    const coursesForSkill = courseIndex.get(key) || courseIndex.get(singular(key)) || courseIndex.get(`${key}s`) || [];
    let course = coursesForSkill[0] || null;
    let courseMatch = course ? 'skill' : null;
    if (!course) {
      // A course only counts as the closest by title when its title carries the
      // whole skill as words: "UI Design" has to appear as "ui design", not just
      // the word "design", so a skill is never paired with a course that teaches
      // something else.
      const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const phrase = new RegExp(`(^|[^a-z0-9+#])${escaped}([^a-z0-9+#]|$)`, 'i');
      const candidates = courses.filter((c) => phrase.test(String(c.title || '')));
      if (candidates.length) {
        candidates.sort((a, b) => {
          const ra = [-(Number(a.rating) || 0), -(Number(a.enrolled) || 0), String(a.id)];
          const rb = [-(Number(b.rating) || 0), -(Number(b.enrolled) || 0), String(b.id)];
          for (let i = 0; i < ra.length; i += 1) {
            if (ra[i] < rb[i]) return -1;
            if (ra[i] > rb[i]) return 1;
          }
          return 0;
        });
        course = candidates[0] || null;
        courseMatch = course ? 'title' : null;
      }
    }
    const wantedBy = near.filter((row) => row.missing.some((m) => normSkill(m) === key)).length;
    return {
      skill: display.get(key) || key,
      wantedByPostings: wantedBy,
      weight: Number(w.toFixed(3)),
      course: course
        ? { id: course.id, title: course.title, provider: course.provider, platform: course.platform, url: course.url, rating: course.rating }
        : null,
      courseMatch,
      note: course
        ? (courseMatch === 'title' ? 'No course lists this skill; this is the closest course by title.' : null)
        : 'No course in the catalogue teaches this skill yet.',
    };
  });
}

/** skill key -> best courses that teach it, best first. */
function buildCourseIndex(courses) {
  const index = new Map();
  for (const course of courses) {
    for (const skill of course.skills || []) {
      const key = normSkill(skill);
      if (!key) continue;
      if (!index.has(key)) index.set(key, []);
      index.get(key).push(course);
    }
  }
  const rank = (c) => [-(Number(c.rating) || 0), -(Number(c.enrolled) || 0), String(c.id)];
  for (const list of index.values()) {
    list.sort((a, b) => {
      const ra = rank(a);
      const rb = rank(b);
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

module.exports = {
  normSkill,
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
  STOPWORDS,
};
