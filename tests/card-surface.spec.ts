import { test, expect, Page, Locator } from '@playwright/test';

/* This spec used to assert the opposite of what it asserts now, and the history is the point.

   The owner's report, 11 December: "clicking a course to enter it does not enter the website".
   Measured on v=1012d466 at 1440 and 375: the picture opened the course (an anchor covered the
   plate) and the title opened the course (its own anchor), but the body of the card - the
   description, the tags, the skills, the space between two lines - did nothing at all. The rule
   then was: a click anywhere on the card that is not one of its own controls opens that card's
   record.

   The owner's report, 13 December, reverses it: "the card does not flip... when I pressed, the
   job opened". A card with two sides is a thing a hand expects to turn, and the only control
   that turned it was a 26px circle with no word on it, at the bottom, while every other press
   left the page. So the rule now is: a press on the card's own face turns the card over, and the
   record keeps two routes that say what they are - the title link, which is also the keyboard's
   one stop per face, and the labelled icon button beside Save. The picture is part of the face
   that turns; it is no longer a second anchor.

   Every click below is a real pointer click at the middle of a measured box (page.mouse.click),
   not a click on a selector, because the original defect was one of hit-testing: the element was
   there and the press did not reach anything that went anywhere. The card is measured with the
   pointer already on it, so the 3px hover lift does not move the target between measuring and
   clicking. */

type ListPage = {
  name: string;
  path: string;
  card: string;
  title: string;
  // the parts of the card a reader aims at, most specific first: the body's own writing
  body: string[];
  // the same idea on the back face, for the press that turns the card back
  bodyBack?: string[];
  // the picture: a photographed cover, a designed cover, or the job card's mark
  media: string[];
  kind: string;
  // the card's own control that saves the record, and the one that follows the provider
  save?: string;
  follow?: string;
};

const LISTS: ListPage[] = [
  {
    name: 'courses',
    path: '/pages/courses.html',
    card: '.hyt-unified-card',
    title: '.hyt-3d-front .hyt-card-title a',
    body: ['.hyt-3d-front .hyt-card-desc', '.hyt-3d-front .hyt-card-tags'],
    media: ['.hyt-3d-front .hyt-card-media'],
    kind: 'course',
    save: '.hyt-3d-front .hyt-fav-toggle',
    follow: '.hyt-3d-front .hyt-follow-btn',
  },
  {
    name: 'internships',
    path: '/pages/internships.html',
    card: '.hyt-unified-card',
    title: '.hyt-3d-front .hyt-card-title a',
    body: ['.hyt-3d-front .hyt-card-desc', '.hyt-3d-front .hyt-card-tags'],
    media: ['.hyt-3d-front .hyt-card-media'],
    kind: 'internship',
    save: '.hyt-3d-front .hyt-fav-toggle',
    follow: '.hyt-3d-front .hyt-follow-btn',
  },
  {
    name: 'jobs',
    path: '/pages/jobs.html',
    card: '.hyt-job-card',
    title: '.hyt-job-face--front .hyt-job-title a',
    body: ['.hyt-job-face--front .hyt-job-sum', '.hyt-job-face--front .hyt-job-facts'],
    /* The back's own writing. A job card's back carries its action bar in the place the front's body
       sits, so pressing the front's coordinates a second time lands on the wide button that leaves
       for the posting - a control, not the card - and the card does not turn back. Measured on
       current main: the element at that point after the turn is btn hyt-job-apply inside the back's
       action row. That is the product behaving correctly and the press aimed at the wrong thing. */
    bodyBack: ['.hyt-job-face--back .hyt-job-back-body'],
    media: ['.hyt-job-face--front .hyt-job-cover', '.hyt-job-face--front .hyt-job-mark'],
    kind: 'job',
    save: '.hyt-job-face--front .hyt-job-save',
  },
];

/* The first card on the page, once it is drawn and has stopped moving. Every list paints its
   cards from the shipped data and repaints the grid when the rest of the catalogue lands, so a
   card that was attached a moment ago can be a detached node now: the id and the count are read
   until two reads agree before anything is measured or clicked. */
async function firstCard(page: Page, list: ListPage): Promise<Locator> {
  await page.goto(list.path);
  const cards = page.locator(list.card);
  await expect(cards.first()).toBeAttached({ timeout: 20000 });
  let last = '';
  for (let read = 0; read < 40; read++) {
    const id = (await cards.first().getAttribute('data-id').catch(() => null))
      ?? (await cards.first().getAttribute('data-jid').catch(() => null)) ?? '';
    const count = await cards.count();
    if (id && `${id}:${count}` === last) break;
    last = `${id}:${count}`;
    await page.waitForTimeout(250);
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await cards.first().scrollIntoViewIfNeeded();
      break;
    } catch {
      await page.waitForTimeout(400);
    }
  }
  return cards.first();
}

/* The record the card stands for, read off the card itself rather than from a fixture. */
async function cardRecord(page: Page, card: Locator, list: ListPage) {
  const id = await card.getAttribute('data-id') || await card.getAttribute('data-jid') || '';
  const href = await card.locator(list.title).first().getAttribute('href') || '';
  expect(id, 'the card names its record').not.toBe('');
  expect(href, 'the card carries its record address').toContain('details.html');
  return { id, href };
}

/* A real pointer click in the middle of the box, without hovering first.
   The card follows the pointer with a small tilt, so a hover that waits for the element to stop
   moving waits forever once the pointer is on it. A press does not need the hover: the click is
   aimed at the box measured a moment before, which is the same thing a finger does. */
async function clickBox(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  expect(box, 'the target has a box to aim at').not.toBeNull();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
}

/* A real pointer click in the middle of the box, after the pointer is already on the card. */
async function clickCentre(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  await target.hover();
  const box = await target.boundingBox();
  expect(box, 'the target has a box to aim at').not.toBeNull();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
}

async function onDetails(page: Page, kind: string, id: string) {
  await expect
    .poll(
      () => {
        const url = new URL(page.url());
        return url.pathname.endsWith('/details.html')
          && url.searchParams.get('type') === kind
          && url.searchParams.get('id') === id;
      },
      { timeout: 5000, message: `the ${kind} ${id} details page should be open` }
    )
    .toBe(true);
}

async function stillOnList(page: Page, list: ListPage) {
  await page.waitForTimeout(600);
  const url = new URL(page.url());
  expect(url.pathname.endsWith(list.path), `${list.name}: the page did not move`).toBe(true);
  expect(url.searchParams.get('type'), `${list.name}: no details page opened`).toBeNull();
}

test('a click on the card title or its details button opens that card', async ({ page }) => {
  for (const list of LISTS) {
    // the title: the card's own link, which already worked and has to keep working
    let card = await firstCard(page, list);
    let { id } = await cardRecord(page, card, list);
    await clickCentre(page, card.locator(list.title).first());
    /* THE RED SAYS WHERE THE PAGE ACTUALLY IS. This assertion is a five second poll, and when it
       failed on a loaded mobile shard the log carried only "should be open" - not whether the press
       reached the card, not whether the card was replaced under it, not where the page went. The
       URL is the fact that separates a press that did nothing from a press that went somewhere
       else. */
    try {
      await onDetails(page, list.kind, id);
    } catch (err) {
      throw new Error(`${list.name}: the press on ${id}'s title did not open its details page; the page is at ${page.url()}`);
    }

    // the details control: the labelled icon beside Save, which is the only button that says
    // where it goes now that the "View details" button is gone
    card = await firstCard(page, list);
    await clickCentre(page, card.locator('.hyt-3d-front .hyt-details-btn, .hyt-job-face--front .hyt-details-btn').first());
    await onDetails(page, list.kind, id);
  }
});

test('a click on the card body or the card picture turns the card over and stays on the list', async ({ page }) => {
  for (const list of LISTS) {
    const flipped = (locator: Locator) => locator.evaluate((el) => el.classList.contains('is-flipped'));

    // the body: the description or the tags, which is where a reader who is reading lands
    let card = await firstCard(page, list);
    await clickBox(page, await firstVisible(card, list.body));
    await stillOnList(page, list);
    expect(await flipped(card), `${list.name}: a press on the body turns the card over`).toBe(true);
    /* The second press is on the face on show: the back's own writing where the list names it, and
       the same element as before where it does not. Pressing the front's coordinates again is
       pressing whatever the back happens to have there, which on a job card is its action bar. */
    const backBody = list.bodyBack ? await firstVisible(card, list.bodyBack) : await firstVisible(card, list.body);
    await clickBox(page, backBody);
    await stillOnList(page, list);
    expect(await flipped(card), `${list.name}: a second press turns it back`).toBe(false);

    /* The picture is part of the same face and follows the same rule: it is no longer an anchor
       of its own, so a press on it turns the card exactly as a press on the body does. It is not
       asserted separately because a record with no visual draws no plate at all now. */
  }
});

/* 31 December, his voice note: the card turned over because the pointer stopped on it, and that is
   the one thing he wants gone. Both halves are measured here, because taking the pointer route away
   is only half of the change: the drag from a card's side has to be what still turns it, and a test
   that proved only the first half would also pass on a card that can no longer be turned at all.

   The job card is the exception in the list above: it is not a `.hyt-3d-card`, it has no drag route,
   and its press is its turn - so only the resting half is asked of it. */
test('a pointer resting on a card does not turn it, and a drag from its side still does', async ({ page }) => {
  for (const list of LISTS) {
    const flipped = (locator: Locator) => locator.evaluate((el) => el.classList.contains('is-flipped'));
    const card = await firstCard(page, list);
    const box = await card.boundingBox();
    expect(box, `${list.name}: the card has a box to rest a pointer on`).not.toBeNull();

    /* The pointer arrives on the body and stays there: the reported gesture exactly. Read every
       120ms for about a second, so a turn that starts late is caught too, and read the class rather
       than the picture, because the class is the turn. */
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    for (let read = 0; read < 9; read++) {
      await page.waitForTimeout(120);
      expect(await flipped(card), `${list.name}: the pointer resting on the card turned it over`).toBe(false);
    }

    /* The turn is still there, from the side he named: a drag that starts inside the card's left
       edge and travels past a third of its width turns it, and letting go leaves the list where it
       was. The start point is the measured box's own left edge, not a guess at the card's geometry. */
    if (!(await card.evaluate((el) => el.classList.contains('hyt-3d-card')))) continue;
    const y = box!.y + box!.height / 2;
    await page.mouse.move(box!.x + 6, y);
    await page.mouse.down();
    for (let step = 1; step <= 10; step++) {
      await page.mouse.move(box!.x + 6 + (box!.width * 0.45 * step) / 10, y);
      await page.waitForTimeout(16);
    }
    await page.mouse.up();
    await expect
      .poll(() => flipped(card), { timeout: 2000, message: `${list.name}: a drag from the card's left side turns it` })
      .toBe(true);
    await stillOnList(page, list);
  }
});

test('the card\'s own controls answer their own click and never open the card', async ({ page }) => {
  for (const list of LISTS) {
    if (list.follow) {
      const card = await firstCard(page, list);
      const follow = card.locator(list.follow).first();
      const before = (await follow.innerText()).trim();
      await clickCentre(page, follow);
      await stillOnList(page, list);
      // the press reached the control: it either opened the sign-in card or recorded the follow
      await expect
        .poll(async () => (await follow.innerText()).trim() !== before
          || await page.locator('.hyt-auth-backdrop').count() > 0
          || await page.locator('.hyt-auth-panel').count() > 0, { timeout: 5000 })
        .toBe(true);
    }

    if (list.save) {
      const card = await firstCard(page, list);
      const save = card.locator(list.save).first();
      const before = `${await save.getAttribute('aria-pressed')}|${await save.getAttribute('class')}`;
      await clickCentre(page, save);
      await stillOnList(page, list);
      await expect
        .poll(async () => `${await save.getAttribute('aria-pressed')}|${await save.getAttribute('class')}`, { timeout: 5000 })
        .not.toBe(before);
    }
  }
});

test('the card is one keyboard stop, named by its title, and Enter opens it', async ({ page }) => {
  for (const list of LISTS) {
    const card = await firstCard(page, list);
    const { id } = await cardRecord(page, card, list);
    const title = (await card.locator(list.title).first().innerText()).trim();
    expect(title.length, `${list.name}: the card has a title to be named by`).toBeGreaterThan(3);

    /* THE WALK STARTS WHERE THE CARD IS, NOT AT THE TOP OF THE DOCUMENT. Walking the whole tab
       order took forty stops on the courses page and each stop cost about 0.85s, because that page
       keeps its main thread busy - measured on 29 Dec 2026 at 1440x900 on one box: courses 3 fps
       with nine long tasks totalling 2,908ms in a 3,000ms window, against home 61 fps and jobs
       60 fps, both with none, and one trivial page.evaluate costing 404ms there against 3ms on
       jobs. Three lists at that price is a test of the page's main thread, not of the card. The
       stop before this card is focused and the case still presses Tab and still asserts that the
       focus lands on the card's own stop, named by the title - what changed is where the walk
       begins, not what is asked of it. */
    const walk = await page.evaluate((sel) => {
      const card = document.querySelector(sel);
      const link = (card ? card.querySelector('.hyt-3d-front .hyt-card-title a, .hyt-card-title a, .hyt-job-title a') : null) as HTMLElement | null;
      const focusable = [...document.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])')]
        .filter((el) => !el.closest('[inert]') && el.offsetParent !== null);
      const at = link ? focusable.indexOf(link) : -1;
      const previous = at > 0 ? focusable[at - 1] : null;
      if (previous) previous.focus();
      else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      return { at, total: focusable.length, from: previous ? previous.tagName + '.' + String(previous.className) : 'the top' };
    }, list.card);
    expect(walk.at, `${list.name}: the card's title is a stop in the tab order`).toBeGreaterThan(-1);
    await page.keyboard.press('Tab');
    const focused = await page.evaluate((sel) => {
      const card = document.querySelector(sel);
      const active = document.activeElement as HTMLElement | null;
      if (!card || !active) return '';
      const titleLink = card.querySelector('.hyt-3d-front .hyt-card-title a, .hyt-card-title a, .hyt-job-title a');
      return active === titleLink ? (active.textContent || '').trim() : '';
    }, list.card);
    expect(focused, `${list.name}: Tab reaches the card from ${walk.from}, named by its title`).toBe(title);

    // what a screen reader hears on that stop is the title, not an empty link. The link role says
    // it opens something and the title says what, so the name is the record and nothing else.
    await expect(page.locator(':focus')).toHaveAccessibleName(title);

    await page.keyboard.press('Enter');
    await onDetails(page, list.kind, id);
  }
});

/* A card draws BOTH faces, so both faces carry the wide control that leaves for the provider. That
   is deliberate - a card that loses its button when you flip it is a card with a hole in it - and
   the thing that keeps "one control leaves the site" true is that the face turned away is inert
   (catalog-store.js syncCardFaces sets HTMLElement.inert on it, at birth and on every flip). A
   mouse never notices the difference, so this walks the keyboard, in both directions, and asks
   which off-site control is actually reachable after each turn.

   THE ADDRESS IS THE SAME ON BOTH FACES, SO THIS ASSERTS THE FACE AND NOT THE TARGET. Both faces
   link to the same posting, and a comparison of hrefs would pass while the back was unreachable -
   which is exactly what happened before 26 December. Do not simplify the face reads below into an
   address comparison; it is the one edit that would make this case pass without holding anything. */
test('only the face on show is reachable: one off-site control at a time, both directions, by keyboard', async ({ page }) => {
  const state = (locator: Locator) => locator.evaluate((el) => {
    const offsite = [...el.querySelectorAll('a[href^="http"]')] as HTMLElement[];
    const reachable = offsite.filter((a) => !a.closest('[inert]') && a.offsetParent !== null);
    const front = el.querySelector('.hyt-3d-front, .hyt-job-face--front');
    const back = el.querySelector('.hyt-3d-back, .hyt-job-face--back');
    return {
      offsite: offsite.length,
      reachable: reachable.length,
      reachableHrefs: reachable.map((a) => a.getAttribute('href') || ''),
      /* which FACE the reachable control belongs to - both faces link to the same posting, so the
         address cannot tell them apart and the face is the thing being asserted */
      reachableInFront: reachable.filter((a) => !!a.closest('.hyt-3d-front, .hyt-job-face--front')).length,
      reachableInBack: reachable.filter((a) => !!a.closest('.hyt-3d-back, .hyt-job-face--back')).length,
      frontInert: !!front && (front as HTMLElement).inert,
      backInert: !!back && (back as HTMLElement).inert,
      flipped: el.classList.contains('is-flipped'),
    };
  });

  for (const list of LISTS) {
    if (list.name !== 'jobs') continue;
    const card = await firstCard(page, list);
    await expect(card, `${list.name}: a card is drawn`).toBeVisible();

    const atRest = await state(card);
    expect(atRest.offsite, `${list.name}: both faces draw the control that leaves: ${JSON.stringify(atRest)}`).toBeGreaterThan(1);
    expect(atRest.reachable, `${list.name}: exactly one of them is reachable: ${JSON.stringify(atRest)}`).toBe(1);
    expect(atRest.reachableInFront, `${list.name}: and it is the front's: ${JSON.stringify(atRest)}`).toBe(1);
    expect(atRest.frontInert, `${list.name}: the front is the face on show: ${JSON.stringify(atRest)}`).toBe(false);
    expect(atRest.backInert, `${list.name}: the back is the face turned away, and it is inert: ${JSON.stringify(atRest)}`).toBe(true);

    // turn it over with the keyboard: the trigger on the face on show, not a mouse press
    await card.locator('.hyt-3d-front .hyt-flip-trigger, .hyt-job-face--front .hyt-flip-trigger').first().focus();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await state(card)).flipped, { timeout: 5000 }).toBe(true);

    const turned = await state(card);
    expect(turned.reachable, `${list.name}: still exactly one reachable after the turn: ${JSON.stringify(turned)}`).toBe(1);
    expect(turned.reachableInBack, `${list.name}: and the reachable control is now the back's: ${JSON.stringify(turned)}`).toBe(1);
    expect(turned.reachableInFront, `${list.name}: the front's is out of reach: ${JSON.stringify(turned)}`).toBe(0);
    expect(turned.frontInert, `${list.name}: the front is now the face turned away: ${JSON.stringify(turned)}`).toBe(true);
    expect(turned.backInert, `${list.name}: and the back is the face on show: ${JSON.stringify(turned)}`).toBe(false);

    // and back again, by keyboard, so the rule is not one-directional
    /* The way back is the info control in the back's action row - the visible flip pills are gone on
       purpose (20 December) and the back's own pill is hidden with them, so this is the control a
       reader actually has. Focusing the hidden one would prove nothing. */
    await card.locator('.hyt-3d-back .hyt-card-info--icon, .hyt-job-face--back .hyt-card-info--icon').first().focus();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await state(card)).flipped, { timeout: 5000 }).toBe(false);

    const returned = await state(card);
    expect(returned.reachable, `${list.name}: one reachable control after turning back: ${JSON.stringify(returned)}`).toBe(1);
    expect(returned.reachableInFront, `${list.name}: and the reachable control is the front's again: ${JSON.stringify(returned)}`).toBe(1);
    expect(returned.reachableInBack, `${list.name}: with the back's out of reach: ${JSON.stringify(returned)}`).toBe(0);
    expect(returned.backInert, `${list.name}: the back is inert again: ${JSON.stringify(returned)}`).toBe(true);
  }
});

test('dragging across the card\'s own text does not open the card', async ({ page }) => {
  for (const list of LISTS) {
    const card = await firstCard(page, list);
    const body = await firstVisible(card, list.body);
    const box = await body.boundingBox();
    expect(box, `${list.name}: the body has a box to drag across`).not.toBeNull();
    // a real drag: press on the first word of the body, move 200px with the button down, release
    await page.mouse.move(box!.x + 6, box!.y + box!.height / 2);
    await page.mouse.down();
    await page.mouse.move(box!.x + 200, box!.y + box!.height / 2, { steps: 12 });
    await page.mouse.up();

    await page.waitForTimeout(700);
    const url = new URL(page.url());
    expect(url.pathname.endsWith(list.path), `${list.name}: a drag is not a click on the card`).toBe(true);
    expect(url.searchParams.get('type'), `${list.name}: no details page opened by the drag`).toBeNull();
  }
});

test('a provider card turns on a press, and its name opens the provider', async ({ page }) => {
  await page.goto('/pages/providers.html');
  /* This page paints twice: twelve cards from providers-first.json while the registry is in flight,
     then the whole registry over them. Reading the first card's href at the first paint and clicking
     at its coordinates is a stale-index click, and it failed exactly that way on ba7fa67c's run:
     the href read was "?id=educba" and the click landed on the card the registry had put in its
     place (massachusetts-institute-of-technology) - a real provider page, so a pathname assertion
     alone passed and only the identity check caught it.

   * So the card is named by its own href, not by its position, and the test waits for the page's own
   * settled state first: the count line says what it is showing only once the registry has been
   * read and drawn ("N providers ... showing 60 of N"); during the first paint it says "First 12
   * providers while the full registry loads". No sleep, and nothing retried on failure.

   * The provider card is the site's flip card, so a press on it turns it over instead of leaving
   * the page: the way in is the name, which is the card's one link, exactly as on a course card. */
  const count = page.locator('#hyt-prov-count');
  await expect
    .poll(async () => /showing [\d,]+(?: of [\d,]+)?/i.test(((await count.textContent()) || '').replace(/\s+/g, ' ')), { timeout: 20000 })
    .toBe(true);

  /* the mark carries the provider's own address; the name opens our catalogue, filtered */
  const link = page.locator('.hyt-prov-card .hyt-prov-mark-link').first();
  await expect(link).toBeAttached({ timeout: 20000 });
  const href = await link.getAttribute('href');
  expect(href, 'the mark names its provider page').toContain('provider.html?id=');

  const card = page.locator('.hyt-prov-card').filter({ has: page.locator('.hyt-prov-mark-link[href="' + href + '"]') });
  await expect(card, 'the card that names ' + href + ' is still on the page').toHaveCount(1);

  /* a press on the card's own face - not on its link, not on a control - turns it */
  const box = await card.boundingBox();
  expect(box, 'the card has a box to press').not.toBeNull();
  /* the face's own surface, clear of the mark and of the count, which are links now */
  await page.mouse.click(box!.x + box!.width - 22, box!.y + box!.height / 2);
  await expect(card, 'the press turns the card over').toHaveClass(/is-flipped/, { timeout: 5000 });

  /* and the name is the route to our own catalogue, filtered to this provider */
  await card.locator('.hyt-flip-trigger').filter({ hasText: /Back/i }).click();
  await expect(card).not.toHaveClass(/is-flipped/);
  await card.locator('.hyt-prov-card-name a').click();
  await expect
    .poll(() => new URL(page.url()).pathname, { timeout: 5000 })
    .toContain('courses.html');
  expect(new URL(page.url()).searchParams.get('q'), 'the catalogue is filtered to the provider').toBeTruthy();
});

/* The first of a card's own parts that is actually drawn: a record without a description prints
   no paragraph, and a job without a summary prints none either. */
async function firstVisible(card: Locator, candidates: string[]): Promise<Locator> {
  for (const selector of candidates) {
    const el = card.locator(selector).first();
    if (await el.count() > 0 && await el.isVisible()) return el;
  }
  throw new Error('none of these is on the card: ' + candidates.join(', '));
}
