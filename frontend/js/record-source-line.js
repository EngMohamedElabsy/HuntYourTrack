'use strict';
/**
 * The one line on a record's page that says where its facts came from.
 *
 * The mark drawn above that line is the author's - provider, not platform - so the line names the
 * author too. It used to name the platform, and on the 8,054 catalogue rows where the two differ
 * (an AWS course Coursera hosts, an Open University course on OpenLearn) the page showed the
 * author's mark and then named the host underneath it, which reads as the wrong logo. The host is
 * not lost: the same page names it twice already, in "Opens coursera.org" and in "via Coursera".
 *
 * The kind word comes from the record, so a guided project says "Project" and a course says
 * "Course" - one answer per record, the same one its badge and its button give.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.HYT_SOURCE_LINE = api;
})(typeof window !== 'undefined' ? window : null, function () {
    function sentence(isProject, provider) {
        return (isProject ? 'Project details from ' : 'Course details from ') + String(provider == null ? '' : provider);
    }
    return { sentence: sentence };
});
