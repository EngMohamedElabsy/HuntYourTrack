#!/usr/bin/env python3
"""Record edx-logo.svg as a wordmark and nothing else.

The pair guard counts an SVG whose paths carry more than one colour as a lockup that may hold a
separable symbol. edX's vector is white lettering on the dark panel the mark is built from: the
panel is the mark's ground, not a symbol that can be lifted out of it. Recorded the way skillshare
and L&T are, so the backlog number goes back to its baseline instead of growing.

Run from the repository root: python3 scripts/logos/record-edx-wordmark.py
"""
import json

PATH = 'scripts/logos/symbol-cuts.json'

doc = json.load(open(PATH))
doc.setdefault('wordmarkOnly', {})['edx-logo.svg'] = {
    'note': (
        'the file is the word and nothing else: "edX" set in white on the dark panel the mark is '
        'built from. The panel is the mark\'s own ground, not a symbol that can be lifted out of it, '
        'and there is no second half in the artwork to cut'
    ),
    'checkedOn': '2026-12-23',
    'checkedBy': 'wordmark lane',
}
json.dump(doc, open(PATH, 'w'), ensure_ascii=False, indent=1)
print('recorded edx-logo.svg in', PATH)
