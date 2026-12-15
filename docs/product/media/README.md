# Stills

PNG screenshots of the site as it ships, 1440x900. No GIFs: a still is enough to
show that a page renders, and it is a tenth of the size.

| File | What it shows |
| --- | --- |
| `404-root.png` | The not-found page served for a mistyped deep address at the site root: styled, with the top bar, the search box and the shortcut buttons working. |
| `404-prefix.png` | The same page served under a project path prefix (`/HuntYourTrack/pages/nope/deep`): the same render, with every asset resolved against the prefix. |
| `for-you-signed-out.png` | The For you section with nobody signed in: what the feed is, that it needs an account, and the Sign in button. The dock item stays. |
| `for-you-sign-in.png` | What that Sign in button does: the existing auth overlay opens over the section. |

How they were taken:

- `404-root.png`: `DATABASE_MODE=lite PORT=3027 node backend/server.js`, then
  `http://127.0.0.1:3027/pages/nope/deep`.
- `404-prefix.png`: the frontend tree served under `/HuntYourTrack/`, then
  `http://127.0.0.1:3031/HuntYourTrack/pages/nope/deep`.
- `for-you-*.png`: `PORT=3033 node scripts/serve-frontend.js`, then
  `http://127.0.0.1:3033/pages/student.html#for-you`. No server answers `/api/`
  in that run, which is why the page shows its read-only banner; the section
  itself renders from local storage.

`node scripts/ci/verify-pages.js` visits every page and both of these states, so
these stills cannot drift from what the check sees.
