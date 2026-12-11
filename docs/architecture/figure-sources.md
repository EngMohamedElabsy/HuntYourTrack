# A figure says which source answered it

**The rule, one sentence:** a figure that more than one source could answer must say which source
answered it, once per panel, in the same breath as the number - not per tile, and never as a tooltip.

This is the sibling of the rule in `docs/architecture/data-figures.md`: that one is about a figure's
age, this one is about its provenance. Both exist because the same number can be produced two ways
and only one of them is true at the moment the reader looks.

## The constraints

1. **Per panel, not per figure.** One quiet line under a panel - "from the local snapshot, 5 Dec" or
   "live from this account" - is the whole change. A stamp on every tile reads as anxiety and is
   unreadable at a glance.
2. **The line must be true when the two sources disagree, not only when they agree.** If a panel is
   showing the shipped snapshot while the server is reachable and would answer differently, that line
   is the only thing between the reader and a wrong impression, so it must be able to say "snapshot"
   while the server is up. A label that only appears in the fallback case labels exactly the case
   where nothing is wrong.
3. **The public pages do not change for this.** They are dated, they are the first surface a visitor
   sees, and they read one shipped file each. Provenance labelling is for surfaces where two answers
   are possible: the consoles and the account pages.

## Why it matters here

The browser copy is the demo's source of truth; the server's answer is the account's. Both look
authoritative, both are printed with the same type, and today no surface says which one it is showing.
Two surfaces can therefore show two numbers for one fact and neither is lying.

## Two worked examples, from this repository

**The People strip on the admin console.** `#admin-people-strip` counts admins, employer seats and
suspended accounts from the account list the page holds - a list merged from the browser's demo seats
and the server's `/admin/users`. The chips below it count the same list. It used to draw itself on
timers before the server answered, so on a slow read it showed the demo seats - one admin, no employer
seats - while the chips showed four admins and one employer. Fixed by drawing it from the same call
that draws the chips; the remaining work is the line: "from the server's account list, read 01:53" or
"this browser's demo seats, no server answered".

**The catalogue totals on the home page and in the console.** The page prints `counts.json`'s
`courses` and `providers`; the server answers `/api/v1/stats` with its own totals, and
`js/site-totals.js` already loads them. The home page uses the server only for the two jobs figures
and hides those when it does not answer, so one fact has two sources and each figure has picked one
without saying which. The line belongs under the panel, not on the figure: "catalogue totals from the
shipped snapshot, counted 11 Dec".

## Where to apply it

- Admin console: the People strip, the approval counts, the catalogue panel header.
- Employer workspace: the postings tiles (they now carry a sync time - say whether the copy is the
  server's or this browser's, beside it).
- Student dashboard: the saved and applied tiles ("live from this account").
- Any surface that reads `frontend/data/*.json` while a server endpoint could answer the same question.

Not for: pages that read one shipped file and already carry its date, and counts of a live query
(search results, the for-you tabs) - those want a state (running, answered, failed), not a source.

## An unavailable figure is not a figure with an unknown source

A figure nobody could take - the account count on a page with no server, a total an endpoint did not
answer with - is a different thing from a figure whose source is unstated. It keeps its own sentence
("not counted", "the server did not answer with an account count") and is never turned into a source
line, and never into a zero. "0 from the server" is the wrong repair for both faults at once: it
states a number nobody measured and a source that did not answer.

The pattern to copy is `postingsSourceLine` in `frontend/pages/employer.html`: one sentence per strip,
naming the source in every case - including the case where the last read failed and the figures are
from the last read that worked, with its time.
