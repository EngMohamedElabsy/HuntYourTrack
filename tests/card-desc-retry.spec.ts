import { test, expect } from '@playwright/test';

/* A description read that fails never leaves a box saying "still loading".
 *
 * Why this exists: fillCardRecords marks a description box as asked before it asks, so each box is
 * asked exactly once. The failure path cleared aria-busy and left the box waiting with the flag
 * already set, so nothing ever asked again and the card said it was loading for the rest of the
 * session. A card with no description is a gap; a card that says it is loading forever is a lie.
 *
 * The rule is: retry once, then remove the box rather than leave it waiting - identical in the
 * success case, strictly better in the failure case. It is proved by forcing the read to fail, not
 * by hunting a flaky shard: the stub makes the test deterministic, and three runs that looked for a
 * real failing shard found none because the mechanism was the whole story.
 *
 * Two failure shapes, because they arrive by two roads in the reader: a promise that rejects (the
 * shard reader answers null for it, and the box goes the way a record with no prose goes) and a read
 * that throws before it returns a promise (that is the one that used to strand the card: it is asked
 * a second time and then removed).
 *
 * The probe is a card drawn with no description and the index flag set, which is the box the fill
 * exists for. Its id is chosen from a shard the page has not already read, because the reader caches
 * one promise per shard and a cached one would answer the probe before the stub was ever called.
 */
async function probe(page, mode: 'reject' | 'throw') {
  const probeId = await page.evaluate(() => {
    const w = window as any;
    if (!w.HYT_COURSE_SHARD || typeof w.HYT_COURSE_SHARD.shardName !== 'function') return 'coursera-retry-probe';
    const fetched = new Set((performance.getEntriesByType('resource') as PerformanceResourceTiming[])
      .map((e) => (String(e.name).match(/course-shards\/([^/?#]+)/) || [])[1])
      .filter(Boolean));
    for (let i = 0; i < 4000; i += 1) {
      const id = 'coursera-retry-probe-' + i;
      if (!fetched.has(w.HYT_COURSE_SHARD.shardName(id))) return id;
    }
    return 'coursera-retry-probe';
  });
  await page.evaluate(({ id, how }) => {
    const w = window as any;
    const shardName = w.HYT_COURSE_SHARD && typeof w.HYT_COURSE_SHARD.shardName === 'function'
      ? w.HYT_COURSE_SHARD.shardName(id) : '';
    w.__retryProbe = { calls: 0, shardName };
    w.HYT_FETCH_JSON = (url: string) => {
      if (shardName && String(url).includes(shardName)) {
        w.__retryProbe.calls += 1;
        if (how === 'throw') throw new Error('shard reader failed on purpose');
        return Promise.reject(new Error('shard read failed on purpose'));
      }
      return fetch(url).then((r) => r.json());
    };
    const host = document.createElement('div');
    host.id = 'hyt-retry-host';
    host.innerHTML = w.HYT_CARDS.renderUnifiedCard({ id, title: 'Retry probe', provider: 'Probe', __index: true }, 'course');
    document.body.appendChild(host);
  }, { id: probeId, how: mode });
}

test('a shard read that rejects leaves no box saying it is still loading', async ({ page }) => {
  await page.goto('/pages/courses.html');
  await page.waitForFunction(() => !!(window as any).HYT_CARDS && typeof (window as any).HYT_CARDS.renderUnifiedCard === 'function');
  await probe(page, 'reject');
  await expect(page.locator('#hyt-retry-host .hyt-card-desc--waiting')).toHaveCount(0, { timeout: 15000 });
  await expect(page.locator('#hyt-retry-host .hyt-card-desc')).toHaveCount(0);
});

test('a read that throws is asked twice, and then the box goes rather than waiting', async ({ page }) => {
  await page.goto('/pages/courses.html');
  await page.waitForFunction(() => !!(window as any).HYT_CARDS && typeof (window as any).HYT_CARDS.renderUnifiedCard === 'function');
  await probe(page, 'throw');
  await expect(page.locator('#hyt-retry-host .hyt-card-desc--waiting')).toHaveCount(0, { timeout: 15000 });
  await expect(page.locator('#hyt-retry-host .hyt-card-desc')).toHaveCount(0);
  /* Exactly two: one read and one retry, not one and not a loop. */
  const calls = await page.evaluate(() => (window as any).__retryProbe.calls);
  expect(calls).toBe(2);
});
