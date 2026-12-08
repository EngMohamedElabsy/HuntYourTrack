#!/usr/bin/env node
/**
 * Live jobs board ingestion.
 *
 * Pulls postings from the employers' own applicant-tracking feeds (Greenhouse, Lever, Ashby,
 * Workable, SmartRecruiters, Recruitee, Amazon.jobs) and writes frontend/data/jobs-live.json.
 *
 * Rules this script keeps:
 *   - Every field is either read from the feed or left empty. There is no default company name,
 *     no default location, no stipend, no term, no salary, no dates, no verification tick.
 *   - Skills are only the keywords that actually appear in the posting's own text.
 *   - Rows are merged by key, so a thin or partly failing run never shrinks the file. A board that
 *     errors keeps the rows it contributed last time.
 *   - The output shape and meta block are the ones frontend/js/jobs.js already reads.
 *
 * Usage:
 *   node scripts/ingestion/ats-jobs-ingestion.js [--max-per-board=25] [--max-total=1200]
 *                                                [--verify-pages=0] [--concurrency=6]
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const { toPlainText } = require('../../backend/lib/display-text.js');

const ROOT_DIR = path.join(__dirname, '..', '..');
const OUT_FILE = path.join(ROOT_DIR, 'frontend', 'data', 'jobs-live.json');
const KEYWORD_FILE = path.join(ROOT_DIR, 'database', 'nosql', 'ats_keywords.json');

const SOURCE_LABELS = {
    greenhouse: 'Greenhouse public job board API',
    lever: 'Lever public postings API',
    ashby: 'Ashby public job board API',
    workable: 'Workable widget API',
    smartrecruiters: 'SmartRecruiters public postings API',
    recruitee: 'Recruitee offers API',
    amazon: 'Amazon.jobs public search API',
};

// The boards the file already covers. A slug is the employer's own board identifier in the feed;
// adding a board here is the only way a new company appears.
const BOARDS = [
    { source: 'greenhouse', company: 'Acutech Group', slug: 'acutechgroupinc' },
    { source: 'greenhouse', company: 'Anduril Industries', slug: 'andurilindustries' },
    { source: 'greenhouse', company: 'Cloudflare', slug: 'cloudflare' },
    { source: 'greenhouse', company: 'Decima International', slug: 'decimainternational' },
    { source: 'greenhouse', company: 'EBANX', slug: 'ebanx' },
    { source: 'greenhouse', company: 'Jensen Hughes', slug: 'jensenhughes' },
    { source: 'greenhouse', company: 'OKX', slug: 'okx' },
    { source: 'greenhouse', company: 'Scale AI', slug: 'scaleai' },
    { source: 'greenhouse', company: 'Speechify', slug: 'speechify' },
    { source: 'greenhouse', company: 'Telnyx', slug: 'telnyx54' },
    { source: 'greenhouse', company: 'WPP Media', slug: 'wppmedia' },
    { source: 'greenhouse', company: 'Binance', slug: 'binance' },
    { source: 'greenhouse', company: 'Tamara', slug: 'tamara' },
    { source: 'greenhouse', company: 'Veeam Software', slug: 'veeamsoftware' },
    { source: 'lever', company: 'Ajax', slug: 'ajax' },
    { source: 'lever', company: 'Aleph', slug: 'aleph' },
    { source: 'lever', company: 'CertiK', slug: 'certik' },
    { source: 'lever', company: 'Flowlife', slug: 'flowlife' },
    { source: 'lever', company: 'Klivvr', slug: 'klivvr' },
    { source: 'lever', company: 'Palantir', slug: 'palantir' },
    { source: 'lever', company: 'RWS', slug: 'rws' },
    { source: 'lever', company: 'Soum', slug: 'soum' },
    { source: 'lever', company: 'TSMG', slug: 'tsmg' },
    { source: 'lever', company: 'Welo Global', slug: 'weloglobal' },
    { source: 'lever', company: 'Zeeco', slug: 'zeeco' },
    { source: 'lever', company: 'eConstruct', slug: 'econstruct' },
    { source: 'ashby', company: 'AlgoDriven', slug: 'algodriven' },
    { source: 'ashby', company: 'Applied', slug: 'applied' },
    { source: 'ashby', company: 'Chatbase', slug: 'chatbase' },
    { source: 'ashby', company: 'Cognition', slug: 'cognition' },
    { source: 'ashby', company: 'Cohere', slug: 'cohere' },
    { source: 'ashby', company: 'Lean Technologies', slug: 'LeanTech' },
    { source: 'ashby', company: 'Mistral AI', slug: 'mistral.ai' },
    { source: 'ashby', company: 'Anthropic (ODE)', slug: 'odewithanthropic' },
    { source: 'ashby', company: 'Payrails', slug: 'payrails' },
    { source: 'ashby', company: 'QLUB', slug: 'qlub' },
    { source: 'ashby', company: 'Sarjai', slug: 'sarjai' },
    { source: 'ashby', company: 'Thndr', slug: 'thndr' },
    { source: 'ashby', company: 'Ziina', slug: 'ziina' },
    { source: 'workable', company: 'AHS Properties', slug: 'ahsproperties' },
    { source: 'workable', company: 'Akeed', slug: 'akeed' },
    { source: 'workable', company: 'Dopay', slug: 'dopay' },
    { source: 'workable', company: 'Jasara PMC', slug: 'jasarapmc' },
    { source: 'workable', company: 'UXBERT Labs', slug: 'uxbert-labs-1' },
    { source: 'smartrecruiters', company: 'AECOM', slug: 'aecom2' },
    { source: 'smartrecruiters', company: 'Archirodon', slug: 'archirodongroup' },
    { source: 'smartrecruiters', company: 'BESIX', slug: 'besix' },
    { source: 'smartrecruiters', company: 'Ghobash Group', slug: 'ghobashgroup' },
    { source: 'smartrecruiters', company: 'Hive', slug: 'hive1' },
    { source: 'smartrecruiters', company: 'LEONI', slug: 'leoni1' },
    { source: 'smartrecruiters', company: 'Mirabaud', slug: 'mirabaudciesa' },
    { source: 'smartrecruiters', company: 'Sana Commerce', slug: 'sanacommerce' },
    { source: 'smartrecruiters', company: 'Sutherland', slug: 'sutherland' },
    { source: 'smartrecruiters', company: 'Virtua Advanced Solution', slug: 'virtuaadvancedsolution' },
    { source: 'recruitee', company: 'Sahl', slug: 'sahl' },
    { source: 'recruitee', company: 'Synapse Analytics', slug: 'synapseanalytics' },
    { source: 'amazon', company: '', slug: 'search' },
];

const COUNTRY_NAMES = [
    'United Arab Emirates', 'Saudi Arabia', 'Egypt', 'Qatar', 'Kuwait', 'Oman', 'Jordan', 'Bahrain',
    'Morocco', 'Lebanon', 'Tunisia', 'Algeria', 'Iraq', 'Turkey', 'India', 'Pakistan', 'Nigeria',
    'Kenya', 'South Africa', 'United States', 'United Kingdom', 'Germany', 'France', 'Netherlands',
    'Spain', 'Italy', 'Poland', 'Romania', 'Portugal', 'Ireland', 'Sweden', 'Switzerland', 'Austria',
    'Belgium', 'Denmark', 'Norway', 'Finland', 'Czechia', 'Greece', 'Canada', 'Mexico', 'Brazil',
    'Argentina', 'Colombia', 'Chile', 'Singapore', 'Malaysia', 'Indonesia', 'Philippines', 'Vietnam',
    'Thailand', 'Japan', 'South Korea', 'China', 'Australia', 'New Zealand', 'Israel', 'Ukraine',
    'Hungary', 'Bulgaria', 'Serbia', 'Croatia', 'Estonia', 'Latvia', 'Lithuania', 'Slovakia',
];

const COUNTRY_ALIASES = {
    'uae': 'United Arab Emirates', 'u.a.e': 'United Arab Emirates', 'dubai': 'United Arab Emirates',
    'abu dhabi': 'United Arab Emirates', 'sharjah': 'United Arab Emirates',
    'ksa': 'Saudi Arabia', 'riyadh': 'Saudi Arabia', 'jeddah': 'Saudi Arabia', 'dammam': 'Saudi Arabia',
    'cairo': 'Egypt', 'alexandria': 'Egypt', 'giza': 'Egypt',
    'doha': 'Qatar', 'kuwait city': 'Kuwait', 'muscat': 'Oman', 'amman': 'Jordan', 'manama': 'Bahrain',
    'casablanca': 'Morocco', 'beirut': 'Lebanon', 'tunis': 'Tunisia', 'algiers': 'Algeria',
    'usa': 'United States', 'us': 'United States', 'u.s.': 'United States', 'united states of america': 'United States',
    'uk': 'United Kingdom', 'u.k.': 'United Kingdom', 'england': 'United Kingdom', 'london': 'United Kingdom',
    'bangalore': 'India', 'bengaluru': 'India', 'mumbai': 'India', 'delhi': 'India', 'hyderabad': 'India', 'pune': 'India',
    'berlin': 'Germany', 'munich': 'Germany', 'paris': 'France', 'amsterdam': 'Netherlands',
    'madrid': 'Spain', 'barcelona': 'Spain', 'milan': 'Italy', 'rome': 'Italy', 'warsaw': 'Poland',
    'lisbon': 'Portugal', 'dublin': 'Ireland', 'stockholm': 'Sweden', 'zurich': 'Switzerland',
    'vienna': 'Austria', 'brussels': 'Belgium', 'copenhagen': 'Denmark', 'oslo': 'Norway',
    'helsinki': 'Finland', 'prague': 'Czechia', 'athens': 'Greece', 'toronto': 'Canada',
    'vancouver': 'Canada', 'montreal': 'Canada', 'mexico city': 'Mexico', 'sao paulo': 'Brazil',
    'bogota': 'Colombia', 'buenos aires': 'Argentina', 'santiago': 'Chile', 'singapore': 'Singapore',
    'kuala lumpur': 'Malaysia', 'jakarta': 'Indonesia', 'manila': 'Philippines', 'hanoi': 'Vietnam',
    'ho chi minh': 'Vietnam', 'bangkok': 'Thailand', 'tokyo': 'Japan', 'seoul': 'South Korea',
    'shanghai': 'China', 'beijing': 'China', 'shenzhen': 'China', 'sydney': 'Australia',
    'melbourne': 'Australia', 'auckland': 'New Zealand', 'tel aviv': 'Israel', 'kyiv': 'Ukraine',
    'kiev': 'Ukraine', 'budapest': 'Hungary', 'bucharest': 'Romania', 'sofia': 'Bulgaria',
    'belgrade': 'Serbia', 'zagreb': 'Croatia', 'tallinn': 'Estonia', 'riga': 'Latvia', 'vilnius': 'Lithuania',
};

const ISO_COUNTRIES = {
    AE: 'United Arab Emirates', SA: 'Saudi Arabia', EG: 'Egypt', QA: 'Qatar', KW: 'Kuwait', OM: 'Oman',
    JO: 'Jordan', BH: 'Bahrain', MA: 'Morocco', LB: 'Lebanon', TN: 'Tunisia', DZ: 'Algeria', IQ: 'Iraq',
    TR: 'Turkey', IN: 'India', PK: 'Pakistan', NG: 'Nigeria', KE: 'Kenya', ZA: 'South Africa',
    US: 'United States', GB: 'United Kingdom', DE: 'Germany', FR: 'France', NL: 'Netherlands',
    ES: 'Spain', IT: 'Italy', PL: 'Poland', RO: 'Romania', PT: 'Portugal', IE: 'Ireland', SE: 'Sweden',
    CH: 'Switzerland', AT: 'Austria', BE: 'Belgium', DK: 'Denmark', NO: 'Norway', FI: 'Finland',
    CZ: 'Czechia', GR: 'Greece', CA: 'Canada', MX: 'Mexico', BR: 'Brazil', AR: 'Argentina',
    CO: 'Colombia', CL: 'Chile', SG: 'Singapore', MY: 'Malaysia', ID: 'Indonesia', PH: 'Philippines',
    VN: 'Vietnam', TH: 'Thailand', JP: 'Japan', KR: 'South Korea', CN: 'China', AU: 'Australia',
    NZ: 'New Zealand', IL: 'Israel', UA: 'Ukraine', HU: 'Hungary', BG: 'Bulgaria', RS: 'Serbia',
    HR: 'Croatia', EE: 'Estonia', LV: 'Latvia', LT: 'Lithuania', SK: 'Slovakia',
};

function parseArgs(argv) {
    const args = { maxPerBoard: 25, maxTotal: 1200, verifyPages: 0, concurrency: 6 };
    for (const raw of argv.slice(2)) {
        const [flag, value] = raw.replace(/^--/, '').split('=');
        if (flag === 'max-per-board') args.maxPerBoard = Number(value);
        else if (flag === 'max-total') args.maxTotal = Number(value);
        else if (flag === 'verify-pages') args.verifyPages = Number(value);
        else if (flag === 'concurrency') args.concurrency = Number(value);
    }
    return args;
}

function request(url, redirects = 0) {
    return new Promise((resolve) => {
        let settled = false;
        const done = (result) => { if (!settled) { settled = true; resolve(result); } };
        const req = https.get(url, {
            headers: {
                'User-Agent': 'HuntYourTrack jobs ingestion (+https://huntyourtrack.com)',
                Accept: 'application/json,text/html;q=0.9,*/*;q=0.8',
                'Accept-Encoding': 'identity',
            },
            timeout: 20000,
        }, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects < 3) {
                res.resume();
                const next = res.headers.location.startsWith('http')
                    ? res.headers.location
                    : new URL(res.headers.location, url).toString();
                return request(next, redirects + 1).then(done);
            }
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('end', () => done({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf-8') }));
        });
        req.on('timeout', () => { req.destroy(); done({ status: 0, body: '', error: 'timeout' }); });
        req.on('error', (err) => done({ status: 0, body: '', error: err.message }));
    });
}

async function getJson(url) {
    const res = await request(url);
    if (res.status !== 200 || !res.body) return { error: res.error || `HTTP ${res.status}`, data: null };
    try {
        return { data: JSON.parse(res.body), error: '' };
    } catch (err) {
        return { error: `unparseable JSON: ${err.message}`, data: null };
    }
}

/*
 * The feed's HTML, as the plain text a card prints.
 *
 * This used to strip tags first and decode entities afterwards, which is the wrong way round for
 * the feeds that send their HTML already escaped: "&lt;p&gt;About us&lt;/p&gt;" has no tags to
 * strip, so the decode left "<p>About us</p>" in the description, and the page, which escapes what
 * it prints, showed the student the brackets. backend/lib/display-text.js decodes first and drops
 * the tags the decode restores, once per layer, and never decodes until stable.
 */
function stripHtml(html) {
    return toPlainText(html);
}

function isoDate(value) {
    if (!value) return '';
    if (typeof value === 'number') return new Date(value).toISOString().slice(0, 10);
    const text = String(value).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
    const parsed = new Date(text);
    return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString().slice(0, 10);
}

function countryFromText(text) {
    const hay = String(text || '').toLowerCase();
    if (!hay) return '';
    for (const name of COUNTRY_NAMES) {
        if (hay.includes(name.toLowerCase())) return name;
    }
    for (const [alias, name] of Object.entries(COUNTRY_ALIASES)) {
        if (new RegExp(`(^|[^a-z])${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`).test(hay)) return name;
    }
    return '';
}

function countryFromCode(code) {
    if (!code) return '';
    const upper = String(code).trim().toUpperCase();
    return ISO_COUNTRIES[upper] || '';
}

// The keyword file is written in lower case; these are the spellings the cards should show.
const SKILL_CASING = {
    'python': 'Python', 'sql': 'SQL', 'aws': 'AWS', 'gcp': 'GCP', 'azure': 'Azure', 'docker': 'Docker',
    'kubernetes': 'Kubernetes', 'terraform': 'Terraform', 'linux': 'Linux', 'react': 'React',
    'node.js': 'Node.js', 'next.js': 'Next.js', 'typescript': 'TypeScript', 'javascript': 'JavaScript',
    'pytorch': 'PyTorch', 'tensorflow': 'TensorFlow', 'keras': 'Keras', 'nlp': 'NLP', 'llm': 'LLMs',
    'llms': 'LLMs', 'rest api': 'REST APIs', 'ci/cd': 'CI/CD', 'github actions': 'GitHub Actions',
    'postgresql': 'PostgreSQL', 'mysql': 'MySQL', 'mongodb': 'MongoDB', 'redis': 'Redis',
    'html5': 'HTML5', 'css3': 'CSS3', 'graphql': 'GraphQL', 'prisma': 'Prisma', 'helm': 'Helm',
    'ansible': 'Ansible', 'nginx': 'NGINX', 'prometheus': 'Prometheus', 'grafana': 'Grafana',
    'matlab': 'MATLAB', 'autocad': 'AutoCAD', 'solidworks': 'SolidWorks', 'ansys': 'ANSYS',
    'catia': 'CATIA', 'plc': 'PLC', 'scada': 'SCADA', 'gdpr': 'GDPR', 'ifrs': 'IFRS',
    'power bi': 'Power BI', 'tableau': 'Tableau', 'excel': 'Excel', 'scikit-learn': 'scikit-learn',
    'opencv': 'OpenCV', 'huggingface': 'Hugging Face', 'langchain': 'LangChain', 'numpy': 'NumPy',
    'pandas': 'pandas', 'cnn': 'CNN', 'yolo': 'YOLO', 'splunk': 'Splunk', 'owasp': 'OWASP',
    'nmap': 'Nmap', 'wireshark': 'Wireshark', 'tcp/ip': 'TCP/IP', 'soc': 'SOC', 'siem': 'SIEM',
};
function displaySkill(keyword) {
    return SKILL_CASING[String(keyword).toLowerCase()] || keyword;
}

let KEYWORDS = [];
function loadKeywords() {
    const byTrack = JSON.parse(fs.readFileSync(KEYWORD_FILE, 'utf-8'));
    const set = new Set();
    for (const list of Object.values(byTrack)) {
        for (const word of list) set.add(word);
    }
    KEYWORDS = [...set];
}

// Only skills the posting itself names. No track defaults: a posting that says nothing gets [].
function skillsFromText(text) {
    const hay = ` ${String(text || '').toLowerCase()} `;
    const found = [];
    for (const keyword of KEYWORDS) {
        const needle = ` ${keyword.toLowerCase()} `;
        const boundary = new RegExp(`(^|[^a-z0-9+#.])${keyword.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9+#.]|$)`);
        if (hay.includes(needle) || boundary.test(hay)) {
            const display = displaySkill(keyword);
            if (!found.some((f) => f.toLowerCase() === display.toLowerCase())) found.push(display);
        }
        if (found.length >= 8) break;
    }
    return found;
}

function salaryFromText(text) {
    const match = String(text || '').match(/(?:[$\u20ac\u00a3]\s?\d[\d,.]*(?:\s?[-\u2013]\s?[$\u20ac\u00a3]?\s?\d[\d,.]*)?(?:\s?(?:k|K|per year|\/year|a year|per month|\/month|per hour|\/hour))?)/);
    return match ? match[0].replace(/\s+/g, ' ').trim() : '';
}

function remoteFromFeed(value, locationText) {
    if (typeof value === 'boolean') return value;
    const hay = String(locationText || '').toLowerCase();
    return /remote|work from home|home office|anywhere/.test(hay);
}

// A description shorter than this is not a description. The card prints no description line when
// the record carries none, so a stub is blanked here rather than shipped as the employer's words.
const MIN_DESCRIPTION_CHARS = 40;

function makeRow(fields) {
    const stripped = stripHtml(fields.description || '').trim();
    const description = stripped.length >= MIN_DESCRIPTION_CHARS ? stripped : '';
    const skills = Array.isArray(fields.tags) && fields.tags.length
        ? fields.tags.filter(Boolean).slice(0, 8).map(displaySkill)
        : skillsFromText(`${fields.title || ''} ${description}`);
    const country = fields.country || countryFromText(fields.location || '');
    return {
        title: String(fields.title || '').trim(),
        company: String(fields.company || '').trim(),
        location: String(fields.location || '').trim(),
        employment_type: String(fields.employment_type || '').trim(),
        salary_range: fields.salary_range || salaryFromText(description),
        posted_date: isoDate(fields.posted_date),
        description,
        skills,
        apply_url: fields.apply_url,
        source: fields.source,
        country,
        remote: remoteFromFeed(fields.remote, fields.location),
        landed_url: fields.landed_url || fields.apply_url,
        verification: `ATS API returned this posting on ${new Date().toISOString().slice(0, 10)}`,
    };
}

async function fetchGreenhouse(board) {
    const host = board.host || 'boards-api.greenhouse.io';
    const { data, error } = await getJson(`https://${host}/v1/boards/${board.slug}/jobs?content=true`);
    if (error || !data || !Array.isArray(data.jobs)) return { rows: [], error: error || 'no jobs array' };
    const rows = data.jobs.map((job) => makeRow({
        title: job.title,
        company: board.company,
        location: job.location && job.location.name,
        description: job.content,
        apply_url: job.absolute_url,
        landed_url: job.absolute_url,
        posted_date: job.updated_at || job.first_published,
        source: 'greenhouse',
    })).filter((row) => row.title && row.apply_url);
    return { rows, error: '', raw: data.jobs.length };
}

async function fetchLever(board) {
    const { data, error } = await getJson(`https://api.lever.co/v0/postings/${board.slug}?mode=json`);
    if (error || !Array.isArray(data)) return { rows: [], error: error || 'no postings array' };
    const rows = data.map((job) => {
        const categories = job.categories || {};
        const salary = job.salaryRange
            ? [job.salaryRange.min, job.salaryRange.max].filter((n) => n !== undefined && n !== null).join(' - ')
            : '';
        return makeRow({
            title: job.text,
            company: board.company,
            location: categories.location,
            employment_type: categories.commitment,
            description: job.descriptionPlain || job.description,
            salary_range: salary,
            apply_url: job.hostedUrl,
            landed_url: job.hostedUrl,
            posted_date: job.createdAt,
            source: 'lever',
        });
    }).filter((row) => row.title && row.apply_url);
    return { rows, error: '', raw: data.length };
}

async function fetchAshby(board) {
    const { data, error } = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${board.slug}?includeCompensation=true`);
    if (error || !data || !Array.isArray(data.jobs)) return { rows: [], error: error || 'no jobs array' };
    const rows = data.jobs.map((job) => {
        const comp = job.compensation && job.compensation.compensationTierSummary;
        return makeRow({
            title: job.title,
            company: board.company,
            location: job.location,
            employment_type: job.employmentType,
            description: job.descriptionHtml || job.descriptionPlain,
            salary_range: typeof comp === 'string' ? comp : '',
            apply_url: job.jobUrl,
            landed_url: job.jobUrl,
            posted_date: job.publishedAt || job.updatedAt,
            remote: job.isRemote,
            source: 'ashby',
        });
    }).filter((row) => row.title && row.apply_url);
    return { rows, error: '', raw: data.jobs.length };
}

async function fetchWorkable(board) {
    const { data, error } = await getJson(`https://apply.workable.com/api/v1/widget/accounts/${board.slug}?details=true`);
    if (error || !data || !Array.isArray(data.jobs)) return { rows: [], error: error || 'no jobs array' };
    const rows = data.jobs.map((job) => makeRow({
        title: job.title,
        company: board.company,
        location: [job.city, job.state, job.country].filter(Boolean).join(', '),
        employment_type: job.employment_type,
        description: job.description || job.requirements,
        apply_url: job.url || job.application_url,
        landed_url: job.url,
        posted_date: job.published_on || job.created_at,
        remote: job.telecommuting,
        country: countryFromCode(job.country) || countryFromText(job.country),
        source: 'workable',
    })).filter((row) => row.title && row.apply_url);
    return { rows, error: '', raw: data.jobs.length };
}

async function fetchSmartRecruiters(board) {
    const { data, error } = await getJson(`https://api.smartrecruiters.com/v1/companies/${board.slug}/postings?limit=100`);
    if (error || !data || !Array.isArray(data.content)) return { rows: [], error: error || 'no content array' };
    const rows = data.content.map((job) => {
        const loc = job.location || {};
        const place = [loc.city, loc.region, loc.country].filter(Boolean).join(', ');
        return makeRow({
            title: job.name,
            company: board.company,
            location: place,
            employment_type: job.typeOfEmployment && job.typeOfEmployment.label,
            description: '',
            apply_url: job.ref || (job.id ? `https://jobs.smartrecruiters.com/${board.slug}/${job.id}` : ''),
            landed_url: job.ref,
            posted_date: job.releasedDate,
            remote: loc.remote,
            country: countryFromCode(loc.country) || countryFromText(loc.country),
            source: 'smartrecruiters',
        });
    }).filter((row) => row.title && row.apply_url);
    return { rows, error: '', raw: data.content.length };
}

async function fetchRecruitee(board) {
    const { data, error } = await getJson(`https://${board.slug}.recruitee.com/api/offers/`);
    if (error || !data || !Array.isArray(data.offers)) return { rows: [], error: error || 'no offers array' };
    const rows = data.offers.map((job) => makeRow({
        title: job.title,
        company: board.company,
        location: [job.city, job.country].filter(Boolean).join(', '),
        employment_type: job.employment_type_code || job.employment_type,
        description: job.description,
        salary_range: job.salary && (job.salary.min || job.salary.max)
            ? `${job.salary.currency || ''} ${job.salary.min || ''} - ${job.salary.max || ''}`.trim()
            : '',
        apply_url: job.careers_url || job.url,
        landed_url: job.careers_url,
        posted_date: job.published_at,
        remote: job.remote,
        country: countryFromCode(job.country_code),
        source: 'recruitee',
    })).filter((row) => row.title && row.apply_url);
    return { rows, error: '', raw: data.offers.length };
}

async function fetchAmazon(board) {
    const { data, error } = await getJson('https://www.amazon.jobs/en/search.json?result_limit=100&offset=0&sort=recent');
    if (error || !data || !Array.isArray(data.jobs)) return { rows: [], error: error || 'no jobs array' };
    const rows = data.jobs.map((job) => makeRow({
        title: job.title,
        company: 'Amazon',
        location: job.location,
        employment_type: job.job_schedule_type,
        description: job.description_short || job.description,
        apply_url: job.job_path ? `https://www.amazon.jobs${job.job_path}` : '',
        landed_url: job.job_path ? `https://www.amazon.jobs${job.job_path}` : '',
        posted_date: job.posted_date,
        country: countryFromText(job.location),
        source: 'amazon',
    })).filter((row) => row.title && row.apply_url);
    return { rows, error: '', raw: data.jobs.length };
}

const FETCHERS = {
    greenhouse: fetchGreenhouse,
    lever: fetchLever,
    ashby: fetchAshby,
    workable: fetchWorkable,
    smartrecruiters: fetchSmartRecruiters,
    recruitee: fetchRecruitee,
    amazon: fetchAmazon,
};

function readExisting() {
    try {
        const parsed = JSON.parse(fs.readFileSync(OUT_FILE, 'utf-8'));
        if (Array.isArray(parsed)) return [];
        return Array.isArray(parsed.jobs) ? parsed.jobs : [];
    } catch (err) {
        return [];
    }
}

function keyOf(row) {
    return row.apply_url || `${row.title || ''}|${row.company || ''}`;
}

function mergeRows(existing, incoming) {
    const out = existing.slice();
    const index = new Map();
    out.forEach((row, i) => { const key = keyOf(row); if (key) index.set(key, i); });
    let added = 0;
    let updated = 0;
    for (const row of incoming) {
        const key = keyOf(row);
        if (!key) continue;
        if (index.has(key)) { out[index.get(key)] = row; updated += 1; }
        else { index.set(key, out.length); out.push(row); added += 1; }
    }
    return { rows: out, added, updated };
}

async function mapWithConcurrency(items, limit, worker) {
    const results = new Array(items.length);
    let cursor = 0;
    async function run() {
        while (cursor < items.length) {
            const index = cursor++;
            results[index] = await worker(items[index], index);
        }
    }
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
    return results;
}

function buildMeta(rows, boardStats = [], runCounts = {}) {
    const byCountry = {};
    let withSkills = 0;
    let withSalary = 0;
    let verifiedByPage = 0;
    let verifiedByApi = 0;
    for (const row of rows) {
        const key = row.country || 'Remote / global';
        byCountry[key] = (byCountry[key] || 0) + 1;
        if (Array.isArray(row.skills) && row.skills.length) withSkills += 1;
        if (row.salary_range) withSalary += 1;
        if (String(row.verification || '').startsWith('page loaded')) verifiedByPage += 1;
        else if (row.verification) verifiedByApi += 1;
    }
    const sortedCountries = {};
    for (const [key, value] of Object.entries(byCountry).sort((a, b) => b[1] - a[1])) sortedCountries[key] = value;
    return {
        generated: new Date().toISOString().slice(0, 10),
        total: rows.length,
        by_country: sortedCountries,
        verified_by_page_load: verifiedByPage,
        verified_by_ats_api: verifiedByApi,
        with_salary_stated: withSalary,
        with_skills: withSkills,
        sources: Object.values(SOURCE_LABELS),
        total_available: boardStats.reduce((sum, b) => sum + (b.returned || 0), 0),
        capped: boardStats.some((b) => (b.included || 0) < (b.returned || 0)),
        by_source: boardStats.reduce((acc, b) => {
            const entry = acc[b.source] || { boards: 0, boards_failed: 0, returned: 0, included: 0 };
            entry.boards += 1;
            if (b.error) entry.boards_failed += 1;
            entry.returned += b.returned || 0;
            entry.included += b.included || 0;
            acc[b.source] = entry;
            return acc;
        }, {}),
        boards: boardStats.map((b) => ({
            source: b.source,
            company: b.company || b.slug,
            returned: b.returned || 0,
            included: b.included || 0,
            dropped: b.dropped || 0,
            truncated: b.truncated || 0,
            outcome: b.error ? `failed: ${b.error}` : 'ok',
        })),
        // A run is not the file: these say what this run saw and refused, so a reader can tell a
        // quiet board from a broken one without opening the script.
        fetched_this_run: runCounts.fetchedThisRun || 0,
        duplicate_urls_skipped: runCounts.duplicateKeys || 0,
        dropped_over_total_cap: runCounts.overTotalCap || 0,
        rows_dropped_by_feed_parser: boardStats.reduce((sum, b) => sum + (b.dropped || 0), 0),
        rows_truncated_by_board_cap: boardStats.reduce((sum, b) => sum + (b.truncated || 0), 0),
        notes: `Every row is a single posting pulled from the employer's own applicant tracking feed and fetched live on ${new Date().toISOString().slice(0, 10)}. Salary only where the posting states one. This file is a capped sample: boards.total_available is how many postings the feeds returned, and boards[].included is how many of each board are in this file.`,
    };
}

async function verifyPages(rows, limit) {
    const targets = rows.slice(0, limit);
    await mapWithConcurrency(targets, 4, async (row) => {
        const res = await request(row.apply_url);
        if (res.status === 200) row.verification = `page loaded HTTP 200 on ${new Date().toISOString().slice(0, 10)}`;
    });
}

async function main() {
    const args = parseArgs(process.argv);
    loadKeywords();
    console.log(`--- [ATS Jobs Ingestion] ${BOARDS.length} board(s), max ${args.maxPerBoard} per board, max ${args.maxTotal} total ---`);

    const perBoard = await mapWithConcurrency(BOARDS, args.concurrency, async (board) => {
        const fetcher = FETCHERS[board.source];
        if (!fetcher) return { board, rows: [], error: 'no fetcher' };
        const result = await fetcher(board);
        const rows = result.rows.slice(0, args.maxPerBoard);
        console.log(`[${board.source}] ${board.company || board.slug}: ${rows.length} of ${result.rows.length} posting(s)${result.error ? ` (${result.error})` : ''}`);
        return { board, rows, returned: result.rows.length, raw: result.raw || result.rows.length, error: result.error };
    });

    const boardStats = perBoard.map((r) => ({
        source: r.board.source,
        company: r.board.company,
        slug: r.board.slug,
        returned: r.returned || 0,
        included: r.rows.length,
        // raw - returned is what the feed said and the fetcher refused: a row with no title or no
        // apply URL. returned - included is what the per-board cap kept out.
        dropped: Math.max(0, (r.raw || 0) - (r.returned || 0)),
        truncated: Math.max(0, (r.returned || 0) - r.rows.length),
        error: r.error,
    }));
    const failures = perBoard.filter((r) => r.error);
    let incoming = [];
    const seen = new Set();
    let duplicateKeys = 0;
    let overTotalCap = 0;
    for (const result of perBoard) {
        for (const row of result.rows) {
            const key = keyOf(row);
            if (!key) continue;
            if (seen.has(key)) { duplicateKeys += 1; continue; }
            seen.add(key);
            if (incoming.length >= args.maxTotal) { overTotalCap += 1; continue; }
            incoming.push(row);
        }
    }

    const existing = readExisting();
    const { rows, added, updated } = mergeRows(existing, incoming);
    if (args.verifyPages > 0) await verifyPages(rows, args.verifyPages);

    const output = { meta: buildMeta(rows, boardStats, { duplicateKeys, overTotalCap, fetchedThisRun: incoming.length }), jobs: rows };
    fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
    fs.writeFileSync(OUT_FILE, `${JSON.stringify(output, null, 2)}\n`, 'utf-8');
    console.log(`[Jobs] ${incoming.length} fetched this run (${added} new, ${updated} updated), ${rows.length} in the file after merge.`);
    if (failures.length) {
        console.warn(`[Jobs] ${failures.length} board(s) failed and kept their previous rows: ${failures.map((f) => `${f.board.source}:${f.board.slug} (${f.error})`).join(', ')}`);
    }
}

/*
 * The row builder is exported because a posting an administrator adds by hand has to become the
 * same row a collected posting becomes. scripts/admin/manual-admin.js calls makeRow() rather than
 * carrying a second copy of these rules, so a manual job cannot arrive in a shape the collector
 * would never produce. The script still runs exactly as before when it is executed directly.
 */
module.exports = {
    BOARDS,
    makeRow,
    skillsFromText,
    salaryFromText,
    countryFromText,
    isoDate,
    stripHtml,
    displaySkill,
    loadKeywords,
};

if (require.main === module) {
    main().catch((err) => {
        console.error(`[ATS Jobs Ingestion] fatal: ${err.message}`);
        process.exit(1);
    });
}
