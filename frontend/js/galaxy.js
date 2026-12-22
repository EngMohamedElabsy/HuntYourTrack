/* HuntYourTrack · the field map (galaxy)
   A vanilla port of the reference component taken from the project's own hosted live model
   (Galaxy.tsx + galaxy.css). The silhouette, its seats, the colors, the node radii, the
   filament rules, the hover tip, the panel and the legend are the reference's values.
   The content comes from the real catalog at load time; nothing here invents a name,
   a count or a course.

   Levels, and where each one comes from:
     field      the 16 disciplines in data/tracks-hierarchy.json, plus "General" for the rows
                whose own faculty value is literally "general"
     sub-track  the hierarchy's sub-track groups, used only where a field has more than one
     track      the 36 track slugs carried by data/courses-catalog.json
     course     the 7,876 rows of data/courses-catalog.json
     internship the rows of data/opportunities.json, placed by the discipline value each one carries
     job        the 2,500 rows of data/jobs-live.json. A job row carries no discipline, no faculty
                and no track, so the field it sits in is read from the row's own words - its title,
                department, industry and skills - and a row whose words name no discipline sits on
                General with the other rows the catalogue cannot place. How many fell either way is
                printed under the map, not left for the reader to assume.
*/
(function (window, document) {
  'use strict';

  /* The six levels are SEMANTIC colours, and they are the same in every theme and every palette:
     green is a course, orange is an internship, red is a job, and the three blues are the
     discipline / sub-track / track ladder. A palette may change surfaces and accents; it may not
     change what a level means, because the legend and the dots are the only thing telling a reader
     which is which.

     They live in css/system.css as --gx-l1..--gx-l6, the one file allowed to hold a raw colour,
     and BOTH consumers read them from the same place: the legend swatches in index.html paint
     themselves from those tokens, and this canvas reads the RESOLVED background of the six legend
     swatches rather than getPropertyValue on a custom property, because an unregistered custom
     property returns its token stream and not a colour. It re-reads at the top of every draw, so
     there is no observer, no repaint hook and no ordering to get wrong. The catch that comes with
     reading swatches in document order: LEGEND_ORDER below and the legend markup must stay in the
     same order, which is why Job is the last entry in both.

     The five existing levels are set in landing.css on .hyt-gx-stage and this patch does not
     touch them: #2F76F0 discipline, #78AEFF sub-track, #D2E4FF track, #12B981 course, #F0A020
     internship. Three are open PR #1581's own hexes; the two middle blues are brighter than
     #1581's #4A87F5 and #8FB0F4 because the palette pass measured those two as 5.8 CIEDE2000
     apart as painted on the map's ground, which is closer than any pair this work rejected. So
     what this patch does is restore #1581 and add a sixth level #1581 never had - it does NOT
     reverse #1581. The sentence that used to sit here claimed it did, carried down from a base
     that had replaced the five with a lightness ladder off --brand; a comment saying a patch
     undoes #1581 while the map paints that PR's palette is worse than no comment at all.

     The sixth level, a job, is new and is the only colour here that #1581 does not contain. It is
     #C2263C, chosen by CIEDE2000 distance at the radius a dot is actually drawn on the map's own
     ground rather than by eye: 43.5 from the internship orange and 74.6 from the course green. The
     obvious orange-red, #E23B2E, is only 33.5 from that orange - closer than the orange and green
     levels already sit to each other - so a darker, cooler red wins.

     Because all six are fixed, the map's colours no longer come off the accent: a palette may
     change surfaces and accents and the map does not move. That is the point. A map whose colours
     follow the accent cannot be read against a legend, because the legend and the dots then agree
     by coincidence instead of by construction, and a sixth level added to a five-step accent ramp
     is a sixth shade of the same hue - which is why a red job level was impossible while the ramp
     was in place.

     The map is its own dark navy card in every theme, so the levels are built for a dark ground and
     deliberately do not follow light/dark: a colour that followed the theme would stop matching
     the ground it is drawn on. */
  /* the literals are the fallback for the one frame before the swatches resolve, and they are the
     same values system.css holds - a swatch that has not painted yet must not leave a level
     colourless */
  var COLORS = { field: '#2F76F0', subtrack: '#78AEFF', track: '#D2E4FF', course: '#12B981', opp: '#F0A020', job: '#C2263C' };
  var LEGEND_ORDER = ['field', 'subtrack', 'track', 'course', 'opp', 'job'];

  // a color-mix resolves to the modern `color(srgb r g b / a)` form, and the 2D context does not
  // take that string, so it is normalised to rgb() before it is handed to fillStyle
  function toRgb(c) {
    var m = String(c).match(/^color\(srgb\s+([^)]+)\)$/);
    if (!m) return c;
    var a = m[1].split(/[\s\/]+/).filter(Boolean).map(Number);
    if (a.length < 3) return c;
    return 'rgb(' + Math.round(a[0] * 255) + ',' + Math.round(a[1] * 255) + ',' + Math.round(a[2] * 255) + ')';
  }
  function readColors() {
    var dots = document.querySelectorAll('.hyt-gx-legend i');
    if (!dots.length) return false;
    for (var i = 0; i < LEGEND_ORDER.length && i < dots.length; i++) {
      var c = window.getComputedStyle(dots[i]).backgroundColor;
      if (c) COLORS[LEGEND_ORDER[i]] = toRgb(c);
    }
    return true;
  }
  readColors();

  var CX = 520, CY = 330, RX = 336, RY = 250;

  // eight seats per hemisphere, as in the reference
  var SEATS = [
    [0.80, -0.62], [0.36, -0.80], [0.93, 0.02], [0.50, -0.18],
    [0.74, 0.58], [0.28, 0.30], [0.55, 0.84], [0.14, -0.04]
  ];

  /* The catalog's faculty value and the hierarchy's discipline id are two vocabularies.
     These are the joins between them. A value with no discipline of its own is "general"
     and gets its own field node rather than being pushed into a field it does not claim. */
  var FACULTY_FIELD = {
    'computers-ai': 'computer-science-it',
    'data': 'computer-science-it',
    'engineering': 'engineering',
    'business': 'commerce-business-finance',
    'commerce': 'commerce-business-finance',
    'law': 'law-politics-social-sciences',
    'medicine': 'medicine-health-sciences',
    'health': 'medicine-health-sciences',
    'design': 'arts-design-media',
    'science': 'natural-sciences-mathematics',
    'languages': 'education-languages-skills',
    'agriculture': 'agriculture-environment'
  };

  /* The catalogue's own track slug and the hierarchy's sub-track id are two vocabularies too, and
     nothing joined them: a family was attached to a sub-track by counting words it shared with the
     sub-track's name, and "ai-deeplearning" shares none with "Artificial Intelligence & ML". Six of
     the 31 slugs matched no sub-track at all - general, business, ai-deeplearning, engineering,
     humanities, english-communication - which is 4,499 courses left floating on a discipline core,
     the 427-course AI family among them. Two more matched the wrong one: software-engineering went
     to "Web & API Engineering" instead of "Programming, CS Core & Enterprise", and entrepreneurship
     to "Supply Chain, Trade & E-Commerce".

     So the join is written down, one row per slug, in the same shape as FACULTY_FIELD above. Every
     catalogue slug is either here or deliberately absent: "general" and "" name no discipline and
     stay on their field core. Unknown slugs also stay on the core until the join is authored. */
  var TRACK_SUBTRACK = {
    'ai-deeplearning': 'artificial-intelligence-ml',
    'data-science': 'data-science-bi-databases',
    'cybersecurity': 'cybersecurity-defense',
    'networking': 'cloud-devops-networking',
    'cloud-devops': 'cloud-devops-networking',
    'software-engineering': 'programming-cs-core-enterprise',
    'web-development': 'web-api-engineering',
    'fullstack-web': 'web-api-engineering',
    'mobile-development': 'mobile-cross-platform',
    'ui-ux-design': 'arts-design-media-core',
    'design': 'arts-design-media-core',
    'humanities': 'arts-design-media-core',
    'business': 'management-strategy-hr-sales',
    'entrepreneurship': 'management-strategy-hr-sales',
    'fintech': 'finance-accounting-fintech',
    'digital-marketing': 'digital-marketing-brand',
    'health': 'medicine-health-sciences-core',
    'public-health': 'medicine-health-sciences-core',
    'medicine-healthcare': 'medicine-health-sciences-core',
    'science': 'natural-sciences-mathematics-core',
    'engineering': 'mechanical-aerospace-manufacturing',
    'mechanical-engineering': 'mechanical-aerospace-manufacturing',
    'electrical-engineering': 'electrical-electronics-energy',
    'civil-engineering': 'civil-structural-architecture',
    'corporate-law': 'law-politics-social-sciences-core',
    'education': 'education-languages-skills-core',
    'english-communication': 'education-languages-skills-core',
    'global-languages': 'education-languages-skills-core',
    'agriculture': 'agriculture-environment-core',
    'sustainable-agriculture': 'agriculture-environment-core'
  };


  /* Where a JOB belongs on the map.

     data/jobs-live.json carries no discipline, no faculty and no track: a row has a title, a
     company, a department the employer typed, an industry, a location, an employment type, an
     experience level and a skills list. So the field a job sits in is read from the row's own
     words. That is a judgement, and the map says so where it prints the numbers rather than
     passing it off as a column of the file.

     The rules are ordered and the first match wins, because the words overlap: "software
     engineer" is Computer Science before it is Engineering, and a "security officer" is a
     public-service job before "security" can make it cybersecurity. A row that matches nothing
     goes to General - it is still drawn, because it is still a real posting, and General is
     already the map's place for rows the catalogue cannot place. */
  var JOB_FIELD_RULES = [
    /* a guard or an officer before "security", and the uniformed services before anything else */
    ['public-service-defense-safety', /\b(security (guard|officer)|police officer|patrol officer|military|armed forces|firefighter|fire fighter|emergency responder|air force|navy|army|public sector|government agency|federal agency|civil servant|safety officer|department of defense|ministry of defence)\b/],
    ['computer-science-it', /\b(software|developer|programmer|full.?stack|front.?end|back.?end|web developer|devops|sre|site reliability|cloud|kubernetes|docker|cyber|cybersecurity|infosec|penetration|network|sysadmin|system administrator|it support|information technology|helpdesk|help desk|data (scientist|engineer|analyst|science)|machine learning|deep learning|\bml\b|\bai\b|artificial intelligence|llm|nlp|computer vision|prompt|automation|qa|quality assurance|test(ing)? engineer|android|ios developer|mobile developer|database|dba|sql|python|javascript|typescript|java developer|api|platform engineer|computer science|autonomous|robotics software)\b/],
    ['engineering', /\b(mechanical|civil|electrical|electronic|instrumentation|structural|chemical|industrial engineer|hvac|autocad|solidworks|revit|construction|site engineer|maintenance engineer|welding|plc|robotics|automotive|pipeline|process engineer|metallurg|petroleum|surveyor)\b/],
    ['commerce-business-finance', /\b(sales|business development|account (manager|executive)|marketing|growth|brand manager|finance|financial|accounting|accountant|bookkeep|audit|banking|investment|treasury|credit|insurance|procurement|purchas|supply chain|logistics|warehouse manager|human resources|\bhr\b|recruit|talent|people operations|operations manager|business analyst|consult|strategy|product manager|project manager|program manager|customer success|customer service|client|account management|\bcrm\b|e-?commerce|retail|merchandis|commercial|pricing|payroll|tax)\b/],
    ['medicine-health-sciences', /\b(nurse|nursing|medical|clinical|doctor|physician|pharmac|dentist|dental|health|hospital|patient|biomedical|caregiver|care worker|therapy|therapist|psycholog|radiolog|surgeon|midwif|veterinar)\b/],
    ['natural-sciences-mathematics', /\b(physicist|physics|chemist|chemistry|biolog|biotech|mathematic|statistic|geolog|geophysic|research scientist|laborator|lab technician|environmental science|materials science|astronom)\b/],
    ['law-politics-social-sciences', /\b(legal|lawyer|attorney|counsel|paralegal|compliance|policy|politics|political|social work|social worker|governance|regulatory|notary|contracts? manager|intellectual property)\b/],
    ['arts-design-media', /\b(designer|graphic design|ux|ui design|user experience|user interface|creative|art director|illustrat|motion design|video edit|videograph|photograph|content writer|copywriter|editor|editorial|journalis|media|broadcast|brand design|animator|animation|3d artist|storyboard|social media)\b/],
    ['education-languages-skills', /\b(teacher|teaching|tutor|instructor|education|trainer|lecturer|professor|curriculum|translator|translation|transcri|linguist|language (specialist|expert|teacher)|proofread|content reviewer|annotator|annotation|data collection|rater|evaluator)\b/],
    ['agriculture-environment', /\b(agricultur|agronom|farm|environmental|sustainab|renewable|solar|wind energy|conservation|forestry|waste|water treatment|climate|ecolog)\b/],
    ['tourism-hospitality-services', /\b(hospitality|hotel|tourism|travel agent|restaurant|chef|kitchen|waiter|waitress|barista|housekeep|catering|front desk|concierge|event staff)\b/],
    ['sports-wellness-recreation', /\b(sport|fitness|gym|athlet|coach|wellness|recreation|yoga|personal trainer|physiotherap)\b/],
    ['transport-maritime-aviation', /\b(driver|truck|delivery|pilot|aviation|maritime|shipping line|marine engineer|fleet|cdl|aircraft|cabin crew|flight attendant|courier|dispatch)\b/],
    ['industry-manufacturing', /\b(production operator|factory|assembly|machine operator|cnc|fabrication|quality control|plant operator|manufacturing|industrial|technician|welder|millwright)\b/]
  ];

  /* the words a job is placed by, in two passes. First what the row says about itself - its title,
     the department the employer typed, its industry and its skills. Only if those name no
     discipline does the first paragraph of the description get a say, because a company blurb
     describes the company: read in one pass, the word "defense" in the blurb of a defence
     contractor pulled 169 software and finance jobs into Public Service. The description is cut at
     320 characters - the first paragraph names the role, the rest is boilerplate. */
  function jobWords(row) {
    var skills = Array.isArray(row.skills) ? row.skills.join(' ') : '';
    return [row.title, row.department, row.industry, skills].join(' · ').toLowerCase();
  }
  function jobFieldId(row) {
    var hay = jobWords(row);
    var i;
    for (i = 0; i < JOB_FIELD_RULES.length; i++) {
      if (JOB_FIELD_RULES[i][1].test(hay)) return JOB_FIELD_RULES[i][0];
    }
    var desc = String(row.description || '').slice(0, 320).toLowerCase();
    for (i = 0; i < JOB_FIELD_RULES.length; i++) {
      if (JOB_FIELD_RULES[i][1].test(desc)) return JOB_FIELD_RULES[i][0];
    }
    return null;
  }

  function rng(seed) {
    var s = seed >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  // brain silhouette seen from above: two hemispheres, midline fissure, cerebellum, stem
  function inBrain(x, y) {
    var dx = (x - CX) / RX, dy = (y - CY) / RY;
    var body = dx * dx + dy * dy <= 1;
    var fissure = Math.abs(x - CX) < 21 && y < CY + 205;
    var cereb = Math.pow((x - CX) / 128, 2) + Math.pow((y - (CY + 214)) / 56, 2) <= 1;
    var stem = Math.pow((x - CX) / 24, 2) + Math.pow((y - (CY + 268)) / 44, 2) <= 1;
    return (body && !fissure) || cereb || stem;
  }

  function norm(s) { return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]+/g, ''); }
  function num(n) { return Number(n || 0).toLocaleString('en-US'); }

  /* "1 track groups" was printed by this panel, and it is not a rounding error: a count with the
     wrong noun reads as a figure nobody checked. Every count this panel prints goes through here. */
  function plural(n, one, many) { return num(n) + ' ' + (Number(n) === 1 ? one : (many || one + 's')); }

  /* How far a field's cloud may reach from its core. The cores sit as close as 130 apart, so a
     cloud that grows past 65 reaches into its neighbour's and the two read as one body with two
     labels - which is what General and Commerce did at 104, with 295 of Commerce's 1,315 points
     inside General's radius. 62 leaves a visible gap between every pair of fields. */
  var CLOUD_CAP = 62;

  /* A count with no date is a claim about right now that nobody can check, and the strip above
     prints four of them. The date is read from the file at render time, never typed here: a date
     typed into the page goes stale exactly like a number typed into an assertion. */
  function longDay(value) {
    var dt = new Date(String(value) + 'T12:00:00');
    return isNaN(dt.getTime()) ? String(value) : dt.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  }

  var ACR = { ai: 'AI', ml: 'ML', ui: 'UI', ux: 'UX', api: 'API', apis: 'APIs', sql: 'SQL', bi: 'BI', hr: 'HR',
    it: 'IT', seo: 'SEO', iot: 'IoT', aws: 'AWS', gcp: 'GCP', php: 'PHP', css: 'CSS', html: 'HTML', js: 'JS',
    qa: 'QA', cad: 'CAD', bim: 'BIM', erp: 'ERP', crm: 'CRM', plc: 'PLC', gis: 'GIS', '3d': '3D', devops: 'DevOps',
    saas: 'SaaS', 'c++': 'C++', 'c#': 'C#' };

  /* A track slug is the catalog's own key. Where the site already names it we keep the
     site's name; otherwise we only title-case the slug's own words. The raw slug stays
     visible in the panel so the label can always be traced back. */
  // the site already names four of these in its own filter buttons and i18n strings
  var FAMILY_LABEL = {
    'ai-deeplearning': 'AI & Deep Learning',
    'cybersecurity': 'Cybersecurity & SOC',
    'cloud-devops': 'Cloud & DevOps',
    'fullstack-web': 'Full-Stack Web'
  };
  var JOINED = { deeplearning: 'Deep Learning', fullstack: 'Full-Stack', cyberlaw: 'Cyber Law',
    agritech: 'AgriTech', healthcare: 'Healthcare', ecommerce: 'E-Commerce', uiux: 'UI/UX' };

  function slugLabel(slug) {
    var key = String(slug || '');
    if (FAMILY_LABEL[key]) return FAMILY_LABEL[key];
    return key.split(/[^a-z0-9+#]+/i).filter(Boolean).map(function (w) {
      var k = w.toLowerCase();
      if (JOINED[k]) return JOINED[k];
      if (ACR[k]) return ACR[k];
      return k.charAt(0).toUpperCase() + k.slice(1);
    }).join(' ');
  }

  /* ---------------- data ---------------- */

  /* The index ships as a header plus one array per row; the map wants row objects. */
  function rowsFromIndex(doc) {
    if (!doc || !Array.isArray(doc.rows) || !Array.isArray(doc.fields)) throw new Error('no catalogue index');
    var fields = doc.fields;
    return doc.rows.map(function (row) {
      var out = {};
      for (var i = 0; i < fields.length; i += 1) out[fields[i]] = row[i];
      return out;
    });
  }

  function loadJSON(url) {
    // shared with the rest of the page: one fetch and one parse per URL
    if (window.HYT_FETCH_JSON) return window.HYT_FETCH_JSON(url);
    return fetch(url, { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error(url + ' → HTTP ' + r.status);
      return r.json();
    });
  }

  /* a field's weight on the map: what it holds, of all three kinds of row. Jobs count, or a field
     that carries jobs and no courses would be treated as an empty field and pushed out to the rim
     where its red dots would read as an unclaimed cluster. */
  function weightOf(f) { return f.courses + f.opps + (f.jobs || 0); }

  function buildModel(hier, courses, opps, providers, counts, arabic, jobs) {
    var disciplines = (hier && hier.disciplines) || [];
    var fieldById = {}, fields = [];

    disciplines.forEach(function (d) {
      var f = {
        id: d.id, name: d.name, subtitle: d.name, tracks: Number(d.trackCount || 0),
        subTracks: (d.subTracks || []).map(function (s) { return { id: s.id, name: s.name }; }),
        courses: 0, families: [], opps: 0, jobs: 0,
        // rows this field holds that state no track: they belong to the field, and the map draws
        // them on its core, but they never join a family
        loose: []
      };
      fieldById[d.id] = f;
      fields.push(f);
    });

    function generalField() {
      var f = { id: '__general', name: 'Unplaced',
        subtitle: 'no discipline in the source data - these rows name neither a faculty nor a track',
        tracks: 0, subTracks: [], courses: 0, families: [], opps: 0, jobs: 0, locs: 0, loose: [] };
      fieldById.__general = f;
      fields.push(f);
      return f;
    }

    // courses → field: by the faculty value each row carries, and where that value names no
    // discipline, by the catalogue track the row also carries. Before this the track was ignored,
    // which is how a family called "ai-deeplearning" with 23 courses was drawn inside General.
    var familyIndex = {};
    var unmatchedFaculty = {};
    var placedByTrack = 0;
    var subToDisc = {};
    disciplines.forEach(function (d) {
      (d.subTracks || []).forEach(function (st) { subToDisc[st.id] = d.id; });
    });
    function subTrackOf(slug) {
      var normalized = String(slug || '').trim().toLowerCase();
      return Object.prototype.hasOwnProperty.call(TRACK_SUBTRACK, normalized) ? TRACK_SUBTRACK[normalized] : null;
    }
    function fieldOfTrack(slug) {
      var st = subTrackOf(slug);
      return st ? (subToDisc[st] || null) : null;
    }

    courses.forEach(function (c) {
      var fac = String(c.faculty || '').trim().toLowerCase();
      var trk = String(c.track || '').trim().toLowerCase();
      var fid = FACULTY_FIELD[fac] || fieldOfTrack(trk);
      var f = fid ? fieldById[fid] : null;
      if (!f) {
        if (fac && !unmatchedFaculty[fac]) unmatchedFaculty[fac] = 0;
        if (fac) unmatchedFaculty[fac]++;
        f = fieldById.__general || generalField();
      }
      f.courses++;
      if (!FACULTY_FIELD[fac] && fid) placedByTrack++;

      var slug = String(c.track || '').trim();
      // No track, still a row of this field: the catalogue counted it here, so the map keeps it
      // here and draws it on the field's core. It used to be dropped at this line, which is how
      // 1,739 catalogue rows were counted by the strip and left off the map.
      if (!slug) { f.loose.push(c); return; }
      var key = f.id + '|' + slug;
      var fam = familyIndex[key];
      if (!fam) {
        fam = familyIndex[key] = { id: key, slug: slug, label: slugLabel(slug), field: f, courses: 0, items: [] };
        f.families.push(fam);
      }
      fam.courses++;
      fam.items.push(c);
    });

    // The Arabic catalogue: the compact rows carry no field and no track, so each one is
    // hung on the catalog course it points at; the rest sit on General, unsaid otherwise
    var urlIndex = {};
    courses.forEach(function (c) {
      var u = String(c.enrollmentUrl || '').trim().replace(/\/+$/, '').toLowerCase();
      if (u && !urlIndex[u]) urlIndex[u] = c;
    });
    var locs = [];
    (arabic || []).forEach(function (a) {
      var u = String(a.enrollmentUrl || '').trim().replace(/\/+$/, '').toLowerCase();
      var parent = u ? urlIndex[u] : null;
      if (!parent) {
        var gf = fieldById.__general || generalField();
        gf.locs++;
      }
      locs.push({ row: a, parent: parent || null });
    });

    // Join only within the field the course already names. An unknown slug or a target in
    // another field stays directly on its field core instead of guessing from display labels.
    fields.forEach(function (f) {
      if (f.subTracks.length < 2) { f.subTracks = []; return; }
      f.families.forEach(function (fam) {
        var target = subTrackOf(fam.slug);
        fam.subTrack = f.subTracks.find(function (st) { return st.id === target; }) || null;
      });
    });

    // internships: placed by the field value they carry, else left off the map rather than guessed
    var oppRows = [];
    (opps || []).forEach(function (o) {
      var fac = String(o.discipline || o.faculty || '').trim().toLowerCase();
      var fid = FACULTY_FIELD[fac];
      var f = fid ? fieldById[fid] : null;
      if (!f) f = fieldById.__general || generalField();
      f.opps++;
      oppRows.push({ row: o, field: f });
    });

    /* jobs: the rows of data/jobs-live.json, drawn as their own level. A job row carries no
       discipline, so jobFieldId() reads one out of the row's own words; a row whose words name no
       discipline goes to General rather than off the map, because it is still a real posting and
       General is already where the rows the catalogue cannot place are drawn. Both numbers are
       counted here and printed under the map, so nobody has to assume the split. */
    var jobRows = [], jobsOnGeneral = 0;
    (jobs || []).forEach(function (j) {
      var fid = jobFieldId(j);
      var f = fid ? fieldById[fid] : null;
      if (!f) { f = fieldById.__general || generalField(); jobsOnGeneral++; }
      f.jobs++;
      jobRows.push({ row: j, field: f });
    });

    // counts, computed, then checked against data/counts.json where it exists
    var families = 0, placed = 0;
    fields.forEach(function (f) {
      families += f.families.length;
      placed += f.courses;
    });

    var locMatched = 0;
    locs.forEach(function (l) { if (l.parent) locMatched++; });

    var model = {
      fields: fields, familyIndex: familyIndex, oppRows: oppRows, jobRows: jobRows, locs: locs,
      placedByTrack: placedByTrack,
      counts: {
        fields: fields.filter(function (f) { return f.id !== '__general'; }).length,
        families: families,
        subTracks: fields.reduce(function (n, f) { return n + f.subTracks.length; }, 0),
        courses: courses.length,
        // a guided project is not a course: the catalog labels them by its own type field, and
        // the home card splits the same total, so the map's summary counts courses the same way
        guidedProjects: (counts && counts.guidedProjects) || 0,
        placedCourses: placed,
        opps: oppRows.length,
        jobs: jobRows.length,
        jobsOnGeneral: jobsOnGeneral,
        jobsByField: jobRows.reduce(function (acc, jr) { acc[jr.field.name] = (acc[jr.field.name] || 0) + 1; return acc; }, {}),
        providers: (providers && providers.length) || 0,
        entries: courses.length + locs.length,
        localizations: locs.length,
        locMatched: locMatched,
        locUnmatched: locs.length - locMatched,
        /* What the two lists say the map should hold, worked out here from the two lists. It is
           not stored anywhere: a third number in counts.json that had to equal the other two was
           one more place to disagree, and this one is only ever compared with what was drawn. */
        declared: (counts && (Number(counts.courses) + Number(counts.localisations))) || null
      },
      unmatchedFaculty: unmatchedFaculty
    };
    if (model.counts.declared && model.counts.declared !== model.counts.entries) {
      if (window.console && console.warn) {
        console.warn('[galaxy] data/counts.json says ' + model.counts.declared +
          ' course entries; the catalog and the Arabic catalog add up to ' + model.counts.entries);
      }
    }

    // sort fields by weight so the seats put the big ones first, as the reference does
    model.fields.sort(function (a, b) { return weightOf(b) - weightOf(a); });
    return model;
  }

  function buildGraph(model) {
    var rand = rng(20261207);
    var nodes = [];
    var fields = model.fields;

    var bySize = fields.slice().sort(function (a, b) { return weightOf(b) - weightOf(a); });
    var left = [], right = [];
    bySize.forEach(function (f, i) { (i % 2 === 0 ? left : right).push(f); });

    var core = {};
    function seat(f, side, i) {
      var s = SEATS[i % SEATS.length];
      var x = CX + side * s[0] * (RX - 26) + (rand() - 0.5) * 18;
      var y = CY + s[1] * (RY - 40) + (rand() - 0.5) * 16;
      core[f.id] = { x: x, y: y };
    }
    left.forEach(function (f, i) { seat(f, -1, i); });
    right.forEach(function (f, i) { seat(f, 1, i); });

    // fields with no catalog courses go out on the rim, spread evenly, so they do not sit
    // as anonymous discs in the middle of the populated clusters
    var emptyFields = fields.filter(function (f) { return weightOf(f) === 0; });
    emptyFields.forEach(function (f, i) {
      var a = -Math.PI / 2 + ((i + 0.5) / emptyFields.length) * Math.PI * 2;
      core[f.id] = { x: CX + Math.cos(a) * RX * 1.02, y: CY + Math.sin(a) * RY * 1.02 };
    });

    var subPos = {};   // fieldId + '|' + subTrackId → position
    var famPos = {};

    fields.forEach(function (f, fi) {
      var c = core[f.id];
      nodes.push({
        id: 'f' + fi, kind: 'field', name: f.name, sub: f.subtitle,
        extra: num(f.courses) + ' courses · ' + num(f.tracks) + ' tracks · ' + num(f.jobs) + ' jobs',
        x: c.x, y: c.y, r: 4.4, field: fi, ref: f, empty: weightOf(f) === 0
      });

      // sub-track ring, only where the field really has more than one
      var n = f.subTracks.length;
      f.subTracks.forEach(function (st, si) {
        var a = -Math.PI / 2 + (si / Math.max(1, n)) * Math.PI * 2 + 0.5;
        var rr = n === 1 ? 0 : 30;
        var x = c.x + Math.cos(a) * rr * 1.2, y = c.y + Math.sin(a) * rr * 0.75;
        if (!inBrain(x, y)) { x = c.x; y = c.y; }
        subPos[f.id + '|' + st.id] = { x: x, y: y };
        nodes.push({
          id: 's' + fi + '-' + si, kind: 'subtrack', name: st.name, sub: f.name,
          extra: '', x: x, y: y, r: 2.6, field: fi, ref: st, parent: f
        });
      });

      // track families around their sub-track (or around the field core when it has none)
      f.families.forEach(function (fam) {
        var anchor = (fam.subTrack && subPos[f.id + '|' + fam.subTrack.id]) || c;
        var ta = rand() * Math.PI * 2, tr = 8 + rand() * 16;
        var x = anchor.x + Math.cos(ta) * tr, y = anchor.y + Math.sin(ta) * tr * 0.8;
        if (!inBrain(x, y)) { x = anchor.x + Math.cos(ta) * tr * 0.4; y = anchor.y + Math.sin(ta) * tr * 0.4; }
        famPos[fam.id] = { x: x, y: y };
        nodes.push({
          id: 't' + nodes.length, kind: 'track', name: fam.label, sub: f.name,
          extra: num(fam.courses) + ' courses', x: x, y: y, r: 1.9, field: fi, ref: fam, parent: f
        });
      });
    });

    // courses and internships: a cloud around their track family
    var posByRow = new Map();
    function addCloud(rows, kind, countOf) {
      rows.forEach(function (item) {
        var f = item.field;
        var fi = fields.indexOf(f);
        var fam = item.family;
        var anchor = (fam && famPos[fam.id]) || core[f.id];
        var n = countOf ? countOf(item) : ((fam ? fam.courses : f.courses) || 1);
        var spread = Math.max(9, Math.min(CLOUD_CAP, 9 + 3.05 * Math.sqrt(n)));
        var a = rand() * Math.PI * 2;
        var rr = Math.pow(rand(), 0.42) * spread + 3;
        var x = anchor.x + Math.cos(a) * rr, y = anchor.y + Math.sin(a) * rr * 0.78;
        if (!inBrain(x, y) || Math.abs(x - CX) < 12) {
          x = anchor.x + Math.cos(a) * rr * 0.35;
          y = anchor.y + Math.sin(a) * rr * 0.35;
        }
        var r = item.row;
        if (kind === 'course') posByRow.set(r, { x: x, y: y, field: fi, family: fam || null });
        nodes.push({
          id: kind + nodes.length, kind: kind, name: r.title || '',
          sub: kind === 'opp' ? (r.orgName || '') : (r.provider || r.platform || ''),
          extra: '', url: kind === 'opp' ? (r.applyUrl || '') : (r.enrollmentUrl || ''),
          x: x, y: y, r: kind === 'opp' ? 1.7 : kind === 'job' ? 1.5 : 1.05, field: fi, ref: r,
          family: fam || null, parent: f
        });
      });
    }
    // test hook: the drawn node count, so geometry can be proven rather than asserted
    window.hytGalaxyNodeCount = nodes.length;

    var courseRows = [];
    model.fields.forEach(function (f) {
      f.families.forEach(function (fam) {
        fam.items.forEach(function (c) { courseRows.push({ row: c, field: f, family: fam }); });
      });
    });
    addCloud(courseRows, 'course');
    // the rows with no track: same place an Arabic row with no parent course goes - the field's
    // own core, at the cloud's outer radius, because there is no family to hang them from
    var looseRows = [];
    model.fields.forEach(function (f) {
      (f.loose || []).forEach(function (c) { looseRows.push({ row: c, field: f, family: null }); });
    });
    addCloud(looseRows, 'course');
    addCloud(model.oppRows, 'opp');
    /* jobs sit in the same cloud as internships - they have no track family to hang from either -
       but their spread is read from how many JOBS the field holds. Read from its courses instead
       and a field with 900 jobs and 200 courses packs 900 dots into a radius sized for 200: a solid
       red disc. */
    addCloud(model.jobRows, 'job', function (item) { return item.field.jobs || 1; });

    // The Arabic catalogue: a tight orbit on the course a row points at, else the General cloud
    var generalFieldObj = null;
    fields.forEach(function (f) { if (f.id === '__general') generalFieldObj = f; });
    model.locs.forEach(function (l) {
      var anchor = l.parent ? posByRow.get(l.parent) : null;
      var fi, parentField;
      if (anchor) { fi = anchor.field; parentField = fields[fi]; }
      else {
        parentField = generalFieldObj || fields[0];
        fi = fields.indexOf(parentField);
        anchor = core[parentField.id];
      }
      var a = rand() * Math.PI * 2;
      var rr = l.parent ? 1.1 + rand() * 3.2 : Math.pow(rand(), 0.42) * CLOUD_CAP + 3;
      var x = anchor.x + Math.cos(a) * rr, y = anchor.y + Math.sin(a) * rr;
      if (!inBrain(x, y) || Math.abs(x - CX) < 12) { x = anchor.x + Math.cos(a) * rr * 0.35; y = anchor.y + Math.sin(a) * rr * 0.35; }
      nodes.push({
        id: 'l' + nodes.length, kind: 'course', name: l.row.title || '', sub: l.row.provider || '',
        extra: '', url: l.row.enrollmentUrl || '', x: x, y: y, r: 1.05, field: fi, ref: l.row,
        family: null, parent: parentField, loc: true
      });
    });

    // filaments: field to its sub-tracks, and each field to its two nearest neighbours
    var edges = [];
    var fieldNode = {};
    nodes.forEach(function (n, i) { if (n.kind === 'field') fieldNode[n.field] = i; });
    nodes.forEach(function (n, i) {
      if (n.kind !== 'subtrack') return;
      var f = fieldNode[n.field];
      if (f !== undefined) edges.push([f, i, 1]);
    });
    var coreList = fields.map(function (f, fi) { return { fi: fi, p: core[f.id] }; });
    coreList.forEach(function (a) {
      coreList.filter(function (b) { return b.fi !== a.fi; })
        .map(function (b) { return { fi: b.fi, d: Math.hypot(b.p.x - a.p.x, b.p.y - a.p.y) }; })
        .sort(function (x, y) { return x.d - y.d; })
        .slice(0, 2)
        .forEach(function (b) {
          var i = fieldNode[a.fi], j = fieldNode[b.fi];
          if (i !== undefined && j !== undefined) edges.push([i, j, 0.4]);
        });
    });

    // framing: fit the constellation, not a fixed box
    var xs = nodes.map(function (n) { return n.x; }), ys = nodes.map(function (n) { return n.y; });
    var bounds = {
      x0: Math.min.apply(null, xs) - 26, x1: Math.max.apply(null, xs) + 26,
      y0: Math.min.apply(null, ys) - 34, y1: Math.max.apply(null, ys) + 26
    };

    return { nodes: nodes, edges: edges, bounds: bounds, model: model };
  }

  /* ---------------- view ---------------- */

  function mount(root) {
    var canvas = root.querySelector('[data-gx-canvas]');
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext('2d');
    var tip = root.querySelector('[data-gx-tip]');
    var panel = root.querySelector('[data-gx-panel]');

    /* the map stops drawing when it cannot be seen */
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        if (visible) draw(true);
      }, { rootMargin: '140px' }).observe(root);
    }
    document.addEventListener('visibilitychange', function () { if (!document.hidden) draw(true); });
    var crumbs = root.querySelector('[data-gx-crumbs]');
    var stats = root.querySelector('[data-gx-stats]');
    var lodEl = root.querySelector('[data-gx-lod]');
    var live = root.querySelector('[data-gx-live]');
    var calm = window.HYT_MOTION ? window.HYT_MOTION.reduced() : !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    var graph = null, W = 0, H = 0, dpr = Math.min(window.devicePixelRatio || 1, 2);
    var touchMode = false;   // a thumb needs a bigger target than a cursor
    var sxArr = null, syArr = null;   // screen positions computed once per frame, reused by hit testing
    var visible = true;               // nothing draws while the map is off screen
    var st = {
      zoom: 0.92, tzoom: 0.92, x: 0, y: 0, tx: 0, ty: 0, animate: false,
      dragging: false, moved: false, px: 0, py: 0, hover: -1, sel: -1, lod: '',
      faculty: null
    };
    var pointers = {};
    var pinch = null;
    var vs = 1;                       // vertical fit factor, recomputed on resize
    function stretchY(wy) { return CY + (wy - CY) * vs; }

    function baseK() {
      var b = graph.bounds, bw = b.x1 - b.x0, bh = b.y1 - b.y0;
      return Math.min(W / (bw * 1.02), H / (bh * vs * 1.02));
    }
    function k() { return baseK() * st.zoom; }
    function mc() {
      var b = graph.bounds;
      return { x: (b.x0 + b.x1) / 2, y: stretchY((b.y0 + b.y1) / 2) };
    }
    function toScreen(wx, wy) {
      var c = mc(), kk = k();
      return { x: W / 2 + (wx - c.x) * kk + st.x, y: H / 2 + (stretchY(wy) - c.y) * kk + st.y };
    }
    // screen position of a node; an empty field's disc is nudged further out and drawn smaller
    // on a narrow viewport, where fixed pixel sizes would otherwise crowd the populated clusters
    var NARROW = 560;
    function place(n) {
      var q = toScreen(n.x, n.y);
      if (n.empty && W < NARROW) {
        var dx = q.x - W / 2, dy = q.y - H / 2, d = Math.hypot(dx, dy) || 1;
        var out = 18;
        q = { x: q.x + (dx / d) * out, y: q.y + (dy / d) * out };
      }
      return q;
    }

    function toWorld(sx, sy) {
      var c = mc(), kk = k();
      return {
        x: (sx - W / 2 - st.x) / kk + c.x,
        y: CY + (((sy - H / 2 - st.y) / kk + c.y) - CY) / vs
      };
    }

    function resize() {
      var rect = canvas.getBoundingClientRect();
      W = Math.max(280, Math.round(rect.width));
      H = Math.max(320, Math.round(rect.height));
      if (graph) {
        var b = graph.bounds, bw = b.x1 - b.x0, bh = b.y1 - b.y0;
        var want = (bw * H) / Math.max(1, W * bh);
        vs = Math.max(1, Math.min(1.9, want));
      } else vs = 1;
      canvas.width = Math.floor(W * dpr);
      canvas.height = Math.floor(H * dpr);
      draw(true);
    }

    /* ---------- drawing ---------- */

    function draw(force) {
      readColors();
      if (!graph) return;
      var ease = calm ? 1 : 0.16;
      var moving = false;
      if (Math.abs(st.tzoom - st.zoom) > 0.0005) { st.zoom += (st.tzoom - st.zoom) * ease; moving = true; }
      else st.zoom = st.tzoom;
      if (st.animate) {
        st.x += (st.tx - st.x) * ease; st.y += (st.ty - st.y) * ease;
        moving = true;
        if (Math.abs(st.tx - st.x) < 0.5 && Math.abs(st.ty - st.y) < 0.5) { st.x = st.tx; st.y = st.ty; st.animate = false; }
      }

      var lod = st.zoom > 4 ? 'Courses & sub-tracks' : st.zoom > 1.7 ? 'Sub-tracks' : 'Disciplines';
      if (lod !== st.lod) { st.lod = lod; if (lodEl) lodEl.textContent = lod; }

      var kk = k();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      var g = ctx.createRadialGradient(W / 2, H / 2, 30, W / 2, H / 2, Math.max(W, H) * 0.8);
      g.addColorStop(0, '#0A1327');
      g.addColorStop(1, '#04070E');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);

      // dust that draws the silhouette
      ctx.fillStyle = '#8FB4FF';
      var step = W < 560 ? 9 : 6;
      ctx.globalAlpha = 0.085;
      for (var dx = CX - RX - 10; dx < CX + RX + 10; dx += step) {
        for (var dy = CY - RY - 10; dy < CY + RY + 90; dy += step) {
          if (!inBrain(dx + ((Math.round(dy / step)) % 2) * 3, dy)) continue;
          var p = toScreen(dx, dy);
          if (p.x < 0 || p.y < 0 || p.x > W || p.y > H) continue;
          ctx.fillRect(p.x, p.y, 1, 1);
        }
      }
      ctx.globalAlpha = 1;

      // outline: two hemispheres, the fissure, the cerebellum
      ctx.save();
      ctx.strokeStyle = 'rgba(150,190,255,0.30)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 5]);
      function ell(x, y, rx, ry) {
        var c = toScreen(x, y);
        ctx.beginPath(); ctx.ellipse(c.x, c.y, rx * kk, ry * kk, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ell(CX, CY, RX, RY);
      ell(CX, CY + 214, 128, 56);
      var top = toScreen(CX, CY - RY + 6), bot = toScreen(CX, CY + 200);
      ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(bot.x, bot.y); ctx.stroke();
      ctx.restore();

      [[-1, CX - 168], [1, CX + 168]].forEach(function (h) {
        var c = toScreen(h[1], CY);
        var rad = 250 * kk;
        var glow = ctx.createRadialGradient(c.x, c.y, rad * 0.12, c.x, c.y, rad);
        glow.addColorStop(0, 'rgba(46,96,196,0.16)');
        glow.addColorStop(1, 'rgba(20,40,90,0)');
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(c.x, c.y, rad, 0, Math.PI * 2); ctx.fill();
      });

      var selNode = st.sel >= 0 ? graph.nodes[st.sel] : null;

      // filaments
      for (var e = 0; e < graph.edges.length; e++) {
        var ea = graph.nodes[graph.edges[e][0]], eb = graph.nodes[graph.edges[e][1]];
        var hot = selNode && ea.field === selNode.field;
        var p1 = toScreen(ea.x, ea.y), p2 = toScreen(eb.x, eb.y);
        ctx.strokeStyle = hot ? 'rgba(120,170,255,0.26)' : 'rgba(80,120,210,0.13)';
        ctx.lineWidth = hot ? 0.9 : 0.6;
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      }

      // nodes, smallest first so the anchors sit on top
      var order = ['track', 'course', 'opp', 'job', 'subtrack', 'field'];
      var grow = Math.min(1.7, Math.max(0.8, kk * 1.05));
      var nodes = graph.nodes;
      if (!sxArr || sxArr.length !== nodes.length) { sxArr = new Float32Array(nodes.length); syArr = new Float32Array(nodes.length); }
      for (var oi = 0; oi < order.length; oi++) {
        var kind = order[oi];
        // the thousands of course and internship dots go down as one path per alpha step:
        // ten thousand beginPath/fill pairs per frame was the single most expensive thing here
        if (kind === 'course' || kind === 'opp' || kind === 'job') {
          var groups = {}, gkeys = [];
          var rr0 = Math.max(0.55, (kind === 'opp' ? 1.7 : kind === 'job' ? 1.5 : 1.05) * grow);
          for (var ci = 0; ci < nodes.length; ci++) {
            var cn = nodes[ci];
            if (cn.kind !== kind) continue;
            var cp = place(cn);
            sxArr[ci] = cp.x; syArr[ci] = cp.y;
            if (cp.x < -20 || cp.y < -20 || cp.x > W + 20 || cp.y > H + 20) continue;
            var cdim = selNode ? (cn.field === selNode.field ? 1 : 0.26) : 1;
            if (st.faculty && cn.__fac && !cn.__fac[st.faculty]) cdim = Math.min(cdim, 0.2);
            var ckey = cdim.toFixed(2);
            if (!groups[ckey]) { groups[ckey] = []; gkeys.push(ckey); }
            groups[ckey].push(ci);
          }
          for (var gk = 0; gk < gkeys.length; gk++) {
            var gkey = gkeys[gk], glist = groups[gkey];
            ctx.globalAlpha = parseFloat(gkey) * (kind === 'course' ? 0.92 : 1);
            ctx.fillStyle = COLORS[kind];
            ctx.beginPath();
            for (var gi = 0; gi < glist.length; gi++) {
              var gx = sxArr[glist[gi]], gy = syArr[glist[gi]];
              ctx.moveTo(gx + rr0, gy);
              ctx.arc(gx, gy, rr0, 0, Math.PI * 2);
            }
            ctx.fill();
          }
          ctx.globalAlpha = 1;
          continue;
        }
        for (var i = 0; i < nodes.length; i++) {
          var n = nodes[i];
          if (n.kind !== kind) continue;
          var pn = place(n);
          sxArr[i] = pn.x; syArr[i] = pn.y;
          if (pn.x < -20 || pn.y < -20 || pn.x > W + 20 || pn.y > H + 20) continue;
          var dim = selNode ? (n.field === selNode.field ? 1 : 0.26) : 1;
          if (st.faculty && n.__fac && !n.__fac[st.faculty]) dim = Math.min(dim, 0.2);
          var isHov = i === st.hover;
          var r = n.kind === 'field' ? ((n.empty && W < NARROW) ? 2.4 : 4.2) : n.kind === 'subtrack' ? 2.6 : n.kind === 'track' ? 1.9 : n.kind === 'opp' ? 1.7 : 1.05;
          var pulse = (n.kind === 'field' || n.kind === 'subtrack') ? 1 + 0.1 * Math.sin(Date.now() / 700 + n.x) : 1;
          ctx.globalAlpha = dim * (n.kind === 'course' ? 0.92 : 1);
          ctx.beginPath();
          ctx.arc(pn.x, pn.y, Math.max(0.55, r * pulse * grow) * (isHov ? 2.1 : 1), 0, Math.PI * 2);
          ctx.fillStyle = isHov ? '#FFFFFF' : COLORS[n.kind];
          ctx.fill();
          if (i === st.sel) {   // the point he opened wears a ring
            var ring = Math.max(10, Math.max(0.55, r * pulse * grow) + 7);
            ctx.globalAlpha = 1;
            ctx.beginPath(); ctx.arc(pn.x, pn.y, ring, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 2; ctx.stroke();
            ctx.globalAlpha = 0.6;
            ctx.beginPath(); ctx.arc(pn.x, pn.y, ring + 5, 0, Math.PI * 2);
            ctx.strokeStyle = COLORS[n.kind]; ctx.lineWidth = 1.5; ctx.stroke();
            ctx.globalAlpha = dim;
          }
          if (n.kind === 'field' || n.kind === 'subtrack') {
            ctx.globalAlpha = dim * 0.22;
            ctx.beginPath();
            ctx.arc(pn.x, pn.y, (n.kind === 'field' ? 13 : 7) * (isHov ? 1.5 : 1), 0, Math.PI * 2);
            ctx.fillStyle = COLORS[n.kind];
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
      }

      // labels with leader ticks, collision-managed
      var hov = st.hover >= 0 ? nodes[st.hover] : null;
      var focus = hov || selNode;
      var boxes = [];
      var tipBox = null;
      var area = { x0: 8, y0: 8, x1: W - 8, y1: H - 8 };
      if (panel && !panel.hidden) {
        if (W < 760) area.y1 = Math.max(70, panel.offsetTop - 8);
        else area.x1 = Math.max(160, panel.offsetLeft - 10);
      }
      if (hov) {
        var hp = toScreen(hov.x, hov.y);
        tipBox = { x: hp.x - 6, y: hp.y - 6, w: 300, h: 100 };
      }
      function hitsTip(b) {
        return !!tipBox && !(b.x + b.w < tipBox.x || b.x > tipBox.x + tipBox.w || b.y + b.h < tipBox.y || b.y > tipBox.y + tipBox.h);
      }
      function put(text, x, y, color, size, weight, align) {
        ctx.font = (weight || 600) + ' ' + size + 'px Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
        var w = ctx.measureText(text).width;
        var bx = align === 'center' ? x - w / 2 : x;
        if (w + 14 > (area.x1 - area.x0)) return false;
        bx = Math.max(area.x0 + 4, Math.min(area.x1 - w - 4, bx));
        var box = { x: bx - 6, y: y - size - 2, w: w + 12, h: size + 8 };
        if (box.x < area.x0 || box.y < area.y0 || box.x + box.w > area.x1 || box.y + box.h > area.y1) return false;
        for (var bi = 0; bi < boxes.length; bi++) {
          var b = boxes[bi];
          if (!(box.x + box.w < b.x || box.x > b.x + b.w || box.y + box.h < b.y || box.y > b.y + b.h)) return false;
        }
        if (hitsTip(box)) return false;
        boxes.push(box);
        ctx.fillStyle = 'rgba(4,8,16,0.78)';
        ctx.fillRect(box.x, box.y, box.w, box.h);
        ctx.fillStyle = color;
        ctx.textAlign = 'left';
        ctx.fillText(text, bx, y);
        return true;
      }

      // field labels: the whole set on a wide stage, the largest few on a phone
      // field labels, decluttered: populated fields first, by weight; an empty field is
      // named only when it is hovered or pressed; a label that will not fit is dropped
      var fieldList = [];
      nodes.forEach(function (n, i) {
        if (n.kind !== 'field') return;
        var weight = weightOf(n.ref);
        var active = focus && focus.field === n.field;
        if (weight === 0 && !active) return;
        fieldList.push({ n: n, weight: weight, active: active });
      });
      fieldList.sort(function (a, b) { return (b.active ? 1 : 0) - (a.active ? 1 : 0) || b.weight - a.weight; });
      if (W < 560) fieldList = fieldList.slice(0, 7);
      fieldList.forEach(function (item) {
        var n = item.n;
        var p = toScreen(n.x, n.y);
        var label = n.name.replace(/,.*/, '');
        var ly = p.y - 30 * Math.min(1.2, Math.max(0.75, kk));
        var col = item.active ? '#FFFFFF' : 'rgba(222,233,255,0.94)';
        var size = W < 560 ? 11 : 12;
        var placed = false;
        for (var attempt = 0; attempt < 4 && !placed; attempt++) {
          var yy = ly + (attempt === 1 ? -18 : attempt === 2 ? 18 : attempt === 3 ? -36 : 0);
          var tx = p.x;
          ctx.font = '700 ' + size + 'px Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
          var tw = ctx.measureText(label).width;
          tx = Math.max(area.x0 + 4 + tw / 2, Math.min(area.x1 - 4 - tw / 2, tx));
          if (put(label, tx, yy, col, size, 700, 'center')) {
            ctx.strokeStyle = 'rgba(150,185,255,0.28)';
            ctx.lineWidth = 0.8;
            ctx.beginPath(); ctx.moveTo(p.x, p.y - 6); ctx.lineTo(tx, yy + 4); ctx.stroke();
            placed = true;
          }
        }
      });

      // sub-track labels once the map is open
      if (kk > 1.5 || focus) {
        nodes.forEach(function (n) {
          if (n.kind !== 'subtrack') return;
          if (selNode && n.field !== selNode.field) return;
          var p = toScreen(n.x, n.y);
          if (p.x < 0 || p.y < 0 || p.x > W || p.y > H) return;
          if (!(kk > 1.9) && !(focus && focus.field === n.field)) return;
          if (hov && focus && focus.field !== n.field) return;
          put(n.name, p.x + 6, p.y + 12, 'rgba(206,222,255,0.9)', 10.5, 500);
        });
      }

      // the nearest names around whatever is in focus
      if (focus) {
        var fp = toScreen(focus.x, focus.y);
        nodes.map(function (n, i) { var q = place(n); return { n: n, i: i, d: Math.hypot(q.x - fp.x, q.y - fp.y) }; })
          .filter(function (o) { return o.i !== st.hover && (o.n.kind === 'track' || o.n.kind === 'course' || o.n.kind === 'opp' || o.n.kind === 'job'); })
          .sort(function (a, b) { return a.d - b.d; })
          .slice(0, kk > 3 ? 12 : 7)
          .forEach(function (o) {
            if (o.d > 170) return;
            var p = toScreen(o.n.x, o.n.y);
            var nm2 = String(o.n.name);
            put(nm2.length > 40 ? nm2.slice(0, 39) + '…' : nm2, p.x + 5, p.y - 4,
              o.n.kind === 'course' ? 'rgba(150,240,205,0.92)' : o.n.kind === 'opp' ? 'rgba(255,205,130,0.92)' : o.n.kind === 'job' ? 'rgba(255,160,150,0.92)' : 'rgba(190,208,242,0.85)',
              9.5, 400);
          });
      }

      // draw on demand: a gesture or an eased camera keeps the loop alive, then it stops.
      // nothing is scheduled while the map is off screen or the tab is in the background.
      if (moving && visible && !document.hidden) requestAnimationFrame(function () { draw(false); });
    }

    /* ---------- hit test ---------- */

    // exposed so the palette observer can repaint the map after a theme or palette switch
    window.hytGalaxyRepaint = function () { try { draw(true); } catch (e) {} };
    function hit(mx, my) {
      var nodes = graph.nodes, best = -1, bd = touchMode ? 32 : 24;
      var cached = sxArr && sxArr.length === nodes.length;
      for (var i = 0; i < nodes.length; i++) {
        var n = nodes[i];
        var d = cached ? Math.hypot(sxArr[i] - mx, syArr[i] - my) : (function () { var p = toScreen(n.x, n.y); return Math.hypot(p.x - mx, p.y - my); })();
        var boost = n.kind === 'field' ? 8 : n.kind === 'subtrack' ? 5 : n.kind === 'track' ? 2 : 0;
        if (d - boost < bd) { bd = d - boost; best = i; }
      }
      return best;
    }

    /* ---------- panel ---------- */

    function esc(s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    }

    // a count over a list has to match the list: show the rows, and if there are more than the
    // panel can hold, close it with the real remainder rather than stopping mid-list
    function capped(arr, max) {
      var out = arr.slice(0, max);
      if (arr.length > max) out.push('and ' + num(arr.length - max) + ' more');
      return out;
    }

    function enrol(c) { var v = Number(c && c.enrolledCount); return isFinite(v) ? v : 0; }
    function enrolOf(fam) { return (fam.items || []).reduce(function (a, c) { return a + enrol(c); }, 0); }
    function byEnrol(arr, f) { return arr.slice().sort(function (a, b) { return f(b) - f(a); }); }

    var KIND_LABEL = { field: 'Discipline', subtrack: 'Sub-track', track: 'Track group', course: 'Course', opp: 'Internship', job: 'Job' };

    /* A track group names a track value the catalog carries, so the sheet can open it on the
     * courses page the way the filter rail does. The map sits on the home page; the courses page is
     * a sibling of it, and a sibling of the pages/ folder. */
    function coursesHref(slug) {
      var base = /\/pages\//.test(location.pathname) ? 'courses.html' : 'pages/courses.html';
      return base + '?track=' + encodeURIComponent(slug);
    }
    function providerNameOf(row) { return String(row.provider || row.platform || '').trim(); }
    function providersIn(fams) {
      var count = {}, order = [];
      fams.forEach(function (fam) {
        (fam.items || []).forEach(function (row) {
          var name = providerNameOf(row);
          if (!name) return;
          if (!count[name]) { count[name] = 0; order.push(name); }
          count[name]++;
        });
      });
      return order.map(function (name) { return { name: name, courses: count[name] }; })
        .sort(function (a, b) { return b.courses - a.courses; });
    }
    /* who teaches this corner of the map: three names and the size of the field behind them */
    function providerLine(fams) {
      var list = providersIn(fams);
      if (!list.length) return '';
      var names = list.slice(0, 3).map(function (p) { return p.name; });
      var rest = list.length - names.length;
      return 'Taught by ' + names.join(', ') + (rest > 0 ? ' and ' + num(rest) + ' more' : '') +
        ' · ' + num(list.length) + (list.length === 1 ? ' provider' : ' providers') + '.';
    }
    /* the rows the sheet lists, each one openable: a title with no way out of the map is where the
     * detail had been cut too far */
    function trackRows(fams, max) {
      var sorted = byEnrol(fams, enrolOf);
      var out = sorted.slice(0, max).map(function (fam) {
        return {
          label: fam.label + ' · ' + num(fam.courses) + (fam.courses === 1 ? ' course' : ' courses'),
          href: coursesHref(fam.slug)
        };
      });
      if (sorted.length > max) out.push('and ' + num(sorted.length - max) + ' more, each its own point on the map');
      return out;
    }

    function panelFor(n) {
      var rows = [];
      var fieldName = n.parent ? n.parent.name : (n.ref && n.ref.name) || '';
      if (n.kind === 'field') {
        var f = n.ref;
        var subEnrol = {};
        f.families.forEach(function (fam) {
          if (!fam.subTrack) return;
          subEnrol[fam.subTrack.id] = (subEnrol[fam.subTrack.id] || 0) + enrolOf(fam);
        });
        var subs = capped(byEnrol(f.subTracks, function (s) { return subEnrol[s.id] || 0; })
          .map(function (s) { return s.name; }), 9);
        var fams = trackRows(f.families, 8);
        if (subs.length) rows = subs;
        else rows = fams;
        var isGeneral = f.id === '__general';
        var sub = plural(f.courses, 'course') + ' in ' + plural(f.families.length, 'track group') +
          ' from ' + plural(providersIn(f.families).length, 'provider');
        if (isGeneral) {
          sub = plural(f.courses, 'course') + ' that ' + (f.courses === 1 ? 'names' : 'name') +
            ' no discipline in the source data · ' + plural(f.locs, 'Arabic-language course') + ' that ' +
            (f.locs === 1 ? 'matches' : 'match') + ' no catalog course';
        } else if (weightOf(f) === 0) {
          sub = 'No courses in the catalog yet';
        } else if (f.jobs) {
          sub += ' · ' + num(f.jobs) + (f.jobs === 1 ? ' job' : ' jobs') + ' on the map';
        }
        return {
          kind: 'field', kindLabel: isGeneral ? 'No discipline' : 'Discipline',
          title: f.name, sub: sub, list: rows,
          listLabel: subs.length ? 'Sub-tracks in this discipline' : 'Track groups in this discipline',
          note: isGeneral
            ? 'These courses carry no discipline in the source data: their faculty value is "general" or empty and their track names no discipline either. They are drawn here rather than guessed into a discipline, and nothing on this page claims they belong to one.'
            : ('tracks-hierarchy.json lists ' + num(f.tracks) + ' tracks for this discipline. The catalog carries ' +
               num(f.families.length) + ' track group' + (f.families.length === 1 ? '' : 's') + ' of its own here.' +
               (subs.length ? ' The sub-tracks listed are the hierarchy\'s own grouping.' : '') +
               (providerLine(f.families) ? ' ' + providerLine(f.families) : '')),
          zoomable: true
        };
      }
      if (n.kind === 'subtrack') {
        var st = n.ref, pf = n.parent;
        var inSub = pf.families.filter(function (fam) { return fam.subTrack && fam.subTrack.id === st.id; });
        var cnt = inSub.reduce(function (a, fam) { return a + fam.courses; }, 0);
        // a sub-track the catalog never matched is not a zero to parade: it says so once and
        // claims nothing about courses it does not have
        var emptySub = !inSub.length;
        return {
          kind: 'subtrack', title: st.name,
          sub: emptySub ? pf.name
            : pf.name + ' · ' + plural(cnt, 'course') + ' in ' + plural(inSub.length, 'track group') +
              ' from ' + plural(providersIn(inSub).length, 'provider'),
          list: emptySub ? [] : trackRows(inSub, 8),
          listLabel: 'Track groups in this sub-track',
          note: emptySub
            ? 'No track group in the catalog is matched to this sub-track, so this sheet claims nothing about it.'
            : providerLine(inSub),
          zoomable: true
        };
      }
      if (n.kind === 'track') {
        var fam = n.ref, ff = n.parent;
        return {
          kind: 'track', title: fam.label,
          sub: ff.name + ' · ' + plural(fam.courses, 'course') + ' from ' + plural(providersIn([fam]).length, 'provider'),
          list: capped(byEnrol(fam.items, enrol).map(function (c) { return c.title; }), 6),
          listLabel: 'Courses in this track group',
          note: 'catalog key: ' + fam.slug, zoomable: true,
          url: coursesHref(fam.slug), urlLabel: 'Open all ' + num(fam.courses) + ' on the courses page'
        };
      }
      if (n.kind === 'course') {
        var r = n.ref;
        // the catalog labels a guided project by its own type field; the map says so rather than
        // calling it a course and leaving 161 points wearing a word the data does not use
        var guided = String(r.type || '').trim().toLowerCase() === 'guided project';
        var parts = [(n.family ? n.family.label : ''), fieldName, r.level || '', r.duration || ''].filter(Boolean);
        if (n.loc) parts = ['Arabic-language course', r.language || 'Arabic', fieldName].filter(Boolean);
        var localised = r.__locs || 0;
        if (localised) parts.push(num(localised) + (localised === 1 ? ' Arabic-language course' : ' Arabic-language courses'));
        return {
          kind: 'course', title: r.title || '', kindLabel: guided ? 'Guided project' : 'Course',
          sub: r.provider || r.platform || '',
          list: [], note: parts.join(' · '),
          url: r.enrollmentUrl || '', urlLabel: 'Open the course', zoomable: false
        };
      }
      if (n.kind === 'job') {
        var jb = n.ref;
        var jbits = [fieldName, window.HYT_PLACE ? window.HYT_PLACE(jb.location || '') : (jb.location || ''),
          jb.employment_type || '', jb.experience_level || ''].filter(Boolean);
        return {
          kind: 'job', title: jb.title || '', kindLabel: 'Job',
          sub: jb.company || '',
          list: [],
          /* the field is the map's reading of the posting's own words, not a column of the file,
             so the sheet says which words it read it from instead of implying the row carried it */
          note: jbits.join(' · ') + (jb.posted_date ? ' · posted ' + longDay(jb.posted_date) : '') +
            ' · field read from the posting’s own words',
          url: jb.apply_url || jb.landed_url || '', urlLabel: 'Open the job', zoomable: false
        };
      }
      var o = n.ref;
      return {
        kind: 'opp', title: o.title || '',
        sub: o.orgName || '',
        list: [],
        note: [fieldName, window.HYT_PLACE ? window.HYT_PLACE(o.location || '') : (o.location || ''), o.term || ''].filter(Boolean).join(' · '),
        url: o.applyUrl || '', urlLabel: 'Open the internship', zoomable: false
      };
    }

    function showPanel(n) {
      if (!panel) return;
      if (!n) { panel.hidden = true; panel.innerHTML = ''; if (live) live.textContent = ''; return; }
      var d = panelFor(n);
      var html = '<span class="hyt-gx-kind hyt-gx-k-' + d.kind + '">' + esc(d.kindLabel || KIND_LABEL[d.kind]) + '</span>' +
        '<h4>' + esc(d.title) + '</h4>' +
        '<p>' + esc(d.sub) + '</p>';
      if (d.list && d.list.length) {
        html += '<span class="hyt-gx-panel-label">' + esc(d.listLabel) + '</span><ul>' +
          d.list.map(function (x) {
            if (x && typeof x === 'object' && x.href) {
              return '<li><a class="hyt-gx-panel-link hyt-gx-panel-link--row" href="' + esc(x.href) + '">' + esc(x.label) + '</a></li>';
            }
            return '<li>' + esc(x) + '</li>';
          }).join('') + '</ul>';
      }
      if (d.note) html += '<span class="hyt-gx-panel-note">' + esc(d.note) + '</span>';
      if (d.url) html += '<a class="hyt-gx-panel-link" href="' + esc(d.url) + '" target="_blank" rel="noopener">' + esc(d.urlLabel) + ' →</a>';
      html += '<button type="button" data-gx-close>Close</button>';
      panel.innerHTML = html;
      panel.hidden = false;
      var close = panel.querySelector('[data-gx-close]');
      if (close) close.addEventListener('click', function () { select(-1); reset(); });
      if (live) live.textContent = (d.kindLabel || KIND_LABEL[d.kind]) + ': ' + d.title + '. ' + d.sub;
    }

    function showTip(n, mx, my) {
      if (!tip) return;
      if (!n) { tip.hidden = true; return; }
      var d = panelFor(n);
      tip.innerHTML = '<span class="hyt-gx-kind hyt-gx-k-' + d.kind + '">' + esc(d.kindLabel || KIND_LABEL[d.kind]) + '</span>' +
        '<b>' + esc(d.title) + '</b>' +
        (d.sub ? '<span>' + esc(d.sub) + '</span>' : '') +
        (d.kind === 'course' || d.kind === 'opp' ? '' : (d.note ? '<em>' + esc(d.note) + '</em>' : ''));
      tip.hidden = false;
      var tw = tip.offsetWidth || 240, th = tip.offsetHeight || 60;
      var left = Math.min(mx + 16, W - tw - 8);
      var top = Math.min(my + 14, H - th - 8);
      tip.style.left = Math.max(8, left) + 'px';
      tip.style.top = Math.max(8, top) + 'px';
    }

    function setCrumbs(n) {
      if (!crumbs) return;
      var trail = '<button type="button" class="hyt-gx-crumb" data-gx-home>Whole map</button>';
      if (n) {
        if (n.parent && n.kind !== 'field') trail += '<span class="hyt-gx-sep">›</span><button type="button" class="hyt-gx-crumb" data-gx-up>' + esc(n.parent.name.replace(/,.*/, '')) + '</button>';
        if (n.kind !== 'field') {
          var nm = String(n.name);
          trail += '<span class="hyt-gx-sep">›</span><strong>' + esc(nm.length > 38 ? nm.slice(0, 37) + '…' : nm) + '</strong>';
        }
      }
      crumbs.innerHTML = '<span class="hyt-gx-dot"></span>' + trail;
      var home = crumbs.querySelector('[data-gx-home]');
      if (home) home.addEventListener('click', function () { select(-1); reset(); });
      var up = crumbs.querySelector('[data-gx-up]');
      if (up) up.addEventListener('click', function () { focusField(n.parent); });
    }

    /* ---------- selection & zoom ---------- */

    function select(i) {
      st.sel = i;
      var n = i >= 0 ? graph.nodes[i] : null;
      showPanel(n);
      setCrumbs(n);
      draw(true);
      if (n) revealPanel();
    }

    /* opening a point has to end with its name on screen, not just selected */
    function revealPanel() {
      if (!root || !panel || panel.hidden) return;
      var r = root.getBoundingClientRect();
      var vh = window.innerHeight || document.documentElement.clientHeight || 0;
      if (r.top < 0 || r.bottom > vh - 24) {
        try { root.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' }); }
        catch (err) { root.scrollIntoView(); }
      }
    }

    function zoomToNode(n, factor) {
      var c = mc();
      st.tzoom = Math.max(0.6, Math.min(9, Math.max(2.05, st.zoom * (factor || 1.5))));
      var kt = baseK() * st.tzoom;
      var targetY = W < 760 ? H * 0.24 : H / 2;
      st.tx = W / 2 - W / 2 - (n.x - c.x) * kt;
      st.ty = targetY - H / 2 - (stretchY(n.y) - c.y) * kt;
      st.animate = !calm;
      if (calm) { st.zoom = st.tzoom; st.x = st.tx; st.y = st.ty; }
      draw(true);
    }

    function focusField(f) {
      if (!graph || !f) return;
      for (var i = 0; i < graph.nodes.length; i++) {
        var n = graph.nodes[i];
        if (n.kind === 'field' && n.ref === f) { select(i); zoomToNode(n, 2.2); return; }
      }
    }

    function zoomAt(factor, mx, my) {
      var before = toWorld(mx, my);
      st.tzoom = Math.max(0.6, Math.min(9, st.zoom * factor));
      st.zoom = st.tzoom;              // anchored zoom is applied at once, not eased
      st.animate = false;
      var c = mc(), kk = baseK() * st.zoom;
      st.x = mx - W / 2 - (before.x - c.x) * kk;
      st.y = my - H / 2 - (before.y - c.y) * kk;
      st.tx = st.x; st.ty = st.y;
      draw(true);
    }

    function reset() {
      st.zoom = 0.92; st.tzoom = 0.92;
      st.x = 0; st.y = 0; st.tx = 0; st.ty = 0;
      st.animate = !calm;
      draw(true);
    }

    /* ---------- events ---------- */

    function localPoint(e) {
      var r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    canvas.addEventListener('pointermove', function (e) {
      var p = localPoint(e);
      if (pointers[e.pointerId] != null) pointers[e.pointerId] = p;
      if (pinch && Object.keys(pointers).length >= 2) {
        var ids = Object.keys(pointers);
        var a = pointers[ids[0]], b = pointers[ids[1]];
        var d = Math.hypot(a.x - b.x, a.y - b.y);
        var mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        if (pinch.d > 0) {
          zoomAt(d / pinch.d, mid.x, mid.y);
          st.x += mid.x - pinch.mid.x; st.y += mid.y - pinch.mid.y;
          st.tx = st.x; st.ty = st.y;
        }
        pinch = { d: d, mid: mid };
        return;
      }
      if (st.dragging) {
        st.moved = st.moved || Math.abs(p.x - st.px) + Math.abs(p.y - st.py) > (touchMode ? 12 : 3);
        st.x += p.x - st.px; st.y += p.y - st.py;
        st.px = p.x; st.py = p.y;
        st.tx = st.x; st.ty = st.y;
        draw(true);
        return;
      }
      var i = hit(p.x, p.y);
      if (i !== st.hover) {
        st.hover = i;
        showTip(i >= 0 ? graph.nodes[i] : null, p.x, p.y);
        canvas.style.cursor = i >= 0 ? 'pointer' : 'grab';
        draw(true);
      } else if (i >= 0) {
        showTip(graph.nodes[i], p.x, p.y);
      }
    });

    canvas.addEventListener('pointerdown', function (e) {
      var p = localPoint(e);
      pointers[e.pointerId] = p;
      if (Object.keys(pointers).length === 2) {
        var ids = Object.keys(pointers);
        var a = pointers[ids[0]], b = pointers[ids[1]];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
        st.dragging = false;
        return;
      }
      st.dragging = true; st.moved = false;
      touchMode = e.pointerType === 'touch' || e.pointerType === 'pen';
      st.px = p.x; st.py = p.y;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    });

    function endPointer(e) {
      var p = localPoint(e);
      delete pointers[e.pointerId];
      if (pinch && Object.keys(pointers).length < 2) pinch = null;
      if (!st.dragging) return;
      st.dragging = false;
      if (st.moved) return;
      var i = hit(p.x, p.y);
      if (i < 0) { select(-1); return; }
      select(i);
      zoomToNode(graph.nodes[i], graph.nodes[i].kind === 'course' || graph.nodes[i].kind === 'opp' ? 1.45 : 1.7);
    }
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', function (e) { delete pointers[e.pointerId]; pinch = null; st.dragging = false; });

    canvas.addEventListener('pointerleave', function () {
      st.hover = -1;
      showTip(null);
      draw(true);
    });

    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      var p = localPoint(e);
      var f = e.deltaY < 0 ? 1.15 : 0.87;
      if (e.ctrlKey) f = e.deltaY < 0 ? 1.3 : 0.77;
      zoomAt(f, p.x, p.y);
    }, { passive: false });

    canvas.addEventListener('keydown', function (e) {
      var step = 40;
      if (e.key === 'ArrowLeft') { st.x += step; st.tx = st.x; }
      else if (e.key === 'ArrowRight') { st.x -= step; st.tx = st.x; }
      else if (e.key === 'ArrowUp') { st.y += step; st.ty = st.y; }
      else if (e.key === 'ArrowDown') { st.y -= step; st.ty = st.y; }
      else if (e.key === '+' || e.key === '=') { zoomAt(1.2, W / 2, H / 2); return; }
      else if (e.key === '-' || e.key === '_') { zoomAt(0.83, W / 2, H / 2); return; }
      else if (e.key === '0' || e.key === 'Escape') { select(-1); reset(); return; }
      else if (e.key === 'Enter' && st.hover >= 0) { select(st.hover); zoomToNode(graph.nodes[st.hover]); return; }
      else return;
      e.preventDefault();
      draw(true);
    });

    if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
    window.addEventListener('resize', resize);

    /* ---------- boot ---------- */

    var base = root.getAttribute('data-base') || 'data/';
    if (base.charAt(base.length - 1) !== '/') base += '/';

    root.classList.add('is-loading');
    Promise.all([
      loadJSON(base + 'tracks-hierarchy.json'),
      /* The map places a row by its faculty and its track and prints its title; it never reads a
         description. frontend/data/catalogue-index.json carries those fields for all 34,454 rows at
         1.51 MB gzipped against the catalogue's 7.6 MB, so the front door no longer downloads the
         catalogue to draw a globe. A tree without the index falls back to the catalogue. */
      loadJSON(base + 'catalogue-index.json').then(rowsFromIndex).catch(function () {
        return loadJSON(base + 'courses-catalog.json');
      }),
      loadJSON(base + 'opportunities.json').catch(function () { return []; }),
      loadJSON(base + 'providers.json').catch(function () { return []; }),
      loadJSON(base + 'counts.json').catch(function () { return null; }),
      loadJSON(base + 'courses-arabic.json').catch(function () { return []; }),
      /* the live postings, drawn as the map's own level. It is the jobs page's own file, so it is
         the same 2,500 rows that page lists; a read that fails leaves the map with no red dots and
         the rest of it intact, which is why this one catches rather than failing the map. */
      loadJSON(base + 'jobs-live.json').catch(function () { return null; })
    ]).then(function (res) {
      var jobsFile = res[6];
      var jobRows = Array.isArray(jobsFile) ? jobsFile : ((jobsFile && jobsFile.jobs) || []);
      /* The strip says "N jobs", so it counts jobs: the rows the jobs page lists, not every row in
         its file. Thirteen postings in data/jobs-live.json are marked stale because their own page
         answered 404 or 410, and the jobs page leaves them out. One rule decides it - the store's
         HYT_CATALOG.usableJob, the same function jobs.js calls through usable() - so this strip, the
         courses strip and the jobs page cannot print three different numbers for one thing. */
      var usableJob = (window.HYT_CATALOG && typeof window.HYT_CATALOG.usableJob === 'function')
        ? window.HYT_CATALOG.usableJob : null;
      var jobs = usableJob ? jobRows.filter(function (j) { return usableJob(j); }) : jobRows;
      var model = buildModel(res[0], res[1] || [], res[2] || [], res[3] || [], res[4], res[5] || [], jobs);
      graph = buildGraph(model);
      annotateFaculties();
      root.classList.remove('is-loading');
      if (stats) {
        var c = model.counts;
        stats.innerHTML =
          '<span>' + num(c.fields) + ' disciplines in this map</span>' +
          '<span>' + num(c.courses) + ' catalog courses</span>' +
          /* the hint under this strip says how many of them have a course. The strip used to call
             all of them "providers in the catalog", which reads as a course count and is not one:
             1,156 of the 5,346 have a course row. The word the hint already uses is tracked. */
          '<span>' + num(c.providers) + ' providers tracked</span>' +
          '<span>' + num(c.opps) + ' internships</span>' +
          '<span>' + num(c.jobs) + ' jobs</span>';
      }
      var hint = root.querySelector('[data-gx-hint]');
      if (hint) {
        var cc = model.counts;
        /* The map draws every course row it counts: the catalogue's, each Arabic row, and the
           internships. This sentence names the split, and the total it adds up to, so a reader can
           check the drawing against the pill above instead of taking either on trust. */
        var coursePoints = 0;
        graph.nodes.forEach(function (n) { if (n.kind === 'course') coursePoints += 1; });
        /* The strip above this line already carries the counts, one label per kind of point. The
           sentence that used to sit here restated every one of them, and the audit measured it at
           83 words under a map a visitor is trying to read. One line now, and the numbers stay in
           the console line below for anyone checking the drawing. */
        /* The caption named the wrong thing. It said every dot was one catalogue row, and then
           printed 11,878 beside a catalogue of 10,121: the other 1,757 are the Arabic-language
           catalogue's own rows, which this map also draws. A reader who added up the strip above
           could not make the two agree, and the sentence they were told to trust was the one that
           was wrong. It now names both parts and the total they make, so the drawing can be checked
           against the strip instead of taken on faith. */
        /* What a dot is, and nothing it is not: the totals are the caption's job, directly under
           the map, and repeating them here made the same four figures appear twice inside one
           section. */
        hint.innerHTML = 'Each dot is one course row. <b>' + num(coursePoints)
          + '</b> course points are drawn here, one for every row the figures above count.';
        /* The subtitle above the map names the same two parts as the caption below it, from these
           counters rather than from copy: it said "the whole catalog on one map" and named no
           number at all while the caption named 10,121 and 1,757. One source, so the two lines
           cannot drift apart. */
        /* The subtitle's figures, from the template the i18n table holds: the words come from there so
           they can be translated, and the counters are substituted here so they stay live. Rendered
           again when the language changes, because a translated template has to be re-read. */
        const mapFigures = function () {
            const el = document.getElementById('hyt-map-figures');
            if (!el) return;
            const table = (typeof HYT_TRANSLATIONS !== 'undefined' && HYT_TRANSLATIONS.en) || {};
            const template = table.hunterSubFigures
                || 'It draws {courses} catalogue rows and {localizations} Arabic-language rows, each one a dot.';
            el.textContent = template
                .replace('{courses}', num(cc.courses))
                .replace('{localizations}', num(cc.localizations));
        };
        mapFigures();
        if (!window.__hytMapFiguresBound) {
            window.__hytMapFiguresBound = true;
            window.addEventListener('hyt:langChanged', mapFigures);
        }
        if (window.console && console.info) {
          console.info('[galaxy] ' + cc.courses + ' catalog courses + ' + cc.localizations +
            ' Arabic-language courses (' + cc.locMatched + ' hung on their course, ' + cc.locUnmatched +
            ' on General) = ' + cc.entries + ' course entries; ' + cc.opps + ' internships.');
        }
      }
      var countedEl = root.querySelector('[data-gx-counted]');
      if (countedEl) {
        /* Three of the strip's four counts are rows the export wrote in the run counts.json dates;
           the fourth, the disciplines, is tracks-hierarchy.json's own structure, and that file
           records no day. So the date is printed for what it covers and the one figure it cannot
           cover is named as undated rather than dated from a neighbour's stamp.

           Undated by design, settled 15 Dec 2026 - not a gap waiting for a field. A count of courses
           goes stale because providers add and remove them; the number of disciplines in a fixed
           hierarchy does not go stale between builds, so its day would tell a reader nothing they
           could act on. Stamping it would also mean re-running the one-time registry build that
           writes that file, which rewrites providers.json and both manifests on the way past. The
           three figures beside it are the ones whose day a reader can use, and they carry theirs. */
        var gen = res[4] && res[4].generated ? String(res[4].generated) : '';
        countedEl.hidden = false;
        countedEl.textContent = gen
          ? 'Catalogue figures counted ' + longDay(gen) + '. The discipline count comes from the map’s own structure, which carries no date.'
          : 'These figures carry no date: the file that dates the catalogue did not load.';
      }
      canvas.setAttribute('aria-label',
        'Discipline map: ' + model.counts.fields + ' disciplines, ' +
        model.counts.courses + ' courses, ' + model.counts.opps + ' internships and ' +
        model.counts.jobs + ' jobs. Press a point to name it.');
      resize();
      draw(true);
      // QA hook: does the point under the cursor stay under the cursor through a zoom?
    window.hytGalaxyAnchorTest = function (mx, my, f) {
      if (!graph) return null;
      var before = toWorld(mx, my);
      var iBefore = hit(mx, my);
      zoomAt(f || 1.5, mx, my);
      var after = toWorld(mx, my);
      var iAfter = hit(mx, my);
      return {
        mx: mx, my: my, factor: f || 1.5,
        before: { x: +before.x.toFixed(3), y: +before.y.toFixed(3) },
        after: { x: +after.x.toFixed(3), y: +after.y.toFixed(3) },
        drift: +Math.hypot(after.x - before.x, after.y - before.y).toFixed(4),
        nodeBefore: iBefore, nodeAfter: iAfter, sameNode: iBefore === iAfter,
        zoom: +st.zoom.toFixed(3)
      };
    };
    // screenshot / QA hooks: press a named node the way a click would
    window.hytGalaxySelect = function (needle, kind) {
      if (!graph) return false;
      var want = String(needle || '').toLowerCase();
      for (var i = 0; i < graph.nodes.length; i++) {
        var n = graph.nodes[i];
        if (kind && n.kind !== kind) continue;
        if (n.kind === 'course' || n.kind === 'opp' || n.kind === 'job') continue;
        var hitName = String(n.name || '').toLowerCase().indexOf(want) >= 0;
        var hitSlug = n.ref && String(n.ref.slug || '').toLowerCase() === want;
        if (hitName || hitSlug) { select(i); zoomToNode(n, 1.7); return true; }
      }
      return false;
    };
    window.hytGalaxySelectCourse = function (needle) {
      if (!graph) return false;
      var want = String(needle || '').toLowerCase();
      for (var i = 0; i < graph.nodes.length; i++) {
        var n = graph.nodes[i];
        if (n.kind !== 'course') continue;
        if (String(n.name || '').toLowerCase().indexOf(want) >= 0) { select(i); zoomToNode(n, 1.45); return true; }
      }
      return false;
    };
    /* QA hook: where the points of one level actually are, in page coordinates, so a screenshot can
       be sampled at the size a dot is drawn rather than at a swatch. Returns the drawn radius too,
       because "the two colours look the same" is a question about that radius and not about the
       hexes. */
    window.hytGalaxySamples = function (kind, max) {
      if (!graph) return null;
      max = max || 200;
      var rect = canvas.getBoundingClientRect();
      var out = [], kk = k();
      var grow = Math.min(1.7, Math.max(0.8, kk * 1.05));
      for (var i = 0; i < graph.nodes.length && out.length < max; i++) {
        var n = graph.nodes[i];
        if (n.kind !== kind) continue;
        var p = place(n);
        if (p.x < 2 || p.y < 2 || p.x > W - 2 || p.y > H - 2) continue;
        out.push({ x: +(rect.left + window.scrollX + p.x).toFixed(2), y: +(rect.top + window.scrollY + p.y).toFixed(2) });
      }
      var base = kind === 'opp' ? 1.7 : kind === 'job' ? 1.5 : kind === 'course' ? 1.05 : 0;
      return { kind: kind, count: out.length, radius_css: +(base * grow).toFixed(2), color: COLORS[kind], points: out };
    };
    // QA hook: how many points of each level the canvas is actually drawing
    window.hytGalaxyKindCounts = function () {
      if (!graph) return null;
      var out = {};
      graph.nodes.forEach(function (n) { out[n.kind] = (out[n.kind] || 0) + 1; });
      return out;
    };
    /* QA hook: the cost of one frame. draw(true) is the whole painted frame - the ground, the
       dust, the filaments, every point and the labels - so timing it is timing what a reader
       actually waits for when the map redraws. The first draw warms the path and is not counted. */
    window.hytGalaxyBench = function (n) {
      if (!graph) return null;
      n = Math.max(1, n || 30);
      draw(true);
      var t = [], i;
      for (i = 0; i < n; i++) {
        var t0 = performance.now();
        draw(true);
        t.push(performance.now() - t0);
      }
      t.sort(function (a, b) { return a - b; });
      var sum = t.reduce(function (a, b) { return a + b; }, 0);
      return {
        draws: n, mean_ms: +(sum / n).toFixed(2), median_ms: +t[Math.floor(n / 2)].toFixed(2),
        min_ms: +t[0].toFixed(2), max_ms: +t[n - 1].toFixed(2)
      };
    };
    window.hytGalaxyState = function () {
        return {
          fields: model.counts.fields, tracks: model.counts.families, subTracks: model.counts.subTracks,
          courses: model.counts.courses, placed: model.counts.placedCourses, entries: model.counts.entries,
          opps: model.counts.opps, jobs: model.counts.jobs, jobsOnGeneral: model.counts.jobsOnGeneral,
          jobsByField: model.counts.jobsByField, providers: model.counts.providers, nodes: graph.nodes.length,
          zoom: st.zoom, bounds: graph.bounds, unmatchedFaculty: model.unmatchedFaculty
        };
      };
    }).catch(function (err) {
      root.classList.remove('is-loading');
      root.classList.add('is-error');
      var box = root.querySelector('[data-gx-error]');
      if (box) {
        box.hidden = false;
        box.textContent = 'The catalog could not be read, so the map is empty rather than invented. (' + err.message + ')';
      }
      if (window.console && console.warn) console.warn('[galaxy]', err);
    });

    /* ---------- controls ---------- */

    var zin = root.querySelector('[data-gx-zoomin]');
    var zout = root.querySelector('[data-gx-zoomout]');
    var zreset = root.querySelector('[data-gx-reset]');
    if (zin) zin.addEventListener('click', function () { zoomAt(1.25, W / 2, H / 2); });
    if (zout) zout.addEventListener('click', function () { zoomAt(0.8, W / 2, H / 2); });
    if (zreset) zreset.addEventListener('click', function () { select(-1); reset(); });

    // the section's own dock and chips call these
    var CHIP = { 'cs-ai': 'ai-deeplearning', 'cs-cloud': 'cloud-devops', 'cs-sec': 'cybersecurity',
      'eng-mecha': 'engineering', 'bus-fintech': 'fintech', 'sci-bio': 'bioinformatics' };
    if (!window.hookQuickChip) {
      window.hookQuickChip = function (key, el) {
        var chips = document.querySelectorAll('.hunter-quick-chip');
        for (var i = 0; i < chips.length; i++) chips[i].classList.toggle('active', chips[i] === el);
        if (!key || key === 'all') { select(-1); reset(); return; }
        window.hytGalaxyFocus(CHIP[key] || key);
      };
    }
    if (!window.setHunterFaculty) {
      window.setHunterFaculty = function (faculty, el) {
        var pills = document.querySelectorAll('.dock-pill');
        for (var i = 0; i < pills.length; i++) pills[i].classList.toggle('active', pills[i] === el);
        if (!faculty || faculty === 'all') { select(-1); reset(); return; }
        filterFaculty(faculty);
      };
    }
    if (!window.handleHunterSearch) {
      window.handleHunterSearch = function (q) {
        var s = String(q || '').trim();
        if (s.length < 2) return;
        window.hytGalaxyFocus(s);
      };
    }
    // the page's dock passes its own ids; accept those and the catalog's faculty values
    var FAC_ALIAS = {
      computing: 'computers-ai', 'computing-ai': 'computers-ai', computers: 'computers-ai',
      'computer-science': 'computers-ai', 'pure-science': 'science', 'pure-applied-sciences': 'science',
      cyberlaw: 'law', 'cyber-law': 'law', 'business-fintech': 'business'
    };
    function facOf(slug) {
      var w = norm(slug);
      return FAC_ALIAS[w] || w;
    }
    function annotateFaculties() {
      if (!graph) return;
      /* A field's set of faculties is the same for every node that hangs off it, and this pass was
         computing it per node: a job node has no faculty of its own, so it walked its field's whole
         catalogue - 2,480 jobs over ~36,000 rows, 89 million steps. Measured on 22 December, that
         was 1,697 ms of a 1,791 ms pass. It is computed once per field now and shared by the nodes
         that hang off it, which is safe because nothing writes to a node's set after this pass -
         the only readers are the dimming checks and the faculty filter, and both only look. */
      var fieldSets = Object.create(null);
      function facultiesOfField(pf) {
        if (!pf) return Object.create(null);
        var key = String(pf.id || pf.name || '');
        if (fieldSets[key]) return fieldSets[key];
        var set = Object.create(null);
        (pf.families || []).forEach(function (fam) {
          (fam.items || []).forEach(function (c) { if (c.faculty) set[c.faculty] = 1; });
        });
        fieldSets[key] = set;
        return set;
      }
      graph.nodes.forEach(function (n) {
        var set;
        if (n.kind === 'course' || n.kind === 'opp') {
          set = Object.create(null);
          if (n.ref && n.ref.faculty) set[n.ref.faculty] = 1;
        } else if (n.kind === 'track') {
          set = Object.create(null);
          (n.ref.items || []).forEach(function (c) { if (c.faculty) set[c.faculty] = 1; });
        } else {
          set = facultiesOfField(n.kind === 'field' ? n.ref : n.parent);
        }
        n.__fac = set;
      });
    }
    function filterFaculty(slug) {
      if (!graph) return;
      var want = (slug && norm(slug) !== 'all') ? facOf(slug) : null;
      st.faculty = want;
      annotateFaculties();
      if (!want) { select(-1); reset(); return; }
      var best = -1, bestN = 0;
      graph.nodes.forEach(function (n, i) {
        if (n.kind !== 'field' || !n.__fac[want]) return;
        var c = 0;
        n.ref.families.forEach(function (fam) {
          (fam.items || []).forEach(function (x) { if (x.faculty === want) c++; });
        });
        if (c > bestN) { bestN = c; best = i; }
      });
      if (best >= 0) { select(best); zoomToNode(graph.nodes[best], 1.6); }
      else select(-1);
      draw(true);
    }
    window.hytGalaxyFilterFaculty = filterFaculty;

    window.hytGalaxyZoom = function (dir) { if (dir > 0) zoomAt(1.25, W / 2, H / 2); else zoomAt(0.8, W / 2, H / 2); };
    window.hytGalaxyReset = function () { select(-1); reset(); };
    window.hytGalaxyFocus = function (slug) {
      if (!graph) return;
      var want = norm(slug);
      var i, n;
      for (i = 0; i < graph.nodes.length; i++) {
        n = graph.nodes[i];
        if (n.kind === 'track' && norm(n.ref.slug) === want) { select(i); zoomToNode(n, 2.2); return; }
      }
      for (i = 0; i < graph.nodes.length; i++) {
        n = graph.nodes[i];
        if (n.kind === 'field' && norm(n.ref.id) === want) { select(i); zoomToNode(n, 2.2); return; }
      }
      var asFac = facOf(slug);
      for (i = 0; i < graph.nodes.length; i++) {
        if (graph.nodes[i].__fac && graph.nodes[i].__fac[asFac]) { filterFaculty(asFac); return; }
      }
    };
    window.hytHunter = window.hytHunter || {};
    window.hytHunter.filterFaculty = filterFaculty;
    window.hytHunter.focusTrack = function (id) { window.hytGalaxyFocus(CHIP[id] || id); };
    window.hytHunter.searchTrack = function (q) {
      var s = String(q || '').trim();
      if (s.length < 2 || !graph) return;
      var w = norm(s), i, n;
      for (i = 0; i < graph.nodes.length; i++) {
        n = graph.nodes[i];
        if (n.kind === 'track' && norm(n.ref.slug) === w) { select(i); zoomToNode(n, 2.2); return; }
      }
      for (i = 0; i < graph.nodes.length; i++) {
        n = graph.nodes[i];
        if (n.kind === 'field' && norm(n.ref.id) === w) { select(i); zoomToNode(n, 2.2); return; }
      }
      for (i = 0; i < graph.nodes.length; i++) {
        n = graph.nodes[i];
        if ((n.kind === 'course' || n.kind === 'track') && norm(n.name).indexOf(w) >= 0) { select(i); zoomToNode(n, 2.4); return; }
      }
    };
    window.hytHunter.zoomIn = function () { zoomAt(1.25, W / 2, H / 2); };
    window.hytHunter.zoomOut = function () { zoomAt(0.8, W / 2, H / 2); };
    window.hytHunter.resetView = function () { select(-1); reset(); };
    window.hytHunter.shuffleTrack = function () {
      if (!graph) return;
      var pool = graph.nodes.filter(function (n) { return n.kind === 'track'; });
      if (!pool.length) return;
      var n = pool[Math.floor(Math.random() * pool.length)];
      select(graph.nodes.indexOf(n));
      zoomToNode(n, 2.2);
    };
  }

  function boot() {
    var roots = document.querySelectorAll('[data-hyt-galaxy]');
    for (var i = 0; i < roots.length; i++) mount(roots[i]);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.HYTGALAXY = { mount: mount };
})(window, document);
