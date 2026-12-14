/**
 * Admin E2E: login -> dashboard -> create topic -> generate article is heavy;
 * this covers login, all admin pages rendering, and creative studio preview.
 * Requires: web server on :3000 (standalone build), seeded DB, playwright chromium.
 */
import { chromium } from 'playwright';

const BASE = process.env['E2E_BASE_URL'] ?? 'http://localhost:3000';
const EMAIL = process.env['E2E_EMAIL'] ?? 'admin@budgettrellis.com';
const PASSWORD = process.env['E2E_PASSWORD'] ?? 'change-me-please';

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    ignoreHTTPSErrors: process.env['E2E_LOCAL_TLS'] === '1',
  });
  let failures = 0;
  const check = (name: string, ok: boolean, detail = '') => {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` (${detail})` : ''}`);
    if (!ok) failures++;
  };

  await page.goto(`${BASE}/admin/login`, { waitUntil: 'networkidle' });
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="password"]', PASSWORD);
  await Promise.all([
    page.waitForURL(/\/admin(?!\/login)/, { timeout: 15000 }),
    page.click('form:has(input[name="email"]) button[type="submit"]'),
  ]);
  check('login redirects to dashboard', /\/admin$|\/admin\?/.test(page.url()), page.url());

  const cookie = await page.context().cookies();
  check(
    'session cookie set (httpOnly)',
    cookie.some((c) => c.name === 'bt_admin_session' && c.httpOnly),
  );

  const pages = [
    ['/admin', 'dashboard'],
    ['/admin/topics', 'topics'],
    ['/admin/articles', 'articles'],
    ['/admin/queue', 'queue'],
    ['/admin/studio', 'studio'],
    ['/admin/pins', 'pins'],
    ['/admin/experiments', 'experiments'],
    ['/admin/analytics', 'analytics'],
    ['/admin/revenue', 'revenue'],
    ['/admin/costs', 'costs'],
    ['/admin/media', 'media'],
    ['/admin/settings', 'settings'],
    ['/admin/health', 'health'],
  ];
  for (const [path, name] of pages) {
    const res = await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' });
    const ok = res?.status() === 200 && !(await page.locator('text=Application error').count());
    check(`admin page ${name}`, ok, `status ${res?.status()}`);
  }

  // create a topic through the real form
  await page.goto(`${BASE}/admin/topics`, { waitUntil: 'networkidle' });
  const title = `E2E Topic ${Date.now()}`;
  await page.fill('input[name="title"]', title);
  await page.selectOption('select[name="categorySlug"]', { index: 1 }).catch(() => {});
  await page.selectOption('select[name="priority"]', '1').catch(() => {});
  await page.fill('textarea[name="notes"]', 'Created by the admin E2E script.');
  await page.click('form:has(input[name="title"]) button[type="submit"]');
  let created = 0;
  for (let i = 0; i < 10 && created === 0; i++) {
    await page.waitForTimeout(500);
    created = await page.locator(`text=${title}`).count();
  }
  check('topic created and listed', created > 0);

  // studio: pick an article that has creatives (first one with a preview)
  await page.goto(`${BASE}/admin/studio`, { waitUntil: 'networkidle' });
  const select = page.locator('select').first();
  const values = await select
    .locator('option')
    .evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
  for (const v of values) {
    for (let i = 0; i < 6; i++) {
      if ((await page.locator('iframe').count()) > 0) break;
      await page.waitForTimeout(500);
    }
    if ((await page.locator('iframe').count()) > 0) break;
    await select.selectOption(v);
    await page.waitForTimeout(800);
  }
  const iframe = page.locator('iframe').first();
  const hasPreview = (await iframe.count()) > 0;
  check('studio has creative preview iframe', hasPreview);
  if (hasPreview) {
    const srcdoc = await iframe.getAttribute('srcdoc');
    check(
      'preview iframe has HTML content',
      !!srcdoc && srcdoc.length > 500,
      `${srcdoc?.length ?? 0} chars`,
    );
  }

  // logout
  await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle' });
  const logout = page
    .locator('form:has(button:text("Sign out")), form:has(button:text("Log out"))')
    .first();
  if (await logout.count()) {
    await Promise.all([
      page.waitForURL(/\/admin\/login/, { timeout: 10000 }).catch(() => {}),
      logout.locator('button').click(),
    ]);
    check('logout returns to login', /\/admin\/login/.test(page.url()), page.url());
    const after = await page.goto(`${BASE}/admin`, { waitUntil: 'domcontentloaded' });
    check('admin gated after logout', after?.status() === 307 || /\/admin\/login/.test(page.url()));
  } else {
    check('logout button exists', false);
  }

  await browser.close();
  if (failures > 0) {
    console.error(`\n${failures} FAILURES`);
    process.exit(1);
  }
  console.log('\nAll admin E2E checks passed.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
