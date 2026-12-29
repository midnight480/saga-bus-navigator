/**
 * 英語表示での路線名・事業者名・行き先
 */
const { test, expect } = require('@playwright/test');

test.use({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Tokyo', locale: 'ja-JP' });

const JAPANESE = /[぀-ヿ㐀-鿿]/;

test('路線の一覧と停留所の一覧に日本語が残らない', async ({ page }) => {
  await page.route('**/api/{vehicle,route,alert}', route => route.fulfill({ body: '' }));
  await page.goto('http://localhost:8788/#/routes');
  const rows = page.locator('.route-row-main:visible');
  await expect(rows.first()).toBeVisible({ timeout: 30000 });
  const japanese = await rows.allInnerTexts();
  expect(japanese.join('\n')).toContain('佐賀市交通局');

  await page.locator('.language-dropdown-button').click();
  await page.locator('.language-dropdown-menu').getByText('English').click();
  await expect(rows.first()).toContainText('Saga City Transportation Bureau');
  const english = await rows.allInnerTexts();
  expect(english).toHaveLength(japanese.length);
  expect(english.filter(text => JAPANESE.test(text))).toEqual([]);

  await rows.filter({ hasText: 'SAGA Sunrise Park Line' }).click();
  await page.getByRole('button', { name: 'Stop list' }).click();
  const patterns = page.locator('main[data-view="stops"] select option');
  await expect(patterns.first()).toBeAttached();
  const labels = await patterns.allTextContents();
  expect(labels.filter(text => JAPANESE.test(text))).toEqual([]);
});
