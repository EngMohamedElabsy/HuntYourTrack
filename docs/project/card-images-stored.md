# Card pictures: the URL a card draws, the hash that catches a change, and the size it asks for

Written 23 December 2026, after the switch to link-only. Every number here was measured on this
tree.

## Why

A card used to point its `<img>` at whatever URL the provider's page published. That URL is not a
fact we hold. The file behind it can be replaced at any time, and on 15 December one was: a course
row's picture came from a page that had been poisoned, the card painted a QQPALACE gambling poster,
and nothing in the repository could tell that the picture had changed - because the repository never
had the picture, only a link to it.

The answer then was to keep a copy of every picture. That answer cost 9,958 files and 95.5 MiB of
repository, and it was the copy, not the hash, that did the work nobody wanted: the bytes had to be
regenerated, pruned, renamed when they changed, and kept in step with three other files. The hash is
the part that mattered.

A second, smaller failure came from the same gap: the spam purge removed that row from
`frontend/data/card-images.json`, but `frontend/js/card-images.js` - the map the cards actually read
- was never rebuilt from it, so the poster stayed live on the card. That one is fixed and guarded
(`scripts/ci/verify-client-map.js`).

## What the tree carries: nothing

`frontend/assets/card-images/` is gone. 9,958 files, 95.5 MiB, deleted in one commit; the tree went
from 474.3 MiB to about 378 MiB. No picture is stored anywhere else either. A card draws the URL its
record's own page published.

## What the registry holds

`database/registry/card-images-stored.json`, one line per record that has been read:

    "course:course-28digital-04e56e": {"source": "...", "sourceSha256": "...", "sourceBytes": 91888,
        "sourceType": "image/jpeg", "provider": "28DIGITAL", "fetched": "2026-12-15", "masked": true}

- `source` is the URL the card draws and the URL the check re-reads.
- `sourceSha256` is the hash of the bytes that URL served when it was last read. It is the whole
  point of the file: with no copy in the tree, this is the only thing that can say a picture changed.
- `masked` says whether the masking pass changed the poster (see below). `maskedSha256` is the hash
  of the masked bytes when it did.
- There is no `file` and no byte count for a stored copy, because there is no stored copy. The old
  entries' `file`, `sha256`, `bytes`, `width` and `height` fields described a file that no longer
  exists and were removed with it.

## How a card gets its picture

`frontend/data/card-images.json` maps a record to `{ tier: 1, url, track }`. The client map
(`frontend/js/card-images.js`) is built from it: `SRC` is the URL to paint, `ART` the track whose
plate the card falls back to, `MARK` the provider's mark on a plate, `MASKED` the posters that go
straight to their plate.

A record with a picture URL draws that URL. Two things can put a plate where a picture would be:

1. the record has no picture of its own (tier 2) - 2,969 records;
2. the URL does not load. `catalog-store.js` gives every picture a plate fallback and the card swaps
   to it on error, which is what the 404 frame in the pull request shows: a first-screen record
   pointed at a URL that answers 404 draws the designed track plate with the provider's mark, at
   1280 and at 375.

Nothing else sends a card to its plate. In particular `masked` does not: see below.

## The size the URL asks for, and why it is its own rule

This is a separate change from the link switch, with its own reason, and it is the reason the page
did not get heavier when the copies went away.

A stored copy was 58 KB. Coursera's image proxy, with no query on the URL, answers with the source
file untouched: measured on 22 December 2026, 659 KB and 1.9 MB for two pictures drawn at 340x190.
The same proxy takes `auto=format,compress&w=<pixels>` and returns the same photograph at about
58 KB. So every proxy URL in the map is asked for at 900 px - a little over twice the width a card
draws, which keeps it sharp on a retina screen - by `scripts/build/card-images.js` calling
`scripts/build/photo-size.js`, the same function the export and `scripts/build/size-card-photos.js`
already call.

1,681 URLs in the map had no query and were given one; a URL that already carried one is left alone,
so a second build changes nothing.

If someone later strips that query, the page gets heavier and nothing in the tree will say why. That
is what this section is for: 95.5 MiB left the repository and the page did not gain weight, and that
only held because those 1,681 URLs got a size.

## The masked flag

Coursera's generated XDP artwork prints the course's rating and student count inside the picture:
"4.4 (43) | 17K Students". A card painting it shows two ratings at once, and the printed one cannot
be kept current. `scripts/covers/xdp-rating-band.js` finds the band per image and removes it from the
pixels; `scripts/covers/store-card-images.js` runs it and records the result.

The flag is provenance, not a selector. The owner's call of 23 December: every Coursera course
shows the image from its Coursera link, and the printed rating inside that poster is accepted as the
provider's own art.

- `masked: true` - 2,043 posters the pass changed. The card draws the poster's URL like any other.
- `masked: false` - 90 posters the pass could not clean. Same: the URL is drawn.
- no `masked` field - not an XDP poster.

So 2,133 records carry the flag, and not one of them draws a plate because of it. An earlier version
of this change sent them to their plates; that was reversed the same day, by name, because a
Coursera course with no picture is the worse outcome.

The masking pass itself is untouched by the link switch. It is what tells us which posters were
changed, and it still runs.

## The numbers

- 12,919 records in the map; 9,950 with a picture URL; 7,722 of them in the client's `SRC` as
  photographs, 2,228 as marks; 2,969 with no URL at all, which draw their plate.
- 9,945 records in the registry, all read, no bytes kept.
- The packed client: 2.98 MB raw, 521,955 bytes gzipped.

## What holds it

- `scripts/ci/verify-client-map.js` - the client map is the record it copies, record for record.
- `tests/card-images-pair.test.js` - the builder renders from the template, and the committed
  module is a shape the builder or the packer writes.
- `scripts/ci/card-image-drift.js` - re-reads each source and reports same, changed, gone, unknown.
  `changed` now means the card is drawing a picture that is no longer the one recorded.
- `scripts/ci/no-foreign-image.js` - a picture has to belong to the page the card is about.
- `scripts/build/size-card-photos.js --enforce` - the nightly gate on the size query.

## What was removed, and what one script no longer does

- `scripts/build/apply-stored-images.js` is deleted. It existed only to write `file` into the map and
  point the client at stored paths.
- `scripts/covers/store-card-images.js` no longer writes a file. It fetches, hashes, runs the masking
  pass, records the flags and the hashes, and keeps no bytes. `--prune` deletes anything left under
  `frontend/assets/card-images` and says how many files it removed.
