# The roadmap tree

Generated from `frontend/data/track-ladders.json` by `node scripts/ci/roadmap-tree-doc.js`.
The ladders are the data; this page is what they say. Do not hand-edit it.

A family is a track family in the catalogue. A layer is a stage of the path, in order. A step is
what a student does in that stage, and the courses under a step are real rows of
`frontend/data/courses-catalog.json`, printed with the id the catalogue gives them.
`scripts/ci/verify-track-ladders.js` fails the build when a step names a course that does not
resolve, so nothing on this page is a course that does not exist.

The path is HuntYourTrack's own recommendation. It is not a requirement or a stated
prerequisite of any provider or university, and it is not drawn from a provider syllabus.

31 families · 152 layers · 405 steps · 722 courses

| # | Family | Layers | Steps | Courses | Where a step has no course |
|---|---|---|---|---|---|
| 1 | General Studies | 5 | 15 | 29 | — |
| 2 | Business and Management | 5 | 15 | 30 | — |
| 3 | Software Engineering | 5 | 15 | 30 | — |
| 4 | Health and Healthcare | 5 | 14 | 26 | 1 named below |
| 5 | Data Science | 5 | 15 | 30 | — |
| 6 | Data Science and AI | 5 | 15 | 30 | — |
| 7 | DevOps and Cloud | 5 | 15 | 30 | — |
| 8 | Cybersecurity | 5 | 15 | 30 | — |
| 9 | Web Development | 5 | 11 | 11 | 4 named below |
| 10 | Mobile Development | 4 | 5 | 5 | 7 named below |
| 11 | UI/UX and Product Design | 5 | 15 | 29 | — |
| 12 | Design, Art and Creative Practice | 5 | 9 | 17 | 6 named below |
| 13 | Fintech and Finance | 5 | 15 | 30 | — |
| 14 | Science | 5 | 15 | 30 | — |
| 15 | Engineering | 5 | 13 | 23 | 2 named below |
| 16 | Languages and Culture | 5 | 14 | 20 | 1 named below |
| 17 | Humanities | 5 | 14 | 26 | 1 named below |
| 18 | Digital Marketing | 5 | 15 | 30 | — |
| 19 | Web Development | 5 | 15 | 28 | — |
| 20 | Education and Teaching | 5 | 15 | 26 | — |
| 21 | Law and Regulation | 5 | 14 | 26 | 1 named below |
| 22 | Networking | 5 | 15 | 28 | — |
| 23 | Mechanical Engineering | 5 | 15 | 25 | — |
| 24 | Public Health | 5 | 14 | 27 | 1 named below |
| 25 | Electrical Engineering | 5 | 13 | 13 | 2 named below |
| 26 | Medicine and Clinical Care | 5 | 15 | 24 | — |
| 27 | Entrepreneurship | 5 | 14 | 24 | 1 named below |
| 28 | Agriculture and Food Systems | 4 | 3 | 3 | 9 named below |
| 29 | English and Communication | 5 | 15 | 30 | — |
| 30 | Sustainable Agriculture | 4 | 8 | 8 | 4 named below |
| 31 | Civil Engineering | 5 | 4 | 4 | 11 named below |

## 1. General Studies

_Study, write, think and use a computer: the skills every other path assumes._

### Layer 1 — Study and think

The habits the rest of the path rests on.

| Step | Courses |
|---|---|
| **How to study** | Study skills course with The Open University (for free!) — Institute of Coding `course-institute-of-coding-78baf8`<br>Critical Thinking Skills for University Success — University of Sydney `course-university-of-sydney-f6da69` |
| **Critical thinking** | Foundations of Critical Thinking — CodeSignal `coursera-cVZVZO9jEfGctBL_wip0Ew`<br>Critical Thinking for Decision Making — Creo Incubator `coursera-H9ijwcbvEfCdRxI8njT0XQ` |
| **Problem solving** | Introduction to Computational Thinking — Massachusetts Institute of Technology `course-massachusetts-institute--1d4b9a`<br>Consulting Approach to Problem Solving – UCM — Catholic University of Mozambique `course-catholic-university-of-m-93c09a` |

### Layer 2 — Write and speak

Say what you mean, in writing and out loud.

| Step | Courses |
|---|---|
| **Written communication** | Critical Reading and Writing Skills with GenAI — The Hong Kong University of Science and Technology `coursera-9dPEVtfFEe-9gA68RiOXQw`<br>Don’t Lose Your Voice: Writing Well with AI — Skillshare `coursera-8tNIr6yaEfGpnw6FBE5A7Q` |
| **Speaking and presenting** | Public Speaking and Presentations — Arizona State University `coursera-rjHMgaPpEe21tw4EHLKtIw`<br>Architecture and Communication in Organizations — Massachusetts Institute of Technology `course-massachusetts-institute--b6f8b3` |
| **Working in a team** | Business Communication for Career Growth — EDUCBA `coursera-ZCmnLCwWEfGT9Qr_3Ae42Q`<br>Communication as a Technical Leader — University of Colorado Boulder `coursera-Jejq_DONEe2tpQ5y4J14fw` |

### Layer 3 — Use a computer well (pick one)

The software a first job hands you on day one.

| Step | Courses |
|---|---|
| **Computers and the internet** | Fundamentals of Digital Literacy Training — Simplilearn `coursera-9IJndtEOEfGgOg7_1h4IWw`<br>International Certification of Digital Literacy (ICDL) — Africa International University `course-africa-international-uni-b2a0e2` |
| **Documents and spreadsheets** | Microsoft Excel: From Basics to AI-Powered Workflows — SkillsBooster Academy `coursera-12bAcdAoEfCROQr_3AKDdw`<br>From Print to Digital: Technologies of the Word, 1450-Present — Massachusetts Institute of Technology `course-massachusetts-institute--6d2af7` |
| **Working with data** | ChatGPT for Work & Career Productivity — LearnKartS `coursera-fDXd-b4ZEfCXDBKsCHYbwQ`<br>Leading with Power Skills: Working with Personality Types — University of Maryland, College Park `coursera-40FkQCghEe-I1wr_7a5dgw` |

### Layer 4 — Find and judge evidence

Read a source properly and know what it can carry.

| Step | Courses |
|---|---|
| **Finding sources** | Doctoral Seminar in Research Methods I — Massachusetts Institute of Technology `course-massachusetts-institute--2c6e5a`<br>Academic Research Types and Methods — University of California, Davis `coursera-faJf_fX1Ee6g9w7H2zB4Lw` |
| **Reading the numbers** | Empathic AI Communication and Analysis — Coursera `coursera-oItbXfUOEfCkURJ26JwNHQ` |
| **Citing and reporting** | Effective Business Writing — Logical Operations `coursera-fg5Q9dqIEfCilA75SlTASQ`<br>Resume Writing: Create Job-Winning Resumes — EDUCBA `coursera-jZVnTiwVEfGn5wr_1_-lUQ` |

### Layer 5 — Ship a project

Turn the term into one piece of work you can show.

| Step | Courses |
|---|---|
| **Plan it** | Materials Project Laboratory — Massachusetts Institute of Technology `course-massachusetts-institute--ffd4f8`<br>Build Healthcare Capstone Project — Microsoft `coursera-rJKrspJ4EfG9Kw7Ug-GUQQ` |
| **Build it** | CompTIA Project+ — InfoSec Institute `course-infosec-institute-22800b`<br>Conflict Management Project — University of California, Irvine `coursera-Fle9Xzu7EeW6UhL5OnDMBQ` |
| **Present it** | Presentation Skills for Beginners — Packt `coursera-Itd64lRbEfGwUwr__lZG-w`<br>Academic Skills for University Success: Capstone — University of Sydney `course-university-of-sydney-074156` |

## 2. Business and Management

_How a company makes money, runs its people and reads its numbers._

### Layer 1 — How a business works

Value, customers and the vocabulary the rest of the path uses.

| Step | Courses |
|---|---|
| **What a business is** | Introduction to Business Analysis — IBM `coursera-zPU_kmRfEe-e0g4kKcdYJQ`<br>Introduction to Business Analytics: Communicating with Data — University of Illinois Urbana-Champaign `coursera-rDis-afYEeiRNw4jwPDDmA` |
| **Business models** | Business Model Foundations: Building Value-Driven Firms — Packt `coursera-Ak4dtIBiEfGVHwr_-s5Tdw`<br>Business Strategy: Value Proposition Essentials — Coursera `coursera-uqV8ciJFEe-I1wr_7a5dgw` |
| **Reading the numbers** | Introduction to Financial and Managerial Accounting — Massachusetts Institute of Technology `course-massachusetts-institute--ba71fe`<br>Business Analysis Fundamentals — Microsoft `coursera-flmNTtC1Ee6nxA4x05rFvw` |

### Layer 2 — Money and accounting

Read a balance sheet, and know why profit is not cash.

| Step | Courses |
|---|---|
| **Financial accounting** | Financial Accounting Fundamentals — University of Virginia `coursera-XvJBLJVHEea0-w59UvC4Ag`<br>Introduction to Financial Accounting — Jamia Tur Rasheed, Karachi `course-jamia-tur-rasheed-karach-4b4b6a` |
| **Managerial accounting** | Financial and Managerial Accounting — Massachusetts Institute of Technology `course-massachusetts-institute--9c9702`<br>Analyze & Apply Cost Accounting Fundamentals — EDUCBA `coursera-gWWiutmoEfCilA75SlTASQ` |
| **Finance for managers** | Course MOOC Sustainable Corporate Finance — Erasmus University Rotterdam `course-erasmus-university-rotte-6fb094`<br>Financial Management I — Paragon International University `course-paragon-international-un-c05221` |

### Layer 3 — Lead people (pick one)

Hiring, feedback and the difference between managing and leading.

| Step | Courses |
|---|---|
| **What leadership is** | What is Leadership? — Deakin University `futurelearn-deakin-university-what-is-leadership`<br>Cross-Cultural Leadership — Massachusetts Institute of Technology `course-massachusetts-institute--fa7982` |
| **Teams and motivation** | Essentials of Remote Team Management — SkillUp `coursera-2aGs7EpsEfCnugr_-njfqw`<br>Foundations of Sales Team Leadership — LearnQuest `coursera-XeKRdYz5EfCWYxI4N3bFDw` |
| **Negotiation** | Negotiation, Influence & Executive Presence — The CareerTrek Company `coursera-VM4sk6EcEfGF_Q7DKi9yzw`<br>Negotiation skills: Negotiate and resolve conflict — Macquarie University `coursera-Svw7kKXDEeiuigqo2O4RrA` |

### Layer 4 — Strategy and operations

Where to compete and how the work actually gets done.

| Step | Courses |
|---|---|
| **Strategy** | Executing Strategy for Results — Massachusetts Institute of Technology `course-massachusetts-institute--a8dd0c`<br>Agile Leadership and Data-Driven Strategy — University of Glasgow `coursera-_Ah_FH-lEe2MDA4NmZ7FXQ` |
| **Operations and supply** | Foundations of HR Operations — HRCI `coursera-2KsSlxHHEfGJVwr_09NUnQ`<br>Introduction to Operations Management — University of Pennsylvania `coursera-dwUPa14hEeWhGRIiCxDaqw` |
| **Projects and change** | Project Management Fundamentals — Microsoft `coursera-lgy789C8Ee6SjxKHxThXWw`<br>Agile Project Management and Scrum Essentials — John Wiley & Sons `coursera-mpOFw8J0EfGf_RL_5W_m-Q` |

### Layer 5 — Customers and decisions

Find the customer, sell to them, and measure what came back.

| Step | Courses |
|---|---|
| **Marketing** | Introduction to AI for marketing professionals — AI Business School `coursera-VxrMTYS7EfCp-hKD3w1ByQ`<br>Digital Marketing Fundamentals — Madecraft `coursera-Gd5v5kHaEfGrpw5VPx756Q` |
| **Sales** | Entrepreneurial Sales — Massachusetts Institute of Technology `course-massachusetts-institute--13af53`<br>B2B Sales Foundations For Complex Deals — The Expert Academy `coursera-HPHIy_BREfCkURJ26JwNHQ` |
| **Analytics for decisions** | Business Analytics and Data Science Essentials — EDUCBA `coursera-XcuqPC2oEfGygxLr6QNK7w`<br>Business Analytics Essentials for Managers — Harvard Business Review `coursera-IwLwLN9iEfGvCAr_7yJefQ` |

## 3. Software Engineering

_Learn to program, then learn to build software a team can ship and maintain._

### Layer 1 — Programming foundations

One language, learned properly.

| Step | Courses |
|---|---|
| **Write your first programs** | Introduction to Programming in Java — Massachusetts Institute of Technology `course-massachusetts-institute--3df8b8`<br>An Introduction to Programming using Python — University of Leeds `coursera-Djz8n7ROEe2GGAqyWdJs5Q` |
| **Python** | Python Programming Essentials — Rice University `coursera-7zlrfeNdEeafIArLeQBXwg`<br>Amazon Q Developer Beginner Training for Python — Simplilearn `coursera-sSkP75SHEfGPmxKUvFioHQ` |
| **C++ or Java** | C++ Programming Fundamentals — Microsoft `coursera-9y4JG4yvEfC1HQ5qEZO1qw`<br>C++ Programming Fundamentals for Beginners — The Skill Valley `coursera-NvqXZeTXEfGfjA7__gzdJw` |

### Layer 2 — Data structures and algorithms

The part that decides whether a program survives real input.

| Step | Courses |
|---|---|
| **Data structures** | Apply C# Fundamentals and Data Structures — EDUCBA `coursera-yBVYC42DEfGYQQr__EfTsQ`<br>Data Structures Fundamentals and Implementation — The Skill Valley `coursera-d_yBhuJKEfGaOgr_82m2ww` |
| **Algorithms** | Introduction to Algorithms (SMA 5503) — Massachusetts Institute of Technology `course-massachusetts-institute--f85bbb`<br>Foundations of Data Structures & Algorithms — Packt `coursera-mD91fxlbEfGIrxJz6x1RaQ` |
| **Complexity and performance** | Automata, Computability, and Complexity — Massachusetts Institute of Technology `course-massachusetts-institute--ead922`<br>Algorithms and Complexity — University of London `coursera-F9U644l-EfCTCQ7va5w3pQ` |

### Layer 3 — Software design

Code that someone else can read and change.

| Step | Courses |
|---|---|
| **Object-oriented design** | Introduction to C Memory Management and C++ Object-Oriented Programming — Massachusetts Institute of Technology `course-massachusetts-institute--9de28c`<br>Beginner Object-Oriented Programming in C# and .NET Core — Packt `coursera-xnGanJ73EfCwfRIq2mRCBw` |
| **Design patterns** | Software Design Methods and Tools — University of Colorado System `coursera-xkJeRWOTEeeqbxLIz9M6nA`<br>Clean Code and Refactoring Techniques — Edureka `coursera-1WLhgE0iEfGG0w5Cy0EA8w` |
| **Architecture** | Scalable Availability in Software Architecture — Atchison Academy `coursera-PKMFvwkmEfGRuRI3dERAEQ`<br>Introduction to Cloud Foundry and Cloud Native Software Architecture — Linux Foundation `edx-the-linux-foundation-introduction-to-cloud-foundry-and-cloud-native-software-architecture` |

### Layer 4 — Work in a team

How software actually gets made.

| Step | Courses |
|---|---|
| **Version control** | DevOps Essentials and Version Control with Git — Edureka `coursera-zciIficlEfCoAA4eHzdziQ`<br>Foundations of DevOps and Git — Packt `coursera-oebqqk5QEe-SdxJ_Axw1wQ` |
| **Agile and scrum** | Agile Project Management Essentials — Whizlabs `coursera-JTNEg_LCEfGhdQ7_wAjrTQ`<br>Introduction to Agile Development and Scrum — IBM `coursera-KsqbpvCQEeuaOxJclk1ROQ` |
| **Code review and collaboration** | AI Code Review Automation with GitHub Actions — Pragmatic AI Labs `coursera-FsXpEjH6EfGiNxIAqPzoRw`<br>Effective Code Review Practices — Board Infinity `coursera-ic9hth6iEfCgrRIWRVUcaw` |

### Layer 5 — Ship and keep it running

Tests, releases and the change that does not break the product.

| Step | Courses |
|---|---|
| **Testing** | Beginner's Guide to Unit Testing — Scrimba `coursera-HCwtGmwtEe-CUA7-5BJkaw`<br>Cloud-Based Testing Platforms Getting Started — Coursera `coursera-03Mj26UVEfClWRLI78aa3Q` |
| **CI/CD and DevOps** | CI/CD for Software Developers — Codio `coursera-ev-L_Fk1Ee2BpgoPo9s9Xw`<br>Python Test Automation with Pytest and GitHub Actions CI/CD — Packt `coursera-NPYwxdlLEfGBwhL_8uJ1tQ` |
| **Build something real** | JavaScript Full Stack Capstone Project — IBM `coursera-qnjhdI7-Ee6xzArT8MnIvQ`<br>Application Programming Fundamentals — LearnQuest `coursera-X-rCCAmgEeuICA5G5305fQ` |

## 4. Health and Healthcare

_The body, then populations, then the clinic, then the system that delivers care._

### Layer 1 — The body

The vocabulary every health course assumes.

| Step | Courses |
|---|---|
| **Physiology** | Vital Signs: Understanding What the Body Is Telling Us — University of Pennsylvania `coursera-5zjIsJq-EeW_wArffOXkOw` |
| **Biology and disease** | Fundamentals of Biology — Massachusetts Institute of Technology `course-massachusetts-institute--1a1919`<br>Heart Health: A Beginner's Guide to Cardiovascular Disease — University of Reading `futurelearn-university-of-reading-heart-health` |
| **Anatomy** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 2 — Populations

How health is measured across people, and why policy wins.

| Step | Courses |
|---|---|
| **Public health** | Chemicals in the Environment: Toxicology and Public Health (BE.104J) — Massachusetts Institute of Technology `course-massachusetts-institute--39f0bf`<br>GIS Fundamentals for Public Health Research — Icahn School of Medicine at Mount Sinai `coursera--rvqdeRJEfClPRLQcNlmyw` |
| **Epidemiology** | Genetic Epidemiology Foundations — University of Colorado System `coursera--vwROeU9EemxcA6MYUxOhg`<br>Public Health in Epidemiology — Harvard University `course-harvard-university-b3bef0` |
| **Health policy** | Health Systems Management, MHA — George Mason University `course-george-mason-university-8167cd`<br>Advancing Health Equity: A Guide to Reducing Bias in Healthcare — University of Michigan `coursera-P2DL3y-pEe2rxxLf5KsrIw` |

### Layer 3 — The clinic

What happens in front of a patient.

| Step | Courses |
|---|---|
| **Clinical assessment** | A Clinical Approach to the Human Brain — Massachusetts Institute of Technology `course-massachusetts-institute--c819bc`<br>AI-Driven Clinical Documentation — Microsoft `coursera-dZf5DItZEfGQCAr_15449Q` |
| **Conditions and treatment** | Chronic Disease Risk and Cancer Care — Macmillan Learning `coursera-JmbXbLXoEfGYTgr_xdcGcQ`<br>Nutrition and Disease Prevention — Taipei Medical University `coursera-I1ZzMsIBEfG7pRL__-G63w` |
| **Nursing and care** | Applying AI in Nursing Practice — Duke University `coursera-NsGWpE04EfGcdwr_wlrQIw`<br>Effective Communication for Nursing Associates — Sage Publications `coursera-Hpt0e0l9EfGWZw5xfE8yjQ` |

### Layer 4 — Mind and behaviour

The other half of health.

| Step | Courses |
|---|---|
| **Mental health** | Autism and Mental Health — Curtin University `edx-curtin-university-autism-and-mental-health`<br>Mental Health Medicines Management for Nurses — Sage Publications `coursera-ZOv33klgEfGWZw5xfE8yjQ` |
| **Psychology** | Population Health: Health & Health Behaviour — Universiteit Leiden `coursera-Tk_e46U_EeiIkg4uk05_oA` |
| **Wellbeing** | LISTEN: Supporting emotional wellbeing in diabetes care — Deakin University `futurelearn-deakin-university-listen-supporting-emotional-wellbeing-in-diabetes-care`<br>Mindfulness and Well-being: Foundations — Rice University `coursera-d6HhKSKkEeqYXAq7I-rCSw` |

### Layer 5 — Data, systems and careers

The evidence a health claim rests on, and where you fit.

| Step | Courses |
|---|---|
| **Health data** | Digital Health Data Governance: From EHRs to AI Ethics — STARWEAVER `coursera-fbnDS5eWEfCB9Ar_xpCyWw`<br>Foundations of Healthcare Data Privacy — SkillUp `coursera-a1h97w2MEfGRuRI3dERAEQ` |
| **Research and evidence** | Career Options for Biomedical Research — Massachusetts Institute of Technology `course-massachusetts-institute--22d09c`<br>Foundations of Health Psychology and Research — Macmillan Learning `coursera-qBo5pbXNEfG3kwr_8v0e5Q` |
| **Management and careers** | Introduction to Healthcare Management — University of Michigan `coursera-zZiXF_4KEey67Q5PadiO8Q`<br>Healthcare Management: Organisational Insights — Taipei Medical University `coursera-yELqkmlOEfGkPwr__ooVdQ` |

## 5. Data Science

_From a spreadsheet to a model: statistics, the tools, and what the numbers can say._

### Layer 1 — What data work is

The shape of the job and the vocabulary.

| Step | Courses |
|---|---|
| **Data literacy** | The Essentials of Data Literacy Online Course — Davidson College `edx-davidson-college-the-essentials-of-data-literacy-online-course`<br>Data Literacy – What is it and why does it matter? — University of Warsaw `coursera-S5Z3XP6bEeucKgqtjqzixw` |
| **The analyst role** | Intro to Analytic Thinking, Data Science, and Data Mining — University of California, Irvine `coursera-XiKGp-DYEeqx-gqteejjRw`<br>Apply SPSS Fundamentals for Data Analysis — EDUCBA `coursera-afGrduSzEfClPRLQcNlmyw` |
| **Statistics first** | Introduction to Probability and Statistics — Massachusetts Institute of Technology `course-massachusetts-institute--404e4f`<br>Introduction to Probability and Data with R — Duke University `coursera-2dHcFsRdEeW2JxKnR3RyOw` |

### Layer 2 — The tools

The software the work happens in.

| Step | Courses |
|---|---|
| **Python for data** | Hello, Python! — Google `coursera-F5VHan3vEfCzbgr_1h6UfQ`<br>Basic Programming in Python I — Northeastern University `coursera-9In9NcwUEe6SjxKHxThXWw` |
| **SQL** | Foundations for Big Data Analysis with SQL — Cloudera `coursera-frVZMy7BEeieyQoEmfUmdA`<br>Introduction to Regular Expressions in SQL — Coursera `coursera-uwguw9pwEeuhTA7rqAAauw` |
| **Spreadsheets and BI** | Everyday Excel: Essential Skills — University of Colorado Boulder `coursera-wqw4sT1hEeq9NgqbACiS5w`<br>Excel and Copilot Fundamentals — Microsoft `coursera-I8mIMYbZEe--oAr_y6Q6Xw` |

### Layer 3 — Analysis

Cleaning, exploring and reading data honestly.

| Step | Courses |
|---|---|
| **Cleaning and wrangling** | Apply Data Cleaning Basics — Coursera `coursera-xqz3jULJEfGuHAr_wKA_Uw`<br>Data Cleaning with Power BI — Packt `coursera-1GLD0twdEfCHTg5dRViX4w` |
| **Exploratory analysis** | Exploratory and Descriptive Statistics — Sage Publications `coursera-hFeQ349REfGYQQr__EfTsQ`<br>Exploratory Data Analysis — Johns Hopkins University `coursera-hwiBZm0vEeWbyw5d8C-Blw` |
| **Visualisation** | Interactive Data Visualization and Society — Massachusetts Institute of Technology `course-massachusetts-institute--9e5f09`<br>Fundamentals of Visualization with Tableau — University of California, Davis `coursera-VuRXs3EiEeWrAxJQXw-8PQ` |

### Layer 4 — Models

What a model learns, and when not to use one.

| Step | Courses |
|---|---|
| **Machine learning** | Foundations of Machine Learning — Fractal Analytics `coursera-QEz6fkGAEe6U4g7a-RyA1w`<br>Applied Machine Learning in Python — University of Michigan `coursera-di4l_R0lEeaP7xL2JHHq4w` |
| **Modelling and regression** | Regression Modeling Fundamentals — SAS `coursera-SYwCA_eDEeqy0w44Zxfpuw`<br>Bayesian Regression and Model Selection — University of Pittsburgh `coursera-NfbEy6YEEfC5nAr_zvbGKQ` |
| **AI in the toolkit** | Big Data, Artificial Intelligence, and Ethics — University of California, Davis `coursera-W0t1pk86Eem5IQ5Koqu4WA`<br>ChatGPT & Generative AI for Data Analytics — Maven Analytics `coursera-RUCcraXEEe-syBKvuiDv_w` |

### Layer 5 — The work you show

One end-to-end piece with a result you can defend.

| Step | Courses |
|---|---|
| **A capstone** | Applied Data Science Capstone — IBM `coursera-uZZCOk-0Eei5shJ0GHcv-g`<br>Bayesian Statistics: Capstone Project — University of California, Santa Cruz `coursera-50CbBIXOEeuuVxILgxt9Nw` |
| **A real project** | Big Data - Capstone Project — University of California, San Diego `coursera-djn5oBJgEeaoZBKRisF_Dw`<br>Data Analysis with Python Project — University of Colorado Boulder `coursera-hqM8lCdHEe6Ksg4d3AQmNQ` |
| **Reporting it** | Analytics: Uncover Key Report Insights — Coursera `coursera-fYLE5KqQEfCK2RJYz7KGmw`<br>Data Storytelling with Power BI — Edureka `coursera-eZslrldoEe6rZAooU_uugw` |

## 6. Data Science and AI

_Python, then statistics, then the models people mean when they say AI._

### Layer 1 — Python and the maths

The language and the maths a model is built from.

| Step | Courses |
|---|---|
| **Python from zero** | CS50's Introduction to Programming with Python — Harvard University `course-ai-04`<br>AI Foundations with Python: Build & Visualize — EDUCBA `coursera-hzqayoJOEfCp9hJwUBtuaw` |
| **Linear algebra and calculus** | Linear Algebra and Regression Fundamentals for Data Science — University of Pittsburgh `coursera-dPKHkFJTEfCEfQ7qBIGcaw`<br>Linear Algebra for Machine Learning & AI — Birla Institute of Technology & Science, Pilani `coursera-99XJ4jFgEfC17w4d32lFFQ` |
| **Probability** | Statistical and Probabilistic Foundations of AI — RWTH Aachen University `edx-rwth-aachen-university-statsai`<br>Probabilistic Graphical Models: A Compact Introduction — Coursera `coursera-nBA6WBC1EfG_Jg4uAyV4VQ` |

### Layer 2 — Data before models

Cleaning, querying and exploring.

| Step | Courses |
|---|---|
| **Data analysis** | Matrix Methods in Data Analysis, Signal Processing, and Machine Learning — Massachusetts Institute of Technology `course-massachusetts-institute--3db443`<br>AI for Data Analysis — Google `coursera-Etd3HrslEfCpcgr_5Upiow` |
| **SQL and storage** | Introduction to SQL and relational databases — Universitat Politècnica de València `coursera-z2hE2VfwEfCekhJDthqyWw`<br>Data Storage and Management for Big Data — Microsoft `coursera-wBYtMroaEfCh_g7IcfE8GQ` |
| **Visualisation** | AI for Data Visualization — Codecademy `course-codecademy-ab2906`<br>AI-Assisted Data Visualization with Claude Code — CodeSignal `coursera-jQ5A8O9bEfGM-A7_-BTxEQ` |

### Layer 3 — Machine learning

Supervised and unsupervised learning, measured honestly.

| Step | Courses |
|---|---|
| **Supervised learning** | Introduction to Machine Learning — Massachusetts Institute of Technology `course-massachusetts-institute--547de4`<br>Apply Machine Learning Foundations with Python — EDUCBA `coursera-DV3lGZrIEfGvDQ4uxauXYQ` |
| **Unsupervised learning** | AI skills: Introduction to Unsupervised, Deep and Reinforcement Learning — Delft University of Technology `edx-delft-university-of-technology-ai-skills-introduction-to-unsupervised-deep-and-reinforcement-learning`<br>Applied Unsupervised Learning in Python — University of Michigan `coursera-RU2Leg41Ee-F5Ar_6pGsqw` |
| **Evaluation** | Model Evaluation and Benchmarking — Coursera `coursera-iqxNXYOcEfCvdQ4io03RrQ`<br>Data Processing, Machine Learning, and Model Evaluation — John Wiley & Sons `coursera-CEXjYhkoEfGNCQ7sHipDIw` |

### Layer 4 — Deep learning

Networks, transformers and the architectures behind modern AI.

| Step | Courses |
|---|---|
| **Neural networks** | Introduction to Deep Learning & Neural Networks with Keras — IBM `coursera-fJCXLJkeEeml5wpuotDEDA`<br>Deep Neural Network for Beginners Using Python — Packt `coursera-vCPD-zmXEe-xLxIpRr2Opw` |
| **PyTorch and TensorFlow** | Deep Learning Foundations with PyTorch — EDUCBA `coursera-YOfxbY8eEfG3kA4KSPPLQw`<br>Deep Learning Foundations with PyTorch — Edureka `coursera-zIK3gchVEfGeXA7_7n6O_Q` |
| **Language and vision** | Building AI Agents: Automation and NLP Foundations — Coursera `coursera-X32yXvmOEe-jCgr_wH8PfQ`<br>Introduction to Transformer Models for NLP: Building NLP Solutions — Pearson `coursera-qBs8GX1TEfCk5w7INpzfPQ` |

### Layer 5 — Ship it (pick one)

Get a model into a product and keep it honest.

| Step | Courses |
|---|---|
| **Generative AI and agents** | Foundation Models and Generative AI — Massachusetts Institute of Technology `course-massachusetts-institute--a62259`<br>Generative AI Foundations — Edureka `coursera-wnGjt9q_Ee6KOQ57xsF-aw` |
| **MLOps** | Foundations of MLOps and Production AI Systems — IBM `coursera-6GQXac7XEfGu2wr_0viJBw`<br>Python Essentials for MLOps — Duke University `coursera-H7phRx_qEe2Psg5YTxx2NQ` |
| **Responsible AI** | Introduction to AI Ethics — RWTH Aachen University `edx-rwth-aachen-university-ethicsai`<br>AI Ethics for Professionals — Davidson College `edx-davidson-college-the-ethics-of-ai` |

## 7. DevOps and Cloud

_Linux and networks, then a cloud, then the automation that ships and runs it._

### Layer 1 — Systems and networks

The two things every cloud problem turns out to be.

| Step | Courses |
|---|---|
| **Linux** | CompTIA Linux+ V8: Essential Linux Management — Pearson `coursera-WJHrJOfEEfGx6Q7_2S6jow`<br>Foundations of Linux — Packt `coursera-arPsU7dpEe-sywr_75D7Fw` |
| **Networking** | Lab- AWS Network Firewall Fundamentals — Amazon Web Services `coursera-_bKG79lcEfGBwhL_8uJ1tQ`<br>Network Architecture Fundamentals — Google Cloud `coursera-24LXldnhEfG7gxL__EX9LQ` |
| **Scripting** | Practical Windows PowerShell Scripting: Building PowerShell Tools — Pearson `coursera-TsULrmmiEfCNmBLKjrx-sw`<br>The Bash Shell and Basic Scripting in Linux — Coursera `coursera-huPu7DZ5EeyTERK47a9PLQ` |

### Layer 2 — Cloud fundamentals (pick one)

Pick a platform and learn its core.

| Step | Courses |
|---|---|
| **Cloud concepts** | AWS: Fundamentals of Cloud Computing — Whizlabs `coursera-MDMxbjKAEfGgtxKKqvCj4w`<br>Cloud Computing and GCP Fundamentals — LearnKartS `coursera-ZIb5cxDvEe-0zw71G9qqWw` |
| **AWS** | AWS Cloud Essentials — Edureka `coursera-UEI6kV3rEe-6Bw5fJNBVGw`<br>AWS Cloud Foundations and Core Infrastructure — Packt `coursera-HQab5yEYEfG1twr_3EHELQ` |
| **Azure or Google Cloud** | AI-900 MS Azure AI Fundamentals — EDUCBA `coursera-eq01clWiEfCW8Q55q1kSNQ`<br>Azure AI and Healthcare Cloud Fundamentals — Microsoft `coursera-CN2xpX7MEfC2OhKwGgKtJw` |

### Layer 3 — Containers and infrastructure

Environments you can rebuild exactly.

| Step | Courses |
|---|---|
| **Docker** | Intro to Docker — Packt `coursera-GckA20H9EfC0sQr_9lgCRw`<br>Introduction to Docker and Containers — Pearson `coursera-ucbht3cWEfCUqgr_z0SQKQ` |
| **Kubernetes** | Kubernetes Fundamentals — LearnKartS `coursera-fsvfrBGpEe-d6hIj26omoQ`<br>Getting Started with Google Kubernetes Engine — Google Cloud `coursera-lAe6xrqUEeeJRwrm1qGMrA` |
| **Infrastructure as code** | Introduction to Terraform — Codio `coursera-uJ9tNVb3Ee2O6hIM21GqbQ`<br>Infrastructure Automation with Terraform — Whizlabs `coursera-MesYzsenEe2nBBITKf7k-Q` |

### Layer 4 — Automation and delivery

Pipelines and the release that needs nobody at 2am.

| Step | Courses |
|---|---|
| **CI/CD** | Build a CI/CD Pipeline — Pearson `coursera-Yi8ZqIqrEfC3UBLmYzJYIQ`<br>Build DevOps CI/CD Pipelines with Jenkins and Ansible — EDUCBA `coursera-x6-Zz9pIEfCNpAr_9XdsMQ` |
| **Automation and testing** | AI Infrastructure: Orchestration and Automation — Google Cloud `coursera-SH0EY6YWEfGIQBJejkoLQQ`<br>Automation in the AWS Cloud — Amazon Web Services `coursera-_wAorUwnEe6XUQp7mwOjCw` |
| **Configuration and secrets** | Kubernetes with Helm Charts: Deploy & Manage Apps — Coursera `coursera-NMmLDajREfC7FAr_15dkeQ`<br>Secure, Repeatable Delivery with Terraform and Vault — IBM `coursera-vLNth8slEfGf_RL_5W_m-Q` |

### Layer 5 — Run it in production

Monitoring, reliability, cost and the incident you will have.

| Step | Courses |
|---|---|
| **Monitoring** | Monitor an Apache Web Server using Ops Agent — Google Cloud `coursera-93YeJmkJEe-ZVAr_5CUYPw`<br>Azure Security and Observability Training — Simplilearn `coursera-34XSb8hkEfGhGBL_9a0e8Q` |
| **Reliability** | AWS Security Eng. - Incident Response Planning & Execution — Amazon Web Services `coursera-rTGruYtkEfGSIQ63EHgIaw`<br>Azure Automation, Resilience, and Cost Optimization — Edureka `coursera-Qw5lVO_XEfGtnBL_90he2w` |
| **Security and cost** | AWS Foundations: AWS Security Services — Pearson `coursera-zDvIxdwVEfG-FhL_8M94Ow`<br>AWS Security and Compliance Essentials — Whizlabs `coursera-G9na6d2PEfGeAA7_3x-fUQ` |

## 8. Cybersecurity

_How systems are attacked, how they are defended, and the rules that keep both honest._

### Layer 1 — IT foundations

You cannot secure what you cannot describe.

| Step | Courses |
|---|---|
| **Networks** | Cyber Threats and Network Security Foundations — Edureka `coursera-5xTov8OBEfCR6wr_yMSqQw`<br>Introduction to Network Security — University of London `coursera-A7g7jrgWEe2Qygqta7KH5Q` |
| **Operating systems** | Foundations of Ethical Hacking with Kali Linux — Packt `coursera-8wtFZFOkEfGKMRLzKeERxw`<br>Ethical Hacking with Kali Linux — IBM `coursera-bjhy5vuFEe-m2BKpUCEabw` |
| **Scripting for security** | Introduction to Python for Cybersecurity — Infosec `coursera-VRRFmnCSEeuGxgrFdetpfQ`<br>Automate Cybersecurity Tasks with Python — Google `coursera-7LHOTGUJEe21jBLFGcIQ1w` |

### Layer 2 — Security essentials

Confidentiality, integrity, availability, and risk.

| Step | Courses |
|---|---|
| **Security basics** | Introduction to Cybersecurity — Cisco Networking Academy `course-sec-02`<br>Cyber Security Basics: A Hands-on Approach — Universidad Carlos III de Madrid `edx-universidad-carlos-iii-de-madrid-cyber-security-basics-a-hands-on-approach` |
| **Cryptography** | Encryption and Cryptography Essentials — IBM `coursera-N3EyGZOGEe6RghJ0G7_aCw`<br>Applied Cryptography and PKI Security Essentials — The Skill Valley `coursera-GhHpsMI2EfGn6gr_-y5lYw` |
| **Identity and access** | Security Fundamentals and Identity Management — Packt `coursera-xWmahrOBEe-JHhL4HU-TUQ`<br>AWS Security, Identity & Cost Management — Whizlabs `coursera-cbNV_DiqEfGXARJht8jAvw` |

### Layer 3 — Attack and defend

How an attacker gets in, and what you do when the alarm goes off.

| Step | Courses |
|---|---|
| **Offensive security** | Ethical Hacking Essentials (EHE) — EC-Council `coursera-KzP-fzWKEe2quQ6OYH21ww`<br>Ethical Hacking Foundations — Packt `coursera-I1b3vEYpEe--LxKeIkG8pQ` |
| **Incident response** | Automated Cyber Security Incident Response — EDUCBA `coursera-z803El-hEe6yuQ41HILERQ`<br>Cyber Incident Response — Infosec `coursera-jzbpPAmrEeutYApDK7IjMQ` |
| **Vulnerability management** | CFR: Risk and Threat Analysis — CertNexus `coursera-vcS7oev_EfCNCQr_98rv0Q`<br>Cloud Security Governance and Threat Modeling — LearnKartS `coursera-J4DastTPEfCbngr_8AODCQ` |

### Layer 4 — Security in the cloud (pick one)

Security in an account you do not own.

| Step | Courses |
|---|---|
| **Cloud security** | Cloud Security Foundations — LearnKartS `coursera-l317l9TOEfCbngr_8AODCQ`<br>Cloud Security Fundamentals: AWS & Azure Focus — Packt `coursera-U59y3pVlEfGipQ7borvrxQ` |
| **Application security** | Systems and Application Security — ISC2 `coursera-Q-t361-8Ee-vHBLsSjPJnw`<br>OWASP Web Application Security — Edureka `coursera-tMXd-ji4EfGgXQ42HdZC0w` |
| **Network defence** | CISSP Domain 4: Communication and Network Security — InfoSec Institute `course-infosec-institute-ec0386`<br>CISSP Domain 4: Communication and Network Security — Infosec `coursera-RS-3UEGWEfClyxI_Dgx85Q` |

### Layer 5 — Governance and career

The compliance side, and where the job goes.

| Step | Courses |
|---|---|
| **Risk and compliance** | CISSP Domain 1: Security and Risk Management — InfoSec Institute `course-infosec-institute-d36d07`<br>CISSP Domain 1: Security and Risk Management — Infosec `coursera-ZXe0tj_wEfCXXhLR-bLm7w` |
| **Governance and frameworks** | Foundations of Governance, Risk, and Compliance — ISC2 `coursera-KRPIX5oNEfC0whK_moloMQ`<br>Agentic AI, Security, Governance & Operations — Microsoft `coursera-jg8wy4tfEfGmvhJp3jPOMQ` |
| **Privacy and law** | Data Privacy Fundamentals — Northeastern University `coursera-wQBy7rn8Eemhog4dV_k05A`<br>Introduction to Data Protection and Privacy — Coursera `coursera-zp4HQZn-Ee6_1grPgn_34w` |

## 9. Web Development

_From your first page to a full product with a URL you can send someone._

### Layer 1 — The page

What the browser actually receives.

| Step | Courses |
|---|---|
| **CSS** | Advanced HTML and CSS — The Odin Project `course-the-odin-project-8f7ea9` |
| **HTML** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Accessibility and the browser** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 2 — JavaScript

The language that makes the page do something.

| Step | Courses |
|---|---|
| **Language basics** | CS50 Web Programming with Python and JavaScript — Harvard University `course-web-01` |
| **The DOM and events** | Build Interactive Web Apps Using jQuery UI — EDUCBA `coursera-hZJZZN8lEfChOg4rqm_L-w` |
| **Async and APIs** | API Security with the Apigee API Platform — Google Cloud `coursera-baumlTm8Eeeahg4SvlLy9A` |

### Layer 3 — A framework (pick one)

Components and state: pick one and go deep.

| Step | Courses |
|---|---|
| **React** | React Foundations & Core Frontend Development — Packt `coursera-lJK0_SK6EfGElg5jGUWygQ` |
| **TypeScript** | Create a TypeScript 7 app — Pragmatic AI Labs `coursera-6F7jstnKEfG7gxL__EX9LQ` |
| **Vue or Angular** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 4 — The server

Routes, data and the back end behind the page.

| Step | Courses |
|---|---|
| **Node and Express** | Design Patterns & Fundamentals in Node.js — Packt `coursera-jZPeA8oUEfCeRwr_9S6d4Q` |
| **Databases** | Database Design and Basic SQL in PostgreSQL — University of Michigan `coursera-NGt9qDv4EeuwehK5Ir7QEw` |
| **APIs and auth** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 5 — Ship a product

A whole application with a URL you can send someone.

| Step | Courses |
|---|---|
| **Full stack end to end** | Full Stack Open: Deep Dive into Modern Web Development — University of Helsinki `course-web-02` |
| **Deploy and operate** | Build & Deploy a Tomcat Website: Design, Develop, Deliver — EDUCBA `coursera-sAAqXtP-EfCUKQr_3GN6mQ` |
| **A capstone** | JavaScript Full Stack Capstone Project — IBM `coursera-qnjhdI7-Ee6xzArT8MnIvQ` |

## 10. Mobile Development

_One platform, the patterns every phone app needs, and a release._

### Layer 1 — Programming before platforms

The language habits a phone app needs.

| Step | Courses |
|---|---|
| **Swift or Kotlin** | SwiftUI Covid19 Statistics Tracker with REST API & Swift 5 — Packt `coursera-rwpF95OoEfC0whK_moloMQ` |
| **Dart and Flutter** | Getting Started with Flutter & Dart — Packt `coursera-JGtfBv-zEe-glg6vww23RQ` |
| **Programming basics** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 2 — Build a screen

Layout, navigation and state on a phone.

| Step | Courses |
|---|---|
| **Android and Compose** | Working with Data in Android — Meta `coursera-XsJx2AxYEe2inQ7Ty0HBww` |
| **SwiftUI and iOS** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Cross-platform UI** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 3 — Data on the phone

APIs, storage and what happens offline.

| Step | Courses |
|---|---|
| **Local storage** | Build a Mobile App with Firebase — Scrimba `coursera-Zr5kYllgEe6vbRJrd0-TVw` |
| **REST and JSON** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Sync and offline** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 4 — Quality

Testing and performance on a device you do not control.

| Step | Courses |
|---|---|
| **Testing** | Web and Mobile Testing with Selenium — University of Minnesota `coursera-kDy16R-8Eee1gxLK2jyL4g` |
| **Performance** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Accessibility** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 11. UI/UX and Product Design

_Research, then interface, then a portfolio that shows the thinking._

### Layer 1 — Design foundations

What makes an interface usable, and the words to say why.

| Step | Courses |
|---|---|
| **Design principles** | Introduction to UX/UI Design — IBM `coursera-0zE83QZoEfC6EhJcncb--Q`<br>AI Foundations & Design Thinking — AI CERTs `coursera-hQ8G-65wEfCw8w67VqWQjw` |
| **User experience** | Introduction to User Experience Principles and Processes — University of Michigan `coursera-fZGtX7LUEeilNhJ2KR9bNg`<br>User Experience: Research & Prototyping — University of California, San Diego `coursera-Z3yHdBVBEeWvmQrN_lODCw` |
| **Interaction design** | Designing User Interfaces and User Interactions — Indian Institute of Technology Guwahati `coursera-TaptSY1BEe-hwhKvcVmSJQ`<br>Foundations of Interface Design with Figma and FigJam — Packt `coursera-7JTQWICEEfGVHwr_-s5Tdw` |

### Layer 2 — The tools (pick one)

The software the work happens in.

| Step | Courses |
|---|---|
| **Figma** | Design Beyond Limits with Figma — Packt `coursera-INoaClOLEfGFig4KZvIMaw`<br>Create a Digital Wireframe with Figma — Coursera `coursera-Qoirl6KhEeyzuhKASQltMw` |
| **Adobe Creative Cloud** | Design Foundations in Adobe Illustrator — Adobe `coursera-egryB3g2EfCldAr_72fAeQ`<br>Advanced Guide to Adobe InDesign CC: Tables & Effects — Skillshare `coursera-hzlA6mf1EfCg9wr_w-3how` |
| **Canva and quick tools** | Canva Design Essentials Pt. 1: Core Tools & Layouts — Skillshare `coursera-yxHeR0VjEfC6-g6hfV5HWQ`<br>Create attractive infographics with Creately — Coursera `coursera-9bfk_YrrEey6SRK0kB7ieQ` |

### Layer 3 — Research

Talk to users and let the evidence change the design.

| Step | Courses |
|---|---|
| **User research** | UX: Research Process — Packt `coursera-9PWgEbaIEe-JHhL4HU-TUQ`<br>User Research and Design — University of Minnesota `coursera-kr6NmTypEea1eg6YQeunOw` |
| **Usability testing** | Test, Learn, Evolve: Usability Testing in Figma — Coursera `coursera-Yqrg5Dv0EfCJQw7oo_4uLw`<br>UX/UI Design Fundamentals: Usability and Visual Principles — SkillUp `coursera-LkJ1uhOJEfCYRxIhlWcJNQ` |
| **Personas and journeys** | Mapping the Mission: User Personas & Journey Design in Figma — Coursera `coursera-M--0cTvXEfCGRg44G5OASw` |

### Layer 4 — Interface

Layouts, type, colour and the system a product is built from.

| Step | Courses |
|---|---|
| **Layout and typography** | Web Dev: Page Layout and Complex Style Rules — Logical Operations `coursera-fSXblNYMEfCe_RJCPtJsIQ`<br>Figma UI UX Design Essentials Pt.2: Layout & Components — Skillshare `coursera-c6D1M0CyEfC0sQr_9lgCRw` |
| **Colour and brand** | Advanced Branding in Canva — Coursera `coursera-XWFjzIpsEfCBmxLFtIxrsQ`<br>Creative Gradients and Color Effects — Adobe `coursera-_xJQep_mEfCIRwr_4Lk1ww` |
| **Design systems** | Design Systems and Responsive UI in Figma — Packt `coursera-GplANICGEfGvAhIAxKgnuw`<br>Claude Design Fundamentals — SkillsBooster Academy `coursera-mYAH9UoREfGG9g4-E5b7Iw` |

### Layer 5 — Show the work

Present it and hand it over without losing the intent.

| Step | Courses |
|---|---|
| **Portfolio** | Design, Build, & Publish your Portfolio with Figma & Framer — Skillshare `coursera-e7Q_luaOEfCd-xKyx35L5Q`<br>Create Your UI/UX Portfolio with GitHub — Coursera `coursera-DEJGgzW3EeyTERK47a9PLQ` |
| **Handoff to engineers** | Prototyping, Handoff, and Advanced Workflows in Figma — Packt `coursera-nGlBlICHEfGvAhIAxKgnuw`<br>Figma UI UX Design Essentials Pt.3: Prototypes & Handoff — Skillshare `coursera-Pt0yd0C0EfClyxI_Dgx85Q` |
| **Case studies** | Design a Pavilion in SketchUp: 3D Modeling Case Study — EDUCBA `coursera-kHALL-JIEfC_4g4vtP_l4w`<br>Portfolio Power: Compelling UX Case Studies in Sketch — Coursera `coursera-iGpkEjy7EfC0XA4malL3Jw` |

## 12. Design, Art and Creative Practice

_Design thinking, visual craft and the studio habit of finishing work._

### Layer 1 — Think like a designer

Start from the problem and the person, not the software.

| Step | Courses |
|---|---|
| **Design thinking** | UX: Visual Design Process — Packt `coursera-iu3upbaBEe-JHhL4HU-TUQ`<br>Design Thinking Course — Stanford Online `course-stanford-online-f3e81a` |
| **Creative practice** | Architectural Design Workshop: Collage - Method and Form — Massachusetts Institute of Technology `course-massachusetts-institute--5259c2`<br>Architecture Design, Level II: Cuba Studio — Massachusetts Institute of Technology `course-massachusetts-institute--ade67d` |
| **Research for design** | Child-Centred Design Research Methods — Design School Kolding `course-design-school-kolding-6d4f39`<br>Introduction to Design Inquiry — Massachusetts Institute of Technology `course-massachusetts-institute--356c86` |

### Layer 2 — Visual craft

Colour, type and composition.

| Step | Courses |
|---|---|
| **Drawing and composition** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Typography and colour** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Image and illustration** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 3 — Make in a medium (pick one)

Pick a medium and finish something in it.

| Step | Courses |
|---|---|
| **Games and interactive** | Introduction to Game Design Methods — Massachusetts Institute of Technology `course-massachusetts-institute--fc5b32`<br>Game Design for Beginners: Create Your First Game — Communication University of China `futurelearn-communication-university-of-china-game-design-for-beginners-create-your-first-game` |
| **Video and motion** | Learn Motion Graphics and VFX — EDUCBA `coursera-QR_fci2ZEfGupBJtSfxncQ`<br>Motion Based Design — Massachusetts Institute of Technology `course-massachusetts-institute--af3044` |
| **3D and Blender** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 4 — Design at scale

A room, a building, a city.

| Step | Courses |
|---|---|
| **Architecture** | Architectural Design: Intentions — Massachusetts Institute of Technology `course-massachusetts-institute--302ddd`<br>Modern Building Design — University of Bath `futurelearn-university-of-bath-modern-building-design` |
| **Urban and landscape** | Urban Design — Massachusetts Institute of Technology `course-massachusetts-institute--a294a7`<br>Urban Ecology Design — Delft University of Technology `edx-delft-university-of-technology-urban-ecology-design` |
| **Interiors and exhibition** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 5 — A body of work

One finished project, documented.

| Step | Courses |
|---|---|
| **Project studio** | Urban Design Studio: Providence — Massachusetts Institute of Technology `course-massachusetts-institute--4262d9`<br>Civic Media Codesign Studio — Massachusetts Institute of Technology `course-massachusetts-institute--828865` |
| **Portfolio** | Design, Build, & Publish your Portfolio with Figma & Framer — Skillshare `coursera-e7Q_luaOEfCd-xKyx35L5Q` |
| **Documentation** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 13. Fintech and Finance

_Money, markets and the technology that moves both._

### Layer 1 — Finance foundations

Interest, risk and valuation before the technology.

| Step | Courses |
|---|---|
| **What finance is** | Business Foundations: Organizations, Planning, Finance — Coursera `coursera-ktDv7i1OEe-MmBK4EgZ1qQ`<br>Corporate Finance Essentials — IESE Business School `coursera-9zXfqf2IEeSnBSIACi-PoQ` |
| **Accounting basics** | Basics of Accounting for Assets — IE Business School `coursera-vo2-2icdEe-_Bw7l9wp8FQ`<br>Accounting Fundamentals — Corporate Finance Institute `coursera--PtnTSX3Ee-qLxJFbw2Hbw` |
| **Economics** | Healthcare Economics and Insurance Basics — EDUCBA `coursera-QVRNuTfdEfGwJhI3E1o-OQ`<br>Economics of Money and Banking — Columbia University `coursera-FuHL-RuOEeSduyIAC0iV4g` |

### Layer 2 — Markets and instruments

What actually trades.

| Step | Courses |
|---|---|
| **Financial markets** | Analyze Investment Banking & Financial Market Systems — EDUCBA `coursera-_HQdl9tQEfC7rxJnKXDJBQ`<br>Financial Market Forecasting with Machine Learning — The Skill Valley `coursera-76gvkcL8EfGx4w7_66575Q` |
| **Investing and portfolios** | U.S. Bond Investing Basics — Interactive Brokers `coursera-cioa01NrEeulPAroU7-MFQ`<br>Capstone: Build a Winning Investment Portfolio — Rice University `coursera-Vz6MxbvAEeW6QBIGzzljVw` |
| **Derivatives and risk** | Futures & Options Trading for Beginners — EDUCBA `coursera-RGoODQ19EfGiDQr_2-l8VQ`<br>Advanced Options: Spreads, Volatility & Profitable Trades — John Wiley & Sons `coursera-iLsWBU4jEfGWtRJ02S6Hnw` |

### Layer 3 — Fintech core

Payments, lending, blockchain.

| Step | Courses |
|---|---|
| **Fintech overview** | FinTech: Shaping the Financial World — Massachusetts Institute of Technology `course-massachusetts-institute--66d8b0`<br>FinTech Foundations and Overview — The Hong Kong University of Science and Technology `coursera-7vsRodoREeetQAqJ6u44Wg` |
| **Blockchain and crypto** | Blockchain Security — InfoSec Institute `course-infosec-institute-886112`<br>Learn Bitcoin, Blockchain & Crypto Basics — EDUCBA `coursera-LXZMbQ14EfGRuRI3dERAEQ` |
| **Payments and lending** | Payment Controls and Approvals — Coursera `coursera-sKnc674YEfCxsAr_0lD4gw`<br>The Future of Payment Technologies — University of Michigan `coursera-GA5E99r9EemVeQo24Bmtqg` |

### Layer 4 — Quantitative skills

The modelling behind pricing and decisions.

| Step | Courses |
|---|---|
| **Modelling in a spreadsheet** | Fundamentals of Data Analysis in Excel — Corporate Finance Institute `coursera-lZWQKZhLEe6AFxJXMEb-hw`<br>Claude AI in Excel for Finance — Carlos Martínez, PhD `coursera-9WRD4NGfEfG6Vg7_2orL0Q` |
| **Statistics for finance** | Financial Statistics and Quantitative Analysis — EDUCBA `coursera-3vwJWydnEfG0bhLkVBdVFw`<br>Financial Time Series & Quantitative Trading — The Skill Valley `coursera-xqQJ05C3EfGYQQr__EfTsQ` |
| **Programming for finance** | Python and Statistics for Financial Analysis — The Hong Kong University of Science and Technology `coursera-ockwjyGkEeiAdw4vw_tgPg`<br>Python for Finance: Investment Fundamentals & Data Analytics — Packt `coursera-UY537mO7Ee-kNRKvYx1DyQ` |

### Layer 5 — Risk, fraud and regulation

The rules the sector lives under.

| Step | Courses |
|---|---|
| **Fraud and credit risk** | Banking Operations and Fraud Prevention — EDUCBA `coursera-vuYbXiRUEfGfTxKGh592qw`<br>Forensic Accounting and Fraud Examination — West Virginia University `coursera-469AxGCiEeWQAgqoue9YNw` |
| **Regulation and compliance** | Financial Risk and Regulation (FRR) — Global Association of Risk Professionals `course-global-association-of-ri-b3309a`<br>Verify Compliance, Improve Accounting Audits — Coursera `coursera-60OWTb4zEfC2Qg6LcoECaw` |
| **Fintech in emerging markets** | Financial Regulation in Emerging Markets and the Rise of Fintech Companies — University of Cape Town `coursera-z9pU78ZoEeeDPAp85ryzQg`<br>Consumer Finance: Markets, Product Design, and FinTech — Massachusetts Institute of Technology `course-massachusetts-institute--aa583a` |

## 14. Science

_The method, the maths, and a discipline you can actually work in._

### Layer 1 — How science works

Evidence, uncertainty and method.

| Step | Courses |
|---|---|
| **Scientific method** | Climate Science for Everyone — Duke University `coursera-p9eJp_A0Ee6_hQ5vjY2P8w`<br>Plant Science for Gardeners — University of Minnesota `coursera-uLFwV58zEfCl0Qr_2HraxQ` |
| **Reading a paper** | Foundations of Cognitive Neuroscience Research — Sage Publications `coursera-emlpzc2BEfGx4w7_66575Q`<br>Research Topics in Neuroscience — Massachusetts Institute of Technology `course-massachusetts-institute--834464` |
| **Measurement and units** | Essential Linear Algebra for Data Science — University of Colorado Boulder `coursera-jG8qZPRiEeu_hgpiK6yFCw`<br>Materials Data Sciences and Informatics — Georgia Institute of Technology `coursera-8ZbHjRtCEeWBKhJRV_B8Gw` |

### Layer 2 — Mathematics

The maths every science borrows.

| Step | Courses |
|---|---|
| **Calculus** | Calculus I: Single Variable Calculus — Massachusetts Institute of Technology `course-massachusetts-institute--8f54cf`<br>Differential Calculus Fundamentals — University of Huddersfield `coursera-heHm0p3TEfCKHRIRRnweFQ` |
| **Algebra and geometry** | Basic Math: Algebra — Universitat Politècnica de València `coursera-0P9-Qo54EfC90Qr_zFRXow`<br>Introduction to Linear Algebra — The University of Sydney `coursera-WNsjlYANEe28gwqsv0YpMw` |
| **Statistics** | Foundations of Probability and Random Variables — Johns Hopkins University `coursera-2kbz9luhEe--cA6V9nAp5Q`<br>Probability, Statistical Inference and Regression Analysis — Arizona State University `coursera-4RiH1TLUEe2rxxLf5KsrIw` |

### Layer 3 — Physics and chemistry

Matter and energy.

| Step | Courses |
|---|---|
| **Physics** | Introduction to Applied Nuclear Physics — Massachusetts Institute of Technology `course-massachusetts-institute--d522e8`<br>How Things Work: An Introduction to Physics — University of Virginia `coursera-5TWYj6aKEeSKZCIACymNCQ` |
| **Chemistry** | Introduction to Physical Chemistry — University of Manchester `coursera-BJXF0TLTEeSasiIACxClrQ`<br>Chemistry — Lecturio `coursera-j5zGtIJWEfCCSg698sr4dw` |
| **Quantum and modern physics** | Introduction to Quantum Information — Korea Advanced Institute of Science and Technology(KAIST) `coursera-TZa2FifWEeyxgAr51Gjbpw`<br>Exploring Quantum Physics — University of Maryland, College Park `coursera-fcsj0foKEeWhlwo-uJGLjw` |

### Layer 4 — Life and earth (pick one)

Biology, ecology and a planet that works.

| Step | Courses |
|---|---|
| **Biology** | Introduction to Biology — Massachusetts Institute of Technology `course-massachusetts-institute--d51773`<br>Introduction to Biology: Ecology — Rice University `coursera-Cga_aXSbEeyF8hLCYR41HQ` |
| **Ecology and environment** | Science and Engineering of Climate Change — EDHEC Business School `coursera-7CqdrKGqEeua9hJHpJ2HqQ`<br>Global Warming I: The Science and Modeling of Climate Change — University of Chicago `coursera-wmoTBzyAEeWFSA6UPWxRyQ` |
| **Earth and space** | Astronomy: Exploring Time and Space — University of Arizona `coursera-usIwBhODEeWfzgpfp_iBVw`<br>Ecology I: The Earth System — Massachusetts Institute of Technology `course-massachusetts-institute--f69800` |

### Layer 5 — Do science

Compute, simulate and report.

| Step | Courses |
|---|---|
| **Computing for scientists** | Introduction to Computational Molecular Biology — Massachusetts Institute of Technology `course-massachusetts-institute--246bff`<br>Mathematical and Computational Methods — Georgetown University `edx-georgetown-university-mathematical-and-computational-methods` |
| **Laboratory and field work** | Biochemistry Laboratory — Massachusetts Institute of Technology `course-massachusetts-institute--7ebca2`<br>Chemistry Laboratory Techniques — Massachusetts Institute of Technology `course-massachusetts-institute--3134a9` |
| **Research practice** | Understanding Clinical Research: Behind the Statistics — University of Cape Town `coursera-sQB40x47EeWS6wrbVw_uEw`<br>Marine Chemistry Seminar — Massachusetts Institute of Technology `course-massachusetts-institute--1fcb1b` |

## 15. Engineering

_Mechanics and materials, then systems, then the branch you practise in._

### Layer 1 — Foundations

Mechanics, materials and the maths every branch uses.

| Step | Courses |
|---|---|
| **Engineering mechanics** | Engineering Mechanics II — Massachusetts Institute of Technology `course-massachusetts-institute--4152ca`<br>Engineering Dynamics — Massachusetts Institute of Technology `course-massachusetts-institute--c8c7ac` |
| **Materials** | Regenerative Materials and Construction — ETH Zurich `edx-eth-zurich-regenerative-materials`<br>Civil Engineering Materials Laboratory — Massachusetts Institute of Technology `course-massachusetts-institute--224b02` |
| **Mathematics and physics** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 2 — Design and drawing

A requirement into a drawing and a part.

| Step | Courses |
|---|---|
| **Engineering design** | Introduction to Biological Engineering Design — Massachusetts Institute of Technology `course-massachusetts-institute--c26940`<br>Engineering Design for a Circular Economy — Delft University of Technology `edx-delft-university-of-technology-engineering-design-for-a-circular-economy` |
| **Manufacturing** | Additive Manufacturing Fundamentals — University of Miami `coursera-y6Aua6heEfC1FA5Nz5DuqQ`<br>Aerospace 3D Printing: Additive Manufacturing — Coursera `coursera--m3Rec5yEfCGDQr_wTYZuQ` |
| **CAD and modelling** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 3 — Systems and control

Systems thinking and the electronics that implement it.

| Step | Courses |
|---|---|
| **Systems engineering** | Fundamentals of Systems Engineering — Massachusetts Institute of Technology `course-massachusetts-institute--8b412d`<br>Model-Based Automotive Systems Engineering — Chalmers University of Technology `edx-chalmers-university-of-technology-model-based-automotive-systems-engineering` |
| **Control** | Control of Manufacturing Processes (SMA 6303) — Massachusetts Institute of Technology `course-massachusetts-institute--f73d13`<br>Human Supervisory Control of Automated Systems — Massachusetts Institute of Technology `course-massachusetts-institute--415962` |
| **Electronics and signals** | Electronic engineering ~ UNIPI — University of Pisa `course-university-of-pisa-619482`<br>Introduction to Communication, Control, and Signal Processing — Massachusetts Institute of Technology `course-massachusetts-institute--0242e9` |

### Layer 4 — Energy and structures (pick one)

The physical systems societies run on.

| Step | Courses |
|---|---|
| **Energy** | Photovoltaic Solar Energy Systems — Massachusetts Institute of Technology `course-massachusetts-institute--c91ea6`<br>Exam: Photovoltaic (PV) Energy Conversion — Delft University of Technology `edx-delft-university-of-technology-solar-engineering-photovoltaic-pv-energy-conversion-exam` |
| **Structures and construction** | Civil Engineering — Institute of Applied Sciences Ruhengeri `course-institute-of-applied-sci-515ac1`<br>Basic Structural Design — Massachusetts Institute of Technology `course-massachusetts-institute--a89bd2` |
| **Thermo and fluids** | Numerical Fluid Mechanics — Massachusetts Institute of Technology `course-massachusetts-institute--189700`<br>Advanced Fluid Mechanics — Massachusetts Institute of Technology `course-massachusetts-institute--f72495` |

### Layer 5 — Practise engineering

A project with safety, cost and ethics around it.

| Step | Courses |
|---|---|
| **Engineering projects** | Project Management of Engineering Projects: Preparing for Success — Delft University of Technology `edx-delft-university-of-technology-project-management-of-engineering-projects-preparing-for-success` |
| **Safety and ethics** | Road Traffic Safety in Automotive Engineering — Chalmers University of Technology `edx-chalmers-university-of-technology-road-traffic-safety-in-automotive-engineering` |
| **Management and cost** | Management in Engineering — Massachusetts Institute of Technology `course-massachusetts-institute--633bf9` |

## 16. Languages and Culture

_Sound, structure, use, and the culture the words carry._

### Layer 1 — Start speaking (pick one)

The first hundred words, used out loud.

| Step | Courses |
|---|---|
| **Beginner English** | Basic English Speaking and Grammar – Universidad Nacional del Callao — National University of Callao `course-national-university-of-c-b23ea3` |
| **Another language** | Introduction to Spanish Culture — Massachusetts Institute of Technology `course-massachusetts-institute--3b7b9a`<br>Basic Spanish 1: Getting started — Universitat Politècnica de València `coursera-II_nhZTSEfCghgr__zRXCw` |
| **Pronunciation** | English Pronunciation in a Global World — Vrije Universiteit Amsterdam `futurelearn-vrije-universiteit-amsterdam-english-pronunciation` |

### Layer 2 — Structure

How the language is built.

| Step | Courses |
|---|---|
| **Grammar** | Grammar of a Less Familiar Language — Massachusetts Institute of Technology `course-massachusetts-institute--e23bae`<br>Spanish Grammar and Conversation — EDUCBA `coursera-2Oi5gzTIEfGSFA4w9Oc1Zw` |
| **Vocabulary** | Spanish Vocabulary Project — University of California, Davis `coursera-yk1-yIQ4EeaTWA5e4i8Kvw`<br>Spanish Vocabulary: Careers and Social Events — University of California, Davis `coursera-kWXtV4Q4Eeax2hIyhBbMWQ` |
| **Linguistics** | Linguistic Theory and the Japanese Language — Massachusetts Institute of Technology `course-massachusetts-institute--2158f0` |

### Layer 3 — Everyday use

Travel, work, city life, the doctor.

| Step | Courses |
|---|---|
| **Conversation** | Spanish Conversation and Composition — Massachusetts Institute of Technology `course-massachusetts-institute--883c6c`<br>Advanced Spanish Conversation and Composition — Massachusetts Institute of Technology `course-massachusetts-institute--cdb5f5` |
| **Everyday situations** | Spanish Vocabulary: Sports, Travel, and the Home — University of California, Davis `coursera-beMMHoQ4Eea_HA7U3gpEVw` |
| **English for work** | English for Global Teams: Remote and Hybrid Teams — Voxy `coursera-GHB_ULA_EfGUCQ73RgdyRw` |

### Layer 4 — Reading and writing

Longer texts, and writing a native will not wince at.

| Step | Courses |
|---|---|
| **Reading** | Classics of Chinese Literature — Massachusetts Institute of Technology `course-massachusetts-institute--03e6c5`<br>Department of Arabic Language and Literature — Philadelphia University `course-philadelphia-university-74cf73` |
| **Writing** | Portuguese Advanced Conversation and Composition — Massachusetts Institute of Technology `course-massachusetts-institute--ad32da` |
| **Academic English** | Germany Today: Intensive Study of German Language and Culture — Massachusetts Institute of Technology `course-massachusetts-institute--9fa40e` |

### Layer 5 — Culture and proof

The culture behind the words, and the certificate.

| Step | Courses |
|---|---|
| **Culture** | Intro to Japanese Culture — Massachusetts Institute of Technology `course-massachusetts-institute--77eeea`<br>English Language and Culture — Utrecht University `course-utrecht-university-f1b9d2` |
| **Exams and certificates** | Private Tutoring (Language) \| IELTS, Arabic & TOEFL Training — University of Wollongong in Dubai `course-university-of-wollongong-98e976` |
| **Translation and interpreting** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 17. Humanities

_Read closely, argue clearly, and see where the present came from._

### Layer 1 — Read closely

How to say something about a text that holds.

| Step | Courses |
|---|---|
| **Literary reading** | Introduction to Asian American Studies: Literature, Culture, and Historical Experience — Massachusetts Institute of Technology `course-massachusetts-institute--0c68f0`<br>Literature Case Studies in Drug Discovery — Davidson College `edx-davidson-college-literature-case-studies-in-drug-discovery` |
| **Literary theory** | Introduction to Literary Theory — Massachusetts Institute of Technology `course-massachusetts-institute--a86589`<br>Fundamentals of Music Theory — The University of Edinburgh `coursera-bu-bs9_HEeSNQCIAC2-J5Q` |
| **Comparative literature** | Comparative Literatures and Cultures: An Interdisciplinary Introduction — University of Bristol `futurelearn-university-of-bristol-comparative-literatures-and-cultures-an-interdisciplinary-introduction`<br>Arctic Peoples and Cultures — University of Alberta `coursera-ZQwtQLrjEemYCAoSEpYMkg` |

### Layer 2 — History

The past that explains the present.

| Step | Courses |
|---|---|
| **World history** | Introduction to Art History — Massachusetts Institute of Technology `course-massachusetts-institute--7a3e51`<br>Applied Public History: Places, People, Stories — University of London `coursera-OvHTEPZkEemuNwqd0d-0ww` |
| **Art and cultural history** | Approaches to Western Art History — University of Cambridge `coursera-BH2A-5cUEfGBVA5lAAqt5w`<br>Qatari History and Heritage — Qatar University `edx-qatar-university-qatari-history-and-heritage` |
| **Modern history and politics** | Modern Art & Ideas — The Museum of Modern Art `coursera-v9CQdBkhEeWjrA6seF25aw`<br>Piano Techniques for Modern Music — Berklee `coursera-B45BYBivEe2GHgpzgfTJMw` |

### Layer 3 — Philosophy and ethics

The arguments underneath every other argument.

| Step | Courses |
|---|---|
| **Philosophy** | Ancient Philosophy — Massachusetts Institute of Technology `course-massachusetts-institute--e147fe`<br>Introduction to Korean Philosophy and Culture — Sungkyunkwan University `coursera-zDub1RTVEeueYA64LqU_IQ` |
| **Ethics** | Marathon Moral Reasoning Laboratory — Massachusetts Institute of Technology `course-massachusetts-institute--1fa000`<br>Moral Problems and the Good Life — Massachusetts Institute of Technology `course-massachusetts-institute--91f5e3` |
| **Logic and argument** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 4 — Culture and society (pick one)

How people make meaning.

| Step | Courses |
|---|---|
| **Media and film** | History of Media and Technology — Massachusetts Institute of Technology `course-massachusetts-institute--7bf0f6`<br>Media ethics & governance — University of Amsterdam `coursera-UU2MxlcmEee91g5WFbHAAA` |
| **Music and the arts** | Foundations of Music Promotion & Branding — GRAMMY GO `coursera-rF_wyofQEe6xUQ6acCJmGQ`<br>Fundamentals of Rehearsing Music Ensembles — The University of North Carolina at Chapel Hill `coursera-ZQDT5AS2EeWmBSIAC9UI2A` |
| **Society and anthropology** | American Politics, Society, and History — O.P. Jindal Global University `coursera-d6Rqo9N9Ee2JTRI1JsrK-w`<br>Introduction to the Sikhs: History, Culture, and Society — University of California, Santa Cruz `coursera-Ms2NYEUuEfGWAQr_yUmaWw` |

### Layer 5 — Write it up

The essay, the argument and the citation.

| Step | Courses |
|---|---|
| **Academic writing** | Academic Writing and Research Design — O.P. Jindal Global University `coursera-3pNW-tRWEfGFoA7_5NsFjw`<br>Getting Started with Essay Writing — University of California, Irvine `coursera-HbD0pCZVEeW6YBLN1oULHQ` |
| **Research methods** | Introduction to Research for Essay Writing — University of California, Irvine `coursera-7Sx79iWNEeWs4gorU6Q1Yw` |
| **Argumentation** | Classical Rhetoric and Modern Political Discourse — Massachusetts Institute of Technology `course-massachusetts-institute--37d755` |

## 18. Digital Marketing

_Find the audience, make the content, buy the ads, measure what came back._

### Layer 1 — Marketing foundations

Who the customer is and why they choose you.

| Step | Courses |
|---|---|
| **Marketing basics** | Digital Marketing Basics — SkillsBooster Academy `coursera-cI1VVz1zEfGmTBK1I8AogQ`<br>MT1 Marketing Basics — ZHAW Zurich University of Applied Sciences `edx-zhaw-zurich-university-of-applied-sciences-marketing-technology-part-1` |
| **Market research** | Market Research Essentials for Marketing Management — IE Business School `coursera-GWqERiQcEe-I1wr_7a5dgw`<br>Foundations of Modern Marketing and Consumer Insights — Sage Publications `coursera-3FI41cMoEfGf_RL_5W_m-Q` |
| **Brand** | Brand Strategy Foundations — Minnesota State University, Mankato `coursera-pQqfMcEBEfCN_hKE4b_Fbw`<br>Fundamentals of Integrated Brand Promotion — Northeastern University `coursera-s6cbGD-8EfCXXhLR-bLm7w` |

### Layer 2 — Content and social

Make the thing people share.

| Step | Courses |
|---|---|
| **Content marketing** | Facebook Content Creation Essentials — Coursera `coursera-i8wqbUAGEfCseQ7q_2K0iw`<br>A Beginner's Guide to Unlocking Content Marketing — Madecraft `coursera-KI84nUdwEfGWAQr_yUmaWw` |
| **Social media** | Introduction to Social Media Marketing — Meta `coursera-BEjQU3kbEeqayxIVuQI5Hw`<br>AI Essentials for Social Media — University of California, Davis `coursera-FLA0N0MHEfGuHAr_wKA_Uw` |
| **Video and creative** | YouTube Ads & Video Marketing - 2026 — Alex Genadinik `coursera-1dpl5-jlEfCDSxIoiCmaJw`<br>Canvas to Camera: DIY Video Marketing for Creatives — Skillshare `coursera-E7c7DU4-EfGWtRJ02S6Hnw` |

### Layer 3 — Search and ads

Get found on purpose, and pay only when it works.

| Step | Courses |
|---|---|
| **SEO** | Google SEO Capstone Project — University of California, Davis `coursera-eDu3y3Q7EeWKsgrp3VnvAw`<br>SEO Analytics Essentials — Coursera `coursera-vbSanELLEfGz9w42jcKzgw` |
| **Paid search and social** | Google Ads 2026 — Alex Genadinik `coursera-bb4Gvq1DEfG9tAr_5fTCjw`<br>Google Ads Search Certification Preparation — Aptly `coursera-X5esW2b5Ee-WbhKfqhh3sw` |
| **Conversion** | Content Marketing: Strategy, SEO & Conversion — EDUCBA `coursera-edM4LhF0EfG1vgr_yrrntw`<br>Sales Copywriting And Landing Page Optimization With ChatGPT — Alex Genadinik `coursera-CmMEyO5uEfCkURJ26JwNHQ` |

### Layer 4 — Email and automation

The channel you own.

| Step | Courses |
|---|---|
| **Email marketing** | E-commerce Marketing and Email Campaigns — SkillUp `coursera-8TQg8BrFEfC5wQ7Ux-t3bw`<br>Introduction to Email Marketing — Google `coursera-HOqhrIb6EfC2OhKwGgKtJw` |
| **Automation and CRM** | AI Marketing Automation — LearnKartS `coursera-RGalcr4aEfCxsAr_0lD4gw`<br>Email Marketing & Lifecycle Automation — Coursera `coursera-uVVY4mrhEfG9bA6OOghVNQ` |
| **E-commerce** | Advertising and E-commerce on TikTok — Aptly `coursera-uT575CowEe2rsQ7MrUSKeQ`<br>2026 Amazon Ecommerce Marketing And Sales: SEO & Ads — Alex Genadinik `coursera-iTvWwe_jEfCpMQr_9Hjq0Q` |

### Layer 5 — Analytics and growth

Measure it, read it honestly, grow what works.

| Step | Courses |
|---|---|
| **Marketing analytics** | Marketing Management: Analytics, Frameworks, and Applications — Massachusetts Institute of Technology `course-massachusetts-institute--9b2714`<br>CRM Analytics Fundamentals — Coursera `coursera-ypbJ6ULLEfGuHAr_wKA_Uw` |
| **Growth** | Business Growth Engine — O.P. Jindal Global University `coursera-s28cV6X1EfGw4Qr_3fd2kQ`<br>Content Marketing for Audience Growth — EDUCBA `coursera-aeL86xF3EfGmOw4uCcBFVw` |
| **Strategy** | Brand Identity and Strategy — IE Business School `coursera-8X1QnatdEeixzwpXZnA2cA`<br>Fundamentals of Marketing Strategy — University of London `coursera-dCdkMUMbEe2OYAo6HIkidw` |

## 19. Web Development

_The web from the first tag to a deployed application._

### Layer 1 — The page

What the user receives.

| Step | Courses |
|---|---|
| **HTML** | Foundations of Modern HTML & CSS — Packt `coursera-webnuwHhEfCglg6vww23RQ`<br>How the Web Works & HTML Fundamentals — University of California, Santa Barbara `coursera-ylYgVJ6aEfGw4Qr_3fd2kQ` |
| **CSS** | Essential CSS Concepts — Scrimba `coursera-EZQ6nXkQEfCdeA7VR_Iplw`<br>Introduction to HTML, CSS, & JavaScript — IBM `coursera-yI8fAUhFEe6cKg41IVwGGw` |
| **Web design** | Build Your First React Website — Coursera `coursera-8NStRqhJEeqpkQ5FbOrePQ`<br>Modern Frontend Web Development: HTML & CSS Foundations — Skillshare `coursera-n812L0FlEfC6-g6hfV5HWQ` |

### Layer 2 — The browser

JavaScript and a framework on top of it.

| Step | Courses |
|---|---|
| **JavaScript** | Introduction to JavaScript — Coursera `coursera-tMwAnfCwEeqruRLLbEd-iQ`<br>Introduction to JavaScript Programming — Microsoft `coursera-_KJWMdg4Ee-jmAr_5feSQQ` |
| **React** | Capstone (React App) — Meta `coursera-0BGCkdBCEeyDjw4-lQuHnw`<br>React Foundations & Core Frontend Development — Packt `coursera-lJK0_SK6EfGElg5jGUWygQ` |
| **Other frameworks** | Angular Forms and REST API Integration — Edureka `coursera-XpyBqJpCEfGF_Q7DKi9yzw`<br>Course Introduction - Reactive Angular with NgRx — Frontend Masters `course-frontend-masters-87528f` |

### Layer 3 — The server (pick one)

A back end, an API and a database.

| Step | Courses |
|---|---|
| **Node and Express** | Foundations of Node.js Development — Packt `coursera-zajw6R0xEfGUcgr_06u69Q`<br>Build and Analyze a Node.js Website — EDUCBA `coursera-uALB7eACEfC37RJJJiRs9w` |
| **Python or PHP** | Building Web Applications in Django — University of Michigan `coursera-FVFq7YWVEeqzpxI5q0qHcw`<br>Introduction to Django — Pearson `coursera-lXd3v4zhEfClfhKuRtXbYQ` |
| **Databases and APIs** | Building Services with ASP.NET Web API — Board Infinity `coursera-SQiumRcdEe6UeQ59aGEAdw`<br>APIs in Java: Call and Integrate an API — Coursera `coursera-qPLrXFKKEe2-qxLbP0AeSQ` |

### Layer 4 — Build and operate

A deployed application with the URL to prove it.

| Step | Courses |
|---|---|
| **Full stack projects** | Backend Development for .Net Full Stack — Board Infinity `coursera-QOm0KRGOEe6I-w6lZDgRDw`<br>Full Stack Dev — GeeksforGeeks `course-geeksforgeeks-def481` |
| **Deployment** | Build & Deploy a Tomcat Website: Design, Develop, Deliver — EDUCBA `coursera-sAAqXtP-EfCUKQr_3GN6mQ`<br>Deploy a Hugo Website with Cloud Build and Firebase Pipeline — Google Cloud `coursera-JncnKakwEeyxDg4ukgkVlw` |
| **Testing** | Assert - Testing and Modular Front-End — Frontend Masters `course-frontend-masters-647e1d`<br>Playwright Python and Pytest for Web Automation Testing — Packt `coursera-xiisAbiqEe-Edgr_0TyPhw` |

### Layer 5 — Specialise

Where the web goes next.

| Step | Courses |
|---|---|
| **Performance and accessibility** | Node.js Backend Security, Performance and Optimization — LearnKartS `coursera-npRD5iRLEfGtfQr_9HnB9w` |
| **Security** | Web Application Security — Microsoft `coursera-3MUoNGsNEe-6xRKldbKQ1w` |
| **E-commerce and CMS** | React Native - Complete Guide + E-Commerce + Interview Q&A — Packt `coursera-KzHeEyKxEfGNHxIVhECE1Q`<br>Build a Construction Website Using WordPress — EDUCBA `coursera-x-bBTeruEfCFuQ5WSY7A7w` |

## 20. Education and Teaching

_How people learn, how to teach them, and how to design a course._

### Layer 1 — How learning works

The evidence before the technique.

| Step | Courses |
|---|---|
| **Learning theory** | Designing Learning Innovation: an introduction — Politecnico di Milano `coursera-u6UHXOzUEe2_1Q54ZEzvJQ`<br>Foundations for Active Learning in STEM Courses — Johns Hopkins University `coursera-5ulz9OFLEe6gUxI34US_kw` |
| **Foundations of education** | Introduction to Education: Looking Forward and Looking Back on Education — Massachusetts Institute of Technology `course-massachusetts-institute--cdfafa`<br>Introduction to Education: Understanding and Evaluating Education — Massachusetts Institute of Technology `course-massachusetts-institute--3cbdf0` |
| **Assessment** | Foundations of Teaching for Learning: Introduction to Student Assessment — Commonwealth Education Trust `coursera-g4FwNDVyEeWW9BKhJ4xW0Q`<br>Assessment for Learning — University of Illinois Urbana-Champaign `coursera-Dta9_D8qEeeuygoU7FlITg` |

### Layer 2 — Teaching practice

Plan a lesson, teach it, see if it landed.

| Step | Courses |
|---|---|
| **Lesson planning** | Teach English Now! Lesson Design and Assessment — Arizona State University `coursera-vIC_m1i_EeWzUQ41NnCQkQ`<br>BSOL Curriculum & Pathways — Butler University `course-butler-university-f08e01` |
| **Classroom practice** | Analytics for the Classroom Teacher — Curtin University `edx-curtin-university-analytics-for-the-classroom-teacher`<br>Create a Virtual Classroom using Google Slides — Coursera `coursera-DP2hcttwEeqAwQquC0ZwjQ` |
| **Inclusive teaching** | Basics of Inclusive Design for Online Education — University of Colorado Boulder `coursera-3HSicScxEeWP8AqYi9cmiw`<br>Inclusive Online Teaching Teach-Out — Johns Hopkins University `coursera-QTLNE8fOEeq8dg6Uj8VjUw` |

### Layer 3 — Teach online (pick one)

Design and run a course at a distance.

| Step | Courses |
|---|---|
| **Online course design** | Build Interactive E-Learning Courses — EDUCBA `coursera-ByERfTcTEfGXARJht8jAvw`<br>MOOC about MOOCs: design and develop high-quality MOOCs — Politecnico di Milano `coursera-3ZJmzRusEfGNCQ7sHipDIw` |
| **Learning technology** | Education Technology Studio — Massachusetts Institute of Technology `course-massachusetts-institute--1fec9d`<br>Teaching Impacts of Technology: Fundamentals — University of California, San Diego `coursera-GDZGNTjrEei_lQp5mMC3cA` |
| **Blended learning** | Blended Learning Toolkit — Columbia University `coursera-3D1d367vEe6oQA6J-7B2nw` |

### Layer 4 — Research and evidence

Read the research, run a small study.

| Step | Courses |
|---|---|
| **Education research** | An Introduction to Evidence-Based Undergraduate STEM Teaching — Cornell University `edx-cornell-university-an-introduction-to-evidence-based-undergraduate-stem-teaching`<br>What Works in Education: Evidence-Based Education Policies — Inter-American Development Bank `edx-inter-american-development-bank-what-works-in-education-evidence-based-education-policies` |
| **Data in schools** | Teaching Impacts of Technology: Data Collection, Use, and Privacy — University of California, San Diego `coursera-u_VV_Tj5Eei_lQp5mMC3cA` |
| **Evaluation** | Learning Experience Design: Development and Evaluation — University of Michigan `coursera-L0kI35K3Ee6sJxKW3D1qOQ` |

### Layer 5 — Schools and systems

The institutions a teacher works inside.

| Step | Courses |
|---|---|
| **Policy and systems** | Comparative and Global Education Policy — O.P. Jindal Global University `coursera-IIlMxM3wEfG6vgr_55pfIw` |
| **Leadership and administration** | Compassionate Leadership Through Service Learning with Jane Goodall and Roots & Shoots — University of Colorado Boulder `coursera-6MvmTJFlEeauIxKYfUIOvQ`<br>Student Success: Foundations of Self-Management — The State University of New York `coursera--1az7WQ9Ee6vIRJJdXRzxQ` |
| **Higher education** | AI-Powered Higher Education — Arizona State University `coursera-agJszfvIEfCIzwr_2f29AQ`<br>An A-Z of Creative Teaching in Higher Education — Sage Publications `coursera-KvSk7sjDEfGx4w7_66575Q` |

## 21. Law and Regulation

_How rules are made, how contracts work, and how a business stays inside the law._

### Layer 1 — Law foundations

What law is and how to read it.

| Step | Courses |
|---|---|
| **Introduction to law** | Property and Liability: An Introduction to Law and Economics — Wesleyan University `coursera-W-ayAiM9EeSjriIACzaDig`<br>An Introduction to American Law — University of Pennsylvania `coursera-jh4YTdysEeSnbSIACyCHUg` |
| **Constitutional and public law** | Chemerinsky on Constitutional Law - The Structure of Government — University of California, Irvine `coursera-YXDFz6KXEeWM5RIHOLu8Dw`<br>Chemerinsky on Constitutional Law – Individual Rights and Liberties — University of California, Irvine `coursera-Fvjz5_3aEeWosAqqqSjfcQ` |
| **Legal method** | Business Law: Court Decisions and Statutes — University of Illinois Urbana-Champaign `coursera-8uVTUtevEfGjLQr_3N8jPQ`<br>Legal Reasoning for Business Decisions — University of Illinois Urbana-Champaign `coursera-KqnT-HMbEfG1jQ6Ayol1rw` |

### Layer 2 — Contracts

The machinery of every deal.

| Step | Courses |
|---|---|
| **Contract law** | American Contract Law I — Yale University `coursera-dgW3wBsGEei_MQpZDN51wg`<br>Business Contract Litigation Boot Camp — National Business Institute `coursera-mzjFnIEoEfGcAA7FQPi-Cw` |
| **Commercial agreements** | Navigating Legal & Commercial Aspects of Sports — Hamad Bin Khalifa University `edx-hamad-bin-khalifa-university-navigating-legal-commercial-aspects-of-sports` |
| **Dispute and remedy** | International Law in Action: the Arbitration of International Disputes — Universiteit Leiden `coursera-B16bIEaoEee_nQq6JsYrTA` |

### Layer 3 — Business and corporate law

Companies, governance and the duties of the people who run them.

| Step | Courses |
|---|---|
| **Corporate law** | The Law of Corporate Finance and Financial Markets — Massachusetts Institute of Technology `course-massachusetts-institute--73d668`<br>Legal, Regulatory, and Corporate Compliance — The Skill Valley `coursera-NCF0ccI8EfGx4w7_66575Q` |
| **Corporate governance** | AI Governance: Regulation, Risk & Responsibility — Lund University `coursera-gLVff8wtEfCdRxI8njT0XQ`<br>Governance and regulation, access to information and media viability — Stellenbosch University `edx-stellenbosch-university-governance-and-regulation-access-to-information-and-media-viability` |
| **Finance and securities law** | Securities Law: Fraud and Insider Trading — University of Illinois Urbana-Champaign `coursera-SZK35MPyEfGNbAr_-8tEqw`<br>Securities Law: IPOs, Private Placements, & Disclosure — University of Illinois Urbana-Champaign `coursera-MN0v2MPyEfGhGBL_9a0e8Q` |

### Layer 4 — Regulation and compliance

The rules a sector lives under.

| Step | Courses |
|---|---|
| **Regulation** | AI Regulation: Navigating the EU AI Act — Delft University of Technology `edx-delft-university-of-technology-ai-regulation-navigating-the-eu-ai-act`<br>Financial Risk and Regulation (FRR) — Global Association of Risk Professionals `course-global-association-of-ri-b3309a` |
| **Compliance** | AI in Hiring: Legal Risks and Compliance — National Business Institute `coursera-pNtlKtvTEfGOYQr_01SdrQ`<br>Regulatory Compliance and Risk Management — University of Illinois Urbana-Champaign `coursera-26fi03MbEfG7_xL30Iiavw` |
| **Data and privacy law** | Cloud Computing Law: Data Protection and Cybersecurity — Queen Mary University of London `coursera-fr8khn68EeycuxLemvy6lQ`<br>U.S. Data Privacy Law: Foundations for Professionals — University of Illinois Urbana-Champaign `coursera-BB37E4BiEfGqlRKXsb3sCw` |

### Layer 5 — Rights and the international picture

IP, rights and the law across borders.

| Step | Courses |
|---|---|
| **Intellectual property** | Patents, Copyrights, and the Law of Intellectual Property — Massachusetts Institute of Technology `course-massachusetts-institute--791d04`<br>Introduction to Intellectual Property — University of Pennsylvania `coursera-jdWf49xyEeiHNgpoL91vEg` |
| **International and trade law** | Introduction to International Criminal Law — Case Western Reserve University `coursera-sQEO1tohEeSQryIAC46GNw`<br>International Water Law — University of Geneva `coursera-6y0D9VXvEeeDLBIonVfq9g` |
| **Human rights** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 22. Networking

_How packets move, how networks are built, and how to keep them running._

### Layer 1 — Foundations

Addresses, protocols and the model everything else is explained with.

| Step | Courses |
|---|---|
| **Network models** | Introduction to Network Models — Massachusetts Institute of Technology `course-massachusetts-institute--27c60e`<br>Introduction to Network Automation — Cisco Learning and Certifications `coursera-calnTOuTEeyozBJ-29c9rQ` |
| **TCP/IP** | Networking Basics and TCP/IP Fundamentals — Packt `coursera-0fUXSbYpEfCYqAr_4Pp9Mw`<br>Networking Essentials & TCP/IP — Total Seminars `coursera-542lelJ_EfGFig4KZvIMaw` |
| **Network communication** | Wireshark 101: Packet Analysis Essentials — Pearson `coursera-zcWQ65WjEfC-jRLFCIalww`<br>Build a Small Simulated Network With Cisco Packet Tracker — Coursera `coursera-I6VlnEktEeuZGAr_TcQGiQ` |

### Layer 2 — Switching and routing (pick one)

How a packet gets from here to there.

| Step | Courses |
|---|---|
| **Switching** | CCNA: Networking Basics, Switching, Addressing, and Routing — Logical Operations `coursera-xv_MRNB8EfCGLAr_8kKY0Q`<br>Cisco Data Center Foundations and Switching — Cisco Learning and Certifications `coursera-3OaKIcRxEfC_WA6vdvdWGw` |
| **Routing** | Amazon Connect Routing Fundamentals — Amazon Web Services `coursera-APfFG1WkEe-Hewr_7yl6ww`<br>TCP/IP Fundamentals & Routing — Total Seminars `coursera-5U0kUlk2EfGfLwr_90Uxmw` |
| **Cisco and vendor paths** | Basics of Cisco Networking — LearnQuest `coursera-kVrMZeXIEe2dBg70uMCUbw`<br>Cisco ACI Fundamentals for Beginners — Packt `coursera-rKTiVHauEfGyBRJQfjyb_Q` |

### Layer 3 — Modern access

Wireless and the edge that is no longer wired.

| Step | Courses |
|---|---|
| **Wireless** | Principles of Wireless Communications — Massachusetts Institute of Technology `course-massachusetts-institute--e7b47c`<br>CCNA 200-301: Wireless Fundamentals and Overview — Pearson `coursera-SZIQeGHWEfCy5w726iKh0Q` |
| **Mobile and access networks** | 4G Network Fundamentals — Institut Mines-Télécom `coursera-JrUy5VjKEey2lg5cTaMDSw` |
| **SDN and virtualisation** | Software Defined Networking (SDN) Deployment — Curtin University `edx-curtin-university-software-defined-networking-sdn-deployment`<br>CCNP Enterprise Advanced Routing ENARSI: VPN and Overlay — Pearson `coursera-elDqw9zpEfGguAr__VwHAw` |

### Layer 4 — Network security

The attacks that target the network itself.

| Step | Courses |
|---|---|
| **Firewalls and segmentation** | Azure Network Security and Firewall Management — Whizlabs `coursera-tjxXoN2rEfG-FhL_8M94Ow`<br>Create a Custom Network and Apply Firewall Rules — Google Cloud `coursera-vwP8XooKEe--oAr_y6Q6Xw` |
| **Secure protocols** | Secure Networking in Azure — Packt `coursera-9hnYQUJJEfC6-g6hfV5HWQ`<br>How to Secure your Network Device using Cisco Packet Tracer — Coursera `coursera-fIe1GF44Eeuaew6diVe1Ww` |
| **Monitoring the network** | Managing Network Traffic with QoS — Cisco Learning and Certifications `coursera-V-CMIulKEe-i1w7KFSEfXw`<br>VPC Flow Logs - Analyzing Network Traffic — Google Cloud `coursera-toDWdKkqEeywagovoAKHOQ` |

### Layer 5 — Operate a network

Keep it up without heroics.

| Step | Courses |
|---|---|
| **Troubleshooting** | Dell Technologies Networking & Security Technical Support — Dell `coursera-dU1Z01TXEe-WGgr_wsulbw` |
| **Automation** | Security Fundamentals & Network Automation — Packt `coursera-jT06HQHfEfCehwr_ziEUiw`<br>Ansible for Network Automation — Cisco Learning and Certifications `coursera-i1cydeuTEeyDYwq6z4uKRQ` |
| **Cloud networking** | Networking in Google Cloud: Fundamentals — Google Cloud `coursera-dEWOXIntEeixGA4Edp1TqA`<br>Network Principles in Practice: Cloud Networking — University of Colorado Boulder `coursera-eE4zmROvEe-d6hIj26omoQ` |

## 23. Mechanical Engineering

_Mechanics and materials, then machines, then a design you can build._

### Layer 1 — Mechanics

The forces a part has to survive.

| Step | Courses |
|---|---|
| **Statics** | Introduction to Engineering Mechanics — Georgia Institute of Technology `coursera-WChOZHTVEeSi3yIACzSGcw`<br>Non-Equilibrium Applications of Statistical Thermodynamics — University of Colorado Boulder `coursera-Fd6QnPtKEemFyg4D4d033g` |
| **Dynamics and vibration** | Modern Robotics, Course 3:  Robot Dynamics — Northwestern University `coursera-5BkQRGWgEeeGgwo-Z1z46A`<br>Mechanical Vibration — Korea Advanced Institute of Science and Technology(KAIST) `coursera-qOIWCFftEfCsFw6FoIz2Lw` |
| **Fluids and thermo** | Fundamentals of Fluid Power — University of Minnesota `coursera-YfUyugThEeW0KyIACxqWIg`<br>Fundamentals of Fluid-Solid Interactions — École polytechnique `coursera-At1XBOAAEeWoTg63tTECEQ` |

### Layer 2 — Materials and manufacturing

What things are made of and how they are made.

| Step | Courses |
|---|---|
| **Materials** | Introduction to Materials Science — Arizona State University `coursera-r4Xb6KbLEeywagovoAKHOQ`<br>Materials Science: 10 Things Every Engineer Should Know — University of California, Davis `coursera-GNr7-GFfEeW5iQpSR8Sfhw` |
| **Manufacturing processes** | Welding Processes in Heavy Manufacturing & Quality Controls — L&T EduTech `coursera-dAV2fwkLEe-PZgr_4p5lOw` |
| **Additive and digital manufacturing** | Additive Manufacturing Fundamentals — University of Miami `coursera-y6Aua6heEfC1FA5Nz5DuqQ`<br>Aerospace 3D Printing: Additive Manufacturing — Coursera `coursera--m3Rec5yEfCGDQr_wTYZuQ` |

### Layer 3 — Machines and control

Mechanisms, sensors and the loop that makes them useful.

| Step | Courses |
|---|---|
| **Machine design** | Machine Design Part I — Georgia Institute of Technology `coursera-aF0NmQC4Eea_zg6oQWTINQ` |
| **Mechatronics and robotics** | Collaborative Robot Safety: Design & Deployment — University at Buffalo `coursera-ep-4ulLrEeiBPApDh8r5mg`<br>Modern Robotics, Course 1:  Foundations of Robot Motion — Northwestern University `coursera-rAlpSmWgEeenbhIEmtW1dA` |
| **Control and sensors** | Robotic Control Systems in Manufacturing — L&T EduTech `coursera-YEd7ZWZQEfGWhRLawV08dQ`<br>Modern Robotics, Course 4:  Robot Motion Planning and Control — Northwestern University `coursera--AclO2WgEeeqbxLIz9M6nA` |

### Layer 4 — Model it (pick one)

CAD, simulation and the drawing.

| Step | Courses |
|---|---|
| **CAD** | 3D CAD Fundamental — National Taiwan University `coursera-Zhydwp6QEeeD8w6Puv0EuA`<br>SOLIDWORKS Foundations: Sketching and Extrusion — Dassault Systèmes `coursera-sCs-VOI2Ee-XRRKnKdARhw` |
| **Simulation and FEA** | Finite Element Analysis of Solids and Fluids I — Massachusetts Institute of Technology `course-massachusetts-institute--19cc82`<br>Modelling and simulation of mechanical systems — Università di Napoli Federico II `coursera-mVWs9YNvEeyZpA5CCq0GfQ` |
| **Design for manufacture** | Design for Additive Manufacturing — Arizona State University `coursera-rfM6aVSsEe2HYQ674WURew`<br>Digital Manufacturing & Design — University at Buffalo `coursera-0WeoUtsxEeWs3gqqmBF9eQ` |

### Layer 5 — Build it

Take a brief to a part you could have made.

| Step | Courses |
|---|---|
| **Design project** | Modern Robotics, Course 6:  Capstone Project, Mobile Manipulation — Northwestern University `coursera-kMqpSWWhEee1VA7DqjUt-A` |
| **Testing and measurement** | Steam Turbine: Control, Instrumentation and Manufacturing — L&T EduTech `coursera-4h4vlziuEfG6VQr_1vha8Q` |
| **Engineering management** | HVAC Safety Basics — Interplay Learning `coursera-Q55yeTK2EfGgtxKKqvCj4w` |

## 24. Public Health

_Populations, not patients: measure, intervene, prove it worked._

### Layer 1 — Foundations

What public health is, and the vocabulary of populations.

| Step | Courses |
|---|---|
| **Public health basics** | Epidemiology: The Basic Science of Public Health — The University of North Carolina at Chapel Hill `coursera-FjD-ZB8oEeScWCIACnuVZQ`<br>Public Health Leadership Fundamentals — University of Maryland, College Park `coursera-x14kK5odEfCghgr__zRXCw` |
| **Health systems** | Introduction to Health Policy — O.P. Jindal Global University `coursera-NFQSFCvnEfCfYRK_JFNrvw`<br>Global Health Policy — The University of Tokyo `coursera-yVwkLZ2IEeW4xRJkiwxnYw` |
| **Social determinants** | Foundations of Health Equity Research — Johns Hopkins University `coursera-fSYSDnzBEem9KBLXx7HZ1A`<br>Achieving Health Equity in Healthcare — University of Michigan `coursera-BgjX82sVEeumww4A4k-nvw` |

### Layer 2 — Measure it

How much disease there is, and what causes it.

| Step | Courses |
|---|---|
| **Epidemiology** | Measuring Disease in Epidemiology — Imperial College London `coursera-hSFRplRqEeiPZBL0QYL46A`<br>Public Health in Humanitarian Crisis: Disaster Epidemiology — Johns Hopkins University `coursera-BXTSj3CmEfGyvhIxPR7wOQ` |
| **Biostatistics** | Introduction to Statistics & Data Analysis in Public Health — Imperial College London `coursera-wYVFrFUOEeiXDgqeSsw0yA` |
| **Surveillance** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 3 — Intervene

Design a programme and run it.

| Step | Courses |
|---|---|
| **Programme design** | Assessing Health Program Delivery — Johns Hopkins University `coursera--pDULrazEe2RFw58751QMQ`<br>Global Disease Masterclass: Communicable Diseases Epidemiology, Intervention and Prevention — Imperial College London `coursera-ZWOO_nU1Eeiq5AqveOGNaA` |
| **Health promotion** | Assessing and Improving Community Health — University of Michigan `coursera-4s-AAP3HEeqcDgo9spofpw`<br>Health Behavior Change: From Evidence to Action — Yale University `coursera-x6afUUK5Eeq6DAp1IB-Z4w` |
| **Evaluation** | Evaluation of Digital Health Interventions — Imperial College London `coursera-rzW84KQeEeqBTA4DBz42nQ`<br>Program Design & Evaluation for Health Systems Strengthening — Johns Hopkins University `coursera-sdHYAbozEeupsAq4ot0YUQ` |

### Layer 4 — Policy and equity

Who gets care, who pays, and why the difference is structural.

| Step | Courses |
|---|---|
| **Health policy** | Drugs, drug use, drug policy and health — University of Geneva `coursera-aJ8MCeoiEeaZ0go82jKzkg`<br>Medicaid Policy & Politics — University of Arizona `coursera--T1Dk4xPEe2RVg7vFffrPQ` |
| **Equity and access** | Causes of Racial Inequity in Healthcare — University of Michigan `coursera-yIxVgGsUEeufExI7Hdi1lQ`<br>Application of Health Equity Research Methods for Practice and Policy — Johns Hopkins University `coursera-ad5ZonzCEem0nxJJEatRgg` |
| **Global health** | An Introduction to Global Health — University of Copenhagen `coursera-cKvqIUXWEeSAFiIACyyIrg`<br>Essentials of Global Health — Yale University `coursera-LD8hNEdxEeaDoBKORUcroQ` |

### Layer 5 — Practise public health

The evidence a claim rests on, and the job.

| Step | Courses |
|---|---|
| **Evidence and research** | Community Engagement in Research and Population Health — University of Rochester `coursera-N4Gei8DCEeipzhLvDy9beA`<br>Community Engagement Principles: Health Research & Practice — Johns Hopkins University `coursera-qGDdkUNJEfGEURL27pexww` |
| **Field and community work** | Community Change in Public Health — Johns Hopkins University `coursera--GA2-bmnEeWkwBIgnN7tuw`<br>Training and Learning Programs for Volunteer Community Health Workers — Johns Hopkins University `coursera-A--9GrmqEeW6YA7MjVrgzw` |
| **Leadership and careers** | Public Health Leadership: Leadership in Crisis — University of Maryland, College Park `coursera-U6Dtyeh_Ee6Q5Qr_6JE8HQ`<br>Theoretical Bases of Health and Injury Management — Real Madrid Graduate School Universidad Europea `coursera-3ic1036PEfCzbgr_1h6UfQ` |

## 25. Electrical Engineering

_Circuits and signals, then the systems built from them._

### Layer 1 — Circuits

Voltage, current and the components every device is made of.

| Step | Courses |
|---|---|
| **Circuit theory** | Electrical Design Engineer - Circuit Analysis — Coursera `coursera-jrc0qc-AEfC9cg65PWLHSQ` |
| **Electronics** | Magnetics for Power Electronic Converters — University of Colorado Boulder `coursera-lXx7YJPdEeqaOxJg-UKu6Q` |
| **Digital logic** | Introduction to FPGA Design for Embedded Systems — University of Colorado Boulder `coursera-pz5AygswEeeDEg5pJrfMKA` |

### Layer 2 — Signals and systems

Signals, filtering and the maths that describes them.

| Step | Courses |
|---|---|
| **Signals** | Digital Signal Processing 1: Basic Concepts and Algorithms — École polytechnique fédérale de Lausanne `coursera-KYremPyWEeelrgrEfSUQIg` |
| **Filtering and DSP** | Digital Signal Processing 2: Filtering — École polytechnique fédérale de Lausanne `coursera-eizWF0iMEei6JRLwwzivrA` |
| **Control systems** | Motors and Motor Control Circuits — University of Colorado Boulder `coursera--i5RF2jdEeecwwoEvbWpsg` |

### Layer 3 — Power and energy

Generation, conversion and storage.

| Step | Courses |
|---|---|
| **Power systems** | Power System Modelling and Fault Analysis — L&T EduTech `coursera-21A1jJpNEe6RaQ6hB7ZoIw` |
| **Renewables** | Solar Power Sensors — University of Colorado Boulder `coursera-7RQJKvC2EeyMBgrrF33wAQ` |
| **Batteries and EVs** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 4 — Embedded hardware (pick one)

Microcontrollers and code that runs on metal.

| Step | Courses |
|---|---|
| **Microcontrollers** | Real-Time Embedded Systems Theory and Analysis — University of Colorado Boulder `coursera-APP6hYtvEeizIxKXmUKATg` |
| **Hardware description** | Hardware Description Languages for FPGA Design — University of Colorado Boulder `coursera--nHVR6XDEeiCoxKpzipawg` |
| **Sensors and MEMS** | Sensors and Sensor Circuit Design — University of Colorado Boulder `coursera-487N_QqXEeeqsQo32tjRBA` |

### Layer 5 — Build and measure

A prototype, and what it actually did.

| Step | Courses |
|---|---|
| **Prototype project** | Real-Time Project for Embedded Systems — University of Colorado Boulder `coursera--28Ns4tvEeiqpQ4udDR_iA` |
| **Measurement and lab** | Introduction to Electronics, Signals, and Measurement — Massachusetts Institute of Technology `course-massachusetts-institute--31a493` |
| **Standards and safety** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 26. Medicine and Clinical Care

_The body, the conditions, and the practice of caring for a patient._

### Layer 1 — The body in front of you

Vital signs, anatomy and the first assessment.

| Step | Courses |
|---|---|
| **Anatomy** | Anatomy of the Upper and Lower Extremities — Yale University `coursera-KEFD9MgtEemfZAp9ePwIcA`<br>Anatomy, Physiology, and Biomechanics for Yoga Practice — Niel Asher Education `coursera-SQo3o7ZfEfCZrg6RA_DfoQ` |
| **Vital signs and assessment** | Vital Signs, Vital Skills: Essential Patient Assessments — Immersify `coursera-RCXKnCXeEfC81Ar_zAZhPw`<br>Telehealth: Cardiopulmonary Assessment — Duke University `coursera-1XKZtVtkEfCsFw6FoIz2Lw` |
| **Physiology** | ECG/EKG Interpretation: Foundations of Physiology and Rhythm — MedCram `coursera-4Et8Waz-EfGwBhJmyPuhHw` |

### Layer 2 — Conditions

The diseases you will meet.

| Step | Courses |
|---|---|
| **Cardiovascular and respiratory** | Cardiovascular Disorders: Medical-Surgical Nursing — Lecturio `coursera-bAkMZK26EfCp7BJN_E2VIQ` |
| **Chronic and metabolic** | Confidently caring for patients with chronic conditions — Universidad Nacional de Colombia `coursera-x17McQVPEfG28A6LLakGFQ` |
| **Mental and neurological** | Autism and Mental Health — Curtin University `edx-curtin-university-autism-and-mental-health` |

### Layer 3 — Clinical skills

Examine, communicate, and do it at a distance.

| Step | Courses |
|---|---|
| **Clinical communication** | Patient Care Technician Essentials — MedCerts `coursera-OaLRLc7LEfCGDQr_wTYZuQ`<br>Analyze and Create Empathic Patient Outcomes — Coursera `coursera-zXt_N77GEfCAlgr_wiQa-Q` |
| **Telehealth** | Telehealth Clinical Essentials — Duke University `coursera-LfQtSTS0EfCxwxJQM9bC_Q`<br>Telehealth: Dermatology Assessment — Duke University `coursera-pjK0Xl3AEfCgow4vYQRkjQ` |
| **Procedures and monitoring** | Clinical Pharmacokinetics: Dosing and Monitoring — Taipei Medical University `coursera-PJgVljIjEfGXhxLBhLRsSQ` |

### Layer 4 — Ethics, law and evidence

The hard decisions, and the evidence behind them.

| Step | Courses |
|---|---|
| **Medical ethics** | Making Decisions in Medicine: Ethics, Law & AI — American Medical Association `coursera-7RYLgMJGEfGn6gr_-y5lYw`<br>Medical Coding and Superbill Essentials — Coursera `coursera-WTz8WK89EfCvhhJvy8XwzQ` |
| **Law and policy** | Pharmacy Law, Emergency Preparedness, and Biopharmaceutics — MedCerts `coursera-vqNYw4SaEe6L0QpSVaIh4Q` |
| **Evidence-based practice** | Drug Development and Clinical Research — EDUCBA `coursera-uuTqPi25EfGT9Qr_3Ae42Q`<br>Evaluating AI in Nursing Practice — Duke University `coursera-AWBBxU2UEfGvig7EzbWvAQ` |

### Layer 5 — Careers and systems

Where a clinical career goes.

| Step | Courses |
|---|---|
| **Careers in care** | The Nursing Journey: From Calling to Career — Immersify `coursera-d4BMuD-2EfCXXhLR-bLm7w`<br>Career 911: Your Future Job in Medicine and Healthcare — Northwestern University `coursera-45-ESs9VEeWu4RLrx6VBYw` |
| **Health systems** | Value-Based Care: Introduction to Value-Based Care and the U.S. Healthcare System — University of Houston `coursera-VotHm2ejEeqV5Aor8ms6Fw`<br>Understanding Medicines Management for Nursing Students — Sage Publications `coursera-o2DpVElzEfGBQw6YyJDFIw` |
| **Leadership and quality** | Introduction to Nursing Leadership — Coursera `coursera-9KodKqQwEfCATRL4V5Wy_Q`<br>Designing for Sustainment: Keeping Improvement Work on Track (Patient Safety IV) — Johns Hopkins University `coursera-BJPOZ3xREeeBZAoxA8giLg` |

## 27. Entrepreneurship

_Find a problem worth solving, test it cheaply, build the thing that answers it._

### Layer 1 — What entrepreneurship is

Opportunity, risk and the shape of a startup.

| Step | Courses |
|---|---|
| **Entrepreneurial thinking** | Basics of entrepreneurship: thinking and doing — ESSEC Business School `coursera-uovrerPkEeyQSBIjGmLcFQ`<br>Entrepreneurship I: Laying the Foundation — University of Illinois Urbana-Champaign `coursera-Q0xrG0dAEee_nQq6JsYrTA` |
| **Innovation** | Care: The First Step in Tech Innovation for Entrepreneurs — Arizona State University `coursera-XM7QiBCAEe6sig41CHJtYw`<br>Becoming a changemaker: Introduction to Social Innovation — University of Cape Town `coursera-XczDJRhBEeaUCRJWL-pjpQ` |
| **Founders and teams** | Group Behavior and Team Management Essentials — EDUCBA `coursera-1ohJmTfaEfGjvAr_-4D8fQ` |

### Layer 2 — Find and test an idea

Kill the idea cheaply if it deserves it.

| Step | Courses |
|---|---|
| **Market research** | Startups Market Study & Competitive Analysis — Creo Incubator `coursera-ULWwYQj1EfGRuRI3dERAEQ` |
| **Validation** | Startup Methodology and MVP Development — The Skill Valley `coursera-s2epBbv2EfGLww7_x-U8CQ`<br>Validating Your Startup Idea with MVP Experiment Canvas — Coursera `coursera-4TVRYKfAEeyjPxJkzIUqCw` |
| **Competitive analysis** | NGO Startup Analysis with Nonprofit Business Model Canvas — Coursera `coursera-YcxqxU2iEeyXwg7498hk1w` |

### Layer 3 — Money

Pricing, unit economics and fundraising.

| Step | Courses |
|---|---|
| **Financial planning** | Entrepreneurship: Financial Literacy & Fundraising Readiness — Creo Incubator `coursera-TXJVPMFIEfC1WQr_xSkxtQ`<br>Financial Planning for Entrepreneurs and Startups — The Skill Valley `coursera-Qyp_GcMEEfGXqA7_yKyjpQ` |
| **Fundraising** | Entrepreneurship 101 - Venture Capital 1 — RWTH Aachen University `edx-rwth-aachen-university-entrepreneurship-101-venture-capital-1` |
| **Pricing and revenue** | Business Model & Product Pitch — University of Minnesota `coursera-YZV22xbxEfCwdwr_1g1Hsw`<br>Design and innovation of business model — Tecnológico de Monterrey `coursera-hnmLbD0SEeu69wp-PD8q4Q` |

### Layer 4 — Build and sell

A first version in front of a first paying customer.

| Step | Courses |
|---|---|
| **Build the product** | Product Management and Lean Startup Principles — John Wiley & Sons `coursera-3EkC4AXDEfGexwr_-CK22w`<br>Visualize and Pitch Your Product With AI — Adobe `coursera-GHIxpMS_EfCRRhIUXdYIxw` |
| **Marketing and sales** | Engaging in Enterprise Growth and Innovation — Northeastern University `coursera-mr_rg1TrEe2kMQrLYUGJow`<br>Entrepreneurship: Scaling & GTM Growth Strategy — Creo Incubator `coursera-OvBreddSEfC7SA6E09_QqQ` |
| **Operations** | Understanding the Healthcare Innovation Process I — University of Illinois Urbana-Champaign `coursera-GmLOTktZEe-SdxJ_Axw1wQ`<br>Understanding the Healthcare Innovation Process II — University of Illinois Urbana-Champaign `coursera-TFIo4ktZEe-SdxJ_Axw1wQ` |

### Layer 5 — Scale and lead

Hiring, negotiating and the strategy once it works.

| Step | Courses |
|---|---|
| **Scaling** | Venture Validation and Scaling — Creo Incubator `coursera-OtsVDmMiEfGR4Qr_5jAWYw`<br>Introduction to Enterprise Growth and Innovation — Northeastern University `coursera-2ySHbxHPEe2K4gqJREL8qw` |
| **Leadership** | Entrepreneurial Strategic Management — University of New Mexico `coursera-NZmNZlzAEeW3Vw7jVMSMiw`<br>Leading Innovation in Arts and Culture — Vanderbilt University `coursera-oHkr8bWNEeW2iwpbOuagWQ` |
| **Negotiation** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 28. Agriculture and Food Systems

_Soil, crops and livestock, then the economics of feeding people._

### Layer 1 — Soil, plants and climate

What a crop needs and what the soil supplies.

| Step | Courses |
|---|---|
| **Soil science** | Soil Behavior — Massachusetts Institute of Technology `course-massachusetts-institute--8fb1d5` |
| **Plant and crop science** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Climate and water** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 2 — Farming practice

Practices that make a farm productive.

| Step | Courses |
|---|---|
| **Crop production** | Agricultural Extension and Rural Development — Gazipur Agricultural University `course-gazipur-agricultural-uni-d42b44` |
| **Livestock** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Pest and disease** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 3 — Sustainability

Feeding people without ruining the land.

| Step | Courses |
|---|---|
| **Regenerative agriculture** | The Regenerative Agriculture Revolution — EIT Food `course-eit-food-b0ef6e` |
| **Agroforestry** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Food systems** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 4 — Economics and policy

Costs, prices and the rules.

| Step | Courses |
|---|---|
| **Farm economics** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Markets and trade** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Policy and extension** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 29. English and Communication

_English for study, for work, and for the room you have to speak in._

### Layer 1 — Everyday English

The English of ordinary situations.

| Step | Courses |
|---|---|
| **First English** | Beginner English: About You — Voxy `coursera-eEEgt9ToEe-9gA68RiOXQw`<br>English Beginner A1 — Università di Napoli Federico II `coursera-0Q75bGu0EfCQqQ74KKFXEw` |
| **Introductions and small talk** | English for Introducing Yourself — Arizona State University `coursera-Mq-iIcu3EfC34A5Dkwi7LQ`<br>Lesson \| Business English Skills: Introducing Yourself in Business Settings — University of Washington `coursera-gZXsDAsbEeqAyhJ_0dX92w` |
| **Getting around** | Basic English Skills: Travel — University of California, Davis `coursera-ShtFkCgVEe-I1wr_7a5dgw`<br>Beginner English: Places and Getting Around — Voxy `coursera-6IJQDdfIEe-jmAr_5feSQQ` |

### Layer 2 — English for work

The language of a meeting and a clear message.

| Step | Courses |
|---|---|
| **Business English** | Business English: Basics — The Hong Kong University of Science and Technology `coursera-Bg6XXXVJEeWKxgq26fqTNQ`<br>Business English: Capstone Project — University of Washington `coursera-N-ehk3zlEeW3pg6oA-kqJQ` |
| **Remote and global teams** | English for Global Teams: Multicultural Teams — Voxy `coursera-SAy1Yq0qEfGUCQ73RgdyRw`<br>English for Common Interactions in the Workplace: Basic Level — Pontificia Universidad Católica de Chile `coursera-xfSxZG3ZEeqZGA6nG5ejfQ` |
| **Writing at work** | Better Business Writing in English — Georgia Institute of Technology `coursera-sTnBxiGIEeapkBKJ0Y_FqQ`<br>Better Writing — American Psychological Association `coursera--paLqbRlEe2MNRLdxpojNw` |

### Layer 3 — English for study

Academic reading, writing and register.

| Step | Courses |
|---|---|
| **Academic writing** | English for Comparison and Opinion Writing — Arizona State University `coursera-f79301jCEfGplAr_9hyxJQ`<br>English for Effective  Business Writing — The Hong Kong University of Science and Technology `coursera-vQKfPqMeEeWSJQrARhLW0Q` |
| **Academic discussion** | Presentations: Speaking so that People Listen — University of California, Irvine `coursera-CU9gIddfEeWO_AoFkZ30NQ`<br>Training and Practicing in English Public Speaking — Shanghai Jiao Tong University `coursera-l1w-3TvCEemEBQ4Ejuk0bA` |
| **Reading for study** | Just Reading and Writing English 1 — Tsinghua University `coursera-ji0fgvK-EeiqgA7eKSAGcg`<br>Reading and Comprehension of Text in English — Universidad Autónoma Metropolitana `coursera-Wm_d9TxoEe6zPxIGiqY4wQ` |

### Layer 4 — Speaking and listening

Pronunciation, listening and holding the floor.

| Step | Courses |
|---|---|
| **Pronunciation** | Consonants of American English Pronunciation — University of California, Irvine `coursera-VuI5cTZjEeqJSA7hOwjM2w`<br>Lesson \| Express Yourself: Pronunciation — Georgia Institute of Technology `coursera-zxX8ZCBIEeq-NQolyA7Dqw` |
| **Listening** | Active Listening: Enhancing Communication Skills — Coursera `coursera-lf_8aEyaEe6t5QqZGaqvvw`<br>Teach English Now! Second Language Listening, Speaking, and Pronunciation — Arizona State University `coursera-bvroJANGEeaJMgqy4cb6jQ` |
| **Grammar** | Grammar and Punctuation — University of California, Irvine `coursera-CQk7JA46EeWuEBJhzy2uFw`<br>Teach English Now! Second Language Reading, Writing, and Grammar — Arizona State University `coursera-RLshf_xsEeWa_RIigsB41Q` |

### Layer 5 — Prove the level

The exams that make it official.

| Step | Courses |
|---|---|
| **TOEFL** | TOEFL Test-Taking Strategies — University of California, Irvine `coursera-ZvZKylHwEeuV3xJQIImqCQ`<br>TOEFL Reading and Listening Sections Skills Mastery — University of California, Irvine `coursera-pw4mBgAuEeunFQpS9FBl1w` |
| **IELTS** | IELTS Reading Section Skills Mastery — University of California, Irvine `coursera-mP5-9nx3EeuV5Q4JzJFoXQ`<br>IELTS Writing Section Skills Mastery — University of California, Irvine `coursera-OeYedwAuEeueoRL1b_wJrw` |
| **Test strategies** | English and Academic Preparation - Grad Track — Rice University `coursera-VU38V-CTEeqIZhL-QD-oQQ`<br>English and Academic Preparation - Pre-Collegiate — Rice University `coursera-GDUI6MbPEeqA0RInkJ_GTQ` |

## 30. Sustainable Agriculture

_Farming that holds: soil, water and a food system that lasts._

### Layer 1 — Soil and water

The two resources a farm cannot replace.

| Step | Courses |
|---|---|
| **Soil health** | Soil Behavior — Massachusetts Institute of Technology `course-massachusetts-institute--8fb1d5` |
| **Water management** | Introduction to Water and Climate — Delft University of Technology `edx-delft-university-of-technology-introduction-to-water-and-climate` |
| **Nutrients and carbon** | Climate Change: Carbon Capture and Storage — University of Edinburgh `course-university-of-edinburgh-a5b5db` |

### Layer 2 — Sustainable practice

Regenerative methods and what the evidence says.

| Step | Courses |
|---|---|
| **Regenerative farming** | The Regenerative Agriculture Revolution — EIT Food `course-eit-food-b0ef6e` |
| **Integrated systems** | Respiratory Disease Control and Sustainable Livestock Production — University of Illinois Urbana-Champaign `coursera-Hqz2wvR9EeaSoxJ1RANdFA` |
| **Agroforestry and biodiversity** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 3 — Climate and policy

The climate a farm plans around, and the rules.

| Step | Courses |
|---|---|
| **Climate adaptation** | Atmosphere, Ocean and Climate Dynamics — Massachusetts Institute of Technology `course-massachusetts-institute--6b8c3b` |
| **Policy and markets** | Global Climate Change: Economics, Science, and Policy — Massachusetts Institute of Technology `course-massachusetts-institute--4cff3b` |
| **Certification and standards** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 4 — Measure and improve

Prove the practice works.

| Step | Courses |
|---|---|
| **Farm planning** | Sustainable Food Production Through Livestock Health Management — University of Illinois Urbana-Champaign `coursera-pwEMYMrFEeWefQ5w2ud5rw` |
| **Monitoring and data** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Life-cycle and footprint** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 31. Civil Engineering

_Structures and materials: the engineering behind what people stand on._

### Layer 1 — Mechanics and materials

What a structure has to survive.

| Step | Courses |
|---|---|
| **Statics and mechanics** | Mechanics and Design of Concrete Structures — Massachusetts Institute of Technology `course-massachusetts-institute--9a27e4` |
| **Materials** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Mathematics and physics** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 2 — Structures

Design a structure that stands.

| Step | Courses |
|---|---|
| **Structural design** | Basic Structural Design — Massachusetts Institute of Technology `course-massachusetts-institute--a89bd2` |
| **Loads and analysis** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Earthquake and wind** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 3 — Construction

The process that puts it up.

| Step | Courses |
|---|---|
| **Construction management** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Methods and equipment** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Cost and contracts** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 4 — Infrastructure (pick one)

Water, transport and the ground under it.

| Step | Courses |
|---|---|
| **Water and wastewater** | Water and Wastewater Treatment Engineering — Massachusetts Institute of Technology `course-massachusetts-institute--c03a72` |
| **Geotechnical** | Analysis of Shallow Foundation — L&T EduTech `coursera-kPVg0fKPEe-lDA7RWcxbZw` |
| **Transport** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 5 — Practise civil engineering

A project with safety, cost and the environment around it.

| Step | Courses |
|---|---|
| **Design project** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Safety and standards** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Sustainability** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## Where the catalogue has nothing

51 steps across 14 families have no honest course in the catalogue.
The ladder says so instead of filling the step with a course that is not about it.

| Family | Layer | Step |
|---|---|---|
| health | 1. The body | Anatomy |
| web | 1. The page | HTML |
| web | 1. The page | Accessibility and the browser |
| web | 3. A framework | Vue or Angular |
| web | 4. The server | APIs and auth |
| mobile | 1. Programming before platforms | Programming basics |
| mobile | 2. Build a screen | SwiftUI and iOS |
| mobile | 2. Build a screen | Cross-platform UI |
| mobile | 3. Data on the phone | REST and JSON |
| mobile | 3. Data on the phone | Sync and offline |
| mobile | 4. Quality | Performance |
| mobile | 4. Quality | Accessibility |
| design-practice | 2. Visual craft | Drawing and composition |
| design-practice | 2. Visual craft | Typography and colour |
| design-practice | 2. Visual craft | Image and illustration |
| design-practice | 3. Make in a medium | 3D and Blender |
| design-practice | 4. Design at scale | Interiors and exhibition |
| design-practice | 5. A body of work | Documentation |
| engineering | 1. Foundations | Mathematics and physics |
| engineering | 2. Design and drawing | CAD and modelling |
| global-languages | 5. Culture and proof | Translation and interpreting |
| humanities | 3. Philosophy and ethics | Logic and argument |
| corporate-law | 5. Rights and the international picture | Human rights |
| public-health | 2. Measure it | Surveillance |
| electrical-engineering | 3. Power and energy | Batteries and EVs |
| electrical-engineering | 5. Build and measure | Standards and safety |
| entrepreneurship | 5. Scale and lead | Negotiation |
| agriculture | 1. Soil, plants and climate | Plant and crop science |
| agriculture | 1. Soil, plants and climate | Climate and water |
| agriculture | 2. Farming practice | Livestock |
| agriculture | 2. Farming practice | Pest and disease |
| agriculture | 3. Sustainability | Agroforestry |
| agriculture | 3. Sustainability | Food systems |
| agriculture | 4. Economics and policy | Farm economics |
| agriculture | 4. Economics and policy | Markets and trade |
| agriculture | 4. Economics and policy | Policy and extension |
| sustainable-agriculture | 2. Sustainable practice | Agroforestry and biodiversity |
| sustainable-agriculture | 3. Climate and policy | Certification and standards |
| sustainable-agriculture | 4. Measure and improve | Monitoring and data |
| sustainable-agriculture | 4. Measure and improve | Life-cycle and footprint |
| civil-engineering | 1. Mechanics and materials | Materials |
| civil-engineering | 1. Mechanics and materials | Mathematics and physics |
| civil-engineering | 2. Structures | Loads and analysis |
| civil-engineering | 2. Structures | Earthquake and wind |
| civil-engineering | 3. Construction | Construction management |
| civil-engineering | 3. Construction | Methods and equipment |
| civil-engineering | 3. Construction | Cost and contracts |
| civil-engineering | 4. Infrastructure | Transport |
| civil-engineering | 5. Practise civil engineering | Design project |
| civil-engineering | 5. Practise civil engineering | Safety and standards |
| civil-engineering | 5. Practise civil engineering | Sustainability |

## Regenerating

```
node scripts/ci/roadmap-tree-doc.js          # rewrite this page from the ladders
node scripts/ci/roadmap-tree-doc.js --check  # fail if it is out of date
node scripts/ci/verify-track-ladders.js      # every step is a real catalogue course
```
