import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, test as base } from '@playwright/test';

/* A session a spec can start with, written once per run and read as a storageState.
 *
 * WHY THIS EXISTS. The suite ran almost entirely signed out: playwright.config.ts had no
 * storageState, only three specs called the sign-in helper in their own body, and the roadmap
 * specs key their plans under `hyt_roadmap_v2::guest::<track>` - a browser key, not an account one.
 * So the account path could be broken for as long as it was while the suite stayed green, which is
 * exactly what happened: the save that shipped broken was never exercised by a test that was
 * signed in.
 *
 * THE TRAP, AND IT IS THE REASON THIS FILE IS NOT THREE LINES. The token is read from the storage
 * of the origin that served the page (frontend/js/auth.js, api.js and the admin modules all read
 * their own origin's localStorage or sessionStorage). This suite has TWO origins: the static
 * server on 4321, which serves most specs, and the lite server on 4322, which serves the pages a
 * spec opens with ?api= and which is where the sign-in page lives. A storageState that carries only
 * one of them gives a suite that believes it is signed in and is not - the same failure mode as the
 * cluster this todo came from, a test passing for a reason nobody checked. So both origins carry
 * the token.
 *
 * It is deliberately NOT a global storageState: the auth overlay specs exist to test the signed-out
 * path, and a suite where every test is signed in cannot test it. A spec opts in by importing `test`
 * from this file instead of from @playwright/test - the fixture below overrides the built-in
 * storageState for that file only, so the change cannot reach a spec that did not ask for it.
 */

export const STATIC_ORIGIN = 'http://127.0.0.1:4321';
export const LITE_ORIGIN = 'http://127.0.0.1:4322';
export const DEMO_PASSWORD = 'HuntYourTrack2026!';

/* ONE PATH FOR THE WHOLE RUN, and not a per-process one. globalSetup runs in the runner process and
   the specs run in worker processes, so a path built from process.pid is a different file in each:
   the setup writes one and every spec reads another. It is named after the lite port rather than the
   pid, and globalSetup overwrites it at the start of every run, so the only state any spec can read
   is this run's - the account it names was registered against the run's own lite server. */
export const SIGNED_IN_STATE = path.join(os.tmpdir(), `hyt-signed-in-${new URL(LITE_ORIGIN).port}.json`);

type Registered = { email: string; token: string };

/** A fresh student account, registered against the run's own lite server. */
export async function registerStudent(prefix = 'signed'): Promise<Registered> {
  const email = `${prefix}.${Date.now()}.${Math.round(Math.random() * 999)}@example.com`;
  const res = await fetch(`${LITE_ORIGIN}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name: 'Signed In', role: 'student', password: DEMO_PASSWORD }),
  });
  if (!res.ok) throw new Error(`register failed: ${res.status} ${await res.text()}`);
  const body = (await res.json()) as { token?: string };
  if (!body.token) throw new Error('register answered no token');
  return { email, token: body.token };
}

/** Write the storageState a spec opts into. Called from globalSetup, once per run.
 *
 * The session is made the way a person makes it - through the sign-in page - rather than by writing
 * a token into storage. The product reconciles the stored token against the session cookie on every
 * page (frontend/js/api.js, reconcileSession): a token with no cookie behind it is discarded, which
 * is what happened to the first version of this file - the token was applied at document start on
 * the static origin and the page had removed it by the time the document settled. So the state
 * carries the cookie, which is the session, and whatever storage the real sign-in left behind.
 */
export async function writeSignedInState(): Promise<void> {
  const { email } = await registerStudent();
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(`${LITE_ORIGIN}/pages/auth.html?api=${LITE_ORIGIN}`);
    await page.fill('#login-email', email);
    await page.fill('#login-password', DEMO_PASSWORD);
    await page.click('#login-submit-btn');
    await page.waitForFunction(
      () => !!(sessionStorage.getItem('hyt_token') || localStorage.getItem('hyt_token')),
      null,
      { timeout: 30000 },
    );
    await context.storageState({ path: SIGNED_IN_STATE });
  } finally {
    await browser.close();
  }
}

/** The state, written once per run and reused by every spec that opts in.
 *
 * A FILE ON DISK IS NOT A SESSION. The lite server gives every run a fresh state file, so the
 * account a previous run's token names does not exist any more - and the token file in /tmp does.
 * Reusing it produced a suite that believed it was signed in and was not: measured on 24 December,
 * two runs in a row where the second one's every account read answered 401 while the storageState
 * sat there looking valid. So the file is checked against the run's own server before it is
 * believed, and rewritten when the token no longer answers. */
let writing: Promise<void> | null = null;
async function stateIsLive(): Promise<boolean> {
  try {
    const doc = JSON.parse(fs.readFileSync(SIGNED_IN_STATE, 'utf8'));
    const entries = (doc.origins || []).flatMap((o: any) => o.localStorage || []);
    const token = entries.find((e: any) => e.name === 'hyt_token');
    if (!token || !token.value) return false;
    const res = await fetch(`${LITE_ORIGIN}/api/v1/roadmaps`, { headers: { Authorization: 'Bearer ' + token.value } });
    return res.ok;
  } catch {
    return false;
  }
}
async function ensureSignedInState(): Promise<void> {
  if (await stateIsLive()) return;
  if (!writing) writing = writeSignedInState().finally(() => { writing = null; });
  await writing;
  if (!fs.existsSync(SIGNED_IN_STATE)) throw new Error(`signed-in state was not written to ${SIGNED_IN_STATE}`);
}

/* A test that starts signed in. Import this `test` instead of @playwright/test in a spec that needs
   the account path; everything else about the spec is unchanged. */
export const test = base.extend({
  storageState: async ({}, use) => {
    await ensureSignedInState();
    await use(SIGNED_IN_STATE);
  },
});
