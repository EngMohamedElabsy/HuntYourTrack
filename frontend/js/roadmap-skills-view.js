/* The skills a finished roadmap step earned, drawn the same way on the owner's profile and on the
 * page a visitor opens.
 *
 * ONE BLOCK, TWO PAGES. The owner's page reads GET /roadmap/skills for its own account; a person's
 * page reads the same rows from the read that answers that person. Neither page decides what a
 * skill is or what it came from: the row carries the skill, the course it came from and the
 * project, and this file prints them in that order.
 *
 * WHAT IT NEVER SAYS. A skill here is not "verified". The account's verified completions are a
 * different source with a different label (completion_verifications, GET /completions/skills), and
 * the two are drawn as two things: "from your roadmap" here, "verified" there. A page that merged
 * them would be claiming proof the record does not hold.
 *
 * THE EMPTY CASE IS THE COMMON ONE. 86 of the 403 ladder steps name a course whose catalogue row
 * carries any skills at all, so most accounts will see nothing here for a while. The empty state
 * says how a skill gets there and does not pretend the block is broken or hide it behind a
 * spinner: one sentence, the same one, wherever the block is drawn.
 */
(function (root) {
  'use strict';

  function h(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  /* ONE STANCE ON A MATCHED SKILL, ON EVERY PAGE THAT COULD SHOW ONE.
   *
   * The course page refuses to publish the skills it reads from a course's own text: they come from
   * a keyword match over the title and description, and frontend/js/course-skills.js keeps its
   * pills closed until a source publishes a skill list of its own. A profile that showed the same
   * matched skill, labelled "from your roadmap", would be the product contradicting itself - hidden
   * on the course page as untrustworthy, shown on the profile as earned.
   *
   * So this asks the same question the course page asks, through the same function, and draws
   * nothing while the answer is no. The machinery behind it - the recorded choice, the membership
   * check, the award, the stored rows, the read route - is live either way; the day a real source
   * publishes skills, the one flag opens and both pages show them at once instead of disagreeing.
   */
  function open() {
    var api = root.HYT_COURSE_SKILLS;
    return !!(api && typeof api.skillsGroupOpen === 'function' && api.skillsGroupOpen());
  }

  /* `skills` is the answer's list, each row { skill, courseTitle, provider, projectName }.
     `opts.owner` picks the empty sentence: the owner is told what to do, a visitor is told what
     they are looking at. Returns null while the skills are not publishable, so a caller appends
     nothing rather than an empty card. */
  function block(skills, opts) {
    if (!open()) return null;
    var owner = !!(opts && opts.owner);
    var wrap = h('section', 'pf-skills hyt-panel-card');
    wrap.setAttribute('aria-label', 'Skills from the roadmap');

    var head = h('div', 'pf-skills-head');
    head.appendChild(h('h2', 'pf-skills-title', 'Skills from the roadmap'));
    head.appendChild(h('p', 'pf-skills-lede', 'Earned by finishing a step on a plan and naming the course that step was.'));
    wrap.appendChild(head);

    var rows = Array.isArray(skills) ? skills.filter(function (s) { return s && s.skill; }) : [];
    if (!rows.length) {
      wrap.appendChild(h('p', 'pf-skills-empty', owner
        ? 'Nothing yet. Mark a step done on your roadmap and name the course you did, and its skills appear here.'
        : 'No roadmap skills yet.'));
      return wrap;
    }

    var list = h('ul', 'pf-skills-list');
    rows.forEach(function (s) {
      var li = h('li', 'pf-skills-row');
      li.appendChild(h('span', 'pf-chip pf-skill-chip', s.skill));
      var from = s.courseTitle ? String(s.courseTitle) : '';
      var where = 'from your roadmap';
      if (s.projectName) where += ' \u00b7 ' + String(s.projectName);
      var line = h('span', 'pf-skills-from', from ? from + ' \u00b7 ' + where : where);
      li.appendChild(line);
      list.appendChild(li);
    });
    wrap.appendChild(list);
    return wrap;
  }

  root.HYT_ROADMAP_SKILLS_VIEW = { block: block, open: open };
})(window);
