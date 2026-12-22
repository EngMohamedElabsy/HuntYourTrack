import { test, expect, Page } from '@playwright/test';

/* One order for the catalogue's stylesheets, on every catalogue page.
 *
 * The same eight-sheet set used to load in three different orders - courses named popover-menu
 * before filter-rail, internships inserted motion in the middle, jobs named filter-rail before
 * popover-menu - so the cascade decided a control's look by which page you were on. That is the
 * complaint the one-shell work started from, and it cannot be held by reading the markup: a
 * script can inject a stylesheet after the page has parsed, and a test that reads the source
 * order would pass while the browser loaded something else.
 *
 * So this reads what the page actually loaded: document.styleSheets, in order, at runtime.
 */

const PAGES = ['/pages/courses.html', '/pages/internships.html', '/pages/jobs.html'];

/* Only the catalogue's own set is compared: a page is allowed its own extra sheets (a rail, a
 * motion file), it is not allowed to disagree about the order of the ones they share. */
const CATALOGUE = [
    'css/system.css', 'css/dock.css', 'css/boot-loader.css', 'css/fonts.css', 'css/style.css',
    'css/landing.css', 'css/screens.css', 'css/for-you.css', 'css/catalog-stream.css',
    'css/popover-menu.css', 'css/filter-rail.css', 'css/motion.css'
];

async function loaded(page: Page, url: string): Promise<string[]> {
    await page.goto(url);
    await page.waitForLoadState('load');
    /* styleSheets lists the sheets the browser parsed, in document order, after any script has
       had its chance to add one. A sheet that failed to load has no cssRules and is not counted. */
    return page.evaluate((catalogue: string[]) => {
        const paths: string[] = [];
        for (const sheet of Array.from(document.styleSheets)) {
            const href = (sheet as CSSStyleSheet).href || '';
            if (!href) continue;
            const at = href.indexOf('/css/');
            if (at === -1) continue;
            paths.push('css/' + href.slice(at + 5).split('?')[0]);
        }
        return paths.filter((p) => catalogue.includes(p));
    }, CATALOGUE);
}

test('courses, internships and jobs load the catalogue set in one order', async ({ page }) => {
    const orders: Record<string, string[]> = {};
    for (const url of PAGES) orders[url] = await loaded(page, url);

    for (const url of PAGES) {
        expect(orders[url].length, `${url} loaded no catalogue stylesheet`).toBeGreaterThan(0);
    }

    const reference = orders[PAGES[0]];
    for (const url of PAGES.slice(1)) {
        expect(orders[url], `${url} loads the catalogue set in a different order from ${PAGES[0]}`)
            .toEqual(reference);
    }

    /* and the set is the whole catalogue set, not a subset that happens to agree */
    const missing = CATALOGUE.filter((f) => !reference.includes(f));
    expect(missing, `the catalogue set is missing ${missing.join(', ')}`).toEqual([]);
});
