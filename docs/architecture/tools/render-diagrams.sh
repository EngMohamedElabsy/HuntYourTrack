#!/usr/bin/env bash
# Render docs/architecture/*.puml and compare the result with the committed .svg and .png.
#
# The .puml is the source of truth; the images are renders committed so GitHub shows them.
#
# It renders three files per .puml: the png and the svg with the pinned PlantUML jar, and the pdf from
# that svg with PyMuPDF (the MuPDF binding, which is what every committed pdf in this folder was made
# with - see versions/README.md, "How the drawings were made"). The pdfs used to be made by hand, and
# erd.pdf drifted from its source for exactly that reason: nothing regenerated it and nothing checked
# it.
#
# The pdf carries the sha256 of the .puml it was rendered from in its own metadata, so --check can ask
# each pdf what it was drawn from instead of comparing bytes. Bytes are not comparable: a different
# PyMuPDF build writes a different file for the same drawing, the same way a different graphviz build
# does for the png. The metadata answers the only question that matters - is this pdf the picture of
# the source in front of me - on any machine.
#
# WHAT IT NEEDS: java and graphviz dot for --write and for the advisory render, and python3 with
# PyMuPDF for both modes, because --check reads the pdfs. `python3 -m pip install pymupdf` is the
# install line, and the script refuses with it rather than leaving a stale pdf behind.
#
# The twelve pdfs in this folder are covered. The dated snapshots under versions/ are not: each is the
# schema as it stood on its own date, they have their own recipe in versions/README.md, and they are
# not regenerated when today's schema moves.
# They drifted by hand once already: the ERD was regenerated, the pictures were not, and a
# stale-check on the .puml could not see it because the .puml was right.
#
#   render-diagrams.sh --check    fail when a committed image is not what the source renders
#   render-diagrams.sh --write    re-render in place and record the toolchain that did it
#
# What --check compares is age, not bytes. A render is not byte-stable across machines: the
# committed images were made with one graphviz build and one JDK, and the CI runner has a
# different build of the same graphviz and a different JDK, so `cmp` against a fresh render
# failed on every run for weeks while the diagrams themselves were correct. A check that
# demands byte equality between two environments is asking for something that cannot hold.
#
# So --write records the sha256 of every .puml beside the images it rendered, and --check
# compares the current .puml hashes with that record. A source that changed after its images
# were rendered fails, naming the file and both hashes - which is the defect this script was
# written for ("the ERD was regenerated, the pictures were not"). The toolchain is still
# recorded and still printed, as information: when the bytes differ but the sources match,
# that is a different machine, not a stale diagram.
#
# --check --advisory-bytes additionally renders here and prints which images differ from a
# local render. It never fails the build, because it can only ever answer "this machine
# renders differently", which is true of most machines.
#
# The pin is still the point for PlantUML: a fixed version, verified against a checksum.
set -euo pipefail

PLANTUML_VERSION="1.2024.7"
PLANTUML_SHA256="cb42e3272fedecc0ed20ee0c9cef31873d1c42a489043971038631d357f467e6"
PLANTUML_URL="https://repo1.maven.org/maven2/net/sourceforge/plantuml/plantuml/${PLANTUML_VERSION}/plantuml-${PLANTUML_VERSION}.jar"

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIAGRAMS="$(dirname "$HERE")"
CACHE="${PLANTUML_CACHE:-${TMPDIR:-/tmp}/hyt-plantuml}"
JAR="$CACHE/plantuml-${PLANTUML_VERSION}.jar"
RECORD="$HERE/render-toolchain.txt"
SOURCES="$HERE/render-sources.txt"

mode="${1:---check}"
# --out DIR keeps the fresh renders, so CI can upload them as the artifact that makes a
# failure a download-and-commit instead of a local toolchain chase
out_dir=""
advisory=""
for arg in "$@"; do
  case "$arg" in
    --advisory-bytes) advisory=1 ;;
  esac
done
# --out is made absolute here: render_into() changes directory into docs/architecture, so a
# relative path would write the fresh renders inside the source tree instead of the artifact
# directory, and the upload step would find nothing.
if [ "${2:-}" = "--out" ]; then out_dir="${3:?--out needs a directory}"; mkdir -p "$out_dir"; out_dir="$(cd "$out_dir" && pwd)"; fi
if [ "${4:-}" = "--out" ]; then out_dir="${5:?--out needs a directory}"; mkdir -p "$out_dir"; out_dir="$(cd "$out_dir" && pwd)"; fi

# The hash check needs no toolchain: it compares sources with the record of what was last
# rendered, which is the same answer on a laptop, a container and the CI runner.
record_sources() {
  local out="$1"
  {
    echo "# sha256 of every .puml at the moment its images were rendered"
    echo "# written by: bash docs/architecture/tools/render-diagrams.sh --write"
    ( cd "$DIAGRAMS" && sha256sum ./*.puml | sed 's|\./||' | sort -k2 )
  } > "$out"
}

source_sha() {
  ( cd "$DIAGRAMS" && sha256sum "./$1" | cut -d' ' -f1 )
}

# Rendering is only needed by --write and by the advisory byte compare.
need_render=""
[ "$mode" = "--write" ] && need_render=1
[ -n "$advisory" ] && need_render=1

if [ -n "$need_render" ]; then
  # graphviz is not installed on the runner image, so say so plainly instead of rendering a
  # different layout and blaming the diagram
  if ! command -v dot >/dev/null 2>&1; then
    echo "graphviz dot is not on PATH; the ERD needs it (apt-get install -y graphviz)" >&2
    exit 2
  fi
  if ! command -v java >/dev/null 2>&1; then
    echo "java is not on PATH; PlantUML needs it" >&2
    exit 2
  fi

mkdir -p "$CACHE"
cached_sha=""
[ -f "$JAR" ] && cached_sha="$(sha256sum "$JAR" | cut -d' ' -f1)"
if [ "$cached_sha" != "$PLANTUML_SHA256" ]; then
  # A truncated download is what this loop is for: run #828, #839 and #842 each went red on a fresh jar
  # whose sha256 did not match, and a second download of the same URL matched. Three attempts, then it
  # is red - a checksum that mismatches three times running is a change at the other end, and no amount
  # of retrying should hide it.
  # Runs #828, #839, #842 and #857 all failed with the SAME wrong hash on every attempt, so the body
  # is a fixed response from the runner's network, not a truncated jar. A retry seconds apart does not
  # help against that, so the backoff is longer, and each mismatch says what came back: status, size
  # and the first 200 bytes as text (printed, never executed).
  attempt=1
  max_attempts=3
  while :; do
    echo "downloading PlantUML $PLANTUML_VERSION (attempt $attempt of $max_attempts)"
    rm -f "$JAR.tmp"
    http_code="$(curl -sSL --retry 2 --retry-delay 2 --retry-all-errors -o "$JAR.tmp" -w '%{http_code}' "$PLANTUML_URL" || echo curl-failed)"
    if [ -f "$JAR.tmp" ]; then
      attempt_sha="$(sha256sum "$JAR.tmp" | cut -d' ' -f1)"
      if [ "$attempt_sha" = "$PLANTUML_SHA256" ]; then
        mv "$JAR.tmp" "$JAR"
        echo "plantuml jar verified: $attempt_sha"
        break
      fi
      echo "attempt $attempt: plantuml jar checksum mismatch: expected $PLANTUML_SHA256, got $attempt_sha" >&2
      echo "attempt $attempt: HTTP $http_code, $(wc -c < "$JAR.tmp") bytes; first 200 bytes as text:" >&2
      head -c 200 "$JAR.tmp" | tr -c '[:print:]\n' '.' >&2
      echo >&2
    else
      echo "attempt $attempt: plantuml jar download failed (HTTP $http_code)" >&2
    fi
    if [ "$attempt" -ge "$max_attempts" ]; then
      echo "plantuml jar could not be fetched and verified in $max_attempts attempts; the URL or the pinned checksum needs a look" >&2
      rm -f "$JAR.tmp"
      exit 2
    fi
    sleep $((attempt * 20))
    attempt=$((attempt + 1))
  done
fi

  actual_sha="$(sha256sum "$JAR" | cut -d' ' -f1)"
  if [ "$actual_sha" != "$PLANTUML_SHA256" ]; then
    echo "plantuml jar checksum mismatch: expected $PLANTUML_SHA256, got $actual_sha" >&2
    exit 2
  fi

  java_version="$(java -version 2>&1 | head -1)"
  dot_version="$(dot -V 2>&1 | head -1)"
  toolchain="plantuml ${PLANTUML_VERSION}
${java_version}
${dot_version}
flags: -tpng -Sdpi=110 for the png, -tsvg for the svg"

  render_into() {
    local out="$1"
    mkdir -p "$out"
    ( cd "$DIAGRAMS" && java -DPLANTUML_LIMIT_SIZE=20000 -jar "$JAR" -tpng -Sdpi=110 -o "$out" ./*.puml >/dev/null )
    ( cd "$DIAGRAMS" && java -DPLANTUML_LIMIT_SIZE=20000 -jar "$JAR" -tsvg -o "$out" ./*.puml >/dev/null )
    render_pdfs "$out"
  }
fi

# The pdf, from the svg PlantUML just wrote, with the source hash in its metadata. Same tool the
# committed pdfs were made with, and the recipe versions/README.md documents.
pymupdf_required() {
  if ! python3 -c 'import pymupdf' >/dev/null 2>&1; then
    echo "PyMuPDF is not installed, so the pdfs cannot be rendered or checked." >&2
    echo "  install it with: python3 -m pip install pymupdf" >&2
    echo "  (it is the MuPDF binding; every committed pdf in docs/architecture was made with it)" >&2
    exit 2
  fi
}

render_pdfs() {
  python3 - "$DIAGRAMS" "$1" <<'PYPDF'
import hashlib, os, sys
import pymupdf

diagrams, out = sys.argv[1], sys.argv[2]
written = 0
for name in sorted(os.listdir(diagrams)):
    if not name.endswith('.puml'):
        continue
    base = name[:-5]
    svg = os.path.join(out, base + '.svg')
    if not os.path.exists(svg):
        continue
    source = os.path.join(diagrams, name)
    digest = hashlib.sha256(open(source, 'rb').read()).hexdigest()
    drawing = pymupdf.open(svg)
    pdf = pymupdf.open('pdf', drawing.convert_to_pdf())
    pdf.set_metadata({'title': base, 'keywords': 'hyt-source-sha256:' + digest, 'producer': 'PyMuPDF'})
    pdf.save(os.path.join(out, base + '.pdf'))
    pdf.close()
    drawing.close()
    written += 1
print(f'rendered {written} pdfs from their svgs')
PYPDF
}

# --check reads each pdf's own record of the source it was drawn from.
check_pdfs() {
  python3 - "$DIAGRAMS" <<'PYCHECK'
import hashlib, os, sys
import pymupdf

diagrams = sys.argv[1]
problems = []
count = 0
for name in sorted(os.listdir(diagrams)):
    if not name.endswith('.puml'):
        continue
    base = name[:-5]
    count += 1
    pdf_path = os.path.join(diagrams, base + '.pdf')
    digest = hashlib.sha256(open(os.path.join(diagrams, name), 'rb').read()).hexdigest()
    if not os.path.exists(pdf_path):
        problems.append(f'  {base}.pdf is missing (run --write)')
        continue
    pdf = pymupdf.open(pdf_path)
    keywords = (pdf.metadata or {}).get('keywords') or ''
    pdf.close()
    if 'hyt-source-sha256:' not in keywords:
        problems.append(f'  {base}.pdf does not record the source it was drawn from (run --write)')
        continue
    drawn_from = keywords.split('hyt-source-sha256:')[1].split()[0].strip()
    if drawn_from != digest:
        problems.append(f'  {base}.pdf\n    drawn from: {drawn_from}\n    source now: {digest}')
if problems:
    print('these pdfs are not the picture of their source:', file=sys.stderr)
    print('\n'.join(problems), file=sys.stderr)
    sys.exit(1)
print(f'{count} pdfs match the sources they were drawn from')
PYCHECK
}

if [ "$mode" = "--write" ]; then
  pymupdf_required
  render_into "$DIAGRAMS"
  printf '%s\n' "$toolchain" > "$RECORD"
  record_sources "$SOURCES"
  echo "rendered $(cd "$DIAGRAMS" && ls ./*.puml | wc -l) diagrams in place"
  echo "recorded the source hashes those images were rendered from: $SOURCES"
  printf '%s\n' "$toolchain"
  exit 0
fi

if [ ! -f "$SOURCES" ]; then
  echo "no source record at $SOURCES, so there is nothing to compare the images against." >&2
  echo "run: bash docs/architecture/tools/render-diagrams.sh --write  (or restore the record from git)" >&2
  exit 1
fi

stale=""
unrecorded=""
missing=""
for puml in "$DIAGRAMS"/*.puml; do
  base="$(basename "$puml")"
  now="$(source_sha "$base")"
  was="$(awk -v f="$base" '$2 == f { print $1 }' "$SOURCES")"
  if [ -z "$was" ]; then
    unrecorded="$unrecorded $base"
  elif [ "$was" != "$now" ]; then
    stale="$stale
  $base
    rendered from: $was
    now:           $now"
  fi
done
for recorded in $(awk '!/^#/ { print $2 }' "$SOURCES"); do
  [ -f "$DIAGRAMS/$recorded" ] || missing="$missing $recorded"
done

if [ -z "$stale$unrecorded$missing" ]; then
  echo "every diagram source matches the record of what was last rendered ($(cd "$DIAGRAMS" && ls ./*.puml | wc -l) sources)"
  pymupdf_required
  check_pdfs
  if [ -f "$RECORD" ]; then
    echo "images were rendered with:"
    sed 's/^/  /' "$RECORD"
  fi
  if [ -n "$advisory" ]; then
    if [ -n "$out_dir" ]; then
      TMP="$out_dir"
      mkdir -p "$TMP"
    else
      TMP="$(mktemp -d)"
      trap 'rm -rf "$TMP"' EXIT
    fi
    render_into "$TMP"
    differ=""
    for puml in "$DIAGRAMS"/*.puml; do
      b="$(basename "$puml" .puml)"
      for ext in svg png; do
        cmp -s "$DIAGRAMS/$b.$ext" "$TMP/$b.$ext" || differ="$differ $b.$ext"
      done
    done
    echo
    if [ -z "$differ" ]; then
      echo "advisory: this machine renders the committed images byte for byte"
    else
      echo "advisory (never fails): these images differ from a render on this machine:$differ"
      echo "advisory: this is what a different graphviz build or JDK looks like; the sources above are unchanged"
      if [ -f "$RECORD" ]; then
        echo "advisory: rendered now with:"
        printf '  %s\n' "$toolchain"
      fi
    fi
  fi
  exit 0
fi

[ -n "$stale" ] && {
  echo "these diagrams were not re-rendered after their source changed:$stale"
  echo
}
[ -n "$unrecorded" ] && {
  echo "these sources have no record, so no image can be shown to match them:$unrecorded"
  echo "  (a new .puml needs: bash docs/architecture/tools/render-diagrams.sh --write)"
  echo
}
[ -n "$missing" ] && {
  echo "the record names sources that no longer exist:$missing"
  echo "  (re-run --write to record the current set)"
  echo
}
echo "the images are older than their sources. Re-render them:"
echo "  bash docs/architecture/tools/render-diagrams.sh --write"
echo "then commit the images, render-toolchain.txt and render-sources.txt."
if [ -f "$RECORD" ]; then
  echo
  echo "images were rendered with:"
  sed 's/^/  /' "$RECORD"
fi
if command -v dot >/dev/null 2>&1 && command -v java >/dev/null 2>&1; then
  echo
  echo "this machine has:"
  printf '  %s\n' "$(java -version 2>&1 | head -1)"
  printf '  %s\n' "$(dot -V 2>&1 | head -1)"
  echo "  (informational: a different toolchain changes the bytes, never the source hashes)"
fi
exit 1
