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

    /* The platform a credits file came from, read from the file's own source rather than trusted
       from a literal: api.coursera.org is Coursera, and a file that names no source names nothing. */
    function platformOfSource(source) {
        const raw = String(source || '').trim().split(/\s+/)[0];
        if (!raw) return '';
        let host = '';
        try { host = new URL(raw).hostname; } catch (e) { return ''; }
        const skip = /^(api|www|m|open|public)$/;
        const tld = /^(org|com|edu|net|io|co|ac|gov)$/;
        const labels = String(host).toLowerCase().split('.').filter(Boolean);
        for (const label of labels) if (!skip.test(label) && !tld.test(label)) return label;
        return '';
    }

    /* "Instructor names come from Coursera's public API, read on ..." is a claim about where the
       names came from. It prints only when the record's own platform is the platform the credits
       file says it read: today the file holds nothing but Coursera rows, and "today" is exactly
       what stops being true the day a second platform's instructors are collected. A mismatch
       prints nothing rather than printing the wrong source. */
    function instructorLine(credits, platform) {
        const from = platformOfSource(credits && credits.source);
        if (!from) return '';
        const named = String(platform || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
        if (!named || named !== from) return '';
        const date = String((credits && credits.generated) || '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
        const read = new Date(date + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
        return ` Instructor names come from ${String(platform).trim()}'s public API, read on ${read}.`;
    }
    return { sentence: sentence, instructorLine: instructorLine, platformOfSource: platformOfSource };
});
