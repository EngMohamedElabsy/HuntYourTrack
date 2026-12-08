const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const FRONTEND_DIR = path.resolve(__dirname, '../frontend');

function startStaticServer(port = 4179) {
  const mimeTypes = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml'
  };
  const server = http.createServer((req, res) => {
    const cleanUrl = (req.url || '/').split('?')[0];
    let filePath = path.join(FRONTEND_DIR, cleanUrl === '/' ? 'index.html' : cleanUrl);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }
    if (!fs.existsSync(filePath)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

async function seedStaticSession(page, { email, name, role }) {
  await page.evaluate(({ email, name, role }) => {
    const user = { id: `static-${role}`, email, name, role, faculty: 'computers', department: 'ai' };
    const token = `simulated-token-${role}-${btoa(unescape(encodeURIComponent(JSON.stringify(user))))}`;
    sessionStorage.setItem('hyt_token', token);
    localStorage.setItem('hyt_token', token);
    sessionStorage.setItem('hyt_session_user', JSON.stringify(user));
    localStorage.setItem('hyt_session_user', JSON.stringify(user));
    localStorage.setItem('hyt_auth_mode', 'static');
    localStorage.setItem('hyt_user_email', email);
    localStorage.setItem('user_email', email);
    localStorage.setItem('user_name', name);
    localStorage.setItem('user_role', role);
    localStorage.setItem('role', role);
    localStorage.setItem('hyt_user', JSON.stringify(user));
  }, { email, name, role });
}

async function run() {
  const server = await startStaticServer(4179);
  const baseUrl = 'http://127.0.0.1:4179';
  const browser = await chromium.launch({ headless: true });

  try {
    // 1. Desktop & Mobile checks across Student, Employer, Admin
    for (const vp of [{ name: 'desktop', width: 1440, height: 900 }, { name: 'mobile', width: 375, height: 812 }]) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await context.newPage();
      const failedCss = [];
      page.on('pageerror', (err) => console.error(`[${vp.name} pageerror]`, err.message));
      page.on('response', (res) => {
        if (res.url().includes('.css') && res.status() >= 400) {
          failedCss.push(`${res.status()} ${res.url()}`);
        }
      });

      await page.goto(`${baseUrl}/index.html`, { waitUntil: 'domcontentloaded' });
      const indexLogoX = await page.evaluate(() => {
        const mark = document.querySelector('.brand-mark');
        return mark ? mark.getBoundingClientRect().x : -1;
      });

      // A. Student Workspace (Light + Dark)
      await seedStaticSession(page, { email: 'student.qa@huntyourtrack.test', name: 'QA Student', role: 'student' });
      await page.goto(`${baseUrl}/pages/student.html`, { waitUntil: 'networkidle' });

      const studentCheck = await page.evaluate(() => {
        const dock = document.querySelector('.hyt-side-dock');
        const dockStyle = dock ? getComputedStyle(dock) : null;
        const dockRect = dock ? dock.getBoundingClientRect() : { width: 0, height: 0 };
        const dockBtn = document.querySelector('.hyt-dock-btn');
        const dockBtnRect = dockBtn ? dockBtn.getBoundingClientRect() : { width: 0, height: 0 };
        const mark = document.querySelector('.hyt-ws-topbar .brand-mark');
        const logoX = mark ? mark.getBoundingClientRect().x : -1;
        const bodyFont = getComputedStyle(document.body).fontFamily || '';
        const primaryBtn = document.querySelector('#browse-all-courses-btn');
        const btnStyle = primaryBtn ? getComputedStyle(primaryBtn) : null;
        const tooltips = document.querySelectorAll('.hyt-dock-btn .hyt-dock-tooltip').length;
        const searchBar = document.querySelector('#hyt-ws-search-input');
        const exploreLinks = Array.from(document.querySelectorAll('a,button')).filter((el) => /^explore$/i.test((el.textContent || '').trim()));
        const cards = document.querySelectorAll('#student-recommended-grid .hyt-unified-card, #student-recommended-grid .flip-card').length;
        const overflow = document.documentElement.scrollWidth > window.innerWidth + 2;
        return {
          url: location.href,
          logoX,
          dockBtnW: Math.round(dockBtnRect.width),
          dockBtnH: Math.round(dockBtnRect.height),
          hasDock: !!dock,
          dockVisible: !!dockStyle && dockStyle.display !== 'none' && dockRect.width > 0,
          bodyFont,
          btnBg: btnStyle ? btnStyle.backgroundImage || btnStyle.backgroundColor : '',
          btnRadius: btnStyle ? btnStyle.borderRadius : '0px',
          tooltips,
          hasSearch: !!searchBar,
          exploreCount: exploreLinks.length,
          cards,
          overflow
        };
      });
      assert(Math.abs(studentCheck.logoX - indexLogoX) <= 4, `[${vp.name}] Student H logo x=${studentCheck.logoX} shifted vs index=${indexLogoX}`);
      assert(studentCheck.dockBtnW === 40 && studentCheck.dockBtnH === 40, `[${vp.name}] Student dock button expected 40x40, got ${studentCheck.dockBtnW}x${studentCheck.dockBtnH}`);
      assert(studentCheck.hasDock && studentCheck.dockVisible, `[${vp.name}] Student .hyt-side-dock not visible (url=${studentCheck.url})`);
      assert(!/times|^serif$/i.test(studentCheck.bodyFont) && /inter|jakarta/i.test(studentCheck.bodyFont), `[${vp.name}] Student body font fell back to ${studentCheck.bodyFont}`);
      assert(studentCheck.btnRadius !== '0px' && studentCheck.btnBg !== 'rgb(239, 239, 239)', `[${vp.name}] Student primary button unstyled`);
      assert(studentCheck.tooltips === 5, `[${vp.name}] Student expected 5 dock tooltips, got ${studentCheck.tooltips}`);
      assert(studentCheck.hasSearch, `[${vp.name}] Student missing global search bar`);
      assert(studentCheck.exploreCount === 0, `[${vp.name}] Student has Explore nav link`);
      assert(studentCheck.cards <= 6 && studentCheck.cards > 0, `[${vp.name}] Student recommended grid expected 1..6 cards, got ${studentCheck.cards}`);
      assert(!studentCheck.overflow, `[${vp.name}] Student horizontal overflow detected`);

      // Dismiss optional CV banner
      await page.click('#skip-cv-banner-btn');
      const bannerVisible = await page.isVisible('#optional-cv-banner');
      assert(!bannerVisible, `[${vp.name}] Student CV banner did not dismiss`);

      // B. Employer Workspace (Light + Dark)
      await seedStaticSession(page, { email: 'employer.qa@huntyourtrack.test', name: 'QA Partner Corp', role: 'employer' });
      await page.goto(`${baseUrl}/pages/employer.html`, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      const empCheck = await page.evaluate(() => {
        const dock = document.querySelector('.hyt-side-dock');
        const dockStyle = dock ? getComputedStyle(dock) : null;
        const dockRect = dock ? dock.getBoundingClientRect() : { width: 0 };
        const bodyFont = getComputedStyle(document.body).fontFamily || '';
        const postBtn = document.querySelector('#quick-post-btn');
        const btnStyle = postBtn ? getComputedStyle(postBtn) : null;
        return {
          url: location.href,
          hasDock: !!dock,
          dockVisible: !!dockStyle && dockStyle.display !== 'none' && dockRect.width > 0,
          bodyFont,
          btnRadius: btnStyle ? btnStyle.borderRadius : '0px',
          btnBg: btnStyle ? btnStyle.backgroundImage || btnStyle.backgroundColor : '',
          tooltips: document.querySelectorAll('.hyt-dock-btn .hyt-dock-tooltip').length,
          overflow: document.documentElement.scrollWidth > window.innerWidth + 2
        };
      });
      assert(empCheck.hasDock && empCheck.dockVisible && empCheck.tooltips === 5, `[${vp.name}] Employer dock check failed: ${JSON.stringify(empCheck)}`);
      assert(!/times|^serif$/i.test(empCheck.bodyFont) && /inter|jakarta/i.test(empCheck.bodyFont), `[${vp.name}] Employer body font fell back to ${empCheck.bodyFont}`);
      assert(empCheck.btnRadius !== '0px' && empCheck.btnBg !== 'rgb(239, 239, 239)', `[${vp.name}] Employer primary button unstyled`);
      assert(!empCheck.overflow, `[${vp.name}] Employer horizontal overflow detected`);

      // C. Admin Workspace + Dark Mode Badge & User Name Luminance Contrast
      await seedStaticSession(page, { email: 'admin.qa@huntyourtrack.test', name: 'QA Admin', role: 'admin' });
      await page.goto(`${baseUrl}/pages/admin.html`, { waitUntil: 'networkidle' });
      await page.evaluate(() => {
        document.documentElement.setAttribute('data-theme', 'dark');
        localStorage.setItem('hyt_theme', 'dark');
      });
      await page.click('.hyt-dock-btn[data-section="users"]');
      const adminCheck = await page.evaluate(() => {
        const dock = document.querySelector('.hyt-side-dock');
        const dockStyle = dock ? getComputedStyle(dock) : null;
        const dockRect = dock ? dock.getBoundingClientRect() : { width: 0 };
        const bodyFont = getComputedStyle(document.body).fontFamily || '';
        const badge = document.querySelector('.status-badge, .role-tag');
        const style = badge ? getComputedStyle(badge) : null;
        const userNames = Array.from(document.querySelectorAll('#admin-users-tbody td .user-name, #admin-users-tbody td .user-email'));
        const minNameLum = userNames.reduce((min, el) => {
          const m = (getComputedStyle(el).color || '').match(/\d+/g);
          if (!m) return 0;
          const lum = 0.2126 * Number(m[0]) + 0.7152 * Number(m[1]) + 0.0722 * Number(m[2]);
          return Math.min(min, lum);
        }, 255);
        const brandTitle = document.querySelector('.hyt-ws-topbar .brand-title');
        const brandTitleCollapsed = brandTitle ? getComputedStyle(brandTitle).opacity === '0' : false;
        const provisionForm = document.querySelector('#provision-admin-form');
        const overflow = document.documentElement.scrollWidth > window.innerWidth + 2;
        return {
          hasDock: !!dock,
          dockVisible: !!dockStyle && dockStyle.display !== 'none' && dockRect.width > 0,
          bodyFont,
          brandTitleCollapsed,
          hasProvisionForm: !!provisionForm,
          badgeDistinct: style ? style.color !== style.backgroundColor : true,
          userCount: userNames.length,
          minNameLum,
          overflow
        };
      });
      assert(adminCheck.hasDock && adminCheck.dockVisible && adminCheck.hasProvisionForm, `[${vp.name}] Admin dock or provision form missing`);
      assert(adminCheck.brandTitleCollapsed, `[${vp.name}] Hover-reveal logo should collapse brand-title by default`);
      assert(!/times|^serif$/i.test(adminCheck.bodyFont) && /inter|jakarta/i.test(adminCheck.bodyFont), `[${vp.name}] Admin body font fell back to ${adminCheck.bodyFont}`);
      assert(adminCheck.userCount > 0 && adminCheck.minNameLum >= 200, `[${vp.name}] Admin dark-mode user name/email contrast too low: lum=${adminCheck.minNameLum}`);
      assert(adminCheck.badgeDistinct, `[${vp.name}] Admin dark-mode badge contrast failure`);
      assert(!adminCheck.overflow, `[${vp.name}] Admin horizontal overflow detected`);
      assert(failedCss.length === 0, `[${vp.name}] 404/failed CSS stylesheets detected: ${failedCss.join(', ')}`);

      // Mobile collapsible dock arrow toggle check at 375px
      if (vp.width <= 768) {
        const toggleVisible = await page.isVisible('#hyt-dock-mobile-toggle');
        assert(toggleVisible, '[mobile] #hyt-dock-mobile-toggle must be visible');
        await page.click('#hyt-dock-mobile-toggle');
        const isCollapsed = await page.evaluate(() => document.getElementById('hyt-side-dock')?.classList.contains('is-collapsed'));
        assert(isCollapsed, '[mobile] Clicking #hyt-dock-mobile-toggle should collapse dock');
        await page.click('#hyt-dock-mobile-toggle');
      }

      // Catalog & Content Control separate STATUS & ACTIONS columns (horizontal row)
      await page.click('.hyt-dock-btn[data-section="catalog"]');
      const catalogCheck = await page.evaluate(() => {
        const row = document.querySelector('#admin-catalog-tbody tr');
        if (!row) return { ok: false };
        const badge = row.querySelector('.status-badge');
        const flagBtn = row.querySelector('button');
        const bRect = badge ? badge.getBoundingClientRect() : null;
        const fRect = flagBtn ? flagBtn.getBoundingClientRect() : null;
        const tdCount = row.querySelectorAll('td').length;
        return {
          ok: !!bRect && !!fRect && tdCount === 6 && Math.abs(bRect.y - fRect.y) < 20 && fRect.x > bRect.x,
          tdCount
        };
      });
      assert(catalogCheck.ok, `[${vp.name}] Admin catalog table STATUS/ACTIONS alignment check failed: ${JSON.stringify(catalogCheck)}`);

      await context.close();
    }

    // 2. Persistence Test: Edit Name & Avatar -> Sign Out -> Sign In
    const pCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pPage = await pCtx.newPage();
    await pPage.goto(`${baseUrl}/index.html`, { waitUntil: 'domcontentloaded' });
    await seedStaticSession(pPage, { email: 'persist.student@huntyourtrack.test', name: 'Initial Name', role: 'student' });
    await pPage.goto(`${baseUrl}/pages/student.html`, { waitUntil: 'networkidle' });

    await pPage.click('.hyt-dock-btn[data-section="settings"]');
    await pPage.fill('#settings-name', 'Updated Persistent Name');
    await pPage.click('#save-student-settings-btn');
    await pPage.waitForTimeout(150);

    // Sign Out
    await pPage.click('#hyt-ws-signout');
    await pPage.waitForURL('**/auth.html');

    // Sign In again with same email in static mode
    await seedStaticSession(pPage, { email: 'persist.student@huntyourtrack.test', name: 'Initial Name', role: 'student' });
    await pPage.goto(`${baseUrl}/pages/student.html`, { waitUntil: 'networkidle' });
    const persistedName = await pPage.evaluate(() => document.getElementById('settings-name')?.value || '');
    assert(persistedName === 'Updated Persistent Name', `Expected persisted name 'Updated Persistent Name', got '${persistedName}'`);
    await pCtx.close();

    console.log('✅ Sprint 9 Workspaces QA Passed (Desktop 1440px, Mobile 375px, Dark Contrast, Persistence)');
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch((err) => {
  console.error('❌ Sprint 9 QA Failed:', err);
  process.exit(1);
});
