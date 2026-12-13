#!/bin/bash
# Preflight for the palette clips: does the build I am about to shoot equal the build the host serves?
#
# A clip's frames depend on these files and nothing else. If any of them differs between the host
# and the local worktree, a frame in the clip is a picture of something the site no longer serves,
# which is the failure that made three sets stale in one afternoon.
#
#   scripts/palette-preflight.sh          check the tree against whatever the host serves now
#   scripts/palette-preflight.sh <stamp>  also assert the host is serving that stamp
#   PIN=1 scripts/palette-preflight.sh    also compare against the pinned baseline
#
# Exit 0: every file matches. Exit 1: something differs, with the file named.
set -u
# the app serves the site, so this measures whatever address you give it; there is no
# published static copy to default to any more
HOST=${HOST:-http://127.0.0.1:3000}
LOCAL=${LOCAL:-$(cd "$(dirname "$0")/../frontend" 2>/dev/null && pwd)}
PINFILE=${PINFILE:-/tmp/pal-pin.txt}
# Assets are served byte-for-byte as they sit in the repo, so host and worktree can be compared
# directly. Pages are not: the deploy writes ?v=<stamp> into their script tags, so the same page
# hashes differently on the host and on disk. Pages are therefore compared against the pinned
# baseline, host to host, which is what catches a copy change between two shoots.
ASSETS="css/system.css css/style.css css/landing.css css/workspace-dock.css
js/shared-shell.js js/appearance-boot.js js/local-api.js js/i18n.js"
PAGES="index.html pages/student.html pages/courses.html pages/details.html pages/jobs.html pages/providers.html"

want=${1:-}
stamp=$(curl -s -m 20 "$HOST/pages/student.html" | grep -o '?v=[a-z0-9]*' | sort | uniq -c | sort -rn | head -1 | grep -o '[a-z0-9]\{8,\}')
echo "host stamp: ${stamp:-unknown}"
fail=0
if [ -n "$want" ] && [ "$want" != "$stamp" ]; then
  echo "MISMATCH stamp: host serves $stamp, expected $want"
  fail=1
fi

tmp=$(mktemp); : > "$tmp"
for f in $ASSETS; do
  h=$(curl -s -m 25 "$HOST/$f?v=$stamp" | sha1sum | cut -c1-16)
  if [ -f "$LOCAL/$f" ]; then l=$(sha1sum "$LOCAL/$f" | cut -c1-16); else l="missing"; fi
  if [ "$h" = "$l" ]; then s="same"; else s="DIFFERS"; fail=1; fi
  printf '%-28s host %s  worktree %s  %s\n' "$f" "$h" "$l" "$s" | tee -a "$tmp"
  echo "$f $stamp $h" >> "$tmp.pin"
done
for f in $PAGES; do
  h=$(curl -s -m 25 "$HOST/$f?v=$stamp" | sha1sum | cut -c1-16)
  printf '%-28s host %s  (page: stamp injected, pinned only)\n' "$f" "$h" | tee -a "$tmp"
  echo "$f $stamp $h" >> "$tmp.pin"
done

# the gallery is what the panel beat shows, so it is part of the picture too
gal=$(curl -s -m 25 "$HOST/js/shared-shell.js?v=$stamp" | grep -o "'\(volt\|pearl\|bloom\|drift\|blue\|pink\|sage\|brown\|lime\|lavender\|night-violet\|oat\|charcoal\|ember\)': { name:" | wc -l)
echo "gallery palettes on host: $gal (expected 13)"
[ "$gal" = "13" ] || fail=1

if [ "${PIN:-0}" = "1" ] && [ -f "$PINFILE" ]; then
  echo "--- against the pinned baseline in $PINFILE"
  while read -r f st hh; do
    now=$(grep -m1 "^$f " "$tmp.pin" | awk '{print $3}')
    [ "$now" = "$hh" ] && echo "  $f pinned $hh  unchanged" || { echo "  $f pinned $hh  NOW $now"; fail=1; }
  done < "$PINFILE"
fi
[ "${PIN:-0}" = "1" ] && sort -u "$tmp.pin" > "$PINFILE"
rm -f "$tmp" "$tmp.pin"
[ "$fail" = "0" ] && echo "PREFLIGHT OK - the worktree is the served build" || echo "PREFLIGHT FAILED - do not roll"
exit $fail
