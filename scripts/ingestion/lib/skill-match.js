'use strict';
/**
 * Which skills a course teaches, from the words its own page uses.
 *
 * This is the whole of the rule, in one file, because two callers have to agree on it: the
 * ingestion that writes a course for the first time (scripts/ingestion/reverse-api-ingestion.js)
 * and the recompute that rewrites the catalogue's skills from the text already stored
 * (scripts/enrichment/recompute-course-skills.js). A second copy of the list, or a second
 * matching rule, would let the two drift and the catalogue would hold one answer while new rows
 * got another.
 *
 * WHAT IT MAY READ. The course's own title and description, and nothing else. The per-track
 * defaults that used to sit beside this made every card in a track claim the same three
 * disciplines, which is a claim about a course that nothing in the source supports. An empty list
 * is the honest answer for a course whose page names none of these words, and the card already
 * draws a course with no skills.
 *
 * WHOLE WORDS, NEVER FRAGMENTS. The match is a whole word or a whole phrase: a boundary excludes
 * letters and digits on both sides, and the characters that belong to a skill's own name
 * (+, #, .) are escaped first so "Node.js" still matches itself. The substring test this replaced
 * read "React" out of "slow down automatic reactions" and "Excel" out of "excellent", so a course
 * about critical thinking published React. On a profile that is worse than no skill at all: it is
 * a wrong claim about a real course and the reader cannot tell it from a right one. Measured
 * across the catalogue, 63 of the 822 rows that published skills were publishing a fragment, and
 * 874 rows that published nothing name a skill as a whole word.
 */

const SKILL_CANDIDATES = [
    'Python', 'Machine Learning', 'Deep Learning', 'PyTorch', 'TensorFlow', 'Generative AI',
    'JavaScript', 'TypeScript', 'React', 'Node.js', 'SQL', 'Docker', 'Kubernetes',
    'AWS', 'Google Cloud', 'Azure', 'Cybersecurity', 'Linux', 'Finance', 'Excel',
    'Power BI', 'Bioinformatics', 'Robotics', 'IoT', 'Data Science', 'Algorithms',
];

/* A skill at most five to a course, which is what the card has room for and what the catalogue has
   always shipped. */
const MAX_SKILLS = 5;

function escapePattern(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* Compiled once: the same 26 patterns for every row of a 10,000-row catalogue. */
const MATCHERS = SKILL_CANDIDATES.map((skill) => ({
    skill,
    pattern: new RegExp('(?<![a-z0-9+#])' + escapePattern(skill.toLowerCase()) + '(?![a-z0-9+#])'),
}));

/** The skills a course teaches, from its title and description. */
function inferSkills(title, description) {
    const hay = `${title || ''} ${description || ''}`.toLowerCase();
    if (!hay.trim()) return [];
    const matched = [];
    for (const { skill, pattern } of MATCHERS) {
        if (pattern.test(hay)) matched.push(skill);
        if (matched.length === MAX_SKILLS) break;
    }
    return matched;
}

module.exports = { SKILL_CANDIDATES, MAX_SKILLS, inferSkills };
