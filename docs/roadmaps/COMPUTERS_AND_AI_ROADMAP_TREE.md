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

31 families · 155 layers · 419 steps · 673 courses

| # | Family | Layers | Steps | Courses | Where a step has no course |
|---|---|---|---|---|---|
| 1 | General Studies | 5 | 15 | 27 | — |
| 2 | Business and Management | 5 | 15 | 30 | — |
| 3 | Software Engineering | 5 | 15 | 27 | — |
| 4 | Health and Healthcare | 5 | 15 | 28 | — |
| 5 | Data Science | 5 | 15 | 29 | — |
| 6 | Data Science and AI | 5 | 14 | 25 | 1 named below |
| 7 | DevOps and Cloud | 5 | 14 | 27 | 1 named below |
| 8 | Cybersecurity | 5 | 15 | 29 | — |
| 9 | Web Development | 5 | 15 | 27 | — |
| 10 | Mobile Development | 5 | 13 | 13 | 2 named below |
| 11 | UI/UX and Product Design | 5 | 11 | 19 | 4 named below |
| 12 | Design, Art and Creative Practice | 5 | 13 | 24 | 2 named below |
| 13 | Fintech and Finance | 5 | 12 | 20 | 3 named below |
| 14 | Science | 5 | 14 | 26 | 1 named below |
| 15 | Engineering | 5 | 14 | 24 | 1 named below |
| 16 | Languages and Culture | 5 | 13 | 20 | 2 named below |
| 17 | Humanities | 5 | 15 | 28 | — |
| 18 | Digital Marketing | 5 | 13 | 25 | 2 named below |
| 19 | Web Development | 5 | 15 | 27 | — |
| 20 | Education and Teaching | 5 | 13 | 13 | 2 named below |
| 21 | Law and Regulation | 5 | 15 | 15 | — |
| 22 | Networking | 5 | 14 | 26 | 1 named below |
| 23 | Mechanical Engineering | 5 | 14 | 14 | 1 named below |
| 24 | Public Health | 5 | 13 | 24 | 2 named below |
| 25 | Electrical Engineering | 5 | 12 | 12 | 3 named below |
| 26 | Medicine and Clinical Care | 5 | 15 | 25 | — |
| 27 | Entrepreneurship | 5 | 13 | 13 | 2 named below |
| 28 | Agriculture and Food Systems | 5 | 7 | 7 | 8 named below |
| 29 | English and Communication | 5 | 13 | 25 | 2 named below |
| 30 | Sustainable Agriculture | 5 | 12 | 12 | 3 named below |
| 31 | Civil Engineering | 5 | 12 | 12 | 3 named below |

## 1. General Studies

_Study, write, think and use a computer: the skills every other path assumes._

### Layer 1 — Study and think

The habits the rest of the path rests on.

| Step | Courses |
|---|---|
| **How to study** | Study skills course with The Open University (for free!) — Institute of Coding `course-institute-of-coding-78baf8`<br>Critical Thinking Skills for University Success — University of Sydney `course-university-of-sydney-f6da69` |
| **Critical thinking** | Critical Thinking & Logic: Real-World Skills — Deep Teaching Solutions `course-deep-teaching-solutions-26f4f9`<br>Critical Thinking for Decision Making — Creo Incubator `coursera-H9ijwcbvEfCdRxI8njT0XQ` |
| **Problem solving** | Introduction to Computational Thinking — Massachusetts Institute of Technology `course-massachusetts-institute--1d4b9a`<br>Computational Thinking for Problem Solving — University of Pennsylvania `course-university-of-pennsylvan-c9515c` |

### Layer 2 — Write and speak

Say what you mean, in writing and out loud.

| Step | Courses |
|---|---|
| **Written communication** | SOP Writing Mastery: Craft Statements That Stand Out — Board Infinity `coursera-MDNYCR0iEfCpIQr_6QDb7Q` |
| **Speaking and presenting** | Architecture and Communication in Organizations — Massachusetts Institute of Technology `course-massachusetts-institute--b6f8b3`<br>Building Relationships with Communication — Arizona State University `coursera-RFzin6ZHEe2vIArAL4DD4w` |
| **Working in a team** | Creating a Team Culture of Continuous Learning — University of Pennsylvania `course-university-of-pennsylvan-017bee`<br>Introduction to Communication Science — University of Amsterdam `course-university-of-amsterdam-c9baaa` |

### Layer 3 — Use a computer well (pick one)

The software a first job hands you on day one.

| Step | Courses |
|---|---|
| **Computers and the internet** | Digital Literacy: Introduction to Using Computers — Coursera `course-coursera-22431f`<br>International Certification of Digital Literacy (ICDL) — Africa International University `course-africa-international-uni-b2a0e2` |
| **Documents and spreadsheets** | From Print to Digital: Technologies of the Word, 1450-Present — Massachusetts Institute of Technology `course-massachusetts-institute--6d2af7` |
| **Working with data** | Communication in Remote Work — University of California, Irvine `course-university-of-california-362f50` |

### Layer 4 — Find and judge evidence

Read a source properly and know what it can carry.

| Step | Courses |
|---|---|
| **Finding sources** | Doctoral Seminar in Research Methods I — Massachusetts Institute of Technology `course-massachusetts-institute--2c6e5a`<br>Academic Research Types and Methods — University of California, Davis `course-university-of-california-ba3195` |
| **Reading the numbers** | Audit Evidence & Document Control — Coursera `course-coursera-55b6db`<br>Pillar #3: Drug Effectiveness - Real-World Evidence — Johns Hopkins University `course-johns-hopkins-university-f1d964` |
| **Citing and reporting** | Consumer Behavior and Consumer Research — EDUCBA `course-educba-0bd8c0`<br>Postgraduate Research — University of Abertay Dundee `course-university-of-abertay-du-8cd67f` |

### Layer 5 — Ship a project

Turn the term into one piece of work you can show.

| Step | Courses |
|---|---|
| **Plan it** | Materials Project Laboratory — Massachusetts Institute of Technology `course-massachusetts-institute--ffd4f8`<br>CompTIA Project+ — InfoSec Institute `course-infosec-institute-22800b` |
| **Build it** | Computational Social Science Capstone Project — University of California, Davis `course-university-of-california-83b232`<br>Digital Transformation of Financial Services - Capstone Project — Copenhagen Business School `course-copenhagen-business-scho-da7497` |
| **Present it** | Capstone: Create your own professional journalistic portfolio — Michigan State University `course-michigan-state-universit-37fd43`<br>Capstone Value Creation through Innovation — 28DIGITAL `course-28digital-145fde` |

## 2. Business and Management

_How a company makes money, runs its people and reads its numbers._

### Layer 1 — How a business works

Value, customers and the vocabulary the rest of the path uses.

| Step | Courses |
|---|---|
| **What a business is** | Introduction to Business Valuation — Corporate Finance Institute `course-corporate-finance-instit-42cd85`<br>Understanding Modern Business and Organisations — University of Strathclyde `futurelearn-university-of-strathclyde-understanding-modern-business-and-organisations` |
| **Business models** | Business Strategy: Value Proposition Essentials — Coursera `course-coursera-79db9f`<br>Business Model Implementation — Delft University of Technology `edx-delft-university-of-technology-business-model-implementation` |
| **Reading the numbers** | Introduction to Financial and Managerial Accounting — Massachusetts Institute of Technology `course-massachusetts-institute--ba71fe`<br>Financial Accounting Fundamentals — University of Virginia `coursera-XvJBLJVHEea0-w59UvC4Ag` |

### Layer 2 — Money and accounting

Read a balance sheet, and know why profit is not cash.

| Step | Courses |
|---|---|
| **Financial accounting** | Introduction to Financial Accounting — Jamia Tur Rasheed, Karachi `course-jamia-tur-rasheed-karach-4b4b6a`<br>Formal Financial Accounting — University of Illinois Urbana-Champaign `coursera-RTYEnkomEee4pw7hxA2o1A` |
| **Managerial accounting** | Financial and Managerial Accounting — Massachusetts Institute of Technology `course-massachusetts-institute--9c9702`<br>Basics of Cost Accounting: Product Costing — Technical University of Munich (TUM) `course-technical-university-of--ab5d7d` |
| **Finance for managers** | Corporate Finance Essentials — IESE Business School `course-iese-business-school-c5d26a`<br>Corporate finance: Know your numbers 2 — Macquarie University `course-macquarie-university-169cca` |

### Layer 3 — Lead people (pick one)

Hiring, feedback and the difference between managing and leading.

| Step | Courses |
|---|---|
| **What leadership is** | What is Leadership? — Deakin University `futurelearn-deakin-university-what-is-leadership`<br>Cross-Cultural Leadership — Massachusetts Institute of Technology `course-massachusetts-institute--fa7982` |
| **Teams and motivation** | Group Behavior and Team Management Essentials — EDUCBA `coursera-1ohJmTfaEfGjvAr_-4D8fQ`<br>Leadership in Practice & Team Management — University of Huddersfield `coursera-x8wK_EtqEfC_uBJiENVY7Q` |
| **Negotiation** | Conflict Resolution, Negotiations and Crisis Management — O.P. Jindal Global University `course-o-p-jindal-global-univer-2c05a1`<br>Conflict Management Essentials — STARWEAVER `course-starweaver-33536f` |

### Layer 4 — Strategy and operations

Where to compete and how the work actually gets done.

| Step | Courses |
|---|---|
| **Strategy** | Executing Strategy for Results — Massachusetts Institute of Technology `course-massachusetts-institute--a8dd0c`<br>Agile Leadership and Data-Driven Strategy — University of Glasgow `coursera-_Ah_FH-lEe2MDA4NmZ7FXQ` |
| **Operations and supply** | Foundations of HR Operations — HRCI `course-hrci-b37a02`<br>Analyze & Apply Bank Forex Operations — EDUCBA `course-educba-79fd27` |
| **Projects and change** | Project Management Fundamentals — Microsoft `coursera-lgy789C8Ee6SjxKHxThXWw`<br>Introduction to Project Management — STARWEAVER `coursera-05F61Y_CEfGYQQr__EfTsQ` |

### Layer 5 — Customers and decisions

Find the customer, sell to them, and measure what came back.

| Step | Courses |
|---|---|
| **Marketing** | Introduction to AI for marketing professionals — AI Business School `coursera-VxrMTYS7EfCp-hKD3w1ByQ`<br>Digital Marketing Fundamentals — Madecraft `coursera-Gd5v5kHaEfGrpw5VPx756Q` |
| **Sales** | Entrepreneurial Sales — Massachusetts Institute of Technology `course-massachusetts-institute--13af53`<br>Foundations of Complex Sales Success — LearnQuest `coursera-gdozvXhrEfC7OQr_zJGmPw` |
| **Analytics for decisions** | Business Analytics Executive Overview — University of Illinois Urbana-Champaign `course-university-of-illinois-u-e42bfa`<br>Business Analytics for Decision Making — University of Colorado Boulder `course-university-of-colorado-b-a5bb9d` |

## 3. Software Engineering

_Learn to program, then learn to build software a team can ship and maintain._

### Layer 1 — Programming foundations

One language, learned properly.

| Step | Courses |
|---|---|
| **Write your first programs** | Introduction to Programming in Java — Massachusetts Institute of Technology `course-massachusetts-institute--3df8b8`<br>An Introduction to Programming using Python — University of Leeds `course-university-of-leeds-12c09d` |
| **Python** | Python Programming Essentials — Rice University `coursera-7zlrfeNdEeafIArLeQBXwg`<br>Python Programming Essentials Training — Simplilearn `coursera-p48BVSydEfCiAQ5S3BvtgQ` |
| **C++ or Java** | C++ Programming Fundamentals — Microsoft `course-microsoft-c723d0`<br>Apply C++ Programming Fundamentals for Beginners — EDUCBA `course-educba-7292b1` |

### Layer 2 — Data structures and algorithms

The part that decides whether a program survives real input.

| Step | Courses |
|---|---|
| **Data structures** | Apply C# Fundamentals and Data Structures — EDUCBA `coursera-yBVYC42DEfGYQQr__EfTsQ`<br>Unordered Data Structures — University of Illinois Urbana-Champaign `coursera-sI_-QEBiEemtDRLx7Ne8jg` |
| **Algorithms** | Introduction to Algorithms (SMA 5503) — Massachusetts Institute of Technology `course-massachusetts-institute--f85bbb`<br>Algorithms and Complexity — University of London `coursera-F9U644l-EfCTCQ7va5w3pQ` |
| **Complexity and performance** | SQL Performance, Testing, and Data Integrity — Coursera `coursera-FN1I5QWyEfG7TRKAvZu_6Q`<br>Advanced Algorithms and Complexity — University of California, San Diego `course-university-of-california-e43e28` |

### Layer 3 — Software design

Code that someone else can read and change.

| Step | Courses |
|---|---|
| **Object-oriented design** | Introduction to C Memory Management and C++ Object-Oriented Programming — Massachusetts Institute of Technology `course-massachusetts-institute--9de28c`<br>Introduction to Object-Oriented Programming in C++ — University of London `course-university-of-london-1111e4` |
| **Design patterns** | Software Design Methods and Tools — University of Colorado System `coursera-xkJeRWOTEeeqbxLIz9M6nA` |
| **Architecture** | Architecture, Algorithms, and Protocols of a Quantum Computer and Quantum Internet — Delft University of Technology `edx-delft-university-of-technology-architecture-algorithms-and-protocols-of-a-quantum-computer-and-quantum-internet` |

### Layer 4 — Work in a team

How software actually gets made.

| Step | Courses |
|---|---|
| **Version control** | Git Fundamentals — LearnKartS `course-learnkarts-910cd6`<br>Git and GitHub for DevOps Engineers — Packt `coursera-TOCUiD41Ee-xLxIpRr2Opw` |
| **Agile and scrum** | Agile Leadership: Introduction to Change — University of Colorado System `course-university-of-colorado-s-3b27d1`<br>Introduction to Agile Development and Scrum — IBM `course-ibm-e837c7` |
| **Code review and collaboration** | Agile Team Leadership — Duke University `course-duke-university-42a430` |

### Layer 5 — Ship and keep it running

Tests, releases and the change that does not break the product.

| Step | Courses |
|---|---|
| **Testing** | Web and Mobile Testing with Selenium — University of Minnesota `coursera-kDy16R-8Eee1gxLK2jyL4g`<br>Assert - Testing and Modular Front-End — Frontend Masters `course-frontend-masters-647e1d` |
| **CI/CD and DevOps** | Cloud Native, Microservices, Containers, DevOps and Agile — IBM `coursera--mWRmvBoEe-JQhJp-zb3DQ`<br>Intermediate Python Skills for DevOps — Packt `coursera-yRgkKig7EfG0bhLkVBdVFw` |
| **Build something real** | Application Programming Fundamentals — LearnQuest `course-learnquest-cdbc6f`<br>Applied Scrum for Agile Project Management — University of Maryland, College Park `course-university-of-maryland-c-fc613f` |

## 4. Health and Healthcare

_The body, then populations, then the clinic, then the system that delivers care._

### Layer 1 — The body

The vocabulary every health course assumes.

| Step | Courses |
|---|---|
| **Anatomy** | Foundations of Human Anatomy and Physiology — Immersify `course-immersify-72c352`<br>Anatomy & Physiology: Exchange and Energy — Rice University `course-rice-university-eae485` |
| **Physiology** | Vital Signs: Understanding What the Body Is Telling Us — University of Pennsylvania `coursera-5zjIsJq-EeW_wArffOXkOw` |
| **Biology and disease** | Fundamentals of Biology — Massachusetts Institute of Technology `course-massachusetts-institute--1a1919`<br>Heart Health: A Beginner's Guide to Cardiovascular Disease — University of Reading `futurelearn-university-of-reading-heart-health` |

### Layer 2 — Populations

How health is measured across people, and why policy wins.

| Step | Courses |
|---|---|
| **Public health** | Chemicals in the Environment: Toxicology and Public Health (BE.104J) — Massachusetts Institute of Technology `course-massachusetts-institute--39f0bf`<br>Breastfeeding: Public Health Perspectives — University of Michigan `course-university-of-michigan-d839ec` |
| **Epidemiology** | Epidemiology: The Basic Science of Public Health — The University of North Carolina at Chapel Hill `coursera-FjD-ZB8oEeScWCIACnuVZQ`<br>Genetic Epidemiology Foundations — University of Colorado System `coursera--vwROeU9EemxcA6MYUxOhg` |
| **Health policy** | Foundations of Health Equity Research — Johns Hopkins University `coursera-fSYSDnzBEem9KBLXx7HZ1A`<br>Comparative Health Systems — University of Pennsylvania `course-university-of-pennsylvan-3137a2` |

### Layer 3 — The clinic

What happens in front of a patient.

| Step | Courses |
|---|---|
| **Clinical assessment** | A Clinical Approach to the Human Brain — Massachusetts Institute of Technology `course-massachusetts-institute--c819bc`<br>Telehealth Clinical Essentials — Duke University `coursera-LfQtSTS0EfCxwxJQM9bC_Q` |
| **Conditions and treatment** | Easing the burden of obesity, diabetes and cardiovascular disease — The University of Sydney `coursera-1AOj5h1WEeaSjBI-YFKkww`<br>Addiction Treatment: Clinical Skills for Healthcare Providers — Yale University `course-yale-university-f1adb2` |
| **Nursing and care** | Nursing Prerequisites Course [+ Qbank] — Lecturio `course-lecturio-c1f382`<br>Nursing, Midwifery and Paramedicine — Federation University Australia `course-federation-university-au-25982e` |

### Layer 4 — Mind and behaviour

The other half of health.

| Step | Courses |
|---|---|
| **Mental health** | A Holistic Approach to Mental Health — American Council on Exercise `course-american-council-on-exer-2060ca`<br>Autism and Mental Health — Curtin University `edx-curtin-university-autism-and-mental-health` |
| **Psychology** | Foundations of Public Health Practice: Behaviour & Behaviour Change — Imperial College London `course-imperial-college-london-0ab150` |
| **Wellbeing** | LISTEN: Supporting emotional wellbeing in diabetes care — Deakin University `futurelearn-deakin-university-listen-supporting-emotional-wellbeing-in-diabetes-care`<br>Artful Practices for Well-Being — The Museum of Modern Art `course-the-museum-of-modern-art-466375` |

### Layer 5 — Data, systems and careers

The evidence a health claim rests on, and where you fit.

| Step | Courses |
|---|---|
| **Health data** | Analyze Healthcare Data: Boost Patient Outcomes — Coursera `coursera-MGIkittQEfCd-xKyx35L5Q`<br>Culminating Project in Health Informatics — Johns Hopkins University `course-johns-hopkins-university-e6889c` |
| **Research and evidence** | Career Options for Biomedical Research — Massachusetts Institute of Technology `course-massachusetts-institute--22d09c`<br>Clinical Research in Healthcare — EDUCBA `course-educba-66e889` |
| **Management and careers** | Analytics in Healthcare Management and Administration — Northeastern University `course-northeastern-university-f71f8e`<br>Fundamentals of Leadership, with Goldman Sachs 10,000 Women — Goldman Sachs `course-goldman-sachs-c8bb41` |

## 5. Data Science

_From a spreadsheet to a model: statistics, the tools, and what the numbers can say._

### Layer 1 — What data work is

The shape of the job and the vocabulary.

| Step | Courses |
|---|---|
| **Data literacy** | Introduction to Computational Thinking and Data Science — Massachusetts Institute of Technology `course-massachusetts-institute--95d0bf`<br>Introduction to Clinical Data Science — University of Colorado System `coursera-isEnBWBZEei8GhK6J8TCMg` |
| **The analyst role** | Apply SPSS Fundamentals for Data Analysis — EDUCBA `course-educba-c39d9c`<br>AI-Powered Data Analysis: A Practical Introduction — University of Michigan `course-university-of-michigan-cc024b` |
| **Statistics first** | Probability Foundations for Data Science and AI — University of Colorado Boulder `coursera-MqfA4jinEeqEYQpOQt3ikw`<br>What are the Chances? Probability and Uncertainty in Statistics — Johns Hopkins University `course-johns-hopkins-university-d20ef6` |

### Layer 2 — The tools

The software the work happens in.

| Step | Courses |
|---|---|
| **Python for data** | CS50's Introduction to Programming with Python — Harvard University `course-ai-04`<br>Hello, Python! — Google `coursera-F5VHan3vEfCzbgr_1h6UfQ` |
| **SQL** | Introduction to SQL — DataCamp `course-datacamp-18e8da`<br>Introduction to SQL — Davidson College `edx-davidson-college-introduction-to-sql` |
| **Spreadsheets and BI** | Business Analytics using Excel — Simplilearn `course-simplilearn-cbba04`<br>10 common tools in Excel 365 (2023) - Excel 365 (2023) - BEGINNER — Skillsoft `course-skillsoft-13c98e` |

### Layer 3 — Analysis

Cleaning, exploring and reading data honestly.

| Step | Courses |
|---|---|
| **Cleaning and wrangling** | Data Management and Cleaning for Research — Sage Publications `coursera-lXAcCZ_CEfGw4Qr_3fd2kQ` |
| **Exploratory analysis** | Data Analysis for Social Scientists — Massachusetts Institute of Technology `course-massachusetts-institute--19c424`<br>Perform exploratory data analysis on retail data with Python — Coursera `coursera-ypWjWfS3Ee2OqwqhrYNGhQ` |
| **Visualisation** | Fundamentals of Visualization with Tableau — University of California, Davis `coursera-VuRXs3EiEeWrAxJQXw-8PQ`<br>Power BI: Data Visualization and Analysis — Whizlabs `coursera-fRLvCy8FEfCE_gr_3b7Bww` |

### Layer 4 — Models

What a model learns, and when not to use one.

| Step | Courses |
|---|---|
| **Machine learning** | Introduction to Machine Learning — Massachusetts Institute of Technology `course-massachusetts-institute--547de4`<br>Basics of Machine Learning — RWTH Aachen University `edx-rwth-aachen-university-basics-of-machine-learning` |
| **Modelling and regression** | Generalized Linear Models and Nonparametric Regression — University of Colorado Boulder `coursera-XwJR7jioEeqP1g6x55It5w`<br>How to Build a Diffusion Model - An Introduction — Fractal Analytics `coursera-TQN2FUpWEe-SdxJ_Axw1wQ` |
| **AI in the toolkit** | CS50's Introduction to Artificial Intelligence with Python — Harvard University `course-ai-02`<br>Artificial Intelligence Data Fairness and Bias — LearnQuest `course-learnquest-888d7c` |

### Layer 5 — The work you show

One end-to-end piece with a result you can defend.

| Step | Courses |
|---|---|
| **A capstone** | Applied Data Science Capstone — IBM `course-ibm-19e295`<br>Bayesian Statistics: Capstone Project — University of California, Santa Cruz `course-university-of-california-563452` |
| **A real project** | Big Data - Capstone Project — University of California, San Diego `course-university-of-california-6fbbe9`<br>Data Science Fundamentals, Part 1: From Zero to Your First Project — Pearson `coursera-v_OYIX3PEfCg3xIW63Qccw` |
| **Reporting it** | Data Storytelling with Power BI — Edureka `coursera-eZslrldoEe6rZAooU_uugw`<br>Data Storytelling for Engaging Presentations — Coursera `coursera--RH8d7VyEfCuNRKiqEkQuQ` |

## 6. Data Science and AI

_Python, then statistics, then the models people mean when they say AI._

### Layer 1 — Python and the maths

The language and the maths a model is built from.

| Step | Courses |
|---|---|
| **Python from zero** | CS50's Introduction to Programming with Python — Harvard University `course-ai-04`<br>AI Foundations with Python: Build & Visualize — EDUCBA `course-educba-0a9b7a` |
| **Linear algebra and calculus** | Matrix Calculus for Machine Learning and Beyond — Massachusetts Institute of Technology `course-massachusetts-institute--f65c47` |
| **Probability** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 2 — Data before models

Cleaning, querying and exploring.

| Step | Courses |
|---|---|
| **Data analysis** | Matrix Methods in Data Analysis, Signal Processing, and Machine Learning — Massachusetts Institute of Technology `course-massachusetts-institute--3db443`<br>AI-Powered Data Analysis: A Practical Introduction — University of Michigan `course-university-of-michigan-cc024b` |
| **SQL and storage** | Big Data, Artificial Intelligence, and Ethics — University of California, Davis `course-university-of-california-27cba8`<br>Machine Learning with Big Data: Train Models on Large Datasets — University of California, San Diego `course-university-of-california-49df4d` |
| **Visualisation** | AI for Data Visualization — Codecademy `course-codecademy-ab2906` |

### Layer 3 — Machine learning

Supervised and unsupervised learning, measured honestly.

| Step | Courses |
|---|---|
| **Supervised learning** | Introduction to Machine Learning — Massachusetts Institute of Technology `course-massachusetts-institute--547de4`<br>Basics of Machine Learning — RWTH Aachen University `edx-rwth-aachen-university-basics-of-machine-learning` |
| **Unsupervised learning** | AI skills: Introduction to Unsupervised, Deep and Reinforcement Learning — Delft University of Technology `edx-delft-university-of-technology-ai-skills-introduction-to-unsupervised-deep-and-reinforcement-learning`<br>Cluster Analysis and Unsupervised Machine Learning in Python — Packt `coursera-Mil0nbaTEe-sywr_75D7Fw` |
| **Evaluation** | Data Processing, Machine Learning, and Model Evaluation — John Wiley & Sons `coursera-CEXjYhkoEfGNCQ7sHipDIw` |

### Layer 4 — Deep learning

Networks, transformers and the architectures behind modern AI.

| Step | Courses |
|---|---|
| **Neural networks** | Introduction to Deep Learning & Neural Networks with Keras — IBM `coursera-fJCXLJkeEeml5wpuotDEDA`<br>Introduction to Deep Learning — Massachusetts Institute of Technology `course-massachusetts-institute--ab5591` |
| **PyTorch and TensorFlow** | Deep Learning with PyTorch : GradCAM — Coursera `coursera-92ZkI2ktEeyQuAqyaULE4w`<br>Foundations of Deep Reinforcement Learning with PyTorch — Packt `coursera-Uu9Q4h06EfGtGQr_xacGaQ` |
| **Language and vision** | Introduction to Computer Vision — University of Colorado Boulder `course-university-of-colorado-b-823313`<br>Natural Language Processing with Classification and Vector Spaces — DeepLearning.AI `course-deeplearning-ai-562e1d` |

### Layer 5 — Ship it (pick one)

Get a model into a product and keep it honest.

| Step | Courses |
|---|---|
| **Generative AI and agents** | Foundation Models and Generative AI — Massachusetts Institute of Technology `course-massachusetts-institute--a62259`<br>Generative AI Foundations — Edureka `coursera-wnGjt9q_Ee6KOQ57xsF-aw` |
| **MLOps** | Cloud Machine Learning Engineering and MLOps — Duke University `course-duke-university-c62cbe`<br>AI Workflow: Enterprise Model Deployment — IBM `coursera-UZu0wtZPEemAZRLx6FCxVg` |
| **Responsible AI** | Introduction to AI Ethics — RWTH Aachen University `edx-rwth-aachen-university-ethicsai`<br>AI Ethics for Professionals — Davidson College `edx-davidson-college-the-ethics-of-ai` |

## 7. DevOps and Cloud

_Linux and networks, then a cloud, then the automation that ships and runs it._

### Layer 1 — Systems and networks

The two things every cloud problem turns out to be.

| Step | Courses |
|---|---|
| **Linux** | Getting Started with Linux Fundamentals — Red Hat `coursera-2mHi86qhEfC1FA5Nz5DuqQ`<br>Linux Fundamentals: Configure, Secure & Manage — EDUCBA `coursera-mcIDqIlgEfCdwg4OrVEg2Q` |
| **Networking** | Network Architecture Fundamentals — Google Cloud `coursera-24LXldnhEfG7gxL__EX9LQ`<br>AWS Network Connectivity Options — Amazon Web Services `course-amazon-web-services-068dfa` |
| **Scripting** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 2 — Cloud fundamentals (pick one)

Pick a platform and learn its core.

| Step | Courses |
|---|---|
| **Cloud concepts** | Cloud Computing Basics (Cloud 101) — LearnQuest `course-learnquest-ee7d70`<br>Cloud Computing Foundations — Duke University `course-duke-university-929a30` |
| **AWS** | AWS Cloud Foundations and Core Infrastructure — Packt `coursera-HQab5yEYEfG1twr_3EHELQ`<br>AWS Cloud Technical Essentials — Amazon Web Services `course-amazon-web-services-ce68e0` |
| **Azure or Google Cloud** | Azure Identity and Networking Essentials — Microsoft `course-microsoft-fe9b72`<br>Azure Networking Fundamentals — EDUCBA `coursera-GhM-4IkDEe6AMxKKixXO2Q` |

### Layer 3 — Containers and infrastructure

Environments you can rebuild exactly.

| Step | Courses |
|---|---|
| **Docker** | Docker Basics for DevOps — KodeKloud `course-kodekloud-175f98`<br>Docker training for Beginners — Simplilearn `coursera-QJZac6NJEe-NWAr_wjSR3w` |
| **Kubernetes** | Kubernetes Fundamentals — LearnKartS `coursera-fsvfrBGpEe-d6hIj26omoQ`<br>Introduction to Kubernetes on Edge with K3s — Linux Foundation `edx-the-linux-foundation-introduction-to-kubernetes-on-edge-with-k3s` |
| **Infrastructure as code** | Introduction to Terraform — Codio `course-codio-943a3c`<br>Interact with Terraform Modules — Google Cloud `coursera-iKjxF6kwEeywagovoAKHOQ` |

### Layer 4 — Automation and delivery

Pipelines and the release that needs nobody at 2am.

| Step | Courses |
|---|---|
| **CI/CD** | Build DevOps CI/CD Pipelines with Jenkins and Ansible — EDUCBA `course-educba-f6b3b3`<br>CI/CD for Software Developers — Codio `course-codio-3f242b` |
| **Automation and testing** | Automation in the AWS Cloud — Amazon Web Services `course-amazon-web-services-699438`<br>CompTIA Linux+ V8: Automation — Pearson `coursera-xzkVTuflEfGx6Q7_2S6jow` |
| **Configuration and secrets** | Secure, Repeatable Delivery with Terraform and Vault — IBM `coursera-vLNth8slEfGf_RL_5W_m-Q`<br>Getting Started with AWS Config — Amazon Web Services `course-amazon-web-services-bac896` |

### Layer 5 — Run it in production

Monitoring, reliability, cost and the incident you will have.

| Step | Courses |
|---|---|
| **Monitoring** | Using OpenTSDB to Monitor Time-Series Data on Cloud Platform — Google Cloud `coursera-I4IHiKkpEeyxDg4ukgkVlw` |
| **Reliability** | Introduction to DevOps and Site Reliability Engineering — Linux Foundation `edx-the-linux-foundation-introduction-to-devops-and-site-reliability-engineering`<br>Cloud Networking, Security and Service Reliability — Macquarie University `coursera-7gYzT7YYEfG8oxL_0sQv8w` |
| **Security and cost** | Cloud Computing Security — University of Colorado System `course-university-of-colorado-s-55e74e`<br>Next-Gen Security: Mobile, IoT, and Cloud — University of Maryland, Baltimore County `edx-university-system-of-maryland-next-gen-security-mobile-iot-and-cloud` |

## 8. Cybersecurity

_How systems are attacked, how they are defended, and the rules that keep both honest._

### Layer 1 — IT foundations

You cannot secure what you cannot describe.

| Step | Courses |
|---|---|
| **Networks** | Cybersecurity and Network Defense Fundamentals — Edureka `coursera-l2hqSgZXEfGexwr_-CK22w`<br>Network and Computer Security — Massachusetts Institute of Technology `course-massachusetts-institute--030b83` |
| **Operating systems** | Linux Security, Automation, and Troubleshooting — Packt `coursera-F64n3Vp8EfG2wA5qZULruQ`<br>Advanced Penetration Testing with Kali Linux — EDUCBA `course-educba-fd2850` |
| **Scripting for security** | Automate Cybersecurity Tasks with Python — Google `course-google-df08a4` |

### Layer 2 — Security essentials

Confidentiality, integrity, availability, and risk.

| Step | Courses |
|---|---|
| **Security basics** | Introduction to Cybersecurity — Cisco Networking Academy `course-sec-02`<br>Cloud Security Basics — University of Minnesota `course-university-of-minnesota-7f6e68` |
| **Cryptography** | Encryption and Cryptography Essentials — IBM `coursera-N3EyGZOGEe6RghJ0G7_aCw`<br>AWS Security Encryption Fundamentals — Amazon Web Services `course-amazon-web-services-a730a9` |
| **Identity and access** | Cybersecurity Identity and Access Solutions with Azure AD — Microsoft `coursera-FTu5SITkEe-HnxIaoRsVow`<br>Microsoft 365 Security: Identity, Compliance & Trust — Whizlabs `coursera-J8jeSk3eEfGIMA7KjDuhhw` |

### Layer 3 — Attack and defend

How an attacker gets in, and what you do when the alarm goes off.

| Step | Courses |
|---|---|
| **Offensive security** | Security & Ethical Hacking: Attacking Web and AI Systems — University of Colorado Boulder `coursera-hkW53SXaEfC81Ar_zAZhPw`<br>ChatGPT for Offensive Security — InfoSec Institute `course-infosec-institute-8d3ab4` |
| **Incident response** | Incident Response and Risk Management — Packt `coursera-WHan-XWWEe-Quwr_1ABTmQ`<br>Automated Cyber Security Incident Response — EDUCBA `course-educba-575fe9` |
| **Vulnerability management** | AWS: Threat Detection, Logging and Monitoring — Whizlabs `course-whizlabs-a168a2`<br>Advanced Threat Hunting and Incident Response — LearnQuest `course-learnquest-d7dc36` |

### Layer 4 — Security in the cloud (pick one)

Security in an account you do not own.

| Step | Courses |
|---|---|
| **Cloud security** | Cloud Security on AWS — Edureka `course-edureka-f4a7ba`<br>Cloud Security Risks: Identify and Protect Against Threats — Google Cloud `course-google-cloud-9abc8f` |
| **Application security** | Systems and Application Security — ISC2 `coursera-Q-t361-8Ee-vHBLsSjPJnw`<br>Cloud Application Security — University of Minnesota `course-university-of-minnesota-f7bd6b` |
| **Network defence** | CISSP Domain 4: Communication and Network Security — InfoSec Institute `course-infosec-institute-ec0386`<br>Security Engineering Foundations and Zero Trust Architecture — IBM `coursera-LxC-FprPEfGsyxI8D3l4MQ` |

### Layer 5 — Governance and career

The compliance side, and where the job goes.

| Step | Courses |
|---|---|
| **Risk and compliance** | CISSP Domain 1: Security and Risk Management — InfoSec Institute `course-infosec-institute-d36d07`<br>Implementing a Risk Management Framework — Kennesaw State University `coursera-x7yH3x_REeyP7gojjJdnpw` |
| **Governance and frameworks** | AI Governance and Privacy Professional Certification (AIGP) — Packt `coursera-mtRBl0q6EfG6yBIHPSW1lw`<br>Integrated Cybersecurity: From Physical Safeguards to Digital Forensics and Governance — University of Maryland, Baltimore County `edx-university-system-of-maryland-integrated-cybersecurity-from-physical-safeguards-to-digital-forensics-and-governance` |
| **Privacy and law** | Cybersecurity and Privacy in the IoT — Curtin University `edx-curtin-university-cybersecurity-and-privacy-in-the-iot`<br>Mastering Privacy Laws and Legal Frameworks — John Wiley & Sons `coursera-575Hgh1CEfGxphJpUnlgNw` |

## 9. Web Development

_From your first page to a full product with a URL you can send someone._

### Layer 1 — The page

What the browser actually receives.

| Step | Courses |
|---|---|
| **HTML** | Build a Responsive Website with HTML and CSS — Scrimba `course-scrimba-45067a`<br>Building Web Pages with HTML & CSS — University of Washington `course-university-of-washington-7113fe` |
| **CSS** | Styling & JavaScript Essentials — Packt `coursera-7z15N6BLEfCIRwr_4Lk1ww`<br>Angular Fundamentals: Building Responsive Web Apps with Ease — EDUCBA `course-educba-90b1e0` |
| **Accessibility and the browser** | Web Design for Everybody Capstone — University of Michigan `coursera-zN_XyjlAEeWCYBKNeFwojw` |

### Layer 2 — JavaScript

The language that makes the page do something.

| Step | Courses |
|---|---|
| **Language basics** | CS50 Web Programming with Python and JavaScript — Harvard University `course-web-01`<br>Animation with JavaScript and jQuery — University of California, Davis `course-university-of-california-5e90b8` |
| **The DOM and events** | Build Interactive Web Apps Using jQuery UI — EDUCBA `coursera-hZJZZN8lEfChOg4rqm_L-w`<br>Build Interactive Websites with HTML, CSS & jQuery — EDUCBA `course-educba-bb2812` |
| **Async and APIs** | API Basics 1: Build a Bot (Fetch, JSON & Async JavaScript) — Scrimba `course-scrimba-c59844`<br>Building Services with ASP.NET Web API — Board Infinity `course-board-infinity-759e10` |

### Layer 3 — A framework (pick one)

Components and state: pick one and go deep.

| Step | Courses |
|---|---|
| **React** | Capstone (React App) — Meta `course-meta-75c907`<br>React Foundations & Core Frontend Development — Packt `coursera-lJK0_SK6EfGElg5jGUWygQ` |
| **Vue or Angular** | Angular 17 Overview & Basics — LearnQuest `course-learnquest-a359cb`<br>Angular for Front End Engineers — Codio `course-codio-5d168c` |
| **TypeScript** | Create a TypeScript 7 app — Pragmatic AI Labs `coursera-6F7jstnKEfG7gxL__EX9LQ` |

### Layer 4 — The server

Routes, data and the back end behind the page.

| Step | Courses |
|---|---|
| **Node and Express** | Building RESTful APIs Using Node.js and Express — NIIT `course-niit-2fdd5f`<br>Design Patterns & Fundamentals in Node.js — Packt `coursera-jZPeA8oUEfCeRwr_9S6d4Q` |
| **Databases** | Database Design and Basic SQL in PostgreSQL — University of Michigan `coursera-NGt9qDv4EeuwehK5Ir7QEw`<br>Database Management with Java and SQL — Amazon `coursera-n84mWTSaEe-H2BLw-oHycQ` |
| **APIs and auth** | API Security with the Apigee API Platform — Google Cloud `coursera-baumlTm8Eeeahg4SvlLy9A`<br>Advanced Django: Advanced Django Rest Framework — Codio `course-codio-abf2a6` |

### Layer 5 — Ship a product

A whole application with a URL you can send someone.

| Step | Courses |
|---|---|
| **Full stack end to end** | Full Stack Open: Deep Dive into Modern Web Development — University of Helsinki `course-web-02`<br>Full Stack Web Development — Amazon `coursera-sxFUUzSaEe-H2BLw-oHycQ` |
| **Deploy and operate** | Build & Deploy a Tomcat Website: Design, Develop, Deliver — EDUCBA `coursera-sAAqXtP-EfCUKQr_3GN6mQ` |
| **A capstone** | JavaScript Full Stack Capstone Project — IBM `coursera-qnjhdI7-Ee6xzArT8MnIvQ`<br>JavaScript Web Application Development Projects — The Skill Valley `coursera-hT36bMYKEfGx4w7_66575Q` |

## 10. Mobile Development

_One platform, the patterns every phone app needs, and a release._

### Layer 1 — Programming before platforms

The language habits a phone app needs.

| Step | Courses |
|---|---|
| **Programming basics** | C Programming: Getting Started - 1 — Dartmouth College `course-dartmouth-college-cabde5` |
| **Swift or Kotlin** | Analyze SWIFT Messaging for Investment Banking — EDUCBA `course-educba-8000a0` |
| **Dart and Flutter** | Getting Started with Flutter & Dart — Packt `coursera-JGtfBv-zEe-glg6vww23RQ` |

### Layer 2 — Build a screen (pick one)

Layout, navigation and state on a phone.

| Step | Courses |
|---|---|
| **SwiftUI and iOS** | Create the User Interface with SwiftUI — Meta `course-meta-f44500` |
| **Android and Compose** | 3D Graphics in Android: Sensors and VR — Imperial College London `course-imperial-college-london-0a1a4e` |
| **Cross-platform UI** | Apply Flutter Fundamentals to Build Interactive Apps — EDUCBA `course-educba-b52b01` |

### Layer 3 — Data on the phone

APIs, storage and what happens offline.

| Step | Courses |
|---|---|
| **REST and JSON** | SwiftUI Covid19 Statistics Tracker with REST API & Swift 5 — Packt `coursera-rwpF95OoEfC0whK_moloMQ` |
| **Local storage** | Build a Mobile App with Firebase — Scrimba `coursera-Zr5kYllgEe6vbRJrd0-TVw` |
| **Sync and offline** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 4 — Quality

Testing and performance on a device you do not control.

| Step | Courses |
|---|---|
| **Testing** | Web and Mobile Testing with Selenium — University of Minnesota `coursera-kDy16R-8Eee1gxLK2jyL4g` |
| **Performance** | C Programming: Modular Programming and Memory Management - 3 — Dartmouth College `course-dartmouth-college-17e8dd` |
| **Accessibility** | An Introduction to Accessibility and Inclusive Design — University of Illinois Urbana-Champaign `course-university-of-illinois-u-6f8534` |

### Layer 5 — Release

The store submission nobody warns you about.

| Step | Courses |
|---|---|
| **Publishing** | Mobile App Notifications, Databases, & Publishing — SkillUp `coursera-k3Uqd1CAEe-SdxJ_Axw1wQ` |
| **A shipped app** | Capstone (React App) — Meta `course-meta-75c907` |
| **Analytics and crash reports** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 11. UI/UX and Product Design

_Research, then interface, then a portfolio that shows the thinking._

### Layer 1 — Design foundations

What makes an interface usable, and the words to say why.

| Step | Courses |
|---|---|
| **Design principles** | 2nd Summer Introduction to Design — Massachusetts Institute of Technology `course-massachusetts-institute--7bf1d8`<br>Introduction to UX/UI Design — IBM `coursera-0zE83QZoEfC6EhJcncb--Q` |
| **User experience** | Introduction to User Experience Principles and Processes — University of Michigan `coursera-fZGtX7LUEeilNhJ2KR9bNg`<br>User Experience: Research & Prototyping — University of California San Diego `coursera-Z3yHdBVBEeWvmQrN_lODCw` |
| **Interaction design** | 3D Interaction Design in Virtual Reality — University of London `course-university-of-london-616c5c`<br>User Interface Design and Implementation — Massachusetts Institute of Technology `course-massachusetts-institute--26ba22` |

### Layer 2 — The tools (pick one)

The software the work happens in.

| Step | Courses |
|---|---|
| **Figma** | Design Beyond Limits with Figma — Packt `coursera-INoaClOLEfGFig4KZvIMaw`<br>Discovery and Low-Fidelity Design with Figma — Coursera `course-coursera-a61129` |
| **Adobe Creative Cloud** | Adobe Illustrator Basics for Beginners — Skillshare `course-skillshare-a3bed5`<br>Adobe Photoshop Foundations — Adobe `course-adobe-a6132b` |
| **Canva and quick tools** | Create Professional Designs Using Canva — EDUCBA `course-educba-ad64b7`<br>Canva Design Essentials Pt. 1: Core Tools & Layouts — Skillshare `coursera-yxHeR0VjEfC6-g6hfV5HWQ` |

### Layer 3 — Research

Talk to users and let the evidence change the design.

| Step | Courses |
|---|---|
| **User research** | Child-Centred Design Research Methods — Design School Kolding `course-design-school-kolding-6d4f39` |
| **Usability testing** | Test, Learn, Evolve: Usability Testing in Figma — Coursera `coursera-Yqrg5Dv0EfCJQw7oo_4uLw` |
| **Personas and journeys** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 4 — Interface

Layouts, type, colour and the system a product is built from.

| Step | Courses |
|---|---|
| **Colour and brand** | Brand Identity and Vector Graphics — Xbox `coursera-1dph_mZFEe-EPwr_9XyAcQ`<br>Building Your Artistic Brand — University of Colorado Boulder `course-university-of-colorado-b-634b49` |
| **Design systems** | Design Systems and Responsive UI in Figma — Packt `coursera-GplANICGEfGvAhIAxKgnuw`<br>Introduction to Design Computing — Massachusetts Institute of Technology `course-massachusetts-institute--942f56` |
| **Layout and typography** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 5 — Show the work

Present it and hand it over without losing the intent.

| Step | Courses |
|---|---|
| **Portfolio** | Design, Build, & Publish your Portfolio with Figma & Framer — Skillshare `coursera-e7Q_luaOEfCd-xKyx35L5Q` |
| **Handoff to engineers** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Case studies** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 12. Design, Art and Creative Practice

_Design thinking, visual craft and the studio habit of finishing work._

### Layer 1 — Think like a designer

Start from the problem and the person, not the software.

| Step | Courses |
|---|---|
| **Design thinking** | Design Thinking Course — Stanford Online `course-stanford-online-f3e81a`<br>UX: Visual Design Process — Packt `coursera-iu3upbaBEe-JHhL4HU-TUQ` |
| **Creative practice** | Architecture Design, Level II: Cuba Studio — Massachusetts Institute of Technology `course-massachusetts-institute--ade67d`<br>Civic Media Codesign Studio — Massachusetts Institute of Technology `course-massachusetts-institute--828865` |
| **Research for design** | Child-Centred Design Research Methods — Design School Kolding `course-design-school-kolding-6d4f39`<br>Introduction to Design Inquiry — Massachusetts Institute of Technology `course-massachusetts-institute--356c86` |

### Layer 2 — Visual craft

Colour, type and composition.

| Step | Courses |
|---|---|
| **Image and illustration** | Adobe Photoshop Foundations — Adobe `course-adobe-a6132b`<br>3D Models with Adobe Photoshop: Design a Pickleball Paddle — Coursera `coursera-4pZidE30Ee-Ydw7HnGg4Mw` |
| **Drawing and composition** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Typography and colour** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 3 — Make in a medium (pick one)

Pick a medium and finish something in it.

| Step | Courses |
|---|---|
| **3D and Blender** | 3D Design in Blender: Learn, Create & Build — EDUCBA `course-educba-30e355`<br>3D Interaction Design in Virtual Reality — University of London `course-university-of-london-616c5c` |
| **Games and interactive** | Introduction to Game Design Methods — Massachusetts Institute of Technology `course-massachusetts-institute--fc5b32`<br>Game Design for Beginners: Create Your First Game — Communication University of China `futurelearn-communication-university-of-china-game-design-for-beginners-create-your-first-game` |
| **Video and motion** | Motion Based Design — Massachusetts Institute of Technology `course-massachusetts-institute--af3044`<br>Learn Motion Graphics and VFX — EDUCBA `coursera-QR_fci2ZEfGupBJtSfxncQ` |

### Layer 4 — Design at scale

A room, a building, a city.

| Step | Courses |
|---|---|
| **Architecture** | Space System Architecture and Design — Massachusetts Institute of Technology `course-massachusetts-institute--bb2824`<br>Quantum Computer Systems Design II: Principles of Quantum Architecture — University of Chicago `edx-university-of-chicago-quantum-computer-systems-design-ii-principles-of-quantum-architecture` |
| **Urban and landscape** | Urban Ecology Design — Delft University of Technology `edx-delft-university-of-technology-urban-ecology-design`<br>Urban Design — Massachusetts Institute of Technology `course-massachusetts-institute--a294a7` |
| **Interiors and exhibition** | Blueprint to Brilliance Through Interior Design — Coursera `course-coursera-8b3ac3`<br>3ds Max Interior Design: Model & Create Spaces — EDUCBA `course-educba-750916` |

### Layer 5 — A body of work

One finished project, documented.

| Step | Courses |
|---|---|
| **Project studio** | Urban Design Studio: Providence — Massachusetts Institute of Technology `course-massachusetts-institute--4262d9`<br>Architectural Design, Level II: New Orleans Studio — Massachusetts Institute of Technology `course-massachusetts-institute--f51660` |
| **Documentation** | UX: Research Process — Packt `coursera-9PWgEbaIEe-JHhL4HU-TUQ` |
| **Portfolio** | Design, Build, & Publish your Portfolio with Figma & Framer — Skillshare `coursera-e7Q_luaOEfCd-xKyx35L5Q` |

## 13. Fintech and Finance

_Money, markets and the technology that moves both._

### Layer 1 — Finance foundations

Interest, risk and valuation before the technology.

| Step | Courses |
|---|---|
| **What finance is** | Fundamentals of Finance — University of California, Irvine `coursera-w84p-1dfEeufpw6SmrNCpQ`<br>AI Fundamentals in Financial Services — Saïd Business School, University of Oxford `coursera-S0fYRP2nEe-ehwr_ziEUiw` |
| **Accounting basics** | Basics of Accounting for Assets — IE Business School `coursera-vo2-2icdEe-_Bw7l9wp8FQ`<br>Accounting Analytics — University of Pennsylvania `coursera-rc5KG0aUEeWG1w6arGoEIQ` |
| **Economics** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 2 — Markets and instruments

What actually trades.

| Step | Courses |
|---|---|
| **Financial markets** | Financial Market Forecasting with Machine Learning — The Skill Valley `coursera-76gvkcL8EfGx4w7_66575Q`<br>Futures & Options Trading for Beginners — EDUCBA `coursera-RGoODQ19EfGiDQr_2-l8VQ` |
| **Investing and portfolios** | Capital Markets: Analyze, Evaluate & Invest — EDUCBA `coursera-PsEoIpBoEfCAowr_1oEn-Q` |
| **Derivatives and risk** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 3 — Fintech core

Payments, lending, blockchain.

| Step | Courses |
|---|---|
| **Fintech overview** | FinTech: Shaping the Financial World — Massachusetts Institute of Technology `course-massachusetts-institute--66d8b0`<br>FinTech Foundations and Overview — The Hong Kong University of Science and Technology `coursera-7vsRodoREeetQAqJ6u44Wg` |
| **Blockchain and crypto** | Blockchain Basics — University at Buffalo `course-university-at-buffalo-43f158`<br>Blockchain Opportunity Analysis — INSEAD `course-insead-d2f704` |
| **Payments and lending** | Payment Controls and Approvals — Coursera `coursera-sKnc674YEfCxsAr_0lD4gw`<br>Analyze & Evaluate Banking Risks: ALM, Credit & FX — EDUCBA `coursera-nQU0oAi2EfGiDQr_2-l8VQ` |

### Layer 4 — Quantitative skills

The modelling behind pricing and decisions.

| Step | Courses |
|---|---|
| **Modelling in a spreadsheet** | Claude AI in Excel for Finance — Carlos Martínez, PhD `coursera-9WRD4NGfEfG6Vg7_2orL0Q`<br>Using Excel for Finance — Madecraft `coursera-zjBqZ1LfEfGzKRKMExVdLQ` |
| **Statistics for finance** | Quantitative Finance with SAS: Apply, Analyze & Evaluate — EDUCBA `coursera-4ble-HjTEfCkgA5eo5L6Uw` |
| **Programming for finance** | Python for Finance: Beta and Capital Asset Pricing Model — Coursera `coursera-IByJ51FlEeulPAroU7-MFQ` |

### Layer 5 — Risk, fraud and regulation

The rules the sector lives under.

| Step | Courses |
|---|---|
| **Fraud and credit risk** | Analyze Risk and Investor Decision-Making — EDUCBA `coursera-0awgzYzUEfGbZBLSUtmbUQ` |
| **Fintech in emerging markets** | Building Fintech Startups in Emerging Markets — University of Cape Town `course-university-of-cape-town-1bcb01`<br>Consumer Finance: Markets, Product Design, and FinTech — Massachusetts Institute of Technology `course-massachusetts-institute--aa583a` |
| **Regulation and compliance** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 14. Science

_The method, the maths, and a discipline you can actually work in._

### Layer 1 — How science works

Evidence, uncertainty and method.

| Step | Courses |
|---|---|
| **Scientific method** | Climate Science for Everyone — Duke University `course-duke-university-81e540` |
| **Reading a paper** | Research Topics in Neuroscience — Massachusetts Institute of Technology `course-massachusetts-institute--834464` |
| **Measurement and units** | Materials Data Sciences and Informatics — Georgia Institute of Technology `coursera-8ZbHjRtCEeWBKhJRV_B8Gw`<br>Calculus through Data & Modeling: Applying Differentiation — Johns Hopkins University `course-johns-hopkins-university-61537e` |

### Layer 2 — Mathematics

The maths every science borrows.

| Step | Courses |
|---|---|
| **Calculus** | Calculus I: Single Variable Calculus — Massachusetts Institute of Technology `course-massachusetts-institute--8f54cf`<br>Differential Calculus Fundamentals — University of Huddersfield `coursera-heHm0p3TEfCKHRIRRnweFQ` |
| **Algebra and geometry** | Honors Algebra 2: Linear and Quadratic Functions — Johns Hopkins University `coursera-JxyCduf4Ee-ccQr_xjRSew`<br>Linear Algebra II: Matrices and Linear Transformations — Delft University of Technology `edx-delft-university-of-technology-linear-algebra-ii-matrices-and-linear-transformations` |
| **Statistics** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 3 — Physics and chemistry

Matter and energy.

| Step | Courses |
|---|---|
| **Physics** | Introduction to Applied Nuclear Physics — Massachusetts Institute of Technology `course-massachusetts-institute--d522e8`<br>AP Physics - UniBuc — University of Bucharest `course-university-of-bucharest-f4df73` |
| **Chemistry** | Chemistry of Nanomaterials — Vilnius University `course-vilnius-university-05fc47`<br>Introduction to Chemistry: Structures and Solutions — Duke University `course-duke-university-02da8d` |
| **Quantum and modern physics** | Quantum Physics II — Massachusetts Institute of Technology `course-massachusetts-institute--c651c6`<br>Modern Quantum Many-body Physics for Condensed Matter Systems — Massachusetts Institute of Technology `course-massachusetts-institute--b0a9d8` |

### Layer 4 — Life and earth (pick one)

Biology, ecology and a planet that works.

| Step | Courses |
|---|---|
| **Biology** | Introduction to Biology — Massachusetts Institute of Technology `course-massachusetts-institute--d51773`<br>Introduction to Biology: Ecology — Rice University `coursera-Cga_aXSbEeyF8hLCYR41HQ` |
| **Ecology and environment** | Global Warming I: The Science and Modeling of Climate Change — University of Chicago `coursera-wmoTBzyAEeWFSA6UPWxRyQ`<br>Climate Physics and Chemistry — Massachusetts Institute of Technology `course-massachusetts-institute--8b4ab8` |
| **Earth and space** | Astronomy: Exploring Time and Space — University of Arizona `course-university-of-arizona-b9acd2`<br>Ecology I: The Earth System — Massachusetts Institute of Technology `course-massachusetts-institute--f69800` |

### Layer 5 — Do science

Compute, simulate and report.

| Step | Courses |
|---|---|
| **Computing for scientists** | Introduction to Computational Molecular Biology — Massachusetts Institute of Technology `course-massachusetts-institute--246bff`<br>Mathematical and Computational Methods — Georgetown University `edx-georgetown-university-mathematical-and-computational-methods` |
| **Laboratory and field work** | Biochemistry Laboratory — Massachusetts Institute of Technology `course-massachusetts-institute--7ebca2`<br>Chemistry Laboratory Techniques — Massachusetts Institute of Technology `course-massachusetts-institute--3134a9` |
| **Research practice** | Marine Chemistry Seminar — Massachusetts Institute of Technology `course-massachusetts-institute--1fcb1b`<br>Mathematical Problem Solving (Putnam Seminar) — Massachusetts Institute of Technology `course-massachusetts-institute--8b6a12` |

## 15. Engineering

_Mechanics and materials, then systems, then the branch you practise in._

### Layer 1 — Foundations

Mechanics, materials and the maths every branch uses.

| Step | Courses |
|---|---|
| **Engineering mechanics** | Engineering Mechanics II — Massachusetts Institute of Technology `course-massachusetts-institute--4152ca`<br>Applications in Engineering Mechanics — Georgia Institute of Technology `coursera-Fw4ZgaAIEeSrPCIAC1SWlw` |
| **Materials** | Material Jetting and Stereolithography — Arizona State University `coursera-lo08qFSsEe2HYQ674WURew`<br>Materials Used for Additive Manufacturing — University of Miami `coursera-USF7A9RWEfCOyw4T7tU5XQ` |
| **Mathematics and physics** | Basic Engineering Mathematics — Birla Institute of Technology & Science, Pilani `course-birla-institute-of-techn-c5b5f3` |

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
| **Control** | Construction Cost Estimating and Cost Control — Columbia University `course-columbia-university-b114af`<br>Instrumentation and Control Systems in Power Plants — L&T EduTech `coursera-OWJ9snnqEfGY0wr_xirXsQ` |
| **Electronics and signals** | Electronic engineering ~ UNIPI — University of Pisa `course-university-of-pisa-619482`<br>Introduction to Communication, Control, and Signal Processing — Massachusetts Institute of Technology `course-massachusetts-institute--0242e9` |

### Layer 4 — Energy and structures (pick one)

The physical systems societies run on.

| Step | Courses |
|---|---|
| **Energy** | Photovoltaic Solar Energy Systems — Massachusetts Institute of Technology `course-massachusetts-institute--c91ea6`<br>Exam: Photovoltaic (PV) Energy Conversion — Delft University of Technology `edx-delft-university-of-technology-solar-engineering-photovoltaic-pv-energy-conversion-exam` |
| **Structures and construction** | Developments of structural dynamics — ISAE-SUPAERO `course-isae-supaero-d111dc`<br>Civil Engineering — Institute of Applied Sciences Ruhengeri `course-institute-of-applied-sci-515ac1` |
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
| **Another language** | Introduction to Spanish Culture — Massachusetts Institute of Technology `course-massachusetts-institute--3b7b9a`<br>Introduction to Korean Philosophy and Culture — Sungkyunkwan University `coursera-zDub1RTVEeueYA64LqU_IQ` |
| **Pronunciation** | Consonants of American English Pronunciation — University of California, Irvine `course-university-of-california-b951be`<br>English Pronunciation in a Global World — Vrije Universiteit Amsterdam `futurelearn-vrije-universiteit-amsterdam-english-pronunciation` |

### Layer 2 — Structure

How the language is built.

| Step | Courses |
|---|---|
| **Grammar** | Grammar of a Less Familiar Language — Massachusetts Institute of Technology `course-massachusetts-institute--e23bae`<br>Teaching Tips for Tricky English Grammar — University of California, Irvine `coursera-3Rm7wSxHEeanqw4SNWFJ8Q` |
| **Linguistics** | Linguistic Theory and the Japanese Language — Massachusetts Institute of Technology `course-massachusetts-institute--2158f0` |
| **Vocabulary** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 3 — Everyday use

Travel, work, city life, the doctor.

| Step | Courses |
|---|---|
| **Conversation** | Spanish Conversation and Composition — Massachusetts Institute of Technology `course-massachusetts-institute--883c6c`<br>Advanced Spanish Conversation and Composition — Massachusetts Institute of Technology `course-massachusetts-institute--cdb5f5` |
| **Everyday situations** | English Foundations: Everyday Communication — Arizona State University `coursera-3-Tce1mLEfG4UhK0To1qcQ`<br>Beginner English: Places and Getting Around — Voxy `coursera-6IJQDdfIEe-jmAr_5feSQQ` |
| **English for work** | English for Global Teams: Remote and Hybrid Teams — Voxy `coursera-GHB_ULA_EfGUCQ73RgdyRw` |

### Layer 4 — Reading and writing

Longer texts, and writing a native will not wince at.

| Step | Courses |
|---|---|
| **Reading** | Basic Themes in French Literature and Culture — Massachusetts Institute of Technology `course-massachusetts-institute--1e1191`<br>Department of Arabic Language and Literature — Philadelphia University `course-philadelphia-university-74cf73` |
| **Writing** | Portuguese Advanced Conversation and Composition — Massachusetts Institute of Technology `course-massachusetts-institute--ad32da` |
| **Academic English** | Germany Today: Intensive Study of German Language and Culture — Massachusetts Institute of Technology `course-massachusetts-institute--9fa40e` |

### Layer 5 — Culture and proof

The culture behind the words, and the certificate.

| Step | Courses |
|---|---|
| **Culture** | Intro to Japanese Culture — Massachusetts Institute of Technology `course-massachusetts-institute--77eeea`<br>Chinese Culture and Contemporary China — Nanjing University `course-nanjing-university-2a58ee` |
| **Exams and certificates** | Private Tutoring (Language) \| IELTS, Arabic & TOEFL Training — University of Wollongong in Dubai `course-university-of-wollongong-98e976` |
| **Translation and interpreting** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 17. Humanities

_Read closely, argue clearly, and see where the present came from._

### Layer 1 — Read closely

How to say something about a text that holds.

| Step | Courses |
|---|---|
| **Literary reading** | Introduction to Asian American Studies: Literature, Culture, and Historical Experience — Massachusetts Institute of Technology `course-massachusetts-institute--0c68f0`<br>Literature Case Studies in Drug Discovery — Davidson College `edx-davidson-college-literature-case-studies-in-drug-discovery` |
| **Literary theory** | Introduction to Literary Theory — Massachusetts Institute of Technology `course-massachusetts-institute--a86589`<br>Music Theory: Essentials of Music Theory for Modern Music — Skillshare `coursera-R8yLy-aNEfC9UQr_76fJSQ` |
| **Comparative literature** | Comparative Literatures and Cultures: An Interdisciplinary Introduction — University of Bristol `futurelearn-university-of-bristol-comparative-literatures-and-cultures-an-interdisciplinary-introduction`<br>Arctic Peoples and Cultures — University of Alberta `course-university-of-alberta-5d2a17` |

### Layer 2 — History

The past that explains the present.

| Step | Courses |
|---|---|
| **World history** | Introduction to Art History — Massachusetts Institute of Technology `course-massachusetts-institute--7a3e51`<br>Applied Public History: Places, People, Stories — University of London `coursera-OvHTEPZkEemuNwqd0d-0ww` |
| **Art and cultural history** | Qatari History and Heritage — Qatar University `edx-qatar-university-qatari-history-and-heritage` |
| **Modern history and politics** | Modern Art & Ideas — The Museum of Modern Art `coursera-v9CQdBkhEeWjrA6seF25aw`<br>Piano Techniques for Modern Music — Berklee `coursera-B45BYBivEe2GHgpzgfTJMw` |

### Layer 3 — Philosophy and ethics

The arguments underneath every other argument.

| Step | Courses |
|---|---|
| **Philosophy** | Ancient Philosophy — Massachusetts Institute of Technology `course-massachusetts-institute--e147fe`<br>Introduction to Korean Philosophy and Culture — Sungkyunkwan University `coursera-zDub1RTVEeueYA64LqU_IQ` |
| **Ethics** | Marathon Moral Reasoning Laboratory — Massachusetts Institute of Technology `course-massachusetts-institute--1fa000`<br>Moral Problems and the Good Life — Massachusetts Institute of Technology `course-massachusetts-institute--91f5e3` |
| **Logic and argument** | Critical Thinking & Logic: Real-World Skills — Deep Teaching Solutions `course-deep-teaching-solutions-26f4f9`<br>Reasoning Across the Disciplines — The University of North Carolina at Chapel Hill `course-the-university-of-north--541164` |

### Layer 4 — Culture and society (pick one)

How people make meaning.

| Step | Courses |
|---|---|
| **Media and film** | History of Media and Technology — Massachusetts Institute of Technology `course-massachusetts-institute--7bf0f6`<br>Philosophy In Film and Other Media — Massachusetts Institute of Technology `course-massachusetts-institute--709b12` |
| **Music and the arts** | Korean Music, A Philosophical Exploration — Sungkyunkwan University `coursera-BG4XQVdeEe6rZAooU_uugw`<br>Music and Social Action — Yale University `coursera-Kzg9QkDxEeWZtA4u62x6lQ` |
| **Society and anthropology** | Computing, Ethics, and Society Foundations — University of Colorado Boulder `course-university-of-colorado-b-586dab`<br>American Politics, Society, and History — O.P. Jindal Global University `course-o-p-jindal-global-univer-e2763d` |

### Layer 5 — Write it up

The essay, the argument and the citation.

| Step | Courses |
|---|---|
| **Academic writing** | Writing a Personal Essay — Wesleyan University `coursera-oOoBbJmUEeigcQ6ACV18LA`<br>SOP Writing Mastery: Craft Statements That Stand Out — Board Infinity `coursera-MDNYCR0iEfCpIQr_6QDb7Q` |
| **Research methods** | Research Ethics \| Editor Training — Springer Nature `course-springer-nature-34e13d`<br>Theory and Method in the Study of Architecture and Art — Massachusetts Institute of Technology `course-massachusetts-institute--0be1d5` |
| **Argumentation** | Classical Rhetoric and Modern Political Discourse — Massachusetts Institute of Technology `course-massachusetts-institute--37d755` |

## 18. Digital Marketing

_Find the audience, make the content, buy the ads, measure what came back._

### Layer 1 — Marketing foundations

Who the customer is and why they choose you.

| Step | Courses |
|---|---|
| **Marketing basics** | MT1 Marketing Basics — ZHAW Zurich University of Applied Sciences `edx-zhaw-zurich-university-of-applied-sciences-marketing-technology-part-1`<br>Nestlé's Introduction to Marketing - with Abigail Laursen — Nestlé `coursera-UBk7bb6GEe6jXQ7DOFLcow` |
| **Market research** | Branding and Customer Experience — IE Business School `coursera-jqT6nrHfEeiG4w7I1UJuRA`<br>Rural Marketing: Segmentation & Consumer Insights — EDUCBA `coursera-KFt2yiwEEfGcRA6of2p6hw` |
| **Brand** | Introduction to Strategic Brand Management — S.P. Jain Institute of Management and Research `coursera-d31nbEAWEe-xLxIpRr2Opw`<br>Brand Identity and Vector Graphics — Xbox `coursera-1dph_mZFEe-EPwr_9XyAcQ` |

### Layer 2 — Content and social

Make the thing people share.

| Step | Courses |
|---|---|
| **Content marketing** | AI Writing Tools for Content Marketers — SkillsBooster Academy `coursera-dIVpzJGOEfGJ5hLWY1E-Bw`<br>Content Marketing: Strategy, SEO & Conversion — EDUCBA `course-educba-58a1f2` |
| **Social media** | Introduction to Social Media Marketing — Meta `coursera-BEjQU3kbEeqayxIVuQI5Hw`<br>AI Essentials for Social Media — University of California, Davis `coursera-FLA0N0MHEfGuHAr_wKA_Uw` |
| **Video and creative** | YouTube Ads & Video Marketing - 2026 — Alex Genadinik `coursera-1dpl5-jlEfCDSxIoiCmaJw`<br>Canvas to Camera: DIY Video Marketing for Creatives — Skillshare `coursera-E7c7DU4-EfGWtRJ02S6Hnw` |

### Layer 3 — Search and ads

Get found on purpose, and pay only when it works.

| Step | Courses |
|---|---|
| **SEO** | Google SEO Capstone Project — University of California, Davis `coursera-eDu3y3Q7EeWKsgrp3VnvAw`<br>2026 Most Beginner SEO Course For Complete Beginners — Alex Genadinik `course-alex-genadinik-076634` |
| **Paid search and social** | Advertising in the Age of Generative AI — University of Virginia Darden School Foundation `coursera-I3p0J6pPEe6DtA6TNFYzNQ`<br>Advertising with Meta — Meta `course-meta-4982bd` |
| **Conversion** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 4 — Email and automation

The channel you own.

| Step | Courses |
|---|---|
| **Email marketing** | E-commerce Marketing and Email Campaigns — SkillUp `coursera-8TQg8BrFEfC5wQ7Ux-t3bw`<br>Email Marketing: Automate, Convert & Scale Revenue — LearnKartS `coursera-0WiXErSTEfC_-xLMfxMapQ` |
| **E-commerce** | Grow with Google: Digital Marketing & E-Commerce Foundations — Google `course-google-grow-01`<br>Shopify eCommerce Ads Masterclass: Campaign Management — Skillshare `coursera-BNn2A0ClEfCseQ7q_2K0iw` |
| **Automation and CRM** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 5 — Analytics and growth

Measure it, read it honestly, grow what works.

| Step | Courses |
|---|---|
| **Marketing analytics** | Marketing Management: Analytics, Frameworks, and Applications — Massachusetts Institute of Technology `course-massachusetts-institute--9b2714`<br>Assess for Success: Marketing Analytics and Measurement — Google `course-google-b86538` |
| **Growth** | Mastering Marketing & PR Plans for Business Growth — John Wiley & Sons `coursera-YfdH30oKEfGu6xIrEB0srw` |
| **Strategy** | Digital Marketing Foundations & Strategy Basics — EDUCBA `course-educba-712497`<br>Influencer Marketing Strategy — Rutgers the State University of New Jersey `coursera-Axwi2MCtEeedJRJjt8USWA` |

## 19. Web Development

_The web from the first tag to a deployed application._

### Layer 1 — The page

What the user receives.

| Step | Courses |
|---|---|
| **HTML** | Build a Responsive Website with HTML and CSS — Scrimba `course-scrimba-45067a`<br>Building Web Pages with HTML & CSS — University of Washington `course-university-of-washington-7113fe` |
| **CSS** | Styling & JavaScript Essentials — Packt `coursera-7z15N6BLEfCIRwr_4Lk1ww`<br>Angular Fundamentals: Building Responsive Web Apps with Ease — EDUCBA `course-educba-90b1e0` |
| **Web design** | Web Design for Everybody Capstone — University of Michigan `coursera-zN_XyjlAEeWCYBKNeFwojw`<br>Assert - Testing and Modular Front-End — Frontend Masters `course-frontend-masters-647e1d` |

### Layer 2 — The browser

JavaScript and a framework on top of it.

| Step | Courses |
|---|---|
| **JavaScript** | Animation with JavaScript and jQuery — University of California, Davis `course-university-of-california-5e90b8`<br>API Basics 1: Build a Bot (Fetch, JSON & Async JavaScript) — Scrimba `course-scrimba-c59844` |
| **React** | Capstone (React App) — Meta `course-meta-75c907`<br>React Foundations & Core Frontend Development — Packt `coursera-lJK0_SK6EfGElg5jGUWygQ` |
| **Other frameworks** | Course Introduction - Reactive Angular with NgRx — Frontend Masters `course-frontend-masters-87528f`<br>Angular 11+ & Material UI: Build Responsive Web Apps — Coursera `coursera-YKUZCwhvEfC3TQ5GC5VyRw` |

### Layer 3 — The server (pick one)

A back end, an API and a database.

| Step | Courses |
|---|---|
| **Node and Express** | Building RESTful APIs Using Node.js and Express — NIIT `course-niit-2fdd5f`<br>Design Patterns & Fundamentals in Node.js — Packt `coursera-jZPeA8oUEfCeRwr_9S6d4Q` |
| **Python or PHP** | Building Web Applications in Django — University of Michigan `coursera-FVFq7YWVEeqzpxI5q0qHcw`<br>Django Web Framework — Meta `course-meta-caaa0d` |
| **Databases and APIs** | API Security with the Apigee API Platform — Google Cloud `coursera-baumlTm8Eeeahg4SvlLy9A`<br>Building Services with ASP.NET Web API — Board Infinity `course-board-infinity-759e10` |

### Layer 4 — Build and operate

A deployed application with the URL to prove it.

| Step | Courses |
|---|---|
| **Full stack projects** | .Net Full Stack Foundation — Board Infinity `course-board-infinity-59a3ab`<br>Full Stack Dev — GeeksforGeeks `course-geeksforgeeks-def481` |
| **Deployment** | Build & Deploy a Tomcat Website: Design, Develop, Deliver — EDUCBA `coursera-sAAqXtP-EfCUKQr_3GN6mQ` |
| **Testing** | Web and Mobile Testing with Selenium — University of Minnesota `coursera-kDy16R-8Eee1gxLK2jyL4g`<br>Integrating Python for Web Systems, Testing, and Packaging — EDUCBA `coursera-qS2YVVmHEfCekhJDthqyWw` |

### Layer 5 — Specialise

Where the web goes next.

| Step | Courses |
|---|---|
| **Performance and accessibility** | Node.js Backend Security, Performance and Optimization — LearnKartS `coursera-npRD5iRLEfGtfQr_9HnB9w` |
| **Security** | Security Essentials for Modern Developers — Coursera `coursera-txDPlYnFEfCtHRIwkM9_qw` |
| **E-commerce and CMS** | React Native - Complete Guide + E-Commerce + Interview Q&A — Packt `coursera-KzHeEyKxEfGNHxIVhECE1Q`<br>Build a Construction Website Using WordPress — EDUCBA `course-educba-434ec7` |

## 20. Education and Teaching

_How people learn, how to teach them, and how to design a course._

### Layer 1 — How learning works

The evidence before the technique.

| Step | Courses |
|---|---|
| **Learning theory** | Foundations of Teaching for Learning: Being a Teacher — Commonwealth Education Trust `course-commonwealth-education-t-db047f` |
| **Foundations of education** | Introduction to Education: Looking Forward and Looking Back on Education — Massachusetts Institute of Technology `course-massachusetts-institute--cdfafa` |
| **Assessment** | Assessment in Higher Education: Professional Development for Teachers — Erasmus University Rotterdam `course-erasmus-university-rotte-62f1cf` |

### Layer 2 — Teaching practice

Plan a lesson, teach it, see if it landed.

| Step | Courses |
|---|---|
| **Lesson planning** | BSOL Curriculum & Pathways — Butler University `course-butler-university-f08e01` |
| **Classroom practice** | Analytics for the Classroom Teacher — Curtin University `edx-curtin-university-analytics-for-the-classroom-teacher` |
| **Inclusive teaching** | Practical Skills for Teaching Inclusive History: CARGO Classroom — University of Bristol `futurelearn-university-of-bristol-practical-skills-for-teaching-inclusive-history-cargo-classroom` |

### Layer 3 — Teach online (pick one)

Design and run a course at a distance.

| Step | Courses |
|---|---|
| **Online course design** | ART of the MOOC: Arte Público y Pedagogía — Duke University `course-duke-university-72601f` |
| **Learning technology** | Education Technology Studio — Massachusetts Institute of Technology `course-massachusetts-institute--1fec9d` |
| **Blended learning** | Accelerate Your Learning with ChatGPT — Deep Teaching Solutions `coursera-cmXt0E0REe-mvw5B1R6xfQ` |

### Layer 4 — Research and evidence

Read the research, run a small study.

| Step | Courses |
|---|---|
| **Education research** | An Introduction to Evidence-Based Undergraduate STEM Teaching — Cornell University `edx-cornell-university-an-introduction-to-evidence-based-undergraduate-stem-teaching` |
| **Data in schools** | Anti-racist Teaching in Schools — University of Reading `futurelearn-university-of-reading-antiracist-teaching-in-schools` |
| **Evaluation** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 5 — Schools and systems

The institutions a teacher works inside.

| Step | Courses |
|---|---|
| **Policy and systems** | Disability Inclusion in Education: Building Systems of Support — University of Cape Town `course-university-of-cape-town-fec492` |
| **Higher education** | Co-creation and challenge-based learning in Higher Education — Universitat Autònoma de Barcelona `course-universitat-autonoma-de--603ed9` |
| **Leadership and administration** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 21. Law and Regulation

_How rules are made, how contracts work, and how a business stays inside the law._

### Layer 1 — Law foundations

What law is and how to read it.

| Step | Courses |
|---|---|
| **Introduction to law** | An Introduction to American Law — University of Pennsylvania `course-university-of-pennsylvan-137190` |
| **Constitutional and public law** | Chemerinsky on Constitutional Law - The Structure of Government — University of California, Irvine `coursera-YXDFz6KXEeWM5RIHOLu8Dw` |
| **Legal method** | Generative AI for Legal Services Primer — Vanderbilt University `coursera-_APuJMtnEe6SjxKHxThXWw` |

### Layer 2 — Contracts

The machinery of every deal.

| Step | Courses |
|---|---|
| **Contract law** | American Contract Law I — Yale University `course-yale-university-edbde7` |
| **Commercial agreements** | Navigating Legal & Commercial Aspects of Sports — Hamad Bin Khalifa University `edx-hamad-bin-khalifa-university-navigating-legal-commercial-aspects-of-sports` |
| **Dispute and remedy** | International Law in Action: the Arbitration of International Disputes — Universiteit Leiden `course-universiteit-leiden-3878a9` |

### Layer 3 — Business and corporate law

Companies, governance and the duties of the people who run them.

| Step | Courses |
|---|---|
| **Corporate law** | Business Law: Contracts, Liability, and Regulation — University of California, Santa Barbara `course-university-of-california-3c76bb` |
| **Corporate governance** | Corporate Governance — Coursera `course-coursera-d91ce5` |
| **Finance and securities law** | The Law of Corporate Finance and Financial Markets — Massachusetts Institute of Technology `course-massachusetts-institute--73d668` |

### Layer 4 — Regulation and compliance

The rules a sector lives under.

| Step | Courses |
|---|---|
| **Regulation** | AI Regulation: Navigating the EU AI Act — Delft University of Technology `edx-delft-university-of-technology-ai-regulation-navigating-the-eu-ai-act` |
| **Compliance** | AI and European Union Law: Navigating Regulatory Compliance — Coursera `course-coursera-c598f2` |
| **Data and privacy law** | Cloud Computing Law: Data Protection and Cybersecurity — Queen Mary University of London `course-queen-mary-university-of-2dc912` |

### Layer 5 — Rights and the international picture

IP, rights and the law across borders.

| Step | Courses |
|---|---|
| **Intellectual property** | Patents, Copyrights, and the Law of Intellectual Property — Massachusetts Institute of Technology `course-massachusetts-institute--791d04` |
| **Human rights** | Chemerinsky on Constitutional Law Individual Rights and Liberties — University of California, Irvine `course-university-of-california-a0c292` |
| **International and trade law** | Cloud Computing Law: Law Enforcement, Competition, & Tax — Queen Mary University of London `course-queen-mary-university-of-e5b200` |

## 22. Networking

_How packets move, how networks are built, and how to keep them running._

### Layer 1 — Foundations

Addresses, protocols and the model everything else is explained with.

| Step | Courses |
|---|---|
| **Network models** | Introduction to Network Models — Massachusetts Institute of Technology `course-massachusetts-institute--27c60e` |
| **TCP/IP** | Apply Protocol-Oriented Programming in Swift Applications — EDUCBA `coursera-2TVXodzdEfC8YhLuS0Yozw`<br>TCP/IP and Advanced Topics — University of Colorado System `coursera-KfuykmTsEeeqbxLIz9M6nA` |
| **Network communication** | Getting Started with Cisco Packet Tracer and Network Design — Packt `coursera-hKpaOieLEfG0bhLkVBdVFw`<br>Fundamentals of Network Communication — University of Colorado System `coursera-8-shGkfyEeemlQrrzf9X-A` |

### Layer 2 — Switching and routing (pick one)

How a packet gets from here to there.

| Step | Courses |
|---|---|
| **Switching** | CCNA: Networking Basics, Switching, Addressing, and Routing — Logical Operations `course-logical-operations-61042b`<br>Ethernet Switching and Routing — Packt `coursera-mQQ1vndVEe-cBRK_mZB3Bw` |
| **Routing** | CCNP Enterprise Advanced Routing ENARSI: BGP Deep Dive — Pearson `coursera-hGo99tzmEfGhhAr_0grsdw`<br>Routing, Network Devices, and Security — Packt `coursera-QusK7boIEfCFjhLhySUHPQ` |
| **Cisco and vendor paths** | Basics of Cisco Networking — LearnQuest `course-learnquest-8039d1`<br>Cisco Data Center Advanced Services — Cisco Learning and Certifications `coursera-kiF_psRyEfCzWgr_7ogv5Q` |

### Layer 3 — Modern access

Wireless and the edge that is no longer wired.

| Step | Courses |
|---|---|
| **Wireless** | Principles of Wireless Communications — Massachusetts Institute of Technology `course-massachusetts-institute--e7b47c`<br>Introduction to Magma: Cloud Native Wireless Networking — Linux Foundation `edx-the-linux-foundation-introduction-to-magma-cloud-native-wireless-networking` |
| **Mobile and access networks** | 4G Network Fundamentals — Institut Mines-Télécom `course-institut-mines-t-l-com-daec6c` |
| **SDN and virtualisation** | Software Defined Networking (SDN) Deployment — Curtin University `edx-curtin-university-software-defined-networking-sdn-deployment`<br>Virtual Networks in Azure — Whizlabs `course-whizlabs-91be1d` |

### Layer 4 — Network security

The attacks that target the network itself.

| Step | Courses |
|---|---|
| **Secure protocols** | 5G Network Architecture and Protocols — LearnQuest `course-learnquest-83ae91`<br>IoT Networks and Protocols — Curtin University `edx-curtin-university-iot-networks-and-protocols` |
| **Monitoring the network** | Lab - Implementing and Controlling Network Traffic on AWS — Amazon Web Services `coursera-YJwcKotkEfGW0g7KKHcCpQ`<br>Advanced Malware and Network Anomaly Detection — Johns Hopkins University `course-johns-hopkins-university-517448` |
| **Firewalls and segmentation** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 5 — Operate a network

Keep it up without heroics.

| Step | Courses |
|---|---|
| **Troubleshooting** | Azure Network Troubleshooting and Governance — EDUCBA `course-educba-10d7ee`<br>Core 1: Hardware and Network Troubleshooting — IBM `course-ibm-1809d3` |
| **Automation** | Ansible for Network Automation — Cisco Learning and Certifications `course-cisco-learning-and-certi-cd80a2`<br>Introduction to ONAP: Complete Network Automation — Linux Foundation `edx-the-linux-foundation-introduction-to-onap-complete-network-automation` |
| **Cloud networking** | Networking in Google Cloud: Network Security — Google Cloud `coursera-SCCkqlPwEe-mywr_6bZvLw`<br>Securing Cloud and Hybrid Networks — LearnQuest `course-learnquest-2e8fc1` |

## 23. Mechanical Engineering

_Mechanics and materials, then machines, then a design you can build._

### Layer 1 — Mechanics

The forces a part has to survive.

| Step | Courses |
|---|---|
| **Statics** | Engineering Mechanics II — Massachusetts Institute of Technology `course-massachusetts-institute--4152ca` |
| **Dynamics and vibration** | Developments of structural dynamics — ISAE-SUPAERO `course-isae-supaero-d111dc` |
| **Fluids and thermo** | Fundamentals of Fluid-Solid Interactions — École polytechnique `coursera-At1XBOAAEeWoTg63tTECEQ` |

### Layer 2 — Materials and manufacturing

What things are made of and how they are made.

| Step | Courses |
|---|---|
| **Materials** | Thermodynamics and Kinetics of Materials — Massachusetts Institute of Technology `course-massachusetts-institute--47162f` |
| **Manufacturing processes** | Additive Manufacturing Fundamentals — University of Miami `coursera-y6Aua6heEfC1FA5Nz5DuqQ` |
| **Additive and digital manufacturing** | Aerospace 3D Printing: Additive Manufacturing — Coursera `coursera--m3Rec5yEfCGDQr_wTYZuQ` |

### Layer 3 — Machines and control

Mechanisms, sensors and the loop that makes them useful.

| Step | Courses |
|---|---|
| **Machine design** | Design and Manufacturing I — Massachusetts Institute of Technology `course-massachusetts-institute--bc2954` |
| **Mechatronics and robotics** | Modern Robotics, Course 1:  Foundations of Robot Motion — Northwestern University `coursera-rAlpSmWgEeenbhIEmtW1dA` |
| **Control and sensors** | Steam Turbine Thermodynamics, Design and Control Systems — L&T EduTech `coursera-MIj3MziOEfGXARJht8jAvw` |

### Layer 4 — Model it (pick one)

CAD, simulation and the drawing.

| Step | Courses |
|---|---|
| **CAD** | 3D CAD Fundamental — National Taiwan University `course-national-taiwan-universi-cf7e52` |
| **Design for manufacture** | Design and Manufacturing II — Massachusetts Institute of Technology `course-massachusetts-institute--887ca7` |
| **Simulation and FEA** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 5 — Build it

Take a brief to a part you could have made.

| Step | Courses |
|---|---|
| **Design project** | Design of Electromechanical Robotic Systems — Massachusetts Institute of Technology `course-massachusetts-institute--0165a1` |
| **Testing and measurement** | Introduction to Electronics, Signals, and Measurement — Massachusetts Institute of Technology `course-massachusetts-institute--31a493` |
| **Engineering management** | Construction Project Management — Columbia University `course-columbia-university-094c8c` |

## 24. Public Health

_Populations, not patients: measure, intervene, prove it worked._

### Layer 1 — Foundations

What public health is, and the vocabulary of populations.

| Step | Courses |
|---|---|
| **Public health basics** | Epidemiology: The Basic Science of Public Health — The University of North Carolina at Chapel Hill `coursera-FjD-ZB8oEeScWCIACnuVZQ`<br>Foundations of Public Health Practice: Behaviour & Behaviour Change — Imperial College London `course-imperial-college-london-0ab150` |
| **Health systems** | Basic English Skills: Health & Wellness — University of California, Davis `course-university-of-california-6dd933`<br>Foundations of Health Equity Research — Johns Hopkins University `coursera-fSYSDnzBEem9KBLXx7HZ1A` |
| **Social determinants** | Achieving Health Equity in Healthcare — University of Michigan `course-university-of-michigan-509361`<br>Health Equity Research & Practice: Local & Global Lessons — Johns Hopkins University `coursera-pROf0k-oEe2bJApRrwt-kw` |

### Layer 2 — Measure it

How much disease there is, and what causes it.

| Step | Courses |
|---|---|
| **Epidemiology** | Genetic Epidemiology Foundations — University of Colorado System `coursera--vwROeU9EemxcA6MYUxOhg`<br>Clinical Epidemiology — Utrecht University `course-utrecht-university-bc6e79` |
| **Biostatistics** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Surveillance** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 3 — Intervene

Design a programme and run it.

| Step | Courses |
|---|---|
| **Programme design** | Assessing Health Program Delivery — Johns Hopkins University `course-johns-hopkins-university-f438f6`<br>Design and Implementation of Digital Health Interventions — Imperial College London `course-imperial-college-london-1ccf9b` |
| **Health promotion** | PH630 Health promotion and communication – ACIPH — Addis Continental Institute of Public Health `course-addis-continental-instit-6730a7`<br>Using Social Media for Effective Health Promotion — Curtin University `edx-curtin-university-social-media-messaging-in-health-promotion` |
| **Evaluation** | Program Design & Evaluation for Health Systems Strengthening — Johns Hopkins University `coursera-sdHYAbozEeupsAq4ot0YUQ` |

### Layer 4 — Policy and equity

Who gets care, who pays, and why the difference is structural.

| Step | Courses |
|---|---|
| **Health policy** | Environmental Policy and Economics — Massachusetts Institute of Technology `course-massachusetts-institute--e4e4e6`<br>The IDB's New Environmental and Social Policy in a Nutshell — Inter-American Development Bank `edx-inter-american-development-bank-the-idb-s-new-environmental-and-social-policy-in-a-nutshell` |
| **Equity and access** | Causes of Racial Inequity in Healthcare — University of Michigan `coursera-yIxVgGsUEeufExI7Hdi1lQ` |
| **Global health** | Business Model Innovation: Global Health in Frontier Markets — Massachusetts Institute of Technology `course-massachusetts-institute--cdf2bc`<br>Global Health Innovation: Delivering Targeted Advice to an Organization in the Field — Massachusetts Institute of Technology `course-massachusetts-institute--61d720` |

### Layer 5 — Practise public health

The evidence a claim rests on, and the job.

| Step | Courses |
|---|---|
| **Evidence and research** | Clinical Research in Healthcare — EDUCBA `course-educba-66e889`<br>Community Engagement in Research and Population Health — University of Rochester `course-university-of-rochester-c61b57` |
| **Field and community work** | Assessing and Improving Community Health — University of Michigan `course-university-of-michigan-53bb7f`<br>Community Change in Public Health — Johns Hopkins University `course-johns-hopkins-university-b74b7f` |
| **Leadership and careers** | Communication and Leadership during a Public Health Crisis — State University of New York `course-state-university-of-new--2377f5`<br>Business Process Management in Healthcare Organizations — Rutgers the State University of New Jersey `course-rutgers-the-state-univer-0a2e9c` |

## 25. Electrical Engineering

_Circuits and signals, then the systems built from them._

### Layer 1 — Circuits

Voltage, current and the components every device is made of.

| Step | Courses |
|---|---|
| **Circuit theory** | Advanced Circuit Techniques — Massachusetts Institute of Technology `course-massachusetts-institute--07613a` |
| **Electronics** | Electronic engineering ~ UNIPI — University of Pisa `course-university-of-pisa-619482` |
| **Digital logic** | FPGA Capstone: Building FPGA Projects — University of Colorado Boulder `course-university-of-colorado-b-c3005e` |

### Layer 2 — Signals and systems

Signals, filtering and the maths that describes them.

| Step | Courses |
|---|---|
| **Signals** | Discrete-Time Signal Processing — Massachusetts Institute of Technology `course-massachusetts-institute--1ca17e` |
| **Filtering and DSP** | Digital Signal Processing 2: Filtering — École polytechnique fédérale de Lausanne `coursera-eizWF0iMEei6JRLwwzivrA` |
| **Control systems** | Introduction to Communication, Control, and Signal Processing — Massachusetts Institute of Technology `course-massachusetts-institute--0242e9` |

### Layer 3 — Power and energy

Generation, conversion and storage.

| Step | Courses |
|---|---|
| **Power systems** | Introduction to Electric Power Systems — Massachusetts Institute of Technology `course-massachusetts-institute--693c44` |
| **Renewables** | Direct Solar/Thermal to Electrical Energy Conversion Technologies — Massachusetts Institute of Technology `course-massachusetts-institute--f07d0a` |
| **Batteries and EVs** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 4 — Embedded hardware (pick one)

Microcontrollers and code that runs on metal.

| Step | Courses |
|---|---|
| **Microcontrollers** | Microcontroller Applications with RISC-V — Linux Foundation `edx-the-linux-foundation-microcontroller-applications-with-risc-v` |
| **Sensors and MEMS** | Biological Engineering II: Instrumentation and Measurement — Massachusetts Institute of Technology `course-massachusetts-institute--2ee5f7` |
| **Hardware description** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 5 — Build and measure

A prototype, and what it actually did.

| Step | Courses |
|---|---|
| **Prototype project** | Analysis and Design of Digital Integrated Circuits — Massachusetts Institute of Technology `course-massachusetts-institute--6b9d1b` |
| **Measurement and lab** | Introduction to Electronics, Signals, and Measurement — Massachusetts Institute of Technology `course-massachusetts-institute--31a493` |
| **Standards and safety** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 26. Medicine and Clinical Care

_The body, the conditions, and the practice of caring for a patient._

### Layer 1 — The body in front of you

Vital signs, anatomy and the first assessment.

| Step | Courses |
|---|---|
| **Anatomy** | Foundations of Human Anatomy and Physiology — Immersify `course-immersify-72c352`<br>Anatomy & Physiology: Exchange and Energy — Rice University `course-rice-university-eae485` |
| **Vital signs and assessment** | Telehealth: Musculoskeletal Assessment — Duke University `coursera-O-Izw1tlEfCsFw6FoIz2Lw`<br>Clinical & Professional Skills Assessment (OSCE) — University of Southampton `course-university-of-southampto-a243ae` |
| **Physiology** | Quantitative Physiology: Cells and Tissues — Massachusetts Institute of Technology `course-massachusetts-institute--4bb0fc`<br>Anatomy, Physiology, and Kinesiology for Fitness Professions — National Academy of Sports Medicine `course-national-academy-of-spor-c9d98c` |

### Layer 2 — Conditions

The diseases you will meet.

| Step | Courses |
|---|---|
| **Cardiovascular and respiratory** | Heart Health: A Beginner's Guide to Cardiovascular Disease — University of Reading `futurelearn-university-of-reading-heart-health`<br>Cardiovascular Disorders: Medical-Surgical Nursing — Lecturio `coursera-bAkMZK26EfCp7BJN_E2VIQ` |
| **Chronic and metabolic** | Confidently caring for patients with chronic conditions — Universidad Nacional de Colombia `coursera-x17McQVPEfG28A6LLakGFQ` |
| **Mental and neurological** | A Holistic Approach to Mental Health — American Council on Exercise `course-american-council-on-exer-2060ca`<br>Autism and Mental Health — Curtin University `edx-curtin-university-autism-and-mental-health` |

### Layer 3 — Clinical skills

Examine, communicate, and do it at a distance.

| Step | Courses |
|---|---|
| **Clinical communication** | Analyze Healthcare Data: Boost Patient Outcomes — Coursera `coursera-MGIkittQEfCd-xKyx35L5Q`<br>Designing for Sustainment: Keeping Improvement Work on Track (Patient Safety IV) — Johns Hopkins University `coursera-BJPOZ3xREeeBZAoxA8giLg` |
| **Telehealth** | Telehealth Clinical Essentials — Duke University `coursera-LfQtSTS0EfCxwxJQM9bC_Q` |
| **Procedures and monitoring** | Clinical Trials Analysis, Monitoring, and Presentation — Johns Hopkins University `course-johns-hopkins-university-a5e40d` |

### Layer 4 — Ethics, law and evidence

The hard decisions, and the evidence behind them.

| Step | Courses |
|---|---|
| **Medical ethics** | Dilemmas in Bio-Medical Ethics: Playing God or Doing Good? — Massachusetts Institute of Technology `course-massachusetts-institute--83b076`<br>Ethics in Digital Health — University of Bristol `futurelearn-university-of-bristol-ethics-in-digital-health` |
| **Law and policy** | Making Decisions in Medicine: Ethics, Law & AI — American Medical Association `coursera-7RYLgMJGEfGn6gr_-y5lYw` |
| **Evidence-based practice** | Foundations of Health Equity Research — Johns Hopkins University `coursera-fSYSDnzBEem9KBLXx7HZ1A`<br>Clinical Research in Healthcare — EDUCBA `course-educba-66e889` |

### Layer 5 — Careers and systems

Where a clinical career goes.

| Step | Courses |
|---|---|
| **Careers in care** | Career Options for Biomedical Research — Massachusetts Institute of Technology `course-massachusetts-institute--22d09c` |
| **Health systems** | Health Systems Management, MHA — George Mason University `course-george-mason-university-8167cd`<br>Business Process Management in Healthcare Organizations — Rutgers the State University of New Jersey `course-rutgers-the-state-univer-0a2e9c` |
| **Leadership and quality** | Communication and Leadership during a Public Health Crisis — State University of New York `course-state-university-of-new--2377f5`<br>Occupational Health & Safety — International Centre of Technology `course-international-centre-of--5cc3b3` |

## 27. Entrepreneurship

_Find a problem worth solving, test it cheaply, build the thing that answers it._

### Layer 1 — What entrepreneurship is

Opportunity, risk and the shape of a startup.

| Step | Courses |
|---|---|
| **Entrepreneurial thinking** | Basics of entrepreneurship: thinking and doing — ESSEC Business School `course-essec-business-school-becabc` |
| **Innovation** | Innovation Essentials for Business Leaders — University of Oxford `edx-university-of-oxford-innovation-essentials-for-business-leaders` |
| **Founders and teams** | Group Behavior and Team Management Essentials — EDUCBA `coursera-1ohJmTfaEfGjvAr_-4D8fQ` |

### Layer 2 — Find and test an idea

Kill the idea cheaply if it deserves it.

| Step | Courses |
|---|---|
| **Market research** | Entrepreneurship 101 - Getting To Market 1 — RWTH Aachen University `edx-rwth-aachen-university-entrepreneurship-101-getting-to-market-1` |
| **Competitive analysis** | Startups Market Study & Competitive Analysis — Creo Incubator `coursera-ULWwYQj1EfGRuRI3dERAEQ` |
| **Validation** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 3 — Money

Pricing, unit economics and fundraising.

| Step | Courses |
|---|---|
| **Financial planning** | Entrepreneurship: Financial Literacy & Fundraising Readiness — Creo Incubator `coursera-TXJVPMFIEfC1WQr_xSkxtQ` |
| **Fundraising** | Entrepreneurship 101 - Venture Capital 1 — RWTH Aachen University `edx-rwth-aachen-university-entrepreneurship-101-venture-capital-1` |
| **Pricing and revenue** | Business Model Implementation — Delft University of Technology `edx-delft-university-of-technology-business-model-implementation` |

### Layer 4 — Build and sell

A first version in front of a first paying customer.

| Step | Courses |
|---|---|
| **Build the product** | Digital Business Models — Lund University `course-lund-university-e4e6d0` |
| **Marketing and sales** | Entrepreneurial Marketing — Massachusetts Institute of Technology `course-massachusetts-institute--bfff02` |
| **Operations** | Understanding the Healthcare Innovation Process I — University of Illinois Urbana-Champaign `coursera-GmLOTktZEe-SdxJ_Axw1wQ` |

### Layer 5 — Scale and lead

Hiring, negotiating and the strategy once it works.

| Step | Courses |
|---|---|
| **Scaling** | Entrepreneurship: Scaling & GTM Growth Strategy — Creo Incubator `coursera-OvBreddSEfC7SA6E09_QqQ` |
| **Leadership** | Innovation and Creativity Management — RWTH Aachen University `edx-rwth-aachen-university-innovation-and-creativity-management` |
| **Negotiation** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 28. Agriculture and Food Systems

_Soil, crops and livestock, then the economics of feeding people._

### Layer 1 — Soil, plants and climate

What a crop needs and what the soil supplies.

| Step | Courses |
|---|---|
| **Soil science** | Soil Behavior — Massachusetts Institute of Technology `course-massachusetts-institute--8fb1d5` |
| **Plant and crop science** | Plant Design & Economics — Coursera `coursera-bKMhQGQxEe-e0g4kKcdYJQ` |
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
| **Agroforestry** | Agroforestry and Environment — Gazipur Agricultural University `course-gazipur-agricultural-uni-c93cf2` |
| **Food systems** | Black Agricultural Solutions to Food Apartheid: A Teach-Out — Johns Hopkins University `course-johns-hopkins-university-530ad7` |

### Layer 4 — Economics and policy

Costs, prices and the rules.

| Step | Courses |
|---|---|
| **Farm economics** | Agriculture, Economics and Nature — University of Western Australia `course-university-of-western-au-753b63` |
| **Markets and trade** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Policy and extension** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 5 — Work in the field

Research, extension and the job.

| Step | Courses |
|---|---|
| **Research and trials** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Extension and community** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Enterprise and careers** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 29. English and Communication

_English for study, for work, and for the room you have to speak in._

### Layer 1 — Everyday English

The English of ordinary situations.

| Step | Courses |
|---|---|
| **First English** | Beginner English: About You — Voxy `course-voxy-6995d1`<br>Basic English Skills : Visit California — University of California, Davis `coursera-_igbToEHEe-uIwr_5K4XQQ` |
| **Introductions and small talk** | English for Introducing Yourself — Arizona State University `coursera-Mq-iIcu3EfC34A5Dkwi7LQ`<br>Advanced Workshop in Writing for Social Sciences and Architecture (ELS) — Massachusetts Institute of Technology `course-massachusetts-institute--261a35` |
| **Getting around** | Beginner English: Places and Getting Around — Voxy `coursera-6IJQDdfIEe-jmAr_5feSQQ`<br>Basic English Skills: Travel — University of California, Davis `course-university-of-california-babe39` |

### Layer 2 — English for work

The language of a meeting and a clear message.

| Step | Courses |
|---|---|
| **Business English** | Business English: Basics — Hong Kong University of Science and Technology `course-hong-kong-university-of--867811`<br>Business English: Capstone Project — University of Washington `course-university-of-washington-7a5663` |
| **Remote and global teams** | English for Global Teams: Remote and Hybrid Teams — Voxy `coursera-GHB_ULA_EfGUCQ73RgdyRw` |
| **Writing at work** | Expository Writing for Bilingual Students — Massachusetts Institute of Technology `course-massachusetts-institute--862816`<br>Better Business Writing in English — Georgia Institute of Technology `course-georgia-institute-of-tec-cbf8cb` |

### Layer 3 — English for study

Academic reading, writing and register.

| Step | Courses |
|---|---|
| **Academic writing** | Graduate Technical Writing Workshop — Massachusetts Institute of Technology `course-massachusetts-institute--0c7d2f`<br>Writing a Personal Essay — Wesleyan University `coursera-oOoBbJmUEeigcQ6ACV18LA` |
| **Academic discussion** | English for Effective Business Speaking — Hong Kong University of Science and Technology `course-hong-kong-university-of--39f4b2`<br>Basic English Speaking and Grammar – Universidad Nacional del Callao — National University of Callao `course-national-university-of-c-b23ea3` |
| **Reading for study** | Major English Novels: Reading Romantic Fiction — Massachusetts Institute of Technology `course-massachusetts-institute--a133c3`<br>Writing and Reading Poems — Massachusetts Institute of Technology `course-massachusetts-institute--2fdaab` |

### Layer 4 — Speaking and listening

Pronunciation, listening and holding the floor.

| Step | Courses |
|---|---|
| **Pronunciation** | Consonants of American English Pronunciation — University of California, Irvine `course-university-of-california-b951be`<br>English Pronunciation in a Global World — Vrije Universiteit Amsterdam `futurelearn-vrije-universiteit-amsterdam-english-pronunciation` |
| **Grammar** | Grammar of a Less Familiar Language — Massachusetts Institute of Technology `course-massachusetts-institute--e23bae`<br>Teaching Tips for Tricky English Grammar — University of California, Irvine `coursera-3Rm7wSxHEeanqw4SNWFJ8Q` |
| **Listening** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 5 — Prove the level

The exams that make it official.

| Step | Courses |
|---|---|
| **TOEFL** | TOEFL Test-Taking Strategies — University of California, Irvine `coursera-ZvZKylHwEeuV3xJQIImqCQ`<br>Private Tutoring (Language) \| IELTS, Arabic & TOEFL Training — University of Wollongong in Dubai `course-university-of-wollongong-98e976` |
| **Test strategies** | EmSAT English Preparation - Level 1 — United Arab Emirates University `edx-united-arab-emirates-university-emsat-english-preparation-level-1`<br>English and Academic Preparation - Grad Track — Rice University `course-rice-university-7380b5` |
| **IELTS** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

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
| **Agroforestry and biodiversity** | Agroforestry and Environment — Gazipur Agricultural University `course-gazipur-agricultural-uni-c93cf2` |
| **Integrated systems** | Accounting Systems and Auditing – University of Environment and Sustainable Development — University of Environment and Sustainable Development `course-university-of-environmen-86d179` |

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
| **Monitoring and data** | Data Storytelling Studio: Climate Change — Massachusetts Institute of Technology `course-massachusetts-institute--702d53` |
| **Farm planning** | Agroforestry III: Principles of Plant and Soil Management — University of Florida `course-university-of-florida-ba68b7` |
| **Life-cycle and footprint** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 5 — Work in the field

Research, extension and the job.

| Step | Courses |
|---|---|
| **Extension and training** | Act on Climate: Steps to Individual, Community, and Political Action — University of Michigan `course-university-of-michigan-ca31ab` |
| **Enterprise** | Climate Change in Business Foundations: Net-Zero Transition — University of Oxford `edx-university-of-oxford-climate-change-in-business-foundations-net-zero-transition` |
| **Research and trials** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 31. Civil Engineering

_Structures and materials: the engineering behind what people stand on._

### Layer 1 — Mechanics and materials

What a structure has to survive.

| Step | Courses |
|---|---|
| **Statics and mechanics** | Mechanics and Design of Concrete Structures — Massachusetts Institute of Technology `course-massachusetts-institute--9a27e4` |
| **Materials** | Regenerative Materials and Construction — ETH Zurich `edx-eth-zurich-regenerative-materials` |
| **Mathematics and physics** | Basic Engineering Mathematics — Birla Institute of Technology & Science, Pilani `course-birla-institute-of-techn-c5b5f3` |

### Layer 2 — Structures

Design a structure that stands.

| Step | Courses |
|---|---|
| **Structural design** | Basic Structural Design — Massachusetts Institute of Technology `course-massachusetts-institute--a89bd2` |
| **Loads and analysis** | Advanced Portfolio Construction and Analysis with Python — EDHEC Business School `course-edhec-business-school-b759da` |
| **Earthquake and wind** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 3 — Construction

The process that puts it up.

| Step | Courses |
|---|---|
| **Construction management** | Construction Management Field Operations and Admin Tools — University of Maryland, College Park `course-university-of-maryland-c-915149` |
| **Methods and equipment** | Construction Equipment Maintenance & Safety — L&T EduTech `course-l-t-edutech-a6e58d` |
| **Cost and contracts** | Construction Cost Estimating and Cost Control — Columbia University `course-columbia-university-b114af` |

### Layer 4 — Infrastructure (pick one)

Water, transport and the ground under it.

| Step | Courses |
|---|---|
| **Water and wastewater** | Water and Wastewater Treatment Engineering — Massachusetts Institute of Technology `course-massachusetts-institute--c03a72` |
| **Transport** | Transport Phenomena in Materials Engineering — Massachusetts Institute of Technology `course-massachusetts-institute--91f477` |
| **Geotechnical** | Advanced Geotechnical Engineering — Massachusetts Institute of Technology `course-massachusetts-institute--1c033b` |

### Layer 5 — Practise civil engineering

A project with safety, cost and the environment around it.

| Step | Courses |
|---|---|
| **Design project** | Construction Project Management — Columbia University `course-columbia-university-094c8c` |
| **Safety and standards** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Sustainability** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## Where the catalogue has nothing

46 steps across 20 families have no honest course in the catalogue.
The ladder says so instead of filling the step with a course that is not about it.

| Family | Layer | Step |
|---|---|---|
| data-ai | 1. Python and the maths | Probability |
| cloud-devops | 1. Systems and networks | Scripting |
| mobile | 3. Data on the phone | Sync and offline |
| mobile | 5. Release | Analytics and crash reports |
| design | 3. Research | Personas and journeys |
| design | 4. Interface | Layout and typography |
| design | 5. Show the work | Handoff to engineers |
| design | 5. Show the work | Case studies |
| design-practice | 2. Visual craft | Drawing and composition |
| design-practice | 2. Visual craft | Typography and colour |
| fintech | 1. Finance foundations | Economics |
| fintech | 2. Markets and instruments | Derivatives and risk |
| fintech | 5. Risk, fraud and regulation | Regulation and compliance |
| science | 2. Mathematics | Statistics |
| engineering | 2. Design and drawing | CAD and modelling |
| global-languages | 2. Structure | Vocabulary |
| global-languages | 5. Culture and proof | Translation and interpreting |
| digital-marketing | 3. Search and ads | Conversion |
| digital-marketing | 4. Email and automation | Automation and CRM |
| education | 4. Research and evidence | Evaluation |
| education | 5. Schools and systems | Leadership and administration |
| networking | 4. Network security | Firewalls and segmentation |
| mechanical-engineering | 4. Model it | Simulation and FEA |
| public-health | 2. Measure it | Biostatistics |
| public-health | 2. Measure it | Surveillance |
| electrical-engineering | 3. Power and energy | Batteries and EVs |
| electrical-engineering | 4. Embedded hardware | Hardware description |
| electrical-engineering | 5. Build and measure | Standards and safety |
| entrepreneurship | 2. Find and test an idea | Validation |
| entrepreneurship | 5. Scale and lead | Negotiation |
| agriculture | 1. Soil, plants and climate | Climate and water |
| agriculture | 2. Farming practice | Livestock |
| agriculture | 2. Farming practice | Pest and disease |
| agriculture | 4. Economics and policy | Markets and trade |
| agriculture | 4. Economics and policy | Policy and extension |
| agriculture | 5. Work in the field | Research and trials |
| agriculture | 5. Work in the field | Extension and community |
| agriculture | 5. Work in the field | Enterprise and careers |
| english-communication | 4. Speaking and listening | Listening |
| english-communication | 5. Prove the level | IELTS |
| sustainable-agriculture | 3. Climate and policy | Certification and standards |
| sustainable-agriculture | 4. Measure and improve | Life-cycle and footprint |
| sustainable-agriculture | 5. Work in the field | Research and trials |
| civil-engineering | 2. Structures | Earthquake and wind |
| civil-engineering | 5. Practise civil engineering | Safety and standards |
| civil-engineering | 5. Practise civil engineering | Sustainability |

## Regenerating

```
node scripts/ci/roadmap-tree-doc.js          # rewrite this page from the ladders
node scripts/ci/roadmap-tree-doc.js --check  # fail if it is out of date
node scripts/ci/verify-track-ladders.js      # every step is a real catalogue course
```
