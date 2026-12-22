# Proving a conversion: `scripts/ci/render-proof.js`

A layout conversion moves a page's head, its bar mount and its dock into `layouts/`. The thing it
must not do is change the page. This is how that is checked, and why the obvious way does not work.

## A page does not render the same twice

Measured on `pages/courses.html`, the page compared with **itself**, same build, same viewport,
same waits:

| method | difference between two loads of the same page |
| --- | --- |
| compare every node as it settles | 456 to 546 nodes out of about 4,200 |
| settle first, then compare (below) | 8 to 9 signatures at 375, 8 at 1440 |

The first number is why an earlier proof of this batch said "identical" and meant nothing: the
noise was larger than anything a conversion could cause. The second is the noise floor a real
difference has to beat. **Any comparison of these pages has to settle them first, and has to print
a control run beside the result.**

What the page is doing while it settles: cards render lazily, a card's media gains `is-loaded` and
sometimes `hyt-card-clean-cover` when its cover image arrives, and the card's height moves with it.
A fixed wait is a coin toss; the condition is the thing.

## Measuring anything animated: bring its page to the front

Headless Chrome throttles animation in a tab that is not in front, so an element mid-transition
sits at a different state in each of two side-by-side runs. Measured on `providers.html`'s Type
menu, opened on both builds: one page reported the panel at `opacity: 0`, `scale(.9)` and 187x167,
the other at `opacity: 1`, `scale(1)` and 208x186. That reads exactly like a cascade difference and
is a race - the first page was in the background.

So: call `bringToFront()` before measuring, wait for the transition to finish rather than for a
fixed delay, and do not compare two pages side by side without doing both. Two of the three
differences this harness reported on its first afternoon were this, not the page.

## What a conversion can change, and what this compares

1. **The stylesheets, in order.** A conversion must not add, drop or reorder one. This is also the
   check that keeps `courses`, `internships` and `jobs` loading the catalogue set in one order
   (`tests/stylesheet-order.spec.ts` reads the same thing at runtime).
2. **The head scripts, in order.** Same rule.
3. **The metas, as a set.** *This is the one that earns the harness its keep.* A method that reads
   computed styles and boxes **cannot see a title change** - and a conversion whose config carries
   the wrong `title` or `description` changes the page's title and its meta description on every
   share card, silently, while every box on the page stays exactly where it was. That is not
   hypothetical: the first settled run of `courses.html` showed five meta tags differing, and the
   config had been carrying the wrong pair.
4. **The body's structure**, as a multiset of `tag|id|class|text` with no geometry in it, so a card
   that finishes loading a pixel later cannot register as a difference.
5. **A few measured boxes** - the bar, `main`, the results grid, the footer - and the document
   width at each viewport.

Where the stylesheets and the scripts *interleave* is reported and not enforced: the layout puts
the prepaint scripts together ahead of the page sheets, a hand-written page interleaved them, and
nothing is painted differently by it.

## Usage

```sh
git worktree add /tmp/base <base-sha>
node scripts/ci/render-proof.js --page pages/courses.html \
  --before /tmp/base/frontend --after ./frontend --widths 375,768,1280,1440
```

It exits non-zero when the sheets, the scripts, the metas, the boxes or the document width differ,
or when the structure difference exceeds the control run's noise. It prints the control first, at
every width, so the result is read against the page's own noise and never against zero.

## The rule for the batch

Every page in the conversion batch is proved this way, with the same harness and the same widths,
and the control is printed in every run. A proof that each page invents for itself is a proof of
nine different things, and a proof that cannot tell a conversion from a reload cannot show that a
change landed everywhere at once - which is the only reason to do the conversion.
