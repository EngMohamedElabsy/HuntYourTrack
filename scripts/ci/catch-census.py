#!/usr/bin/env python3
"""Count every catch in the frontend and say what each one does with a failure.

The defect this exists to find is a catch that turns a genuine error into an empty list, so a
page that could not read anything draws "nothing here" and looks like a page with nothing to
show. That is how a wrong column name stayed hidden behind a 200 with an empty array for a day.

A sweep that reports only the sites it changed is not a sweep, so this prints the whole census
and, with --list <class>, every site in one class:

    python3 scripts/ci/catch-census.py
    python3 scripts/ci/catch-census.py --list silent-empty

Classes, first match wins:

    tolerance     the try it belongs to reads something optional (storage, JSON.parse, a canvas
                  context, an observer) or the handler names AbortError; a missing thing here is
                  the normal case, not a failure
    visible       the handler ends in something a person reads: a status line, an error box, a
                  sentence, a thrown error
    logged        the handler only writes a line to the console
    silent-empty  the handler does nothing, returns [] / null / undefined / false, or holds a
                  comment and nothing else - the shape that hides a failure
    unknown       the handler does something this script cannot judge from the text; a person
                  has to read it, and it is reported as unexamined rather than as kept

Run it from the repository root. It changes nothing.
"""
import os, re, json, sys

ROOTS = ['frontend/js', 'frontend/pages']
files = []
for r in ROOTS:
    for dp, dn, fn in os.walk(r):
        for f in fn:
            if f.endswith(('.js', '.html')):
                files.append(os.path.join(dp, f))
files.append('frontend/index.html')
files = sorted(set(files))

CATCH = re.compile(r'\.catch\s*\(|catch\s*\(|catch\s*\{')

def block_after(text, idx):
    """Return the text of the braced block starting at or after idx."""
    start = text.find('{', idx)
    if start < 0:
        return ''
    depth = 0
    for i in range(start, min(len(text), start + 4000)):
        if text[i] == '{':
            depth += 1
        elif text[i] == '}':
            depth -= 1
            if depth == 0:
                return text[start:i + 1]
    return text[start:start + 400]

def call_args(text, idx):
    """Return the argument text of the call whose '(' is at idx-1-ish."""
    start = text.find('(', idx)
    if start < 0:
        return ''
    depth = 0
    for i in range(start, min(len(text), start + 2000)):
        if text[i] == '(':
            depth += 1
        elif text[i] == ')':
            depth -= 1
            if depth == 0:
                return text[start + 1:i]
    return text[start:start + 400]

TOLERANCE_TOKENS = ('localStorage', 'sessionStorage', 'JSON.parse', 'matchMedia', 'navigator.',
                    'getContext', 'requestAnimationFrame', 'decodeURIComponent', 'encodeURIComponent',
                    'AbortError', 'IntersectionObserver', 'ResizeObserver', 'querySelector',
                    'customElements', 'Notification', 'serviceWorker', 'URL(')
VISIBLE = re.compile(r'setStatus|showError|showStatus|renderError|errorState|failState|toast|'
                     r'statusBox|reportError|announce|could not|failed|problem|unavailable', re.I)
LOG = re.compile(r'console\.(warn|error|info|log)|HYT_LOG|debugWarn')
EMPTY = re.compile(r'^\s*(\{\s*\}|return\s*(\[\s*\]|null|undefined|false|\{\s*\})\s*;?\s*)$')
COMMENT_ONLY = re.compile(r'^\s*(\{\s*(/\*.*?\*/\s*|//[^\n]*\s*)*\}\s*)$', re.S)

sites = []
for f in files:
    text = open(f, encoding='utf-8').read()
    for m in CATCH.finditer(text):
        idx = m.start()
        line = text.count('\n', 0, idx) + 1
        if m.group(0).startswith('.'):
            body = call_args(text, idx)
        else:
            body = block_after(text, idx)
        # the try block this catch belongs to, for tolerance detection
        head = text[max(0, idx - 1500):idx]
        try_at = head.rfind('try')
        context = head[try_at:] if try_at >= 0 else ''
        b = body.strip()
        if TOLERANCE_TOKENS and any(t in context for t in TOLERANCE_TOKENS) and not VISIBLE.search(b):
            cls = 'tolerance'
        elif 'AbortError' in b:
            cls = 'tolerance'
        elif VISIBLE.search(b):
            cls = 'visible'
        elif LOG.search(b):
            cls = 'logged'
        elif EMPTY.match(b) or COMMENT_ONLY.match(b) or b in ('', 'e', 'err', '_e', '_'):
            cls = 'silent-empty'
        else:
            cls = 'unknown'
        sites.append({'file': f, 'line': line, 'class': cls,
                      'text': ' '.join(text[idx:idx + 220].split())[:200]})

from collections import Counter
c = Counter(s['class'] for s in sites)
for k, v in c.most_common():
    print('%4d  %s' % (v, k))
print('total', len(sites))
json.dump(sites, open('/tmp/catch-sweep.json', 'w'), indent=0)

if '--list' in sys.argv:
    want = sys.argv[sys.argv.index('--list') + 1]
    for s in sites:
        if s['class'] == want:
            print('%s:%d  %s' % (s['file'], s['line'], s['text']))
