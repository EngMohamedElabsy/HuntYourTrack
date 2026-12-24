# The marks at the floor: twenty small marks whose provider publishes nothing wider

Twenty provider marks in this tree are drawn from a file 16 to 32 pixels wide, and the site that
owns the mark publishes nothing wider that is the same drawing. They are listed here so the next
person who sees one of them soft on a phone finds the answer in the repository instead of spending
an afternoon fetching the same pages again.

## What was checked

On 24 December 2026, for each provider below: the provider's own website was fetched once, and every
image URL that page names was measured - `img src`, `srcset`, `<source>`, `<link rel=icon>` and every
`url()` in its CSS - together with a count of inline `<svg>` blocks on the page. Each image was
fetched and its real pixel size read, not the size its markup claims.

## What was found

Two groups, and they are different facts.

### The site publishes a vector, and it is a different lockup (6)

A vector is sharp at any size, so these are not resolution problems. Each one is a different
drawing of the organisation from the file the tree holds - usually the symbol alone where our file
is the lockup, or a stacked version of a horizontal one - so taking it would change the mark rather
than sharpen it. That is a decision about which mark the page shows, not a bigger file.

| provider | the file the tree holds | size | what the site publishes |
| --- | --- | --- | --- |
| Al-Quds Open University | `al-quds-open-university.png` | 25x25 | a vector, a different lockup from the file we hold |
| International University for Science and Technology | `international-university-for-science-and-technology.png` | 32x32 | a vector, a different lockup from the file we hold |
| Rusangu University | `rusangu-university.png` | 32x32 | a vector, a different lockup from the file we hold |
| Sefako Makgatho Health Sciences University | `sefako-makgatho-health-sciences-university.png` | 32x32 | a vector, a different lockup from the file we hold |
| University of East Africa | `university-of-east-africa.jpg` | 32x32 | a vector, a different lockup from the file we hold |
| University of San Simón | `university-of-san-sim-n.png` | 32x32 | a vector, a different lockup from the file we hold |

### The page names no image that measures (14)

These pages name no image that could be measured at all: what they draw is built by script or by
CSS the plain fetch does not run. Nothing wider was found because nothing was found.

| provider | the file the tree holds | size |
| --- | --- | --- |
| Anton de Kom University of Suriname | `anton-de-kom-university-of-suriname.png` | 32x32 |
| Bukovinian State Medical University | `bukovinian-state-medical-university.png` | 32x28 |
| French-Azerbaijani University | `french-azerbaijani-university.png` | 26x32 |
| International University of Struga | `international-university-of-struga.png` | 32x32 |
| Masinde Muliro University of Science and Technology | `masinde-muliro-university-of-science-and-technology.png` | 32x32 |
| Najran University | `najran-university.png` | 32x32 |
| Novartis | `novartis-symbol.png` | 28x29 |
| Paytm | `paytm.png` | 32x32 |
| Riau University | `riau-university.png` | 32x32 |
| Sage Publications | `sage-publishing-symbol.png` | 25x33 |
| Taipei National University of the Arts | `taipei-national-university-of-the-arts.png` | 32x32 |
| Université Omar Bongo | `universit-omar-bongo.png` | 32x32 |
| University of Illinois Urbana-Champaign | `university-of-illinois-urbana-champaign-symbol.png` | 26x35 |
| University of Western Australia | `university-of-western-australia.png` | 32x32 |

## What this page does not claim

It is not a proof that no larger file exists anywhere. It is a record that a plain fetch of the
provider's own site finds none, which is the check the 23 December pass and this one both ran. A
browser session that executes the page's script could still turn one up for the second group; that
is a different instrument, and it has not been run on these twenty.

What it does establish: for these twenty marks, another pass with the same instrument will find
nothing, and a soft mark here is the file the provider publishes rather than a file this tree has
not fetched. The fix for a mark in this list, if one is wanted, is the decision about how a mark
smaller than its box is drawn - not another fetch.
