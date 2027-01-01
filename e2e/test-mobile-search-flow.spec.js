/**
 * スマートフォンの検索の流れ（停留所えらび → 検索結果 → 戻る）
 */
const { test, expect } = require('@playwright/test');

test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  await page.goto('http://localhost:8788');
  await expect(page.locator('#departure-stop')).toBeEnabled({ timeout: 30000 });
  await page.waitForFunction(() => window.searchView && window.searchView.stopGroups.hasReadings(), null, { timeout: 30000 });
});

test('一覧とひらがなで停留所を選び、結果画面から条件に戻れる', async ({ page }) => {
  await page.locator('#departure-stop').click();
  const picker = page.getByRole('dialog', { name: 'のる停留所をえらぶ' });
  await expect(picker).toBeVisible();
  await picker.getByRole('button', { name: '「さ」へ移動' }).click();
  await picker.getByRole('button', { name: /佐賀駅バスセンター$/ }).click();
  await expect(picker).toBeHidden();
  await expect(page.locator('#departure-stop')).toHaveValue('佐賀駅バスセンター');

  await page.locator('#arrival-stop').click();
  await page.locator('#arrival-stop').fill('さがけんちょうまえ');
  await page.locator('#arrival-suggestions .suggestion-item').first().click();
  await expect(page.locator('#arrival-stop')).toHaveValue('佐賀県庁前');

  await page.locator('#search-conditions summary').click();
  await page.locator('input[value="first-bus"]').check();
  await page.locator('#conditions-done').click();
  await page.locator('#search-button').click();
  await expect(page.locator('.result-item').first()).toBeVisible();
  await expect(page.locator('#search-button')).toBeHidden();
  await expect(page.locator('#results-trip')).toContainText('佐賀県庁前');

  await page.goBack();
  await expect(page.locator('#search-button')).toBeVisible();
  // 使った停留所は「最近えらんだ停留所」に出る
  await page.locator('#departure-stop').click();
  await expect(picker.getByRole('heading', { name: '最近えらんだ停留所' })).toBeVisible();
});

test('選ばずに閉じると元の停留所に戻る', async ({ page }) => {
  await page.locator('#departure-stop').click();
  await page.getByRole('button', { name: /佐賀駅バスセンター$/ }).click();
  await page.locator('#departure-stop').click();
  await page.locator('#departure-stop').fill('存在しない');
  await page.getByRole('button', { name: '閉じる' }).click();
  await expect(page.locator('#departure-stop')).toHaveValue('佐賀駅バスセンター');
});

test('地図から選ぶ画面で現在地へ移動できる', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 33.2494, longitude: 130.2988 });
  await page.locator('#departure-stop').click();
  await page.locator('#map-select-departure').click();
  await page.locator('#map-container').getByRole('button', { name: '現在地', exact: true }).click();
  await expect(page.locator('.current-location-marker')).toBeInViewport();
  await expect(page.locator('#map-select-title')).toHaveText('のる停留所をえらぶ');
});

test('同じ停留所を選ぶとエラーを表示し、選び直すと消える', async ({ page }) => {
  const choose = async (field, stop) => {
    await page.locator(field).click();
    await page.getByRole('button', { name: new RegExp(`${stop}$`) }).first().click();
  };
  const error = page.locator('#error-message');
  await expect(error).toBeHidden();

  await choose('#departure-stop', '佐賀駅バスセンター');
  await choose('#arrival-stop', '佐賀駅バスセンター');
  await expect(error).toHaveText('乗車バス停と降車バス停は異なる停留所を選択してください');
  await expect(error).toBeInViewport();
  await expect(page.locator('#search-button')).toBeDisabled();

  await page.locator('#arrival-stop').click();
  await page.locator('#arrival-stop').fill('さがけんちょうまえ');
  await page.locator('#arrival-suggestions .suggestion-item').first().click();
  await expect(error).toBeHidden();
  await expect(page.locator('#search-button')).toBeEnabled();

  // 地図から選んだ場合も表示する
  await page.evaluate(() => window.uiController.handleMapStopSelection('arrival', '佐賀駅バスセンター'));
  await expect(error).toBeVisible();
});

test('運行情報を取得できない知らせは、表示中のエラーを上書きしない', async ({ page }) => {
  const error = page.locator('#error-message');
  const fail = count => page.evaluate(n => window.realtimeDataLoader.fireEvent('fetchError', {
    dataType: 'vehicle', error: new Error('test'), consecutiveErrorCount: n
  }), count);
  await page.evaluate(() => window.uiController.clearError());

  await fail(2);
  await expect(error).toBeHidden();
  await fail(1);
  await expect(error).toHaveText('リアルタイム情報が一時的に利用できません');
  await expect(error).toBeHidden({ timeout: 8000 });

  await page.evaluate(() => window.uiController.displayError('error.same_stops', true));
  await fail(1);
  await expect(error).toHaveText('乗車バス停と降車バス停は異なる停留所を選択してください');
});
