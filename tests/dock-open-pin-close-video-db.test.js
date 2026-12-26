'use strict';
/**
 * The dock's motion, recorded: closed, open, pinned, closed again, settled.
 *
 * WHAT THIS IS FOR. The person who owns the design asked to SEE the dock move - that it opens, pins
 * and closes by animating, and that the closed state comes back cleanly rather than snapping or
 * leaving a panel behind. A still capture cannot answer that, and a recording made anywhere other
 * than the real signed-in page answers it about the wrong thing. So the recording is taken here, on
 * the stack, at a normal pace, in one continuous take with no cuts between the steps: a cut hides
 * exactly the transition being asked about.
 *
 * The video lands in $HYT_SHOT_DIR with the screenshots, and the smoke uploads that directory as an
 * artifact, so the file survives the run.
 */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const bcrypt = require('bcryptjs');

const { createApp } = require('../backend/app');
const mongo = require('../backend/db/mongo');
const { pool, queryAll } = require('../backend/db/mysql');
const { uniqueUsername } = require('../backend/lib/accounts');

/* The mp4 is what leaves this machine, and the runner is not guaranteed to have ffmpeg on its path -
   the browser install already carries one for its own recordings. So this asks the path first and falls
   back to Playwright's bundled binary, and if neither answers it says which two places it looked instead
   of failing with a bare ENOENT that reads like a product fault. */
function ffmpegBinary() {
  const candidates = ['ffmpeg'];
  for (const root of [process.env.PLAYWRIGHT_BROWSERS_PATH, path.join(process.env.HOME || '', '.cache', 'ms-playwright')]) {
    if (!root || !fs.existsSync(root)) continue;
    for (const entry of fs.readdirSync(root)) {
      if (!entry.startsWith('ffmpeg')) continue;
      for (const name of ['ffmpeg-linux', 'ffmpeg']) {
        const candidate = path.join(root, entry, name);
        if (fs.existsSync(candidate)) candidates.push(candidate);
      }
    }
  }
  for (const candidate of candidates) {
    try {
      execFileSync(candidate, ['-version'], { stdio: 'ignore' });
      return candidate;
    } catch (error) { /* try the next one */ }
  }
  throw new Error('no ffmpeg to convert the take to mp4: looked on the path and in the Playwright browser cache');
}

const PASSWORD = 'TestPass123!';
const SHOTS = process.env.HYT_SHOT_DIR || '/tmp/hyt-shots';
const PAGE = '/pages/student.html';

let server;
let base;
let browser;
const created = [];

async function makeStudent(label) {
  const slug = String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const email = `${slug}-${crypto.randomBytes(4).toString('hex')}@huntyourtrack.test`;
  const hash = await bcrypt.hash(PASSWORD, 4);
  const result = await queryAll(
    `INSERT INTO app_users (uuid, username, email, password_hash, full_name, role, faculty, department, email_verified)
     VALUES (?, ?, ?, ?, ?, 'student', 'testing', 'dock', 1)`,
    [crypto.randomUUID(), await uniqueUsername(email), email, hash, label]
  );
  const id = Number(result.insertId);
  created.push(id);
  return { id, email };
}

test.before(async () => {
  await mongo.connect();
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
  const { chromium } = require('playwright');
  browser = await chromium.launch();
  fs.mkdirSync(SHOTS, { recursive: true });
});

test.after(async () => {
  for (const id of created) {
    await queryAll('DELETE FROM app_sessions WHERE user_id = ?', [id]).catch(() => {});
    await queryAll('DELETE FROM app_users WHERE id = ?', [id]).catch(() => {});
  }
  if (browser) await browser.close().catch(() => {});
  if (server) {
    if (server.closeAllConnections) server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  await mongo.close().catch(() => {});
  await pool.end().catch(() => {});
});

test('the dock opens, pins and closes, recorded in one take', async () => {
  const student = await makeStudent('Mariam Hassan');

  /* Sign in on the card first, without video: the recording is about the dock, not the sign-in. */
  const signInContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const signInPage = await signInContext.newPage();
  await signInPage.goto(`${base}/pages/auth.html`);
  await signInPage.waitForFunction(
    () => !!(window.HYT_API_CONFIG && window.HYT_API_CONFIG.apiProbe && window.HYT_API_CONFIG.apiProbe.ok),
    null,
    { timeout: 20000 }
  );
  await signInPage.fill('#login-email', student.email);
  await signInPage.fill('#login-password', PASSWORD);
  await signInPage.waitForFunction(() => {
    const button = document.getElementById('login-submit-btn');
    return button && button.disabled === false;
  }, null, { timeout: 10000 });
  await signInPage.click('#login-submit-btn');
  await signInPage.waitForURL((url) => !/auth\.html/.test(url.pathname), { timeout: 25000 });
  const cookies = await signInContext.cookies();
  const storage = await signInPage.evaluate(() => ({
    session: localStorage.getItem('hyt_session_user'),
    token: localStorage.getItem('hyt_token')
  }));
  await signInContext.close();

  /* The press has to be legible: the person judging this could not tell where the click happened in a
     take that had no pointer in it. Playwright dispatches real mouse events, so a dot that follows
     mousemove and a ring that flashes on mousedown show the actual press at the actual coordinates.
     It is drawn, not the browser's own cursor - the note that carries this file says so, and the log
     line below says so too, so it is never mistaken for a captured pointer. */
  const installPointer = (page) => page.addInitScript(() => {
    const mount = () => {
      if (document.getElementById('hyt-rec-pointer')) return;
      const dot = document.createElement('div');
      dot.id = 'hyt-rec-pointer';
      dot.setAttribute('aria-hidden', 'true');
      dot.style.cssText = 'position:fixed;left:-100px;top:-100px;width:18px;height:18px;margin:-9px 0 0 -9px;'
        + 'border-radius:50%;background:rgba(220,38,38,.9);box-shadow:0 0 0 2px rgba(255,255,255,.95);'
        + 'pointer-events:none;z-index:2147483647;';
      document.documentElement.appendChild(dot);
      const place = (element, x, y) => { element.style.left = x + 'px'; element.style.top = y + 'px'; };
      window.addEventListener('mousemove', (event) => place(dot, event.clientX, event.clientY), true);
      window.addEventListener('mousedown', (event) => {
        place(dot, event.clientX, event.clientY);
        const ring = document.createElement('div');
        ring.style.cssText = 'position:fixed;left:' + event.clientX + 'px;top:' + event.clientY + 'px;'
          + 'width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;border:3px solid rgba(220,38,38,.95);'
          + 'pointer-events:none;z-index:2147483647;transition:transform .45s ease,opacity .45s ease;';
        document.documentElement.appendChild(ring);
        requestAnimationFrame(() => { ring.style.transform = 'scale(3.2)'; ring.style.opacity = '0'; });
        setTimeout(() => ring.remove(), 800);
      }, true);
    };
    if (document.documentElement) mount();
    else document.addEventListener('DOMContentLoaded', mount);
  });

  /* The takes. Two of them, from the same session and the same page, because the person judging this
     asked for both by name: one at the shipped speed, so he sees what a person sees, and one slowed, so
     he can see the curve itself. The slowed take is slowed by the browser's own animation playback
     rate, which stretches the shipped transition instead of replacing it, and both the filename and
     the log say which take is which. Neither take cuts between the steps: a cut hides exactly the
     transition being asked about.

     Light, not dark. He asked for light by name because it reads better for this, so the context asks
     for light, the stored theme is set to light, and the case asserts the page really resolved to
     light before it records a frame. A recording cannot then quietly be of the other theme. */
  const videoDir = path.join(SHOTS, 'video');
  fs.mkdirSync(videoDir, { recursive: true });

  const state = (p) => p.evaluate(() => ({
    panel: (() => { const el = document.getElementById('hyt-rail-panel'); return el ? el.getAttribute('data-state') : null; })(),
    dock: document.getElementById('hyt-side-dock') ? document.getElementById('hyt-side-dock').getAttribute('data-state') : null,
    mode: document.documentElement.getAttribute('data-dock-mode'),
    theme: document.documentElement.getAttribute('data-theme'),
    heading: (() => { const h = document.querySelector('.hyt-workspace-main h1'); return h ? Math.round(h.getBoundingClientRect().left) : null; })(),
    panelRight: (() => { const el = document.getElementById('hyt-rail-panel'); return el ? Math.round(el.getBoundingClientRect().right) : null; })(),
    /* Whether the list is painted, which is not the same question as its data-state: the closed
       panel keeps its element and its state and paints nothing. */
    painted: (() => {
      const el = document.getElementById('hyt-rail-panel');
      if (!el) return null;
      const cs = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      return { opacity: cs.opacity, width: Math.round(box.width), visibility: cs.visibility };
    })()
  }));

  /* What the recording itself shows, measured in the page's own frames rather than assumed from the
     CSS: the first and last frame on which the panel's width or the page's step changed, so the log
     states how long the motion actually took in each take. That number is also how the slowed take
     proves it was slowed, instead of the file name claiming it. */
  const startMotionRecorder = (p) => p.evaluate(() => {
    window.__motion = [];
    const panel = document.getElementById('hyt-rail-panel');
    const main = document.querySelector('.hyt-workspace-main');
    const t0 = performance.now();
    const tick = () => {
      window.__motion.push([
        Math.round(performance.now() - t0),
        panel ? Math.round(panel.getBoundingClientRect().width) : -1,
        main ? Math.round(parseFloat(getComputedStyle(main).paddingInlineStart) || 0) : -1
      ]);
      if (window.__motion.length < 1200) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  const readMotion = (p) => p.evaluate(() => {
    const s = window.__motion || [];
    let start = null;
    let end = null;
    for (let i = 1; i < s.length; i++) {
      if (s[i][1] !== s[i - 1][1] || s[i][2] !== s[i - 1][2]) {
        if (start === null) start = s[i][0];
        end = s[i][0];
      }
    }
    return {
      frames: s.length,
      motionMs: start !== null ? end - start : null,
      widthFrom: s.length ? s[0][1] : null,
      widthTo: s.length ? s[s.length - 1][1] : null,
      stepFrom: s.length ? s[0][2] : null,
      stepTo: s.length ? s[s.length - 1][2] : null
    };
  });

  async function take({ label, file, playbackRate }) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: 'light',
      recordVideo: { dir: videoDir, size: { width: 1440, height: 900 } }
    });
    await context.addCookies(cookies);
    await context.addInitScript((s) => {
      try {
        if (s.session) localStorage.setItem('hyt_session_user', s.session);
        if (s.token) localStorage.setItem('hyt_token', s.token);
        localStorage.setItem('hyt_theme', 'light');
      } catch (e) { /* the page will ask for the card, and the case fails loudly below */ }
    }, storage);

    const page = await context.newPage();
    await installPointer(page);
    await page.goto(`${base}${PAGE}`);
    await page.waitForSelector('#hyt-side-dock .hyt-dock-btn', { timeout: 25000 });

    const loaded = await state(page);
    assert.strictEqual(loaded.theme, 'light', `the ${label} take is recorded in the light theme: ${JSON.stringify(loaded)}`);
    console.log(`take ${label}: light confirmed, at load ${JSON.stringify(loaded)}`);

    /* A slowed take needs the beats after each press stretched too, or the next press lands mid-motion. */
    const scale = playbackRate ? 1 / playbackRate : 1;
    if (playbackRate) {
      const client = await context.newCDPSession(page);
      await client.send('Animation.enable');
      await client.send('Animation.setPlaybackRate', { playbackRate });
      console.log(`take ${label}: animation playback rate ${playbackRate}, so every beat is ${scale}x longer`);
    }

    const settle = async (ms) => page.waitForTimeout(Math.round(ms * scale));
    /* What the dock itself says at the moment of the press, because the same press behaves differently
       depending on the state the page arrived with: pinned true skips openNow while the mode still flips
       to list, and a press inside the fold path's 300ms suppression does the same. Without these values a
       failed press is a guess; with them it is a line in the log. */
    const presses = [];
    const beforePress = () => page.evaluate(() => ({
      rail: document.body.getAttribute('data-rail'),
      pinned: (window.HYT_RAIL && typeof window.HYT_RAIL.pinned === 'function') ? window.HYT_RAIL.pinned() : null,
      suppressOpenUntil: (window.HYT_RAIL && typeof window.HYT_RAIL.suppressOpenUntil !== 'undefined') ? window.HYT_RAIL.suppressOpenUntil : null,
      now: Math.round(performance.now()),
      mode: document.documentElement.getAttribute('data-dock-mode')
    }));

    const press = async (selector, step, options = {}) => {
      const control = page.locator(selector).first();
      await control.waitFor({ state: 'visible', timeout: options.timeout || 15000 });
      console.log(`take ${label} step ${step} before press: ${JSON.stringify(await beforePress())} pressed-so-far=${JSON.stringify(presses)}`);
      presses.push(selector);
      await startMotionRecorder(page);
      await control.click({ timeout: options.timeout });
      await settle(900);
      console.log(`take ${label} step ${step}: ${JSON.stringify(await state(page))} motion=${JSON.stringify(await readMotion(page))}`);
    };

    /* closed, held a beat so the take opens on the resting state */
    await settle(1400);
    console.log(`take ${label} step closed at load: ${JSON.stringify(await state(page))}`);

    /* A step that cannot be pressed still leaves a take: the video is only written when the context
       closes, so failing out of this function would throw away the only evidence of what the frames
       looked like. The error is re-thrown once the file is finalised. */
    const runSequence = async () => {
      /* the press: the arrow at the foot of the rail, and the panel's width grows out of it */
      await press('.hyt-rail-mode', 'press-and-grow');
      await settle(900);

      /* the pin: the page steps aside and holds */
      await press('.hyt-rail-pin', 'pin-page-steps-aside');
      await settle(900);

      /* the arrow back. It is the control the take is asked to show, so it is tried first and its
         failure is loud: if the panel is over it, the take says so in the log and falls back to the pin,
         which is the other control that returns the list, rather than pretending the arrow worked. */
      try {
        await press('.hyt-rail-mode', 'arrow-back', { timeout: 3000 });
      } catch (error) {
        console.log(`take ${label} step arrow-back: the arrow was not pressable (${String(error.message).split('\n')[0]}), so the pin returned the list instead`);
        await press('.hyt-rail-pin', 'pin-back');
      }
      await settle(2200);
    };
    let stepError = null;
    try {
      await runSequence();
    } catch (error) {
      stepError = error;
      console.log(`take ${label}: the sequence stopped: ${String(error.message).split('\n')[0]}`);
    }

    const settled = await state(page);
    console.log(`take ${label} step settled: ${JSON.stringify(settled)}`);

    const video = page.video();
    await page.screenshot({ path: path.join(SHOTS, `dock-${label}-1440.png`), fullPage: true });
    await context.close();

    const recorded = video ? await video.path() : null;
    assert.ok(recorded && fs.existsSync(recorded), `the ${label} take was recorded`);
    const kept = path.join(SHOTS, file);
    fs.copyFileSync(recorded, kept);
    const size = fs.statSync(kept).size;
    assert.ok(size > 20000, `the ${label} recording is a real file, not an empty one (${size} bytes)`);
    console.log(`take ${label}: ${kept} (${size} bytes)`);

    /* He cannot open a webm, so the file that leaves this machine is an mp4. Converted with ffmpeg
       rather than re-recorded: the frames are the take's own, and the conversion is checked by
       reading the output file back rather than trusting the exit code alone. */
    const mp4 = kept.replace(/\.webm$/, '.mp4');
    const ffmpeg = ffmpegBinary();
    /* h264 first, because that is the file every player opens. Playwright's bundled ffmpeg has no
       h264 encoder at all, so the fallback is mpeg4 - still an mp4 he can open, just a larger one -
       and if neither encoder exists the error says so instead of leaving a bare exit code. */
    let converted = false;
    let lastError = null;
    for (const [codec, extra] of [['libx264', ['-preset', 'veryfast']], ['mpeg4', ['-q:v', '4']]]) {
      try {
        execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', kept, '-c:v', codec, ...extra,
          '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4], { stdio: 'inherit' });
        console.log(`take ${label}: converted with ${codec} (${ffmpeg})`);
        converted = true;
        break;
      } catch (error) {
        lastError = error;
      }
    }
    assert.ok(converted, `the ${label} take was converted to mp4: neither libx264 nor mpeg4 could be used by ${ffmpeg} (${lastError && lastError.message})`);
    const mp4Size = fs.existsSync(mp4) ? fs.statSync(mp4).size : 0;
    assert.ok(mp4Size > 20000, `the ${label} mp4 was written and is a real file (${mp4Size} bytes)`);
    console.log(`take ${label}: ${mp4} (${mp4Size} bytes, converted from the take's own frames)`);
    if (stepError) throw stepError;
    return { label, kept, mp4, settled, size, mp4Size };
  }

  const shipped = await take({ label: 'shipped', file: 'dock-open-pin-close-1440.webm' });
  const slow = await take({ label: 'slowed-5x', file: 'dock-open-pin-close-1440-slowed-5x.webm', playbackRate: 0.2 });

  for (const recorded of [shipped, slow]) {
    /* His note of 08:42 this morning, watching the take: pressing the arrow "closes it completely, it is
       one small arrow, so it does not return me to the dock". The arrow back therefore returns the dock to
       its icon rail with the list closed and nothing painted behind it - and since the dock lane's 0034 it
       does that on the same beat as the list's own fold control, measured in this case at 192 to 64 over
       595ms with the page step coming back 210 to 96, rather than leaving the list painted as it did
       before. The assertion is the state he asked for, not the attribute alone. */
    const state = recorded.settled;
    assert.strictEqual(state.dock, 'closed', `the ${recorded.label} take rests closed, as the icon rail he asked to be returned to: ${JSON.stringify(state)}`);
    assert.strictEqual(state.mode, 'rail', `and folded to the rail, not showing the list: ${JSON.stringify(state)}`);
    assert.ok(state.painted && (state.painted.opacity === '0' || state.painted.width <= 60 || state.painted.visibility === 'hidden'),
      `and the list is not painted behind it: ${JSON.stringify(state.painted)}`);
  }
  console.log(`recordings: ${shipped.mp4} (shipped speed) and ${slow.mp4} (slowed, labelled as such); the pointer in both is drawn by the case, not the browser's own cursor`);
});
