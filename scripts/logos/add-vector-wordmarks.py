#!/usr/bin/env python3
"""Record the five vector wordmarks that were already in the tree as the wordmark half.

Run from the repository root: python3 scripts/logos/add-vector-wordmarks.py
"""
import json

PATH = 'scripts/logos/mark-verdicts.json'

ADD = {
    'cisco': ('cisco.png', 'cisco-logo.svg', 1000, 527),
    'edx': ('edx.png', 'edx-logo.svg', 1000, 521),
    'ibm': ('ibm.png', 'ibm-logo.svg', 1000, 397),
    'microsoft': ('microsoft.png', 'microsoft-logo.svg', 1000, 214),
    'nvidia': ('nvidia.png', 'nvidia-logo.svg', 1000, 190),
}

verdicts = json.load(open(PATH))
for slug, (old, new, width, height) in ADD.items():
    entry = verdicts['marks'].setdefault(slug, {})
    print(slug, 'was:', json.dumps(entry)[:200])
    entry['file'] = old
    entry['verdict'] = 'verified'
    entry['kind'] = 'wordmark'
    entry['draw'] = new
    entry['width'] = width
    entry['height'] = height
    entry['source'] = (
        'frontend/assets/logos/%s was already in this repository; its content was compared with '
        '%s, the file it replaces, on 2026-12-23 and is the same lockup in the same colours'
        % (new, old)
    )
    entry['attributionChanges'] = (
        'wordmark half moved from the %s raster to the vector %s already in the tree; nothing fetched'
        % (old, new)
    )
json.dump(verdicts, open(PATH, 'w'), ensure_ascii=False, indent=1)
print('written', PATH)
