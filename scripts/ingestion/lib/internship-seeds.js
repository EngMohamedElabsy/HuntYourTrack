'use strict';
/**
 * The internship rows a person wrote by hand, and the only list that makes a row an internship.
 *
 * A row is a course, an internship or a job by the list it arrived on, not by anything inside it.
 * These rows arrive here; the ones scripts/ingestion/ats-jobs-ingestion.js collects arrive from a
 * board and are jobs; everything the course feeds return is a course. That is why the list lives in
 * its own module: scripts/ci/verify-seed-kinds.js has to read it without running the ingest, and a
 * list that only one file can reach is a list nothing can check.
 *
 * Each row names the employer's own page, so the row can be re-verified against the thing it
 * points at. What each page is allowed to contribute back is the page's own image, and only when
 * the page passes the identity check in scripts/ingestion/lib/page-identity.js and the image is on
 * that page's own host or a CDN recorded for it (scripts/ingestion/lib/image-source.js).
 *
 * No row carries a closing date, because none of these pages publishes one. Until 2026-12-15 every
 * row carried a date a person wrote here by hand, and the site printed it as "Apply by: 31 Mar
 * 2027" on the card and "Deadline" on the details page - the employer's word for a date the
 * employer never said. His rule, 2026-12-15: if the source does not publish the open or close date,
 * put no time at all, on courses, internships and jobs alike. A date may come back to a row only
 * when the page it names states one, and then it travels with the reading that found it.
 */
const VERIFIED_INTERNSHIP_SOURCES = [
    {
        id: 'opp-microsoft-2027',
        title: 'Microsoft Students & University Internships',
        orgName: 'Microsoft',
        type: 'internship',
        desc: 'Explore global Microsoft software engineering, cloud architecture, Azure AI, and product management internships for university students.',
        applyUrl: 'https://careers.microsoft.com/v2/global/en/students',
    },
    {
        id: 'opp-nvidia-2027',
        title: 'NVIDIA University Recruiting & AI Internships',
        orgName: 'NVIDIA',
        type: 'internship',
        desc: 'Work alongside NVIDIA engineers on deep learning, CUDA GPU computing, robotics, autonomous systems, and hardware architecture.',
        applyUrl: 'https://www.nvidia.com/en-us/about-nvidia/careers/university-recruiting/',
    },
    {
        id: 'opp-ibm-2027',
        title: 'IBM Early Career & Student Internships',
        orgName: 'IBM',
        type: 'internship',
        desc: 'Join IBM Research, Cloud, Quantum, and Enterprise Consulting teams for hands-on undergraduate and graduate internship programs.',
        applyUrl: 'https://www.ibm.com/careers',
    },
    {
        id: 'opp-goldman-2027',
        title: 'Goldman Sachs Student & Summer Analyst Internships',
        orgName: 'Goldman Sachs',
        type: 'internship',
        desc: 'Summer analyst and engineering internship opportunities across investment banking, quantitative finance, risk, and FinTech.',
        applyUrl: 'https://www.goldmansachs.com/careers/students',
    },
    {
        id: 'opp-who-2027',
        title: 'World Health Organization (WHO) Internship Programme',
        orgName: 'World Health Organization',
        type: 'internship',
        desc: 'Gain practical experience in public health, epidemiology, bioinformatics, and global health policy with WHO technical teams.',
        applyUrl: 'https://www.who.int/careers/internship-programme',
    },
    {
        id: 'opp-mlh-2027',
        title: 'MLH Fellowship & Open-Source Engineering Seasons',
        orgName: 'Major League Hacking (MLH)',
        type: 'training',
        desc: 'Remote software engineering and open-source fellowship collaborating with global maintainers on production repositories.',
        applyUrl: 'https://www.mlh.com/seasons/2026/events',
    },
    {
        id: 'opp-siemens-energy-2027',
        title: 'Siemens Energy Engineering & Renewable Grid Internships',
        orgName: 'Siemens Energy',
        type: 'internship',
        desc: 'Join Siemens Energy across Europe, MENA, and Egypt on power generation, grid stability, and clean energy transition projects.',
        applyUrl: 'https://www.siemens-energy.com/global/en/home/company/jobs.html',
    },
    {
        id: 'opp-valeo-egypt-2027',
        title: 'Valeo Egypt Embedded Software & Automotive Engineering Internships',
        orgName: 'Valeo',
        type: 'internship',
        desc: 'Hands-on automotive embedded software, AUTOSAR, C++, and ADAS engineering internships at Valeo Smart Village Cairo.',
        applyUrl: 'https://www.valeo.com/en/join-us/',
    },
    {
        id: 'opp-vodafone-egypt-2027',
        title: 'Vodafone Discover & Summer Internship Program (Egypt)',
        orgName: 'Vodafone',
        type: 'internship',
        desc: 'Vodafone Egypt flagship student internship across Cloud, AI, Telecom Engineering, Digital Marketing, and UX Design.',
        applyUrl: 'https://careers.vodafone.com/',
    },
    {
        id: 'opp-orange-egypt-2027',
        title: 'Orange Digital Center & Egypt Youth Training & Internships',
        orgName: 'Orange Egypt',
        type: 'training',
        desc: 'Free technical bootcamps and internship tracks in UI/UX, Graphic Design, Web/Mobile, and Embedded Systems across Egypt.',
        applyUrl: 'https://www.orange.eg/en/about/careers',
    },
    {
        id: 'opp-shalakany-law-2027',
        title: 'Shalakany Law Firm Legal & Corporate Arbitration Internship',
        orgName: 'Shalakany Law Firm',
        type: 'internship',
        desc: 'Structured legal internship for top law undergraduates covering corporate M&A, commercial arbitration, and regulatory compliance.',
        applyUrl: 'https://www.shalakany.com/careers/',
    },
    {
        id: 'opp-fao-agri-2027',
        title: 'FAO Global Agriculture, Food Security & Agritech Internship',
        orgName: 'Food and Agriculture Organization (FAO)',
        type: 'internship',
        desc: 'International internship supporting sustainable agriculture, irrigation modeling, food security, and agritech innovation.',
        applyUrl: 'https://www.fao.org/employment/collaborate-with-us/internship-programme/en/',
    },
    {
        id: 'opp-egypt-depi-2027',
        title: 'DEPI — Digital Egypt Pioneers Initiative (MCIT)',
        orgName: 'DEPI (MCIT Egypt)',
        type: 'training',
        desc: 'Flagship Egyptian Ministry of Communications free technical training & job-placement track in AI, Data Science, Cloud, Cybersecurity, and Business.',
        applyUrl: 'https://depi.gov.eg/',
        localFallbackThumbnail: 'assets/logos/depi logo.png',
    },
    {
        id: 'opp-egypt-nti-2027',
        title: 'NTI — National Telecommunication Institute Summer & Tech Tracks',
        orgName: 'NTI Egypt',
        type: 'training',
        desc: 'Free certified Egyptian national training in 5G Telecom, Embedded Systems, Cybersecurity, Cloud, and Digital Design with industry stipends.',
        applyUrl: 'https://www.nti.sci.eg/summertraining/',
        localFallbackThumbnail: '../assets/logos/national-telecommunication-institute.jpg',
    },
    {
        id: 'opp-egypt-iti-2027',
        title: 'ITI — Information Technology Institute Summer & 9-Month Tracks',
        orgName: 'Information Technology Institute (ITI)',
        type: 'training',
        desc: 'Egypt premier technology institute offering free intensive summer internships and 9-month professional diplomas across Software, AI, UI/UX, and Embedded.',
        applyUrl: 'https://iti.gov.eg/',
        localFallbackThumbnail: '../assets/logos/information-technology-institute-iti.png',
    },
    {
        id: 'opp-egypt-maharatech-2027',
        title: 'Mahara-Tech — Free Certified Tech & Freelancing Tracks (Egypt)',
        orgName: 'Mahara-Tech (ITI)',
        type: 'training',
        desc: 'Free bilingual self-paced courses and career tracks by ITI Egypt covering Graphic Design, UI/UX, Python, Web Development, and Freelancing.',
        applyUrl: 'https://maharatech.gov.eg/mod/page/view.php?id=14187',
        localFallbackThumbnail: '../assets/logos/information-technology-institute-iti.png',
    },
    {
        id: 'opp-egypt-creativa-2027',
        title: 'Creativa Innovation Hubs — Entrepreneurship & Tech Internships (ITIDA)',
        orgName: 'Creativa / ITIDA Egypt',
        type: 'internship',
        desc: 'ITIDA-backed startup incubation, digital freelancing, and product internships hosted at university Creativa hubs across Egypt.',
        applyUrl: 'https://creativa.gov.eg/',
        localFallbackThumbnail: 'assets/logos/depi logo.png',
    },
    {
        id: 'opp-egypt-fawry-2027',
        title: 'Fawry FinTech & Software Engineering Internships (Egypt)',
        orgName: 'Fawry',
        type: 'internship',
        desc: 'Hands-on FinTech, payment gateways, Java/React engineering, and product analytics internships at Egypt leading digital payments company.',
        applyUrl: 'https://fawry.com/',
        localFallbackThumbnail: 'assets/logos/fawry-logo.webp',
    }
];

/* A row that grew a deadline again would put a date on a card that no page stated. This is the one
 * place a seed row can be built, so the list is checked where it is defined rather than in each
 * reader of it. */
for (const row of VERIFIED_INTERNSHIP_SOURCES) {
    for (const field of ['deadline', 'endDate', 'startDate']) {
        if (Object.prototype.hasOwnProperty.call(row, field) && row[field] !== '' && row[field] !== null) {
            throw new Error(`${row.id}: a seed row carries ${field} (${row[field]}). No page on this list publishes a closing date, so a date here is ours, not theirs.`);
        }
    }
}

module.exports = VERIFIED_INTERNSHIP_SOURCES;
