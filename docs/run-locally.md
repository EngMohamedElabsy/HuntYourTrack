# Pointing the deployed site at a backend

The site on GitHub Pages is static files only. Pages cannot run a database or a Node process, so a page
served from `github.io` answers every read from the JSON in `frontend/data` unless you point it at an API
somewhere else. This document is about that pointer.

How to run the API itself is in the [README](../README.md#run-it-locally): the no-database path, MySQL and
MongoDB installed on your machine, and the whole stack in Docker, each with the commands that were run on a
clean checkout.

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

  `ALLOWED_ORIGINS` takes a comma-separated list when you want to lock it down to your own Pages origin.

## The address baked into `frontend/js/api-config.js`

`frontend/js/api-config.js` falls back to one fixed origin for pages served from `github.io` or from disk.
It is a Cloudflare quick tunnel from an earlier test, and it is dead: it answered nothing at all on
`/api/v1/health` when checked on 10 Dec 2026. A quick tunnel gets a new address every time it starts and
stops answering when the process ends, which is why a baked-in one cannot stay alive.

If you have a backend on a stable address, put that address in `FIXED_ORIGIN` in that file. Otherwise leave
it as it is and pass a temporary one with `?api=`. Nothing else in the site reads that constant.

## Credentials

- The only password in the repository is the demo one, `HuntYourTrack2026!`, and it belongs only to the
  student and employer demo accounts. It can be overridden with `DEMO_PASSWORD`.
- No administrator is ever created with a password from this repository: seeding one needs
  `SEED_DEMO_ADMIN=true` and `ADMIN_PASSWORD`, and both lite mode and the seed refuse otherwise.
- No real secret is committed: `.env.example` holds the variable names with working local values and
  nothing that belongs to a real deployment, and the Kubernetes Secret is a template with placeholders.
- The demo accounts and the admin button exist for testing. The project is not live for real use yet.

## What is not covered

- The tunnel URL in `frontend/js/api-config.js` does not answer; treat it as a placeholder.
- A public backend with TLS, a domain and an address that stays put is not part of this repository.
- The Kubernetes manifests in `k8s/` have never been applied to a cluster.
