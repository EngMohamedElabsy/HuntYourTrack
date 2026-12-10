# Decision: a captioner does not understand an image, and we will not say it does

**Date:** 2026-12-10
**Status:** decided
**Applies to:** the job and opportunity cards, the ingest, and anything a demo claims about images

## The question

The ingest pulls images from pages. The next question was whether a model on the same box could say
what each image shows, so a card could describe its own picture.

## What was measured

Hardware: 1 CPU, 2 GB of RAM, no GPU. Everything below ran there, offline after a one-off download,
with no hosted key.

| | result |
| :--- | :--- |
| Model | `Salesforce/blip-image-captioning-base`, fp32, CPU |
| Download | 1 GB, one-off, then no network |
| Time per image | 1.3 s to 1.8 s on images of 201x109 to 1500x1000 |
| Peak memory, whole process tree | 1,493 MB |
| Fits the box | yes, but only when nothing else heavy runs at the same time |

Quality, on five real images taken from the pages the ingest already reads:

- a photograph of a construction crew, alt text "construction crew in hard hats at a job site", was
  captioned "a group of construction workers". That is right.
- four region maps were captioned "a map of africa", "a world map with the continents in orange",
  "a map of the island of fiji" and "a map with the words 'world' and a white and orange map". The
  second, third and fourth were maps of the Americas, South-East Asia and Europe. Three of four were
  wrong, and one named a country that is not on the map.

## Decision

No captioner ships in the ingest. It says what kind of picture it is, not what it means, and on the
one category where the ingest meets images that carry information, maps, it was wrong three times out
of four.

If a demo needs a sentence about images, the honest one is: we pull the image the page itself
published, and we record what kind of picture it is. We do not claim to understand it.

## What would change this

A larger vision model on a box with more memory, or a hosted model with a key, plus a test set of real
images from our own pages with the right answers written down first. Until both exist, the note above
is the claim we are allowed to make.
