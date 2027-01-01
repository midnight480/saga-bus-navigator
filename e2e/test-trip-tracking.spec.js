/**
 * バス位置画面の「追跡」：通過済みの停留所とバスの現在地の表示
 */
const fs = require('fs');
const path = require('path');
const protobuf = require('protobufjs');
const { test, expect } = require('@playwright/test');

const TRIP = '1_平日_15時40分_系統51112'; // ゆめタウン佐賀 → 佐賀駅バスセンター（15:40〜15:55）
const FeedMessage = protobuf.parse(fs.readFileSync(path.join(__dirname, '../js/gtfs-realtime.proto'), 'utf8'), { keepCase: false })
  .root.lookupType('transit_realtime.FeedMessage');

test.use({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Tokyo', locale: 'ja-JP' });

const feed = entity => Buffer.from(FeedMessage.encode(FeedMessage.fromObject({
  header: { gtfsRealtimeVersion: '2.0' }, entity
})).finish());

/** 指定した時刻に、指定した車両が配信されている状態で追跡画面を開く */
async function track(page, time, vehicle, arrivals = []) {
  await page.clock.setFixedTime(new Date(`2026-12-08T${time}:00+09:00`));
  await page.route('**/api/*', route => route.fulfill({
    contentType: 'application/x-protobuf',
    body: feed([
      vehicle && route.request().url().endsWith('/vehicle') && { id: 'v1', vehicle: { trip: { tripId: TRIP }, ...vehicle } },
      arrivals.length > 0 && route.request().url().endsWith('/route') && {
        id: 't1',
        tripUpdate: {
          trip: { tripId: TRIP },
          stopTimeUpdate: arrivals.map(([stopSequence, at]) => ({
            stopSequence, arrival: { time: new Date(`2026-12-08T${at}+09:00`).getTime() / 1000 }
          }))
        }
      }
    ].filter(Boolean))
  }));
  const query = new URLSearchParams({ trip: TRIP, from: 'ゆめタウン佐賀', to: '佐賀駅バスセンター 1番のりば' });
  await page.goto(`http://localhost:8788/#/live?${query}`);
  await expect(page.locator('.trip-stops li')).toHaveCount(8, { timeout: 30000 });
}

test('走行中は通過済みの停留所を灰色にし、次の停留所との間にバスを表示する', async ({ page }) => {
  await track(page, '15:44', { position: { latitude: 33.255, longitude: 130.29 }, currentStopSequence: 4, currentStatus: 'IN_TRANSIT_TO' });
  await expect(page.locator('.trip-stops .is-passed')).toHaveCount(3);
  await expect(page.locator('.trip-stops li').nth(3).getByRole('img', { name: 'バスの現在地' })).toBeVisible();
  await expect(page.locator('.trip-bus')).toHaveCount(1);
  await expect(page.locator('.trip-bus.is-estimated')).toHaveCount(0);
});

test('停車中は停留所の上にバスを表示する', async ({ page }) => {
  await track(page, '15:44', { position: { latitude: 33.255, longitude: 130.29 }, currentStopSequence: 4, currentStatus: 'STOPPED_AT' });
  await expect(page.locator('.trip-stops li').nth(3).locator('.trip-bus.is-at-stop')).toBeVisible();
  await expect(page.locator('.trip-stops .is-passed')).toHaveCount(4);
});

test('停車順が配信されない場合は、緯度・経度から判断する', async ({ page }) => {
  await track(page, '15:40', null);
  const [latitude, longitude] = await page.evaluate(trip => {
    const [a, b] = window.liveView.stopTimesOf(trip).slice(4, 6).map(row => window.liveView.stopById.get(row.stop_id));
    return [(Number(a.stop_lat) + Number(b.stop_lat)) / 2, (Number(a.stop_lon) + Number(b.stop_lon)) / 2];
  }, TRIP);
  await page.unrouteAll();
  await page.goto('about:blank');
  await track(page, '15:44', { position: { latitude, longitude } });
  await expect(page.locator('.trip-stops .is-passed')).toHaveCount(5);
  await expect(page.locator('.trip-bus.is-estimated')).toHaveCount(0);
});

test('終点の予定時刻を過ぎても、遅れて走行中のバスは追跡を続ける', async ({ page }) => {
  await track(page, '16:00', { position: { latitude: 33.255, longitude: 130.29 }, currentStopSequence: 7, currentStatus: 'IN_TRANSIT_TO' });
  await expect(page.locator('#live-trip .result-status')).toContainText('遅れ');
  await expect(page.locator('.trip-stops .is-passed')).toHaveCount(6);
});

test('到着の記録から、通過済みの停留所と遅れを判断する', async ({ page }) => {
  await track(page, '15:47', { position: { latitude: 33.255, longitude: 130.29 }, currentStopSequence: 4, currentStatus: 'IN_TRANSIT_TO' },
    [[1, '15:41:19'], [4, '15:46:38'], [3, '15:43:29']]);
  await expect(page.locator('.trip-stops .is-passed')).toHaveCount(4);
  await expect(page.locator('#live-trip .result-status')).toContainText('5分遅れ');
});

test('位置情報がない間は時刻表から推定し、推定であることを示す', async ({ page }) => {
  await track(page, '15:44', null);
  await expect(page.locator('#live-trip .result-status')).toContainText('時刻表をもとに');
  await expect(page.locator('.trip-stops .is-passed')).toHaveCount(6);
  await expect(page.locator('.trip-stops li').nth(6).locator('.trip-bus.is-estimated')).toBeVisible();
});

test('運行を終えた便は、配信が残っていても運行終了と表示する', async ({ page }) => {
  // 終点の1つ手前の記録が、2時間遅れの到着として残っている
  await track(page, '18:10', { position: { latitude: 33.255, longitude: 130.29 }, currentStopSequence: 8, currentStatus: 'IN_TRANSIT_TO' },
    [[7, '17:53:00']]);
  await expect(page.locator('#live-trip .result-status')).toHaveText('運行終了しました');
  await expect(page.locator('.trip-stops .is-passed')).toHaveCount(8);
  await expect(page.locator('.trip-bus')).toHaveCount(0);
});

test('位置情報がなくても、終点の予定から1時間を過ぎたら運行終了と表示する', async ({ page }) => {
  await track(page, '17:00', null);
  await expect(page.locator('#live-trip .result-status')).toHaveText('運行終了しました');
  await expect(page.locator('.trip-bus')).toHaveCount(0);
});

test('発車前で位置情報もない場合は、通過済みにしない', async ({ page }) => {
  await track(page, '15:30', null);
  await expect(page.locator('#live-trip .result-status')).toHaveText('このバスの位置情報はまだありません');
  await expect(page.locator('.trip-stops .is-passed, .trip-bus')).toHaveCount(0);
});
