/**
 * 英語表示でのお知らせの英訳
 */
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

test.use({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Tokyo', locale: 'ja-JP' });

const FEED = fs.readFileSync(path.join(__dirname, '../functions/tests/fixtures/alert.pb'));
const SOURCE = {
  header: '佐賀空港発のバスをご利用のお客様へ',
  description: '予定時刻を過ぎても「位置情報が表示されない」場合は、バスの発車状況を確認できていない状態です。\r\n航空機に接続する佐賀空港発のバスは、到着便の状況により定刻より遅れて発車する場合があります。\r\n（接続する航空機の到着後、到着客がロビーに出られた時点で発車します。）'
};

test('英語に切り替えるとお知らせの訳が出て、原文も開ける', async ({ page }) => {
  let requests = 0;
  await page.clock.setSystemTime(new Date('2026-12-30T10:00:00+09:00')); // 見本のお知らせが有効な日
  await page.route('**/api/{vehicle,route}', route => route.fulfill({ body: '' }));
  await page.route('**/api/alert', route => route.fulfill({ contentType: 'application/x-protobuf', body: FEED }));
  await page.route('**/api/alert-translations', route => {
    requests += 1;
    return route.fulfill({ json: { translations: [{ source: SOURCE, translation: { header: 'Buses from Saga Airport', description: 'Buses may leave late.' } }] } });
  });

  await page.goto('http://localhost:8788/#/live');
  await expect(page.locator('.alert-card')).toHaveCount(3, { timeout: 30000 });
  expect(requests).toBe(0);

  await page.evaluate(() => window.uiController.translationManager.setLanguage('en'));
  await expect(page.locator('.alert-title')).toHaveText('Information');
  const card = page.locator('.alert-card', { hasText: 'Buses from Saga Airport' });
  await card.locator('.alert-title-container').click();
  await expect(card.getByText('Buses may leave late.')).toBeVisible();
  await card.getByText('Machine translation').click();
  await expect(card.getByText('到着便の状況により')).toBeVisible();
  await expect(page.locator('.alert-card', { hasText: '年末年始期間中' }).locator('.alert-original')).toHaveCount(0); // 訳がなければ原文
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: true });
});
