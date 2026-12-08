/* HuntYourTrack · demo seed
   Fills the moderation queues with invented records so every admin action has something
   real to act on. Runs once per browser (flag in localStorage); every person is invented
   and every address is @example.com. No real accounts, no credentials. */
(function () {
  'use strict';
  var FLAG = 'hyt_demo_seed_v1';
  try { if (localStorage.getItem(FLAG)) return; } catch (e) { return; }
  var now = Date.now(), day = 86400000;

  function read(k) { try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch (e) { return []; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  // 1. three employer postings waiting for approval
  var posts = read('hyt_employer_postings_v1');
  if (posts.length === 0) {
    posts = [
      { id: 'post-demo-1', title: 'Junior Frontend Intern', org: 'Northwind Labs', kind: 'internship',
        faculty: 'computers-ai', location: 'Remote', deadline: new Date(now + 21 * day).toISOString().slice(0, 10),
        url: 'https://northwind.example/careers', description: 'Twelve-week internship building accessible interfaces with a small product team.',
        status: 'Draft', submittedAt: new Date(now - 2 * day).toISOString(), approval: { status: 'pending' },
        contactEmail: 'careers@example.com' },
      { id: 'post-demo-2', title: 'Data Analytics Placement', org: 'Contoso Analytics', kind: 'internship',
        faculty: 'computers-ai', location: 'Cairo', deadline: new Date(now + 30 * day).toISOString().slice(0, 10),
        url: 'https://contoso.example/jobs', description: 'Six months with the reporting team, SQL and dashboard work, mentored weekly.',
        status: 'Draft', submittedAt: new Date(now - 1 * day).toISOString(), approval: { status: 'pending' },
        contactEmail: 'talent@example.com' },
      { id: 'post-demo-3', title: 'Free Python Foundations Cohort', org: 'Fabrikam Institute', kind: 'course',
        faculty: 'computers-ai', location: 'Online', deadline: new Date(now + 14 * day).toISOString().slice(0, 10),
        url: 'https://fabrikam.example/cohort', description: 'Eight-week free cohort, evenings, certificate on completion.',
        status: 'Draft', submittedAt: new Date(now - 4 * day).toISOString(), approval: { status: 'pending' },
        contactEmail: 'study@example.com' }
    ];
    write('hyt_employer_postings_v1', posts);
  }

  // 2. two course reports with a reason each
  var reports = read('hyt_course_reports_v1');
  if (reports.length === 0) {
    reports = [
      { id: 'rep-demo-1', courseId: 'cs50p', courseTitle: "CS50's Introduction to Programming with Python",
        provider: 'edX', reason: 'Dead link', detail: 'The enrolment page returns a 404 for me from Egypt.',
        reporter: 'Nour Adel', reporterEmail: 'nour.adel@example.com', status: 'open',
        at: new Date(now - 6 * 3600000).toISOString() },
      { id: 'rep-demo-2', courseId: 'google-it-support', courseTitle: 'Google IT Support Professional Certificate',
        provider: 'Coursera', reason: 'Wrong provider', detail: 'The certificate is listed under a partner, not Google itself.',
        reporter: 'Hassan Kamal', reporterEmail: 'hassan.kamal@example.com', status: 'open',
        at: new Date(now - 26 * 3600000).toISOString() }
    ];
    write('hyt_course_reports_v1', reports);
  }

  // 3. one support thread with a real exchange to read and answer
  var threads = read('hyt_threads_v1');
  if (threads.length === 0) {
    threads = [{
      id: 'thr-demo-1', subject: 'Cannot save internships on my phone', role: 'student',
      name: 'Mariam Fouad', email: 'mariam.fouad@example.com', org: '',
      courseTitle: '', createdAt: new Date(now - 2 * day).toISOString(), updatedAt: new Date(now - 5 * 3600000).toISOString(),
      readByAdmin: false, readByUser: true,
      messages: [
        { id: 'm1', from: 'user', name: 'Mariam Fouad', role: 'student', text: 'The save button on an internship does nothing on my phone, it works on my laptop.', at: new Date(now - 2 * day).toISOString() },
        { id: 'm2', from: 'admin', name: 'HuntYourTrack Admin', role: 'admin', text: 'Thanks for flagging it. Which browser is on the phone, and does the heart fill if you tap and hold?', at: new Date(now - 1 * day).toISOString() },
        { id: 'm3', from: 'user', name: 'Mariam Fouad', role: 'student', text: 'Safari on iPhone. Holding does nothing either, the icon stays grey.', at: new Date(now - 5 * 3600000).toISOString() }
      ]
    }];
    write('hyt_threads_v1', threads);
  }

  try { localStorage.setItem(FLAG, '1'); } catch (e) {}
})();
