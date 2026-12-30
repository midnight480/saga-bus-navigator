const { test, expect } = require('@playwright/test');

test.describe('アプリ初期化処理', () => {
  test('初期状態でUIが無効化されている', async ({ page }) => {
    // 読み込みが終わらない状態にする
    await page.route('**/data/**', () => {});

    // ページを開く
    await page.goto('http://localhost:8788/');

    // 初期状態でローディングが表示されている
    const loading = page.locator('#loading-screen');
    await expect(loading).toBeVisible();

    // 初期状態で入力フィールドが無効化されている
    const departureInput = page.locator('#departure-stop');
    const arrivalInput = page.locator('#arrival-stop');
    const searchButton = page.locator('#search-button');

    await expect(departureInput).toBeDisabled();
    await expect(arrivalInput).toBeDisabled();
    await expect(searchButton).toBeDisabled();

    // 時刻オプションのラジオボタンが無効化されている
    const timeOptions = page.locator('input[name="time-option"]');
    const count = await timeOptions.count();
    for (let i = 0; i < count; i++) {
      await expect(timeOptions.nth(i)).toBeDisabled();
    }
  });

  test('データ読み込み完了後にUIが有効化される', async ({ page }) => {
    // ページを開く
    await page.goto('http://localhost:8788/');

    // データ読み込み完了を待つ（最大5秒）
    await page.waitForFunction(() => {
      const departureInput = document.getElementById('departure-stop');
      return departureInput && !departureInput.disabled;
    }, { timeout: 5000 });

    // ローディングが非表示になっている
    const loading = page.locator('#loading-screen');
    await expect(loading).toBeHidden();

    // 入力フィールドが有効化されている
    const departureInput = page.locator('#departure-stop');
    const arrivalInput = page.locator('#arrival-stop');

    await expect(departureInput).toBeEnabled();
    await expect(arrivalInput).toBeEnabled();

    // 時刻オプションのラジオボタンが有効化されている
    const timeOptions = page.locator('input[name="time-option"]');
    const count = await timeOptions.count();
    for (let i = 0; i < count; i++) {
      await expect(timeOptions.nth(i)).toBeEnabled();
    }
  });

  test('データ読み込みが3秒以内に完了する', async ({ page }) => {
    const startTime = Date.now();

    // ページを開く
    await page.goto('http://localhost:8788/');

    // データ読み込み完了を待つ
    await page.waitForFunction(() => {
      const departureInput = document.getElementById('departure-stop');
      return departureInput && !departureInput.disabled;
    }, { timeout: 5000 });

    const loadTime = Date.now() - startTime;
    console.log(`データ読み込み時間: ${loadTime}ms`);

    // 3秒以内に完了していることを確認
    expect(loadTime).toBeLessThan(3000);
  });

  test('コンソールログに初期化メッセージが出力される', async ({ page }) => {
    const consoleMessages = [];

    // コンソールメッセージをキャプチャ
    page.on('console', msg => {
      consoleMessages.push(msg.text());
    });

    // ページを開く
    await page.goto('http://localhost:8788/');

    // データ読み込み完了を待つ
    await page.waitForFunction(() => {
      const departureInput = document.getElementById('departure-stop');
      return departureInput && !departureInput.disabled;
    }, { timeout: 5000 });

    // 期待されるログメッセージが出力されているか確認
    for (const message of ['SearchControllerの初期化が完了しました', 'UIの初期化が完了しました']) {
      await expect.poll(() => consoleMessages.some(text => text.includes(message))).toBe(true);
    }
  });
});

test.describe('データ読み込みエラー処理', () => {
  test('失敗時はメッセージと再試行ボタンを出し、再試行で読み込み直せる', async ({ page }) => {
    // 時刻表データ（事前処理済みのJSONとZIP）を届かなくする
    await page.route('**/data/**', route => route.abort());
    await page.goto('http://localhost:8788/');

    const loading = page.locator('#loading-screen');
    const retry = loading.getByRole('button', { name: '再試行' });
    await expect(loading.locator('.error-message')).toContainText('データの読み込みに失敗しました', { timeout: 20000 });
    await expect(retry).toBeVisible();
    await expect(page.locator('#departure-stop')).toBeDisabled();

    // 通信が戻ってから再試行する
    await page.unroute('**/data/**');
    await retry.click();
    await expect(loading).toBeHidden({ timeout: 20000 });
    await expect(page.locator('#departure-stop')).toBeEnabled();
  });
});
