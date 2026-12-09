#!/usr/bin/env bash
# Render docs/architecture/*.puml and compare the result with the committed .svg and .png.
#
# The .puml is the source of truth; the images are renders committed so GitHub shows them.
# They drifted by hand once already: the ERD was regenerated, the pictures were not, and a
# stale-check on the .puml could not see it because the .puml was right.
#
#   render-diagrams.sh --check    fail when a committed image is not what the source renders
#   render-diagrams.sh --write    re-render in place and record the toolchain that did it
#
# The pin is the whole point: PlantUML is downloaded at a fixed version and verified against
# a checksum, and the versions that produced the committed images are recorded next to them.
# When the check fails, both toolchains are printed, so a reader can tell "the diagram is
# stale" from "the toolchain moved" before chasing the wrong thing.
set -euo pipefail

PLANTUML_VERSION="1.2024.7"
PLANTUML_SHA256="cb42e3272fedecc0ed20ee0c9cef31873d1c42a489043971038631d357f467e6"
PLANTUML_URL="https://repo1.maven.org/maven2/net/sourceforge/plantuml/plantuml/${PLANTUML_VERSION}/plantuml-${PLANTUML_VERSION}.jar"

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIAGRAMS="$(dirname "$HERE")"
CACHE="${PLANTUML_CACHE:-${TMPDIR:-/tmp}/hyt-plantuml}"
JAR="$CACHE/plantuml-${PLANTUML_VERSION}.jar"
RECORD="$HERE/render-toolchain.txt"

mode="${1:---check}"
# --out DIR keeps the fresh renders, so CI can upload them as the artifact that makes a
# failure a download-and-commit instead of a local toolchain chase
out_dir=""
# --out is made absolute here: render_into() changes directory into docs/architecture, so a
# relative path would write the fresh renders inside the source tree instead of the artifact
# directory, and the upload step would find nothing.
if [ "${2:-}" = "--out" ]; then out_dir="${3:?--out needs a directory}"; mkdir -p "$out_dir"; out_dir="$(cd "$out_dir" && pwd)"; fi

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
}

if [ "$mode" = "--write" ]; then
  render_into "$DIAGRAMS"
  printf '%s\n' "$toolchain" > "$RECORD"
  echo "rendered $(cd "$DIAGRAMS" && ls ./*.puml | wc -l) diagrams in place"
  printf '%s\n' "$toolchain"
  exit 0
fi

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
  base="$(basename "$puml" .puml)"
  for ext in svg png; do
    committed="$DIAGRAMS/$base.$ext"
    fresh="$TMP/$base.$ext"
    if [ ! -f "$committed" ]; then
      differ="$differ $base.$ext(missing)"
    elif ! cmp -s "$committed" "$fresh"; then
      differ="$differ $base.$ext"
    fi
  done
done

if [ -z "$differ" ]; then
  echo "all diagram images match their sources"
  exit 0
fi

echo "these committed images are not what their source renders:$differ"
echo
echo "toolchain that rendered just now:"
printf '%s\n' "$toolchain"
echo
if [ -f "$RECORD" ]; then
  echo "toolchain recorded for the committed images:"
  cat "$RECORD"
else
  echo "no toolchain recorded for the committed images ($RECORD is missing)"
fi
echo
echo "if the two toolchains above differ, the toolchain moved and the images are not stale;"
echo "re-run: bash docs/architecture/tools/render-diagrams.sh --write, then commit the images"
echo "and the updated render-toolchain.txt. If they match, the source changed and the images"
echo "were not regenerated."
exit 1
