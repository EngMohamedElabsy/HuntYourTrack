'use strict';
/**
 * counts.json, as a pure function of the files it counts.
 *
 * Every figure on the site that answers "how many" is one of these numbers, and each one is a count
 * over a shipped file: no number is typed in, and no number is a copy of another file's count. The
 * export builds counts.json with this function (backend/lib/dataset-files.js), and the guard that
 * checks the shipped file (scripts/ci/verify-data-counts.js) runs the same function over the JSON
 * the site serves. One definition, two callers, so a copy that drifts fails the build instead of
 * shipping.
 *
 * The inputs are the payloads, not paths, so the export can hand it what it just built from the
 * database and the guard can hand it the files on disk.
 */

const { listedPostings } = require('../../frontend/js/posting-live.js');
/* The rule that decides which hand-added rows the pages draw, shared with js/manual-postings.js so
   the figure published here and the list drawn there cannot be two opinions. */
const { isDrawable } = require('../../frontend/js/manual-row-visible.js');

function text(value) {
  return value === null || value === undefined ? '' : String(value).trim();
}

/**
 * @param {{courses?: any[], providers?: any[], listings?: object, opportunities?: any[],
 *          arabic?: any[], logos?: object, jobsFile?: {jobs?: any[]}}} input
 * @returns {object} the count fields of counts.json, in the order the file carries them
 */
function countsFromFiles(input) {
  const files = input || {};
  const courses = Array.isArray(files.courses) ? files.courses : [];
  const providers = Array.isArray(files.providers) ? files.providers : [];
  const listings = files.listings && typeof files.listings === 'object' ? files.listings : {};
  const opportunities = Array.isArray(files.opportunities) ? files.opportunities : [];
  const arabic = Array.isArray(files.arabic) ? files.arabic : [];
  const logos = files.logos && typeof files.logos === 'object' ? files.logos : {};
  const jobsFile = files.jobsFile && typeof files.jobsFile === 'object' ? files.jobsFile : {};
  const manualDoc = files.manual;
  const manual = Array.isArray(manualDoc) ? manualDoc
    : (Array.isArray(manualDoc && manualDoc.rows) ? manualDoc.rows : []);
  /* A hand-added row is drawn beside the collected ones: the pages merge manual-postings.json into
     the list they render, so a figure that counted only the collected file sat under cards it did
     not count. The figure is the drawn total now, and its parts are published beside it -
     catalogueCourses and handAddedCourses - so a hand-added row cannot pad a collected count in
     silence: the reader, and the floor, can see both. */
  const kindOf = (row) => text(row && (row.kind || row.type)).toLowerCase();
  const manualCourses = manual.filter((row) => kindOf(row) === 'course');
  const manualOpportunities = manual.filter((row) => kindOf(row) === 'internship' || kindOf(row) === 'training' || kindOf(row) === 'fellowship');
  /* The same rows, minus the ones whose link the health pass recorded as dead. The ledger above is
     what the administrator recorded; these are what the pages draw. They are published as their own
     figures because a page that prints the ledger total under a drawn label prints a number the list
     beneath it cannot reach - on 26 December that was 33,102 over a list of 33,087. */
  const drawableManualCourses = manualCourses.filter(isDrawable);
  const drawableManualOpportunities = manualOpportunities.filter(isDrawable);
  const drawnCourses = courses.concat(manualCourses);
  const drawnOpportunities = opportunities.concat(manualOpportunities);
  const namedProviders = new Set();
  for (const course of drawnCourses) {
    const name = text(course && (course.provider || course.providerName)).toLowerCase();
    if (name) namedProviders.add(name);
  }

  // a guided project is labelled by the source's own `type` key, which the course record carries
  const guided = courses.filter((course) => text(course && course.type).toLowerCase() === 'guided project').length;
  const tracks = new Set(courses.map((course) => text(course && course.track)).filter(Boolean));
  const providerCountries = providers.map((provider) => text(provider && provider.country));
  const countries = new Set(providerCountries
    .filter((country) => country && !['other', 'not recorded'].includes(country.toLowerCase()))
    .map((country) => country.toLowerCase()));

  /* Jobs are counted on distinct postings: the harvest file repeats a posting address. The pair of
     steps - distinct address, still live - is js/posting-live.js listedPostings, the same function
     the provider-mix build calls, so the two files cannot publish two numbers for one question. */
  const postings = listedPostings(jobsFile.jobs || []);
  const pageLoaded = (job) => text(job && job.verification).includes('page loaded');
  const feedOnly = (job) => !pageLoaded(job) && text(job && job.verification).toLowerCase().includes('feed');
  // postings per country over the same deduplicated set, in the order each country first appears;
  // a posting with no country is the "Remote / global" bucket
  const byCountry = new Map();
  for (const job of postings) {
    byCountry.set(text(job && job.country) || 'Remote / global', (byCountry.get(text(job && job.country) || 'Remote / global') || 0) + 1);
  }

  return {
    /* what the pages draw, and its parts */
    courses: drawnCourses.length,
    catalogueCourses: courses.length,
    handAddedCourses: manualCourses.length,
    /* what the list actually holds: the catalogue plus the hand-added rows that are drawn */
    drawableCourses: courses.length + drawableManualCourses.length,
    drawableHandAddedCourses: drawableManualCourses.length,
    guidedProjects: guided,
    localisations: arabic.length,
    /* Two separate sets added together, never one set of rows that carry an Arabic edition: the
       Arabic catalogue is its own list, and a handful of the main catalogue's rows are written in
       Arabic and belong to it. The old name read as one set and invited exactly that mistake, which
       is why the field is named for the span rather than for a property of a row. */
    providers: providers.length,
    providersWithCourses: Object.keys(listings).length,
    /* the provider names the drawn course rows actually carry - what a provider figure printed
       under a course list is claiming. It is not summed into `providers`, which is the list the
       providers page draws: two lists that overlap cannot be added, so each is its own number. */
    providersNamedByCourses: namedProviders.size,
    trackFamilies: tracks.size,
    internships: drawnOpportunities.length,
    handAddedInternships: manualOpportunities.length,
    drawableInternships: opportunities.length + drawableManualOpportunities.length,
    drawableHandAddedInternships: drawableManualOpportunities.length,
    logos: logos && logos.byName ? Object.keys(logos.byName).length : 0,
    countries: countries.size,
    providersWithCountry: providerCountries.filter(Boolean).length,
    jobs: postings.length,
    jobsPageChecked: postings.filter(pageLoaded).length,
    jobsAtsFeed: postings.filter(feedOnly).length,
    jobsByCountry: Object.fromEntries(byCountry),
    /* which files each figure summed, so a number can be traced without reading this producer */
    sources: {
      courses: ['courses-catalog.json', 'manual-postings.json'],
      catalogueCourses: ['courses-catalog.json'],
      handAddedCourses: ['manual-postings.json'],
      drawableCourses: ['courses-catalog.json', 'manual-postings.json'],
      drawableHandAddedCourses: ['manual-postings.json'],
      guidedProjects: ['courses-catalog.json'],
      trackFamilies: ['courses-catalog.json'],
      internships: ['opportunities.json', 'manual-postings.json'],
      handAddedInternships: ['manual-postings.json'],
      drawableInternships: ['opportunities.json', 'manual-postings.json'],
      drawableHandAddedInternships: ['manual-postings.json'],
      providers: ['providers.json'],
      providersWithCourses: ['provider-courses.json'],
      providersNamedByCourses: ['courses-catalog.json', 'manual-postings.json'],
      localisations: ['courses-arabic.json'],
      logos: ['provider-logos.json'],
      countries: ['providers.json'],
      providersWithCountry: ['providers.json'],
      jobs: ['jobs-live.json'],
      jobsPageChecked: ['jobs-live.json'],
      jobsAtsFeed: ['jobs-live.json'],
      jobsByCountry: ['jobs-live.json'],
    },
  };
}

/**
 * The day the postings were last verified, read from the file it dates.
 *
 * `jobs-live.json` records its own run under `meta.generated`. The counter used to read
 * `dataset-meta` in Mongo and look only for `meta.jobsMeta.generated`, so a run that wrote the
 * date where the file keeps it left counts.json with an empty `jobsGenerated` - the date was in
 * the tree and the page that quotes it had nothing to quote. Read the file first, and keep the
 * older shape as the fallback for a tree whose jobs file carries no date of its own.
 */
function jobsGeneratedFrom(jobsMeta, datasetMeta) {
  const fromFile = jobsMeta && jobsMeta.generated ? String(jobsMeta.generated).slice(0, 10) : '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(fromFile)) return fromFile;
  const fromMeta = datasetMeta && datasetMeta.jobsMeta && datasetMeta.jobsMeta.generated
    ? String(datasetMeta.jobsMeta.generated).slice(0, 10) : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(fromMeta) ? fromMeta : '';
}

module.exports = { countsFromFiles, jobsGeneratedFrom };
