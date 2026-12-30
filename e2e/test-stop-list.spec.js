/**
 * 停留所の一覧（お気に入り → 停留所の一覧 → 乗る・降りる停留所を選んで検索）
 */
const { test, expect } = require('@playwright/test');

test.use({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Tokyo', locale: 'ja-JP' });

test('翻訳データが遅れて届いても、バスの位置の受信は翻訳を待って始める', async ({ page }) => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route('**/js/translations/*.json', async route => { await held; await route.continue(); });
  let requested = false;
  await page.route('**/api/vehicle*', route => { requested = true; return route.abort(); });
  await page.goto('http://localhost:8788/#/live');
  await page.waitForFunction(() => window.realtimeVehicleController, null, { timeout: 30000 });
  await page.waitForTimeout(500);
  expect(requested).toBe(false);
  release();
  await expect.poll(() => requested).toBe(true);
});

test('翻訳データを待っている間も、便の停留所を表示できる', async ({ page }) => {
  await page.route('**/js/translations/*.json', () => {}); // 応答を返さない
  await page.goto('http://localhost:8788/#/live');
  await page.waitForFunction(() => window.realtimeVehicleController, null, { timeout: 30000 });
  await page.evaluate(() => window.appShell.navigate('live', { trip: window.stopListView.dataLoader.trips[0].trip_id }));
  await expect(page.locator('.trip-stops li').first()).toBeVisible();
});

test('バスの位置を見ながら停留所を選んで検索できる', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-13T10:20:00+09:00')); // 水曜日
  await page.goto('http://localhost:8788/#/favorites');
  await page.waitForFunction(() => window.stopListView, null, { timeout: 30000 });

  // 10時20分に走っている便を1つ選び、3つ目の停留所を出たところにする
  const names = await page.evaluate(() => {
    const route = window.stopListView.dataLoader.routes.find(item => item.route_long_name === '西与賀線');
    window.favorites.toggleRoute(route.route_id);
    const pattern = window.stopListView.patternsOf(route.route_id)
      .find(item => window.stopListView.todayTrips(item).some(trip => trip.minutes[0] < 620 && trip.minutes.at(-1) > 620));
    const running = window.stopListView.todayTrips(pattern).find(trip => trip.minutes[0] < 620 && trip.minutes.at(-1) > 620);
    const trip = window.liveView.tripById.get(running.id);
    const rows = window.liveView.stopTimesOf(running.id);
    window.liveView.controller = { getStopTimesForTrip: () => rows, calculateDelay: () => 4, lastArrivedSequence: () => 0 };
    window.liveView.vehicles = [{
      trip,
      route,
      position: { tripId: running.id, currentStopSequence: Number(rows[3].stop_sequence), currentStatus: 'IN_TRANSIT_TO', latitude: 33.26, longitude: 130.3 },
      status: { state: 'delayed', message: '予定より4分遅れ' }
    }];
    window.liveView.updatedAt = new Date();
    window.favoritesView.render();
    return pattern.stopIds.map(id => window.stopListView.nameOf(id));
  });

  await page.getByRole('button', { name: '停留所の一覧' }).click();
  await expect(page.locator('.app-nav a[aria-current]')).toHaveText('バス位置');
  const rows = page.locator('.stop-board > li');
  await expect(rows).toHaveCount(names.length + 1);
  await page.locator('.stop-board-jumps').getByRole('button').click();
  await expect(page.locator('.stop-board-bus')).toBeInViewport();
  // バスは3つ目と4つ目の停留所の間に出る
  await expect(rows.nth(3)).toContainText(`${names[3]}へ走行中`);
  await expect(rows.nth(3)).toContainText('4分遅れ');
  await expect(rows.nth(4)).toContainText(/まもなく到着|あと\d+分/);

  await rows.nth(4).getByRole('button').first().click();
  await rows.nth(4).getByRole('button', { name: 'ここから乗る' }).click();
  await expect(page.locator('.stop-board-bar')).toContainText(names[3]);
  await rows.nth(8).getByRole('button').first().click();
  await rows.nth(8).getByRole('button', { name: 'ここで降りる' }).click();
  await expect(page.locator('#results-trip')).toContainText(names[7]);
  await expect(page.locator('.result-item').first()).toBeVisible();
});
