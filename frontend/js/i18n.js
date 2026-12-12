/**
 * HuntYourTrack - Enterprise Language Engine
 * 100% Pure English LTR Architecture
 */

const HYT_TRANSLATIONS = {
  en: {
 // Brand & Meta
 brandName:"HuntYourTrack",
 mainPageTitle:"HuntYourTrack · Career Track Navigation & Internship Matching Hub",
 empPageTitle:"HuntYourTrack · Employer & Partner Workspace | Employer Hub",
 brandTagline:"Damanhour University · Career Roadmap & Internship Matching Platform",
 academicBadge:"Graduation Project 2026 · Faculty of Computers and Information, Damanhour Univ",
 brandBadge:"Damanhour Univ",

 // Global Nav
 navTracks:"Career Tracks",
 navCourses:"Courses & MOOCs",
 navInternships:"Internships & Opportunities",
 navHunterRadar:"Track Radar",
 navHowItWorks:"How It Works",
 navEmployers:"For Employers",
 navSignIn:"Sign In",
 navGetStarted:"Get Started Free",
 navStudentPortal:"Student Portal",
 navEmployerPortal:"Employer Portal",
 navAdminPortal:"Admin Console",
 navSignOut:"Sign Out",
 navExploreHome:"Back to the site",
 navUnifiedAuth:"Sign In",
 /* The palette's search placeholder is defined once, at cmdSearchPh further down. It used to be
    defined here as well, as "Search career tracks or internship opportunities (e.g. Full-Stack,
    AI, Python)...", and a duplicate object key means the later one wins: the sentence a visitor
    read was the one further down, and this longer one was dead copy. It is better copy for a wide
    screen and it does not fit a phone's palette input, which is why the short one is the keeper. */
 cmdSearchBadge:"Unified Fast Search",
 cmdSearchEmpty:"No matching results found",
 heroCmdBtn:"Quick Search (Ctrl+K)",
 navUserStudent:"Student Portal Account",
 navUserEmployer:"Employer & Partner Account",
 navUserAdmin:"Academic Admin Console",

 heroPill:"Summer 2026 placement cycle is open",
 heroTitleLine1:"Hunt Your Tech Track,",
 heroTitleLine2:"Land the Role That Matters",
 heroDesc:"HuntYourTrack connects Damanhour University students with faculty-endorsed internships across Engineering, Computer Science and Business — ranked by how well each one fits you.",
 heroBtnExplore:"Explore Career Tracks →",
 heroBtnRadar:"Track Hunter Radar",
 searchTrackPlaceholder:"Search tracks or skills...",
 heroBtnBrowse:"Faculty Tracks",
 heroBtnAuth:"Enter Portal",
 heroBtnSignIn:"Sign in",

 // Metrics Strip
 metricTracks:"Accredited Career Tracks",
 metricFaculties:"University Disciplines",
 metricOpportunities:"Verified MOOCs & Internships",
 metricAccess:"Free Open Access",
 metricStudents:"Students & mentors",
 metricPartners:"Industry partners",
 metricMatchRate:"Average student fit",
 metricMilestones:"Milestone Tracking",
 metricRoles:"Endorsed roles this cycle",

 // Lovable Product Preview & Value Props
 previewFacultyEndorsed:"Faculty-endorsed",
 previewCourseAlign:"Course alignment",
 previewSkillOverlap:"Skill overlap",
 previewResumeKeywords:"Résumé keywords",
 previewAppStatus:"APPLICATION STATUS",
 previewStepSubmitted:"Submitted",
 previewStepReview:"Review",
 previewStepInterview:"Interview",
 whyHytEyebrow:"WHY HUNTYOURTRACK",
 whyHytHeading:"Built for students, trusted by faculty.",
 whyHytSub:"Built with university departments.",
 vp1Title:"Courses in the order to take them",
 vp1Desc:"Each career track lists its courses in sequence, so you start where you actually are.",
 vp2Title:"Every card opens the source",
 vp2Desc:"Each course and internship links to the provider's own page in a new tab, so nothing stands between you and the source.",
 vp3Title:"Keep what you find",
 vp3Desc:"Save a course or an internship and it is waiting in your workspace the next time you sign in.",
 vp4Title:"Nothing goes live unchecked",
 vp4Desc:"Employer postings wait for review before they appear in the catalog, so what you find here has been looked at.",

 // Hunter Canvas Visual Section
 hunterBadge:"Visual Motion Identity",
 hunterHeadline:"Track Hunter Interactive Radar",
 hunterSub:"The whole catalog on one map. Each dot is a real course. Tap a cluster to see what is inside, or a dot to open it.",
 hunterRadarStatus:"Continuous Radar Sweep Active",
 hunterPhysicsStatus:"12 Accredited Career Tracks · Click any node to hook & view roadmap",
 hunterLiveStat:"Field map",
 dockAll:"All Disciplines",
 dockComputing:"Computing & AI",
 dockEngineering:"Engineering & Tech",
 dockScience:"Pure & Applied Sciences",
 dockBusiness:"Business & FinTech",
 dockLaw:"Cyber Law & Regulations",
 hunterSearchPh:"Search a career track to hook (AI, Cloud, Mechatronics...)",
 hunterShuffleBtn:"Shuffle Hunt",

 // Opportunities Catalog Section
 oppBadge:"Who is hiring?",
 oppHeading:"Internships",
 oppSub:"Published directly by corporate partners and organizations with live deadline countdown timers.",
 postOpportunityBtn:"Post an Opportunity (Employers & Organizations)",
 targetFacultiesLabel:"Target Faculties:",
 stipendLabel:"Benefits & Stipend:",
 datesLabel:"Dates:",
 applySubmitBtn:"Submit Profile & Apply →",

 // Tracks Section
 tracksBadge:"Which track fits me?",
 tracksHeading:"Career tracks",
 tracksSub:"Structured roadmaps with verified competencies and real-world project milestones across disciplines.",
 track1Title:"Full-Stack Software & Web Engineering",
 track1Desc:"Modern frontend architectures, robust backend API integration, cloud-native deployments, and rigorous quality benchmarks.",
 track1Duration:"Five-Layer Roadmap",
 track2Title:"AI & Machine Learning Data Science",
 track2Desc:"Deep learning, NLP pipelines, generative AI foundations, and high-throughput data engineering matching industrial demand.",
 track2Duration:"Five-Layer Roadmap",
 track3Title:"Embedded Systems & Automotive Software",
 track3Desc:"Tailored for Engineering & CS: Modern C/C++, AUTOSAR architecture, RTOS scheduling, and CAN-bus automotive protocols.",
 track3Duration:"Five-Layer Roadmap",
 track4Title:"FinTech & Digital Business Analytics",
 track4Desc:"Tailored for Commerce & CS: Financial data pipelines, payment gateways, ERP systems, and tech-driven business intelligence.",
 track4Duration:"Five-Layer Roadmap",
 enrollTrackBtn:"Enroll Track →",
 flipCardBtn:"View Syllabus Plan",
 flipBackBtn:"Flip Back",
 noTrackFoundMsg:"Track not found — pick a track below",
 skillPillT1_1:"React & TypeScript",
 skillPillT1_2:"Node.js REST APIs",
 skillPillT1_3:"Docker & Cloud Native",
 skillPillT1_4:"PostgreSQL Relational DB",
 skillPillT2_1:"Python & PyTorch",
 skillPillT2_2:"NLP & Generative AI",
 skillPillT2_3:"Data Pipelines & ETL",
 skillPillT2_4:"Model Deployment & MLOps",
 skillPillT3_1:"Modern Embedded C/C++",
 skillPillT3_2:"AUTOSAR Architecture",
 skillPillT3_3:"RTOS Scheduling Kernel",
 skillPillT3_4:"Microcontrollers & CAN-Bus",
 skillPillT4_1:"Payment APIs & FinTech",
 skillPillT4_2:"Business Intelligence (BI)",
 skillPillT4_3:"SQL Analytics & BI",
 skillPillT4_4:"Enterprise ERP Systems",

 // 3D Card Back Syllabus & Career Outcomes
 cardBackTitle:"Syllabus & Career Outcomes",
 t1Syl1:"React 19 & Enterprise TypeScript Patterns",
 t1Syl2:"Node.js REST APIs & Distributed PostgreSQL",
 t1Syl3:"Docker Containers, CI/CD Pipelines & Cloud Deploy",
 t1Syl4:"Capstone Project Aligned with Industry Standards",
 t1Role:"Full-Stack Software Engineer",
 t2Syl1:"Linear Algebra & Data Analysis with NumPy & Pandas",
 t2Syl2:"Classical ML Algorithms & Model Evaluation",
 t2Syl3:"Deep Neural Networks, Computer Vision & NLP",
 t2Syl4:"RAG Systems, Autonomous Agents & FastAPI Serving",
 t2Role:"AI & Machine Learning Engineer",
 t3Syl1:"Embedded C/C++ & Bare-Metal Programming",
 t3Syl2:"AUTOSAR Classic Architecture & CAN/LIN Protocols",
 t3Syl3:"Real-Time Operating Systems (FreeRTOS) & Scheduling",
 t3Syl4:"MISRA-C Compliance & ISO 26262 Functional Safety",
 t3Role:"Embedded Software Engineer",
 t4Syl1:"Financial Markets, Derivatives & Time Series Analysis",
 t4Syl2:"Digital Payment Gateways & Banking API Integration",
 t4Syl3:"Data Warehousing & Executive Power BI Dashboards",
 t4Syl4:"ERP Enterprise Systems & PCI-DSS Compliance",
 t4Role:"FinTech Quantitative Analyst",

 // Quick Hunter Chips & Previews
 hunterChipAll:"All disciplines",
 hunterChipAI:"AI & Deep Learning (484)",
 hunterChipCloud:"Cloud & DevOps (321)",
 hunterChipSec:"Cybersecurity (214)",
 hunterChipSWE:"Software Engineering (206)",
 hunterChipFintech:"FinTech (519)",
 hunterChipBio:"Bioinformatics (22)",
 previewCompanyName:"Damanhour AI Research Lab",
 previewRoleTitle:"Machine Learning Research Intern",
 /* The placeholder that survives, and why: "Search tracks or internships..." fits the palette
    input at 375 and at 1440; the longer sentence that used to shadow it does not fit at 375, so a
    phone would have shown it clipped. */
 cmdSearchPh:"Search tracks or internships...",
 cmdPaletteHint:"Press ESC or click outside to close",
 cmdCloseBtn:"Close ✕",

 // How It Works
 hiwBadge:"Student Journey",
 hiwHeading:"How HuntYourTrack Works",
 hiwSub:"Four academically verified milestones bridging the gap between university studies and direct corporate hiring.",
 step1Title:"Select Faculty & Track",
 step1Desc:"Choose your faculty and academic department to filter tailored roadmaps and the highest-demand technical tracks.",
 step2Title:"Upload Resume & Hunt",
 step2Desc:"Submit your CV and the check matches its skills against the catalog's own vocabulary, then shows the gap to close for the role you want.",
 step3Title:"Master Production Milestones",
 step3Desc:"Build real production projects and record every milestone in your profile.",
 step4Title:"Apply for Internships",
 step4Desc:"Apply to internships and open the course you need next.",

 // Employers Banner
 empBadge:"Corporate Gateway",
 empHeading:"Are you an employer looking for engineering talent?",
 empSub:"Partner with Damanhour University to publish summer internships and certified training tracks. Receive pre-screened, skills-matched applicant profiles.",
 empDashboardBtn:"Employer / Partner Portal",
 empPostBtn:"Post Internship Now",
 empRegisterBtn:"Register Corporate Account →",

 // Student Hub
 studentWelcomeHeading:"Welcome Back, Explorer!",
 studentWelcomeSub:"Damanhour University · Your personalized roadmap and opportunities are ready based on your academic specialization.",
 syncRoadmapBtn:"Sync AI Roadmap",
 studentMetricMatch:"Academic Match Rate",
 studentMetricTrackLabel:"Software Engineering & AI Track",
 studentMetricApps:"Active Applications",
 studentMetricAppsSub:"2 Under Review · 1 Shortlisted",
 studentMetricMilestones:"Completed Milestones",
 studentMetricMilestonesSub:"75% Track Completion Toward Graduation",
 academicSettingsTitle:"Academic Specialization & Faculty Identity",
 academicSettingsSub:"Select your faculty and department to dynamically adapt your roadmap and matched opportunities:",
 accreditedBadge:"Accredited Pathway",
 facultyLabel:"Faculty (optional)",
 departmentLabel:"Academic Department (optional)",
 saveFacultyBtn:"Save & Update Track",
 cvDropTitle:"Upload Resume / CV for AI Track Alignment",
 cvDropSub:"Supports PDF or DOCX · AI matches your skills with active partner internships automatically",
 roadmapTitle:"Personalized Learning Roadmap",
 roadmapProgress:"75% Completed",
 roadmapTargetTrack:"Target Track: Senior Software & AI Engineer (Class of 2026)",
 milestone1:"Core Fundamentals: Data Structures & Algorithms (Completed)",
 milestone2:"Modern Web Architecture & Design System Tokens (Completed)",
 milestone3:"Client-Side State & Micro-interactions with GSAP (Completed)",
 milestone4:"○ Cloud Microservices & n8n Automation Workflows (In Progress)",
 milestone5:"○ Final Graduation Defense & University Accreditation (Upcoming)",
 activeOppsHeading:"Active Internships & Training Courses",
 activeOppsSub:"Accredited directly by corporate partners with real-time application countdown timers:",

 // Auth View
 authWelcomeBack:"Sign In",
 authAccessSub:"Access your personalized career roadmap and dashboard.",
 authJoinFuture:"Create New Account",
 authJoinSub:"Choose your faculty and track to start your career hunting journey.",
 loginEmailLabel:"Email address",
 loginPasswordLabel:"Password",
 enterPlatformBtn:"Enter Platform →",
 signupNameLabel:"Full Name",
 signupEmailLabel:"Email address",
 signupRoleLabel:"I am",
 signupPassLabel:"Password (8+ characters)",
 createAccountBtn:"Create Account & Activate Track →",

 // Footer
 footerAboutTitle:"HuntYourTrack",
 footerAboutText:"Graduation Project 2026 · Faculty of Computers and Information, Damanhour University (CS Department).",
 footerLeadText:"HuntYourTrack · Damanhour University",
 footerPlatformHeading:"Platform",
 footerPortalsHeading:"Official Portals",
 footerStudentHubLink:"Student workspace",
 footerAuthLink:"Sign in or create an account",
 footerCanonicalLink:"Unified Canonical Portal",
 footerSprintHeading:"Sprint Details",
 footerSprintBoardLink:"Graduation Sprint Board ↗",
 footerGithubRepoLink:"GitHub Repository ↗",
 footerCicdLink:"Automated CI/CD Quality Checks ↗",
 footerRights:"© 2026 HuntYourTrack · Damanhour University. All rights reserved.",
 footerReleaseBadge:"Unified Academic Release 2.0 · Live Canonical Release",

 // Academic Entities & Roles
 facultyComputers:"Faculty of Computers & Artificial Intelligence",
 facultyEngineering:"Faculty of Engineering",
 facultyCommerce:"Faculty of Commerce & Business Administration",
 facultyLaw:"Faculty of Law",
 facultyOther:"Other / General Discipline",
 deptCs:"Computer Science (CS)",
 deptAi:"Artificial Intelligence (AI)",
 deptIs:"Information Systems (IS)",
 deptIt:"Information Technology (IT)",
 deptCyber:"Cybersecurity",
 deptEngComputers:"Computer & Systems Engineering",
 deptEngComms:"Electronics & Communications Eng",
 deptEngMechatronics:"Mechatronics Engineering",
 deptCommMis:"Management Information Systems (MIS)",
 deptCommFintech:"Financial Technology (FinTech)",
 deptCommAnalytics:"Business Analytics",
 deptLawDigital:"Digital Law & Cybercrime",
 deptLawIp:"Tech Intellectual Property Law",
 roleStudentOpt:"I'm a student",
 roleEmployerOpt:"I'm hiring",

 // Modal Opportunity Publishing
 modalOppChip:"Post New Opportunity",
 modalOppTitle:"Add Summer Internship or Certified Course",
 modalOppTitleLabel:"Opportunity Title:",
 modalOppTitlePlaceholder:"e.g. AI & Cloud Summer Engineering Intern 2026",
 modalOppOrgLabel:"Company / Organizer Name:",
 modalOppOrgPlaceholder:"e.g. Vodafone _VOIS / ITIDA Tech Labs",
 modalOppTypeLabel:"Opportunity Type:",
 modalOppTypeOpt1:"Summer Internship",
 modalOppTypeOpt2:"Certified Course",
 modalOppFacultyLabel:"Target Faculty:",
 modalOppFacOpt1:"Computers & Engineering",
 modalOppFacOpt2:"Computers Only",
 modalOppFacOpt3:"Engineering Only",
 modalOppFacOpt4:"Commerce & Business",
 modalOppFacOpt5:"Law",
 modalOppFacOpt6:"All Faculties",
 modalOppDescLabel:"Opportunity Details & Requirements:",
 modalOppDescPlaceholder:"Outline required technical competencies, responsibilities, and prerequisites...",
 modalOppStartLabel:"Registration Start Date:",
 modalOppEndLabel:"Application Deadline:",
 modalOppLinkLabel:"Official Application URL:",
 modalCancelBtn:"Cancel",
 modalSubmitBtn:"Submit for review",

 // Auth Visual Features & Footer
 authFeature1:"AI-driven alignment for Software & Machine Learning tracks",
 authFeature2:"Verified corporate internships with accredited industry leaders",
 authFeature3:"Milestone completion tracking with faculty credit endorsement",
 authFooterDept:"Department of Computer Science · Faculty of Computers and Information",
 userDisplayStudent:"Enrolled Student",
 themeToggleLabel:"Theme",

 // Admin Console
 adminBrandBadge:"Admin Workspace",
 adminNavHome:"Platform Home",
 adminNavConsole:"Admin Console",
 adminNavSprint:"Sprint Board ↗",
 adminPageTitle:"Executive Control Center",
 adminPageSub:"Faculty of Computers and Information · Damanhour University (CS Department). Platform Governance & Corporate Accreditation Engine.",
 adminKpi1Label:"Registered Students",
 adminKpi1Meta:"↑ 12% enrollment growth this semester",
 adminKpi2Label:"Accredited Employers",
 adminKpi2Meta:"Active corporate training partners",
 adminKpi3Label:"Pending Verifications",
 adminKpi3Meta:"Entities awaiting accreditation review",
 adminKpi4Label:"AI Engine & Matching",
 adminKpi4Meta:"Operational · 312 Active Matched Internships",
 adminTabUsers:"User Management (Data-Table)",
 adminTabQueue:"Corporate Accreditation Queue",
 adminTabSettings:"Platform Configuration",
 adminSearchPlaceholder:"Search by name, email, or faculty...",
 adminFilterAll:"All Users",
 adminFilterStudents:"Students",
 adminFilterEmployers:"Employers",
 adminFilterAdmins:"Admins",
 adminThId:"ID",
 adminThProfile:"User Profile & Email",
 adminThRole:"Role",
 adminThAffiliation:"Affiliation / Organization",
 adminThStatus:"Account Status",
 adminThAction:"Action",
 adminQueueTitle:"Employer Accreditation Queue",
 adminQueueSub:"Review commercial credentials, tax card IDs, and domain integrity before granting university internship posting privileges.",
 adminSettingsTitle:"System Rules & Matching Parameters",

 // Employer Portal Specific Keys
 empTabOverview:"Dashboard Overview",
 empTabPost:"Post New Internship",
 empTabApplicants:"Review Applicants",
 empHomeBtn:"Explore Hub",
 empSignOut:"Sign Out",
 empKpiPosts:"Active Internship Postings",
 empKpiApps:"Total Candidate Applications",
 empKpiMatched:"High-Match Candidates (> 85%)",
 empYourPostings:"Your Published Postings",
 empAddPostBtn:"+ Add Internship",
 empAlertsHeading:"High-Match Candidate Alerts",
 empPostTitle:"Publish Summer Internship or Accredited Course",
 empPostDescSub:"Specify role competencies and skill prerequisites to automatically match qualified students across target faculties.",
 empFormTitleLabel:"Internship / Role Title *",
 empFormTitlePh:"e.g. Cloud Security Intern",
 empFormTrackLabel:"Career or Academic Track *",
 empTrackSelectPh:"Select relevant track...",
 empFormDescLabel:"Description & Responsibilities *",
 empFormDescPh:"Write a detailed description of intern tasks, deliverables, and competencies gained...",
 empSkillsLabel:"Required Skills & Competencies *",
 empSkillInputPh:"Search skills or type and press Enter to add...",
 empCompLabel:"Financial Compensation",
 empPaidLabel:"Paid Internship",
 empFreeLabel:"Academic / Non-Stipend",
 empSubmitPostBtn:"Publish Internship Now",
 empResetFormBtn:"Reset Form",
 empCharSuffix:"/ 1000 characters",
 empTrackCloud:"Cloud & DevOps",
 empTrackCyber:"Cybersecurity",
 empTrackFrontend:"Frontend Development",
 empTrackBackend:"Backend Development",
 empTrackDataAI:"Data Science & AI",
 empTrackMobile:"Mobile Development",
 empTrackUIUX:"UI/UX Design",
 empTrackQA:"Quality Assurance (QA)",
 empSuccessBanner:"Internship published successfully! Now live and visible to Damanhour University students.",
 empMatrixHeading:"Applicant Review & Screening Matrix",
 empMatrixSub:"Precise candidate evaluation and ATS keyword match scoring powered by AI algorithms.",
 empFilterStatusLabel:"Filter by Status:",
 empStatusAll:"All Statuses",
 empStatusNew:"New",
 empStatusShortlisted:"Shortlisted",
 empStatusAccepted:"Accepted",
 empStatusRejected:"Rejected",

 // Missing Global/Portal Keys
 authNamePh:"Full Name (e.g. Alex Johnson)",
 footerGradDesc:"Graduation Project 2026 · Faculty of Computers and Information, Damanhour University (CS Department).",
 shuffleHuntBtn:"Shuffle & Hunt Tracks",

 // Theme Gallery Keys
 themesBadge:"Atmospheric Customization",
 themesTitle:"Dynamic Cyber Theme Gallery",
 themesSub:"Choose a bespoke color scheme and atmospheric lighting to re-illuminate the 3D waving ocean and constellation nodes in real-time.",
 themeAbyss:"Abyss Deep",
 themeAbyssMood:"Dark Cyberpunk with Neon Radars",
 themeReef:"Coral Reef",
 themeReefMood:"Vibrant Emerald & Bioluminescent Waves",
 themeNebula:"Deep Nebula",
 themeNebulaMood:"Cosmic Violet & Stellar Flares",
 themeEmber:"Solar Ember",
 themeEmberMood:"Warm Radiant Energy & Fiery Glow",
 themeDaylight:"Daylight Sky",
 themeDaylightMood:"Clean High-Contrast Daylight Palette",

 // Controls
 langToggleLabel:"English",
 themeToggleDark:"",
 themeToggleLight:"️",
 themeDropdownLabel:"Appearance",
 themeModesHeader:"Lighting Mode",
 themeDarkOption:"Dark Mode (Night)",
 themeLightOption:"Light Mode (Daylight)",
 themePalettesHeader:"Curated Color Palettes"
  }
};

class I18nManager {
  constructor() {
    this.currentLang = "en";
    /* The mirror is empty on a first visit, and the product's default is NORTHWAVE, which is a dark
       theme. "light" here was the third place a default lived, and the one that put the public
       pages back on the old blue after the other two had been changed. */
    this.theme = localStorage.getItem("hyt_theme") || "dark";
  }

  init() {
    this.applyLanguage("en");
    /* the boot apply is not a choice, so it must not write the appearance store */
    this.applyTheme(this.theme, true);
    this.bindGlobalControls();
  }

  applyLanguage(lang = "en") {
    this.currentLang = "en";
    localStorage.setItem("hyt_lang", "en");

    document.documentElement.lang = "en";
    document.documentElement.dir = "ltr";
    document.documentElement.classList.add("ltr-layout");
    document.documentElement.classList.remove("rtl-layout");

    // Translate all data-i18n elements
    const elements = document.querySelectorAll("[data-i18n]");
    elements.forEach(el => {
      const key = el.getAttribute("data-i18n");
      if (HYT_TRANSLATIONS.en && HYT_TRANSLATIONS.en[key]) {
        const val = HYT_TRANSLATIONS.en[key];
        if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
          el.placeholder = val;
        } else if (el.tagName === "OPTION") {
          el.textContent = val;
        } else if (el.tagName === "TITLE") {
          document.title = val;
        } else {
          el.innerHTML = val;
        }
      }
    });

    // Translate all data-i18n-placeholder elements
    document.querySelectorAll("[data-i18n-placeholder]").forEach(el => {
      const key = el.getAttribute("data-i18n-placeholder");
      if (HYT_TRANSLATIONS.en && HYT_TRANSLATIONS.en[key]) {
        el.placeholder = HYT_TRANSLATIONS.en[key];
      }
    });

    // Dispatch custom event for dynamic components
    window.dispatchEvent(new CustomEvent("hyt:langChanged", { detail: { lang: "en", isRtl: false } }));
  }

  toggleLanguage() {
    // Pure English architecture - no-op
  }

  applyTheme(theme, fromBoot) {
    this.theme = theme;
    localStorage.setItem("hyt_theme", theme);
    document.documentElement.setAttribute("data-theme", theme);
    /* The store is what the next page load paints from: js/boot-loader.js and
       js/appearance-boot.js both read hyt_ui_prefs_v1.theme in <head> and rewrite hyt_theme from
       it. Writing only the mirror here meant that a press of any of this file's theme buttons
       changed the page and was undone by the next load, which is what every public page did once
       an appearance store existed - and visiting a workspace page is enough to create one. Adopt
       the choice into the store the way the workspace shell's syncThemeStore already does, and
       leave every other appearance key untouched. The boot apply is skipped: it is not a choice,
       and adopting it would pin a reader who asked for System to whatever the OS resolved to at
       that moment. */
    if (!fromBoot && (theme === "dark" || theme === "light")) {
      try {
        const prefs = JSON.parse(localStorage.getItem("hyt_ui_prefs_v1") || "{}") || {};
        if (prefs.theme !== theme) {
          prefs.theme = theme;
          localStorage.setItem("hyt_ui_prefs_v1", JSON.stringify(prefs));
        }
      } catch (e) {}
    }

    const themeToggleBtn = document.getElementById("hyt-theme-toggle");
    const isDark = theme === "dark";
    if (themeToggleBtn) {
      const sunSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
      const moonSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
      themeToggleBtn.innerHTML = isDark ? sunSvg : moonSvg;
      /* The same sentence as every other page carries: the action, in the same words. This one
         said "Switch to Light Mode" - capitalised differently and using a different noun for the
         same thing, which is the sort of difference nobody reports and everybody feels. */
      const label = isDark ? "Switch to light theme" : "Switch to dark theme";
      themeToggleBtn.setAttribute("aria-label", label);
      themeToggleBtn.setAttribute("title", label);
    }

    /* The shell's own button (shared-shell.js) was byte-identical in light and dark - one static
       moon, aria-label "Toggle Dark/Light Mode" - so a press changed the page and nothing on the
       control said which theme you were in. It names its state and its action now, the way the
       public button already did. */
    const shellThemeBtn = document.getElementById("hyt-theme-btn");
    if (shellThemeBtn) {
      shellThemeBtn.setAttribute("aria-label", isDark ? "Switch to light theme" : "Switch to dark theme");
      shellThemeBtn.setAttribute("title", isDark ? "Switch to light theme" : "Switch to dark theme");
      shellThemeBtn.setAttribute("aria-pressed", isDark ? "true" : "false");
      shellThemeBtn.setAttribute("data-theme-state", isDark ? "dark" : "light");
    }

    /* Every control that is the theme switch, not just the two the shell knows by id. The landing
       page's own bar carries one at the widths where the shell bar is not rendered; it is the same
       sentence and the same glyph, kept in step here so there is one place that decides them. */
    document.querySelectorAll("[data-hyt-theme-label]").forEach((el) => {
      const label = isDark ? "Switch to light theme" : "Switch to dark theme";
      el.setAttribute("aria-label", label);
      el.setAttribute("title", label);
      el.setAttribute("aria-pressed", isDark ? "true" : "false");
      const glyph = el.querySelector("svg");
      if (glyph) {
        glyph.outerHTML = isDark
          ? '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>'
          : '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
      }
    });

    const unifiedThemeIcon = document.getElementById("theme-btn-icon");
    if (unifiedThemeIcon) {
      const sunSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
      const moonSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
      unifiedThemeIcon.innerHTML = isDark ? sunSvg : moonSvg;
    }

    /* The bar button on the catalogue pages is written in the page's own markup, with one crescent
       path and no state in it, so the two controls in the same corner of two pages disagreed: the
       workspace bar drew a sun in the dark theme and the catalogue drew the same crescent in both.
       The glyph is the button's own, so it is replaced here rather than in each page - one path for
       the moon, the sun's for the light. The label is left to whichever surface owns it (the
       workspace shell writes "Theme: Dark" there); the catalogue's is a toggle label and not a
       state claim, so nothing about it is untrue. */
    const barThemeBtn = document.getElementById("hyt-theme-btn");
    if (barThemeBtn) {
      const barGlyph = barThemeBtn.querySelector("svg");
      if (barGlyph) {
        const sunSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
        const moonSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
        barGlyph.outerHTML = isDark ? sunSvg : moonSvg;
      }
    }

    // Highlight active theme option in unified dropdown
    document.querySelectorAll(".theme-opt-btn").forEach(btn => {
      const optVal = btn.getAttribute("data-theme-val");
      if (optVal) {
        const isSelected = optVal === theme || (optVal === "dark" && isDark) || (optVal === "light" && !isDark);
        btn.classList.toggle("active", isSelected);
      }
    });

    window.dispatchEvent(new CustomEvent("hyt:themeChanged", { detail: { theme } }));
  }

  /* The light/dark control is the way back to the site's own colours. It used to leave the palette
     at "none", and "none" is not the site's default - the default is northwave, the palette the
     product ships in. So the press puts the DEFAULT back, and the catalogue palette is remembered
     in paletteLast rather than destroyed, so the panel can return to it with one press.
     The owner's own complaint, 12 Dec: pressing the theme switch while a catalogue palette is
     active "does not return to the original theme". Measured before this change, on the deployed
     build and here: pearl/dark -> palette "none", theme light. It left the catalogue palette, but
     it did not land on the theme he started from.
     This lives in toggleTheme and not in applyTheme, because applyTheme also runs on page load to
     restore a stored theme and would wipe the stored palette on every visit. */
  /* returnTheme is the theme the catalogue palette was ON SCREEN in when this press took it away,
     and it is stored beside paletteLast because the return trip is only the trip back to that
     theme: see restorePalette. */
  restoreDefaultPalette(returnTheme) {
    try {
      var root = document.documentElement;
      var DEFAULT_PALETTE = "northwave";
      var prefs = {};
      try { prefs = JSON.parse(localStorage.getItem("hyt_ui_prefs_v1") || "{}") || {}; } catch (e) { prefs = {}; }
      if (prefs.palette && prefs.palette !== "none" && prefs.palette !== DEFAULT_PALETTE) {
        prefs.paletteLast = prefs.palette;
        if (returnTheme) prefs.paletteLastTheme = returnTheme;
      }
      prefs.palette = DEFAULT_PALETTE;
      root.setAttribute("data-palette", DEFAULT_PALETTE);
      try { localStorage.setItem("hyt_ui_prefs_v1", JSON.stringify(prefs)); } catch (e) {}
      /* The press has to move the surfaces that were built from the store, not only the attribute:
         the settings panel's palette row would otherwise keep the catalogue card lit, and the glass
         tint is re-derived from the palette on every apply. Both are the shell's own functions, and
         a page that does not load the shell has neither. */
      if (window.HYT_APPEARANCE && typeof window.HYT_APPEARANCE.apply === "function") window.HYT_APPEARANCE.apply();
      if (window.HYT_APPEARANCE && typeof window.HYT_APPEARANCE.render === "function") window.HYT_APPEARANCE.render();
      if (window.HYT_UI_PREFS && typeof window.HYT_UI_PREFS.apply === "function") window.HYT_UI_PREFS.apply();
      window.dispatchEvent(new CustomEvent("hyt:paletteChanged", { detail: { palette: DEFAULT_PALETTE } }));
    } catch (e) {}
  }

  /* The return trip, which is what paletteLast was written for and never used. A student picks
     PEARL, presses the switch, and the palette goes back to northwave - correct, because a palette
     paints its own surface and the press has to be visible. Pressing the switch back used to land
     on northwave again, so the palette row lit NORTHWAVE and told them their choice had been
     something it was not. Measured on the deployed build at ?v=a63c4ce7a85c: PEARL active, two
     presses, data-palette northwave with the ring on NORTHWAVE.
     This runs only on the press that returns to the theme the palette was chosen in, and only for
     a palette that still exists; every other press keeps the clearing behaviour, so the mode always
     moves. It puts the palette attribute and the store back and then lets the shell repaint the
     row, which is the same path restoreDefaultPalette takes in the other direction. */
  restorePalette(name) {
    try {
      var root = document.documentElement;
      var prefs = {};
      try { prefs = JSON.parse(localStorage.getItem("hyt_ui_prefs_v1") || "{}") || {}; } catch (e) { prefs = {}; }
      prefs.palette = name;
      root.setAttribute("data-palette", name);
      try { localStorage.setItem("hyt_ui_prefs_v1", JSON.stringify(prefs)); } catch (e) {}
      if (window.HYT_APPEARANCE && typeof window.HYT_APPEARANCE.apply === "function") window.HYT_APPEARANCE.apply();
      if (window.HYT_APPEARANCE && typeof window.HYT_APPEARANCE.render === "function") window.HYT_APPEARANCE.render();
      if (window.HYT_UI_PREFS && typeof window.HYT_UI_PREFS.apply === "function") window.HYT_UI_PREFS.apply();
      window.dispatchEvent(new CustomEvent("hyt:paletteChanged", { detail: { palette: name } }));
    } catch (e) {}
  }

  /* The other half of the same control: the site's own look is northwave, and northwave is a dark
     palette, so there is no such thing as northwave-in-light. When the press is going towards
     light, the palette has to leave entirely - that is the site's own light base - and the
     catalogue palette is remembered exactly as before. */
  dropPalette() {
    try {
      var root = document.documentElement;
      var prefs = {};
      try { prefs = JSON.parse(localStorage.getItem("hyt_ui_prefs_v1") || "{}") || {}; } catch (e) { prefs = {}; }
      if (prefs.palette && prefs.palette !== "none") prefs.paletteLast = prefs.palette;
      prefs.palette = "none";
      root.removeAttribute("data-palette");
      try { localStorage.setItem("hyt_ui_prefs_v1", JSON.stringify(prefs)); } catch (e) {}
      window.dispatchEvent(new CustomEvent("hyt:paletteChanged", { detail: { palette: "" } }));
    } catch (e) {}
  }

  /* The mode a press chose is a hand choice, and it has to outlive the page: a palette that declares
     its own mode wins on the next load unless the store says the mode was chosen by hand, which is
     what themePinned records (shared-shell's applyAppearance reads it). Measured on main before
     this: press the toggle to light with the default palette, reload, and the page came back dark
     with prefs.theme still "light" - the press was undone by a reload. */
  pinTheme() {
    try {
      var prefs = JSON.parse(localStorage.getItem("hyt_ui_prefs_v1") || "{}") || {};
      if (prefs.themePinned === true) return;
      prefs.themePinned = true;
      localStorage.setItem("hyt_ui_prefs_v1", JSON.stringify(prefs));
    } catch (e) {}
  }

  toggleTheme(evt) {
    /* A palette paints its own surface, so flipping the mode under one changes nothing anyone can
       see: the attribute moves and the page stays the same colour, which reads as a dead button.
       restoreDefaultPalette puts the site's own palette back, and the catalogue palette is kept in
       paletteLast rather than destroyed so the panel's Current card can put it back. With no
       palette applied this is the plain mode flip it always was. */
    var root = document.documentElement;
    var appliedPalette = root.getAttribute("data-palette");
    var hadPalette = !!(appliedPalette && appliedPalette !== "none" && appliedPalette !== "northwave");
    /* The mode that is ON SCREEN, not the one this manager remembers. A palette opens in the mode it
       was built for, so on a dashboard with a dark palette data-theme is "dark" while this.theme is
       still whatever was stored - measured at 13:51 on student, employer and admin: store theme
       "light", attribute "dark", and a press therefore wrote "dark" again and the page did not move.
       The attribute is the truth; this.theme is the fallback for a page that has not painted yet. */
    const shownTheme = (root.getAttribute("data-theme") || this.theme);
    const nextTheme = shownTheme === "dark" ? "light" : "dark";
    var self = this;
    /* One press, both halves. It used to clear the palette and return, so the mode stayed where the
       palette had left it and a reader needed a second press to reach light - measured on 12 Dec at
       09:46: data-palette went from volt to absent and data-theme was dark before and dark after, on
       courses, index and student, in both directions. The palette and the mode are one answer to one
       press: the palette goes back in paletteLast and the mode flips. */
    /* Three states, because northwave - the site's default - is a DARK palette and has no light
       side. Measured after the first attempt at this: restoring northwave and flipping to light
       left the page on rgb(10,10,11) with data-theme="light", a dead press that looked like a
       broken button. So the press does one of three things, and none of them is dead:
         a catalogue palette is on  -> back to northwave, in northwave's own mode (dark)
         northwave is on, going light -> the palette leaves, page is the site's light base
         the light base is on, going dark -> northwave comes back
       paletteLast keeps the catalogue palette in every case, so the panel can return to it. */
    /* What one press answers, in one sentence: the mode flips, and a CATALOGUE palette goes back to
       the site's own. Two measurements say why the catalogue one has to go, and the first is the
       defect the owner reported as a big problem:
         - a catalogue palette paints its own surface, so a mode flip under it changes nothing on
           screen. Measured through the appearance control on main - pearl chosen by clicking its
           card, not written into the store by hand: dark -> light, and the ground stayed
           rgb(70, 48, 119). The attribute moved and the page did not, which reads as a dead button.
         - the palette that stays is northwave, the site's own: it was split so its colours apply in
           both themes and only its ground is dark-only, so it HAS a light side and the press keeps
           it. Dropping it on the way to light threw the accents away with the ground - measured at
           15:47, --brand-500 went from #C2263C to the base blue #0ea5e9, so "Track" in the wordmark
           turned blue in light and red in dark.
       So northwave and "none" stay exactly as they are, a catalogue palette is replaced by northwave
       in the direction of the press, and restoreDefaultPalette keeps the catalogue one in paletteLast
       so the panel can put it back with one press. */
    /* paletteLast is only the trip back when the press is landing on the theme that palette was
       chosen in, and only when it still names a palette that exists. Everything else keeps the
       clearing behaviour above, so the press always moves the mode and never reads as dead. */
    var stored = {};
    try { stored = JSON.parse(localStorage.getItem("hyt_ui_prefs_v1") || "{}") || {}; } catch (e) { stored = {}; }
    var lastPalette = stored.paletteLast;
    /* A name that this build no longer ships is not a palette: EMBER was removed for being DRIFT's
       twin, and writing it back put a value on the root that no stylesheet answers, which dropped
       the page to the light base instead of northwave. The list comes from the shell that draws the
       palette cards; a page without the shell has no row to be right about, so it keeps the plain
       clearing behaviour. */
    var knownPalettes = (window.HYT_APPEARANCE && window.HYT_APPEARANCE.palettes) || null;
    var returnToPalette = !hadPalette
      && typeof lastPalette === "string"
      && lastPalette !== ""
      && lastPalette !== "none"
      && lastPalette !== "northwave"
      && !!knownPalettes && knownPalettes.indexOf(lastPalette) !== -1
      && stored.paletteLastTheme === nextTheme;
    var mutate = function () {
      self.applyTheme(nextTheme);
      self.pinTheme();
      if (hadPalette) self.restoreDefaultPalette(shownTheme);
      else if (returnToPalette) self.restorePalette(lastPalette);
    };
    /* The circle grows out of the control that was pressed, and it does it without a view
       transition: theme-reveal.js lays a sheet of the old colour over the page with pointer-events
       off, applies the change underneath, and uncovers it with a hole that grows out of the control
       (a radial-gradient mask; theme-reveal.js carries why a clip-path circle cannot). The old
       view-transition version made the page deaf for its length - four presses 200ms apart landed
       once - which is why that one is gone and this one is a plain element. */
    var origin = (evt && (evt.currentTarget || evt.target)) || document.getElementById("hyt-theme-btn");
    if (window.HYTThemeReveal && typeof window.HYTThemeReveal.run === "function") {
      window.HYTThemeReveal.run(mutate, origin);
    } else {
      mutate();
    }
  }

  bindGlobalControls() {
    const themeBtn = document.getElementById("hyt-theme-toggle");
    if (themeBtn) {
      themeBtn.addEventListener("click", (e) => {
        e.preventDefault();
        this.toggleTheme();
      });
    }
  }

  t(key) {
    return (HYT_TRANSLATIONS.en && HYT_TRANSLATIONS.en[key]) || key;
  }
}

// Global instance
window.hytI18n = new I18nManager();
window.setHytTheme = function(theme) {
  if (window.hytI18n) window.hytI18n.applyTheme(theme);
};
window.toggleAppTheme = function(e) {
  if (e && e.stopPropagation) e.stopPropagation();
  if (window.hytI18n) window.hytI18n.toggleTheme();
};
window.toggleThemeDropdown = function(e) {
  if (e && e.stopPropagation) e.stopPropagation();
  if (window.hytI18n) window.hytI18n.toggleTheme();
};
window.setAppTheme = function(theme) {
  if (window.setHytTheme) window.setHytTheme(theme);
  const menu = document.getElementById("theme-dropdown-menu");
  if (menu) menu.classList.remove("show");
};
window.setAppThemeMode = function(mode) {
  if (window.hytI18n) {
    window.hytI18n.applyTheme(mode === "light" ? "light" : "dark");
  }
  const menu = document.getElementById("theme-dropdown-menu");
  if (menu) menu.classList.remove("show");
};
window.hytSignOut = function(e) {
  if (e && e.preventDefault) e.preventDefault();
  const savedTheme = localStorage.getItem("hyt_theme") || "light";
  const savedLang = localStorage.getItem("hyt_lang") || "en";

  // Clear authentication token from sessionStorage and API client
  if (window.HYT_API && typeof window.HYT_API.logout === "function") {
    window.HYT_API.logout();
  }
  try {
    window.sessionStorage.removeItem("hyt_token");
    window.sessionStorage.removeItem("hyt_student_faculty");
    window.sessionStorage.removeItem("hyt_student_dept");
  } catch (err) {
    // sessionStorage might be restricted in some environments
  }
  window.HYT_SESSION = null;

  // Clear all legacy user credentials and session variables
  localStorage.removeItem("user");
  localStorage.removeItem("role");
  localStorage.removeItem("user_role");
  localStorage.removeItem("user_name");
  localStorage.removeItem("user_email");
  localStorage.removeItem("faculty");
  localStorage.removeItem("department");
  localStorage.removeItem("auth_token");
  localStorage.removeItem("hyt_auth");
  localStorage.removeItem("hyt_user");

  // Strictly preserve language and visual theme preferences
  localStorage.setItem("hyt_lang", savedLang);
  localStorage.setItem("hyt_theme", savedTheme);

  const isInPages = window.HYT_SITE_ROOT ? false : window.location.pathname.includes("/pages/");
  window.HYT_NAV.go(isInPages ? "auth.html" : "pages/auth.html");
};
document.addEventListener("click", (e) => {
  const themeMenu = document.getElementById("theme-dropdown-menu");
  if (themeMenu && !e.target.closest("#theme-dropdown-wrapper")) {
    themeMenu.classList.remove("show");
  }
});
document.addEventListener("DOMContentLoaded", () => {
  window.hytI18n.init();
});

/* A place is printed as a country name, never a code. The data carries both: opportunities keep
   lower-case ISO codes inside their own location string, and a few hundred catalog rows say
   "USA" where the rest say "United States". One table, used everywhere a place is printed. */
(function () {
  var NAMES = {
    ae: 'United Arab Emirates', sa: 'Saudi Arabia', qa: 'Qatar', kw: 'Kuwait', bh: 'Bahrain', om: 'Oman',
    jo: 'Jordan', lb: 'Lebanon', eg: 'Egypt', ma: 'Morocco', tn: 'Tunisia', dz: 'Algeria', ly: 'Libya',
    sd: 'Sudan', iq: 'Iraq', sy: 'Syria', ye: 'Yemen', ps: 'Palestine', tr: 'Turkey', ir: 'Iran',
    us: 'United States', usa: 'United States', ca: 'Canada', mx: 'Mexico', br: 'Brazil',
    ar: 'Argentina', cl: 'Chile', co: 'Colombia', pe: 'Peru',
    gb: 'United Kingdom', uk: 'United Kingdom', ie: 'Ireland', fr: 'France', de: 'Germany',
    nl: 'Netherlands', be: 'Belgium', lu: 'Luxembourg', ch: 'Switzerland', at: 'Austria',
    es: 'Spain', pt: 'Portugal', it: 'Italy', gr: 'Greece', hr: 'Croatia', rs: 'Serbia',
    si: 'Slovenia', sk: 'Slovakia', cz: 'Czechia', pl: 'Poland', hu: 'Hungary', ro: 'Romania',
    bg: 'Bulgaria', se: 'Sweden', no: 'Norway', dk: 'Denmark', fi: 'Finland', is: 'Iceland',
    ee: 'Estonia', lv: 'Latvia', lt: 'Lithuania', ua: 'Ukraine', ru: 'Russia',
    in: 'India', pk: 'Pakistan', bd: 'Bangladesh', lk: 'Sri Lanka', np: 'Nepal',
    cn: 'China', jp: 'Japan', kr: 'South Korea', sg: 'Singapore', my: 'Malaysia', id: 'Indonesia',
    th: 'Thailand', vn: 'Vietnam', ph: 'Philippines', hk: 'Hong Kong', tw: 'Taiwan',
    au: 'Australia', nz: 'New Zealand', za: 'South Africa', ng: 'Nigeria', ke: 'Kenya',
    gh: 'Ghana', et: 'Ethiopia', jm: 'Jamaica', tt: 'Trinidad and Tobago'
  };
  function named(code) {
    var k = String(code || '').toLowerCase();
    return Object.prototype.hasOwnProperty.call(NAMES, k) ? NAMES[k] : null;
  }
  function place(value) {
    var s = String(value == null ? '' : value).trim();
    if (!s) return '';
    var bare = named(s);
    if (bare) return bare;
    var m = s.match(/^(.*?)[,\s]+([A-Za-z]{2,3})$/);
    if (m) {
      var n = named(m[2]);
      if (n) return (m[1].trim() + ', ' + n).replace(/^,\s*/, '');
    }
    return s;
  }
  window.HYT_PLACE = place;
  window.HYT_COUNTRY_NAME = named;
})();
