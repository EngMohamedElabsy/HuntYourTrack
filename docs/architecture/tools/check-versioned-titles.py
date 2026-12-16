#!/usr/bin/env python3
"""Check title-free versioned diagram sources and their recorded renders."""
from hashlib import sha256
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1] / "versions"
RECORD = ROOT / "render-sources.txt"
sources = sorted(source for source in ROOT.rglob("*.puml") if source.parent.name != "original-sources")
if not sources:
    print(f"FAIL: no versioned PlantUML sources found under {ROOT}")
    raise SystemExit(1)

issues = []
recorded = {}
if RECORD.is_file():
    for number, line in enumerate(RECORD.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        parts = line.split(maxsplit=1)
        if len(parts) != 2:
            issues.append(f"{RECORD.name}:{number}: malformed render record row")
            continue
        digest, name = parts
        if name in recorded:
            issues.append(f"{RECORD.name}:{number}: duplicate source record for {name}")
        recorded[name] = digest
else:
    issues.append(f"{RECORD.name}: missing source hashes recorded at render time")

found = set()
for source in sources:
    name = source.relative_to(ROOT.parent).as_posix()
    found.add(name)
    for number, line in enumerate(source.read_text(encoding="utf-8").splitlines(), 1):
        if re.match(r"^title(?:\s|$)", line):
            issues.append(f"{name}:{number}: top-level title directive")
    actual = sha256(source.read_bytes()).hexdigest()
    if recorded.get(name) != actual:
        issues.append(f"{name}: source differs from its recorded render hash")
    for suffix in (".svg", ".png", ".pdf"):
        sibling = source.with_suffix(suffix)
        if not sibling.is_file():
            issues.append(f"{sibling.relative_to(ROOT.parent)}: rendered file missing")
for name in sorted(set(recorded) - found):
    issues.append(f"{name}: recorded source no longer exists")

if issues:
    print(f"FAIL: {len(issues)} issue(s) across {len(sources)} versioned diagrams")
    print("\n".join(issues))
    raise SystemExit(1)

print(f"PASS: {len(sources)} versioned sources have no top-level title, match their render hashes, and have SVG, PNG and PDF renders")
