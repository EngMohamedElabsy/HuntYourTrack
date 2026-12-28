import { test, expect } from '@playwright/test';

/* A Coursera poster prints the course's rating and student count inside the picture. The build
   removes that line from the copies we serve and marks a copy `masked` only when the fill was
   verified clean; the card paints a scored cover only from a masked copy and falls to the plate
   when there is none.

   scripts/ci/verify-client-map.js proves the client map agrees with the data it copies. It cannot
   prove the renderer honours it, which is the failure this whole change exists to fix: the guard
   was in the file for two days and the next line undid it. These tests read the rendered card, not
   the map, so a renderer that ignores `masked` fails here. */

const PLATE = /^data:image\/svg\+xml/i;

/* Fixtures are found by the property each case tests, in the page itself, rather than by an id
   remembered from a tree that has since moved: a record with no picture address is one whose card
   drew the no-cover band, and a record whose address fails is any card that painted a picture, with
   that picture's own host refused. Each case asserts the property it found before it asserts the
   outcome, so a fixture that drifts fails loudly instead of proving nothing. */

test.describe('a card cover', () => {
  test("every card that paints a picture paints the record's own address", async ({ page }) => {
    // the property, not the shape: a card's picture comes from the record it is drawn from, so it is
    // the record's own address and never a copy we serve. Tying this to a URL pattern is what made
    // the old version of this case wrong - the pattern outlived the rule it described.
    await page.goto('/pages/courses.html?q=Cloud');
    await expect(page.locator('#courses-results-grid article.hyt-unified-card').first()).toBeVisible({ timeout: 30000 });
    const painted = await page.evaluate(() => [...document.querySelectorAll('#courses-results-grid article.hyt-unified-card')]
      .map((card) => {
        const img = card.querySelector('img.hyt-card-thumb');
        return { id: card.getAttribute('data-id') || '', src: img ? (img.getAttribute('src') || '') : '' };
      })
      .filter((c) => c.src));
    expect(painted.length).toBeGreaterThan(0);
    const ours = painted.filter((c) => !/^https?:\/\//i.test(c.src) && !/^data:image\/svg\+xml/i.test(c.src));
    expect(ours.map((c) => c.id)).toEqual([]);
  });

  test("a record with a picture address paints that address", async ({ page }) => {
    await page.goto('/pages/courses.html?q=Cloud');
    const cards = page.locator('#courses-results-grid article.hyt-unified-card');
    await expect(cards.first()).toBeVisible({ timeout: 30000 });
    const painted = await page.evaluate(() => [...document.querySelectorAll('#courses-results-grid article.hyt-unified-card')]
      .map((card) => {
        const img = card.querySelector('img.hyt-card-thumb');
        return { id: card.getAttribute('data-id') || '', src: img ? (img.getAttribute('src') || '') : '' };
      })
      .filter((c) => c.src && /^https?:\/\//i.test(c.src)));
    expect(painted.length).toBeGreaterThan(0);
    // the picture is the record's own absolute address, never a file we serve
    expect(painted.filter((c) => /\/assets\/card-images\//.test(c.src)).map((c) => c.id)).toEqual([]);
  });

  test("a record whose picture address fails paints the plate", async ({ page }) => {
    /* THE FIXTURE IS FOUND BY THE PROPERTY, NOT BY A SEARCH WORD. This opened ?q=Cloud and took the
       first card painting an http picture, so the case was a claim about the catalogue answering
       'Cloud' with such a record: a catalogue that stopped doing so left the case failing at "no
       target" rather than at the rule. The words below are candidates, walked until a card that
       paints a real address is on screen; if none of them finds one, the case says so. */
    const target = await (async () => {
      for (const term of ['Cloud', 'python', 'design', 'data', 'marketing']) {
        await page.goto('/pages/courses.html?q=' + encodeURIComponent(term));
        await expect(page.locator('#courses-results-grid article.hyt-unified-card').first()).toBeVisible({ timeout: 30000 });
        const found = await page.evaluate((term: string) => {
          const card = [...document.querySelectorAll('#courses-results-grid article.hyt-unified-card')]
            .find((c) => {
              const img = c.querySelector('img.hyt-card-thumb');
              return img && /^https?:\/\//i.test(img.getAttribute('src') || '');
            });
          if (!card) return null;
          const img = card.querySelector('img.hyt-card-thumb');
          const src = img && img.getAttribute('src');
          // the fixture is a card that painted a picture: without a src there is nothing to refuse,
          // and the case must fail here rather than proceed on a null
          if (!src) return null;
          return { id: card.getAttribute('data-id') || '', host: new URL(src).host, src, term };
        }, term);
        if (found) return found;
      }
      return null;
    })();
    expect(target, 'no card on the courses page painted a record picture - the catalogue offered none').not.toBeNull();
    /* The record's own address is counted, not the host's traffic: other cards on the page load
       pictures from the same host, so a host-wide count says "something was refused" while the card
       this case is about may not have asked for anything yet. */
    let aborted = 0;
    let refusedThisCard = 0;
    await page.route(`**://${target!.host}/**`, (route) => {
      aborted += 1;
      if (route.request().url() === target!.src) refusedThisCard += 1;
      return route.abort();
    });
    await page.goto('/pages/courses.html?q=' + encodeURIComponent(target!.term));
    const card = page.locator(`article.hyt-unified-card[data-id="${target!.id}"]`).first();
    await expect(card).toBeVisible({ timeout: 30000 });
    /* BRING THE CARD INTO VIEW BEFORE WAITING FOR ANYTHING. A card's picture is `loading="lazy"`
       (catalog-store.js: the thumb carries it), so the browser decides whether to ask for it at all
       from how far down the card sits. At 1440 the fixture's card is inside the first screen; at 375
       the grid is one column and the same card is measured at top 2234 against a viewport of 812,
       two and a half screens down - and a phone-only red is exactly what that difference produces:
       no request, so nothing to refuse, so no fallback to paint, and the case times out on a page
       that would have behaved had the card been on screen. Scrolling it in makes the request happen
       at any width, so the case keeps measuring the product on both. */
    /* THE REQUEST FIRST, THE FALLBACK SECOND. The assertion below is about a picture that was
       refused, so the case has to see the refusal happen before it can read what the card did about
       it - and a card far down a phone's single column does not ask for a lazy picture until it is
       near the viewport. Scrolling once was not enough: measured at phone width with eight repeats,
       one run timed out on the fallback with the picture never requested at all, which is the
       fixture failing, not the product. Each cycle scrolls again while nothing has been refused. */
    /* THE CARD'S BAND IS HELD BEFORE ANYTHING IS WAITED ON, and both waits below read that node.
       The refusal count is scoped to the record's address, not to this card's element: any other
       element asking for that same picture satisfies it, and a grid that redraws puts a fresh lazy
       img where the card's was, so a count alone can be answered by a picture this case never
       refused. The band is the node that survives the product's own answer - the handler either
       swaps the img's src to the plate or removes the img and marks the band no-cover - so reading
       the band keeps the request and the fallback about one card, and a redrawn card cannot answer
       for the one this case meant. */
    const band = await card.locator('.hyt-card-media').first().elementHandle();
    expect(band, 'the target card has no media band, so there is no picture to refuse').not.toBeNull();
    await card.scrollIntoViewIfNeeded();
    await expect.poll(async () => {
      const asked = await band!.evaluate((el) => {
        const img = el.querySelector('img.hyt-card-thumb') as HTMLImageElement | null;
        // a picture that has not been asked for yet is not complete; a refused one is, and the
        // handler has then either marked it designed or removed it and marked the band no-cover
        return !img
          || img.complete
          || img.getAttribute('data-designed') === '1'
          || el.classList.contains('is-nocover');
      }).catch(() => false);
      if (!asked) await card.scrollIntoViewIfNeeded().catch(() => { /* gone */ });
      return asked;
    }, { timeout: 20000, message: "the card's own picture was never requested, so there was nothing to refuse" }).toBe(true);
    /* WAIT FOR THE FALLBACK, DO NOT TIME IT. Two seconds was a bet on how fast the aborted request
       comes back and the handler paints, and the bet loses when three files share the run: measured
       in the plan-name + side-spread + scored-cover combination at phone width, twice, the card had
       already dropped the record's host and had not yet been given its fallback, so the case failed
       on a page that was still settling. The wait is now on the state the case asserts. */
    await expect.poll(async () => band!.evaluate((el) => {
      // a band the grid has replaced is not the card this case refused, and cannot answer for it
      if (!el.isConnected) throw new Error('the card replaced its media band after the refusal, so the node this case refused is no longer on the page');
      const img = el.querySelector('img.hyt-card-thumb');
      const src = img ? (img.getAttribute('src') || '') : '';
      /* THE THIRD ANSWER IS THE ONE THIS CARD GIVES, and it is a plate, not a blank. Measured on
         28 December: the refused picture is removed and the band keeps its own .hyt-cover-base -
         the monogram plate with the record's initials and the COURSE badge, photographed at 375
         before this line was written. The case used to accept only an img swapped to the plate
         (data-designed), a data: src, or is-nocover, so a card that dropped the picture and kept
         the plate failed a check about painting a fallback while it was painting one. */
      const base = el.querySelector('.hyt-cover-base') as HTMLElement | null;
      return (!!img && img.getAttribute('data-designed') === '1')
        || /^data:image\/svg\+xml/i.test(src)
        || el.classList.contains('is-nocover')
        || (!img && !!base && base.getBoundingClientRect().height > 0);
    }), { timeout: 15000, message: 'the card never painted its fallback after the picture was refused' }).toBe(true);
    expect(aborted).toBeGreaterThan(0);
    const after = await page.evaluate((id) => {
      const card = document.querySelector(`article.hyt-unified-card[data-id="${id}"]`);
      if (!card) return null;
      const img = card.querySelector('img.hyt-card-thumb');
      const band = card.querySelector('.hyt-card-media');
      const base = card.querySelector('.hyt-cover-base') as HTMLElement | null;
      return {
        src: img ? (img.getAttribute('src') || '') : '',
        designed: img ? img.getAttribute('data-designed') : null,
        noCover: !!band && band.classList.contains('is-nocover'),
        plate: !!base && base.getBoundingClientRect().height > 0,
      };
    }, target!.id);
    expect(after).not.toBeNull();
    expect(await band!.evaluate((el) => el.isConnected), 'the card this case refused is still the one on the page').toBe(true);
    expect(after!.src.includes(target!.host)).toBe(false);
    expect(after!.designed === '1' || PLATE.test(after!.src) || after!.noCover || after!.plate).toBe(true);
  });

  test("the image map carries no stored copy, because none is stored", async ({ page }) => {
    // The reversal deleted the stored copies. `masked` is provenance on the entry - it records what
    // the mask pass decided about a copy that no longer exists - and the renderer documents it as
    // such, so it is not the field to assert on. The rule in force is narrower: nothing is stored,
    // so no entry may name a file, and none may carry a stored path anywhere in it.
    await page.goto('/pages/courses.html');
    await expect(page.locator('#courses-results-grid article.hyt-unified-card').first()).toBeVisible({ timeout: 30000 });
    const data = await page.evaluate(async () => {
      const res = await fetch('/data/card-images.json');
      return res.json();
    });
    const entries = Object.entries(data) as [string, { file?: string; url?: string } & Record<string, unknown>][];
    expect(entries.length).toBeGreaterThan(0);
    const withFile = entries.filter(([, e]) => e && String(e.file || '').trim() !== '');
    expect(withFile.map(([k]) => k)).toEqual([]);
    const withStoredPath = entries.filter(([, e]) => /assets\/card-images\//.test(JSON.stringify(e)));
    expect(withStoredPath.map(([k]) => k)).toEqual([]);
  });
});
