/**
 * お気に入りのバックアップ（作成 → データを消す → 復元用リンクで戻す → 削除）
 */
const { test, expect } = require('@playwright/test');

test.use({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Tokyo', locale: 'ja-JP' });

const KEY = 'abcdefghijklmnopqrstuv';

/** /api/favorites の代わり */
async function fakeServer(context) {
  const state = { saved: null };
  await context.route('**/api/favorites', route => {
    const request = route.request();
    const reply = (status, json) => route.fulfill({ status, json });
    if (request.method() === 'POST') {
      state.saved = { favorites: request.postDataJSON().favorites, version: 1 };
      return reply(201, { key: KEY, version: 1 });
    }
    if (request.headers().authorization !== `Bearer ${KEY}` || !state.saved) return reply(404, { code: 'BACKUP_NOT_FOUND' });
    if (request.method() === 'GET') return reply(200, state.saved);
    if (request.method() === 'DELETE') {
      state.saved = null;
      return reply(200, { deleted: true });
    }
    state.saved = { favorites: request.postDataJSON().favorites, version: state.saved.version + 1 };
    return reply(200, { version: state.saved.version });
  });
  return state;
}

const open = async (page, hash) => {
  await page.goto('about:blank');
  await page.goto(`http://localhost:8788/${hash}`);
  await page.waitForFunction(() => window.favoritesBackupView, null, { timeout: 30000 });
};

test('データを消しても、復元用リンクでお気に入りを戻せる', async ({ page, context }) => {
  const server = await fakeServer(context);
  await open(page, '#/favorites');
  const addRoute = name => page.evaluate(routeName => window.favorites.toggleRoute(
    window.favoritesView.dataLoader.routes.find(route => route.route_long_name === routeName).route_id), name);
  await addRoute('西与賀線');
  expect(server.saved).toBeNull(); // 希望するまで送らない

  await page.getByRole('button', { name: 'バックアップする' }).click();
  await expect(page.locator('#favorite-backup')).toContainText('バックアップしました');
  const link = await page.getByLabel('復元用リンク').inputValue();
  expect(link).toBe(`http://localhost:8788/#/favorites?restore=${KEY}`);
  await addRoute('ゆめタウン線');
  await expect.poll(() => server.saved.favorites.routes.length).toBe(2);

  await page.evaluate(() => localStorage.clear());
  await open(page, new URL(link).hash);
  await expect(page.locator('#favorite-routes article')).toHaveCount(0); // 確認するまで戻さない
  expect(page.url()).not.toContain(KEY);
  await page.locator('#favorite-restore').getByRole('button', { name: 'お気に入りを戻す' }).click();
  await expect(page.locator('#favorite-routes article')).toHaveCount(2);
  await expect(page.locator('#favorite-backup')).toContainText('お気に入りを戻しました');

  await page.getByRole('button', { name: 'バックアップをやめる' }).click();
  await page.getByRole('button', { name: '削除する' }).click();
  await expect(page.locator('#favorite-backup')).toContainText('バックアップを削除しました');
  expect(server.saved).toBeNull();
  await expect(page.locator('#favorite-routes article')).toHaveCount(2);
});

test('リンクを貼り付けて戻せる。読み取れないリンクや、ないバックアップは理由を伝える', async ({ page, context }) => {
  const server = await fakeServer(context);
  await open(page, '#/favorites');
  const panel = page.locator('#favorite-backup');
  const paste = async text => {
    await panel.getByText('復元用リンクを持っている方').click();
    await panel.getByLabel('復元用リンク').fill(text);
    await panel.getByRole('button', { name: 'お気に入りを戻す' }).click();
  };
  await paste('https://example.com/');
  await expect(panel).toContainText('正しく読み取れませんでした');
  await paste(`https://example.com/#/favorites?restore=${KEY}`);
  await expect(panel).toContainText('見つかりません');
  server.saved = { favorites: { routes: [], trips: [{ from: '佐賀駅バスセンター', to: '県庁前' }] }, version: 3 };
  await paste(`https://example.com/#/favorites?restore=${KEY}`);
  await expect(page.locator('#favorite-trips article')).toHaveCount(1);
  await expect(panel).toContainText('お気に入りを戻しました');
});
