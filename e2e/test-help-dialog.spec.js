/**
 * ヘルプから開く画面（使い方・API・MCP・お問い合わせ）の高さ
 */
const { test, expect } = require('@playwright/test');

test.use({ viewport: { width: 390, height: 844 }, locale: 'ja-JP' });

test('アドレスバーで表示範囲が狭くても、閉じるボタンとタブが隠れない', async ({ page }) => {
  // スマートフォンのブラウザでは、100vhが実際に見える高さより大きい。
  // 見える高さだけを730pxに縮めて、その状態を再現する
  await page.goto('http://localhost:8788/#/help');
  await page.waitForFunction(() => window.appShell && window.appShell.ready, null, { timeout: 30000 });
  await page.addStyleTag({ content: '.footer-modal { height: 730px !important; } .footer-modal-content { animation: none !important; }' });

  for (const id of ['usage', 'api', 'mcp', 'contact']) {
    await page.locator(`.help-links a[href="#${id}"]`).click();
    const box = await page.locator(`#${id}-modal .footer-modal-content`).boundingBox();
    expect(box.y, `${id}の上端`).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, `${id}の下端`).toBeLessThanOrEqual(730);
    await page.locator(`#${id}-modal .footer-modal-close`).click();
    await expect(page.locator(`#${id}-modal`)).toBeHidden();
  }
});
