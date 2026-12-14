import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base = process.env['E2E_BASE_URL'] ?? 'http://localhost:3000';
const articleSlug = process.env['E2E_ARTICLE_SLUG'] ?? 'how-to-save-5000-in-a-year';
const draftSlug = process.env['E2E_DRAFT_SLUG'] ?? '3000-savings-challenge';
const browser = await chromium.launch();
const page = await browser.newPage({ ignoreHTTPSErrors: process.env['E2E_LOCAL_TLS'] === '1' });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(e.message));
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
  '/category/saving-money',
  `/article/${articleSlug}`,
  '/calculators',
  '/calculators/savings-goal-calculator',
  '/calculators/50-30-20-budget-calculator',
  '/calculators/emergency-fund-calculator',
  '/calculators/weekly-savings-calculator',
  '/search?q=savings',
  '/about',
  '/contact',
  '/privacy',
  '/terms',
  '/disclaimer',
];
try {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of routes) {
      const response = await page.goto(base + route, { waitUntil: 'networkidle' });
      assert.equal(response?.status(), 200, route);
      assert((await page.locator('h1').count()) > 0, `${route} missing heading`);
      assert(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
        `${route} horizontal overflow at ${width}`,
      );
    }
  }
  assert.equal(errors.length, 0, errors.join('\n'));
  const missing = await page.goto(base + '/missing-audit-page');
  assert.equal(missing?.status(), 404);
  const sitemap = await (await fetch(base + '/sitemap.xml')).text();
  assert(sitemap.includes(`/article/${articleSlug}`));
  assert(!sitemap.includes(`/article/${draftSlug}`));
  const rss = await (await fetch(base + '/rss.xml')).text();
  assert(!rss.includes(`/article/${draftSlug}`));
  const bad = await fetch(base + '/api/internal/planner', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{"action":"plan-pins"}',
  });
  assert([401, 404].includes(bad.status), 'Internal planner must reject public requests');
  await page.goto(base + `/article/${articleSlug}`);
  const schemas = await page.locator('script[type="application/ld+json"]').allTextContents();
  assert(schemas.some((s) => JSON.parse(s)['@type'] === 'Article'));
  assert(schemas.some((s) => JSON.parse(s)['@type'] === 'BreadcrumbList'));
  const canonicalOrigin = process.env['E2E_CANONICAL_ORIGIN'] ?? 'https://budgettrellis.com';
  for (const route of [`/article/${articleSlug}`, '/']) {
    await page.goto(base + route);
    const expected = (canonicalOrigin + route).replace(/\/$/, '');
    assert.equal(
      (await page.locator('link[rel="canonical"]').getAttribute('href'))?.replace(/\/$/, ''),
      expected,
    );
    assert.equal(
      (await page.locator('meta[property="og:url"]').getAttribute('content'))?.replace(/\/$/, ''),
      expected,
    );
    assert((await page.locator('meta[name="twitter:card"]').count()) > 0);
  }
  const homeSchemas = await page.locator('script[type="application/ld+json"]').allTextContents();
  assert(
    homeSchemas.some((s) => {
      const x = JSON.parse(s);
      return (
        x['@type'] === 'WebSite' &&
        x.publisher?.['@type'] === 'Organization' &&
        x.url === canonicalOrigin
      );
    }),
  );
  const robots = await (await fetch(base + '/robots.txt')).text();
  assert(robots.includes(canonicalOrigin + '/sitemap.xml'));
  await page.screenshot({ path: '/tmp/budgettrellis-audit/public-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + '/');
  await page.screenshot({ path: '/tmp/budgettrellis-audit/public-mobile.png', fullPage: true });
  console.log(
    'PASS 30 public route/viewport checks, no hydration errors or horizontal overflow; 404, SEO draft exclusion, JSON-LD, bad bearer auth',
  );
} finally {
  await browser.close();
}
