/*
 * Builds the master registry from the two lists a person kept: database/registry/providers/providers_1000.txt
 * and database/registry/tracks/tracks_master.txt, into database/registry/{providers,tracks,courses,internships}/.
 *
 * Run once, on 2026-12-07, for Sprint 12. No workflow and no npm script calls it: the registry it produced
 * is what the pipeline reads, and this file is the record of how it was built.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const PROVIDERS_TXT = path.join(ROOT, 'database/registry/providers/providers_1000.txt');
const TRACKS_TXT = path.join(ROOT, 'database/registry/tracks/tracks_master.txt');
const COURSES_JSON = path.join(ROOT, 'frontend/data/courses-catalog.json');
const OPPS_JSON = path.join(ROOT, 'frontend/data/opportunities.json');

function slugify(str) {
    return String(str || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 64);
}

function readJsonSafe(filePath, fallback) {
    try {
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch {
        return fallback;
    }
}

const coursesRaw = readJsonSafe(COURSES_JSON, { courses: [] });
const courses = Array.isArray(coursesRaw) ? coursesRaw : (coursesRaw.courses || []);
const oppsRaw = readJsonSafe(OPPS_JSON, { opportunities: [] });
const opps = Array.isArray(oppsRaw) ? oppsRaw : (oppsRaw.opportunities || []);

// 1. Parse providers_1000.txt -> providers.json
const providerLines = fs.readFileSync(PROVIDERS_TXT, 'utf8').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
const providers = providerLines.map((line, idx) => {
    const clean = line.replace(/^\d+\.\s*/, '');
    const parts = clean.split(/\s+—\s+|\s+-\s+https?:\/\//);
    let name = clean;
    let url = '';
    const dashIdx = clean.indexOf(' — ');
    if (dashIdx !== -1) {
        name = clean.slice(0, dashIdx).trim();
        url = clean.slice(dashIdx + 3).trim();
    }
    const lowerName = name.toLowerCase();
    const firstWord = lowerName.split(/\s+/)[0];
    const courseCount = courses.filter(c => {
        const p = String(c.provider || '').toLowerCase();
        const pl = String(c.platform || '').toLowerCase();
        return p === lowerName || p.includes(lowerName) || lowerName.includes(p) && p.length > 3 || (firstWord.length > 4 && (p.includes(firstWord) || pl.includes(firstWord)));
    }).length;

    return {
        id: `prov-${String(idx + 1).padStart(4, '0')}-${slugify(name).slice(0, 28)}`,
        rank: idx + 1,
        name,
        url,
        status: 'active',
        courseCount
    };
});

/**
 * The date the data this registry is built from was produced, not the clock.
 *
 * These files used to stamp updatedAt with new Date().toISOString(), so two runs on an unchanged tree
 * wrote different bytes and no "regenerate and compare" check could ever hold them. The date comes
 * from frontend/data/counts.json, which the export writes in the same run as the files below and which
 * carries the data's own `generated` date; when it is missing the stamp is the empty string, which is
 * the same on every run rather than a clock reading pretending to be one.
 */
function dataDate() {
    try {
        const counts = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/data/counts.json'), 'utf-8'));
        return String(counts.generated || '');
    } catch (err) {
        return '';
    }
}

fs.writeFileSync(
    path.join(ROOT, 'database/registry/providers/providers.json'),
    JSON.stringify({ total: providers.length, updatedAt: dataDate(), providers }, null, 2)
);
fs.writeFileSync(
    path.join(ROOT, 'frontend/data/providers-registry.json'),
    JSON.stringify({ total: providers.length, providers })
);

// 2. Parse tracks_master.txt -> tracks-hierarchy.json
const trackLines = fs.readFileSync(TRACKS_TXT, 'utf8').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
const disciplineMap = new Map();

function inferSubTrack(discipline, name) {
    const n = name.toLowerCase();
    if (discipline === 'Computer Science & IT') {
        if (/(react|angular|vue|next|svelte|html|css|tailwind|javascript|typescript|front-end|webassembly|jamstack|wordpress|shopify|magento|drupal|cms|full-stack|back-end|node|express|nestjs|django|flask|fastapi|spring|laravel|symfony|rails|asp\.net|graphql|rest|grpc|websocket|pwa)/i.test(n)) return 'Web & API Engineering';
        if (/(android|ios|swift|flutter|react native|xamarin|ionic|mobile|wearable|smart tv)/i.test(n)) return 'Mobile & Cross-Platform';
        if (/(machine learning|deep learning|neural|convolutional|recurrent|transformer|nlp|language model|llm|rag|agent|prompt|generative|diffusion|computer vision|object detection|segmentation|face|ocr|speech|chatbot|reinforcement|recommender|time series|anomaly|graph machine|knowledge graph|federated|edge ai|mlops|ai )/i.test(n)) return 'Artificial Intelligence & ML';
        if (/(data science|data analysis|exploratory|statistical|predictive|a\/b|business intelligence|power bi|tableau|looker|excel|sheets|visualization|storytelling|data engineering|etl|elt|spark|kafka|airflow|dbt|warehousing|snowflake|databricks|bigquery|redshift|data lake|big data|hadoop|stream|data modeling|governance|database|sql|postgres|mysql|oracle|mongodb|redis|cassandra|elasticsearch|neo4j)/i.test(n)) return 'Data Science, BI & Databases';
        if (/(cloud|aws|azure|google cloud|devops|sre|platform engineering|ci\/cd|jenkins|gitlab|github actions|docker|kubernetes|helm|istio|openshift|terraform|ansible|puppet|pulumi|gitops|observability|prometheus|grafana|elk|chaos|linux|red hat|ubuntu|windows server|active directory|vmware|hyper-v|storage|backup|itil|it support|network|ccna|ccnp|ccie|juniper|mikrotik|fortinet|palo alto|wireless|wi-fi|sdn|sd-wan|vpn|voip)/i.test(n)) return 'Cloud, DevOps & Networking';
        if (/(cyber|security|soc|threat|incident|forensic|malware|reverse|penetration|red team|purple team|blue team|ethical hacking|bug bounty|exploit|vulnerability|devsecops|iam|zero trust|siem|soar|cryptography|pki|iso 27001|pci|gdpr|scada|iot security)/i.test(n)) return 'Cybersecurity & Defense';
        if (/(game|unity|unreal|godot|vr |ar |mixed reality|metaverse)/i.test(n)) return 'Game Dev & XR';
        if (/(embedded|rtos|firmware|bootloader|kernel|driver|real-time|automotive|autosar|can bus|iso 26262|avionics|iot)/i.test(n)) return 'Embedded & Automotive Systems';
        return 'Programming, CS Core & Enterprise';
    }
    if (discipline === 'Engineering') {
        if (/(civil|structural|etabs|sap2000|concrete|steel|bridge|tunnel|high-rise|earthquake|foundation|geotech|soil|rock|pavement|highway|traffic|transport|railway|airport|port|coastal|hydraulic|hydrology|water|irrigation|dam|drainage|wastewater|construction|primavera|quantity|fidic|revit|bim|autocad|surveying|gis|urban|architecture|3ds max|lumion|sketchup)/i.test(n)) return 'Civil, Structural & Architecture';
        if (/(mechanical|thermo|fluid|heat|machine|solidworks|catia|inventor|creo|fea|cfd|vibrations|kinematics|manufacturing|cnc|cam|welding|casting|sheet metal|3d printing|additive|metallurgy|hvac|piping|pressure vessel|turbine|automotive|electric vehicle|aerospace|drone|marine|naval)/i.test(n)) return 'Mechanical, Aerospace & Manufacturing';
        if (/(electrical|circuit|power|high voltage|substation|transmission|lighting|smart grid|energy|solar|wind|hydro|hydrogen|fuel cell|nuclear|electronic|analog|digital logic|microcontroller|arduino|raspberry|pcb|altium|kicad|signal|antenna|rf|radar|telecom|4g|5g|vlsi|asic|fpga|verilog)/i.test(n)) return 'Electrical, Electronics & Energy';
        if (/(mechatronics|robotics|robot|autonomous|control|pid|plc|scada|dcs|automation|hydraulics|pneumatics)/i.test(n)) return 'Robotics, Mechatronics & Control';
        return 'Chemical, Petroleum, Bio & Safety';
    }
    if (discipline === 'Commerce, Business & Finance') {
        if (/(accounting|ifrs|gaap|audit|acca|cma|cpa|cia|cfa|frm|financial|valuation|corporate finance|investment|equity|fixed income|derivatives|asset|wealth|trading|forex|risk|credit|banking|insurance|actuarial|fintech|payment|tax|budgeting|cfo)/i.test(n)) return 'Finance, Accounting & FinTech';
        if (/(marketing|seo|sem|social media|ads|tiktok|linkedin|youtube|content|email|brand|market research|pr|public relations|copywriting|ux writing|analytics|growth)/i.test(n)) return 'Digital Marketing & Brand';
        if (/(supply chain|logistics|warehouse|inventory|procurement|sourcing|freight|customs|trade|e-commerce|amazon|retail)/i.test(n)) return 'Supply Chain, Trade & E-Commerce';
        return 'Management, Strategy, HR & Sales';
    }
    return `${discipline} Core`;
}

function inferLayer(name) {
    const n = name.toLowerCase();
    if (/(fundamentals|basics|literacy|introduction|entry|beginner|html|python programming|c programming|circuit analysis|accounting fundamentals)/i.test(n)) return 1;
    if (/(data structures|algorithms|oop|object-oriented|sql|git|statistics|mechanics|anatomy|physiology|design patterns|intermediate)/i.test(n)) return 2;
    if (/(machine learning|full-stack|cloud|devops|kubernetes|penetration|structural|financial modeling|clinical|architect|engineering)/i.test(n)) return 3;
    if (/(deep learning|llm|rag|transformer|ccnp|ccie|cissp|oscp|advanced|high-rise|neurosurgery|quantitative)/i.test(n)) return 4;
    return 3;
}

const allTracks = [];
for (const line of trackLines) {
    const m = line.match(/^\d+\.\s*\[([^\]]+)\]\s*(.+)$/);
    if (!m) continue;
    const discipline = m[1].trim();
    const title = m[2].trim();
    const subTrack = inferSubTrack(discipline, title);
    const layer = inferLayer(title);
    const trackObj = {
        id: `trk-${allTracks.length + 1}-${slugify(title).slice(0, 32)}`,
        title,
        discipline,
        subTrack,
        layer
    };
    allTracks.push(trackObj);

    if (!disciplineMap.has(discipline)) {
        disciplineMap.set(discipline, {
            id: slugify(discipline),
            name: discipline,
            subTracks: new Map()
        });
    }
    const dNode = disciplineMap.get(discipline);
    if (!dNode.subTracks.has(subTrack)) {
        dNode.subTracks.set(subTrack, {
            id: slugify(subTrack),
            name: subTrack,
            layers: { 1: [], 2: [], 3: [], 4: [], 5: [] }
        });
    }
    dNode.subTracks.get(subTrack).layers[layer].push(trackObj);
}

const hierarchy = Array.from(disciplineMap.values()).map(d => ({
    id: d.id,
    name: d.name,
    trackCount: Array.from(d.subTracks.values()).reduce((sum, st) => sum + Object.values(st.layers).reduce((a, b) => a + b.length, 0), 0),
    subTracks: Array.from(d.subTracks.values()).map(st => ({
        id: st.id,
        name: st.name,
        layers: st.layers
    }))
}));

const hierarchyPayload = {
    totalTracks: allTracks.length,
    totalDisciplines: hierarchy.length,
    updatedAt: dataDate(),
    disciplines: hierarchy,
    flatTracks: allTracks
};

fs.writeFileSync(
    path.join(ROOT, 'database/registry/tracks/tracks-hierarchy.json'),
    JSON.stringify(hierarchyPayload, null, 2)
);
fs.writeFileSync(
    path.join(ROOT, 'frontend/data/tracks-hierarchy.json'),
    JSON.stringify({
        totalTracks: allTracks.length,
        totalDisciplines: hierarchy.length,
        disciplines: hierarchy.map(d => ({
            id: d.id,
            name: d.name,
            trackCount: d.trackCount,
            subTracks: d.subTracks.map(st => ({
                id: st.id,
                name: st.name,
                sampleTracks: Object.values(st.layers).flat().slice(0, 12).map(t => ({ id: t.id, title: t.title, layer: t.layer }))
            }))
        })),
        trackTitles: allTracks.map(t => t.title)
    })
);

// 3. Registry manifests for courses & internships
fs.mkdirSync(path.join(ROOT, 'database/registry/courses'), { recursive: true });
fs.mkdirSync(path.join(ROOT, 'database/registry/internships'), { recursive: true });

fs.writeFileSync(
    path.join(ROOT, 'database/registry/courses/index.json'),
    JSON.stringify({
        sourceCatalog: '../../registry/courses-catalog.json',
        frontendCatalog: '../../../frontend/data/courses-catalog.json',
        totalCourses: courses.length,
        updatedAt: dataDate()
    }, null, 2)
);

fs.writeFileSync(
    path.join(ROOT, 'database/registry/internships/index.json'),
    JSON.stringify({
        sourceCatalog: '../../registry/opportunities.json',
        frontendCatalog: '../../../frontend/data/opportunities.json',
        totalInternships: opps.length,
        updatedAt: dataDate()
    }, null, 2)
);

console.log(`Built Master Registry: ${providers.length} providers, ${allTracks.length} tracks across ${hierarchy.length} disciplines, ${courses.length} courses, ${opps.length} internships.`);
