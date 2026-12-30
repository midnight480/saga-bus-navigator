import { test, expect } from '@playwright/test';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

const openAs = async (browser, userAgent, locale = 'ja-JP') => {
  const context = await browser.newContext({ userAgent, locale, viewport: { width: 375, height: 667 } });
  const page = await context.newPage();
  await page.goto('/');
  return page;
};

test('Androidで案内を出し、チェックを付けて閉じると次から出さない', async ({ browser }) => {
  const page = await openAs(browser, ANDROID);
  const guide = page.getByRole('dialog', { name: 'ホーム画面に追加できます' });
  await expect(guide).toBeVisible({ timeout: 30000 });
  await expect(guide).toBeInViewport({ ratio: 1 });
  await guide.getByRole('button', { name: '閉じる' }).click();
  await expect(guide).toBeHidden();

  await page.reload();
  await expect(guide).toBeVisible({ timeout: 30000 });
  await guide.getByLabel('このメッセージは以降表示しない').check();
  await guide.getByRole('button', { name: '閉じる' }).click();

  await page.reload();
  await expect(page.locator('#loading-screen')).toBeHidden({ timeout: 30000 });
  await expect(guide).toBeHidden();
  await page.context().close();
});

test('iPhoneのSafariでは、警告を閉じたあとに案内を出す', async ({ browser }) => {
  const page = await openAs(browser, IPHONE);
  const guide = page.locator('.pwa-guide');
  await expect(page.locator('.safari-warning-overlay')).toBeVisible();
  await expect(page.locator('#loading-screen')).toBeHidden({ timeout: 30000 });
  await expect(guide).toBeHidden();
  await page.locator('.safari-warning-ok-button').click();
  await expect(guide).toContainText('共有ボタン');
  await guide.getByRole('button', { name: 'くわしい手順を見る' }).click();
  await expect(guide).toBeHidden();
  await expect(page.locator('#install-help h3')).toBeInViewport();
  await page.context().close();
});
