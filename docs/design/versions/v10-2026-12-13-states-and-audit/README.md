# V10 - states and audit frames, 13 to 14 December 2026

Captured from the running product, like the V8 set and unlike the designs in
[../v00-2026-11-02-figma-designs](../v00-2026-11-02-figma-designs/README.md). These are stills of states
that are easy to get wrong and hard to see in a page capture, plus the frames the copy and layout audit was
argued from.

## The states

| File | What it shows |
| --- | --- |
| [404-root.png](404-root.png) | the not-found page served for a mistyped deep address at the site root: styled, with the top bar, the search box and the shortcut buttons working |
| [404-prefix.png](404-prefix.png) | the same page served under a project path prefix (`/HuntYourTrack/pages/nope/deep`): the same render, with every asset resolved against the prefix |
| [for-you-signed-out.png](for-you-signed-out.png) | the For you section with nobody signed in: what the feed is, that it needs an account, and the Sign in button. The dock item stays |
| [for-you-sign-in.png](for-you-sign-in.png) | what that Sign in button does: the existing auth overlay opens over the section |

How they were taken:

- `404-root.png`: `DATABASE_MODE=lite PORT=3027 node backend/server.js`, then
  `http://127.0.0.1:3027/pages/nope/deep`.
- `404-prefix.png`: the frontend tree served under `/HuntYourTrack/`, then
  `http://127.0.0.1:3031/HuntYourTrack/pages/nope/deep`.
- `for-you-*.png`: `PORT=3033 node scripts/serve-frontend.js`, then
  `http://127.0.0.1:3033/pages/student.html#for-you`. No server answers `/api/` in that run, which is why
  the page shows its read-only banner; the section itself renders from local storage.

`node scripts/ci/verify-pages.js` visits every page and both of these states, so these stills cannot drift
from what the check sees.

## The audit frames

[audit/](audit/) holds the ten frames the copy and layout audit cited, named by the issue that produced
them (`US1350` to `US1361`, and the copy variants `copyB`, `copyC`, `copyD`). Each one is the evidence for
a sentence in [../../admin-dashboard-comparison.md](../../admin-dashboard-comparison.md) or in the audit
notes beside it.

Two pairs in this set are byte-identical: `404-prefix.png` with `404-root.png` was never a duplicate to
remove - the audit's finding was that the two addresses render the same page. The card-audit set that used
to sit beside these was removed on 15 December 2026 at the owner's request; it is readable at the commit
before the restructure (`git show fddf0f32:docs/card-audit/`).
