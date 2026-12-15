# Card pictures: our own copy, the URL it came from, and the hash that catches a change

Written 15 December 2026, after the pass that stored the set. Every number here was measured on
this tree, not estimated.

## Why

A card used to point its `<img>` at whatever URL the provider's page published. That URL is not a
fact we hold. The file behind it can be replaced at any time, and on 15 December one was: a course
row's picture came from a page that had been poisoned, the card painted a QQPALACE gambling poster,
and nothing in the repository could tell that the picture had changed - because the repository never
had the picture, only a link to it.

A second, smaller failure came from the same gap: the spam purge removed that row from
`frontend/data/card-images.json`, but `frontend/js/card-images.js` - the map the cards actually read
- was never rebuilt from it, so the poster stayed live on the card. That one is fixed and guarded
(`scripts/ci/verify-client-map.js`); this document is about the first.

## What is stored

For every card the catalogue ships with a picture of its own (tier 1 of
`frontend/data/card-images.json`), one file:

    frontend/assets/card-images/<provider>/<record-id>-<hash8>.webp

- `<provider>` is the record's provider, slugged, so the directory says where the picture came from.
- `<hash8>` is the first eight characters of the file's own sha256, so a changed picture is a new
  URL and a browser cannot serve the old one from cache under the new name.
- 480 px wide, WebP, quality 68. The card slot is about 380-420 CSS px.

Beside the files, `database/registry/card-images-stored.json` holds one line per record: the file we
serve, the source URL, the sha256 of the bytes that URL served, the sha256 of the file we wrote, the
source and stored byte counts, the pixels and the provider. It is a build record, not a page
payload, which is why it lives in `database/registry/` and not in `frontend/`.

`frontend/data/card-images.json` gains one field per record, `file`, the path the card paints. `url`
stays the source URL, because every check in `scripts/ci` that asks whether an image belongs to a
row needs the page it came from.

## The numbers

| | |
|---|---|
| cards in the map | 12,872 (7,526 with a picture of their own, 5,346 designed plates) |
| stored | 7,501 records in 7,495 files, 82,050,678 bytes of image (78.2 MiB) |
| mean / median file | 11.2 KB / 8.6 KB |
| could not be stored | 25 (23 answered 404, 2 served a placeholder or a device icon) |
| published site before | 100,535,917 bytes (95.9 MiB) |
| published site after | 186,303,382 bytes (177.7 MiB) |
| GitHub Pages cap | 1 GB published, 1 GB source repo recommended, 10-minute deploy timeout |
| margin left | about 846 MiB, 17% of the cap used |

As served, the same set weighs 1.1-1.4 GB (mean 192 KB a file, measured on a 159-image sample). That
is five to six times the whole repository and was refused. The 480 px rendition is about 17x smaller
than what the sources serve.

One unit note, because the difference has misled a reader before: the 78.2 MiB above is the sum of
the file bytes, which is what git stores and what the site serves. `du` reports about 97 MiB for the
same directory, because each small WebP pads to a 4 KiB block; the blocks are a property of this
filesystem, not of the repository. A clone grows by the bytes, not the blocks - roughly 246 MiB to
328 MiB.

## What a card does now

1. A hand-reviewed cover (`data/home-covers.json`) still wins on the home rows: a person chose it and
   said what it shows.
2. Otherwise, if we keep a copy, the card paints `assets/card-images/...` - our file, served from this
   site. The path is prefixed with `../` on `pages/*.html`.
3. If the image fails to load, the card falls back to its designed plate (the existing `data-plate`
   handler), so a missing file looks like a designed card, not a hole.
4. A record with no copy at all is unchanged: it keeps the provider's URL, or its plate.

## Keeping it honest

The pictures are the providers' own course art. Keeping a copy so the card can be served from here,
and so the bytes can be compared with what the page serves now, is not a claim of ownership: the
README already says provider logos are the providers' own marks, and the same holds for course art.
Nothing in `scripts/covers/store-card-images.js` relicenses an image, draws one, or gives one record
another provider's picture. That paragraph is repeated at the top of the tool, where someone editing
it will read it.

## Running it

    npm i --no-save sharp
    node scripts/covers/store-card-images.js --plan           # what is missing
    node scripts/covers/store-card-images.js --run            # store everything missing (~20 min)
    node scripts/covers/store-card-images.js --only-changed   # re-read every source, re-store the ones
                                                              # whose bytes no longer match
    node scripts/build/apply-stored-images.js                 # put the copies on the two maps
    node scripts/ci/verify-client-map.js                      # the client map still matches the data
    node scripts/ci/card-image-drift.js                       # has any source picture changed?
    node scripts/ci/card-image-drift.js --strict              # exit 1 when one has

The store is resumable: a record with an entry is not fetched again unless `--refresh` or
`--only-changed` is passed. It asks for one image at a time per host, three a second, and stops on
403 or 429 rather than pushing.

`--only-changed` is the mode that matters day to day: it re-reads every source, compares the hash of
what the page serves now with the hash we stored, and re-stores only the records that moved. A
picture that changed is reported by `card-image-drift.js` with the record, the old and the new hash,
and the URL - which is the comparison this whole exercise exists to make possible.

## The 25 that could not be stored

Recorded in the manifest under `failures`, with the reason, and retried by the next pass:

- 23 answered 404. All but none are MIT OpenCourseWare images whose course page still lists them;
  the file behind the URL is gone. Those cards keep their plate, and the drift check will report them
  as `gone` rather than `changed`.
- 2 served something that is not a picture of the course: a plugin `placeholder.svg` and an
  `apple-touch-icon.png`. Refusing those is the point - a placeholder and a device icon are not
  course art, and painting one is the same mistake in a smaller size.

None of the 25 is a silent skip: each is named in the manifest with its URL and the reason.
