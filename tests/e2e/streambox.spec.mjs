import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#topbar')).toBeAttached();
  await expect(page.locator('#view')).toBeAttached();
});

test('home screen renders and has no document-level horizontal overflow', async ({ page }) => {
  await expect(page.locator('#nav')).toBeAttached();
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth
  }));
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport + 2);
});

test('Movies navigation opens the Movies route', async ({ page }) => {
  const moviesLink = page.locator(
    '#nav a[data-route="movies"]:visible, #tabbar a[data-route="movies"]:visible'
  ).first();
  await expect(moviesLink).toBeVisible();
  await moviesLink.click();
  await expect(page).toHaveURL(/#movies(?:$|[/?])/);
});

test('search control is available', async ({ page }) => {
  await expect(page.locator('#searchToggle')).toBeAttached();
  await expect(page.locator('#searchInput')).toBeAttached();
});

test('visible navigation controls can receive keyboard focus', async ({ page }) => {
  const firstLink = page.locator(
    '#nav a:visible, #tabbar a:visible'
  ).first();
  await firstLink.focus();
  await expect(firstLink).toBeFocused();
});

test('visible interactive controls meet the 44px touch-target guideline on narrow screens', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile-375', 'Mobile-specific accessibility audit');
  const undersized = await page.locator(
    '#topbar button:visible, #tabbar a:visible, #tabbar button:visible, #view button:visible'
  ).evaluateAll(nodes => nodes.flatMap(node => {
    const rect = node.getBoundingClientRect();
    return rect.width && rect.height && (rect.width < 44 || rect.height < 44)
      ? [{ label: node.getAttribute('aria-label') || node.textContent.trim().slice(0, 40), width: Math.round(rect.width), height: Math.round(rect.height) }]
      : [];
  }));
  expect(undersized, JSON.stringify(undersized)).toEqual([]);
});

test('captures layout stability and largest-contentful-paint observations', async ({ page }) => {
  await page.evaluate(() => {
    window.__sbVitals = { lcp: null, cls: 0 };
    try {
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) window.__sbVitals.lcp = entry.startTime;
      }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__sbVitals.cls += entry.value;
      }).observe({ type: 'layout-shift', buffered: true });
    } catch { /* Browser may not implement one of the observers. */ }
  });
  await page.waitForTimeout(1500);
  const vitals = await page.evaluate(() => window.__sbVitals);
  test.info().attach('web-vitals-observation.json', {
    body: JSON.stringify(vitals, null, 2),
    contentType: 'application/json'
  });
});
