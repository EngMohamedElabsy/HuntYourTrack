'use strict';
/**
 * A small CV that ships with the server, so the CV check can be demonstrated
 * without a file on the laptop. It is plain text and clearly labelled as a
 * sample in the response.
 */
const SAMPLE_FILENAME = 'sample-cv.txt';

const SAMPLE_TEXT = `Yara Mansour
Junior Data Analyst - Cairo, Egypt
yara.mansour@example.com | +20 100 000 0000 | github.com/example-yara

SUMMARY
Computer science graduate with 2 years of hands-on experience turning messy data
into decisions. Comfortable across the whole path: SQL for extraction, Python and
pandas for analysis, and a dashboard at the end that a non-technical manager can read.

EXPERIENCE
Data Analyst, Nile Retail Group (2024 - present)
- Wrote SQL queries against a PostgreSQL warehouse and cut the weekly reporting
  cycle from two days to three hours.
- Built Python scripts with pandas to clean supplier files and flag price errors
  before they reached the buying team.
- Designed Tableau dashboards used by 40 staff across three departments.

Junior Analyst Intern, Cairo Fintech Lab (2023 - 2024)
- Supported a small team analysing loan applications with Excel and SQL.
- Documented data definitions so the team stopped disagreeing about the numbers.

PROJECTS
Churn model (scikit-learn): trained and evaluated a logistic regression model on
12,000 customer records, reported precision and recall, and wrote the findings up
for a non-technical audience.
Course recommender (Python, Flask): small REST API that returns courses by skill.

EDUCATION
B.Sc. Computer Science, Cairo University, 2023
Graduated with honours; coursework in databases, statistics and machine learning.

SKILLS
Python, SQL, pandas, NumPy, scikit-learn, statistics, data visualization, Tableau,
Excel, PostgreSQL, Git, Linux, REST API, Flask, Docker, communication, stakeholder
reporting.

LANGUAGES
Arabic (native), English (fluent).
`;

module.exports = { SAMPLE_TEXT, SAMPLE_FILENAME };
