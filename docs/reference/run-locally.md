# Pointing the deployed site at a backend

The site on GitHub Pages is static files only. Pages cannot run a database or a Node process, so a page
served from `github.io` answers every read from the JSON in `frontend/data` unless you point it at an API
somewhere else. This document is about that pointer.

How to run the API itself is in the [README](../README.md#run-it): the no-database path, MySQL and
MongoDB installed on your machine, and the whole stack in Docker, each with the commands that were run on a
clean checkout.

## Publishing a posting with no backend at all

With no API behind the page, the employer, administrator and student screens still work, but the postings
they publish are kept in this browser only. `frontend/js/local-api.js` holds them beside the demo account,
and the directory pages merge them into the shipped catalog as they read it, so the flow a person can run in
one sitting - register as an employer, publish, sign in as the demo administrator and approve it, sign in as
a student and open it - works on the static host.

The two published accounts work here as well as on a server: signing in as `student@huntyourtrack.local` or
`employer@huntyourtrack.local` with `HuntYourTrack2026!` creates that account in this browser on the first
attempt, so the table under [Credentials](#credentials) is true on the deployed site and not only where the seed runs. Registering
one of those addresses is refused, because an account registered at a published address with a chosen password
is how the table stops being true.

The demo administrator is not created that way. `admin@demo.huntyourtrack.local` with `DemoAdmin2026!` exists
only after someone asks for it with the **Create the demo administrator for this browser** button on the sign-in
page; typing the address into the form before that answers 401 and says which button to use. It is a fixture
holding the console's seven permissions, so the approval queue can answer at all, and it is labelled as a demo
account - not an account anyone registered, and not an administrator that appears because a form field matched.

Two limits are worth knowing before relying on it. A posting published in one browser is visible in that
browser: it lives in `localStorage` under `hyt_demo_v1`, it does not travel to another device, and clearing
site data removes it along with the account that published it. Anything that has to be seen by other people
needs the API, which is the setup above.

## The setup that needs no configuration: serve the site from the API

`npm start` serves the site and `/api/v1` from one process. Open <http://127.0.0.1:3000/> and the page asks
the server that served it for `/api/v1/health`. An API answering on the same origin is what turns the
switch on: no parameter, no console line, and the next page works the same way.

## A backend on another address

A page served from somewhere else, the Pages build included, cannot reach a backend running on your own
machine. Chrome refuses a public `https://` page's request to a loopback address as Private Network
Access, and it refuses it for a stored key exactly as it does for `?api=`. There is no console line that
makes the Pages build talk to `localhost`.

`?api=` and the stored key are for the other case: an API on a public address. Add it to one page load of
a site served elsewhere,

```
https://<user>.github.io/<repo>/?api=https://your-backend.example
```

or store that origin once, which every page of the site then reads:

```js
localStorage.setItem('hytApiBase', 'https://your-backend.example');
location.reload();
```

`?api=` is written to the same stored key on the first visit, so it keeps working after a click to another
page. `localStorage.removeItem('hytApiBase')` clears both. Either value may be an origin, or an origin plus
`/api/v1`.

Two things that will bite:

- **Mixed content.** An `https://` page may not call a plain-`http` host on the internet, so a public test
  needs an `https` backend.
- **CORS.** The server answers preflight and reflects the calling origin. Checked against a running lite
  server on 10 Dec 2026:

  ```
  OPTIONS /api/v1/stats   Origin: https://someone.github.io
  -> 204 No Content
     Access-Control-Allow-Origin: https://someone.github.io
     Vary: Origin
  ```

  An origin whose host is the host the request arrived on is always allowed, so the site this
  process serves needs no configuration. `ALLOWED_ORIGINS` takes a comma-separated list for a site
  hosted somewhere else.

## No address is baked into `frontend/js/api-config.js`

The site never carries a fixed backend origin. A page served over http(s) talks to `/api/v1` on its own
origin, which is the only address that follows the deployment. A page served from `github.io` or from disk
has no backend on its origin at all: `useServer` stays false and every read comes from the shipped JSON.

Earlier versions of this file fell back to one Cloudflare quick tunnel. A quick tunnel gets a new address
every time it starts and stops answering when that process ends, so the one baked in there died and was
still being shipped. It is gone. `?api=` and `HYT_API.use()` remain the two ways to point a page at a
backend without editing this file.

## Credentials

- The only password in the repository is the demo one, `HuntYourTrack2026!`, and it belongs to the
  student, employer and provider demo accounts and to the lite-mode administrator. It can be overridden
  with `DEMO_PASSWORD` (`LITE_DEMO_PASSWORD` for a lite run).
- Lite mode creates its administrator with that password because its whole purpose is a local demo that
  reaches the approve step; it is a seat in `.data/lite-state.json` on this machine, so do not expose the
  port. The database-backed seed is unchanged: it refuses to create an administrator without
  `SEED_DEMO_ADMIN=true` and an `ADMIN_PASSWORD` of at least 8 characters.
- No real secret is committed: `.env.example` holds the variable names with working local values and
  nothing that belongs to a real deployment, and the Kubernetes Secret is a template with placeholders.
- The demo accounts and the admin button exist for testing. The project is not live for real use yet.

### The demo seats

The seats a run creates, all with the password `HuntYourTrack2026!`:

| Account | What it is |
| --- | --- |
| `student@huntyourtrack.local` | a demo student |
| `employer@huntyourtrack.local` | a demo employer |
| `provider@huntyourtrack.local` | a demo provider seat |
| `youssef.kamal@example.com` | the demo administrator, the one every other admin seat answers to |
| `admin@huntyourtrack.local` | an administrator created by the non-production seed, not a student |

The production Compose path does not create that demo-password administrator: it runs the seed with
`NODE_ENV=production`, then `scripts/admin/ensure-admin.js` creates the administrator from `ADMIN_EMAIL`
and `ADMIN_PASSWORD` in `.env` (the example address is `youssef.kamal@example.com`).

### The thirteen test seats

`npm run seed` creates the five above and stops. The thirteen seats a demo is driven from - one head
administrator, three sub-admins with split scopes, five students and four employers - are created only
when they are asked for:

```bash
SEED_TEST_ACCOUNTS=true npm run seed     # or: NODE_ENV=development node scripts/local/test-accounts.js
```

All thirteen share `HuntYourTrack2026!`, and every address is on `example.com` on purpose: the product
can send mail, and a seeded `gmail.com` address would be somebody's real inbox the day a transport is
configured.

| Account | Role | What it is for |
| --- | --- | --- |
| `youssef.kamal@example.com` | admin | the head administrator, every scope, answers to nobody |
| `mariam.adel@example.com` | admin | moderation, approving posts, numbers; answers to the head |
| `tarek.saleh@example.com` | admin | support and numbers; answers to the head |
| `dina.farouk@example.com` | admin | catalogue and numbers; answers to the head |
| `salma.ibrahim@example.com` | student | search, messages, applications |
| `yara.mostafa@example.com` | student | the same, from another faculty |
| `ziad.ashraf@example.com` | student | data science |
| `nour.hassan@example.com` | student | business analytics |
| `omar.fathi@example.com` | student | mechatronics |
| `hana.fathy@example.com` | employer | publishes postings, reads applicants |
| `karim.shawky@example.com` | employer | the same |
| `rana.habib@example.com` | employer | the same |
| `adel.mansour@example.com` | employer | the same |

`scripts/local/test-accounts.js` refuses to run with `NODE_ENV=production`, because the password is in
this repository: the message it prints names the variable and the command that works. The same guard
applies to `SEED_TEST_ACCOUNTS=true`, so the flag cannot bypass it.

## The employer Hiring Hub on a local full stack

`GET /api/v1/employer/applicants` reads MySQL's `applications` table joined to `employer_postings` and the
`app_users` view (`backend/routes/postings.api.routes.js`), and the Hiring Hub renders whatever comes back
(`frontend/pages/employer.html`). The seed writes neither of the two tables that read needs: it creates the
demo accounts, the catalog, the providers and the connector registry, and no `employer_postings` row and no
application.

So on a freshly seeded full stack the employer account signs in to a Hiring Hub with no applicants, and
nothing on the page explains why. The list fills only after an employer posts a seat, an administrator
approves it, and a student applies to it, which are the writes that put a row in front of that read. Lite
mode answers the same route with the same body shape from the shipped data, so the page has rows there.

If you are checking the employer flow, run it in lite mode first and move to the full stack once there is a
posting and an application in the database.

## What is not covered

- A public backend with TLS, a domain and an address that stays put is not part of this repository.
- The Kubernetes manifests in `deploy/k8s/` have never been applied to a cluster.
