# -*- coding: utf-8 -*-
"""Build frontend/data/track-ladders.json: five layers per family, three or four nodes a layer."""
import json, os, re, sys
# defs.py and ontopic.py sit next to this file, so a plain import finds them: this is run as
# `python3 scripts/roadmap/build.py`, which puts the script's own directory first on sys.path.
from defs import FAMILIES, LAYERS, ANCHORS
from ontopic import ONT

# The repository root, from this file's own location: this script runs from the repo on every
# machine, and a path written for one of them reads nothing anywhere else.
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CAT = json.load(open(f'{ROOT}/frontend/data/courses-catalog.json'))
NEIGHBOURS = json.load(open(f'{ROOT}/scripts/roadmap/neighbours.json')).get('courses', {})
CAT_BY_ID = {str(c.get('id')): c for c in CAT}

NOT_A_COURSE = re.compile(
    r"\b(bachelor|master of|master in|master'?s|masters|m[aá]ster|mestrado|phd|doctor of|doctora|"
    r"diplomado|diploma in|m\. ?ed|associate degree|graduate certificate|b\.?sc|m\.?sc|mba|pgdm|hons|"
    r"oferta|estudios de|admisi[oó]n|admission|tuition|open day|exam prep|test prep|esame|"
    r"learning cent(er|re)|professional services|career explorer|explore the)\b", re.I)
BAD_PROVIDER = re.compile(r"veterin|nzerekore|madura state|djillali|tifariti|q1784748", re.I)
GENERIC = {"online learning", "professional services", "explore the learning center", "learning centre",
           "distance learning +", "learning center", "courses"}
FUNC = set('the to for of and with in on how what why your you using from at by or is are as into about that this it its'.split())
FOUND = re.compile(r"\b(introduction|intro|fundamentals?|basics?|foundations?|getting started|essentials?|101|first|beginner|hello|primer)\b", re.I)
ADV = re.compile(r"\b(advanced|expert|mastery|masterclass|beyond basics)\b", re.I)
NONLATIN = re.compile(r'[\u0400-\u04ff\u0590-\u05ff\u0600-\u06ff\u0900-\u097f\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]')

FORKS = {
 ('web', 'A framework'), ('cloud-devops', 'Cloud fundamentals'),
 ('global-languages', 'Start speaking'), ('design-practice', 'Make in a medium'),
 ('data-ai', 'Ship it'), ('cybersecurity', 'Security in the cloud'),
 ('engineering', 'Energy and structures'), ('design', 'The tools'),
 ('humanities', 'Culture and society'), ('science', 'Life and earth'),
 ('general', 'Use a computer well'), ('business', 'Lead people'),
 ('web-development', 'The server'), ('networking', 'Switching and routing'),
 ('agriculture', 'Farming practice'), ('mechanical-engineering', 'Model it'),
 ('electrical-engineering', 'Embedded hardware'), ('civil-engineering', 'Infrastructure'),
 ('mobile', 'Build a screen'), ('education', 'Teach online'),
}


def english(c):
    return (c.get('language') or '').strip().lower() == 'english'


def usable(c):
    t = (c.get('title') or '').strip()
    if not english(c) or not (c.get('provider') or '').strip(): return False
    if not ((c.get('enrollmentUrl') or '').strip() or (c.get('source_url') or '').strip()): return False
    if t.lower() in GENERIC or len(re.findall(r'[A-Za-z]{2,}', t)) == 0: return False
    if len(t) < 6: return False
    if NONLATIN.search(t): return False
    if any(ord(ch) > 127 for ch in t):
        words = re.findall(r"[A-Za-z']+", t.lower())
        if len(words) >= 3 and not (set(words[:6]) & FUNC): return False
    if BAD_PROVIDER.search(c.get('provider') or ''): return False
    return not NOT_A_COURSE.search(t)


def term_rx(t):
    # every term matches as a word, so "persona" never picks up "personal" and
    # "foundation" never picks up "Foundations of World Culture"
    body = re.escape(t) if re.fullmatch(r"[A-Za-z0-9+#. ]+", t) else t
    tail = r'\b' if re.search(r'[A-Za-z0-9]$', body) else ''
    return re.compile(r'\b(?:' + body + r')' + tail, re.I)


def score(c, node, first_layer):
    t = c.get('title') or ''
    s = 0
    if c.get('isFree') is True: s += 3
    if first_layer and FOUND.search(t): s += 5
    if ADV.search(t): s -= 6
    if len(t) > 80: s -= 2
    elif len(t) < 48: s += 1
    if FOUND.search(t): s += 1
    try:
        if re.search(node['terms'].split('|')[0], t, re.I): s += 4
    except Exception:
        pass
    try:
        if float(c.get('rating') or 0) > 0: s += 1
    except Exception:
        pass
    return s


NAME_STOP = set('the and for with your you how what why into from that this step work using make build learn first next'.split())


def name_words(node):
    words = set()
    for w in re.findall(r"[A-Za-z]{5,}", node['name']):
        lw = w.lower()
        if lw in NAME_STOP or lw in FUNC: continue
        words.add(lw)
        for suf in ('ies', 'ing', 'ment', 's'):
            if lw.endswith(suf) and len(lw) - len(suf) >= 4:
                words.add(lw[:-len(suf)])
    return words


def pick(node, used, blocked, rows_all, on_anchor, first_layer, want, avoid_providers=None):
    rxs = [term_rx(t) for t in node['terms'].split('|') if t.strip()]
    def matches(rows):
        return [c for c in rows if c['id'] not in used and c['id'] not in blocked
                and any(rx.search(c.get('title') or '') for rx in rxs)]
    pats = [t for t in node['terms'].split('|') if t.strip()]
    cands = matches(rows_all[0]) or matches(rows_all[1])
    if not cands:   # the step's own name is a second, stricter signal: a word of it in the title
        words = name_words(node)
        pats = sorted(words)
        if words:
            def name_match(rows):
                out = []
                for c in rows:
                    if c['id'] in used or c['id'] in blocked: continue
                    title = (c.get('title') or '').lower()
                    if any(re.search(r'\b' + re.escape(w) + r'\b', title) for w in words): out.append(c)
                return out
            cands = name_match(rows_all[0])   # only the family's own rows: a neighbour's broad pool invites a wrong course
    avoid = avoid_providers or set()
    # a layer's steps are read side by side, so a step prefers a provider its neighbour did not
    # take: three steps from three providers read as three options, three from one read as one
    cands.sort(key=lambda c: ((c.get('provider') or '').strip().lower() in avoid,
                              -score(c, node, first_layer), (c.get('title') or '').lower()))
    picked, seen_prov = [], set()
    for c in cands:   # two courses at one node means two providers where the pool allows it
        if len(picked) >= want: break
        prov = (c.get('provider') or '').strip().lower()
        if prov and prov in seen_prov: continue
        seen_prov.add(prov)
        picked.append(c)
    for c in cands:
        if len(picked) >= want: break
        if c in picked: continue
        picked.append(c)
    return picked, pats



# Courses a person chose for a step by hand, because the terms cannot tell two courses apart.
# The step keeps them ahead of anything a pattern would pick, and the gate still resolves each one.
PINS = {
 # Design: eleven steps, pinned by hand from the catalogue's ui-ux-design rows. Three steps stay
 # holes because the catalogue has no typography course at all, no design-handoff course, and no
 # design case-study course; a course about something else in those boxes is what 0006 and 0007
 # removed.
 ('design', 'Design principles'): ['coursera-0zE83QZoEfC6EhJcncb--Q'],
 ('design', 'User experience'): ['coursera-fZGtX7LUEeilNhJ2KR9bNg', 'coursera-Z3yHdBVBEeWvmQrN_lODCw'],
 ('design', 'Interaction design'): ['coursera-TaptSY1BEe-hwhKvcVmSJQ'],
 ('design', 'Figma'): ['coursera-INoaClOLEfGFig4KZvIMaw'],
 ('design', 'Adobe Creative Cloud'): ['coursera-egryB3g2EfCldAr_72fAeQ', 'coursera-hzlA6mf1EfCg9wr_w-3how'],
 ('design', 'Canva and quick tools'): ['coursera-yxHeR0VjEfC6-g6hfV5HWQ', 'coursera-9bfk_YrrEey6SRK0kB7ieQ'],
 ('design', 'User research'): ['coursera-9PWgEbaIEe-JHhL4HU-TUQ'],
 ('design', 'Usability testing'): ['coursera-Yqrg5Dv0EfCJQw7oo_4uLw'],
 ('design', 'Colour and brand'): ['coursera-XWFjzIpsEfCBmxLFtIxrsQ'],
 ('design', 'Design systems'): ['coursera-GplANICGEfGvAhIAxKgnuw'],
 ('design', 'Portfolio'): ['coursera-e7Q_luaOEfCd-xKyx35L5Q'],
 # Design, art and creative practice: fifteen steps, fourteen pinned, one hole (typography).
 ('design-practice', 'Design thinking'): ['coursera-iu3upbaBEe-JHhL4HU-TUQ'],
 ('design-practice', 'Creative practice'): ['course-massachusetts-institute--5259c2'],
 ('design-practice', 'Research for design'): ['course-design-school-kolding-6d4f39'],
 ('design-practice', 'Drawing and composition'): ['coursera-i7DCEerTEe6FNA7nQoA3-Q'],
 ('design-practice', 'Image and illustration'): ['coursera-gxvEDGuGEfCzFQ5PsF3Gsw', 'coursera-MCxsdGxLEfCg9wr_w-3how'],
 ('design-practice', 'Games and interactive'): ['course-massachusetts-institute--fc5b32'],
 ('design-practice', 'Video and motion'): ['coursera-QR_fci2ZEfGupBJtSfxncQ'],
 ('design-practice', 'Architecture'): ['course-massachusetts-institute--302ddd'],
 ('design-practice', 'Urban and landscape'): ['course-massachusetts-institute--a294a7'],
 ('design-practice', 'Project studio'): ['course-massachusetts-institute--4262d9'],
 ('design-practice', 'Documentation'): ['coursera-2CmrnoalEe-Prw4pgRltBQ'],
 ('design-practice', 'Portfolio'): ['coursera-e7Q_luaOEfCd-xKyx35L5Q'],
 # Data science and AI: the SQL-and-storage step was taking a big-data ethics course and a Spark
 # course because both titles carry the word "data". Pinned to the two rows that teach SQL and
 # where the data actually lives.
 # Data science: the literacy step was taking a clinical-trials data course because its title
 # carries both words. Pinned to the two rows that teach data literacy itself.
 ('data-science', 'Data literacy'): ['edx-davidson-college-the-essentials-of-data-literacy-online-course', 'coursera-S5Z3XP6bEeucKgqtjqzixw'],
 ('data-ai', 'SQL and storage'): ['coursera-z2hE2VfwEfCekhJDthqyWw', 'coursera-wBYtMroaEfCh_g7IcfE8GQ'],
 # Web: the CSS step was taking a JavaScript course because its title carried both words.
 ('web', 'CSS'): ['course-the-odin-project-8f7ea9', 'coursera-9nyQVz7REe-9Ig7qA4dB5w'],
 # Software engineering: three steps the pool could not tell apart. "Complexity and performance"
 # took a SQL performance course, "Architecture" took a quantum-computer architecture course, and
 # "Build something real" took an intro-programming course and a scrum course. Each pinned to rows
 # that teach the thing the step names.
 ('software-engineering', 'Complexity and performance'): ['coursera-w7FFV3l0EeW53BJEfL52qQ', 'course-massachusetts-institute--ead922'],
 ('software-engineering', 'Architecture'): ['coursera-PKMFvwkmEfGRuRI3dERAEQ', 'edx-the-linux-foundation-introduction-to-cloud-foundry-and-cloud-native-software-architecture'],
 ('software-engineering', 'Build something real'): ['coursera-XmExpcxfEey9hQ7rZxGi2w', 'coursera-qnjhdI7-Ee6xzArT8MnIvQ'],
 ('business', 'What leadership is'): ['futurelearn-deakin-university-what-is-leadership'],
 ('cybersecurity', 'Security basics'): ['course-sec-02'],
 ('humanities', 'Literary theory'): ['course-massachusetts-institute--a86589'],
 # Fintech: the two steps the anchor word keeps out of the pool. "Derivatives and risk" never took
 # the track's own options courses because their titles carry no fintech anchor word ("Futures &
 # Options Trading for Beginners" names no bank, payment or finance), and "Regulation and compliance"
 # has no course in the track at all: the catalogue's financial-regulation rows sit under corporate
 # law. Each step is pinned to the rows that teach it.
 ('fintech', 'Derivatives and risk'): ['coursera-RGoODQ19EfGiDQr_2-l8VQ', 'coursera-iLsWBU4jEfGWtRJ02S6Hnw'],
 ('fintech', 'Regulation and compliance'): ['course-global-association-of-ri-b3309a'],
 # Steps whose course exists, is English and is on the step's own subject, but whose title carries
 # no anchor word for the family - so the pool never offered it and the step was declared a hole.
 # Each one is pinned to the course that teaches the thing the step names, and the gate still
 # resolves every id and checks it against the step's pattern.
 ('cloud-devops', 'Scripting'): ['coursera-TsULrmmiEfCNmBLKjrx-sw'],
 ('mobile', 'Android and Compose'): ['coursera-XsJx2AxYEe2inQ7Ty0HBww'],
 ('science', 'Statistics'): ['coursera-2kbz9luhEe--cA6V9nAp5Q'],
 ('engineering', 'CAD and modelling'): ['coursera-Zhydwp6QEeeD8w6Puv0EuA'],
 ('mechanical-engineering', 'Simulation and FEA'): ['course-massachusetts-institute--19cc82'],
 ('electrical-engineering', 'Hardware description'): ['coursera--nHVR6XDEeiCoxKpzipawg'],
 ('design', 'Layout and typography'): ['coursera-fSXblNYMEfCe_RJCPtJsIQ'],
 ('english-communication', 'Listening'): ['coursera-lf_8aEyaEe6t5QqZGaqvvw'],
 ('civil-engineering', 'Geotechnical'): ['coursera-kPVg0fKPEe-lDA7RWcxbZw'],
 # Two stages the duplicate fold emptied. Each held one course, and that course's row was folded into
 # the newer session's row - the same title, the same enrollment link, the provider's own id - which
 # is the row a student can still enrol in. The surviving row carries a different `track` (the
 # provider's domain through our table, where the folded row carried the track a person had given it),
 # and a family's pool is its own tracks, so the stage could no longer see the course it was built on:
 # "Economics and policy" ended on an empty step, and so did "Practise civil engineering". These are
 # not new ladder shapes and not a widening of the match: they pin each stage to the row that is the
 # course it always held. Whether the surviving rows' tracks are right is a separate question, and it
 # is not answered here.
 ('agriculture', 'Farm economics'): ['coursera-QsvQ7GGwEeWPRw7SkrQ7NQ'],
 ('civil-engineering', 'Design project'): ['coursera-OmP4nwi9EeajCxI_63r-IQ'],
 # The same loss, step by step, for the thirty steps the fold cost that no neighbour list covers.
 # Each entry is the course the step held before the fold, named by the row that course ships under
 # now: the fold merged the row this step used into the newer session's row, and the surviving row
 # is filed under the provider's own category, which is not this family's track, so the family's
 # pool can no longer see it. The title on both rows is the same course - that is the fold's own
 # claim and the reason it merged them - and the gate still resolves every id against the step's
 # own pattern. Nothing here widens a match: these are ids, not rules, and they restore the steps
 # the ladders held before the fold rather than re-picking courses.
 ('agriculture', 'Plant and crop science'): ['coursera-2E2BMkv2Ee6pFg5BQAqraQ'],
 ('agriculture', 'Food systems'): ['coursera-_tMkMR1CEeyZ9BL8TB78QQ'],
 ('corporate-law', 'Commercial agreements'): ['coursera-Gjz1aNrOEeew_BLWWJGXIA'],
 ('design-practice', '3D and Blender'): ['coursera-KSxrkYoyEfCzXg645FlT5Q', 'coursera-VxWqrvjcEeaRvRLVBNP8Xg'],
 ('design-practice', 'Interiors and exhibition'): ['coursera-JVhTlTkQEe-9Ig7qA4dB5w', 'coursera-I52U4ZqgEfCozQ6GZcbqBQ'],
 ('engineering', 'Mathematics and physics'): ['coursera-MK3erx7hEe6N8A6QFj8dsw'],
 ('general', 'Reading the numbers'): ['coursera-j1ETJb-7EfCpygr_zlsddw'],
 ('global-languages', 'Pronunciation'): ['coursera-VuI5cTZjEeqJSA7hOwjM2w'],
 ('health', 'Anatomy'): ['coursera-vn8qL-n8Ee-mrRK-FPQYAw', 'coursera-NXcHSUH1Ee6xgBLkbK2sIw'],
 ('health', 'Psychology'): ['coursera-1cNkxqEuEeieCw6u0CYq5g'],
 ('mobile', 'SwiftUI and iOS'): ['coursera-SqFXVM96EeyIXQ7d-KWeWQ'],
}

seen_titles_global = set()


def build():
    tracks, gaps, report = [], [], {}
    for fam in FAMILIES:
        # The family's own pool is its own tracks, and only those: a drawn track used to sit in
        # here as well, which quietly let every course of a neighbouring track through the pool
        # that the neighbour list is supposed to gate. The list is the only way in from outside.
        fams = fam['tracks']
        ont = re.compile(ONT.get(fam['tracks'][0], '.'), re.I)
        anchor = re.compile(ANCHORS[fam['id']], re.I)
        def on_anchor(c):
            return bool(anchor.search((c.get('title') or '') + ' ' + (c.get('provider') or '')))
        own = [c for c in CAT if (c.get('track') or '') in fams and usable(c) and ont.search(c.get('title') or '') and on_anchor(c)]
        # A family may take a course from a neighbouring track only when that course is on its own
        # list in scripts/roadmap/neighbours.json - a list a person wrote and defended one entry at a
        # time. "The track is next door" is not a reason, and it is what put a naval-architecture
        # course in the design ladder: the draw was a whole track, and a whole track holds courses
        # about other things.
        allowed_neighbours = set(NEIGHBOURS.get(fam['id'], []))
        drawn = [c for c in CAT if c['id'] in allowed_neighbours and usable(c)]
        # There is no third pool. A step used to fall back to the whole catalogue filtered by the
        # family's anchor word, and that is how a naval-architecture course ("Design Principles for
        # Ocean Vehicles") reached the first box of the design roadmap and "Poker Theory and
        # Analytics" reached a mobile app's crash reporting: the anchor matched the word, not the
        # subject. A step now comes from the family's own rows or from a hand-picked neighbour, and
        # where neither holds an honest course the step is declared a hole in meta.gaps instead of
        # being filled with a course about something else.
        rows_all = (own, drawn)
        base = 2 if len(own) >= 80 else 1     # a rich family can offer a choice at every step
        used, layers = set(), []
        for spec in LAYERS[fam['id']]:
            nodes, layer_prov = [], set()
            for node in spec['nodes']:
                picked, pats = pick(node, used, set(), rows_all, on_anchor, len(layers) == 0, max(node.get('pick', 1), base), layer_prov)
                pinned = [i for i in PINS.get((fam['id'], node['name']), []) if i not in used]
                if pinned:
                    rows = [CAT_BY_ID[i] for i in pinned if i in CAT_BY_ID and usable(CAT_BY_ID[i])]
                    if rows:
                        keep = [c for c in picked if c['id'] not in pinned]
                        if not keep:
                            # a step the pool could not fill at all: the search fell back to the
                            # step's name words only because nothing matched, and the gate reads the
                            # pattern to check the pinned course is on the step's own subject
                            pats = [t for t in node['terms'].split('|') if t.strip()]
                        picked = (rows + keep)[:max(node.get('pick', 1), base, len(rows))]
                for c in picked: layer_prov.add((c.get('provider') or '').strip().lower())
                if not picked: continue
                for c in picked:
                    used.add(c['id'])
                nodes.append({'name': node['name'], 'match': pats, 'courses': [c['id'] for c in picked], '_rows': picked})
            layers.append({'n': len(layers) + 1, 'name': spec['name'], 'blurb': spec['blurb'],
                           'match': {'any': [t for n in spec['nodes'] for t in n['terms'].split('|') if t.strip()]},
                           'nodes': nodes, 'spec': spec})
        # second pass: a layer short of three nodes may reuse a course another layer already took,
        # because a step that shares one course with a neighbouring layer is honest where a hole is not.
        for layer in layers:
            if len(layer['nodes']) >= 3: continue
            have = {n['name'] for n in layer['nodes']}
            blocked = set(used)
            for i, node in enumerate(layer['spec']['nodes']):
                if node['name'] in have: continue
                picked, pats = pick(node, set(), blocked, rows_all, on_anchor, layer['n'] == 1, 1)
                if not picked: continue
                for c in picked: blocked.add(c['id'])
                layer['nodes'].insert(min(i, len(layer['nodes'])),
                                      {'name': node['name'], 'match': pats, 'courses': [c['id'] for c in picked], '_rows': picked})
        out_layers = []
        for layer in layers:
            nodes = layer['nodes']
            # A layer whose every step found nothing stays in the ladder, empty, with each of its
            # steps declared a hole. Dropping the layer would shorten the path and quietly turn a
            # five-stage plan into a four-stage one; a stage that says "nothing in the catalogue
            # covers this yet" is the truth, and it is the same truth the per-step holes tell.
            for spec_node in layer['spec']['nodes']:
                if spec_node['name'] not in {n['name'] for n in nodes}:
                    gaps.append({'family': fam['id'], 'layer': layer['n'], 'layerName': layer['name'],
                                 'node': spec_node['name'], 'why': 'the catalogue holds no course for this step'})
            pats = list(layer['match']['any'])
            for n in nodes:
                for pat in n['match']:
                    if pat not in pats: pats.append(pat)
            out = {'n': len(out_layers) + 1, 'name': layer['name'], 'blurb': layer['blurb'],
                   'match': {'any': pats},
                   'nodes': [{'name': n['name'], 'match': n['match'], 'courses': n['courses']} for n in nodes],
                   'steps': [{'course': c['id'], 'title': c['title'], 'provider': c['provider'],
                              'free': c.get('isFree') is True} for n in nodes for c in n['_rows']]}
            if (fam['id'], layer['name']) in FORKS and len(nodes) > 1:
                out['fork'] = True
            drawn_tracks = sorted({(c.get('track') or '') for n in nodes for c in n['_rows']} - set(fam['tracks']))
            if drawn_tracks:
                out['drawsOn'] = drawn_tracks
            out_layers.append(out)
        ladder = {'id': fam['id'], 'name': fam['name'], 'tagline': fam['tagline'], 'courseTracks': fam['tracks']}
        if fam['draws']: ladder['drawsOn'] = fam['draws']
        ladder['layers'] = out_layers
        ladder['chain'] = [l['name'] for l in out_layers]
        tracks.append(ladder)
        report[fam['id']] = {'layers': len(out_layers), 'nodes': sum(len(l['nodes']) for l in out_layers),
                             'courses': sum(len(l['steps']) for l in out_layers),
                             'per_layer': [len(l['nodes']) for l in out_layers]}
    return tracks, gaps, report


def payload(tracks, gaps):
    """The file as it is written: one place that decides its shape."""
    return {'meta': {
        'authored': True, 'owner': 'HuntYourTrack',
        'note': 'The HuntYourTrack ladder is our own recommended path, authored by HuntYourTrack. It is not a requirement or a stated prerequisite of any provider or university, and it is not drawn from a provider syllabus.',
        'version': 3, 'generated': '2026-12-13',
        'shape': 'Five layers per family. Every layer holds three or four nodes side by side, and a node is a step a student takes with the catalogue courses that satisfy it. A layer marked fork holds alternatives: pick one.',
        'steps': 'Every course a node names is a row in frontend/data/courses-catalog.json. scripts/ci/verify-track-ladders.js fails the build if one does not resolve.',
        'gaps': [{'family': g['family'], 'layer': g['layer'], 'layerName': g['layerName'],
                  'node': g['node'], 'why': g['why']} for g in gaps]},
        'tracks': tracks}


def serialise(obj):
    return json.dumps(obj, indent=1, ensure_ascii=False)


def drift(committed, fresh):
    """Where the file on disk and the generator disagree, named the way a person reads the tree.

    A guard that says only "differs" sends the next person to a 12,000-line JSON diff. This names
    the family, the layer and the step, which is what they need to decide whether the file was
    hand-edited or the generator moved.
    """
    notes = []
    old_tracks = {str(t.get('id')): t for t in (committed or {}).get('tracks', [])}
    new_tracks = {str(t.get('id')): t for t in (fresh or {}).get('tracks', [])}
    for fid in sorted(set(old_tracks) | set(new_tracks)):
        if fid not in new_tracks:
            notes.append(f'{fid}: in the file, not in the generator')
            continue
        if fid not in old_tracks:
            notes.append(f'{fid}: in the generator, not in the file')
            continue
        old_layers = {int(l.get('n')): l for l in old_tracks[fid].get('layers', [])}
        new_layers = {int(l.get('n')): l for l in new_tracks[fid].get('layers', [])}
        for n in sorted(set(old_layers) | set(new_layers)):
            if n not in new_layers:
                notes.append(f'{fid} layer {n}: in the file, not in the generator')
                continue
            if n not in old_layers:
                notes.append(f'{fid} layer {n}: in the generator, not in the file')
                continue
            a, b = old_layers[n], new_layers[n]
            if str(a.get('name')) != str(b.get('name')):
                notes.append(f'{fid} layer {n}: named "{a.get("name")}" in the file, "{b.get("name")}" in the generator')
            old_nodes = {str(x.get('name')): x for x in a.get('nodes', [])}
            new_nodes = {str(x.get('name')): x for x in b.get('nodes', [])}
            for name in sorted(set(old_nodes) | set(new_nodes)):
                if name not in new_nodes:
                    notes.append(f'{fid} layer {n}: step "{name}" is in the file and not in the generator')
                    continue
                if name not in old_nodes:
                    notes.append(f'{fid} layer {n}: step "{name}" is in the generator and not in the file')
                    continue
                ca = [str(x) for x in old_nodes[name].get('courses', [])]
                cb = [str(x) for x in new_nodes[name].get('courses', [])]
                if ca != cb:
                    notes.append(f'{fid} layer {n} step "{name}": the file holds {ca or "no course"}, '
                                 f'the generator holds {cb or "no course"}')
            sa = [str(x.get('course')) for x in a.get('steps', [])]
            sb = [str(x.get('course')) for x in b.get('steps', [])]
            if sa != sb:
                only_file = [x for x in sa if x not in sb]
                only_gen = [x for x in sb if x not in sa]
                notes.append(f'{fid} layer {n}: steps differ (only in the file: {only_file or "none"}; '
                             f'only in the generator: {only_gen or "none"})')
        if not notes:
            continue
        if len(notes) >= 12:
            notes.append('... more differences than this list shows')
            break
    old_gaps = (committed or {}).get('meta', {}).get('gaps', [])
    new_gaps = (fresh or {}).get('meta', {}).get('gaps', [])
    if old_gaps != new_gaps:
        notes.append(f'declared gaps: the file holds {len(old_gaps)}, the generator holds {len(new_gaps)}')
    return notes


if __name__ == '__main__':
    import sys
    check = '--check' in sys.argv[1:]
    tracks, gaps, report = build()
    out = payload(tracks, gaps)
    text = serialise(out)
    path = f'{ROOT}/frontend/data/track-ladders.json'
    gap_path = f'{ROOT}/scripts/roadmap/gaps.json'
    gap_text = serialise(gaps)

    if check:
        current = open(path).read() if os.path.exists(path) else ''
        current_gaps = open(gap_path).read() if os.path.exists(gap_path) else ''
        if current == text and current_gaps == gap_text:
            print(f'ladder source: in sync — {len(tracks)} families, '
                  f'{sum(r["layers"] for r in report.values())} layers, '
                  f'{sum(r["nodes"] for r in report.values())} steps, '
                  f'{sum(r["courses"] for r in report.values())} courses, {len(gaps)} declared gaps')
            raise SystemExit(0)
        print('FAIL: frontend/data/track-ladders.json does not match scripts/roadmap/, so the file and '
              'the generator are two sources of truth.\n', file=sys.stderr)
        try:
            committed = json.loads(current) if current else {}
        except ValueError:
            committed = {}
        for line in drift(committed, out):
            print('  - ' + line, file=sys.stderr)
        if current_gaps != gap_text:
            print('  - scripts/roadmap/gaps.json is out of date too', file=sys.stderr)
        print('\nEither the file was edited by hand (edit scripts/roadmap/defs.py instead) or the '
              'generator moved and the file needs rewriting:\n  python3 scripts/roadmap/build.py',
              file=sys.stderr)
        raise SystemExit(1)

    open(path, 'w').write(text)
    open(gap_path, 'w').write(gap_text)
    print('families', len(tracks), '| layers', sum(r['layers'] for r in report.values()),
          '| nodes', sum(r['nodes'] for r in report.values()),
          '| courses', sum(r['courses'] for r in report.values()), '| gaps', len(gaps))
    for k, v in report.items():
        flag = '' if v['layers'] == 5 and min(v['per_layer']) >= 3 else '  <-- '
        print(f"  {k:22} {v['layers']} layers  nodes/layer {v['per_layer']}  courses {v['courses']}{flag}")
    if gaps:
        print('\ngaps:')
        for g in gaps: print('  ', g['family'], g['layer'], g['layerName'], '->', g['node'], '|', g['why'])
