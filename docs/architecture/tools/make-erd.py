#!/usr/bin/env python3
"""Generate docs/architecture/erd.puml from the migrations the app actually runs.

Reads the migrations database/sql/manifest.json lists, in the order it lists them (the
same order backend/db/migrate.js applies them; the folders are a taxonomy, the manifest is
the schedule), applies CREATE TABLE and the ADD, MODIFY,
DROP FOREIGN KEY and ADD CONSTRAINT clauses of ALTER TABLE, and writes one PlantUML
entity per table with its columns, primary key, foreign keys and one relation per
foreign key. Without the foreign-key clauses a table that later repoints its key
(the verification table moved from the legacy users table to app_users) would keep
being drawn against the table it no longer references. The
schema_migrations table that migrate.js creates itself is added at the end.

A table does not always stay a table. 016_accounts.sql renames app_users to accounts and
users to users_legacy, drops the second, and leaves two views behind, so RENAME TABLE,
DROP TABLE, CREATE VIEW and DROP VIEW are applied too: the rename carries the entity and
every foreign key that pointed at the old name, and a name that becomes a view stops being
drawn as a table. Without that the diagram kept the pre-016 shape - `accounts`, the table
everything now points at, was missing, and seventeen relations pointed at a view.

    python3 docs/architecture/tools/make-erd.py            # writes erd.puml
    python3 docs/architecture/tools/make-erd.py --check     # fails if erd.puml is stale
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
SQL_ROOT = os.path.join(ROOT, 'database', 'sql')
SQL_MANIFEST = os.path.join(SQL_ROOT, 'manifest.json')
OUT = os.path.join(ROOT, 'docs', 'architecture', 'erd.puml')

GROUPS = [
    ('Identity and access', ['accounts', 'admin_scopes', 'app_sessions', 'app_password_resets',
                             'roles', 'student_profiles', 'profile_publications',
                             'student_achievements',
                             'sessions', 'schema_migrations']),
    ('Catalogue', ['providers', 'provider_connectors', 'provider_connector_runs',
                   'courses', 'course_skills', 'skill_index', 'course_attributes', 'course_listings', 'arabic_courses', 'course_completions', 'service_actions',
                   'courses_catalog', 'student_course_enrollments', 'completion_verifications']),
    ('Opportunities', ['internships', 'internship_skills', 'jobs', 'job_skills',
                       'employer_postings', 'opportunity_applications']),
    ('Learner activity', ['applications', 'follows', 'saved_items', 'user_roadmaps']),
    ('Messaging and trust', ['message_threads', 'messages', 'message_reactions', 'reports', 'moderation_queue',
                             'notifications', 'seed_runs']),
    ('Provider connectors', ['provider_connectors', 'provider_connector_runs', 'connector_sources']),
    ('Record verification', ['verification_runs', 'record_verifications']),
]


def strip_comments(sql):
    out = []
    for line in sql.splitlines():
        quote = False
        cut = None
        for i in range(len(line) - 1):
            if line[i] == "'":
                quote = not quote
            elif not quote and line[i] == '-' and line[i + 1] == '-':
                cut = i
                break
        out.append(line[:cut] if cut is not None else line)
    return '\n'.join(out)


def split_top(text):
    """Split a comma-separated SQL fragment at paren depth 0."""
    parts, buf, depth = [], '', 0
    for ch in text:
        if ch == '(':
            depth += 1
        elif ch == ')':
            depth -= 1
        if ch == ',' and depth == 0:
            parts.append(buf)
            buf = ''
        else:
            buf += ch
    if buf.strip():
        parts.append(buf)
    return parts


def statements(sql):
    buf, depth = '', 0
    for ch in sql:
        if ch == '(':
            depth += 1
        elif ch == ')':
            depth -= 1
        if ch == ';' and depth <= 0:
            yield buf
            buf = ''
        else:
            buf += ch
    if buf.strip():
        yield buf


COL_RE = re.compile(r'`?(\w+)`?\s+([A-Za-z]+(?:\s+UNSIGNED)?(?:\s*\([^)]*\))?)')
FK_RE = re.compile(r'FOREIGN KEY\s*\(\s*`?(\w+)`?\s*\)\s*REFERENCES\s*`?(\w+)`?\s*\(\s*`?(\w+)`?', re.I)

# A definition inside CREATE TABLE is a table constraint when it STARTS with one of these words.
# It used to be a prefix test, so a column called `checked` or `checked_at` began with CHECK and
# was thrown away as a constraint: two columns were missing from the diagram for that reason.
CONSTRAINT_HEAD_RE = re.compile(r'(?:PRIMARY\s+KEY|UNIQUE|KEY|INDEX|FULLTEXT|SPATIAL|CONSTRAINT|CHECK)\b')
RENAME_TABLE_RE = re.compile(r'^RENAME\s+TABLE\s+(.+)$', re.I | re.S)
CREATE_VIEW_RE = re.compile(
    r'^CREATE\s+(?:OR\s+REPLACE\s+)?(?:ALGORITHM\s*=\s*\w+\s+)?(?:DEFINER\s*=\s*\S+\s+)?'
    r'(?:SQL\s+SECURITY\s+\w+\s+)?VIEW\s+`?(\w+)`?', re.I)
DROP_VIEW_RE = re.compile(r'^DROP\s+VIEW\s+(?:IF\s+EXISTS\s+)?`?(\w+)`?', re.I)
DROP_TABLE_RE = re.compile(r'^DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?(.+)$', re.I | re.S)


def migration_paths():
    """Every migration, in the order the runner applies it: the manifest's list, not a sort."""
    with open(SQL_MANIFEST, encoding='utf-8') as fh:
        manifest = json.load(fh)
    return [os.path.join(SQL_ROOT, entry['folder'], entry['file']) for entry in manifest['migrations']]


# A guarded migration prepares its DDL as a string literal: SET @sql := IF(..., 'ALTER TABLE ...',
# 'DO 0'); PREPARE ... The statement the database actually runs lives inside the quotes, so it is
# parsed here as well, or the diagram quietly loses the column the guard adds (040, 041, 043).
# The quoted statement can contain single quotes of its own, doubled for the SQL string literal
# (ENUM(''achievement'', ''certificate'')). Stopping at the first quote cut the type short, so the
# doubled form is part of the match and is unescaped before the statement is parsed.
QUOTED_DDL_RE = re.compile(r"'((?:ALTER|CREATE)\s+TABLE\b(?:[^']|'')*)'", re.I)


def apply_statement(stmt, schema):
    head = stmt.strip().upper()
    if head.startswith('CREATE TABLE'):
        create(stmt, schema)
    elif head.startswith('ALTER TABLE'):
        alter(stmt, schema)
    elif head.startswith('RENAME TABLE'):
        rename_table(stmt, schema)
    elif head.startswith(('CREATE VIEW', 'CREATE OR REPLACE VIEW', 'CREATE ALGORITHM')):
        create_view(stmt, schema)
    elif head.startswith('DROP VIEW'):
        drop_view(stmt, schema)
    elif head.startswith('DROP TABLE'):
        drop_table(stmt, schema)


def parse(schema):
    for path in migration_paths():
        sql = strip_comments(open(path, encoding='utf-8').read())
        for stmt in statements(sql):
            apply_statement(stmt, schema)
            for quoted in QUOTED_DDL_RE.findall(stmt):
                apply_statement(quoted.replace("''", "'"), schema)
    schema['schema_migrations'] = {
        'cols': [('filename', 'varchar(160)'), ('applied_at', 'datetime')],
        'pk': ['filename'],
        'fk': {},
    }
    return schema


def create(stmt, schema):
    m = re.search(r'CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?(\w+)`?\s*\(', stmt, re.I)
    if not m or m.group(1) in schema:
        return
    name = m.group(1)
    body, depth, i = stmt[m.end():], 1, 0
    while i < len(body) and depth:
        depth += 1 if body[i] == '(' else -1 if body[i] == ')' else 0
        i += 1
    cols, pk, fk, fk_names = [], [], {}, {}
    for part in split_top(body[:i - 1]):
        part = part.strip()
        upper = part.upper()
        if CONSTRAINT_HEAD_RE.match(upper) and upper.startswith('PRIMARY KEY'):
            pk += re.findall(r'`?(\w+)`?', part[part.index('(') + 1:part.rindex(')')])
        elif CONSTRAINT_HEAD_RE.match(upper):
            fm = FK_RE.search(part)
            if fm:
                fk[fm.group(1)] = (fm.group(2), fm.group(3))
                named = re.match(r'CONSTRAINT\s+`?(\w+)`?', part, re.I)
                if named:
                    fk_names[named.group(1)] = fm.group(1)
        else:
            cm = COL_RE.match(part)
            if cm:
                cols.append((cm.group(1), cm.group(2)))
    schema[name] = {'cols': cols, 'pk': pk, 'fk': fk, 'fk_names': fk_names}


def rename_table(stmt, schema):
    """Move an entity to its new name, and every foreign key that pointed at the old one.

    MySQL carries the foreign keys with the rename, so the diagram has to as well: the tables
    that reference app_users still say app_users in their own CREATE TABLE, which is why the
    relations pointed at a view after 016 renamed the table to accounts."""
    m = RENAME_TABLE_RE.match(stmt.strip())
    if not m:
        return
    for part in split_top(m.group(1)):
        pair = re.match(r'\s*`?(\w+)`?\s+TO\s+`?(\w+)`?\s*$', part.strip(), re.I)
        if not pair:
            continue
        old, new = pair.group(1), pair.group(2)
        if old in schema:
            schema[new] = schema.pop(old)
        for table in schema.values():
            for column, (parent, referenced) in list(table['fk'].items()):
                if parent == old:
                    table['fk'][column] = (new, referenced)


def create_view(stmt, schema):
    """A name that becomes a view stops being a table: the entity and its relations go."""
    m = CREATE_VIEW_RE.match(stmt.strip())
    if m:
        schema.pop(m.group(1), None)


def drop_view(stmt, schema):
    m = DROP_VIEW_RE.match(stmt.strip())
    if m:
        schema.pop(m.group(1), None)


def drop_table(stmt, schema):
    m = DROP_TABLE_RE.match(stmt.strip())
    if not m:
        return
    for name in re.findall(r'`?(\w+)`?', m.group(1)):
        schema.pop(name, None)


def alter(stmt, schema):
    m = re.search(r'ALTER\s+TABLE\s+`?(\w+)`?\s+(.*)', stmt, re.I | re.S)
    if not m or m.group(1) not in schema:
        return
    table = schema[m.group(1)]
    for part in split_top(m.group(2)):
        part = part.strip()
        upper = part.upper()
        if upper.startswith('ADD') and not upper.startswith(('ADD KEY', 'ADD UNIQUE', 'ADD INDEX', 'ADD CONSTRAINT', 'ADD PRIMARY')):
            cm = COL_RE.match(re.sub(r'^ADD\s+(COLUMN\s+)?', '', part, flags=re.I))
            if cm and not any(c[0] == cm.group(1) for c in table['cols']):
                table['cols'].append((cm.group(1), cm.group(2)))
        elif upper.startswith('MODIFY'):
            cm = COL_RE.match(re.sub(r'^MODIFY\s+(COLUMN\s+)?', '', part, flags=re.I))
            if cm:
                table['cols'] = [(c, cm.group(2)) if c == cm.group(1) else (c, t) for c, t in table['cols']]
        elif upper.startswith('DROP FOREIGN KEY'):
            named = re.match(r'DROP\s+FOREIGN\s+KEY\s+`?(\w+)`?', part, re.I)
            if named:
                column = table.setdefault('fk_names', {}).pop(named.group(1), None)
                if column:
                    table['fk'].pop(column, None)
        elif upper.startswith(('ADD CONSTRAINT', 'ADD FOREIGN KEY')):
            fm = FK_RE.search(part)
            if fm:
                table['fk'][fm.group(1)] = (fm.group(2), fm.group(3))
                named = re.match(r'ADD\s+CONSTRAINT\s+`?(\w+)`?', part, re.I)
                if named:
                    table.setdefault('fk_names', {})[named.group(1)] = fm.group(1)


def pretty(ty):
    return ty.replace('UNSIGNED', '').replace('  ', ' ').strip().lower()


def render(schema, order):
    out = [
        '@startuml',
        "' Generated by docs/architecture/tools/make-erd.py from the migrations in",
        "' database/sql/<role>/, in the order database/sql/manifest.json gives them - the same",
        "' order backend/db/migrate.js applies them in.",
        "' Regenerate after any migration: python3 docs/architecture/tools/make-erd.py",
        f'title HuntYourTrack - MySQL schema ({len(order)} tables)',
        '',
        'skinparam defaultFontName Helvetica',
        'skinparam defaultFontSize 9',
        'skinparam classFontSize 10',
        'skinparam shadowing false',
        'skinparam linetype polyline',
        'skinparam nodesep 16',
        'skinparam ranksep 28',
        'hide circle',
        'hide empty methods',
        'skinparam entity {',
        '  BackgroundColor #FFFFFF',
        '  BorderColor #9AA3AE',
        '  HeaderBackgroundColor #E8EEF7',
        '}',
        '',
    ]
    placed = {t for _, ts in GROUPS for t in ts}
    missing = [t for t in order if t not in placed]
    assert not missing, f'unplaced tables: {missing}'
    for title, tables in GROUPS:
        out.append(f'package "{title}" {{')
        for t in tables:
            pk, fk = set(schema[t]['pk']), schema[t]['fk']
            out.append(f'  entity "{t}" as {t} {{')
            for col, ty in schema[t]['cols']:
                mark = '*' if col in pk else ('+' if col in fk else ' ')
                out.append(f'    {mark} {col} : {pretty(ty)}')
            out.append('  }')
        out += ['}', '']
    out.append("' one relation per foreign key")
    seen = set()
    for t in order:
        for col, (parent, _) in schema[t]['fk'].items():
            if (t, col) in seen:
                continue
            seen.add((t, col))
            out.append(f'{t} }}o--|| {parent} : {col}')
    out += ['', '@enduml']
    return '\n'.join(out) + '\n'


def main():
    schema = parse({})
    order = list(schema.keys())
    if 'schema_migrations' in order:
        order = [t for t in order if t != 'schema_migrations'] + ['schema_migrations']
    text = render(schema, order)
    if '--check' in sys.argv:
        current = open(OUT, encoding='utf-8').read() if os.path.exists(OUT) else ''
        if current != text:
            print('erd.puml is stale: run python3 docs/architecture/tools/make-erd.py')
            return 1
        print(f'erd.puml matches {len(order)} tables')
        return 0
    open(OUT, 'w', encoding='utf-8').write(text)
    print(f'wrote {OUT}: {len(order)} tables, {sum(len(v["fk"]) for v in schema.values())} foreign keys')
    return 0


if __name__ == '__main__':
    sys.exit(main())
