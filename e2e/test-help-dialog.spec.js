/**
 * ヘルプから開く画面（使い方・API・MCP・更新履歴・お問い合わせ）
 */
const { test, expect } = require('@playwright/test');

test.use({ viewport: { width: 390, height: 844 }, locale: 'ja-JP' });

test('アドレスバーで表示範囲が狭くても、閉じるボタンとタブが隠れない', async ({ page }) => {
  // スマートフォンのブラウザでは、100vhが実際に見える高さより大きい。
  // 見える高さだけを730pxに縮めて、その状態を再現する
  await page.goto('http://localhost:8788/#/help');
  await page.waitForFunction(() => window.appShell && window.appShell.ready, null, { timeout: 30000 });
  await page.addStyleTag({ content: '.footer-modal { height: 730px !important; } .footer-modal-content { animation: none !important; }' });

  for (const id of ['usage', 'api', 'mcp', 'updates', 'contact']) {
    await page.locator(`.help-links a[href="#${id}"]`).click();
    const box = await page.locator(`#${id}-modal .footer-modal-content`).boundingBox();
    expect(box.y, `${id}の上端`).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, `${id}の下端`).toBeLessThanOrEqual(730);
    await page.locator(`#${id}-modal .footer-modal-close`).click();
    await expect(page.locator(`#${id}-modal`)).toBeHidden();
  }
});

test('更新履歴を新しい順に表示し、言語の切り替えに合わせて英語にする', async ({ page }) => {
  await page.goto('http://localhost:8788/#/help');
  await page.waitForFunction(() => window.appShell && window.appShell.ready, null, { timeout: 30000 });
  await page.locator('.help-links a[href="#updates"]').click();

  const modal = page.locator('#updates-modal');
  await expect(modal.getByRole('heading', { level: 2 })).toHaveText('更新履歴');
  const dates = await modal.locator('time').evaluateAll(times => times.map(time => time.dateTime));
  expect(dates.length).toBeGreaterThan(0);
  expect(dates).toEqual([...new Set(dates)].sort().reverse());
  const history = await page.evaluate(() => window.UPDATE_HISTORY.flatMap(({ items }) => items));
  await expect(modal.locator('li')).toHaveText(history.map(({ ja }) => ja));

  // 最後まで読める
  await modal.locator('li').last().scrollIntoViewIfNeeded();
  await expect(modal.locator('li').last()).toBeInViewport({ ratio: 1 });
  await expect(modal.locator('.footer-modal-close')).toBeInViewport({ ratio: 1 });

  await page.evaluate(() => window.uiController.translationManager.setLanguage('en'));
  await expect(modal.getByRole('heading', { level: 2 })).toHaveText("What's New");
  await expect(modal.locator('li')).toHaveText(history.map(({ en }) => en));
  await expect(modal.locator('time').first()).toHaveText(/^[A-Z][a-z]+ \d+, \d{4}$/);
});
