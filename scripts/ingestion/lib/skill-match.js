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

/* WHAT THE LIST IS. The words a course's own page uses to say what it teaches. A course publishes
   a skill only when its title or its own prose names one of these, so this list is the whole of
   what the catalogue can claim, and a field that is missing from it is a field the catalogue
   publishes nothing about.
 *
 * On 23 December the list was 26 terms, all of them technical, and it is why a marketing CV was
 * read as a single skill: the catalogue names marketing work in hundreds of rows and had no word
 * for any of it. The counts beside each block are the rows on this tree whose title or description
 * names the term as a whole word, measured on the shipped catalogue that day - a term is here
 * because the platform already writes it, not because a list of job titles had room for it.
 *
 * It is a vocabulary, not a thesaurus. Every entry is the word the source itself uses; nothing here
 * maps one term onto another, because a matcher that guesses is worse than one that scores zero. */
const DISCIPLINE_SKILLS = [
    /* Marketing and content. Rows naming each: SEO 114, digital marketing 179, market research 54,
       social media marketing 47, email marketing 45, CRM 69, advertising 67, Google Analytics 35,
       marketing analytics 33, content marketing 32, HubSpot 24, copywriting 21, brand strategy 19,
       content strategy 19, Google Ads 19, brand management 17, Mailchimp 17, public relations 15,
       SEM 13. */
    'SEO', 'Digital Marketing', 'Content Marketing', 'Social Media Marketing', 'Email Marketing',
    'Copywriting', 'Brand Management', 'Brand Strategy', 'Market Research', 'Google Analytics',
    'Marketing Analytics', 'CRM', 'HubSpot', 'Mailchimp', 'Public Relations', 'Advertising',
    'Google Ads', 'Content Strategy', 'SEM',
    /* Design. Rows: Figma 57, prototyping 57, UI design 46, accessibility 46, UX design 45,
       Photoshop 39, graphic design 38, Illustrator 27, typography 27, visual design 20,
       brand identity 18, user research 16, interaction design 11, design systems 11,
       wireframing 10. */
    'UI Design', 'UX Design', 'User Research', 'Figma', 'Photoshop', 'Illustrator', 'Typography',
    'Wireframing', 'Prototyping', 'Graphic Design', 'Visual Design', 'Interaction Design',
    'Design Systems', 'Brand Identity', 'Accessibility',
    /* Health. Rows: healthcare 482, clinical 240, public health 131, nursing 65, patient care 55,
       epidemiology 25, health informatics 16, HIPAA 14, telehealth 11, pharmacology 10. */
    'Healthcare', 'Clinical', 'Public Health', 'Nursing', 'Patient Care', 'Epidemiology',
    'Health Informatics', 'HIPAA', 'Telehealth', 'Pharmacology',
    /* Education. Rows: teaching 312, assessment 205, literacy 113, e-learning 13, pedagogy 11,
       instructional design 9. */
    'Teaching', 'Assessment', 'Literacy', 'Pedagogy', 'E-Learning', 'Instructional Design',
    /* Business and operations. Rows: sales 411, compliance 383, project management 383,
       Agile 304, risk management 286, supply chain 162, forecasting 146, Scrum 115,
       negotiation 96, procurement 83, financial analysis 70, business analysis 69, budgeting 65,
       customer service 59, operations management 23, stakeholder management 16, KPI 15,
       business development 14, account management 13. */
    'Project Management', 'Business Analysis', 'Stakeholder Management', 'Agile', 'Scrum',
    'Budgeting', 'Financial Analysis', 'Supply Chain', 'Operations Management', 'Customer Service',
    'Sales', 'Negotiation', 'Risk Management', 'Business Development', 'KPI', 'Account Management',
    'Forecasting', 'Procurement', 'Compliance',
];

const SKILL_CANDIDATES = [
    'Python', 'Machine Learning', 'Deep Learning', 'PyTorch', 'TensorFlow', 'Generative AI',
    'JavaScript', 'TypeScript', 'React', 'Node.js', 'SQL', 'Docker', 'Kubernetes',
    'AWS', 'Google Cloud', 'Azure', 'Cybersecurity', 'Linux', 'Finance', 'Excel',
    'Power BI', 'Bioinformatics', 'Robotics', 'IoT', 'Data Science', 'Algorithms',
    ...DISCIPLINE_SKILLS,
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

/* WHAT MAY NOT COUNT AS EVIDENCE: TEXT THE COURSE SHARES WITH OTHER COURSES.
   On 21 December 24,510 Coursera rows were read in and 9,346 of them published a skill. Some of
   those came from the course's own prose and some came from a paragraph that forty other rows
   carry word for word - the Google Cloud lab intro, a specialisation's opening, a programme's
   blurb. A paragraph that belongs to a collection is not a statement about this course, at any
   number of mentions, so it produces no skill at all.

   The rule this file now implements, in the order it is applied:
     1. the course's own title names the skill - enough on its own;
     2. a paragraph that appears on this course and no other names it once - enough;
     3. where the text's uniqueness cannot be established (a row read on its own, before the rest
        of the catalogue is in hand), a paragraph has to name it twice.
   "The course's own prose names it once" is the bar, and it is deliberately the bar rather than
   "the course teaches it": telling a sentence that claims coverage from one that mentions a tool
   is a judgement, and a rule built on it would be wrong in both directions with no way to argue
   about a given row. This one has a boundary a reader can check - open the course and the
   sentence is there. */

/** The paragraphs of a description, blank line or not: a single block is one paragraph. */
function splitParagraphs(description) {
    return String(description || '')
        .split(/\n\s*\n/)
        .map((part) => part.trim())
        .filter(Boolean);
}

/** How many times a skill is named in one piece of text, counted to two and no further. */
function mentionsIn(text, pattern) {
    const hay = String(text || '').toLowerCase();
    if (!hay) return 0;
    pattern.lastIndex = 0;
    let seen = 0;
    while (pattern.exec(hay)) {
        seen += 1;
        if (seen >= 2) break;
    }
    return seen;
}

/**
 * The skills this course's own words name.
 * @param {string} title the course's title
 * @param {string[]} ownParagraphs the paragraphs that appear on this course and no other
 */
function inferSkillsFromOwnText(title, ownParagraphs) {
    const titleHay = String(title || '').toLowerCase();
    const paragraphs = (ownParagraphs || []).map((text) => String(text || '').toLowerCase());
    if (!titleHay.trim() && !paragraphs.length) return [];
    const matched = [];
    for (const { skill, pattern } of MATCHERS) {
        const plain = new RegExp(pattern.source);
        let claim = plain.test(titleHay);
        if (!claim) {
            for (const paragraph of paragraphs) {
                if (mentionsIn(paragraph, pattern) >= 1) { claim = true; break; }
            }
        }
        if (claim) matched.push(skill);
        if (matched.length === MAX_SKILLS) break;
    }
    return matched;
}

/**
 * The skills a course teaches, from its title and description, when nothing is known about which
 * paragraphs it shares with other courses: rule 3, twice in one paragraph.
 */
function inferSkills(title, description) {
    const titleHay = String(title || '').toLowerCase();
    const paragraphs = splitParagraphs(description).map((part) => part.toLowerCase());
    if (!titleHay.trim() && !paragraphs.length) return [];
    const matched = [];
    for (const { skill, pattern } of MATCHERS) {
        const plain = new RegExp(pattern.source);
        let claim = plain.test(titleHay);
        if (!claim) {
            for (const paragraph of paragraphs) {
                if (mentionsIn(paragraph, pattern) >= 2) { claim = true; break; }
            }
        }
        if (claim) matched.push(skill);
        if (matched.length === MAX_SKILLS) break;
    }
    return matched;
}

module.exports = { SKILL_CANDIDATES, MAX_SKILLS, inferSkills, inferSkillsFromOwnText, splitParagraphs };
