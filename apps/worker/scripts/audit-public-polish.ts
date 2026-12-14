/** Read-only public-host audit. No database fixtures, auth or publishing. */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { project } from '../../../packages/config/src/index';
import { CALCULATORS } from '../../../packages/finance/src/index';

const base = process.env['E2E_BASE_URL'] ?? 'https://budgettrellis.com';
const canonical = process.env['E2E_CANONICAL_ORIGIN'] ?? 'https://budgettrellis.com';
const ip = process.env['E2E_RESOLVE_IP'];
if (ip)
  assert(/^\d{1,3}(\.\d{1,3}){3}$/.test(ip), 'Use an independently verified public IPv4 address');
const output = resolve(process.env['SCREENSHOT_DIR'] ?? '../../audit-artifacts/public-polish');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  args: ip ? [`--host-resolver-rules=MAP ${new URL(base).hostname} ${ip}`] : [],
});
const page = await browser.newPage();
const errors: string[] = [];
let expectedErrorResponse = false;
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error' && !expectedErrorResponse) errors.push(m.text());
});
page.on('response', (r) => {
  if (r.url().includes('/_next/static/') && r.status() >= 400)
    errors.push(`Static asset HTTP ${r.status()}`);
});
page.on('requestfailed', (r) => {
  if (r.url().includes('/_next/static/')) errors.push('Static asset request failed');
});
const routes = [
  '/',
  '/articles',
  '/calculators',
  ...CALCULATORS.map((c) => c.path),
  ...project.categories.map((c) => `/category/${c.slug}`),
  '/about',
  '/contact',
  '/privacy',
  '/terms',
  '/disclaimer',
  '/search?q=savings',
];
const viewports = [
  [390, 844],
  [768, 1024],
  [1280, 800],
  [1440, 900],
  [1920, 1080],
] as const;
const captures = new Set([
  '/',
  '/articles',
  '/calculators',
  CALCULATORS[0]!.path,
  '/category/paycheck-planning',
  '/about',
  '/search?q=savings',
]);
let checks = 0;
try {
  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    for (const route of routes) {
      const response = await page.goto(base + route, { waitUntil: 'networkidle' });
      assert.equal(response?.status(), 200, route);
      assert.equal(await page.locator('h1').count(), 1, `${route}: one main heading`);
      assert(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        `${route}: overflow at ${width}`,
      );
      const path = route.split('?')[0]!;
      const expected = new URL(path, canonical).toString().replace(/\/$/, '');
      assert.equal(
        (await page.locator('link[rel="canonical"]').getAttribute('href'))?.replace(/\/$/, ''),
        expected,
        `${route}: canonical`,
      );
      assert.equal(
        (await page.locator('meta[property="og:url"]').getAttribute('content'))?.replace(/\/$/, ''),
        expected,
        `${route}: OG URL`,
      );
      assert(await page.locator('meta[property="og:title"]').getAttribute('content'));
      assert.equal(
        await page.locator('meta[name="twitter:card"]').getAttribute('content'),
        'summary',
      );
      if (captures.has(route)) {
        const name =
          route === '/'
            ? 'home'
            : route
                .replace(/^\//, '')
                .replaceAll('/', '-')
                .replaceAll('?', '-')
                .replaceAll('=', '-');
        await page.screenshot({ path: `${output}/${name}-${width}.png`, fullPage: true });
        if (route === '/') await page.screenshot({ path: `${output}/home-${width}-viewport.png` });
      }
      checks++;
    }
    await page.goto(base, { waitUntil: 'networkidle' });
    if (width < 1024) {
      const menu = page.locator('button[aria-controls="mobile-navigation"]');
      await menu.click();
      assert.equal(await menu.getAttribute('aria-expanded'), 'true');
      assert.equal(
        await page
          .getByRole('navigation', { name: 'Mobile main', exact: true })
          .getByRole('link')
          .count(),
        11,
      );
      await page.screenshot({ path: `${output}/menu-${width}.png` });
      await page.keyboard.press('Escape');
      assert.equal(await menu.getAttribute('aria-expanded'), 'false');
      assert(await menu.evaluate((el) => document.activeElement === el));
      await menu.click();
      await page
        .getByRole('navigation', { name: 'Mobile main', exact: true })
        .getByRole('link', { name: 'Articles', exact: true })
        .click();
      await page.waitForURL('**/articles');
      assert.equal(
        await page.getByRole('button', { name: 'Menu', exact: true }).getAttribute('aria-expanded'),
        'false',
      );
      await page.getByRole('button', { name: 'Menu', exact: true }).click();
    }
    const form = page.locator('form[role="search"]:visible').first();
    await form.getByRole('searchbox').fill('saving & planning');
    await form.getByRole('button', { name: 'Submit search' }).click();
    await page.waitForURL('**/search?**');
    assert.equal(new URL(page.url()).searchParams.get('q'), 'saving & planning');
    await page.locator('#page-search').waitFor();
    assert.equal(await page.locator('#page-search').inputValue(), 'saving & planning');
    await page.goto(base + CALCULATORS[0]!.path);
    await page.getByLabel('Savings goal', { exact: true }).fill('1200');
    await page.getByLabel('Timeline (months)').fill('12');
    assert((await page.getByText('$100', { exact: true }).count()) > 0, 'Live calculator result');
  }
  await page.goto(base);
  const icons = await page
    .locator('link[rel="icon"],link[rel="apple-touch-icon"]')
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('href')!));
  assert(
    icons.some((u) => u.includes('favicon.ico')) &&
      icons.some((u) => u.includes('icon.png')) &&
      icons.some((u) => u.includes('apple-icon.png')),
  );
  for (const path of [
    ...icons,
    '/icon.png',
    '/icon.svg',
    '/robots.txt',
    '/sitemap.xml',
    '/rss.xml',
  ]) {
    const result = await page.evaluate(async (path) => {
      const r = await fetch(path);
      const b = await r.arrayBuffer();
      return {
        status: r.status,
        type: r.headers.get('content-type'),
        bytes: b.byteLength,
        text: new TextDecoder().decode(b),
      };
    }, path);
    assert.equal(result.status, 200, path);
    assert(result.bytes > 0);
    if (path.includes('icon')) assert(result.type?.startsWith('image/'), path);
    if (path === '/robots.txt') assert(result.text.includes(canonical + '/sitemap.xml'));
    if (path === '/sitemap.xml') {
      assert(result.text.includes(canonical));
      assert(!result.text.includes('deployment-smoke'), 'No deployment fixtures');
    }
  }
  const schemas = await page.locator('script[type="application/ld+json"]').allTextContents();
  assert(
    schemas.some(
      (s) =>
        JSON.parse(s)['@type'] === 'WebSite' && JSON.parse(s).publisher['@type'] === 'Organization',
    ),
  );
  expectedErrorResponse = true;
  for (const path of [
    '/missing-public-polish-page',
    '/article/deployment-smoke-savings',
    '/api/internal/planner',
  ]) {
    const r = await page.goto(base + path);
    assert.equal(r?.status(), 404, path);
    if (path === '/missing-public-polish-page') {
      assert(
        (await page.getByRole('heading', { name: 'This page skipped its budget' }).count()) > 0,
      );
      assert((await page.getByRole('link', { name: 'Go home', exact: true }).count()) > 0);
      await page.screenshot({ path: `${output}/custom-404.png`, fullPage: true });
    }
  }
  assert.equal(errors.length, 0, errors.join('\n'));
  const report = {
    base,
    canonical,
    resolverOverride: ip ?? null,
    viewports,
    routes,
    checks,
    icons,
    browserErrors: errors,
    screenshotDirectory: output,
  };
  await writeFile(`${output}/report.json`, JSON.stringify(report, null, 2));
  console.log(
    `PASS ${checks} public route/viewport checks; navigation/search/calculator interactions; metadata/icons/feeds/404/internal gate; no console or static-asset errors`,
  );
} finally {
  await browser.close();
}
