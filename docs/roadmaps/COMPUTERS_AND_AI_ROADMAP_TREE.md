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

31 families · 155 layers · 389 steps · 565 courses

| # | Family | Layers | Steps | Courses | Where a step has no course |
|---|---|---|---|---|---|
| 1 | General Studies | 5 | 15 | 27 | — |
| 2 | Business and Management | 5 | 15 | 30 | — |
| 3 | Software Engineering | 5 | 15 | 26 | — |
| 4 | Health and Healthcare | 5 | 15 | 28 | — |
| 5 | Data Science | 5 | 15 | 28 | — |
| 6 | Data Science and AI | 5 | 14 | 25 | 1 named below |
| 7 | DevOps and Cloud | 5 | 14 | 27 | 1 named below |
| 8 | Cybersecurity | 5 | 15 | 29 | — |
| 9 | Web Development | 5 | 14 | 14 | 1 named below |
| 10 | Mobile Development | 5 | 8 | 8 | 7 named below |
| 11 | UI/UX and Product Design | 5 | 11 | 14 | 4 named below |
| 12 | Design, Art and Creative Practice | 5 | 14 | 25 | 1 named below |
| 13 | Fintech and Finance | 5 | 12 | 20 | 3 named below |
| 14 | Science | 5 | 14 | 26 | 1 named below |
| 15 | Engineering | 5 | 14 | 24 | 1 named below |
| 16 | Languages and Culture | 5 | 13 | 20 | 2 named below |
| 17 | Humanities | 5 | 15 | 26 | — |
| 18 | Digital Marketing | 5 | 13 | 25 | 2 named below |
| 19 | Web Development | 5 | 15 | 15 | — |
| 20 | Education and Teaching | 5 | 13 | 13 | 2 named below |
| 21 | Law and Regulation | 5 | 15 | 15 | — |
| 22 | Networking | 5 | 14 | 14 | 1 named below |
| 23 | Mechanical Engineering | 5 | 12 | 12 | 3 named below |
| 24 | Public Health | 5 | 11 | 11 | 4 named below |
| 25 | Electrical Engineering | 5 | 10 | 10 | 5 named below |
| 26 | Medicine and Clinical Care | 5 | 11 | 11 | 4 named below |
| 27 | Entrepreneurship | 5 | 9 | 9 | 6 named below |
| 28 | Agriculture and Food Systems | 5 | 6 | 6 | 9 named below |
| 29 | English and Communication | 5 | 12 | 12 | 3 named below |
| 30 | Sustainable Agriculture | 5 | 7 | 7 | 8 named below |
| 31 | Civil Engineering | 5 | 8 | 8 | 7 named below |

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
| **Python** | Python Programming Essentials — Rice University `coursera-7zlrfeNdEeafIArLeQBXwg`<br>Amazon Q Developer Beginner Training for Python — Simplilearn `coursera-sSkP75SHEfGPmxKUvFioHQ` |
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
| **Testing** | Web and Mobile Testing with Selenium — University of Minnesota `coursera-kDy16R-8Eee1gxLK2jyL4g`<br>AWS Dev - Testing and Error Handling — Amazon Web Services `coursera-nRUTr8vWEfGhGBL_9a0e8Q` |
| **CI/CD and DevOps** | Intermediate Python Skills for DevOps — Packt `coursera-yRgkKig7EfG0bhLkVBdVFw` |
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
| **Epidemiology** | Genetic Epidemiology Foundations — University of Colorado System `coursera--vwROeU9EemxcA6MYUxOhg`<br>Clinical Epidemiology — Utrecht University `course-utrecht-university-bc6e79` |
| **Health policy** | Comparative Health Systems — University of Pennsylvania `course-university-of-pennsylvan-3137a2`<br>Health Systems Management, MHA — George Mason University `course-george-mason-university-8167cd` |

### Layer 3 — The clinic

What happens in front of a patient.

| Step | Courses |
|---|---|
| **Clinical assessment** | A Clinical Approach to the Human Brain — Massachusetts Institute of Technology `course-massachusetts-institute--c819bc`<br>Aromatherapy: Clinical Use of Essential Oils — University of Minnesota `course-university-of-minnesota-bc377e` |
| **Conditions and treatment** | Addiction Treatment: Clinical Skills for Healthcare Providers — Yale University `course-yale-university-f1adb2`<br>Prehospital care of acute stroke and patient selection for endovascular treatment using the RACE scale — Universitat de Barcelona `course-universitat-de-barcelona-94b1c9` |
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
| **Health data** | Culminating Project in Health Informatics — Johns Hopkins University `course-johns-hopkins-university-e6889c`<br>HI-FIVE: Health Informatics For Innovation, Value & Enrichment (Clinical Perspective) — Columbia University `coursera-hEMZ5zJuEeaGtRI0HQleow` |
| **Research and evidence** | Career Options for Biomedical Research — Massachusetts Institute of Technology `course-massachusetts-institute--22d09c`<br>Clinical Research in Healthcare — EDUCBA `course-educba-66e889` |
| **Management and careers** | Analytics in Healthcare Management and Administration — Northeastern University `course-northeastern-university-f71f8e`<br>Fundamentals of Leadership, with Goldman Sachs 10,000 Women — Goldman Sachs `course-goldman-sachs-c8bb41` |

## 5. Data Science

_From a spreadsheet to a model: statistics, the tools, and what the numbers can say._

### Layer 1 — What data work is

The shape of the job and the vocabulary.

| Step | Courses |
|---|---|
| **Data literacy** | Introduction to Computational Thinking and Data Science — Massachusetts Institute of Technology `course-massachusetts-institute--95d0bf`<br>Introduction to Clinical Data Science — University of Colorado System `coursera-isEnBWBZEei8GhK6J8TCMg` |
| **The analyst role** | Apply SPSS Fundamentals for Data Analysis — EDUCBA `course-educba-c39d9c`<br>Data Analysis Tools — Wesleyan University `coursera-ENhHCTboEeW8ZAoCexam_w` |
| **Statistics first** | Probability Foundations for Data Science and AI — University of Colorado Boulder `coursera-MqfA4jinEeqEYQpOQt3ikw`<br>What are the Chances? Probability and Uncertainty in Statistics — Johns Hopkins University `course-johns-hopkins-university-d20ef6` |

### Layer 2 — The tools

The software the work happens in.

| Step | Courses |
|---|---|
| **Python for data** | Hello, Python! — Google `coursera-F5VHan3vEfCzbgr_1h6UfQ`<br>Python Foundations for Data Handling — Packt `coursera-0DlvTZMQEfCghgr__zRXCw` |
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
| **Modelling and regression** | Generalized Linear Models and Nonparametric Regression — University of Colorado Boulder `coursera-XwJR7jioEeqP1g6x55It5w`<br>Regression Models — Johns Hopkins University `coursera-a_xPWXNVEeWxvQr3acyajw` |
| **AI in the toolkit** | Data Analytics with Skills.AI: Create Data Visualizations — Coursera `coursera-XTo8QBI8Ee-zqA6_zzhdJQ` |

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
| **Networks** | Cybersecurity and Network Defense Fundamentals — Edureka `coursera-l2hqSgZXEfGexwr_-CK22w`<br>CISSP Domain 4: Communication and Network Security — InfoSec Institute `course-infosec-institute-ec0386` |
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
| **Network defence** | Security Engineering Foundations and Zero Trust Architecture — IBM `coursera-LxC-FprPEfGsyxI8D3l4MQ`<br>Advanced Network Security and Analysis — Johns Hopkins University `coursera-hC-h2GzWEe-6xRKldbKQ1w` |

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
| **HTML** | Build a Responsive Website with HTML and CSS — Scrimba `course-scrimba-45067a` |
| **CSS** | Styling & JavaScript Essentials — Packt `coursera-7z15N6BLEfCIRwr_4Lk1ww` |
| **Accessibility and the browser** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 2 — JavaScript

The language that makes the page do something.

| Step | Courses |
|---|---|
| **Language basics** | CS50 Web Programming with Python and JavaScript — Harvard University `course-web-01` |
| **The DOM and events** | Animation with JavaScript and jQuery — University of California, Davis `course-university-of-california-5e90b8` |
| **Async and APIs** | API Basics 1: Build a Bot (Fetch, JSON & Async JavaScript) — Scrimba `course-scrimba-c59844` |

### Layer 3 — A framework (pick one)

Components and state: pick one and go deep.

| Step | Courses |
|---|---|
| **React** | Capstone (React App) — Meta `course-meta-75c907` |
| **Vue or Angular** | Angular 17 Overview & Basics — LearnQuest `course-learnquest-a359cb` |
| **TypeScript** | Create a TypeScript 7 app — Pragmatic AI Labs `coursera-6F7jstnKEfG7gxL__EX9LQ` |

### Layer 4 — The server

Routes, data and the back end behind the page.

| Step | Courses |
|---|---|
| **Node and Express** | Building RESTful APIs Using Node.js and Express — NIIT `course-niit-2fdd5f` |
| **Databases** | Database Design and Basic SQL in PostgreSQL — University of Michigan `coursera-NGt9qDv4EeuwehK5Ir7QEw` |
| **APIs and auth** | API Security with the Apigee API Platform — Google Cloud `coursera-baumlTm8Eeeahg4SvlLy9A` |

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
| **Programming basics** | C Programming: Getting Started - 1 — Dartmouth College `course-dartmouth-college-cabde5` |
| **Swift or Kotlin** | SwiftUI Covid19 Statistics Tracker with REST API & Swift 5 — Packt `coursera-rwpF95OoEfC0whK_moloMQ` |
| **Dart and Flutter** | Apply Flutter Fundamentals to Build Interactive Apps — EDUCBA `course-educba-b52b01` |

### Layer 2 — Build a screen (pick one)

Layout, navigation and state on a phone.

| Step | Courses |
|---|---|
| **SwiftUI and iOS** | Create the User Interface with SwiftUI — Meta `course-meta-f44500` |
| **Cross-platform UI** | Getting Started with Flutter & Dart — Packt `coursera-JGtfBv-zEe-glg6vww23RQ` |
| **Android and Compose** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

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
| **Accessibility** | An Introduction to Accessibility and Inclusive Design — University of Illinois Urbana-Champaign `course-university-of-illinois-u-6f8534` |
| **Performance** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 5 — Release

The store submission nobody warns you about.

| Step | Courses |
|---|---|
| **Publishing** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Analytics and crash reports** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **A shipped app** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 11. UI/UX and Product Design

_Research, then interface, then a portfolio that shows the thinking._

### Layer 1 — Design foundations

What makes an interface usable, and the words to say why.

| Step | Courses |
|---|---|
| **Design principles** | Introduction to UX/UI Design — IBM `coursera-0zE83QZoEfC6EhJcncb--Q` |
| **User experience** | Introduction to User Experience Principles and Processes — University of Michigan `coursera-fZGtX7LUEeilNhJ2KR9bNg`<br>User Experience: Research & Prototyping — University of California San Diego `coursera-Z3yHdBVBEeWvmQrN_lODCw` |
| **Interaction design** | Designing User Interfaces and User Interactions — Indian Institute of Technology Guwahati `coursera-TaptSY1BEe-hwhKvcVmSJQ` |

### Layer 2 — The tools (pick one)

The software the work happens in.

| Step | Courses |
|---|---|
| **Figma** | Design Beyond Limits with Figma — Packt `coursera-INoaClOLEfGFig4KZvIMaw` |
| **Adobe Creative Cloud** | Design Foundations in Adobe Illustrator — Adobe `coursera-egryB3g2EfCldAr_72fAeQ`<br>Advanced Guide to Adobe InDesign CC: Tables & Effects — Skillshare `coursera-hzlA6mf1EfCg9wr_w-3how` |
| **Canva and quick tools** | Canva Design Essentials Pt. 1: Core Tools & Layouts — Skillshare `coursera-yxHeR0VjEfC6-g6hfV5HWQ`<br>Create attractive infographics with Creately — Coursera `coursera-9bfk_YrrEey6SRK0kB7ieQ` |

### Layer 3 — Research

Talk to users and let the evidence change the design.

| Step | Courses |
|---|---|
| **User research** | UX: Research Process — Packt `coursera-9PWgEbaIEe-JHhL4HU-TUQ` |
| **Usability testing** | Test, Learn, Evolve: Usability Testing in Figma — Coursera `coursera-Yqrg5Dv0EfCJQw7oo_4uLw` |
| **Personas and journeys** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 4 — Interface

Layouts, type, colour and the system a product is built from.

| Step | Courses |
|---|---|
| **Colour and brand** | Advanced Branding in Canva — Coursera `coursera-XWFjzIpsEfCBmxLFtIxrsQ` |
| **Design systems** | Design Systems and Responsive UI in Figma — Packt `coursera-GplANICGEfGvAhIAxKgnuw` |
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
| **Design thinking** | UX: Visual Design Process — Packt `coursera-iu3upbaBEe-JHhL4HU-TUQ`<br>Design Thinking Course — Stanford Online `course-stanford-online-f3e81a` |
| **Creative practice** | Architectural Design Workshop: Collage - Method and Form — Massachusetts Institute of Technology `course-massachusetts-institute--5259c2`<br>Architecture Design, Level II: Cuba Studio — Massachusetts Institute of Technology `course-massachusetts-institute--ade67d` |
| **Research for design** | Child-Centred Design Research Methods — Design School Kolding `course-design-school-kolding-6d4f39`<br>Introduction to Design Inquiry — Massachusetts Institute of Technology `course-massachusetts-institute--356c86` |

### Layer 2 — Visual craft

Colour, type and composition.

| Step | Courses |
|---|---|
| **Drawing and composition** | The Art of Filmmaking: Composition and Moving Image — California Institute of the Arts `course-california-institute-of--eaf4de` |
| **Image and illustration** | Adobe Photoshop Foundations — Adobe `course-adobe-a6132b`<br>Adobe Illustrator Basics for Beginners — Skillshare `course-skillshare-a3bed5` |
| **Typography and colour** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 3 — Make in a medium (pick one)

Pick a medium and finish something in it.

| Step | Courses |
|---|---|
| **3D and Blender** | 3D Design in Blender: Learn, Create & Build — EDUCBA `course-educba-30e355`<br>3D Interaction Design in Virtual Reality — University of London `course-university-of-london-616c5c` |
| **Games and interactive** | Introduction to Game Design Methods — Massachusetts Institute of Technology `course-massachusetts-institute--fc5b32`<br>Game Design for Beginners: Create Your First Game — Communication University of China `futurelearn-communication-university-of-china-game-design-for-beginners-create-your-first-game` |
| **Video and motion** | Learn Motion Graphics and VFX — EDUCBA `coursera-QR_fci2ZEfGupBJtSfxncQ`<br>Motion Based Design — Massachusetts Institute of Technology `course-massachusetts-institute--af3044` |

### Layer 4 — Design at scale

A room, a building, a city.

| Step | Courses |
|---|---|
| **Architecture** | Architectural Design: Intentions — Massachusetts Institute of Technology `course-massachusetts-institute--302ddd`<br>Modern Building Design — University of Bath `futurelearn-university-of-bath-modern-building-design` |
| **Urban and landscape** | Urban Design — Massachusetts Institute of Technology `course-massachusetts-institute--a294a7`<br>Urban Ecology Design — Delft University of Technology `edx-delft-university-of-technology-urban-ecology-design` |
| **Interiors and exhibition** | Blueprint to Brilliance Through Interior Design — Coursera `course-coursera-8b3ac3`<br>3ds Max Interior Design: Model & Create Spaces — EDUCBA `course-educba-750916` |

### Layer 5 — A body of work

One finished project, documented.

| Step | Courses |
|---|---|
| **Project studio** | Urban Design Studio: Providence — Massachusetts Institute of Technology `course-massachusetts-institute--4262d9`<br>Civic Media Codesign Studio — Massachusetts Institute of Technology `course-massachusetts-institute--828865` |
| **Documentation** | Document Design — Adobe `course-adobe-ee2a41` |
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
| **Engineering mechanics** | Engineering Mechanics II — Massachusetts Institute of Technology `course-massachusetts-institute--4152ca`<br>Developments of structural dynamics — ISAE-SUPAERO `course-isae-supaero-d111dc` |
| **Materials** | Regenerative Materials and Construction — ETH Zurich `edx-eth-zurich-regenerative-materials`<br>Civil Engineering Materials Laboratory — Massachusetts Institute of Technology `course-massachusetts-institute--224b02` |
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
| **Control** | Construction Cost Estimating and Cost Control — Columbia University `course-columbia-university-b114af`<br>Control of Manufacturing Processes (SMA 6303) — Massachusetts Institute of Technology `course-massachusetts-institute--f73d13` |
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
| **Another language** | Introduction to Spanish Culture — Massachusetts Institute of Technology `course-massachusetts-institute--3b7b9a`<br>Korean 101: Essential Expressions — Sungkyunkwan University `coursera-Z5e18_sXEe-m2BKpUCEabw` |
| **Pronunciation** | Consonants of American English Pronunciation — University of California, Irvine `course-university-of-california-b951be`<br>English Pronunciation in a Global World — Vrije Universiteit Amsterdam `futurelearn-vrije-universiteit-amsterdam-english-pronunciation` |

### Layer 2 — Structure

How the language is built.

| Step | Courses |
|---|---|
| **Grammar** | Grammar of a Less Familiar Language — Massachusetts Institute of Technology `course-massachusetts-institute--e23bae`<br>Advanced Grammar & Punctuation Project — University of California, Irvine `course-university-of-california-21e941` |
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
| **Comparative literature** | Comparative Literatures and Cultures: An Interdisciplinary Introduction — University of Bristol `futurelearn-university-of-bristol-comparative-literatures-and-cultures-an-interdisciplinary-introduction` |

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
| **Society and anthropology** | American Politics, Society, and History — O.P. Jindal Global University `course-o-p-jindal-global-univer-e2763d`<br>Foundations of World Culture II: World Literatures and Texts — Massachusetts Institute of Technology `course-massachusetts-institute--3c425c` |

### Layer 5 — Write it up

The essay, the argument and the citation.

| Step | Courses |
|---|---|
| **Academic writing** | Writing a Personal Essay — Wesleyan University `coursera-oOoBbJmUEeigcQ6ACV18LA`<br>Creative Writing: The Craft of Character — Wesleyan University `coursera-9a6pC3gcEeWxvQr3acyajw` |
| **Research methods** | Theory and Method in the Study of Architecture and Art — Massachusetts Institute of Technology `course-massachusetts-institute--0be1d5` |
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
| **HTML** | Build a Responsive Website with HTML and CSS — Scrimba `course-scrimba-45067a` |
| **CSS** | Styling & JavaScript Essentials — Packt `coursera-7z15N6BLEfCIRwr_4Lk1ww` |
| **Web design** | Web Design for Everybody Capstone — University of Michigan `coursera-zN_XyjlAEeWCYBKNeFwojw` |

### Layer 2 — The browser

JavaScript and a framework on top of it.

| Step | Courses |
|---|---|
| **JavaScript** | Animation with JavaScript and jQuery — University of California, Davis `course-university-of-california-5e90b8` |
| **React** | Capstone (React App) — Meta `course-meta-75c907` |
| **Other frameworks** | Angular Fundamentals: Building Responsive Web Apps with Ease — EDUCBA `course-educba-90b1e0` |

### Layer 3 — The server (pick one)

A back end, an API and a database.

| Step | Courses |
|---|---|
| **Node and Express** | Building RESTful APIs Using Node.js and Express — NIIT `course-niit-2fdd5f` |
| **Python or PHP** | Building Web Applications in Django — University of Michigan `coursera-FVFq7YWVEeqzpxI5q0qHcw` |
| **Databases and APIs** | Building Services with ASP.NET Web API — Board Infinity `course-board-infinity-759e10` |

### Layer 4 — Build and operate

A deployed application with the URL to prove it.

| Step | Courses |
|---|---|
| **Full stack projects** | .Net Full Stack Foundation — Board Infinity `course-board-infinity-59a3ab` |
| **Deployment** | Build & Deploy a Tomcat Website: Design, Develop, Deliver — EDUCBA `coursera-sAAqXtP-EfCUKQr_3GN6mQ` |
| **Testing** | Assert - Testing and Modular Front-End — Frontend Masters `course-frontend-masters-647e1d` |

### Layer 5 — Specialise

Where the web goes next.

| Step | Courses |
|---|---|
| **Performance and accessibility** | Node.js Backend Security, Performance and Optimization — LearnKartS `coursera-npRD5iRLEfGtfQr_9HnB9w` |
| **Security** | API Security with the Apigee API Platform — Google Cloud `coursera-baumlTm8Eeeahg4SvlLy9A` |
| **E-commerce and CMS** | React Native - Complete Guide + E-Commerce + Interview Q&A — Packt `coursera-KzHeEyKxEfGNHxIVhECE1Q` |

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
| **TCP/IP** | TCP/IP and Advanced Topics — University of Colorado System `coursera-KfuykmTsEeeqbxLIz9M6nA` |
| **Network communication** | Getting Started with Cisco Packet Tracer and Network Design — Packt `coursera-hKpaOieLEfG0bhLkVBdVFw` |

### Layer 2 — Switching and routing (pick one)

How a packet gets from here to there.

| Step | Courses |
|---|---|
| **Switching** | CCNA: Networking Basics, Switching, Addressing, and Routing — Logical Operations `course-logical-operations-61042b` |
| **Routing** | Ethernet Switching and Routing — Packt `coursera-mQQ1vndVEe-cBRK_mZB3Bw` |
| **Cisco and vendor paths** | Basics of Cisco Networking — LearnQuest `course-learnquest-8039d1` |

### Layer 3 — Modern access

Wireless and the edge that is no longer wired.

| Step | Courses |
|---|---|
| **Wireless** | Principles of Wireless Communications — Massachusetts Institute of Technology `course-massachusetts-institute--e7b47c` |
| **Mobile and access networks** | 4G Network Fundamentals — Institut Mines-Télécom `course-institut-mines-t-l-com-daec6c` |
| **SDN and virtualisation** | Software Defined Networking (SDN) Deployment — Curtin University `edx-curtin-university-software-defined-networking-sdn-deployment` |

### Layer 4 — Network security

The attacks that target the network itself.

| Step | Courses |
|---|---|
| **Secure protocols** | 5G Network Architecture and Protocols — LearnQuest `course-learnquest-83ae91` |
| **Monitoring the network** | Lab - Implementing and Controlling Network Traffic on AWS — Amazon Web Services `coursera-YJwcKotkEfGW0g7KKHcCpQ` |
| **Firewalls and segmentation** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 5 — Operate a network

Keep it up without heroics.

| Step | Courses |
|---|---|
| **Troubleshooting** | Core 1: Hardware and Network Troubleshooting — IBM `course-ibm-1809d3` |
| **Automation** | Introduction to ONAP: Complete Network Automation — Linux Foundation `edx-the-linux-foundation-introduction-to-onap-complete-network-automation` |
| **Cloud networking** | Hands-On Labs in Google Cloud for Networking Engineers — Google Cloud `coursera-piiiwg53EeuQDw7azRMhCQ` |

## 23. Mechanical Engineering

_Mechanics and materials, then machines, then a design you can build._

### Layer 1 — Mechanics

The forces a part has to survive.

| Step | Courses |
|---|---|
| **Statics** | Applications in Engineering Mechanics — Georgia Institute of Technology `coursera-Fw4ZgaAIEeSrPCIAC1SWlw` |
| **Dynamics and vibration** | Developments of structural dynamics — ISAE-SUPAERO `course-isae-supaero-d111dc` |
| **Fluids and thermo** | Fundamentals of Fluid-Solid Interactions — École polytechnique `coursera-At1XBOAAEeWoTg63tTECEQ` |

### Layer 2 — Materials and manufacturing

What things are made of and how they are made.

| Step | Courses |
|---|---|
| **Materials** | Materials Used for Additive Manufacturing — University of Miami `coursera-USF7A9RWEfCOyw4T7tU5XQ` |
| **Manufacturing processes** | Aerospace 3D Printing: Additive Manufacturing — Coursera `coursera--m3Rec5yEfCGDQr_wTYZuQ` |
| **Additive and digital manufacturing** | Additive Manufacturing Fundamentals — University of Miami `coursera-y6Aua6heEfC1FA5Nz5DuqQ` |

### Layer 3 — Machines and control

Mechanisms, sensors and the loop that makes them useful.

| Step | Courses |
|---|---|
| **Machine design** | Steam Turbine Thermodynamics, Design and Control Systems — L&T EduTech `coursera-MIj3MziOEfGXARJht8jAvw` |
| **Mechatronics and robotics** | Modern Robotics, Course 1:  Foundations of Robot Motion — Northwestern University `coursera-rAlpSmWgEeenbhIEmtW1dA` |
| **Control and sensors** | Cognitive Sensors for Adaptive Manufacturing — L&T EduTech `coursera-8ktQ65YuEfGImQr_xJjoZw` |

### Layer 4 — Model it

CAD, simulation and the drawing.

| Step | Courses |
|---|---|
| **CAD** | 3D CAD Fundamental — National Taiwan University `course-national-taiwan-universi-cf7e52` |
| **Simulation and FEA** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Design for manufacture** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 5 — Build it

Take a brief to a part you could have made.

| Step | Courses |
|---|---|
| **Testing and measurement** | Introduction to Electronics, Signals, and Measurement — Massachusetts Institute of Technology `course-massachusetts-institute--31a493` |
| **Engineering management** | Construction Project Management — Columbia University `course-columbia-university-094c8c` |
| **Design project** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 24. Public Health

_Populations, not patients: measure, intervene, prove it worked._

### Layer 1 — Foundations

What public health is, and the vocabulary of populations.

| Step | Courses |
|---|---|
| **Public health basics** | Epidemiology: The Basic Science of Public Health — The University of North Carolina at Chapel Hill `coursera-FjD-ZB8oEeScWCIACnuVZQ` |
| **Health systems** | Foundations of Health Equity Research — Johns Hopkins University `coursera-fSYSDnzBEem9KBLXx7HZ1A` |
| **Social determinants** | Achieving Health Equity in Healthcare — University of Michigan `course-university-of-michigan-509361` |

### Layer 2 — Measure it

How much disease there is, and what causes it.

| Step | Courses |
|---|---|
| **Epidemiology** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Biostatistics** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Surveillance** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 3 — Intervene

Design a programme and run it.

| Step | Courses |
|---|---|
| **Programme design** | Program Design & Evaluation for Health Systems Strengthening — Johns Hopkins University `coursera-sdHYAbozEeupsAq4ot0YUQ` |
| **Health promotion** | Training and Learning Programs for Volunteer Community Health Workers — Johns Hopkins University `coursera-A--9GrmqEeW6YA7MjVrgzw` |
| **Evaluation** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 4 — Policy and equity

Who gets care, who pays, and why the difference is structural.

| Step | Courses |
|---|---|
| **Health policy** | Air Pollution – a Global Threat to our Health — University of Copenhagen `coursera-tudrlqdjEeellg6wyPI6Pg` |
| **Equity and access** | Causes of Racial Inequity in Healthcare — University of Michigan `coursera-yIxVgGsUEeufExI7Hdi1lQ` |
| **Global health** | Business Model Innovation: Global Health in Frontier Markets — Massachusetts Institute of Technology `course-massachusetts-institute--cdf2bc` |

### Layer 5 — Practise public health

The evidence a claim rests on, and the job.

| Step | Courses |
|---|---|
| **Evidence and research** | Clinical Research in Healthcare — EDUCBA `course-educba-66e889` |
| **Field and community work** | Assessing and Improving Community Health — University of Michigan `course-university-of-michigan-53bb7f` |
| **Leadership and careers** | Communication and Leadership during a Public Health Crisis — State University of New York `course-state-university-of-new--2377f5` |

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
| **Signals** | Digital Signal Processing 2: Filtering — École polytechnique fédérale de Lausanne `coursera-eizWF0iMEei6JRLwwzivrA` |
| **Control systems** | Introduction to Communication, Control, and Signal Processing — Massachusetts Institute of Technology `course-massachusetts-institute--0242e9` |
| **Filtering and DSP** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 3 — Power and energy

Generation, conversion and storage.

| Step | Courses |
|---|---|
| **Power systems** | Introduction to Power Electronics — University of Colorado Boulder `coursera-IjAlbH3IEeWb-BLhFdaGww` |
| **Renewables** | Direct Solar/Thermal to Electrical Energy Conversion Technologies — Massachusetts Institute of Technology `course-massachusetts-institute--f07d0a` |
| **Batteries and EVs** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 4 — Embedded hardware (pick one)

Microcontrollers and code that runs on metal.

| Step | Courses |
|---|---|
| **Microcontrollers** | Real-Time Embedded Systems Theory and Analysis — University of Colorado Boulder `coursera-APP6hYtvEeizIxKXmUKATg` |
| **Sensors and MEMS** | Biological Engineering II: Instrumentation and Measurement — Massachusetts Institute of Technology `course-massachusetts-institute--2ee5f7` |
| **Hardware description** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 5 — Build and measure

A prototype, and what it actually did.

| Step | Courses |
|---|---|
| **Measurement and lab** | Introduction to Electronics, Signals, and Measurement — Massachusetts Institute of Technology `course-massachusetts-institute--31a493` |
| **Prototype project** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Standards and safety** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 26. Medicine and Clinical Care

_The body, the conditions, and the practice of caring for a patient._

### Layer 1 — The body in front of you

Vital signs, anatomy and the first assessment.

| Step | Courses |
|---|---|
| **Anatomy** | Foundations of Human Anatomy and Physiology — Immersify `course-immersify-72c352` |
| **Vital signs and assessment** | Telehealth: Musculoskeletal Assessment — Duke University `coursera-O-Izw1tlEfCsFw6FoIz2Lw` |
| **Physiology** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 2 — Conditions

The diseases you will meet.

| Step | Courses |
|---|---|
| **Cardiovascular and respiratory** | Cardiovascular Disorders: Medical-Surgical Nursing — Lecturio `coursera-bAkMZK26EfCp7BJN_E2VIQ` |
| **Chronic and metabolic** | Confidently caring for patients with chronic conditions — Universidad Nacional de Colombia `coursera-x17McQVPEfG28A6LLakGFQ` |
| **Mental and neurological** | A Holistic Approach to Mental Health — American Council on Exercise `course-american-council-on-exer-2060ca` |

### Layer 3 — Clinical skills

Examine, communicate, and do it at a distance.

| Step | Courses |
|---|---|
| **Clinical communication** | Analyze Healthcare Data: Boost Patient Outcomes — Coursera `coursera-MGIkittQEfCd-xKyx35L5Q` |
| **Telehealth** | Telehealth Clinical Essentials — Duke University `coursera-LfQtSTS0EfCxwxJQM9bC_Q` |
| **Procedures and monitoring** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 4 — Ethics, law and evidence

The hard decisions, and the evidence behind them.

| Step | Courses |
|---|---|
| **Medical ethics** | Making Decisions in Medicine: Ethics, Law & AI — American Medical Association `coursera-7RYLgMJGEfGn6gr_-y5lYw` |
| **Evidence-based practice** | Evaluating AI in Nursing Practice — Duke University `coursera-AWBBxU2UEfGvig7EzbWvAQ` |
| **Law and policy** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 5 — Careers and systems

Where a clinical career goes.

| Step | Courses |
|---|---|
| **Health systems** | Health Systems Management, MHA — George Mason University `course-george-mason-university-8167cd` |
| **Leadership and quality** | Designing for Sustainment: Keeping Improvement Work on Track (Patient Safety IV) — Johns Hopkins University `coursera-BJPOZ3xREeeBZAoxA8giLg` |
| **Careers in care** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 27. Entrepreneurship

_Find a problem worth solving, test it cheaply, build the thing that answers it._

### Layer 1 — What entrepreneurship is

Opportunity, risk and the shape of a startup.

| Step | Courses |
|---|---|
| **Entrepreneurial thinking** | Entrepreneurship: Ideation and Exploring Fundamentals — Creo Incubator `coursera-IfRWttdNEfCilA75SlTASQ` |
| **Innovation** | Curiosity: A Necessary Ingredient for Successful Innovation — Arizona State University `coursera-XbfbmBCBEe6sig41CHJtYw` |
| **Founders and teams** | Group Behavior and Team Management Essentials — EDUCBA `coursera-1ohJmTfaEfGjvAr_-4D8fQ` |

### Layer 2 — Find and test an idea

Kill the idea cheaply if it deserves it.

| Step | Courses |
|---|---|
| **Market research** | Startups Market Study & Competitive Analysis — Creo Incubator `coursera-ULWwYQj1EfGRuRI3dERAEQ` |
| **Validation** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Competitive analysis** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 3 — Money

Pricing, unit economics and fundraising.

| Step | Courses |
|---|---|
| **Financial planning** | Entrepreneurship: Financial Literacy & Fundraising Readiness — Creo Incubator `coursera-TXJVPMFIEfC1WQr_xSkxtQ` |
| **Fundraising** | Entrepreneurship 101 - Venture Capital 1 — RWTH Aachen University `edx-rwth-aachen-university-entrepreneurship-101-venture-capital-1` |
| **Pricing and revenue** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 4 — Build and sell

A first version in front of a first paying customer.

| Step | Courses |
|---|---|
| **Marketing and sales** | Entrepreneurship: Scaling & GTM Growth Strategy — Creo Incubator `coursera-OvBreddSEfC7SA6E09_QqQ` |
| **Operations** | Understanding the Healthcare Innovation Process I — University of Illinois Urbana-Champaign `coursera-GmLOTktZEe-SdxJ_Axw1wQ` |
| **Build the product** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 5 — Scale and lead

Hiring, negotiating and the strategy once it works.

| Step | Courses |
|---|---|
| **Leadership** | Customer-Focused Entrepreneurship: Culture, Teams & Lock-On — University of Arizona `coursera-_bU8XEJhEfG6dQr_4jYSfQ` |
| **Scaling** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Negotiation** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 28. Agriculture and Food Systems

_Soil, crops and livestock, then the economics of feeding people._

### Layer 1 — Soil, plants and climate

What a crop needs and what the soil supplies.

| Step | Courses |
|---|---|
| **Soil science** | Soil Behavior — Massachusetts Institute of Technology `course-massachusetts-institute--8fb1d5` |
| **Plant and crop science** | Agroforestry III: Principles of Plant and Soil Management — University of Florida `course-university-of-florida-ba68b7` |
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
| **Food systems** | Black Agricultural Solutions to Food Apartheid: A Teach-Out — Johns Hopkins University `course-johns-hopkins-university-530ad7` |
| **Agroforestry** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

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
| **First English** | Beginner English: Places and Getting Around — Voxy `coursera-6IJQDdfIEe-jmAr_5feSQQ` |
| **Introductions and small talk** | English for Introducing Yourself — Arizona State University `coursera-Mq-iIcu3EfC34A5Dkwi7LQ` |
| **Getting around** | English for City Life and Weather — Arizona State University `coursera-ixSSMcu3EfCGDQr_wTYZuQ` |

### Layer 2 — English for work

The language of a meeting and a clear message.

| Step | Courses |
|---|---|
| **Business English** | Business English: Basics — Hong Kong University of Science and Technology `course-hong-kong-university-of--867811` |
| **Remote and global teams** | English for Global Teams: Remote and Hybrid Teams — Voxy `coursera-GHB_ULA_EfGUCQ73RgdyRw` |
| **Writing at work** | Writing your World: Finding yourself in the academic space — University of Cape Town `coursera-13cxmIVmEeaSuApRnRH4vw` |

### Layer 3 — English for study

Academic reading, writing and register.

| Step | Courses |
|---|---|
| **Academic writing** | Expository Writing for Bilingual Students — Massachusetts Institute of Technology `course-massachusetts-institute--862816` |
| **Academic discussion** | English for Effective Business Speaking — Hong Kong University of Science and Technology `course-hong-kong-university-of--39f4b2` |
| **Reading for study** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 4 — Speaking and listening

Pronunciation, listening and holding the floor.

| Step | Courses |
|---|---|
| **Pronunciation** | Consonants of American English Pronunciation — University of California, Irvine `course-university-of-california-b951be` |
| **Grammar** | Teaching Tips for Tricky English Grammar — University of California, Irvine `coursera-3Rm7wSxHEeanqw4SNWFJ8Q` |
| **Listening** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 5 — Prove the level

The exams that make it official.

| Step | Courses |
|---|---|
| **TOEFL** | TOEFL Test-Taking Strategies — University of California, Irvine `coursera-ZvZKylHwEeuV3xJQIImqCQ` |
| **Test strategies** | EmSAT English Preparation - Level 1 — United Arab Emirates University `edx-united-arab-emirates-university-emsat-english-preparation-level-1` |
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
| **Agroforestry and biodiversity** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Integrated systems** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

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
| **Farm planning** | Agroforestry III: Principles of Plant and Soil Management — University of Florida `course-university-of-florida-ba68b7` |
| **Monitoring and data** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Life-cycle and footprint** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 5 — Work in the field

Research, extension and the job.

| Step | Courses |
|---|---|
| **Research and trials** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Extension and training** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Enterprise** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## 31. Civil Engineering

_Structures and materials: the engineering behind what people stand on._

### Layer 1 — Mechanics and materials

What a structure has to survive.

| Step | Courses |
|---|---|
| **Statics and mechanics** | Mechanics and Design of Concrete Structures — Massachusetts Institute of Technology `course-massachusetts-institute--9a27e4` |
| **Mathematics and physics** | Basic Engineering Mathematics — Birla Institute of Technology & Science, Pilani `course-birla-institute-of-techn-c5b5f3` |
| **Materials** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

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
| **Construction management** | Construction Management Field Operations and Admin Tools — University of Maryland, College Park `course-university-of-maryland-c-915149` |
| **Methods and equipment** | Construction Equipment Maintenance & Safety — L&T EduTech `course-l-t-edutech-a6e58d` |
| **Cost and contracts** | Construction Cost Estimating and Cost Control — Columbia University `course-columbia-university-b114af` |

### Layer 4 — Infrastructure

Water, transport and the ground under it.

| Step | Courses |
|---|---|
| **Water and wastewater** | Water and Wastewater Treatment Engineering — Massachusetts Institute of Technology `course-massachusetts-institute--c03a72` |
| **Transport** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Geotechnical** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

### Layer 5 — Practise civil engineering

A project with safety, cost and the environment around it.

| Step | Courses |
|---|---|
| **Design project** | Construction Project Management — Columbia University `course-columbia-university-094c8c` |
| **Safety and standards** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |
| **Sustainability** | _the catalogue holds no course for this step: the catalogue holds no course for this step_ |

## Where the catalogue has nothing

76 steps across 22 families have no honest course in the catalogue.
The ladder says so instead of filling the step with a course that is not about it.

| Family | Layer | Step |
|---|---|---|
| data-ai | 1. Python and the maths | Probability |
| cloud-devops | 1. Systems and networks | Scripting |
| web | 1. The page | Accessibility and the browser |
| mobile | 2. Build a screen | Android and Compose |
| mobile | 3. Data on the phone | REST and JSON |
| mobile | 3. Data on the phone | Sync and offline |
| mobile | 4. Quality | Performance |
| mobile | 5. Release | Publishing |
| mobile | 5. Release | Analytics and crash reports |
| mobile | 5. Release | A shipped app |
| design | 3. Research | Personas and journeys |
| design | 4. Interface | Layout and typography |
| design | 5. Show the work | Handoff to engineers |
| design | 5. Show the work | Case studies |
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
| mechanical-engineering | 4. Model it | Design for manufacture |
| mechanical-engineering | 5. Build it | Design project |
| public-health | 2. Measure it | Epidemiology |
| public-health | 2. Measure it | Biostatistics |
| public-health | 2. Measure it | Surveillance |
| public-health | 3. Intervene | Evaluation |
| electrical-engineering | 2. Signals and systems | Filtering and DSP |
| electrical-engineering | 3. Power and energy | Batteries and EVs |
| electrical-engineering | 4. Embedded hardware | Hardware description |
| electrical-engineering | 5. Build and measure | Prototype project |
| electrical-engineering | 5. Build and measure | Standards and safety |
| medicine-healthcare | 1. The body in front of you | Physiology |
| medicine-healthcare | 3. Clinical skills | Procedures and monitoring |
| medicine-healthcare | 4. Ethics, law and evidence | Law and policy |
| medicine-healthcare | 5. Careers and systems | Careers in care |
| entrepreneurship | 2. Find and test an idea | Validation |
| entrepreneurship | 2. Find and test an idea | Competitive analysis |
| entrepreneurship | 3. Money | Pricing and revenue |
| entrepreneurship | 4. Build and sell | Build the product |
| entrepreneurship | 5. Scale and lead | Scaling |
| entrepreneurship | 5. Scale and lead | Negotiation |
| agriculture | 1. Soil, plants and climate | Climate and water |
| agriculture | 2. Farming practice | Livestock |
| agriculture | 2. Farming practice | Pest and disease |
| agriculture | 3. Sustainability | Agroforestry |
| agriculture | 4. Economics and policy | Markets and trade |
| agriculture | 4. Economics and policy | Policy and extension |
| agriculture | 5. Work in the field | Research and trials |
| agriculture | 5. Work in the field | Extension and community |
| agriculture | 5. Work in the field | Enterprise and careers |
| english-communication | 3. English for study | Reading for study |
| english-communication | 4. Speaking and listening | Listening |
| english-communication | 5. Prove the level | IELTS |
| sustainable-agriculture | 2. Sustainable practice | Agroforestry and biodiversity |
| sustainable-agriculture | 2. Sustainable practice | Integrated systems |
| sustainable-agriculture | 3. Climate and policy | Certification and standards |
| sustainable-agriculture | 4. Measure and improve | Monitoring and data |
| sustainable-agriculture | 4. Measure and improve | Life-cycle and footprint |
| sustainable-agriculture | 5. Work in the field | Research and trials |
| sustainable-agriculture | 5. Work in the field | Extension and training |
| sustainable-agriculture | 5. Work in the field | Enterprise |
| civil-engineering | 1. Mechanics and materials | Materials |
| civil-engineering | 2. Structures | Loads and analysis |
| civil-engineering | 2. Structures | Earthquake and wind |
| civil-engineering | 4. Infrastructure | Transport |
| civil-engineering | 4. Infrastructure | Geotechnical |
| civil-engineering | 5. Practise civil engineering | Safety and standards |
| civil-engineering | 5. Practise civil engineering | Sustainability |

## Regenerating

```
node scripts/ci/roadmap-tree-doc.js          # rewrite this page from the ladders
node scripts/ci/roadmap-tree-doc.js --check  # fail if it is out of date
node scripts/ci/verify-track-ladders.js      # every step is a real catalogue course
```
