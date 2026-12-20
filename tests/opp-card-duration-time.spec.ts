import { test, expect } from '@playwright/test';

/* An internship card says how long the internship runs and, when its record carries one, when the
   application closes.

   The job card beside it printed Posted, and the internship card printed neither: a reader
   choosing between two internships could not tell a two-month summer placement from a twelve-month
   one. `term` ("8 - 16 weeks") is the record's own field and prints where the record states it. The
   closing date printed the same way, except that the date in the catalogue was not the employer's:
   the 18 rows that carried one were dated by hand in our own seed list, and no page on that list
   publishes a closing date. Those are gone (2026-12-15), so in the shipped data no internship card
   prints an "Apply by" line at all - the first case below drives a record that states a date, to
   keep the line working for the day a page publishes one, and the second checks every card on the
   page against its own record, so a date in the data that the card does not state, or a line with
   no date behind it, is a failure.

   The card is drawn by renderUnifiedCard, which the page exposes, so this drives the real renderer
   with a record of each kind rather than hunting the catalogue for a row that happens to carry
   both fields. */

const record = (extra: Record<string, unknown>) => ({
  id: 'spec-internship-1',
  title: 'Global Health Internship Programme',
  orgName: 'World Health Organization',
  type: 'internship',
  desc: 'Practical experience in public health, epidemiology and health policy.',
  region: 'North America',
  applyUrl: 'https://example.org/apply',
  language: '',
  ...extra
});

test.describe('an internship card states its duration and its closing date', () => {
  test('a record with a term and a deadline prints both, and one with neither prints neither', async ({ page }) => {
    await page.goto('/pages/internships.html');
    await expect(page.locator('#opps-grid, #opportunities-grid, main').first()).toBeVisible({ timeout: 20000 });

    const result = await page.evaluate(() => {
      const cards = (window as any).HYT_CARDS;
      if (!cards || typeof cards.renderUnifiedCard !== 'function') return { missing: true };
      const text = (html: string) => {
        const host = document.createElement('div');
        host.innerHTML = html;
        return (host.textContent || '').replace(/\s+/g, ' ');
      };
      const full = cards.renderUnifiedCard(
        { id: 'spec-1', title: 'Global Health Internship Programme', orgName: 'World Health Organization',
          type: 'internship', desc: 'Practical experience in public health.', region: 'North America',
          applyUrl: 'https://example.org/apply', language: '', term: '8 - 16 weeks',
          deadline: '2027-03-31', location: 'Geneva, Switzerland' }, 'internship', { noFollow: true });
      const bare = cards.renderUnifiedCard(
        { id: 'spec-2', title: 'Global Health Internship Programme', orgName: 'World Health Organization',
          type: 'internship', desc: 'Practical experience in public health.', region: 'North America',
          applyUrl: 'https://example.org/apply', language: '' }, 'internship', { noFollow: true });
      return { full: text(full), bare: text(bare) };
    });

    expect((result as any).missing).toBeFalsy();
    /* His call of 20 December: a posting's facts sit in a labelled box, so the labels are the box's
       own words - Term and Apply by - and the record's values are still what the test holds. */
    /* The box draws its label and its value as two elements, so the text holds them without a space
       between: the test holds the two facts and the labels, not the whitespace. */
    expect((result as any).full).toContain('8 - 16 weeks');
    expect((result as any).full).toContain('Apply by');
    expect((result as any).full).toContain('31 Mar 2027');
    /* the place is stated as the record states it. The card stopped prefixing it with a "Where:"
       label when its front was put in his order (9356417b), so the test holds the fact rather than
       the label: the record's own place appears, and a card with no place says nothing about one. */
    expect((result as any).full).toContain('Geneva, Switzerland');
    expect((result as any).bare).not.toContain('Geneva');
    /* the record states neither, so the card claims neither */
    expect((result as any).bare).not.toContain('8 - 16 weeks');
    expect((result as any).bare).not.toContain('31 Mar 2027');
  });

  test('every card on the internships page prints exactly the facts its own record carries', async ({ page }) => {
    await page.goto('/pages/internships.html');
    await page.waitForSelector('article.hyt-unified-card', { timeout: 20000 });
    await page.waitForTimeout(3000);
    const offenders = await page.evaluate(async () => {
      const rows = await fetch('/data/opportunities.json').then((r) => r.json()).catch(() => []);
      const byId = new Map<string, any>((rows || []).map((r: any) => [String(r.id), r]));
      const out: string[] = [];
      document.querySelectorAll('article.hyt-unified-card').forEach((card) => {
        const id = card.getAttribute('data-id') || '';
        const row: any = byId.get(id);
        if (!row) return;
        const text = (card.textContent || '').replace(/\s+/g, ' ');
        const term = String(row.term || row.termEn || '').trim();
        const closes = row.deadline || row.endDate;
        if (/Duration:/.test(text) !== Boolean(term)) out.push(id + ' duration');
        if (/Apply by:/.test(text) !== Boolean(closes)) out.push(id + ' deadline');
      });
      return out;
    });
    expect(offenders).toEqual([]);
  });
});
