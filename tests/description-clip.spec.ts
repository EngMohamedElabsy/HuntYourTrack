import { test, expect } from '@playwright/test';

/* Both surfaces used to cut a description with a bare slice at the budget: the card read
   "... and price veh", and 394 of 511 postings were cut inside a word. One shared rule now:
   word boundary when it keeps two thirds of the budget, else the last sentence end inside the
   budget, else the budget. The ellipsis is the caller's, so a summary that was cut ends with one
   and a summary that was not ends with the posting's own last character. */

test('the shared cut lands on a word boundary for a description that would otherwise be cut mid-word', async ({ page }) => {
  await page.goto('/pages/jobs.html');
  await expect(page.locator('#hyt-job-q')).toBeAttached({ timeout: 20000 });

  const result = await page.evaluate(async () => {
    const file = await (await fetch('/data/jobs-live.json')).json();
    const rows = file.jobs.filter((j) => typeof j.apply_url === 'string' && /^https?:\/\//i.test(j.apply_url) && !j.stale);
    // a description whose 180th character is inside a word: the exact case the old slice broke
    const row = rows.find((j) => {
      const d = String(j.description || '').trim();
      return d.length > 180 && d[179] !== ' ' && d[180] !== ' ';
    });
    if (!row) return { missing: true };
    const desc = String(row.description).trim();
    const clipped = window.HYT_CATALOG.clipText(desc, 180);
    return {
      desc,
      clipped,
      isPrefix: desc.startsWith(clipped),
      boundaryChar: desc.charAt(clipped.length),
      keptShare: clipped.length / 180,
      midWord: /[A-Za-z0-9]$/.test(clipped) && !/[.,;:!?]$/.test(clipped),
    };
  });

  expect(result.missing, 'a posting whose 180th character is inside a word').toBeFalsy();
  expect(result.isPrefix).toBe(true);
  // the cut is at a word boundary, not inside one: the next character of the source is a space
  expect(result.boundaryChar).toBe(' ');
  // and the budget is kept: the cut did not fall back to a much earlier sentence
  expect(result.keptShare).toBeGreaterThan(0.66);
});

test('the jobs page prints every summary through the shared cut, so no card ends inside a word', async ({ page }) => {
  await page.goto('/pages/jobs.html');
  await expect(page.locator('.hyt-job-sum').first()).toBeVisible({ timeout: 25000 });

  const checked = await page.evaluate(async () => {
    const file = await (await fetch('/data/jobs-live.json')).json();
    const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
    const descs = file.jobs.map((j) => flat(j.description)).filter(Boolean);
    const sums = [...document.querySelectorAll('.hyt-job-sum')].map((el) => flat(el.textContent)).filter(Boolean);
    let checked = 0;
    const bad = [];
    for (const s of sums) {
      const cut = s.endsWith('\u2026');
      const body = cut ? s.slice(0, -1).trim() : s;
      const src = descs.find((d) => d.startsWith(body.slice(0, 30)));
      if (!src) continue;            // a hand-added post, not in the collected file
      checked += 1;
      if (!src.startsWith(body)) { bad.push({ body: body.slice(-30), why: 'not a prefix of the posting' }); continue; }
      if (cut) {
        const next = src.charAt(body.length);
        if (next !== ' ' && next !== '') bad.push({ body: body.slice(-30), why: 'cut inside a word, next char ' + JSON.stringify(next) });
        if (body.length < 240 * 0.66) bad.push({ body: body.slice(-30), why: 'cut far below the budget' });
      }
    }
    return { sums: sums.length, checked, bad: bad.slice(0, 4) };
  });

  expect(checked.checked, 'summaries matched to a collected posting').toBeGreaterThan(5);
  expect(checked.bad).toEqual([]);
});
