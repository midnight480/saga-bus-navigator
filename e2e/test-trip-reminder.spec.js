/**
 * 追跡画面の「乗車10分前に通知する」「降車の1つ前で通知する」
 */
const { test, expect } = require('@playwright/test');

const TRIP = '1_平日_15時40分_系統51112'; // ゆめタウン佐賀 → 佐賀駅バスセンター（15:40〜15:55）
const QUERY = new URLSearchParams({ trip: TRIP, from: 'ゆめタウン佐賀', to: '佐賀駅バスセンター 1番のりば' });

test.use({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Tokyo', locale: 'ja-JP' });

/** 通知サービスには接続せず、購読と許可の結果だけを置き換えて開く */
async function open(page, time, { permission = 'granted', supported = true, date = '2026-12-08', to } = {}) {
  const requests = [];
  await page.clock.setFixedTime(new Date(`${date}T${time}:00+09:00`));
  await page.route('**/api/*', route => {
    const request = route.request();
    if (!request.url().endsWith('/push')) return route.fulfill({ body: '' });
    requests.push([request.method(), request.postDataJSON()]);
    return route.fulfill({ json: { publicKey: 'KEY' } });
  });
  await page.addInitScript(({ permission, supported }) => {
    const subscription = { endpoint: 'https://fcm.googleapis.com/a', toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/a' }) };
    const registration = { pushManager: { subscribe: async () => subscription, getSubscription: async () => subscription } };
    Object.defineProperty(navigator, 'serviceWorker', {
      value: { register: async () => registration, ready: Promise.resolve(registration), getRegistration: async () => registration }
    });
    window.Notification = { permission: 'default', requestPermission: async () => (window.Notification.permission = permission) };
    if (!supported) delete window.PushManager;
  }, { permission, supported });
  await page.goto(`http://localhost:8788/#/live?${to ? new URLSearchParams({ trip: TRIP, from: 'ゆめタウン佐賀', to }) : QUERY}`);
  await expect(page.locator('.trip-stops li')).toHaveCount(8, { timeout: 30000 });
  return requests;
}
const checkbox = page => page.getByRole('checkbox', { name: '乗車10分前に通知する' });
const note = page => page.locator('#trip-reminder-board');
const alight = page => page.getByRole('checkbox', { name: '降車の1つ前で通知する' });
const alightNote = page => page.locator('#trip-reminder-alight');
const problem = page => page.locator('#trip-reminder-problem');

test('オンにすると予約し、開き直しても表示が残り、オフにすると取り消す', async ({ page }) => {
  const requests = await open(page, '15:00');
  await expect(note(page)).toContainText('時刻表の15:30に通知します');
  await checkbox(page).check();
  await expect(note(page)).toContainText('目安');
  const [, [method, { reminder }]] = requests;
  expect(method).toBe('POST');
  expect(reminder).toMatchObject({ tripId: TRIP, lang: 'ja', from: 'ゆめタウン佐賀', departAt: Date.parse('2026-12-08T15:40:00+09:00') });
  expect(reminder.stops).toHaveLength(8);
  expect(reminder.stops[0].slice(0, 2)).toEqual([1, 940]);

  await page.reload();
  await expect(checkbox(page)).toBeChecked({ timeout: 30000 });
  await checkbox(page).uncheck();
  await expect(note(page)).toContainText('時刻表の15:30に通知します');
  expect(requests.at(-1)).toEqual(['DELETE', expect.objectContaining({ id: reminder.id })]);
});

test('許可されなかったときは、理由を表示してオフのままにする', async ({ page }) => {
  const requests = await open(page, '15:00', { permission: 'denied' });
  await checkbox(page).click();
  await expect(problem(page)).toContainText('通知が許可されていません');
  await expect(page.locator('.trip-reminder')).toHaveText(/^乗車10分前に通知する降車の1つ前で通知する通知が許可/);
  await expect(checkbox(page)).not.toBeChecked();
  expect(requests).toHaveLength(0);
});

test('出発まで10分を切った便は、通知できないと伝える', async ({ page }) => {
  await open(page, '15:31');
  await expect(note(page)).toContainText('10分を切っている');
  await expect(checkbox(page)).toBeDisabled();
});

test('降車の通知を予約し、乗車の通知とは別々にオン・オフできる', async ({ page }) => {
  const requests = await open(page, '15:00');
  await alight(page).check();
  await expect(alightNote(page)).toContainText('推定');
  await checkbox(page).check();
  await expect(note(page)).toContainText('目安');
  const [first, second] = requests.filter(([method]) => method === 'POST').map(([, body]) => body.reminder);
  expect(first).toMatchObject({ alightIndex: 7, to: '佐賀駅バスセンター 1番のりば' });
  expect(first.before).not.toBe('');
  await expect(alightNote(page)).toContainText(first.before);
  expect(second.alightIndex).toBeNull();
  await alight(page).uncheck();
  await expect(alightNote(page)).not.toContainText('推定');
  expect(requests.at(-1)).toEqual(['DELETE', expect.objectContaining({ id: first.id })]);
  await expect(checkbox(page)).toBeChecked();
});

test('乗った後も降車の通知を設定でき、1つ前を過ぎたら設定できない', async ({ page }) => {
  await open(page, '15:41');
  await expect(checkbox(page)).toHaveCount(0);
  await expect(alight(page)).toBeEnabled();
  await page.goto('about:blank');
  await open(page, '15:54');
  await expect(alightNote(page)).toContainText('1つ前の停留所を過ぎた');
  await expect(alight(page)).toBeDisabled();
});

test('乗った次の停留所で降りるときは、降車の通知を使えないと伝える', async ({ page }) => {
  await open(page, '15:00');
  const next = await page.evaluate(trip => {
    const { dataLoader } = window.liveView;
    const row = dataLoader.stopTimes.find(item => item.trip_id === trip && Number(item.stop_sequence) === 2);
    return dataLoader.gtfsStops.find(stop => stop.stop_id === row.stop_id).stop_name;
  }, TRIP);
  await page.goto('about:blank');
  await open(page, '15:00', { to: next });
  await expect(alightNote(page)).toContainText('乗った次の停留所で降りる');
  await expect(alight(page)).toBeDisabled();
  await expect(checkbox(page)).toBeEnabled();
});

test('降りた便には表示せず、今日運行しない便ではその旨を伝える', async ({ page }) => {
  await open(page, '15:56');
  await expect(page.locator('.trip-reminder')).toHaveCount(0);
  await page.goto('about:blank');
  await open(page, '15:00', { date: '2026-12-06' });
  await expect(page.locator('.trip-reminder')).toContainText('今日は運行しない');
  await expect(checkbox(page)).toHaveCount(0);
});

test.describe('iPhoneのSafari', () => {
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1' });
  test('ホーム画面への追加を案内する', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('hidePwaGuide', 'true'));
    await open(page, '15:00', { supported: false });
    await expect(problem(page)).toContainText('ホーム画面に追加');
    await expect(checkbox(page)).toBeDisabled();
    await expect(alight(page)).toBeDisabled();
  });
});
