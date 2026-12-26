#!/usr/bin/env python3
"""Generate docs/architecture/erd.puml from the migrations the app actually runs.

Reads the migrations database/mysql/manifest.json lists, in the order it lists them (the
same order backend/db/migrate.js applies them; the folders are a taxonomy, the manifest is
the schedule), applies CREATE TABLE and the ADD, MODIFY,
DROP FOREIGN KEY and ADD CONSTRAINT clauses of ALTER TABLE, and writes one PlantUML
entity per table with its columns, primary key, foreign keys and one relation per
foreign key. Without the foreign-key clauses a table that later repoints its key
(the verification table moved from the legacy users table to app_users) would keep
being drawn against the table it no longer references. The
schema_migrations table that migrate.js creates itself is added at the end.

    python3 docs/architecture/tools/make-erd.py            # writes erd.puml
    python3 docs/architecture/tools/make-erd.py --check     # fails if erd.puml is stale
    python3 docs/architecture/tools/make-erd.py --root DIR  # replay another checkout

What the replay follows, which is the rule docs/architecture/HOW-TO-COUNT-THE-SCHEMA.md
states and tools/count-schema-objects.py applies:

  * CREATE TABLE adds a table. CREATE VIEW adds a view, drawn in its own package.
  * DROP TABLE removes one.
  * RENAME TABLE moves a name and keeps its kind, and repoints every foreign key that
    named the old name. 016_accounts.sql makes the one account table by renaming
    app_users to accounts, so a replay that follows only CREATE TABLE does not see
    accounts at all - it drew the seventeen foreign keys against the view that took the
    old name instead of the table they now reference.
  * A column is a column even when its name starts with CHECK, KEY, INDEX, UNIQUE,
    CONSTRAINT or PRIMARY: record_verifications.checked and checked_at are columns, and
    matching the constraint keywords as prefixes dropped both. A part is read as a
    table-level constraint only when its first word is one and what follows it is not a
    type, so `checked INT UNSIGNED` stays a column and `KEY ix_saved (account_id)` stays
    a key.
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))

GROUPS = [
    ('Identity and access', ['accounts', 'admin_scopes', 'admin_head_transfers', 'app_sessions', 'app_password_resets',
                             'roles', 'student_profiles', 'account_media', 'cv_files', 'profile_publications',
                             'student_achievements',
                             'sessions', 'schema_migrations']),
    ('Catalogue', ['providers',
                   'courses', 'course_skills', 'skill_index', 'course_attributes', 'course_listings', 'arabic_courses', 'course_completions', 'service_actions',
                   'courses_catalog', 'student_course_enrollments', 'completion_verifications']),
    ('Opportunities', ['internships', 'internship_skills', 'jobs', 'job_skills',
                       'employer_postings', 'employer_members', 'employer_invitations',
                       'opportunity_applications']),
    ('Learner activity', ['applications', 'follows', 'saved_items', 'user_roadmaps', 'student_skills',
                           'for_you_renders']),
    ('Messaging and trust', ['message_threads', 'messages', 'message_reactions', 'reports', 'moderation_queue',
                             'notifications', 'seed_runs']),
    ('Provider connectors', ['provider_connectors', 'provider_connector_runs', 'connector_sources']),
    ('Record verification', ['verification_runs', 'record_verifications']),
]

# Views are not tables: they hold no rows and nothing can declare a foreign key against
# them. They are drawn in their own package, with the columns their final SELECT exposes,
# because the API reads through them (app_users and users are read views over accounts).
VIEW_PACKAGE = 'Views (read over the tables above)'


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


# The type a column can be declared with. A part of a CREATE TABLE body is a column when
# its name is followed by one of these; anything else that starts with a constraint keyword
# is a constraint. Without the type in the pattern, `checked INT` matched the CHECK prefix
# and the column was dropped from the drawing.
TYPE_WORDS = (
    'tinyint', 'smallint', 'mediumint', 'int', 'integer', 'bigint', 'decimal', 'numeric', 'float', 'double', 'bit',
    'char', 'varchar', 'binary', 'varbinary', 'tinytext', 'text', 'mediumtext', 'longtext',
    'tinyblob', 'blob', 'mediumblob', 'longblob', 'date', 'time', 'datetime', 'timestamp', 'year', 'json',
    'enum', 'set', 'boolean', 'bool',
)
COL_RE = re.compile(r'`?(\w+)`?\s+((?:' + '|'.join(TYPE_WORDS) + r')\b(?:\s+UNSIGNED)?(?:\s*\([^)]*\))?)', re.I)
FK_RE = re.compile(r'FOREIGN KEY\s*\(\s*`?(\w+)`?\s*\)\s*REFERENCES\s*`?(\w+)`?\s*\(\s*`?(\w+)`?', re.I)
CONSTRAINT_RE = re.compile(r'^(UNIQUE|KEY|INDEX|FULLTEXT|SPATIAL|CONSTRAINT|CHECK|PRIMARY)\b', re.I)
RENAME_RE = re.compile(r'RENAME\s+TABLE\s+(.*)', re.I | re.S)
RENAME_PAIR_RE = re.compile(r'`?(\w+)`?\s+TO\s+`?(\w+)`?', re.I)
DROP_TABLE_RE = re.compile(r'DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?`?(\w+)`?', re.I)
VIEW_RE = re.compile(
    r'CREATE\s+(?:OR\s+REPLACE\s+)?(?:ALGORITHM\s*=\s*\w+\s+)?(?:DEFINER\s*=\s*\S+\s+)?'
    r'(?:SQL\s+SECURITY\s+\w+\s+)?VIEW\s+`?(\w+)`?\s*(?:\([^)]*\))?\s+AS\s+(.*)', re.I | re.S)


def migration_paths(sql_root, sql_manifest):
    """Every migration, in the order the runner applies it: the manifest's list, not a sort."""
    with open(sql_manifest, encoding='utf-8') as fh:
        manifest = json.load(fh)
    return [os.path.join(sql_root, entry['folder'], entry['file']) for entry in manifest['migrations']]


# A guarded migration prepares its DDL as a string literal: SET @sql := IF(..., 'ALTER TABLE ...',
# 'DO 0'); PREPARE ... The statement the database actually runs lives inside the quotes, so it is
# parsed here as well, or the diagram quietly loses the column the guard adds (040, 041, 043).
QUOTED_DDL_RE = re.compile(r"'((?:ALTER|CREATE)\s+TABLE\b[^']*)'", re.I)


def apply_statement(stmt, schema):
    head = stmt.strip().upper()
    if head.startswith('CREATE TABLE'):
        create(stmt, schema)
    elif VIEW_RE.match(stmt.strip()):
        create_view(stmt, schema)
    elif head.startswith('ALTER TABLE'):
        alter(stmt, schema)
    elif head.startswith('RENAME TABLE'):
        rename(stmt, schema)
    elif head.startswith('DROP TABLE'):
        drop(stmt, schema)


def parse(schema, sql_root, sql_manifest):
    for path in migration_paths(sql_root, sql_manifest):
        sql = strip_comments(open(path, encoding='utf-8').read())
        for stmt in statements(sql):
            apply_statement(stmt, schema)
            for quoted in QUOTED_DDL_RE.findall(stmt):
                apply_statement(quoted, schema)
    schema['schema_migrations'] = {
        'cols': [('filename', 'varchar(160)'), ('applied_at', 'datetime')],
        'pk': ['filename'],
        'fk': {},
        'kind': 'table',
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
        if not part:
            continue
        cm = COL_RE.match(part)
        if cm:
            cols.append((cm.group(1), cm.group(2)))
            continue
        if not CONSTRAINT_RE.match(part):
            continue
        if part.upper().startswith('PRIMARY KEY'):
            pk += re.findall(r'`?(\w+)`?', part[part.index('(') + 1:part.rindex(')')])
            continue
        fm = FK_RE.search(part)
        if fm:
            fk[fm.group(1)] = (fm.group(2), fm.group(3))
            named = re.match(r'CONSTRAINT\s+`?(\w+)`?', part, re.I)
            if named:
                fk_names[named.group(1)] = fm.group(1)
    schema[name] = {'cols': cols, 'pk': pk, 'fk': fk, 'fk_names': fk_names, 'kind': 'table'}


def select_list(body):
    """The SELECT list of a view body: everything between SELECT and the first top-level FROM."""
    start = 0
    head = re.match(r'\s*SELECT\s+(?:DISTINCT\s+|ALL\s+)?', body, re.I)
    if head:
        start = head.end()
    depth = 0
    for i in range(start, len(body)):
        ch = body[i]
        if ch == '(':
            depth += 1
        elif ch == ')':
            depth -= 1
        elif depth == 0 and body[i:i + 4].upper() == 'FROM' and (i == 0 or body[i - 1].isspace()):
            return body[start:i]
    return body[start:]


def view_columns(body):
    """The names a view exposes: the SELECT list's aliases, or the column each item ends with."""
    names = []
    for part in split_top(select_list(body)):
        part = part.strip()
        if not part:
            continue
        alias = re.search(r'\bAS\s+`?(\w+)`?\s*$', part, re.I)
        if alias:
            names.append(alias.group(1))
            continue
        idents = re.findall(r'`?(\w+)`?', part)
        if idents and idents[-1].upper() not in ('END', 'NULL', 'DISTINCT', 'ALL'):
            names.append(idents[-1])
    return names


def create_view(stmt, schema):
    m = VIEW_RE.match(stmt.strip())
    if not m:
        return
    name, body = m.group(1), m.group(2)
    schema[name] = {'cols': [(col, '') for col in view_columns(body)], 'pk': [], 'fk': {}, 'kind': 'view'}


def drop(stmt, schema):
    m = DROP_TABLE_RE.match(stmt.strip())
    if m:
        schema.pop(m.group(1), None)


def rename(stmt, schema):
    """RENAME TABLE moves a name, keeps its kind, and repoints the keys that named the old name.

    MySQL updates the foreign keys itself when a table is renamed, so the drawing has to do the
    same: 016 renames app_users to accounts and then creates a view called app_users, and every
    key written against app_users now references accounts.
    """
    m = RENAME_RE.match(stmt.strip())
    if not m:
        return
    for old, new in RENAME_PAIR_RE.findall(m.group(1)):
        if old not in schema:
            continue
        moved = {}
        for key, value in schema.items():
            moved[new if key == old else key] = value
        schema.clear()
        schema.update(moved)
        for entry in schema.values():
            for column, (parent, ref) in list(entry['fk'].items()):
                if parent == old:
                    entry['fk'][column] = (new, ref)


def alter(stmt, schema):
    m = re.search(r'ALTER\s+TABLE\s+`?(\w+)`?\s+(.*)', stmt, re.I | re.S)
    if not m or m.group(1) not in schema:
        return
    table = schema[m.group(1)]
    if table.get('kind') == 'view':
        return
    for part in split_top(m.group(2)):
        part = part.strip()
        upper = part.upper()
        if upper.startswith('ADD') and not upper.startswith(('ADD KEY', 'ADD UNIQUE', 'ADD INDEX', 'ADD CONSTRAINT', 'ADD PRIMARY', 'ADD FULLTEXT', 'ADD SPATIAL', 'ADD FOREIGN')):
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
    tables = [t for t in order if schema[t].get('kind') != 'view']
    views = [t for t in order if schema[t].get('kind') == 'view']
    # schema_migrations is drawn, because a live database has it, but it is not one of the migrations'
    # tables: migrate.js creates it. The title counts what the migrations leave and names the migrator's
    # table separately, which is the rule docs/architecture/HOW-TO-COUNT-THE-SCHEMA.md states, so the
    # number in the drawing and the number in the documents are the same number.
    schema_tables = [t for t in tables if t != 'schema_migrations']
    out = [
        '@startuml',
        "' Generated by docs/architecture/tools/make-erd.py from the migrations in",
        "' database/mysql/<role>/, in the order database/mysql/manifest.json gives them - the same",
        "' order backend/db/migrate.js applies them in.",
        "' Regenerate after any migration: python3 docs/architecture/tools/make-erd.py",
        f'title HuntYourTrack - MySQL schema ({len(schema_tables)} tables, {len(views)} views, '
        "plus the migrator's schema_migrations)",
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
    missing = [t for t in tables if t not in placed]
    assert not missing, f'unplaced tables: {missing}'
    seen = set()
    for title, group_tables in GROUPS:
        out.append(f'package "{title}" {{')
        for t in group_tables:
            if t in seen or t not in schema or schema[t].get('kind') == 'view':
                continue
            seen.add(t)
            pk, fk = set(schema[t]['pk']), schema[t]['fk']
            out.append(f'  entity "{t}" as {t} {{')
            for col, ty in schema[t]['cols']:
                mark = '*' if col in pk else ('+' if col in fk else ' ')
                out.append(f'    {mark} {col} : {pretty(ty)}')
            out.append('  }')
        out += ['}', '']
    if views:
        out.append("' views: no rows of their own, and nothing can declare a foreign key against one")
        out.append(f'package "{VIEW_PACKAGE}" {{')
        for v in views:
            out.append(f'  entity "{v}" as {v} {{')
            for col, _ in schema[v]['cols']:
                out.append(f'    {col}')
            out.append('  }')
        out += ['}', '']
    out.append("' one relation per foreign key")
    seen_rel = set()
    for t in tables:
        for col, (parent, _) in schema[t]['fk'].items():
            if (t, col) in seen_rel:
                continue
            seen_rel.add((t, col))
            out.append(f'{t} }}o--|| {parent} : {col}')
    out += ['', '@enduml']
    return '\n'.join(out) + '\n'


def main(argv):
    root = ROOT
    if '--root' in argv:
        root = os.path.abspath(argv[argv.index('--root') + 1])
    sql_root = os.path.join(root, 'database', 'mysql')
    sql_manifest = os.path.join(sql_root, 'manifest.json')
    out_path = os.path.join(root, 'docs', 'architecture', 'erd.puml')
    schema = parse({}, sql_root, sql_manifest)
    order = list(schema.keys())
    if 'schema_migrations' in order:
        order = [t for t in order if t != 'schema_migrations'] + ['schema_migrations']
    text = render(schema, order)
    if '--check' in argv:
        current = open(out_path, encoding='utf-8').read() if os.path.exists(out_path) else ''
        if current != text:
            print('erd.puml is stale: run python3 docs/architecture/tools/make-erd.py')
            return 1
        print(f'erd.puml matches {len(order)} objects')
        return 0
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    open(out_path, 'w', encoding='utf-8').write(text)
    tables = [t for t in order if schema[t].get('kind') != 'view']
    views = [t for t in order if schema[t].get('kind') == 'view']
    print(f'wrote {out_path}: {len([t for t in tables if t != "schema_migrations"])} tables, {len(views)} views, '
          f'{sum(len(v["fk"]) for v in schema.values())} foreign keys')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
